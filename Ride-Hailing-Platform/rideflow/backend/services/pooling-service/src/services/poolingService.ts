import { PrismaClient, PoolRideStatus, PassengerStatus, RequestStatus } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import Redis from 'ioredis';
import * as geolib from 'geolib';
import { kafkaProducer } from '../utils/kafka';
import {
  PoolRideNotFoundError,
  PoolFullError,
  PoolRequestNotFoundError,
  DetourTooLongError,
} from '../middleware/errorHandler';

const prisma = new PrismaClient();
const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

interface Location {
  lat: number;
  lng: number;
  address: string;
}

interface PoolRequestInput {
  riderId: string;
  pickup: Location;
  dropoff: Location;
  preferences?: {
    maxWaitTime?: number;
    walkingTolerance?: number;
    quietRide?: boolean;
    maxDetourPercentage?: number;
  };
  requestedPickupTime?: Date;
  maxAcceptableFare?: number;
}

interface CompatibilityResult {
  requestId: string;
  score: number;
  sharedDistance: number;
  detourDistance: number;
  estimatedSavings: number;
  pickupWalkDistance: number;
  dropoffWalkDistance: number;
}

// Scoring weights for pool matching
const MATCHING_WEIGHTS = {
  routeOverlap: 0.35,
  pickupProximity: 0.25,
  dropoffProximity: 0.20,
  timeCompatibility: 0.10,
  preferenceMatch: 0.10,
};

// Thresholds
const MIN_COMPATIBILITY_SCORE = 0.6;
const MAX_POOL_SIZE = 4;
const MAX_SEARCH_RADIUS_METERS = 2000;
const MAX_DETOUR_PERCENTAGE = 30;

export class PoolingService {
  /**
   * Create a new pool request
   */
  async createPoolRequest(input: PoolRequestInput): Promise<any> {
    const estimatedFare = await this.calculatePoolFare(input.pickup, input.dropoff);
    const expiresAt = new Date(Date.now() + (input.preferences?.maxWaitTime || 10) * 60 * 1000);

    const request = await prisma.poolRequest.create({
      data: {
        riderId: input.riderId,
        pickupLat: input.pickup.lat,
        pickupLng: input.pickup.lng,
        pickupAddress: input.pickup.address,
        dropoffLat: input.dropoff.lat,
        dropoffLng: input.dropoff.lng,
        dropoffAddress: input.dropoff.address,
        maxWaitTime: input.preferences?.maxWaitTime || 10,
        walkingTolerance: input.preferences?.walkingTolerance || 400,
        quietRide: input.preferences?.quietRide || false,
        maxDetourPercentage: input.preferences?.maxDetourPercentage || 25,
        requestedPickupTime: input.requestedPickupTime,
        maxAcceptableFare: input.maxAcceptableFare,
        estimatedFare,
        expiresAt,
      },
    });

    // Add to Redis for quick geo-lookup
    await this.addRequestToGeoIndex(request);

    // Attempt to find compatible pool rides or requests
    const matches = await this.findCompatibleMatches(request.id);

    if (matches.length > 0) {
      return {
        request,
        matches,
        status: 'matches_found',
      };
    }

    // No matches found, create a new pool ride
    const poolRide = await this.createPoolRide(request);

    return {
      request: { ...request, matchedPoolRideId: poolRide.id },
      poolRide,
      status: 'new_pool_created',
    };
  }

  /**
   * Find compatible pool requests for matching
   */
  async findCompatibleMatches(requestId: string): Promise<CompatibilityResult[]> {
    const request = await prisma.poolRequest.findUnique({
      where: { id: requestId },
    });

    if (!request) throw new Error('Request not found');

    // Find nearby pending requests
    const nearbyRequestIds = await this.findNearbyRequests(
      request.pickupLat,
      request.pickupLng,
      MAX_SEARCH_RADIUS_METERS
    );

    const compatibleMatches: CompatibilityResult[] = [];

    for (const nearbyId of nearbyRequestIds) {
      if (nearbyId === requestId) continue;

      const nearbyRequest = await prisma.poolRequest.findUnique({
        where: { id: nearbyId },
      });

      if (!nearbyRequest || nearbyRequest.status !== RequestStatus.PENDING) continue;

      const compatibility = await this.calculateCompatibility(request, nearbyRequest);

      if (compatibility.score >= MIN_COMPATIBILITY_SCORE) {
        compatibleMatches.push({
          requestId: nearbyId,
          ...compatibility,
        });

        // Store compatibility for future reference
        await this.storeCompatibility(requestId, nearbyId, compatibility);
      }
    }

    // Also check existing pool rides
    const activePoolRides = await prisma.poolRide.findMany({
      where: {
        status: { in: [PoolRideStatus.SEARCHING, PoolRideStatus.MATCHING] },
        currentPassengers: { lt: MAX_POOL_SIZE },
      },
      include: { passengers: true },
    });

    for (const poolRide of activePoolRides) {
      const poolCompatibility = await this.checkPoolRideCompatibility(request, poolRide);
      if (poolCompatibility && poolCompatibility.score >= MIN_COMPATIBILITY_SCORE) {
        compatibleMatches.push({
          requestId: poolRide.id,
          ...poolCompatibility,
        });
      }
    }

    return compatibleMatches.sort((a, b) => b.score - a.score);
  }

