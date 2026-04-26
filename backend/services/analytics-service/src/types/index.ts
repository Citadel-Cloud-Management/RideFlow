// ===========================================
// ANALYTICS SERVICE TYPE DEFINITIONS
// ===========================================

// ===========================================
// EVENT TYPES
// ===========================================
export interface AnalyticsEvent {
  id: string;
  eventType: string;
  eventSource: string;
  userId?: string;
  driverId?: string;
  rideId?: string;
  properties?: Record<string, any>;
  timestamp: Date;
  createdAt: Date;
}

export interface TrackEventInput {
  eventType: string;
  eventSource: string;
  userId?: string;
  driverId?: string;
  rideId?: string;
  properties?: Record<string, any>;
  timestamp?: Date;
}

export interface EventQueryFilters {
  eventType?: string;
  eventSource?: string;
  userId?: string;
  driverId?: string;
  rideId?: string;
  startDate?: Date;
  endDate?: Date;
  limit?: number;
  offset?: number;
}

// ===========================================
// METRICS TYPES
// ===========================================
export interface TimeRange {
  startDate: Date;
  endDate: Date;
}

export type Granularity = 'hour' | 'day' | 'week' | 'month';

export interface MetricQueryParams {
  startDate?: Date;
  endDate?: Date;
  granularity?: Granularity;
  groupBy?: string[];
  filters?: Record<string, any>;
}

export interface RideMetrics {
  totalRides: number;
  completedRides: number;
  cancelledRides: number;
  averageDuration: number;
  averageDistance: number;
  completionRate: number;
  timeSeries: TimeSeriesDataPoint[];
  byVehicleType: Record<string, number>;
  byStatus: Record<string, number>;
}

export interface UserMetrics {
  totalUsers: number;
  newSignups: number;
  activeUsers: number;
  returningUsers: number;
  averageRidesPerUser: number;
  timeSeries: TimeSeriesDataPoint[];
  byRegistrationSource: Record<string, number>;
}

export interface DriverMetrics {
  totalDrivers: number;
  activeDrivers: number;
  onlineDrivers: number;
  averageRating: number;
  averageAcceptanceRate: number;
  totalEarnings: number;
  averageEarningsPerDriver: number;
  timeSeries: TimeSeriesDataPoint[];
  byStatus: Record<string, number>;
}

export interface RevenueMetrics {
  totalRevenue: number;
  totalFares: number;
  totalTips: number;
  totalRefunds: number;
  netRevenue: number;
  averageFare: number;
  revenuePerRide: number;
  timeSeries: TimeSeriesDataPoint[];
  byPaymentMethod: Record<string, number>;
  byVehicleType: Record<string, number>;
}

export interface TimeSeriesDataPoint {
  date: string;
  value: number;
  label?: string;
}

// ===========================================
// AGGREGATION TYPES
// ===========================================
export interface AggregationResult {
  period: string;
  metrics: Record<string, any>;
  breakdown?: Record<string, any>;
}

export interface DailyAggregation {
  date: string;
  rides: {
    total: number;
    completed: number;
    cancelled: number;
  };
  revenue: {
    total: number;
    fares: number;
    tips: number;
    refunds: number;
  };
  users: {
    newUsers: number;
    activeUsers: number;
  };
  drivers: {
    activeDrivers: number;
    newDrivers: number;
    averageRating: number;
  };
  performance: {
    averageWaitTime: number;
    averageDuration: number;
    averageDistance: number;
  };
}

export interface WeeklyAggregation extends Omit<DailyAggregation, 'date'> {
  weekStart: string;
  weekEnd: string;
}

export interface MonthlyAggregation extends Omit<DailyAggregation, 'date'> {
  month: string;
  year: number;
}

// ===========================================
// DASHBOARD TYPES
// ===========================================
export interface DashboardWidget {
  id: string;
  type: 'metric' | 'chart' | 'table' | 'map';
  title: string;
  config: Record<string, any>;
  data?: any;
}

export interface OverviewDashboard {
  period: TimeRange;
  summary: {
    totalRides: number;
    totalRevenue: number;
    activeUsers: number;
    activeDrivers: number;
    completionRate: number;
    averageRating: number;
  };
  trends: {
    ridesChange: number;
    revenueChange: number;
    usersChange: number;
    driversChange: number;
  };
  charts: {
    ridesTimeSeries: TimeSeriesDataPoint[];
    revenueTimeSeries: TimeSeriesDataPoint[];
    ridesByVehicleType: Record<string, number>;
    peakHours: TimeSeriesDataPoint[];
  };
  recentActivity: RecentActivityItem[];
}

