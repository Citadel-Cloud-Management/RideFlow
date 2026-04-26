import { Router, Request, Response, NextFunction } from 'express';
import {
  getDemandPrediction,
  getDemandHotspots,
  getETAPrediction,
  getBatchETAPrediction,
  getPricePrediction,
  getAllPriceOptions,
  getDriverScores,
  healthCheck,
} from '../controllers/predictionController';

const router = Router();

/**
 * Internal service authentication middleware
 * Validates X-Internal-Service-Key header for service-to-service calls
 */
const internalAuthMiddleware = (req: Request, res: Response, next: NextFunction): void => {
  const serviceSecret = process.env.INTERNAL_SERVICE_SECRET;

  if (!serviceSecret) {
    console.error('INTERNAL_SERVICE_SECRET environment variable not configured');
    res.status(500).json({
      success: false,
      error: 'Service authentication not configured',
    });
    return;
  }

  const serviceKey = req.headers['x-internal-service-key'] as string;

  if (!serviceKey) {
    res.status(401).json({
      success: false,
      error: 'Internal service authentication required',
    });
    return;
  }

  if (serviceKey !== serviceSecret) {
    res.status(403).json({
      success: false,
      error: 'Invalid internal service credentials',
    });
    return;
  }

  next();
};

// Health check (no auth - used by load balancers)
router.get('/health', healthCheck);

// Demand prediction routes (internal only)
router.get('/predictions/demand', internalAuthMiddleware, getDemandPrediction);
router.get('/predictions/hotspots', internalAuthMiddleware, getDemandHotspots);

// ETA prediction routes (internal only)
router.get('/predictions/eta', internalAuthMiddleware, getETAPrediction);
router.post('/predictions/eta/batch', internalAuthMiddleware, getBatchETAPrediction);

// Price prediction routes (internal only)
router.get('/predictions/price', internalAuthMiddleware, getPricePrediction);
router.get('/predictions/price/all', internalAuthMiddleware, getAllPriceOptions);

// Driver recommendation routes (internal only)
router.post('/recommendations/drivers', internalAuthMiddleware, getDriverScores);

export const routes = router;
