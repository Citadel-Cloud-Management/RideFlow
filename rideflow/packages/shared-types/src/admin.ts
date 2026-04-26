// ===========================================
// ADMIN SERVICE TYPES
// ===========================================

import { UUID, BaseEntity, UserRole, DateRange, Money, PaginatedResponse } from './common.js';
import { UserStatus } from './user.js';
import { DriverStatus } from './driver.js';
import { RideStatus } from './ride.js';

/**
 * Admin user
 */
export interface AdminUser extends BaseEntity {
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  permissions: AdminPermission[];
  isActive: boolean;
  lastLoginAt?: Date;
  mfaEnabled: boolean;
}

/**
 * Admin permission
 */
export enum AdminPermission {
  // User management
  VIEW_USERS = 'view_users',
  EDIT_USERS = 'edit_users',
  SUSPEND_USERS = 'suspend_users',
  DELETE_USERS = 'delete_users',

  // Driver management
  VIEW_DRIVERS = 'view_drivers',
  EDIT_DRIVERS = 'edit_drivers',
  APPROVE_DRIVERS = 'approve_drivers',
  SUSPEND_DRIVERS = 'suspend_drivers',
  VERIFY_DOCUMENTS = 'verify_documents',

  // Ride management
  VIEW_RIDES = 'view_rides',
  CANCEL_RIDES = 'cancel_rides',
  ADJUST_FARES = 'adjust_fares',

  // Payment management
  VIEW_PAYMENTS = 'view_payments',
  PROCESS_REFUNDS = 'process_refunds',
  MANAGE_PAYOUTS = 'manage_payouts',

  // Subscription management
  VIEW_SUBSCRIPTIONS = 'view_subscriptions',
  MANAGE_PLANS = 'manage_plans',

  // Promo management
  VIEW_PROMOS = 'view_promos',
  CREATE_PROMOS = 'create_promos',
  EDIT_PROMOS = 'edit_promos',

  // Analytics
  VIEW_ANALYTICS = 'view_analytics',
  EXPORT_DATA = 'export_data',

  // System
  VIEW_LOGS = 'view_logs',
  MANAGE_SETTINGS = 'manage_settings',
  MANAGE_ADMINS = 'manage_admins',
}

/**
 * Dashboard overview
 */
export interface DashboardOverview {
  users: {
    total: number;
    active: number;
    newToday: number;
    newThisWeek: number;
    newThisMonth: number;
    growth: number;
  };
  drivers: {
    total: number;
    active: number;
    online: number;
    pendingApproval: number;
    newThisMonth: number;
  };
  rides: {
    today: number;
    thisWeek: number;
    thisMonth: number;
    activeNow: number;
    completionRate: number;
    averageRating: number;
  };
  revenue: {
    today: Money;
    thisWeek: Money;
    thisMonth: Money;
    growth: number;
  };
  support: {
    openTickets: number;
    avgResponseTime: number;
    satisfactionRate: number;
  };
}

/**
 * Analytics data
 */
export interface AnalyticsData {
  period: DateRange;
  metrics: {
    rides: {
      total: number;
      completed: number;
      cancelled: number;
      byVehicleType: Record<string, number>;
      byHour: number[];
      byDay: { date: string; count: number }[];
    };
    revenue: {
      total: Money;
      byPaymentMethod: Record<string, Money>;
      byVehicleType: Record<string, Money>;
      byDay: { date: string; amount: Money }[];
    };
    users: {
      newSignups: number;
      activeUsers: number;
      retentionRate: number;
      churnRate: number;
      byDay: { date: string; signups: number; active: number }[];
    };
    drivers: {
      newDrivers: number;
      activeDrivers: number;
      averageRating: number;
      totalEarnings: Money;
      byDay: { date: string; active: number; earnings: Money }[];
    };
  };
}

/**
 * User management filters
 */
export interface UserFilters {
  status?: UserStatus[];
  role?: UserRole[];
  search?: string;
  dateRange?: DateRange;
  verified?: boolean;
}

/**
 * Driver management filters
 */
export interface DriverFilters {
  status?: DriverStatus[];
  search?: string;
  dateRange?: DateRange;
  verified?: boolean;
  vehicleType?: string[];
  city?: string;
  rating?: {
    min?: number;
    max?: number;
  };
}

/**
 * Ride management filters
 */
