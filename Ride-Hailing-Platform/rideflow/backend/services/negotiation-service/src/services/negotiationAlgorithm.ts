import { logger } from '../config/logger';
import { config } from '../config/index';
import {
  Negotiation,
  DriverOffer,
  FareSuggestion,
  VehicleType,
  Location,
} from '../types/index';

// ===========================================
// NEGOTIATION ALGORITHM TYPES
// ===========================================

export interface OfferScore {
  offerId: string;
  driverId: string;
  totalScore: number;
  priceScore: number;
  etaScore: number;
  ratingScore: number;
  reliabilityScore: number;
  recommendation: 'highly_recommended' | 'recommended' | 'acceptable' | 'below_average';
  reasons: string[];
}

export interface CounterOfferSuggestion {
  suggestedAmount: number;
  confidence: number;
  reasoning: string;
  acceptanceProbability: number;
  alternatives: {
    aggressive: number;
    moderate: number;
    conservative: number;
  };
}

export interface AutoNegotiationConfig {
  enabled: boolean;
  maxRounds: number;
  maxAutoCounters: number;
  targetDiscount: number;
  minAcceptableDiscount: number;
  autoAcceptThreshold: number;
}

export interface MarketAnalysis {
  averageFare: number;
  medianFare: number;
  fareRange: { min: number; max: number };
  demandSupplyRatio: number;
  recommendedFare: number;
  priceVolatility: number;
  peakHourMultiplier: number;
  weatherMultiplier: number;
  eventMultiplier: number;
}

export interface NegotiationInsight {
  successProbability: number;
  estimatedFinalFare: number;
  estimatedTimeToAccept: number;
  tips: string[];
  marketConditions: 'buyer_favorable' | 'neutral' | 'seller_favorable';
}

// ===========================================
// SCORING WEIGHTS
// ===========================================

const SCORING_WEIGHTS = {
  price: 0.35,      // How good is the offered price
  eta: 0.25,        // How quickly can driver arrive
  rating: 0.25,     // Driver's customer rating
  reliability: 0.15, // Driver's completion rate / history
};

// ===========================================
// NEGOTIATION ALGORITHM SERVICE
// ===========================================

export class NegotiationAlgorithm {
  /**
   * Score and rank all offers for a negotiation
   */
  scoreOffers(negotiation: Negotiation, offers: DriverOffer[]): OfferScore[] {
    if (offers.length === 0) return [];

    const scores: OfferScore[] = offers.map((offer) => {
      const priceScore = this.calculatePriceScore(
        offer.offeredFare,
        negotiation.proposedFare,
        negotiation.suggestedMinFare,
        negotiation.suggestedMaxFare
      );

      const etaScore = this.calculateETAScore(offer.eta);
      const ratingScore = this.calculateRatingScore(offer.driverRating, offer.driverTotalRides);
      const reliabilityScore = this.calculateReliabilityScore(offer);

      const totalScore =
        priceScore * SCORING_WEIGHTS.price +
        etaScore * SCORING_WEIGHTS.eta +
        ratingScore * SCORING_WEIGHTS.rating +
        reliabilityScore * SCORING_WEIGHTS.reliability;

      const reasons = this.generateScoreReasons(offer, {
        priceScore,
        etaScore,
        ratingScore,
        reliabilityScore,
      });

      return {
        offerId: offer.id,
        driverId: offer.driverId,
        totalScore: Math.round(totalScore * 100) / 100,
        priceScore: Math.round(priceScore * 100) / 100,
        etaScore: Math.round(etaScore * 100) / 100,
        ratingScore: Math.round(ratingScore * 100) / 100,
        reliabilityScore: Math.round(reliabilityScore * 100) / 100,
        recommendation: this.getRecommendation(totalScore),
        reasons,
      };
    });

    // Sort by total score descending
    return scores.sort((a, b) => b.totalScore - a.totalScore);
  }

