import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  QueryCommand,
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
const LeadScoreRequestSchema = z.object({
  tenantId: z.string(),
  leadId: z.string(),
  features: z.object({
    companySize: z.enum(['startup', 'small', 'medium', 'enterprise']).optional(),
    industry: z.string().optional(),
    jobTitle: z.string().optional(),
    engagementScore: z.number().min(0).max(100).optional(),
    websiteVisits: z.number().min(0).optional(),
    emailOpens: z.number().min(0).optional(),
    emailClicks: z.number().min(0).optional(),
    contentDownloads: z.number().min(0).optional(),
    demoRequested: z.boolean().optional(),
    pricingPageViews: z.number().min(0).optional(),
    trialStarted: z.boolean().optional(),
    daysSinceFirstTouch: z.number().min(0).optional(),
    daysSinceLastActivity: z.number().min(0).optional(),
    socialEngagement: z.number().min(0).optional(),
    referralSource: z.string().optional(),
    formSubmissions: z.number().min(0).optional(),
  }),
  metadata: z.record(z.any()).optional(),
});

const BatchScoreRequestSchema = z.object({
  tenantId: z.string(),
  leads: z.array(z.object({
    leadId: z.string(),
    features: z.record(z.any()),
  })).max(100),
});

const ScoringModelSchema = z.object({
  tenantId: z.string(),
  name: z.string(),
  type: z.enum(['rule_based', 'ml_classification', 'ml_regression']),
  config: z.object({
    weights: z.record(z.number()).optional(),
    thresholds: z.object({
      hot: z.number(),
      warm: z.number(),
      cold: z.number(),
    }).optional(),
    endpointName: z.string().optional(),
  }),
  enabled: z.boolean().default(true),
});

// Error handler helper
const asyncHandler = (fn: Function) => (req: Request, res: Response, next: NextFunction) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

// Rule-based scoring function
const calculateRuleBasedScore = (features: Record<string, any>, weights: Record<string, number>): number => {
  let score = 0;
  let maxScore = 0;

  const defaultWeights: Record<string, number> = {
    companySize_enterprise: 20,
    companySize_medium: 15,
    companySize_small: 10,
    companySize_startup: 5,
    demoRequested: 25,
    trialStarted: 20,
    pricingPageViews: 15,
    emailClicks: 10,
    emailOpens: 5,
    websiteVisits: 8,
    contentDownloads: 12,
    formSubmissions: 15,
    socialEngagement: 5,
  };

  const appliedWeights = { ...defaultWeights, ...weights };

  // Company size scoring
  if (features.companySize) {
    const sizeKey = `companySize_${features.companySize}`;
    score += appliedWeights[sizeKey] || 0;
    maxScore += appliedWeights.companySize_enterprise;
  }

  // Boolean features
  if (features.demoRequested) {
    score += appliedWeights.demoRequested;
  }
  maxScore += appliedWeights.demoRequested;

  if (features.trialStarted) {
    score += appliedWeights.trialStarted;
  }
  maxScore += appliedWeights.trialStarted;

  // Numeric features (normalized)
  if (features.pricingPageViews > 0) {
    score += Math.min(features.pricingPageViews / 5, 1) * appliedWeights.pricingPageViews;
  }
  maxScore += appliedWeights.pricingPageViews;

  if (features.emailClicks > 0) {
    score += Math.min(features.emailClicks / 10, 1) * appliedWeights.emailClicks;
  }
  maxScore += appliedWeights.emailClicks;

  if (features.emailOpens > 0) {
    score += Math.min(features.emailOpens / 20, 1) * appliedWeights.emailOpens;
  }
  maxScore += appliedWeights.emailOpens;

  if (features.websiteVisits > 0) {
    score += Math.min(features.websiteVisits / 10, 1) * appliedWeights.websiteVisits;
  }
  maxScore += appliedWeights.websiteVisits;

  if (features.contentDownloads > 0) {
    score += Math.min(features.contentDownloads / 5, 1) * appliedWeights.contentDownloads;
  }
  maxScore += appliedWeights.contentDownloads;

  if (features.formSubmissions > 0) {
    score += Math.min(features.formSubmissions / 3, 1) * appliedWeights.formSubmissions;
  }
  maxScore += appliedWeights.formSubmissions;

  // Recency decay
  if (features.daysSinceLastActivity !== undefined) {
    const recencyMultiplier = Math.max(0, 1 - features.daysSinceLastActivity / 30);
    score *= 0.7 + 0.3 * recencyMultiplier;
  }

  // Normalize to 0-100
  return maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
};

