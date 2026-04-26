/**
 * Multi-factor Scoring Algorithm
 *
 * Combines ML predictions with business rules, constraints, and
 * multi-objective optimization for driver-rider matching.
 */

import { logger } from '../config/logger';
import { PredictionResult, Driver, RideRequest, MatchScore } from '../types/ml';

export interface ScoringConfig {
  mlWeight: number; // 0-1, weight given to ML prediction
  ruleBasedWeight: number; // 0-1, weight given to rule-based factors
  distanceWeight: number;
  ratingWeight: number;
  etaWeight: number;
  acceptanceRateWeight: number;
  demandWeight: number;
  enableBusinessConstraints: boolean;
  minAcceptableScore: number;
  maxDistance: number;
  maxETA: number;
  minDriverRating: number;
}

export interface ScoringFactors {
  mlScore: number;
  distanceScore: number;
  ratingScore: number;
  etaScore: number;
  acceptanceScore: number;
  demandScore: number;
  businessPenalty: number;
}

export class MatchingScorer {
  private config: ScoringConfig;

  constructor(config: ScoringConfig) {
    this.config = config;
    this.validateConfig();
  }

  /**
   * Validate scoring configuration
   */
  private validateConfig(): void {
    const totalWeight = this.config.mlWeight + this.config.ruleBasedWeight;
    if (Math.abs(totalWeight - 1.0) > 0.01) {
      throw new Error(`Weights must sum to 1.0, got ${totalWeight}`);
    }
  }

  /**
   * Calculate final match score combining ML and business rules
   */
  async calculateMatchScore(
    driver: Driver,
    request: RideRequest,
    mlPrediction: PredictionResult
  ): Promise<MatchScore> {
    try {
      // Calculate individual scoring factors
      const factors = this.calculateScoringFactors(driver, request, mlPrediction);

      // Apply business constraints
      const constraintsMet = this.checkBusinessConstraints(driver, request, mlPrediction);
      if (!constraintsMet.passed && this.config.enableBusinessConstraints) {
        return this.createRejectedScore(constraintsMet.reason || 'Constraints not met', factors);
      }

      // Calculate weighted final score
      const finalScore = this.calculateWeightedScore(factors);

      // Apply score adjustments
      const adjustedScore = this.applyScoreAdjustments(finalScore, driver, request);

      return {
        score: adjustedScore,
        confidence: mlPrediction.confidence,
        factors,
        constraintsMet: constraintsMet.passed,
        constraintViolations: constraintsMet.violations || [],
        recommendation: this.getRecommendation(adjustedScore),
        metadata: {
          mlModelVersion: mlPrediction.modelVersion,
          inferenceTimeMs: mlPrediction.inferenceTimeMs,
          calculatedAt: new Date(),
        },
      };
    } catch (error) {
      logger.error('Score calculation failed', { error, driverId: driver.id, requestId: request.id });
      throw error;
    }
  }

  /**
   * Calculate individual scoring factors
   */
  private calculateScoringFactors(
    driver: Driver,
    request: RideRequest,
    mlPrediction: PredictionResult
  ): ScoringFactors {
    const features = mlPrediction.features;

    return {
      mlScore: mlPrediction.matchScore,
      distanceScore: this.calculateDistanceScore(features.distance),
      ratingScore: this.calculateRatingScore(features.driverRating),
      etaScore: this.calculateETAScore(features.estimatedETA),
      acceptanceScore: this.calculateAcceptanceScore(features.driverAcceptanceRate),
      demandScore: this.calculateDemandScore(features.geographicDemandScore),
      businessPenalty: 0,
    };
  }

  /**
   * Calculate distance score (closer is better)
   */
  private calculateDistanceScore(distance: number): number {
    const maxDistance = this.config.maxDistance || 20; // km
    return Math.max(0, 1 - (distance / maxDistance));
  }

  /**
   * Calculate rating score
   */
  private calculateRatingScore(rating: number): number {
    return rating / 5.0;
  }

  /**
   * Calculate ETA score (faster is better)
   */
  private calculateETAScore(eta: number): number {
    const maxETA = this.config.maxETA || 30; // minutes
    return Math.max(0, 1 - (eta / maxETA));
  }

  /**
   * Calculate acceptance rate score
   */
  private calculateAcceptanceScore(acceptanceRate: number): number {
    return acceptanceRate;
  }

  /**
   * Calculate demand score
   */
  private calculateDemandScore(demandScore: number): number {
    return demandScore;
  }

