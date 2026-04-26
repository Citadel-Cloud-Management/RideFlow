import { getDistance } from 'geolib';
import Redis from 'ioredis';
import { config } from '../config/index';
import { logger } from '../config/logger';

const redis = new Redis(config.redis.url);

export type VehicleType = 'economy' | 'comfort' | 'premium' | 'xl' | 'bike' | 'pool';

export interface Location {
  lat: number;
  lng: number;
}

export interface FareEstimate {
  vehicleType: VehicleType;
  estimatedFare: number;
  platformFee: number;        // Platform commission from the ride
  driverEarnings: number;     // Driver's earnings after platform fee
  estimatedDuration: number;
  estimatedDistance: number;
  currency: string;
  surgeMultiplier: number;
  breakdown: {
    baseFare: number;
    distanceFare: number;
    timeFare: number;
    surgeFee: number;
    bookingFee: number;
    taxes: number;
  };
}

export interface PromoResult {
  valid: boolean;
  discount: number;
  newFare: number;
  message: string;
}

// Average speeds by vehicle type (km/h)
const AVERAGE_SPEEDS: Record<VehicleType, number> = {
  economy: 30,
  comfort: 30,
  premium: 35,
  xl: 28,
  bike: 40,
  pool: 25,
};

class PricingService {
  /**
   * Calculate fare estimates for all vehicle types
   */
  async getEstimates(
    pickup: Location,
    dropoff: Location,
    vehicleTypes: VehicleType[]
  ): Promise<FareEstimate[]> {
    // Calculate distance (meters)
    const distanceMeters = getDistance(
      { latitude: pickup.lat, longitude: pickup.lng },
      { latitude: dropoff.lat, longitude: dropoff.lng }
    );
    const distanceKm = distanceMeters / 1000;

    // Get surge multiplier for pickup location
    const surgeMultiplier = await this.getSurgeMultiplier(pickup);

    const estimates: FareEstimate[] = [];

    for (const vehicleType of vehicleTypes) {
      const estimate = this.calculateFare(
        vehicleType,
        distanceKm,
        distanceMeters,
        surgeMultiplier
      );
      estimates.push(estimate);
    }

    return estimates;
  }

  /**
   * Calculate fare for a specific vehicle type
   */
  private calculateFare(
    vehicleType: VehicleType,
    distanceKm: number,
    distanceMeters: number,
    surgeMultiplier: number
  ): FareEstimate {
    const baseFare = config.pricing.baseFares[vehicleType];
    const perKmRate = config.pricing.perKmRates[vehicleType];
    const perMinuteRate = config.pricing.perMinuteRate;

    // Estimate duration based on average speed
    const averageSpeed = AVERAGE_SPEEDS[vehicleType];
    const estimatedMinutes = (distanceKm / averageSpeed) * 60;
    const estimatedSeconds = Math.round(estimatedMinutes * 60);

    // Calculate fare components
    const distanceFare = Math.round(distanceKm * perKmRate);
    const timeFare = Math.round(estimatedMinutes * perMinuteRate);
    const subtotal = baseFare + distanceFare + timeFare;

    // Apply surge
    const surgeFee = surgeMultiplier > 1 ? Math.round(subtotal * (surgeMultiplier - 1)) : 0;
    const bookingFee = config.pricing.bookingFee;

    // Calculate total
    let totalFare = subtotal + surgeFee + bookingFee;

    // Apply minimum fare
    totalFare = Math.max(totalFare, config.pricing.minFare);

    // Calculate platform fee and driver earnings
    const platformFee = Math.round(totalFare * config.pricing.platformCommissionRate * 100) / 100;
    const driverEarnings = Math.round((totalFare - platformFee) * 100) / 100;

    return {
      vehicleType,
      estimatedFare: totalFare,
      platformFee,
      driverEarnings,
      estimatedDuration: estimatedSeconds,
      estimatedDistance: distanceMeters,
      currency: 'NGN',
      surgeMultiplier,
      breakdown: {
        baseFare,
        distanceFare,
        timeFare,
        surgeFee,
        bookingFee,
        taxes: 0,
      },
    };
  }

  /**
   * Calculate actual fare after ride completion
   */
  async calculateActualFare(params: {
    rideId: string;
    estimatedFare: number;
    actualDistance: number;
    actualDuration: number;
    surgeMultiplier: number;
    vehicleType?: VehicleType;
  }): Promise<number> {
    const {
      estimatedFare,
      actualDistance,
      actualDuration,
      surgeMultiplier,
      vehicleType = 'economy',
    } = params;

    const distanceKm = actualDistance / 1000;
    const durationMinutes = actualDuration / 60;

    const baseFare = config.pricing.baseFares[vehicleType];
    const perKmRate = config.pricing.perKmRates[vehicleType];
    const perMinuteRate = config.pricing.perMinuteRate;

    const distanceFare = Math.round(distanceKm * perKmRate);
    const timeFare = Math.round(durationMinutes * perMinuteRate);
    const subtotal = baseFare + distanceFare + timeFare;

    const surgeFee = surgeMultiplier > 1 ? Math.round(subtotal * (surgeMultiplier - 1)) : 0;
    const bookingFee = config.pricing.bookingFee;

    let actualFare = subtotal + surgeFee + bookingFee;
    actualFare = Math.max(actualFare, config.pricing.minFare);

    // Don't charge more than 20% over estimate
    const maxFare = Math.round(estimatedFare * 1.2);
    actualFare = Math.min(actualFare, maxFare);

    logger.info({ estimatedFare, actualFare, distanceKm, durationMinutes }, 'Actual fare calculated');

    return actualFare;
  }

