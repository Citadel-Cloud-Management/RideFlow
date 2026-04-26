import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { Client as OpenSearchClient } from '@opensearch-project/opensearch';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { asyncHandler, NotFoundError, ValidationError } from '../middleware/errorHandler';
import { logger } from '../utils/logger';

const router = Router();

// AWS S3 Client
const s3Client = new S3Client({
  region: process.env.AWS_REGION || 'us-east-1',
});

// OpenSearch Client
const opensearchClient = new OpenSearchClient({
  node: process.env.OPENSEARCH_ENDPOINT || 'http://localhost:9200',
});

const REPORTS_INDEX = 'analytics-reports';
const SCHEDULES_INDEX = 'analytics-report-schedules';
const S3_BUCKET = process.env.REPORTS_S3_BUCKET || 'rideflow-analytics-reports';

// Validation Schemas
const reportQuerySchema = z.object({
  index: z.string(),
  query: z.record(z.unknown()).optional(),
  aggregations: z.record(z.unknown()).optional(),
  fields: z.array(z.string()).optional(),
  sort: z.array(z.record(z.string())).optional(),
  size: z.number().min(0).max(10000).default(1000),
});

const reportConfigSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  type: z.enum(['traffic', 'conversion', 'attribution', 'engagement', 'funnel', 'cohort', 'custom']),
  format: z.enum(['json', 'csv', 'pdf', 'excel']).default('json'),
  query: reportQuerySchema,
  filters: z.array(z.object({
    field: z.string(),
    operator: z.enum(['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in', 'contains', 'between']),
    value: z.unknown(),
  })).optional(),
  timeRange: z.object({
    field: z.string().default('timestamp'),
    start: z.string().datetime(),
    end: z.string().datetime(),
  }).optional(),
  groupBy: z.array(z.string()).optional(),
  metrics: z.array(z.object({
    field: z.string(),
    aggregation: z.enum(['sum', 'avg', 'min', 'max', 'count', 'cardinality']),
    alias: z.string().optional(),
  })).optional(),
  includeRawData: z.boolean().default(false),
});

const scheduleSchema = z.object({
  reportConfig: reportConfigSchema,
  schedule: z.object({
    frequency: z.enum(['hourly', 'daily', 'weekly', 'monthly']),
    dayOfWeek: z.number().min(0).max(6).optional(), // For weekly
    dayOfMonth: z.number().min(1).max(31).optional(), // For monthly
    hour: z.number().min(0).max(23).default(9),
    minute: z.number().min(0).max(59).default(0),
    timezone: z.string().default('UTC'),
  }),
  recipients: z.array(z.object({
    email: z.string().email(),
    format: z.enum(['json', 'csv', 'pdf', 'excel']).optional(),
  })).optional(),
  webhookUrl: z.string().url().optional(),
  enabled: z.boolean().default(true),
});

const queryReportsSchema = z.object({
  type: z.string().optional(),
  status: z.enum(['pending', 'running', 'completed', 'failed']).optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  limit: z.coerce.number().min(1).max(100).default(20),
  offset: z.coerce.number().min(0).default(0),
});

// Helper Functions
function buildOpenSearchQuery(config: z.infer<typeof reportConfigSchema>): any {
  const must: any[] = [];
  const aggs: any = {};

  // Apply filters
  if (config.filters) {
    for (const filter of config.filters) {
      switch (filter.operator) {
        case 'eq':
          must.push({ term: { [filter.field]: filter.value } });
          break;
        case 'neq':
          must.push({ bool: { must_not: { term: { [filter.field]: filter.value } } } });
          break;
        case 'gt':
          must.push({ range: { [filter.field]: { gt: filter.value } } });
          break;
        case 'gte':
          must.push({ range: { [filter.field]: { gte: filter.value } } });
          break;
        case 'lt':
          must.push({ range: { [filter.field]: { lt: filter.value } } });
          break;
        case 'lte':
          must.push({ range: { [filter.field]: { lte: filter.value } } });
          break;
        case 'in':
          must.push({ terms: { [filter.field]: filter.value } });
          break;
        case 'contains':
          must.push({ wildcard: { [filter.field]: `*${filter.value}*` } });
          break;
        case 'between':
          const [min, max] = filter.value as [any, any];
          must.push({ range: { [filter.field]: { gte: min, lte: max } } });
          break;
      }
    }
  }

  // Apply time range
  if (config.timeRange) {
    must.push({
      range: {
        [config.timeRange.field]: {
          gte: config.timeRange.start,
          lte: config.timeRange.end,
        },
      },
    });
  }

  // Build aggregations for groupBy
  if (config.groupBy && config.groupBy.length > 0) {
    let currentAgg = aggs;
    for (const field of config.groupBy) {
      currentAgg[`by_${field}`] = {
        terms: { field, size: 1000 },
        aggs: {},
      };
      currentAgg = currentAgg[`by_${field}`].aggs;
    }

    // Add metrics to the deepest aggregation
    if (config.metrics) {
      for (const metric of config.metrics) {
        const aggName = metric.alias || `${metric.aggregation}_${metric.field}`;
        currentAgg[aggName] = { [metric.aggregation]: { field: metric.field } };
      }
    }
  } else if (config.metrics) {
    // No groupBy, just aggregate metrics
    for (const metric of config.metrics) {
      const aggName = metric.alias || `${metric.aggregation}_${metric.field}`;
      aggs[aggName] = { [metric.aggregation]: { field: metric.field } };
    }
  }

  return {
    query: {
      bool: {
        must: must.length > 0 ? must : [{ match_all: {} }],
      },
    },
    aggs: Object.keys(aggs).length > 0 ? aggs : undefined,
    size: config.includeRawData ? config.query.size : 0,
    _source: config.query.fields,
    sort: config.query.sort,
  };
}

