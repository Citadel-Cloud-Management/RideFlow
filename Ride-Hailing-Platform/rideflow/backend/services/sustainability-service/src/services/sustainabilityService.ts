import { PrismaClient } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import Redis from 'ioredis';
import * as geolib from 'geolib';

// Define enums locally (matches Prisma schema)
enum UserType {
  RIDER = 'RIDER',
  DRIVER = 'DRIVER',
  ADMIN = 'ADMIN',
}

enum PeriodType {
  DAILY = 'DAILY',
  WEEKLY = 'WEEKLY',
  MONTHLY = 'MONTHLY',
  YEARLY = 'YEARLY',
}

enum GreenLevel {
  SEEDLING = 'SEEDLING',
  SPROUT = 'SPROUT',
  SAPLING = 'SAPLING',
  TREE = 'TREE',
  FOREST = 'FOREST',
}

export enum GreenTransactionType {
  EARNED = 'EARNED',
  REDEEMED = 'REDEEMED',
  EXPIRED = 'EXPIRED',
  BONUS = 'BONUS',
  EARNED_CHARGING = 'EARNED_CHARGING',
  EARNED_EV_RIDE = 'EARNED_EV_RIDE',
  EARNED_POOL_RIDE = 'EARNED_POOL_RIDE',
}

enum StationStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  MAINTENANCE = 'MAINTENANCE',
  OPERATIONAL = 'OPERATIONAL',
  PARTIAL = 'PARTIAL',
}

enum SessionStatus {
  ACTIVE = 'ACTIVE',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
  IN_PROGRESS = 'IN_PROGRESS',
}

const prisma = new PrismaClient();
const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

// Carbon emission factors (kg CO2 per km)
const EMISSION_FACTORS = {
  gasoline: 0.21,        // Average gasoline car
  diesel: 0.17,          // Diesel car
  hybrid: 0.10,          // Hybrid
  plugin_hybrid: 0.06,   // Plugin hybrid
  electric: 0.02,        // EV (accounting for electricity generation)
};

// Green credits earning rates
const CREDIT_RATES = {
  ev_ride_per_km: 2,
  pool_ride_per_km: 1,
  charging_per_kwh: 5,
  referral_ev_driver: 100,
  first_ev_ride: 50,
};

// Level thresholds
const LEVEL_THRESHOLDS: Record<GreenLevel, number> = {
  SEEDLING: 0,
  SPROUT: 100,
  SAPLING: 500,
  TREE: 1500,
  FOREST: 5000,
};

export class SustainabilityService {
  // ============================================
  // EV VEHICLE MANAGEMENT
  // ============================================

  async registerEVVehicle(
    driverId: string,
    vehicleId: string,
    specs: {
      make: string;
      model: string;
      year: number;
      batteryCapacityKwh: number;
      rangeKm: number;
      chargerTypes: string[];
      isPluginHybrid?: boolean;
    }
  ): Promise<any> {
    return prisma.eVVehicle.create({
      data: {
        driverId,
        vehicleId,
        ...specs,
        chargerTypes: specs.chargerTypes as any[],
        isPluginHybrid: specs.isPluginHybrid || false,
      },
    });
  }

  async verifyEVVehicle(vehicleId: string): Promise<any> {
    return prisma.eVVehicle.update({
      where: { vehicleId },
      data: {
        isVerified: true,
        verifiedAt: new Date(),
      },
    });
  }

  async updateBatteryStatus(
    vehicleId: string,
    batteryLevel: number,
    estimatedRange?: number
  ): Promise<any> {
    return prisma.eVVehicle.update({
      where: { vehicleId },
      data: {
        currentBatteryLevel: batteryLevel,
        estimatedRange,
        lastChargingUpdate: new Date(),
      },
    });
  }

  async getEVVehicle(vehicleId: string): Promise<any> {
    return prisma.eVVehicle.findUnique({ where: { vehicleId } });
  }

  async getDriverEVVehicles(driverId: string): Promise<any[]> {
    return prisma.eVVehicle.findMany({ where: { driverId } });
  }