// Classify lead based on score
const classifyLead = (score: number, thresholds = { hot: 70, warm: 40, cold: 0 }): string => {
  if (score >= thresholds.hot) return 'hot';
  if (score >= thresholds.warm) return 'warm';
  return 'cold';
};

// POST /ai/leads/score - Score a single lead
router.post('/score', asyncHandler(async (req: Request, res: Response) => {
  const validation = LeadScoreRequestSchema.safeParse(req.body);
  if (!validation.success) {
    res.status(400).json({ error: 'Invalid request', details: validation.error.errors }); return;
  }

  const { tenantId, leadId, features, metadata } = validation.data;
  const timestamp = new Date().toISOString();

  // Get scoring model config
  const modelResult = await docClient.send(new GetCommand({
    TableName: TABLE_NAME,
    Key: {
      pk: `TENANT#${tenantId}#SCORING`,
      sk: 'MODEL#active',
    },
  }));

  const modelConfig = modelResult.Item || {
    type: 'rule_based',
    config: { weights: {}, thresholds: { hot: 70, warm: 40, cold: 0 } },
  };

  let score: number;
  let confidence: number;
  let method: string;

  if (modelConfig.type === 'ml_classification' || modelConfig.type === 'ml_regression') {
    // Use SageMaker endpoint for ML-based scoring
    try {
      const endpointName = modelConfig.config.endpointName || 'lead-scoring-endpoint';
      const response = await sagemakerClient.send(new InvokeEndpointCommand({
        EndpointName: endpointName,
        ContentType: 'application/json',
        Body: JSON.stringify({ features }),
      }));

      const result = JSON.parse(new TextDecoder().decode(response.Body));
      score = Math.round(result.score * 100);
      confidence = result.confidence || 0.85;
      method = 'ml';
    } catch (error) {
      // Fallback to rule-based if ML fails
      logger.warn('ML scoring failed, falling back to rule-based', { error });
      score = calculateRuleBasedScore(features, modelConfig.config.weights || {});
      confidence = 0.7;
      method = 'rule_based_fallback';
    }
  } else {
    // Rule-based scoring
    score = calculateRuleBasedScore(features, modelConfig.config.weights || {});
    confidence = 0.8;
    method = 'rule_based';
  }

  const classification = classifyLead(score, modelConfig.config.thresholds);

  // Store score result
  const scoreId = uuidv4();
  await docClient.send(new PutCommand({
    TableName: TABLE_NAME,
    Item: {
      pk: `TENANT#${tenantId}#LEAD#${leadId}`,
      sk: `SCORE#${timestamp}`,
      gsi1pk: `TENANT#${tenantId}#SCORES`,
      gsi1sk: `${classification}#${score}#${leadId}`,
      scoreId,
      leadId,
      tenantId,
      score,
      classification,
      confidence,
      method,
      features,
      metadata: metadata || {},
      createdAt: timestamp,
    },
  }));

  // Update current score for lead
  await docClient.send(new PutCommand({
    TableName: TABLE_NAME,
    Item: {
      pk: `TENANT#${tenantId}#LEAD#${leadId}`,
      sk: 'SCORE#current',
      leadId,
      tenantId,
      score,
      classification,
      confidence,
      method,
      lastUpdated: timestamp,
    },
  }));

  logger.info('Lead scored', { leadId, score, classification, method });

  res.json({
    leadId,
    score,
    classification,
    confidence,
    method,
    factors: {
      positive: Object.entries(features)
        .filter(([_, v]) => v && v !== 0)
        .map(([k]) => k),
      suggestions: score < 70 ? [
        'Encourage demo request',
        'Send personalized content',
        'Increase engagement touchpoints',
      ] : [],
    },
    scoredAt: timestamp,
  });
}));

