import Redis from 'ioredis';
import { config } from '../config/index';
import { logger } from '../config/logger';
import { Location, VehicleType } from './pricingService';

const redis = new Redis(config.redis.url);

// ===========================================
// TYPES
// ===========================================

export interface DemandZone {
  id: string;
  center: Location;
  radius: number; // km
  currentDemand: number;
  currentSupply: number;
  surgeMultiplier: number;
  lastUpdated: Date;
}

export interface PricingFactors {
  baseSurge: number;
  timeFactor: number;
  weatherFactor: number;
  eventFactor: number;
  historicalFactor: number;
  competitionFactor: number;
}

export interface DynamicPrice {
  baseMultiplier: number;
  adjustedMultiplier: number;
  factors: PricingFactors;
  confidence: number;
  validUntil: Date;
}

// ===========================================
// CONSTANTS
// ===========================================

// Time-based surge factors by hour (0-23)
const HOUR_FACTORS: number[] = [
  0.8, 0.7, 0.7, 0.7, 0.8, 0.9,  // 0-5: Night (low)
  1.1, 1.4, 1.5, 1.3, 1.1, 1.0,  // 6-11: Morning rush
  1.0, 1.0, 1.0, 1.1, 1.2, 1.5,  // 12-17: Afternoon/evening rush
  1.4, 1.3, 1.2, 1.1, 1.0, 0.9,  // 18-23: Evening
];

// Day of week factors (0=Sunday, 6=Saturday)
const DAY_FACTORS: number[] = [0.9, 1.0, 1.0, 1.0, 1.1, 1.3, 1.2];

// Weather condition factors
const WEATHER_FACTORS: Record<string, number> = {
  clear: 1.0,
  cloudy: 1.0,
  rain: 1.3,
  heavy_rain: 1.5,
  storm: 1.7,
  harmattan: 1.1,
};

// ===========================================
// DYNAMIC PRICING SERVICE
// ===========================================

class DynamicPricingService {
  /**
   * Calculate dynamic price for a location
   */
  async calculateDynamicPrice(
    location: Location,
    vehicleType: VehicleType = 'economy'
  ): Promise<DynamicPrice> {
    const now = new Date();
    const areaKey = this.getAreaKey(location);

    // Get all pricing factors
    const factors = await this.getPricingFactors(location, now);

    // Calculate base surge from supply/demand
    const baseSurge = await this.getSupplyDemandSurge(location);

    // Apply time-based adjustment
    const timeFactor = this.getTimeFactor(now);

    // Get weather factor
    const weatherFactor = await this.getWeatherFactor(location);

    // Get event factor (concerts, sports, etc.)
    const eventFactor = await this.getEventFactor(location, now);

    // Historical demand pattern
    const historicalFactor = await this.getHistoricalFactor(location, now);

    // Competition factor (if competitor prices available)
    const competitionFactor = await this.getCompetitionFactor(location, vehicleType);

    // Calculate weighted multiplier
    const adjustedMultiplier = this.calculateWeightedMultiplier({
      baseSurge,
      timeFactor,
      weatherFactor,
      eventFactor,
      historicalFactor,
      competitionFactor,
    });

    // Apply vehicle type modifier
    const vehicleModifier = this.getVehicleTypeModifier(vehicleType);
    const finalMultiplier = Math.min(
      adjustedMultiplier * vehicleModifier,
      config.pricing.maxSurgeMultiplier
    );

    // Calculate confidence based on data freshness
    const confidence = await this.calculateConfidence(location);

    // Cache the result
    const validUntil = new Date(now.getTime() + 5 * 60 * 1000); // 5 minutes
    await this.cacheDynamicPrice(areaKey, {
      baseMultiplier: baseSurge,
      adjustedMultiplier: finalMultiplier,
      factors: {
        baseSurge,
        timeFactor,
        weatherFactor,
        eventFactor,
        historicalFactor,
        competitionFactor,
      },
      confidence,
      validUntil,
    });

    return {
      baseMultiplier: baseSurge,
      adjustedMultiplier: Math.round(finalMultiplier * 10) / 10,
      factors: {
        baseSurge,
        timeFactor,
        weatherFactor,
        eventFactor,
        historicalFactor,
        competitionFactor,
      },
      confidence,
      validUntil,
    };
  }

