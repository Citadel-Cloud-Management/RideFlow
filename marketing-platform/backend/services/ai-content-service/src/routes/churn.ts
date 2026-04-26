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
import { SageMakerRuntimeClient, InvokeEndpointCommand } from '@aws-sdk/client-sagemaker-runtime';
import { v4 as uuidv4 } from 'uuid';
import logger from '../utils/logger';

const router = Router();

const dynamoClient = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(dynamoClient);
const sagemakerClient = new SageMakerRuntimeClient({});
const TABLE_NAME = process.env.DYNAMODB_TABLE || 'ai-content-service-table';

// Schemas
const ChurnPredictionRequestSchema = z.object({
  tenantId: z.string(),
  userId: z.string(),
  features: z.object({
    subscriptionPlan: z.string().optional(),
    subscriptionAgeMonths: z.number().min(0).optional(),
    monthlySpend: z.number().min(0).optional(),
    loginFrequencyLast30Days: z.number().min(0).optional(),
    loginFrequencyLast7Days: z.number().min(0).optional(),
    featureUsageScore: z.number().min(0).max(100).optional(),
    supportTicketsLast90Days: z.number().min(0).optional(),
    supportSatisfactionScore: z.number().min(0).max(5).optional(),
    daysSinceLastLogin: z.number().min(0).optional(),
    paymentFailuresLast90Days: z.number().min(0).optional(),
    contractRenewalDays: z.number().optional(),
    npsScore: z.number().min(-100).max(100).optional(),
    teamSize: z.number().min(1).optional(),
    integrationCount: z.number().min(0).optional(),
    apiUsageTrend: z.enum(['increasing', 'stable', 'decreasing']).optional(),
    hasActiveProject: z.boolean().optional(),
  }),
  metadata: z.record(z.any()).optional(),
});

const BatchChurnRequestSchema = z.object({
  tenantId: z.string(),
  users: z.array(z.object({
    userId: z.string(),
    features: z.record(z.any()),
  })).max(100),
});

const ChurnInterventionSchema = z.object({
  tenantId: z.string(),
  userId: z.string(),
  interventionType: z.enum([
    'discount_offer',
    'feature_education',
    'account_review',
    'success_call',
    'upgrade_offer',
    'feedback_request',
    'reengagement_email',
    'custom',
  ]),
  details: z.object({
    discountPercent: z.number().optional(),
    discountDuration: z.string().optional(),
    message: z.string().optional(),
    scheduledFor: z.string().optional(),
    assignedTo: z.string().optional(),
  }).optional(),
  notes: z.string().optional(),
});

const ChurnModelConfigSchema = z.object({
  tenantId: z.string(),
  name: z.string(),
  type: z.enum(['rule_based', 'ml_model']),
  config: z.object({
    weights: z.record(z.number()).optional(),
    thresholds: z.object({
      high: z.number(),
      medium: z.number(),
      low: z.number(),
    }).optional(),
    endpointName: z.string().optional(),
  }),
  enabled: z.boolean().default(true),
});

// Error handler helper
const asyncHandler = (fn: Function) => (req: Request, res: Response, next: NextFunction) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