async function generateReport(config: z.infer<typeof reportConfigSchema>): Promise<any> {
  const query = buildOpenSearchQuery(config);

  const response = await opensearchClient.search({
    index: config.query.index,
    body: query,
  });

  const result: any = {
    total: response.body.hits.total.value,
    aggregations: response.body.aggregations || {},
  };

  if (config.includeRawData) {
    result.data = response.body.hits.hits.map((hit: any) => hit._source);
  }

  return result;
}

function formatReportData(data: any, format: string): Buffer {
  switch (format) {
    case 'csv':
      return formatToCsv(data);
    case 'json':
    default:
      return Buffer.from(JSON.stringify(data, null, 2));
  }
}

function formatToCsv(data: any): Buffer {
  if (!data.data || data.data.length === 0) {
    return Buffer.from('No data');
  }

  const headers = Object.keys(data.data[0]);
  const rows = data.data.map((row: any) =>
    headers.map((h) => JSON.stringify(row[h] ?? '')).join(',')
  );

  return Buffer.from([headers.join(','), ...rows].join('\n'));
}

async function uploadToS3(reportId: string, data: Buffer, format: string): Promise<string> {
  const key = `reports/${reportId}.${format}`;

  await s3Client.send(
    new PutObjectCommand({
      Bucket: S3_BUCKET,
      Key: key,
      Body: data,
      ContentType: format === 'json' ? 'application/json' : 'text/csv',
    })
  );

  return key;
}

// Routes

/**
 * POST /api/v1/analytics/reports
 * Generate a report on-demand
 */
router.post(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const validated = reportConfigSchema.parse(req.body);
    const userId = req.headers['x-user-id'] as string || 'anonymous';

    const reportId = uuidv4();

    // Create report record
    const report = {
      id: reportId,
      ...validated,
      status: 'pending' as const,
      createdBy: userId,
      createdAt: new Date().toISOString(),
    };

    await opensearchClient.index({
      index: REPORTS_INDEX,
      id: reportId,
      body: report,
      refresh: true,
    });

    // Generate report asynchronously
    (async () => {
      try {
        await opensearchClient.update({
          index: REPORTS_INDEX,
          id: reportId,
          body: { doc: { status: 'running', startedAt: new Date().toISOString() } },
        });

        const result = await generateReport(validated);
        const formattedData = formatReportData(result, validated.format);
        const s3Key = await uploadToS3(reportId, formattedData, validated.format);

        await opensearchClient.update({
          index: REPORTS_INDEX,
          id: reportId,
          body: {
            doc: {
              status: 'completed',
              completedAt: new Date().toISOString(),
              s3Key,
              recordCount: result.total,
              fileSizeBytes: formattedData.length,
            },
          },
        });

        logger.info('Report generated', { reportId, recordCount: result.total });
      } catch (error: any) {
        logger.error('Report generation failed', { reportId, error: error.message });
        await opensearchClient.update({
          index: REPORTS_INDEX,
          id: reportId,
          body: {
            doc: {
              status: 'failed',
              failedAt: new Date().toISOString(),
              error: error.message,
            },
          },
        });
      }
    })();

    res.status(202).json({
      success: true,
      data: {
        reportId,
        status: 'pending',
        message: 'Report generation started',
      },
    });
  })
);

