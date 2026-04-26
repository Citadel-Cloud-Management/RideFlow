export interface User {
  id: string;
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
  createdAt: Date;
  updatedAt: Date;
  lastLoginAt?: Date;
}

export enum UserRole {
  RIDER = 'rider',
  DRIVER = 'driver',
  ADMIN = 'admin',
}

export enum UserStatus {
  ACTIVE = 'active',
  SUSPENDED = 'suspended',
  PENDING = 'pending',
  DELETED = 'deleted',
}

export interface JWTPayload {
  userId: string;
  sessionId: string;
  role: UserRole;
  deviceId?: string;
  iat?: number;
  exp?: number;
  // Optional: alias for userId (for backward compatibility)
  id?: string;
  // Optional: user display name (for WebAuthn and similar operations)
  name?: string;
  // Optional: user email (for WebAuthn and similar operations)
  email?: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface LoginRequest {
  email?: string;
  phone?: string;
  password: string;
  deviceId?: string;
}

export interface RegisterRequest {
  email?: string;
  phone?: string;
  password: string;
  firstName: string;
  lastName: string;
}

export interface OTPRequest {
  phone: string;
}

export interface VerifyOTPRequest {
  phone: string;
  code: string;
}

export interface RefreshTokenRequest {
  refreshToken: string;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}