  // ============================================
  // CHARGING STATIONS
  // ============================================

  async getNearbyChargingStations(
    lat: number,
    lng: number,
    options: {
      radiusKm?: number;
      chargerTypes?: string[];
      onlyAvailable?: boolean;
      onlyPartner?: boolean;
    } = {}
  ): Promise<any[]> {
    const stations = await prisma.chargingStation.findMany({
      where: {
        status: { in: [StationStatus.OPERATIONAL, StationStatus.PARTIAL] },
        ...(options.onlyPartner && { isPartnerStation: true }),
      },
    });

    // Filter by distance and other criteria
    const radiusMeters = (options.radiusKm || 10) * 1000;

    return stations
      .map(station => {
        const distance = geolib.getDistance(
          { latitude: lat, longitude: lng },
          { latitude: station.latitude, longitude: station.longitude }
        );
        return { ...station, distance };
      })
      .filter(station => {
        if (station.distance > radiusMeters) return false;
        if (options.onlyAvailable && station.availablePorts === 0) return false;
        if (options.chargerTypes && options.chargerTypes.length > 0) {
          const hasMatchingCharger = options.chargerTypes.some(type =>
            station.chargerTypes.includes(type as any)
          );
          if (!hasMatchingCharger) return false;
        }
        return true;
      })
      .sort((a, b) => a.distance - b.distance);
  }

  async getChargingStation(stationId: string): Promise<any> {
    return prisma.chargingStation.findUnique({
      where: { id: stationId },
      include: {
        reviews: { orderBy: { createdAt: 'desc' }, take: 10 },
        sessions: { where: { status: SessionStatus.IN_PROGRESS } },
      },
    });
  }

  async addChargingStation(station: {
    name: string;
    operatorName?: string;
    latitude: number;
    longitude: number;
    address: string;
    city: string;
    state: string;
    chargerTypes: string[];
    totalPorts: number;
    powerOutputKw: number;
    pricePerKwh?: number;
    isPublic?: boolean;
    is24Hours?: boolean;
    amenities?: string[];
    isPartnerStation?: boolean;
    partnerDiscount?: number;
  }): Promise<any> {
    return prisma.chargingStation.create({
      data: {
        ...station,
        chargerTypes: station.chargerTypes as any[],
        amenities: station.amenities || [],
        availablePorts: station.totalPorts,
      },
    });
  }

  async updateStationAvailability(stationId: string, availablePorts: number): Promise<any> {
    return prisma.chargingStation.update({
      where: { id: stationId },
      data: {
        availablePorts,
        lastStatusUpdate: new Date(),
      },
    });
  }

  // ============================================
  // CHARGING SESSIONS
  // ============================================

  async startChargingSession(
    driverId: string,
    vehicleId: string,
    stationId: string,
    startBatteryLevel: number
  ): Promise<any> {
    // Update station availability
    const station = await prisma.chargingStation.findUnique({ where: { id: stationId } });
    if (!station || station.availablePorts === 0) {
      throw new Error('No charging ports available');
    }

    await prisma.chargingStation.update({
      where: { id: stationId },
      data: { availablePorts: { decrement: 1 } },
    });

    return prisma.chargingSession.create({
      data: {
        stationId,
        driverId,
        vehicleId,
        startTime: new Date(),
        startBatteryLevel,
        status: SessionStatus.IN_PROGRESS,
      },
    });
  }

