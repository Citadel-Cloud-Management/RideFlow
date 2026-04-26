import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  UpdateCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
import { logger } from '../utils/logger';
import { asyncHandler, ValidationError } from '../middleware/errorHandler';

const router = Router();

const dynamoClient = new DynamoDBClient({
  region: process.env['AWS_REGION'] || 'us-east-1',
});
const docClient = DynamoDBDocumentClient.from(dynamoClient);

const SURVEYS_TABLE = process.env['SURVEYS_TABLE'] || 'reputation-surveys';

// NPS Schema
const npsSubmitSchema = z.object({
  tenantId: z.string().min(1),
  userId: z.string().min(1),
  userEmail: z.string().email().optional(),
  score: z.number().int().min(0).max(10),
  feedback: z.string().max(2000).optional(),
  touchpoint: z.string().optional(), // e.g., 'post_purchase', 'support_ticket', 'onboarding'
  channel: z.enum(['email', 'in_app', 'sms', 'web']).default('web'),
  productId: z.string().optional(),
  metadata: z.record(z.unknown()).optional(),
});

// CSAT Schema
const csatSubmitSchema = z.object({
  tenantId: z.string().min(1),
  userId: z.string().min(1),
  userEmail: z.string().email().optional(),
  score: z.number().int().min(1).max(5),
  feedback: z.string().max(2000).optional(),
  touchpoint: z.string().optional(),
  channel: z.enum(['email', 'in_app', 'sms', 'web']).default('web'),
  ticketId: z.string().optional(),
  agentId: z.string().optional(),
  category: z.string().optional(),
  metadata: z.record(z.unknown()).optional(),
});

// Helper to classify NPS score
function classifyNPS(score: number): 'promoter' | 'passive' | 'detractor' {
  if (score >= 9) return 'promoter';
  if (score >= 7) return 'passive';
  return 'detractor';
}

// Helper to classify CSAT score
function classifyCSAT(score: number): 'satisfied' | 'neutral' | 'dissatisfied' {
  if (score >= 4) return 'satisfied';
  if (score === 3) return 'neutral';
  return 'dissatisfied';
}

