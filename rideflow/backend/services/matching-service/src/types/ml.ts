/**
 * Type definitions for ML matching system
 */

export interface FeatureVector {
  // Distance and location features
  distance: number; // km
  estimatedETA: number; // minutes
  geographicDemandScore: number; // 0-1

  // Driver features
  driverRating: number; // 0-5
  driverAcceptanceRate: number; // 0-1
  driverCancellationRate: number; // 0-1
  driverUtilizationRate: number; // 0-1
  driverRecentRides: number;
  avgCompletionTime: number; // minutes

  // Temporal features
  hourOfDay: number; // 0-23
  dayOfWeek: number; // 0-6
  isRushHour: number; // 0 or 1

  // Historical features
  historicalAcceptanceProbability: number; // 0-1

  // Context features
  trafficMultiplier: number; // 1.0+
  weatherScore: number; // 0-1
  surgeMultiplier: number; // 1.0+
}

export interface PredictionResult {
  matchScore: number; // 0-1
  confidence: number; // 0-1
  inferenceTimeMs: number;
  modelVersion: string;
  features: FeatureVector;
}

export interface ModelMetadata {
  version: string;
  format: 'tensorflow' | 'onnx';
  loadedAt: Date | null;
  inputShape: number[];
  outputShape: number[];
}

export interface Driver {
  id: string;
  location: {
    lat: number;
    lng: number;
  };
  rating: number;
  isAvailable: boolean;
  vehicleType?: string;
  acceptanceRate?: number;
  cancellationRate?: number;
}

export interface RideRequest {
  id: string;
  riderId: string;
  pickupLocation: {
    lat: number;
    lng: number;
  };
  dropoffLocation: {
    lat: number;
    lng: number;
  };
  requestedAt: Date;
  vehicleType?: string;
  priority?: number;
}

export interface MatchScore {
  score: number; // Final weighted score
  confidence: number;
  factors: ScoringFactors;
  constraintsMet: boolean;
  constraintViolations: string[];
  recommendation: 'strong_match' | 'good_match' | 'acceptable_match' | 'poor_match' | 'reject';
  metadata: {
    mlModelVersion: string;
    inferenceTimeMs: number;
    calculatedAt: Date;
  };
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

export interface HistoricalData {
  driverId: string;
  areaHash: string;
  acceptanceProbability: number;
  avgResponseTime: number;
  preferredTimeSlots: Array<{ hour: number; day: number }>;
}

export interface MatchingResult {
  requestId: string;
  driverId: string;
  score: number;
  confidence: number;
  estimatedETA: number;
  estimatedDistance: number;
  surgeMultiplier: number;
  matchedAt: Date;
  expiresAt: Date;
}

export interface ABTestVariant {
  variantId: string;
  name: string;
  description: string;
  mlWeight: number;
  ruleBasedWeight: number;
  enabled: boolean;
  trafficAllocation: number; // 0-1, percentage of traffic
}

export interface ABTestMetrics {
  variantId: string;
  totalMatches: number;
  acceptanceRate: number;
  cancellationRate: number;
  avgWaitTime: number;
  avgMatchScore: number;
  riderSatisfaction: number;
  driverSatisfaction: number;
}
