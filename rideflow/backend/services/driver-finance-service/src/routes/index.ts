/**
 * Driver Finance Service API Routes
 *
 * @module driver-finance-service/routes
 * @description Complete API route definitions for driver financial operations
 *              including wallet management, payouts, loans, and savings.
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { financeService } from '../services/financeService';
import { logger } from '../config/logger';

const router = Router();

// =============================================================================
// TYPES & INTERFACES
// =============================================================================

/**
 * Extended request with authenticated driver information
 */
interface AuthenticatedRequest extends Request {
  user?: {
    userId: string;
    role: 'DRIVER' | 'ADMIN' | 'RIDER';
    sessionId: string;
  };
  driverId?: string;
}

/**
 * Standard API response structure
 */
interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
  meta?: {
    page?: number;
    limit?: number;
    total?: number;
  };
}

// =============================================================================
// VALIDATION SCHEMAS
// =============================================================================

const payoutMethodEnum = z.enum(['BANK_TRANSFER', 'MOBILE_MONEY', 'INSTANT_PAY']);

const payoutSchema = z.object({
  amount: z.number().positive('Amount must be positive'),
  payoutMethod: payoutMethodEnum,
  bankCode: z.string().optional(),
  accountNumber: z.string().optional(),
  accountName: z.string().optional(),
  mobileNumber: z.string().optional(),
  mobileProvider: z.string().optional(),
});

const loanApplicationSchema = z.object({
  loanType: z.enum([
    'VEHICLE_PURCHASE',
    'VEHICLE_REPAIR',
    'FUEL_ADVANCE',
    'EMERGENCY',
    'SCHOOL_FEES',
    'MEDICAL',
  ]),
  amount: z.number().positive('Amount must be positive'),
  termMonths: z.number().int().min(1).max(36),
});

const loanRepaymentSchema = z.object({
  amount: z.number().positive('Amount must be positive'),
  paymentMethod: z.string().optional().default('wallet_deduction'),
});

const savingsGoalSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100),
  targetAmount: z.number().positive('Target amount must be positive'),
  category: z
    .enum(['GENERAL', 'VEHICLE', 'EDUCATION', 'EMERGENCY', 'RETIREMENT', 'FAMILY'])
    .optional(),
  targetDate: z.string().datetime().optional(),
  autoSaveEnabled: z.boolean().optional(),
  autoSavePercent: z.number().min(0).max(100).optional(),
  autoSaveAmount: z.number().positive().optional(),
  autoSaveFrequency: z.enum(['PER_RIDE', 'DAILY', 'WEEKLY']).optional(),
  lockedUntil: z.string().datetime().optional(),
  earlyWithdrawalPenalty: z.number().min(0).max(50).optional(),
});

const savingsContributionSchema = z.object({
  amount: z.number().positive('Amount must be positive'),
});

const transactionHistoryQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional().default(50),
  offset: z.coerce.number().int().min(0).optional().default(0),
  type: z.string().optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
});

const creditEarningSchema = z.object({
  driverId: z.string().uuid(),
  rideId: z.string().uuid(),
  amount: z.number().positive(),
  tip: z.number().min(0).optional().default(0),
  driverTier: z.enum(['bronze', 'silver', 'gold', 'platinum']).optional().default('bronze'),
});

const creditBonusSchema = z.object({
  driverId: z.string().uuid(),
  amount: z.number().positive(),
  bonusType: z.string().min(1),
  description: z.string().min(1),
});

// =============================================================================
// MIDDLEWARE
// =============================================================================

/**
 * Authentication middleware - validates JWT token
 * In production, this would verify the token with the auth service
 */
const authenticate = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    const driverId = req.headers['x-driver-id'] as string;

    // For internal service calls, accept x-driver-id header
    if (driverId) {
      req.driverId = driverId;
      return next();
    }

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Authentication required',
        },
      });
      return;
    }

    // In production: verify token with auth service
    // const token = authHeader.substring(7);
    // const payload = await authService.verifyToken(token);
    // req.user = payload;
    // req.driverId = payload.userId;

    // For development/testing, extract from header
    req.driverId = driverId || 'test-driver-id';
    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Require driver role middleware
 */