  async endChargingSession(
    sessionId: string,
    endBatteryLevel: number
  ): Promise<any> {
    const session = await prisma.chargingSession.findUnique({
      where: { id: sessionId },
      include: { station: true },
    });

    if (!session) throw new Error('Session not found');

    const endTime = new Date();
    const duration = Math.round((endTime.getTime() - session.startTime.getTime()) / 60000);

    // Calculate energy consumed
    const vehicle = await prisma.eVVehicle.findUnique({ where: { vehicleId: session.vehicleId } });
    const batteryDiff = endBatteryLevel - session.startBatteryLevel;
    const energyConsumedKwh = vehicle
      ? (batteryDiff / 100) * vehicle.batteryCapacityKwh
      : batteryDiff * 0.6; // Estimate 60 kWh battery

    // Calculate cost
    const totalCost = session.station.pricePerKwh
      ? energyConsumedKwh * session.station.pricePerKwh
      : 0;

    // Calculate green credits
    const greenCreditsEarned = energyConsumedKwh * CREDIT_RATES.charging_per_kwh;

    // Update session
    const updatedSession = await prisma.chargingSession.update({
      where: { id: sessionId },
      data: {
        endTime,
        duration,
        endBatteryLevel,
        energyConsumedKwh,
        totalCost,
        greenCreditsEarned,
        status: SessionStatus.COMPLETED,
      },
    });

    // Update station availability
    await prisma.chargingStation.update({
      where: { id: session.stationId },
      data: { availablePorts: { increment: 1 } },
    });

    // Award green credits
    await this.awardGreenCredits(
      session.driverId,
      UserType.DRIVER,
      greenCreditsEarned,
      GreenTransactionType.EARNED_CHARGING,
      'charging',
      sessionId,
      `Earned from charging session`
    );

    // Update vehicle battery
    await this.updateBatteryStatus(session.vehicleId, endBatteryLevel);

    return updatedSession;
  }

  async getDriverChargingSessions(driverId: string, limit: number = 20): Promise<any[]> {
    return prisma.chargingSession.findMany({
      where: { driverId },
      include: { station: true },
      orderBy: { startTime: 'desc' },
      take: limit,
    });
  }

  // ============================================
  // STATION REVIEWS
  // ============================================

  async addStationReview(
    stationId: string,
    userId: string,
    rating: number,
    comment?: string,
    tags?: string[]
  ): Promise<any> {
    const review = await prisma.stationReview.create({
      data: {
        stationId,
        userId,
        rating: Math.min(5, Math.max(1, rating)),
        comment,
        tags: tags || [],
      },
    });

    // Update station average rating
    const reviews = await prisma.stationReview.findMany({ where: { stationId } });
    const avgRating = reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length;

    await prisma.chargingStation.update({
      where: { id: stationId },
      data: {
        averageRating: avgRating,
        totalRatings: reviews.length,
      },
    });

    return review;
  }

  // ============================================
  // CARBON FOOTPRINT TRACKING
  // ============================================