  /**
   * Calculate price score (0-1)
   * Higher score = better price for rider
   */
  private calculatePriceScore(
    offeredFare: number,
    proposedFare: number,
    minFare: number,
    maxFare: number
  ): number {
    // If offered fare is at or below proposed fare, excellent
    if (offeredFare <= proposedFare) {
      return 1.0;
    }

    // Score decreases as fare increases towards max
    const fareRange = maxFare - proposedFare;
    const fareAboveProposed = offeredFare - proposedFare;

    if (fareRange <= 0) return 0.5;

    const score = 1 - (fareAboveProposed / fareRange) * 0.5;
    return Math.max(0, Math.min(1, score));
  }

  /**
   * Calculate ETA score (0-1)
   * Higher score = shorter ETA
   */
  private calculateETAScore(etaSeconds: number): number {
    // Ideal ETA is under 5 minutes
    const idealETA = 5 * 60;
    // Maximum acceptable ETA is 15 minutes
    const maxETA = 15 * 60;

    if (etaSeconds <= idealETA) {
      return 1.0;
    }

    if (etaSeconds >= maxETA) {
      return 0.2;
    }

    // Linear decrease between ideal and max
    const range = maxETA - idealETA;
    const aboveIdeal = etaSeconds - idealETA;
    return 1 - (aboveIdeal / range) * 0.8;
  }

  /**
   * Calculate rating score (0-1)
   * Considers both rating and number of rides
   */
  private calculateRatingScore(rating: number, totalRides: number): number {
    // Base rating score (0-5 scale normalized to 0-1)
    const ratingNormalized = rating / 5;

    // Experience factor (more rides = more trustworthy rating)
    let experienceFactor = 1.0;
    if (totalRides < 10) {
      experienceFactor = 0.7;
    } else if (totalRides < 50) {
      experienceFactor = 0.85;
    } else if (totalRides < 100) {
      experienceFactor = 0.95;
    }

    // Minimum rating threshold
    if (rating < 4.0) {
      return ratingNormalized * experienceFactor * 0.7;
    }

    return ratingNormalized * experienceFactor;
  }

  /**
   * Calculate reliability score (0-1)
   * Based on driver's history
   */
  private calculateReliabilityScore(offer: DriverOffer): number {
    // For now, use a combination of available data
    // In production, would include acceptance rate, cancellation rate, etc.

    let score = 0.7; // Base score

    // Higher rides = more reliable
    if (offer.driverTotalRides > 100) {
      score += 0.15;
    } else if (offer.driverTotalRides > 50) {
      score += 0.1;
    } else if (offer.driverTotalRides > 20) {
      score += 0.05;
    }

    // Good rating indicates reliability
    if (offer.driverRating >= 4.8) {
      score += 0.15;
    } else if (offer.driverRating >= 4.5) {
      score += 0.1;
    }

    return Math.min(1, score);
  }

  /**
   * Generate human-readable reasons for the score
   */
  private generateScoreReasons(
    offer: DriverOffer,
    scores: { priceScore: number; etaScore: number; ratingScore: number; reliabilityScore: number }
  ): string[] {
    const reasons: string[] = [];

    // Price reasons
    if (scores.priceScore >= 0.9) {
      reasons.push('Excellent price - matches or beats your offer');
    } else if (scores.priceScore >= 0.7) {
      reasons.push('Good price - slightly above your offer');
    } else if (scores.priceScore < 0.5) {
      reasons.push('Higher than average market price');
    }

    // ETA reasons
    const etaMinutes = Math.ceil(offer.eta / 60);
    if (etaMinutes <= 3) {
      reasons.push(`Very quick arrival (${etaMinutes} min)`);
    } else if (etaMinutes <= 5) {
      reasons.push(`Fast arrival (${etaMinutes} min)`);
    } else if (etaMinutes > 10) {
      reasons.push(`Longer wait time (${etaMinutes} min)`);
    }

    // Rating reasons
    if (offer.driverRating >= 4.9) {
      reasons.push('Top-rated driver');
    } else if (offer.driverRating >= 4.7) {
      reasons.push('Highly rated driver');
    } else if (offer.driverRating < 4.3) {
      reasons.push('Below average rating');
    }

    // Experience reasons
    if (offer.driverTotalRides >= 500) {
      reasons.push('Very experienced driver');
    } else if (offer.driverTotalRides >= 100) {
      reasons.push('Experienced driver');
    }

    return reasons;
  }

