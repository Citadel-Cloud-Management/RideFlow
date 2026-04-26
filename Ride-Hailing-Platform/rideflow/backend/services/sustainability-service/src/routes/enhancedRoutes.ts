import express, { Request, Response } from 'express';
import { z } from 'zod';
import { UserType, PeriodType } from '@prisma/client';

import { sustainabilityService } from '../services/sustainabilityService';
import { carbonService } from '../services/carbonService';
import { treePlantingService } from '../services/treePlantingService';
import { ecoScoreService } from '../services/ecoScoreService';

import { authenticate, optionalAuth, AuthenticatedRequest } from '../middleware/auth';
import { asyncHandler, validateFields } from '../middleware/errorHandler';
import { getKafkaProducer } from '../utils/kafka';

const router = express.Router();
const kafka = getKafkaProducer();

// ============================================
// CARBON FOOTPRINT ROUTES
// ============================================

// GET /sustainability/carbon/trip - Calculate trip emissions
router.get('/carbon/trip', asyncHandler(async (req: Request, res: Response) => {
  const { distance, vehicleType, isPooled } = req.query;

  if (!distance) {
    return res.status(400).json({ error: 'distance parameter is required' });
  }

  const result = carbonService.calculateTripEmissions(
    parseFloat(distance as string),
    vehicleType as any,
    isPooled === 'true'
  );

  res.json({ success: true, data: result });
}));

// GET /sustainability/carbon/footprint - Get user carbon footprint
router.get('/carbon/footprint', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const authReq = req as AuthenticatedRequest;
  const { period } = req.query;

  const footprint = await carbonService.getUserCarbonFootprint(
    authReq.userId!,
    (period as PeriodType) || PeriodType.MONTHLY
  );

  res.json({ success: true, data: footprint });
}));

// GET /sustainability/carbon/saved - Get emissions saved
router.get('/carbon/saved', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const authReq = req as AuthenticatedRequest;
  const { period } = req.query;

  const saved = await carbonService.getEmissionsSaved(
    authReq.userId!,
    (period as PeriodType) || PeriodType.MONTHLY
  );

  res.json({ success: true, data: saved });
}));

// POST /sustainability/carbon/offset - Calculate carbon offset cost
router.post('/carbon/offset', asyncHandler(async (req: Request, res: Response) => {
  const { emissions } = req.body;

  if (!emissions || emissions < 0) {
    return res.status(400).json({ error: 'Valid emissions value required' });
  }

  const offset = carbonService.getCarbonOffset(emissions);

  res.json({ success: true, data: offset });
}));

// GET /sustainability/carbon/compare - Compare transport modes
router.get('/carbon/compare', asyncHandler(async (req: Request, res: Response) => {
  const { distance } = req.query;

  if (!distance) {
    return res.status(400).json({ error: 'distance parameter is required' });
  }

  const comparison = carbonService.compareTransportModes(parseFloat(distance as string));

  res.json({ success: true, data: comparison });
}));

// ============================================
// TREE PLANTING ROUTES
// ============================================

// POST /sustainability/trees/plant - Plant trees
router.post('/trees/plant', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const authReq = req as AuthenticatedRequest;
  const { credits, projectId } = req.body;

  if (!credits || credits < 0) {
    return res.status(400).json({ error: 'Valid credits amount required' });
  }

  const result = await treePlantingService.plantTree(
    authReq.userId!,
    credits,
    projectId
  );

  // Publish Kafka event
  await kafka.publishTreePlanted({
    plantingId: result.plantingId,
    userId: result.userId,
    treesPlanted: result.treesPlanted,
    creditsUsed: result.creditsUsed,
    location: result.location,
    projectName: result.projectName,
    co2OffsetKgPerYear: result.co2OffsetKgPerYear,
    timestamp: new Date(),
  });

  res.status(201).json({ success: true, data: result });
}));

// GET /sustainability/trees/my-trees - Get user's planted trees
router.get('/trees/my-trees', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const authReq = req as AuthenticatedRequest;

  const stats = await treePlantingService.getTreesPlanted(authReq.userId!);

  res.json({ success: true, data: stats });
}));

// GET /sustainability/trees/certificate/:plantingId - Get planting certificate
router.get('/trees/certificate/:plantingId', asyncHandler(async (req: Request, res: Response) => {
  const { plantingId } = req.params;

  const certificate = await treePlantingService.getPlantingCertificate(plantingId);

  res.json({ success: true, data: certificate });
}));

// GET /sustainability/trees/projects - Get available projects
router.get('/trees/projects', asyncHandler(async (req: Request, res: Response) => {
  const projects = await treePlantingService.getAvailableProjects();

  res.json({ success: true, data: projects });
}));

