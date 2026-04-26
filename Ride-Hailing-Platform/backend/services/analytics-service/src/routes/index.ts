import { Router } from 'express';
import { analyticsController } from '../controllers/analyticsController';
import {
  authenticate,
  authorize,
  requireAdmin,
  requireAnalyticsAccess,
  validateRequest,
  rateLimit,
} from '../middleware/auth';
import {
  eventValidation,
  metricsValidation,
  aggregationValidation,
  dashboardValidation,
  reportValidation,
} from '../validation/analytics.validation';

const router = Router();

// ===========================================
// HEALTH CHECK (No auth required)
// ===========================================
router.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'analytics-service',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
});

// ===========================================
// EVENT TRACKING ROUTES
// ===========================================

/**
 * POST /api/v1/analytics/events
 * Track a new analytics event
 *
 * Body:
 *   - eventType: string (required) - Type of event (e.g., 'ride_completed', 'user_signup')
 *   - eventSource: string (required) - Source service or component
 *   - userId: string (optional) - Associated user ID
 *   - driverId: string (optional) - Associated driver ID
 *   - rideId: string (optional) - Associated ride ID
 *   - properties: object (optional) - Additional event properties
 *   - timestamp: string (optional) - Event timestamp (ISO 8601)
 */
router.post(
  '/events',
  authenticate,
  rateLimit(100, 60000), // 100 requests per minute
  validateRequest(eventValidation.trackEvent),
  analyticsController.trackEvent
);

/**
 * GET /api/v1/analytics/events
 * Query events with filters
 *
 * Query Parameters:
 *   - eventType: string (optional) - Filter by event type
 *   - eventSource: string (optional) - Filter by event source
 *   - userId: string (optional) - Filter by user ID
 *   - driverId: string (optional) - Filter by driver ID
 *   - rideId: string (optional) - Filter by ride ID
 *   - startDate: string (optional) - Start date filter (ISO 8601)
 *   - endDate: string (optional) - End date filter (ISO 8601)
 *   - limit: number (optional, default: 100) - Maximum events to return
 *   - offset: number (optional, default: 0) - Offset for pagination
 */
router.get(
  '/events',
  authenticate,
  requireAnalyticsAccess,
  validateRequest(eventValidation.queryEvents),
  analyticsController.queryEvents
);

/**
 * GET /api/v1/analytics/events/:id
 * Get a specific event by ID
 *
 * Parameters:
 *   - id: string (required) - Event UUID
 */
router.get(
  '/events/:id',
  authenticate,
  requireAnalyticsAccess,
  validateRequest(eventValidation.getEvent),
  analyticsController.getEvent
);

// ===========================================
// METRICS ROUTES
// ===========================================

/**
 * GET /api/v1/analytics/metrics/rides
 * Get ride metrics
 *
 * Query Parameters:
 *   - startDate: string (optional) - Start date (ISO 8601)
 *   - endDate: string (optional) - End date (ISO 8601)
 *   - granularity: string (optional) - 'hour' | 'day' | 'week' | 'month'
 *   - vehicleType: string (optional) - Filter by vehicle type
 *   - city: string (optional) - Filter by city
 *
 * Response:
 *   - totalRides: number
 *   - completedRides: number
 *   - cancelledRides: number
 *   - averageDuration: number (seconds)
 *   - averageDistance: number (km)
 *   - completionRate: number (percentage)
 *   - timeSeries: array of { date, value }
 *   - byVehicleType: object
 *   - byStatus: object
 */
router.get(
  '/metrics/rides',
  authenticate,
  requireAnalyticsAccess,
  validateRequest(metricsValidation.rideMetrics),
  analyticsController.getRideMetrics
);

/**
 * GET /api/v1/analytics/metrics/users
 * Get user metrics
 *
 * Query Parameters:
 *   - startDate: string (optional) - Start date (ISO 8601)
 *   - endDate: string (optional) - End date (ISO 8601)
 *   - granularity: string (optional) - 'hour' | 'day' | 'week' | 'month'
 *   - userType: string (optional) - 'all' | 'riders' | 'drivers'
 *
 * Response:
 *   - totalUsers: number
 *   - newSignups: number
 *   - activeUsers: number
 *   - returningUsers: number
 *   - averageRidesPerUser: number
 *   - timeSeries: array of { date, value }
 *   - byRegistrationSource: object
 */
router.get(
  '/metrics/users',
  authenticate,
  requireAnalyticsAccess,
  validateRequest(metricsValidation.userMetrics),
  analyticsController.getUserMetrics
);

