import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  QueryCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';
import { asyncHandler, NotFoundError, ValidationError, ConflictError } from '../middleware/errorHandler';
import logger from '../utils/logger';

const router = Router();

// AWS Clients
const dynamoClient = new DynamoDBClient({
  region: process.env.AWS_REGION || 'us-east-1',
});
const docClient = DynamoDBDocumentClient.from(dynamoClient);
const snsClient = new SNSClient({ region: process.env.AWS_REGION || 'us-east-1' });

// Table names
const REFERRALS_TABLE = process.env.REFERRALS_TABLE || 'growth-referrals';
const REFERRAL_CODES_TABLE = process.env.REFERRAL_CODES_TABLE || 'growth-referral-codes';

// Validation schemas
const CreateReferralProgramSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  rewardType: z.enum(['credits', 'discount', 'cash', 'points', 'custom']),
  referrerReward: z.object({
    type: z.enum(['fixed', 'percentage']),
    value: z.number().positive(),
    maxReward: z.number().positive().optional(),
    currency: z.string().optional(),
  }),
  refereeReward: z.object({
    type: z.enum(['fixed', 'percentage']),
    value: z.number().positive(),
    maxReward: z.number().positive().optional(),
    currency: z.string().optional(),
  }),
  conditions: z.object({
    minPurchase: z.number().nonnegative().optional(),
    validDays: z.number().positive().optional(),
    maxReferrals: z.number().positive().optional(),
    requireVerification: z.boolean().optional(),
    eligibleProducts: z.array(z.string()).optional(),
  }).optional(),
  status: z.enum(['active', 'paused', 'ended']).default('active'),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
});

const GenerateReferralCodeSchema = z.object({
  programId: z.string().uuid(),
  userId: z.string().min(1),
  customCode: z.string().min(4).max(20).optional(),
  metadata: z.record(z.unknown()).optional(),
});

const TrackReferralSchema = z.object({
  referralCode: z.string().min(1),
  refereeId: z.string().min(1),
  eventType: z.enum(['click', 'signup', 'purchase', 'conversion']),
  eventData: z.object({
    source: z.string().optional(),
    medium: z.string().optional(),
    campaign: z.string().optional(),
    purchaseAmount: z.number().optional(),
    productId: z.string().optional(),
  }).optional(),
});

const ClaimRewardSchema = z.object({
  referralCode: z.string().min(1),
  refereeId: z.string().min(1),
  conversionType: z.enum(['signup', 'purchase', 'subscription']),
  conversionValue: z.number().nonnegative().optional(),
});

// Helper functions
const generateReferralCode = (prefix?: string): string => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return prefix ? `${prefix}-${code}` : code;
};

const calculateReward = (
  rewardConfig: { type: string; value: number; maxReward?: number },
  purchaseAmount?: number
): number => {
  if (rewardConfig.type === 'fixed') {
    return rewardConfig.value;
  }

  if (rewardConfig.type === 'percentage' && purchaseAmount) {
    const reward = (purchaseAmount * rewardConfig.value) / 100;
    return rewardConfig.maxReward ? Math.min(reward, rewardConfig.maxReward) : reward;
  }

  return 0;
};

// Routes

// Create a new referral program
router.post(
  '/programs',
  asyncHandler(async (req: Request, res: Response) => {
    const data = CreateReferralProgramSchema.parse(req.body);
    const programId = uuidv4();
    const now = new Date().toISOString();

    const program = {
      PK: `PROGRAM#${programId}`,
      SK: 'METADATA',
      programId,
      ...data,
      createdAt: now,
      updatedAt: now,
      totalReferrals: 0,
      totalConversions: 0,
      totalRewardsPaid: 0,
    };

    await docClient.send(
      new PutCommand({
        TableName: REFERRALS_TABLE,
        Item: program,
        ConditionExpression: 'attribute_not_exists(PK)',
      })
    );

    logger.info('Referral program created', { programId, name: data.name });

    res.status(201).json({
      success: true,
      data: {
        programId,
        ...data,
        createdAt: now,
      },
    });
  })
);

