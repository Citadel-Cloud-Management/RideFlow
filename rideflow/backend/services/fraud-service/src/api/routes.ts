import { Router, Request, Response } from 'express';
import { Redis } from 'ioredis';
import { AlertManager } from '../alerts/alertManager';
import { RiskScoringEngine } from '../scoring/riskScoring';
import { RuleEngine } from '../rules/ruleEngine';
import { PaymentFraudDetector } from '../detectors/paymentFraud';
import { AccountFraudDetector } from '../detectors/accountFraud';
import { TripFraudDetector } from '../detectors/tripFraud';
import { PromoAbuseDetector } from '../detectors/promoAbuse';
import { BotDetector } from '../detectors/botDetection';
import pino from 'pino';

const logger = pino({ name: 'fraud-api' });

export function createRoutes(
  redis: Redis,
  alertManager: AlertManager,
  riskScoring: RiskScoringEngine,
  ruleEngine: RuleEngine
): Router {
  const router = Router();

  // Initialize detectors
  const paymentDetector = new PaymentFraudDetector(redis);
  const accountDetector = new AccountFraudDetector(redis);
  const tripDetector = new TripFraudDetector(redis);
  const promoDetector = new PromoAbuseDetector(redis);
  const botDetector = new BotDetector(redis);

  // Health check
  router.get('/health', (req: Request, res: Response) => {
    res.json({ status: 'healthy', timestamp: new Date().toISOString() });
  });

  // =====================================
  // FRAUD CHECK ENDPOINTS (for service-to-service calls)
  // =====================================

  // Main fraud check endpoint
  router.post('/fraud/check', async (req: Request, res: Response) => {
    try {
      const { eventType, userId, amount, currency, paymentMethod, cardBin, cardLastFour,
              ipAddress, deviceId, userAgent, metadata } = req.body;

      // Check if user/IP is blocked
      const isUserBlocked = await redis.sismember('blocked:users', userId);
      const isIpBlocked = await redis.sismember('blocked:ips', ipAddress);

      if (isUserBlocked || isIpBlocked) {
        return res.json({
          success: true,
          data: {
            riskScore: 100,
            riskLevel: 'CRITICAL',
            recommendation: 'BLOCK',
            patterns: isUserBlocked ? ['BLOCKED_USER'] : ['BLOCKED_IP'],
          },
        });
      }

      // Bot detection check first
      const botResult = await botDetector.detect({
        eventId: `check-${Date.now()}`,
        userId,
        ipAddress,
        userAgent,
        deviceId,
        endpoint: req.path,
        method: req.method,
        timestamp: new Date(),
        metadata: metadata || {},
      });

      if (botResult.triggered && botResult.score >= 80) {
        return res.json({
          success: true,
          data: {
            riskScore: botResult.score,
            riskLevel: 'CRITICAL',
            recommendation: 'BLOCK',
            patterns: botResult.patterns,
          },
        });
      }

      // Event-specific fraud detection
      let detectorResults: any[] = [];

      switch (eventType) {
        case 'PAYMENT':
          const paymentResult = await paymentDetector.detect({
            eventId: `payment-${Date.now()}`,
            userId,
            paymentId: metadata?.paymentId || `pay-${Date.now()}`,
            amount,
            currency,
            paymentMethod,
            cardBin,
            cardLastFour,
            ipAddress,
            deviceId,
            timestamp: new Date(),
            metadata: metadata || {},
          });
          detectorResults.push(paymentResult);
          break;

        case 'TRIP':
          const tripResult = await tripDetector.detect({
            eventId: `trip-${Date.now()}`,
            tripId: metadata?.tripId || `trip-${Date.now()}`,
            userId,
            driverId: metadata?.driverId,
            pickupLocation: metadata?.pickupLocation || { latitude: 0, longitude: 0 },
            dropoffLocation: metadata?.dropoffLocation || { latitude: 0, longitude: 0 },
            requestedAt: new Date(),
            fare: amount || 0,
            distance: metadata?.distance || 0,
            duration: metadata?.duration || 0,
            paymentMethod: paymentMethod || 'card',
            deviceId,
            ipAddress,
            metadata: metadata || {},
          });
          detectorResults.push(tripResult);
          break;

        case 'ACCOUNT':
          const accountResult = await accountDetector.detect({
            eventId: `account-${Date.now()}`,
            userId,
            action: metadata?.action || 'LOGIN',
            ipAddress,
            deviceId,
            userAgent,
            email: metadata?.email,
            phone: metadata?.phone,
            timestamp: new Date(),
            metadata: metadata || {},
          });
          detectorResults.push(accountResult);
          break;

        case 'PROMO':
          const promoResult = await promoDetector.detect({
            eventId: `promo-${Date.now()}`,
            userId,
            promoCode: metadata?.promoCode || '',
            promoId: metadata?.promoId || '',
            discountAmount: amount || 0,
            orderId: metadata?.orderId,
            tripId: metadata?.tripId,
            timestamp: new Date(),
            metadata: metadata || {},
          });
          detectorResults.push(promoResult);
          break;
      }

      // Include bot detection in results
      if (botResult.score > 0) {
        detectorResults.push(botResult);
      }

      // Get user profile for risk scoring
      const userProfile = await riskScoring.getUserRiskProfile(userId);

      // Evaluate rules
      const rulesResult = await ruleEngine.evaluate(req.body, eventType.toLowerCase());

      // Calculate final risk score
      const result = await riskScoring.calculateRiskScore(
        detectorResults,
        undefined,
        rulesResult.triggered.length * 10,
        userProfile,
        { eventType, ...metadata }
      );

      // Create alert if high risk
      if (result.recommendation === 'BLOCK' || result.recommendation === 'REVIEW') {
        const entityId = metadata?.paymentId || metadata?.tripId || `${eventType}-${Date.now()}`;
        await alertManager.createAlert(result, entityId, eventType, userId);
      }

      res.json({
        success: true,
        data: {
          riskScore: result.riskScore,
          riskLevel: result.riskLevel,
          recommendation: result.recommendation,
          patterns: result.detectedPatterns,
          confidence: result.confidence,
        },
      });
    } catch (error) {
      logger.error({ event: 'fraud-check-error', error });
      res.status(500).json({
        success: false,
        error: 'Failed to perform fraud check',
      });
    }
  });

  // Rate limit status endpoint
  router.get('/rate-limit/:identifier', async (req: Request, res: Response) => {
    try {
      const { identifier } = req.params;
      const status = await botDetector.getRateLimitStatus(identifier);

      res.json({
        success: true,
        data: status,
      });
    } catch (error) {
      logger.error({ event: 'rate-limit-check-error', error });
      res.status(500).json({
        success: false,
        error: 'Failed to get rate limit status',
      });
    }
  });

  // Report confirmed fraud
  router.post('/fraud/report', async (req: Request, res: Response) => {
    try {
      const { entityType, entityId, userId, fraudType, evidence } = req.body;

      // Store fraud report
      const reportKey = `fraud:report:${Date.now()}`;
      await redis.setex(reportKey, 86400 * 365, JSON.stringify({
        entityType,
        entityId,
        userId,
        fraudType,
        evidence,
        reportedAt: new Date().toISOString(),
      }));

      // Block user if serious fraud
      if (userId && ['PAYMENT_FRAUD', 'ACCOUNT_TAKEOVER', 'IDENTITY_THEFT'].includes(fraudType)) {
        await redis.sadd('blocked:users', userId);
        logger.warn({ event: 'user-blocked-fraud-report', userId, fraudType });
      }

      // Update user risk score
      if (userId) {
        const riskScoreKey = `user:risk:score:${userId}`;
        await redis.setex(riskScoreKey, 86400 * 30, '100');
      }

      res.json({
        success: true,
        message: 'Fraud report recorded',
      });
    } catch (error) {
      logger.error({ event: 'fraud-report-error', error });
      res.status(500).json({
        success: false,
        error: 'Failed to record fraud report',
      });
    }
  });

  // Get active alerts
  router.get('/alerts', async (req: Request, res: Response) => {
    try {
      const limit = parseInt(req.query.limit as string) || 100;
      const severity = req.query.severity as any;

      const alerts = await alertManager.getActiveAlerts(limit, severity);

      res.json({
        success: true,
        data: alerts,
        count: alerts.length,
      });
    } catch (error) {
      logger.error({ event: 'get-alerts-error', error });
      res.status(500).json({
        success: false,
        error: 'Failed to fetch alerts',
      });
    }
  });

  // Get specific alert
  router.get('/alerts/:alertId', async (req: Request, res: Response) => {
    try {
      const { alertId } = req.params;
      const alert = await alertManager.getAlert(alertId);

      if (!alert) {
        return res.status(404).json({
          success: false,
          error: 'Alert not found',
        });
      }

      res.json({
        success: true,
        data: alert,
      });
    } catch (error) {
      logger.error({ event: 'get-alert-error', error });
      res.status(500).json({
        success: false,
        error: 'Failed to fetch alert',
      });
    }
  });

  // Update alert status
  router.patch('/alerts/:alertId', async (req: Request, res: Response) => {
    try {
      const { alertId } = req.params;
      const { status, assignedTo, note } = req.body;

      await alertManager.updateAlertStatus(alertId, status, assignedTo, note);

      res.json({
        success: true,
        message: 'Alert updated successfully',
      });
    } catch (error) {
      logger.error({ event: 'update-alert-error', error });
      res.status(500).json({
        success: false,
        error: 'Failed to update alert',
      });
    }
  });

  // Get alerts by entity
  router.get('/alerts/entity/:entityId', async (req: Request, res: Response) => {
    try {
      const { entityId } = req.params;
      const limit = parseInt(req.query.limit as string) || 50;

      const alerts = await alertManager.getAlertsByEntity(entityId, limit);

      res.json({
        success: true,
        data: alerts,
        count: alerts.length,
      });
    } catch (error) {
      logger.error({ event: 'get-entity-alerts-error', error });
      res.status(500).json({
        success: false,
        error: 'Failed to fetch entity alerts',
      });
    }
  });

  // Get alert statistics
  router.get('/alerts/stats', async (req: Request, res: Response) => {
    try {
      const timeframe = parseInt(req.query.timeframe as string) || 86400000;
      const stats = await alertManager.getAlertStatistics(timeframe);

      res.json({
        success: true,
        data: stats,
      });
    } catch (error) {
      logger.error({ event: 'get-alert-stats-error', error });
      res.status(500).json({
        success: false,
        error: 'Failed to fetch alert statistics',
      });
    }
  });

  // Create fraud case
  router.post('/cases', async (req: Request, res: Response) => {
    try {
      const { alerts, type, userId, driverId } = req.body;

      const fraudCase = await alertManager.createCase(alerts, type, userId, driverId);

      res.status(201).json({
        success: true,
        data: fraudCase,
      });
    } catch (error) {
      logger.error({ event: 'create-case-error', error });
      res.status(500).json({
        success: false,
        error: 'Failed to create case',
      });
    }
  });

  // Get active cases
  router.get('/cases', async (req: Request, res: Response) => {
    try {
      const limit = parseInt(req.query.limit as string) || 100;
      const cases = await alertManager.getActiveCases(limit);

      res.json({
        success: true,
        data: cases,
        count: cases.length,
      });
    } catch (error) {
      logger.error({ event: 'get-cases-error', error });
      res.status(500).json({
        success: false,
        error: 'Failed to fetch cases',
      });
    }
  });

  // Get specific case
  router.get('/cases/:caseId', async (req: Request, res: Response) => {
    try {
      const { caseId } = req.params;
      const fraudCase = await alertManager.getCase(caseId);

      if (!fraudCase) {
        return res.status(404).json({
          success: false,
          error: 'Case not found',
        });
      }

      res.json({
        success: true,
        data: fraudCase,
      });
    } catch (error) {
      logger.error({ event: 'get-case-error', error });
      res.status(500).json({
        success: false,
        error: 'Failed to fetch case',
      });
    }
  });

  // Update case
  router.patch('/cases/:caseId', async (req: Request, res: Response) => {
    try {
      const { caseId } = req.params;
      await alertManager.updateCase(caseId, req.body);

      res.json({
        success: true,
        message: 'Case updated successfully',
      });
    } catch (error) {
      logger.error({ event: 'update-case-error', error });
      res.status(500).json({
        success: false,
        error: 'Failed to update case',
      });
    }
  });

  // Get user risk profile
  router.get('/risk/user/:userId', async (req: Request, res: Response) => {
    try {
      const { userId } = req.params;
      const profile = await riskScoring.getUserRiskProfile(userId);

      res.json({
        success: true,
        data: profile,
      });
    } catch (error) {
      logger.error({ event: 'get-user-risk-error', error });
      res.status(500).json({
        success: false,
        error: 'Failed to fetch user risk profile',
      });
    }
  });

  // Get risk trends
  router.get('/risk/trends', async (req: Request, res: Response) => {
    try {
      const timeframe = (req.query.timeframe as any) || 'day';
      const trends = await riskScoring.getRiskTrend(timeframe);

      res.json({
        success: true,
        data: trends,
      });
    } catch (error) {
      logger.error({ event: 'get-risk-trends-error', error });
      res.status(500).json({
        success: false,
        error: 'Failed to fetch risk trends',
      });
    }
  });

  // Get rules
  router.get('/rules', async (req: Request, res: Response) => {
    try {
      // This would list all rules
      res.json({
        success: true,
        data: [],
        message: 'Rules retrieval not yet implemented',
      });
    } catch (error) {
      logger.error({ event: 'get-rules-error', error });
      res.status(500).json({
        success: false,
        error: 'Failed to fetch rules',
      });
    }
  });

  // Add rule
  router.post('/rules', async (req: Request, res: Response) => {
    try {
      await ruleEngine.addRule(req.body);

      res.status(201).json({
        success: true,
        message: 'Rule added successfully',
      });
    } catch (error) {
      logger.error({ event: 'add-rule-error', error });
      res.status(500).json({
        success: false,
        error: 'Failed to add rule',
      });
    }
  });

  // Update rule
  router.put('/rules/:ruleId', async (req: Request, res: Response) => {
    try {
      await ruleEngine.updateRule(req.body);

      res.json({
        success: true,
        message: 'Rule updated successfully',
      });
    } catch (error) {
      logger.error({ event: 'update-rule-error', error });
      res.status(500).json({
        success: false,
        error: 'Failed to update rule',
      });
    }
  });

  // Delete rule
  router.delete('/rules/:ruleId', async (req: Request, res: Response) => {
    try {
      const { ruleId } = req.params;
      await ruleEngine.removeRule(ruleId);

      res.json({
        success: true,
        message: 'Rule deleted successfully',
      });
    } catch (error) {
      logger.error({ event: 'delete-rule-error', error });
      res.status(500).json({
        success: false,
        error: 'Failed to delete rule',
      });
    }
  });

  // Dashboard statistics
  router.get('/dashboard/stats', async (req: Request, res: Response) => {
    try {
      const timeframe = parseInt(req.query.timeframe as string) || 86400000;

      const [alertStats, riskTrends] = await Promise.all([
        alertManager.getAlertStatistics(timeframe),
        riskScoring.getRiskTrend('day'),
      ]);

      res.json({
        success: true,
        data: {
          alerts: alertStats,
          riskTrends,
          timestamp: new Date().toISOString(),
        },
      });
    } catch (error) {
      logger.error({ event: 'get-dashboard-stats-error', error });
      res.status(500).json({
        success: false,
        error: 'Failed to fetch dashboard statistics',
      });
    }
  });

  // Check if entity is blocked
  router.get('/blocked/:entityType/:entityId', async (req: Request, res: Response) => {
    try {
      const { entityType, entityId } = req.params;
      const isBlocked = await redis.sismember(`blocked:${entityType}`, entityId);

      res.json({
        success: true,
        data: {
          entityType,
          entityId,
          isBlocked: isBlocked === 1,
        },
      });
    } catch (error) {
      logger.error({ event: 'check-blocked-error', error });
      res.status(500).json({
        success: false,
        error: 'Failed to check blocked status',
      });
    }
  });

  // Unblock entity
  router.delete('/blocked/:entityType/:entityId', async (req: Request, res: Response) => {
    try {
      const { entityType, entityId } = req.params;
      await redis.srem(`blocked:${entityType}`, entityId);

      res.json({
        success: true,
        message: 'Entity unblocked successfully',
      });
    } catch (error) {
      logger.error({ event: 'unblock-entity-error', error });
      res.status(500).json({
        success: false,
        error: 'Failed to unblock entity',
      });
    }
  });

  return router;
}