  /**
   * Get recommendation label based on total score
   */
  private getRecommendation(
    totalScore: number
  ): 'highly_recommended' | 'recommended' | 'acceptable' | 'below_average' {
    if (totalScore >= 0.85) return 'highly_recommended';
    if (totalScore >= 0.7) return 'recommended';
    if (totalScore >= 0.5) return 'acceptable';
    return 'below_average';
  }

  /**
   * Suggest a counter-offer amount
   */
  suggestCounterOffer(
    negotiation: Negotiation,
    currentOffer: DriverOffer,
    previousCounterOffers: number[]
  ): CounterOfferSuggestion {
    const { proposedFare, suggestedMinFare, suggestedMaxFare } = negotiation;
    const currentFare = currentOffer.offeredFare;

    // Calculate the gap
    const gap = currentFare - proposedFare;
    const totalRange = suggestedMaxFare - suggestedMinFare;

    // Determine strategy based on negotiation round
    const round = previousCounterOffers.length + 1;
    let compromisePercentage: number;

    if (round === 1) {
      // First counter: offer ~30% of the gap
      compromisePercentage = 0.3;
    } else if (round === 2) {
      // Second counter: offer ~50% of remaining gap
      compromisePercentage = 0.5;
    } else {
      // Later rounds: offer ~70% to close the deal
      compromisePercentage = 0.7;
    }

    // Calculate suggested amount
    const compromise = gap * compromisePercentage;
    const suggestedAmount = Math.round(proposedFare + compromise);

    // Calculate alternatives
    const aggressive = Math.round(proposedFare + gap * 0.2);
    const moderate = suggestedAmount;
    const conservative = Math.round(proposedFare + gap * 0.6);

    // Estimate acceptance probability
    const acceptanceProbability = this.estimateAcceptanceProbability(
      suggestedAmount,
      currentFare,
      suggestedMinFare,
      suggestedMaxFare
    );

    // Generate reasoning
    const reasoning = this.generateCounterOfferReasoning(
      suggestedAmount,
      currentFare,
      proposedFare,
      round
    );

    return {
      suggestedAmount,
      confidence: Math.min(0.9, 0.5 + round * 0.1),
      reasoning,
      acceptanceProbability,
      alternatives: {
        aggressive,
        moderate,
        conservative,
      },
    };
  }

  /**
   * Estimate probability of acceptance for a counter-offer
   */
  private estimateAcceptanceProbability(
    counterAmount: number,
    currentOffer: number,
    minFare: number,
    maxFare: number
  ): number {
    // If counter is >= current offer, very high probability
    if (counterAmount >= currentOffer) {
      return 0.95;
    }

    // Calculate where counter falls in the fare range
    const range = maxFare - minFare;
    const counterPosition = (counterAmount - minFare) / range;

    // Higher counter = higher probability
    // Base probability + position bonus
    return Math.min(0.9, 0.3 + counterPosition * 0.5);
  }

  /**
   * Generate reasoning for counter-offer suggestion
   */
  private generateCounterOfferReasoning(
    suggestedAmount: number,
    currentOffer: number,
    proposedFare: number,
    round: number
  ): string {
    const savings = currentOffer - suggestedAmount;
    const savingsPercent = ((savings / currentOffer) * 100).toFixed(1);

    if (round === 1) {
      return `This counter-offer is ${savingsPercent}% below the driver's offer, which is a reasonable opening position while showing you're serious about negotiating.`;
    } else if (round === 2) {
      return `At round ${round}, this offer moves closer to the middle ground, demonstrating willingness to compromise while still achieving significant savings.`;
    } else {
      return `This offer should help close the deal while still saving you ₦${savings.toFixed(0)} compared to the driver's offer.`;
    }
  }

