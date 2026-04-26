/**
 * Shared TypeScript Types for RideFlow Platform
 * These types are used across all backend services
 */

// ===================
// ENUMS
// ===================

export enum UserRole {
  RIDER = 'rider',
  DRIVER = 'driver',
  ADMIN = 'admin',
  SUPPORT = 'support',
  FLEET_MANAGER = 'fleet_manager',
}

export enum UserStatus {
  ACTIVE = 'active',
  SUSPENDED = 'suspended',
  DEACTIVATED = 'deactivated',
  PENDING_VERIFICATION = 'pending_verification',
}

export enum DriverStatus {
  OFFLINE = 'offline',
  ONLINE = 'online',
  ON_TRIP = 'on_trip',
  BUSY = 'busy',
}

export enum VehicleType {
  ECONOMY = 'economy',
  COMFORT = 'comfort',
  PREMIUM = 'premium',
  XL = 'xl',
  WAV = 'wav',
}

export enum TripStatus {
  PENDING = 'pending',
  MATCHING = 'matching',
  MATCHED = 'matched',
  DRIVER_EN_ROUTE = 'driver_en_route',
  ARRIVED = 'arrived',
  IN_PROGRESS = 'in_progress',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
}

export enum CancellationReason {
  RIDER_CANCELLED = 'rider_cancelled',
  DRIVER_CANCELLED = 'driver_cancelled',
  DRIVER_NO_SHOW = 'driver_no_show',
  RIDER_NO_SHOW = 'rider_no_show',
  EMERGENCY = 'emergency',
  PAYMENT_FAILED = 'payment_failed',
  SYSTEM_CANCELLED = 'system_cancelled',
  OTHER = 'other',
}

export enum PaymentStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  COMPLETED = 'completed',
  FAILED = 'failed',
  REFUNDED = 'refunded',
  PARTIALLY_REFUNDED = 'partially_refunded',
}

export enum PaymentMethodType {
  CARD = 'card',
  WALLET = 'wallet',
  CASH = 'cash',
  APPLE_PAY = 'apple_pay',
  GOOGLE_PAY = 'google_pay',
  PAYPAL = 'paypal',
  CORPORATE = 'corporate',
}

export enum DocumentType {
  DRIVERS_LICENSE = 'drivers_license',
  VEHICLE_REGISTRATION = 'vehicle_registration',
  INSURANCE = 'insurance',
  VEHICLE_INSPECTION = 'vehicle_inspection',
  PROFILE_PHOTO = 'profile_photo',
  ID_CARD = 'id_card',
}

export enum DocumentStatus {
  PENDING = 'pending',
  VERIFIED = 'verified',
  REJECTED = 'rejected',
  EXPIRED = 'expired',
}

export enum BackgroundCheckStatus {
  PENDING = 'pending',
  IN_PROGRESS = 'in_progress',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  EXPIRED = 'expired',
}

export enum NotificationType {
  PUSH = 'push',
  SMS = 'sms',
  EMAIL = 'email',
  IN_APP = 'in_app',
}

export enum NotificationStatus {
  PENDING = 'pending',
  SENT = 'sent',
  DELIVERED = 'delivered',
  FAILED = 'failed',
  READ = 'read',
}

// ===================
// BASE TYPES
// ===================

export interface BaseEntity {
  id: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface Location {
  latitude: number;
  longitude: number;
  address?: string;
  placeId?: string;
}

export interface GeoPoint {
  type: 'Point';
  coordinates: [number, number]; // [longitude, latitude]
}

// ===================
// USER TYPES
// ===================

export interface User extends BaseEntity {
  email?: string;
  phone?: string;
  phoneVerified: boolean;
  emailVerified: boolean;
  firstName: string;
  lastName: string;
  profilePhotoUrl?: string;
  role: UserRole;
  status: UserStatus;
  preferredLanguage: string;
  timezone: string;
  metadata: Record<string, any>;
  lastLoginAt?: Date;
  deletedAt?: Date;
}

export interface UserAddress extends BaseEntity {
  userId: string;
  label: string;
  name?: string;
  address: string;
  location: GeoPoint;
  placeId?: string;
  isDefault: boolean;
}

// ===================
// DRIVER TYPES
// ===================

export interface Driver extends BaseEntity {
  userId: string;
  vehicleId?: string;
  licenseNumber: string;
  licenseState?: string;
  licenseExpiry: Date;
  licenseVerified: boolean;
  backgroundCheckStatus: BackgroundCheckStatus;
  backgroundCheckDate?: Date;
  backgroundCheckId?: string;
  rating: number;
  totalTrips: number;
  totalEarnings: number;
  acceptanceRate: number;
  cancellationRate: number;
  status: DriverStatus;
  currentLocation?: GeoPoint;
  currentHeading?: number;
  lastLocationUpdate?: Date;
  onlineSince?: Date;
  stripeConnectId?: string;
  payoutEnabled: boolean;
  metadata: Record<string, any>;
}

export interface Vehicle extends BaseEntity {
  make: string;
  model: string;
  year: number;
  color: string;
  licensePlate: string;
  vin?: string;
  vehicleType: VehicleType;
  capacity: number;
  wheelchairAccessible: boolean;
  photoUrl?: string;
  isActive: boolean;
  metadata: Record<string, any>;
}

export interface DriverDocument extends BaseEntity {
  driverId: string;
  documentType: DocumentType;
  documentUrl: string;
  documentNumber?: string;
  expiryDate?: Date;
  status: DocumentStatus;
  verifiedBy?: string;
  verifiedAt?: Date;
  rejectionReason?: string;
  metadata: Record<string, any>;
}

// ===================
// TRIP TYPES
// ===================

export interface Trip extends BaseEntity {
  riderId: string;
  driverId?: string;
  vehicleId?: string;
  status: TripStatus;
  vehicleType: VehicleType;

