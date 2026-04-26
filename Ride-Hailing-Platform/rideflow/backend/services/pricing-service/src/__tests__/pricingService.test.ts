import { describe, it, expect, vi, beforeEach } from 'vitest';
import Redis from 'ioredis';

// Import after mocks are set up
const mockRedis = new Redis() as unknown as {
  get: ReturnType<typeof vi.fn>;
  setex: ReturnType<typeof vi.fn>;
  hgetall: ReturnType<typeof vi.fn>;
  incr: ReturnType<typeof vi.fn>;
  expire: ReturnType<typeof vi.fn>;
  hmset: ReturnType<typeof vi.fn>;
};

describe('PricingService', () => {
  let pricingService: typeof import('../services/pricingService').pricingService;

  beforeEach(async () => {
    vi.clearAllMocks();
    // Re-import to get fresh instance
    const module = await import('../services/pricingService');
    pricingService = module.pricingService;
  });

  describe('getEstimates', () => {
    it('should calculate fare estimates for multiple vehicle types', async () => {
      mockRedis.get.mockResolvedValue(null); // No surge

      const pickup = { lat: 6.5244, lng: 3.3792 }; // Lagos
      const dropoff = { lat: 6.4541, lng: 3.3947 }; // ~8km away

      const estimates = await pricingService.getEstimates(pickup, dropoff, [
        'economy',
        'comfort',
        'premium',
      ]);

      expect(estimates).toHaveLength(3);
      expect(estimates[0].vehicleType).toBe('economy');
      expect(estimates[1].vehicleType).toBe('comfort');
      expect(estimates[2].vehicleType).toBe('premium');

      // Economy should be cheapest, premium most expensive
      expect(estimates[0].estimatedFare).toBeLessThan(estimates[1].estimatedFare);
      expect(estimates[1].estimatedFare).toBeLessThan(estimates[2].estimatedFare);
    });

    it('should return estimates with all required fields', async () => {
      mockRedis.get.mockResolvedValue(null);

      const pickup = { lat: 6.5244, lng: 3.3792 };
      const dropoff = { lat: 6.4541, lng: 3.3947 };

      const estimates = await pricingService.getEstimates(pickup, dropoff, ['economy']);
      const estimate = estimates[0];

      expect(estimate).toHaveProperty('vehicleType');
      expect(estimate).toHaveProperty('estimatedFare');
      expect(estimate).toHaveProperty('estimatedDuration');
      expect(estimate).toHaveProperty('estimatedDistance');
      expect(estimate).toHaveProperty('currency', 'NGN');
      expect(estimate).toHaveProperty('surgeMultiplier');
      expect(estimate).toHaveProperty('breakdown');
      expect(estimate.breakdown).toHaveProperty('baseFare');
      expect(estimate.breakdown).toHaveProperty('distanceFare');
      expect(estimate.breakdown).toHaveProperty('timeFare');
      expect(estimate.breakdown).toHaveProperty('surgeFee');
      expect(estimate.breakdown).toHaveProperty('bookingFee');
    });

    it('should apply surge multiplier when present', async () => {
      const pickup = { lat: 6.5244, lng: 3.3792 };
      const dropoff = { lat: 6.4541, lng: 3.3947 };

      // First call without surge
      mockRedis.get.mockResolvedValue(null);
      const noSurgeEstimates = await pricingService.getEstimates(pickup, dropoff, ['economy']);

      // Second call with 2x surge
      mockRedis.get.mockResolvedValue('2.0');
      const surgeEstimates = await pricingService.getEstimates(pickup, dropoff, ['economy']);

      expect(surgeEstimates[0].surgeMultiplier).toBe(2.0);
      expect(surgeEstimates[0].estimatedFare).toBeGreaterThan(noSurgeEstimates[0].estimatedFare);
      expect(surgeEstimates[0].breakdown.surgeFee).toBeGreaterThan(0);
    });

    it('should enforce minimum fare', async () => {
      mockRedis.get.mockResolvedValue(null);

      // Very short distance
      const pickup = { lat: 6.5244, lng: 3.3792 };
      const dropoff = { lat: 6.5245, lng: 3.3793 }; // ~15m away

      const estimates = await pricingService.getEstimates(pickup, dropoff, ['economy']);

      expect(estimates[0].estimatedFare).toBeGreaterThanOrEqual(500); // Min fare
    });
  });

  describe('calculateActualFare', () => {
    it('should calculate fare based on actual distance and duration', async () => {
      const fare = await pricingService.calculateActualFare({
        rideId: 'ride-123',
        estimatedFare: 2000,
        actualDistance: 10000, // 10km
        actualDuration: 1800, // 30 minutes
        surgeMultiplier: 1.0,
        vehicleType: 'economy',
      });

      expect(fare).toBeGreaterThan(0);
      expect(fare).toBeLessThanOrEqual(2400); // Max 20% over estimate
    });

    it('should not exceed 20% over estimate', async () => {
      const estimatedFare = 1000;

      const fare = await pricingService.calculateActualFare({
        rideId: 'ride-123',
        estimatedFare,
        actualDistance: 50000, // Much longer than estimated
        actualDuration: 7200,
        surgeMultiplier: 1.0,
        vehicleType: 'economy',
      });

      expect(fare).toBeLessThanOrEqual(estimatedFare * 1.2);
    });

    it('should enforce minimum fare', async () => {
      const fare = await pricingService.calculateActualFare({
        rideId: 'ride-123',
        estimatedFare: 600,
        actualDistance: 100, // Very short
        actualDuration: 60,
        surgeMultiplier: 1.0,
        vehicleType: 'economy',
      });

      expect(fare).toBeGreaterThanOrEqual(500); // Min fare
    });

    it('should apply surge to actual fare', async () => {
      const noSurgeFare = await pricingService.calculateActualFare({
        rideId: 'ride-123',
        estimatedFare: 5000,
        actualDistance: 10000,
        actualDuration: 1800,
        surgeMultiplier: 1.0,
        vehicleType: 'economy',
      });

      const surgeFare = await pricingService.calculateActualFare({
        rideId: 'ride-123',
        estimatedFare: 5000,
        actualDistance: 10000,
        actualDuration: 1800,
        surgeMultiplier: 2.0,
        vehicleType: 'economy',
      });

      expect(surgeFare).toBeGreaterThan(noSurgeFare);
    });
  });

  describe('getSurgeMultiplier', () => {
    it('should return cached surge multiplier', async () => {
      mockRedis.get.mockResolvedValue('1.8');

      const surge = await pricingService.getSurgeMultiplier({ lat: 6.5244, lng: 3.3792 });

      expect(surge).toBe(1.8);
    });

    it('should return 1.0 when no surge is cached', async () => {
      mockRedis.get.mockResolvedValue(null);

      const surge = await pricingService.getSurgeMultiplier({ lat: 6.5244, lng: 3.3792 });

      expect(surge).toBe(1.0);
    });
  });

  describe('updateSurgeMultiplier', () => {
    it('should set surge based on demand ratio', async () => {
      mockRedis.setex.mockResolvedValue('OK');

      // High demand ratio
      const surge = await pricingService.updateSurgeMultiplier({ lat: 6.5244, lng: 3.3792 }, 2.0);

      expect(surge).toBeGreaterThan(1.0);
      expect(mockRedis.setex).toHaveBeenCalled();
    });

    it('should cap surge at max multiplier', async () => {
      mockRedis.setex.mockResolvedValue('OK');

      // Critical demand ratio
      const surge = await pricingService.updateSurgeMultiplier({ lat: 6.5244, lng: 3.3792 }, 5.0);

      expect(surge).toBeLessThanOrEqual(3.0); // Max surge
    });

    it('should return 1.0 for low demand', async () => {
      mockRedis.setex.mockResolvedValue('OK');

      const surge = await pricingService.updateSurgeMultiplier({ lat: 6.5244, lng: 3.3792 }, 0.5);

      expect(surge).toBe(1.0);
    });
  });

  describe('calculateETA', () => {
    it('should calculate ETA between two points', async () => {
      const origin = { lat: 6.5244, lng: 3.3792 };
      const destination = { lat: 6.4541, lng: 3.3947 }; // ~8km away

      const eta = await pricingService.calculateETA(origin, destination);

      expect(eta).toBeGreaterThan(0);
      // 8km at 30km/h = ~16 minutes = ~960 seconds
      expect(eta).toBeGreaterThan(500);
      expect(eta).toBeLessThan(2000);
    });

    it('should return small ETA for nearby points', async () => {
      const origin = { lat: 6.5244, lng: 3.3792 };
      const destination = { lat: 6.5254, lng: 3.3802 }; // ~150m away

      const eta = await pricingService.calculateETA(origin, destination);

      expect(eta).toBeLessThan(60); // Less than a minute
    });
  });

  describe('applyPromoCode', () => {
    it('should apply percentage discount', async () => {
      mockRedis.hgetall.mockResolvedValue({
        type: 'percentage',
        value: '20',
        maxUsesPerUser: '1',
      });
      mockRedis.get.mockResolvedValue(null); // Not used yet
      mockRedis.incr.mockResolvedValue(1);
      mockRedis.expire.mockResolvedValue(1);

      const result = await pricingService.applyPromoCode('SAVE20', 'rider-123', 1000);

      expect(result.valid).toBe(true);
      expect(result.discount).toBe(200); // 20% of 1000
      expect(result.newFare).toBe(800);
    });

    it('should apply fixed discount', async () => {
      mockRedis.hgetall.mockResolvedValue({
        type: 'fixed',
        value: '300',
        maxUsesPerUser: '1',
      });
      mockRedis.get.mockResolvedValue(null);
      mockRedis.incr.mockResolvedValue(1);
      mockRedis.expire.mockResolvedValue(1);

      const result = await pricingService.applyPromoCode('FLAT300', 'rider-123', 1000);

      expect(result.valid).toBe(true);
      expect(result.discount).toBe(300);
      expect(result.newFare).toBe(700);
    });

    it('should cap discount at maxDiscount', async () => {
      mockRedis.hgetall.mockResolvedValue({
        type: 'percentage',
        value: '50',
        maxDiscount: '200',
        maxUsesPerUser: '1',
      });
      mockRedis.get.mockResolvedValue(null);
      mockRedis.incr.mockResolvedValue(1);
      mockRedis.expire.mockResolvedValue(1);

      const result = await pricingService.applyPromoCode('HALFOFF', 'rider-123', 1000);

      expect(result.valid).toBe(true);
      expect(result.discount).toBe(200); // Capped at maxDiscount
      expect(result.newFare).toBe(800);
    });

    it('should reject invalid promo code', async () => {
      mockRedis.hgetall.mockResolvedValue({});

      const result = await pricingService.applyPromoCode('INVALID', 'rider-123', 1000);

      expect(result.valid).toBe(false);
      expect(result.message).toBe('Invalid promo code');
    });

    it('should reject expired promo code', async () => {
      mockRedis.hgetall.mockResolvedValue({
        type: 'percentage',
        value: '20',
        expiresAt: new Date(Date.now() - 86400000).toISOString(), // Yesterday
      });

      const result = await pricingService.applyPromoCode('EXPIRED', 'rider-123', 1000);

      expect(result.valid).toBe(false);
      expect(result.message).toBe('Promo code has expired');
    });

    it('should reject already used promo code', async () => {
      mockRedis.hgetall.mockResolvedValue({
        type: 'percentage',
        value: '20',
        maxUsesPerUser: '1',
      });
      mockRedis.get.mockResolvedValue('1'); // Already used once

      const result = await pricingService.applyPromoCode('USED', 'rider-123', 1000);

      expect(result.valid).toBe(false);
      expect(result.message).toBe('Promo code already used');
    });

    it('should reject if fare below minimum', async () => {
      mockRedis.hgetall.mockResolvedValue({
        type: 'percentage',
        value: '20',
        minFare: '2000',
        maxUsesPerUser: '1',
      });
      mockRedis.get.mockResolvedValue(null);

      const result = await pricingService.applyPromoCode('MINFARER', 'rider-123', 1000);

      expect(result.valid).toBe(false);
      expect(result.message).toContain('Minimum fare');
    });

    it('should not reduce fare below minimum fare', async () => {
      mockRedis.hgetall.mockResolvedValue({
        type: 'fixed',
        value: '1000', // More than the fare
        maxUsesPerUser: '1',
      });
      mockRedis.get.mockResolvedValue(null);
      mockRedis.incr.mockResolvedValue(1);
      mockRedis.expire.mockResolvedValue(1);

      const result = await pricingService.applyPromoCode('BIGDISCOUNT', 'rider-123', 600);

      expect(result.valid).toBe(true);
      expect(result.newFare).toBeGreaterThanOrEqual(500); // Min fare
    });
  });

  describe('createPromoCode', () => {
    it('should create a percentage promo code', async () => {
      mockRedis.hmset.mockResolvedValue('OK');

      await pricingService.createPromoCode({
        code: 'NEWPROMO',
        type: 'percentage',
        value: 15,
        maxDiscount: 500,
      });

      expect(mockRedis.hmset).toHaveBeenCalledWith(
        'promo:NEWPROMO',
        expect.objectContaining({
          type: 'percentage',
          value: '15',
          maxDiscount: '500',
        })
      );
    });

    it('should create a promo code with expiry', async () => {
      mockRedis.hmset.mockResolvedValue('OK');
      mockRedis.expire.mockResolvedValue(1);

      const expiresAt = new Date(Date.now() + 86400000); // Tomorrow

      await pricingService.createPromoCode({
        code: 'EXPIRING',
        type: 'fixed',
        value: 200,
        expiresAt,
      });

      expect(mockRedis.hmset).toHaveBeenCalled();
      expect(mockRedis.expire).toHaveBeenCalled();
    });
  });
});