  /**
   * Calculate weighted final score
   */
  private calculateWeightedScore(factors: ScoringFactors): number {
    // ML component
    const mlComponent = factors.mlScore * this.config.mlWeight;

    // Rule-based component
    const ruleBasedComponent = (
      factors.distanceScore * this.config.distanceWeight +
      factors.ratingScore * this.config.ratingWeight +
      factors.etaScore * this.config.etaWeight +
      factors.acceptanceScore * this.config.acceptanceRateWeight +
      factors.demandScore * this.config.demandWeight
    ) * this.config.ruleBasedWeight;

    // Combine scores
    const baseScore = mlComponent + ruleBasedComponent;

    // Apply business penalty
    const finalScore = baseScore - factors.businessPenalty;

    return Math.max(0, Math.min(1, finalScore));
  }

  /**
   * Check business constraints
   */
  private checkBusinessConstraints(
    driver: Driver,
    request: RideRequest,
    mlPrediction: PredictionResult
  ): {
    passed: boolean;
    reason?: string;
    violations?: string[];
  } {
    const violations: string[] = [];
    const features = mlPrediction.features;

    // Check maximum distance
    if (features.distance > this.config.maxDistance) {
      violations.push(`Distance ${features.distance}km exceeds maximum ${this.config.maxDistance}km`);
    }

    // Check maximum ETA
    if (features.estimatedETA > this.config.maxETA) {
      violations.push(`ETA ${features.estimatedETA}min exceeds maximum ${this.config.maxETA}min`);
    }

    // Check minimum driver rating
    if (features.driverRating < this.config.minDriverRating) {
      violations.push(`Driver rating ${features.driverRating} below minimum ${this.config.minDriverRating}`);
    }

    // Check driver availability
    if (!driver.isAvailable) {
      violations.push('Driver is not available');
    }

    const passed = violations.length === 0;

    return {
      passed,
      reason: passed ? undefined : violations[0],
      violations: violations.length > 0 ? violations : undefined,
    };
  }

  /**
   * Apply additional score adjustments based on context
   */
  private applyScoreAdjustments(
    score: number,
    driver: Driver,
    request: RideRequest
  ): number {
    let adjustedScore = score;

    // Boost for high-demand areas during peak hours
    const now = new Date();
    const hour = now.getHours();
    const isPeakHour = (hour >= 7 && hour <= 9) || (hour >= 17 && hour <= 19);
    if (isPeakHour) {
      adjustedScore *= 1.05;
    }

    // Penalty for drivers with recent cancellations
    // This would require additional data access in production

    // Boost for drivers near end of shift (help them complete more rides)
    // This would require shift schedule data

    return Math.max(0, Math.min(1, adjustedScore));
  }

  /**
   * Get recommendation based on score
   */
  private getRecommendation(score: number): 'strong_match' | 'good_match' | 'acceptable_match' | 'poor_match' | 'reject' {
    if (score >= 0.8) return 'strong_match';
    if (score >= 0.6) return 'good_match';
    if (score >= this.config.minAcceptableScore) return 'acceptable_match';
    if (score >= 0.3) return 'poor_match';
    return 'reject';
  }

  /**
   * Create rejected match score
   */
  private createRejectedScore(reason: string, factors: ScoringFactors): MatchScore {
    return {
      score: 0,
      confidence: 1.0,
      factors,
      constraintsMet: false,
      constraintViolations: [reason],
      recommendation: 'reject',
      metadata: {
        mlModelVersion: 'n/a',
        inferenceTimeMs: 0,
        calculatedAt: new Date(),
      },
    };
  }

  /**
   * Batch score calculation
   */
  async batchCalculateScores(
    driver: Driver,
    requests: RideRequest[],
    mlPredictions: PredictionResult[]
  ): Promise<MatchScore[]> {
    const scores = await Promise.all(
      requests.map((request, index) =>
        this.calculateMatchScore(driver, request, mlPredictions[index])
      )
    );

    return scores;
  }
}

/**
 * Multi-objective optimizer for matching
 */