/**
 * GET /api/v1/analytics/metrics/drivers
 * Get driver metrics
 *
 * Query Parameters:
 *   - startDate: string (optional) - Start date (ISO 8601)
 *   - endDate: string (optional) - End date (ISO 8601)
 *   - granularity: string (optional) - 'hour' | 'day' | 'week' | 'month'
 *   - status: string (optional) - 'all' | 'active' | 'inactive' | 'suspended'
 *   - city: string (optional) - Filter by city
 *
 * Response:
 *   - totalDrivers: number
 *   - activeDrivers: number
 *   - onlineDrivers: number
 *   - averageRating: number
 *   - averageAcceptanceRate: number (percentage)
 *   - totalEarnings: number
 *   - averageEarningsPerDriver: number
 *   - timeSeries: array of { date, value }
 *   - byStatus: object
 */
router.get(
  '/metrics/drivers',
  authenticate,
  requireAnalyticsAccess,
  validateRequest(metricsValidation.driverMetrics),
  analyticsController.getDriverMetrics
);

/**
 * GET /api/v1/analytics/metrics/revenue
 * Get revenue metrics
 *
 * Query Parameters:
 *   - startDate: string (optional) - Start date (ISO 8601)
 *   - endDate: string (optional) - End date (ISO 8601)
 *   - granularity: string (optional) - 'hour' | 'day' | 'week' | 'month'
 *   - paymentMethod: string (optional) - Filter by payment method
 *   - vehicleType: string (optional) - Filter by vehicle type
 *   - city: string (optional) - Filter by city
 *
 * Response:
 *   - totalRevenue: number
 *   - totalFares: number
 *   - totalTips: number
 *   - totalRefunds: number
 *   - netRevenue: number
 *   - averageFare: number
 *   - revenuePerRide: number
 *   - timeSeries: array of { date, value }
 *   - byPaymentMethod: object
 *   - byVehicleType: object
 */
router.get(
  '/metrics/revenue',
  authenticate,
  requireAnalyticsAccess,
  validateRequest(metricsValidation.revenueMetrics),
  analyticsController.getRevenueMetrics
);

// ===========================================
// AGGREGATIONS ROUTES
// ===========================================

/**
 * GET /api/v1/analytics/aggregations/daily
 * Get daily aggregations
 *
 * Query Parameters:
 *   - startDate: string (optional) - Start date (ISO 8601)
 *   - endDate: string (optional) - End date (ISO 8601)
 *   - metrics: string (optional) - Comma-separated metric names
 *   - dimensions: string (optional) - Comma-separated dimension names
 *
 * Response:
 *   - aggregations: array of DailyAggregation
 *   - period: { startDate, endDate }
 *   - granularity: 'daily'
 */
router.get(
  '/aggregations/daily',
  authenticate,
  requireAnalyticsAccess,
  validateRequest(aggregationValidation.dailyAggregation),
  analyticsController.getDailyAggregations
);

/**
 * GET /api/v1/analytics/aggregations/weekly
 * Get weekly aggregations
 *
 * Query Parameters:
 *   - startDate: string (optional) - Start date (ISO 8601)
 *   - endDate: string (optional) - End date (ISO 8601)
 *   - metrics: string (optional) - Comma-separated metric names
 *   - dimensions: string (optional) - Comma-separated dimension names
 *   - weeks: number (optional) - Number of weeks to include (1-52)
 *
 * Response:
 *   - aggregations: array of WeeklyAggregation
 *   - period: { startDate, endDate }
 *   - granularity: 'weekly'
 */
router.get(
  '/aggregations/weekly',
  authenticate,
  requireAnalyticsAccess,
  validateRequest(aggregationValidation.weeklyAggregation),
  analyticsController.getWeeklyAggregations
);

/**
 * GET /api/v1/analytics/aggregations/monthly
 * Get monthly aggregations
 *
 * Query Parameters:
 *   - startDate: string (optional) - Start date (ISO 8601)
 *   - endDate: string (optional) - End date (ISO 8601)
 *   - metrics: string (optional) - Comma-separated metric names
 *   - dimensions: string (optional) - Comma-separated dimension names
 *   - months: number (optional) - Number of months to include (1-24)
 *
 * Response:
 *   - aggregations: array of MonthlyAggregation
 *   - period: { startDate, endDate }
 *   - granularity: 'monthly'
 */
router.get(
  '/aggregations/monthly',
  authenticate,
  requireAnalyticsAccess,
  validateRequest(aggregationValidation.monthlyAggregation),
  analyticsController.getMonthlyAggregations
);

// ===========================================
// DASHBOARD ROUTES
// ===========================================

/**
 * GET /api/v1/analytics/dashboards/overview
 * Get overview dashboard data
 *
 * Query Parameters:
 *   - startDate: string (optional) - Start date (ISO 8601)
 *   - endDate: string (optional) - End date (ISO 8601)
 *   - compareWithPrevious: boolean (optional) - Include comparison with previous period
 *
 * Response:
 *   - period: { startDate, endDate }
 *   - summary: { totalRides, totalRevenue, activeUsers, activeDrivers, completionRate, averageRating }
 *   - trends: { ridesChange, revenueChange, usersChange, driversChange }
 *   - charts: { ridesTimeSeries, revenueTimeSeries, ridesByVehicleType, peakHours }
 *   - recentActivity: array of activity items
 */
