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
  BatchWriteCommand,
} from '@aws-sdk/lib-dynamodb';
import logger from '../utils/logger';
import { asyncHandler, NotFoundError, ConflictError } from '../middleware/errorHandler';

const router = Router();

const dynamoClient = new DynamoDBClient({
  region: process.env.AWS_REGION || 'us-east-1',
});
const docClient = DynamoDBDocumentClient.from(dynamoClient);

const LISTS_TABLE = process.env.LISTS_TABLE || 'email-lists';
const SUBSCRIBERS_TABLE = process.env.SUBSCRIBERS_TABLE || 'email-subscribers';
const SEGMENTS_TABLE = process.env.SEGMENTS_TABLE || 'email-segments';

const SubscriberStatus = z.enum([
  'subscribed',
  'unsubscribed',
  'bounced',
  'complained',
  'pending',
]);

const SegmentConditionOperator = z.enum([
  'equals',
  'not_equals',
  'contains',
  'not_contains',
  'starts_with',
  'ends_with',
  'greater_than',
  'less_than',
  'is_empty',
  'is_not_empty',
  'in_list',
  'not_in_list',
  'before',
  'after',
  'between',
]);

const SegmentCondition = z.object({
  field: z.string(),
  operator: SegmentConditionOperator,
  value: z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]).optional(),
  secondaryValue: z.union([z.string(), z.number()]).optional(),
});

const CreateListSchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().max(1000).optional(),
  doubleOptIn: z.boolean().default(false),
  welcomeEmailTemplateId: z.string().uuid().optional(),
  defaultFromName: z.string().max(255).optional(),
  defaultFromEmail: z.string().email().optional(),
  tags: z.array(z.string()).optional(),
  metadata: z.record(z.string()).optional(),
});

const UpdateListSchema = CreateListSchema.partial();

const CreateSubscriberSchema = z.object({
  email: z.string().email(),
  firstName: z.string().max(255).optional(),
  lastName: z.string().max(255).optional(),
  phone: z.string().max(50).optional(),
  status: SubscriberStatus.default('subscribed'),
  customFields: z.record(z.unknown()).optional(),
  tags: z.array(z.string()).optional(),
  source: z.string().optional(),
  ipAddress: z.string().optional(),
  metadata: z.record(z.string()).optional(),
});

const BulkSubscribersSchema = z.object({
  subscribers: z.array(CreateSubscriberSchema).min(1).max(1000),
  updateExisting: z.boolean().default(false),
  skipInvalid: z.boolean().default(true),
});

const CreateSegmentSchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().max(1000).optional(),
  listId: z.string().uuid(),
  conditions: z.array(SegmentCondition).min(1),
  conditionLogic: z.enum(['and', 'or']).default('and'),
  isActive: z.boolean().default(true),
});

const UpdateSegmentSchema = CreateSegmentSchema.partial();

interface EmailList {
  id: string;
  organizationId: string;
  name: string;
  description?: string;
  doubleOptIn: boolean;
  welcomeEmailTemplateId?: string;
  defaultFromName?: string;
  defaultFromEmail?: string;
  tags?: string[];
  metadata?: Record<string, string>;
  stats: {
    totalSubscribers: number;
    activeSubscribers: number;
    unsubscribed: number;
    bounced: number;
    complained: number;
  };
  createdAt: string;
  updatedAt: string;
}

interface Subscriber {
  id: string;
  listId: string;
  organizationId: string;
  email: string;
  emailHash: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  status: z.infer<typeof SubscriberStatus>;
  customFields?: Record<string, unknown>;
  tags?: string[];
  source?: string;
  ipAddress?: string;
  metadata?: Record<string, string>;
  engagement: {
    emailsSent: number;
    emailsOpened: number;
    emailsClicked: number;
    lastEmailSentAt?: string;
    lastEmailOpenedAt?: string;
    lastEmailClickedAt?: string;
  };
  subscribedAt: string;
  unsubscribedAt?: string;
  createdAt: string;
  updatedAt: string;
}