// POST /ai/leads/score/batch - Score multiple leads
router.post('/score/batch', asyncHandler(async (req: Request, res: Response) => {
  const validation = BatchScoreRequestSchema.safeParse(req.body);
  if (!validation.success) {
    res.status(400).json({ error: 'Invalid request', details: validation.error.errors }); return;
  }

  const { tenantId, leads } = validation.data;
  const timestamp = new Date().toISOString();

  // Get scoring model config
  const modelResult = await docClient.send(new GetCommand({
    TableName: TABLE_NAME,
    Key: {
      pk: `TENANT#${tenantId}#SCORING`,
      sk: 'MODEL#active',
    },
  }));

  const modelConfig = modelResult.Item || {
    type: 'rule_based',
    config: { weights: {}, thresholds: { hot: 70, warm: 40, cold: 0 } },
  };

  const results = await Promise.all(leads.map(async (lead) => {
    const score = calculateRuleBasedScore(lead.features, modelConfig.config.weights || {});
    const classification = classifyLead(score, modelConfig.config.thresholds);

    // Store score
    await docClient.send(new PutCommand({
      TableName: TABLE_NAME,
      Item: {
        pk: `TENANT#${tenantId}#LEAD#${lead.leadId}`,
        sk: 'SCORE#current',
        leadId: lead.leadId,
        tenantId,
        score,
        classification,
        confidence: 0.8,
        method: 'rule_based',
        lastUpdated: timestamp,
      },
    }));

    return {
      leadId: lead.leadId,
      score,
      classification,
    };
  }));

  const summary = {
    hot: results.filter(r => r.classification === 'hot').length,
    warm: results.filter(r => r.classification === 'warm').length,
    cold: results.filter(r => r.classification === 'cold').length,
  };

  logger.info('Batch scoring completed', { tenantId, total: leads.length, summary });

  res.json({
    tenantId,
    total: leads.length,
    summary,
    results,
    scoredAt: timestamp,
  });
}));

// GET /ai/leads/:leadId/score - Get current score for a lead
router.get('/:leadId/score', asyncHandler(async (req: Request, res: Response) => {
  const { leadId } = req.params;
  const tenantId = req.query.tenantId as string;

  if (!tenantId) {
    res.status(400).json({ error: 'tenantId is required' }); return;
  }

  const result = await docClient.send(new GetCommand({
    TableName: TABLE_NAME,
    Key: {
      pk: `TENANT#${tenantId}#LEAD#${leadId}`,
      sk: 'SCORE#current',
    },
  }));

  if (!result.Item) {
    res.status(404).json({ error: 'Score not found for this lead' }); return;
  }

  res.json({
    leadId: result.Item.leadId,
    score: result.Item.score,
    classification: result.Item.classification,
    confidence: result.Item.confidence,
    method: result.Item.method,
    lastUpdated: result.Item.lastUpdated,
  });
}));

// GET /ai/leads/:leadId/score/history - Get score history for a lead
router.get('/:leadId/score/history', asyncHandler(async (req: Request, res: Response) => {
  const { leadId } = req.params;
  const tenantId = req.query.tenantId as string;
  const limit = parseInt(req.query.limit as string) || 20;

  if (!tenantId) {
    res.status(400).json({ error: 'tenantId is required' }); return;
  }

  const result = await docClient.send(new QueryCommand({
    TableName: TABLE_NAME,
    KeyConditionExpression: 'pk = :pk AND begins_with(sk, :sk)',
    ExpressionAttributeValues: {
      ':pk': `TENANT#${tenantId}#LEAD#${leadId}`,
      ':sk': 'SCORE#',
    },
    ScanIndexForward: false,
    Limit: limit + 1, // +1 to exclude 'current'
  }));

  const history = (result.Items || [])
    .filter(item => item.sk !== 'SCORE#current')
    .map(item => ({
      scoreId: item.scoreId,
      score: item.score,
      classification: item.classification,
      confidence: item.confidence,
      method: item.method,
      scoredAt: item.createdAt,
    }));

  res.json({
    leadId,
    history,
    total: history.length,
  });
}));

