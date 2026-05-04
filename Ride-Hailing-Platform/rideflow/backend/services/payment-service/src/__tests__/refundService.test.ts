import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock dependencies
vi.mock('../database/index', () => ({
  prisma: {
    transaction: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
      aggregate: vi.fn(),
      groupBy: vi.fn(),
    },
    refund: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    idempotencyRecord: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    $transaction: vi.fn((cb: any) => cb({
      transaction: {
        findUnique: vi.fn(),
        update: vi.fn(),
        create: vi.fn(),
      },
      refund: {
        create: vi.fn(),
        update: vi.fn(),
      },
    })),
  },
}));

vi.mock('../providers', () => ({
  providerManager: {
    refund: vi.fn(),
    getProvider: vi.fn(),
  },
}));

vi.mock('../config/logger', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { prisma } from '../database/index';
import { providerManager } from '../providers';
import { refundService, RefundReason } from '../services/refundService';

// Test fixtures
function createTransactionFixture(overrides = {}) {
  return {
    id: 'txn-001',
    user_id: 'user-001',
    ride_id: 'ride-001',
    type: 'PAYMENT',
    status: 'CAPTURED',
    amount: { toNumber: () => 50.00 },
    currency: 'USD',
    tax_amount: { toNumber: () => 5.00 },
    tax_rate: { toNumber: () => 0.10 },
    tax_region: 'US-NY',
    platform_fee: { toNumber: () => 10.00 },
    processing_fee: { toNumber: () => 1.50 },
    net_amount: { toNumber: () => 33.50 },
    payment_method_id: 'pm-001',
    provider: 'STRIPE',
    provider_transaction_id: 'pi_test123',
    provider_charge_id: 'ch_test123',
    provider_response: {},
    original_transaction_id: null,
    refund_reason: null,
    idempotency_key: null,
    metadata: {},
    error_code: null,
    error_message: null,
    performed_by: null,
    authorized_at: new Date('2026-01-01T10:00:00Z'),
    captured_at: new Date('2026-01-01T10:01:00Z'),
    failed_at: null,
    refunded_at: null,
    created_at: new Date('2026-01-01T10:00:00Z'),
    updated_at: new Date('2026-01-01T10:01:00Z'),
    ...overrides,
  };
}

function createRefundRequest(overrides = {}) {
  return {
    transactionId: 'txn-001',
    reason: RefundReason.RIDE_CANCELLED,
    requestedBy: 'user-001',
    requestedByRole: 'rider' as const,
    ...overrides,
  };
}

describe('RefundService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('requestRefund', () => {
    it('processes a full refund for a captured transaction', async () => {
      const transaction = createTransactionFixture();
      vi.mocked(prisma.transaction.findUnique).mockResolvedValue(transaction as any);
      vi.mocked(prisma.transaction.findMany).mockResolvedValue([]);
      vi.mocked(providerManager.refund).mockResolvedValue({
        success: true,
        refundId: 'ref_stripe_001',
        status: 'completed',
        amount: 50.00,
      });
      vi.mocked(prisma.transaction.create).mockResolvedValue({
        id: 'txn-refund-001',
        ...transaction,
        type: 'REFUND',
        status: 'COMPLETED',
      } as any);

      const result = await refundService.requestRefund(createRefundRequest());

      expect(result.success).toBe(true);
      expect(result.amount).toBe(50.00);
    });

    it('processes a partial refund when amount is specified', async () => {
      const transaction = createTransactionFixture();
      vi.mocked(prisma.transaction.findUnique).mockResolvedValue(transaction as any);
      vi.mocked(prisma.transaction.findMany).mockResolvedValue([]);
      vi.mocked(providerManager.refund).mockResolvedValue({
        success: true,
        refundId: 'ref_stripe_002',
        status: 'completed',
        amount: 20.00,
      });
      vi.mocked(prisma.transaction.create).mockResolvedValue({
        id: 'txn-refund-002',
        type: 'REFUND',
        status: 'COMPLETED',
        amount: 20.00,
      } as any);

      const result = await refundService.requestRefund(
        createRefundRequest({ amount: 20.00 })
      );

      expect(result.success).toBe(true);
      expect(result.amount).toBe(20.00);
    });

    it('rejects refund when transaction is not found', async () => {
      vi.mocked(prisma.transaction.findUnique).mockResolvedValue(null);

      await expect(
        refundService.requestRefund(createRefundRequest({ transactionId: 'nonexistent' }))
      ).rejects.toThrow();
    });

    it('rejects refund when transaction is not in captured status', async () => {
      const transaction = createTransactionFixture({ status: 'PENDING' });
      vi.mocked(prisma.transaction.findUnique).mockResolvedValue(transaction as any);

      await expect(
        refundService.requestRefund(createRefundRequest())
      ).rejects.toThrow();
    });

    it('rejects refund when amount exceeds original transaction', async () => {
      const transaction = createTransactionFixture();
      vi.mocked(prisma.transaction.findUnique).mockResolvedValue(transaction as any);
      vi.mocked(prisma.transaction.findMany).mockResolvedValue([]);

      await expect(
        refundService.requestRefund(createRefundRequest({ amount: 100.00 }))
      ).rejects.toThrow();
    });

    it('rejects double refund for already refunded transaction', async () => {
      const transaction = createTransactionFixture({ status: 'REFUNDED' });
      vi.mocked(prisma.transaction.findUnique).mockResolvedValue(transaction as any);

      await expect(
        refundService.requestRefund(createRefundRequest())
      ).rejects.toThrow();
    });
  });

  describe('approveRefund', () => {
    it('approves a pending refund and processes it', async () => {
      const pendingRefund = {
        id: 'refund-001',
        status: 'PENDING_APPROVAL',
        amount: { toNumber: () => 30.00 },
        transaction_id: 'txn-001',
      };
      vi.mocked(prisma.refund.findUnique).mockResolvedValue(pendingRefund as any);

      const transaction = createTransactionFixture();
      vi.mocked(prisma.transaction.findUnique).mockResolvedValue(transaction as any);
      vi.mocked(providerManager.refund).mockResolvedValue({
        success: true,
        refundId: 'ref_stripe_003',
        status: 'completed',
        amount: 30.00,
      });
      vi.mocked(prisma.refund.update).mockResolvedValue({
        ...pendingRefund,
        status: 'COMPLETED',
      } as any);

      const result = await refundService.approveRefund('refund-001', 'admin-001', 'Approved');

      expect(result.success).toBe(true);
    });

    it('rejects approval of non-pending refund', async () => {
      vi.mocked(prisma.refund.findUnique).mockResolvedValue({
        id: 'refund-001',
        status: 'COMPLETED',
      } as any);

      await expect(
        refundService.approveRefund('refund-001', 'admin-001')
      ).rejects.toThrow();
    });
  });

  describe('rejectRefund', () => {
    it('rejects a pending refund with reason', async () => {
      vi.mocked(prisma.refund.findUnique).mockResolvedValue({
        id: 'refund-001',
        status: 'PENDING_APPROVAL',
      } as any);
      vi.mocked(prisma.refund.update).mockResolvedValue({
        id: 'refund-001',
        status: 'REJECTED',
      } as any);

      const result = await refundService.rejectRefund(
        'refund-001',
        'admin-001',
        'Insufficient evidence'
      );

      expect(result.status).toBe('failed');
    });
  });

  describe('getRefundHistory', () => {
    it('returns paginated refund history for a user', async () => {
      const refunds = [
        { id: 'ref-1', amount: { toNumber: () => 20 }, status: 'COMPLETED' },
        { id: 'ref-2', amount: { toNumber: () => 15 }, status: 'COMPLETED' },
      ];
      vi.mocked(prisma.transaction.findMany).mockResolvedValue(refunds as any);
      vi.mocked(prisma.transaction.count).mockResolvedValue(2);

      const result = await refundService.getRefundHistory('user-001', { page: 1, limit: 10 });

      expect(result.refunds).toHaveLength(2);
      expect(result.total).toBe(2);
    });
  });

  describe('getPendingRefunds', () => {
    it('returns only pending approval refunds', async () => {
      vi.mocked(prisma.refund.findMany).mockResolvedValue([
        { id: 'ref-1', status: 'PENDING_APPROVAL' },
      ] as any);
      vi.mocked(prisma.refund.count).mockResolvedValue(1);

      const result = await refundService.getPendingRefunds({ page: 1, limit: 10 });

      expect(result.refunds).toHaveLength(1);
    });
  });

  describe('getRefundStats', () => {
    it('returns aggregated refund statistics', async () => {
      vi.mocked(prisma.transaction.count).mockResolvedValue(10);
      vi.mocked(prisma.transaction.aggregate).mockResolvedValue({
        _sum: { amount: { toNumber: () => 250.00 } },
      } as any);
      vi.mocked(prisma.transaction.groupBy).mockResolvedValue([
        { refund_reason: 'ride_cancelled', _count: { id: 5 } },
        { refund_reason: 'driver_no_show', _count: { id: 3 } },
      ] as any);

      const result = await refundService.getRefundStats(
        new Date('2026-01-01'),
        new Date('2026-01-31')
      );

      expect(result.totalRefunds).toBe(10);
    });
  });

  describe('processRideCancellationRefund', () => {
    it('processes refund for a cancelled ride', async () => {
      const transaction = createTransactionFixture({ ride_id: 'ride-cancelled-001' });
      vi.mocked(prisma.transaction.findFirst).mockResolvedValue(transaction as any);
      vi.mocked(prisma.transaction.findMany).mockResolvedValue([]);
      vi.mocked(providerManager.refund).mockResolvedValue({
        success: true,
        refundId: 'ref_cancel_001',
        status: 'completed',
        amount: 50.00,
      });
      vi.mocked(prisma.transaction.create).mockResolvedValue({
        id: 'txn-cancel-refund',
        type: 'REFUND',
        status: 'COMPLETED',
      } as any);

      const result = await refundService.processRideCancellationRefund(
        'ride-cancelled-001',
        'rider'
      );

      expect(result).not.toBeNull();
      expect(result?.success).toBe(true);
    });

    it('returns null when no payment found for cancelled ride', async () => {
      vi.mocked(prisma.transaction.findFirst).mockResolvedValue(null);

      const result = await refundService.processRideCancellationRefund(
        'ride-no-payment',
        'rider'
      );

      expect(result).toBeNull();
    });
  });
});
