// ===========================================
// NEGOTIATION SERVICE TYPES
// ===========================================

import { UUID, BaseEntity, Location, Money, Rating } from './common.js';
import { VehicleType } from './driver.js';

/**
 * Negotiation status
 */
export enum NegotiationStatus {
  PENDING = 'pending',
  ACTIVE = 'active',
  ACCEPTED = 'accepted',
  REJECTED = 'rejected',
  EXPIRED = 'expired',
  CANCELLED = 'cancelled',
  COUNTER_OFFERED = 'counter_offered',
}

/**
 * Offer status
 */
export enum OfferStatus {
  PENDING = 'pending',
  ACCEPTED = 'accepted',
  REJECTED = 'rejected',
  COUNTER_OFFERED = 'counter_offered',
  EXPIRED = 'expired',
  WITHDRAWN = 'withdrawn',
}

/**
 * Negotiation session
 */
export interface NegotiationSession extends BaseEntity {
  riderId: UUID;
  pickup: Location;
  dropoff: Location;
  pickupAddress: string;
  dropoffAddress: string;
  vehicleType: VehicleType;
  estimatedFare: Money;
  estimatedDistance: number;
  estimatedDuration: number;
  status: NegotiationStatus;
  riderInitialOffer?: Money;
  finalPrice?: Money;
  winningOfferId?: UUID;
  winningDriverId?: UUID;
  acceptedAt?: Date;
  expiresAt: Date;
  maxOffers: number;
  currentOfferCount: number;
}

/**
 * Driver offer
 */
export interface DriverOffer extends BaseEntity {
  sessionId: UUID;
  driverId: UUID;
  amount: Money;
  estimatedArrival: number;
  message?: string;
  status: OfferStatus;
  counterOfferId?: UUID;
  counterOfferAmount?: Money;
  respondedAt?: Date;
  expiresAt: Date;
}

/**
 * Counter offer
 */
export interface CounterOffer extends BaseEntity {
  sessionId: UUID;
  originalOfferId: UUID;
  fromUserId: UUID;
  toUserId: UUID;
  fromType: 'rider' | 'driver';
  amount: Money;
  message?: string;
  status: OfferStatus;
  respondedAt?: Date;
  expiresAt: Date;
}

/**
 * Offer score (for ranking offers)
 */
export interface OfferScore {
  offerId: UUID;
  driverId: UUID;
  totalScore: number;
  priceScore: number;
  etaScore: number;
  ratingScore: number;
  reliabilityScore: number;
  offer: {
    amount: Money;
    estimatedArrival: number;
  };
  driver: {
    rating: Rating;
    completionRate: number;
    totalRides: number;
  };
  rank: number;
  recommendation?: string;
}

/**
 * Counter offer suggestion
 */
export interface CounterOfferSuggestion {
  originalAmount: Money;
  suggestedAmount: Money;
  reasoning: string;
  acceptanceProbability: number;
  marketComparison: {
    averagePrice: Money;
    lowestPrice: Money;
    highestPrice: Money;
    suggestedVsAverage: number;
  };
}

/**
 * Auto-negotiation configuration
 */
export interface AutoNegotiationConfig {
  enabled: boolean;
  maxPriceIncrease: number;
  minPriceDecrease: number;
  autoAcceptThreshold: number;
  autoCounterEnabled: boolean;
  maxCounterRounds: number;
  preferredPriceRange: {
    min: Money;
    max: Money;
  };
}

/**
 * Market analysis
 */
export interface MarketAnalysis {
  location: Location;
  vehicleType: VehicleType;
  timestamp: Date;
  demandLevel: 'low' | 'normal' | 'high' | 'surge';
  supplyLevel: 'low' | 'normal' | 'high';
  averageFare: Money;
  priceRange: {
    min: Money;
    max: Money;
    median: Money;
  };
  surgeMultiplier: number;
  activeDrivers: number;
  activeRiders: number;
  averageWaitTime: number;
  recommendation: string;
}

/**
 * Negotiation insight
 */
export interface NegotiationInsight {
  type: 'price' | 'timing' | 'demand' | 'driver' | 'suggestion';
  title: string;
  description: string;
  impact: 'positive' | 'negative' | 'neutral';
  actionable: boolean;
  action?: string;
}

/**
 * Create negotiation request
 */
export interface CreateNegotiationRequest {
  riderId: UUID;
  pickup: Location;
  dropoff: Location;
  pickupAddress: string;
  dropoffAddress: string;
  vehicleType: VehicleType;
  initialOffer?: Money;
  maxOffers?: number;
  expiryMinutes?: number;
}

/**
 * Submit offer request (for drivers)
 */
export interface SubmitOfferRequest {
  sessionId: UUID;
  driverId: UUID;
  amount: Money;
  estimatedArrival?: number;
  message?: string;
}

/**
 * Accept offer request
 */
export interface AcceptOfferRequest {
  sessionId: UUID;
  offerId: UUID;
  riderId: UUID;
}

/**
 * Counter offer request
 */
export interface CounterOfferRequest {
  sessionId: UUID;
  offerId: UUID;
  amount: Money;
  message?: string;
}

/**
 * Negotiation result
 */
export interface NegotiationResult {
  sessionId: UUID;
  status: NegotiationStatus;
  finalPrice?: Money;
  winningOffer?: DriverOffer;
  driverId?: UUID;
  totalRounds: number;
  duration: number;
  savings?: {
    vsEstimate: Money;
    vsHighestOffer: Money;
    percentage: number;
  };
}

/**
 * Negotiation statistics
 */
export interface NegotiationStats {
  userId: UUID;
  userType: 'rider' | 'driver';
  totalNegotiations: number;
  successfulNegotiations: number;
  successRate: number;
  averageSavings: Money;
  averageRounds: number;
  averageDuration: number;
  bestDeal: {
    savedAmount: Money;
    savedPercentage: number;
    date: Date;
  };
  history: {
    period: 'daily' | 'weekly' | 'monthly';
    negotiations: number;
    successRate: number;
    avgSavings: Money;
  }[];
}

/**
 * Driver negotiation preferences
 */
export interface DriverNegotiationPreferences {
  driverId: UUID;
  autoNegotiationEnabled: boolean;
  minAcceptablePrice: Money;
  maxInitialDiscount: number;
  preferredVehicleTypes: VehicleType[];
  preferredAreas: Location[];
  maxDistanceToPickup: number;
  autoAcceptAbovePrice?: Money;
  autoRejectBelowPrice?: Money;
}

/**
 * Rider negotiation preferences
 */
export interface RiderNegotiationPreferences {
  riderId: UUID;
  autoNegotiationEnabled: boolean;
  maxBudget?: Money;
  preferLowerPrice: boolean;
  preferFasterArrival: boolean;
  preferHigherRatedDriver: boolean;
  autoAcceptThreshold?: number;
}