// GET /ai/leads/leaderboard - Get top scored leads
router.get('/leaderboard', asyncHandler(async (req: Request, res: Response) => {
  const tenantId = req.query.tenantId as string;
  const classification = req.query.classification as string || 'hot';
  const limit = parseInt(req.query.limit as string) || 20;

  if (!tenantId) {
    res.status(400).json({ error: 'tenantId is required' }); return;
  }

  const result = await docClient.send(new QueryCommand({
    TableName: TABLE_NAME,
    IndexName: 'gsi1',
    KeyConditionExpression: 'gsi1pk = :pk AND begins_with(gsi1sk, :sk)',
    ExpressionAttributeValues: {
      ':pk': `TENANT#${tenantId}#SCORES`,
      ':sk': `${classification}#`,
    },
    ScanIndexForward: false,
    Limit: limit,
  }));

  const leads = (result.Items || []).map(item => ({
    leadId: item.leadId,
    score: item.score,
    classification: item.classification,
    confidence: item.confidence,
    scoredAt: item.createdAt,
  }));

  res.json({
    tenantId,
    classification,
    leads,
    total: leads.length,
  });
}));

// POST /ai/leads/models - Create/update scoring model
router.post('/models', asyncHandler(async (req: Request, res: Response) => {
  const validation = ScoringModelSchema.safeParse(req.body);
  if (!validation.success) {
    res.status(400).json({ error: 'Invalid request', details: validation.error.errors }); return;
  }

  const data = validation.data;
  const modelId = uuidv4();
  const timestamp = new Date().toISOString();

  // Save new model version
  await docClient.send(new PutCommand({
    TableName: TABLE_NAME,
    Item: {
      pk: `TENANT#${data.tenantId}#SCORING`,
      sk: `MODEL#${modelId}`,
      gsi1pk: `TENANT#${data.tenantId}#MODELS`,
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

  // If enabled, set as active model
  if (data.enabled) {
    await docClient.send(new PutCommand({
      TableName: TABLE_NAME,
      Item: {
        pk: `TENANT#${data.tenantId}#SCORING`,
        sk: 'MODEL#active',
        modelId,
        name: data.name,
        type: data.type,
        config: data.config,
        activatedAt: timestamp,
      },
    }));
  }

  logger.info('Scoring model created', { modelId, type: data.type });

  res.status(201).json({
    modelId,
    name: data.name,
    type: data.type,
    enabled: data.enabled,
    createdAt: timestamp,
  });
}));

// GET /ai/leads/models - List scoring models
router.get('/models', asyncHandler(async (req: Request, res: Response) => {
  const tenantId = req.query.tenantId as string;

  if (!tenantId) {
    res.status(400).json({ error: 'tenantId is required' }); return;
  }

  const result = await docClient.send(new QueryCommand({
    TableName: TABLE_NAME,
    IndexName: 'gsi1',
    KeyConditionExpression: 'gsi1pk = :pk',
    ExpressionAttributeValues: {
      ':pk': `TENANT#${tenantId}#MODELS`,
    },
    ScanIndexForward: false,
  }));

  // Get active model
  const activeResult = await docClient.send(new GetCommand({
    TableName: TABLE_NAME,
    Key: {
      pk: `TENANT#${tenantId}#SCORING`,
      sk: 'MODEL#active',
    },
  }));

  const activeModelId = activeResult.Item?.modelId;

  const models = (result.Items || []).map(item => ({
    modelId: item.modelId,
    name: item.name,
    type: item.type,
    config: item.config,
    enabled: item.enabled,
    isActive: item.modelId === activeModelId,
    createdAt: item.createdAt,
  }));

  res.json({
    tenantId,
    models,
    activeModelId,
    total: models.length,
  });
}));

export const leadScoringRoutes = router;