  /**
   * Calculate compatibility score between two pool requests
   */
  async calculateCompatibility(request1: any, request2: any): Promise<{
    score: number;
    sharedDistance: number;
    detourDistance: number;
    estimatedSavings: number;
    pickupWalkDistance: number;
    dropoffWalkDistance: number;
  }> {
    // Calculate distances
    const pickup1 = { latitude: request1.pickupLat, longitude: request1.pickupLng };
    const pickup2 = { latitude: request2.pickupLat, longitude: request2.pickupLng };
    const dropoff1 = { latitude: request1.dropoffLat, longitude: request1.dropoffLng };
    const dropoff2 = { latitude: request2.dropoffLat, longitude: request2.dropoffLng };

    const pickupDistance = geolib.getDistance(pickup1, pickup2);
    const dropoffDistance = geolib.getDistance(dropoff1, dropoff2);

    // Direct routes
    const route1Distance = geolib.getDistance(pickup1, dropoff1);
    const route2Distance = geolib.getDistance(pickup2, dropoff2);

    // Combined route (approximation)
    const combinedStart = geolib.getCenter([pickup1, pickup2]) as { latitude: number; longitude: number };
    const combinedEnd = geolib.getCenter([dropoff1, dropoff2]) as { latitude: number; longitude: number };
    const sharedRouteDistance = geolib.getDistance(combinedStart, combinedEnd);

    // Calculate overlap
    const totalSeparateDistance = route1Distance + route2Distance;
    const detourDistance = Math.abs(sharedRouteDistance - Math.max(route1Distance, route2Distance));
    const sharedDistance = Math.max(0, sharedRouteDistance - detourDistance);

    // Scoring factors
    const routeOverlap = Math.min(1, sharedDistance / Math.min(route1Distance, route2Distance));
    const pickupProximity = Math.max(0, 1 - pickupDistance / MAX_SEARCH_RADIUS_METERS);
    const dropoffProximity = Math.max(0, 1 - dropoffDistance / MAX_SEARCH_RADIUS_METERS);

    // Time compatibility (if both have requested times)
    let timeCompatibility = 1;
    if (request1.requestedPickupTime && request2.requestedPickupTime) {
      const timeDiff = Math.abs(
        new Date(request1.requestedPickupTime).getTime() -
        new Date(request2.requestedPickupTime).getTime()
      );
      timeCompatibility = Math.max(0, 1 - timeDiff / (30 * 60 * 1000)); // 30 min window
    }

    // Preference matching
    const preferenceMatch = request1.quietRide === request2.quietRide ? 1 : 0.5;

    // Calculate weighted score
    const score =
      MATCHING_WEIGHTS.routeOverlap * routeOverlap +
      MATCHING_WEIGHTS.pickupProximity * pickupProximity +
      MATCHING_WEIGHTS.dropoffProximity * dropoffProximity +
      MATCHING_WEIGHTS.timeCompatibility * timeCompatibility +
      MATCHING_WEIGHTS.preferenceMatch * preferenceMatch;

    // Estimated savings (30-50% of solo fare)
    const avgSoloFare = (route1Distance / 1000) * 150; // Approx N150/km
    const poolFare = avgSoloFare * (1 - score * 0.5); // Up to 50% savings
    const estimatedSavings = avgSoloFare - poolFare;

    return {
      score,
      sharedDistance,
      detourDistance,
      estimatedSavings,
      pickupWalkDistance: Math.min(pickupDistance / 2, request1.walkingTolerance),
      dropoffWalkDistance: Math.min(dropoffDistance / 2, request1.walkingTolerance),
    };
  }

