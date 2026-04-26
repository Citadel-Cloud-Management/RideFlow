// ===========================================
// KAFKA EVENT TYPES
// ===========================================

import { UUID, Location, Money } from './common.js';
import { RideStatus, PaymentMethod } from './ride.js';
import { DriverStatus, VehicleType } from './driver.js';
import { LoyaltyTier } from './loyalty.js';
import { SubscriptionStatus, PlanChangeType } from './subscription.js';

/**
 * Base event structure
 */
export interface BaseEvent<T = unknown> {
  eventId: string;
  eventType: string;
  timestamp: string;
  version: string;
  source: string;
  correlationId?: string;
  data: T;
}

// ===========================================
// RIDE EVENTS
// ===========================================

export interface RideRequestedEvent {
  rideId: UUID;
  riderId: UUID;
  pickup: Location;
  dropoff: Location;
  pickupAddress: string;
  dropoffAddress: string;
  vehicleType: VehicleType;
  estimatedFare: Money;
  paymentMethod: PaymentMethod;
}

export interface RideDriverAssignedEvent {
  rideId: UUID;
  riderId: UUID;
  driverId: UUID;
  vehicleId: UUID;
  estimatedArrival: number;
}

export interface RideStatusChangedEvent {
  rideId: UUID;
  riderId: UUID;
  driverId?: UUID;
  previousStatus: RideStatus;
  newStatus: RideStatus;
  timestamp: Date;
  location?: Location;
}

export interface RideCompletedEvent {
  rideId: UUID;
  riderId: UUID;
  driverId: UUID;
  actualFare: Money;
  actualDistance: number;
  actualDuration: number;
  paymentMethod: PaymentMethod;
  tip?: Money;
}

export interface RideCancelledEvent {
  rideId: UUID;
  riderId: UUID;
  driverId?: UUID;
  cancelledBy: 'rider' | 'driver' | 'system';
  reason?: string;
  cancellationFee?: Money;
}

export interface RideRatedEvent {
  rideId: UUID;
  raterId: UUID;
  ratedId: UUID;
  raterType: 'rider' | 'driver';
  rating: number;
  review?: string;
  tags?: string[];
}

// ===========================================
// DRIVER EVENTS
// ===========================================

export interface DriverStatusChangedEvent {
  driverId: UUID;
  previousStatus: DriverStatus;
  newStatus: DriverStatus;
  reason?: string;
}

export interface DriverLocationUpdatedEvent {
  driverId: UUID;
  location: Location;
  heading?: number;
  speed?: number;
  isOnline: boolean;
  currentRideId?: UUID;
}

export interface DriverDocumentStatusEvent {
  driverId: UUID;
  documentId: UUID;
  documentType: string;
  previousStatus: string;
  newStatus: string;
  rejectionReason?: string;
}

export interface DriverVerifiedEvent {
  driverId: UUID;
  verifiedAt: Date;
  verifiedBy?: UUID;
}

export interface DriverEarningsEvent {
  driverId: UUID;
  rideId: UUID;
  amount: Money;
  tip?: Money;
  platformFee: Money;
  netEarnings: Money;
}

// ===========================================
// PAYMENT EVENTS
// ===========================================

export interface PaymentProcessedEvent {
  paymentId: UUID;
  userId: UUID;
  amount: Money;
  status: 'completed' | 'failed';
  paymentMethod: string;
  reference: string;
  relatedEntityType?: string;
  relatedEntityId?: UUID;
  failureReason?: string;
}

export interface RefundProcessedEvent {
  refundId: UUID;
  originalPaymentId: UUID;
  userId: UUID;
  amount: Money;
  reason: string;
  status: 'completed' | 'failed';
}

export interface WalletTransactionEvent {
  walletId: UUID;
  userId: UUID;
  type: 'credit' | 'debit';
  amount: Money;
  balanceAfter: number;
  description: string;
  reference: string;
}

// ===========================================
// USER EVENTS
// ===========================================

export interface UserRegisteredEvent {
  userId: UUID;
  email: string;
  phone: string;
  userType: 'rider' | 'driver';
  referralCode?: string;
}

export interface UserVerifiedEvent {
  userId: UUID;
  verificationType: 'email' | 'phone';
  verifiedAt: Date;
}

export interface UserProfileUpdatedEvent {
  userId: UUID;
  updatedFields: string[];
  timestamp: Date;
}

// ===========================================
// SUBSCRIPTION EVENTS
// ===========================================

export interface SubscriptionCreatedEvent {
  subscriptionId: UUID;
  userId: UUID;
  planId: UUID;
  planName: string;
  status: SubscriptionStatus;
  startDate: Date;
  trialEnd?: Date;
}

export interface SubscriptionRenewedEvent {
  subscriptionId: UUID;
  userId: UUID;
  planId: UUID;
  amount: Money;
  periodStart: Date;
  periodEnd: Date;
}

export interface SubscriptionPlanChangedEvent {
  subscriptionId: UUID;
  userId: UUID;
  previousPlanId: UUID;
  newPlanId: UUID;
  changeType: PlanChangeType;
  effectiveDate: Date;
  chargeAmount?: Money;
}

export interface SubscriptionCancelledEvent {
  subscriptionId: UUID;
  userId: UUID;
  planId: UUID;
  reason?: string;
  immediate: boolean;
  effectiveDate: Date;
}

// ===========================================
// LOYALTY EVENTS
// ===========================================

