import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  QueryCommand,
  QueryCommandInput,
  UpdateCommand,
  DeleteCommand,
} from '@aws-sdk/lib-dynamodb';
import { SQSClient, SendMessageCommand } from '@aws-sdk/client-sqs';
import logger from '../utils/logger';
import { asyncHandler, NotFoundError, ValidationError, ConflictError } from '../middleware/errorHandler';

const router = Router();

const dynamoClient = new DynamoDBClient({
  region: process.env.AWS_REGION || 'us-east-1',
});
const docClient = DynamoDBDocumentClient.from(dynamoClient);
const sqsClient = new SQSClient({ region: process.env.AWS_REGION || 'us-east-1' });

const CAMPAIGNS_TABLE = process.env.CAMPAIGNS_TABLE || 'email-campaigns';
const EMAIL_QUEUE_URL = process.env.EMAIL_QUEUE_URL || '';

const CampaignStatus = z.enum([
  'draft',
  'scheduled',
  'sending',
  'sent',
  'paused',
  'cancelled',
]);

const ABTestVariant = z.object({
  id: z.string(),
  name: z.string(),
  subject: z.string(),
  templateId: z.string(),
  percentage: z.number().min(0).max(100),
});

const CreateCampaignSchema = z.object({
  name: z.string().min(1).max(255),
  subject: z.string().min(1).max(998),
  previewText: z.string().max(255).optional(),
  templateId: z.string().uuid(),
  listIds: z.array(z.string().uuid()).min(1),
  segmentIds: z.array(z.string().uuid()).optional(),
  fromName: z.string().min(1).max(255),
  fromEmail: z.string().email(),
  replyTo: z.string().email().optional(),
  scheduledAt: z.string().datetime().optional(),
  timezone: z.string().default('UTC'),
  trackOpens: z.boolean().default(true),
  trackClicks: z.boolean().default(true),
  abTest: z
    .object({
      enabled: z.boolean(),
      variants: z.array(ABTestVariant).min(2).max(5).optional(),
      winnerCriteria: z.enum(['open_rate', 'click_rate', 'manual']).optional(),
      testDuration: z.number().min(1).max(168).optional(),
      testPercentage: z.number().min(10).max(50).optional(),
    })
    .optional(),
  metadata: z.record(z.string()).optional(),
});

const UpdateCampaignSchema = CreateCampaignSchema.partial();

const ScheduleCampaignSchema = z.object({
  scheduledAt: z.string().datetime(),
  timezone: z.string().default('UTC'),
});

interface Campaign {
  id: string;
  organizationId: string;
  name: string;
  subject: string;
  previewText?: string;
  templateId: string;
  listIds: string[];
  segmentIds?: string[];
  fromName: string;
  fromEmail: string;
  replyTo?: string;
  status: z.infer<typeof CampaignStatus>;
  scheduledAt?: string;
  sentAt?: string;
  timezone: string;
  trackOpens: boolean;
  trackClicks: boolean;
  abTest?: {
    enabled: boolean;
    variants?: z.infer<typeof ABTestVariant>[];
    winnerCriteria?: 'open_rate' | 'click_rate' | 'manual';
    testDuration?: number;
    testPercentage?: number;
    winnerId?: string;
  };
  stats: {
    totalRecipients: number;
    sent: number;
    delivered: number;
    opens: number;
    uniqueOpens: number;
    clicks: number;
    uniqueClicks: number;
    bounces: number;
    complaints: number;
    unsubscribes: number;
  };
  metadata?: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

// GET /campaigns - List all campaigns
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const status = req.query.status as string;
    const limit = Math.min(parseInt(req.query.limit as string) || 20, 100);
    const cursor = req.query.cursor as string;

    logger.info('Listing campaigns', { organizationId, status, limit });

    const params: QueryCommandInput = {
      TableName: CAMPAIGNS_TABLE,
      IndexName: 'organizationId-createdAt-index',
      KeyConditionExpression: 'organizationId = :orgId',
      ExpressionAttributeValues: {
        ':orgId': organizationId,
      },
      Limit: limit,
      ScanIndexForward: false,
    };

