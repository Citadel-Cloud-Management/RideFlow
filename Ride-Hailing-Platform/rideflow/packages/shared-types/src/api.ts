// ===========================================
// API TYPES - Request/Response structures
// ===========================================

import { UUID, ApiResponse, PaginatedResponse, Location, Money } from './common.js';
import { VehicleType } from './driver.js';
import { RideStatus, PaymentMethod, RideEstimate, Ride, RideSummary } from './ride.js';

// ===========================================
// AUTHENTICATION API
// ===========================================

export interface ApiLoginRequest {
  email?: string;
  phone?: string;
  password: string;
}

export interface ApiLoginResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: {
    id: UUID;
    email: string;
    phone: string;
    firstName: string;
    lastName: string;
    role: string;
  };
}

export interface ApiRegisterRequest {
  email: string;
  phone: string;
  password: string;
  firstName: string;
  lastName: string;
  userType: 'rider' | 'driver';
  referralCode?: string;
}

export interface ApiRegisterResponse {
  userId: UUID;
  message: string;
  verificationRequired: boolean;
}

export interface ApiVerifyOTPRequest {
  userId: UUID;
  otp: string;
  type: 'email' | 'phone';
}

export interface ApiRefreshTokenRequest {
  refreshToken: string;
}

export interface ApiRefreshTokenResponse {
  accessToken: string;
  expiresIn: number;
}

export interface ApiForgotPasswordRequest {
  email?: string;
  phone?: string;
}

export interface ApiResetPasswordRequest {
  token: string;
  password: string;
}

// ===========================================
// RIDE API
// ===========================================

export interface ApiGetEstimateRequest {
  pickup: Location;
  dropoff: Location;
  vehicleTypes?: VehicleType[];
}

export interface ApiGetEstimateResponse {
  estimates: RideEstimate[];
  surgeInfo?: {
    active: boolean;
    multiplier: number;
    reason?: string;
  };
}

export interface ApiCreateRideRequest {
  pickup: Location;
  dropoff: Location;
  pickupAddress: string;
  dropoffAddress: string;
  vehicleType: VehicleType;
  paymentMethod: PaymentMethod;
  paymentMethodId?: UUID;
  scheduledAt?: Date;
  stops?: { location: Location; address: string }[];
  promoCode?: string;
  notes?: string;
}

export interface ApiCreateRideResponse {
  ride: Ride;
  estimatedWaitTime: number;
}

export interface ApiCancelRideRequest {
  rideId: UUID;
  reason?: string;
}

export interface ApiCancelRideResponse {
  cancelled: boolean;
  cancellationFee?: Money;
  refundAmount?: Money;
}

export interface ApiRateRideRequest {
  rideId: UUID;
  rating: number;
  review?: string;
  tags?: string[];
  tip?: Money;
}

export interface ApiGetRideHistoryRequest {
  status?: RideStatus[];
  startDate?: Date;
  endDate?: Date;
  page?: number;
  limit?: number;
}

export type ApiGetRideHistoryResponse = PaginatedResponse<RideSummary>;

// ===========================================
// DRIVER API
// ===========================================

export interface ApiUpdateLocationRequest {
  location: Location;
  heading?: number;
  speed?: number;
}

export interface ApiGoOnlineRequest {
  vehicleId: UUID;
}

export interface ApiAcceptRideRequest {
  rideId: UUID;
}

export interface ApiDeclineRideRequest {
  rideId: UUID;
  reason?: string;
}

export interface ApiCompleteRideRequest {
  rideId: UUID;
  actualDistance?: number;
  actualDuration?: number;
  routePolyline?: string;
}

export interface ApiGetEarningsRequest {
  period: 'daily' | 'weekly' | 'monthly' | 'all_time';
  startDate?: Date;
  endDate?: Date;
}

export interface ApiRequestPayoutRequest {
  amount: Money;
  payoutMethodId: UUID;
}

// ===========================================
// PAYMENT API
// ===========================================

export interface ApiAddPaymentMethodRequest {
  type: 'card' | 'bank_account';
  token: string;
  setAsDefault?: boolean;
  nickname?: string;
}

