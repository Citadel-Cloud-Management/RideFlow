import Redis from 'ioredis';
import * as geolib from 'geolib';
import { logger } from '../config/logger';
import { Location } from '../types/index';

const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

// Geofence configuration
const GEOFENCE_CONFIG = {
  PICKUP_RADIUS_METERS: 100,    // Consider arrived when within 100m of pickup
  DROPOFF_RADIUS_METERS: 50,    // Consider arrived at dropoff within 50m
  APPROACH_RADIUS_METERS: 500,  // Notify rider when driver is approaching (500m)
  ROUTE_DEVIATION_METERS: 500,  // Alert if driver deviates more than 500m from route
  UPDATE_THROTTLE_MS: 2000,     // Minimum time between location updates
};

export interface Geofence {
  id: string;
  type: 'pickup' | 'dropoff' | 'waypoint' | 'custom';
  center: Location;
  radiusMeters: number;
  rideId: string;
  metadata?: Record<string, any>;
}

export interface GeofenceEvent {
  type: 'enter' | 'exit' | 'approach' | 'dwell';
  geofenceId: string;
  geofenceType: string;
  rideId: string;
  driverId: string;
  location: Location;
  distance: number;
  timestamp: Date;
}

export interface LocationHistory {
  rideId: string;
  driverId: string;
  locations: Array<{
    location: Location;
    timestamp: Date;
    speed?: number;
    heading?: number;
    accuracy?: number;
  }>;
}

class GeofenceService {
  private lastUpdateTime: Map<string, number> = new Map();
  private eventCallbacks: Array<(event: GeofenceEvent) => void> = [];

  // ============================================
  // GEOFENCE MANAGEMENT
  // ============================================

  async createGeofence(geofence: Omit<Geofence, 'id'>): Promise<Geofence> {
    const id = `gf:${geofence.rideId}:${geofence.type}:${Date.now()}`;
    const fullGeofence: Geofence = { ...geofence, id };

    await redis.hset(
      `geofences:${geofence.rideId}`,
      id,
      JSON.stringify(fullGeofence)
    );

    // Set expiry for geofence (24 hours)
    await redis.expire(`geofences:${geofence.rideId}`, 86400);

    logger.info({ geofenceId: id, rideId: geofence.rideId }, 'Geofence created');
    return fullGeofence;
  }

  async createRideGeofences(
    rideId: string,
    pickup: Location,
    dropoff: Location,
    waypoints?: Location[]
  ): Promise<Geofence[]> {
    const geofences: Geofence[] = [];

    // Pickup geofence with approach zone
    const pickupGeofence = await this.createGeofence({
      type: 'pickup',
      center: pickup,
      radiusMeters: GEOFENCE_CONFIG.PICKUP_RADIUS_METERS,
      rideId,
      metadata: { approachRadius: GEOFENCE_CONFIG.APPROACH_RADIUS_METERS },
    });
    geofences.push(pickupGeofence);

    // Dropoff geofence
    const dropoffGeofence = await this.createGeofence({
      type: 'dropoff',
      center: dropoff,
      radiusMeters: GEOFENCE_CONFIG.DROPOFF_RADIUS_METERS,
      rideId,
    });
    geofences.push(dropoffGeofence);

    // Waypoint geofences
    if (waypoints) {
      for (let i = 0; i < waypoints.length; i++) {
        const waypointGeofence = await this.createGeofence({
          type: 'waypoint',
          center: waypoints[i],
          radiusMeters: GEOFENCE_CONFIG.PICKUP_RADIUS_METERS,
          rideId,
          metadata: { waypointIndex: i },
        });
        geofences.push(waypointGeofence);
      }
    }

    return geofences;
  }

  async getGeofences(rideId: string): Promise<Geofence[]> {
    const data = await redis.hgetall(`geofences:${rideId}`);
    return Object.values(data).map(g => JSON.parse(g));
  }

  async deleteGeofences(rideId: string): Promise<void> {
    await redis.del(`geofences:${rideId}`);
    logger.info({ rideId }, 'Geofences deleted');
  }

  // ============================================
  // LOCATION CHECKING
  // ============================================

