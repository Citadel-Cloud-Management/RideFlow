import { Redis } from 'ioredis';
import pino from 'pino';
import { getDistance, isPointInPolygon } from 'geolib';
import { TripEvent, DetectorResult, GeoLocation } from '../types';

const logger = pino({ name: 'trip-fraud-detector' });

export class TripFraudDetector {
  private redis: Redis;
  private readonly MAX_REASONABLE_SPEED = 150; // km/h
  private readonly MIN_TRIP_DISTANCE = 0.1; // km
  private readonly MAX_CONCURRENT_TRIPS = 1;

  constructor(redis: Redis) {
    this.redis = redis;
  }

  async detect(event: TripEvent): Promise<DetectorResult> {
    const patterns: string[] = [];
    const evidence: Record<string, any> = {};
    let score = 0;

    // Check for GPS spoofing
    const gpsSpoofing = await this.checkGPSSpoofing(event);
    if (gpsSpoofing.suspicious) {
      patterns.push('GPS_SPOOFING');
      evidence.gpsSpoofing = gpsSpoofing;
      score += 50;
    }

    // Check for fake trips
    const fakeTrip = await this.checkFakeTrip(event);
    if (fakeTrip.suspicious) {
      patterns.push('FAKE_TRIP');
      evidence.fakeTrip = fakeTrip;
      score += 45;
    }

    // Check for collusion between driver and rider
    const collusion = await this.checkCollusion(event);
    if (collusion.suspicious) {
      patterns.push('COLLUSION');
      evidence.collusion = collusion;
      score += 55;
    }

    // Check for impossible speed
    const impossibleSpeed = await this.checkImpossibleSpeed(event);
    if (impossibleSpeed.suspicious) {
      patterns.push('IMPOSSIBLE_SPEED');
      evidence.impossibleSpeed = impossibleSpeed;
      score += 40;
    }

    // Check for duplicate trips
    const duplicateTrip = await this.checkDuplicateTrip(event);
    if (duplicateTrip.suspicious) {
      patterns.push('DUPLICATE_TRIP');
      evidence.duplicateTrip = duplicateTrip;
      score += 35;
    }

    // Check for trip stacking
    const tripStacking = await this.checkTripStacking(event);
    if (tripStacking.suspicious) {
      patterns.push('TRIP_STACKING');
      evidence.tripStacking = tripStacking;
      score += 30;
    }

    // Check for suspicious route patterns
    if (event.route && event.route.length > 0) {
      const suspiciousRoute = this.checkSuspiciousRoute(event);
      if (suspiciousRoute.suspicious) {
        patterns.push('SUSPICIOUS_ROUTE');
        evidence.suspiciousRoute = suspiciousRoute;
        score += 25;
      }
    }

    // Check for fare manipulation
    const fareManipulation = this.checkFareManipulation(event);
    if (fareManipulation.suspicious) {
      patterns.push('FARE_MANIPULATION');
      evidence.fareManipulation = fareManipulation;
      score += 40;
    }

    // Check for phantom trips (no actual movement)
    const phantomTrip = this.checkPhantomTrip(event);
    if (phantomTrip.suspicious) {
      patterns.push('PHANTOM_TRIP');
      evidence.phantomTrip = phantomTrip;
      score += 45;
    }

    const triggered = score > 50;

    if (triggered) {
      logger.warn({
        event: 'trip-fraud-detected',
        tripId: event.tripId,
        userId: event.userId,
        driverId: event.driverId,
        score,
        patterns,
      });
    }

    return {
      detectorName: 'TripFraudDetector',
      score,
      triggered,
      patterns,
      evidence,
    };
  }

  private async checkGPSSpoofing(event: TripEvent): Promise<any> {
    const indicators: string[] = [];
    let suspicionLevel = 0;

    // Check for location jumps
    if (event.route && event.route.length > 1) {
      for (let i = 1; i < event.route.length; i++) {
        const distance = getDistance(
          { latitude: event.route[i - 1].latitude, longitude: event.route[i - 1].longitude },
          { latitude: event.route[i].latitude, longitude: event.route[i].longitude }
        );

        // If location jumps more than 1km instantaneously
        if (distance > 1000) {
          indicators.push('location_jump');
          suspicionLevel += 30;
          break;
        }
      }
    }

    // Check for perfect GPS accuracy (often indicates spoofing)
    if (event.pickupLocation.accuracy === 0 || event.dropoffLocation.accuracy === 0) {
      indicators.push('perfect_gps_accuracy');
      suspicionLevel += 20;
    }

    // Check if locations are in known geofenced areas
    const pickupInGeofence = await this.isInRestrictedGeofence(event.pickupLocation);
    const dropoffInGeofence = await this.isInRestrictedGeofence(event.dropoffLocation);

    if (pickupInGeofence || dropoffInGeofence) {
      indicators.push('restricted_geofence');
      suspicionLevel += 25;
    }

    const suspicious = suspicionLevel > 30;

    return {
      suspicious,
      indicators,
      suspicionLevel,
    };
  }