  /**
   * Perform market analysis for a route
   */
  async analyzeMarket(
    pickup: Location,
    dropoff: Location,
    vehicleType: VehicleType,
    historicalData?: {
      recentFares: number[];
      avgCompletionTime: number;
      avgOffersPerNegotiation: number;
    }
  ): Promise<MarketAnalysis> {
    // In production, this would query historical data and real-time market conditions
    // For now, using simulated analysis

    const recentFares = historicalData?.recentFares || [];

    let averageFare: number;
    let medianFare: number;
    let fareRange: { min: number; max: number };

    if (recentFares.length > 0) {
      averageFare = recentFares.reduce((a, b) => a + b, 0) / recentFares.length;
      const sorted = [...recentFares].sort((a, b) => a - b);
      medianFare = sorted[Math.floor(sorted.length / 2)];
      fareRange = {
        min: sorted[0],
        max: sorted[sorted.length - 1],
      };
    } else {
      // Fallback estimates
      averageFare = 2500;
      medianFare = 2400;
      fareRange = { min: 2000, max: 3500 };
    }

    // Time-based multipliers
    const hour = new Date().getHours();
    let peakHourMultiplier = 1.0;
    if ((hour >= 7 && hour <= 9) || (hour >= 17 && hour <= 19)) {
      peakHourMultiplier = 1.3;
    } else if (hour >= 22 || hour <= 5) {
      peakHourMultiplier = 1.2; // Late night
    }

    // Calculate demand-supply ratio (simulated)
    const demandSupplyRatio = 0.8 + Math.random() * 0.4; // 0.8 to 1.2

    // Calculate price volatility (standard deviation / mean)
    let priceVolatility = 0.15; // Default 15%
    if (recentFares.length > 1) {
      const mean = averageFare;
      const variance = recentFares.reduce((acc, fare) => acc + Math.pow(fare - mean, 2), 0) / recentFares.length;
      priceVolatility = Math.sqrt(variance) / mean;
    }

    // Calculate recommended fare
    const recommendedFare = Math.round(
      medianFare * peakHourMultiplier * (demandSupplyRatio > 1 ? 1.1 : 1)
    );

    return {
      averageFare: Math.round(averageFare),
      medianFare: Math.round(medianFare),
      fareRange,
      demandSupplyRatio: Math.round(demandSupplyRatio * 100) / 100,
      recommendedFare,
      priceVolatility: Math.round(priceVolatility * 100) / 100,
      peakHourMultiplier,
      weatherMultiplier: 1.0, // Would integrate weather API
      eventMultiplier: 1.0, // Would check for nearby events
    };
  }

  /**
   * Generate negotiation insights for a rider
   */
  generateInsights(
    negotiation: Negotiation,
    offers: DriverOffer[],
    marketAnalysis: MarketAnalysis
  ): NegotiationInsight {
    const tips: string[] = [];

    // Calculate success probability
    let successProbability = 0.5;

    if (offers.length > 0) {
      successProbability += 0.1 * Math.min(offers.length, 5);
    }

    if (negotiation.proposedFare >= marketAnalysis.medianFare * 0.9) {
      successProbability += 0.15;
      tips.push('Your proposed fare is competitive with market rates');
    } else {
      successProbability -= 0.1;
      tips.push('Consider increasing your offer slightly for faster matching');
    }

    // Determine market conditions
    let marketConditions: 'buyer_favorable' | 'neutral' | 'seller_favorable';
    if (marketAnalysis.demandSupplyRatio < 0.9) {
      marketConditions = 'buyer_favorable';
      tips.push('Current market favors riders - drivers may be more flexible');
    } else if (marketAnalysis.demandSupplyRatio > 1.1) {
      marketConditions = 'seller_favorable';
      tips.push('High demand - consider accepting offers quickly');
    } else {
      marketConditions = 'neutral';
    }

    // Peak hour tips
    if (marketAnalysis.peakHourMultiplier > 1.1) {
      tips.push('Peak hour pricing in effect - expect slightly higher fares');
    }

    // Estimate final fare
    let estimatedFinalFare: number;
    if (offers.length > 0) {
      const lowestOffer = Math.min(...offers.map((o) => o.offeredFare));
      estimatedFinalFare = Math.round(
        (negotiation.proposedFare + lowestOffer) / 2
      );
    } else {
      estimatedFinalFare = Math.round(
        (negotiation.proposedFare + marketAnalysis.recommendedFare) / 2
      );
    }

    // Estimate time to accept
    const estimatedTimeToAccept = offers.length > 0
      ? Math.max(30, 180 - offers.length * 30) // 30s to 3 min
      : 300; // 5 min if no offers yet

    return {
      successProbability: Math.min(0.95, Math.max(0.1, successProbability)),
      estimatedFinalFare,
      estimatedTimeToAccept,
      tips,
      marketConditions,
    };
  }