  /**
   * Get supply/demand based surge
   */
  async getSupplyDemandSurge(location: Location): Promise<number> {
    const areaKey = this.getAreaKey(location);

    // Get current supply and demand from Redis
    const [supplyStr, demandStr] = await Promise.all([
      redis.get(`supply:${areaKey}`),
      redis.get(`demand:${areaKey}`),
    ]);

    const supply = parseInt(supplyStr || '10');
    const demand = parseInt(demandStr || '5');

    if (supply === 0) return config.pricing.maxSurgeMultiplier;

    const ratio = demand / supply;

    // Surge calculation based on demand/supply ratio
    if (ratio <= 0.5) return 1.0;
    if (ratio <= 0.8) return 1.0 + (ratio - 0.5) * 0.5;
    if (ratio <= 1.0) return 1.15 + (ratio - 0.8) * 1.0;
    if (ratio <= 1.5) return 1.35 + (ratio - 1.0) * 1.0;
    if (ratio <= 2.0) return 1.85 + (ratio - 1.5) * 0.6;

    return Math.min(2.15 + (ratio - 2.0) * 0.4, config.pricing.maxSurgeMultiplier);
  }

  /**
   * Get time-based factor
   */
  getTimeFactor(date: Date): number {
    const hour = date.getHours();
    const dayOfWeek = date.getDay();

    const hourFactor = HOUR_FACTORS[hour];
    const dayFactor = DAY_FACTORS[dayOfWeek];

    return (hourFactor + dayFactor) / 2;
  }

  /**
   * Get weather-based factor
   */
  async getWeatherFactor(location: Location): Promise<number> {
    const areaKey = this.getAreaKey(location);
    const weather = await redis.get(`weather:${areaKey}`);

    if (!weather) return 1.0;

    return WEATHER_FACTORS[weather] || 1.0;
  }

  /**
   * Get event-based factor
   */
  async getEventFactor(location: Location, date: Date): Promise<number> {
    const areaKey = this.getAreaKey(location);
    const eventKey = `event:${areaKey}:${date.toISOString().split('T')[0]}`;

    const eventData = await redis.hgetall(eventKey);

    if (!eventData || !eventData.impact) return 1.0;

    return parseFloat(eventData.impact);
  }

  /**
   * Get historical demand pattern factor
   */
  async getHistoricalFactor(location: Location, date: Date): Promise<number> {
    const areaKey = this.getAreaKey(location);
    const hour = date.getHours();
    const dayOfWeek = date.getDay();

    const histKey = `historical:${areaKey}:${dayOfWeek}:${hour}`;
    const histData = await redis.get(histKey);

    if (!histData) return 1.0;

    // Historical factor is stored as relative demand (0.5 = 50% of average, 2.0 = 200%)
    return Math.max(0.8, Math.min(parseFloat(histData), 1.5));
  }

  /**
   * Get competition factor
   */
  async getCompetitionFactor(location: Location, vehicleType: VehicleType): Promise<number> {
    const areaKey = this.getAreaKey(location);
    const compKey = `competition:${areaKey}:${vehicleType}`;

    const compData = await redis.get(compKey);

    if (!compData) return 1.0;

    // If competitors are cheaper, we might lower prices slightly
    // If competitors are more expensive, we can maintain or increase
    const competitorRatio = parseFloat(compData);

    if (competitorRatio < 0.9) return 0.95; // Competitors cheaper
    if (competitorRatio > 1.1) return 1.05; // Competitors more expensive

    return 1.0;
  }

  /**
   * Calculate weighted multiplier from all factors
   */
  calculateWeightedMultiplier(factors: PricingFactors): number {
    // Weights for each factor
    const weights = {
      baseSurge: 0.40,      // Supply/demand is most important
      timeFactor: 0.20,     // Time patterns
      weatherFactor: 0.15,  // Weather impact
      eventFactor: 0.10,    // Events
      historicalFactor: 0.10, // Historical patterns
      competitionFactor: 0.05, // Competition
    };

    // Calculate weighted average
    const weighted =
      factors.baseSurge * weights.baseSurge +
      factors.timeFactor * weights.timeFactor +
      factors.weatherFactor * weights.weatherFactor +
      factors.eventFactor * weights.eventFactor +
      factors.historicalFactor * weights.historicalFactor +
      factors.competitionFactor * weights.competitionFactor;

    // Normalize and apply smoothing
    return Math.max(1.0, weighted);
  }

  /**
   * Get vehicle type modifier
   */
  getVehicleTypeModifier(vehicleType: VehicleType): number {
    const modifiers: Record<VehicleType, number> = {
      economy: 1.0,
      comfort: 0.95, // Slight discount on surge for comfort
      premium: 0.90, // Premium customers expect less surge
      xl: 0.95,
      bike: 1.1, // Bikes more affected by weather/demand
      pool: 1.2, // Pool rides more price sensitive
    };

    return modifiers[vehicleType] || 1.0;
  }