  async trackRideEmissions(
    userId: string,
    userType: UserType,
    rideDetails: {
      distanceKm: number;
      isEV: boolean;
      isPooled: boolean;
      vehicleType?: 'gasoline' | 'diesel' | 'hybrid' | 'plugin_hybrid' | 'electric';
    }
  ): Promise<{ emissions: number; saved: number; credits: number }> {
    const vehicleType = rideDetails.vehicleType ||
      (rideDetails.isEV ? 'electric' : 'gasoline');

    const emissionFactor = EMISSION_FACTORS[vehicleType];
    const baseEmissions = rideDetails.distanceKm * EMISSION_FACTORS.gasoline;
    const actualEmissions = rideDetails.distanceKm * emissionFactor;

    // Pooled rides further reduce emissions
    const poolingFactor = rideDetails.isPooled ? 0.5 : 1;
    const finalEmissions = actualEmissions * poolingFactor;
    const emissionsSaved = baseEmissions - finalEmissions;

    // Calculate green credits
    let creditsEarned = 0;
    if (rideDetails.isEV) {
      creditsEarned += rideDetails.distanceKm * CREDIT_RATES.ev_ride_per_km;
    }
    if (rideDetails.isPooled) {
      creditsEarned += rideDetails.distanceKm * CREDIT_RATES.pool_ride_per_km;
    }

    // Update carbon footprint record
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    await prisma.carbonFootprint.upsert({
      where: {
        userId_userType_periodType_periodStart: {
          userId,
          userType,
          periodType: PeriodType.DAILY,
          periodStart: today,
        },
      },
      update: {
        totalEmissionsKg: { increment: finalEmissions },
        evEmissionsKg: rideDetails.isEV ? { increment: finalEmissions } : undefined,
        gasEmissionsKg: !rideDetails.isEV ? { increment: finalEmissions } : undefined,
        totalRides: { increment: 1 },
        evRides: rideDetails.isEV ? { increment: 1 } : undefined,
        pooledRides: rideDetails.isPooled ? { increment: 1 } : undefined,
        totalDistanceKm: { increment: rideDetails.distanceKm },
        evDistanceKm: rideDetails.isEV ? { increment: rideDetails.distanceKm } : undefined,
        emissionsSavedKg: { increment: emissionsSaved },
        treesEquivalent: { increment: emissionsSaved / 22 }, // ~22kg CO2 per tree/year
      },
      create: {
        userId,
        userType,
        periodType: PeriodType.DAILY,
        periodStart: today,
        periodEnd: tomorrow,
        totalEmissionsKg: finalEmissions,
        evEmissionsKg: rideDetails.isEV ? finalEmissions : 0,
        gasEmissionsKg: !rideDetails.isEV ? finalEmissions : 0,
        totalRides: 1,
        evRides: rideDetails.isEV ? 1 : 0,
        pooledRides: rideDetails.isPooled ? 1 : 0,
        totalDistanceKm: rideDetails.distanceKm,
        evDistanceKm: rideDetails.isEV ? rideDetails.distanceKm : 0,
        emissionsSavedKg: emissionsSaved,
        treesEquivalent: emissionsSaved / 22,
      },
    });

    // Award green credits
    if (creditsEarned > 0) {
      const transactionType = rideDetails.isEV
        ? GreenTransactionType.EARNED_EV_RIDE
        : GreenTransactionType.EARNED_POOL_RIDE;

      await this.awardGreenCredits(
        userId,
        userType,
        creditsEarned,
        transactionType,
        'ride',
        undefined,
        `Credits from ${rideDetails.isEV ? 'EV' : 'pooled'} ride`
      );
    }

    return {
      emissions: finalEmissions,
      saved: emissionsSaved,
      credits: creditsEarned,
    };
  }

  async getCarbonFootprint(
    userId: string,
    userType: UserType,
    periodType: PeriodType
  ): Promise<any> {
    const now = new Date();
    let periodStart: Date;

    switch (periodType) {
      case PeriodType.DAILY:
        periodStart = new Date(now.setHours(0, 0, 0, 0));
        break;
      case PeriodType.WEEKLY:
        periodStart = new Date(now);
        periodStart.setDate(periodStart.getDate() - periodStart.getDay());
        periodStart.setHours(0, 0, 0, 0);
        break;
      case PeriodType.MONTHLY:
        periodStart = new Date(now.getFullYear(), now.getMonth(), 1);
        break;
      case PeriodType.YEARLY:
        periodStart = new Date(now.getFullYear(), 0, 1);
        break;
    }

    const records = await prisma.carbonFootprint.findMany({
      where: {
        userId,
        userType,
        periodStart: { gte: periodStart },
      },
    });

    // Aggregate records
    const summary = records.reduce(
      (acc, record) => ({
        totalEmissionsKg: acc.totalEmissionsKg + record.totalEmissionsKg,
        evEmissionsKg: acc.evEmissionsKg + record.evEmissionsKg,
        gasEmissionsKg: acc.gasEmissionsKg + record.gasEmissionsKg,
        totalRides: acc.totalRides + record.totalRides,
        evRides: acc.evRides + record.evRides,
        pooledRides: acc.pooledRides + record.pooledRides,
        totalDistanceKm: acc.totalDistanceKm + record.totalDistanceKm,
        evDistanceKm: acc.evDistanceKm + record.evDistanceKm,
        emissionsSavedKg: acc.emissionsSavedKg + record.emissionsSavedKg,
        treesEquivalent: acc.treesEquivalent + record.treesEquivalent,
      }),
      {
        totalEmissionsKg: 0,
        evEmissionsKg: 0,
        gasEmissionsKg: 0,
        totalRides: 0,
        evRides: 0,
        pooledRides: 0,
        totalDistanceKm: 0,
        evDistanceKm: 0,
        emissionsSavedKg: 0,
        treesEquivalent: 0,
      }
    );

    return {
      period: periodType,
      periodStart,
      ...summary,
      evPercentage: summary.totalRides > 0
        ? Math.round((summary.evRides / summary.totalRides) * 100)
        : 0,
      pooledPercentage: summary.totalRides > 0
        ? Math.round((summary.pooledRides / summary.totalRides) * 100)
        : 0,
    };
  }