    if (status) {
      params.FilterExpression = '#status = :status';
      params.ExpressionAttributeNames = { '#status': 'status' };
      params.ExpressionAttributeValues![':status'] = status;
    }

    if (cursor) {
      params.ExclusiveStartKey = JSON.parse(Buffer.from(cursor, 'base64').toString());
    }

    const result = await docClient.send(new QueryCommand(params));

    const nextCursor = result.LastEvaluatedKey
      ? Buffer.from(JSON.stringify(result.LastEvaluatedKey)).toString('base64')
      : null;

    res.json({
      success: true,
      data: {
        campaigns: result.Items || [],
        pagination: {
          limit,
          nextCursor,
          hasMore: !!result.LastEvaluatedKey,
        },
      },
    });
  })
);

// GET /campaigns/:id - Get campaign by ID
router.get(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    logger.info('Getting campaign', { id, organizationId });

    const result = await docClient.send(
      new GetCommand({
        TableName: CAMPAIGNS_TABLE,
        Key: { id, organizationId },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('Campaign');
    }

    res.json({
      success: true,
      data: result.Item,
    });
  })
);

// POST /campaigns - Create new campaign
router.post(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const validatedData = CreateCampaignSchema.parse(req.body);

    if (validatedData.abTest?.enabled && validatedData.abTest.variants) {
      const totalPercentage = validatedData.abTest.variants.reduce(
        (sum, v) => sum + v.percentage,
        0
      );
      if (totalPercentage !== 100) {
        throw new ValidationError('A/B test variant percentages must sum to 100');
      }
    }

    const now = new Date().toISOString();
    const campaign: Campaign = {
      id: uuidv4(),
      organizationId,
      ...validatedData,
      status: validatedData.scheduledAt ? 'scheduled' : 'draft',
      stats: {
        totalRecipients: 0,
        sent: 0,
        delivered: 0,
        opens: 0,
        uniqueOpens: 0,
        clicks: 0,
        uniqueClicks: 0,
        bounces: 0,
        complaints: 0,
        unsubscribes: 0,
      },
      createdAt: now,
      updatedAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: CAMPAIGNS_TABLE,
        Item: campaign,
        ConditionExpression: 'attribute_not_exists(id)',
      })
    );

    logger.info('Campaign created', { campaignId: campaign.id, organizationId });

    res.status(201).json({
      success: true,
      data: campaign,
    });
  })
);

