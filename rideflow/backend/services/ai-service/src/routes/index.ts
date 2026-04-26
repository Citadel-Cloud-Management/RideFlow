import { Router } from 'express';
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

// Health check
router.get('/health', healthCheck);

// Demand prediction routes
router.get('/predictions/demand', getDemandPrediction);
router.get('/predictions/hotspots', getDemandHotspots);

// ETA prediction routes
router.get('/predictions/eta', getETAPrediction);
router.post('/predictions/eta/batch', getBatchETAPrediction);

// Price prediction routes
router.get('/predictions/price', getPricePrediction);
router.get('/predictions/price/all', getAllPriceOptions);

// Driver recommendation routes
router.post('/recommendations/drivers', getDriverScores);

export const routes = router;