// Get referral program by ID
router.get(
  '/programs/:programId',
  asyncHandler(async (req: Request, res: Response) => {
    const { programId } = req.params;

    const result = await docClient.send(
      new GetCommand({
        TableName: REFERRALS_TABLE,
        Key: {
          PK: `PROGRAM#${programId}`,
          SK: 'METADATA',
        },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('Referral program', programId);
    }

    res.json({
      success: true,
      data: result.Item,
    });
  })
);

// List all referral programs
router.get(
  '/programs',
  asyncHandler(async (req: Request, res: Response) => {
    const { status, limit = '50' } = req.query;

    const result = await docClient.send(
      new QueryCommand({
        TableName: REFERRALS_TABLE,
        IndexName: 'GSI1',
        KeyConditionExpression: 'GSI1PK = :pk',
        FilterExpression: status ? '#status = :status' : undefined,
        ExpressionAttributeNames: status ? { '#status': 'status' } : undefined,
        ExpressionAttributeValues: {
          ':pk': 'PROGRAMS',
          ...(status && { ':status': status }),
        },
        Limit: parseInt(limit as string, 10),
      })
    );

    res.json({
      success: true,
      data: result.Items || [],
      count: result.Count || 0,
    });
  })
);

// Generate referral code for a user
router.post(
  '/codes',
  asyncHandler(async (req: Request, res: Response) => {
    const data = GenerateReferralCodeSchema.parse(req.body);
    const now = new Date().toISOString();

    // Check if program exists
    const programResult = await docClient.send(
      new GetCommand({
        TableName: REFERRALS_TABLE,
        Key: {
          PK: `PROGRAM#${data.programId}`,
          SK: 'METADATA',
        },
      })
    );

    if (!programResult.Item) {
      throw new NotFoundError('Referral program', data.programId);
    }

    // Check if user already has a code for this program
    const existingCode = await docClient.send(
      new QueryCommand({
        TableName: REFERRAL_CODES_TABLE,
        IndexName: 'UserProgramIndex',
        KeyConditionExpression: 'userId = :userId AND programId = :programId',
        ExpressionAttributeValues: {
          ':userId': data.userId,
          ':programId': data.programId,
        },
        Limit: 1,
      })
    );

    if (existingCode.Items && existingCode.Items.length > 0) {
      throw new ConflictError('User already has a referral code for this program');
    }

    const code = data.customCode || generateReferralCode();
    const codeId = uuidv4();

    const referralCode = {
      PK: `CODE#${code}`,
      SK: 'METADATA',
      codeId,
      code,
      programId: data.programId,
      userId: data.userId,
      metadata: data.metadata || {},
      createdAt: now,
      clicks: 0,
      signups: 0,
      conversions: 0,
      totalRewardsEarned: 0,
      status: 'active',
    };

    await docClient.send(
      new PutCommand({
        TableName: REFERRAL_CODES_TABLE,
        Item: referralCode,
        ConditionExpression: 'attribute_not_exists(PK)',
      })
    );

    logger.info('Referral code generated', {
      codeId,
      code,
      programId: data.programId,
      userId: data.userId,
    });

    res.status(201).json({
      success: true,
      data: {
        codeId,
        code,
        programId: data.programId,
        userId: data.userId,
        createdAt: now,
        referralLink: `${process.env.APP_URL || 'https://app.rideflow.com'}/ref/${code}`,
      },
    });
  })
);

// Get referral code details
router.get(
  '/codes/:code',
  asyncHandler(async (req: Request, res: Response) => {
    const { code } = req.params;

    const result = await docClient.send(
      new GetCommand({
        TableName: REFERRAL_CODES_TABLE,
        Key: {
          PK: `CODE#${code}`,
          SK: 'METADATA',
        },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('Referral code', code);
    }

    res.json({
      success: true,
      data: result.Item,
    });
  })
);

// Get user's referral codes
router.get(
  '/users/:userId/codes',
  asyncHandler(async (req: Request, res: Response) => {
    const { userId } = req.params;

    const result = await docClient.send(
      new QueryCommand({
        TableName: REFERRAL_CODES_TABLE,
        IndexName: 'UserIndex',
        KeyConditionExpression: 'userId = :userId',
        ExpressionAttributeValues: {
          ':userId': userId,
        },
      })
    );

    res.json({
      success: true,
      data: result.Items || [],
      count: result.Count || 0,
    });
  })
);

// Track referral event (click, signup, purchase)
router.post(
  '/track',
  asyncHandler(async (req: Request, res: Response) => {
    const data = TrackReferralSchema.parse(req.body);
    const now = new Date().toISOString();

    // Get referral code
    const codeResult = await docClient.send(
      new GetCommand({
        TableName: REFERRAL_CODES_TABLE,
        Key: {
          PK: `CODE#${data.referralCode}`,
          SK: 'METADATA',
        },
      })
    );

    if (!codeResult.Item) {
      throw new NotFoundError('Referral code', data.referralCode);
    }

    const referralCode = codeResult.Item;

    // Update metrics based on event type
    const updateExpressions: string[] = ['#updatedAt = :updatedAt'];
    const expressionAttributeNames: Record<string, string> = {
      '#updatedAt': 'updatedAt',
    };
    const expressionAttributeValues: Record<string, unknown> = {
      ':updatedAt': now,
      ':inc': 1,
    };

    switch (data.eventType) {
      case 'click':
        updateExpressions.push('#clicks = #clicks + :inc');
        expressionAttributeNames['#clicks'] = 'clicks';
        break;
      case 'signup':
        updateExpressions.push('#signups = #signups + :inc');
        expressionAttributeNames['#signups'] = 'signups';
        break;
      case 'conversion':
      case 'purchase':
        updateExpressions.push('#conversions = #conversions + :inc');
        expressionAttributeNames['#conversions'] = 'conversions';
        break;
    }

    await docClient.send(
      new UpdateCommand({
        TableName: REFERRAL_CODES_TABLE,
        Key: {
          PK: `CODE#${data.referralCode}`,
          SK: 'METADATA',
        },
        UpdateExpression: `SET ${updateExpressions.join(', ')}`,
        ExpressionAttributeNames: expressionAttributeNames,
        ExpressionAttributeValues: expressionAttributeValues,
      })
    );

    // Store referral event
    const eventId = uuidv4();
    await docClient.send(
      new PutCommand({
        TableName: REFERRALS_TABLE,
        Item: {
          PK: `CODE#${data.referralCode}`,
          SK: `EVENT#${now}#${eventId}`,
          eventId,
          referralCode: data.referralCode,
          referrerId: referralCode.userId,
          refereeId: data.refereeId,
          eventType: data.eventType,
          eventData: data.eventData || {},
          createdAt: now,
        },
      })
    );

    // Publish to SNS for downstream processing
    if (process.env.REFERRAL_EVENTS_TOPIC_ARN) {
      await snsClient.send(
        new PublishCommand({
          TopicArn: process.env.REFERRAL_EVENTS_TOPIC_ARN,
          Message: JSON.stringify({
            eventId,
            eventType: data.eventType,
            referralCode: data.referralCode,
            referrerId: referralCode.userId,
            refereeId: data.refereeId,
            programId: referralCode.programId,
            timestamp: now,
            eventData: data.eventData,
          }),
          MessageAttributes: {
            eventType: {
              DataType: 'String',
              StringValue: data.eventType,
            },
          },
        })
      );
    }

    logger.info('Referral event tracked', {
      eventId,
      eventType: data.eventType,
      referralCode: data.referralCode,
      refereeId: data.refereeId,
    });

    res.status(201).json({
      success: true,
      data: {
        eventId,
        eventType: data.eventType,
        trackedAt: now,
      },
    });
  })
);

// Claim referral reward
router.post(
  '/rewards/claim',
  asyncHandler(async (req: Request, res: Response) => {
    const data = ClaimRewardSchema.parse(req.body);
    const now = new Date().toISOString();

    // Get referral code
    const codeResult = await docClient.send(
      new GetCommand({
        TableName: REFERRAL_CODES_TABLE,
        Key: {
          PK: `CODE#${data.referralCode}`,
          SK: 'METADATA',
        },
      })
    );

    if (!codeResult.Item) {
      throw new NotFoundError('Referral code', data.referralCode);
    }

    const referralCode = codeResult.Item;

    // Get program details
    const programResult = await docClient.send(
      new GetCommand({
        TableName: REFERRALS_TABLE,
        Key: {
          PK: `PROGRAM#${referralCode.programId}`,
          SK: 'METADATA',
        },
      })
    );

    if (!programResult.Item) {
      throw new NotFoundError('Referral program', referralCode.programId as string);
    }

    const program = programResult.Item;

    // Validate program is active
    if (program.status !== 'active') {
      throw new ValidationError('Referral program is not active');
    }

    // Calculate rewards
    const referrerReward = calculateReward(
      program.referrerReward as { type: string; value: number; maxReward?: number },
      data.conversionValue
    );
    const refereeReward = calculateReward(
      program.refereeReward as { type: string; value: number; maxReward?: number },
      data.conversionValue
    );

    const rewardId = uuidv4();

    // Store reward claim
    await docClient.send(
      new PutCommand({
        TableName: REFERRALS_TABLE,
        Item: {
          PK: `REWARD#${rewardId}`,
          SK: 'METADATA',
          rewardId,
          referralCode: data.referralCode,
          programId: referralCode.programId,
          referrerId: referralCode.userId,
          refereeId: data.refereeId,
          conversionType: data.conversionType,
          conversionValue: data.conversionValue,
          referrerReward,
          refereeReward,
          status: 'pending',
          createdAt: now,
        },
      })
    );

    // Update referral code stats
    await docClient.send(
      new UpdateCommand({
        TableName: REFERRAL_CODES_TABLE,
        Key: {
          PK: `CODE#${data.referralCode}`,
          SK: 'METADATA',
        },
        UpdateExpression:
          'SET totalRewardsEarned = totalRewardsEarned + :reward, updatedAt = :now',
        ExpressionAttributeValues: {
          ':reward': referrerReward,
          ':now': now,
        },
      })
    );

    logger.info('Referral reward claimed', {
      rewardId,
      referralCode: data.referralCode,
      referrerReward,
      refereeReward,
    });

    res.status(201).json({
      success: true,
      data: {
        rewardId,
        referrerReward: {
          userId: referralCode.userId,
          amount: referrerReward,
          type: program.rewardType,
        },
        refereeReward: {
          userId: data.refereeId,
          amount: refereeReward,
          type: program.rewardType,
        },
        status: 'pending',
        createdAt: now,
      },
    });
  })
);

// Get referral statistics for a user
router.get(
  '/users/:userId/stats',
  asyncHandler(async (req: Request, res: Response) => {
    const { userId } = req.params;

    // Get all referral codes for user
    const codesResult = await docClient.send(
      new QueryCommand({
        TableName: REFERRAL_CODES_TABLE,
        IndexName: 'UserIndex',
        KeyConditionExpression: 'userId = :userId',
        ExpressionAttributeValues: {
          ':userId': userId,
        },
      })
    );

    const codes = codesResult.Items || [];

    const stats = {
      totalCodes: codes.length,
      totalClicks: 0,
      totalSignups: 0,
      totalConversions: 0,
      totalRewardsEarned: 0,
      codes: codes.map((code) => ({
        code: code.code,
        programId: code.programId,
        clicks: code.clicks || 0,
        signups: code.signups || 0,
        conversions: code.conversions || 0,
        rewardsEarned: code.totalRewardsEarned || 0,
      })),
    };

    for (const code of codes) {
      stats.totalClicks += code.clicks || 0;
      stats.totalSignups += code.signups || 0;
      stats.totalConversions += code.conversions || 0;
      stats.totalRewardsEarned += code.totalRewardsEarned || 0;
    }

    res.json({
      success: true,
      data: stats,
    });
  })
);

// Get leaderboard
router.get(
  '/leaderboard',
  asyncHandler(async (req: Request, res: Response) => {
    const { programId, metric = 'conversions', limit = '10' } = req.query;

    if (!programId) {
      throw new ValidationError('programId is required');
    }

    const result = await docClient.send(
      new QueryCommand({
        TableName: REFERRAL_CODES_TABLE,
        IndexName: 'ProgramIndex',
        KeyConditionExpression: 'programId = :programId',
        ExpressionAttributeValues: {
          ':programId': programId,
        },
      })
    );

    const codes = result.Items || [];

    // Sort by metric
    const sortedCodes = codes.sort((a, b) => {
      const aValue = a[metric as string] || 0;
      const bValue = b[metric as string] || 0;
      return (bValue as number) - (aValue as number);
    });

    const leaderboard = sortedCodes
      .slice(0, parseInt(limit as string, 10))
      .map((code, index) => ({
        rank: index + 1,
        userId: code.userId,
        code: code.code,
        clicks: code.clicks || 0,
        signups: code.signups || 0,
        conversions: code.conversions || 0,
        rewardsEarned: code.totalRewardsEarned || 0,
      }));

    res.json({
      success: true,
      data: {
        programId,
        metric,
        leaderboard,
      },
    });
  })
);

export default router;