  async checkLocation(
    rideId: string,
    driverId: string,
    location: Location,
    speed?: number,
    heading?: number
  ): Promise<GeofenceEvent[]> {
    // Throttle updates
    const lastUpdate = this.lastUpdateTime.get(`${rideId}:${driverId}`);
    const now = Date.now();
    if (lastUpdate && now - lastUpdate < GEOFENCE_CONFIG.UPDATE_THROTTLE_MS) {
      return [];
    }
    this.lastUpdateTime.set(`${rideId}:${driverId}`, now);

    const geofences = await this.getGeofences(rideId);
    const events: GeofenceEvent[] = [];

    for (const geofence of geofences) {
      const distance = geolib.getDistance(
        { latitude: location.lat, longitude: location.lng },
        { latitude: geofence.center.lat, longitude: geofence.center.lng }
      );

      // Check for enter/approach events
      if (distance <= geofence.radiusMeters) {
        // Inside geofence
        const wasInside = await this.wasInsideGeofence(rideId, driverId, geofence.id);
        if (!wasInside) {
          const event: GeofenceEvent = {
            type: 'enter',
            geofenceId: geofence.id,
            geofenceType: geofence.type,
            rideId,
            driverId,
            location,
            distance,
            timestamp: new Date(),
          };
          events.push(event);
          await this.setInsideGeofence(rideId, driverId, geofence.id, true);
          this.emitEvent(event);
        }
      } else {
        // Outside geofence - check if exited
        const wasInside = await this.wasInsideGeofence(rideId, driverId, geofence.id);
        if (wasInside) {
          const event: GeofenceEvent = {
            type: 'exit',
            geofenceId: geofence.id,
            geofenceType: geofence.type,
            rideId,
            driverId,
            location,
            distance,
            timestamp: new Date(),
          };
          events.push(event);
          await this.setInsideGeofence(rideId, driverId, geofence.id, false);
          this.emitEvent(event);
        }

        // Check approach for pickup geofence
        if (geofence.type === 'pickup' && geofence.metadata?.approachRadius) {
          if (distance <= geofence.metadata.approachRadius) {
            const wasApproaching = await this.wasApproaching(rideId, driverId, geofence.id);
            if (!wasApproaching) {
              const event: GeofenceEvent = {
                type: 'approach',
                geofenceId: geofence.id,
                geofenceType: geofence.type,
                rideId,
                driverId,
                location,
                distance,
                timestamp: new Date(),
              };
              events.push(event);
              await this.setApproaching(rideId, driverId, geofence.id, true);
              this.emitEvent(event);
            }
          }
        }
      }
    }

    // Store location in history
    await this.addLocationToHistory(rideId, driverId, location, speed, heading);

    return events;
  }

  async isNearPickup(rideId: string, location: Location): Promise<boolean> {
    const geofences = await this.getGeofences(rideId);
    const pickupGeofence = geofences.find(g => g.type === 'pickup');

    if (!pickupGeofence) return false;

    const distance = geolib.getDistance(
      { latitude: location.lat, longitude: location.lng },
      { latitude: pickupGeofence.center.lat, longitude: pickupGeofence.center.lng }
    );

    return distance <= pickupGeofence.radiusMeters;
  }

  async isNearDropoff(rideId: string, location: Location): Promise<boolean> {
    const geofences = await this.getGeofences(rideId);
    const dropoffGeofence = geofences.find(g => g.type === 'dropoff');

    if (!dropoffGeofence) return false;

    const distance = geolib.getDistance(
      { latitude: location.lat, longitude: location.lng },
      { latitude: dropoffGeofence.center.lat, longitude: dropoffGeofence.center.lng }
    );

    return distance <= dropoffGeofence.radiusMeters;
  }

  async getDistanceToPickup(rideId: string, location: Location): Promise<number | null> {
    const geofences = await this.getGeofences(rideId);
    const pickupGeofence = geofences.find(g => g.type === 'pickup');

    if (!pickupGeofence) return null;

    return geolib.getDistance(
      { latitude: location.lat, longitude: location.lng },
      { latitude: pickupGeofence.center.lat, longitude: pickupGeofence.center.lng }
    );
  }

  async getDistanceToDropoff(rideId: string, location: Location): Promise<number | null> {
    const geofences = await this.getGeofences(rideId);
    const dropoffGeofence = geofences.find(g => g.type === 'dropoff');

    if (!dropoffGeofence) return null;

    return geolib.getDistance(
      { latitude: location.lat, longitude: location.lng },
      { latitude: dropoffGeofence.center.lat, longitude: dropoffGeofence.center.lng }
    );
  }

  // ============================================
  // LOCATION HISTORY
  // ============================================

  async addLocationToHistory(
    rideId: string,
    driverId: string,
    location: Location,
    speed?: number,
    heading?: number,
    accuracy?: number
  ): Promise<void> {
    const entry = {
      location,
      timestamp: new Date().toISOString(),
      speed,
      heading,
      accuracy,
    };

    // Add to sorted set with timestamp as score
    await redis.zadd(
      `location_history:${rideId}`,
      Date.now(),
      JSON.stringify(entry)
    );

    // Set expiry (keep for 7 days)
    await redis.expire(`location_history:${rideId}`, 604800);
  }

