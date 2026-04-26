import {
  PrismaClient,
  TransactionType,
  TransactionStatus,
  PayoutMethod,
  PayoutStatus,
  LoanStatus,
  LoanType,
  PaymentStatus,
  SavingsStatus,
  PeriodType,
} from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '../config/logger';

// Export enums for use in routes
export {
  TransactionType,
  TransactionStatus,
  PayoutMethod,
  PayoutStatus,
  LoanStatus,
  LoanType,
  PaymentStatus,
  SavingsStatus,
  PeriodType,
};

const prisma = new PrismaClient();

// Simple Redis-like interface for publishing messages
interface RedisLike {
  publish(channel: string, message: string): Promise<number>;
}

const redis: RedisLike = {
  publish: async (channel: string, message: string): Promise<number> => {
    // In production, this would use a real Redis client
    logger.debug(`Publishing to ${channel}: ${message}`);
    return 1;
  },
};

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

  async getEarningsSummary(driverId: string, period: string): Promise<{
    totalEarnings: number;
    rideEarnings: number;
    tips: number;
    bonuses: number;
    rideCount: number;
    averagePerRide: number;
  }> {
    const wallet = await this.getOrCreateWallet(driverId);

    // Calculate period start date
    const periodStart = new Date();
    switch (period) {
      case 'day':
        periodStart.setHours(0, 0, 0, 0);
        break;
      case 'week':
        periodStart.setDate(periodStart.getDate() - periodStart.getDay());
        periodStart.setHours(0, 0, 0, 0);
        break;
      case 'month':
        periodStart.setDate(1);
        periodStart.setHours(0, 0, 0, 0);
        break;
      case 'year':
        periodStart.setMonth(0, 1);
        periodStart.setHours(0, 0, 0, 0);
        break;
      default:
        periodStart.setDate(periodStart.getDate() - 7);
    }

    const transactions = await prisma.walletTransaction.findMany({
      where: {
        walletId: wallet.id,
        createdAt: { gte: periodStart },
        status: TransactionStatus.COMPLETED,
      },
    });

    let rideEarnings = 0;
    let tips = 0;
    let bonuses = 0;
    let rideCount = 0;

    for (const t of transactions) {
      if (t.type === TransactionType.CREDIT_RIDE_EARNING) {
        rideEarnings += t.netAmount;
        rideCount++;
      } else if (t.type === TransactionType.CREDIT_TIP) {
        tips += t.netAmount;
      } else if (t.type === TransactionType.CREDIT_BONUS) {
        bonuses += t.netAmount;
      }
    }

    const totalEarnings = rideEarnings + tips + bonuses;

    return {
      totalEarnings,
      rideEarnings,
      tips,
      bonuses,
      rideCount,
      averagePerRide: rideCount > 0 ? Math.round(totalEarnings / rideCount) : 0,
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
    }
  ): Promise<{ earnings: unknown[]; total: number }> {
    const wallet = await this.getOrCreateWallet(driverId);
    const page = options.page || 1;
    const limit = options.limit || 20;
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = {
      walletId: wallet.id,
      type: {
        in: [
          TransactionType.CREDIT_RIDE_EARNING,
          TransactionType.CREDIT_TIP,
          TransactionType.CREDIT_BONUS,
        ],
      },
    };

    if (options.startDate || options.endDate) {
      where.createdAt = {};
      if (options.startDate) (where.createdAt as Record<string, Date>).gte = options.startDate;
      if (options.endDate) (where.createdAt as Record<string, Date>).lte = options.endDate;
    }

    if (options.type) {
      where.type = options.type;
    }

    const [earnings, total] = await Promise.all([
      prisma.walletTransaction.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip,
      }),
      prisma.walletTransaction.count({ where }),
    ]);

    return { earnings, total };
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
    }
  ): Promise<{ payouts: unknown[]; total: number; summary: unknown }> {
    const page = options.page || 1;
    const limit = options.limit || 20;
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = { driverId };

    if (options.status) {
      where.status = options.status;
    }

    const [payouts, total, totalPaidOut] = await Promise.all([
      prisma.payout.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip,
      }),
      prisma.payout.count({ where }),
      prisma.payout.aggregate({
        where: { driverId, status: PayoutStatus.COMPLETED },
        _sum: { netAmount: true },
      }),
    ]);

    return {
      payouts,
      total,
      summary: {
        totalPaidOut: totalPaidOut._sum.netAmount || 0,
      },
    };
  }

  // ============================================
  // TAX DOCUMENTS
  // ============================================

  async getTaxDocuments(
    driverId: string,
    options: { year?: number; type?: string }
  ): Promise<{ documents: unknown[]; summary: unknown }> {
    const year = options.year || new Date().getFullYear();
    const startOfYear = new Date(year, 0, 1);
    const endOfYear = new Date(year, 11, 31, 23, 59, 59);

    const wallet = await this.getOrCreateWallet(driverId);

    const yearlyEarnings = await prisma.walletTransaction.aggregate({
      where: {
        walletId: wallet.id,
        createdAt: { gte: startOfYear, lte: endOfYear },
        type: {
          in: [
            TransactionType.CREDIT_RIDE_EARNING,
            TransactionType.CREDIT_TIP,
            TransactionType.CREDIT_BONUS,
          ],
        },
        status: TransactionStatus.COMPLETED,
      },
      _sum: { netAmount: true },
    });

    // Simulated tax documents - in production, these would be generated/stored
    const documents = [
      {
        id: `tax-${year}-summary`,
        type: 'summary',
        year,
        title: `${year} Earnings Summary`,
        generatedAt: new Date().toISOString(),
        available: true,
      },
    ];

    return {
      documents,
      summary: {
        year,
        totalEarnings: yearlyEarnings._sum.netAmount || 0,
        taxableIncome: yearlyEarnings._sum.netAmount || 0,
      },
    };
  }

  async downloadTaxDocument(
    driverId: string,
    documentId: string
  ): Promise<{ filename: string; buffer: Buffer }> {
    // In production, this would generate or retrieve a real PDF
    const filename = `tax-document-${documentId}.pdf`;
    const buffer = Buffer.from(`Tax Document for Driver ${driverId} - Document ${documentId}`);

    return { filename, buffer };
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
    }
  ): Promise<{
    summary: unknown;
    earnings: unknown;
    deductions: unknown;
    payouts: unknown;
    trends: unknown[];
  }> {
    const wallet = await this.getOrCreateWallet(driverId);

    // Calculate date range
    let startDate = options.startDate;
    let endDate = options.endDate || new Date();

    if (!startDate) {
      startDate = new Date();
      switch (options.period) {
        case 'week':
          startDate.setDate(startDate.getDate() - 7);
          break;
        case 'quarter':
          startDate.setMonth(startDate.getMonth() - 3);
          break;
        case 'year':
          startDate.setFullYear(startDate.getFullYear() - 1);
          break;
        default: // month
          startDate.setMonth(startDate.getMonth() - 1);
      }
    }

    const transactions = await prisma.walletTransaction.findMany({
      where: {
        walletId: wallet.id,
        createdAt: { gte: startDate, lte: endDate },
        status: TransactionStatus.COMPLETED,
      },
    });

    let totalEarnings = 0;
    let totalDeductions = 0;
    let rideEarnings = 0;
    let tips = 0;
    let bonuses = 0;
    let commissions = 0;
    let payoutFees = 0;

    for (const t of transactions) {
      if (t.netAmount > 0) {
        totalEarnings += t.netAmount;
        if (t.type === TransactionType.CREDIT_RIDE_EARNING) rideEarnings += t.netAmount;
        else if (t.type === TransactionType.CREDIT_TIP) tips += t.netAmount;
        else if (t.type === TransactionType.CREDIT_BONUS) bonuses += t.netAmount;
      } else {
        totalDeductions += Math.abs(t.netAmount);
      }
      if (t.fee > 0) {
        if (t.type === TransactionType.DEBIT_INSTANT_PAY) payoutFees += t.fee;
        else commissions += t.fee;
      }
    }

    const payoutsData = await prisma.payout.aggregate({
      where: {
        driverId,
        createdAt: { gte: startDate, lte: endDate },
        status: PayoutStatus.COMPLETED,
      },
      _sum: { netAmount: true, fee: true },
      _count: true,
    });

    return {
      summary: {
        periodStart: startDate.toISOString(),
        periodEnd: endDate.toISOString(),
        netIncome: totalEarnings - totalDeductions,
        totalEarnings,
        totalDeductions,
      },
      earnings: {
        rideEarnings,
        tips,
        bonuses,
        total: totalEarnings,
      },
      deductions: {
        commissions,
        payoutFees,
        total: totalDeductions,
      },
      payouts: {
        totalPaidOut: payoutsData._sum.netAmount || 0,
        totalFees: payoutsData._sum.fee || 0,
        count: payoutsData._count,
      },
      trends: [], // Would contain historical trend data
    };
  }

  async generateReportPdf(report: unknown): Promise<Buffer> {
    // In production, this would use a PDF generation library
    return Buffer.from(JSON.stringify(report, null, 2));
  }

  async generateReportCsv(report: unknown): Promise<string> {
    // In production, this would generate proper CSV
    const data = report as Record<string, unknown>;
    const summary = data.summary as Record<string, unknown>;
    return `Period Start,Period End,Net Income,Total Earnings,Total Deductions\n${summary.periodStart},${summary.periodEnd},${summary.netIncome},${summary.totalEarnings},${summary.totalDeductions}`;
  }
}

export const financeService = new FinanceService();
