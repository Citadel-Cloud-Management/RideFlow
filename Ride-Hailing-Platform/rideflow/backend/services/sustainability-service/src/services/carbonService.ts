import { PrismaClient, UserType, PeriodType } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Carbon emission factors (kg CO2 per km)
 * Based on average vehicle emissions data
 */
export const EMISSION_FACTORS = {
  // Vehicle types
  gasoline: 0.21,        // Average gasoline car
  diesel: 0.17,          // Diesel car
  hybrid: 0.10,          // Hybrid vehicle
  plugin_hybrid: 0.06,   // Plugin hybrid
  electric: 0.02,        // EV (accounting for electricity generation)

  // Transportation modes for comparison
  solo_driving: 0.21,    // Driving alone
  bus: 0.089,           // Public bus per passenger
  train: 0.041,         // Train per passenger
  bike: 0,              // Zero emissions
  walking: 0,           // Zero emissions
};

/**
 * Carbon offset pricing (USD per kg CO2)
 * Based on typical carbon offset programs
 */
const CARBON_OFFSET_PRICE_PER_KG = 0.015; // ~$15 per ton

/**
 * Average annual CO2 absorbed by one tree
 */
const CO2_PER_TREE_PER_YEAR = 22; // kg

export interface TripEmissionsResult {
  emissionsKg: number;
  vehicleType: string;
  distance: number;
  equivalentTrees: number;
}

export interface UserCarbonFootprint {
  userId: string;
  period: PeriodType;
  periodStart: Date;
  periodEnd?: Date;
  totalEmissionsKg: number;
  evEmissionsKg: number;
  gasEmissionsKg: number;
  totalRides: number;
  evRides: number;
  pooledRides: number;
  totalDistanceKm: number;
  evDistanceKm: number;
  emissionsSavedKg: number;
  treesEquivalent: number;
  averageEmissionsPerRide: number;
  evPercentage: number;
  pooledPercentage: number;
}

export interface EmissionsSavedResult {
  totalSavedKg: number;
  comparedToSoloDriving: number;
  equivalentTrees: number;
  percentageReduction: number;
  breakdown: {
    evSavings: number;
    poolingSavings: number;
  };
}

export interface CarbonOffsetResult {
  emissionsKg: number;
  offsetCostUSD: number;
  treesEquivalent: number;
  recommendation: string;
}

export class CarbonService {
  /**
   * Calculate CO2 emissions for a single trip
   * @param distance - Distance in kilometers
   * @param vehicleType - Type of vehicle used
   * @param isPooled - Whether the ride was pooled (carpooling)
   * @returns Trip emissions data
   */
  calculateTripEmissions(
    distance: number,
    vehicleType: keyof typeof EMISSION_FACTORS = 'gasoline',
    isPooled: boolean = false
  ): TripEmissionsResult {
    if (distance < 0) {
      throw new Error('Distance must be non-negative');
    }

    const emissionFactor = EMISSION_FACTORS[vehicleType] || EMISSION_FACTORS.gasoline;
    let baseEmissions = distance * emissionFactor;

    // Pooled rides reduce per-person emissions by ~50%
    if (isPooled) {
      baseEmissions *= 0.5;
    }

    return {
      emissionsKg: parseFloat(baseEmissions.toFixed(3)),
      vehicleType,
      distance,
      equivalentTrees: parseFloat((baseEmissions / CO2_PER_TREE_PER_YEAR).toFixed(3)),
    };
  }

  /**
   * Get user's carbon footprint for a specific period
   * @param userId - User ID
   * @param period - Time period (DAILY, WEEKLY, MONTHLY, YEARLY)
   * @returns Aggregated carbon footprint data
   */
  async getUserCarbonFootprint(
    userId: string,
    period: PeriodType = PeriodType.MONTHLY
  ): Promise<UserCarbonFootprint> {
    const now = new Date();
    let periodStart: Date;
    let periodEnd: Date | undefined;

    // Calculate period boundaries
    switch (period) {
      case PeriodType.DAILY:
        periodStart = new Date(now);
        periodStart.setHours(0, 0, 0, 0);
        periodEnd = new Date(periodStart);
        periodEnd.setDate(periodEnd.getDate() + 1);
        break;

      case PeriodType.WEEKLY:
        periodStart = new Date(now);
        periodStart.setDate(periodStart.getDate() - periodStart.getDay());
        periodStart.setHours(0, 0, 0, 0);
        periodEnd = new Date(periodStart);
        periodEnd.setDate(periodEnd.getDate() + 7);
        break;

      case PeriodType.MONTHLY:
        periodStart = new Date(now.getFullYear(), now.getMonth(), 1);
        periodEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);
        break;

      case PeriodType.YEARLY:
        periodStart = new Date(now.getFullYear(), 0, 1);
        periodEnd = new Date(now.getFullYear() + 1, 0, 1);
        break;

      default:
        periodStart = new Date(now.getFullYear(), now.getMonth(), 1);
        periodEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    }

    // Fetch carbon footprint records for the period
    const records = await prisma.carbonFootprint.findMany({
      where: {
        userId,
        periodStart: {
          gte: periodStart,
          ...(periodEnd && { lt: periodEnd }),
        },
      },
    });