  // ============================================
  // GREEN CREDITS
  // ============================================

  async getOrCreateGreenCredits(userId: string, userType: UserType): Promise<any> {
    let credits = await prisma.greenCredits.findUnique({ where: { userId } });

    if (!credits) {
      credits = await prisma.greenCredits.create({
        data: { userId, userType },
      });
    }

    return credits;
  }

  async awardGreenCredits(
    userId: string,
    userType: UserType,
    amount: number,
    transactionType: GreenTransactionType,
    referenceType?: string,
    referenceId?: string,
    description?: string
  ): Promise<any> {
    const credits = await this.getOrCreateGreenCredits(userId, userType);

    // Create transaction
    await prisma.greenTransaction.create({
      data: {
        creditsId: credits.id,
        type: transactionType,
        amount,
        description: description || `Earned ${amount} green credits`,
        referenceType,
        referenceId,
      },
    });

    // Update balance and level
    const newTotal = credits.totalEarned + amount;
    const newBalance = credits.currentBalance + amount;
    const newLevel = this.calculateGreenLevel(newTotal);
    const levelProgress = this.calculateLevelProgress(newTotal, newLevel);

    return prisma.greenCredits.update({
      where: { id: credits.id },
      data: {
        totalEarned: newTotal,
        currentBalance: newBalance,
        greenLevel: newLevel,
        levelProgress,
      },
    });
  }

  async redeemGreenCredits(userId: string, rewardId: string): Promise<any> {
    const credits = await prisma.greenCredits.findUnique({ where: { userId } });
    if (!credits) throw new Error('Credits not found');

    const reward = await prisma.greenReward.findUnique({ where: { id: rewardId } });
    if (!reward || !reward.isActive) throw new Error('Reward not available');

    if (credits.currentBalance < reward.creditsCost) {
      throw new Error('Insufficient credits');
    }

    if (this.getLevelOrder(credits.greenLevel) < this.getLevelOrder(reward.minimumLevel)) {
      throw new Error(`Minimum level ${reward.minimumLevel} required`);
    }

    if (reward.totalAvailable && reward.totalRedeemed >= reward.totalAvailable) {
      throw new Error('Reward sold out');
    }

    // Create redemption
    const code = this.generateRedemptionCode();
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + reward.validityDays);

    const redeemed = await prisma.redeemedReward.create({
      data: {
        rewardId,
        userId,
        creditsCost: reward.creditsCost,
        expiresAt,
        code,
      },
    });

    // Deduct credits
    await prisma.greenCredits.update({
      where: { id: credits.id },
      data: {
        currentBalance: { decrement: reward.creditsCost },
        totalRedeemed: { increment: reward.creditsCost },
      },
    });

    // Create transaction
    await prisma.greenTransaction.create({
      data: {
        creditsId: credits.id,
        type: GreenTransactionType.REDEEMED,
        amount: -reward.creditsCost,
        description: `Redeemed: ${reward.name}`,
        referenceType: 'reward',
        referenceId: rewardId,
      },
    });

    // Update reward redemption count
    await prisma.greenReward.update({
      where: { id: rewardId },
      data: { totalRedeemed: { increment: 1 } },
    });