interface Segment {
  id: string;
  organizationId: string;
  listId: string;
  name: string;
  description?: string;
  conditions: z.infer<typeof SegmentCondition>[];
  conditionLogic: 'and' | 'or';
  isActive: boolean;
  subscriberCount: number;
  lastCalculatedAt?: string;
  createdAt: string;
  updatedAt: string;
}

function hashEmail(email: string): string {
  const normalizedEmail = email.toLowerCase().trim();
  let hash = 0;
  for (let i = 0; i < normalizedEmail.length; i++) {
    const char = normalizedEmail.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash = hash & hash;
  }
  return Math.abs(hash).toString(36);
}

// ==================== LIST ROUTES ====================

// GET /lists - List all subscriber lists
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const limit = Math.min(parseInt(req.query.limit as string) || 20, 100);
    const cursor = req.query.cursor as string;

    logger.info('Listing subscriber lists', { organizationId, limit });

    const params: QueryCommandInput = {
      TableName: LISTS_TABLE,
      IndexName: 'organizationId-createdAt-index',
      KeyConditionExpression: 'organizationId = :orgId',
      ExpressionAttributeValues: {
        ':orgId': organizationId,
      },
      Limit: limit,
      ScanIndexForward: false,
    };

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
        lists: result.Items || [],
        pagination: {
          limit,
          nextCursor,
          hasMore: !!result.LastEvaluatedKey,
        },
      },
    });
  })
);

// GET /lists/:id - Get list by ID
router.get(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    logger.info('Getting list', { id, organizationId });

    const result = await docClient.send(
      new GetCommand({
        TableName: LISTS_TABLE,
        Key: { id, organizationId },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('List');
    }

    res.json({
      success: true,
      data: result.Item,
    });
  })
);

// POST /lists - Create new list
router.post(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const validatedData = CreateListSchema.parse(req.body);

    const now = new Date().toISOString();
    const list: EmailList = {
      id: uuidv4(),
      organizationId,
      ...validatedData,
      stats: {
        totalSubscribers: 0,
        activeSubscribers: 0,
        unsubscribed: 0,
        bounced: 0,
        complained: 0,
      },
      createdAt: now,
      updatedAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: LISTS_TABLE,
        Item: list,
        ConditionExpression: 'attribute_not_exists(id)',
      })
    );

    logger.info('List created', { listId: list.id, organizationId });

    res.status(201).json({
      success: true,
      data: list,
    });
  })
);

