import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { createHash } from 'crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  UpdateCommand,
  QueryCommand,
  DeleteCommand,
} from '@aws-sdk/lib-dynamodb';
import { logger } from '../utils/logger';
import { asyncHandler, NotFoundError, ValidationError, ConflictError } from '../middleware/errorHandler';

const router = Router();

const dynamoClient = new DynamoDBClient({
  region: process.env.AWS_REGION || 'us-east-1',
});
const docClient = DynamoDBDocumentClient.from(dynamoClient);

const EXPERIMENTS_TABLE = process.env.EXPERIMENTS_TABLE || 'personalization-experiments';
const ASSIGNMENTS_TABLE = process.env.ASSIGNMENTS_TABLE || 'personalization-assignments';

// Schemas
const variantSchema = z.object({
  variantId: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  weight: z.number().min(0).max(100),
  isControl: z.boolean().default(false),
  payload: z.record(z.unknown()).optional(),
});

const createExperimentSchema = z.object({
  tenantId: z.string().min(1),
  name: z.string().min(1).max(255),
  description: z.string().optional(),
  hypothesis: z.string().optional(),
  type: z.enum(['ab', 'multivariate', 'feature_rollout', 'holdout']).default('ab'),
  variants: z.array(variantSchema).min(2),
  targetingRules: z.object({
    segments: z.array(z.string()).optional(),
    percentageOfTraffic: z.number().min(0).max(100).default(100),
    conditions: z.array(z.object({
      field: z.string(),
      operator: z.string(),
      value: z.unknown(),
    })).optional(),
  }).optional(),
  metrics: z.object({
    primary: z.string(),
    secondary: z.array(z.string()).optional(),
  }),
  schedule: z.object({
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    autoConclusion: z.boolean().default(false),
    minimumSampleSize: z.number().optional(),
    significanceLevel: z.number().min(0).max(1).default(0.95),
  }).optional(),
  status: z.enum(['draft', 'running', 'paused', 'concluded']).default('draft'),
  metadata: z.record(z.unknown()).optional(),
});

const updateExperimentSchema = createExperimentSchema.partial().omit({ tenantId: true });

const assignmentSchema = z.object({
  userId: z.string().min(1),
  tenantId: z.string().min(1),
  experimentId: z.string().min(1),
  context: z.record(z.unknown()).optional(),
  forceVariant: z.string().optional(),
});

// Deterministic hashing for consistent bucket assignment
function hashUserToExperiment(userId: string, experimentId: string, salt: string = 'exp'): number {
  const hash = createHash('sha256')
    .update(`${salt}:${experimentId}:${userId}`)
    .digest('hex');
  // Use first 8 hex chars (32 bits) for bucketing
  const hashValue = parseInt(hash.substring(0, 8), 16);
  return (hashValue / 0xffffffff) * 100; // Returns 0-100
}

function assignVariant(
  userId: string,
  experiment: Record<string, unknown>,
  forceVariant?: string
): { variantId: string; name: string; isControl: boolean; payload?: Record<string, unknown> } {
  const variants = experiment.variants as Array<{
    variantId: string;
    name: string;
    weight: number;
    isControl: boolean;
    payload?: Record<string, unknown>;
  }>;

  // If force variant is specified, use it
  if (forceVariant) {
    const forced = variants.find(v => v.variantId === forceVariant);
    if (forced) {
      return {
        variantId: forced.variantId,
        name: forced.name,
        isControl: forced.isControl,
        payload: forced.payload,
      };
    }
  }

  // Get deterministic bucket (0-100)
  const bucket = hashUserToExperiment(userId, experiment.experimentId as string);

  // Check if user falls within traffic percentage
  const trafficPercentage = (experiment.targetingRules as Record<string, unknown>)?.percentageOfTraffic as number || 100;
  if (bucket >= trafficPercentage) {
    // User not in experiment, return control
    const control = variants.find(v => v.isControl);
    if (control) {
      return {
        variantId: control.variantId,
        name: control.name,
        isControl: true,
        payload: control.payload,
      };
    }
  }

  // Normalize weights
  const totalWeight = variants.reduce((sum, v) => sum + v.weight, 0);
  const normalizedBucket = bucket * (totalWeight / 100);

  // Assign to variant based on cumulative weights
  let cumulative = 0;
  for (const variant of variants) {
    cumulative += variant.weight;
    if (normalizedBucket < cumulative) {
      return {
        variantId: variant.variantId,
        name: variant.name,
        isControl: variant.isControl,
        payload: variant.payload,
      };
    }
  }

  // Fallback to last variant
  const lastVariant = variants[variants.length - 1];
  if (!lastVariant) {
    return {
      variantId: 'control',
      name: 'Control',
      isControl: true,
      payload: undefined,
    };
  }
  return {
    variantId: lastVariant.variantId,
    name: lastVariant.name,
    isControl: lastVariant.isControl,
    payload: lastVariant.payload,
  };
}

