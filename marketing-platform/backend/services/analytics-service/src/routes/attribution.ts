import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { Client as OpenSearchClient } from '@opensearch-project/opensearch';
import { asyncHandler } from '../middleware/errorHandler';
import { logger } from '../utils/logger';

const router = Router();

// OpenSearch Client
const opensearchClient = new OpenSearchClient({
  node: process.env.OPENSEARCH_ENDPOINT || 'http://localhost:9200',
});

const TOUCHPOINTS_INDEX = 'attribution-touchpoints';
const ATTRIBUTION_INDEX = 'attribution-results';

// Validation Schemas
const touchpointSchema = z.object({
  userId: z.string(),
  sessionId: z.string(),
  channel: z.string(),
  source: z.string().optional(),
  medium: z.string().optional(),
  campaign: z.string().optional(),
  content: z.string().optional(),
  term: z.string().optional(),
  timestamp: z.string().datetime().optional(),
  interaction: z.enum(['impression', 'click', 'engagement', 'visit']).default('visit'),
  landingPage: z.string().optional(),
  referrer: z.string().optional(),
});

const conversionAttributionSchema = z.object({
  conversionId: z.string(),
  userId: z.string(),
  conversionType: z.string(),
  value: z.number().min(0).default(0),
  currency: z.string().length(3).default('USD'),
  timestamp: z.string().datetime().optional(),
});

const attributionModelSchema = z.enum([
  'first_touch',
  'last_touch',
  'linear',
  'time_decay',
  'position_based',
  'data_driven',
]);

const queryAttributionSchema = z.object({
  model: attributionModelSchema.default('last_touch'),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  channel: z.string().optional(),
  campaign: z.string().optional(),
  conversionType: z.string().optional(),
  groupBy: z.enum(['channel', 'source', 'medium', 'campaign']).default('channel'),
  limit: z.coerce.number().min(1).max(100).default(20),
});


// Attribution Model Implementations
interface Touchpoint {
  channel: string;
  source?: string;
  medium?: string;
  campaign?: string;
  timestamp: string;
  interaction: string;
}

interface AttributionResult {
  channel: string;
  source?: string;
  medium?: string;
  campaign?: string;
  credit: number;
  creditPercentage: number;
}

function calculateFirstTouchAttribution(
  touchpoints: Touchpoint[],
  conversionValue: number
): AttributionResult[] {
  if (touchpoints.length === 0) return [];

  const sorted = [...touchpoints].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );

  const first = sorted[0];
  return [
    {
      channel: first.channel,
      source: first.source,
      medium: first.medium,
      campaign: first.campaign,
      credit: conversionValue,
      creditPercentage: 100,
    },
  ];
}

function calculateLastTouchAttribution(
  touchpoints: Touchpoint[],
  conversionValue: number
): AttributionResult[] {
  if (touchpoints.length === 0) return [];

  const sorted = [...touchpoints].sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );

  const last = sorted[0];
  return [
    {
      channel: last.channel,
      source: last.source,
      medium: last.medium,
      campaign: last.campaign,
      credit: conversionValue,
      creditPercentage: 100,
    },
  ];
}

function calculateLinearAttribution(
  touchpoints: Touchpoint[],
  conversionValue: number
): AttributionResult[] {
  if (touchpoints.length === 0) return [];

  const creditPerTouch = conversionValue / touchpoints.length;
  const percentagePerTouch = 100 / touchpoints.length;

  // Aggregate by channel
  const channelCredits = new Map<string, AttributionResult>();

  for (const tp of touchpoints) {
    const key = tp.channel;
    if (channelCredits.has(key)) {
      const existing = channelCredits.get(key)!;
      existing.credit += creditPerTouch;
      existing.creditPercentage += percentagePerTouch;
    } else {
      channelCredits.set(key, {
        channel: tp.channel,
        source: tp.source,
        medium: tp.medium,
        campaign: tp.campaign,
        credit: creditPerTouch,
        creditPercentage: percentagePerTouch,
      });
    }
  }

  return Array.from(channelCredits.values());
}

