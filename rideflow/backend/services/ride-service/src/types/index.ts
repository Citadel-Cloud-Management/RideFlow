// ===========================================
// Ride Service Types
// ===========================================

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

export enum VehicleType {
  ECONOMY = 'economy',
  COMFORT = 'comfort',
  PREMIUM = 'premium',
  XL = 'xl',
  BIKE = 'bike',
  POOL = 'pool',
}

export enum PaymentMethod {
  CARD = 'card',
  CASH = 'cash',
  WALLET = 'wallet',
}

export enum CancellationReason {
  RIDER_CANCELLED = 'rider_cancelled',
  DRIVER_CANCELLED = 'driver_cancelled',
  NO_DRIVERS_AVAILABLE = 'no_drivers_available',
  PAYMENT_FAILED = 'payment_failed',
  DRIVER_NO_SHOW = 'driver_no_show',
  RIDER_NO_SHOW = 'rider_no_show',
  OTHER = 'other',
}

export interface Location {
  lat: number;
  lng: number;
  address?: string;
  placeId?: string;
}

export interface RideStop {
  location: Location;
  order: number;
  arrivedAt?: Date;
  completedAt?: Date;
}

export interface RideEstimate {
  vehicleType: VehicleType;
  estimatedFare: number;
  platformFee: number;        // Platform commission from the ride
  driverEarnings: number;     // Driver's earnings after platform fee
  estimatedDuration: number; // in seconds
  estimatedDistance: number; // in meters
  currency: string;
  surgeMultiplier: number;
  breakdown: {
    baseFare: number;
    distanceFare: number;
    timeFare: number;
    surgeFee: number;
    bookingFee: number;
    taxes: number;
  };
}

export interface Ride {
  id: string;
  riderId: string;
  driverId?: string;
  status: RideStatus;
  vehicleType: VehicleType;

  // Locations
  pickup: Location;
  dropoff: Location;
  pickupAddress?: string;
  dropoffAddress?: string;
  stops?: RideStop[];
  currentLocation?: Location;

  // Pricing
  estimatedFare: number;
  actualFare?: number;
  currency: string;
  surgeMultiplier: number;
  fareBreakdown?: RideEstimate['breakdown'];

  // Platform Revenue Split
  platformFee?: number;      // Platform commission from the ride
  driverEarnings?: number;   // Driver's earnings after platform fee

  // Payment
  paymentMethod: PaymentMethod;
  paymentMethodId?: string;
  paymentStatus?: 'pending' | 'authorized' | 'captured' | 'failed' | 'refunded';
  refundAmount?: number;

  // Timing
  scheduledAt?: Date;
  requestedAt: Date;
  driverAssignedAt?: Date;
  driverArrivedAt?: Date;
  startedAt?: Date;
  completedAt?: Date;
  cancelledAt?: Date;

  // Trip details - estimated
  estimatedDistance?: number; // in meters
  estimatedDuration?: number; // in seconds

  // Trip details - actual
  distance?: number; // in meters
  duration?: number; // in seconds
  actualDistance?: number; // in meters
  actualDuration?: number; // in seconds
  routePolyline?: string;

  // Cancellation
  cancellationReason?: CancellationReason;
  cancelledBy?: 'rider' | 'driver' | 'system';

  // Rating
  riderRating?: number;
  driverRating?: number;
  riderComment?: string;
  driverComment?: string;

  // Metadata
  promoCode?: string;
  discountAmount?: number;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface Driver {
  id: string;
  userId: string;
  firstName: string;
  lastName: string;
  phone: string;
  avatar?: string;
  rating: number;
  totalRides: number;
  vehicleType: VehicleType;
  vehicle: {
    make: string;
    model: string;
    year: number;
    color: string;
    licensePlate: string;
  };
  location: Location;
  eta?: number; // in seconds
}

export interface RideRequest {
  riderId: string;
  pickup: Location;
  dropoff: Location;
  stops?: Location[];
  vehicleType: VehicleType;
  paymentMethod: PaymentMethod;
  paymentMethodId?: string;
  scheduledAt?: Date;
  promoCode?: string;
  notes?: string;
}

export interface MatchedDriver {
  driverId: string;
  distance: number;
  eta: number;
  score: number;
}

// WebSocket Events
export interface RideEvents {
  // Client -> Server
  'ride:request': RideRequest;
  'ride:cancel': { rideId: string; reason?: string };
  'ride:rate': { rideId: string; rating: number; comment?: string };
  'location:update': { rideId: string; location: Location };