  async getLocationHistory(
    rideId: string,
    startTime?: Date,
    endTime?: Date
  ): Promise<LocationHistory | null> {
    const start = startTime?.getTime() || 0;
    const end = endTime?.getTime() || Date.now();

    const data = await redis.zrangebyscore(
      `location_history:${rideId}`,
      start,
      end
    );

    if (data.length === 0) return null;

    const locations = data.map(d => {
      const parsed = JSON.parse(d);
      return {
        ...parsed,
        timestamp: new Date(parsed.timestamp),
      };
    });

    return {
      rideId,
      driverId: '', // Would need to be stored separately or fetched from ride
      locations,
    };
  }

  async getLatestLocation(rideId: string): Promise<Location | null> {
    const data = await redis.zrevrange(`location_history:${rideId}`, 0, 0);
    if (data.length === 0) return null;

    const parsed = JSON.parse(data[0]);
    return parsed.location;
  }

  async calculateTraveledDistance(rideId: string): Promise<number> {
    const history = await this.getLocationHistory(rideId);
    if (!history || history.locations.length < 2) return 0;

    let totalDistance = 0;
    for (let i = 1; i < history.locations.length; i++) {
      const prev = history.locations[i - 1].location;
      const curr = history.locations[i].location;
      totalDistance += geolib.getDistance(
        { latitude: prev.lat, longitude: prev.lng },
        { latitude: curr.lat, longitude: curr.lng }
      );
    }

    return totalDistance;
  }

  async getAverageSpeed(rideId: string): Promise<number | null> {
    const history = await this.getLocationHistory(rideId);
    if (!history || history.locations.length < 2) return null;

    const speeds = history.locations
      .filter(l => l.speed !== undefined && l.speed > 0)
      .map(l => l.speed!);

    if (speeds.length === 0) return null;
    return speeds.reduce((a, b) => a + b, 0) / speeds.length;
  }

  // ============================================
  // ROUTE DEVIATION DETECTION
  // ============================================

  async checkRouteDeviation(
    rideId: string,
    currentLocation: Location,
    expectedRoute: Location[]
  ): Promise<{ deviated: boolean; distance: number }> {
    if (expectedRoute.length === 0) {
      return { deviated: false, distance: 0 };
    }

    // Find minimum distance to any point on the route
    let minDistance = Infinity;
    for (const point of expectedRoute) {
      const distance = geolib.getDistance(
        { latitude: currentLocation.lat, longitude: currentLocation.lng },
        { latitude: point.lat, longitude: point.lng }
      );
      if (distance < minDistance) {
        minDistance = distance;
      }
    }

    const deviated = minDistance > GEOFENCE_CONFIG.ROUTE_DEVIATION_METERS;

    if (deviated) {
      logger.warn({ rideId, distance: minDistance }, 'Route deviation detected');
    }

    return { deviated, distance: minDistance };
  }

  // ============================================
  // EVENT HANDLING
  // ============================================

  onGeofenceEvent(callback: (event: GeofenceEvent) => void): void {
    this.eventCallbacks.push(callback);
  }

  private emitEvent(event: GeofenceEvent): void {
    for (const callback of this.eventCallbacks) {
      try {
        callback(event);
      } catch (error) {
        logger.error({ error, event }, 'Error in geofence event callback');
      }
    }
  }

  // ============================================
  // HELPER METHODS
  // ============================================

  private async wasInsideGeofence(
    rideId: string,
    driverId: string,
    geofenceId: string
  ): Promise<boolean> {
    const key = `geofence_state:${rideId}:${driverId}:${geofenceId}:inside`;
    const value = await redis.get(key);
    return value === 'true';
  }

  private async setInsideGeofence(
    rideId: string,
    driverId: string,
    geofenceId: string,
    inside: boolean
  ): Promise<void> {
    const key = `geofence_state:${rideId}:${driverId}:${geofenceId}:inside`;
    await redis.setex(key, 86400, inside.toString());
  }

  private async wasApproaching(
    rideId: string,
    driverId: string,
    geofenceId: string
  ): Promise<boolean> {
    const key = `geofence_state:${rideId}:${driverId}:${geofenceId}:approaching`;
    const value = await redis.get(key);
    return value === 'true';
  }

  private async setApproaching(
    rideId: string,
    driverId: string,
    geofenceId: string,
    approaching: boolean
  ): Promise<void> {
    const key = `geofence_state:${rideId}:${driverId}:${geofenceId}:approaching`;
    await redis.setex(key, 86400, approaching.toString());
  }
}

export const geofenceService = new GeofenceService();