router.get(
  '/dashboards/overview',
  authenticate,
  requireAnalyticsAccess,
  validateRequest(dashboardValidation.overviewDashboard),
  analyticsController.getOverviewDashboard
);

/**
 * GET /api/v1/analytics/dashboards/operations
 * Get operations dashboard data
 *
 * Query Parameters:
 *   - startDate: string (optional) - Start date (ISO 8601)
 *   - endDate: string (optional) - End date (ISO 8601)
 *   - region: string (optional) - Filter by region
 *   - includeAlerts: boolean (optional) - Include operational alerts
 *
 * Response:
 *   - period: { startDate, endDate }
 *   - liveMetrics: { activeRides, onlineDrivers, waitingRiders, averageWaitTime, surgeAreas }
 *   - performance: { completionRate, averageMatchTime, averagePickupTime, cancelRateByReason }
 *   - driverDistribution: array of distribution areas
 *   - alerts: array of operational alerts
 */
router.get(
  '/dashboards/operations',
  authenticate,
  requireAnalyticsAccess,
  validateRequest(dashboardValidation.operationsDashboard),
  analyticsController.getOperationsDashboard
);

/**
 * GET /api/v1/analytics/dashboards/finance
 * Get finance dashboard data
 *
 * Query Parameters:
 *   - startDate: string (optional) - Start date (ISO 8601)
 *   - endDate: string (optional) - End date (ISO 8601)
 *   - currency: string (optional) - Currency code (3 letters, e.g., 'NGN')
 *   - breakdown: string (optional) - Comma-separated breakdown types
 *
 * Response:
 *   - period: { startDate, endDate }
 *   - revenue: { total, grossRevenue, netRevenue, platformFees, driverPayouts, refunds }
 *   - breakdown: { byPaymentMethod, byVehicleType, byCity }
 *   - trends: { revenueTimeSeries, averageFareTimeSeries, transactionVolumeTimeSeries }
 *   - topPerformers: { drivers, cities }
 */
router.get(
  '/dashboards/finance',
  authenticate,
  requireAnalyticsAccess,
  validateRequest(dashboardValidation.financeDashboard),
  analyticsController.getFinanceDashboard
);

// ===========================================
// REPORTS ROUTES
// ===========================================

/**
 * POST /api/v1/analytics/reports/generate
 * Generate a custom report
 *
 * Body:
 *   - reportType: string (required) - Type of report
 *     Options: 'rides_summary', 'revenue_report', 'driver_performance',
 *              'user_analytics', 'financial_statement', 'operational_report', 'custom'
 *   - startDate: string (required) - Report start date (ISO 8601)
 *   - endDate: string (required) - Report end date (ISO 8601)
 *   - filters: object (optional) - Additional filters
 *   - format: string (optional) - Output format ('json', 'csv', 'pdf', 'xlsx')
 *   - scheduledEmail: string (optional) - Email to send report when complete
 *   - options: object (optional) - Report options
 *     - includeCharts: boolean
 *     - groupBy: array of strings
 *     - sortBy: string
 *     - sortOrder: 'asc' | 'desc'
 *     - columns: array of strings
 *
 * Response:
 *   - reportId: string
 *   - status: 'pending'
 *   - reportType: string
 *   - format: string
 *   - period: { startDate, endDate }
 *   - estimatedCompletion: string
 *   - downloadUrl: null (will be populated when complete)
 */
router.post(
  '/reports/generate',
  authenticate,
  requireAnalyticsAccess,
  rateLimit(10, 60000), // 10 reports per minute
  validateRequest(reportValidation.generateReport),
  analyticsController.generateReport
);

/**
 * GET /api/v1/analytics/reports/:id
 * Get a generated report by ID
 *
 * Parameters:
 *   - id: string (required) - Report UUID
 *
 * Response:
 *   - report: Report object with status, downloadUrl, data, etc.
 */
router.get(
  '/reports/:id',
  authenticate,
  requireAnalyticsAccess,
  validateRequest(reportValidation.getReport),
  analyticsController.getReport
);

/**
 * GET /api/v1/analytics/reports
 * List reports with filters
 *
 * Query Parameters:
 *   - page: number (optional, default: 1) - Page number
 *   - limit: number (optional, default: 20) - Items per page (max: 100)
 *   - status: string (optional) - Filter by status ('pending', 'processing', 'completed', 'failed')
 *   - reportType: string (optional) - Filter by report type
 *   - startDate: string (optional) - Filter by creation date start
 *   - endDate: string (optional) - Filter by creation date end
 *
 * Response:
 *   - reports: array of Report objects
 *   - meta: { page, limit, total, totalPages }
 */
router.get(
  '/reports',
  authenticate,
  requireAnalyticsAccess,
  validateRequest(reportValidation.listReports),
  analyticsController.listReports
);

// ===========================================
// EXPORT ROUTER
// ===========================================
export { router as analyticsRoutes };
export default router;
