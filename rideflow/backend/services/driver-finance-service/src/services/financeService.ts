import { PrismaClient, TransactionType, TransactionStatus, PayoutMethod, PayoutStatus, LoanStatus, LoanType, PaymentStatus, SavingsStatus, PeriodType } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import Redis from 'ioredis';
import { logger } from '../config/logger';

const prisma = new PrismaClient();
const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

// Commission rates by driver tier
const COMMISSION_RATES: Record<string, number> = {
  bronze: 0.12,    // 12% commission
  silver: 0.10,    // 10% commission
  gold: 0.09,      // 9% commission
  platinum: 0.08,  // 8% commission
};

export class FinanceService {
  // ============================================
  // WALLET OPERATIONS
  // ============================================

  async getOrCreateWallet(driverId: string): Promise<any> {
    let wallet = await prisma.driverWallet.findUnique({
      where: { driverId },
    });

    if (!wallet) {
      wallet = await prisma.driverWallet.create({
        data: { driverId },
      });
    }

    return wallet;
  }

  async getWalletBalance(driverId: string): Promise<{
    available: number;
    pending: number;
    instantPayEligible: number;
    total: number;
  }> {
    const wallet = await this.getOrCreateWallet(driverId);

    return {
      available: wallet.availableBalance,
      pending: wallet.pendingBalance,
      instantPayEligible: wallet.instantPayBalance,
      total: wallet.availableBalance + wallet.pendingBalance,
    };
  }

  async creditRideEarning(
    driverId: string,
    rideId: string,
    amount: number,
    tip: number = 0,
    driverTier: string = 'bronze'
  ): Promise<any> {
    const wallet = await this.getOrCreateWallet(driverId);

    // Calculate commission
    const commissionRate = COMMISSION_RATES[driverTier] || 0.12;
    const commission = Math.round(amount * commissionRate);
    const netEarning = amount - commission;

    // Create transaction for ride earning
    const transaction = await prisma.walletTransaction.create({
      data: {
        walletId: wallet.id,
        type: TransactionType.CREDIT_RIDE_EARNING,
        amount: netEarning,
        fee: commission,
        netAmount: netEarning,
        referenceType: 'ride',
        referenceId: rideId,
        status: TransactionStatus.COMPLETED,
        balanceAfter: wallet.availableBalance + netEarning,
        description: `Earnings from ride ${rideId.slice(0, 8)}`,
      },
    });

    // Update wallet
    await prisma.driverWallet.update({
      where: { id: wallet.id },
      data: {
        availableBalance: { increment: netEarning },
        instantPayBalance: { increment: netEarning },
        totalEarnings: { increment: netEarning },
      },
    });

    // Credit tip separately if present
    if (tip > 0) {
      await this.creditTip(driverId, rideId, tip);
    }

    // Process auto-savings if configured
    await this.processAutoSavings(driverId, netEarning, 'ride');

    // Update earnings analytics
    await this.updateEarningsRecord(driverId, netEarning, 0, commission);

    return transaction;
  }

  async creditTip(driverId: string, rideId: string, amount: number): Promise<any> {
    const wallet = await this.getOrCreateWallet(driverId);

    const transaction = await prisma.walletTransaction.create({
      data: {
        walletId: wallet.id,
        type: TransactionType.CREDIT_TIP,
        amount,
        fee: 0,
        netAmount: amount,
        referenceType: 'ride',
        referenceId: rideId,
        status: TransactionStatus.COMPLETED,
        balanceAfter: wallet.availableBalance + amount,
        description: `Tip from ride ${rideId.slice(0, 8)}`,
      },
    });

    await prisma.driverWallet.update({
      where: { id: wallet.id },
      data: {
        availableBalance: { increment: amount },
        instantPayBalance: { increment: amount },
        totalEarnings: { increment: amount },
      },
    });

    return transaction;
  }

  async creditBonus(
    driverId: string,
    amount: number,
    bonusType: string,
    description: string
  ): Promise<any> {
    const wallet = await this.getOrCreateWallet(driverId);

    const transaction = await prisma.walletTransaction.create({
      data: {
        walletId: wallet.id,
        type: TransactionType.CREDIT_BONUS,
        amount,
        fee: 0,
        netAmount: amount,
        referenceType: 'bonus',
        referenceId: bonusType,
        status: TransactionStatus.COMPLETED,
        balanceAfter: wallet.availableBalance + amount,
        description,
      },
    });

    await prisma.driverWallet.update({
      where: { id: wallet.id },
      data: {
        availableBalance: { increment: amount },
        instantPayBalance: { increment: amount },
        totalEarnings: { increment: amount },
      },
    });

    return transaction;
  }

  // ============================================
  // INSTANT PAY / PAYOUT OPERATIONS
  // ============================================