// Create experiment
router.post(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const data = createExperimentSchema.parse(req.body);
    const experimentId = uuidv4();
    const now = new Date().toISOString();

    // Validate variant weights sum to 100
    const totalWeight = data.variants.reduce((sum, v) => sum + v.weight, 0);
    if (Math.abs(totalWeight - 100) > 0.01) {
      throw new ValidationError(`Variant weights must sum to 100, got ${totalWeight}`);
    }

    // Ensure exactly one control variant
    const controlCount = data.variants.filter(v => v.isControl).length;
    if (controlCount !== 1) {
      throw new ValidationError('Exactly one variant must be marked as control');
    }

    const experiment = {
      experimentId,
      pk: `TENANT#${data.tenantId}`,
      sk: `EXPERIMENT#${experimentId}`,
      ...data,
      results: {
        totalAssignments: 0,
        variantCounts: data.variants.reduce((acc, v) => {
          acc[v.variantId] = 0;
          return acc;
        }, {} as Record<string, number>),
        conversions: {},
        statistics: null,
      },
      createdAt: now,
      updatedAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: EXPERIMENTS_TABLE,
        Item: experiment,
        ConditionExpression: 'attribute_not_exists(pk)',
      })
    );

    logger.info('Experiment created', {
      experimentId,
      name: data.name,
      tenantId: data.tenantId,
      type: data.type,
    });

    res.status(201).json({
      success: true,
      data: experiment,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// List experiments
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query.tenantId as string;
    const status = req.query.status as string;
    const limit = parseInt(req.query.limit as string) || 50;
    const cursor = req.query.cursor as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const params: Record<string, unknown> = {
      TableName: EXPERIMENTS_TABLE,
      KeyConditionExpression: 'pk = :pk AND begins_with(sk, :skPrefix)',
      ExpressionAttributeValues: {
        ':pk': `TENANT#${tenantId}`,
        ':skPrefix': 'EXPERIMENT#',
      },
      Limit: limit,
    };

    if (status) {
      params.FilterExpression = '#status = :status';
      params.ExpressionAttributeNames = { '#status': 'status' };
      (params.ExpressionAttributeValues as Record<string, unknown>)[':status'] = status;
    }

    if (cursor) {
      params.ExclusiveStartKey = JSON.parse(Buffer.from(cursor, 'base64').toString());
    }

    const result = await docClient.send(new QueryCommand(params as never));

    const nextCursor = result.LastEvaluatedKey
      ? Buffer.from(JSON.stringify(result.LastEvaluatedKey)).toString('base64')
      : null;

    res.json({
      success: true,
      data: result.Items || [],
      pagination: {
        total: result.Count || 0,
        nextCursor,
        limit,
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Get experiment by ID
router.get(
  '/:experimentId',
  asyncHandler(async (req: Request, res: Response) => {
    const { experimentId } = req.params;
    const tenantId = req.query.tenantId as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const result = await docClient.send(
      new GetCommand({
        TableName: EXPERIMENTS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `EXPERIMENT#${experimentId}`,
        },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('Experiment');
    }

    res.json({
      success: true,
      data: result.Item,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Update experiment
router.put(
  '/:experimentId',
  asyncHandler(async (req: Request, res: Response) => {
    const { experimentId } = req.params;
    const tenantId = req.query.tenantId as string;
    const data = updateExperimentSchema.parse(req.body);

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    // Get existing experiment
    const existingResult = await docClient.send(
      new GetCommand({
        TableName: EXPERIMENTS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `EXPERIMENT#${experimentId}`,
        },
      })
    );

    if (!existingResult.Item) {
      throw new NotFoundError('Experiment');
    }

    // Cannot modify running experiment significantly
    if (existingResult.Item.status === 'running' && data.variants) {
      throw new ConflictError('Cannot modify variants of a running experiment');
    }

    const updateExpressions: string[] = ['#updatedAt = :updatedAt'];
    const expressionAttributeNames: Record<string, string> = { '#updatedAt': 'updatedAt' };
    const expressionAttributeValues: Record<string, unknown> = {
      ':updatedAt': new Date().toISOString(),
    };

    Object.entries(data).forEach(([key, value]) => {
      if (value !== undefined) {
        if (key === 'status') {
          updateExpressions.push('#expStatus = :expStatus');
          expressionAttributeNames['#expStatus'] = 'status';
          expressionAttributeValues[':expStatus'] = value;
        } else if (key === 'type') {
          updateExpressions.push('#expType = :expType');
          expressionAttributeNames['#expType'] = 'type';
          expressionAttributeValues[':expType'] = value;
        } else {
          updateExpressions.push(`#${key} = :${key}`);
          expressionAttributeNames[`#${key}`] = key;
          expressionAttributeValues[`:${key}`] = value;
        }
      }
    });

    const result = await docClient.send(
      new UpdateCommand({
        TableName: EXPERIMENTS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `EXPERIMENT#${experimentId}`,
        },
        UpdateExpression: `SET ${updateExpressions.join(', ')}`,
        ExpressionAttributeNames: expressionAttributeNames,
        ExpressionAttributeValues: expressionAttributeValues,
        ConditionExpression: 'attribute_exists(pk)',
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('Experiment updated', { experimentId, tenantId });

    res.json({
      success: true,
      data: result.Attributes,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Delete experiment
router.delete(
  '/:experimentId',
  asyncHandler(async (req: Request, res: Response) => {
    const { experimentId } = req.params;
    const tenantId = req.query.tenantId as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    // Get existing experiment to check status
    const existingResult = await docClient.send(
      new GetCommand({
        TableName: EXPERIMENTS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `EXPERIMENT#${experimentId}`,
        },
      })
    );

    if (existingResult.Item?.status === 'running') {
      throw new ConflictError('Cannot delete a running experiment. Conclude it first.');
    }

    await docClient.send(
      new DeleteCommand({
        TableName: EXPERIMENTS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `EXPERIMENT#${experimentId}`,
        },
        ConditionExpression: 'attribute_exists(pk)',
      })
    );

    logger.info('Experiment deleted', { experimentId, tenantId });

    res.json({
      success: true,
      data: { deleted: true, experimentId },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Assign user to experiment variant
router.post(
  '/:experimentId/assign',
  asyncHandler(async (req: Request, res: Response) => {
    const { experimentId } = req.params;
    const data = assignmentSchema.parse({ ...req.body, experimentId });
    const now = new Date().toISOString();

    // Get experiment
    const experimentResult = await docClient.send(
      new GetCommand({
        TableName: EXPERIMENTS_TABLE,
        Key: {
          pk: `TENANT#${data.tenantId}`,
          sk: `EXPERIMENT#${experimentId}`,
        },
      })
    );

    if (!experimentResult.Item) {
      throw new NotFoundError('Experiment');
    }

    const experiment = experimentResult.Item;

    // Check if experiment is running
    if (experiment.status !== 'running') {
      throw new ConflictError(`Experiment is ${experiment.status}, not running`);
    }

    // Check for existing assignment
    const existingAssignment = await docClient.send(
      new GetCommand({
        TableName: ASSIGNMENTS_TABLE,
        Key: {
          pk: `USER#${data.userId}`,
          sk: `EXPERIMENT#${experimentId}`,
        },
      })
    );

    if (existingAssignment.Item) {
      // Return existing assignment for consistency
      res.json({
        success: true,
        data: {
          userId: data.userId,
          experimentId,
          variantId: existingAssignment.Item.variantId,
          variantName: existingAssignment.Item.variantName,
          isControl: existingAssignment.Item.isControl,
          payload: existingAssignment.Item.payload,
          assignedAt: existingAssignment.Item.assignedAt,
          isNewAssignment: false,
        },
        meta: {
          requestId: req.headers['x-request-id'],
          timestamp: now,
        },
      });
      return;
    }

    // Assign variant
    const assigned = assignVariant(data.userId, experiment, data.forceVariant);

    // Store assignment
    const assignment = {
      pk: `USER#${data.userId}`,
      sk: `EXPERIMENT#${experimentId}`,
      tenantId: data.tenantId,
      userId: data.userId,
      experimentId,
      experimentName: experiment.name,
      variantId: assigned.variantId,
      variantName: assigned.name,
      isControl: assigned.isControl,
      payload: assigned.payload,
      context: data.context,
      assignedAt: now,
      converted: false,
      conversionEvents: [],
    };

    await docClient.send(
      new PutCommand({
        TableName: ASSIGNMENTS_TABLE,
        Item: assignment,
      })
    );

    // Update experiment counters
    await docClient.send(
      new UpdateCommand({
        TableName: EXPERIMENTS_TABLE,
        Key: {
          pk: `TENANT#${data.tenantId}`,
          sk: `EXPERIMENT#${experimentId}`,
        },
        UpdateExpression: `
          SET results.totalAssignments = results.totalAssignments + :one,
              results.variantCounts.#variantId = if_not_exists(results.variantCounts.#variantId, :zero) + :one
        `,
        ExpressionAttributeNames: {
          '#variantId': assigned.variantId,
        },
        ExpressionAttributeValues: {
          ':one': 1,
          ':zero': 0,
        },
      })
    );

    logger.info('User assigned to experiment', {
      userId: data.userId,
      experimentId,
      variantId: assigned.variantId,
      tenantId: data.tenantId,
    });

    res.json({
      success: true,
      data: {
        userId: data.userId,
        experimentId,
        variantId: assigned.variantId,
        variantName: assigned.name,
        isControl: assigned.isControl,
        payload: assigned.payload,
        assignedAt: now,
        isNewAssignment: true,
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// Get experiment results
router.get(
  '/:experimentId/results',
  asyncHandler(async (req: Request, res: Response) => {
    const { experimentId } = req.params;
    const tenantId = req.query.tenantId as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const experimentResult = await docClient.send(
      new GetCommand({
        TableName: EXPERIMENTS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `EXPERIMENT#${experimentId}`,
        },
      })
    );

    if (!experimentResult.Item) {
      throw new NotFoundError('Experiment');
    }

    const experiment = experimentResult.Item;
    const results = experiment.results as Record<string, unknown>;
    const variants = experiment.variants as Array<Record<string, unknown>>;

    // Calculate statistics
    const variantStats = variants.map((variant) => {
      const variantId = variant.variantId as string;
      const assignments = (results.variantCounts as Record<string, number>)?.[variantId] || 0;
      const conversions = ((results.conversions as Record<string, Record<string, number>>)?.[variantId])?.total || 0;
      const conversionRate = assignments > 0 ? (conversions / assignments) * 100 : 0;

      return {
        variantId,
        variantName: variant.name,
        isControl: variant.isControl,
        assignments,
        conversions,
        conversionRate: Math.round(conversionRate * 100) / 100,
      };
    });

    // Calculate statistical significance (simplified chi-square test)
    const control = variantStats.find((v) => v.isControl);
    const treatments = variantStats.filter((v) => !v.isControl);

    const significance = treatments.map((treatment) => {
      if (!control || control.assignments < 100 || treatment.assignments < 100) {
        return {
          variantId: treatment.variantId,
          vsControl: 'insufficient_data',
          uplift: null,
          pValue: null,
          isSignificant: false,
        };
      }

      const uplift = control.conversionRate > 0
        ? ((treatment.conversionRate - control.conversionRate) / control.conversionRate) * 100
        : 0;

      // Simplified p-value calculation (would use proper statistical library in production)
      const pValue = calculateSimplifiedPValue(
        treatment.conversions,
        treatment.assignments,
        control.conversions,
        control.assignments
      );

      return {
        variantId: treatment.variantId,
        vsControl: treatment.variantId,
        uplift: Math.round(uplift * 100) / 100,
        pValue: Math.round(pValue * 10000) / 10000,
        isSignificant: pValue < 0.05,
      };
    });

    res.json({
      success: true,
      data: {
        experimentId,
        experimentName: experiment.name,
        status: experiment.status,
        totalAssignments: results.totalAssignments || 0,
        variantStats,
        significance,
        primaryMetric: experiment.metrics?.primary,
        startedAt: experiment.schedule?.startDate,
        endedAt: experiment.schedule?.endDate,
        minimumSampleSize: experiment.schedule?.minimumSampleSize,
        reachedSignificance: significance.some((s) => s.isSignificant),
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Conclude experiment
router.post(
  '/:experimentId/conclude',
  asyncHandler(async (req: Request, res: Response) => {
    const { experimentId } = req.params;
    const tenantId = req.query.tenantId as string;
    const { winningVariantId, reason } = req.body;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const experimentResult = await docClient.send(
      new GetCommand({
        TableName: EXPERIMENTS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `EXPERIMENT#${experimentId}`,
        },
      })
    );

    if (!experimentResult.Item) {
      throw new NotFoundError('Experiment');
    }

    if (experimentResult.Item.status === 'concluded') {
      throw new ConflictError('Experiment already concluded');
    }

    const now = new Date().toISOString();

    const result = await docClient.send(
      new UpdateCommand({
        TableName: EXPERIMENTS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `EXPERIMENT#${experimentId}`,
        },
        UpdateExpression: `
          SET #status = :status,
              #updatedAt = :updatedAt,
              conclusion = :conclusion
        `,
        ExpressionAttributeNames: {
          '#status': 'status',
          '#updatedAt': 'updatedAt',
        },
        ExpressionAttributeValues: {
          ':status': 'concluded',
          ':updatedAt': now,
          ':conclusion': {
            winningVariantId,
            reason: reason || 'manual_conclusion',
            concludedAt: now,
            concludedBy: req.headers['x-user-id'] || 'system',
          },
        },
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('Experiment concluded', {
      experimentId,
      tenantId,
      winningVariantId,
      reason,
    });

    res.json({
      success: true,
      data: result.Attributes,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// Helper function for simplified p-value calculation
function calculateSimplifiedPValue(
  treatmentConversions: number,
  treatmentTotal: number,
  controlConversions: number,
  controlTotal: number
): number {
  // Simplified calculation - in production use proper statistical library
  const p1 = treatmentConversions / treatmentTotal;
  const p2 = controlConversions / controlTotal;
  const p = (treatmentConversions + controlConversions) / (treatmentTotal + controlTotal);

  const se = Math.sqrt(p * (1 - p) * (1 / treatmentTotal + 1 / controlTotal));
  if (se === 0) return 1;

  const z = Math.abs(p1 - p2) / se;

  // Approximate p-value from z-score
  const pValue = 2 * (1 - normalCDF(z));
  return pValue;
}

function normalCDF(x: number): number {
  // Approximation of the normal CDF
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const p = 0.3275911;

  const sign = x < 0 ? -1 : 1;
  x = Math.abs(x) / Math.sqrt(2);

  const t = 1.0 / (1.0 + p * x);
  const y = 1.0 - ((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);

  return 0.5 * (1.0 + sign * y);
}

export const experimentRoutes = router;