    return redeemed;
  }

  async getGreenCreditsBalance(userId: string): Promise<any> {
    const credits = await prisma.greenCredits.findUnique({
      where: { userId },
      include: {
        transactions: { orderBy: { createdAt: 'desc' }, take: 20 },
      },
    });

    if (!credits) {
      return {
        balance: 0,
        totalEarned: 0,
        totalRedeemed: 0,
        level: GreenLevel.SEEDLING,
        levelProgress: 0,
        transactions: [],
      };
    }

    return {
      balance: credits.currentBalance,
      totalEarned: credits.totalEarned,
      totalRedeemed: credits.totalRedeemed,
      level: credits.greenLevel,
      levelProgress: credits.levelProgress,
      nextLevel: this.getNextLevel(credits.greenLevel),
      creditsToNextLevel: this.getCreditsToNextLevel(credits.totalEarned, credits.greenLevel),
      transactions: credits.transactions,
    };
  }

  async getAvailableRewards(userId: string): Promise<any[]> {
    const credits = await prisma.greenCredits.findUnique({ where: { userId } });
    const userLevel = credits?.greenLevel || GreenLevel.SEEDLING;
    const userBalance = credits?.currentBalance || 0;

    const rewards = await prisma.greenReward.findMany({
      where: { isActive: true },
      orderBy: { creditsCost: 'asc' },
    });

    return rewards.map(reward => ({
      ...reward,
      canRedeem:
        userBalance >= reward.creditsCost &&
        this.getLevelOrder(userLevel) >= this.getLevelOrder(reward.minimumLevel) &&
        (!reward.totalAvailable || reward.totalRedeemed < reward.totalAvailable),
    }));
  }

  // ============================================
  // CAMPAIGNS
  // ============================================

  async getActiveCampaigns(): Promise<any[]> {
    const now = new Date();
    return prisma.greenCampaign.findMany({
      where: {
        isActive: true,
        startDate: { lte: now },
        endDate: { gte: now },
      },
    });
  }

  async updateCampaignProgress(campaignId: string, incrementValue: number): Promise<any> {
    return prisma.greenCampaign.update({
      where: { id: campaignId },
      data: { currentProgress: { increment: incrementValue } },
    });
  }

  // ============================================
  // HELPER METHODS
  // ============================================

  private calculateGreenLevel(totalCredits: number): GreenLevel {
    if (totalCredits >= LEVEL_THRESHOLDS.FOREST) return GreenLevel.FOREST;
    if (totalCredits >= LEVEL_THRESHOLDS.TREE) return GreenLevel.TREE;
    if (totalCredits >= LEVEL_THRESHOLDS.SAPLING) return GreenLevel.SAPLING;
    if (totalCredits >= LEVEL_THRESHOLDS.SPROUT) return GreenLevel.SPROUT;
    return GreenLevel.SEEDLING;
  }

  private calculateLevelProgress(totalCredits: number, currentLevel: GreenLevel): number {
    const levels = Object.keys(LEVEL_THRESHOLDS) as GreenLevel[];
    const currentIndex = levels.indexOf(currentLevel);

    if (currentIndex === levels.length - 1) return 100; // Max level

    const currentThreshold = LEVEL_THRESHOLDS[currentLevel];
    const nextThreshold = LEVEL_THRESHOLDS[levels[currentIndex + 1]];
    const range = nextThreshold - currentThreshold;
    const progress = totalCredits - currentThreshold;

    return Math.min(100, Math.round((progress / range) * 100));
  }

  private getNextLevel(currentLevel: GreenLevel): GreenLevel | null {
    const levels = Object.keys(LEVEL_THRESHOLDS) as GreenLevel[];
    const currentIndex = levels.indexOf(currentLevel);
    return currentIndex < levels.length - 1 ? levels[currentIndex + 1] : null;
  }

  private getCreditsToNextLevel(totalCredits: number, currentLevel: GreenLevel): number {
    const nextLevel = this.getNextLevel(currentLevel);
    if (!nextLevel) return 0;
    return Math.max(0, LEVEL_THRESHOLDS[nextLevel] - totalCredits);
  }

  private getLevelOrder(level: GreenLevel): number {
    const levels = Object.keys(LEVEL_THRESHOLDS) as GreenLevel[];
    return levels.indexOf(level);
  }

  private generateRedemptionCode(): string {
    return `GREEN-${uuidv4().replace(/-/g, '').substring(0, 10).toUpperCase()}`;
  }
}

export const sustainabilityService = new SustainabilityService();