// Submit NPS survey
router.post(
  '/nps',
  asyncHandler(async (req: Request, res: Response) => {
    const data = npsSubmitSchema.parse(req.body);
    const responseId = uuidv4();
    const now = new Date().toISOString();

    const response = {
      responseId,
      pk: `TENANT#${data.tenantId}`,
      sk: `NPS#${now}#${responseId}`,
      gsi1pk: `USER#${data.userId}`,
      gsi1sk: `NPS#${data.tenantId}#${now}`,
      type: 'NPS',
      ...data,
      classification: classifyNPS(data.score),
      createdAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: SURVEYS_TABLE,
        Item: response,
      })
    );

    logger.info('NPS response submitted', {
      responseId,
      tenantId: data.tenantId,
      score: data.score,
      classification: response['classification'],
    });

    res.status(201).json({
      success: true,
      data: response,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// Get NPS results
router.get(
  '/nps/results',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query['tenantId'] as string;
    const period = (req.query['period'] as string) || '30d';
    const touchpoint = req.query['touchpoint'] as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const periodMs = parsePeriod(period);
    const startDate = new Date(Date.now() - periodMs).toISOString();

    const params: Record<string, unknown> = {
      TableName: SURVEYS_TABLE,
      KeyConditionExpression: 'pk = :pk AND sk >= :skStart',
      FilterExpression: '#type = :type AND createdAt >= :startDate',
      ExpressionAttributeNames: { '#type': 'type' },
      ExpressionAttributeValues: {
        ':pk': `TENANT#${tenantId}`,
        ':skStart': `NPS#${startDate}`,
        ':type': 'NPS',
        ':startDate': startDate,
      },
    };

    if (touchpoint) {
      params['FilterExpression'] += ' AND touchpoint = :touchpoint';
      (params['ExpressionAttributeValues'] as Record<string, unknown>)[':touchpoint'] = touchpoint;
    }

    const result = await docClient.send(new QueryCommand(params as never));
    const responses = result.Items || [];

    // Calculate NPS metrics
    let promoters = 0;
    let passives = 0;
    let detractors = 0;
    let totalScore = 0;
    const scoreDistribution: Record<number, number> = {};
    const touchpointBreakdown: Record<string, { promoters: number; passives: number; detractors: number; count: number }> = {};

    for (const response of responses) {
      const score = response['score'] as number;
      const classification = response['classification'] as string;
      const tp = (response['touchpoint'] as string) || 'general';

      totalScore += score;
      scoreDistribution[score] = (scoreDistribution[score] || 0) + 1;

      if (classification === 'promoter') promoters++;
      else if (classification === 'passive') passives++;
      else detractors++;

      if (!touchpointBreakdown[tp]) {
        touchpointBreakdown[tp] = { promoters: 0, passives: 0, detractors: 0, count: 0 };
      }
      touchpointBreakdown[tp].count++;
      if (classification === 'promoter') touchpointBreakdown[tp].promoters++;
      else if (classification === 'passive') touchpointBreakdown[tp].passives++;
      else touchpointBreakdown[tp].detractors++;
    }

    const totalResponses = responses.length;
    const npsScore = totalResponses > 0
      ? Math.round(((promoters - detractors) / totalResponses) * 100)
      : 0;

    // Calculate touchpoint NPS
    const touchpointNPS = Object.entries(touchpointBreakdown).map(([tp, data]) => ({
      touchpoint: tp,
      npsScore: Math.round(((data.promoters - data.detractors) / data.count) * 100),
      responseCount: data.count,
      promoterPercentage: Math.round((data.promoters / data.count) * 100),
      passivePercentage: Math.round((data.passives / data.count) * 100),
      detractorPercentage: Math.round((data.detractors / data.count) * 100),
    }));

    res.json({
      success: true,
      data: {
        tenantId,
        period,
        startDate,
        endDate: new Date().toISOString(),
        npsScore,
        totalResponses,
        breakdown: {
          promoters,
          passives,
          detractors,
          promoterPercentage: totalResponses > 0 ? Math.round((promoters / totalResponses) * 100) : 0,
          passivePercentage: totalResponses > 0 ? Math.round((passives / totalResponses) * 100) : 0,
          detractorPercentage: totalResponses > 0 ? Math.round((detractors / totalResponses) * 100) : 0,
        },
        averageScore: totalResponses > 0 ? Math.round((totalScore / totalResponses) * 10) / 10 : 0,
        scoreDistribution,
        touchpointBreakdown: touchpointNPS,
        benchmark: getNPSBenchmark(npsScore),
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Get NPS trends
router.get(
  '/nps/trends',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query['tenantId'] as string;
    const period = (req.query['period'] as string) || '90d';

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const periodMs = parsePeriod(period);
    const startDate = new Date(Date.now() - periodMs).toISOString();

    const result = await docClient.send(
      new QueryCommand({
        TableName: SURVEYS_TABLE,
        KeyConditionExpression: 'pk = :pk AND sk >= :skStart',
        FilterExpression: '#type = :type',
        ExpressionAttributeNames: { '#type': 'type' },
        ExpressionAttributeValues: {
          ':pk': `TENANT#${tenantId}`,
          ':skStart': `NPS#${startDate}`,
          ':type': 'NPS',
        },
      })
    );

    const responses = result.Items || [];

    // Group by week
    const weeklyData: Record<string, { promoters: number; passives: number; detractors: number; total: number }> = {};

    for (const response of responses) {
      const date = new Date(response['createdAt'] as string);
      const weekStart = getWeekStart(date);

      if (!weeklyData[weekStart]) {
        weeklyData[weekStart] = { promoters: 0, passives: 0, detractors: 0, total: 0 };
      }

      weeklyData[weekStart].total++;
      const classification = response['classification'] as string;
      if (classification === 'promoter') weeklyData[weekStart].promoters++;
      else if (classification === 'passive') weeklyData[weekStart].passives++;
      else weeklyData[weekStart].detractors++;
    }

    const trends = Object.entries(weeklyData)
      .map(([week, data]) => ({
        week,
        npsScore: Math.round(((data.promoters - data.detractors) / data.total) * 100),
        responseCount: data.total,
      }))
      .sort((a, b) => a.week.localeCompare(b.week));

    res.json({
      success: true,
      data: {
        tenantId,
        period,
        trends,
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Submit CSAT survey
router.post(
  '/csat',
  asyncHandler(async (req: Request, res: Response) => {
    const data = csatSubmitSchema.parse(req.body);
    const responseId = uuidv4();
    const now = new Date().toISOString();

    const response = {
      responseId,
      pk: `TENANT#${data.tenantId}`,
      sk: `CSAT#${now}#${responseId}`,
      gsi1pk: `USER#${data.userId}`,
      gsi1sk: `CSAT#${data.tenantId}#${now}`,
      type: 'CSAT',
      ...data,
      classification: classifyCSAT(data.score),
      createdAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: SURVEYS_TABLE,
        Item: response,
      })
    );

    logger.info('CSAT response submitted', {
      responseId,
      tenantId: data.tenantId,
      score: data.score,
      classification: response['classification'],
    });

    res.status(201).json({
      success: true,
      data: response,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// Get CSAT results
router.get(
  '/csat/results',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query['tenantId'] as string;
    const period = (req.query['period'] as string) || '30d';
    const category = req.query['category'] as string;
    const agentId = req.query['agentId'] as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const periodMs = parsePeriod(period);
    const startDate = new Date(Date.now() - periodMs).toISOString();

    const params: Record<string, unknown> = {
      TableName: SURVEYS_TABLE,
      KeyConditionExpression: 'pk = :pk AND sk >= :skStart',
      FilterExpression: '#type = :type AND createdAt >= :startDate',
      ExpressionAttributeNames: { '#type': 'type' },
      ExpressionAttributeValues: {
        ':pk': `TENANT#${tenantId}`,
        ':skStart': `CSAT#${startDate}`,
        ':type': 'CSAT',
        ':startDate': startDate,
      },
    };

    if (category) {
      params['FilterExpression'] += ' AND category = :category';
      (params['ExpressionAttributeValues'] as Record<string, unknown>)[':category'] = category;
    }

    if (agentId) {
      params['FilterExpression'] += ' AND agentId = :agentId';
      (params['ExpressionAttributeValues'] as Record<string, unknown>)[':agentId'] = agentId;
    }

    const result = await docClient.send(new QueryCommand(params as never));
    const responses = result.Items || [];

    // Calculate CSAT metrics
    let satisfied = 0;
    let neutral = 0;
    let dissatisfied = 0;
    let totalScore = 0;
    const scoreDistribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    const categoryBreakdown: Record<string, { satisfied: number; neutral: number; dissatisfied: number; count: number; totalScore: number }> = {};
    const agentBreakdown: Record<string, { satisfied: number; count: number; totalScore: number }> = {};

    for (const response of responses) {
      const score = response['score'] as number;
      const classification = response['classification'] as string;
      const cat = (response['category'] as string) || 'general';
      const agent = response['agentId'] as string;

      totalScore += score;
      const scoreKey = score as keyof typeof scoreDistribution; if (scoreDistribution[scoreKey] !== undefined) scoreDistribution[scoreKey]++;

      if (classification === 'satisfied') satisfied++;
      else if (classification === 'neutral') neutral++;
      else dissatisfied++;

      // Category breakdown
      if (!categoryBreakdown[cat]) {
        categoryBreakdown[cat] = { satisfied: 0, neutral: 0, dissatisfied: 0, count: 0, totalScore: 0 };
      }
      categoryBreakdown[cat].count++;
      categoryBreakdown[cat].totalScore += score;
      if (classification === 'satisfied') categoryBreakdown[cat].satisfied++;
      else if (classification === 'neutral') categoryBreakdown[cat].neutral++;
      else categoryBreakdown[cat].dissatisfied++;

      // Agent breakdown
      if (agent) {
        if (!agentBreakdown[agent]) {
          agentBreakdown[agent] = { satisfied: 0, count: 0, totalScore: 0 };
        }
        agentBreakdown[agent].count++;
        agentBreakdown[agent].totalScore += score;
        if (classification === 'satisfied') agentBreakdown[agent].satisfied++;
      }
    }

    const totalResponses = responses.length;
    const csatScore = totalResponses > 0
      ? Math.round((satisfied / totalResponses) * 100)
      : 0;

    // Process breakdowns
    const categoryCSAT = Object.entries(categoryBreakdown).map(([cat, data]) => ({
      category: cat,
      csatScore: Math.round((data.satisfied / data.count) * 100),
      averageScore: Math.round((data.totalScore / data.count) * 10) / 10,
      responseCount: data.count,
    }));

    const agentCSAT = Object.entries(agentBreakdown).map(([agent, data]) => ({
      agentId: agent,
      csatScore: Math.round((data.satisfied / data.count) * 100),
      averageScore: Math.round((data.totalScore / data.count) * 10) / 10,
      responseCount: data.count,
    })).sort((a, b) => b.csatScore - a.csatScore);

    res.json({
      success: true,
      data: {
        tenantId,
        period,
        startDate,
        endDate: new Date().toISOString(),
        csatScore,
        totalResponses,
        breakdown: {
          satisfied,
          neutral,
          dissatisfied,
          satisfiedPercentage: totalResponses > 0 ? Math.round((satisfied / totalResponses) * 100) : 0,
          neutralPercentage: totalResponses > 0 ? Math.round((neutral / totalResponses) * 100) : 0,
          dissatisfiedPercentage: totalResponses > 0 ? Math.round((dissatisfied / totalResponses) * 100) : 0,
        },
        averageScore: totalResponses > 0 ? Math.round((totalScore / totalResponses) * 10) / 10 : 0,
        scoreDistribution,
        categoryBreakdown: categoryCSAT,
        agentBreakdown: agentCSAT,
        benchmark: getCSATBenchmark(csatScore),
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Get CSAT trends
router.get(
  '/csat/trends',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query['tenantId'] as string;
    const period = (req.query['period'] as string) || '90d';

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const periodMs = parsePeriod(period);
    const startDate = new Date(Date.now() - periodMs).toISOString();

    const result = await docClient.send(
      new QueryCommand({
        TableName: SURVEYS_TABLE,
        KeyConditionExpression: 'pk = :pk AND sk >= :skStart',
        FilterExpression: '#type = :type',
        ExpressionAttributeNames: { '#type': 'type' },
        ExpressionAttributeValues: {
          ':pk': `TENANT#${tenantId}`,
          ':skStart': `CSAT#${startDate}`,
          ':type': 'CSAT',
        },
      })
    );

    const responses = result.Items || [];

    // Group by week
    const weeklyData: Record<string, { satisfied: number; total: number; totalScore: number }> = {};

    for (const response of responses) {
      const date = new Date(response['createdAt'] as string);
      const weekStart = getWeekStart(date);

      if (!weeklyData[weekStart]) {
        weeklyData[weekStart] = { satisfied: 0, total: 0, totalScore: 0 };
      }

      weeklyData[weekStart].total++;
      weeklyData[weekStart].totalScore += response['score'] as number;
      if (response['classification'] === 'satisfied') {
        weeklyData[weekStart].satisfied++;
      }
    }

    const trends = Object.entries(weeklyData)
      .map(([week, data]) => ({
        week,
        csatScore: Math.round((data.satisfied / data.total) * 100),
        averageScore: Math.round((data.totalScore / data.total) * 10) / 10,
        responseCount: data.total,
      }))
      .sort((a, b) => a.week.localeCompare(b.week));

    res.json({
      success: true,
      data: {
        tenantId,
        period,
        trends,
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Helper functions
function parsePeriod(period: string): number {
  const match = period.match(/^(\d+)([dmy])$/);
  if (!match) return 30 * 24 * 60 * 60 * 1000;

  const value = parseInt(match[1] ?? '0');
  const unit = match[2] ?? 'd';

  switch (unit) {
    case 'd':
      return value * 24 * 60 * 60 * 1000;
    case 'm':
      return value * 30 * 24 * 60 * 60 * 1000;
    case 'y':
      return value * 365 * 24 * 60 * 60 * 1000;
    default:
      return 30 * 24 * 60 * 60 * 1000;
  }
}

function getWeekStart(date: Date): string {
  const d = new Date(date);
  d.setDate(d.getDate() - d.getDay());
  return d.toISOString().split('T')[0] ?? '';
}

function getNPSBenchmark(score: number): { rating: string; description: string } {
  if (score >= 70) return { rating: 'excellent', description: 'World-class NPS score' };
  if (score >= 50) return { rating: 'great', description: 'Strong customer loyalty' };
  if (score >= 30) return { rating: 'good', description: 'Healthy customer base' };
  if (score >= 0) return { rating: 'average', description: 'Room for improvement' };
  return { rating: 'needs_work', description: 'Significant improvement needed' };
}

function getCSATBenchmark(score: number): { rating: string; description: string } {
  if (score >= 90) return { rating: 'excellent', description: 'Outstanding satisfaction' };
  if (score >= 75) return { rating: 'great', description: 'Strong satisfaction' };
  if (score >= 60) return { rating: 'good', description: 'Acceptable satisfaction' };
  if (score >= 40) return { rating: 'average', description: 'Room for improvement' };
  return { rating: 'needs_work', description: 'Significant improvement needed' };
}

export const surveyRoutes = router;
