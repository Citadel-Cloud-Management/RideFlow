import { describe, it, expect, beforeEach, jest } from '@jest/globals';

// Helper to create typed mock
const createMockFn = <T = any>() => jest.fn<() => Promise<T>>();

// Mock Prisma - declare with var to hoist
var mockPrisma = {
  driverWallet: {
    findUnique: createMockFn(),
    create: createMockFn(),
    update: createMockFn(),
  },
  walletTransaction: {
    create: createMockFn(),
    aggregate: createMockFn(),
    findMany: createMockFn(),
    count: createMockFn(),
    updateMany: createMockFn(),
  },
  payout: {
    create: createMockFn(),
    findUnique: createMockFn(),
    update: createMockFn(),
    aggregate: createMockFn(),
  },
  driverLoan: {
    create: createMockFn(),
    findUnique: createMockFn(),
    findFirst: createMockFn(),
    update: createMockFn(),
    count: createMockFn(),
    aggregate: createMockFn(),
  },
  loanRepayment: {
    create: createMockFn(),
    createMany: createMockFn(),
  },
  savingsGoal: {
    create: createMockFn(),
    findUnique: createMockFn(),
    findMany: createMockFn(),
    update: createMockFn(),
  },
  savingsContribution: {
    create: createMockFn(),
  },
  earningsRecord: {
    upsert: createMockFn(),
    findMany: createMockFn(),
  },
};

// Mock Redis - declare with var to hoist
var mockRedis = {
  publish: createMockFn(),
};

jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn(() => mockPrisma),
  TransactionType: {
    CREDIT_RIDE_EARNING: 'CREDIT_RIDE_EARNING',
    CREDIT_TIP: 'CREDIT_TIP',
    CREDIT_BONUS: 'CREDIT_BONUS',
    CREDIT_LOAN_DISBURSEMENT: 'CREDIT_LOAN_DISBURSEMENT',
    CREDIT_REFUND: 'CREDIT_REFUND',
    DEBIT_INSTANT_PAY: 'DEBIT_INSTANT_PAY',
    DEBIT_PAYOUT: 'DEBIT_PAYOUT',
    DEBIT_LOAN_REPAYMENT: 'DEBIT_LOAN_REPAYMENT',
    DEBIT_SAVINGS: 'DEBIT_SAVINGS',
  },
  TransactionStatus: {
    PENDING: 'PENDING',
    PROCESSING: 'PROCESSING',
    COMPLETED: 'COMPLETED',
    FAILED: 'FAILED',
  },
  PayoutMethod: {
    BANK_TRANSFER: 'BANK_TRANSFER',
    MOBILE_MONEY: 'MOBILE_MONEY',
  },
  PayoutStatus: {
    PENDING: 'PENDING',
    PROCESSING: 'PROCESSING',
    COMPLETED: 'COMPLETED',
    FAILED: 'FAILED',
  },
  LoanStatus: {
    PENDING: 'PENDING',
    APPROVED: 'APPROVED',
    DISBURSED: 'DISBURSED',
    ACTIVE: 'ACTIVE',
    COMPLETED: 'COMPLETED',
    DEFAULTED: 'DEFAULTED',
    REJECTED: 'REJECTED',
  },
  LoanType: {
    FUEL_ADVANCE: 'FUEL_ADVANCE',
    VEHICLE_REPAIR: 'VEHICLE_REPAIR',
    VEHICLE_PURCHASE: 'VEHICLE_PURCHASE',
    EMERGENCY: 'EMERGENCY',
    SCHOOL_FEES: 'SCHOOL_FEES',
    MEDICAL: 'MEDICAL',
  },
  PaymentStatus: {
    PENDING: 'PENDING',
    COMPLETED: 'COMPLETED',
    FAILED: 'FAILED',
  },
  SavingsStatus: {
    ACTIVE: 'ACTIVE',
    PAUSED: 'PAUSED',
    COMPLETED: 'COMPLETED',
    WITHDRAWN: 'WITHDRAWN',
  },
  PeriodType: {
    DAILY: 'DAILY',
    WEEKLY: 'WEEKLY',
    MONTHLY: 'MONTHLY',
  },
}));

