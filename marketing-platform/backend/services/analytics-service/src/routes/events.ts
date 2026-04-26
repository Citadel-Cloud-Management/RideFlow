import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { FirehoseClient, PutRecordCommand, PutRecordBatchCommand } from '@aws-sdk/client-firehose';
import { Client as OpenSearchClient } from '@opensearch-project/opensearch';
import { asyncHandler, NotFoundError } from '../middleware/errorHandler';
import { logger } from '../utils/logger';

const router = Router();

// AWS Firehose Client
const firehoseClient = new FirehoseClient({
  region: process.env.AWS_REGION || 'us-east-1',
});

// OpenSearch Client
const opensearchClient = new OpenSearchClient({
  node: process.env.OPENSEARCH_ENDPOINT || 'http://localhost:9200',
});

// Validation Schemas
const customEventSchema = z.object({
  eventName: z.string().min(1).max(100),
  properties: z.record(z.unknown()).optional(),
  userId: z.string().optional(),
  sessionId: z.string(),
  timestamp: z.string().datetime().optional(),
  source: z.enum(['web', 'mobile', 'api']).default('web'),
  context: z.object({
    page: z.string().optional(),
    referrer: z.string().optional(),
    userAgent: z.string().optional(),
    ip: z.string().optional(),
    deviceType: z.enum(['desktop', 'mobile', 'tablet']).optional(),
    browser: z.string().optional(),
    os: z.string().optional(),
    screenResolution: z.string().optional(),
    language: z.string().optional(),
  }).optional(),
});

const pageViewSchema = z.object({
  url: z.string().url(),
  title: z.string().optional(),
  referrer: z.string().optional(),
  userId: z.string().optional(),
  sessionId: z.string(),
  timestamp: z.string().datetime().optional(),
  duration: z.number().min(0).optional(),
  scrollDepth: z.number().min(0).max(100).optional(),
  context: z.object({
    userAgent: z.string().optional(),
    ip: z.string().optional(),
    deviceType: z.enum(['desktop', 'mobile', 'tablet']).optional(),
    browser: z.string().optional(),
    os: z.string().optional(),
    screenResolution: z.string().optional(),
    language: z.string().optional(),
  }).optional(),
});

const conversionSchema = z.object({
  conversionType: z.enum(['lead', 'signup', 'purchase', 'subscription', 'custom']),
  conversionId: z.string().optional(),
  value: z.number().min(0).optional(),
  currency: z.string().length(3).default('USD'),
  userId: z.string().optional(),
  sessionId: z.string(),
  timestamp: z.string().datetime().optional(),
  properties: z.record(z.unknown()).optional(),
  attribution: z.object({
    source: z.string().optional(),
    medium: z.string().optional(),
    campaign: z.string().optional(),
    content: z.string().optional(),
    term: z.string().optional(),
  }).optional(),
});

const batchEventsSchema = z.object({
  events: z.array(z.union([customEventSchema, pageViewSchema, conversionSchema])).max(500),
});

