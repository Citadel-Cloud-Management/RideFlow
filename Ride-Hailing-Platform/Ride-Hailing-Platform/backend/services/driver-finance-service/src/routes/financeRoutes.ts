import { Router, Request, Response, NextFunction } from 'express';
import { financeService } from '../services/financeService';
import { z } from 'zod';

const router = Router();

// Middleware to extract driver ID
const extractDriverId = (req: Request, res: Response, next: NextFunction) => {
  const driverId = (req as any).user?.id || req.headers['x-driver-id'] as string;
  if (!driverId) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  (req as any).driverId = driverId;
  next();
};

// ============================================
// WALLET ROUTES
// ============================================

// GET /finance/wallet - Get wallet balance
router.get('/wallet', extractDriverId, async (req: Request, res: Response) => {
  try {
    const driverId = (req as any).driverId;
    const balance = await financeService.getWalletBalance(driverId);
    res.json({ success: true, data: balance });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /finance/dashboard - Get earnings dashboard
router.get('/dashboard', extractDriverId, async (req: Request, res: Response) => {
  try {
    const driverId = (req as any).driverId;
    const dashboard = await financeService.getEarningsDashboard(driverId);
    res.json({ success: true, data: dashboard });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /finance/transactions - Get transaction history
router.get('/transactions', extractDriverId, async (req: Request, res: Response) => {
  try {
    const driverId = (req as any).driverId;
    const { limit, offset, type, startDate, endDate } = req.query;

    const history = await financeService.getTransactionHistory(driverId, {
      limit: limit ? parseInt(limit as string) : undefined,
      offset: offset ? parseInt(offset as string) : undefined,
      type: type as any,
      startDate: startDate ? new Date(startDate as string) : undefined,
      endDate: endDate ? new Date(endDate as string) : undefined,
    });

    res.json({ success: true, data: history });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================
// PAYOUT ROUTES
// ============================================

const payoutSchema = z.object({
  amount: z.number().positive(),
  payoutMethod: z.enum(['BANK_TRANSFER', 'MOBILE_MONEY', 'INSTANT_PAY']),
  bankCode: z.string().optional(),
  accountNumber: z.string().optional(),
  accountName: z.string().optional(),
  mobileNumber: z.string().optional(),
  mobileProvider: z.string().optional(),
});

// POST /finance/instant-pay - Request instant cashout
router.post('/instant-pay', extractDriverId, async (req: Request, res: Response) => {
  try {
    const driverId = (req as any).driverId;
    const validated = payoutSchema.parse(req.body);

    const result = await financeService.requestInstantPay(
      driverId,
      validated.amount,
      validated.payoutMethod as any,
      {
        bankCode: validated.bankCode,
        accountNumber: validated.accountNumber,
        accountName: validated.accountName,
        mobileNumber: validated.mobileNumber,
        mobileProvider: validated.mobileProvider,
      }
    );

    res.json({ success: true, data: result });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Validation error', details: error.errors });
    }
    res.status(400).json({ error: error.message });
  }
});

// POST /finance/payout - Request regular payout
router.post('/payout', extractDriverId, async (req: Request, res: Response) => {
  try {
    const driverId = (req as any).driverId;
    const validated = payoutSchema.parse(req.body);

    const result = await financeService.requestPayout(
      driverId,
      validated.amount,
      validated.payoutMethod as any,
      {
        bankCode: validated.bankCode,
        accountNumber: validated.accountNumber,
        accountName: validated.accountName,
      }
    );

    res.json({ success: true, data: result });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Validation error', details: error.errors });
    }
    res.status(400).json({ error: error.message });
  }
});

// ============================================
// LOAN ROUTES
// ============================================

const loanApplicationSchema = z.object({
  loanType: z.enum(['VEHICLE_PURCHASE', 'VEHICLE_REPAIR', 'FUEL_ADVANCE', 'EMERGENCY', 'SCHOOL_FEES', 'MEDICAL']),
  amount: z.number().positive(),
  termMonths: z.number().int().min(1).max(36),
});

// POST /finance/loans/eligibility - Check loan eligibility
router.post('/loans/eligibility', extractDriverId, async (req: Request, res: Response) => {
  try {
    const driverId = (req as any).driverId;
    const { amount } = req.body;

    if (!amount || amount <= 0) {
      return res.status(400).json({ error: 'Amount is required' });
    }

    const eligibility = await financeService.checkLoanEligibility(driverId, amount);
    res.json({ success: true, data: eligibility });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /finance/loans/apply - Apply for a loan
router.post('/loans/apply', extractDriverId, async (req: Request, res: Response) => {
  try {
    const driverId = (req as any).driverId;
    const validated = loanApplicationSchema.parse(req.body);

    const loan = await financeService.applyForLoan(
      driverId,
      validated.loanType as any,
      validated.amount,
      validated.termMonths
    );

    res.status(201).json({ success: true, data: loan });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Validation error', details: error.errors });
    }
    res.status(400).json({ error: error.message });
  }
});

// POST /finance/loans/:id/repay - Make loan repayment
router.post('/loans/:id/repay', extractDriverId, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { amount, paymentMethod } = req.body;

    if (!amount || amount <= 0) {
      return res.status(400).json({ error: 'Amount is required' });
    }

    const repayment = await financeService.processLoanRepayment(id, amount, paymentMethod);
    res.json({ success: true, data: repayment });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// ============================================
// SAVINGS ROUTES
// ============================================

const savingsGoalSchema = z.object({
  name: z.string().min(1),
  targetAmount: z.number().positive(),
  category: z.enum(['GENERAL', 'VEHICLE', 'EDUCATION', 'EMERGENCY', 'RETIREMENT', 'FAMILY']).optional(),
  targetDate: z.string().datetime().optional(),
  autoSaveEnabled: z.boolean().optional(),
  autoSavePercent: z.number().min(0).max(100).optional(),
  autoSaveAmount: z.number().positive().optional(),
  autoSaveFrequency: z.enum(['PER_RIDE', 'DAILY', 'WEEKLY']).optional(),
  lockedUntil: z.string().datetime().optional(),
  earlyWithdrawalPenalty: z.number().min(0).max(50).optional(),
});

// POST /finance/savings/goals - Create savings goal
router.post('/savings/goals', extractDriverId, async (req: Request, res: Response) => {
  try {
    const driverId = (req as any).driverId;
    const validated = savingsGoalSchema.parse(req.body);

    const goal = await financeService.createSavingsGoal(
      driverId,
      validated.name,
      validated.targetAmount,
      {
        category: validated.category,
        targetDate: validated.targetDate ? new Date(validated.targetDate) : undefined,
        autoSaveEnabled: validated.autoSaveEnabled,
        autoSavePercent: validated.autoSavePercent,
        autoSaveAmount: validated.autoSaveAmount,
        autoSaveFrequency: validated.autoSaveFrequency,
        lockedUntil: validated.lockedUntil ? new Date(validated.lockedUntil) : undefined,
        earlyWithdrawalPenalty: validated.earlyWithdrawalPenalty,
      }
    );

    res.status(201).json({ success: true, data: goal });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Validation error', details: error.errors });
    }
    res.status(400).json({ error: error.message });
  }
});

// POST /finance/savings/goals/:id/contribute - Add to savings
router.post('/savings/goals/:id/contribute', extractDriverId, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { amount } = req.body;

    if (!amount || amount <= 0) {
      return res.status(400).json({ error: 'Amount is required' });
    }

    const result = await financeService.contributeSavings(id, amount, 'MANUAL');
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// POST /finance/savings/goals/:id/withdraw - Withdraw from savings
router.post('/savings/goals/:id/withdraw', extractDriverId, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { amount } = req.body;

    const result = await financeService.withdrawSavings(id, amount);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// ============================================
// INTERNAL ROUTES (for other services)
// ============================================

// POST /finance/internal/credit-earning - Credit ride earning (internal)
router.post('/internal/credit-earning', async (req: Request, res: Response) => {
  try {
    const { driverId, rideId, amount, tip, driverTier } = req.body;

    if (!driverId || !rideId || !amount) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const transaction = await financeService.creditRideEarning(
      driverId,
      rideId,
      amount,
      tip || 0,
      driverTier || 'bronze'
    );

    res.json({ success: true, data: transaction });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /finance/internal/credit-bonus - Credit bonus (internal)
router.post('/internal/credit-bonus', async (req: Request, res: Response) => {
  try {
    const { driverId, amount, bonusType, description } = req.body;

    if (!driverId || !amount || !bonusType) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const transaction = await financeService.creditBonus(
      driverId,
      amount,
      bonusType,
      description || `${bonusType} bonus`
    );

    res.json({ success: true, data: transaction });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
