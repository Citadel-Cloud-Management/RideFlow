// ===========================================
// ADMIN TYPES
// ===========================================

export enum AdminRole {
  SUPER_ADMIN = 'super_admin',
  ADMIN = 'admin',
  SUPPORT = 'support',
  ANALYST = 'analyst',
  MARKETING = 'marketing',
}

export enum AdminPermission {
  // User management
  VIEW_USERS = 'view_users',
  EDIT_USERS = 'edit_users',
  BAN_USERS = 'ban_users',
  DELETE_USERS = 'delete_users',

  // Driver management
  VIEW_DRIVERS = 'view_drivers',
  APPROVE_DRIVERS = 'approve_drivers',
  SUSPEND_DRIVERS = 'suspend_drivers',

  // Ride management
  VIEW_RIDES = 'view_rides',
  CANCEL_RIDES = 'cancel_rides',
  REFUND_RIDES = 'refund_rides',

  // Financial
  VIEW_PAYMENTS = 'view_payments',
  PROCESS_REFUNDS = 'process_refunds',
  VIEW_REPORTS = 'view_reports',
  EXPORT_DATA = 'export_data',

  // System
  VIEW_ANALYTICS = 'view_analytics',
  MANAGE_PROMOTIONS = 'manage_promotions',
  MANAGE_SETTINGS = 'manage_settings',
  VIEW_LOGS = 'view_logs',

  // Admin management
  MANAGE_ADMINS = 'manage_admins',
}

// ===========================================
// ADMIN USER
// ===========================================

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  permissions: AdminPermission[];
  isActive: boolean;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

// ===========================================
// DASHBOARD ANALYTICS
// ===========================================

export interface DashboardStats {
  totalUsers: number;
  totalDrivers: number;
  totalRides: number;
  totalRevenue: number;
  activeRides: number;
  onlineDrivers: number;
  pendingApprovals: number;
  openTickets: number;
}

export interface PeriodStats {
  period: string;
  rides: number;
  revenue: number;
  users: number;
  drivers: number;
}

export interface RevenueBreakdown {
  rides: number;
  subscriptions: number;
  fees: number;
  total: number;
}

export interface TopDriver {
  id: string;
  name: string;
  totalRides: number;
  totalEarnings: number;
  rating: number;
}

export interface TopRider {
  id: string;
  name: string;
  totalRides: number;
  totalSpent: number;
  loyaltyTier: string;
}

// ===========================================
// USER MANAGEMENT
// ===========================================

export interface UserListItem {
  id: string;
  name: string;
  email: string;
  phone: string;
  status: 'active' | 'suspended' | 'banned';
  totalRides: number;
  totalSpent: number;
  loyaltyTier: string;
  createdAt: Date;
}

export interface UserDetails extends UserListItem {
  profileImage?: string;
  savedPlaces: number;
  paymentMethods: number;
  subscriptionPlan?: string;
  referralCode: string;
  referralCount: number;
  lastRideAt?: Date;
  recentRides: RideListItem[];
  recentTransactions: PaymentListItem[];
}

// ===========================================
// DRIVER MANAGEMENT
// ===========================================

export interface DriverListItem {
  id: string;
  name: string;
  email: string;
  phone: string;
  status: 'pending' | 'approved' | 'suspended' | 'banned';
  vehicleType: string;
  licensePlate: string;
  totalRides: number;
  totalEarnings: number;
  rating: number;
  createdAt: Date;
}

export interface DriverDetails extends DriverListItem {
  profileImage?: string;
  licenseNumber: string;
  licenseExpiry: Date;
  insuranceExpiry: Date;
  backgroundCheckStatus: 'pending' | 'passed' | 'failed';
  documentsVerified: boolean;
  onlineHours: number;
  acceptanceRate: number;
  cancellationRate: number;
  recentRides: RideListItem[];
  earningsHistory: EarningsRecord[];
}

export interface EarningsRecord {
  period: string;
  rides: number;
  grossEarnings: number;
  commission: number;
  netEarnings: number;
  bonuses: number;
}

// ===========================================
// RIDE MANAGEMENT
// ===========================================

export interface RideListItem {
  id: string;
  riderId: string;
  riderName: string;
  driverId?: string;
  driverName?: string;
  status: string;
  pickupAddress: string;
  dropoffAddress: string;
  fare: number;
  distance: number;
  duration: number;
  createdAt: Date;
}

export interface RideDetails extends RideListItem {
  pickupLocation: { lat: number; lng: number };
  dropoffLocation: { lat: number; lng: number };
  vehicleType: string;
  paymentMethod: string;
  paymentStatus: string;
  surge: number;
  tip: number;
  riderRating?: number;
  driverRating?: number;
  cancellationReason?: string;
  timeline: RideEvent[];
}

export interface RideEvent {
  event: string;
  timestamp: Date;
  details?: string;
}

// ===========================================
// PAYMENT MANAGEMENT
// ===========================================

export interface PaymentListItem {
  id: string;
  userId: string;
  userName: string;
  type: 'ride' | 'subscription' | 'refund' | 'payout';
  amount: number;
  currency: string;
  status: 'pending' | 'completed' | 'failed' | 'refunded';
  method: string;
  createdAt: Date;
}

export interface PayoutListItem {
  id: string;
  driverId: string;
  driverName: string;
  amount: number;
  currency: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  bankAccount: string;
  createdAt: Date;
}

// ===========================================
// PROMOTIONS
// ===========================================

export interface Promotion {
  id: string;
  name: string;
  code: string;
  type: 'percentage' | 'fixed' | 'free_ride';
  value: number;
  minOrderAmount?: number;
  maxDiscount?: number;
  usageLimit?: number;
  usageCount: number;
  userLimit: number;
  startDate: Date;
  endDate: Date;
  isActive: boolean;
  targetAudience: 'all' | 'new_users' | 'returning' | 'premium';
  createdAt: Date;
}

// ===========================================
// SUPPORT TICKETS
// ===========================================

export interface SupportTicket {
  id: string;
  userId: string;
  userName: string;
  userType: 'rider' | 'driver';
  subject: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  category: string;
  rideId?: string;
  assignedTo?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface TicketMessage {
  id: string;
  ticketId: string;
  senderId: string;
  senderName: string;
  senderType: 'user' | 'admin';
  message: string;
  attachments?: string[];
  createdAt: Date;
}

// ===========================================
// AUDIT LOG
// ===========================================

export interface AuditLog {
  id: string;
  adminId: string;
  adminName: string;
  action: string;
  resource: string;
  resourceId?: string;
  details?: Record<string, any>;
  ipAddress: string;
  userAgent: string;
  createdAt: Date;
}

// ===========================================
// API REQUESTS/RESPONSES
// ===========================================

export interface PaginatedRequest {
  page?: number;
  limit?: number;
  search?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface DateRangeRequest {
  startDate: string;
  endDate: string;
}

export interface BulkActionRequest {
  ids: string[];
  action: string;
  reason?: string;
}
