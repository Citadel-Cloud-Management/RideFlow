// ===========================================
// RIDE SERVICE TYPES
// ===========================================

import { UUID, BaseEntity, Location, Address, Money, Rating, DistanceMeters, DurationSeconds } from './common.js';
import { VehicleType, NearbyDriver } from './driver.js';

/**
 * Ride status
 */
export enum RideStatus {
  PENDING = 'pending',
  SEARCHING = 'searching',
  DRIVER_ASSIGNED = 'driver_assigned',
  DRIVER_ARRIVED = 'driver_arrived',
  IN_PROGRESS = 'in_progress',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
  NO_DRIVERS = 'no_drivers',
}

/**
 * Cancellation reason type
 */
export enum CancellationReason {
  RIDER_CHANGED_MIND = 'rider_changed_mind',
  RIDER_FOUND_ALTERNATIVE = 'rider_found_alternative',
  DRIVER_TOOK_TOO_LONG = 'driver_took_too_long',
  DRIVER_CANCELLED = 'driver_cancelled',
  DRIVER_NO_SHOW = 'driver_no_show',
  RIDER_NO_SHOW = 'rider_no_show',
  SAFETY_CONCERN = 'safety_concern',
  VEHICLE_ISSUE = 'vehicle_issue',
  OTHER = 'other',
}

/**
 * Payment method
 */
export enum PaymentMethod {
  CARD = 'card',
  CASH = 'cash',
  WALLET = 'wallet',
}

/**
 * Ride stop (for multi-stop rides)
 */
export interface RideStop {
  id: UUID;
  rideId: UUID;
  order: number;
  location: Location;
  address: string;
  arrivedAt?: Date;
  completedAt?: Date;
}

/**
 * Ride estimate
 */
export interface RideEstimate {
  vehicleType: VehicleType;
  estimatedFare: Money;
  estimatedDuration: DurationSeconds;
  estimatedDistance: DistanceMeters;
  surgeMultiplier: number;
  availableDrivers: number;
  estimatedPickupTime: DurationSeconds;
  fareBreakdown: {
    baseFare: number;
    distanceFare: number;
    timeFare: number;
    surgeFare: number;
    bookingFee: number;
    toll?: number;
    discount?: number;
    total: number;
  };
}

/**
 * Ride request
 */
export interface CreateRideRequest {
  riderId: UUID;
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

/**
 * Ride entity
 */
export interface Ride extends BaseEntity {
  riderId: UUID;
  driverId?: UUID;
  vehicleId?: UUID;

  // Locations
  pickup: Location;
  dropoff: Location;
  pickupAddress: string;
  dropoffAddress: string;
  stops: RideStop[];

  // Status
  status: RideStatus;
  scheduledAt?: Date;

  // Timing
  requestedAt: Date;
  driverAssignedAt?: Date;
  driverArrivedAt?: Date;
  startedAt?: Date;
  completedAt?: Date;
  cancelledAt?: Date;

  // Route
  estimatedDistance: DistanceMeters;
  estimatedDuration: DurationSeconds;
  actualDistance?: DistanceMeters;
  actualDuration?: DurationSeconds;
  routePolyline?: string;

  // Fare
  estimatedFare: Money;
  actualFare?: Money;
  surgeMultiplier: number;
  fareBreakdown?: {
    baseFare: number;
    distanceFare: number;
    timeFare: number;
    surgeFare: number;
    bookingFee: number;
    toll?: number;
    tip?: number;
    discount?: number;
    promoDiscount?: number;
    total: number;
  };

  // Payment
  paymentMethod: PaymentMethod;
  paymentMethodId?: UUID;
  paymentStatus: 'pending' | 'processing' | 'completed' | 'failed' | 'refunded';
  paymentId?: UUID;

  // Promo
  promoCode?: string;
  promoDiscountAmount?: number;

  // Cancellation
  cancelledBy?: 'rider' | 'driver' | 'system';
  cancellationReason?: CancellationReason;
  cancellationFee?: number;

  // Rating
  riderRating?: Rating;
  driverRating?: Rating;
  riderReview?: string;
  driverReview?: string;

  // Notes
  riderNotes?: string;
  driverNotes?: string;
}

/**
 * Ride summary (for lists)
 */
export interface RideSummary {
  id: UUID;
  status: RideStatus;
  pickup: string;
  dropoff: string;
  fare: Money;
  date: Date;
  driverName?: string;
  driverRating?: Rating;
  vehicleType: VehicleType;
}

/**
 * Live ride tracking
 */
export interface RideTracking {
  rideId: UUID;
  status: RideStatus;
  driverLocation?: Location;
  estimatedArrival?: DurationSeconds;
  distanceRemaining?: DistanceMeters;
  lastUpdated: Date;
}

/**
 * Ride rating request
 */
export interface RateRideRequest {
  rideId: UUID;
  rating: Rating;
  review?: string;
  tags?: string[];
  tip?: Money;
}

/**
 * Ride search filters
 */
export interface RideSearchFilters {
  status?: RideStatus[];
  startDate?: Date;
  endDate?: Date;
  vehicleType?: VehicleType;
  minFare?: number;
  maxFare?: number;
}

/**
 * Ride assignment
 */
export interface RideAssignment {
  rideId: UUID;
  driverId: UUID;
  estimatedArrival: DurationSeconds;
  distance: DistanceMeters;
}

/**
 * Ride offer to driver
 */
export interface RideOffer {
  id: UUID;
  rideId: UUID;
  driverId: UUID;
  pickup: Address;
  dropoff: Address;
  estimatedFare: Money;
  estimatedDistance: DistanceMeters;
  estimatedDuration: DurationSeconds;
  surgeMultiplier: number;
  vehicleType: VehicleType;
  expiresAt: Date;
  createdAt: Date;
}

/**
 * Scheduled ride
 */
export interface ScheduledRide extends Ride {
  scheduledAt: Date;
  reminderSentAt?: Date;
  assignedDriverId?: UUID;
}

/**
 * Ride receipt
 */
export interface RideReceipt {
  rideId: UUID;
  riderId: UUID;
  driverId: UUID;
  pickup: string;
  dropoff: string;
  distance: string;
  duration: string;
  date: Date;
  fareBreakdown: {
    baseFare: string;
    distanceFare: string;
    timeFare: string;
    surge?: string;
    bookingFee: string;
    toll?: string;
    tip?: string;
    discount?: string;
    total: string;
  };
  paymentMethod: string;
  driverName: string;
  vehicleInfo: string;
  receiptNumber: string;
}
