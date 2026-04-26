import { describe, it, expect, vi, beforeEach } from 'vitest';
import Redis from 'ioredis';

// Get mock Redis instance
const mockRedis = new Redis() as unknown as {
  get: ReturnType<typeof vi.fn>;
  set: ReturnType<typeof vi.fn>;
  setex: ReturnType<typeof vi.fn>;
  hgetall: ReturnType<typeof vi.fn>;
  hmset: ReturnType<typeof vi.fn>;
  ttl: ReturnType<typeof vi.fn>;
  expire: ReturnType<typeof vi.fn>;
};

describe('DynamicPricingService', () => {
  let dynamicPricingService: typeof import('../services/dynamicPricing').dynamicPricingService;

  beforeEach(async () => {
    vi.clearAllMocks();
    const module = await import('../services/dynamicPricing');
    dynamicPricingService = module.dynamicPricingService;
  });

  describe('calculateDynamicPrice', () => {
    it('should calculate dynamic price with all factors', async () => {
      // Mock Redis responses
      mockRedis.get.mockImplementation((key: string) => {
        if (key.startsWith('supply:')) return Promise.resolve('20');
        if (key.startsWith('demand:')) return Promise.resolve('10');
        if (key.startsWith('weather:')) return Promise.resolve('clear');
        if (key.startsWith('dynamic_price:')) return Promise.resolve(null);
        if (key.startsWith('historical:')) return Promise.resolve('1.0');
        if (key.startsWith('competition:')) return Promise.resolve('1.0');
        return Promise.resolve(null);
      });
      mockRedis.hgetall.mockResolvedValue({});
      mockRedis.ttl.mockResolvedValue(100);
      mockRedis.setex.mockResolvedValue('OK');

      const location = { lat: 6.5244, lng: 3.3792 };
      const result = await dynamicPricingService.calculateDynamicPrice(location, 'economy');

      expect(result).toHaveProperty('baseMultiplier');
      expect(result).toHaveProperty('adjustedMultiplier');
      expect(result).toHaveProperty('factors');
      expect(result).toHaveProperty('confidence');
      expect(result).toHaveProperty('validUntil');

      expect(result.factors).toHaveProperty('baseSurge');
      expect(result.factors).toHaveProperty('timeFactor');
      expect(result.factors).toHaveProperty('weatherFactor');
      expect(result.factors).toHaveProperty('eventFactor');
      expect(result.factors).toHaveProperty('historicalFactor');
      expect(result.factors).toHaveProperty('competitionFactor');
    });

    it('should return cached price if valid', async () => {
      const cachedPrice = {
        baseMultiplier: 1.2,
        adjustedMultiplier: 1.5,
        factors: {
          baseSurge: 1.2,
          timeFactor: 1.1,
          weatherFactor: 1.0,
          eventFactor: 1.0,
          historicalFactor: 1.0,
          competitionFactor: 1.0,
        },
        confidence: 0.9,
        validUntil: new Date(Date.now() + 300000).toISOString(), // Valid for 5 more minutes
      };

      mockRedis.get.mockImplementation((key: string) => {
        if (key.startsWith('dynamic_price:')) {
          return Promise.resolve(JSON.stringify(cachedPrice));
        }
        return Promise.resolve(null);
      });

      const location = { lat: 6.5244, lng: 3.3792 };
      const result = await dynamicPricingService.getCachedDynamicPrice(location);

      expect(result).not.toBeNull();
      expect(result?.adjustedMultiplier).toBe(1.5);
    });

    it('should not return expired cached price', async () => {
      const expiredPrice = {
        baseMultiplier: 1.2,
        adjustedMultiplier: 1.5,
        factors: {},
        confidence: 0.9,
        validUntil: new Date(Date.now() - 60000).toISOString(), // Expired
      };

      mockRedis.get.mockResolvedValue(JSON.stringify(expiredPrice));

      const location = { lat: 6.5244, lng: 3.3792 };
      const result = await dynamicPricingService.getCachedDynamicPrice(location);

      expect(result).toBeNull();
    });
  });

  describe('getSupplyDemandSurge', () => {
    it('should return 1.0 for balanced supply/demand', async () => {
      mockRedis.get.mockImplementation((key: string) => {
        if (key.startsWith('supply:')) return Promise.resolve('10');
        if (key.startsWith('demand:')) return Promise.resolve('5');
        return Promise.resolve(null);
      });

      const location = { lat: 6.5244, lng: 3.3792 };
      const surge = await dynamicPricingService.getSupplyDemandSurge(location);

      expect(surge).toBe(1.0);
    });

    it('should return higher surge when demand exceeds supply', async () => {
      mockRedis.get.mockImplementation((key: string) => {
        if (key.startsWith('supply:')) return Promise.resolve('5');
        if (key.startsWith('demand:')) return Promise.resolve('10');
        return Promise.resolve(null);
      });

      const location = { lat: 6.5244, lng: 3.3792 };
      const surge = await dynamicPricingService.getSupplyDemandSurge(location);

      expect(surge).toBeGreaterThan(1.0);
    });

    it('should return max surge when no supply', async () => {
      mockRedis.get.mockImplementation((key: string) => {
        if (key.startsWith('supply:')) return Promise.resolve('0');
        if (key.startsWith('demand:')) return Promise.resolve('10');
        return Promise.resolve(null);
      });

      const location = { lat: 6.5244, lng: 3.3792 };
      const surge = await dynamicPricingService.getSupplyDemandSurge(location);

      expect(surge).toBe(3.0); // Max surge from config
    });
  });

  describe('getTimeFactor', () => {
    it('should return higher factor during rush hours', () => {
      const morningRush = new Date('2024-01-15T08:00:00'); // Monday 8 AM
      const eveningRush = new Date('2024-01-15T17:30:00'); // Monday 5:30 PM
      const midnight = new Date('2024-01-15T02:00:00'); // 2 AM

      const morningFactor = dynamicPricingService.getTimeFactor(morningRush);
      const eveningFactor = dynamicPricingService.getTimeFactor(eveningRush);
      const midnightFactor = dynamicPricingService.getTimeFactor(midnight);

      expect(morningFactor).toBeGreaterThan(midnightFactor);
      expect(eveningFactor).toBeGreaterThan(midnightFactor);
    });

    it('should consider day of week', () => {
      const friday = new Date('2024-01-19T12:00:00'); // Friday
      const sunday = new Date('2024-01-21T12:00:00'); // Sunday

      const fridayFactor = dynamicPricingService.getTimeFactor(friday);
      const sundayFactor = dynamicPricingService.getTimeFactor(sunday);

      expect(fridayFactor).toBeGreaterThan(sundayFactor);
    });
  });

  describe('getWeatherFactor', () => {
    it('should return 1.0 for clear weather', async () => {
      mockRedis.get.mockResolvedValue('clear');

      const location = { lat: 6.5244, lng: 3.3792 };
      const factor = await dynamicPricingService.getWeatherFactor(location);

      expect(factor).toBe(1.0);
    });

    it('should return higher factor for rain', async () => {
      mockRedis.get.mockResolvedValue('rain');

      const location = { lat: 6.5244, lng: 3.3792 };
      const factor = await dynamicPricingService.getWeatherFactor(location);

      expect(factor).toBe(1.3);
    });

    it('should return highest factor for storm', async () => {
      mockRedis.get.mockResolvedValue('storm');

      const location = { lat: 6.5244, lng: 3.3792 };
      const factor = await dynamicPricingService.getWeatherFactor(location);

      expect(factor).toBe(1.7);
    });

    it('should return 1.0 for unknown weather', async () => {
      mockRedis.get.mockResolvedValue(null);

      const location = { lat: 6.5244, lng: 3.3792 };
      const factor = await dynamicPricingService.getWeatherFactor(location);

      expect(factor).toBe(1.0);
    });
  });

  describe('getEventFactor', () => {
    it('should return event impact when event is registered', async () => {
      mockRedis.hgetall.mockResolvedValue({
        name: 'Concert',
        impact: '1.5',
        startTime: new Date().toISOString(),
        endTime: new Date(Date.now() + 3600000).toISOString(),
      });

      const location = { lat: 6.5244, lng: 3.3792 };
      const factor = await dynamicPricingService.getEventFactor(location, new Date());

      expect(factor).toBe(1.5);
    });

    it('should return 1.0 when no event', async () => {
      mockRedis.hgetall.mockResolvedValue({});

      const location = { lat: 6.5244, lng: 3.3792 };
      const factor = await dynamicPricingService.getEventFactor(location, new Date());

      expect(factor).toBe(1.0);
    });
  });

  describe('calculateWeightedMultiplier', () => {
    it('should calculate weighted average of all factors', () => {
      const factors = {
        baseSurge: 2.0, // 40% weight
        timeFactor: 1.5, // 20% weight
        weatherFactor: 1.3, // 15% weight
        eventFactor: 1.0, // 10% weight
        historicalFactor: 1.0, // 10% weight
        competitionFactor: 1.0, // 5% weight
      };

      const multiplier = dynamicPricingService.calculateWeightedMultiplier(factors);

      // Expected: 2.0*0.4 + 1.5*0.2 + 1.3*0.15 + 1.0*0.1 + 1.0*0.1 + 1.0*0.05 = 1.545
      expect(multiplier).toBeCloseTo(1.545, 1);
    });

    it('should return at least 1.0', () => {
      const factors = {
        baseSurge: 0.5,
        timeFactor: 0.5,
        weatherFactor: 0.5,
        eventFactor: 0.5,
        historicalFactor: 0.5,
        competitionFactor: 0.5,
      };

      const multiplier = dynamicPricingService.calculateWeightedMultiplier(factors);

      expect(multiplier).toBe(1.0);
    });
  });

  describe('getVehicleTypeModifier', () => {
    it('should return 1.0 for economy', () => {
      const modifier = dynamicPricingService.getVehicleTypeModifier('economy');
      expect(modifier).toBe(1.0);
    });

    it('should return lower modifier for premium (less affected by surge)', () => {
      const modifier = dynamicPricingService.getVehicleTypeModifier('premium');
      expect(modifier).toBe(0.9);
    });

    it('should return higher modifier for bike (more affected by surge)', () => {
      const modifier = dynamicPricingService.getVehicleTypeModifier('bike');
      expect(modifier).toBe(1.1);
    });

    it('should return higher modifier for pool (price sensitive)', () => {
      const modifier = dynamicPricingService.getVehicleTypeModifier('pool');
      expect(modifier).toBe(1.2);
    });
  });

  describe('calculateConfidence', () => {
    it('should return high confidence for fresh data', async () => {
      mockRedis.ttl.mockResolvedValue(100); // Fresh data (TTL > 0)

      const location = { lat: 6.5244, lng: 3.3792 };
      const confidence = await dynamicPricingService.calculateConfidence(location);

      expect(confidence).toBeGreaterThanOrEqual(0.7);
    });

    it('should return lower confidence for stale data', async () => {
      mockRedis.ttl.mockResolvedValue(-1); // Key doesn't exist

      const location = { lat: 6.5244, lng: 3.3792 };
      const confidence = await dynamicPricingService.calculateConfidence(location);

      expect(confidence).toBeLessThanOrEqual(0.7);
      expect(confidence).toBeGreaterThanOrEqual(0.5);
    });
  });

  describe('updateSupply', () => {
    it('should update supply count in Redis', async () => {
      mockRedis.setex.mockResolvedValue('OK');

      const location = { lat: 6.5244, lng: 3.3792 };
      await dynamicPricingService.updateSupply(location, 25);

      expect(mockRedis.setex).toHaveBeenCalledWith(
        expect.stringContaining('supply:'),
        120,
        '25'
      );
    });
  });

  describe('updateDemand', () => {
    it('should update demand count in Redis', async () => {
      mockRedis.setex.mockResolvedValue('OK');

      const location = { lat: 6.5244, lng: 3.3792 };
      await dynamicPricingService.updateDemand(location, 30);

      expect(mockRedis.setex).toHaveBeenCalledWith(
        expect.stringContaining('demand:'),
        120,
        '30'
      );
    });
  });

  describe('updateWeather', () => {
    it('should update weather condition in Redis', async () => {
      mockRedis.setex.mockResolvedValue('OK');

      const location = { lat: 6.5244, lng: 3.3792 };
      await dynamicPricingService.updateWeather(location, 'rain');

      expect(mockRedis.setex).toHaveBeenCalledWith(
        expect.stringContaining('weather:'),
        3600,
        'rain'
      );
    });
  });

  describe('registerEvent', () => {
    it('should register an event with pricing impact', async () => {
      mockRedis.hmset.mockResolvedValue('OK');
      mockRedis.expire.mockResolvedValue(1);

      const startTime = new Date();
      const endTime = new Date(Date.now() + 3600000);

      await dynamicPricingService.registerEvent({
        location: { lat: 6.5244, lng: 3.3792 },
        date: new Date(),
        name: 'Lagos Concert',
        impact: 1.8,
        startTime,
        endTime,
      });

      expect(mockRedis.hmset).toHaveBeenCalledWith(
        expect.stringContaining('event:'),
        expect.objectContaining({
          name: 'Lagos Concert',
          impact: '1.8',
        })
      );
      expect(mockRedis.expire).toHaveBeenCalled();
    });
  });

  describe('updateHistoricalPattern', () => {
    it('should update historical pattern with exponential moving average', async () => {
      mockRedis.get.mockResolvedValue('1.2'); // Existing value
      mockRedis.set.mockResolvedValue('OK');

      const location = { lat: 6.5244, lng: 3.3792 };
      await dynamicPricingService.updateHistoricalPattern(
        location,
        1, // Monday
        17, // 5 PM
        1.5 // New demand factor
      );

      expect(mockRedis.set).toHaveBeenCalled();
      // New value should be: 0.1 * 1.5 + 0.9 * 1.2 = 1.23
      const setCall = mockRedis.set.mock.calls[0];
      const savedValue = parseFloat(setCall[1] as string);
      expect(savedValue).toBeCloseTo(1.23, 1);
    });

    it('should set initial value when no existing data', async () => {
      mockRedis.get.mockResolvedValue(null);
      mockRedis.set.mockResolvedValue('OK');

      const location = { lat: 6.5244, lng: 3.3792 };
      await dynamicPricingService.updateHistoricalPattern(location, 1, 17, 1.5);

      expect(mockRedis.set).toHaveBeenCalledWith(
        expect.stringContaining('historical:'),
        '1.5'
      );
    });
  });
});