  /**
   * Calculate confidence score for pricing
   */
  async calculateConfidence(location: Location): Promise<number> {
    const areaKey = this.getAreaKey(location);

    // Check data freshness
    const [supplyAge, demandAge, weatherAge] = await Promise.all([
      redis.ttl(`supply:${areaKey}`),
      redis.ttl(`demand:${areaKey}`),
      redis.ttl(`weather:${areaKey}`),
    ]);

    let confidence = 1.0;

    // Reduce confidence for stale data
    if (supplyAge < 0 || supplyAge > 300) confidence -= 0.2;
    if (demandAge < 0 || demandAge > 300) confidence -= 0.2;
    if (weatherAge < 0 || weatherAge > 3600) confidence -= 0.1;

    return Math.max(0.5, confidence);
  }

  /**
   * Cache dynamic price
   */
  async cacheDynamicPrice(areaKey: string, price: DynamicPrice): Promise<void> {
    await redis.setex(
      `dynamic_price:${areaKey}`,
      300, // 5 minutes
      JSON.stringify(price)
    );
  }

  /**
   * Get cached dynamic price
   */
  async getCachedDynamicPrice(location: Location): Promise<DynamicPrice | null> {
    const areaKey = this.getAreaKey(location);
    const cached = await redis.get(`dynamic_price:${areaKey}`);

    if (!cached) return null;

    const price = JSON.parse(cached) as DynamicPrice;

    // Check if still valid
    if (new Date(price.validUntil) < new Date()) return null;

    return price;
  }

  /**
   * Update supply count for an area
   */
  async updateSupply(location: Location, count: number): Promise<void> {
    const areaKey = this.getAreaKey(location);
    await redis.setex(`supply:${areaKey}`, 120, count.toString());

    logger.debug({ location, count }, 'Supply updated');
  }

  /**
   * Update demand count for an area
   */
  async updateDemand(location: Location, count: number): Promise<void> {
    const areaKey = this.getAreaKey(location);
    await redis.setex(`demand:${areaKey}`, 120, count.toString());

    logger.debug({ location, count }, 'Demand updated');
  }

  /**
   * Update weather for an area
   */
  async updateWeather(location: Location, condition: string): Promise<void> {
    const areaKey = this.getAreaKey(location);
    await redis.setex(`weather:${areaKey}`, 3600, condition);

    logger.debug({ location, condition }, 'Weather updated');
  }

  /**
   * Register an event that affects pricing
   */
  async registerEvent(params: {
    location: Location;
    date: Date;
    name: string;
    impact: number; // 1.0-2.0 multiplier
    startTime: Date;
    endTime: Date;
  }): Promise<void> {
    const areaKey = this.getAreaKey(params.location);
    const eventKey = `event:${areaKey}:${params.date.toISOString().split('T')[0]}`;

    await redis.hmset(eventKey, {
      name: params.name,
      impact: params.impact.toString(),
      startTime: params.startTime.toISOString(),
      endTime: params.endTime.toISOString(),
    });

    // Set expiry after event ends
    const ttl = Math.ceil((params.endTime.getTime() - Date.now()) / 1000);
    await redis.expire(eventKey, Math.max(ttl, 3600));

    logger.info({ params }, 'Event registered for pricing');
  }

  /**
   * Update historical demand pattern
   */
  async updateHistoricalPattern(
    location: Location,
    dayOfWeek: number,
    hour: number,
    demandFactor: number
  ): Promise<void> {
    const areaKey = this.getAreaKey(location);
    const histKey = `historical:${areaKey}:${dayOfWeek}:${hour}`;

    // Exponential moving average with existing data
    const existing = await redis.get(histKey);
    const alpha = 0.1; // Smoothing factor

    let newValue: number;
    if (existing) {
      const oldValue = parseFloat(existing);
      newValue = alpha * demandFactor + (1 - alpha) * oldValue;
    } else {
      newValue = demandFactor;
    }

    await redis.set(histKey, newValue.toString());
  }

  private getAreaKey(location: Location): string {
    // Round to ~1km precision for area-based pricing
    const lat = Math.round(location.lat * 100) / 100;
    const lng = Math.round(location.lng * 100) / 100;
    return `${lat}:${lng}`;
  }

  private async getPricingFactors(location: Location, date: Date): Promise<PricingFactors> {
    const [baseSurge, weatherFactor, eventFactor, historicalFactor, competitionFactor] = await Promise.all([
      this.getSupplyDemandSurge(location),
      this.getWeatherFactor(location),
      this.getEventFactor(location, date),
      this.getHistoricalFactor(location, date),
      this.getCompetitionFactor(location, 'economy'),
    ]);

    return {
      baseSurge,
      timeFactor: this.getTimeFactor(date),
      weatherFactor,
      eventFactor,
      historicalFactor,
      competitionFactor,
    };
  }
}

export const dynamicPricingService = new DynamicPricingService();