export interface ApiChargePaymentRequest {
  amount: Money;
  paymentMethodId: UUID;
  description: string;
  metadata?: Record<string, unknown>;
}

export interface ApiWalletTopupRequest {
  amount: Money;
  paymentMethodId: UUID;
}

export interface ApiRequestRefundRequest {
  transactionId: UUID;
  amount?: Money;
  reason: string;
}

// ===========================================
// SUBSCRIPTION API
// ===========================================

export interface ApiGetPlansRequest {
  interval?: string;
}

export interface ApiSubscribeRequest {
  planId: UUID;
  paymentMethodId: UUID;
}

export interface ApiChangePlanRequest {
  newPlanId: UUID;
  immediate?: boolean;
}

export interface ApiPreviewPlanChangeRequest {
  newPlanId: UUID;
}

export interface ApiCancelSubscriptionRequest {
  reason?: string;
  feedback?: string;
  immediate?: boolean;
}

export interface ApiPauseSubscriptionRequest {
  resumeDate?: Date;
  reason?: string;
}

// ===========================================
// LOYALTY API
// ===========================================

export interface ApiRedeemRewardRequest {
  rewardId: UUID;
}

export interface ApiJoinChallengeRequest {
  challengeId: UUID;
}

export interface ApiSpinWheelRequest {
  useFreeSpin?: boolean;
  usePoints?: boolean;
}

// ===========================================
// NEGOTIATION API
// ===========================================

export interface ApiStartNegotiationRequest {
  pickup: Location;
  dropoff: Location;
  pickupAddress: string;
  dropoffAddress: string;
  vehicleType: VehicleType;
  initialOffer?: Money;
  maxOffers?: number;
}

export interface ApiSubmitOfferRequest {
  sessionId: UUID;
  amount: Money;
  estimatedArrival?: number;
  message?: string;
}

export interface ApiAcceptOfferRequest {
  sessionId: UUID;
  offerId: UUID;
}

export interface ApiCounterOfferRequest {
  sessionId: UUID;
  offerId: UUID;
  amount: Money;
  message?: string;
}

// ===========================================
// NOTIFICATION API
// ===========================================

export interface ApiRegisterDeviceRequest {
  token: string;
  platform: 'ios' | 'android' | 'web';
  deviceId: string;
  deviceName?: string;
}

export interface ApiUpdatePreferencesRequest {
  push?: {
    enabled?: boolean;
    rideUpdates?: boolean;
    promotions?: boolean;
    paymentUpdates?: boolean;
    systemUpdates?: boolean;
  };
  sms?: {
    enabled?: boolean;
    rideUpdates?: boolean;
    securityAlerts?: boolean;
  };
  email?: {
    enabled?: boolean;
    rideReceipts?: boolean;
    promotions?: boolean;
    weeklyDigest?: boolean;
    accountUpdates?: boolean;
  };
  quietHours?: {
    enabled?: boolean;
    start?: string;
    end?: string;
    timezone?: string;
  };
}

// ===========================================
// RESPONSE TYPE HELPERS
// ===========================================

export type ApiSuccessResponse<T> = ApiResponse<T> & { success: true; data: T };
export type ApiErrorResponse = ApiResponse<never> & { success: false; error: NonNullable<ApiResponse['error']> };

/**
 * WebSocket message types
 */
export interface WebSocketMessage<T = unknown> {
  type: string;
  payload: T;
  timestamp: string;
}

export interface RideTrackingMessage {
  rideId: UUID;
  driverLocation: Location;
  estimatedArrival: number;
  distanceRemaining: number;
  status: RideStatus;
}

export interface DriverLocationMessage {
  driverId: UUID;
  location: Location;
  heading?: number;
  speed?: number;
}

export interface RideOfferMessage {
  offerId: UUID;
  rideId: UUID;
  pickup: string;
  dropoff: string;
  estimatedFare: Money;
  vehicleType: VehicleType;
  expiresIn: number;
}

export interface NegotiationUpdateMessage {
  sessionId: UUID;
  type: 'new_offer' | 'counter_offer' | 'accepted' | 'expired' | 'cancelled';
  offerId?: UUID;
  amount?: Money;
  driverId?: UUID;
  message?: string;
}