  /**
   * Auto-negotiation logic for automated bargaining
   */
  shouldAutoAccept(
    offer: DriverOffer,
    negotiation: Negotiation,
    autoConfig: AutoNegotiationConfig
  ): { accept: boolean; reason: string } {
    if (!autoConfig.enabled) {
      return { accept: false, reason: 'Auto-negotiation disabled' };
    }

    const offerDiscount =
      (negotiation.suggestedMaxFare - offer.offeredFare) /
      (negotiation.suggestedMaxFare - negotiation.suggestedMinFare);

    // Check if offer meets auto-accept threshold
    if (offerDiscount >= autoConfig.autoAcceptThreshold) {
      return {
        accept: true,
        reason: `Offer is ${(offerDiscount * 100).toFixed(0)}% below max fare, exceeding ${(autoConfig.autoAcceptThreshold * 100).toFixed(0)}% threshold`,
      };
    }

    // Check if offer is at or below proposed fare
    if (offer.offeredFare <= negotiation.proposedFare) {
      return {
        accept: true,
        reason: 'Offer matches or beats your proposed fare',
      };
    }

    // Check if we've hit max rounds
    if (offer.counterOfferCount >= autoConfig.maxRounds) {
      if (offerDiscount >= autoConfig.minAcceptableDiscount) {
        return {
          accept: true,
          reason: `Max negotiation rounds reached, offer meets minimum ${(autoConfig.minAcceptableDiscount * 100).toFixed(0)}% discount`,
        };
      }
    }

    return {
      accept: false,
      reason: `Offer discount (${(offerDiscount * 100).toFixed(0)}%) below auto-accept threshold`,
    };
  }

  /**
   * Calculate auto counter-offer for automated bargaining
   */
  calculateAutoCounterOffer(
    offer: DriverOffer,
    negotiation: Negotiation,
    autoConfig: AutoNegotiationConfig,
    currentRound: number
  ): { amount: number; shouldCounter: boolean; reason: string } {
    if (!autoConfig.enabled) {
      return { amount: 0, shouldCounter: false, reason: 'Auto-negotiation disabled' };
    }

    if (currentRound >= autoConfig.maxAutoCounters) {
      return { amount: 0, shouldCounter: false, reason: 'Max auto-counters reached' };
    }

    const targetFare = negotiation.proposedFare * (1 + autoConfig.targetDiscount);
    const gap = offer.offeredFare - targetFare;

    if (gap <= 0) {
      return { amount: 0, shouldCounter: false, reason: 'Offer already meets target' };
    }

    // Progressive compromise
    const compromiseRate = 0.3 + currentRound * 0.15;
    const counterAmount = Math.round(targetFare + gap * compromiseRate);

    return {
      amount: counterAmount,
      shouldCounter: true,
      reason: `Auto-counter at ₦${counterAmount} (round ${currentRound + 1})`,
    };
  }

  /**
   * Get the best offer based on scoring
   */
  getBestOffer(negotiation: Negotiation, offers: DriverOffer[]): DriverOffer | null {
    if (offers.length === 0) return null;

    const scores = this.scoreOffers(negotiation, offers);
    const bestScore = scores[0];

    return offers.find((o) => o.id === bestScore.offerId) || null;
  }
}

export const negotiationAlgorithm = new NegotiationAlgorithm();