  async requestInstantPay(
    driverId: string,
    amount: number,
    payoutMethod: PayoutMethod,
    payoutDetails: {
      bankCode?: string;
      accountNumber?: string;
      accountName?: string;
      mobileNumber?: string;
      mobileProvider?: string;
    }
  ): Promise<any> {
    const wallet = await this.getOrCreateWallet(driverId);

    // Validate instant pay availability
    if (!wallet.instantPayEnabled) {
      throw new Error('Instant pay is not enabled for this account');
    }

    if (amount > wallet.instantPayBalance) {
      throw new Error('Insufficient instant pay balance');
    }

    // Check daily limit
    const todayPayouts = await this.getTodayInstantPayTotal(driverId);
    if (todayPayouts + amount > wallet.dailyInstantPayLimit) {
      throw new Error(`Daily instant pay limit of ₦${wallet.dailyInstantPayLimit.toLocaleString()} exceeded`);
    }

    // Calculate fee
    const fee = Math.round(amount * (wallet.instantPayFeePercent / 100));
    const netAmount = amount - fee;

    // Create payout record
    const payout = await prisma.payout.create({
      data: {
        walletId: wallet.id,
        driverId,
        amount,
        fee,
        netAmount,
        payoutMethod,
        isInstantPay: true,
        bankCode: payoutDetails.bankCode,
        accountNumber: payoutDetails.accountNumber,
        accountName: payoutDetails.accountName,
        mobileNumber: payoutDetails.mobileNumber,
        mobileProvider: payoutDetails.mobileProvider,
        status: PayoutStatus.PROCESSING,
      },
    });

    // Deduct from wallet
    const transaction = await prisma.walletTransaction.create({
      data: {
        walletId: wallet.id,
        type: TransactionType.DEBIT_INSTANT_PAY,
        amount: -amount,
        fee,
        netAmount: -netAmount,
        referenceType: 'payout',
        referenceId: payout.id,
        status: TransactionStatus.PROCESSING,
        balanceAfter: wallet.availableBalance - amount,
        description: `Instant Pay to ${payoutMethod}`,
      },
    });

    await prisma.driverWallet.update({
      where: { id: wallet.id },
      data: {
        availableBalance: { decrement: amount },
        instantPayBalance: { decrement: amount },
      },
    });

    // Process payout (would integrate with payment provider)
    this.processPayoutAsync(payout.id);

    return { payout, transaction };
  }

  async requestPayout(
    driverId: string,
    amount: number,
    payoutMethod: PayoutMethod,
    payoutDetails: {
      bankCode?: string;
      accountNumber?: string;
      accountName?: string;
      mobileNumber?: string;
      mobileProvider?: string;
    }
  ): Promise<any> {
    const wallet = await this.getOrCreateWallet(driverId);

    if (amount > wallet.availableBalance) {
      throw new Error('Insufficient balance');
    }

    const payout = await prisma.payout.create({
      data: {
        walletId: wallet.id,
        driverId,
        amount,
        fee: 0,
        netAmount: amount,
        payoutMethod,
        isInstantPay: false,
        bankCode: payoutDetails.bankCode,
        accountNumber: payoutDetails.accountNumber,
        accountName: payoutDetails.accountName,
        mobileNumber: payoutDetails.mobileNumber,
        mobileProvider: payoutDetails.mobileProvider,
        status: PayoutStatus.PENDING,
      },
    });

    await prisma.walletTransaction.create({
      data: {
        walletId: wallet.id,
        type: TransactionType.DEBIT_PAYOUT,
        amount: -amount,
        fee: 0,
        netAmount: -amount,
        referenceType: 'payout',
        referenceId: payout.id,
        status: TransactionStatus.PENDING,
        balanceAfter: wallet.availableBalance - amount,
        description: `Payout request`,
      },
    });

    await prisma.driverWallet.update({
      where: { id: wallet.id },
      data: {
        availableBalance: { decrement: amount },
      },
    });

    return payout;
  }

  private async getTodayInstantPayTotal(driverId: string): Promise<number> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const result = await prisma.payout.aggregate({
      where: {
        driverId,
        isInstantPay: true,
        createdAt: { gte: today },
        status: { in: [PayoutStatus.PROCESSING, PayoutStatus.COMPLETED] },
      },
      _sum: { amount: true },
    });