    // Aggregate all records
    const aggregated = records.reduce(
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

    const averageEmissionsPerRide = aggregated.totalRides > 0
      ? aggregated.totalEmissionsKg / aggregated.totalRides
      : 0;

    const evPercentage = aggregated.totalRides > 0
      ? Math.round((aggregated.evRides / aggregated.totalRides) * 100)
      : 0;

    const pooledPercentage = aggregated.totalRides > 0
      ? Math.round((aggregated.pooledRides / aggregated.totalRides) * 100)
      : 0;

    return {
      userId,
      period,
      periodStart,
      periodEnd,
      ...aggregated,
      averageEmissionsPerRide: parseFloat(averageEmissionsPerRide.toFixed(3)),
      evPercentage,
      pooledPercentage,
    };
  }

  /**
   * Calculate emissions saved compared to solo driving
   * @param userId - User ID
   * @param period - Time period to analyze
   * @returns Emissions savings data
   */
  async getEmissionsSaved(
    userId: string,
    period: PeriodType = PeriodType.MONTHLY
  ): Promise<EmissionsSavedResult> {
    const footprint = await this.getUserCarbonFootprint(userId, period);

    // Calculate what emissions would have been if driving alone in a gasoline car
    const soloDrivingEmissions = footprint.totalDistanceKm * EMISSION_FACTORS.solo_driving;
    const actualEmissions = footprint.totalEmissionsKg;
    const totalSaved = soloDrivingEmissions - actualEmissions;

    // Break down savings by source
    const evDistance = footprint.evDistanceKm;
    const evSavings = evDistance * (EMISSION_FACTORS.gasoline - EMISSION_FACTORS.electric);

    // Estimate pooling savings (rough calculation)
    const pooledDistance = footprint.totalDistanceKm * (footprint.pooledPercentage / 100);
    const poolingSavings = pooledDistance * EMISSION_FACTORS.gasoline * 0.5; // 50% reduction

    const percentageReduction = soloDrivingEmissions > 0
      ? (totalSaved / soloDrivingEmissions) * 100
      : 0;

    return {
      totalSavedKg: parseFloat(totalSaved.toFixed(3)),
      comparedToSoloDriving: parseFloat(soloDrivingEmissions.toFixed(3)),
      equivalentTrees: parseFloat((totalSaved / CO2_PER_TREE_PER_YEAR).toFixed(3)),
      percentageReduction: parseFloat(percentageReduction.toFixed(1)),
      breakdown: {
        evSavings: parseFloat(evSavings.toFixed(3)),
        poolingSavings: parseFloat(poolingSavings.toFixed(3)),
      },
    };
  }

  /**
   * Calculate the cost to offset given emissions through carbon offset programs
   * @param emissions - Emissions in kg CO2
   * @returns Carbon offset information
   */
  getCarbonOffset(emissions: number): CarbonOffsetResult {
    if (emissions < 0) {
      throw new Error('Emissions must be non-negative');
    }

    const offsetCost = emissions * CARBON_OFFSET_PRICE_PER_KG;
    const treesEquivalent = emissions / CO2_PER_TREE_PER_YEAR;

    let recommendation: string;
    if (emissions < 10) {
      recommendation = 'Excellent! Your carbon footprint is very low. Keep up the eco-friendly choices!';
    } else if (emissions < 50) {
      recommendation = 'Good job! Consider offsetting your emissions by planting trees or supporting green initiatives.';
    } else if (emissions < 100) {
      recommendation = 'Moderate footprint. Try using EVs or pooled rides more often to reduce your impact.';
    } else {
      recommendation = 'High carbon footprint. Consider switching to EVs and carpooling to significantly reduce your environmental impact.';
    }

    return {
      emissionsKg: parseFloat(emissions.toFixed(3)),
      offsetCostUSD: parseFloat(offsetCost.toFixed(2)),
      treesEquivalent: parseFloat(treesEquivalent.toFixed(2)),
      recommendation,
    };
  }

  /**
   * Compare emissions across different transportation modes
   * @param distance - Distance in kilometers
   * @returns Comparison of emissions for different modes
   */
  compareTransportModes(distance: number): Record<string, TripEmissionsResult> {
    const modes = ['gasoline', 'electric', 'hybrid', 'bus', 'train', 'bike'] as const;

    const comparison: Record<string, TripEmissionsResult> = {};

    modes.forEach(mode => {
      comparison[mode] = this.calculateTripEmissions(distance, mode as keyof typeof EMISSION_FACTORS);
    });

    return comparison;
  }

  /**
   * Get eco-friendliness rating based on emissions
   * @param emissionsPerKm - Emissions in kg CO2 per km
   * @returns Rating from A+ to F
   */
  getEcoRating(emissionsPerKm: number): string {
    if (emissionsPerKm <= 0.02) return 'A+';
    if (emissionsPerKm <= 0.05) return 'A';
    if (emissionsPerKm <= 0.10) return 'B';
    if (emissionsPerKm <= 0.15) return 'C';
    if (emissionsPerKm <= 0.20) return 'D';
    if (emissionsPerKm <= 0.25) return 'E';
    return 'F';
  }

  /**
   * Calculate monthly carbon budget recommendation
   * @param targetReduction - Target reduction percentage (0-100)
   * @returns Recommended monthly emissions budget in kg
   */
  calculateCarbonBudget(targetReduction: number = 30): number {
    // Average person's monthly transportation emissions: ~180 kg CO2
    const averageMonthlyEmissions = 180;
    const reductionFactor = (100 - targetReduction) / 100;
    return parseFloat((averageMonthlyEmissions * reductionFactor).toFixed(2));
  }
}

export const carbonService = new CarbonService();
