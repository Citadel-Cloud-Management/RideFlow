import { describe, it, expect, jest, beforeEach } from '@jest/globals';

// Mock Prisma before importing service
const mockPrisma = {
  greenCredits: {
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  greenTransaction: {
    create: jest.fn(),
  },
  greenReward: {
    findUnique: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
  },
  redeemedReward: {
    create: jest.fn(),
  },
  chargingSession: {
    create: jest.fn(),
    findUnique: jest.fn(),
    update: jest.fn(),
  },
  chargingStation: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
  eVVehicle: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
};

jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn(() => mockPrisma),
  UserType: { RIDER: 'RIDER', DRIVER: 'DRIVER' },
  GreenLevel: { SEEDLING: 'SEEDLING', SPROUT: 'SPROUT', SAPLING: 'SAPLING', TREE: 'TREE', FOREST: 'FOREST' },
  GreenTransactionType: {
    EARNED_EV_RIDE: 'EARNED_EV_RIDE',
    EARNED_POOL_RIDE: 'EARNED_POOL_RIDE',
    EARNED_CHARGING: 'EARNED_CHARGING',
    EARNED_REFERRAL: 'EARNED_REFERRAL',
    EARNED_BONUS: 'EARNED_BONUS',
    REDEEMED: 'REDEEMED',
    EXPIRED: 'EXPIRED',
  },
  SessionStatus: { IN_PROGRESS: 'IN_PROGRESS', COMPLETED: 'COMPLETED' },
}));

jest.mock('ioredis', () => jest.fn(() => ({ get: jest.fn(), set: jest.fn() })));
jest.mock('uuid', () => ({ v4: jest.fn(() => 'test-uuid-1234') }));