  // Server -> Client
  'ride:created': Ride;
  'ride:status_changed': { rideId: string; status: RideStatus; ride: Ride };
  'ride:driver_assigned': { rideId: string; driver: Driver };
  'ride:driver_location': { rideId: string; location: Location; eta: number };
  'ride:driver_arrived': { rideId: string };
  'ride:started': { rideId: string; startedAt: Date };
  'ride:completed': { rideId: string; fare: number; ride: Ride };
  'ride:cancelled': { rideId: string; reason: CancellationReason; cancelledBy: string };
  'ride:error': { rideId?: string; message: string; code: string };
}

// Kafka Events
export interface RideCreatedEvent {
  type: 'ride.created';
  data: {
    rideId: string;
    riderId: string;
    pickup: Location;
    dropoff: Location;
    vehicleType: VehicleType;
    estimatedFare: number;
    timestamp: Date;
  };
}

export interface RideCompletedEvent {
  type: 'ride.completed';
  data: {
    rideId: string;
    riderId: string;
    driverId: string;
    actualFare: number;
    platformFee: number;       // Platform commission
    driverEarnings: number;    // Driver's earnings after platform fee
    distance: number;
    duration: number;
    timestamp: Date;
  };
}

export interface RideCancelledEvent {
  type: 'ride.cancelled';
  data: {
    rideId: string;
    riderId: string;
    driverId?: string;
    reason: CancellationReason;
    cancelledBy: string;
    timestamp: Date;
  };
}

export type RideEvent = RideCreatedEvent | RideCompletedEvent | RideCancelledEvent;

// Kafka Event Types
export interface KafkaEvent {
  eventId: string;
  eventType: KafkaEventType;
  rideId?: string;
  type?: string;
  data: any;
  timestamp?: Date;
}

export type KafkaEventType =
  | 'ride.created'
  | 'ride.completed'
  | 'ride.cancelled'
  | 'ride.started'
  | 'ride.status_changed'
  | 'ride.driver_assigned'
  | 'ride.driver_arrived'
  | 'ride.location_updated'
  | 'ride.payment_completed'
  | 'ride.payment_failed'
  | 'ride.rating_received'
  | 'driver.status_changed'
  | 'driver.location_updated'
  | 'payment.completed'
  | 'payment.failed'
  | 'matching.driver_found'
  | 'matching.no_drivers';

// Kafka Event Type Values for runtime use
export const KAFKA_EVENT_TYPES = {
  RIDE_CREATED: 'ride.created' as KafkaEventType,
  RIDE_COMPLETED: 'ride.completed' as KafkaEventType,
  RIDE_CANCELLED: 'ride.cancelled' as KafkaEventType,
  RIDE_STARTED: 'ride.started' as KafkaEventType,
  RIDE_STATUS_CHANGED: 'ride.status_changed' as KafkaEventType,
  RIDE_DRIVER_ASSIGNED: 'ride.driver_assigned' as KafkaEventType,
  RIDE_DRIVER_ARRIVED: 'ride.driver_arrived' as KafkaEventType,
  RIDE_LOCATION_UPDATED: 'ride.location_updated' as KafkaEventType,
  RIDE_PAYMENT_COMPLETED: 'ride.payment_completed' as KafkaEventType,
  RIDE_PAYMENT_FAILED: 'ride.payment_failed' as KafkaEventType,
  RIDE_RATING_RECEIVED: 'ride.rating_received' as KafkaEventType,
  DRIVER_STATUS_CHANGED: 'driver.status_changed' as KafkaEventType,
  DRIVER_LOCATION_UPDATED: 'driver.location_updated' as KafkaEventType,
  PAYMENT_COMPLETED: 'payment.completed' as KafkaEventType,
  PAYMENT_FAILED: 'payment.failed' as KafkaEventType,
  MATCHING_DRIVER_FOUND: 'matching.driver_found' as KafkaEventType,
  MATCHING_NO_DRIVERS: 'matching.no_drivers' as KafkaEventType,
};

// WebSocket Event Types
export interface WebSocketEvents {
  'ride:request': RideRequest;
  'ride:cancel': { rideId: string; reason?: string };
  'ride:rate': { rideId: string; rating: number; comment?: string };
  'location:update': { rideId: string; location: Location };
  'ride:created': Ride;
  'ride:status_changed': { rideId: string; status: RideStatus; ride: Ride };
  'ride:driver_assigned': { rideId: string; driver: Driver };
  'ride:driver_location': { rideId: string; location: Location; eta: number };
  'ride:driver_arrived': { rideId: string };
  'ride:started': { rideId: string; startedAt: Date };
  'ride:completed': { rideId: string; fare: number; ride: Ride };
  'ride:cancelled': { rideId: string; reason: CancellationReason; cancelledBy: string };
  'ride:error': { rideId?: string; message: string; code: string };
}

// Location update for WebSocket
export interface RideLocationUpdate {
  heading?: number;
  speed?: number;
  rideId: string;
  location: Location;
  eta?: number;
  driverId?: string;
}
