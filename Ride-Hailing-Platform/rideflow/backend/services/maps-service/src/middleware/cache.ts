import { Request, Response, NextFunction } from 'express';
import Redis from 'ioredis';
import { LatLng } from '../types/maps';
import { logger } from '../config/logger';

const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

// ============================================
// CACHE TTL CONFIGURATION
// ============================================

export const CACHE_TTL = {
  geocoding: 24 * 60 * 60,      // 24 hours
  reverseGeocode: 24 * 60 * 60, // 24 hours
  routes: 60 * 60,              // 1 hour
  distanceMatrix: 60 * 60,      // 1 hour
  eta: 5 * 60,                  // 5 minutes
  places: 60 * 60,              // 1 hour
  placeDetails: 24 * 60 * 60,   // 24 hours
  autocomplete: 30 * 60,        // 30 minutes
  traffic: 2 * 60,              // 2 minutes
};

// ============================================
// CACHE KEY GENERATION
// ============================================

export class CacheKeyGenerator {
  static geocoding(address: string, language?: string, region?: string): string {
    const normalized = address.toLowerCase().trim().replace(/\s+/g, ' ');
    const parts = [normalized];
    if (language) parts.push(language);
    if (region) parts.push(region);
    return `maps:geocode:${this.hash(parts.join(':'))}`;
  }

  static reverseGeocode(location: LatLng, language?: string): string {
    // Round coordinates to 5 decimal places (~1.1m precision)
    const lat = location.lat.toFixed(5);
    const lng = location.lng.toFixed(5);
    const parts = [`${lat},${lng}`];
    if (language) parts.push(language);
    return `maps:reverse:${this.hash(parts.join(':'))}`;
  }

  static route(origin: LatLng, destination: LatLng, options?: any): string {
    const data = {
      origin: this.roundCoordinates(origin),
      destination: this.roundCoordinates(destination),
      mode: options?.mode,
      waypoints: options?.waypoints?.map((wp: LatLng) => this.roundCoordinates(wp)),
      avoidTolls: options?.avoidTolls,
      avoidHighways: options?.avoidHighways,
    };
    return `maps:route:${this.hash(JSON.stringify(data))}`;
  }

  static distanceMatrix(origins: LatLng[], destinations: LatLng[], mode?: string): string {
    const data = {
      origins: origins.map(o => this.roundCoordinates(o)),
      destinations: destinations.map(d => this.roundCoordinates(d)),
      mode,
    };
    return `maps:matrix:${this.hash(JSON.stringify(data))}`;
  }

  static eta(origin: LatLng, destination: LatLng, mode?: string): string {
    const data = {
      origin: this.roundCoordinates(origin),
      destination: this.roundCoordinates(destination),
      mode,
    };
    return `maps:eta:${this.hash(JSON.stringify(data))}`;
  }

  static places(query: string, location?: LatLng, radius?: number, type?: string): string {
    const data = {
      query: query.toLowerCase().trim(),
      location: location ? this.roundCoordinates(location) : undefined,
      radius,
      type,
    };
    return `maps:places:${this.hash(JSON.stringify(data))}`;
  }

  static placeDetails(placeId: string): string {
    return `maps:place:${placeId}`;
  }

  static autocomplete(input: string, location?: LatLng): string {
    const data = {
      input: input.toLowerCase().trim(),
      location: location ? this.roundCoordinates(location) : undefined,
    };
    return `maps:autocomplete:${this.hash(JSON.stringify(data))}`;
  }

  static traffic(location: LatLng, radius?: number): string {
    const data = {
      location: this.roundCoordinates(location),
      radius,
    };
    return `maps:traffic:${this.hash(JSON.stringify(data))}`;
  }

  // Helper methods
  private static roundCoordinates(coord: LatLng): { lat: string; lng: string } {
    return {
      lat: coord.lat.toFixed(5),
      lng: coord.lng.toFixed(5),
    };
  }

  private static hash(str: string): string {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32bit integer
    }
    return Math.abs(hash).toString(36);
  }
}

// ============================================
// CACHE MIDDLEWARE
// ============================================

