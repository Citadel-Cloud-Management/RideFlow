import { z } from 'zod';

// ===========================================
// SHARED SCHEMAS
// ===========================================
const dateSchema = z.string().datetime().transform((val) => new Date(val));
const optionalDateSchema = z.string().datetime().optional().transform((val) => val ? new Date(val) : undefined);

const granularitySchema = z.enum(['hour', 'day', 'week', 'month']);
const reportFormatSchema = z.enum(['json', 'csv', 'pdf', 'xlsx']);
const reportTypeSchema = z.enum([
  'rides_summary',
  'revenue_report',
  'driver_performance',
  'user_analytics',
  'financial_statement',
  'operational_report',
  'custom',
]);

// Pagination schemas
const paginationQuerySchema = z.object({
  page: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().min(1)).optional().default('1'),
  limit: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().min(1).max(1000)).optional().default('100'),
  offset: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().min(0)).optional(),
});

// Date range query schema
const dateRangeQuerySchema = z.object({
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
});

// ID param schema
const idParamSchema = z.object({
  id: z.string().uuid('Invalid ID format'),
});

// ===========================================
// EVENT VALIDATION SCHEMAS
// ===========================================
export const eventValidation = {
  /**
   * Track new event
   */
  trackEvent: z.object({
    body: z.object({
      eventType: z.string()
        .min(1, 'Event type is required')
        .max(100, 'Event type must be less than 100 characters')
        .regex(/^[a-zA-Z][a-zA-Z0-9_\-\.]*$/, 'Event type must start with a letter and contain only alphanumeric characters, underscores, hyphens, and dots'),
      eventSource: z.string()
        .min(1, 'Event source is required')
        .max(100, 'Event source must be less than 100 characters')
        .regex(/^[a-zA-Z][a-zA-Z0-9_\-\.]*$/, 'Event source must start with a letter and contain only alphanumeric characters, underscores, hyphens, and dots'),
      userId: z.string().max(100).optional(),
      driverId: z.string().max(100).optional(),
      rideId: z.string().max(100).optional(),
      properties: z.record(z.any()).optional()
        .refine(
          (props) => !props || JSON.stringify(props).length <= 10240,
          'Properties must be less than 10KB'
        ),
      timestamp: z.string().datetime().optional(),
    }),
  }),

  /**
   * Query events
   */
  queryEvents: z.object({
    query: z.object({
      eventType: z.string().max(100).optional(),
      eventSource: z.string().max(100).optional(),
      userId: z.string().max(100).optional(),
      driverId: z.string().max(100).optional(),
      rideId: z.string().max(100).optional(),
      startDate: z.string().datetime().optional(),
      endDate: z.string().datetime().optional(),
      limit: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().min(1).max(1000)).optional(),
      offset: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().min(0)).optional(),
    }),
  }),

  /**
   * Get single event
   */
  getEvent: z.object({
    params: idParamSchema,
  }),
};

// ===========================================
// METRICS VALIDATION SCHEMAS
// ===========================================
export const metricsValidation = {
  /**
   * Get ride metrics
   */
  rideMetrics: z.object({
    query: z.object({
      startDate: z.string().datetime().optional(),
      endDate: z.string().datetime().optional(),
      granularity: granularitySchema.optional(),
      vehicleType: z.string().optional(),
      city: z.string().optional(),
    }),
  }),

  /**
   * Get user metrics
   */
  userMetrics: z.object({
    query: z.object({
      startDate: z.string().datetime().optional(),
      endDate: z.string().datetime().optional(),
      granularity: granularitySchema.optional(),
      userType: z.enum(['all', 'riders', 'drivers']).optional(),
    }),
  }),

  /**
   * Get driver metrics
   */
  driverMetrics: z.object({
    query: z.object({
      startDate: z.string().datetime().optional(),
      endDate: z.string().datetime().optional(),
      granularity: granularitySchema.optional(),
      status: z.enum(['all', 'active', 'inactive', 'suspended']).optional(),
      city: z.string().optional(),
    }),
  }),

  /**
   * Get revenue metrics
   */
  revenueMetrics: z.object({
    query: z.object({
      startDate: z.string().datetime().optional(),
      endDate: z.string().datetime().optional(),
      granularity: granularitySchema.optional(),
      paymentMethod: z.string().optional(),
      vehicleType: z.string().optional(),
      city: z.string().optional(),
    }),
  }),
};