function calculateTimeDecayAttribution(
  touchpoints: Touchpoint[],
  conversionValue: number,
  halfLifeHours: number = 168 // 7 days default
): AttributionResult[] {
  if (touchpoints.length === 0) return [];

  const sorted = [...touchpoints].sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );

  const latestTime = new Date(sorted[0].timestamp).getTime();
  const halfLifeMs = halfLifeHours * 60 * 60 * 1000;

  // Calculate decay weights
  const weights = sorted.map((tp) => {
    const timeDiff = latestTime - new Date(tp.timestamp).getTime();
    return Math.pow(0.5, timeDiff / halfLifeMs);
  });

  const totalWeight = weights.reduce((sum, w) => sum + w, 0);

  // Aggregate by channel with decay weights
  const channelCredits = new Map<string, AttributionResult>();

  sorted.forEach((tp, index) => {
    const credit = (weights[index] / totalWeight) * conversionValue;
    const percentage = (weights[index] / totalWeight) * 100;

    const key = tp.channel;
    if (channelCredits.has(key)) {
      const existing = channelCredits.get(key)!;
      existing.credit += credit;
      existing.creditPercentage += percentage;
    } else {
      channelCredits.set(key, {
        channel: tp.channel,
        source: tp.source,
        medium: tp.medium,
        campaign: tp.campaign,
        credit,
        creditPercentage: percentage,
      });
    }
  });

  return Array.from(channelCredits.values());
}

function calculatePositionBasedAttribution(
  touchpoints: Touchpoint[],
  conversionValue: number,
  firstWeight: number = 0.4,
  lastWeight: number = 0.4
): AttributionResult[] {
  if (touchpoints.length === 0) return [];
  if (touchpoints.length === 1) {
    return calculateFirstTouchAttribution(touchpoints, conversionValue);
  }

  const sorted = [...touchpoints].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );

  const middleWeight = (1 - firstWeight - lastWeight) / Math.max(1, sorted.length - 2);
  const channelCredits = new Map<string, AttributionResult>();

  sorted.forEach((tp, index) => {
    let weight: number;
    if (index === 0) {
      weight = firstWeight;
    } else if (index === sorted.length - 1) {
      weight = lastWeight;
    } else {
      weight = middleWeight;
    }

    const credit = weight * conversionValue;
    const percentage = weight * 100;

    const key = tp.channel;
    if (channelCredits.has(key)) {
      const existing = channelCredits.get(key)!;
      existing.credit += credit;
      existing.creditPercentage += percentage;
    } else {
      channelCredits.set(key, {
        channel: tp.channel,
        source: tp.source,
        medium: tp.medium,
        campaign: tp.campaign,
        credit,
        creditPercentage: percentage,
      });
    }
  });

  return Array.from(channelCredits.values());
}

// Routes

/**
 * POST /api/v1/analytics/attribution/touchpoints
 * Record a marketing touchpoint
 */
router.post(
  '/touchpoints',
  asyncHandler(async (req: Request, res: Response) => {
    const validated = touchpointSchema.parse(req.body);

    const touchpoint = {
      id: uuidv4(),
      ...validated,
      timestamp: validated.timestamp || new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };

    await opensearchClient.index({
      index: TOUCHPOINTS_INDEX,
      body: touchpoint,
    });

    logger.info('Touchpoint recorded', {
      touchpointId: touchpoint.id,
      userId: touchpoint.userId,
      channel: touchpoint.channel,
    });

    res.status(201).json({
      success: true,
      data: {
        touchpointId: touchpoint.id,
        message: 'Touchpoint recorded successfully',
      },
    });
  })
);

/**
 * POST /api/v1/analytics/attribution/conversions
 * Record a conversion and calculate attribution
 */