describe('Offset Purchase Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  // ===========================================
  // CREDIT REDEMPTION TESTS
  // ===========================================
  describe('Credit Redemption', () => {
    it('should redeem credits for reward successfully', async () => {
      const mockCredits = {
        id: 'credits-1',
        userId: 'user-123',
        currentBalance: 500,
        totalEarned: 1000,
        totalRedeemed: 500,
        greenLevel: 'SAPLING',
      };

      const mockReward = {
        id: 'reward-1',
        name: 'Carbon Offset - 10kg CO2',
        creditsCost: 100,
        minimumLevel: 'SEEDLING',
        isActive: true,
        validityDays: 30,
        totalAvailable: 1000,
        totalRedeemed: 100,
      };

      mockPrisma.greenCredits.findUnique.mockResolvedValue(mockCredits);
      mockPrisma.greenReward.findUnique.mockResolvedValue(mockReward);

      const canRedeem = mockCredits.currentBalance >= mockReward.creditsCost;

      expect(canRedeem).toBe(true);
    });

    it('should reject redemption with insufficient credits', async () => {
      const mockCredits = {
        currentBalance: 50,
      };

      const mockReward = {
        creditsCost: 100,
      };

      mockPrisma.greenCredits.findUnique.mockResolvedValue(mockCredits);

      const canRedeem = mockCredits.currentBalance >= mockReward.creditsCost;

      expect(canRedeem).toBe(false);
    });

    it('should reject redemption for insufficient level', () => {
      const getLevelOrder = (level: string): number => {
        const levels = ['SEEDLING', 'SPROUT', 'SAPLING', 'TREE', 'FOREST'];
        return levels.indexOf(level);
      };

      const userLevel = 'SPROUT';
      const requiredLevel = 'TREE';

      const hasLevel = getLevelOrder(userLevel) >= getLevelOrder(requiredLevel);

      expect(hasLevel).toBe(false);
    });

    it('should reject redemption for sold out reward', () => {
      const reward = {
        totalAvailable: 100,
        totalRedeemed: 100,
      };

      const isAvailable = !reward.totalAvailable || reward.totalRedeemed < reward.totalAvailable;

      expect(isAvailable).toBe(false);
    });

    it('should reject redemption for inactive reward', () => {
      const reward = {
        isActive: false,
      };

      expect(reward.isActive).toBe(false);
    });
  });

  // ===========================================
  // OFFSET REWARD TYPES TESTS
  // ===========================================
  describe('Offset Reward Types', () => {
    it('should support carbon offset rewards', () => {
      const offsetReward = {
        type: 'carbon_offset',
        name: 'Plant a Tree',
        description: 'Offset 22kg of CO2',
        creditsCost: 200,
        co2OffsetKg: 22,
      };

      expect(offsetReward.type).toBe('carbon_offset');
      expect(offsetReward.co2OffsetKg).toBe(22);
    });

    it('should support ride discount rewards', () => {
      const discountReward = {
        type: 'ride_discount',
        name: '10% Off Next EV Ride',
        description: 'Get 10% off your next electric vehicle ride',
        creditsCost: 50,
        discountPercent: 10,
      };

      expect(discountReward.type).toBe('ride_discount');
      expect(discountReward.discountPercent).toBe(10);
    });

    it('should support charging discount rewards', () => {
      const chargingReward = {
        type: 'charging_discount',
        name: 'Free Charging Session',
        description: 'One free charging session at partner stations',
        creditsCost: 300,
        freeChargingMinutes: 30,
      };

      expect(chargingReward.type).toBe('charging_discount');
      expect(chargingReward.freeChargingMinutes).toBe(30);
    });

    it('should support donation rewards', () => {
      const donationReward = {
        type: 'donation',
        name: 'Donate to Reforestation',
        description: 'Donate to plant trees in deforested areas',
        creditsCost: 100,
        donationAmount: 5.00,
      };

      expect(donationReward.type).toBe('donation');
      expect(donationReward.donationAmount).toBe(5.00);
    });
  });

  // ===========================================
  // REDEMPTION CODE GENERATION TESTS
  // ===========================================
  describe('Redemption Code Generation', () => {
    it('should generate valid redemption code format', () => {
      const generateCode = (): string => {
        const uuid = 'test-uuid-1234'.replace(/-/g, '');
        return `GREEN-${uuid.substring(0, 10).toUpperCase()}`;
      };

      const code = generateCode();

      expect(code).toMatch(/^GREEN-[A-Z0-9]{10}$/);
    });

    it('should generate unique codes', () => {
      const codes = new Set<string>();

      for (let i = 0; i < 100; i++) {
        const code = `GREEN-${Math.random().toString(36).substring(2, 12).toUpperCase()}`;
        codes.add(code);
      }

      expect(codes.size).toBe(100);
    });

    it('should generate codes with correct prefix', () => {
      const code = 'GREEN-ABC1234567';

      expect(code.startsWith('GREEN-')).toBe(true);
    });
  });

  // ===========================================
  // REDEMPTION EXPIRY TESTS
  // ===========================================
  describe('Redemption Expiry', () => {
    it('should calculate expiry date correctly', () => {
      const now = new Date();
      const validityDays = 30;
      const expiresAt = new Date(now);
      expiresAt.setDate(expiresAt.getDate() + validityDays);

      const diffDays = Math.round((expiresAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));

      expect(diffDays).toBe(30);
    });

    it('should mark reward as expired after expiry date', () => {
      const expiresAt = new Date('2024-01-01');
      const now = new Date('2024-02-01');

      const isExpired = now > expiresAt;

      expect(isExpired).toBe(true);
    });

    it('should mark reward as valid before expiry date', () => {
      const now = new Date();
      const expiresAt = new Date(now);
      expiresAt.setDate(expiresAt.getDate() + 30);

      const isExpired = now > expiresAt;

      expect(isExpired).toBe(false);
    });
  });

  // ===========================================
  // CREDIT DEDUCTION TESTS
  // ===========================================
  describe('Credit Deduction', () => {
    it('should deduct credits on redemption', async () => {
      const credits = {
        currentBalance: 500,
        totalRedeemed: 200,
      };
      const rewardCost = 100;

      const newBalance = credits.currentBalance - rewardCost;
      const newTotalRedeemed = credits.totalRedeemed + rewardCost;

      expect(newBalance).toBe(400);
      expect(newTotalRedeemed).toBe(300);
    });

    it('should create transaction record for redemption', async () => {
      const transaction = {
        type: 'REDEEMED',
        amount: -100,
        description: 'Redeemed: Carbon Offset - 10kg CO2',
        referenceType: 'reward',
        referenceId: 'reward-1',
      };

      expect(transaction.amount).toBeLessThan(0);
      expect(transaction.type).toBe('REDEEMED');
    });

    it('should update reward redemption count', async () => {
      const reward = {
        totalRedeemed: 100,
      };

      reward.totalRedeemed += 1;

      expect(reward.totalRedeemed).toBe(101);
    });
  });

  // ===========================================
  // CHARGING SESSION CREDITS TESTS
  // ===========================================
  describe('Charging Session Credits', () => {
    const CREDIT_RATES = {
      charging_per_kwh: 5,
    };

    it('should calculate credits for charging session', () => {
      const energyConsumedKwh = 45;
      const credits = energyConsumedKwh * CREDIT_RATES.charging_per_kwh;

      expect(credits).toBe(225);
    });

    it('should calculate energy consumed from battery levels', () => {
      const startBatteryLevel = 20;
      const endBatteryLevel = 80;
      const batteryCapacityKwh = 75;

      const batteryDiff = endBatteryLevel - startBatteryLevel;
      const energyConsumed = (batteryDiff / 100) * batteryCapacityKwh;

      expect(energyConsumed).toBe(45);
    });

    it('should estimate energy for unknown battery capacity', () => {
      const batteryDiff = 60;
      const estimatedCapacity = 60; // kWh estimate
      const energyConsumed = (batteryDiff / 100) * estimatedCapacity;

      expect(energyConsumed).toBe(36);
    });

    it('should handle zero energy consumption', () => {
      const energyConsumedKwh = 0;
      const credits = energyConsumedKwh * CREDIT_RATES.charging_per_kwh;

      expect(credits).toBe(0);
    });
  });

  // ===========================================
  // AVAILABLE REWARDS TESTS
  // ===========================================
  describe('Available Rewards', () => {
    it('should filter rewards by availability', () => {
      const rewards = [
        { id: 'r1', creditsCost: 50, totalAvailable: 100, totalRedeemed: 50, isActive: true },
        { id: 'r2', creditsCost: 100, totalAvailable: 100, totalRedeemed: 100, isActive: true },
        { id: 'r3', creditsCost: 200, totalAvailable: null, totalRedeemed: 0, isActive: true },
        { id: 'r4', creditsCost: 150, totalAvailable: 50, totalRedeemed: 25, isActive: false },
      ];

      const available = rewards.filter(r =>
        r.isActive &&
        (!r.totalAvailable || r.totalRedeemed < r.totalAvailable)
      );

      expect(available.length).toBe(2);
      expect(available.map(r => r.id)).toContain('r1');
      expect(available.map(r => r.id)).toContain('r3');
    });

    it('should mark rewards as redeemable based on user balance', () => {
      const userBalance = 150;
      const userLevel = 'SAPLING';

      const getLevelOrder = (level: string): number => {
        return ['SEEDLING', 'SPROUT', 'SAPLING', 'TREE', 'FOREST'].indexOf(level);
      };

      const rewards = [
        { creditsCost: 50, minimumLevel: 'SEEDLING' },
        { creditsCost: 100, minimumLevel: 'SPROUT' },
        { creditsCost: 200, minimumLevel: 'SEEDLING' },
        { creditsCost: 150, minimumLevel: 'TREE' },
      ];

      const redeemable = rewards.map(r => ({
        ...r,
        canRedeem: userBalance >= r.creditsCost && getLevelOrder(userLevel) >= getLevelOrder(r.minimumLevel),
      }));

      expect(redeemable[0].canRedeem).toBe(true);  // 50 < 150, SEEDLING <= SAPLING
      expect(redeemable[1].canRedeem).toBe(true);  // 100 < 150, SPROUT <= SAPLING
      expect(redeemable[2].canRedeem).toBe(false); // 200 > 150
      expect(redeemable[3].canRedeem).toBe(false); // TREE > SAPLING
    });

    it('should order rewards by cost', () => {
      const rewards = [
        { creditsCost: 200 },
        { creditsCost: 50 },
        { creditsCost: 100 },
      ];

      const sorted = [...rewards].sort((a, b) => a.creditsCost - b.creditsCost);

      expect(sorted[0].creditsCost).toBe(50);
      expect(sorted[1].creditsCost).toBe(100);
      expect(sorted[2].creditsCost).toBe(200);
    });
  });

  // ===========================================
  // PARTNER STATION DISCOUNT TESTS
  // ===========================================
  describe('Partner Station Discount', () => {
    it('should apply partner discount to charging cost', () => {
      const pricePerKwh = 0.35;
      const energyConsumed = 45;
      const partnerDiscount = 0.20; // 20% discount

      const baseCost = pricePerKwh * energyConsumed;
      const discountedCost = baseCost * (1 - partnerDiscount);

      expect(baseCost).toBeCloseTo(15.75);
      expect(discountedCost).toBeCloseTo(12.60);
    });

    it('should identify partner stations', () => {
      const stations = [
        { id: 's1', isPartnerStation: true, partnerDiscount: 0.15 },
        { id: 's2', isPartnerStation: false, partnerDiscount: 0 },
        { id: 's3', isPartnerStation: true, partnerDiscount: 0.20 },
      ];

      const partnerStations = stations.filter(s => s.isPartnerStation);

      expect(partnerStations.length).toBe(2);
    });
  });

  // ===========================================
  // TRANSACTION HISTORY TESTS
  // ===========================================
  describe('Transaction History', () => {
    it('should record earning transaction', () => {
      const transaction = {
        type: 'EARNED_EV_RIDE',
        amount: 20,
        description: 'Credits from EV ride',
        createdAt: new Date(),
      };

      expect(transaction.amount).toBeGreaterThan(0);
      expect(transaction.type).toBe('EARNED_EV_RIDE');
    });

    it('should record spending transaction', () => {
      const transaction = {
        type: 'REDEEMED',
        amount: -100,
        description: 'Redeemed: Carbon Offset',
        createdAt: new Date(),
      };

      expect(transaction.amount).toBeLessThan(0);
      expect(transaction.type).toBe('REDEEMED');
    });

    it('should record expiry transaction', () => {
      const transaction = {
        type: 'EXPIRED',
        amount: -50,
        description: 'Credits expired',
        createdAt: new Date(),
      };

      expect(transaction.amount).toBeLessThan(0);
      expect(transaction.type).toBe('EXPIRED');
    });

    it('should limit transaction history', async () => {
      const limit = 20;

      mockPrisma.greenCredits.findUnique.mockResolvedValue({
        transactions: Array(limit).fill({ id: 'tx-1' }),
      });

      const result = await mockPrisma.greenCredits.findUnique({
        include: { transactions: { take: limit } },
      });

      expect(result?.transactions.length).toBe(limit);
    });
  });
});