  // Locations
  pickupLocation: GeoPoint;
  pickupAddress: string;
  pickupPlaceId?: string;
  dropoffLocation: GeoPoint;
  dropoffAddress: string;
  dropoffPlaceId?: string;
  stops: Location[];

  // Timestamps
  scheduledAt?: Date;
  requestedAt: Date;
  matchedAt?: Date;
  driverArrivedAt?: Date;
  startedAt?: Date;
  completedAt?: Date;
  cancelledAt?: Date;

  // Cancellation
  cancellationReason?: CancellationReason;
  cancellationNotes?: string;
  cancelledBy?: string;

  // Metrics
  estimatedDistanceMeters?: number;
  estimatedDurationSeconds?: number;
  actualDistanceMeters?: number;
  actualDurationSeconds?: number;

  // Pricing
  estimatedFare?: number;
  baseFare?: number;
  distanceFare?: number;
  timeFare?: number;
  surgeMultiplier: number;
  surgeFare: number;
  bookingFee: number;
  tollFee: number;
  tipAmount: number;
  discountAmount: number;
  totalFare?: number;

  // Payment
  paymentMethodId?: string;
  paymentStatus: PaymentStatus;

  // Ratings
  riderRating?: number;
  riderFeedback?: string;
  driverRating?: number;
  driverFeedback?: string;

  // Promo
  promoCodeId?: string;