export function cacheMiddleware(ttl: number = 300) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    // Skip cache for non-GET requests
    if (req.method !== 'GET' && req.method !== 'POST') {
      next();
      return;
    }

    // Generate cache key based on route and params
    const cacheKey = generateRequestCacheKey(req);

    // Check if caching is disabled
    const noCache = req.headers['cache-control'] === 'no-cache' || req.query.nocache === 'true';

    if (noCache) {
      next();
      return;
    }

    try {
      // Try to get cached response
      const cached = await redis.get(cacheKey);

      if (cached) {
        const data = JSON.parse(cached);
        res.setHeader('X-Cache', 'HIT');
        res.setHeader('X-Cache-Key', cacheKey);
        res.json(data);
        return;
      }

      // Store original json method
      const originalJson = res.json.bind(res);

      // Override json method to cache response
      res.json = function (body: any): Response {
        // Only cache successful responses
        if (res.statusCode >= 200 && res.statusCode < 300) {
          redis.setex(cacheKey, ttl, JSON.stringify(body)).catch(err => {
            logger.error({ error: err }, 'Cache set error');
          });
        }

        res.setHeader('X-Cache', 'MISS');
        res.setHeader('X-Cache-Key', cacheKey);
        return originalJson(body);
      };

      next();
    } catch (error) {
      logger.error({ error }, 'Cache middleware error');
      next();
    }
  };
}

// ============================================
// CACHE UTILITIES
// ============================================

export class CacheManager {
  // Get from cache
  static async get<T>(key: string): Promise<T | null> {
    try {
      const cached = await redis.get(key);
      if (!cached) return null;
      return JSON.parse(cached) as T;
    } catch (error) {
      logger.error({ error }, 'Cache get error');
      return null;
    }
  }

  // Set in cache
  static async set(key: string, value: any, ttl: number): Promise<void> {
    try {
      await redis.setex(key, ttl, JSON.stringify(value));
    } catch (error) {
      logger.error({ error }, 'Cache set error');
    }
  }

  // Delete from cache
  static async delete(key: string): Promise<void> {
    try {
      await redis.del(key);
    } catch (error) {
      logger.error({ error }, 'Cache delete error');
    }
  }

  // Delete multiple keys by pattern
  static async deletePattern(pattern: string): Promise<number> {
    try {
      const keys = await redis.keys(pattern);
      if (keys.length === 0) return 0;
      return await redis.del(...keys);
    } catch (error) {
      logger.error({ error }, 'Cache delete pattern error');
      return 0;
    }
  }

  // Clear all geocoding cache
  static async clearGeocodingCache(): Promise<number> {
    return this.deletePattern('maps:geocode:*');
  }

  // Clear all routing cache
  static async clearRoutingCache(): Promise<number> {
    return this.deletePattern('maps:route:*');
  }

  // Clear all places cache
  static async clearPlacesCache(): Promise<number> {
    return this.deletePattern('maps:places:*');
  }

  // Clear all cache
  static async clearAll(): Promise<number> {
    return this.deletePattern('maps:*');
  }

  // Get cache stats
  static async getStats(): Promise<{
    keys: number;
    memory: string;
    geocodingKeys: number;
    routingKeys: number;
    placesKeys: number;
  }> {
    try {
      const allKeys = await redis.keys('maps:*');
      const geocodingKeys = await redis.keys('maps:geocode:*');
      const routingKeys = await redis.keys('maps:route:*');
      const placesKeys = await redis.keys('maps:places:*');
      const info = await redis.info('memory');

      // Parse memory usage
      const memoryMatch = info.match(/used_memory_human:(\S+)/);
      const memory = memoryMatch ? memoryMatch[1] : 'unknown';

      return {
        keys: allKeys.length,
        memory,
        geocodingKeys: geocodingKeys.length,
        routingKeys: routingKeys.length,
        placesKeys: placesKeys.length,
      };
    } catch (error) {
      logger.error({ error }, 'Cache stats error');
      return {
        keys: 0,
        memory: 'unknown',
        geocodingKeys: 0,
        routingKeys: 0,
        placesKeys: 0,
      };
    }
  }

  // Warm up cache with common queries
  static async warmUp(commonQueries: Array<{ type: string; data: any }>): Promise<void> {
    logger.info({}, 'Warming up cache with common queries...');

    for (const query of commonQueries) {
      try {
        // Implementation depends on the service
        // This is a placeholder for cache warming logic
        logger.debug({ type: query.type }, 'Warming up query');
      } catch (error) {
        logger.error({ error, type: query.type }, 'Cache warmup error');
      }
    }

    logger.info({}, 'Cache warmup completed');
  }
}

// ============================================
// HELPER FUNCTIONS
// ============================================

function generateRequestCacheKey(req: Request): string {
  const path = req.path.replace(/\//g, ':');
  const method = req.method;

  // Include query params and body in cache key
  const params = {
    ...req.query,
    ...(req.body || {}),
  };

  // Remove sensitive or dynamic fields
  delete params.nocache;
  delete params.timestamp;

  const paramsHash = CacheKeyGenerator['hash'](JSON.stringify(params));

  return `maps:request:${method}${path}:${paramsHash}`;
}

// Export Redis instance for direct use
export { redis };