  private async checkFakeTrip(event: TripEvent): Promise<any> {
    const indicators: string[] = [];
    let score = 0;

    // Check if trip duration is too short for the distance
    const expectedDuration = (event.distance / 40) * 3600; // Assuming avg 40 km/h
    if (event.duration < expectedDuration * 0.3) {
      indicators.push('unrealistic_duration');
      score += 30;
    }

    // Check if fare is too low for the distance
    const expectedFare = event.distance * 2; // Rough estimate
    if (event.fare < expectedFare * 0.3) {
      indicators.push('unrealistic_fare');
      score += 25;
    }

    // Check if trip distance is suspiciously low
    if (event.distance < this.MIN_TRIP_DISTANCE) {
      indicators.push('minimal_distance');
      score += 20;
    }

    // Check if same route is repeated frequently
    const routeHash = this.hashRoute(event.pickupLocation, event.dropoffLocation);
    const routeCount = await this.redis.incr(`route:${routeHash}:${event.userId}`);
    await this.redis.expire(`route:${routeHash}:${event.userId}`, 86400);

    if (routeCount > 5) {
      indicators.push('repeated_route');
      score += 35;
    }

    const suspicious = score > 40;

    return {
      suspicious,
      indicators,
      score,
    };
  }

  private async checkCollusion(event: TripEvent): Promise<any> {
    const key = `collusion:${event.userId}:${event.driverId}`;
    const count = await this.redis.incr(key);
    await this.redis.expire(key, 86400 * 7); // 7 days

    // Check for repeated user-driver pairs
    const suspicious = count > 10; // More than 10 trips together in a week

    // Check if they share same device or IP
    const userDevice = await this.redis.get(`user:device:${event.userId}`);
    const driverDevice = await this.redis.get(`driver:device:${event.driverId}`);

    const sharedDevice = userDevice === driverDevice;

    return {
      suspicious: suspicious || sharedDevice,
      tripCount: count,
      sharedDevice,
      threshold: 10,
    };
  }

  private async checkImpossibleSpeed(event: TripEvent): Promise<any> {
    // Get user's last trip
    const lastTripKey = `user:last-trip:${event.userId}`;
    const lastTripData = await this.redis.get(lastTripKey);

    if (!lastTripData) {
      await this.redis.setex(lastTripKey, 3600, JSON.stringify(event));
      return { suspicious: false };
    }

    const lastTrip: TripEvent = JSON.parse(lastTripData);

    // Calculate distance between last dropoff and current pickup
    const distance = getDistance(
      { latitude: lastTrip.dropoffLocation.latitude, longitude: lastTrip.dropoffLocation.longitude },
      { latitude: event.pickupLocation.latitude, longitude: event.pickupLocation.longitude }
    );

    // Calculate time difference
    const timeDiff = (new Date(event.requestedAt).getTime() -
                     new Date(lastTrip.completedAt || lastTrip.requestedAt).getTime()) / 1000;

    // Calculate speed in km/h
    const speed = (distance / 1000) / (timeDiff / 3600);

    const suspicious = speed > this.MAX_REASONABLE_SPEED;

    await this.redis.setex(lastTripKey, 3600, JSON.stringify(event));

    return {
      suspicious,
      speed,
      distance: distance / 1000,
      timeDiff,
      threshold: this.MAX_REASONABLE_SPEED,
    };
  }

  private async checkDuplicateTrip(event: TripEvent): Promise<any> {
    const tripSignature = `${event.userId}:${event.pickupLocation.latitude.toFixed(4)}:${event.pickupLocation.longitude.toFixed(4)}:${event.dropoffLocation.latitude.toFixed(4)}:${event.dropoffLocation.longitude.toFixed(4)}`;
    const key = `trip:signature:${tripSignature}`;

    const exists = await this.redis.get(key);
    await this.redis.setex(key, 300, event.tripId); // 5 minutes

    return {
      suspicious: !!exists,
      previousTripId: exists,
    };
  }