export interface PointsEarnedEvent {
  userId: UUID;
  points: number;
  source: string;
  balanceAfter: number;
  relatedEntityType?: string;
  relatedEntityId?: UUID;
}

export interface PointsRedeemedEvent {
  userId: UUID;
  points: number;
  rewardId: UUID;
  rewardName: string;
  balanceAfter: number;
}

export interface TierChangedEvent {
  userId: UUID;
  previousTier: LoyaltyTier;
  newTier: LoyaltyTier;
  tierPoints: number;
  isUpgrade: boolean;
}

export interface ChallengeCompletedEvent {
  userId: UUID;
  challengeId: UUID;
  challengeTitle: string;
  pointsEarned: number;
  bonusReward?: {
    type: string;
    value: number;
  };
}

export interface RewardRedeemedEvent {
  userId: UUID;
  rewardId: UUID;
  rewardName: string;
  pointsSpent: number;
  redemptionCode: string;
  expiresAt: Date;
}

export interface AchievementUnlockedEvent {
  userId: UUID;
  achievementId: string;
  achievementName: string;
  category: string;
  rarity: string;
  pointsAwarded: number;
  xpAwarded: number;
}

export interface LevelUpEvent {
  userId: UUID;
  previousLevel: number;
  newLevel: number;
  newTitle: string;
  unlocks: string[];
}

export interface MissionCompletedEvent {
  userId: UUID;
  missionId: string;
  missionTitle: string;
  pointsAwarded: number;
  xpAwarded: number;
}

export interface SpinWheelEvent {
  userId: UUID;
  prizeId: string;
  prizeName: string;
  prizeType: string;
  prizeValue: number;
  isFreeWin: boolean;
}

// ===========================================
// NEGOTIATION EVENTS
// ===========================================

export interface NegotiationStartedEvent {
  sessionId: UUID;
  riderId: UUID;
  pickup: Location;
  dropoff: Location;
  vehicleType: VehicleType;
  estimatedFare: Money;
  riderInitialOffer?: Money;
}

export interface OfferSubmittedEvent {
  sessionId: UUID;
  offerId: UUID;
  driverId: UUID;
  amount: Money;
  estimatedArrival: number;
}

export interface OfferAcceptedEvent {
  sessionId: UUID;
  offerId: UUID;
  riderId: UUID;
  driverId: UUID;
  finalPrice: Money;
}

export interface NegotiationCompletedEvent {
  sessionId: UUID;
  riderId: UUID;
  driverId?: UUID;
  status: 'accepted' | 'expired' | 'cancelled';
  finalPrice?: Money;
  totalOffers: number;
  duration: number;
}

// ===========================================
// NOTIFICATION EVENTS
// ===========================================

export interface NotificationSentEvent {
  notificationId: UUID;
  userId: UUID;
  channel: 'push' | 'sms' | 'email' | 'in_app';
  type: string;
  status: 'sent' | 'failed';
  failureReason?: string;
}

export interface NotificationReadEvent {
  notificationId: UUID;
  userId: UUID;
  readAt: Date;
}

// ===========================================
// EVENT TYPE UNION
// ===========================================

export type RideEvent =
  | BaseEvent<RideRequestedEvent>
  | BaseEvent<RideDriverAssignedEvent>
  | BaseEvent<RideStatusChangedEvent>
  | BaseEvent<RideCompletedEvent>
  | BaseEvent<RideCancelledEvent>
  | BaseEvent<RideRatedEvent>;

export type DriverEvent =
  | BaseEvent<DriverStatusChangedEvent>
  | BaseEvent<DriverLocationUpdatedEvent>
  | BaseEvent<DriverDocumentStatusEvent>
  | BaseEvent<DriverVerifiedEvent>
  | BaseEvent<DriverEarningsEvent>;

export type PaymentEvent =
  | BaseEvent<PaymentProcessedEvent>
  | BaseEvent<RefundProcessedEvent>
  | BaseEvent<WalletTransactionEvent>;

export type UserEvent =
  | BaseEvent<UserRegisteredEvent>
  | BaseEvent<UserVerifiedEvent>
  | BaseEvent<UserProfileUpdatedEvent>;

export type SubscriptionEvent =
  | BaseEvent<SubscriptionCreatedEvent>
  | BaseEvent<SubscriptionRenewedEvent>
  | BaseEvent<SubscriptionPlanChangedEvent>
  | BaseEvent<SubscriptionCancelledEvent>;

export type LoyaltyEvent =
  | BaseEvent<PointsEarnedEvent>
  | BaseEvent<PointsRedeemedEvent>
  | BaseEvent<TierChangedEvent>
  | BaseEvent<ChallengeCompletedEvent>
  | BaseEvent<RewardRedeemedEvent>
  | BaseEvent<AchievementUnlockedEvent>
  | BaseEvent<LevelUpEvent>
  | BaseEvent<MissionCompletedEvent>
  | BaseEvent<SpinWheelEvent>;

export type NegotiationEvent =
  | BaseEvent<NegotiationStartedEvent>
  | BaseEvent<OfferSubmittedEvent>
  | BaseEvent<OfferAcceptedEvent>
  | BaseEvent<NegotiationCompletedEvent>;

export type NotificationEvent =
  | BaseEvent<NotificationSentEvent>
  | BaseEvent<NotificationReadEvent>;

export type PlatformEvent =
  | RideEvent
  | DriverEvent
  | PaymentEvent
  | UserEvent
  | SubscriptionEvent
  | LoyaltyEvent
  | NegotiationEvent
  | NotificationEvent;