export class MultiObjectiveOptimizer {
  /**
   * Optimize for multiple objectives: minimize wait time, maximize acceptance, balance utilization
   */
  optimizeMatches(
    drivers: Driver[],
    requests: RideRequest[],
    scores: Map<string, Map<string, MatchScore>>
  ): Map<string, string> {
    // Implement Hungarian algorithm or other optimization
    // For now, use greedy approach
    const assignments = new Map<string, string>();
    const assignedDrivers = new Set<string>();
    const assignedRequests = new Set<string>();

    // Sort requests by priority (e.g., wait time)
    const sortedRequests = [...requests].sort((a, b) => {
      return a.requestedAt.getTime() - b.requestedAt.getTime();
    });

    for (const request of sortedRequests) {
      let bestDriver: Driver | null = null;
      let bestScore = -1;

      for (const driver of drivers) {
        if (assignedDrivers.has(driver.id)) continue;

        const driverScores = scores.get(driver.id);
        if (!driverScores) continue;

        const score = driverScores.get(request.id);
        if (!score || score.recommendation === 'reject') continue;

        if (score.score > bestScore) {
          bestScore = score.score;
          bestDriver = driver;
        }
      }

      if (bestDriver && bestScore >= 0.4) {
        assignments.set(request.id, bestDriver.id);
        assignedDrivers.add(bestDriver.id);
        assignedRequests.add(request.id);
      }
    }

    return assignments;
  }

  /**
   * Calculate global optimization metrics
   */
  calculateGlobalMetrics(
    assignments: Map<string, string>,
    scores: Map<string, Map<string, MatchScore>>
  ): {
    averageMatchScore: number;
    utilizationRate: number;
    fulfillmentRate: number;
  } {
    let totalScore = 0;
    let count = 0;

    for (const [requestId, driverId] of assignments) {
      const driverScores = scores.get(driverId);
      if (driverScores) {
        const score = driverScores.get(requestId);
        if (score) {
          totalScore += score.score;
          count++;
        }
      }
    }

    return {
      averageMatchScore: count > 0 ? totalScore / count : 0,
      utilizationRate: count / scores.size,
      fulfillmentRate: count,
    };
  }
}

/**
 * A/B test variant scorer
 */
export class ABTestScorer {
  private variantConfigs: Map<string, ScoringConfig> = new Map();

  /**
   * Add scoring variant
   */
  addVariant(variantId: string, config: ScoringConfig): void {
    this.variantConfigs.set(variantId, config);
  }

  /**
   * Get scorer for variant
   */
  getScorerForVariant(variantId: string): MatchingScorer {
    const config = this.variantConfigs.get(variantId);
    if (!config) {
      throw new Error(`Unknown variant: ${variantId}`);
    }

    return new MatchingScorer(config);
  }

  /**
   * Assign user to variant (simple hash-based assignment)
   */
  assignVariant(userId: string, variants: string[]): string {
    const hash = this.simpleHash(userId);
    const index = hash % variants.length;
    return variants[index];
  }

  /**
   * Simple hash function for variant assignment
   */
  private simpleHash(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return Math.abs(hash);
  }
}

/**
 * Score explainer for interpretability
 */
export class ScoreExplainer {
  /**
   * Generate human-readable explanation of match score
   */
  explainScore(matchScore: MatchScore): string {
    const parts: string[] = [];

    parts.push(`Overall Match Score: ${(matchScore.score * 100).toFixed(1)}%`);
    parts.push(`Confidence: ${(matchScore.confidence * 100).toFixed(1)}%`);
    parts.push(`Recommendation: ${matchScore.recommendation}`);

    parts.push('\nScoring Factors:');
    parts.push(`- ML Prediction: ${(matchScore.factors.mlScore * 100).toFixed(1)}%`);
    parts.push(`- Distance Score: ${(matchScore.factors.distanceScore * 100).toFixed(1)}%`);
    parts.push(`- Driver Rating: ${(matchScore.factors.ratingScore * 100).toFixed(1)}%`);
    parts.push(`- ETA Score: ${(matchScore.factors.etaScore * 100).toFixed(1)}%`);
    parts.push(`- Acceptance Rate: ${(matchScore.factors.acceptanceScore * 100).toFixed(1)}%`);

    if (matchScore.constraintViolations && matchScore.constraintViolations.length > 0) {
      parts.push('\nConstraint Violations:');
      matchScore.constraintViolations.forEach(violation => {
        parts.push(`- ${violation}`);
      });
    }

    return parts.join('\n');
  }

  /**
   * Generate feature importance explanation
   */
  explainFeatureImportance(factors: ScoringFactors): Array<{ feature: string; importance: number }> {
    const features = [
      { feature: 'ML Prediction', importance: factors.mlScore },
      { feature: 'Distance', importance: factors.distanceScore },
      { feature: 'Driver Rating', importance: factors.ratingScore },
      { feature: 'ETA', importance: factors.etaScore },
      { feature: 'Acceptance Rate', importance: factors.acceptanceScore },
      { feature: 'Demand Score', importance: factors.demandScore },
    ];

    return features.sort((a, b) => b.importance - a.importance);
  }
}
