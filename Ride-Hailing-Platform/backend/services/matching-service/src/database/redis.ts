import Redis from 'ioredis';
import { config } from '../config/index';
import { logger } from '../config/logger';
import { DriverLocation, DriverStatus, VehicleType, GeoSearchResult } from '../types/index';

// ===========================================
// REDIS CLIENT
// ===========================================
export const redis = new Redis(config.redis.url, {
  maxRetriesPerRequest: 3,
  retryStrategy(times: number) {
    const delay = Math.min(times * 50, 2000);
    return delay;
  },
});

redis.on('connect', () => {
  logger.info('Redis connected');
});

redis.on('error', (err: Error) => {
  logger.error({ err }, 'Redis error');
});

// ===========================================
// REDIS KEYS
// ===========================================
const KEYS = {
  DRIVER_LOCATIONS: 'drivers:locations',
  DRIVER_INFO: (driverId: string) => `driver:${driverId}:info`,
  DRIVER_STATUS: (driverId: string) => `driver:${driverId}:status`,
  AVAILABLE_DRIVERS: 'drivers:available',
  DRIVERS_BY_TYPE: (type: VehicleType) => `drivers:type:${type}`,
  PENDING_MATCHES: 'matching:pending',
  MATCH_REQUESTS: (rideId: string) => `matching:ride:${rideId}`,
};

// ===========================================
// DRIVER LOCATION MANAGEMENT
// ===========================================
export const driverLocationStore = {
  /**
   * Update driver's location in Redis GEO
   */
  async updateLocation(driver: DriverLocation): Promise<void> {
    const pipeline = redis.pipeline();

    // Update geo location
    pipeline.geoadd(
      KEYS.DRIVER_LOCATIONS,
      driver.location.lng,
      driver.location.lat,
      driver.driverId
    );

    // Store driver info
    pipeline.hset(
      KEYS.DRIVER_INFO(driver.driverId),
      'lat', driver.location.lat.toString(),
      'lng', driver.location.lng.toString(),
      'heading', (driver.heading || 0).toString(),
      'speed', (driver.speed || 0).toString(),
      'status', driver.status,
      'vehicleType', driver.vehicleType,
      'timestamp', driver.timestamp.toISOString()
    );
    pipeline.expire(KEYS.DRIVER_INFO(driver.driverId), 300); // 5 min TTL

    // Update availability sets
    if (driver.status === DriverStatus.ONLINE) {
      pipeline.sadd(KEYS.AVAILABLE_DRIVERS, driver.driverId);
      pipeline.sadd(KEYS.DRIVERS_BY_TYPE(driver.vehicleType), driver.driverId);
    } else {
      pipeline.srem(KEYS.AVAILABLE_DRIVERS, driver.driverId);
      pipeline.srem(KEYS.DRIVERS_BY_TYPE(driver.vehicleType), driver.driverId);
    }

    await pipeline.exec();
  },

  /**
   * Remove driver from all location tracking
   */
  async removeDriver(driverId: string): Promise<void> {
    const pipeline = redis.pipeline();

    pipeline.zrem(KEYS.DRIVER_LOCATIONS, driverId);
    pipeline.del(KEYS.DRIVER_INFO(driverId));
    pipeline.srem(KEYS.AVAILABLE_DRIVERS, driverId);

    // Remove from all vehicle type sets
    for (const type of Object.values(VehicleType)) {
      pipeline.srem(KEYS.DRIVERS_BY_TYPE(type), driverId);
    }

    await pipeline.exec();
  },

  /**
   * Find drivers within radius of a location
   */
  async findNearbyDrivers(
    lat: number,
    lng: number,
    radiusKm: number,
    options?: {
      vehicleType?: VehicleType;
      limit?: number;
      excludeDrivers?: string[];
    }
  ): Promise<GeoSearchResult[]> {
    // Get all drivers within radius with distances
    const results = await redis.georadius(
      KEYS.DRIVER_LOCATIONS,
      lng,
      lat,
      radiusKm,
      'km',
      'WITHCOORD',
      'WITHDIST',
      'ASC',
      'COUNT',
      options?.limit || 50
    ) as any[];

    if (!results || results.length === 0) {
      return [];
    }

    // Parse results
    const drivers: GeoSearchResult[] = results.map((r: any) => ({
      key: r[0],
      distance: parseFloat(r[1]),
      coordinates: {
        longitude: parseFloat(r[2][0]),
        latitude: parseFloat(r[2][1]),
      },
    }));

    // Filter by availability and vehicle type
    const availableDrivers = await redis.smembers(KEYS.AVAILABLE_DRIVERS);
    const availableSet = new Set(availableDrivers);

    let filtered = drivers.filter((d) => availableSet.has(d.key));

    // Filter by vehicle type if specified
    if (options?.vehicleType) {
      const typeDrivers = await redis.smembers(KEYS.DRIVERS_BY_TYPE(options.vehicleType));
      const typeSet = new Set(typeDrivers);
      filtered = filtered.filter((d) => typeSet.has(d.key));
    }

    // Exclude specific drivers
    if (options?.excludeDrivers && options.excludeDrivers.length > 0) {
      const excludeSet = new Set(options.excludeDrivers);
      filtered = filtered.filter((d) => !excludeSet.has(d.key));
    }

    return filtered;
  },

  /**
   * Get driver info from cache
   */
  async getDriverInfo(driverId: string): Promise<DriverLocation | null> {
    const info = await redis.hgetall(KEYS.DRIVER_INFO(driverId));

    if (!info || !info.lat) {
      return null;
    }

    return {
      driverId,
      location: {
        lat: parseFloat(info.lat),
        lng: parseFloat(info.lng),
      },
      heading: parseFloat(info.heading) || undefined,
      speed: parseFloat(info.speed) || undefined,
      status: info.status as DriverStatus,
      vehicleType: info.vehicleType as VehicleType,
      timestamp: new Date(info.timestamp),
    };
  },

  /**
   * Get count of available drivers in area
   */
  async getAvailableCount(lat: number, lng: number, radiusKm: number): Promise<number> {
    const drivers = await this.findNearbyDrivers(lat, lng, radiusKm);
    return drivers.length;
  },

  /**
   * Get counts by vehicle type
   */
  async getCountsByVehicleType(
    lat: number,
    lng: number,
    radiusKm: number
  ): Promise<Record<VehicleType, number>> {
    const counts: Record<VehicleType, number> = {
      [VehicleType.ECONOMY]: 0,
      [VehicleType.COMFORT]: 0,
      [VehicleType.PREMIUM]: 0,
      [VehicleType.XL]: 0,
      [VehicleType.BIKE]: 0,
      [VehicleType.POOL]: 0,
    };

    for (const type of Object.values(VehicleType)) {
      const drivers = await this.findNearbyDrivers(lat, lng, radiusKm, {
        vehicleType: type,
      });
      counts[type] = drivers.length;
    }

    return counts;
  },

  /**
   * Update driver status
   */
  async updateDriverStatus(driverId: string, status: DriverStatus): Promise<void> {
    await redis.hset(KEYS.DRIVER_INFO(driverId), 'status', status);

    if (status === DriverStatus.ONLINE) {
      await redis.sadd(KEYS.AVAILABLE_DRIVERS, driverId);
    } else {
      await redis.srem(KEYS.AVAILABLE_DRIVERS, driverId);
    }
  },
};