// PUT /lists/:id - Update list
router.put(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const validatedData = UpdateListSchema.parse(req.body);

    const existing = await docClient.send(
      new GetCommand({
        TableName: LISTS_TABLE,
        Key: { id, organizationId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('List');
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
        TableName: LISTS_TABLE,
        Key: { id, organizationId },
        UpdateExpression: `SET ${updateExpressions.join(', ')}`,
        ExpressionAttributeNames: expressionAttributeNames,
        ExpressionAttributeValues: expressionAttributeValues,
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('List updated', { listId: id, organizationId });

    res.json({
      success: true,
      data: result.Attributes,
    });
  })
);

// DELETE /lists/:id - Delete list
router.delete(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const existing = await docClient.send(
      new GetCommand({
        TableName: LISTS_TABLE,
        Key: { id, organizationId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('List');
    }

    await docClient.send(
      new DeleteCommand({
        TableName: LISTS_TABLE,
        Key: { id, organizationId },
      })
    );

    logger.info('List deleted', { listId: id, organizationId });

    res.json({
      success: true,
      message: 'List deleted successfully',
    });
  })
);

// ==================== SUBSCRIBER ROUTES ====================

// GET /lists/:listId/subscribers - List subscribers in a list
router.get(
  '/:listId/subscribers',
  asyncHandler(async (req: Request, res: Response) => {
    const { listId } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const status = req.query.status as string;
    const search = req.query.search as string;
    const limit = Math.min(parseInt(req.query.limit as string) || 50, 200);
    const cursor = req.query.cursor as string;

    logger.info('Listing subscribers', { listId, organizationId, status, limit });

    const params: QueryCommandInput = {
      TableName: SUBSCRIBERS_TABLE,
      IndexName: 'listId-createdAt-index',
      KeyConditionExpression: 'listId = :listId',
      ExpressionAttributeValues: {
        ':listId': listId,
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

    let subscribers = result.Items || [];

    if (search) {
      const searchLower = search.toLowerCase();
      subscribers = subscribers.filter(
        (s) =>
          s.email.toLowerCase().includes(searchLower) ||
          s.firstName?.toLowerCase().includes(searchLower) ||
          s.lastName?.toLowerCase().includes(searchLower)
      );
    }

    const nextCursor = result.LastEvaluatedKey
      ? Buffer.from(JSON.stringify(result.LastEvaluatedKey)).toString('base64')
      : null;

    res.json({
      success: true,
      data: {
        subscribers,
        pagination: {
          limit,
          nextCursor,
          hasMore: !!result.LastEvaluatedKey,
        },
      },
    });
  })
);

// GET /lists/:listId/subscribers/:subscriberId - Get subscriber by ID
router.get(
  '/:listId/subscribers/:subscriberId',
  asyncHandler(async (req: Request, res: Response) => {
    const { listId, subscriberId } = req.params;

    logger.info('Getting subscriber', { listId, subscriberId });

    const result = await docClient.send(
      new GetCommand({
        TableName: SUBSCRIBERS_TABLE,
        Key: { id: subscriberId, listId },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('Subscriber');
    }

    res.json({
      success: true,
      data: result.Item,
    });
  })
);

// POST /lists/:listId/subscribers - Add subscriber to list
router.post(
  '/:listId/subscribers',
  asyncHandler(async (req: Request, res: Response) => {
    const { listId } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const validatedData = CreateSubscriberSchema.parse(req.body);

    const listResult = await docClient.send(
      new GetCommand({
        TableName: LISTS_TABLE,
        Key: { id: listId, organizationId },
      })
    );

    if (!listResult.Item) {
      throw new NotFoundError('List');
    }

    const emailHash = hashEmail(validatedData.email);

    const existingResult = await docClient.send(
      new QueryCommand({
        TableName: SUBSCRIBERS_TABLE,
        IndexName: 'listId-emailHash-index',
        KeyConditionExpression: 'listId = :listId AND emailHash = :emailHash',
        ExpressionAttributeValues: {
          ':listId': listId,
          ':emailHash': emailHash,
        },
      })
    );

    if (existingResult.Items && existingResult.Items.length > 0) {
      throw new ConflictError('Subscriber already exists in this list');
    }

    const now = new Date().toISOString();
    const subscriber: Subscriber = {
      id: uuidv4(),
      listId,
      organizationId,
      ...validatedData,
      emailHash,
      status: listResult.Item.doubleOptIn ? 'pending' : validatedData.status,
      engagement: {
        emailsSent: 0,
        emailsOpened: 0,
        emailsClicked: 0,
      },
      subscribedAt: now,
      createdAt: now,
      updatedAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: SUBSCRIBERS_TABLE,
        Item: subscriber,
      })
    );

    await docClient.send(
      new UpdateCommand({
        TableName: LISTS_TABLE,
        Key: { id: listId, organizationId },
        UpdateExpression:
          'SET #stats.#total = #stats.#total + :inc, #stats.#active = #stats.#active + :inc, #updatedAt = :updatedAt',
        ExpressionAttributeNames: {
          '#stats': 'stats',
          '#total': 'totalSubscribers',
          '#active': 'activeSubscribers',
          '#updatedAt': 'updatedAt',
        },
        ExpressionAttributeValues: {
          ':inc': 1,
          ':updatedAt': now,
        },
      })
    );

    logger.info('Subscriber added', { subscriberId: subscriber.id, listId, organizationId });

    res.status(201).json({
      success: true,
      data: subscriber,
    });
  })
);

// POST /lists/:listId/subscribers/bulk - Bulk add subscribers
router.post(
  '/:listId/subscribers/bulk',
  asyncHandler(async (req: Request, res: Response) => {
    const { listId } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const { subscribers, updateExisting, skipInvalid } = BulkSubscribersSchema.parse(req.body);

    const listResult = await docClient.send(
      new GetCommand({
        TableName: LISTS_TABLE,
        Key: { id: listId, organizationId },
      })
    );

    if (!listResult.Item) {
      throw new NotFoundError('List');
    }

    const now = new Date().toISOString();
    const results = {
      created: 0,
      updated: 0,
      skipped: 0,
      errors: [] as { email: string; error: string }[],
    };

    const batches: Subscriber[][] = [];
    let currentBatch: Subscriber[] = [];

    for (const subscriberData of subscribers) {
      try {
        const emailHash = hashEmail(subscriberData.email);

        const existingResult = await docClient.send(
          new QueryCommand({
            TableName: SUBSCRIBERS_TABLE,
            IndexName: 'listId-emailHash-index',
            KeyConditionExpression: 'listId = :listId AND emailHash = :emailHash',
            ExpressionAttributeValues: {
              ':listId': listId,
              ':emailHash': emailHash,
            },
          })
        );

        if (existingResult.Items && existingResult.Items.length > 0) {
          if (updateExisting) {
            const existing = existingResult.Items[0];
            await docClient.send(
              new UpdateCommand({
                TableName: SUBSCRIBERS_TABLE,
                Key: { id: existing.id, listId },
                UpdateExpression:
                  'SET #firstName = :firstName, #lastName = :lastName, #customFields = :customFields, #updatedAt = :updatedAt',
                ExpressionAttributeNames: {
                  '#firstName': 'firstName',
                  '#lastName': 'lastName',
                  '#customFields': 'customFields',
                  '#updatedAt': 'updatedAt',
                },
                ExpressionAttributeValues: {
                  ':firstName': subscriberData.firstName,
                  ':lastName': subscriberData.lastName,
                  ':customFields': subscriberData.customFields || {},
                  ':updatedAt': now,
                },
              })
            );
            results.updated++;
          } else {
            results.skipped++;
          }
          continue;
        }

        const subscriber: Subscriber = {
          id: uuidv4(),
          listId,
          organizationId,
          ...subscriberData,
          emailHash,
          status: listResult.Item.doubleOptIn ? 'pending' : subscriberData.status,
          engagement: {
            emailsSent: 0,
            emailsOpened: 0,
            emailsClicked: 0,
          },
          subscribedAt: now,
          createdAt: now,
          updatedAt: now,
        };

        currentBatch.push(subscriber);
        if (currentBatch.length === 25) {
          batches.push(currentBatch);
          currentBatch = [];
        }
        results.created++;
      } catch (error) {
        if (skipInvalid) {
          results.errors.push({
            email: subscriberData.email,
            error: error instanceof Error ? error.message : 'Unknown error',
          });
        } else {
          throw error;
        }
      }
    }

    if (currentBatch.length > 0) {
      batches.push(currentBatch);
    }

    for (const batch of batches) {
      await docClient.send(
        new BatchWriteCommand({
          RequestItems: {
            [SUBSCRIBERS_TABLE]: batch.map((item) => ({
              PutRequest: { Item: item },
            })),
          },
        })
      );
    }

    if (results.created > 0) {
      await docClient.send(
        new UpdateCommand({
          TableName: LISTS_TABLE,
          Key: { id: listId, organizationId },
          UpdateExpression:
            'SET #stats.#total = #stats.#total + :inc, #stats.#active = #stats.#active + :inc, #updatedAt = :updatedAt',
          ExpressionAttributeNames: {
            '#stats': 'stats',
            '#total': 'totalSubscribers',
            '#active': 'activeSubscribers',
            '#updatedAt': 'updatedAt',
          },
          ExpressionAttributeValues: {
            ':inc': results.created,
            ':updatedAt': now,
          },
        })
      );
    }

    logger.info('Bulk subscribers processed', { listId, organizationId, results });

    res.status(201).json({
      success: true,
      data: results,
    });
  })
);

// PUT /lists/:listId/subscribers/:subscriberId - Update subscriber
router.put(
  '/:listId/subscribers/:subscriberId',
  asyncHandler(async (req: Request, res: Response) => {
    const { listId, subscriberId } = req.params;
    const validatedData = CreateSubscriberSchema.partial().parse(req.body);

    const existing = await docClient.send(
      new GetCommand({
        TableName: SUBSCRIBERS_TABLE,
        Key: { id: subscriberId, listId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('Subscriber');
    }

    const updateExpressions: string[] = ['#updatedAt = :updatedAt'];
    const expressionAttributeNames: Record<string, string> = { '#updatedAt': 'updatedAt' };
    const expressionAttributeValues: Record<string, unknown> = {
      ':updatedAt': new Date().toISOString(),
    };

    Object.entries(validatedData).forEach(([key, value]) => {
      if (value !== undefined && key !== 'email') {
        updateExpressions.push(`#${key} = :${key}`);
        expressionAttributeNames[`#${key}`] = key;
        expressionAttributeValues[`:${key}`] = value;
      }
    });

    const result = await docClient.send(
      new UpdateCommand({
        TableName: SUBSCRIBERS_TABLE,
        Key: { id: subscriberId, listId },
        UpdateExpression: `SET ${updateExpressions.join(', ')}`,
        ExpressionAttributeNames: expressionAttributeNames,
        ExpressionAttributeValues: expressionAttributeValues,
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('Subscriber updated', { subscriberId, listId });

    res.json({
      success: true,
      data: result.Attributes,
    });
  })
);

// DELETE /lists/:listId/subscribers/:subscriberId - Remove subscriber
router.delete(
  '/:listId/subscribers/:subscriberId',
  asyncHandler(async (req: Request, res: Response) => {
    const { listId, subscriberId } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const existing = await docClient.send(
      new GetCommand({
        TableName: SUBSCRIBERS_TABLE,
        Key: { id: subscriberId, listId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('Subscriber');
    }

    await docClient.send(
      new DeleteCommand({
        TableName: SUBSCRIBERS_TABLE,
        Key: { id: subscriberId, listId },
      })
    );

    await docClient.send(
      new UpdateCommand({
        TableName: LISTS_TABLE,
        Key: { id: listId, organizationId },
        UpdateExpression:
          'SET #stats.#total = #stats.#total - :dec, #stats.#active = #stats.#active - :dec, #updatedAt = :updatedAt',
        ExpressionAttributeNames: {
          '#stats': 'stats',
          '#total': 'totalSubscribers',
          '#active': 'activeSubscribers',
          '#updatedAt': 'updatedAt',
        },
        ExpressionAttributeValues: {
          ':dec': 1,
          ':updatedAt': new Date().toISOString(),
        },
      })
    );

    logger.info('Subscriber removed', { subscriberId, listId });

    res.json({
      success: true,
      message: 'Subscriber removed successfully',
    });
  })
);

// POST /lists/:listId/subscribers/:subscriberId/unsubscribe - Unsubscribe
router.post(
  '/:listId/subscribers/:subscriberId/unsubscribe',
  asyncHandler(async (req: Request, res: Response) => {
    const { listId, subscriberId } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const existing = await docClient.send(
      new GetCommand({
        TableName: SUBSCRIBERS_TABLE,
        Key: { id: subscriberId, listId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('Subscriber');
    }

    if (existing.Item.status === 'unsubscribed') {
      throw new ConflictError('Subscriber is already unsubscribed');
    }

    const now = new Date().toISOString();

    await docClient.send(
      new UpdateCommand({
        TableName: SUBSCRIBERS_TABLE,
        Key: { id: subscriberId, listId },
        UpdateExpression:
          'SET #status = :status, #unsubscribedAt = :unsubscribedAt, #updatedAt = :updatedAt',
        ExpressionAttributeNames: {
          '#status': 'status',
          '#unsubscribedAt': 'unsubscribedAt',
          '#updatedAt': 'updatedAt',
        },
        ExpressionAttributeValues: {
          ':status': 'unsubscribed',
          ':unsubscribedAt': now,
          ':updatedAt': now,
        },
      })
    );

    await docClient.send(
      new UpdateCommand({
        TableName: LISTS_TABLE,
        Key: { id: listId, organizationId },
        UpdateExpression:
          'SET #stats.#active = #stats.#active - :dec, #stats.#unsubscribed = #stats.#unsubscribed + :inc, #updatedAt = :updatedAt',
        ExpressionAttributeNames: {
          '#stats': 'stats',
          '#active': 'activeSubscribers',
          '#unsubscribed': 'unsubscribed',
          '#updatedAt': 'updatedAt',
        },
        ExpressionAttributeValues: {
          ':dec': 1,
          ':inc': 1,
          ':updatedAt': now,
        },
      })
    );

    logger.info('Subscriber unsubscribed', { subscriberId, listId });

    res.json({
      success: true,
      message: 'Subscriber unsubscribed successfully',
    });
  })
);

// ==================== SEGMENT ROUTES ====================

// GET /segments - List all segments
router.get(
  '/segments',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const listId = req.query.listId as string;
    const limit = Math.min(parseInt(req.query.limit as string) || 20, 100);
    const cursor = req.query.cursor as string;

    logger.info('Listing segments', { organizationId, listId, limit });

    const params: QueryCommandInput = {
      TableName: SEGMENTS_TABLE,
      IndexName: 'organizationId-createdAt-index',
      KeyConditionExpression: 'organizationId = :orgId',
      ExpressionAttributeValues: {
        ':orgId': organizationId,
      },
      Limit: limit,
      ScanIndexForward: false,
    };

    if (listId) {
      params.FilterExpression = 'listId = :listId';
      params.ExpressionAttributeValues![':listId'] = listId;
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
        segments: result.Items || [],
        pagination: {
          limit,
          nextCursor,
          hasMore: !!result.LastEvaluatedKey,
        },
      },
    });
  })
);

// GET /segments/:id - Get segment by ID
router.get(
  '/segments/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    logger.info('Getting segment', { id, organizationId });

    const result = await docClient.send(
      new GetCommand({
        TableName: SEGMENTS_TABLE,
        Key: { id, organizationId },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('Segment');
    }

    res.json({
      success: true,
      data: result.Item,
    });
  })
);

// POST /segments - Create new segment
router.post(
  '/segments',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const validatedData = CreateSegmentSchema.parse(req.body);

    const listResult = await docClient.send(
      new GetCommand({
        TableName: LISTS_TABLE,
        Key: { id: validatedData.listId, organizationId },
      })
    );

    if (!listResult.Item) {
      throw new NotFoundError('List');
    }

    const now = new Date().toISOString();
    const segment: Segment = {
      id: uuidv4(),
      organizationId,
      ...validatedData,
      subscriberCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: SEGMENTS_TABLE,
        Item: segment,
        ConditionExpression: 'attribute_not_exists(id)',
      })
    );

    logger.info('Segment created', { segmentId: segment.id, organizationId });

    res.status(201).json({
      success: true,
      data: segment,
    });
  })
);

// PUT /segments/:id - Update segment
router.put(
  '/segments/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const validatedData = UpdateSegmentSchema.parse(req.body);

    const existing = await docClient.send(
      new GetCommand({
        TableName: SEGMENTS_TABLE,
        Key: { id, organizationId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('Segment');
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
        TableName: SEGMENTS_TABLE,
        Key: { id, organizationId },
        UpdateExpression: `SET ${updateExpressions.join(', ')}`,
        ExpressionAttributeNames: expressionAttributeNames,
        ExpressionAttributeValues: expressionAttributeValues,
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('Segment updated', { segmentId: id, organizationId });

    res.json({
      success: true,
      data: result.Attributes,
    });
  })
);

// DELETE /segments/:id - Delete segment
router.delete(
  '/segments/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const existing = await docClient.send(
      new GetCommand({
        TableName: SEGMENTS_TABLE,
        Key: { id, organizationId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('Segment');
    }

    await docClient.send(
      new DeleteCommand({
        TableName: SEGMENTS_TABLE,
        Key: { id, organizationId },
      })
    );

    logger.info('Segment deleted', { segmentId: id, organizationId });

    res.json({
      success: true,
      message: 'Segment deleted successfully',
    });
  })
);

// POST /segments/:id/calculate - Calculate segment subscribers
router.post(
  '/segments/:id/calculate',
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const segmentResult = await docClient.send(
      new GetCommand({
        TableName: SEGMENTS_TABLE,
        Key: { id, organizationId },
      })
    );

    if (!segmentResult.Item) {
      throw new NotFoundError('Segment');
    }

    const segment = segmentResult.Item as Segment;

    const subscribersResult = await docClient.send(
      new QueryCommand({
        TableName: SUBSCRIBERS_TABLE,
        IndexName: 'listId-createdAt-index',
        KeyConditionExpression: 'listId = :listId',
        FilterExpression: '#status = :status',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':listId': segment.listId,
          ':status': 'subscribed',
        },
      })
    );

    const subscribers = subscribersResult.Items || [];

    const matchingSubscribers = subscribers.filter((subscriber) => {
      const matchResults = segment.conditions.map((condition) => {
        const fieldValue = subscriber[condition.field] ?? subscriber.customFields?.[condition.field];

        switch (condition.operator) {
          case 'equals':
            return fieldValue === condition.value;
          case 'not_equals':
            return fieldValue !== condition.value;
          case 'contains':
            return String(fieldValue).includes(String(condition.value));
          case 'not_contains':
            return !String(fieldValue).includes(String(condition.value));
          case 'starts_with':
            return String(fieldValue).startsWith(String(condition.value));
          case 'ends_with':
            return String(fieldValue).endsWith(String(condition.value));
          case 'greater_than':
            return Number(fieldValue) > Number(condition.value);
          case 'less_than':
            return Number(fieldValue) < Number(condition.value);
          case 'is_empty':
            return !fieldValue || fieldValue === '';
          case 'is_not_empty':
            return fieldValue && fieldValue !== '';
          case 'in_list':
            return Array.isArray(condition.value) && condition.value.includes(fieldValue);
          case 'not_in_list':
            return Array.isArray(condition.value) && !condition.value.includes(fieldValue);
          case 'before':
            return new Date(String(fieldValue)) < new Date(String(condition.value));
          case 'after':
            return new Date(String(fieldValue)) > new Date(String(condition.value));
          case 'between':
            const date = new Date(String(fieldValue));
            return (
              date >= new Date(String(condition.value)) &&
              date <= new Date(String(condition.secondaryValue))
            );
          default:
            return false;
        }
      });

      return segment.conditionLogic === 'and'
        ? matchResults.every(Boolean)
        : matchResults.some(Boolean);
    });

    const now = new Date().toISOString();
    await docClient.send(
      new UpdateCommand({
        TableName: SEGMENTS_TABLE,
        Key: { id, organizationId },
        UpdateExpression:
          'SET #subscriberCount = :count, #lastCalculatedAt = :lastCalculatedAt, #updatedAt = :updatedAt',
        ExpressionAttributeNames: {
          '#subscriberCount': 'subscriberCount',
          '#lastCalculatedAt': 'lastCalculatedAt',
          '#updatedAt': 'updatedAt',
        },
        ExpressionAttributeValues: {
          ':count': matchingSubscribers.length,
          ':lastCalculatedAt': now,
          ':updatedAt': now,
        },
      })
    );

    logger.info('Segment calculated', {
      segmentId: id,
      subscriberCount: matchingSubscribers.length,
      organizationId,
    });

    res.json({
      success: true,
      data: {
        segmentId: id,
        subscriberCount: matchingSubscribers.length,
        lastCalculatedAt: now,
        sampleSubscribers: matchingSubscribers.slice(0, 10).map((s) => ({
          id: s.id,
          email: s.email,
          firstName: s.firstName,
          lastName: s.lastName,
        })),
      },
    });
  })
);

export default router;