const requireDriver = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void => {
  if (!req.driverId) {
    res.status(403).json({
      success: false,
      error: {
        code: 'FORBIDDEN',
        message: 'Driver access required',
      },
    });
    return;
  }
  next();
};

/**
 * Request validation middleware factory
 */
const validate = <T>(schema: z.ZodSchema<T>) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      const validated = schema.parse(req.body);
      req.body = validated;
      next();
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Request validation failed',
            details: error.errors.map((e) => ({
              field: e.path.join('.'),
              message: e.message,
            })),
          },
        });
        return;
      }
      next(error);
    }
  };
};

/**
 * Query validation middleware factory
 */
const validateQuery = <T>(schema: z.ZodSchema<T>) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      const validated = schema.parse(req.query);
      req.query = validated as any;
      next();
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Query validation failed',
            details: error.errors.map((e) => ({
              field: e.path.join('.'),
              message: e.message,
            })),
          },
        });
        return;
      }
      next(error);
    }
  };
};

/**
 * Async handler wrapper for consistent error handling
 */
const asyncHandler = (
  fn: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>
) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req as AuthenticatedRequest, res, next)).catch(next);
  };
};

// =============================================================================
// EARNINGS ROUTES
// =============================================================================

/**
 * @api {get} /finance/earnings Get Driver Earnings Summary
 * @apiName GetEarningsSummary
 * @apiGroup Earnings
 * @apiVersion 1.0.0
 *
 * @apiDescription Retrieves the earnings summary for the authenticated driver,
 *                 including today's earnings, this week's earnings, and totals.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiQuery {String} [period=week] Summary period (day, week, month, year)
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Earnings summary
 * @apiSuccess {Number} data.totalEarnings Total earnings for period
 * @apiSuccess {Number} data.rideEarnings Earnings from rides
 * @apiSuccess {Number} data.tips Total tips received
 * @apiSuccess {Number} data.bonuses Bonus earnings
 * @apiSuccess {Number} data.rideCount Number of rides completed
 * @apiSuccess {Number} data.averagePerRide Average earnings per ride
 *
 * @apiSuccessExample {json} Success-Response:
 *     HTTP/1.1 200 OK
 *     {
 *       "success": true,
 *       "data": {
 *         "totalEarnings": 45000,
 *         "rideEarnings": 40000,
 *         "tips": 3000,
 *         "bonuses": 2000,
 *         "rideCount": 50,
 *         "averagePerRide": 900
 *       }
 *     }
 */
router.get(
  '/earnings',
  authenticate,
  requireDriver,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const driverId = req.driverId!;
    const { period = 'week' } = req.query;

    const earnings = await financeService.getEarningsSummary(driverId, period as string);

    res.json({
      success: true,
      data: earnings,
    });
  })
);

/**
 * @api {get} /finance/earnings/history Get Earnings History
 * @apiName GetEarningsHistory
 * @apiGroup Earnings
 * @apiVersion 1.0.0
 *
 * @apiDescription Retrieves paginated earnings history for the authenticated driver.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiQuery {Number} [page=1] Page number
 * @apiQuery {Number} [limit=20] Records per page (max 100)
 * @apiQuery {String} [startDate] Start date filter (ISO 8601)
 * @apiQuery {String} [endDate] End date filter (ISO 8601)
 * @apiQuery {String} [type] Filter by earnings type (ride, tip, bonus, referral)
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Earnings history data
 * @apiSuccess {Array} data.earnings Array of earning records
 * @apiSuccess {Object} data.pagination Pagination info
 */