  /**
   * Check if a request is compatible with an existing pool ride
   */
  async checkPoolRideCompatibility(request: any, poolRide: any): Promise<{
    score: number;
    sharedDistance: number;
    detourDistance: number;
    estimatedSavings: number;
    pickupWalkDistance: number;
    dropoffWalkDistance: number;
  } | null> {
    if (poolRide.currentPassengers >= MAX_POOL_SIZE) return null;

    // Get existing route
    const stops = await prisma.poolStop.findMany({
      where: { poolRideId: poolRide.id },
      orderBy: { sequenceOrder: 'asc' },
    });

    if (stops.length === 0) return null;

    // Calculate if new request can fit into route
    const newPickup = { latitude: request.pickupLat, longitude: request.pickupLng };
    const newDropoff = { latitude: request.dropoffLat, longitude: request.dropoffLng };

    // Find closest points in existing route
    let minPickupDetour = Infinity;
    let minDropoffDetour = Infinity;
    let bestPickupIdx = 0;
    let bestDropoffIdx = 0;

    for (let i = 0; i < stops.length; i++) {
      const stop = stops[i];
      const stopPoint = { latitude: stop.latitude, longitude: stop.longitude };

      const pickupDist = geolib.getDistance(newPickup, stopPoint);
      const dropoffDist = geolib.getDistance(newDropoff, stopPoint);

      if (pickupDist < minPickupDetour) {
        minPickupDetour = pickupDist;
        bestPickupIdx = i;
      }
      if (dropoffDist < minDropoffDetour) {
        minDropoffDetour = dropoffDist;
        bestDropoffIdx = i;
      }
    }

    // Check if detour is acceptable
    const detourPercentage = ((minPickupDetour + minDropoffDetour) / (poolRide.totalDistance || 5000)) * 100;
    if (detourPercentage > MAX_DETOUR_PERCENTAGE) return null;

    // Calculate compatibility score
    const routeOverlap = 1 - detourPercentage / MAX_DETOUR_PERCENTAGE;
    const pickupProximity = Math.max(0, 1 - minPickupDetour / request.walkingTolerance);
    const dropoffProximity = Math.max(0, 1 - minDropoffDetour / request.walkingTolerance);

    const score =
      MATCHING_WEIGHTS.routeOverlap * routeOverlap +
      MATCHING_WEIGHTS.pickupProximity * pickupProximity +
      MATCHING_WEIGHTS.dropoffProximity * dropoffProximity +
      MATCHING_WEIGHTS.timeCompatibility * 0.8 + // Existing ride has timing
      MATCHING_WEIGHTS.preferenceMatch * 1;

    return {
      score,
      sharedDistance: poolRide.totalDistance || 0,
      detourDistance: minPickupDetour + minDropoffDetour,
      estimatedSavings: poolRide.savingsPercentage * request.estimatedFare / 100,
      pickupWalkDistance: minPickupDetour,
      dropoffWalkDistance: minDropoffDetour,
    };
  }

  /**
   * Create a new pool ride from a request
   */
  async createPoolRide(request: any): Promise<any> {
    const distance = geolib.getDistance(
      { latitude: request.pickupLat, longitude: request.pickupLng },
      { latitude: request.dropoffLat, longitude: request.dropoffLng }
    );

    const baseFare = this.calculateBaseFare(distance);
    const perSeatFare = baseFare * 0.7; // 30% savings for pool

    const poolRide = await prisma.poolRide.create({
      data: {
        status: PoolRideStatus.SEARCHING,
        vehicleType: 'pool',
        maxPassengers: MAX_POOL_SIZE,
        currentPassengers: 1,
        totalDistance: distance,
        totalDuration: Math.ceil(distance / 8.33), // ~30km/h average speed
        baseFare,
        perSeatFare,
        savingsPercentage: 30,
      },
    });

    // Add the first passenger
    const passenger = await prisma.poolPassenger.create({
      data: {
        poolRideId: poolRide.id,
        riderId: request.riderId,
        status: PassengerStatus.MATCHED,
        pickupLat: request.pickupLat,
        pickupLng: request.pickupLng,
        pickupAddress: request.pickupAddress,
        dropoffLat: request.dropoffLat,
        dropoffLng: request.dropoffLng,
        dropoffAddress: request.dropoffAddress,
        walkingTolerance: request.walkingTolerance,
        quietRide: request.quietRide,
        individualFare: perSeatFare,
        originalSoloFare: baseFare,
        savingsAmount: baseFare - perSeatFare,
      },
    });

    // Create stops
    await prisma.poolStop.createMany({
      data: [
        {
          poolRideId: poolRide.id,
          passengerId: passenger.id,
          stopType: 'PICKUP',
          latitude: request.pickupLat,
          longitude: request.pickupLng,
          address: request.pickupAddress,
          sequenceOrder: 0,
        },
        {
          poolRideId: poolRide.id,
          passengerId: passenger.id,
          stopType: 'DROPOFF',
          latitude: request.dropoffLat,
          longitude: request.dropoffLng,
          address: request.dropoffAddress,
          sequenceOrder: 1,
        },
      ],
    });

    // Update request
    await prisma.poolRequest.update({
      where: { id: request.id },
      data: {
        status: RequestStatus.MATCHED,
        matchedPoolRideId: poolRide.id,
        matchedAt: new Date(),
      },
    });

    return poolRide;
  }