// ===========================================
// MATCH REQUEST MANAGEMENT
// ===========================================
export const matchStore = {
  /**
   * Store pending match request
   */
  async storePendingMatch(
    rideId: string,
    data: {
      riderId: string;
      pickup: { lat: number; lng: number };
      dropoff: { lat: number; lng: number };
      vehicleType: VehicleType;
      notifiedDrivers: string[];
      createdAt: Date;
    }
  ): Promise<void> {
    await redis.setex(
      KEYS.MATCH_REQUESTS(rideId),
      300, // 5 min TTL
      JSON.stringify(data)
    );
  },

  /**
   * Get pending match request
   */
  async getPendingMatch(rideId: string): Promise<any | null> {
    const data = await redis.get(KEYS.MATCH_REQUESTS(rideId));
    return data ? JSON.parse(data) : null;
  },

  /**
   * Remove pending match
   */
  async removePendingMatch(rideId: string): Promise<void> {
    await redis.del(KEYS.MATCH_REQUESTS(rideId));
  },

  /**
   * Add driver to notified list for a ride
   */
  async addNotifiedDriver(rideId: string, driverId: string): Promise<void> {
    const match = await this.getPendingMatch(rideId);
    if (match) {
      match.notifiedDrivers = match.notifiedDrivers || [];
      match.notifiedDrivers.push(driverId);
      await this.storePendingMatch(rideId, match);
    }
  },
};

export async function disconnectRedis(): Promise<void> {
  await redis.quit();
  logger.info('Redis disconnected');
}