/**
 * GET /api/v1/analytics/reports
 * List reports
 */
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const params = queryReportsSchema.parse(req.query);
    const userId = req.headers['x-user-id'] as string;

    const must: any[] = [];

    if (userId) {
      must.push({ term: { createdBy: userId } });
    }

    if (params.type) {
      must.push({ term: { type: params.type } });
    }

    if (params.status) {
      must.push({ term: { status: params.status } });
    }

    if (params.startDate || params.endDate) {
      const range: any = { createdAt: {} };
      if (params.startDate) range.createdAt.gte = params.startDate;
      if (params.endDate) range.createdAt.lte = params.endDate;
      must.push({ range });
    }

    const response = await opensearchClient.search({
      index: REPORTS_INDEX,
      body: {
        query: {
          bool: {
            must: must.length > 0 ? must : [{ match_all: {} }],
          },
        },
        sort: [{ createdAt: { order: 'desc' } }],
        from: params.offset,
        size: params.limit,
      },
    });

    const reports = response.body.hits.hits.map((hit: any) => ({
      id: hit._id,
      ...hit._source,
    }));

    res.json({
      success: true,
      data: {
        reports,
        total: response.body.hits.total.value,
        limit: params.limit,
        offset: params.offset,
      },
    });
  })
);

/**
 * GET /api/v1/analytics/reports/:reportId
 * Get report status and details
 */
router.get(
  '/:reportId',
  asyncHandler(async (req: Request, res: Response) => {
    const { reportId } = req.params;

    try {
      const response = await opensearchClient.get({
        index: REPORTS_INDEX,
        id: reportId,
      });

      const report = {
        id: response.body._id,
        ...response.body._source,
      };

      res.json({
        success: true,
        data: report,
      });
    } catch (error: any) {
      if (error.meta?.statusCode === 404) {
        throw new NotFoundError('Report');
      }
      throw error;
    }
  })
);

/**
 * GET /api/v1/analytics/reports/:reportId/download
 * Get download URL for a completed report
 */
router.get(
  '/:reportId/download',
  asyncHandler(async (req: Request, res: Response) => {
    const { reportId } = req.params;

    let report;
    try {
      const response = await opensearchClient.get({
        index: REPORTS_INDEX,
        id: reportId,
      });
      report = response.body._source;
    } catch (error: any) {
      if (error.meta?.statusCode === 404) {
        throw new NotFoundError('Report');
      }
      throw error;
    }

    if (report.status !== 'completed') {
      throw new ValidationError(`Report is not ready. Current status: ${report.status}`);
    }

    if (!report.s3Key) {
      throw new ValidationError('Report file not found');
    }

    const command = new GetObjectCommand({
      Bucket: S3_BUCKET,
      Key: report.s3Key,
    });

    const downloadUrl = await getSignedUrl(s3Client, command, { expiresIn: 3600 });

    res.json({
      success: true,
      data: {
        reportId,
        downloadUrl,
        expiresIn: 3600,
        format: report.format,
        fileName: `${report.name.replace(/\s+/g, '_')}_${reportId}.${report.format}`,
      },
    });
  })
);

/**
 * DELETE /api/v1/analytics/reports/:reportId
 * Delete a report
 */
router.delete(
  '/:reportId',
  asyncHandler(async (req: Request, res: Response) => {
    const { reportId } = req.params;

    try {
      await opensearchClient.delete({
        index: REPORTS_INDEX,
        id: reportId,
        refresh: true,
      });
    } catch (error: any) {
      if (error.meta?.statusCode === 404) {
        throw new NotFoundError('Report');
      }
      throw error;
    }

    logger.info('Report deleted', { reportId });

    res.json({
      success: true,
      data: {
        message: 'Report deleted successfully',
      },
    });
  })
);

/**
 * POST /api/v1/analytics/reports/schedules
 * Create a scheduled report
 */
router.post(
  '/schedules',
  asyncHandler(async (req: Request, res: Response) => {
    const validated = scheduleSchema.parse(req.body);
    const userId = req.headers['x-user-id'] as string || 'anonymous';

    const scheduleId = uuidv4();

    const schedule = {
      id: scheduleId,
      ...validated,
      createdBy: userId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      lastRunAt: null,
      nextRunAt: calculateNextRun(validated.schedule),
      runCount: 0,
    };

    await opensearchClient.index({
      index: SCHEDULES_INDEX,
      id: scheduleId,
      body: schedule,
      refresh: true,
    });

    logger.info('Report schedule created', { scheduleId, frequency: validated.schedule.frequency });

    res.status(201).json({
      success: true,
      data: schedule,
    });
  })
);

/**
 * GET /api/v1/analytics/reports/schedules
 * List scheduled reports
 */
router.get(
  '/schedules',
  asyncHandler(async (req: Request, res: Response) => {
    const userId = req.headers['x-user-id'] as string;

    const must: any[] = [];
    if (userId) {
      must.push({ term: { createdBy: userId } });
    }

    const response = await opensearchClient.search({
      index: SCHEDULES_INDEX,
      body: {
        query: {
          bool: {
            must: must.length > 0 ? must : [{ match_all: {} }],
          },
        },
        sort: [{ createdAt: { order: 'desc' } }],
        size: 100,
      },
    });

    const schedules = response.body.hits.hits.map((hit: any) => ({
      id: hit._id,
      ...hit._source,
    }));

    res.json({
      success: true,
      data: {
        schedules,
        total: response.body.hits.total.value,
      },
    });
  })
);

