import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  QueryCommand,
  UpdateCommand,
  DeleteCommand,
} from '@aws-sdk/lib-dynamodb';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';
import { v4 as uuidv4 } from 'uuid';
import logger from '../utils/logger';
import { asyncHandler, NotFoundError, ValidationError } from '../middleware/errorHandler';

const router = Router();

const dynamoClient = new DynamoDBClient({ region: process.env.AWS_REGION || 'us-east-1' });
const docClient = DynamoDBDocumentClient.from(dynamoClient);
const s3Client = new S3Client({ region: process.env.AWS_REGION || 'us-east-1' });
const snsClient = new SNSClient({ region: process.env.AWS_REGION || 'us-east-1' });

const POSTS_TABLE = process.env.POSTS_TABLE || 'social-posts';
const MEDIA_BUCKET = process.env.MEDIA_BUCKET || 'social-media-assets';
const POST_TOPIC_ARN = process.env.POST_TOPIC_ARN || '';

const PostPlatform = z.enum(['twitter', 'facebook', 'instagram', 'linkedin', 'tiktok']);
const PostStatus = z.enum(['draft', 'scheduled', 'published', 'failed', 'archived']);

const CreatePostSchema = z.object({
  title: z.string().min(1).max(200),
  content: z.string().min(1).max(5000),
  platforms: z.array(PostPlatform).min(1),
  scheduledAt: z.string().datetime().optional(),
  hashtags: z.array(z.string()).max(30).optional(),
  mediaUrls: z.array(z.string().url()).max(10).optional(),
  campaignId: z.string().optional(),
  metadata: z.record(z.unknown()).optional(),
});

const UpdatePostSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  content: z.string().min(1).max(5000).optional(),
  platforms: z.array(PostPlatform).min(1).optional(),
  scheduledAt: z.string().datetime().optional(),
  hashtags: z.array(z.string()).max(30).optional(),
  status: PostStatus.optional(),
  metadata: z.record(z.unknown()).optional(),
});

const ListPostsSchema = z.object({
  status: PostStatus.optional(),
  platform: PostPlatform.optional(),
  campaignId: z.string().optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  limit: z.coerce.number().min(1).max(100).default(20),
  nextToken: z.string().optional(),
});

interface SocialPost {
  postId: string;
  organizationId: string;
  title: string;
  content: string;
  platforms: string[];
  status: string;
  scheduledAt?: string;
  publishedAt?: string;
  hashtags: string[];
  mediaUrls: string[];
  campaignId?: string;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

// Create a new social post
router.post(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const userId = req.headers['x-user-id'] as string || 'system';

    const validatedData = CreatePostSchema.parse(req.body);

    const postId = uuidv4();
    const now = new Date().toISOString();

    const post: SocialPost = {
      postId,
      organizationId,
      title: validatedData.title,
      content: validatedData.content,
      platforms: validatedData.platforms,
      status: validatedData.scheduledAt ? 'scheduled' : 'draft',
      scheduledAt: validatedData.scheduledAt,
      hashtags: validatedData.hashtags || [],
      mediaUrls: validatedData.mediaUrls || [],
      campaignId: validatedData.campaignId,
      metadata: validatedData.metadata || {},
      createdAt: now,
      updatedAt: now,
      createdBy: userId,
    };

    await docClient.send(
      new PutCommand({
        TableName: POSTS_TABLE,
        Item: post,
        ConditionExpression: 'attribute_not_exists(postId)',
      })
    );

    if (POST_TOPIC_ARN) {
      await snsClient.send(
        new PublishCommand({
          TopicArn: POST_TOPIC_ARN,
          Message: JSON.stringify({
            eventType: 'POST_CREATED',
            postId,
            organizationId,
            platforms: validatedData.platforms,
            scheduledAt: validatedData.scheduledAt,
          }),
          MessageAttributes: {
            eventType: {
              DataType: 'String',
              StringValue: 'POST_CREATED',
            },
          },
        })
      );
    }

    logger.info('Post created', { postId, organizationId });

    res.status(201).json({
      success: true,
      data: post,
    });
  })
);