// GET /sustainability/trees/leaderboard - Get tree planting leaderboard
router.get('/trees/leaderboard', asyncHandler(async (req: Request, res: Response) => {
  const { limit } = req.query;

  const leaderboard = await treePlantingService.getLeaderboard(
    limit ? parseInt(limit as string) : 10
  );

  res.json({ success: true, data: leaderboard });
}));

// ============================================
// ECO-SCORE & INSIGHTS ROUTES
// ============================================

// GET /sustainability/eco-score - Get user's eco-score
router.get('/eco-score', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const authReq = req as AuthenticatedRequest;

  const score = await ecoScoreService.calculateEcoScore(
    authReq.userId!,
    authReq.userType!
  );

  res.json({ success: true, data: score });
}));

// GET /sustainability/insights - Get sustainability insights
router.get('/insights', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const authReq = req as AuthenticatedRequest;

  const insights = await ecoScoreService.getSustainabilityInsights(
    authReq.userId!,
    authReq.userType!
  );

  res.json({ success: true, data: insights });
}));

// POST /sustainability/achievements/check - Check and award achievements
router.post('/achievements/check', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const authReq = req as AuthenticatedRequest;

  const achievements = await ecoScoreService.checkAndAwardAchievements(
    authReq.userId!,
    authReq.userType!
  );

  // Publish achievement events
  for (const achievement of achievements) {
    await kafka.publishAchievementUnlocked({
      userId: authReq.userId!,
      achievementId: achievement.toLowerCase().replace(/\s+/g, '_'),
      achievementName: achievement,
      creditsAwarded: 0, // Would be extracted from achievement data
      timestamp: new Date(),
    });
  }

  res.json({ success: true, data: { achievements, count: achievements.length } });
}));

// POST /sustainability/bonus - Award bonus credits
router.post('/bonus', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const authReq = req as AuthenticatedRequest;
  const { action, metadata } = req.body;

  if (!action) {
    return res.status(400).json({ error: 'action is required' });
  }

  const creditsAwarded = await ecoScoreService.awardCreditsForAction(
    authReq.userId!,
    authReq.userType!,
    action,
    metadata
  );

  res.json({ success: true, data: { creditsAwarded, action } });
}));

// ============================================
// GREEN CREDITS ROUTES (Enhanced)
// ============================================

// GET /sustainability/credits/balance - Get credits balance with details
router.get('/credits/balance', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const authReq = req as AuthenticatedRequest;

  const balance = await sustainabilityService.getGreenCreditsBalance(authReq.userId!);

  res.json({ success: true, data: balance });
}));

// GET /sustainability/credits/history - Get transaction history
router.get('/credits/history', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const authReq = req as AuthenticatedRequest;
  const { limit, offset } = req.query;

  const credits = await sustainabilityService.getOrCreateGreenCredits(
    authReq.userId!,
    authReq.userType!
  );

  // In production, implement pagination
  res.json({
    success: true,
    data: {
      transactions: [],
      total: 0,
      limit: limit ? parseInt(limit as string) : 20,
      offset: offset ? parseInt(offset as string) : 0,
    },
  });
}));

// ============================================
// DASHBOARD & STATS ROUTES
// ============================================

// GET /sustainability/dashboard - Get comprehensive dashboard data
router.get('/dashboard', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const authReq = req as AuthenticatedRequest;

  // Fetch all data in parallel
  const [
    ecoScore,
    footprint,
    credits,
    insights,
    treesPlanted,
  ] = await Promise.all([
    ecoScoreService.calculateEcoScore(authReq.userId!, authReq.userType!),
    carbonService.getUserCarbonFootprint(authReq.userId!, PeriodType.MONTHLY),
    sustainabilityService.getGreenCreditsBalance(authReq.userId!),
    ecoScoreService.getSustainabilityInsights(authReq.userId!, authReq.userType!),
    treePlantingService.getTreesPlanted(authReq.userId!),
  ]);

  res.json({
    success: true,
    data: {
      ecoScore,
      footprint,
      credits,
      insights,
      trees: {
        total: treesPlanted.totalTreesPlanted,
        co2Offset: treesPlanted.totalCO2OffsetKgPerYear,
        rank: treesPlanted.rank,
      },
    },
  });
}));

// GET /sustainability/stats - Get overall stats
router.get('/stats', optionalAuth, asyncHandler(async (req: Request, res: Response) => {
  const authReq = req as AuthenticatedRequest;

  // Return platform-wide statistics
  // In production, these would be cached and aggregated
  const stats = {
    platform: {
      totalTreesPlanted: 12453,
      totalCO2SavedKg: 524839,
      totalEVRides: 89234,
      totalGreenCreditsEarned: 2340000,
    },
    user: authReq.userId ? {
      // User-specific stats would go here
    } : null,
  };

  res.json({ success: true, data: stats });
}));

export default router;
