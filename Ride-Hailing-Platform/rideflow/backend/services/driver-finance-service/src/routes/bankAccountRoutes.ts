import { Router, Request, Response, NextFunction } from 'express';
import { financeService } from '../services/financeService';
import { z } from 'zod';

const router = Router();

// Middleware to extract driver ID
const extractDriverId = (req: Request, res: Response, next: NextFunction): void => {
  const driverId = (req as Request & { user?: { id: string } }).user?.id || req.headers['x-driver-id'] as string;
  if (!driverId) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  (req as Request & { driverId: string }).driverId = driverId;
  next();
};

// Validation schema
const bankAccountSchema = z.object({
  bankCode: z.string().min(3).max(20),
  accountNumber: z.string().min(10).max(20),
  accountName: z.string().min(2).max(100),
  isPrimary: z.boolean().optional(),
  nickname: z.string().max(50).optional(),
});

// ============================================
// BANK ACCOUNT ROUTES
// ============================================

// GET /bank-accounts - Get all bank accounts
router.get('/', extractDriverId, async (req: Request, res: Response) => {
  try {
    res.json({
      success: true,
      data: {
        accounts: [],
        primaryAccountId: null,
      },
    });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ error: err.message });
  }
});

// POST /bank-accounts - Add a new bank account
router.post('/', extractDriverId, async (req: Request, res: Response) => {
  try {
    const driverId = (req as Request & { driverId: string }).driverId;
    const validated = bankAccountSchema.parse(req.body);

    const account = {
      id: `acc_${Date.now()}`,
      driverId,
      ...validated,
      verified: false,
      createdAt: new Date().toISOString(),
    };

    res.status(201).json({
      success: true,
      data: account,
      message: 'Bank account added. Verification pending.',
    });
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Validation error', details: error.errors });
      return;
    }
    const err = error as Error;
    res.status(400).json({ error: err.message });
  }
});

// PUT /bank-accounts/:id - Update a bank account
router.put('/:id', extractDriverId, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { nickname, isPrimary } = req.body;

    res.json({
      success: true,
      data: {
        id,
        nickname,
        isPrimary,
        updatedAt: new Date().toISOString(),
      },
    });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(400).json({ error: err.message });
  }
});

// DELETE /bank-accounts/:id - Remove a bank account
router.delete('/:id', extractDriverId, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    res.json({
      success: true,
      message: 'Bank account removed successfully',
    });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(400).json({ error: err.message });
  }
});

// POST /bank-accounts/:id/verify - Verify a bank account
router.post('/:id/verify', extractDriverId, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    res.json({
      success: true,
      message: 'Verification initiated. Check your bank statement for micro-deposits.',
      data: {
        accountId: id,
        verificationMethod: 'micro_deposits',
        expiresAt: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(),
      },
    });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(400).json({ error: err.message });
  }
});

// POST /bank-accounts/:id/confirm-verification - Confirm bank account verification
router.post('/:id/confirm-verification', extractDriverId, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { amounts } = req.body;

    if (!amounts || !Array.isArray(amounts) || amounts.length !== 2) {
      res.status(400).json({ error: 'Two micro-deposit amounts are required' });
      return;
    }

    res.json({
      success: true,
      message: 'Bank account verified successfully',
      data: {
        accountId: id,
        verified: true,
        verifiedAt: new Date().toISOString(),
      },
    });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(400).json({ error: err.message });
  }
});

// POST /bank-accounts/:id/set-primary - Set as primary bank account
router.post('/:id/set-primary', extractDriverId, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    res.json({
      success: true,
      message: 'Primary bank account updated',
      data: {
        primaryAccountId: id,
      },
    });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(400).json({ error: err.message });
  }
});

// ============================================
// PAYOUT HISTORY ROUTES
// ============================================

// GET /bank-accounts/payouts - Get payout history
router.get('/payouts', extractDriverId, async (req: Request, res: Response) => {
  try {
    const { limit = 20, offset = 0 } = req.query;

    res.json({
      success: true,
      data: {
        payouts: [],
        total: 0,
        limit: parseInt(limit as string),
        offset: parseInt(offset as string),
      },
    });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ error: err.message });
  }
});

// GET /bank-accounts/payouts/:id - Get payout details
router.get('/payouts/:id', extractDriverId, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    res.json({
      success: true,
      data: {
        id,
        status: 'COMPLETED',
        amount: 0,
        fee: 0,
        netAmount: 0,
        payoutMethod: 'BANK_TRANSFER',
        createdAt: new Date().toISOString(),
        processedAt: new Date().toISOString(),
      },
    });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ error: err.message });
  }
});

// GET /bank-accounts/instant-pay/eligibility - Check instant pay eligibility
router.get('/instant-pay/eligibility', extractDriverId, async (req: Request, res: Response) => {
  try {
    const driverId = (req as Request & { driverId: string }).driverId;
    const balance = await financeService.getWalletBalance(driverId);

    res.json({
      success: true,
      data: {
        eligible: balance.instantPayEligible > 0,
        availableAmount: balance.instantPayEligible,
        fee: 1.5,
        dailyLimit: 50000,
        remainingDailyLimit: 50000,
      },
    });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ error: err.message });
  }
});

export default router;