// Get a single post by ID
router.get(
  '/:postId',
  asyncHandler(async (req: Request, res: Response) => {
    const { postId } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const result = await docClient.send(
      new GetCommand({
        TableName: POSTS_TABLE,
        Key: { postId, organizationId },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('Post');
    }

    res.json({
      success: true,
      data: result.Item,
    });
  })
);

// List posts with filters
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const filters = ListPostsSchema.parse(req.query);

    let filterExpression = 'organizationId = :orgId';
    const expressionValues: Record<string, unknown> = {
      ':orgId': organizationId,
    };
    const expressionNames: Record<string, string> = {};

    if (filters.status) {
      filterExpression += ' AND #status = :status';
      expressionValues[':status'] = filters.status;
      expressionNames['#status'] = 'status';
    }

    if (filters.campaignId) {
      filterExpression += ' AND campaignId = :campaignId';
      expressionValues[':campaignId'] = filters.campaignId;
    }

    const result = await docClient.send(
      new QueryCommand({
        TableName: POSTS_TABLE,
        IndexName: 'organizationId-createdAt-index',
        KeyConditionExpression: 'organizationId = :orgId',
        FilterExpression: filters.status || filters.campaignId
          ? filterExpression.replace('organizationId = :orgId AND ', '')
          : undefined,
        ExpressionAttributeValues: expressionValues,
        ExpressionAttributeNames: Object.keys(expressionNames).length > 0 ? expressionNames : undefined,
        Limit: filters.limit,
        ExclusiveStartKey: filters.nextToken
          ? JSON.parse(Buffer.from(filters.nextToken, 'base64').toString())
          : undefined,
        ScanIndexForward: false,
      })
    );

    const nextToken = result.LastEvaluatedKey
      ? Buffer.from(JSON.stringify(result.LastEvaluatedKey)).toString('base64')
      : undefined;

    res.json({
      success: true,
      data: {
        posts: result.Items || [],
        nextToken,
        count: result.Items?.length || 0,
      },
    });
  })
);