export interface OperationsDashboard {
  period: TimeRange;
  liveMetrics: {
    activeRides: number;
    onlineDrivers: number;
    waitingRiders: number;
    averageWaitTime: number;
    surgeAreas: SurgeArea[];
  };
  performance: {
    completionRate: number;
    averageMatchTime: number;
    averagePickupTime: number;
    cancelRateByReason: Record<string, number>;
  };
  driverDistribution: DriverDistributionArea[];
  alerts: OperationalAlert[];
}

export interface FinanceDashboard {
  period: TimeRange;
  revenue: {
    total: number;
    grossRevenue: number;
    netRevenue: number;
    platformFees: number;
    driverPayouts: number;
    refunds: number;
  };
  breakdown: {
    byPaymentMethod: Record<string, number>;
    byVehicleType: Record<string, number>;
    byCity: Record<string, number>;
  };
  trends: {
    revenueTimeSeries: TimeSeriesDataPoint[];
    averageFareTimeSeries: TimeSeriesDataPoint[];
    transactionVolumeTimeSeries: TimeSeriesDataPoint[];
  };
  topPerformers: {
    drivers: TopPerformer[];
    cities: TopPerformer[];
  };
}

export interface RecentActivityItem {
  id: string;
  type: string;
  description: string;
  timestamp: Date;
  metadata?: Record<string, any>;
}

export interface SurgeArea {
  lat: number;
  lng: number;
  radius: number;
  multiplier: number;
  demandLevel: 'low' | 'medium' | 'high' | 'critical';
}

export interface DriverDistributionArea {
  lat: number;
  lng: number;
  driverCount: number;
  demandRatio: number;
}

export interface OperationalAlert {
  id: string;
  severity: 'info' | 'warning' | 'error' | 'critical';
  type: string;
  message: string;
  timestamp: Date;
  acknowledged: boolean;
}

export interface TopPerformer {
  id: string;
  name: string;
  value: number;
  change?: number;
}

// ===========================================
// REPORT TYPES
// ===========================================
export type ReportFormat = 'json' | 'csv' | 'pdf' | 'xlsx';
export type ReportStatus = 'pending' | 'processing' | 'completed' | 'failed';
export type ReportType =
  | 'rides_summary'
  | 'revenue_report'
  | 'driver_performance'
  | 'user_analytics'
  | 'financial_statement'
  | 'operational_report'
  | 'custom';

export interface GenerateReportInput {
  reportType: ReportType;
  startDate: Date;
  endDate: Date;
  filters?: Record<string, any>;
  format?: ReportFormat;
  scheduledEmail?: string;
  options?: ReportOptions;
}

export interface ReportOptions {
  includeCharts?: boolean;
  groupBy?: string[];
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  columns?: string[];
}

export interface Report {
  id: string;
  reportType: ReportType;
  status: ReportStatus;
  format: ReportFormat;
  period: TimeRange;
  filters?: Record<string, any>;
  createdBy?: string;
  createdAt: Date;
  completedAt?: Date;
  downloadUrl?: string;
  expiresAt?: Date;
  data?: any;
  error?: string;
}

export interface ReportListParams {
  page?: number;
  limit?: number;
  status?: ReportStatus;
  reportType?: ReportType;
  startDate?: Date;
  endDate?: Date;
}

// ===========================================
// USER & AUTH TYPES
// ===========================================
export type UserRole = 'rider' | 'driver' | 'admin' | 'analyst';

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  permissions?: string[];
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

// ===========================================
// API RESPONSE TYPES
// ===========================================
export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
  meta?: ResponseMeta;
}

export interface ResponseMeta {
  page?: number;
  limit?: number;
  total?: number;
  totalPages?: number;
}

export interface PaginatedResponse<T> extends ApiResponse<T[]> {
  meta: Required<Pick<ResponseMeta, 'page' | 'limit' | 'total' | 'totalPages'>>;
}

// ===========================================
// ERROR TYPES
// ===========================================
export class AppError extends Error {
  statusCode: number;
  details?: any;

  constructor(message: string, statusCode: number = 500, details?: any) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
    this.name = 'AppError';
    Error.captureStackTrace(this, this.constructor);
  }
}