  /**
   * Get surge multiplier for a location
   */
  async getSurgeMultiplier(location: Location): Promise<number> {
    // Check cached surge for this area
    const areaKey = this.getAreaKey(location);
    const cached = await redis.get(`surge:${areaKey}`);

    if (cached) {
      return parseFloat(cached);
    }

    // Default: no surge
    return 1.0;
  }

  /**
   * Update surge multiplier for an area
   */
  async updateSurgeMultiplier(
    location: Location,
    demandRatio: number,
    ttlMinutes: number = 15
  ): Promise<number> {
    let multiplier = 1.0;

    if (demandRatio > config.pricing.surgeThresholds.critical) {
      multiplier = config.pricing.maxSurgeMultiplier;
    } else if (demandRatio > config.pricing.surgeThresholds.high) {
      // Linear interpolation between 1.5 and max
      const ratio =
        (demandRatio - config.pricing.surgeThresholds.high) /
        (config.pricing.surgeThresholds.critical - config.pricing.surgeThresholds.high);
      multiplier = 1.5 + ratio * (config.pricing.maxSurgeMultiplier - 1.5);
    }

    multiplier = Math.round(multiplier * 10) / 10;

    const areaKey = this.getAreaKey(location);
    await redis.setex(`surge:${areaKey}`, ttlMinutes * 60, multiplier.toString());

    logger.info({ location, demandRatio, multiplier }, 'Surge updated');

    return multiplier;
  }

  /**
   * Calculate ETA between two points
   */
  async calculateETA(origin: Location, destination: Location): Promise<number> {
    const distanceMeters = getDistance(
      { latitude: origin.lat, longitude: origin.lng },
      { latitude: destination.lat, longitude: destination.lng }
    );

    const distanceKm = distanceMeters / 1000;
    const averageSpeedKmh = 30;
    const etaSeconds = Math.round((distanceKm / averageSpeedKmh) * 3600);

    return etaSeconds;
  }

  /**
   * Apply promo code
   */
  async applyPromoCode(
    code: string,
    riderId: string,
    fare: number
  ): Promise<PromoResult> {
    // Check if promo exists and is valid
    const promo = await redis.hgetall(`promo:${code.toUpperCase()}`);

    if (!promo || !promo.type) {
      return {
        valid: false,
        discount: 0,
        newFare: fare,
        message: 'Invalid promo code',
      };
    }

    // Check expiry
    if (promo.expiresAt && new Date(promo.expiresAt) < new Date()) {
      return {
        valid: false,
        discount: 0,
        newFare: fare,
        message: 'Promo code has expired',
      };
    }

    // Check usage limit
    const usageKey = `promo:${code}:used:${riderId}`;
    const used = await redis.get(usageKey);
    if (used && parseInt(promo.maxUsesPerUser || '1') <= parseInt(used)) {
      return {
        valid: false,
        discount: 0,
        newFare: fare,
        message: 'Promo code already used',
      };
    }

    // Calculate discount
    let discount = 0;
    if (promo.type === 'percentage') {
      discount = Math.round(fare * (parseFloat(promo.value) / 100));
    } else if (promo.type === 'fixed') {
      discount = parseFloat(promo.value);
    }

    // Apply max discount cap
    if (promo.maxDiscount) {
      discount = Math.min(discount, parseFloat(promo.maxDiscount));
    }

    // Apply min fare requirement
    if (promo.minFare && fare < parseFloat(promo.minFare)) {
      return {
        valid: false,
        discount: 0,
        newFare: fare,
        message: `Minimum fare of ₦${promo.minFare} required`,
      };
    }

    const newFare = Math.max(fare - discount, config.pricing.minFare);

    // Mark as used
    await redis.incr(usageKey);
    await redis.expire(usageKey, 86400 * 30); // 30 days

    return {
      valid: true,
      discount,
      newFare,
      message: `Promo applied! You saved ₦${discount}`,
    };
  }

  /**
   * Create a promo code
   */
  async createPromoCode(params: {
    code: string;
    type: 'percentage' | 'fixed';
    value: number;
    maxDiscount?: number;
    minFare?: number;
    maxUsesPerUser?: number;
    expiresAt?: Date;
  }): Promise<void> {
    const key = `promo:${params.code.toUpperCase()}`;
    await redis.hmset(key, {
      type: params.type,
      value: params.value.toString(),
      maxDiscount: params.maxDiscount?.toString() || '',
      minFare: params.minFare?.toString() || '',
      maxUsesPerUser: params.maxUsesPerUser?.toString() || '1',
      expiresAt: params.expiresAt?.toISOString() || '',
    });

    if (params.expiresAt) {
      const ttl = Math.floor((params.expiresAt.getTime() - Date.now()) / 1000);
      await redis.expire(key, ttl);
    }
  }

  private getAreaKey(location: Location): string {
    // Round to ~1km precision
    const lat = Math.round(location.lat * 100) / 100;
    const lng = Math.round(location.lng * 100) / 100;
    return `${lat}:${lng}`;
  }
}

export const pricingService = new PricingService();
export { redis };