// Update a post
router.put(
  '/:postId',
  asyncHandler(async (req: Request, res: Response) => {
    const { postId } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const validatedData = UpdatePostSchema.parse(req.body);

    const existing = await docClient.send(
      new GetCommand({
        TableName: POSTS_TABLE,
        Key: { postId, organizationId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('Post');
    }

    if (existing.Item.status === 'published') {
      throw new ValidationError('Cannot update a published post');
    }

    const updateExpressions: string[] = ['#updatedAt = :updatedAt'];
    const expressionValues: Record<string, unknown> = {
      ':updatedAt': new Date().toISOString(),
    };
    const expressionNames: Record<string, string> = {
      '#updatedAt': 'updatedAt',
    };

    Object.entries(validatedData).forEach(([key, value]) => {
      if (value !== undefined) {
        updateExpressions.push(`#${key} = :${key}`);
        expressionValues[`:${key}`] = value;
        expressionNames[`#${key}`] = key;
      }
    });

    const result = await docClient.send(
      new UpdateCommand({
        TableName: POSTS_TABLE,
        Key: { postId, organizationId },
        UpdateExpression: `SET ${updateExpressions.join(', ')}`,
        ExpressionAttributeValues: expressionValues,
        ExpressionAttributeNames: expressionNames,
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('Post updated', { postId, organizationId });

    res.json({
      success: true,
      data: result.Attributes,
    });
  })
);

// Delete a post
router.delete(
  '/:postId',
  asyncHandler(async (req: Request, res: Response) => {
    const { postId } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const existing = await docClient.send(
      new GetCommand({
        TableName: POSTS_TABLE,
        Key: { postId, organizationId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('Post');
    }

    await docClient.send(
      new DeleteCommand({
        TableName: POSTS_TABLE,
        Key: { postId, organizationId },
      })
    );

    logger.info('Post deleted', { postId, organizationId });

    res.json({
      success: true,
      message: 'Post deleted successfully',
    });
  })
);

// Duplicate a post
router.post(
  '/:postId/duplicate',
  asyncHandler(async (req: Request, res: Response) => {
    const { postId } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const userId = req.headers['x-user-id'] as string || 'system';

    const existing = await docClient.send(
      new GetCommand({
        TableName: POSTS_TABLE,
        Key: { postId, organizationId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('Post');
    }

    const newPostId = uuidv4();
    const now = new Date().toISOString();

    const duplicatedPost: SocialPost = {
      ...(existing.Item as SocialPost),
      postId: newPostId,
      title: `${existing.Item.title} (Copy)`,
      status: 'draft',
      scheduledAt: undefined,
      publishedAt: undefined,
      createdAt: now,
      updatedAt: now,
      createdBy: userId,
    };

    await docClient.send(
      new PutCommand({
        TableName: POSTS_TABLE,
        Item: duplicatedPost,
      })
    );

    logger.info('Post duplicated', { originalPostId: postId, newPostId, organizationId });

    res.status(201).json({
      success: true,
      data: duplicatedPost,
    });
  })
);

// Upload media for a post
router.post(
  '/:postId/media',
  asyncHandler(async (req: Request, res: Response) => {
    const { postId } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const { filename, contentType, content } = req.body;

    if (!filename || !contentType || !content) {
      throw new ValidationError('filename, contentType, and content are required');
    }

    const mediaId = uuidv4();
    const key = `${organizationId}/${postId}/${mediaId}-${filename}`;

    await s3Client.send(
      new PutObjectCommand({
        Bucket: MEDIA_BUCKET,
        Key: key,
        Body: Buffer.from(content, 'base64'),
        ContentType: contentType,
        Metadata: {
          postId: postId || '',
          organizationId: organizationId || '',
          originalFilename: filename || '',
        },
      })
    );

    const mediaUrl = `https://${MEDIA_BUCKET}.s3.amazonaws.com/${key}`;

    // Update post with new media URL
    await docClient.send(
      new UpdateCommand({
        TableName: POSTS_TABLE,
        Key: { postId, organizationId },
        UpdateExpression: 'SET mediaUrls = list_append(if_not_exists(mediaUrls, :empty), :newUrl), updatedAt = :now',
        ExpressionAttributeValues: {
          ':empty': [],
          ':newUrl': [mediaUrl],
          ':now': new Date().toISOString(),
        },
      })
    );

    logger.info('Media uploaded', { postId, mediaId, organizationId });

    res.status(201).json({
      success: true,
      data: {
        mediaId,
        url: mediaUrl,
        filename,
        contentType,
      },
    });
  })
);

// Publish a post immediately
router.post(
  '/:postId/publish',
  asyncHandler(async (req: Request, res: Response) => {
    const { postId } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const existing = await docClient.send(
      new GetCommand({
        TableName: POSTS_TABLE,
        Key: { postId, organizationId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('Post');
    }

    if (existing.Item.status === 'published') {
      throw new ValidationError('Post is already published');
    }

    const now = new Date().toISOString();

    const result = await docClient.send(
      new UpdateCommand({
        TableName: POSTS_TABLE,
        Key: { postId, organizationId },
        UpdateExpression: 'SET #status = :status, publishedAt = :publishedAt, updatedAt = :updatedAt',
        ExpressionAttributeNames: {
          '#status': 'status',
        },
        ExpressionAttributeValues: {
          ':status': 'published',
          ':publishedAt': now,
          ':updatedAt': now,
        },
        ReturnValues: 'ALL_NEW',
      })
    );

    if (POST_TOPIC_ARN) {
      await snsClient.send(
        new PublishCommand({
          TopicArn: POST_TOPIC_ARN,
          Message: JSON.stringify({
            eventType: 'POST_PUBLISHED',
            postId,
            organizationId,
            platforms: existing.Item.platforms,
            publishedAt: now,
          }),
          MessageAttributes: {
            eventType: {
              DataType: 'String',
              StringValue: 'POST_PUBLISHED',
            },
          },
        })
      );
    }

    logger.info('Post published', { postId, organizationId });

    res.json({
      success: true,
      data: result.Attributes,
    });
  })
);

export default router;
