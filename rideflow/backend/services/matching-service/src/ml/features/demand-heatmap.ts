/**
 * Geographic Demand Heatmap Feature Store
 *
 * Tracks and stores geographic demand patterns using geohashing
 */

import Redis from 'ioredis';
import { logger } from '../../config/logger';
import * as geohash from 'ngeohash';

export interface DemandCell {
  geohash: string;
  latitude: number;
  longitude: number;
  requestCount: number;
  fulfilledCount: number;
  avgWaitTime: number; // minutes
  avgDriverDistance: number; // km
  demandScore: number; // 0-1
  supplyScore: number; // 0-1, ratio of available drivers
  surgeMultiplier: number;
  timestamp: Date;
}

export interface HeatmapMetrics {
  totalCells: number;
  highDemandCells: number;
  lowSupplyCells: number;
  avgDemandScore: number;
  avgSurgeMultiplier: number;
}

export class DemandHeatmapStore {
  private redis: Redis;
  private readonly HEATMAP_PREFIX = 'demand:heatmap';
  private readonly CELL_TTL = 3600; // 1 hour
  private readonly GEOHASH_PRECISION = 6; // ~1.2km x 0.6km cells

  constructor(redis: Redis) {
    this.redis = redis;
  }

  /**
   * Update demand for a location
   */
  async updateDemand(
    latitude: number,
    longitude: number,
    fulfilled: boolean,
    waitTime?: number,
    driverDistance?: number
  ): Promise<void> {
    const hash = geohash.encode(latitude, longitude, this.GEOHASH_PRECISION);
    const key = `${this.HEATMAP_PREFIX}:${hash}`;

    // Get existing cell or create new
    const existing = await this.getDemandCell(hash);
    const cell: DemandCell = existing || {
      geohash: hash,
      latitude,
      longitude,
      requestCount: 0,
      fulfilledCount: 0,
      avgWaitTime: 0,
      avgDriverDistance: 0,
      demandScore: 0,
      supplyScore: 0.5,
      surgeMultiplier: 1.0,
      timestamp: new Date(),
    };

    // Update metrics
    cell.requestCount++;
    if (fulfilled) cell.fulfilledCount++;

    // Update running averages
    if (waitTime !== undefined) {
      const n = cell.fulfilledCount;
      cell.avgWaitTime = ((cell.avgWaitTime * (n - 1)) + waitTime) / n;
    }

    if (driverDistance !== undefined) {
      const n = cell.fulfilledCount;
      cell.avgDriverDistance = ((cell.avgDriverDistance * (n - 1)) + driverDistance) / n;
    }

    // Calculate demand score (0-1)
    // High demand = many requests, long wait times, far drivers
    const waitTimeScore = Math.min(cell.avgWaitTime / 15, 1); // Normalize to 15 min
    const distanceScore = Math.min(cell.avgDriverDistance / 5, 1); // Normalize to 5 km
    const fulfillmentScore = cell.requestCount > 0 ? 1 - (cell.fulfilledCount / cell.requestCount) : 0;

    cell.demandScore = (waitTimeScore * 0.4 + distanceScore * 0.3 + fulfillmentScore * 0.3);

    // Update supply score (calculated separately from driver availability)
    cell.supplyScore = await this.calculateSupplyScore(hash);

    // Calculate surge multiplier based on demand/supply ratio
    cell.surgeMultiplier = this.calculateSurgeMultiplier(cell.demandScore, cell.supplyScore);

    cell.timestamp = new Date();

    await this.redis.setex(key, this.CELL_TTL, JSON.stringify(cell));

    // Update aggregated statistics
    await this.updateAggregatedStats(hash, cell);

    logger.debug('Demand updated', {
      geohash: hash,
      demandScore: cell.demandScore,
      surgeMultiplier: cell.surgeMultiplier,
    });
  }

  /**
   * Get demand cell by geohash
   */
  async getDemandCell(geohash: string): Promise<DemandCell | null> {
    const key = `${this.HEATMAP_PREFIX}:${geohash}`;
    const data = await this.redis.get(key);

    if (!data) return null;

    return JSON.parse(data);
  }