  metadata: Record<string, any>;
}

export interface FareEstimate {
  vehicleType: VehicleType;
  displayName: string;
  estimatedFare: number;
  surgeMultiplier: number;
  estimatedDurationMinutes: number;
  estimatedDistanceKm: number;
  eta: number;
  currency: string;
  breakdown: {
    baseFare: number;
    distanceFare: number;
    timeFare: number;
    surgeFare: number;
    bookingFee: number;
  };
}

// ===================
// PAYMENT TYPES
// ===================

export interface PaymentMethod extends BaseEntity {
  userId: string;
  type: PaymentMethodType;
  isDefault: boolean;
  stripePaymentMethodId?: string;
  cardLastFour?: string;
  cardBrand?: string;
  cardExpMonth?: number;
  cardExpYear?: number;
  walletProvider?: string;
  corporateAccountId?: string;
  isActive: boolean;
  metadata: Record<string, any>;
}

export interface Wallet extends BaseEntity {
  userId: string;
  balance: number;
  currency: string;
  isActive: boolean;
}

export interface WalletTransaction extends BaseEntity {
  walletId: string;
  amount: number;
  type: 'credit' | 'debit';
  referenceType?: string;
  referenceId?: string;
  description?: string;
  balanceBefore: number;
  balanceAfter: number;
}

export interface Payment extends BaseEntity {
  tripId: string;
  userId: string;
  driverId?: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  paymentMethodType: PaymentMethodType;
  paymentMethodId?: string;
  stripePaymentIntentId?: string;
  stripeChargeId?: string;
  stripeTransferId?: string;
  driverPayoutAmount?: number;
  platformFee?: number;
  commissionRate: number;
  refundAmount?: number;
  refundReason?: string;
  refundedAt?: Date;
  failureReason?: string;
  metadata: Record<string, any>;
}

export interface PromoCode extends BaseEntity {
  code: string;
  description?: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  maxDiscount?: number;
  minTripAmount?: number;
  maxUses?: number;
  maxUsesPerUser: number;
  currentUses: number;
  validFrom: Date;
  validUntil: Date;
  applicableVehicleTypes?: VehicleType[];
  firstRideOnly: boolean;
  isActive: boolean;
  createdBy?: string;
  metadata: Record<string, any>;
}

// ===================
// NOTIFICATION TYPES
// ===================

export interface Notification extends BaseEntity {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  data: Record<string, any>;
  status: NotificationStatus;
  sentAt?: Date;
  deliveredAt?: Date;
  readAt?: Date;
  errorMessage?: string;
}

export interface DeviceToken extends BaseEntity {
  userId: string;
  deviceId: string;
  fcmToken: string;
  apnsToken?: string;
  platform: 'ios' | 'android' | 'web';
  appVersion?: string;
  deviceModel?: string;
  osVersion?: string;
  isActive: boolean;
}

// ===================
// SUPPORT TYPES
// ===================

export interface SupportTicket extends BaseEntity {
  userId: string;
  tripId?: string;
  category: string;
  subject: string;
  description: string;
  status: 'open' | 'in_progress' | 'waiting_customer' | 'resolved' | 'closed';
  priority: 'low' | 'normal' | 'high' | 'urgent';
  assignedTo?: string;
  resolvedAt?: Date;
  resolutionNotes?: string;
  metadata: Record<string, any>;
}

export interface SupportTicketMessage extends BaseEntity {
  ticketId: string;
  senderId: string;
  message: string;
  attachments: string[];
  isInternal: boolean;
}

// ===================
// RATING TYPES
// ===================

export interface Rating extends BaseEntity {
  tripId: string;
  raterId: string;
  rateeId: string;
  raterRole: UserRole;
  rating: number;
  feedback?: string;
  tags: string[];
  isPublic: boolean;
}

// ===================
// SURGE TYPES
// ===================

export interface SurgeZone extends BaseEntity {
  name: string;
  boundary: {
    type: 'Polygon';
    coordinates: [number, number][][];
  };
  baseMultiplier: number;
  currentMultiplier: number;
  maxMultiplier: number;
  isActive: boolean;
  metadata: Record<string, any>;
}

// ===================
// SESSION TYPES
// ===================

export interface Session extends BaseEntity {
  userId: string;
  tokenHash: string;
  deviceId?: string;
  deviceInfo?: Record<string, any>;
  ipAddress?: string;
  expiresAt: Date;
  revokedAt?: Date;
}

// ===================
// EVENT TYPES
// ===================

export interface BaseEvent {
  eventId: string;
  eventType: string;
  timestamp: string;
  metadata: {
    version: string;
    source: string;
    correlationId: string;
  };
}

export interface TripEvent extends BaseEvent {
  eventType:
    | 'trip.requested'
    | 'trip.driver_matched'
    | 'trip.driver_arrived'
    | 'trip.started'
    | 'trip.completed'
    | 'trip.cancelled'
    | 'trip.payment_processed'
    | 'trip.rating_submitted';
  tripId: string;
  payload: Record<string, any>;
}

export interface DriverEvent extends BaseEvent {
  eventType:
    | 'driver.registered'
    | 'driver.verified'
    | 'driver.status_changed'
    | 'driver.location_updated'
    | 'driver.earnings_updated';
  driverId: string;
  payload: Record<string, any>;
}

export interface PaymentEvent extends BaseEvent {
  eventType:
    | 'payment.initiated'
    | 'payment.succeeded'
    | 'payment.failed'
    | 'payment.refunded';
  paymentId: string;
  payload: Record<string, any>;
}

export interface NotificationEvent extends BaseEvent {
  eventType:
    | 'notification.queued'
    | 'notification.sent'
    | 'notification.delivered'
    | 'notification.failed'
    | 'notification.read';
  notificationId: string;
  payload: Record<string, any>;
}

// ===================
// API RESPONSE TYPES
// ===================

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: ApiError;
  meta?: ResponseMeta;
}

export interface ApiError {
  code: string;
  message: string;
  details?: any;
  timestamp: string;
}

export interface ResponseMeta {
  page?: number;
  pageSize?: number;
  total?: number;
  totalPages?: number;
  hasNext?: boolean;
  hasPrev?: boolean;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: ResponseMeta;
}

// ===================
// REQUEST TYPES
// ===================

export interface PaginationParams {
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface DateRangeParams {
  startDate?: Date;
  endDate?: Date;
}

// ===================
// JWT TYPES
// ===================

export interface JWTPayload {
  userId: string;
  sessionId: string;
  role: UserRole;
  deviceId?: string;
  iat: number;
  exp: number;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}
