// ===========================================
// USER SERVICE TYPES
// ===========================================

import { UUID, BaseEntity, Location, Address, Rating, FileMetadata } from './common.js';

/**
 * User account status
 */
export enum UserStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
  SUSPENDED = 'suspended',
  PENDING_VERIFICATION = 'pending_verification',
  DELETED = 'deleted',
}

/**
 * User gender
 */
export enum Gender {
  MALE = 'male',
  FEMALE = 'female',
  OTHER = 'other',
  PREFER_NOT_TO_SAY = 'prefer_not_to_say',
}

/**
 * User profile
 */
export interface UserProfile extends BaseEntity {
  email: string;
  phone: string;
  firstName: string;
  lastName: string;
  fullName: string;
  avatar?: FileMetadata;
  gender?: Gender;
  dateOfBirth?: Date;
  status: UserStatus;
  emailVerified: boolean;
  phoneVerified: boolean;
  rating: number;
  totalRides: number;
  preferredPaymentMethod?: string;
  language: string;
  timezone: string;
}

/**
 * User preferences
 */
export interface UserPreferences {
  userId: UUID;
  pushNotifications: boolean;
  emailNotifications: boolean;
  smsNotifications: boolean;
  promotionalEmails: boolean;
  defaultVehicleType?: string;
  defaultPaymentMethod?: string;
  accessibilityNeeds?: string[];
  language: string;
  currency: string;
}

/**
 * Saved address/favorite location
 */
export interface SavedLocation extends BaseEntity {
  userId: UUID;
  name: string;
  type: 'home' | 'work' | 'other';
  address: Address;
  isDefault: boolean;
}

/**
 * Emergency contact
 */
export interface EmergencyContact extends BaseEntity {
  userId: UUID;
  name: string;
  phone: string;
  relationship: string;
  isPrimary: boolean;
}

/**
 * User rating given/received
 */
export interface UserRating {
  id: UUID;
  fromUserId: UUID;
  toUserId: UUID;
  rideId: UUID;
  rating: Rating;
  review?: string;
  tags?: string[];
  createdAt: Date;
}

/**
 * User session
 */
export interface UserSession {
  id: UUID;
  userId: UUID;
  deviceId: string;
  deviceType: 'ios' | 'android' | 'web';
  deviceName?: string;
  ipAddress: string;
  location?: Location;
  lastActive: Date;
  createdAt: Date;
}

/**
 * Update profile request
 */
export interface UpdateProfileRequest {
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  gender?: Gender;
  dateOfBirth?: Date;
  language?: string;
  timezone?: string;
}

/**
 * User statistics
 */
export interface UserStatistics {
  totalRides: number;
  totalSpent: number;
  averageRating: number;
  totalRatingsGiven: number;
  memberSince: Date;
  lastRideDate?: Date;
  favoriteDestinations: Address[];
  preferredVehicleType?: string;
}

/**
 * Referral
 */
export interface Referral extends BaseEntity {
  referrerId: UUID;
  referredId: UUID;
  referralCode: string;
  status: 'pending' | 'completed' | 'expired';
  rewardAmount?: number;
  rewardClaimed: boolean;
  completedAt?: Date;
}