  /**
   * Get demand score for location
   */
  async getDemandScore(latitude: number, longitude: number): Promise<number> {
    const hash = geohash.encode(latitude, longitude, this.GEOHASH_PRECISION);
    const cell = await this.getDemandCell(hash);

    return cell?.demandScore || 0.5; // Default to medium demand
  }

  /**
   * Get surge multiplier for location
   */
  async getSurgeMultiplier(latitude: number, longitude: number): Promise<number> {
    const hash = geohash.encode(latitude, longitude, this.GEOHASH_PRECISION);
    const cell = await this.getDemandCell(hash);

    return cell?.surgeMultiplier || 1.0;
  }

  /**
   * Update driver count in cell (for supply calculation)
   */
  async updateDriverCount(latitude: number, longitude: number, count: number): Promise<void> {
    const hash = geohash.encode(latitude, longitude, this.GEOHASH_PRECISION);
    const key = `${this.HEATMAP_PREFIX}:drivers:${hash}`;

    await this.redis.setex(key, 300, count.toString()); // 5 min TTL
  }

  /**
   * Calculate supply score for cell
   */
  private async calculateSupplyScore(cellHash: string): Promise<number> {
    const key = `${this.HEATMAP_PREFIX}:drivers:${cellHash}`;
    const count = await this.redis.get(key);

    if (!count) return 0.5;

    const driverCount = parseInt(count, 10);

    // Get nearby cells for better estimate
    const neighbors = geohash.neighbors(cellHash);
    const neighborCounts = await Promise.all(
      Object.values(neighbors).map(async (neighborHash) => {
        const nKey = `${this.HEATMAP_PREFIX}:drivers:${neighborHash}`;
        const nCount = await this.redis.get(nKey);
        return nCount ? parseInt(nCount, 10) : 0;
      })
    );

    const totalDrivers = driverCount + neighborCounts.reduce((sum, c) => sum + c, 0);

    // Normalize to 0-1 score (assuming 10+ drivers is good supply)
    return Math.min(totalDrivers / 10, 1);
  }

  /**
   * Calculate surge multiplier based on demand and supply
   */
  private calculateSurgeMultiplier(demandScore: number, supplyScore: number): number {
    if (supplyScore === 0) return 3.0; // Max surge

    const ratio = demandScore / supplyScore;

    // Map ratio to surge multiplier (1.0 to 3.0)
    let surge = 1.0;

    if (ratio > 2.0) surge = 3.0;
    else if (ratio > 1.5) surge = 2.5;
    else if (ratio > 1.2) surge = 2.0;
    else if (ratio > 1.0) surge = 1.5;
    else if (ratio > 0.8) surge = 1.2;

    return surge;
  }

  /**
   * Update aggregated statistics
   */
  private async updateAggregatedStats(cellHash: string, cell: DemandCell): Promise<void> {
    const pipeline = this.redis.pipeline();

    // Store in sorted set by demand score
    pipeline.zadd('demand:ranking:score', cell.demandScore, cellHash);

    // Store in sorted set by surge multiplier
    pipeline.zadd('demand:ranking:surge', cell.surgeMultiplier, cellHash);

    await pipeline.exec();
  }

  /**
   * Get high demand areas
   */
  async getHighDemandAreas(threshold: number = 0.7, limit: number = 50): Promise<DemandCell[]> {
    const hashes = await this.redis.zrangebyscore(
      'demand:ranking:score',
      threshold,
      '+inf',
      'LIMIT', 0, limit
    );

    const cells = await Promise.all(
      hashes.map(hash => this.getDemandCell(hash))
    );

    return cells.filter((cell): cell is DemandCell => cell !== null);
  }

  /**
   * Get surge areas
   */
  async getSurgeAreas(minSurge: number = 1.5, limit: number = 50): Promise<DemandCell[]> {
    const hashes = await this.redis.zrangebyscore(
      'demand:ranking:surge',
      minSurge,
      '+inf',
      'LIMIT', 0, limit
    );

    const cells = await Promise.all(
      hashes.map(hash => this.getDemandCell(hash))
    );

    return cells.filter((cell): cell is DemandCell => cell !== null);
  }