  private async checkTripStacking(event: TripEvent): Promise<any> {
    const key = `user:active-trips:${event.userId}`;
    const activeTrips = await this.redis.scard(key);

    await this.redis.sadd(key, event.tripId);
    await this.redis.expire(key, 7200); // 2 hours

    const suspicious = activeTrips > this.MAX_CONCURRENT_TRIPS;

    return {
      suspicious,
      activeTrips,
      threshold: this.MAX_CONCURRENT_TRIPS,
    };
  }

  private checkSuspiciousRoute(event: TripEvent): any {
    if (!event.route || event.route.length < 3) {
      return { suspicious: false };
    }

    const indicators: string[] = [];
    let score = 0;

    // Check for zigzag pattern (route unnecessarily complex)
    let directionChanges = 0;
    for (let i = 2; i < event.route.length; i++) {
      const bearing1 = this.calculateBearing(event.route[i - 2], event.route[i - 1]);
      const bearing2 = this.calculateBearing(event.route[i - 1], event.route[i]);
      const bearingDiff = Math.abs(bearing1 - bearing2);

      if (bearingDiff > 90 && bearingDiff < 270) {
        directionChanges++;
      }
    }

    if (directionChanges > event.route.length * 0.3) {
      indicators.push('excessive_direction_changes');
      score += 25;
    }

    // Check for route that's much longer than straight-line distance
    let totalRouteDistance = 0;
    for (let i = 1; i < event.route.length; i++) {
      totalRouteDistance += getDistance(
        { latitude: event.route[i - 1].latitude, longitude: event.route[i - 1].longitude },
        { latitude: event.route[i].latitude, longitude: event.route[i].longitude }
      );
    }

    const straightLineDistance = getDistance(
      { latitude: event.pickupLocation.latitude, longitude: event.pickupLocation.longitude },
      { latitude: event.dropoffLocation.latitude, longitude: event.dropoffLocation.longitude }
    );

    if (totalRouteDistance > straightLineDistance * 2.5) {
      indicators.push('unnecessarily_long_route');
      score += 30;
    }

    const suspicious = score > 30;

    return {
      suspicious,
      indicators,
      score,
      directionChanges,
    };
  }

  private checkFareManipulation(event: TripEvent): any {
    const indicators: string[] = [];
    let score = 0;

    // Check if fare-to-distance ratio is abnormal
    const farePerKm = event.fare / event.distance;
    const avgFarePerKm = 2.5; // This should come from a baseline calculation

    if (farePerKm > avgFarePerKm * 3) {
      indicators.push('excessive_fare');
      score += 35;
    } else if (farePerKm < avgFarePerKm * 0.3) {
      indicators.push('suspiciously_low_fare');
      score += 30;
    }

    // Check if duration doesn't match distance
    const expectedDuration = (event.distance / 40) * 3600; // 40 km/h average
    const durationRatio = event.duration / expectedDuration;

    if (durationRatio > 3 || durationRatio < 0.3) {
      indicators.push('abnormal_duration');
      score += 25;
    }

    const suspicious = score > 30;

    return {
      suspicious,
      indicators,
      score,
      farePerKm,
    };
  }

  private checkPhantomTrip(event: TripEvent): any {
    const distance = getDistance(
      { latitude: event.pickupLocation.latitude, longitude: event.pickupLocation.longitude },
      { latitude: event.dropoffLocation.latitude, longitude: event.dropoffLocation.longitude }
    );

    // If pickup and dropoff are virtually the same but fare is charged
    const suspicious = distance < 100 && event.fare > 5;

    return {
      suspicious,
      distance,
      fare: event.fare,
    };
  }

  private async isInRestrictedGeofence(location: GeoLocation): Promise<boolean> {
    // This would check against a database of restricted areas
    // For now, returning false as a placeholder
    return false;
  }

  private hashRoute(pickup: GeoLocation, dropoff: GeoLocation): string {
    return `${pickup.latitude.toFixed(3)},${pickup.longitude.toFixed(3)}-${dropoff.latitude.toFixed(3)},${dropoff.longitude.toFixed(3)}`;
  }

  private calculateBearing(from: GeoLocation, to: GeoLocation): number {
    const lat1 = (from.latitude * Math.PI) / 180;
    const lat2 = (to.latitude * Math.PI) / 180;
    const deltaLon = ((to.longitude - from.longitude) * Math.PI) / 180;

    const y = Math.sin(deltaLon) * Math.cos(lat2);
    const x = Math.cos(lat1) * Math.sin(lat2) -
              Math.sin(lat1) * Math.cos(lat2) * Math.cos(deltaLon);

    const bearing = (Math.atan2(y, x) * 180) / Math.PI;
    return (bearing + 360) % 360;
  }
}
