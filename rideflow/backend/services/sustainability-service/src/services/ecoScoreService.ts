import { PrismaClient, UserType, PeriodType, GreenTransactionType } from '@prisma/client';
import { sustainabilityService } from './sustainabilityService';

const prisma = new PrismaClient();

const EMISSION_FACTORS = {
  gasoline: 0.21,
  electric: 0.02,
};

const CREDIT_RATES = {
  first_ev_ride: 50,
  referral_ev_driver: 100,
};

/**
 * Service for calculating eco-scores, awarding achievements, and providing sustainability insights
 */
export class EcoScoreService {
  /**
   * Calculate user's eco-score based on their behavior
   * Score range: 0-100
   */
  async calculateEcoScore(userId: string, userType: UserType): Promise<{
    score: number;
    rating: string;
    breakdown: {
      evUsage: number;
      poolingRate: number;
      consistency: number;
      carbonReduction: number;
      greenActions: number;
    };
  }> {
    // Get user's monthly footprint
    const footprint = await sustainabilityService.getCarbonFootprint(userId, userType, PeriodType.MONTHLY);

    // Get green credits info
    const credits = await sustainabilityService.getOrCreateGreenCredits(userId, userType);

    // Calculate component scores (each out of 20)
    const evUsage = Math.min(20, (footprint.evPercentage / 100) * 20);
    const poolingRate = Math.min(20, (footprint.pooledPercentage / 100) * 20);

    // Consistency: reward regular eco-friendly choices
    const recentTransactions = await prisma.greenTransaction.count({
      where: {
        creditsId: credits.id,
        createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
        type: { in: [GreenTransactionType.EARNED_EV_RIDE, GreenTransactionType.EARNED_POOL_RIDE, GreenTransactionType.EARNED_CHARGING] },
      },
    });
    const consistency = Math.min(20, (recentTransactions / 20) * 20); // 20 eco-actions = max score

    // Carbon reduction vs average
    const averageEmissions = 180; // kg CO2 per month
    const reductionPercentage = footprint.totalRides > 0
      ? Math.max(0, ((averageEmissions - footprint.totalEmissionsKg) / averageEmissions) * 100)
      : 0;
    const carbonReduction = Math.min(20, (reductionPercentage / 50) * 20); // 50% reduction = max

    // Green actions (tree planting, etc.)
    const treesPlanted = await prisma.treePlanting.count({ where: { userId } });
    const greenActions = Math.min(20, treesPlanted * 2); // Each tree = 2 points

    const totalScore = Math.round(evUsage + poolingRate + consistency + carbonReduction + greenActions);

    // Determine rating
    let rating: string;
    if (totalScore >= 90) rating = 'Eco Champion';
    else if (totalScore >= 75) rating = 'Green Leader';
    else if (totalScore >= 60) rating = 'Eco Warrior';
    else if (totalScore >= 45) rating = 'Green Supporter';
    else if (totalScore >= 30) rating = 'Eco Beginner';
    else rating = 'Getting Started';

    return {
      score: totalScore,
      rating,
      breakdown: {
        evUsage: Math.round(evUsage),
        poolingRate: Math.round(poolingRate),
        consistency: Math.round(consistency),
        carbonReduction: Math.round(carbonReduction),
        greenActions: Math.round(greenActions),
      },
    };
  }

  /**
   * Award credits for specific eco-friendly actions
   */
  async awardCreditsForAction(
    userId: string,
    userType: UserType,
    action: 'first_ev_ride' | 'referral_ev_driver' | 'milestone_achieved' | 'streak_bonus',
    metadata?: any
  ): Promise<number> {
    let amount = 0;
    let description = '';
    let transactionType = GreenTransactionType.EARNED_EV_RIDE;

    switch (action) {
      case 'first_ev_ride':
        amount = CREDIT_RATES.first_ev_ride;
        description = 'Bonus: First EV ride completed!';
        transactionType = GreenTransactionType.EARNED_EV_RIDE;
        break;

      case 'referral_ev_driver':
        amount = CREDIT_RATES.referral_ev_driver;
        description = 'Bonus: Referred an EV driver to RideFlow';
        transactionType = GreenTransactionType.EARNED_EV_RIDE;
        break;

      case 'milestone_achieved':
        amount = metadata?.creditsAwarded || 50;
        description = `Milestone achieved: ${metadata?.milestone || 'Unknown'}`;
        transactionType = GreenTransactionType.EARNED_EV_RIDE;
        break;

      case 'streak_bonus':
        const streakDays = metadata?.streakDays || 7;
        amount = streakDays * 5; // 5 credits per day
        description = `Streak bonus: ${streakDays} days of eco-friendly rides!`;
        transactionType = GreenTransactionType.EARNED_EV_RIDE;
        break;
    }

    if (amount > 0) {
      await sustainabilityService.awardGreenCredits(
        userId,
        userType,
        amount,
        transactionType,
        'bonus',
        undefined,
        description
      );
    }

    return amount;
  }

