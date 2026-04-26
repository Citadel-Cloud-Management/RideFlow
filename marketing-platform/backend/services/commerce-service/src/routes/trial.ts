import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  QueryCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '../utils/logger';

const router = Router();

const dynamoClient = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(dynamoClient);
const TABLE_NAME = process.env.DYNAMODB_TABLE || 'commerce-service-table';

// Schemas
const TrialStatusSchema = z.object({
  userId: z.string(),
  tenantId: z.string(),
});

const TrialConversionQuerySchema = z.object({
  tenantId: z.string(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  planType: z.string().optional(),
});

const TrialNudgeSchema = z.object({
  tenantId: z.string(),
  name: z.string(),
  type: z.enum(['email', 'inapp', 'push', 'banner', 'tooltip']),
  triggerDaysBefore: z.number().min(0).max(30),
  content: z.object({
    subject: z.string().optional(),
    headline: z.string(),
    body: z.string(),
    ctaText: z.string(),
    ctaUrl: z.string(),
    imageUrl: z.string().optional(),
  }),
  targetPlans: z.array(z.string()).optional(),
  targetSegments: z.array(z.string()).optional(),
  enabled: z.boolean().default(true),
  metadata: z.record(z.any()).optional(),
});

const TrialNudgeUpdateSchema = TrialNudgeSchema.partial().omit({ tenantId: true });

const TrialExtensionSchema = z.object({
  userId: z.string(),
  tenantId: z.string(),
  extensionDays: z.number().min(1).max(30),
  reason: z.string(),
});

const ConversionEventSchema = z.object({
  userId: z.string(),
  tenantId: z.string(),
  fromPlan: z.string(),
  toPlan: z.string(),
  conversionValue: z.number().optional(),
  attributedNudgeId: z.string().optional(),
  metadata: z.record(z.any()).optional(),
});

// Error handler helper
const asyncHandler = (fn: Function) => (req: Request, res: Response, next: NextFunction) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

// GET /commerce/trial/status - Get trial status for a user
router.get('/status', asyncHandler(async (req: Request, res: Response) => {
  const validation = TrialStatusSchema.safeParse(req.query);
  if (!validation.success) {
    return res.status(400).json({ error: 'Invalid request', details: validation.error.errors });
  }

  const { userId, tenantId } = validation.data;

  const result = await docClient.send(new GetCommand({
    TableName: TABLE_NAME,
    Key: {
      pk: `TENANT#${tenantId}#USER#${userId}`,
      sk: 'TRIAL#STATUS',
    },
  }));

  if (!result.Item) {
    return res.status(404).json({ error: 'Trial not found' });
  }

  const now = new Date();
  const expiresAt = new Date(result.Item.expiresAt);
  const daysRemaining = Math.max(0, Math.ceil((expiresAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));

  return res.json({
    userId,
    tenantId,
    status: result.Item.status,
    plan: result.Item.plan,
    startedAt: result.Item.startedAt,
    expiresAt: result.Item.expiresAt,
    daysRemaining,
    isExpired: now > expiresAt,
    extensions: result.Item.extensions || [],
    engagementScore: result.Item.engagementScore || 0,
    conversionLikelihood: result.Item.conversionLikelihood || 'unknown',
  });
}));

// GET /commerce/trial/conversion - Trial-to-paid conversion metrics
router.get('/conversion', asyncHandler(async (req: Request, res: Response) => {
  const validation = TrialConversionQuerySchema.safeParse(req.query);
  if (!validation.success) {
    return res.status(400).json({ error: 'Invalid request', details: validation.error.errors });
  }

  const { tenantId, startDate, endDate, planType } = validation.data;

  // Query conversion events
  const result = await docClient.send(new QueryCommand({
    TableName: TABLE_NAME,
    IndexName: 'gsi1',
    KeyConditionExpression: 'gsi1pk = :pk',
    FilterExpression: startDate && endDate
      ? 'convertedAt BETWEEN :start AND :end'
      : undefined,
    ExpressionAttributeValues: {
      ':pk': `TENANT#${tenantId}#CONVERSIONS`,
      ...(startDate && endDate ? { ':start': startDate, ':end': endDate } : {}),
    },
  }));

  const conversions = result.Items || [];
  const filteredConversions = planType
    ? conversions.filter(c => c.toPlan === planType)
    : conversions;

  // Query trial starts for the period
  const trialsResult = await docClient.send(new QueryCommand({
    TableName: TABLE_NAME,
    IndexName: 'gsi1',
    KeyConditionExpression: 'gsi1pk = :pk',
    ExpressionAttributeValues: {
      ':pk': `TENANT#${tenantId}#TRIALS`,
    },
  }));

  const trials = trialsResult.Items || [];
  const totalTrials = trials.length;
  const totalConversions = filteredConversions.length;
  const conversionRate = totalTrials > 0 ? (totalConversions / totalTrials) * 100 : 0;

  // Calculate metrics by plan
  const byPlan: Record<string, { trials: number; conversions: number; rate: number; revenue: number }> = {};

  for (const trial of trials) {
    const plan = trial.plan;
    if (!byPlan[plan]) {
      byPlan[plan] = { trials: 0, conversions: 0, rate: 0, revenue: 0 };
    }
    byPlan[plan].trials++;
  }

  for (const conv of filteredConversions) {
    const plan = conv.toPlan;
    if (!byPlan[plan]) {
      byPlan[plan] = { trials: 0, conversions: 0, rate: 0, revenue: 0 };
    }
    byPlan[plan].conversions++;
    byPlan[plan].revenue += conv.conversionValue || 0;
  }

  for (const plan of Object.keys(byPlan)) {    const planData = byPlan[plan];    if (planData) {      planData.rate = planData.trials > 0        ? (planData.conversions / planData.trials) * 100        : 0;    }  }

  // Calculate average time to convert
  const conversionTimes = filteredConversions
    .filter(c => c.trialStartedAt && c.convertedAt)
    .map(c => {
      const start = new Date(c.trialStartedAt).getTime();
      const end = new Date(c.convertedAt).getTime();
      return (end - start) / (1000 * 60 * 60 * 24);
    });

  const avgTimeToConvert = conversionTimes.length > 0
    ? conversionTimes.reduce((a, b) => a + b, 0) / conversionTimes.length
    : 0;

  const totalRevenue = filteredConversions.reduce((sum, c) => sum + (c.conversionValue || 0), 0);

  return res.json({
    tenantId,
    period: { startDate, endDate },
    summary: {
      totalTrials,
      totalConversions,
      conversionRate: Math.round(conversionRate * 100) / 100,
      averageTimeToConvertDays: Math.round(avgTimeToConvert * 10) / 10,
      totalRevenue,
    },
    byPlan,
    trends: {
      weekOverWeek: 0, // Would calculate from historical data
      monthOverMonth: 0,
    },
  });
}));

// POST /commerce/trial/conversion/event - Record a conversion event
router.post('/conversion/event', asyncHandler(async (req: Request, res: Response) => {
  const validation = ConversionEventSchema.safeParse(req.body);
  if (!validation.success) {
    return res.status(400).json({ error: 'Invalid request', details: validation.error.errors });
  }

  const data = validation.data;
  const eventId = uuidv4();
  const timestamp = new Date().toISOString();

  // Get trial info
  const trialResult = await docClient.send(new GetCommand({
    TableName: TABLE_NAME,
    Key: {
      pk: `TENANT#${data.tenantId}#USER#${data.userId}`,
      sk: 'TRIAL#STATUS',
    },
  }));

  const trialStartedAt = trialResult.Item?.startedAt || timestamp;

  // Record conversion event
  await docClient.send(new PutCommand({
    TableName: TABLE_NAME,
    Item: {
      pk: `TENANT#${data.tenantId}#CONVERSION#${eventId}`,
      sk: 'EVENT',
      gsi1pk: `TENANT#${data.tenantId}#CONVERSIONS`,
      gsi1sk: timestamp,
      eventId,
      userId: data.userId,
      tenantId: data.tenantId,
      fromPlan: data.fromPlan,
      toPlan: data.toPlan,
      conversionValue: data.conversionValue || 0,
      attributedNudgeId: data.attributedNudgeId,
      trialStartedAt,
      convertedAt: timestamp,
      metadata: data.metadata || {},
    },
  }));

  // Update trial status
  await docClient.send(new UpdateCommand({
    TableName: TABLE_NAME,
    Key: {
      pk: `TENANT#${data.tenantId}#USER#${data.userId}`,
      sk: 'TRIAL#STATUS',
    },
    UpdateExpression: 'SET #status = :status, convertedAt = :convertedAt, convertedToPlan = :plan',
    ExpressionAttributeNames: {
      '#status': 'status',
    },
    ExpressionAttributeValues: {
      ':status': 'converted',
      ':convertedAt': timestamp,
      ':plan': data.toPlan,
    },
  }));

  logger.info('Trial conversion recorded', { eventId, userId: data.userId, toPlan: data.toPlan });

  return res.status(201).json({
    eventId,
    userId: data.userId,
    fromPlan: data.fromPlan,
    toPlan: data.toPlan,
    convertedAt: timestamp,
    message: 'Conversion recorded successfully',
  });
}));

// GET /commerce/trial/nudges - List trial conversion nudges
router.get('/nudges', asyncHandler(async (req: Request, res: Response) => {
  const tenantId = req.query.tenantId as string;
  if (!tenantId) {
    return res.status(400).json({ error: 'tenantId is required' });
  }

  const result = await docClient.send(new QueryCommand({
    TableName: TABLE_NAME,
    KeyConditionExpression: 'pk = :pk AND begins_with(sk, :sk)',
    ExpressionAttributeValues: {
      ':pk': `TENANT#${tenantId}#NUDGES`,
      ':sk': 'NUDGE#',
    },
  }));

  const nudges = (result.Items || []).map(item => ({
    nudgeId: item.nudgeId,
    name: item.name,
    type: item.type,
    triggerDaysBefore: item.triggerDaysBefore,
    content: item.content,
    targetPlans: item.targetPlans,
    targetSegments: item.targetSegments,
    enabled: item.enabled,
    stats: item.stats || { sent: 0, opened: 0, clicked: 0, converted: 0 },
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  }));

  return res.json({
    tenantId,
    nudges,
    total: nudges.length,
  });
}));

// POST /commerce/trial/nudges - Create a trial conversion nudge
router.post('/nudges', asyncHandler(async (req: Request, res: Response) => {
  const validation = TrialNudgeSchema.safeParse(req.body);
  if (!validation.success) {
    return res.status(400).json({ error: 'Invalid request', details: validation.error.errors });
  }

  const data = validation.data;
  const nudgeId = uuidv4();
  const timestamp = new Date().toISOString();

  await docClient.send(new PutCommand({
    TableName: TABLE_NAME,
    Item: {
      pk: `TENANT#${data.tenantId}#NUDGES`,
      sk: `NUDGE#${nudgeId}`,
      gsi1pk: `TENANT#${data.tenantId}#NUDGE_TYPE#${data.type}`,
      gsi1sk: `TRIGGER#${data.triggerDaysBefore}`,
      nudgeId,
      tenantId: data.tenantId,
      name: data.name,
      type: data.type,
      triggerDaysBefore: data.triggerDaysBefore,
      content: data.content,
      targetPlans: data.targetPlans || [],
      targetSegments: data.targetSegments || [],
      enabled: data.enabled,
      stats: { sent: 0, opened: 0, clicked: 0, converted: 0 },
      metadata: data.metadata || {},
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  }));

  logger.info('Trial nudge created', { nudgeId, name: data.name, type: data.type });

  return res.status(201).json({
    nudgeId,
    name: data.name,
    type: data.type,
    triggerDaysBefore: data.triggerDaysBefore,
    enabled: data.enabled,
    createdAt: timestamp,
  });
}));

// GET /commerce/trial/nudges/:nudgeId - Get a specific nudge
router.get('/nudges/:nudgeId', asyncHandler(async (req: Request, res: Response) => {
  const { nudgeId } = req.params;
  const tenantId = req.query.tenantId as string;

  if (!tenantId) {
    return res.status(400).json({ error: 'tenantId is required' });
  }

  const result = await docClient.send(new GetCommand({
    TableName: TABLE_NAME,
    Key: {
      pk: `TENANT#${tenantId}#NUDGES`,
      sk: `NUDGE#${nudgeId}`,
    },
  }));

  if (!result.Item) {
    return res.status(404).json({ error: 'Nudge not found' });
  }

  return res.json({
    nudgeId: result.Item.nudgeId,
    name: result.Item.name,
    type: result.Item.type,
    triggerDaysBefore: result.Item.triggerDaysBefore,
    content: result.Item.content,
    targetPlans: result.Item.targetPlans,
    targetSegments: result.Item.targetSegments,
    enabled: result.Item.enabled,
    stats: result.Item.stats,
    metadata: result.Item.metadata,
    createdAt: result.Item.createdAt,
    updatedAt: result.Item.updatedAt,
  });
}));

// PUT /commerce/trial/nudges/:nudgeId - Update a nudge
router.put('/nudges/:nudgeId', asyncHandler(async (req: Request, res: Response) => {
  const { nudgeId } = req.params;
  const tenantId = req.query.tenantId as string;

  if (!tenantId) {
    return res.status(400).json({ error: 'tenantId is required' });
  }

  const validation = TrialNudgeUpdateSchema.safeParse(req.body);
  if (!validation.success) {
    return res.status(400).json({ error: 'Invalid request', details: validation.error.errors });
  }

  const updates = validation.data;
  const timestamp = new Date().toISOString();

  const updateExpressions: string[] = ['updatedAt = :updatedAt'];
  const expressionValues: Record<string, any> = { ':updatedAt': timestamp };
  const expressionNames: Record<string, string> = {};

  if (updates.name !== undefined) {
    updateExpressions.push('#name = :name');
    expressionNames['#name'] = 'name';
    expressionValues[':name'] = updates.name;
  }
  if (updates.type !== undefined) {
    updateExpressions.push('#type = :type');
    expressionNames['#type'] = 'type';
    expressionValues[':type'] = updates.type;
  }
  if (updates.triggerDaysBefore !== undefined) {
    updateExpressions.push('triggerDaysBefore = :trigger');
    expressionValues[':trigger'] = updates.triggerDaysBefore;
  }
  if (updates.content !== undefined) {
    updateExpressions.push('content = :content');
    expressionValues[':content'] = updates.content;
  }
  if (updates.targetPlans !== undefined) {
    updateExpressions.push('targetPlans = :plans');
    expressionValues[':plans'] = updates.targetPlans;
  }
  if (updates.targetSegments !== undefined) {
    updateExpressions.push('targetSegments = :segments');
    expressionValues[':segments'] = updates.targetSegments;
  }
  if (updates.enabled !== undefined) {
    updateExpressions.push('enabled = :enabled');
    expressionValues[':enabled'] = updates.enabled;
  }

  await docClient.send(new UpdateCommand({
    TableName: TABLE_NAME,
    Key: {
      pk: `TENANT#${tenantId}#NUDGES`,
      sk: `NUDGE#${nudgeId}`,
    },
    UpdateExpression: `SET ${updateExpressions.join(', ')}`,
    ExpressionAttributeValues: expressionValues,
    ExpressionAttributeNames: Object.keys(expressionNames).length > 0 ? expressionNames : undefined,
    ConditionExpression: 'attribute_exists(pk)',
  }));

  logger.info('Trial nudge updated', { nudgeId });

  return res.json({
    nudgeId,
    updatedAt: timestamp,
    message: 'Nudge updated successfully',
  });
}));

// POST /commerce/trial/extend - Extend a trial
router.post('/extend', asyncHandler(async (req: Request, res: Response) => {
  const validation = TrialExtensionSchema.safeParse(req.body);
  if (!validation.success) {
    return res.status(400).json({ error: 'Invalid request', details: validation.error.errors });
  }

  const { userId, tenantId, extensionDays, reason } = validation.data;
  const timestamp = new Date().toISOString();

  // Get current trial
  const result = await docClient.send(new GetCommand({
    TableName: TABLE_NAME,
    Key: {
      pk: `TENANT#${tenantId}#USER#${userId}`,
      sk: 'TRIAL#STATUS',
    },
  }));

  if (!result.Item) {
    return res.status(404).json({ error: 'Trial not found' });
  }

  const currentExpiry = new Date(result.Item.expiresAt);
  const newExpiry = new Date(currentExpiry.getTime() + extensionDays * 24 * 60 * 60 * 1000);

  const extension = {
    extensionId: uuidv4(),
    days: extensionDays,
    reason,
    grantedAt: timestamp,
    previousExpiry: result.Item.expiresAt,
    newExpiry: newExpiry.toISOString(),
  };

  await docClient.send(new UpdateCommand({
    TableName: TABLE_NAME,
    Key: {
      pk: `TENANT#${tenantId}#USER#${userId}`,
      sk: 'TRIAL#STATUS',
    },
    UpdateExpression: 'SET expiresAt = :expiry, extensions = list_append(if_not_exists(extensions, :empty), :ext), updatedAt = :updated',
    ExpressionAttributeValues: {
      ':expiry': newExpiry.toISOString(),
      ':ext': [extension],
      ':empty': [],
      ':updated': timestamp,
    },
  }));

  logger.info('Trial extended', { userId, extensionDays, newExpiry: newExpiry.toISOString() });

  return res.json({
    userId,
    extensionDays,
    previousExpiry: result.Item.expiresAt,
    newExpiry: newExpiry.toISOString(),
    totalExtensions: (result.Item.extensions?.length || 0) + 1,
    message: 'Trial extended successfully',
  });
}));

// GET /commerce/trial/at-risk - Get trials at risk of not converting
router.get('/at-risk', asyncHandler(async (req: Request, res: Response) => {
  const tenantId = req.query.tenantId as string;
  const daysUntilExpiry = parseInt(req.query.daysUntilExpiry as string) || 7;

  if (!tenantId) {
    return res.status(400).json({ error: 'tenantId is required' });
  }

  const result = await docClient.send(new QueryCommand({
    TableName: TABLE_NAME,
    IndexName: 'gsi1',
    KeyConditionExpression: 'gsi1pk = :pk',
    FilterExpression: '#status = :active',
    ExpressionAttributeNames: {
      '#status': 'status',
    },
    ExpressionAttributeValues: {
      ':pk': `TENANT#${tenantId}#TRIALS`,
      ':active': 'active',
    },
  }));

  const now = new Date();
  const cutoffDate = new Date(now.getTime() + daysUntilExpiry * 24 * 60 * 60 * 1000);

  const atRiskTrials = (result.Items || [])
    .filter(item => {
      const expiresAt = new Date(item.expiresAt);
      return expiresAt <= cutoffDate && expiresAt > now;
    })
    .map(item => ({
      userId: item.userId,
      plan: item.plan,
      expiresAt: item.expiresAt,
      daysRemaining: Math.ceil((new Date(item.expiresAt).getTime() - now.getTime()) / (1000 * 60 * 60 * 24)),
      engagementScore: item.engagementScore || 0,
      conversionLikelihood: item.conversionLikelihood || 'unknown',
      lastActivity: item.lastActivity,
    }))
    .sort((a, b) => a.daysRemaining - b.daysRemaining);

  return res.json({
    tenantId,
    daysUntilExpiry,
    atRiskCount: atRiskTrials.length,
    trials: atRiskTrials,
    recommendations: atRiskTrials.map(t => ({
      userId: t.userId,
      suggestedAction: t.engagementScore < 30
        ? 'send_reengagement_email'
        : t.daysRemaining <= 3
          ? 'offer_discount'
          : 'send_feature_highlight',
    })),
  });
}));

// POST /commerce/trial/nudges/:nudgeId/track - Track nudge interactions
router.post('/nudges/:nudgeId/track', asyncHandler(async (req: Request, res: Response) => {
  const { nudgeId } = req.params;
  const { tenantId, userId, action } = req.body;

  if (!tenantId || !userId || !action) {
    return res.status(400).json({ error: 'tenantId, userId, and action are required' });
  }

  const validActions = ['sent', 'opened', 'clicked', 'converted', 'dismissed'];
  if (!validActions.includes(action)) {
    return res.status(400).json({ error: `Invalid action. Must be one of: ${validActions.join(', ')}` });
  }

  const timestamp = new Date().toISOString();

  // Update nudge stats
  await docClient.send(new UpdateCommand({
    TableName: TABLE_NAME,
    Key: {
      pk: `TENANT#${tenantId}#NUDGES`,
      sk: `NUDGE#${nudgeId}`,
    },
    UpdateExpression: `SET stats.${action} = if_not_exists(stats.${action}, :zero) + :one, updatedAt = :updated`,
    ExpressionAttributeValues: {
      ':zero': 0,
      ':one': 1,
      ':updated': timestamp,
    },
  }));

  // Record individual interaction
  await docClient.send(new PutCommand({
    TableName: TABLE_NAME,
    Item: {
      pk: `TENANT#${tenantId}#NUDGE_INTERACTION#${uuidv4()}`,
      sk: 'INTERACTION',
      gsi1pk: `TENANT#${tenantId}#NUDGE#${nudgeId}#INTERACTIONS`,
      gsi1sk: timestamp,
      nudgeId,
      userId,
      action,
      timestamp,
    },
  }));

  return res.json({
    nudgeId,
    userId,
    action,
    trackedAt: timestamp,
  });
}));

export const trialRoutes = router;