// ===========================================
// AGGREGATION VALIDATION SCHEMAS
// ===========================================
export const aggregationValidation = {
  /**
   * Get daily aggregations
   */
  dailyAggregation: z.object({
    query: z.object({
      startDate: z.string().datetime().optional(),
      endDate: z.string().datetime().optional(),
      metrics: z.string().optional(), // comma-separated metrics
      dimensions: z.string().optional(), // comma-separated dimensions
    }),
  }),

  /**
   * Get weekly aggregations
   */
  weeklyAggregation: z.object({
    query: z.object({
      startDate: z.string().datetime().optional(),
      endDate: z.string().datetime().optional(),
      metrics: z.string().optional(),
      dimensions: z.string().optional(),
      weeks: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().min(1).max(52)).optional(),
    }),
  }),

  /**
   * Get monthly aggregations
   */
  monthlyAggregation: z.object({
    query: z.object({
      startDate: z.string().datetime().optional(),
      endDate: z.string().datetime().optional(),
      metrics: z.string().optional(),
      dimensions: z.string().optional(),
      months: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().min(1).max(24)).optional(),
    }),
  }),
};

// ===========================================
// DASHBOARD VALIDATION SCHEMAS
// ===========================================
export const dashboardValidation = {
  /**
   * Get overview dashboard
   */
  overviewDashboard: z.object({
    query: z.object({
      startDate: z.string().datetime().optional(),
      endDate: z.string().datetime().optional(),
      compareWithPrevious: z.string().transform((val) => val === 'true').optional(),
    }),
  }),

  /**
   * Get operations dashboard
   */
  operationsDashboard: z.object({
    query: z.object({
      startDate: z.string().datetime().optional(),
      endDate: z.string().datetime().optional(),
      region: z.string().optional(),
      includeAlerts: z.string().transform((val) => val === 'true').optional(),
    }),
  }),

  /**
   * Get finance dashboard
   */
  financeDashboard: z.object({
    query: z.object({
      startDate: z.string().datetime().optional(),
      endDate: z.string().datetime().optional(),
      currency: z.string().length(3).optional(),
      breakdown: z.string().optional(), // comma-separated breakdown types
    }),
  }),
};

// ===========================================
// REPORT VALIDATION SCHEMAS
// ===========================================
export const reportValidation = {
  /**
   * Generate report
   */
  generateReport: z.object({
    body: z.object({
      reportType: reportTypeSchema,
      startDate: z.string().datetime(),
      endDate: z.string().datetime(),
      filters: z.record(z.any()).optional(),
      format: reportFormatSchema.optional().default('json'),
      scheduledEmail: z.string().email().optional(),
      options: z.object({
        includeCharts: z.boolean().optional(),
        groupBy: z.array(z.string()).optional(),
        sortBy: z.string().optional(),
        sortOrder: z.enum(['asc', 'desc']).optional(),
        columns: z.array(z.string()).optional(),
      }).optional(),
    }).refine(
      (data) => new Date(data.startDate) <= new Date(data.endDate),
      'Start date must be before or equal to end date'
    ).refine(
      (data) => {
        const start = new Date(data.startDate);
        const end = new Date(data.endDate);
        const diffDays = (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24);
        return diffDays <= 365;
      },
      'Date range cannot exceed 365 days'
    ),
  }),

  /**
   * Get report by ID
   */
  getReport: z.object({
    params: idParamSchema,
  }),

  /**
   * List reports
   */
  listReports: z.object({
    query: z.object({
      page: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().min(1)).optional(),
      limit: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().min(1).max(100)).optional(),
      status: z.enum(['pending', 'processing', 'completed', 'failed']).optional(),
      reportType: reportTypeSchema.optional(),
      startDate: z.string().datetime().optional(),
      endDate: z.string().datetime().optional(),
    }),
  }),
};

// ===========================================
// EXPORT ALL VALIDATION SCHEMAS
// ===========================================
export const analyticsValidation = {
  event: eventValidation,
  metrics: metricsValidation,
  aggregation: aggregationValidation,
  dashboard: dashboardValidation,
  report: reportValidation,
};

export default analyticsValidation;
