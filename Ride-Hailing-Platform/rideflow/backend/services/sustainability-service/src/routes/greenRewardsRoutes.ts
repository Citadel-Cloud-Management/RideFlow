import express, { Request, Response, NextFunction } from 'express';
import { z } from 'zod';

const router = express.Router();

// Middleware to extract user
const extractUser = (req: Request, res: Response, next: NextFunction) => {
  const userId = (req as any).user?.id || req.headers['x-user-id'] as string;
  const userType = (req.headers['x-user-type'] as string) || 'RIDER';
  if (!userId) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  (req as any).userId = userId;
  (req as any).userType = userType;
  next();
};

// ============================================
// LEADERBOARD ROUTES
// ============================================

// GET /leaderboard - Get green leaderboard
router.get('/leaderboard', async (req: Request, res: Response) => {
  try {
    const { period = 'monthly', limit = 50, category = 'overall' } = req.query;

    res.json({
      success: true,
      data: {
        period,
        category,
        rankings: [],
        total: 0,
        updatedAt: new Date().toISOString(),
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /leaderboard/my-rank - Get user's rank
router.get('/leaderboard/my-rank', extractUser, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const { period = 'monthly', category = 'overall' } = req.query;

    res.json({
      success: true,
      data: {
        userId,
        period,
        category,
        rank: 0,
        totalParticipants: 0,
        score: 0,
        percentile: 0,
        trend: 'stable',
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /leaderboard/friends - Get friends leaderboard
router.get('/leaderboard/friends', extractUser, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const { period = 'monthly' } = req.query;

    res.json({
      success: true,
      data: {
        userId,
        period,
        friendsRanking: [],
        userRankAmongFriends: 0,
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================
// TREE PLANTING ROUTES
// ============================================

// GET /trees - Get user's tree planting contributions
router.get('/trees', extractUser, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;

    res.json({
      success: true,
      data: {
        userId,
        treesPlanted: 0,
        treesInProgress: 0,
        totalContribution: 0,
        co2Offset: 0,
        nextMilestone: {
          trees: 5,
          remaining: 5,
          reward: 'Green Hero Badge',
        },
        plantingHistory: [],
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /trees/plant - Contribute to tree planting
router.post('/trees/plant', extractUser, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const { credits, region } = req.body;

    if (!credits || credits <= 0) {
      return res.status(400).json({ error: 'credits must be positive' });
    }

    res.status(201).json({
      success: true,
      data: {
        userId,
        creditsSpent: credits,
        treesContributed: Math.floor(credits / 100),
        region: region || 'default',
        certificate: null,
        plantedAt: new Date().toISOString(),
      },
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// GET /trees/projects - Get tree planting projects
router.get('/trees/projects', async (req: Request, res: Response) => {
  try {
    res.json({
      success: true,
      data: {
        projects: [
          {
            id: 'proj_1',
            name: 'Lagos Green Initiative',
            region: 'Lagos',
            treesPlanted: 5000,
            treesTarget: 10000,
            active: true,
            partner: 'EcoForest Nigeria',
          },
        ],
        total: 1,
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /trees/certificate/:id - Get tree planting certificate
router.get('/trees/certificate/:id', extractUser, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    res.json({
      success: true,
      data: {
        certificateId: id,
        userId: (req as any).userId,
        treesPlanted: 1,
        projectName: 'Lagos Green Initiative',
        plantedAt: new Date().toISOString(),
        downloadUrl: `/api/sustainability/trees/certificate/${id}/download`,
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================
// CARBON TRACKING EXTENDED ROUTES
// ============================================

// GET /carbon/history - Get carbon tracking history
router.get('/carbon/history', extractUser, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const { limit = 50, offset = 0 } = req.query;

    res.json({
      success: true,
      data: {
        history: [],
        total: 0,
        limit: parseInt(limit as string),
        offset: parseInt(offset as string),
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /carbon/comparison - Compare carbon footprint
router.get('/carbon/comparison', extractUser, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const { period = 'monthly' } = req.query;

    res.json({
      success: true,
      data: {
        userId,
        period,
        yourFootprint: 0,
        averageFootprint: 0,
        percentBetter: 0,
        savings: 0,
        equivalentTo: {
          treesPlanted: 0,
          milesNotDriven: 0,
          gallonsSaved: 0,
        },
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /carbon/offset-options - Get carbon offset options
router.get('/carbon/offset-options', async (req: Request, res: Response) => {
  try {
    res.json({
      success: true,
      data: {
        options: [
          { id: 'trees', name: 'Plant Trees', creditsPerOffset: 100 },
          { id: 'solar', name: 'Solar Energy', creditsPerOffset: 150 },
          { id: 'wind', name: 'Wind Energy', creditsPerOffset: 120 },
        ],
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /carbon/offset - Purchase carbon offset
router.post('/carbon/offset', extractUser, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const { offsetType, credits } = req.body;

    if (!offsetType || !credits || credits <= 0) {
      return res.status(400).json({ error: 'offsetType and positive credits are required' });
    }

    res.status(201).json({
      success: true,
      data: {
        userId,
        offsetType,
        creditsSpent: credits,
        co2Offset: credits * 0.01,
        purchasedAt: new Date().toISOString(),
      },
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// ============================================
// GREEN REWARDS EXTENDED ROUTES
// ============================================

// GET /rewards/history - Get rewards redemption history
router.get('/rewards/history', extractUser, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const { limit = 20, offset = 0 } = req.query;

    res.json({
      success: true,
      data: {
        redemptions: [],
        total: 0,
        limit: parseInt(limit as string),
        offset: parseInt(offset as string),
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /credits/history - Get credits earning history
router.get('/credits/history', extractUser, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const { limit = 50, offset = 0 } = req.query;

    res.json({
      success: true,
      data: {
        transactions: [],
        total: 0,
        limit: parseInt(limit as string),
        offset: parseInt(offset as string),
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================
// SUSTAINABILITY BADGES & ACHIEVEMENTS
// ============================================

// GET /badges - Get user's sustainability badges
router.get('/badges', extractUser, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;

    res.json({
      success: true,
      data: {
        earned: [],
        available: [
          { id: 'green_starter', name: 'Green Starter', description: 'Complete 5 EV rides', progress: 0, target: 5 },
          { id: 'eco_warrior', name: 'Eco Warrior', description: 'Save 100kg CO2', progress: 0, target: 100 },
          { id: 'tree_hugger', name: 'Tree Hugger', description: 'Plant 10 trees', progress: 0, target: 10 },
        ],
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /achievements - Get all achievements
router.get('/achievements', extractUser, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;

    res.json({
      success: true,
      data: {
        userId,
        totalAchievements: 0,
        unlockedAchievements: 0,
        achievements: [],
        nextAchievement: null,
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