/**
 * PUT /api/v1/analytics/reports/schedules/:scheduleId
 * Update a scheduled report
 */
router.put(
  '/schedules/:scheduleId',
  asyncHandler(async (req: Request, res: Response) => {
    const { scheduleId } = req.params;
    const validated = scheduleSchema.partial().parse(req.body);

    let existing;
    try {
      const response = await opensearchClient.get({
        index: SCHEDULES_INDEX,
        id: scheduleId,
      });
      existing = response.body._source;
    } catch (error: any) {
      if (error.meta?.statusCode === 404) {
        throw new NotFoundError('Schedule');
      }
      throw error;
    }

    const updated = {
      ...existing,
      ...validated,
      updatedAt: new Date().toISOString(),
      nextRunAt: validated.schedule
        ? calculateNextRun(validated.schedule)
        : existing.nextRunAt,
    };

    await opensearchClient.index({
      index: SCHEDULES_INDEX,
      id: scheduleId,
      body: updated,
      refresh: true,
    });

    logger.info('Report schedule updated', { scheduleId });

    res.json({
      success: true,
      data: updated,
    });
  })
);

/**
 * DELETE /api/v1/analytics/reports/schedules/:scheduleId
 * Delete a scheduled report
 */
router.delete(
  '/schedules/:scheduleId',
  asyncHandler(async (req: Request, res: Response) => {
    const { scheduleId } = req.params;

    try {
      await opensearchClient.delete({
        index: SCHEDULES_INDEX,
        id: scheduleId,
        refresh: true,
      });
    } catch (error: any) {
      if (error.meta?.statusCode === 404) {
        throw new NotFoundError('Schedule');
      }
      throw error;
    }

    logger.info('Report schedule deleted', { scheduleId });

    res.json({
      success: true,
      data: {
        message: 'Schedule deleted successfully',
      },
    });
  })
);

/**
 * POST /api/v1/analytics/reports/schedules/:scheduleId/run
 * Manually trigger a scheduled report
 */
router.post(
  '/schedules/:scheduleId/run',
  asyncHandler(async (req: Request, res: Response) => {
    const { scheduleId } = req.params;

    let schedule;
    try {
      const response = await opensearchClient.get({
        index: SCHEDULES_INDEX,
        id: scheduleId,
      });
      schedule = response.body._source;
    } catch (error: any) {
      if (error.meta?.statusCode === 404) {
        throw new NotFoundError('Schedule');
      }
      throw error;
    }

    // Create and run report
    const reportId = uuidv4();
    const report = {
      id: reportId,
      ...schedule.reportConfig,
      scheduleId,
      status: 'pending',
      createdBy: schedule.createdBy,
      createdAt: new Date().toISOString(),
    };

    await opensearchClient.index({
      index: REPORTS_INDEX,
      id: reportId,
      body: report,
      refresh: true,
    });

    // Update schedule
    await opensearchClient.update({
      index: SCHEDULES_INDEX,
      id: scheduleId,
      body: {
        doc: {
          lastRunAt: new Date().toISOString(),
          runCount: schedule.runCount + 1,
        },
      },
    });

    logger.info('Scheduled report triggered', { scheduleId, reportId });

    res.status(202).json({
      success: true,
      data: {
        reportId,
        scheduleId,
        message: 'Report generation started',
      },
    });
  })
);

// Helper function to calculate next run time
function calculateNextRun(schedule: z.infer<typeof scheduleSchema>['schedule']): string {
  const now = new Date();
  const next = new Date(now);

  next.setMinutes(schedule.minute);
  next.setHours(schedule.hour);
  next.setSeconds(0);
  next.setMilliseconds(0);

  switch (schedule.frequency) {
    case 'hourly':
      next.setMinutes(schedule.minute);
      if (next <= now) {
        next.setHours(next.getHours() + 1);
      }
      break;
    case 'daily':
      if (next <= now) {
        next.setDate(next.getDate() + 1);
      }
      break;
    case 'weekly':
      const targetDay = schedule.dayOfWeek ?? 1; // Default Monday
      const currentDay = next.getDay();
      const daysUntilTarget = (targetDay - currentDay + 7) % 7 || 7;
      next.setDate(next.getDate() + daysUntilTarget);
      if (next <= now) {
        next.setDate(next.getDate() + 7);
      }
      break;
    case 'monthly':
      const targetDayOfMonth = schedule.dayOfMonth ?? 1;
      next.setDate(targetDayOfMonth);
      if (next <= now) {
        next.setMonth(next.getMonth() + 1);
      }
      break;
  }

  return next.toISOString();
}

export default router;
