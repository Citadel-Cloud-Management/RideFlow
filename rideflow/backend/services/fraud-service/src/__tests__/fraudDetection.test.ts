import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Redis } from 'ioredis';
import { PaymentFraudDetector } from '../detectors/paymentFraud';
import { AccountFraudDetector } from '../detectors/accountFraud';
import { TripFraudDetector } from '../detectors/tripFraud';
import { PromoAbuseDetector } from '../detectors/promoAbuse';
import { RiskScoringEngine } from '../scoring/riskScoring';
import { PaymentEvent, AccountEvent, TripEvent, PromoEvent } from '../types';

// Mock Redis
vi.mock('ioredis');

describe('Fraud Detection System', () => {
  let mockRedis: any;

  beforeEach(() => {
    mockRedis = {
      zadd: vi.fn(),
      zcount: vi.fn(),
      zrangebyscore: vi.fn(),
      zremrangebyscore: vi.fn(),
      get: vi.fn(),
      set: vi.fn(),
      setex: vi.fn(),
      expire: vi.fn(),
      incr: vi.fn(),
      sismember: vi.fn(),
      sadd: vi.fn(),
      scard: vi.fn(),
      smembers: vi.fn(),
      hgetall: vi.fn(),
      hset: vi.fn(),
      del: vi.fn(),
    };
  });

  describe('PaymentFraudDetector', () => {
    it('should detect high velocity payments', async () => {
      const detector = new PaymentFraudDetector(mockRedis as any);

      mockRedis.zcount.mockResolvedValue(15); // Exceeds threshold

      const event: PaymentEvent = {
        eventId: 'evt_001',
        userId: 'user_123',
        paymentId: 'pay_001',
        amount: 100,
        currency: 'USD',
        paymentMethod: 'credit_card',
        cardBin: '411111',
        cardLastFour: '1111',
        ipAddress: '192.168.1.1',
        timestamp: new Date(),
        metadata: {},
      };

      const result = await detector.detect(event);

      expect(result.triggered).toBe(true);
      expect(result.patterns).toContain('HIGH_VELOCITY');
      expect(result.score).toBeGreaterThan(50);
    });

    it('should detect suspicious amounts', async () => {
      const detector = new PaymentFraudDetector(mockRedis as any);

      mockRedis.zcount.mockResolvedValue(1);

      const event: PaymentEvent = {
        eventId: 'evt_002',
        userId: 'user_123',
        paymentId: 'pay_002',
        amount: 499, // Just below threshold
        currency: 'USD',
        paymentMethod: 'credit_card',
        ipAddress: '192.168.1.1',
        timestamp: new Date(),
        metadata: {},
      };

      const result = await detector.detect(event);

      expect(result.patterns).toContain('SUSPICIOUS_AMOUNT');
    });
  });

  describe('AccountFraudDetector', () => {
    it('should detect fake accounts', async () => {
      const detector = new AccountFraudDetector(mockRedis as any);

      const event: AccountEvent = {
        eventId: 'evt_003',
        userId: 'user_456',
        action: 'SIGNUP',
        ipAddress: '192.168.1.1',
        email: 'test12345678@example.com', // Sequential numbers
        phone: '+1234567890',
        timestamp: new Date(),
        metadata: {},
      };

      const result = await detector.detect(event);

      expect(result.patterns).toContain('FAKE_ACCOUNT');
    });

    it('should detect multi-accounting', async () => {
      const detector = new AccountFraudDetector(mockRedis as any);

      mockRedis.scard.mockResolvedValue(5); // 5 accounts on same device

      const event: AccountEvent = {
        eventId: 'evt_004',
        userId: 'user_789',
        action: 'LOGIN',
        ipAddress: '192.168.1.1',
        deviceId: 'device_123',
        timestamp: new Date(),
        metadata: {},
      };

      const result = await detector.detect(event);

      expect(result.patterns).toContain('MULTI_ACCOUNTING');
    });
  });

  describe('TripFraudDetector', () => {
    it('should detect GPS spoofing', async () => {
      const detector = new TripFraudDetector(mockRedis as any);

      const event: TripEvent = {
        eventId: 'evt_005',
        tripId: 'trip_001',
        userId: 'user_123',
        driverId: 'driver_456',
        pickupLocation: { latitude: 40.7128, longitude: -74.0060, accuracy: 0 },
        dropoffLocation: { latitude: 40.7589, longitude: -73.9851, accuracy: 0 },
        requestedAt: new Date(),
        fare: 25,
        distance: 5,
        duration: 900,
        paymentMethod: 'credit_card',
        ipAddress: '192.168.1.1',
        metadata: {},
      };

      const result = await detector.detect(event);

      expect(result.patterns).toContain('GPS_SPOOFING');
    });

    it('should detect collusion', async () => {
      const detector = new TripFraudDetector(mockRedis as any);

      mockRedis.incr.mockResolvedValue(15); // 15 trips together

      const event: TripEvent = {
        eventId: 'evt_006',
        tripId: 'trip_002',
        userId: 'user_123',
        driverId: 'driver_456',
        pickupLocation: { latitude: 40.7128, longitude: -74.0060 },
        dropoffLocation: { latitude: 40.7589, longitude: -73.9851 },
        requestedAt: new Date(),
        fare: 25,
        distance: 5,
        duration: 900,
        paymentMethod: 'credit_card',
        ipAddress: '192.168.1.1',
        metadata: {},
      };

      const result = await detector.detect(event);

      expect(result.patterns).toContain('COLLUSION');
    });
  });

  describe('PromoAbuseDetector', () => {
    it('should detect promo farming', async () => {
      const detector = new PromoAbuseDetector(mockRedis as any);

      mockRedis.incr.mockResolvedValue(5); // 5 promos used
      mockRedis.get.mockResolvedValue('2'); // Only 2 trips

      const event: PromoEvent = {
        eventId: 'evt_007',
        userId: 'user_123',
        promoCode: 'NEWUSER20',
        promoId: 'promo_001',
        discountAmount: 20,
        timestamp: new Date(),
        metadata: {},
      };

      const result = await detector.detect(event);

      expect(result.patterns).toContain('PROMO_FARMING');
    });

    it('should detect referral fraud', async () => {
      const detector = new PromoAbuseDetector(mockRedis as any);

      mockRedis.get.mockResolvedValueOnce('device_123'); // Referrer device
      mockRedis.get.mockResolvedValueOnce('device_123'); // Referee device (same)

      const event: PromoEvent = {
        eventId: 'evt_008',
        userId: 'user_456',
        promoCode: 'REFERRAL_user123',
        promoId: 'promo_002',
        discountAmount: 15,
        timestamp: new Date(),
        metadata: {},
      };

      const result = await detector.detect(event);

      expect(result.patterns).toContain('REFERRAL_FRAUD');
    });
  });

  describe('RiskScoringEngine', () => {
    it('should calculate risk score correctly', async () => {
      const engine = new RiskScoringEngine(mockRedis as any);

      mockRedis.hgetall.mockResolvedValue({
        accountCreated: new Date(Date.now() - 86400000 * 365).toISOString(),
        totalTrips: '100',
        totalSpent: '5000',
        verifiedEmail: 'true',
        verifiedPhone: 'true',
      });

      const detectorResults = [
        {
          detectorName: 'PaymentFraudDetector',
          score: 80,
          triggered: true,
          patterns: ['HIGH_VELOCITY'],
          evidence: {},
        },
      ];

      const result = await engine.calculateRiskScore(detectorResults);

      expect(result.riskScore).toBeDefined();
      expect(result.riskLevel).toBeDefined();
      expect(result.recommendation).toBeDefined();
    });

    it('should adjust score based on user profile', async () => {
      const engine = new RiskScoringEngine(mockRedis as any);

      // New account with low trust
      mockRedis.hgetall.mockResolvedValue({
        accountCreated: new Date(Date.now() - 86400000 * 2).toISOString(),
        totalTrips: '1',
        totalSpent: '25',
        verifiedEmail: 'false',
        verifiedPhone: 'false',
      });

      const detectorResults = [
        {
          detectorName: 'PaymentFraudDetector',
          score: 50,
          triggered: true,
          patterns: ['SUSPICIOUS_AMOUNT'],
          evidence: {},
        },
      ];

      const result = await engine.calculateRiskScore(detectorResults);

      // New account should have higher risk score
      expect(result.riskScore).toBeGreaterThan(50);
    });
  });
});
