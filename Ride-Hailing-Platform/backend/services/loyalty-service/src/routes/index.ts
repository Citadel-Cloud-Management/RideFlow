import { Router, Request, Response, NextFunction } from 'express';
import { loyaltyService } from '../services/loyaltyService';
import { logger } from '../config/logger';
import { TIERS, getAllTiers, getNextTier, getPointsToNextTier, getTierProgress } from '../config/tiers';
import {
  UserType,
  PointsTransactionType,
  LoyaltyTier,
} from '../types/index';

const router = Router();

// ===========================================
// ACCOUNT ENDPOINTS
// ===========================================

/**
 * Get loyalty status
 * GET /api/v1/loyalty/status
 */
router.get('/status', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const status = await loyaltyService.getLoyaltyStatus(userId);

    if (!status) {
      // Create account if doesn't exist
      const userType = req.user?.role === 'driver' ? UserType.DRIVER : UserType.RIDER;
      await loyaltyService.getOrCreateAccount(userId, userType);
      const newStatus = await loyaltyService.getLoyaltyStatus(userId);
      return res.json({
        success: true,
        data: newStatus,
      });
    }

    // Add progress info
    const tierProgress = getTierProgress(status.account.tierPoints, status.account.tier);

    res.json({
      success: true,
      data: {
        ...status,
        tierProgress,
      },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Get tier information
 * GET /api/v1/loyalty/tiers
 */
router.get('/tiers', (req: Request, res: Response) => {
  const tiers = getAllTiers();

  res.json({
    success: true,
    data: { tiers },
  });
});

/**
 * Get tier benefits for user
 * GET /api/v1/loyalty/benefits
 */
router.get('/benefits', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const benefits = await loyaltyService.getTierBenefits(userId);

    res.json({
      success: true,
      data: { benefits },
    });
  } catch (error) {
    next(error);
  }
});

// ===========================================
// POINTS ENDPOINTS
// ===========================================

/**
 * Get points history
 * GET /api/v1/loyalty/points/history
 */
router.get('/points/history', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const limit = parseInt(req.query.limit as string) || 20;
    const status = await loyaltyService.getLoyaltyStatus(userId);

    res.json({
      success: true,
      data: {
        transactions: status?.recentTransactions || [],
        currentPoints: status?.account.currentPoints || 0,
      },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Record ride completion (internal service call)
 * POST /api/v1/loyalty/points/ride
 */
router.post('/points/ride', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { userId, userType, rideId, fareAmount, rating } = req.body;

    if (!userId || !rideId || fareAmount === undefined) {
      return res.status(400).json({
        success: false,
        error: 'userId, rideId, and fareAmount are required',
      });
    }

    const transaction = await loyaltyService.recordRideCompletion({
      userId,
      userType: userType || UserType.RIDER,
      rideId,
      fareAmount,
      rating,
    });

    res.json({
      success: true,
      data: { transaction },
    });
  } catch (error) {
    next(error);
  }
});

// ===========================================
// REWARDS ENDPOINTS
// ===========================================

/**
 * Get available rewards
 * GET /api/v1/loyalty/rewards
 */
router.get('/rewards', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const status = await loyaltyService.getLoyaltyStatus(userId);

    res.json({
      success: true,
      data: {
        userRewards: status?.availableRewards || [],
        currentPoints: status?.account.currentPoints || 0,
      },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Redeem reward
 * POST /api/v1/loyalty/rewards/:rewardId/redeem
 */
router.post('/rewards/:rewardId/redeem', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const { rewardId } = req.params;

    const userReward = await loyaltyService.redeemReward(userId, rewardId);

    res.status(201).json({
      success: true,
      data: { reward: userReward },
      message: 'Reward redeemed successfully!',
    });
  } catch (error: any) {
    if (error.message.includes('Insufficient points')) {
      return res.status(400).json({
        success: false,
        error: error.message,
      });
    }
    if (error.message.includes('not found') || error.message.includes('not available')) {
      return res.status(404).json({
        success: false,
        error: error.message,
      });
    }
    next(error);
  }
});

// ===========================================
// CHALLENGES ENDPOINTS
// ===========================================

/**
 * Get challenges
 * GET /api/v1/loyalty/challenges
 */
router.get('/challenges', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const status = await loyaltyService.getLoyaltyStatus(userId);

    res.json({
      success: true,
      data: {
        activeChallenges: status?.activeChallenges || [],
      },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Join challenge
 * POST /api/v1/loyalty/challenges/:challengeId/join
 */
router.post('/challenges/:challengeId/join', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const { challengeId } = req.params;

    const userChallenge = await loyaltyService.joinChallenge(userId, challengeId);

    res.status(201).json({
      success: true,
      data: { challenge: userChallenge },
      message: 'Challenge joined!',
    });
  } catch (error: any) {
    if (error.message.includes('Already joined')) {
      return res.status(409).json({
        success: false,
        error: error.message,
      });
    }
    next(error);
  }
});

/**
 * Claim challenge reward
 * POST /api/v1/loyalty/challenges/:userChallengeId/claim
 */
router.post('/challenges/:userChallengeId/claim', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const { userChallengeId } = req.params;

    await loyaltyService.claimChallengeReward(userId, userChallengeId);

    res.json({
      success: true,
      message: 'Reward claimed!',
    });
  } catch (error: any) {
    if (error.message.includes('not completed')) {
      return res.status(400).json({
        success: false,
        error: error.message,
      });
    }
    next(error);
  }
});

// ===========================================
// REFERRAL ENDPOINTS
// ===========================================

/**
 * Get referral info
 * GET /api/v1/loyalty/referral
 */
router.get('/referral', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const status = await loyaltyService.getLoyaltyStatus(userId);

    res.json({
      success: true,
      data: {
        referralCode: status?.account.referralCode,
        referralCount: status?.account.referralCount || 0,
        referralEarnings: status?.account.referralEarnings || 0,
      },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Apply referral code
 * POST /api/v1/loyalty/referral/apply
 */
router.post('/referral/apply', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const { referralCode } = req.body;

    if (!referralCode) {
      return res.status(400).json({
        success: false,
        error: 'Referral code is required',
      });
    }

    const referral = await loyaltyService.applyReferralCode(userId, referralCode);

    res.json({
      success: true,
      data: { referral },
      message: 'Referral code applied! You earned bonus points.',
    });
  } catch (error: any) {
    if (error.message.includes('Invalid')) {
      return res.status(404).json({
        success: false,
        error: error.message,
      });
    }
    if (error.message.includes('your own')) {
      return res.status(400).json({
        success: false,
        error: error.message,
      });
    }
    next(error);
  }
});

// ===========================================
// LEADERBOARD ENDPOINTS
// ===========================================

/**
 * Get leaderboard
 * GET /api/v1/loyalty/leaderboard
 */
router.get('/leaderboard', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const period = req.query.period as string;
    const limit = parseInt(req.query.limit as string) || 10;

    const leaderboard = await loyaltyService.getLeaderboard(period, limit);

    res.json({
      success: true,
      data: { leaderboard },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Get user's rank
 * GET /api/v1/loyalty/leaderboard/me
 */
router.get('/leaderboard/me', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const period = req.query.period as string;
    const rank = await loyaltyService.getUserRank(userId, period);

    res.json({
      success: true,
      data: { rank },
    });
  } catch (error) {
    next(error);
  }
});

// ===========================================
// SERVICE-TO-SERVICE ENDPOINTS
// ===========================================

/**
 * Get tier benefits for ride calculation
 * GET /api/v1/loyalty/benefits/:userId
 */
router.get('/benefits/:userId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { userId } = req.params;
    const benefits = await loyaltyService.getTierBenefits(userId);

    res.json({
      success: true,
      data: { benefits },
    });
  } catch (error) {
    next(error);
  }
});

export default router;