// Calculate churn risk using rules
const calculateChurnRisk = (features: Record<string, any>, weights: Record<string, number>): { probability: number; factors: string[] } => {
  const riskFactors: string[] = [];
  let riskScore = 0;

  const defaultWeights: Record<string, number> = {
    daysSinceLastLogin: 25,
    loginFrequencyDecline: 20,
    supportTicketsHigh: 15,
    supportSatisfactionLow: 15,
    paymentFailures: 20,
    lowFeatureUsage: 15,
    npsDetractor: 15,
    contractEndingSoon: 10,
    apiUsageDecline: 10,
    noActiveProject: 10,
  };

  const appliedWeights = { ...defaultWeights, ...weights };

  // Days since last login
  if (features.daysSinceLastLogin !== undefined) {
    if (features.daysSinceLastLogin >= 14) {
      riskScore += appliedWeights.daysSinceLastLogin;
      riskFactors.push('Inactive for 14+ days');
    } else if (features.daysSinceLastLogin >= 7) {
      riskScore += appliedWeights.daysSinceLastLogin * 0.5;
      riskFactors.push('Reduced activity (7+ days since login)');
    }
  }

  // Login frequency decline
  if (features.loginFrequencyLast7Days !== undefined && features.loginFrequencyLast30Days !== undefined) {
    const weeklyAvg = features.loginFrequencyLast30Days / 4;
    if (features.loginFrequencyLast7Days < weeklyAvg * 0.5) {
      riskScore += appliedWeights.loginFrequencyDecline;
      riskFactors.push('Login frequency declined >50%');
    }
  }

  // Support tickets
  if (features.supportTicketsLast90Days !== undefined && features.supportTicketsLast90Days >= 5) {
    riskScore += appliedWeights.supportTicketsHigh;
    riskFactors.push('High support ticket volume');
  }

  // Support satisfaction
  if (features.supportSatisfactionScore !== undefined && features.supportSatisfactionScore < 3) {
    riskScore += appliedWeights.supportSatisfactionLow;
    riskFactors.push('Low support satisfaction');
  }

  // Payment failures
  if (features.paymentFailuresLast90Days !== undefined && features.paymentFailuresLast90Days > 0) {
    riskScore += appliedWeights.paymentFailures * Math.min(features.paymentFailuresLast90Days, 3) / 3;
    riskFactors.push('Recent payment failures');
  }

  // Feature usage
  if (features.featureUsageScore !== undefined && features.featureUsageScore < 30) {
    riskScore += appliedWeights.lowFeatureUsage;
    riskFactors.push('Low feature adoption');
  }

  // NPS score
  if (features.npsScore !== undefined && features.npsScore < 0) {
    riskScore += appliedWeights.npsDetractor;
    riskFactors.push('NPS detractor');
  }

  // Contract renewal
  if (features.contractRenewalDays !== undefined && features.contractRenewalDays <= 30) {
    riskScore += appliedWeights.contractEndingSoon;
    riskFactors.push('Contract ending soon');
  }

  // API usage trend
  if (features.apiUsageTrend === 'decreasing') {
    riskScore += appliedWeights.apiUsageDecline;
    riskFactors.push('Decreasing API usage');
  }

  // Active project
  if (features.hasActiveProject === false) {
    riskScore += appliedWeights.noActiveProject;
    riskFactors.push('No active project');
  }

  // Normalize to probability (0-1)
  const maxPossibleScore = Object.values(appliedWeights).reduce((a, b) => a + b, 0);
  const probability = Math.min(riskScore / maxPossibleScore, 1);

  return { probability, factors: riskFactors };
};

// Classify risk level
const classifyRisk = (probability: number, thresholds = { high: 0.7, medium: 0.4, low: 0 }): string => {
  if (probability >= thresholds.high) return 'high';
  if (probability >= thresholds.medium) return 'medium';
  return 'low';
};