  /**
   * Check and award achievements
   */
  async checkAndAwardAchievements(userId: string, userType: UserType): Promise<string[]> {
    const awarded: string[] = [];

    // Get user stats
    const footprint = await sustainabilityService.getCarbonFootprint(userId, userType, PeriodType.YEARLY);
    const treesPlanted = await prisma.treePlanting.count({ where: { userId } });
    const credits = await sustainabilityService.getOrCreateGreenCredits(userId, userType);

    // Check various achievements
    const achievements = [
      {
        id: 'ev_master',
        condition: footprint.evRides >= 100,
        name: 'EV Master - 100 EV rides',
        credits: 200,
      },
      {
        id: 'pool_champion',
        condition: footprint.pooledRides >= 50,
        name: 'Pooling Champion - 50 pooled rides',
        credits: 150,
      },
      {
        id: 'tree_planter',
        condition: treesPlanted >= 10,
        name: 'Tree Planter - Planted 10 trees',
        credits: 100,
      },
      {
        id: 'carbon_reducer',
        condition: footprint.emissionsSavedKg >= 100,
        name: 'Carbon Reducer - Saved 100kg CO2',
        credits: 250,
      },
      {
        id: 'green_millionaire',
        condition: credits.totalEarned >= 1000,
        name: 'Green Millionaire - Earned 1000 credits',
        credits: 500,
      },
    ];

    for (const achievement of achievements) {
      if (achievement.condition) {
        // Check if already awarded (in production, track in database)
        // For now, just add to awarded list
        awarded.push(achievement.name);

        // Award credits
        await sustainabilityService.awardGreenCredits(
          userId,
          userType,
          achievement.credits,
          GreenTransactionType.EARNED_EV_RIDE,
          'achievement',
          achievement.id,
          `Achievement unlocked: ${achievement.name}`
        );
      }
    }

    return awarded;
  }

  /**
   * Get sustainability insights and recommendations
   */
  async getSustainabilityInsights(userId: string, userType: UserType): Promise<{
    insights: string[];
    recommendations: string[];
    predictions: {
      monthlyEmissionsTrend: 'improving' | 'stable' | 'worsening';
      projectedYearlyEmissions: number;
      potentialSavings: number;
    };
  }> {
    const insights: string[] = [];
    const recommendations: string[] = [];

    // Get data
    const footprint = await sustainabilityService.getCarbonFootprint(userId, userType, PeriodType.MONTHLY);
    const ecoScore = await this.calculateEcoScore(userId, userType);

    // Generate insights
    if (footprint.evPercentage > 50) {
      insights.push(`You're using EVs for ${footprint.evPercentage}% of your rides - fantastic!`);
    } else if (footprint.evPercentage > 0) {
      insights.push(`You've taken ${footprint.evRides} EV rides. Keep it up!`);
    }

    if (footprint.pooledPercentage > 30) {
      insights.push(`${footprint.pooledPercentage}% of your rides are pooled - great for reducing emissions!`);
    }

    if (footprint.emissionsSavedKg > 0) {
      insights.push(`You've saved ${footprint.emissionsSavedKg.toFixed(1)}kg of CO2 - equivalent to ${footprint.treesEquivalent.toFixed(1)} trees!`);
    }

    // Generate recommendations
    if (footprint.evPercentage < 50) {
      recommendations.push('Try using EV rides more often to reduce your carbon footprint by up to 90%');
    }

    if (footprint.pooledPercentage < 30) {
      recommendations.push('Pool your rides when possible - it reduces emissions by 50% per person');
    }

    if (ecoScore.score < 60) {
      recommendations.push('Earn more green credits by consistently choosing eco-friendly options');
    }

    // Simple trend prediction
    const projectedYearlyEmissions = footprint.totalEmissionsKg * 12;
    const potentialSavings = footprint.totalDistanceKm * (EMISSION_FACTORS.gasoline - EMISSION_FACTORS.electric);

    let trend: 'improving' | 'stable' | 'worsening' = 'stable';
    if (footprint.evPercentage > 30 || footprint.pooledPercentage > 30) {
      trend = 'improving';
    }

    return {
      insights,
      recommendations,
      predictions: {
        monthlyEmissionsTrend: trend,
        projectedYearlyEmissions: Math.round(projectedYearlyEmissions),
        potentialSavings: Math.round(potentialSavings),
      },
    };
  }
}

export const ecoScoreService = new EcoScoreService();