const queryEventsSchema = z.object({
  eventType: z.enum(['custom', 'pageview', 'conversion']).optional(),
  eventName: z.string().optional(),
  userId: z.string().optional(),
  sessionId: z.string().optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  limit: z.coerce.number().min(1).max(1000).default(100),
  offset: z.coerce.number().min(0).default(0),
  sortBy: z.enum(['timestamp', 'eventName']).default('timestamp'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

// Helper Functions
const FIREHOSE_STREAM_NAME = process.env.FIREHOSE_STREAM_NAME || 'analytics-events-stream';
const EVENTS_INDEX = 'analytics-events';

async function sendToFirehose(event: Record<string, unknown>): Promise<void> {
  const command = new PutRecordCommand({
    DeliveryStreamName: FIREHOSE_STREAM_NAME,
    Record: {
      Data: Buffer.from(JSON.stringify(event) + '\n'),
    },
  });

  await firehoseClient.send(command);
}

async function sendBatchToFirehose(events: Record<string, unknown>[]): Promise<void> {
  const records = events.map((event) => ({
    Data: Buffer.from(JSON.stringify(event) + '\n'),
  }));

  // Firehose batch limit is 500 records
  const batchSize = 500;
  for (let i = 0; i < records.length; i += batchSize) {
    const batch = records.slice(i, i + batchSize);
    const command = new PutRecordBatchCommand({
      DeliveryStreamName: FIREHOSE_STREAM_NAME,
      Records: batch,
    });
    await firehoseClient.send(command);
  }
}

async function indexToOpenSearch(event: Record<string, unknown>): Promise<void> {
  await opensearchClient.index({
    index: EVENTS_INDEX,
    body: event,
  });
}

async function queryOpenSearch(query: Record<string, unknown>): Promise<any> {
  const response = await opensearchClient.search({
    index: EVENTS_INDEX,
    body: query,
  });
  return response;
}

// Routes

/**
 * POST /api/v1/analytics/events/custom
 * Track custom events
 */
router.post(
  '/custom',
  asyncHandler(async (req: Request, res: Response) => {
    const validated = customEventSchema.parse(req.body);

    const event = {
      id: uuidv4(),
      type: 'custom',
      ...validated,
      timestamp: validated.timestamp || new Date().toISOString(),
      receivedAt: new Date().toISOString(),
    };

    // Send to Firehose for streaming ingestion
    await sendToFirehose(event);

    // Also index to OpenSearch for real-time querying
    await indexToOpenSearch(event);

    logger.info('Custom event tracked', { eventId: event.id, eventName: event.eventName });

    res.status(201).json({
      success: true,
      data: {
        eventId: event.id,
        message: 'Event tracked successfully',
      },
    });
  })
);

/**
 * POST /api/v1/analytics/events/pageview
 * Track page views
 */
router.post(
  '/pageview',
  asyncHandler(async (req: Request, res: Response) => {
    const validated = pageViewSchema.parse(req.body);

    const event = {
      id: uuidv4(),
      type: 'pageview',
      ...validated,
      timestamp: validated.timestamp || new Date().toISOString(),
      receivedAt: new Date().toISOString(),
    };

    await sendToFirehose(event);
    await indexToOpenSearch(event);

    logger.info('Page view tracked', { eventId: event.id, url: event.url });

    res.status(201).json({
      success: true,
      data: {
        eventId: event.id,
        message: 'Page view tracked successfully',
      },
    });
  })
);

/**
 * POST /api/v1/analytics/events/conversion
 * Track conversions
 */
router.post(
  '/conversion',
  asyncHandler(async (req: Request, res: Response) => {
    const validated = conversionSchema.parse(req.body);

    const event = {
      id: uuidv4(),
      type: 'conversion',
      conversionId: validated.conversionId || uuidv4(),
      ...validated,
      timestamp: validated.timestamp || new Date().toISOString(),
      receivedAt: new Date().toISOString(),
    };

    await sendToFirehose(event);
    await indexToOpenSearch(event);

    logger.info('Conversion tracked', {
      eventId: event.id,
      conversionType: event.conversionType,
      value: event.value,
    });

    res.status(201).json({
      success: true,
      data: {
        eventId: event.id,
        conversionId: event.conversionId,
        message: 'Conversion tracked successfully',
      },
    });
  })
);

/**
 * POST /api/v1/analytics/events/batch
 * Track multiple events in batch
 */
router.post(
  '/batch',
  asyncHandler(async (req: Request, res: Response) => {
    const validated = batchEventsSchema.parse(req.body);

    const processedEvents = validated.events.map((event) => ({
      id: uuidv4(),
      ...event,
      timestamp: (event as any).timestamp || new Date().toISOString(),
      receivedAt: new Date().toISOString(),
    }));

    await sendBatchToFirehose(processedEvents);

    // Index to OpenSearch in parallel
    await Promise.all(processedEvents.map((event) => indexToOpenSearch(event)));

    logger.info('Batch events tracked', { count: processedEvents.length });

    res.status(201).json({
      success: true,
      data: {
        count: processedEvents.length,
        eventIds: processedEvents.map((e) => e.id),
        message: 'Batch events tracked successfully',
      },
    });
  })
);

/**
 * GET /api/v1/analytics/events
 * Query events
 */
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const params = queryEventsSchema.parse(req.query);

    const must: any[] = [];

    if (params.eventType) {
      must.push({ term: { type: params.eventType } });
    }

    if (params.eventName) {
      must.push({ term: { eventName: params.eventName } });
    }

    if (params.userId) {
      must.push({ term: { userId: params.userId } });
    }

    if (params.sessionId) {
      must.push({ term: { sessionId: params.sessionId } });
    }

    if (params.startDate || params.endDate) {
      const range: any = { timestamp: {} };
      if (params.startDate) range.timestamp.gte = params.startDate;
      if (params.endDate) range.timestamp.lte = params.endDate;
      must.push({ range });
    }

    const query = {
      query: {
        bool: {
          must: must.length > 0 ? must : [{ match_all: {} }],
        },
      },
      sort: [{ [params.sortBy]: { order: params.sortOrder } }],
      from: params.offset,
      size: params.limit,
    };

    const response = await queryOpenSearch(query);

    const hits = response.body.hits;
    const events = hits.hits.map((hit: any) => ({
      id: hit._id,
      ...hit._source,
    }));

    res.json({
      success: true,
      data: {
        events,
        total: hits.total.value,
        limit: params.limit,
        offset: params.offset,
      },
    });
  })
);

