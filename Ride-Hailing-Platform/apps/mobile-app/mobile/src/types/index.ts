// ===========================================
// COMMON TYPES
// ===========================================

export interface Location {
  latitude: number;
  longitude: number;
  address?: string;
}

export interface User {
  id: string;
  email: string;
  phone: string;
  firstName: string;
  lastName: string;
  avatar?: string;
  role: 'rider' | 'driver';
  rating?: number;
  createdAt: string;
}

// ===========================================
// RIDE TYPES
// ===========================================

export type VehicleType = 'economy' | 'comfort' | 'premium' | 'xl' | 'bike' | 'pool';

export type RideStatus =
  | 'pending'
  | 'searching'
  | 'accepted'
  | 'arriving'
  | 'arrived'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export interface RideEstimate {
  vehicleType: VehicleType;
  estimatedFare: number;
  estimatedDuration: number;
  estimatedDistance: number;
  surgeMultiplier: number;
  currency: string;
}

export interface Ride {
  id: string;
  riderId: string;
  driverId?: string;
  pickup: Location;
  dropoff: Location;
  pickupAddress: string;
  dropoffAddress: string;
  vehicleType: VehicleType;
  status: RideStatus;
  estimatedFare: number;
  actualFare?: number;
  estimatedDuration: number;
  actualDuration?: number;
  estimatedDistance: number;
  actualDistance?: number;
  surgeMultiplier: number;
  currency: string;
  createdAt: string;
  acceptedAt?: string;
  startedAt?: string;
  completedAt?: string;
  cancelledAt?: string;
  cancellationReason?: string;
  rating?: number;
  review?: string;
}

export interface RideSummary {
  id: string;
  date: string;
  time: string;
  pickup: string;
  dropoff: string;
  fare: number;
  status: RideStatus;
  driverName?: string;
  vehicleType: VehicleType;
}

// ===========================================
// DRIVER TYPES
// ===========================================

export interface Driver {
  id: string;
  userId: string;
  firstName: string;
  lastName: string;
  phone: string;
  avatar?: string;
  rating: number;
  totalRides: number;
  vehicle: Vehicle;
  location?: Location;
  onlineStatus: 'online' | 'offline' | 'busy' | 'on_trip';
}

export interface Vehicle {
  type: VehicleType;
  make: string;
  model: string;
  year: number;
  color: string;
  licensePlate: string;
}

export interface DriverStats {
  todayEarnings: number;
  todayTrips: number;
  todayHours: number;
  weeklyEarnings: number;
  weeklyTrips: number;
  rating: number;
  acceptanceRate: number;
}

// ===========================================
// PAYMENT TYPES
// ===========================================

export type PaymentMethod = 'card' | 'wallet' | 'cash' | 'bank_transfer';

export interface PaymentCard {
  id: string;
  last4: string;
  brand: string;
  expiryMonth: number;
  expiryYear: number;
  isDefault: boolean;
}

export interface WalletBalance {
  balance: number;
  currency: string;
}

export interface Transaction {
  id: string;
  type: 'ride' | 'top_up' | 'refund' | 'withdrawal';
  amount: number;
  currency: string;
  status: 'pending' | 'completed' | 'failed';
  description: string;
  createdAt: string;
}

// ===========================================
// PROMO TYPES
// ===========================================

export interface PromoCode {
  id: string;
  code: string;
  type: 'percentage' | 'fixed';
  value: number;
  maxDiscount?: number;
  minFare?: number;
  expiresAt?: string;
  isApplied: boolean;
}

// ===========================================
// SAVED PLACES
// ===========================================

export interface SavedPlace {
  id: string;
  name: string;
  address: string;
  location: Location;
  icon: string;
  type: 'home' | 'work' | 'custom';
}

// ===========================================
// NOTIFICATION TYPES
// ===========================================

export interface Notification {
  id: string;
  type: 'ride' | 'promo' | 'system' | 'payment';
  title: string;
  body: string;
  data?: Record<string, any>;
  read: boolean;
  createdAt: string;
}

// ===========================================
// API TYPES
// ===========================================

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
}

export interface PaginatedResponse<T> {
  data: T[];
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
}