  /**
   * Add a passenger to an existing pool ride
   */
  async addPassengerToPool(poolRideId: string, requestId: string): Promise<any> {
    const poolRide = await prisma.poolRide.findUnique({
      where: { id: poolRideId },
      include: { passengers: true, stops: true },
    });

    if (!poolRide) throw new Error('Pool ride not found');
    if (poolRide.currentPassengers >= MAX_POOL_SIZE) {
      throw new Error('Pool ride is full');
    }

    const request = await prisma.poolRequest.findUnique({
      where: { id: requestId },
    });

    if (!request) throw new Error('Request not found');

    // Calculate individual fare with savings
    const originalFare = await this.calculatePoolFare(
      { lat: request.pickupLat, lng: request.pickupLng, address: '' },
      { lat: request.dropoffLat, lng: request.dropoffLng, address: '' }
    );
    const individualFare = originalFare * (1 - poolRide.savingsPercentage / 100);

    // Add passenger
    const passenger = await prisma.poolPassenger.create({
      data: {
        poolRideId,
        riderId: request.riderId,
        status: PassengerStatus.MATCHED,
        pickupLat: request.pickupLat,
        pickupLng: request.pickupLng,
        pickupAddress: request.pickupAddress,
        dropoffLat: request.dropoffLat,
        dropoffLng: request.dropoffLng,
        dropoffAddress: request.dropoffAddress,
        walkingTolerance: request.walkingTolerance,
        quietRide: request.quietRide,
        individualFare,
        originalSoloFare: originalFare,
        savingsAmount: originalFare - individualFare,
      },
    });

    // Optimize route with new passenger
    const optimizedStops = await this.optimizeRoute(poolRide, passenger);

    // Update stops
    await prisma.poolStop.deleteMany({ where: { poolRideId } });
    await prisma.poolStop.createMany({ data: optimizedStops });

    // Update pool ride
    const updatedPoolRide = await prisma.poolRide.update({
      where: { id: poolRideId },
      data: {
        currentPassengers: { increment: 1 },
        status: poolRide.currentPassengers + 1 >= 2
          ? PoolRideStatus.MATCHING
          : PoolRideStatus.SEARCHING,
      },
      include: { passengers: true, stops: true },
    });

    // Update request
    await prisma.poolRequest.update({
      where: { id: requestId },
      data: {
        status: RequestStatus.MATCHED,
        matchedPoolRideId: poolRideId,
        matchedAt: new Date(),
      },
    });

    return updatedPoolRide;
  }

