import axios from 'axios';
import { config } from '../../config/index';
import { logger } from '../../config/logger';

const client = axios.create({
  baseURL: config.services.payment,
  timeout: 15000,
});

export enum PaymentStatus {
  PENDING = 'pending',
  AUTHORIZED = 'authorized',
  CAPTURED = 'captured',
  FAILED = 'failed',
  REFUNDED = 'refunded',
  PARTIALLY_REFUNDED = 'partially_refunded',
}

export enum PaymentMethod {
  CARD = 'card',
  WALLET = 'wallet',
  CASH = 'cash',
  BANK_TRANSFER = 'bank_transfer',
}

export interface PaymentResult {
  transactionId: string;
  status: PaymentStatus;
  amount: number;
  currency: string;
  paymentMethod: PaymentMethod;
  message?: string;
}

// ===========================================
// PAYMENT SERVICE CLIENT
// ===========================================
export const paymentClient = {
  /**
   * Verify user has a valid payment method
   */
  async verifyPaymentMethod(userId: string): Promise<{
    valid: boolean;
    paymentMethod?: PaymentMethod;
    message?: string;
  }> {
    try {
      const response = await client.get(`/api/v1/payments/users/${userId}/payment-method`);
      return {
        valid: response.data.valid,
        paymentMethod: response.data.paymentMethod,
      };
    } catch (error: any) {
      logger.error({ error, userId }, 'Failed to verify payment method');
      if (error.response?.status === 404) {
        return { valid: false, message: 'No payment method on file' };
      }
      throw new Error('Failed to verify payment method');
    }
  },

  /**
   * Validate a specific payment method
   */
  async validatePaymentMethod(userId: string, paymentMethodId: string): Promise<boolean> {
    try {
      const response = await client.get(`/api/v1/payments/users/${userId}/payment-methods/${paymentMethodId}`);
      return response.data.valid === true;
    } catch (error: any) {
      logger.error({ error, userId, paymentMethodId }, 'Failed to validate payment method');
      return false;
    }
  },

  /**
   * Get user's wallet balance
   */
  async getWalletBalance(userId: string): Promise<{
    balance: number;
    currency: string;
  }> {
    try {
      const response = await client.get(`/api/v1/payments/wallets/${userId}/balance`);
      return response.data;
    } catch (error) {
      logger.error({ error, userId }, 'Failed to get wallet balance');
      return { balance: 0, currency: 'NGN' };
    }
  },

  /**
   * Authorize payment for a ride (pre-auth)
   */
  async authorizePayment(params: {
    rideId: string;
    userId: string;
    amount: number;
    currency?: string;
    paymentMethod?: PaymentMethod;
  }): Promise<PaymentResult> {
    try {
      const response = await client.post('/api/v1/payments/authorize', {
        rideId: params.rideId,
        userId: params.userId,
        amount: params.amount,
        currency: params.currency || 'NGN',
        paymentMethod: params.paymentMethod,
      });

      return {
        transactionId: response.data.transactionId,
        status: response.data.status,
        amount: response.data.amount,
        currency: response.data.currency,
        paymentMethod: response.data.paymentMethod,
      };
    } catch (error: any) {
      logger.error({ error, rideId: params.rideId }, 'Failed to authorize payment');

      return {
        transactionId: '',
        status: PaymentStatus.FAILED,
        amount: params.amount,
        currency: params.currency || 'NGN',
        paymentMethod: params.paymentMethod || PaymentMethod.CARD,
        message: error.response?.data?.message || 'Payment authorization failed',
      };
    }
  },

  /**
   * Capture authorized payment after ride completion
   */
  async capturePayment(params: {
    transactionId: string;
    rideId: string;
    finalAmount: number;
  }): Promise<PaymentResult> {
    try {
      const response = await client.post('/api/v1/payments/capture', {
        transactionId: params.transactionId,
        rideId: params.rideId,
        finalAmount: params.finalAmount,
      });

      return {
        transactionId: response.data.transactionId,
        status: response.data.status,
        amount: response.data.amount,
        currency: response.data.currency,
        paymentMethod: response.data.paymentMethod,
      };
    } catch (error: any) {
      logger.error({ error, transactionId: params.transactionId }, 'Failed to capture payment');

      return {
        transactionId: params.transactionId,
        status: PaymentStatus.FAILED,
        amount: params.finalAmount,
        currency: 'NGN',
        paymentMethod: PaymentMethod.CARD,
        message: error.response?.data?.message || 'Payment capture failed',
      };
    }
  },

  /**
   * Void an authorized payment (when ride is cancelled before completion)
   */
  async voidAuthorization(transactionId: string, rideId: string): Promise<boolean> {
    try {
      await client.post('/api/v1/payments/void', {
        transactionId,
        rideId,
      });
      return true;
    } catch (error) {
      logger.error({ error, transactionId, rideId }, 'Failed to void authorization');
      return false;
    }
  },

  /**
   * Process refund for a ride
   */
  async processRefund(params: {
    transactionId: string;
    rideId: string;
    amount: number;
    reason: string;
  }): Promise<{
    success: boolean;
    refundId?: string;
    message?: string;
  }> {
    try {
      const response = await client.post('/api/v1/payments/refund', {
        transactionId: params.transactionId,
        rideId: params.rideId,
        amount: params.amount,
        reason: params.reason,
      });

      return {
        success: true,
        refundId: response.data.refundId,
      };
    } catch (error: any) {
      logger.error({ error, transactionId: params.transactionId }, 'Failed to process refund');
      return {
        success: false,
        message: error.response?.data?.message || 'Refund failed',
      };
    }
  },

  /**
   * Charge cancellation fee
   */
  async chargeCancellationFee(params: {
    rideId: string;
    userId: string;
    amount: number;
    cancelledBy: 'rider' | 'driver';
  }): Promise<PaymentResult> {
    try {
      const response = await client.post('/api/v1/payments/cancellation-fee', params);

      return {
        transactionId: response.data.transactionId,
        status: response.data.status,
        amount: response.data.amount,
        currency: response.data.currency,
        paymentMethod: response.data.paymentMethod,
      };
    } catch (error: any) {
      logger.error({ error, rideId: params.rideId }, 'Failed to charge cancellation fee');

      return {
        transactionId: '',
        status: PaymentStatus.FAILED,
        amount: params.amount,
        currency: 'NGN',
        paymentMethod: PaymentMethod.CARD,
        message: error.response?.data?.message || 'Failed to charge cancellation fee',
      };
    }
  },

  /**
   * Process tip payment
   */
  async processTip(params: {
    rideId: string;
    riderId: string;
    driverId: string;
    amount: number;
  }): Promise<{
    success: boolean;
    transactionId?: string;
    message?: string;
  }> {
    try {
      const response = await client.post('/api/v1/payments/tip', params);

      return {
        success: true,
        transactionId: response.data.transactionId,
      };
    } catch (error: any) {
      logger.error({ error, rideId: params.rideId }, 'Failed to process tip');
      return {
        success: false,
        message: error.response?.data?.message || 'Tip payment failed',
      };
    }
  },

  /**
   * Get driver earnings for a ride
   */
  async calculateDriverEarnings(params: {
    rideId: string;
    fare: number;
    tip?: number;
  }): Promise<{
    grossEarnings: number;
    platformFee: number;
    netEarnings: number;
    tip: number;
    total: number;
  }> {
    try {
      const response = await client.post('/api/v1/payments/calculate-earnings', params);
      return response.data;
    } catch (error) {
      logger.error({ error, rideId: params.rideId }, 'Failed to calculate driver earnings');

      // Fallback calculation (20% platform fee)
      const platformFeePercent = 0.20;
      const platformFee = Math.round(params.fare * platformFeePercent);
      const netEarnings = params.fare - platformFee;
      const tip = params.tip || 0;

      return {
        grossEarnings: params.fare,
        platformFee,
        netEarnings,
        tip,
        total: netEarnings + tip,
      };
    }
  },

  /**
   * Transfer earnings to driver
   */
  async transferToDriver(params: {
    driverId: string;
    rideId: string;
    amount: number;
    breakdown: {
      netEarnings: number;
      tip: number;
    };
  }): Promise<{
    success: boolean;
    transferId?: string;
    message?: string;
  }> {
    try {
      const response = await client.post('/api/v1/payments/transfer', {
        recipientId: params.driverId,
        rideId: params.rideId,
        amount: params.amount,
        type: 'driver_earnings',
        breakdown: params.breakdown,
      });

      return {
        success: true,
        transferId: response.data.transferId,
      };
    } catch (error: any) {
      logger.error({ error, driverId: params.driverId }, 'Failed to transfer to driver');
      return {
        success: false,
        message: error.response?.data?.message || 'Transfer failed',
      };
    }
  },

  /**
   * Get payment history for a user
   */
  async getPaymentHistory(userId: string, params?: {
    limit?: number;
    offset?: number;
    startDate?: Date;
    endDate?: Date;
  }): Promise<{
    transactions: Array<{
      id: string;
      rideId: string;
      amount: number;
      status: PaymentStatus;
      paymentMethod: PaymentMethod;
      createdAt: Date;
    }>;
    total: number;
  }> {
    try {
      const response = await client.get(`/api/v1/payments/users/${userId}/history`, {
        params: {
          limit: params?.limit || 20,
          offset: params?.offset || 0,
          startDate: params?.startDate?.toISOString(),
          endDate: params?.endDate?.toISOString(),
        },
      });

      return {
        transactions: response.data.transactions.map((t: any) => ({
          ...t,
          createdAt: new Date(t.createdAt),
        })),
        total: response.data.total,
      };
    } catch (error) {
      logger.error({ error, userId }, 'Failed to get payment history');
      return { transactions: [], total: 0 };
    }
  },

  /**
   * Apply promo code to payment
   */
  async applyPromoCode(params: {
    code: string;
    userId: string;
    amount: number;
  }): Promise<{
    valid: boolean;
    discount: number;
    finalAmount: number;
    message?: string;
  }> {
    try {
      const response = await client.post('/api/v1/payments/promo/apply', params);
      return {
        valid: true,
        discount: response.data.discount,
        finalAmount: response.data.finalAmount,
      };
    } catch (error: any) {
      logger.error({ error, code: params.code }, 'Failed to apply promo code');
      return {
        valid: false,
        discount: 0,
        finalAmount: params.amount,
        message: error.response?.data?.message || 'Invalid promo code',
      };
    }
  },

  /**
   * Check if payment method supports recurring charges
   */
  async supportsRecurring(userId: string): Promise<boolean> {
    try {
      const response = await client.get(`/api/v1/payments/users/${userId}/recurring-support`);
      return response.data.supported;
    } catch (error) {
      logger.error({ error, userId }, 'Failed to check recurring support');
      return false;
    }
  },
};
