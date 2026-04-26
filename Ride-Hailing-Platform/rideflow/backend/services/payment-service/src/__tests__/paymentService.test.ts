import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mockPrisma, mockPaymentMethod, mockTransaction, mockWallet, mockWalletLedger } from '../__mocks__/prisma';

// Mock prisma before importing the service
vi.mock('../database/index', () => ({
  prisma: mockPrisma,
}));

vi.mock('../config/index', () => ({
  config: {
    fees: {
      platformFeePercent: 0.20,
    },
  },
}));

vi.mock('../config/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('uuid', () => ({
  v4: vi.fn(() => 'mock-uuid-1234'),
}));

// Import after mocks
import { paymentService, TransactionStatus, TransactionType } from '../services/paymentService';

describe('PaymentService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('verifyPaymentMethod', () => {
    it('should return valid if default payment method exists', async () => {
      mockPaymentMethod.findFirst.mockResolvedValueOnce({
        id: 'pm-123',
        user_id: 'user-456',
        type: 'card',
        is_default: true,
      });

      const result = await paymentService.verifyPaymentMethod('user-456');

      expect(result.valid).toBe(true);
      expect(result.paymentMethod).toBe('card');
    });

    it('should check for any payment method if no default exists', async () => {
      mockPaymentMethod.findFirst
        .mockResolvedValueOnce(null) // No default
        .mockResolvedValueOnce({
          id: 'pm-124',
          user_id: 'user-456',
          type: 'bank_account',
          is_default: false,
        });

      const result = await paymentService.verifyPaymentMethod('user-456');

      expect(result.valid).toBe(true);
      expect(result.paymentMethod).toBe('bank_account');
    });

    it('should return invalid if no payment methods exist', async () => {
      mockPaymentMethod.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null);

      const result = await paymentService.verifyPaymentMethod('user-456');

      expect(result.valid).toBe(false);
      expect(result.paymentMethod).toBeUndefined();
    });
  });

  describe('addPaymentMethod', () => {
    it('should add a new card payment method', async () => {
      mockPaymentMethod.create.mockResolvedValue({
        id: 'pm-new',
        user_id: 'user-456',
        type: 'card',
        last_four: '4242',
        brand: 'visa',
        is_default: false,
      });

      const result = await paymentService.addPaymentMethod({
        userId: 'user-456',
        type: 'card',
        token: 'tok_visa',
        provider: 'stripe',
        lastFour: '4242',
        brand: 'visa',
      });

      expect(result.id).toBe('pm-new');
      expect(result.type).toBe('card');
      expect(result.lastFour).toBe('4242');
      expect(mockPaymentMethod.create).toHaveBeenCalled();
    });

    it('should unset other defaults when adding default method', async () => {
      mockPaymentMethod.updateMany.mockResolvedValue({ count: 1 });
      mockPaymentMethod.create.mockResolvedValue({
        id: 'pm-new',
        user_id: 'user-456',
        type: 'card',
        is_default: true,
      });

      await paymentService.addPaymentMethod({
        userId: 'user-456',
        type: 'card',
        token: 'tok_visa',
        provider: 'stripe',
        isDefault: true,
      });

      expect(mockPaymentMethod.updateMany).toHaveBeenCalledWith({
        where: { user_id: 'user-456' },
        data: { is_default: false },
      });
    });

    it('should add bank account payment method', async () => {
      mockPaymentMethod.create.mockResolvedValue({
        id: 'pm-bank',
        user_id: 'user-456',
        type: 'bank_account',
        bank_name: 'GTBank',
        is_default: false,
      });

      const result = await paymentService.addPaymentMethod({
        userId: 'user-456',
        type: 'bank_account',
        token: 'ba_token',
        provider: 'paystack',
        bankName: 'GTBank',
        accountNumber: '0123456789',
      });

      expect(result.type).toBe('bank_account');
    });
  });

  describe('authorizePayment', () => {
    it('should authorize payment with default method', async () => {
      mockPaymentMethod.findFirst.mockResolvedValue({
        id: 'pm-123',
        user_id: 'user-456',
        type: 'card',
        provider: 'stripe',
      });
      mockTransaction.create.mockResolvedValue({
        id: 'txn-123',
        user_id: 'user-456',
        ride_id: 'ride-789',
        status: TransactionStatus.AUTHORIZED,
        amount: 2500,
      });

      const result = await paymentService.authorizePayment({
        rideId: 'ride-789',
        userId: 'user-456',
        amount: 2500,
      });

      expect(result.transactionId).toBe('txn-123');
      expect(result.status).toBe(TransactionStatus.AUTHORIZED);
      expect(result.amount).toBe(2500);
    });

    it('should authorize with specific payment method', async () => {
      mockPaymentMethod.findUnique.mockResolvedValue({
        id: 'pm-specific',
        user_id: 'user-456',
        type: 'card',
        provider: 'stripe',
      });
      mockTransaction.create.mockResolvedValue({
        id: 'txn-124',
        status: TransactionStatus.AUTHORIZED,
        amount: 3000,
      });

      const result = await paymentService.authorizePayment({
        rideId: 'ride-789',
        userId: 'user-456',
        amount: 3000,
        paymentMethodId: 'pm-specific',
      });

      expect(result.transactionId).toBe('txn-124');
      expect(mockPaymentMethod.findUnique).toHaveBeenCalledWith({
        where: { id: 'pm-specific' },
      });
    });

    it('should fail if no payment method found', async () => {
      mockPaymentMethod.findFirst.mockResolvedValue(null);

      const result = await paymentService.authorizePayment({
        rideId: 'ride-789',
        userId: 'user-456',
        amount: 2500,
      });

      expect(result.status).toBe(TransactionStatus.FAILED);
      expect(result.message).toContain('No payment method');
    });
  });

  describe('capturePayment', () => {
    it('should capture authorized payment', async () => {
      mockTransaction.update.mockResolvedValue({
        id: 'txn-123',
        status: TransactionStatus.CAPTURED,
        amount: 2800,
        currency: 'NGN',
      });

      const result = await paymentService.capturePayment({
        transactionId: 'txn-123',
        rideId: 'ride-789',
        finalAmount: 2800,
      });

      expect(result.status).toBe(TransactionStatus.CAPTURED);
      expect(result.amount).toBe(2800);
      expect(mockTransaction.update).toHaveBeenCalledWith({
        where: { id: 'txn-123' },
        data: expect.objectContaining({
          status: TransactionStatus.CAPTURED,
          amount: 2800,
        }),
      });
    });
  });

  describe('voidAuthorization', () => {
    it('should void an authorization', async () => {
      mockTransaction.update.mockResolvedValue({
        id: 'txn-123',
        status: TransactionStatus.FAILED,
      });

      const result = await paymentService.voidAuthorization('txn-123', 'ride-789');

      expect(result).toBe(true);
      expect(mockTransaction.update).toHaveBeenCalledWith({
        where: { id: 'txn-123' },
        data: expect.objectContaining({
          status: TransactionStatus.FAILED,
          error_message: 'Authorization voided',
        }),
      });
    });
  });

  describe('processRefund', () => {
    it('should process refund for existing transaction', async () => {
      mockTransaction.findUnique.mockResolvedValue({
        id: 'txn-123',
        user_id: 'user-456',
        amount: 2500,
      });
      mockTransaction.create.mockResolvedValue({
        id: 'refund-123',
        type: TransactionType.REFUND,
        status: TransactionStatus.CAPTURED,
      });
      mockTransaction.update.mockResolvedValue({
        id: 'txn-123',
        status: TransactionStatus.REFUNDED,
      });

      const result = await paymentService.processRefund({
        transactionId: 'txn-123',
        rideId: 'ride-789',
        amount: 2500,
        reason: 'Driver was late',
      });

      expect(result.success).toBe(true);
      expect(result.refundId).toBe('refund-123');
    });

    it('should fail if original transaction not found', async () => {
      mockTransaction.findUnique.mockResolvedValue(null);

      const result = await paymentService.processRefund({
        transactionId: 'txn-invalid',
        rideId: 'ride-789',
        amount: 2500,
        reason: 'Test',
      });

      expect(result.success).toBe(false);
      expect(result.message).toContain('not found');
    });
  });

  describe('chargeCancellationFee', () => {
    it('should charge rider cancellation fee', async () => {
      mockTransaction.create.mockResolvedValue({
        id: 'cancel-fee-123',
        type: TransactionType.CANCELLATION_FEE,
        status: TransactionStatus.CAPTURED,
        amount: 200,
      });

      const result = await paymentService.chargeCancellationFee({
        rideId: 'ride-789',
        userId: 'user-456',
        amount: 200,
        cancelledBy: 'rider',
      });

      expect(result.transactionId).toBe('cancel-fee-123');
      expect(result.status).toBe(TransactionStatus.CAPTURED);
      expect(result.amount).toBe(200);
    });
  });

  describe('processTip', () => {
    it('should process tip payment', async () => {
      mockTransaction.create.mockResolvedValue({
        id: 'tip-123',
        type: TransactionType.TIP,
        status: TransactionStatus.CAPTURED,
        amount: 500,
      });

      const result = await paymentService.processTip({
        rideId: 'ride-789',
        riderId: 'user-456',
        driverId: 'driver-123',
        amount: 500,
      });

      expect(result.success).toBe(true);
      expect(result.transactionId).toBe('tip-123');
    });
  });

  describe('calculateDriverEarnings', () => {
    it('should calculate earnings with platform fee', async () => {
      const result = await paymentService.calculateDriverEarnings({
        rideId: 'ride-789',
        fare: 2500,
      });

      expect(result.grossEarnings).toBe(2500);
      expect(result.platformFee).toBe(500); // 20% of 2500
      expect(result.netEarnings).toBe(2000);
      expect(result.tip).toBe(0);
      expect(result.total).toBe(2000);
    });

    it('should include tip in total earnings', async () => {
      const result = await paymentService.calculateDriverEarnings({
        rideId: 'ride-789',
        fare: 2500,
        tip: 300,
      });

      expect(result.netEarnings).toBe(2000);
      expect(result.tip).toBe(300);
      expect(result.total).toBe(2300);
    });
  });

  describe('transferToDriver', () => {
    it('should credit driver wallet', async () => {
      mockWallet.findUnique.mockResolvedValue({
        id: 'wallet-123',
        user_id: 'driver-789',
        balance: 5000,
      });
      mockWalletLedger.create.mockResolvedValue({
        id: 'ledger-123',
      });
      mockWallet.update.mockResolvedValue({
        balance: 7300,
      });

      const result = await paymentService.transferToDriver({
        driverId: 'driver-789',
        rideId: 'ride-123',
        amount: 2300,
        breakdown: { netEarnings: 2000, tip: 300 },
      });

      expect(result.success).toBe(true);
      expect(mockWalletLedger.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            type: 'credit',
            amount: 2300,
          }),
        })
      );
    });

    it('should create wallet if not exists', async () => {
      mockWallet.findUnique.mockResolvedValue(null);
      mockWallet.create.mockResolvedValue({
        id: 'wallet-new',
        user_id: 'driver-789',
        balance: 0,
      });
      mockWalletLedger.create.mockResolvedValue({});
      mockWallet.update.mockResolvedValue({});

      await paymentService.transferToDriver({
        driverId: 'driver-789',
        rideId: 'ride-123',
        amount: 2000,
        breakdown: { netEarnings: 2000, tip: 0 },
      });

      expect(mockWallet.create).toHaveBeenCalled();
    });
  });

  describe('getWalletBalance', () => {
    it('should return wallet balance', async () => {
      mockWallet.findUnique.mockResolvedValue({
        id: 'wallet-123',
        balance: 15000,
        currency: 'NGN',
      });

      const result = await paymentService.getWalletBalance('user-456');

      expect(result.balance).toBe(15000);
      expect(result.currency).toBe('NGN');
    });

    it('should create wallet with zero balance if not exists', async () => {
      mockWallet.findUnique.mockResolvedValue(null);
      mockWallet.create.mockResolvedValue({
        id: 'wallet-new',
        balance: 0,
        currency: 'NGN',
      });

      const result = await paymentService.getWalletBalance('user-new');

      expect(result.balance).toBe(0);
      expect(mockWallet.create).toHaveBeenCalled();
    });
  });

  describe('getPaymentHistory', () => {
    it('should return payment history', async () => {
      mockTransaction.findMany.mockResolvedValue([
        { id: 'txn-1', ride_id: 'ride-1', type: 'payment', amount: 2500, status: 'captured', created_at: new Date() },
        { id: 'txn-2', ride_id: 'ride-2', type: 'payment', amount: 3000, status: 'captured', created_at: new Date() },
      ]);
      mockTransaction.count.mockResolvedValue(2);

      const result = await paymentService.getPaymentHistory('user-456');

      expect(result.transactions).toHaveLength(2);
      expect(result.total).toBe(2);
    });

    it('should support pagination', async () => {
      mockTransaction.findMany.mockResolvedValue([]);
      mockTransaction.count.mockResolvedValue(50);

      await paymentService.getPaymentHistory('user-456', { limit: 10, offset: 20 });

      expect(mockTransaction.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          take: 10,
          skip: 20,
        })
      );
    });

    it('should filter by date range', async () => {
      const startDate = new Date('2024-01-01');
      const endDate = new Date('2024-12-31');
      mockTransaction.findMany.mockResolvedValue([]);
      mockTransaction.count.mockResolvedValue(0);

      await paymentService.getPaymentHistory('user-456', { startDate, endDate });

      expect(mockTransaction.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            created_at: { gte: startDate, lte: endDate },
          }),
        })
      );
    });
  });

  describe('getPaymentMethods', () => {
    it('should return user payment methods', async () => {
      mockPaymentMethod.findMany.mockResolvedValue([
        { id: 'pm-1', type: 'card', last_four: '4242', brand: 'visa', is_default: true },
        { id: 'pm-2', type: 'bank_account', bank_name: 'GTBank', is_default: false },
      ]);

      const result = await paymentService.getPaymentMethods('user-456');

      expect(result).toHaveLength(2);
      expect(result[0].lastFour).toBe('4242');
      expect(result[1].bankName).toBe('GTBank');
    });
  });

  describe('deletePaymentMethod', () => {
    it('should delete user payment method', async () => {
      mockPaymentMethod.deleteMany.mockResolvedValue({ count: 1 });

      const result = await paymentService.deletePaymentMethod('user-456', 'pm-123');

      expect(result).toBe(true);
      expect(mockPaymentMethod.deleteMany).toHaveBeenCalledWith({
        where: { id: 'pm-123', user_id: 'user-456' },
      });
    });
  });
});