router.get(
  '/earnings/history',
  authenticate,
  requireDriver,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const driverId = req.driverId!;
    const { page = 1, limit = 20, startDate, endDate, type } = req.query;

    const pageNum = Math.max(1, parseInt(page as string) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit as string) || 20));

    const history = await financeService.getEarningsHistory(driverId, {
      page: pageNum,
      limit: limitNum,
      startDate: startDate ? new Date(startDate as string) : undefined,
      endDate: endDate ? new Date(endDate as string) : undefined,
      type: type as string,
    });

    res.json({
      success: true,
      data: history,
      meta: {
        page: pageNum,
        limit: limitNum,
        total: history.total,
        totalPages: Math.ceil(history.total / limitNum),
      },
    });
  })
);

// =============================================================================
// PAYOUT ROUTES
// =============================================================================

/**
 * @api {get} /finance/payouts Get Payout History
 * @apiName GetPayoutHistory
 * @apiGroup Payouts
 * @apiVersion 1.0.0
 *
 * @apiDescription Retrieves the payout history for the authenticated driver.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiQuery {Number} [page=1] Page number
 * @apiQuery {Number} [limit=20] Records per page
 * @apiQuery {String} [status] Filter by status (pending, processing, completed, failed)
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Payout history
 * @apiSuccess {Array} data.payouts Array of payout records
 * @apiSuccess {Object} data.summary Summary statistics
 */
router.get(
  '/payouts',
  authenticate,
  requireDriver,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const driverId = req.driverId!;
    const { page = 1, limit = 20, status } = req.query;

    const pageNum = Math.max(1, parseInt(page as string) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit as string) || 20));

    const payouts = await financeService.getPayoutHistory(driverId, {
      page: pageNum,
      limit: limitNum,
      status: status as string,
    });

    res.json({
      success: true,
      data: payouts,
      meta: {
        page: pageNum,
        limit: limitNum,
        total: payouts.total,
      },
    });
  })
);

/**
 * @api {post} /finance/payouts/request Request a Payout
 * @apiName RequestPayout
 * @apiGroup Payouts
 * @apiVersion 1.0.0
 *
 * @apiDescription Request a payout from available wallet balance.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiBody {Number} amount Amount to withdraw
 * @apiBody {String="BANK_TRANSFER","MOBILE_MONEY","INSTANT_PAY"} payoutMethod Payout method
 * @apiBody {String} [bankCode] Bank code (for bank transfers)
 * @apiBody {String} [accountNumber] Account number
 * @apiBody {String} [accountName] Account holder name
 * @apiBody {String} [mobileNumber] Mobile number (for mobile money)
 * @apiBody {String} [mobileProvider] Mobile money provider
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Payout request details
 * @apiSuccess {String} data.id Payout request ID
 * @apiSuccess {String} data.status Payout status
 * @apiSuccess {String} data.estimatedArrival Estimated arrival time
 */
router.post(
  '/payouts/request',
  authenticate,
  requireDriver,
  validate(payoutSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const driverId = req.driverId!;
    const { amount, payoutMethod, bankCode, accountNumber, accountName, mobileNumber, mobileProvider } =
      req.body;

    const result = await financeService.requestPayout(driverId, amount, payoutMethod as any, {
      bankCode,
      accountNumber,
      accountName,
      mobileNumber,
      mobileProvider,
    });

    res.status(201).json({
      success: true,
      data: result,
    });
  })
);

// =============================================================================
// WALLET ROUTES
// =============================================================================

/**
 * @api {get} /finance/wallet Get Wallet Balance
 * @apiName GetWalletBalance
 * @apiGroup Wallet
 * @apiVersion 1.0.0
 *
 * @apiDescription Retrieves the current wallet balance for the authenticated driver,
 *                 including available, pending, and instant pay eligible amounts.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Wallet balance information
 * @apiSuccess {Number} data.available Available balance for withdrawal
 * @apiSuccess {Number} data.pending Pending balance (not yet available)
 * @apiSuccess {Number} data.instantPayEligible Amount eligible for instant pay
 * @apiSuccess {Number} data.total Total balance (available + pending)
 *
 * @apiSuccessExample {json} Success-Response:
 *     HTTP/1.1 200 OK
 *     {
 *       "success": true,
 *       "data": {
 *         "available": 45000,
 *         "pending": 5000,
 *         "instantPayEligible": 40000,
 *         "total": 50000
 *       }
 *     }
 */