    return result._sum.amount || 0;
  }

  private async processPayoutAsync(payoutId: string): Promise<void> {
    // Simulate async payout processing
    setTimeout(async () => {
      try {
        await prisma.payout.update({
          where: { id: payoutId },
          data: {
            status: PayoutStatus.COMPLETED,
            processedAt: new Date(),
          },
        });

        const payout = await prisma.payout.findUnique({
          where: { id: payoutId },
        });

        if (payout) {
          await prisma.walletTransaction.updateMany({
            where: { referenceId: payoutId },
            data: { status: TransactionStatus.COMPLETED },
          });
        }
      } catch (error) {
        logger.error({ error }, 'Payout processing error');
      }
    }, 2000);
  }

  // ============================================
  // LOAN OPERATIONS
  // ============================================

  async applyForLoan(
    driverId: string,
    loanType: LoanType,
    principalAmount: number,
    termMonths: number
  ): Promise<any> {
    // Check eligibility
    const eligibility = await this.checkLoanEligibility(driverId, principalAmount);
    if (!eligibility.eligible) {
      throw new Error(eligibility.reason || 'Not eligible for loan');
    }

    // Calculate interest and monthly payment
    const interestRate = this.getLoanInterestRate(loanType);
    const monthlyRate = interestRate / 12 / 100;
    const monthlyPayment = this.calculateMonthlyPayment(principalAmount, monthlyRate, termMonths);

    const loan = await prisma.driverLoan.create({
      data: {
        driverId,
        loanType,
        principalAmount,
        interestRate,
        termMonths,
        monthlyPayment,
        status: LoanStatus.PENDING,
        remainingBalance: principalAmount + (principalAmount * interestRate * termMonths / 12 / 100),
        creditScore: eligibility.creditScore,
        riskLevel: eligibility.riskLevel,
      },
    });

    // Emit loan application event for review
    await redis.publish('loan_applications', JSON.stringify({
      event: 'loan_applied',
      data: loan,
    }));

    return loan;
  }

  async checkLoanEligibility(driverId: string, requestedAmount: number): Promise<{
    eligible: boolean;
    reason?: string;
    maxAmount?: number;
    creditScore?: number;
    riskLevel?: 'LOW' | 'MEDIUM' | 'HIGH';
  }> {
    const wallet = await this.getOrCreateWallet(driverId);

    // Check if driver has active loans
    const activeLoan = await prisma.driverLoan.findFirst({
      where: {
        driverId,
        status: { in: [LoanStatus.ACTIVE, LoanStatus.DISBURSED] },
      },
    });

    if (activeLoan) {
      return {
        eligible: false,
        reason: 'You have an active loan. Please complete repayment first.',
      };
    }

    // Calculate credit score based on history
    const creditScore = await this.calculateCreditScore(driverId);

    // Determine max loan amount based on earnings
    const avgMonthlyEarnings = await this.getAverageMonthlyEarnings(driverId);
    const maxAmount = avgMonthlyEarnings * 3; // Max 3x monthly earnings

    if (requestedAmount > maxAmount) {
      return {
        eligible: false,
        reason: `Maximum loan amount is ₦${maxAmount.toLocaleString()} based on your earnings history`,
        maxAmount,
        creditScore,
      };
    }

    // Determine risk level
    let riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' = 'MEDIUM';
    if (creditScore >= 700) riskLevel = 'LOW';
    else if (creditScore < 500) riskLevel = 'HIGH';

    return {
      eligible: creditScore >= 400,
      maxAmount,
      creditScore,
      riskLevel,
      reason: creditScore < 400 ? 'Credit score too low' : undefined,
    };
  }

  async approveLoan(loanId: string): Promise<any> {
    const loan = await prisma.driverLoan.update({
      where: { id: loanId },
      data: {
        status: LoanStatus.APPROVED,
        approvedAt: new Date(),
      },
    });

    return loan;
  }

  async disburseLoan(loanId: string): Promise<any> {
    const loan = await prisma.driverLoan.findUnique({
      where: { id: loanId },
    });

    if (!loan || loan.status !== LoanStatus.APPROVED) {
      throw new Error('Loan not approved for disbursement');
    }

    // Credit loan amount to driver wallet
    const wallet = await this.getOrCreateWallet(loan.driverId);

    await prisma.walletTransaction.create({
      data: {
        walletId: wallet.id,
        type: TransactionType.CREDIT_LOAN_DISBURSEMENT,
        amount: loan.principalAmount,
        fee: 0,
        netAmount: loan.principalAmount,
        referenceType: 'loan',
        referenceId: loanId,
        status: TransactionStatus.COMPLETED,
        balanceAfter: wallet.availableBalance + loan.principalAmount,
        description: `Loan disbursement - ${loan.loanType}`,
      },
    });

    await prisma.driverWallet.update({
      where: { id: wallet.id },
      data: {
        availableBalance: { increment: loan.principalAmount },
      },
    });

    // Create repayment schedule
    const nextPaymentDate = new Date();
    nextPaymentDate.setMonth(nextPaymentDate.getMonth() + 1);

    const updatedLoan = await prisma.driverLoan.update({
      where: { id: loanId },
      data: {
        status: LoanStatus.DISBURSED,
        disbursedAt: new Date(),
        nextPaymentDate,
      },
    });

    // Create scheduled repayments
    await this.createRepaymentSchedule(loan);

    return updatedLoan;
  }

  async processLoanRepayment(
    loanId: string,
    amount: number,
    paymentMethod: string = 'wallet_deduction'
  ): Promise<any> {
    const loan = await prisma.driverLoan.findUnique({
      where: { id: loanId },
    });

    if (!loan) throw new Error('Loan not found');

    // Calculate principal and interest portions
    const interestPortion = (loan.remainingBalance * (loan.interestRate / 100 / 12));
    const principalPortion = Math.min(amount - interestPortion, loan.remainingBalance);

    // Create repayment record
    const repayment = await prisma.loanRepayment.create({
      data: {
        loanId,
        amount,
        principal: principalPortion,
        interest: interestPortion,
        paymentMethod,
        status: PaymentStatus.COMPLETED,
        dueDate: loan.nextPaymentDate || new Date(),
        paidAt: new Date(),
      },
    });

    // If wallet deduction, debit wallet
    if (paymentMethod === 'wallet_deduction') {
      const wallet = await this.getOrCreateWallet(loan.driverId);

      if (wallet.availableBalance < amount) {
        throw new Error('Insufficient wallet balance for loan repayment');
      }

      await prisma.walletTransaction.create({
        data: {
          walletId: wallet.id,
          type: TransactionType.DEBIT_LOAN_REPAYMENT,
          amount: -amount,
          fee: 0,
          netAmount: -amount,
          referenceType: 'loan',
          referenceId: loanId,
          status: TransactionStatus.COMPLETED,
          balanceAfter: wallet.availableBalance - amount,
          description: 'Loan repayment',
        },
      });

      await prisma.driverWallet.update({
        where: { id: wallet.id },
        data: {
          availableBalance: { decrement: amount },
        },
      });
    }

    // Update loan balance
    const newRemainingBalance = loan.remainingBalance - principalPortion;
    const nextPaymentDate = new Date(loan.nextPaymentDate || new Date());
    nextPaymentDate.setMonth(nextPaymentDate.getMonth() + 1);

    await prisma.driverLoan.update({
      where: { id: loanId },
      data: {
        totalRepaid: { increment: amount },
        remainingBalance: Math.max(0, newRemainingBalance),
        nextPaymentDate,
        status: newRemainingBalance <= 0 ? LoanStatus.COMPLETED : LoanStatus.ACTIVE,
      },
    });

    return repayment;
  }

  private getLoanInterestRate(loanType: LoanType): number {
    const rates: Record<LoanType, number> = {
      FUEL_ADVANCE: 5,
      VEHICLE_REPAIR: 12,
      VEHICLE_PURCHASE: 15,
      EMERGENCY: 10,
      SCHOOL_FEES: 8,
      MEDICAL: 6,
    };
    return rates[loanType] || 12;
  }

  private calculateMonthlyPayment(principal: number, monthlyRate: number, months: number): number {
    if (monthlyRate === 0) return principal / months;
    return Math.round(
      principal * (monthlyRate * Math.pow(1 + monthlyRate, months)) /
      (Math.pow(1 + monthlyRate, months) - 1)
    );
  }

  private async createRepaymentSchedule(loan: any): Promise<void> {
    const schedules: any[] = [];
    let date = new Date();

    for (let i = 0; i < loan.termMonths; i++) {
      date.setMonth(date.getMonth() + 1);
      schedules.push({
        loanId: loan.id,
        amount: loan.monthlyPayment,
        principal: loan.principalAmount / loan.termMonths,
        interest: loan.monthlyPayment - (loan.principalAmount / loan.termMonths),
        paymentMethod: 'scheduled',
        status: PaymentStatus.PENDING,
        dueDate: new Date(date),
      });
    }

    await prisma.loanRepayment.createMany({ data: schedules });
  }

  private async calculateCreditScore(driverId: string): Promise<number> {
    let score = 600; // Base score

    // Check payment history
    const completedLoans = await prisma.driverLoan.count({
      where: { driverId, status: LoanStatus.COMPLETED },
    });
    score += completedLoans * 20; // +20 for each completed loan

    const missedPayments = await prisma.driverLoan.aggregate({
      where: { driverId },
      _sum: { missedPayments: true },
    });
    score -= (missedPayments._sum.missedPayments || 0) * 30;

    // Check earnings consistency
    const wallet = await this.getOrCreateWallet(driverId);
    if (wallet.totalEarnings > 100000) score += 50;
    if (wallet.totalEarnings > 500000) score += 50;

    return Math.max(300, Math.min(850, score));
  }

  private async getAverageMonthlyEarnings(driverId: string): Promise<number> {
    const threeMonthsAgo = new Date();
    threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);

    const records = await prisma.earningsRecord.findMany({
      where: {
        driverId,
        periodType: PeriodType.MONTHLY,
        periodStart: { gte: threeMonthsAgo },
      },
    });

    if (records.length === 0) return 50000; // Default minimum

    const total = records.reduce((sum, r) => sum + r.netEarnings, 0);
    return total / records.length;
  }

  // ============================================
  // PAYOUT HISTORY
  // ============================================

  async getPayoutHistory(
    driverId: string,
    options: {
      page?: number;
      limit?: number;
      status?: string;
    } = {}
  ): Promise<{ payouts: any[]; total: number; summary: any }> {
    const page = options.page || 1;
    const limit = options.limit || 20;
    const offset = (page - 1) * limit;

    const where: any = { driverId };
    if (options.status) {
      where.status = options.status;
    }

    const [payouts, total] = await Promise.all([
      prisma.payout.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      prisma.payout.count({ where }),
    ]);

    // Calculate summary
    const summaryData = await prisma.payout.aggregate({
      where: { driverId },
      _sum: { amount: true, fee: true, netAmount: true },
      _count: true,
    });

    return {
      payouts,
      total,
      summary: {
        totalPayouts: summaryData._count,
        totalAmount: summaryData._sum.amount || 0,
        totalFees: summaryData._sum.fee || 0,
        totalNetAmount: summaryData._sum.netAmount || 0,
      },
    };
  }

  // ============================================
  // SAVINGS OPERATIONS
  // ============================================

  async createSavingsGoal(
    driverId: string,
    name: string,
    targetAmount: number,
    options: {
      category?: string;
      targetDate?: Date;
      autoSaveEnabled?: boolean;
      autoSavePercent?: number;
      autoSaveAmount?: number;
      autoSaveFrequency?: 'PER_RIDE' | 'DAILY' | 'WEEKLY';
      lockedUntil?: Date;
      earlyWithdrawalPenalty?: number;
    } = {}
  ): Promise<any> {
    const goal = await prisma.savingsGoal.create({
      data: {
        driverId,
        name,
        targetAmount,
        category: (options.category as any) || 'GENERAL',
        targetDate: options.targetDate,
        autoSaveEnabled: options.autoSaveEnabled || false,
        autoSavePercent: options.autoSavePercent,
        autoSaveAmount: options.autoSaveAmount,
        autoSaveFrequency: options.autoSaveFrequency as any,
        lockedUntil: options.lockedUntil,
        earlyWithdrawalPenalty: options.earlyWithdrawalPenalty || 0,
      },
    });

    return goal;
  }

  async contributeSavings(goalId: string, amount: number, type: 'MANUAL' | 'AUTO_RIDE' | 'AUTO_DAILY' = 'MANUAL'): Promise<any> {
    const goal = await prisma.savingsGoal.findUnique({
      where: { id: goalId },
    });

    if (!goal || goal.status !== SavingsStatus.ACTIVE) {
      throw new Error('Savings goal not found or not active');
    }

    // Debit from wallet
    const wallet = await this.getOrCreateWallet(goal.driverId);

    if (wallet.availableBalance < amount) {
      throw new Error('Insufficient balance');
    }

    await prisma.walletTransaction.create({
      data: {
        walletId: wallet.id,
        type: TransactionType.DEBIT_SAVINGS,
        amount: -amount,
        fee: 0,
        netAmount: -amount,
        referenceType: 'savings',
        referenceId: goalId,
        status: TransactionStatus.COMPLETED,
        balanceAfter: wallet.availableBalance - amount,
        description: `Savings: ${goal.name}`,
      },
    });

    await prisma.driverWallet.update({
      where: { id: wallet.id },
      data: {
        availableBalance: { decrement: amount },
      },
    });

    // Create contribution record
    const contribution = await prisma.savingsContribution.create({
      data: {
        goalId,
        amount,
        type: type as any,
        sourceType: 'wallet',
        status: PaymentStatus.COMPLETED,
      },
    });

    // Update goal
    const newAmount = goal.currentAmount + amount;
    const updatedGoal = await prisma.savingsGoal.update({
      where: { id: goalId },
      data: {
        currentAmount: newAmount,
        status: newAmount >= goal.targetAmount ? SavingsStatus.COMPLETED : SavingsStatus.ACTIVE,
        completedAt: newAmount >= goal.targetAmount ? new Date() : null,
      },
    });

    return { contribution, goal: updatedGoal };
  }

  async withdrawSavings(goalId: string, amount?: number): Promise<any> {
    const goal = await prisma.savingsGoal.findUnique({
      where: { id: goalId },
    });

    if (!goal) throw new Error('Savings goal not found');

    const withdrawAmount = amount || goal.currentAmount;

    if (withdrawAmount > goal.currentAmount) {
      throw new Error('Insufficient savings balance');
    }

    // Check if locked
    if (goal.lockedUntil && new Date() < goal.lockedUntil) {
      throw new Error(`Savings locked until ${goal.lockedUntil.toDateString()}`);
    }

    // Calculate penalty if early withdrawal
    let penalty = 0;
    if (goal.earlyWithdrawalPenalty > 0 && goal.targetDate && new Date() < goal.targetDate) {
      penalty = Math.round(withdrawAmount * (goal.earlyWithdrawalPenalty / 100));
    }

    const netWithdrawal = withdrawAmount - penalty;

    // Credit wallet
    const wallet = await this.getOrCreateWallet(goal.driverId);

    await prisma.walletTransaction.create({
      data: {
        walletId: wallet.id,
        type: TransactionType.CREDIT_REFUND,
        amount: netWithdrawal,
        fee: penalty,
        netAmount: netWithdrawal,
        referenceType: 'savings',
        referenceId: goalId,
        status: TransactionStatus.COMPLETED,
        balanceAfter: wallet.availableBalance + netWithdrawal,
        description: `Savings withdrawal: ${goal.name}`,
      },
    });

    await prisma.driverWallet.update({
      where: { id: wallet.id },
      data: {
        availableBalance: { increment: netWithdrawal },
      },
    });

    // Update goal
    const newAmount = goal.currentAmount - withdrawAmount;
    const updatedGoal = await prisma.savingsGoal.update({
      where: { id: goalId },
      data: {
        currentAmount: newAmount,
        status: newAmount === 0 ? SavingsStatus.WITHDRAWN : SavingsStatus.ACTIVE,
      },
    });

    return {
      goal: updatedGoal,
      withdrawn: withdrawAmount,
      penalty,
      credited: netWithdrawal,
    };
  }

  private async processAutoSavings(driverId: string, earning: number, source: string): Promise<void> {
    const activeGoals = await prisma.savingsGoal.findMany({
      where: {
        driverId,
        status: SavingsStatus.ACTIVE,
        autoSaveEnabled: true,
        autoSaveFrequency: 'PER_RIDE',
      },
    });

    for (const goal of activeGoals) {
      let saveAmount = 0;

      if (goal.autoSavePercent) {
        saveAmount = Math.round(earning * (goal.autoSavePercent / 100));
      } else if (goal.autoSaveAmount) {
        saveAmount = goal.autoSaveAmount;
      }

      if (saveAmount > 0 && goal.currentAmount + saveAmount <= goal.targetAmount) {
        try {
          await this.contributeSavings(goal.id, saveAmount, 'AUTO_RIDE');
        } catch (error) {
          // Insufficient balance - skip
        }
      }
    }
  }

  // ============================================
  // ANALYTICS & REPORTING
  // ============================================

  async getEarningsDashboard(driverId: string): Promise<any> {
    const wallet = await this.getOrCreateWallet(driverId);

    // Today's earnings
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const todayEarnings = await prisma.walletTransaction.aggregate({
      where: {
        walletId: wallet.id,
        type: { in: [TransactionType.CREDIT_RIDE_EARNING, TransactionType.CREDIT_TIP, TransactionType.CREDIT_BONUS] },
        createdAt: { gte: todayStart },
        status: TransactionStatus.COMPLETED,
      },
      _sum: { netAmount: true },
      _count: true,
    });

    // This week's earnings
    const weekStart = new Date();
    weekStart.setDate(weekStart.getDate() - weekStart.getDay());
    weekStart.setHours(0, 0, 0, 0);

    const weekEarnings = await prisma.walletTransaction.aggregate({
      where: {
        walletId: wallet.id,
        type: { in: [TransactionType.CREDIT_RIDE_EARNING, TransactionType.CREDIT_TIP, TransactionType.CREDIT_BONUS] },
        createdAt: { gte: weekStart },
        status: TransactionStatus.COMPLETED,
      },
      _sum: { netAmount: true },
      _count: true,
    });

    // Active loans
    const activeLoan = await prisma.driverLoan.findFirst({
      where: { driverId, status: { in: [LoanStatus.ACTIVE, LoanStatus.DISBURSED] } },
    });

    // Savings goals
    const savingsGoals = await prisma.savingsGoal.findMany({
      where: { driverId, status: SavingsStatus.ACTIVE },
    });

    const totalSavings = savingsGoals.reduce((sum, g) => sum + g.currentAmount, 0);

    return {
      wallet: {
        available: wallet.availableBalance,
        pending: wallet.pendingBalance,
        instantPayEligible: wallet.instantPayBalance,
        totalEarnings: wallet.totalEarnings,
      },
      today: {
        earnings: todayEarnings._sum.netAmount || 0,
        rides: todayEarnings._count,
      },
      thisWeek: {
        earnings: weekEarnings._sum.netAmount || 0,
        rides: weekEarnings._count,
      },
      loan: activeLoan ? {
        id: activeLoan.id,
        type: activeLoan.loanType,
        remainingBalance: activeLoan.remainingBalance,
        nextPayment: activeLoan.nextPaymentDate,
        monthlyPayment: activeLoan.monthlyPayment,
      } : null,
      savings: {
        totalSaved: totalSavings,
        activeGoals: savingsGoals.length,
        goals: savingsGoals.map(g => ({
          id: g.id,
          name: g.name,
          current: g.currentAmount,
          target: g.targetAmount,
          progress: Math.round((g.currentAmount / g.targetAmount) * 100),
        })),
      },
    };
  }

  async getTransactionHistory(
    driverId: string,
    options: {
      limit?: number;
      offset?: number;
      type?: TransactionType;
      startDate?: Date;
      endDate?: Date;
    } = {}
  ): Promise<any> {
    const wallet = await this.getOrCreateWallet(driverId);

    const where: any = { walletId: wallet.id };

    if (options.type) where.type = options.type;
    if (options.startDate || options.endDate) {
      where.createdAt = {};
      if (options.startDate) where.createdAt.gte = options.startDate;
      if (options.endDate) where.createdAt.lte = options.endDate;
    }

    const [transactions, total] = await Promise.all([
      prisma.walletTransaction.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: options.limit || 50,
        skip: options.offset || 0,
      }),
      prisma.walletTransaction.count({ where }),
    ]);

    return { transactions, total };
  }

  private async updateEarningsRecord(
    driverId: string,
    rideEarning: number,
    tipEarning: number,
    commission: number
  ): Promise<void> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    await prisma.earningsRecord.upsert({
      where: {
        driverId_periodType_periodStart: {
          driverId,
          periodType: PeriodType.DAILY,
          periodStart: today,
        },
      },
      update: {
        rideEarnings: { increment: rideEarning },
        tipEarnings: { increment: tipEarning },
        commissionFees: { increment: commission },
        totalGross: { increment: rideEarning + commission },
        totalDeductions: { increment: commission },
        netEarnings: { increment: rideEarning },
        totalRides: { increment: 1 },
      },
      create: {
        driverId,
        periodType: PeriodType.DAILY,
        periodStart: today,
        periodEnd: tomorrow,
        rideEarnings: rideEarning,
        tipEarnings: tipEarning,
        commissionFees: commission,
        totalGross: rideEarning + commission,
        totalDeductions: commission,
        netEarnings: rideEarning,
        totalRides: 1,
      },
    });
  }

  // ============================================
  // EARNINGS SUMMARY & HISTORY
  // ============================================

  async getEarningsSummary(
    driverId: string,
    period: string = 'week'
  ): Promise<{
    totalEarnings: number;
    rideEarnings: number;
    tips: number;
    bonuses: number;
    rideCount: number;
    averagePerRide: number;
  }> {
    const wallet = await this.getOrCreateWallet(driverId);

    // Calculate date range based on period
    const now = new Date();
    let startDate: Date;

    switch (period) {
      case 'day':
        startDate = new Date(now);
        startDate.setHours(0, 0, 0, 0);
        break;
      case 'week':
        startDate = new Date(now);
        startDate.setDate(startDate.getDate() - startDate.getDay());
        startDate.setHours(0, 0, 0, 0);
        break;
      case 'month':
        startDate = new Date(now.getFullYear(), now.getMonth(), 1);
        break;
      case 'year':
        startDate = new Date(now.getFullYear(), 0, 1);
        break;
      default:
        startDate = new Date(now);
        startDate.setDate(startDate.getDate() - 7);
    }

    // Get ride earnings
    const rideEarnings = await prisma.walletTransaction.aggregate({
      where: {
        walletId: wallet.id,
        type: TransactionType.CREDIT_RIDE_EARNING,
        createdAt: { gte: startDate },
        status: TransactionStatus.COMPLETED,
      },
      _sum: { netAmount: true },
      _count: true,
    });

    // Get tips
    const tips = await prisma.walletTransaction.aggregate({
      where: {
        walletId: wallet.id,
        type: TransactionType.CREDIT_TIP,
        createdAt: { gte: startDate },
        status: TransactionStatus.COMPLETED,
      },
      _sum: { netAmount: true },
    });

    // Get bonuses
    const bonuses = await prisma.walletTransaction.aggregate({
      where: {
        walletId: wallet.id,
        type: TransactionType.CREDIT_BONUS,
        createdAt: { gte: startDate },
        status: TransactionStatus.COMPLETED,
      },
      _sum: { netAmount: true },
    });

    const rideEarningsTotal = rideEarnings._sum.netAmount || 0;
    const tipsTotal = tips._sum.netAmount || 0;
    const bonusesTotal = bonuses._sum.netAmount || 0;
    const rideCount = rideEarnings._count;
    const totalEarnings = rideEarningsTotal + tipsTotal + bonusesTotal;
    const averagePerRide = rideCount > 0 ? Math.round(rideEarningsTotal / rideCount) : 0;

    return {
      totalEarnings,
      rideEarnings: rideEarningsTotal,
      tips: tipsTotal,
      bonuses: bonusesTotal,
      rideCount,
      averagePerRide,
    };
  }

  async getEarningsHistory(
    driverId: string,
    options: {
      page?: number;
      limit?: number;
      startDate?: Date;
      endDate?: Date;
      type?: string;
    } = {}
  ): Promise<{ earnings: any[]; total: number }> {
    const wallet = await this.getOrCreateWallet(driverId);
    const page = options.page || 1;
    const limit = options.limit || 20;
    const offset = (page - 1) * limit;

    const where: any = {
      walletId: wallet.id,
      type: {
        in: [
          TransactionType.CREDIT_RIDE_EARNING,
          TransactionType.CREDIT_TIP,
          TransactionType.CREDIT_BONUS,
        ],
      },
    };

    if (options.type) {
      const typeMap: Record<string, TransactionType> = {
        ride: TransactionType.CREDIT_RIDE_EARNING,
        tip: TransactionType.CREDIT_TIP,
        bonus: TransactionType.CREDIT_BONUS,
      };
      if (typeMap[options.type]) {
        where.type = typeMap[options.type];
      }
    }

    if (options.startDate || options.endDate) {
      where.createdAt = {};
      if (options.startDate) where.createdAt.gte = options.startDate;
      if (options.endDate) where.createdAt.lte = options.endDate;
    }

    const [earnings, total] = await Promise.all([
      prisma.walletTransaction.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      prisma.walletTransaction.count({ where }),
    ]);

    return { earnings, total };
  }

  // ============================================
  // TAX DOCUMENTS
  // ============================================

  async getTaxDocuments(
    driverId: string,
    options: {
      year?: number;
      type?: string;
    } = {}
  ): Promise<{ documents: any[]; summary: any }> {
    const year = options.year || new Date().getFullYear();
    const startOfYear = new Date(year, 0, 1);
    const endOfYear = new Date(year, 11, 31, 23, 59, 59);

    const wallet = await this.getOrCreateWallet(driverId);

    // Get yearly earnings summary for tax purposes
    const yearlyEarnings = await prisma.walletTransaction.aggregate({
      where: {
        walletId: wallet.id,
        type: {
          in: [
            TransactionType.CREDIT_RIDE_EARNING,
            TransactionType.CREDIT_TIP,
            TransactionType.CREDIT_BONUS,
          ],
        },
        createdAt: { gte: startOfYear, lte: endOfYear },
        status: TransactionStatus.COMPLETED,
      },
      _sum: { netAmount: true, fee: true },
    });

    // Generate available tax documents based on earnings
    const documents: any[] = [];
    const totalEarnings = yearlyEarnings._sum.netAmount || 0;

    if (totalEarnings > 0) {
      documents.push({
        id: `earnings-summary-${year}`,
        type: 'summary',
        name: `${year} Earnings Summary`,
        year,
        generatedAt: new Date(),
        available: true,
      });

      // Monthly statements
      for (let month = 0; month < 12; month++) {
        const monthStart = new Date(year, month, 1);
        const monthEnd = new Date(year, month + 1, 0);
        if (monthEnd < new Date()) {
          documents.push({
            id: `statement-${year}-${month + 1}`,
            type: 'statement',
            name: `${monthStart.toLocaleString('default', { month: 'long' })} ${year} Statement`,
            year,
            month: month + 1,
            generatedAt: new Date(),
            available: true,
          });
        }
      }
    }

    // Filter by type if specified
    const filteredDocuments = options.type
      ? documents.filter((d) => d.type === options.type)
      : documents;

    return {
      documents: filteredDocuments,
      summary: {
        year,
        totalEarnings: totalEarnings,
        totalDeductions: yearlyEarnings._sum.fee || 0,
        netIncome: totalEarnings,
      },
    };
  }

  async downloadTaxDocument(
    driverId: string,
    documentId: string
  ): Promise<{ buffer: Buffer; filename: string }> {
    // Parse document ID to determine type
    const parts = documentId.split('-');
    const docType = parts[0];
    const year = parseInt(parts[parts.length - 1]) || new Date().getFullYear();

    // Generate a simple text-based document (in production, use a PDF library)
    let content = '';
    let filename = '';

    if (docType === 'earnings') {
      const summary = await this.getEarningsSummary(driverId, 'year');
      content = `
EARNINGS SUMMARY - ${year}
==============================
Driver ID: ${driverId}
Generated: ${new Date().toISOString()}

Total Earnings: ${summary.totalEarnings}
Ride Earnings: ${summary.rideEarnings}
Tips: ${summary.tips}
Bonuses: ${summary.bonuses}
Total Rides: ${summary.rideCount}
Average Per Ride: ${summary.averagePerRide}

This document is for informational purposes only.
Please consult a tax professional for official tax advice.
      `;
      filename = `earnings-summary-${year}.pdf`;
    } else {
      content = `
TAX DOCUMENT - ${documentId}
==============================
Driver ID: ${driverId}
Generated: ${new Date().toISOString()}

Document details would be populated here.
      `;
      filename = `${documentId}.pdf`;
    }

    return {
      buffer: Buffer.from(content, 'utf-8'),
      filename,
    };
  }

  // ============================================
  // FINANCIAL REPORTS
  // ============================================

  async generateFinancialReport(
    driverId: string,
    options: {
      period?: string;
      startDate?: Date;
      endDate?: Date;
    } = {}
  ): Promise<any> {
    const wallet = await this.getOrCreateWallet(driverId);

    // Determine date range
    const now = new Date();
    let startDate = options.startDate;
    let endDate = options.endDate || now;

    if (!startDate) {
      switch (options.period) {
        case 'week':
          startDate = new Date(now);
          startDate.setDate(startDate.getDate() - 7);
          break;
        case 'quarter':
          startDate = new Date(now);
          startDate.setMonth(startDate.getMonth() - 3);
          break;
        case 'year':
          startDate = new Date(now.getFullYear(), 0, 1);
          break;
        case 'month':
        default:
          startDate = new Date(now.getFullYear(), now.getMonth(), 1);
      }
    }

    // Get all transactions in period
    const transactions = await prisma.walletTransaction.findMany({
      where: {
        walletId: wallet.id,
        createdAt: { gte: startDate, lte: endDate },
        status: TransactionStatus.COMPLETED,
      },
      orderBy: { createdAt: 'desc' },
    });

    // Calculate earnings breakdown
    const earnings = {
      rides: 0,
      tips: 0,
      bonuses: 0,
      refunds: 0,
      total: 0,
    };

    const deductions = {
      commission: 0,
      instantPayFees: 0,
      loanRepayments: 0,
      savings: 0,
      payouts: 0,
      total: 0,
    };

    for (const tx of transactions) {
      switch (tx.type) {
        case TransactionType.CREDIT_RIDE_EARNING:
          earnings.rides += tx.netAmount;
          deductions.commission += tx.fee;
          break;
        case TransactionType.CREDIT_TIP:
          earnings.tips += tx.netAmount;
          break;
        case TransactionType.CREDIT_BONUS:
          earnings.bonuses += tx.netAmount;
          break;
        case TransactionType.CREDIT_REFUND:
          earnings.refunds += tx.netAmount;
          break;
        case TransactionType.DEBIT_INSTANT_PAY:
          deductions.instantPayFees += tx.fee;
          deductions.payouts += Math.abs(tx.netAmount);
          break;
        case TransactionType.DEBIT_PAYOUT:
          deductions.payouts += Math.abs(tx.netAmount);
          break;
        case TransactionType.DEBIT_LOAN_REPAYMENT:
          deductions.loanRepayments += Math.abs(tx.netAmount);
          break;
        case TransactionType.DEBIT_SAVINGS:
          deductions.savings += Math.abs(tx.netAmount);
          break;
      }
    }

    earnings.total = earnings.rides + earnings.tips + earnings.bonuses + earnings.refunds;
    deductions.total =
      deductions.commission +
      deductions.instantPayFees +
      deductions.loanRepayments +
      deductions.savings +
      deductions.payouts;

    // Get payouts summary
    const payoutsSummary = await prisma.payout.aggregate({
      where: {
        driverId,
        createdAt: { gte: startDate, lte: endDate },
        status: PayoutStatus.COMPLETED,
      },
      _sum: { amount: true, fee: true, netAmount: true },
      _count: true,
    });

    // Generate trends (daily/weekly breakdown)
    const trends: any[] = [];
    const daysDiff = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));

    if (daysDiff <= 14) {
      // Daily breakdown
      const dailyData: Record<string, number> = {};
      for (const tx of transactions) {
        const day = tx.createdAt.toISOString().split('T')[0];
        if (!dailyData[day]) dailyData[day] = 0;
        if (tx.netAmount > 0) dailyData[day] += tx.netAmount;
      }
      for (const [date, amount] of Object.entries(dailyData)) {
        trends.push({ date, amount, type: 'daily' });
      }
    } else {
      // Weekly breakdown
      const weeklyData: Record<string, number> = {};
      for (const tx of transactions) {
        const weekStart = new Date(tx.createdAt);
        weekStart.setDate(weekStart.getDate() - weekStart.getDay());
        const week = weekStart.toISOString().split('T')[0];
        if (!weeklyData[week]) weeklyData[week] = 0;
        if (tx.netAmount > 0) weeklyData[week] += tx.netAmount;
      }
      for (const [week, amount] of Object.entries(weeklyData)) {
        trends.push({ week, amount, type: 'weekly' });
      }
    }

    return {
      period: {
        start: startDate,
        end: endDate,
        name: options.period || 'custom',
      },
      summary: {
        totalEarnings: earnings.total,
        totalDeductions: deductions.total,
        netIncome: earnings.total - deductions.commission - deductions.instantPayFees,
        transactionCount: transactions.length,
      },
      earnings,
      deductions,
      payouts: {
        count: payoutsSummary._count,
        totalAmount: payoutsSummary._sum.amount || 0,
        totalFees: payoutsSummary._sum.fee || 0,
        netPaid: payoutsSummary._sum.netAmount || 0,
      },
      trends,
      generatedAt: new Date(),
    };
  }

  async generateReportPdf(report: any): Promise<Buffer> {
    // In production, use a proper PDF library like pdfkit or puppeteer
    // For now, generate a text-based representation
    const content = `
FINANCIAL REPORT
================
Period: ${report.period.start.toDateString()} - ${report.period.end.toDateString()}
Generated: ${report.generatedAt.toISOString()}

SUMMARY
-------
Total Earnings: ${report.summary.totalEarnings}
Total Deductions: ${report.summary.totalDeductions}
Net Income: ${report.summary.netIncome}
Transactions: ${report.summary.transactionCount}

EARNINGS BREAKDOWN
------------------
Ride Earnings: ${report.earnings.rides}
Tips: ${report.earnings.tips}
Bonuses: ${report.earnings.bonuses}
Refunds: ${report.earnings.refunds}
Total: ${report.earnings.total}

DEDUCTIONS
----------
Commission: ${report.deductions.commission}
Instant Pay Fees: ${report.deductions.instantPayFees}
Loan Repayments: ${report.deductions.loanRepayments}
Savings: ${report.deductions.savings}
Payouts: ${report.deductions.payouts}
Total: ${report.deductions.total}

PAYOUTS
-------
Count: ${report.payouts.count}
Total Amount: ${report.payouts.totalAmount}
Total Fees: ${report.payouts.totalFees}
Net Paid: ${report.payouts.netPaid}
    `;

    return Buffer.from(content, 'utf-8');
  }

  async generateReportCsv(report: any): Promise<string> {
    const lines: string[] = [
      'Category,Item,Amount',
      `Summary,Total Earnings,${report.summary.totalEarnings}`,
      `Summary,Total Deductions,${report.summary.totalDeductions}`,
      `Summary,Net Income,${report.summary.netIncome}`,
      `Summary,Transaction Count,${report.summary.transactionCount}`,
      `Earnings,Rides,${report.earnings.rides}`,
      `Earnings,Tips,${report.earnings.tips}`,
      `Earnings,Bonuses,${report.earnings.bonuses}`,
      `Earnings,Refunds,${report.earnings.refunds}`,
      `Earnings,Total,${report.earnings.total}`,
      `Deductions,Commission,${report.deductions.commission}`,
      `Deductions,Instant Pay Fees,${report.deductions.instantPayFees}`,
      `Deductions,Loan Repayments,${report.deductions.loanRepayments}`,
      `Deductions,Savings,${report.deductions.savings}`,
      `Deductions,Payouts,${report.deductions.payouts}`,
      `Deductions,Total,${report.deductions.total}`,
      `Payouts,Count,${report.payouts.count}`,
      `Payouts,Total Amount,${report.payouts.totalAmount}`,
      `Payouts,Total Fees,${report.payouts.totalFees}`,
      `Payouts,Net Paid,${report.payouts.netPaid}`,
    ];

    // Add trends
    for (const trend of report.trends) {
      const label = trend.date || trend.week;
      lines.push(`Trend,${label},${trend.amount}`);
    }

    return lines.join('\n');
  }
}

export const financeService = new FinanceService();