// POST /ai/churn/predict - Predict churn for a single user
router.post('/predict', asyncHandler(async (req: Request, res: Response) => {
  const validation = ChurnPredictionRequestSchema.safeParse(req.body);
  if (!validation.success) {
    res.status(400).json({ error: 'Invalid request', details: validation.error.errors }); return;
  }

  const { tenantId, userId, features, metadata } = validation.data;
  const timestamp = new Date().toISOString();

  // Get model config
  const modelResult = await docClient.send(new GetCommand({
    TableName: TABLE_NAME,
    Key: {
      pk: `TENANT#${tenantId}#CHURN`,
      sk: 'MODEL#active',
    },
  }));

  const modelConfig = modelResult.Item || {
    type: 'rule_based',
    config: { weights: {}, thresholds: { high: 0.7, medium: 0.4, low: 0 } },
  };

  let probability: number;
  let factors: string[];
  let confidence: number;
  let method: string;

  if (modelConfig.type === 'ml_model' && modelConfig.config.endpointName) {
    try {
      const response = await sagemakerClient.send(new InvokeEndpointCommand({
        EndpointName: modelConfig.config.endpointName,
        ContentType: 'application/json',
        Body: JSON.stringify({ features }),
      }));

      const result = JSON.parse(new TextDecoder().decode(response.Body));
      probability = result.probability;
      factors = result.factors || [];
      confidence = result.confidence || 0.85;
      method = 'ml';
    } catch (error) {
      logger.warn('ML churn prediction failed, using rule-based', { error });
      const riskResult = calculateChurnRisk(features, modelConfig.config.weights || {});
      probability = riskResult.probability;
      factors = riskResult.factors;
      confidence = 0.7;
      method = 'rule_based_fallback';
    }
  } else {
    const riskResult = calculateChurnRisk(features, modelConfig.config.weights || {});
    probability = riskResult.probability;
    factors = riskResult.factors;
    confidence = 0.75;
    method = 'rule_based';
  }

  const riskLevel = classifyRisk(probability, modelConfig.config.thresholds);
  const predictionId = uuidv4();

  // Store prediction
  await docClient.send(new PutCommand({
    TableName: TABLE_NAME,
    Item: {
      pk: `TENANT#${tenantId}#USER#${userId}`,
      sk: `CHURN#${timestamp}`,
      gsi1pk: `TENANT#${tenantId}#CHURN_PREDICTIONS`,
      gsi1sk: `${riskLevel}#${Math.round(probability * 100)}#${userId}`,
      predictionId,
      userId,
      tenantId,
      probability: Math.round(probability * 100) / 100,
      riskLevel,
      factors,
      confidence,
      method,
      features,
      metadata: metadata || {},
      createdAt: timestamp,
    },
  }));

  // Update current prediction
  await docClient.send(new PutCommand({
    TableName: TABLE_NAME,
    Item: {
      pk: `TENANT#${tenantId}#USER#${userId}`,
      sk: 'CHURN#current',
      userId,
      tenantId,
      probability: Math.round(probability * 100) / 100,
      riskLevel,
      factors,
      confidence,
      method,
      lastUpdated: timestamp,
    },
  }));

  // Generate recommended interventions
  const interventions = [];
  if (riskLevel === 'high') {
    interventions.push(
      { type: 'success_call', priority: 'high', reason: 'High churn risk - immediate outreach needed' },
      { type: 'discount_offer', priority: 'medium', reason: 'Consider retention offer' },
    );
  } else if (riskLevel === 'medium') {
    interventions.push(
      { type: 'feature_education', priority: 'medium', reason: 'Increase product value perception' },
      { type: 'feedback_request', priority: 'low', reason: 'Understand concerns' },
    );
  }

  logger.info('Churn prediction completed', { userId, probability, riskLevel, method });

  res.json({
    userId,
    probability: Math.round(probability * 100) / 100,
    riskLevel,
    factors,
    confidence,
    method,
    recommendedInterventions: interventions,
    predictedAt: timestamp,
  });
}));

// POST /ai/churn/predict/batch - Batch predict churn
router.post('/predict/batch', asyncHandler(async (req: Request, res: Response) => {
  const validation = BatchChurnRequestSchema.safeParse(req.body);
  if (!validation.success) {
    res.status(400).json({ error: 'Invalid request', details: validation.error.errors }); return;
  }

  const { tenantId, users } = validation.data;
  const timestamp = new Date().toISOString();

  // Get model config
  const modelResult = await docClient.send(new GetCommand({
    TableName: TABLE_NAME,
    Key: {
      pk: `TENANT#${tenantId}#CHURN`,
      sk: 'MODEL#active',
    },
  }));

  const modelConfig = modelResult.Item || {
    type: 'rule_based',
    config: { weights: {}, thresholds: { high: 0.7, medium: 0.4, low: 0 } },
  };

  const results = await Promise.all(users.map(async (user) => {
    const riskResult = calculateChurnRisk(user.features, modelConfig.config.weights || {});
    const riskLevel = classifyRisk(riskResult.probability, modelConfig.config.thresholds);

    await docClient.send(new PutCommand({
      TableName: TABLE_NAME,
      Item: {
        pk: `TENANT#${tenantId}#USER#${user.userId}`,
        sk: 'CHURN#current',
        userId: user.userId,
        tenantId,
        probability: Math.round(riskResult.probability * 100) / 100,
        riskLevel,
        factors: riskResult.factors,
        confidence: 0.75,
        method: 'rule_based',
        lastUpdated: timestamp,
      },
    }));

    return {
      userId: user.userId,
      probability: Math.round(riskResult.probability * 100) / 100,
      riskLevel,
      factorCount: riskResult.factors.length,
    };
  }));

  const summary = {
    high: results.filter(r => r.riskLevel === 'high').length,
    medium: results.filter(r => r.riskLevel === 'medium').length,
    low: results.filter(r => r.riskLevel === 'low').length,
  };

  logger.info('Batch churn prediction completed', { tenantId, total: users.length, summary });

  res.json({
    tenantId,
    total: users.length,
    summary,
    results,
    predictedAt: timestamp,
  });
}));