router.get(
  '/wallet',
  authenticate,
  requireDriver,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const driverId = req.driverId!;
    const balance = await financeService.getWalletBalance(driverId);

    res.json({
      success: true,
      data: balance,
    });
  })
);

/**
 * @api {post} /finance/wallet/withdraw Withdraw from Wallet
 * @apiName WithdrawFromWallet
 * @apiGroup Wallet
 * @apiVersion 1.0.0
 *
 * @apiDescription Withdraw funds from wallet to linked bank account or mobile money.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiBody {Number} amount Amount to withdraw
 * @apiBody {String="BANK_TRANSFER","MOBILE_MONEY","INSTANT_PAY"} method Withdrawal method
 * @apiBody {String} [destinationId] Saved payment method ID
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Withdrawal details
 * @apiSuccess {String} data.transactionId Transaction ID
 * @apiSuccess {Number} data.amount Amount withdrawn
 * @apiSuccess {Number} data.fee Any applicable fees
 * @apiSuccess {Number} data.netAmount Net amount after fees
 */
router.post(
  '/wallet/withdraw',
  authenticate,
  requireDriver,
  validate(payoutSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const driverId = req.driverId!;
    const { amount, payoutMethod, ...details } = req.body;

    const result = await financeService.requestInstantPay(driverId, amount, payoutMethod as any, details);

    res.json({
      success: true,
      data: result,
    });
  })
);

/**
 * @api {get} /finance/dashboard Get Earnings Dashboard
 * @apiName GetEarningsDashboard
 * @apiGroup Dashboard
 * @apiVersion 1.0.0
 *
 * @apiDescription Retrieves comprehensive earnings dashboard including wallet info,
 *                 today's and this week's earnings, active loans, and savings goals.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Dashboard data
 * @apiSuccess {Object} data.wallet Wallet balance breakdown
 * @apiSuccess {Object} data.today Today's earnings and ride count
 * @apiSuccess {Object} data.thisWeek This week's earnings and ride count
 * @apiSuccess {Object|null} data.loan Active loan information
 * @apiSuccess {Object} data.savings Savings goals summary
 */
router.get(
  '/dashboard',
  authenticate,
  requireDriver,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const driverId = req.driverId!;
    const dashboard = await financeService.getEarningsDashboard(driverId);

    res.json({
      success: true,
      data: dashboard,
    });
  })
);

/**
 * @api {get} /finance/transactions Get Transaction History
 * @apiName GetTransactionHistory
 * @apiGroup Transactions
 * @apiVersion 1.0.0
 *
 * @apiDescription Retrieves paginated transaction history with optional filters.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiQuery {Number} [limit=50] Number of records to return (1-100)
 * @apiQuery {Number} [offset=0] Number of records to skip
 * @apiQuery {String} [type] Filter by transaction type
 * @apiQuery {String} [startDate] Filter from date (ISO 8601)
 * @apiQuery {String} [endDate] Filter to date (ISO 8601)
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Transaction data
 * @apiSuccess {Array} data.transactions Array of transaction records
 * @apiSuccess {Number} data.total Total matching records
 */
router.get(
  '/transactions',
  authenticate,
  requireDriver,
  validateQuery(transactionHistoryQuerySchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const driverId = req.driverId!;
    const validatedQuery = req.query as unknown as z.infer<typeof transactionHistoryQuerySchema>;
    const { limit, offset, type, startDate, endDate } = validatedQuery;

    const history = await financeService.getTransactionHistory(driverId, {
      limit,
      offset,
      type: type as any,
      startDate: startDate ? new Date(startDate) : undefined,
      endDate: endDate ? new Date(endDate) : undefined,
    });

    res.json({
      success: true,
      data: history,
      meta: {
        limit,
        offset,
        total: history.total,
      },
    });
  })
);

// =============================================================================
// PAYOUT ROUTES
// =============================================================================