/**
 * GET /api/v1/analytics/events/:eventId
 * Get single event by ID
 */
router.get(
  '/:eventId',
  asyncHandler(async (req: Request, res: Response) => {
    const { eventId } = req.params;

    const query = {
      query: {
        term: { id: eventId },
      },
    };

    const response = await queryOpenSearch(query);

    if (response.body.hits.total.value === 0) {
      throw new NotFoundError('Event');
    }

    const event = response.body.hits.hits[0]._source;

    res.json({
      success: true,
      data: event,
    });
  })
);

/**
 * GET /api/v1/analytics/events/aggregate
 * Aggregate events for analytics
 */
router.post(
  '/aggregate',
  asyncHandler(async (req: Request, res: Response) => {
    const aggregationSchema = z.object({
      groupBy: z.enum(['eventName', 'type', 'source', 'userId', 'hour', 'day', 'week', 'month']),
      metric: z.enum(['count', 'uniqueUsers', 'totalValue', 'avgValue']).default('count'),
      startDate: z.string().datetime().optional(),
      endDate: z.string().datetime().optional(),
      filters: z.record(z.string()).optional(),
    });

    const params = aggregationSchema.parse(req.body);

    const must: any[] = [];

    if (params.startDate || params.endDate) {
      const range: any = { timestamp: {} };
      if (params.startDate) range.timestamp.gte = params.startDate;
      if (params.endDate) range.timestamp.lte = params.endDate;
      must.push({ range });
    }

    if (params.filters) {
      for (const [key, value] of Object.entries(params.filters)) {
        must.push({ term: { [key]: value } });
      }
    }

    let aggregation: any;

    if (['hour', 'day', 'week', 'month'].includes(params.groupBy)) {
      const intervalMap: Record<string, string> = {
        hour: '1h',
        day: '1d',
        week: '1w',
        month: '1M',
      };
      aggregation = {
        date_histogram: {
          field: 'timestamp',
          calendar_interval: intervalMap[params.groupBy],
        },
      };
    } else {
      aggregation = {
        terms: {
          field: params.groupBy,
          size: 100,
        },
      };
    }

    // Add metric sub-aggregation
    if (params.metric === 'uniqueUsers') {
      aggregation.aggs = {
        unique_users: { cardinality: { field: 'userId' } },
      };
    } else if (params.metric === 'totalValue') {
      aggregation.aggs = {
        total_value: { sum: { field: 'value' } },
      };
    } else if (params.metric === 'avgValue') {
      aggregation.aggs = {
        avg_value: { avg: { field: 'value' } },
      };
    }

    const query = {
      query: {
        bool: {
          must: must.length > 0 ? must : [{ match_all: {} }],
        },
      },
      aggs: {
        grouped: aggregation,
      },
      size: 0,
    };

    const response = await queryOpenSearch(query);

    const buckets = response.body.aggregations.grouped.buckets.map((bucket: any) => {
      const result: any = {
        key: bucket.key_as_string || bucket.key,
        count: bucket.doc_count,
      };

      if (bucket.unique_users) result.uniqueUsers = bucket.unique_users.value;
      if (bucket.total_value) result.totalValue = bucket.total_value.value;
      if (bucket.avg_value) result.avgValue = bucket.avg_value.value;

      return result;
    });

    res.json({
      success: true,
      data: {
        groupBy: params.groupBy,
        metric: params.metric,
        buckets,
        total: response.body.hits.total.value,
      },
    });
  })
);

export default router;