jest.mock('ioredis', () => {
  return jest.fn(() => mockRedis);
});

// Import after mocks are set up
import { FinanceService } from '../services/financeService';
import {
  TransactionType,
  TransactionStatus,
  PayoutMethod,
  PayoutStatus,
  LoanStatus,
  LoanType,
  PaymentStatus,
  SavingsStatus,
  PeriodType
} from '@prisma/client';

describe('FinanceService', () => {
  let financeService: FinanceService;

  const mockWallet = {
    id: 'wallet-123',
    driverId: 'driver-123',
    availableBalance: 50000,
    pendingBalance: 5000,
    instantPayBalance: 45000,
    instantPayEnabled: true,
    dailyInstantPayLimit: 100000,
    instantPayFeePercent: 1.5,
    totalEarnings: 500000,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockLoan = {
    id: 'loan-123',
    driverId: 'driver-123',
    loanType: 'FUEL_ADVANCE' as LoanType,
    principalAmount: 20000,
    interestRate: 5,
    termMonths: 3,
    monthlyPayment: 6834,
    status: 'PENDING' as LoanStatus,
    remainingBalance: 21000,
    totalRepaid: 0,
    creditScore: 650,
    riskLevel: 'LOW',
    nextPaymentDate: null,
    missedPayments: 0,
    createdAt: new Date(),
  };

  const mockSavingsGoal = {
    id: 'savings-123',
    driverId: 'driver-123',
    name: 'Car Maintenance Fund',
    targetAmount: 100000,
    currentAmount: 25000,
    category: 'GENERAL',
    status: 'ACTIVE' as SavingsStatus,
    autoSaveEnabled: true,
    autoSavePercent: 5,
    autoSaveFrequency: 'PER_RIDE',
    lockedUntil: null,
    earlyWithdrawalPenalty: 0,
    targetDate: null,
    createdAt: new Date(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    financeService = new FinanceService();
  });

  describe('Wallet Operations', () => {
    describe('getOrCreateWallet', () => {
      it('should return existing wallet if found', async () => {
        mockPrisma.driverWallet.findUnique.mockResolvedValue(mockWallet);

        const result = await financeService.getOrCreateWallet('driver-123');

        expect(result).toEqual(mockWallet);
        expect(mockPrisma.driverWallet.create).not.toHaveBeenCalled();
      });

      it('should create new wallet if not found', async () => {
        mockPrisma.driverWallet.findUnique.mockResolvedValue(null);
        mockPrisma.driverWallet.create.mockResolvedValue(mockWallet);

        const result = await financeService.getOrCreateWallet('driver-123');

        expect(result).toEqual(mockWallet);
        expect(mockPrisma.driverWallet.create).toHaveBeenCalledWith({
          data: { driverId: 'driver-123' },
        });
      });
    });

    describe('getWalletBalance', () => {
      it('should return wallet balance breakdown', async () => {
        mockPrisma.driverWallet.findUnique.mockResolvedValue(mockWallet);

        const result = await financeService.getWalletBalance('driver-123');

        expect(result).toEqual({
          available: 50000,
          pending: 5000,
          instantPayEligible: 45000,
          total: 55000,
        });
      });
    });

    describe('creditRideEarning', () => {
      it('should credit ride earnings with commission deducted', async () => {
        mockPrisma.driverWallet.findUnique.mockResolvedValue(mockWallet);
        mockPrisma.walletTransaction.create.mockResolvedValue({
          id: 'tx-123',
          type: TransactionType.CREDIT_RIDE_EARNING,
          amount: 880, // 1000 - 12% commission
        });
        mockPrisma.driverWallet.update.mockResolvedValue({ ...mockWallet, availableBalance: 50880 });
        mockPrisma.savingsGoal.findMany.mockResolvedValue([]);
        mockPrisma.earningsRecord.upsert.mockResolvedValue({});

        const result = await financeService.creditRideEarning('driver-123', 'ride-123', 1000, 0, 'bronze');

        expect(result.amount).toBe(880); // 12% commission for bronze tier
        expect(mockPrisma.walletTransaction.create).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              type: TransactionType.CREDIT_RIDE_EARNING,
              amount: 880,
              fee: 120, // 12% commission
            }),
          })
        );
      });

      it('should apply tier-based commission rates', async () => {
        mockPrisma.driverWallet.findUnique.mockResolvedValue(mockWallet);
        mockPrisma.walletTransaction.create.mockResolvedValue({ id: 'tx-123' });
        mockPrisma.driverWallet.update.mockResolvedValue(mockWallet);
        mockPrisma.savingsGoal.findMany.mockResolvedValue([]);
        mockPrisma.earningsRecord.upsert.mockResolvedValue({});

        // Gold tier - 9% commission
        await financeService.creditRideEarning('driver-123', 'ride-123', 1000, 0, 'gold');

        expect(mockPrisma.walletTransaction.create).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              amount: 910, // 1000 - 9%
              fee: 90,
            }),
          })
        );
      });

      it('should credit tip separately when provided', async () => {
        mockPrisma.driverWallet.findUnique.mockResolvedValue(mockWallet);
        mockPrisma.walletTransaction.create.mockResolvedValue({ id: 'tx-123' });
        mockPrisma.driverWallet.update.mockResolvedValue(mockWallet);
        mockPrisma.savingsGoal.findMany.mockResolvedValue([]);
        mockPrisma.earningsRecord.upsert.mockResolvedValue({});

        await financeService.creditRideEarning('driver-123', 'ride-123', 1000, 200, 'bronze');

        // Should create two transactions - one for ride, one for tip
        expect(mockPrisma.walletTransaction.create).toHaveBeenCalledTimes(2);
      });
    });

    describe('creditTip', () => {
      it('should credit tip with no fee', async () => {
        mockPrisma.driverWallet.findUnique.mockResolvedValue(mockWallet);
        mockPrisma.walletTransaction.create.mockResolvedValue({
          id: 'tx-123',
          type: TransactionType.CREDIT_TIP,
          amount: 500,
          fee: 0,
        });
        mockPrisma.driverWallet.update.mockResolvedValue(mockWallet);

        const result = await financeService.creditTip('driver-123', 'ride-123', 500);

        expect(mockPrisma.walletTransaction.create).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              type: TransactionType.CREDIT_TIP,
              amount: 500,
              fee: 0,
            }),
          })
        );
      });
    });

    describe('creditBonus', () => {
      it('should credit bonus to wallet', async () => {
        mockPrisma.driverWallet.findUnique.mockResolvedValue(mockWallet);
        mockPrisma.walletTransaction.create.mockResolvedValue({
          id: 'tx-123',
          type: TransactionType.CREDIT_BONUS,
          amount: 5000,
        });
        mockPrisma.driverWallet.update.mockResolvedValue(mockWallet);

        await financeService.creditBonus('driver-123', 5000, 'weekly_challenge', 'Weekly challenge completed');

        expect(mockPrisma.walletTransaction.create).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              type: TransactionType.CREDIT_BONUS,
              amount: 5000,
              referenceType: 'bonus',
              referenceId: 'weekly_challenge',
            }),
          })
        );
      });
    });
  });

  describe('Instant Pay / Payout Operations', () => {
    describe('requestInstantPay', () => {
      it('should process instant pay request successfully', async () => {
        mockPrisma.driverWallet.findUnique.mockResolvedValue(mockWallet);
        mockPrisma.payout.aggregate.mockResolvedValue({ _sum: { amount: 0 } });
        mockPrisma.payout.create.mockResolvedValue({
          id: 'payout-123',
          amount: 10000,
          fee: 150,
          netAmount: 9850,
          status: PayoutStatus.PROCESSING,
        });
        mockPrisma.walletTransaction.create.mockResolvedValue({ id: 'tx-123' });
        mockPrisma.driverWallet.update.mockResolvedValue(mockWallet);
        mockPrisma.payout.findUnique.mockResolvedValue({ id: 'payout-123' });
        mockPrisma.payout.update.mockResolvedValue({});
        mockPrisma.walletTransaction.updateMany.mockResolvedValue({});

        const result = await financeService.requestInstantPay(
          'driver-123',
          10000,
          PayoutMethod.BANK_TRANSFER,
          {
            bankCode: '044',
            accountNumber: '1234567890',
            accountName: 'John Doe',
          }
        );

        expect(result.payout).toBeDefined();
        expect(result.payout.status).toBe(PayoutStatus.PROCESSING);
      });

      it('should throw error when instant pay not enabled', async () => {
        mockPrisma.driverWallet.findUnique.mockResolvedValue({
          ...mockWallet,
          instantPayEnabled: false,
        });

        await expect(
          financeService.requestInstantPay('driver-123', 10000, PayoutMethod.BANK_TRANSFER, {})
        ).rejects.toThrow('Instant pay is not enabled for this account');
      });

      it('should throw error when balance insufficient', async () => {
        mockPrisma.driverWallet.findUnique.mockResolvedValue({
          ...mockWallet,
          instantPayBalance: 5000,
        });

        await expect(
          financeService.requestInstantPay('driver-123', 10000, PayoutMethod.BANK_TRANSFER, {})
        ).rejects.toThrow('Insufficient instant pay balance');
      });

      it('should throw error when daily limit exceeded', async () => {
        mockPrisma.driverWallet.findUnique.mockResolvedValue({
          ...mockWallet,
          dailyInstantPayLimit: 50000,
        });
        mockPrisma.payout.aggregate.mockResolvedValue({ _sum: { amount: 45000 } });

        await expect(
          financeService.requestInstantPay('driver-123', 10000, PayoutMethod.BANK_TRANSFER, {})
        ).rejects.toThrow(/Daily instant pay limit/);
      });
    });

    describe('requestPayout', () => {
      it('should create payout request', async () => {
        mockPrisma.driverWallet.findUnique.mockResolvedValue(mockWallet);
        mockPrisma.payout.create.mockResolvedValue({
          id: 'payout-123',
          amount: 30000,
          status: PayoutStatus.PENDING,
        });
        mockPrisma.walletTransaction.create.mockResolvedValue({ id: 'tx-123' });
        mockPrisma.driverWallet.update.mockResolvedValue(mockWallet);

        const result = await financeService.requestPayout(
          'driver-123',
          30000,
          PayoutMethod.BANK_TRANSFER,
          {
            bankCode: '044',
            accountNumber: '1234567890',
            accountName: 'John Doe',
          }
        );

        expect(result.amount).toBe(30000);
        expect(result.status).toBe(PayoutStatus.PENDING);
      });

      it('should throw error when balance insufficient', async () => {
        mockPrisma.driverWallet.findUnique.mockResolvedValue({
          ...mockWallet,
          availableBalance: 20000,
        });

        await expect(
          financeService.requestPayout('driver-123', 30000, PayoutMethod.BANK_TRANSFER, {})
        ).rejects.toThrow('Insufficient balance');
      });
    });
  });

  describe('Loan Operations', () => {
    describe('applyForLoan', () => {
      it('should create loan application', async () => {
        mockPrisma.driverWallet.findUnique.mockResolvedValue(mockWallet);
        mockPrisma.driverLoan.findFirst.mockResolvedValue(null);
        mockPrisma.driverLoan.count.mockResolvedValue(1);
        mockPrisma.driverLoan.aggregate.mockResolvedValue({ _sum: { missedPayments: 0 } });
        mockPrisma.earningsRecord.findMany.mockResolvedValue([
          { netEarnings: 80000 },
          { netEarnings: 90000 },
          { netEarnings: 85000 },
        ]);
        mockPrisma.driverLoan.create.mockResolvedValue(mockLoan);
        mockRedis.publish.mockResolvedValue(1);

        const result = await financeService.applyForLoan(
          'driver-123',
          'FUEL_ADVANCE' as LoanType,
          20000,
          3
        );

        expect(result.loanType).toBe('FUEL_ADVANCE');
        expect(result.principalAmount).toBe(20000);
        expect(mockRedis.publish).toHaveBeenCalled();
      });

      it('should reject when driver has active loan', async () => {
        mockPrisma.driverWallet.findUnique.mockResolvedValue(mockWallet);
        mockPrisma.driverLoan.findFirst.mockResolvedValue({
          id: 'existing-loan',
          status: LoanStatus.ACTIVE,
        });

        await expect(
          financeService.applyForLoan('driver-123', 'FUEL_ADVANCE' as LoanType, 20000, 3)
        ).rejects.toThrow(/active loan/);
      });
    });

    describe('checkLoanEligibility', () => {
      it('should return eligible for qualified driver', async () => {
        mockPrisma.driverWallet.findUnique.mockResolvedValue(mockWallet);
        mockPrisma.driverLoan.findFirst.mockResolvedValue(null);
        mockPrisma.driverLoan.count.mockResolvedValue(2);
        mockPrisma.driverLoan.aggregate.mockResolvedValue({ _sum: { missedPayments: 0 } });
        mockPrisma.earningsRecord.findMany.mockResolvedValue([
          { netEarnings: 100000 },
          { netEarnings: 110000 },
          { netEarnings: 105000 },
        ]);

        const result = await financeService.checkLoanEligibility('driver-123', 200000);

        expect(result.eligible).toBe(true);
        expect(result.creditScore).toBeGreaterThan(0);
        expect(result.maxAmount).toBeGreaterThan(0);
      });

      it('should return ineligible when amount exceeds max', async () => {
        mockPrisma.driverWallet.findUnique.mockResolvedValue(mockWallet);
        mockPrisma.driverLoan.findFirst.mockResolvedValue(null);
        mockPrisma.driverLoan.count.mockResolvedValue(0);
        mockPrisma.driverLoan.aggregate.mockResolvedValue({ _sum: { missedPayments: 0 } });
        mockPrisma.earningsRecord.findMany.mockResolvedValue([
          { netEarnings: 50000 },
        ]);

        const result = await financeService.checkLoanEligibility('driver-123', 500000);

        expect(result.eligible).toBe(false);
        expect(result.reason).toContain('Maximum loan amount');
      });
    });

    describe('approveLoan', () => {
      it('should approve loan application', async () => {
        mockPrisma.driverLoan.update.mockResolvedValue({
          ...mockLoan,
          status: LoanStatus.APPROVED,
          approvedAt: new Date(),
        });

        const result = await financeService.approveLoan('loan-123');

        expect(result.status).toBe(LoanStatus.APPROVED);
      });
    });

    describe('disburseLoan', () => {
      it('should disburse approved loan to wallet', async () => {
        const approvedLoan = {
          ...mockLoan,
          status: LoanStatus.APPROVED,
        };

        mockPrisma.driverLoan.findUnique.mockResolvedValue(approvedLoan);
        mockPrisma.driverWallet.findUnique.mockResolvedValue(mockWallet);
        mockPrisma.walletTransaction.create.mockResolvedValue({ id: 'tx-123' });
        mockPrisma.driverWallet.update.mockResolvedValue(mockWallet);
        mockPrisma.driverLoan.update.mockResolvedValue({
          ...approvedLoan,
          status: LoanStatus.DISBURSED,
        });
        mockPrisma.loanRepayment.createMany.mockResolvedValue({ count: 3 });

        const result = await financeService.disburseLoan('loan-123');

        expect(result.status).toBe(LoanStatus.DISBURSED);
        expect(mockPrisma.walletTransaction.create).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              type: TransactionType.CREDIT_LOAN_DISBURSEMENT,
              amount: approvedLoan.principalAmount,
            }),
          })
        );
      });

      it('should throw error when loan not approved', async () => {
        mockPrisma.driverLoan.findUnique.mockResolvedValue(mockLoan); // Status is PENDING

        await expect(financeService.disburseLoan('loan-123')).rejects.toThrow('not approved');
      });
    });

    describe('processLoanRepayment', () => {
      it('should process loan repayment from wallet', async () => {
        const activeLoan = {
          ...mockLoan,
          status: LoanStatus.ACTIVE,
          remainingBalance: 14000,
          nextPaymentDate: new Date(),
        };

        mockPrisma.driverLoan.findUnique.mockResolvedValue(activeLoan);
        mockPrisma.loanRepayment.create.mockResolvedValue({
          id: 'repayment-123',
          amount: 6834,
          status: PaymentStatus.COMPLETED,
        });
        mockPrisma.driverWallet.findUnique.mockResolvedValue(mockWallet);
        mockPrisma.walletTransaction.create.mockResolvedValue({ id: 'tx-123' });
        mockPrisma.driverWallet.update.mockResolvedValue(mockWallet);
        mockPrisma.driverLoan.update.mockResolvedValue({
          ...activeLoan,
          remainingBalance: 7166,
        });

        const result = await financeService.processLoanRepayment('loan-123', 6834);

        expect(result.status).toBe(PaymentStatus.COMPLETED);
      });

      it('should complete loan when fully repaid', async () => {
        const nearlyPaidLoan = {
          ...mockLoan,
          status: LoanStatus.ACTIVE,
          remainingBalance: 5000,
          nextPaymentDate: new Date(),
        };

        mockPrisma.driverLoan.findUnique.mockResolvedValue(nearlyPaidLoan);
        mockPrisma.loanRepayment.create.mockResolvedValue({ id: 'repayment-123' });
        mockPrisma.driverWallet.findUnique.mockResolvedValue(mockWallet);
        mockPrisma.walletTransaction.create.mockResolvedValue({ id: 'tx-123' });
        mockPrisma.driverWallet.update.mockResolvedValue(mockWallet);
        mockPrisma.driverLoan.update.mockResolvedValue({
          ...nearlyPaidLoan,
          remainingBalance: 0,
          status: LoanStatus.COMPLETED,
        });

        await financeService.processLoanRepayment('loan-123', 5500);

        expect(mockPrisma.driverLoan.update).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              status: LoanStatus.COMPLETED,
            }),
          })
        );
      });
    });
  });

  describe('Savings Operations', () => {
    describe('createSavingsGoal', () => {
      it('should create savings goal with auto-save', async () => {
        mockPrisma.savingsGoal.create.mockResolvedValue(mockSavingsGoal);

        const result = await financeService.createSavingsGoal(
          'driver-123',
          'Car Maintenance Fund',
          100000,
          {
            autoSaveEnabled: true,
            autoSavePercent: 5,
            autoSaveFrequency: 'PER_RIDE',
          }
        );

        expect(result.name).toBe('Car Maintenance Fund');
        expect(result.autoSaveEnabled).toBe(true);
      });

      it('should create savings goal with lock period', async () => {
        const lockedGoal = {
          ...mockSavingsGoal,
          lockedUntil: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
          earlyWithdrawalPenalty: 5,
        };

        mockPrisma.savingsGoal.create.mockResolvedValue(lockedGoal);

        const result = await financeService.createSavingsGoal(
          'driver-123',
          'Emergency Fund',
          200000,
          {
            lockedUntil: lockedGoal.lockedUntil,
            earlyWithdrawalPenalty: 5,
          }
        );

        expect(result.lockedUntil).toBeDefined();
        expect(result.earlyWithdrawalPenalty).toBe(5);
      });
    });

    describe('contributeSavings', () => {
      it('should contribute to savings goal', async () => {
        mockPrisma.savingsGoal.findUnique.mockResolvedValue(mockSavingsGoal);
        mockPrisma.driverWallet.findUnique.mockResolvedValue(mockWallet);
        mockPrisma.walletTransaction.create.mockResolvedValue({ id: 'tx-123' });
        mockPrisma.driverWallet.update.mockResolvedValue(mockWallet);
        mockPrisma.savingsContribution.create.mockResolvedValue({
          id: 'contrib-123',
          amount: 5000,
        });
        mockPrisma.savingsGoal.update.mockResolvedValue({
          ...mockSavingsGoal,
          currentAmount: 30000,
        });

        const result = await financeService.contributeSavings('savings-123', 5000, 'MANUAL');

        expect(result.contribution.amount).toBe(5000);
        expect(result.goal.currentAmount).toBe(30000);
      });

      it('should complete goal when target reached', async () => {
        const nearTargetGoal = {
          ...mockSavingsGoal,
          currentAmount: 95000,
          targetAmount: 100000,
        };

        mockPrisma.savingsGoal.findUnique.mockResolvedValue(nearTargetGoal);
        mockPrisma.driverWallet.findUnique.mockResolvedValue(mockWallet);
        mockPrisma.walletTransaction.create.mockResolvedValue({ id: 'tx-123' });
        mockPrisma.driverWallet.update.mockResolvedValue(mockWallet);
        mockPrisma.savingsContribution.create.mockResolvedValue({ id: 'contrib-123' });
        mockPrisma.savingsGoal.update.mockResolvedValue({
          ...nearTargetGoal,
          currentAmount: 100000,
          status: SavingsStatus.COMPLETED,
        });

        const result = await financeService.contributeSavings('savings-123', 5000);

        expect(result.goal.status).toBe(SavingsStatus.COMPLETED);
      });

      it('should throw error when wallet balance insufficient', async () => {
        mockPrisma.savingsGoal.findUnique.mockResolvedValue(mockSavingsGoal);
        mockPrisma.driverWallet.findUnique.mockResolvedValue({
          ...mockWallet,
          availableBalance: 1000,
        });

        await expect(
          financeService.contributeSavings('savings-123', 5000)
        ).rejects.toThrow('Insufficient balance');
      });
    });

    describe('withdrawSavings', () => {
      it('should withdraw savings and credit wallet', async () => {
        mockPrisma.savingsGoal.findUnique.mockResolvedValue(mockSavingsGoal);
        mockPrisma.driverWallet.findUnique.mockResolvedValue(mockWallet);
        mockPrisma.walletTransaction.create.mockResolvedValue({ id: 'tx-123' });
        mockPrisma.driverWallet.update.mockResolvedValue(mockWallet);
        mockPrisma.savingsGoal.update.mockResolvedValue({
          ...mockSavingsGoal,
          currentAmount: 15000,
        });

        const result = await financeService.withdrawSavings('savings-123', 10000);

        expect(result.withdrawn).toBe(10000);
        expect(result.penalty).toBe(0);
        expect(result.credited).toBe(10000);
      });

      it('should withdraw full amount when no amount specified', async () => {
        mockPrisma.savingsGoal.findUnique.mockResolvedValue(mockSavingsGoal);
        mockPrisma.driverWallet.findUnique.mockResolvedValue(mockWallet);
        mockPrisma.walletTransaction.create.mockResolvedValue({ id: 'tx-123' });
        mockPrisma.driverWallet.update.mockResolvedValue(mockWallet);
        mockPrisma.savingsGoal.update.mockResolvedValue({
          ...mockSavingsGoal,
          currentAmount: 0,
          status: SavingsStatus.WITHDRAWN,
        });

        const result = await financeService.withdrawSavings('savings-123');

        expect(result.withdrawn).toBe(mockSavingsGoal.currentAmount);
        expect(result.goal.status).toBe(SavingsStatus.WITHDRAWN);
      });

      it('should throw error when savings are locked', async () => {
        const lockedGoal = {
          ...mockSavingsGoal,
          lockedUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days from now
        };

        mockPrisma.savingsGoal.findUnique.mockResolvedValue(lockedGoal);

        await expect(
          financeService.withdrawSavings('savings-123')
        ).rejects.toThrow(/locked until/);
      });

      it('should apply early withdrawal penalty', async () => {
        const goalWithPenalty = {
          ...mockSavingsGoal,
          earlyWithdrawalPenalty: 5,
          targetDate: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000), // 60 days from now
        };

        mockPrisma.savingsGoal.findUnique.mockResolvedValue(goalWithPenalty);
        mockPrisma.driverWallet.findUnique.mockResolvedValue(mockWallet);
        mockPrisma.walletTransaction.create.mockResolvedValue({ id: 'tx-123' });
        mockPrisma.driverWallet.update.mockResolvedValue(mockWallet);
        mockPrisma.savingsGoal.update.mockResolvedValue({
          ...goalWithPenalty,
          currentAmount: 0,
        });

        const result = await financeService.withdrawSavings('savings-123', 10000);

        expect(result.penalty).toBe(500); // 5% of 10000
        expect(result.credited).toBe(9500);
      });
    });
  });

  describe('Analytics & Reporting', () => {
    describe('getEarningsDashboard', () => {
      it('should return comprehensive earnings dashboard', async () => {
        mockPrisma.driverWallet.findUnique.mockResolvedValue(mockWallet);
        mockPrisma.walletTransaction.aggregate
          .mockResolvedValueOnce({ _sum: { netAmount: 5000 }, _count: 3 }) // today
          .mockResolvedValueOnce({ _sum: { netAmount: 25000 }, _count: 15 }); // this week
        mockPrisma.driverLoan.findFirst.mockResolvedValue(null);
        mockPrisma.savingsGoal.findMany.mockResolvedValue([mockSavingsGoal]);

        const result = await financeService.getEarningsDashboard('driver-123');

        expect(result.wallet).toBeDefined();
        expect(result.wallet.available).toBe(50000);
        expect(result.today.earnings).toBe(5000);
        expect(result.today.rides).toBe(3);
        expect(result.thisWeek.earnings).toBe(25000);
        expect(result.savings.totalSaved).toBe(25000);
        expect(result.savings.goals).toHaveLength(1);
      });

      it('should include active loan info when present', async () => {
        const activeLoan = {
          ...mockLoan,
          status: LoanStatus.ACTIVE,
          nextPaymentDate: new Date(),
        };

        mockPrisma.driverWallet.findUnique.mockResolvedValue(mockWallet);
        mockPrisma.walletTransaction.aggregate
          .mockResolvedValueOnce({ _sum: { netAmount: 5000 }, _count: 3 })
          .mockResolvedValueOnce({ _sum: { netAmount: 25000 }, _count: 15 });
        mockPrisma.driverLoan.findFirst.mockResolvedValue(activeLoan);
        mockPrisma.savingsGoal.findMany.mockResolvedValue([]);

        const result = await financeService.getEarningsDashboard('driver-123');

        expect(result.loan).toBeDefined();
        expect(result.loan.type).toBe('FUEL_ADVANCE');
        expect(result.loan.remainingBalance).toBe(activeLoan.remainingBalance);
      });
    });

    describe('getTransactionHistory', () => {
      it('should return paginated transaction history', async () => {
        const transactions = [
          { id: 'tx-1', type: TransactionType.CREDIT_RIDE_EARNING, amount: 880 },
          { id: 'tx-2', type: TransactionType.CREDIT_TIP, amount: 200 },
        ];

        mockPrisma.driverWallet.findUnique.mockResolvedValue(mockWallet);
        mockPrisma.walletTransaction.findMany.mockResolvedValue(transactions);
        mockPrisma.walletTransaction.count.mockResolvedValue(50);

        const result = await financeService.getTransactionHistory('driver-123', {
          limit: 10,
          offset: 0,
        });

        expect(result.transactions).toHaveLength(2);
        expect(result.total).toBe(50);
      });

      it('should filter by transaction type', async () => {
        mockPrisma.driverWallet.findUnique.mockResolvedValue(mockWallet);
        mockPrisma.walletTransaction.findMany.mockResolvedValue([]);
        mockPrisma.walletTransaction.count.mockResolvedValue(0);

        await financeService.getTransactionHistory('driver-123', {
          type: TransactionType.CREDIT_TIP,
        });

        expect(mockPrisma.walletTransaction.findMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: expect.objectContaining({
              type: TransactionType.CREDIT_TIP,
            }),
          })
        );
      });

      it('should filter by date range', async () => {
        const startDate = new Date('2024-01-01');
        const endDate = new Date('2024-01-31');

        mockPrisma.driverWallet.findUnique.mockResolvedValue(mockWallet);
        mockPrisma.walletTransaction.findMany.mockResolvedValue([]);
        mockPrisma.walletTransaction.count.mockResolvedValue(0);

        await financeService.getTransactionHistory('driver-123', {
          startDate,
          endDate,
        });

        expect(mockPrisma.walletTransaction.findMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: expect.objectContaining({
              createdAt: {
                gte: startDate,
                lte: endDate,
              },
            }),
          })
        );
      });
    });
  });
});