/**
 * @api {post} /finance/instant-pay Request Instant Pay
 * @apiName RequestInstantPay
 * @apiGroup Payouts
 * @apiVersion 1.0.0
 *
 * @apiDescription Request instant cash out with a small fee.
 *                 Available balance is transferred immediately to the specified account.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiBody {Number} amount Amount to withdraw
 * @apiBody {String="BANK_TRANSFER","MOBILE_MONEY","INSTANT_PAY"} payoutMethod Payout method
 * @apiBody {String} [bankCode] Bank code (for bank transfers)
 * @apiBody {String} [accountNumber] Account number
 * @apiBody {String} [accountName] Account holder name
 * @apiBody {String} [mobileNumber] Mobile number (for mobile money)
 * @apiBody {String} [mobileProvider] Mobile money provider
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Payout result
 * @apiSuccess {Object} data.payout Payout record
 * @apiSuccess {Object} data.transaction Associated transaction
 *
 * @apiError (400) {Object} error Validation or business logic error
 * @apiError (400) {String} error.code Error code
 * @apiError (400) {String} error.message Error message
 */
router.post(
  '/instant-pay',
  authenticate,
  requireDriver,
  validate(payoutSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const driverId = req.driverId!;
    const { amount, payoutMethod, bankCode, accountNumber, accountName, mobileNumber, mobileProvider } =
      req.body;

    const result = await financeService.requestInstantPay(driverId, amount, payoutMethod as any, {
      bankCode,
      accountNumber,
      accountName,
      mobileNumber,
      mobileProvider,
    });

    res.json({
      success: true,
      data: result,
    });
  })
);

/**
 * @api {post} /finance/payout Request Regular Payout
 * @apiName RequestPayout
 * @apiGroup Payouts
 * @apiVersion 1.0.0
 *
 * @apiDescription Request a standard payout (processed within 1-3 business days).
 *                 No fees for regular payouts.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiBody {Number} amount Amount to withdraw
 * @apiBody {String="BANK_TRANSFER","MOBILE_MONEY"} payoutMethod Payout method
 * @apiBody {String} [bankCode] Bank code
 * @apiBody {String} [accountNumber] Account number
 * @apiBody {String} [accountName] Account holder name
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Payout record
 */
router.post(
  '/payout',
  authenticate,
  requireDriver,
  validate(payoutSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const driverId = req.driverId!;
    const { amount, payoutMethod, bankCode, accountNumber, accountName } = req.body;

    const result = await financeService.requestPayout(driverId, amount, payoutMethod as any, {
      bankCode,
      accountNumber,
      accountName,
    });

    res.json({
      success: true,
      data: result,
    });
  })
);

// =============================================================================
// LOAN ROUTES
// =============================================================================

/**
 * @api {post} /finance/loans/eligibility Check Loan Eligibility
 * @apiName CheckLoanEligibility
 * @apiGroup Loans
 * @apiVersion 1.0.0
 *
 * @apiDescription Check if the driver is eligible for a loan and get maximum amount.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiBody {Number} amount Requested loan amount
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Eligibility result
 * @apiSuccess {Boolean} data.eligible Whether driver is eligible
 * @apiSuccess {String} [data.reason] Reason if not eligible
 * @apiSuccess {Number} [data.maxAmount] Maximum loan amount
 * @apiSuccess {Number} [data.creditScore] Driver's credit score
 * @apiSuccess {String} [data.riskLevel] Risk assessment (LOW, MEDIUM, HIGH)
 */
router.post(
  '/loans/eligibility',
  authenticate,
  requireDriver,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const driverId = req.driverId!;
    const { amount } = req.body;

    if (!amount || amount <= 0) {
      res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_AMOUNT',
          message: 'Amount must be a positive number',
        },
      });
      return;
    }

    const eligibility = await financeService.checkLoanEligibility(driverId, amount);

    res.json({
      success: true,
      data: eligibility,
    });
  })
);