// GET /ai/churn/:userId - Get current churn prediction
router.get('/:userId', asyncHandler(async (req: Request, res: Response) => {
  const { userId } = req.params;
  const tenantId = req.query.tenantId as string;

  if (!tenantId) {
    res.status(400).json({ error: 'tenantId is required' }); return;
  }

  const result = await docClient.send(new GetCommand({
    TableName: TABLE_NAME,
    Key: {
      pk: `TENANT#${tenantId}#USER#${userId}`,
      sk: 'CHURN#current',
    },
  }));

  if (!result.Item) {
    res.status(404).json({ error: 'No churn prediction found' }); return;
  }

  res.json({
    userId: result.Item.userId,
    probability: result.Item.probability,
    riskLevel: result.Item.riskLevel,
    factors: result.Item.factors,
    confidence: result.Item.confidence,
    method: result.Item.method,
    lastUpdated: result.Item.lastUpdated,
  });
}));

// GET /ai/churn/:userId/history - Get churn prediction history
router.get('/:userId/history', asyncHandler(async (req: Request, res: Response) => {
  const { userId } = req.params;
  const tenantId = req.query.tenantId as string;
  const limit = parseInt(req.query.limit as string) || 20;

  if (!tenantId) {
    res.status(400).json({ error: 'tenantId is required' }); return;
  }

  const result = await docClient.send(new QueryCommand({
    TableName: TABLE_NAME,
    KeyConditionExpression: 'pk = :pk AND begins_with(sk, :sk)',
    ExpressionAttributeValues: {
      ':pk': `TENANT#${tenantId}#USER#${userId}`,
      ':sk': 'CHURN#',
    },
    ScanIndexForward: false,
    Limit: limit + 1,
  }));

  const history = (result.Items || [])
    .filter(item => item.sk !== 'CHURN#current')
    .map(item => ({
      predictionId: item.predictionId,
      probability: item.probability,
      riskLevel: item.riskLevel,
      factors: item.factors,
      predictedAt: item.createdAt,
    }));

  res.json({
    userId,
    history,
    total: history.length,
  });
}));

// GET /ai/churn/at-risk - Get users at high churn risk
router.get('/at-risk/list', asyncHandler(async (req: Request, res: Response) => {
  const tenantId = req.query.tenantId as string;
  const riskLevel = req.query.riskLevel as string || 'high';
  const limit = parseInt(req.query.limit as string) || 50;

  if (!tenantId) {
    res.status(400).json({ error: 'tenantId is required' }); return;
  }

  const result = await docClient.send(new QueryCommand({
    TableName: TABLE_NAME,
    IndexName: 'gsi1',
    KeyConditionExpression: 'gsi1pk = :pk AND begins_with(gsi1sk, :sk)',
    ExpressionAttributeValues: {
      ':pk': `TENANT#${tenantId}#CHURN_PREDICTIONS`,
      ':sk': `${riskLevel}#`,
    },
    ScanIndexForward: false,
    Limit: limit,
  }));

  const users = (result.Items || []).map(item => ({
    userId: item.userId,
    probability: item.probability,
    riskLevel: item.riskLevel,
    factors: item.factors,
    predictedAt: item.createdAt,
  }));

  res.json({
    tenantId,
    riskLevel,
    users,
    total: users.length,
  });
}));