router.post(
  '/conversions',
  asyncHandler(async (req: Request, res: Response) => {
    const validated = conversionAttributionSchema.parse(req.body);
    const modelParam = req.query.model as string || 'last_touch';
    const model = attributionModelSchema.parse(modelParam);

    const conversionTime = validated.timestamp || new Date().toISOString();
    const lookbackDays = 30;
    const lookbackDate = new Date(
      new Date(conversionTime).getTime() - lookbackDays * 24 * 60 * 60 * 1000
    ).toISOString();

    // Fetch touchpoints for this user within lookback window
    const response = await opensearchClient.search({
      index: TOUCHPOINTS_INDEX,
      body: {
        query: {
          bool: {
            must: [
              { term: { userId: validated.userId } },
              {
                range: {
                  timestamp: {
                    gte: lookbackDate,
                    lte: conversionTime,
                  },
                },
              },
            ],
          },
        },
        sort: [{ timestamp: { order: 'asc' } }],
        size: 1000,
      },
    });

    const touchpoints: Touchpoint[] = response.body.hits.hits.map((hit: any) => hit._source);

    // Calculate attribution based on model
    let attributionResults: AttributionResult[];

    switch (model) {
      case 'first_touch':
        attributionResults = calculateFirstTouchAttribution(touchpoints, validated.value);
        break;
      case 'last_touch':
        attributionResults = calculateLastTouchAttribution(touchpoints, validated.value);
        break;
      case 'linear':
        attributionResults = calculateLinearAttribution(touchpoints, validated.value);
        break;
      case 'time_decay':
        attributionResults = calculateTimeDecayAttribution(touchpoints, validated.value);
        break;
      case 'position_based':
        attributionResults = calculatePositionBasedAttribution(touchpoints, validated.value);
        break;
      default:
        attributionResults = calculateLastTouchAttribution(touchpoints, validated.value);
    }

    // Store attribution result
    const attributionRecord = {
      id: uuidv4(),
      conversionId: validated.conversionId,
      userId: validated.userId,
      conversionType: validated.conversionType,
      value: validated.value,
      currency: validated.currency,
      timestamp: conversionTime,
      model,
      touchpointCount: touchpoints.length,
      attribution: attributionResults,
      createdAt: new Date().toISOString(),
    };

    await opensearchClient.index({
      index: ATTRIBUTION_INDEX,
      body: attributionRecord,
    });

    logger.info('Conversion attributed', {
      conversionId: validated.conversionId,
      model,
      touchpointCount: touchpoints.length,
    });

    res.status(201).json({
      success: true,
      data: {
        conversionId: validated.conversionId,
        model,
        touchpointCount: touchpoints.length,
        attribution: attributionResults,
      },
    });
  })
);

/**
 * GET /api/v1/analytics/attribution
 * Query attribution data with aggregations
 */
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const params = queryAttributionSchema.parse(req.query);

    const must: any[] = [];

    if (params.startDate || params.endDate) {
      const range: any = { timestamp: {} };
      if (params.startDate) range.timestamp.gte = params.startDate;
      if (params.endDate) range.timestamp.lte = params.endDate;
      must.push({ range });
    }

    if (params.channel) {
      must.push({ term: { 'attribution.channel': params.channel } });
    }

    if (params.campaign) {
      must.push({ term: { 'attribution.campaign': params.campaign } });
    }

    if (params.conversionType) {
      must.push({ term: { conversionType: params.conversionType } });
    }

    must.push({ term: { model: params.model } });

    const aggregationField = `attribution.${params.groupBy}`;

    const query = {
      query: {
        bool: {
          must: must.length > 0 ? must : [{ match_all: {} }],
        },
      },
      aggs: {
        by_channel: {
          nested: { path: 'attribution' },
          aggs: {
            channels: {
              terms: {
                field: aggregationField,
                size: params.limit,
              },
              aggs: {
                total_credit: { sum: { field: 'attribution.credit' } },
                avg_credit_percentage: { avg: { field: 'attribution.creditPercentage' } },
              },
            },
          },
        },
        total_conversions: { value_count: { field: 'conversionId' } },
        total_value: { sum: { field: 'value' } },
      },
      size: 0,
    };

    const response = await opensearchClient.search({
      index: ATTRIBUTION_INDEX,
      body: query,
    });

    const buckets = response.body.aggregations.by_channel.channels.buckets.map((bucket: any) => ({
      [params.groupBy]: bucket.key,
      conversions: bucket.doc_count,
      totalCredit: bucket.total_credit.value,
      avgCreditPercentage: bucket.avg_credit_percentage.value,
    }));

    res.json({
      success: true,
      data: {
        model: params.model,
        groupBy: params.groupBy,
        channels: buckets,
        summary: {
          totalConversions: response.body.aggregations.total_conversions.value,
          totalValue: response.body.aggregations.total_value.value,
        },
      },
    });
  })
);

/**
 * GET /api/v1/analytics/attribution/models
 * Get available attribution models
 */