  /**
   * Get cells in bounding box
   */
  async getCellsInBoundingBox(
    minLat: number,
    maxLat: number,
    minLng: number,
    maxLng: number
  ): Promise<DemandCell[]> {
    const boxes = geohash.bboxes(minLat, minLng, maxLat, maxLng, this.GEOHASH_PRECISION);

    const cells = await Promise.all(
      boxes.map(hash => this.getDemandCell(hash))
    );

    return cells.filter((cell): cell is DemandCell => cell !== null);
  }

  /**
   * Get nearby cells within radius
   */
  async getNearbyCells(latitude: number, longitude: number, radiusKm: number): Promise<DemandCell[]> {
    const centerHash = geohash.encode(latitude, longitude, this.GEOHASH_PRECISION);

    // Get all neighbor cells at various distances
    const hashes = new Set<string>([centerHash]);
    const neighbors = geohash.neighbors(centerHash);
    Object.values(neighbors).forEach(hash => hashes.add(hash));

    const cells = await Promise.all(
      Array.from(hashes).map(hash => this.getDemandCell(hash))
    );

    // Filter by actual distance
    return cells.filter((cell): cell is DemandCell => {
      if (!cell) return false;

      const distance = this.calculateDistance(
        latitude,
        longitude,
        cell.latitude,
        cell.longitude
      );

      return distance <= radiusKm;
    });
  }

  /**
   * Calculate distance between two points (Haversine formula)
   */
  private calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371; // Earth's radius in km
    const dLat = this.toRad(lat2 - lat1);
    const dLon = this.toRad(lon2 - lon1);

    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(this.toRad(lat1)) *
      Math.cos(this.toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  /**
   * Convert degrees to radians
   */
  private toRad(degrees: number): number {
    return degrees * (Math.PI / 180);
  }

  /**
   * Get heatmap metrics
   */
  async getHeatmapMetrics(): Promise<HeatmapMetrics> {
    const [totalCells, highDemandCells, avgDemand, avgSurge] = await Promise.all([
      this.redis.zcard('demand:ranking:score'),
      this.redis.zcount('demand:ranking:score', 0.7, '+inf'),
      this.getAverageDemand(),
      this.getAverageSurge(),
    ]);

    const lowSupplyCells = await this.redis.zcount('demand:ranking:surge', 1.5, '+inf');

    return {
      totalCells,
      highDemandCells,
      lowSupplyCells,
      avgDemandScore: avgDemand,
      avgSurgeMultiplier: avgSurge,
    };
  }

  /**
   * Get average demand score
   */
  private async getAverageDemand(): Promise<number> {
    const cells = await this.redis.zrange('demand:ranking:score', 0, -1, 'WITHSCORES');

    if (cells.length === 0) return 0;

    let sum = 0;
    for (let i = 1; i < cells.length; i += 2) {
      sum += parseFloat(cells[i]);
    }

    return sum / (cells.length / 2);
  }

  /**
   * Get average surge multiplier
   */
  private async getAverageSurge(): Promise<number> {
    const cells = await this.redis.zrange('demand:ranking:surge', 0, -1, 'WITHSCORES');

    if (cells.length === 0) return 1.0;

    let sum = 0;
    for (let i = 1; i < cells.length; i += 2) {
      sum += parseFloat(cells[i]);
    }

    return sum / (cells.length / 2);
  }

  /**
   * Clear old cells
   */
  async clearOldCells(): Promise<number> {
    const pattern = `${this.HEATMAP_PREFIX}:*`;
    const keys = await this.redis.keys(pattern);

    let deletedCount = 0;

    for (const key of keys) {
      const ttl = await this.redis.ttl(key);
      if (ttl === -1) {
        // No TTL set, delete it
        await this.redis.del(key);
        deletedCount++;
      }
    }

    logger.info('Old heatmap cells cleared', { deletedCount });
    return deletedCount;
  }
}
