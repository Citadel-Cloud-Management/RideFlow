import { Router, Request, Response, NextFunction } from 'express';
import { negotiationService } from '../services/negotiationService';
import { logger } from '../config/logger';
import { VehicleType, NegotiationRequest } from '../types/index';

const router = Router();

// ===========================================
// RIDER ENDPOINTS
// ===========================================

/**
 * Get fare suggestion for a route
 * POST /api/v1/negotiations/fare-suggestion
 */
router.post('/fare-suggestion', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { pickup, dropoff, vehicleType } = req.body;

    if (!pickup || !dropoff) {
      return res.status(400).json({
        success: false,
        error: 'Pickup and dropoff locations are required',
      });
    }

    const suggestion = await negotiationService.getFareSuggestion(
      pickup,
      dropoff,
      vehicleType || VehicleType.ECONOMY
    );

    res.json({
      success: true,
      data: { fareSuggestion: suggestion },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Create a new negotiation
 * POST /api/v1/negotiations
 */
router.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const riderId = (req as any).user?.id;
    if (!riderId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const { pickup, dropoff, vehicleType, proposedFare, currency, notes, maxWaitTimeSeconds } = req.body;

    if (!pickup || !dropoff || !proposedFare) {
      return res.status(400).json({
        success: false,
        error: 'Pickup, dropoff, and proposedFare are required',
      });
    }

    const request: NegotiationRequest = {
      riderId,
      pickup,
      dropoff,
      vehicleType: vehicleType || VehicleType.ECONOMY,
      proposedFare,
      currency: currency || 'NGN',
      notes,
      maxWaitTimeSeconds,
    };

    const result = await negotiationService.createNegotiation(request);

    res.status(201).json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    if (error.message === 'You already have an active negotiation') {
      return res.status(409).json({
        success: false,
        error: error.message,
      });
    }
    next(error);
  }
});

/**
 * Get rider's active negotiation
 * GET /api/v1/negotiations/active
 */
router.get('/active', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const riderId = (req as any).user?.id;
    if (!riderId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const negotiation = await negotiationService.getActiveNegotiation(riderId);

    res.json({
      success: true,
      data: { negotiation },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Get negotiation by ID
 * GET /api/v1/negotiations/:negotiationId
 */
router.get('/:negotiationId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { negotiationId } = req.params;

    const negotiation = await negotiationService.getNegotiation(negotiationId);

    if (!negotiation) {
      return res.status(404).json({
        success: false,
        error: 'Negotiation not found',
      });
    }

    res.json({
      success: true,
      data: { negotiation },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Accept a driver's offer
 * POST /api/v1/negotiations/:negotiationId/offers/:offerId/accept
 */
router.post('/:negotiationId/offers/:offerId/accept', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const riderId = (req as any).user?.id;
    if (!riderId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const { negotiationId, offerId } = req.params;

    const result = await negotiationService.acceptOffer(negotiationId, offerId, riderId);

    res.json({
      success: true,
      data: result,
      message: 'Offer accepted! Your driver is on the way.',
    });
  } catch (error: any) {
    if (error.message.includes('not found')) {
      return res.status(404).json({
        success: false,
        error: error.message,
      });
    }
    if (error.message.includes('Not authorized')) {
      return res.status(403).json({
        success: false,
        error: error.message,
      });
    }
    next(error);
  }
});

/**
 * Submit counter-offer (rider)
 * POST /api/v1/negotiations/:negotiationId/offers/:offerId/counter
 */
router.post('/:negotiationId/offers/:offerId/counter', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = (req as any).user?.id;
    const userType = (req as any).user?.role === 'driver' ? 'driver' : 'rider';

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const { negotiationId, offerId } = req.params;
    const { amount, message } = req.body;

    if (!amount) {
      return res.status(400).json({
        success: false,
        error: 'Counter-offer amount is required',
      });
    }

    const counterOffer = await negotiationService.submitCounterOffer(
      negotiationId,
      offerId,
      userId,
      userType,
      amount,
      message
    );

    res.status(201).json({
      success: true,
      data: { counterOffer },
    });
  } catch (error: any) {
    if (error.message.includes('Maximum counter-offers')) {
      return res.status(400).json({
        success: false,
        error: error.message,
      });
    }
    next(error);
  }
});

/**
 * Cancel negotiation
 * POST /api/v1/negotiations/:negotiationId/cancel
 */
router.post('/:negotiationId/cancel', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const riderId = (req as any).user?.id;
    if (!riderId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const { negotiationId } = req.params;

    await negotiationService.cancelNegotiation(negotiationId, riderId);

    res.json({
      success: true,
      message: 'Negotiation cancelled',
    });
  } catch (error: any) {
    if (error.message.includes('Not authorized')) {
      return res.status(403).json({
        success: false,
        error: error.message,
      });
    }
    next(error);
  }
});

// ===========================================
// DRIVER ENDPOINTS
// ===========================================

/**
 * Driver submits an offer
 * POST /api/v1/negotiations/:negotiationId/offers
 */
router.post('/:negotiationId/offers', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const driverId = (req as any).user?.id;
    if (!driverId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const { negotiationId } = req.params;
    const { offeredFare, message } = req.body;

    if (!offeredFare) {
      return res.status(400).json({
        success: false,
        error: 'Offered fare is required',
      });
    }

    const offer = await negotiationService.submitOffer(
      negotiationId,
      driverId,
      offeredFare,
      message
    );

    res.status(201).json({
      success: true,
      data: { offer },
    });
  } catch (error: any) {
    if (error.message.includes('already have a pending offer')) {
      return res.status(409).json({
        success: false,
        error: error.message,
      });
    }
    if (error.message.includes('no longer accepting')) {
      return res.status(400).json({
        success: false,
        error: error.message,
      });
    }
    next(error);
  }
});

/**
 * Driver withdraws their offer
 * POST /api/v1/negotiations/offers/:offerId/withdraw
 */
router.post('/offers/:offerId/withdraw', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const driverId = (req as any).user?.id;
    if (!driverId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const { offerId } = req.params;

    await negotiationService.withdrawOffer(offerId, driverId);

    res.json({
      success: true,
      message: 'Offer withdrawn',
    });
  } catch (error: any) {
    if (error.message.includes('Not authorized')) {
      return res.status(403).json({
        success: false,
        error: error.message,
      });
    }
    next(error);
  }
});

// ===========================================
// HEALTH CHECK
// ===========================================

router.get('/health', (req: Request, res: Response) => {
  res.json({
    status: 'healthy',
    service: 'negotiation-service',
    timestamp: new Date().toISOString(),
  });
});

export default router;