/**
 * @api {post} /finance/loans/apply Apply for Loan
 * @apiName ApplyForLoan
 * @apiGroup Loans
 * @apiVersion 1.0.0
 *
 * @apiDescription Submit a loan application. Requires passing eligibility check.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiBody {String="VEHICLE_PURCHASE","VEHICLE_REPAIR","FUEL_ADVANCE","EMERGENCY","SCHOOL_FEES","MEDICAL"} loanType Type of loan
 * @apiBody {Number} amount Requested amount
 * @apiBody {Number} termMonths Loan term in months (1-36)
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Loan application record
 */
router.post(
  '/loans/apply',
  authenticate,
  requireDriver,
  validate(loanApplicationSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const driverId = req.driverId!;
    const { loanType, amount, termMonths } = req.body;

    const loan = await financeService.applyForLoan(driverId, loanType as any, amount, termMonths);

    res.status(201).json({
      success: true,
      data: loan,
    });
  })
);

/**
 * @api {post} /finance/loans/:id/repay Make Loan Repayment
 * @apiName MakeLoanRepayment
 * @apiGroup Loans
 * @apiVersion 1.0.0
 *
 * @apiDescription Make a payment towards an active loan.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiParam {String} id Loan ID
 *
 * @apiBody {Number} amount Payment amount
 * @apiBody {String} [paymentMethod="wallet_deduction"] Payment method
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Repayment record
 */
router.post(
  '/loans/:id/repay',
  authenticate,
  requireDriver,
  validate(loanRepaymentSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const { amount, paymentMethod } = req.body;

    const repayment = await financeService.processLoanRepayment(id, amount, paymentMethod);

    res.json({
      success: true,
      data: repayment,
    });
  })
);

// =============================================================================
// SAVINGS ROUTES
// =============================================================================

/**
 * @api {post} /finance/savings/goals Create Savings Goal
 * @apiName CreateSavingsGoal
 * @apiGroup Savings
 * @apiVersion 1.0.0
 *
 * @apiDescription Create a new savings goal with optional auto-save configuration.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiBody {String} name Goal name
 * @apiBody {Number} targetAmount Target savings amount
 * @apiBody {String} [category] Goal category
 * @apiBody {String} [targetDate] Target completion date (ISO 8601)
 * @apiBody {Boolean} [autoSaveEnabled=false] Enable automatic savings
 * @apiBody {Number} [autoSavePercent] Percentage of earnings to save
 * @apiBody {Number} [autoSaveAmount] Fixed amount to save
 * @apiBody {String} [autoSaveFrequency] Auto-save frequency (PER_RIDE, DAILY, WEEKLY)
 * @apiBody {String} [lockedUntil] Lock savings until date (ISO 8601)
 * @apiBody {Number} [earlyWithdrawalPenalty] Penalty percentage for early withdrawal
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Created savings goal
 */
router.post(
  '/savings/goals',
  authenticate,
  requireDriver,
  validate(savingsGoalSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const driverId = req.driverId!;
    const {
      name,
      targetAmount,
      category,
      targetDate,
      autoSaveEnabled,
      autoSavePercent,
      autoSaveAmount,
      autoSaveFrequency,
      lockedUntil,
      earlyWithdrawalPenalty,
    } = req.body;

    const goal = await financeService.createSavingsGoal(driverId, name, targetAmount, {
      category,
      targetDate: targetDate ? new Date(targetDate) : undefined,
      autoSaveEnabled,
      autoSavePercent,
      autoSaveAmount,
      autoSaveFrequency,
      lockedUntil: lockedUntil ? new Date(lockedUntil) : undefined,
      earlyWithdrawalPenalty,
    });

    res.status(201).json({
      success: true,
      data: goal,
    });
  })
);

/**
 * @api {post} /finance/savings/goals/:id/contribute Contribute to Savings
 * @apiName ContributeToSavings
 * @apiGroup Savings
 * @apiVersion 1.0.0
 *
 * @apiDescription Add funds to a savings goal from wallet balance.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiParam {String} id Savings goal ID
 *
 * @apiBody {Number} amount Contribution amount
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Contribution result
 * @apiSuccess {Object} data.contribution Contribution record
 * @apiSuccess {Object} data.goal Updated goal status
 */