// POST /ai/churn/interventions - Record an intervention
router.post('/interventions', asyncHandler(async (req: Request, res: Response) => {
  const validation = ChurnInterventionSchema.safeParse(req.body);
  if (!validation.success) {
    res.status(400).json({ error: 'Invalid request', details: validation.error.errors }); return;
  }

  const data = validation.data;
  const interventionId = uuidv4();
  const timestamp = new Date().toISOString();

  await docClient.send(new PutCommand({
    TableName: TABLE_NAME,
    Item: {
      pk: `TENANT#${data.tenantId}#USER#${data.userId}`,
      sk: `INTERVENTION#${interventionId}`,
      gsi1pk: `TENANT#${data.tenantId}#INTERVENTIONS`,
      gsi1sk: `${data.interventionType}#${timestamp}`,
      interventionId,
      userId: data.userId,
      tenantId: data.tenantId,
      type: data.interventionType,
      details: data.details || {},
      notes: data.notes,
      status: 'pending',
      outcome: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  }));

  logger.info('Intervention recorded', { interventionId, userId: data.userId, type: data.interventionType });

  res.status(201).json({
    interventionId,
    userId: data.userId,
    type: data.interventionType,
    status: 'pending',
    createdAt: timestamp,
  });
}));

// PUT /ai/churn/interventions/:interventionId - Update intervention outcome
router.put('/interventions/:interventionId', asyncHandler(async (req: Request, res: Response) => {
  const { interventionId } = req.params;
  const { tenantId, userId, status, outcome, notes } = req.body;

  if (!tenantId || !userId) {
    res.status(400).json({ error: 'tenantId and userId are required' }); return;
  }

  const timestamp = new Date().toISOString();

  await docClient.send(new UpdateCommand({
    TableName: TABLE_NAME,
    Key: {
      pk: `TENANT#${tenantId}#USER#${userId}`,
      sk: `INTERVENTION#${interventionId}`,
    },
    UpdateExpression: 'SET #status = :status, outcome = :outcome, notes = :notes, updatedAt = :updated',
    ExpressionAttributeNames: {
      '#status': 'status',
    },
    ExpressionAttributeValues: {
      ':status': status,
      ':outcome': outcome,
      ':notes': notes,
      ':updated': timestamp,
    },
    ConditionExpression: 'attribute_exists(pk)',
  }));

  res.json({
    interventionId,
    status,
    outcome,
    updatedAt: timestamp,
  });
}));

// GET /ai/churn/:userId/interventions - Get interventions for a user
router.get('/:userId/interventions', asyncHandler(async (req: Request, res: Response) => {
  const { userId } = req.params;
  const tenantId = req.query.tenantId as string;

  if (!tenantId) {
    res.status(400).json({ error: 'tenantId is required' }); return;
  }

  const result = await docClient.send(new QueryCommand({
    TableName: TABLE_NAME,
    KeyConditionExpression: 'pk = :pk AND begins_with(sk, :sk)',
    ExpressionAttributeValues: {
      ':pk': `TENANT#${tenantId}#USER#${userId}`,
      ':sk': 'INTERVENTION#',
    },
    ScanIndexForward: false,
  }));

  const interventions = (result.Items || []).map(item => ({
    interventionId: item.interventionId,
    type: item.type,
    details: item.details,
    status: item.status,
    outcome: item.outcome,
    notes: item.notes,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  }));

  res.json({
    userId,
    interventions,
    total: interventions.length,
  });
}));

// POST /ai/churn/models - Create churn prediction model config
router.post('/models', asyncHandler(async (req: Request, res: Response) => {
  const validation = ChurnModelConfigSchema.safeParse(req.body);
  if (!validation.success) {
    res.status(400).json({ error: 'Invalid request', details: validation.error.errors }); return;
  }

  const data = validation.data;
  const modelId = uuidv4();
  const timestamp = new Date().toISOString();

  await docClient.send(new PutCommand({
    TableName: TABLE_NAME,
    Item: {
      pk: `TENANT#${data.tenantId}#CHURN`,
      sk: `MODEL#${modelId}`,
      gsi1pk: `TENANT#${data.tenantId}#CHURN_MODELS`,
      gsi1sk: timestamp,
      modelId,
      tenantId: data.tenantId,
      name: data.name,
      type: data.type,
      config: data.config,
      enabled: data.enabled,
      createdAt: timestamp,
    },
  }));

  if (data.enabled) {
    await docClient.send(new PutCommand({
      TableName: TABLE_NAME,
      Item: {
        pk: `TENANT#${data.tenantId}#CHURN`,
        sk: 'MODEL#active',
        modelId,
        name: data.name,
        type: data.type,
        config: data.config,
        activatedAt: timestamp,
      },
    }));
  }

  logger.info('Churn model created', { modelId, type: data.type });

  res.status(201).json({
    modelId,
    name: data.name,
    type: data.type,
    enabled: data.enabled,
    createdAt: timestamp,
  });
}));

export const churnRoutes = router;