// PUT /campaigns/:id - Update campaign
router.put(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const validatedData = UpdateCampaignSchema.parse(req.body);

    const existing = await docClient.send(
      new GetCommand({
        TableName: CAMPAIGNS_TABLE,
        Key: { id, organizationId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('Campaign');
    }

    if (['sending', 'sent'].includes(existing.Item.status)) {
      throw new ConflictError('Cannot update a campaign that is sending or already sent');
    }

    const updateExpressions: string[] = ['#updatedAt = :updatedAt'];
    const expressionAttributeNames: Record<string, string> = { '#updatedAt': 'updatedAt' };
    const expressionAttributeValues: Record<string, unknown> = {
      ':updatedAt': new Date().toISOString(),
    };

    Object.entries(validatedData).forEach(([key, value]) => {
      if (value !== undefined) {
        updateExpressions.push(`#${key} = :${key}`);
        expressionAttributeNames[`#${key}`] = key;
        expressionAttributeValues[`:${key}`] = value;
      }
    });

    const result = await docClient.send(
      new UpdateCommand({
        TableName: CAMPAIGNS_TABLE,
        Key: { id, organizationId },
        UpdateExpression: `SET ${updateExpressions.join(', ')}`,
        ExpressionAttributeNames: expressionAttributeNames,
        ExpressionAttributeValues: expressionAttributeValues,
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('Campaign updated', { campaignId: id, organizationId });

    res.json({
      success: true,
      data: result.Attributes,
    });
  })
);

// DELETE /campaigns/:id - Delete campaign
router.delete(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const existing = await docClient.send(
      new GetCommand({
        TableName: CAMPAIGNS_TABLE,
        Key: { id, organizationId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('Campaign');
    }

    if (existing.Item.status === 'sending') {
      throw new ConflictError('Cannot delete a campaign that is currently sending');
    }

    await docClient.send(
      new DeleteCommand({
        TableName: CAMPAIGNS_TABLE,
        Key: { id, organizationId },
      })
    );

    logger.info('Campaign deleted', { campaignId: id, organizationId });

    res.json({
      success: true,
      message: 'Campaign deleted successfully',
    });
  })
);

// POST /campaigns/:id/schedule - Schedule campaign
router.post(
  '/:id/schedule',
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const { scheduledAt, timezone } = ScheduleCampaignSchema.parse(req.body);

    const existing = await docClient.send(
      new GetCommand({
        TableName: CAMPAIGNS_TABLE,
        Key: { id, organizationId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('Campaign');
    }

    if (!['draft', 'paused', 'scheduled'].includes(existing.Item.status)) {
      throw new ConflictError('Campaign cannot be scheduled in its current state');
    }

    const scheduledDate = new Date(scheduledAt);
    if (scheduledDate <= new Date()) {
      throw new ValidationError('Scheduled time must be in the future');
    }

    const result = await docClient.send(
      new UpdateCommand({
        TableName: CAMPAIGNS_TABLE,
        Key: { id, organizationId },
        UpdateExpression:
          'SET #status = :status, #scheduledAt = :scheduledAt, #timezone = :timezone, #updatedAt = :updatedAt',
        ExpressionAttributeNames: {
          '#status': 'status',
          '#scheduledAt': 'scheduledAt',
          '#timezone': 'timezone',
          '#updatedAt': 'updatedAt',
        },
        ExpressionAttributeValues: {
          ':status': 'scheduled',
          ':scheduledAt': scheduledAt,
          ':timezone': timezone,
          ':updatedAt': new Date().toISOString(),
        },
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('Campaign scheduled', { campaignId: id, scheduledAt, organizationId });

    res.json({
      success: true,
      data: result.Attributes,
    });
  })
);

// POST /campaigns/:id/send - Send campaign immediately
router.post(
  '/:id/send',
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const existing = await docClient.send(
      new GetCommand({
        TableName: CAMPAIGNS_TABLE,
        Key: { id, organizationId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('Campaign');
    }

    if (!['draft', 'scheduled', 'paused'].includes(existing.Item.status)) {
      throw new ConflictError('Campaign cannot be sent in its current state');
    }

    await docClient.send(
      new UpdateCommand({
        TableName: CAMPAIGNS_TABLE,
        Key: { id, organizationId },
        UpdateExpression: 'SET #status = :status, #updatedAt = :updatedAt',
        ExpressionAttributeNames: {
          '#status': 'status',
          '#updatedAt': 'updatedAt',
        },
        ExpressionAttributeValues: {
          ':status': 'sending',
          ':updatedAt': new Date().toISOString(),
        },
      })
    );

    if (EMAIL_QUEUE_URL) {
      await sqsClient.send(
        new SendMessageCommand({
          QueueUrl: EMAIL_QUEUE_URL,
          MessageBody: JSON.stringify({
            type: 'SEND_CAMPAIGN',
            campaignId: id,
            organizationId,
            timestamp: new Date().toISOString(),
          }),
          MessageGroupId: organizationId,
          MessageDeduplicationId: `${id}-${Date.now()}`,
        })
      );
    }

    logger.info('Campaign send initiated', { campaignId: id, organizationId });

    res.json({
      success: true,
      message: 'Campaign send initiated',
      data: {
        campaignId: id,
        status: 'sending',
      },
    });
  })
);

// POST /campaigns/:id/pause - Pause campaign
router.post(
  '/:id/pause',
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const existing = await docClient.send(
      new GetCommand({
        TableName: CAMPAIGNS_TABLE,
        Key: { id, organizationId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('Campaign');
    }

    if (!['scheduled', 'sending'].includes(existing.Item.status)) {
      throw new ConflictError('Campaign cannot be paused in its current state');
    }

    const result = await docClient.send(
      new UpdateCommand({
        TableName: CAMPAIGNS_TABLE,
        Key: { id, organizationId },
        UpdateExpression: 'SET #status = :status, #updatedAt = :updatedAt',
        ExpressionAttributeNames: {
          '#status': 'status',
          '#updatedAt': 'updatedAt',
        },
        ExpressionAttributeValues: {
          ':status': 'paused',
          ':updatedAt': new Date().toISOString(),
        },
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('Campaign paused', { campaignId: id, organizationId });

    res.json({
      success: true,
      data: result.Attributes,
    });
  })
);

// POST /campaigns/:id/cancel - Cancel campaign
router.post(
  '/:id/cancel',
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const existing = await docClient.send(
      new GetCommand({
        TableName: CAMPAIGNS_TABLE,
        Key: { id, organizationId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('Campaign');
    }

    if (['sent', 'cancelled'].includes(existing.Item.status)) {
      throw new ConflictError('Campaign cannot be cancelled in its current state');
    }

    const result = await docClient.send(
      new UpdateCommand({
        TableName: CAMPAIGNS_TABLE,
        Key: { id, organizationId },
        UpdateExpression: 'SET #status = :status, #updatedAt = :updatedAt',
        ExpressionAttributeNames: {
          '#status': 'status',
          '#updatedAt': 'updatedAt',
        },
        ExpressionAttributeValues: {
          ':status': 'cancelled',
          ':updatedAt': new Date().toISOString(),
        },
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('Campaign cancelled', { campaignId: id, organizationId });

    res.json({
      success: true,
      data: result.Attributes,
    });
  })
);

// POST /campaigns/:id/duplicate - Duplicate campaign
router.post(
  '/:id/duplicate',
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const existing = await docClient.send(
      new GetCommand({
        TableName: CAMPAIGNS_TABLE,
        Key: { id, organizationId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('Campaign');
    }

    const now = new Date().toISOString();
    const newCampaign: Campaign = {
      ...(existing.Item as Campaign),
      id: uuidv4(),
      name: `${existing.Item.name} (Copy)`,
      status: 'draft',
      scheduledAt: undefined,
      sentAt: undefined,
      stats: {
        totalRecipients: 0,
        sent: 0,
        delivered: 0,
        opens: 0,
        uniqueOpens: 0,
        clicks: 0,
        uniqueClicks: 0,
        bounces: 0,
        complaints: 0,
        unsubscribes: 0,
      },
      createdAt: now,
      updatedAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: CAMPAIGNS_TABLE,
        Item: newCampaign,
      })
    );

    logger.info('Campaign duplicated', {
      originalId: id,
      newId: newCampaign.id,
      organizationId,
    });

    res.status(201).json({
      success: true,
      data: newCampaign,
    });
  })
);

// POST /campaigns/:id/ab-test/winner - Select A/B test winner
router.post(
  '/:id/ab-test/winner',
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const { variantId } = z.object({ variantId: z.string() }).parse(req.body);

    const existing = await docClient.send(
      new GetCommand({
        TableName: CAMPAIGNS_TABLE,
        Key: { id, organizationId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('Campaign');
    }

    if (!existing.Item.abTest?.enabled) {
      throw new ValidationError('Campaign does not have A/B testing enabled');
    }

    const variantExists = existing.Item.abTest.variants?.some(
      (v: { id: string }) => v.id === variantId
    );
    if (!variantExists) {
      throw new NotFoundError('A/B test variant');
    }

    const result = await docClient.send(
      new UpdateCommand({
        TableName: CAMPAIGNS_TABLE,
        Key: { id, organizationId },
        UpdateExpression:
          'SET #abTest.#winnerId = :winnerId, #updatedAt = :updatedAt',
        ExpressionAttributeNames: {
          '#abTest': 'abTest',
          '#winnerId': 'winnerId',
          '#updatedAt': 'updatedAt',
        },
        ExpressionAttributeValues: {
          ':winnerId': variantId,
          ':updatedAt': new Date().toISOString(),
        },
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('A/B test winner selected', { campaignId: id, variantId, organizationId });

    res.json({
      success: true,
      data: result.Attributes,
    });
  })
);

export default router;
