import { Router, Request, Response, NextFunction } from 'express';
import { financeService } from '../services/financeService';

const router = Router();

// Extended request type
interface ExtendedRequest extends Request {
  driverId?: string;
  user?: { id: string };
}

// Transaction type for breakdown
interface Transaction {
  type: string;
  netAmount: number;
  amount: number;
}

// Middleware to extract driver ID
const extractDriverId = (req: Request, res: Response, next: NextFunction): void => {
  const extReq = req as ExtendedRequest;
  const driverId = extReq.user?.id || req.headers['x-driver-id'] as string;
  if (!driverId) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  extReq.driverId = driverId;
  next();
};

// ============================================
// EARNINGS ROUTES
// ============================================

// GET /earnings/summary - Get earnings summary for a period
router.get('/summary', extractDriverId, async (req: Request, res: Response) => {
  try {
    const driverId = (req as ExtendedRequest).driverId!;
    const { period = 'weekly', startDate, endDate } = req.query;

    const dashboard = await financeService.getEarningsDashboard(driverId);

    res.json({
      success: true,
      data: {
        period,
        ...dashboard,
        dateRange: {
          start: startDate || new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
          end: endDate || new Date().toISOString(),
        },
      },
    });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ error: err.message });
  }
});

// GET /earnings/breakdown - Get detailed earnings breakdown
router.get('/breakdown', extractDriverId, async (req: Request, res: Response) => {
  try {
    const driverId = (req as ExtendedRequest).driverId!;
    const { startDate, endDate } = req.query;

    const history = await financeService.getTransactionHistory(driverId, {
      startDate: startDate ? new Date(startDate as string) : undefined,
      endDate: endDate ? new Date(endDate as string) : undefined,
    });

    const breakdown = {
      rideEarnings: 0,
      tips: 0,
      bonuses: 0,
      deductions: 0,
      total: 0,
    };

    const transactions = (history.transactions || []) as Transaction[];
    transactions.forEach((t: Transaction) => {
      if (t.type === 'CREDIT_RIDE_EARNING') breakdown.rideEarnings += t.netAmount || 0;
      else if (t.type === 'CREDIT_TIP') breakdown.tips += t.netAmount || 0;
      else if (t.type === 'CREDIT_BONUS') breakdown.bonuses += t.netAmount || 0;
      else if (t.amount < 0) breakdown.deductions += Math.abs(t.amount);
    });

    breakdown.total = breakdown.rideEarnings + breakdown.tips + breakdown.bonuses - breakdown.deductions;

    res.json({
      success: true,
      data: {
        breakdown,
        transactions: history.transactions,
        total: history.total,
      },
    });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ error: err.message });
  }
});

// GET /earnings/history - Get earnings history by date
router.get('/history', extractDriverId, async (req: Request, res: Response) => {
  try {
    const driverId = (req as ExtendedRequest).driverId!;
    const { limit, offset, groupBy = 'day' } = req.query;

    const history = await financeService.getTransactionHistory(driverId, {
      limit: limit ? parseInt(limit as string) : 100,
      offset: offset ? parseInt(offset as string) : 0,
    });

    res.json({
      success: true,
      data: {
        ...history,
        groupBy,
      },
    });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ error: err.message });
  }
});

// GET /earnings/compare - Compare earnings between periods
router.get('/compare', extractDriverId, async (req: Request, res: Response) => {
  try {
    const driverId = (req as ExtendedRequest).driverId!;
    const dashboard = await financeService.getEarningsDashboard(driverId);

    res.json({
      success: true,
      data: {
        current: {
          period: 'this_week',
          earnings: dashboard.thisWeek.earnings,
          rides: dashboard.thisWeek.rides,
        },
        previous: {
          period: 'last_week',
          earnings: 0,
          rides: 0,
        },
        comparison: {
          earningsChange: 0,
          earningsChangePercent: 0,
          ridesChange: 0,
        },
      },
    });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(500).json({ error: err.message });
  }
});

export default router;
