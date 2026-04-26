// ===========================================
// COMMON TYPES - Shared across all services
// ===========================================

/**
 * UUID type alias for clarity
 */
export type UUID = string;

/**
 * ISO date string type
 */
export type ISODateString = string;

/**
 * Geographic location
 */
export interface Location {
  lat: number;
  lng: number;
}

/**
 * Geographic location with optional metadata
 */
export interface GeoLocation extends Location {
  accuracy?: number;
  altitude?: number;
  heading?: number;
  speed?: number;
  timestamp?: Date;
}

/**
 * Address with location
 */
export interface Address {
  formatted: string;
  location: Location;
  placeId?: string;
  city?: string;
  state?: string;
  country?: string;
  postalCode?: string;
}

/**
 * Pagination parameters
 */
export interface PaginationParams {
  page: number;
  limit: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

/**
 * Paginated response wrapper
 */
export interface PaginatedResponse<T> {
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
}

/**
 * Date range filter
 */
export interface DateRange {
  startDate?: Date;
  endDate?: Date;
}

/**
 * Currency amount in smallest unit (e.g., kobo, cents)
 */
export type Amount = number;

/**
 * Currency code (ISO 4217)
 */
export type CurrencyCode = 'NGN' | 'USD' | 'EUR' | 'GBP';

/**
 * Money object
 */
export interface Money {
  amount: Amount;
  currency: CurrencyCode;
}

/**
 * API response wrapper
 */
export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
  meta?: {
    requestId: string;
    timestamp: string;
  };
}

/**
 * Error codes
 */
export enum ErrorCode {
  // Authentication
  UNAUTHORIZED = 'UNAUTHORIZED',
  FORBIDDEN = 'FORBIDDEN',
  INVALID_TOKEN = 'INVALID_TOKEN',
  TOKEN_EXPIRED = 'TOKEN_EXPIRED',

  // Validation
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  INVALID_INPUT = 'INVALID_INPUT',

  // Resources
  NOT_FOUND = 'NOT_FOUND',
  ALREADY_EXISTS = 'ALREADY_EXISTS',
  CONFLICT = 'CONFLICT',

  // Rate limiting
  RATE_LIMITED = 'RATE_LIMITED',

  // Server
  INTERNAL_ERROR = 'INTERNAL_ERROR',
  SERVICE_UNAVAILABLE = 'SERVICE_UNAVAILABLE',

  // Payment
  PAYMENT_FAILED = 'PAYMENT_FAILED',
  INSUFFICIENT_FUNDS = 'INSUFFICIENT_FUNDS',
}

/**
 * Service health status
 */
export interface HealthStatus {
  status: 'healthy' | 'degraded' | 'unhealthy';
  version: string;
  uptime: number;
  checks: {
    name: string;
    status: 'pass' | 'fail';
    message?: string;
  }[];
}

/**
 * User role enum
 */
export enum UserRole {
  RIDER = 'rider',
  DRIVER = 'driver',
  ADMIN = 'admin',
  SUPER_ADMIN = 'super_admin',
  SUPPORT = 'support',
}

/**
 * Timestamp fields for database records
 */
export interface Timestamps {
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Soft delete field
 */
export interface SoftDelete {
  deletedAt?: Date;
}

/**
 * Base entity with common fields
 */
export interface BaseEntity extends Timestamps {
  id: UUID;
}

/**
 * File upload metadata
 */
export interface FileMetadata {
  id: UUID;
  filename: string;
  mimeType: string;
  size: number;
  url: string;
  uploadedAt: Date;
}

/**
 * Rating value (1-5)
 */
export type Rating = 1 | 2 | 3 | 4 | 5;

/**
 * Distance in meters
 */
export type DistanceMeters = number;

/**
 * Duration in seconds
 */
export type DurationSeconds = number;
