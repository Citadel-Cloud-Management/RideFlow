// ===========================================
// DRIVER SERVICE TYPES
// ===========================================

import { UUID, BaseEntity, Location, GeoLocation, Address, Rating, FileMetadata, Money } from './common.js';

/**
 * Driver status
 */
export enum DriverStatus {
  PENDING_APPROVAL = 'pending_approval',
  ACTIVE = 'active',
  INACTIVE = 'inactive',
  SUSPENDED = 'suspended',
  BANNED = 'banned',
  ON_TRIP = 'on_trip',
}

/**
 * Driver availability status
 */
export enum DriverAvailability {
  OFFLINE = 'offline',
  ONLINE = 'online',
  BUSY = 'busy',
}

/**
 * Vehicle type
 */
export enum VehicleType {
  ECONOMY = 'economy',
  COMFORT = 'comfort',
  PREMIUM = 'premium',
  XL = 'xl',
}

/**
 * Document type
 */
export enum DocumentType {
  DRIVERS_LICENSE = 'drivers_license',
  VEHICLE_REGISTRATION = 'vehicle_registration',
  VEHICLE_INSURANCE = 'vehicle_insurance',
  BACKGROUND_CHECK = 'background_check',
  PROFILE_PHOTO = 'profile_photo',
  VEHICLE_PHOTO_FRONT = 'vehicle_photo_front',
  VEHICLE_PHOTO_BACK = 'vehicle_photo_back',
  VEHICLE_PHOTO_INTERIOR = 'vehicle_photo_interior',
}

/**
 * Document status
 */
export enum DocumentStatus {
  PENDING = 'pending',
  UNDER_REVIEW = 'under_review',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  EXPIRED = 'expired',
  REQUIRES_RESUBMISSION = 'requires_resubmission',
}

/**
 * Driver profile
 */
export interface DriverProfile extends BaseEntity {
  userId: UUID;
  email: string;
  phone: string;
  firstName: string;
  lastName: string;
  fullName: string;
  avatar?: FileMetadata;
  status: DriverStatus;
  availability: DriverAvailability;
  rating: number;
  totalRides: number;
  totalEarnings: number;
  acceptanceRate: number;
  cancellationRate: number;
  verificationStatus: 'unverified' | 'pending' | 'verified';
  currentLocation?: GeoLocation;
  serviceArea?: string;
  vehicleId?: UUID;
}

/**
 * Vehicle information
 */
export interface Vehicle extends BaseEntity {
  driverId: UUID;
  type: VehicleType;
  make: string;
  model: string;
  year: number;
  color: string;
  licensePlate: string;
  vin?: string;
  capacity: number;
  features: string[];
  photos: FileMetadata[];
  isActive: boolean;
  insuranceExpiry?: Date;
  registrationExpiry?: Date;
}

/**
 * Driver document
 */
export interface DriverDocument extends BaseEntity {
  driverId: UUID;
  type: DocumentType;
  status: DocumentStatus;
  file: FileMetadata;
  expiryDate?: Date;
  verifiedAt?: Date;
  verifiedBy?: UUID;
  rejectionReason?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Driver verification status
 */
export interface DriverVerificationStatus {
  driverId: UUID;
  isComplete: boolean;
  progress: number;
  requiredDocuments: {
    type: DocumentType;
    status: DocumentStatus;
    required: boolean;
  }[];
  missingDocuments: DocumentType[];
  pendingDocuments: DocumentType[];
  rejectedDocuments: DocumentType[];
  canDrive: boolean;
}

/**
 * Driver earnings
 */
export interface DriverEarnings {
  driverId: UUID;
  period: 'daily' | 'weekly' | 'monthly' | 'all_time';
  totalEarnings: Money;
  totalRides: number;
  totalHoursOnline: number;
  averagePerRide: Money;
  tips: Money;
  bonuses: Money;
  deductions: Money;
  netEarnings: Money;
  breakdown: {
    date: Date;
    rides: number;
    earnings: Money;
    tips: Money;
    bonus: Money;
  }[];
}

/**
 * Driver payout
 */
export interface DriverPayout extends BaseEntity {
  driverId: UUID;
  amount: Money;
  method: 'bank_transfer' | 'mobile_money' | 'wallet';
  status: 'pending' | 'processing' | 'completed' | 'failed';
  reference: string;
  bankDetails?: {
    bankCode: string;
    accountNumber: string;
    accountName: string;
  };
  processedAt?: Date;
  failureReason?: string;
}

/**
 * Driver statistics
 */
export interface DriverStatistics {
  driverId: UUID;
  totalRides: number;
  totalEarnings: number;
  averageRating: number;
  totalRatings: number;
  acceptanceRate: number;
  cancellationRate: number;
  completionRate: number;
  onlineHours: number;
  peakHoursWorked: number;
  memberSince: Date;
  lastActiveAt?: Date;
}

/**
 * Driver location update
 */
export interface DriverLocationUpdate {
  driverId: UUID;
  location: GeoLocation;
  availability: DriverAvailability;
  currentRideId?: UUID;
}

/**
 * Nearby driver
 */
export interface NearbyDriver {
  driverId: UUID;
  distance: number;
  estimatedArrival: number;
  location: Location;
  rating: number;
  vehicle: {
    type: VehicleType;
    make: string;
    model: string;
    color: string;
    licensePlate: string;
  };
}

/**
 * Driver incentive/bonus
 */
export interface DriverIncentive extends BaseEntity {
  driverId: UUID;
  type: 'quest' | 'surge' | 'guarantee' | 'referral' | 'promotion';
  title: string;
  description: string;
  amount: Money;
  progress?: number;
  target?: number;
  status: 'active' | 'completed' | 'expired' | 'claimed';
  startsAt: Date;
  expiresAt: Date;
  claimedAt?: Date;
}

/**
 * Driver work schedule
 */
export interface DriverSchedule extends BaseEntity {
  driverId: UUID;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  isActive: boolean;
}

/**
 * Driver rating received
 */
export interface DriverRating {
  id: UUID;
  driverId: UUID;
  riderId: UUID;
  rideId: UUID;
  rating: Rating;
  review?: string;
  tags?: string[];
  createdAt: Date;
}