router.get(
  '/models',
  asyncHandler(async (_req: Request, res: Response) => {
    const models = [
      {
        id: 'first_touch',
        name: 'First Touch',
        description: 'Gives 100% credit to the first touchpoint in the customer journey',
        bestFor: 'Understanding which channels drive initial awareness',
      },
      {
        id: 'last_touch',
        name: 'Last Touch',
        description: 'Gives 100% credit to the last touchpoint before conversion',
        bestFor: 'Understanding which channels close deals',
      },
      {
        id: 'linear',
        name: 'Linear',
        description: 'Distributes credit equally across all touchpoints',
        bestFor: 'When all touchpoints are equally important',
      },
      {
        id: 'time_decay',
        name: 'Time Decay',
        description: 'Gives more credit to touchpoints closer to conversion',
        bestFor: 'Short sales cycles where recent interactions matter more',
      },
      {
        id: 'position_based',
        name: 'Position Based (U-Shaped)',
        description: 'Gives 40% to first, 40% to last, 20% split among middle touchpoints',
        bestFor: 'Valuing both discovery and closing channels',
      },
      {
        id: 'data_driven',
        name: 'Data Driven',
        description: 'Uses machine learning to determine credit based on actual impact',
        bestFor: 'Large datasets with enough conversion data for modeling',
      },
    ];

    res.json({
      success: true,
      data: { models },
    });
  })
);

/**
 * GET /api/v1/analytics/attribution/user/:userId
 * Get attribution journey for a specific user
 */
router.get(
  '/user/:userId',
  asyncHandler(async (req: Request, res: Response) => {
    const { userId } = req.params;
    const lookbackDays = parseInt(req.query.lookbackDays as string) || 30;

    const lookbackDate = new Date(
      Date.now() - lookbackDays * 24 * 60 * 60 * 1000
    ).toISOString();

    // Get touchpoints
    const touchpointsResponse = await opensearchClient.search({
      index: TOUCHPOINTS_INDEX,
      body: {
        query: {
          bool: {
            must: [
              { term: { userId } },
              { range: { timestamp: { gte: lookbackDate } } },
            ],
          },
        },
        sort: [{ timestamp: { order: 'asc' } }],
        size: 1000,
      },
    });

    // Get conversions
    const conversionsResponse = await opensearchClient.search({
      index: ATTRIBUTION_INDEX,
      body: {
        query: {
          bool: {
            must: [
              { term: { userId } },
              { range: { timestamp: { gte: lookbackDate } } },
            ],
          },
        },
        sort: [{ timestamp: { order: 'asc' } }],
        size: 100,
      },
    });

    const touchpoints = touchpointsResponse.body.hits.hits.map((hit: any) => hit._source);
    const conversions = conversionsResponse.body.hits.hits.map((hit: any) => hit._source);

    res.json({
      success: true,
      data: {
        userId,
        lookbackDays,
        touchpoints,
        conversions,
        journey: {
          touchpointCount: touchpoints.length,
          conversionCount: conversions.length,
          channels: [...new Set(touchpoints.map((tp: any) => tp.channel))],
          firstTouch: touchpoints[0] || null,
          lastTouch: touchpoints[touchpoints.length - 1] || null,
        },
      },
    });
  })
);

/**
 * POST /api/v1/analytics/attribution/compare
 * Compare different attribution models
 */
router.post(
  '/compare',
  asyncHandler(async (req: Request, res: Response) => {
    const compareSchema = z.object({
      models: z.array(attributionModelSchema).min(2).max(5),
      startDate: z.string().datetime().optional(),
      endDate: z.string().datetime().optional(),
      conversionType: z.string().optional(),
    });

    const params = compareSchema.parse(req.body);

    const comparison: Record<string, any> = {};

    for (const model of params.models) {
      const must: any[] = [{ term: { model } }];

      if (params.startDate || params.endDate) {
        const range: any = { timestamp: {} };
        if (params.startDate) range.timestamp.gte = params.startDate;
        if (params.endDate) range.timestamp.lte = params.endDate;
        must.push({ range });
      }

      if (params.conversionType) {
        must.push({ term: { conversionType: params.conversionType } });
      }

      const response = await opensearchClient.search({
        index: ATTRIBUTION_INDEX,
        body: {
          query: { bool: { must } },
          aggs: {
            by_channel: {
              nested: { path: 'attribution' },
              aggs: {
                channels: {
                  terms: { field: 'attribution.channel', size: 20 },
                  aggs: {
                    total_credit: { sum: { field: 'attribution.credit' } },
                  },
                },
              },
            },
          },
          size: 0,
        },
      });

      comparison[model] = {
        channels: response.body.aggregations.by_channel.channels.buckets.map((bucket: any) => ({
          channel: bucket.key,
          totalCredit: bucket.total_credit.value,
          conversions: bucket.doc_count,
        })),
      };
    }

    res.json({
      success: true,
      data: {
        models: params.models,
        comparison,
      },
    });
  })
);

export default router;