  /**
   * Optimize route for pool ride (traveling salesman approximation)
   */
  async optimizeRoute(poolRide: any, newPassenger?: any): Promise<any[]> {
    const passengers = [...(poolRide.passengers || [])];
    if (newPassenger) passengers.push(newPassenger);

    // Collect all stops
    const pickups: any[] = [];
    const dropoffs: any[] = [];

    for (const p of passengers) {
      pickups.push({
        passengerId: p.id,
        type: 'PICKUP',
        lat: p.pickupLat,
        lng: p.pickupLng,
        address: p.pickupAddress,
      });
      dropoffs.push({
        passengerId: p.id,
        type: 'DROPOFF',
        lat: p.dropoffLat,
        lng: p.dropoffLng,
        address: p.dropoffAddress,
      });
    }

    // Simple nearest-neighbor algorithm for route optimization
    const optimizedStops: any[] = [];
    let currentPos = pickups[0]; // Start at first pickup

    // First, optimize pickups
    const remainingPickups = [...pickups];
    while (remainingPickups.length > 0) {
      let nearestIdx = 0;
      let nearestDist = Infinity;

      for (let i = 0; i < remainingPickups.length; i++) {
        const dist = geolib.getDistance(
          { latitude: currentPos.lat, longitude: currentPos.lng },
          { latitude: remainingPickups[i].lat, longitude: remainingPickups[i].lng }
        );
        if (dist < nearestDist) {
          nearestDist = dist;
          nearestIdx = i;
        }
      }

      const nearest = remainingPickups.splice(nearestIdx, 1)[0];
      optimizedStops.push(nearest);
      currentPos = nearest;
    }

    // Then optimize dropoffs (respecting pickup-before-dropoff constraint)
    const remainingDropoffs = [...dropoffs];
    while (remainingDropoffs.length > 0) {
      let nearestIdx = 0;
      let nearestDist = Infinity;

      for (let i = 0; i < remainingDropoffs.length; i++) {
        const dist = geolib.getDistance(
          { latitude: currentPos.lat, longitude: currentPos.lng },
          { latitude: remainingDropoffs[i].lat, longitude: remainingDropoffs[i].lng }
        );
        if (dist < nearestDist) {
          nearestDist = dist;
          nearestIdx = i;
        }
      }

      const nearest = remainingDropoffs.splice(nearestIdx, 1)[0];
      optimizedStops.push(nearest);
      currentPos = nearest;
    }

    // Convert to database format
    return optimizedStops.map((stop, idx) => ({
      poolRideId: poolRide.id,
      passengerId: stop.passengerId,
      stopType: stop.type,
      latitude: stop.lat,
      longitude: stop.lng,
      address: stop.address,
      sequenceOrder: idx,
    }));
  }

  /**
   * Confirm pool ride and notify driver
   */
  async confirmPoolRide(poolRideId: string): Promise<any> {
    const poolRide = await prisma.poolRide.update({
      where: { id: poolRideId },
      data: { status: PoolRideStatus.CONFIRMED },
      include: { passengers: true, stops: true },
    });

    // Update all passengers to confirmed
    await prisma.poolPassenger.updateMany({
      where: { poolRideId },
      data: { status: PassengerStatus.CONFIRMED },
    });

    // Emit event for driver matching
    await this.publishEvent('pool_ride_confirmed', {
      poolRideId,
      passengers: poolRide.passengers?.length ?? 0,
      stops: poolRide.stops,
      estimatedFare: poolRide.baseFare,
    });

    return poolRide;
  }

  /**
   * Assign driver to pool ride
   */
  async assignDriver(poolRideId: string, driverId: string): Promise<any> {
    const poolRide = await prisma.poolRide.update({
      where: { id: poolRideId },
      data: {
        driverId,
        status: PoolRideStatus.DRIVER_ASSIGNED,
        driverAcceptedAt: new Date(),
      },
      include: { passengers: true, stops: true },
    });

    // Notify all passengers
    for (const passenger of poolRide.passengers ?? []) {
      await this.publishEvent('driver_assigned', {
        riderId: passenger.riderId,
        poolRideId,
        driverId,
      });
    }

    return poolRide;
  }

  /**
   * Update passenger pickup status
   */
  async pickupPassenger(poolRideId: string, passengerId: string): Promise<any> {
    const passenger = await prisma.poolPassenger.update({
      where: { id: passengerId },
      data: {
        status: PassengerStatus.PICKED_UP,
        actualPickup: new Date(),
      },
    });

    // Check if all passengers picked up
    const poolRide = await prisma.poolRide.findUnique({
      where: { id: poolRideId },
      include: { passengers: true },
    });

    const allPickedUp = poolRide?.passengers?.every(
      (p: { status: PassengerStatus }) => p.status === PassengerStatus.PICKED_UP || p.status === PassengerStatus.DROPPED_OFF
    ) ?? false;

    if (allPickedUp && poolRide?.status !== PoolRideStatus.IN_PROGRESS) {
      await prisma.poolRide.update({
        where: { id: poolRideId },
        data: {
          status: PoolRideStatus.IN_PROGRESS,
          startedAt: new Date(),
        },
      });
    }

    return passenger;
  }