export interface RideFilters {
  status?: RideStatus[];
  search?: string;
  dateRange?: DateRange;
  vehicleType?: string[];
  paymentMethod?: string[];
  city?: string;
  fare?: {
    min?: number;
    max?: number;
  };
}

/**
 * Admin action
 */
export interface AdminAction extends BaseEntity {
  adminId: UUID;
  action: string;
  entityType: 'user' | 'driver' | 'ride' | 'payment' | 'promo' | 'system';
  entityId: UUID;
  details: Record<string, unknown>;
  ipAddress: string;
  userAgent?: string;
}

/**
 * Audit log entry
 */
export interface AuditLogEntry extends BaseEntity {
  adminId: UUID;
  adminEmail: string;
  action: string;
  resource: string;
  resourceId?: UUID;
  changes?: {
    field: string;
    oldValue: unknown;
    newValue: unknown;
  }[];
  metadata?: Record<string, unknown>;
  ipAddress: string;
  userAgent?: string;
}

/**
 * System setting
 */
export interface SystemSetting {
  key: string;
  value: string | number | boolean | Record<string, unknown>;
  category: 'general' | 'pricing' | 'notifications' | 'security' | 'features';
  description: string;
  lastUpdatedBy?: UUID;
  lastUpdatedAt?: Date;
}

/**
 * Support ticket
 */
export interface SupportTicket extends BaseEntity {
  userId: UUID;
  userType: 'rider' | 'driver';
  category: 'ride_issue' | 'payment' | 'account' | 'driver' | 'safety' | 'other';
  subject: string;
  description: string;
  status: 'open' | 'in_progress' | 'waiting_user' | 'resolved' | 'closed';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  assignedTo?: UUID;
  relatedRideId?: UUID;
  relatedPaymentId?: UUID;
  messages: TicketMessage[];
  resolvedAt?: Date;
  satisfactionRating?: number;
}

/**
 * Ticket message
 */
export interface TicketMessage {
  id: UUID;
  ticketId: UUID;
  senderId: UUID;
  senderType: 'user' | 'admin' | 'system';
  message: string;
  attachments?: string[];
  createdAt: Date;
}

/**
 * Bulk action request
 */
export interface BulkActionRequest {
  action: string;
  entityIds: UUID[];
  params?: Record<string, unknown>;
}

/**
 * Bulk action result
 */
export interface BulkActionResult {
  total: number;
  successful: number;
  failed: number;
  errors: {
    entityId: UUID;
    error: string;
  }[];
}

/**
 * Report configuration
 */
export interface ReportConfig extends BaseEntity {
  name: string;
  type: 'rides' | 'revenue' | 'users' | 'drivers' | 'custom';
  schedule?: {
    frequency: 'daily' | 'weekly' | 'monthly';
    dayOfWeek?: number;
    dayOfMonth?: number;
    time: string;
  };
  filters: Record<string, unknown>;
  columns: string[];
  recipients: string[];
  format: 'csv' | 'xlsx' | 'pdf';
  isActive: boolean;
  lastRunAt?: Date;
}

/**
 * Generated report
 */
export interface GeneratedReport extends BaseEntity {
  configId: UUID;
  name: string;
  period: DateRange;
  status: 'generating' | 'completed' | 'failed';
  fileUrl?: string;
  fileSize?: number;
  error?: string;
  generatedBy?: UUID;
}

/**
 * Notification campaign
 */
export interface NotificationCampaign extends BaseEntity {
  name: string;
  type: 'push' | 'email' | 'sms' | 'in_app';
  status: 'draft' | 'scheduled' | 'sending' | 'completed' | 'cancelled';
  content: {
    title?: string;
    body: string;
    actionUrl?: string;
  };
  audience: {
    type: 'all' | 'segment' | 'list';
    segment?: {
      userType?: 'rider' | 'driver';
      tier?: string;
      city?: string;
      lastActiveWithin?: number;
    };
    userIds?: UUID[];
  };
  scheduledAt?: Date;
  sentAt?: Date;
  stats?: {
    sent: number;
    delivered: number;
    opened: number;
    clicked: number;
  };
  createdBy: UUID;
}

/**
 * Feature flag
 */
export interface FeatureFlag extends BaseEntity {
  key: string;
  name: string;
  description: string;
  enabled: boolean;
  rolloutPercentage: number;
  targetAudience?: {
    userIds?: UUID[];
    userTypes?: string[];
    cities?: string[];
    tiers?: string[];
  };
  expiresAt?: Date;
}
