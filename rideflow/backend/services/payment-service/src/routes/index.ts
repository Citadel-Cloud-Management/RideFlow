import { Router, Request, Response } from 'express';
import { paymentService } from '../services/paymentService';
import { logger } from '../config/logger';
import { paymentRoutes } from './payments';
import { webhookRoutes } from './webhooks';
import { reconciliationRoutes } from './reconciliation';

const router = Router();

// Health check
router.get('/health', (req, res) => {
  res.json({ status: 'healthy', service: 'payment-service' });
});

// =============================================================================
// Mount new unified payment routes
// =============================================================================
router.use('/payments', paymentRoutes);

// =============================================================================
// Mount reconciliation routes (admin only)
// =============================================================================
router.use('/reconciliation', reconciliationRoutes);

// =============================================================================
// Mount webhook routes (no /api/v1 prefix - webhooks are at /api/webhooks)
// =============================================================================
// Note: Webhooks need to be mounted at root level in index.ts for /api/webhooks path

// =============================================================================
// Legacy routes (maintain backward compatibility)
// =============================================================================

// Verify payment method
router.get('/payments/users/:userId/payment-method', async (req: Request, res: Response) => {
  try {
    const result = await paymentService.verifyPaymentMethod(req.params.userId);
    if (!result.valid) {
      return res.status(404).json(result);
    }
    res.json(result);
  } catch (error) {
    logger.error({ error }, 'Failed to verify payment method');
    res.status(500).json({ error: 'Failed to verify payment method' });
  }
});

// Get payment methods (legacy)
router.get('/payments/users/:userId/methods', async (req: Request, res: Response) => {
  try {
    const methods = await paymentService.getPaymentMethods(req.params.userId);
    res.json({ methods });
  } catch (error) {
    logger.error({ error }, 'Failed to get payment methods');
    res.status(500).json({ error: 'Failed to get methods' });
  }
});

// Add payment method (legacy)
router.post('/payments/users/:userId/methods', async (req: Request, res: Response) => {
  try {
    const method = await paymentService.addPaymentMethod({
      userId: req.params.userId,
      ...req.body,
    });
    res.status(201).json(method);
  } catch (error) {
    logger.error({ error }, 'Failed to add payment method');
    res.status(500).json({ error: 'Failed to add method' });
  }
});

// Delete payment method (legacy)
router.delete('/payments/users/:userId/methods/:methodId', async (req: Request, res: Response) => {
  try {
    await paymentService.deletePaymentMethod(req.params.userId, req.params.methodId);
    res.json({ success: true });
  } catch (error) {
    logger.error({ error }, 'Failed to delete payment method');
    res.status(500).json({ error: 'Failed to delete method' });
  }
});

// Get wallet balance (legacy)
router.get('/payments/wallets/:userId/balance', async (req: Request, res: Response) => {
  try {
    const balance = await paymentService.getWalletBalance(req.params.userId);
    res.json(balance);
  } catch (error) {
    logger.error({ error }, 'Failed to get wallet balance');
    res.status(500).json({ error: 'Failed to get balance' });
  }
});

// Authorize payment (legacy)
router.post('/payments/authorize', async (req: Request, res: Response) => {
  try {
    const result = await paymentService.authorizePayment(req.body);
    res.json(result);
  } catch (error) {
    logger.error({ error }, 'Failed to authorize payment');
    res.status(500).json({ error: 'Authorization failed' });
  }
});

// Capture payment (legacy)
router.post('/payments/capture', async (req: Request, res: Response) => {
  try {
    const result = await paymentService.capturePayment(req.body);
    res.json(result);
  } catch (error) {
    logger.error({ error }, 'Failed to capture payment');
    res.status(500).json({ error: 'Capture failed' });
  }
});

// Void authorization (legacy)
router.post('/payments/void', async (req: Request, res: Response) => {
  try {
    const { transactionId, rideId } = req.body;
    await paymentService.voidAuthorization(transactionId, rideId);
    res.json({ success: true });
  } catch (error) {
    logger.error({ error }, 'Failed to void authorization');
    res.status(500).json({ error: 'Void failed' });
  }
});

// Process refund (legacy)
router.post('/payments/refund', async (req: Request, res: Response) => {
  try {
    const result = await paymentService.processRefund(req.body);
    res.json(result);
  } catch (error) {
    logger.error({ error }, 'Failed to process refund');
    res.status(500).json({ error: 'Refund failed' });
  }
});

// Cancellation fee (legacy)
router.post('/payments/cancellation-fee', async (req: Request, res: Response) => {
  try {
    const result = await paymentService.chargeCancellationFee(req.body);
    res.json(result);
  } catch (error) {
    logger.error({ error }, 'Failed to charge cancellation fee');
    res.status(500).json({ error: 'Failed to charge fee' });
  }
});

// Process tip (legacy)
router.post('/payments/tip', async (req: Request, res: Response) => {
  try {
    const result = await paymentService.processTip(req.body);
    res.json(result);
  } catch (error) {
    logger.error({ error }, 'Failed to process tip');
    res.status(500).json({ error: 'Tip failed' });
  }
});

// Calculate earnings (legacy)
router.post('/payments/calculate-earnings', async (req: Request, res: Response) => {
  try {
    const result = await paymentService.calculateDriverEarnings(req.body);
    res.json(result);
  } catch (error) {
    logger.error({ error }, 'Failed to calculate earnings');
    res.status(500).json({ error: 'Calculation failed' });
  }
});

// Transfer to driver (legacy)
router.post('/payments/transfer', async (req: Request, res: Response) => {
  try {
    const result = await paymentService.transferToDriver({
      driverId: req.body.recipientId,
      rideId: req.body.rideId,
      amount: req.body.amount,
      breakdown: req.body.breakdown,
    });
    res.json(result);
  } catch (error) {
    logger.error({ error }, 'Failed to transfer');
    res.status(500).json({ error: 'Transfer failed' });
  }
});

// Payment history (legacy)
router.get('/payments/users/:userId/history', async (req: Request, res: Response) => {
  try {
    const { limit, offset, startDate, endDate } = req.query;
    const result = await paymentService.getPaymentHistory(req.params.userId, {
      limit: limit ? parseInt(limit as string) : undefined,
      offset: offset ? parseInt(offset as string) : undefined,
      startDate: startDate ? new Date(startDate as string) : undefined,
      endDate: endDate ? new Date(endDate as string) : undefined,
    });
    res.json(result);
  } catch (error) {
    logger.error({ error }, 'Failed to get history');
    res.status(500).json({ error: 'Failed to get history' });
  }
});

export { router as routes, webhookRoutes };