  /**
   * Drop off passenger
   */
  async dropoffPassenger(poolRideId: string, passengerId: string): Promise<any> {
    const passenger = await prisma.poolPassenger.update({
      where: { id: passengerId },
      data: {
        status: PassengerStatus.DROPPED_OFF,
        actualDropoff: new Date(),
      },
    });

    // Check if all passengers dropped off
    const poolRide = await prisma.poolRide.findUnique({
      where: { id: poolRideId },
      include: { passengers: true },
    });

    const allDroppedOff = poolRide?.passengers?.every(
      (p: { status: PassengerStatus }) => p.status === PassengerStatus.DROPPED_OFF
    ) ?? false;

    if (allDroppedOff) {
      await prisma.poolRide.update({
        where: { id: poolRideId },
        data: {
          status: PoolRideStatus.COMPLETED,
          completedAt: new Date(),
        },
      });
    }

    return passenger;
  }

  /**
   * Get pool ride details
   */
  async getPoolRide(poolRideId: string): Promise<any> {
    return prisma.poolRide.findUnique({
      where: { id: poolRideId },
      include: {
        passengers: true,
        stops: { orderBy: { sequenceOrder: 'asc' } },
      },
    });
  }

  /**
   * Calculate pool fare estimate
   */
  async calculatePoolFare(pickup: Location, dropoff: Location): Promise<number> {
    const distance = geolib.getDistance(
      { latitude: pickup.lat, longitude: pickup.lng },
      { latitude: dropoff.lat, longitude: dropoff.lng }
    );

    const baseFare = this.calculateBaseFare(distance);
    return baseFare * 0.7; // 30% pool discount
  }

  /**
   * Get pool savings estimate
   */
  async getPoolSavingsEstimate(pickup: Location, dropoff: Location): Promise<{
    soloFare: number;
    poolFare: number;
    savings: number;
    savingsPercentage: number;
  }> {
    const distance = geolib.getDistance(
      { latitude: pickup.lat, longitude: pickup.lng },
      { latitude: dropoff.lat, longitude: dropoff.lng }
    );

    const soloFare = this.calculateBaseFare(distance);
    const poolFare = soloFare * 0.7;

    return {
      soloFare,
      poolFare,
      savings: soloFare - poolFare,
      savingsPercentage: 30,
    };
  }

  // Helper methods
  private calculateBaseFare(distanceMeters: number): number {
    const baseFare = 300; // N300 base
    const perKmRate = 150; // N150 per km
    const distanceKm = distanceMeters / 1000;
    return Math.round(baseFare + distanceKm * perKmRate);
  }

  private async addRequestToGeoIndex(request: any): Promise<void> {
    await redis.geoadd(
      'pool_requests',
      request.pickupLng,
      request.pickupLat,
      request.id
    );
  }

  private async findNearbyRequests(lat: number, lng: number, radiusMeters: number): Promise<string[]> {
    const results = await redis.georadius(
      'pool_requests',
      lng,
      lat,
      radiusMeters,
      'm'
    );
    return results as string[];
  }

  private async storeCompatibility(
    request1Id: string,
    request2Id: string,
    compatibility: any
  ): Promise<void> {
    const [id1, id2] = [request1Id, request2Id].sort();
    await prisma.poolCompatibility.upsert({
      where: {
        request1Id_request2Id: { request1Id: id1, request2Id: id2 },
      },
      update: {
        compatibilityScore: compatibility.score,
        sharedDistance: compatibility.sharedDistance,
        totalDetour: compatibility.detourDistance,
        timeSavings: 0,
        routeOverlap: compatibility.score,
        pickupProximity: 1 - compatibility.pickupWalkDistance / MAX_SEARCH_RADIUS_METERS,
        dropoffProximity: 1 - compatibility.dropoffWalkDistance / MAX_SEARCH_RADIUS_METERS,
        timeCompatibility: 1,
        preferenceMatch: 1,
      },
      create: {
        request1Id: id1,
        request2Id: id2,
        compatibilityScore: compatibility.score,
        sharedDistance: compatibility.sharedDistance,
        totalDetour: compatibility.detourDistance,
        timeSavings: 0,
        routeOverlap: compatibility.score,
        pickupProximity: 1 - compatibility.pickupWalkDistance / MAX_SEARCH_RADIUS_METERS,
        dropoffProximity: 1 - compatibility.dropoffWalkDistance / MAX_SEARCH_RADIUS_METERS,
        timeCompatibility: 1,
        preferenceMatch: 1,
      },
    });
  }

  private async publishEvent(event: string, data: any): Promise<void> {
    await redis.publish('pooling_events', JSON.stringify({ event, data }));
  }
}

export const poolingService = new PoolingService();