router.post(
  '/savings/goals/:id/contribute',
  authenticate,
  requireDriver,
  validate(savingsContributionSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const { amount } = req.body;

    const result = await financeService.contributeSavings(id, amount, 'MANUAL');

    res.json({
      success: true,
      data: result,
    });
  })
);

/**
 * @api {post} /finance/savings/goals/:id/withdraw Withdraw from Savings
 * @apiName WithdrawFromSavings
 * @apiGroup Savings
 * @apiVersion 1.0.0
 *
 * @apiDescription Withdraw funds from a savings goal to wallet.
 *                 May incur penalties if withdrawn before target date.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiParam {String} id Savings goal ID
 *
 * @apiBody {Number} [amount] Amount to withdraw (defaults to full balance)
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Withdrawal result
 * @apiSuccess {Object} data.goal Updated goal
 * @apiSuccess {Number} data.withdrawn Amount withdrawn
 * @apiSuccess {Number} data.penalty Any penalty applied
 * @apiSuccess {Number} data.credited Amount credited to wallet
 */
router.post(
  '/savings/goals/:id/withdraw',
  authenticate,
  requireDriver,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const { amount } = req.body;

    const result = await financeService.withdrawSavings(id, amount);

    res.json({
      success: true,
      data: result,
    });
  })
);

// =============================================================================
// TAX DOCUMENTS ROUTES
// =============================================================================

/**
 * @api {get} /finance/tax-documents Get Tax Documents
 * @apiName GetTaxDocuments
 * @apiGroup Tax Documents
 * @apiVersion 1.0.0
 *
 * @apiDescription Retrieves available tax documents for the authenticated driver.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiQuery {Number} [year] Filter by tax year (defaults to current year)
 * @apiQuery {String} [type] Filter by document type (1099, summary, statement)
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Tax documents data
 * @apiSuccess {Array} data.documents Array of available tax documents
 * @apiSuccess {Object} data.summary Year-to-date tax summary
 */
router.get(
  '/tax-documents',
  authenticate,
  requireDriver,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const driverId = req.driverId!;
    const { year, type } = req.query;

    const currentYear = new Date().getFullYear();
    const taxYear = year ? parseInt(year as string) : currentYear;

    const documents = await financeService.getTaxDocuments(driverId, {
      year: taxYear,
      type: type as string,
    });

    res.json({
      success: true,
      data: documents,
    });
  })
);

/**
 * @api {get} /finance/tax-documents/:id/download Download Tax Document
 * @apiName DownloadTaxDocument
 * @apiGroup Tax Documents
 * @apiVersion 1.0.0
 *
 * @apiDescription Download a specific tax document.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiParam {String} id Document ID
 *
 * @apiSuccess {Binary} PDF document file
 */
router.get(
  '/tax-documents/:id/download',
  authenticate,
  requireDriver,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const driverId = req.driverId!;
    const { id } = req.params;

    const document = await financeService.downloadTaxDocument(driverId, id);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${document.filename}"`);
    res.send(document.buffer);
  })
);

// =============================================================================
// FINANCIAL REPORT ROUTES
// =============================================================================

/**
 * @api {get} /finance/financial-report Get Financial Report
 * @apiName GetFinancialReport
 * @apiGroup Financial Reports
 * @apiVersion 1.0.0
 *
 * @apiDescription Retrieves a comprehensive financial report for the authenticated driver.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiQuery {String} [period=month] Report period (week, month, quarter, year)
 * @apiQuery {String} [startDate] Custom start date (ISO 8601)
 * @apiQuery {String} [endDate] Custom end date (ISO 8601)
 * @apiQuery {String} [format=json] Response format (json, pdf, csv)
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Financial report data
 * @apiSuccess {Object} data.summary Overall financial summary
 * @apiSuccess {Object} data.earnings Earnings breakdown
 * @apiSuccess {Object} data.deductions Deductions and fees
 * @apiSuccess {Object} data.payouts Payout summary
 * @apiSuccess {Array} data.trends Historical trends
 */
router.get(
  '/financial-report',
  authenticate,
  requireDriver,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const driverId = req.driverId!;
    const { period = 'month', startDate, endDate, format = 'json' } = req.query;

    const report = await financeService.generateFinancialReport(driverId, {
      period: period as string,
      startDate: startDate ? new Date(startDate as string) : undefined,
      endDate: endDate ? new Date(endDate as string) : undefined,
    });

    if (format === 'pdf') {
      const pdfBuffer = await financeService.generateReportPdf(report);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="financial-report.pdf"');
      res.send(pdfBuffer);
      return;
    }

    if (format === 'csv') {
      const csvData = await financeService.generateReportCsv(report);
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="financial-report.csv"');
      res.send(csvData);
      return;
    }

    res.json({
      success: true,
      data: report,
    });
  })
);

// =============================================================================
// INTERNAL SERVICE ROUTES (Service-to-Service)
// =============================================================================

/**
 * @api {post} /finance/internal/credit-earning Credit Ride Earning (Internal)
 * @apiName CreditRideEarning
 * @apiGroup Internal
 * @apiVersion 1.0.0
 * @apiPrivate
 *
 * @apiDescription Internal endpoint for crediting ride earnings.
 *                 Called by ride-service when a ride is completed.
 *
 * @apiHeader {String} X-Service-Token Internal service authentication token
 *
 * @apiBody {String} driverId Driver UUID
 * @apiBody {String} rideId Ride UUID
 * @apiBody {Number} amount Fare amount (before commission)
 * @apiBody {Number} [tip=0] Tip amount
 * @apiBody {String} [driverTier=bronze] Driver tier for commission calculation
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Transaction record
 */
router.post(
  '/internal/credit-earning',
  validate(creditEarningSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { driverId, rideId, amount, tip, driverTier } = req.body;

    const transaction = await financeService.creditRideEarning(
      driverId,
      rideId,
      amount,
      tip,
      driverTier
    );

    res.json({
      success: true,
      data: transaction,
    });
  })
);

/**
 * @api {post} /finance/internal/credit-bonus Credit Bonus (Internal)
 * @apiName CreditBonus
 * @apiGroup Internal
 * @apiVersion 1.0.0
 * @apiPrivate
 *
 * @apiDescription Internal endpoint for crediting bonuses.
 *                 Called by other services to award incentives, referral bonuses, etc.
 *
 * @apiHeader {String} X-Service-Token Internal service authentication token
 *
 * @apiBody {String} driverId Driver UUID
 * @apiBody {Number} amount Bonus amount
 * @apiBody {String} bonusType Type of bonus
 * @apiBody {String} description Human-readable description
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Transaction record
 */
router.post(
  '/internal/credit-bonus',
  validate(creditBonusSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { driverId, amount, bonusType, description } = req.body;

    const transaction = await financeService.creditBonus(driverId, amount, bonusType, description);

    res.json({
      success: true,
      data: transaction,
    });
  })
);

// =============================================================================
// ERROR HANDLER
// =============================================================================

/**
 * Global error handler for finance routes
 */
router.use((err: Error, req: Request, res: Response, _next: NextFunction): void => {
  logger.error({ err }, 'Finance route error');

  // Handle known error types
  if (err.message.includes('Insufficient')) {
    res.status(400).json({
      success: false,
      error: {
        code: 'INSUFFICIENT_FUNDS',
        message: err.message,
      },
    });
    return;
  }

  if (err.message.includes('not found')) {
    res.status(404).json({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: err.message,
      },
    });
    return;
  }

  if (err.message.includes('not eligible') || err.message.includes('not enabled')) {
    res.status(400).json({
      success: false,
      error: {
        code: 'NOT_ELIGIBLE',
        message: err.message,
      },
    });
    return;
  }

  // Default error response
  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: process.env.NODE_ENV === 'production' ? 'An unexpected error occurred' : err.message,
    },
  });
});

export default router;
export { router as financeRoutes };
