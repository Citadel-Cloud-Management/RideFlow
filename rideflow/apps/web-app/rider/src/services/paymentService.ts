import api from './api';

// =============================================================================
// Types
// =============================================================================

export type PaymentMethodType = 'card' | 'bank_account' | 'wallet' | 'cash';

export interface PaymentMethod {
  id: string;
  type: PaymentMethodType;
  isDefault: boolean;
  lastFour?: string;
  brand?: string;
  expMonth?: number;
  expYear?: number;
  bankName?: string;
}

export interface Wallet {
  id: string;
  balance: number;
  currency: string;
}

export interface Transaction {
  id: string;
  type: 'ride_payment' | 'wallet_topup' | 'refund' | 'tip';
  amount: number;
  currency: string;
  status: 'pending' | 'completed' | 'failed' | 'refunded';
  description: string;
  rideId?: string;
  paymentMethodId?: string;
  createdAt: string;
}

export interface PromoCode {
  code: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minFare?: number;
  maxDiscount?: number;
  expiresAt: string;
  usageLimit?: number;
  usedCount: number;
}

// =============================================================================
// Payment Service
// =============================================================================

class PaymentService {
  /**
   * Get user's payment methods
   */
  async getPaymentMethods(): Promise<PaymentMethod[]> {
    const response = await api.get('/payments/methods');
    return response.data.methods || response.data || [];
  }

  /**
   * Add a new card
   */
  async addCard(params: {
    token: string; // Stripe token or similar
  }): Promise<PaymentMethod> {
    const response = await api.post('/payments/methods/card', params);
    return response.data.method || response.data;
  }

  /**
   * Delete a payment method
   */
  async deletePaymentMethod(methodId: string): Promise<void> {
    await api.delete(`/payments/methods/${methodId}`);
  }

  /**
   * Set default payment method
   */
  async setDefaultPaymentMethod(methodId: string): Promise<void> {
    await api.patch(`/payments/methods/${methodId}/default`);
  }

  /**
   * Get wallet balance
   */
  async getWallet(): Promise<Wallet> {
    const response = await api.get('/payments/wallet');
    return response.data.wallet || response.data;
  }

  /**
   * Top up wallet
   */
  async topUpWallet(params: {
    amount: number;
    paymentMethodId: string;
  }): Promise<{ transactionId: string; newBalance: number }> {
    const response = await api.post('/payments/wallet/topup', params);
    return response.data;
  }

  /**
   * Get transaction history
   */
  async getTransactions(params?: {
    page?: number;
    limit?: number;
    type?: string;
  }): Promise<{
    transactions: Transaction[];
    total: number;
    page: number;
    limit: number;
  }> {
    const response = await api.get('/payments/transactions', { params });
    return response.data;
  }

  /**
   * Validate promo code
   */
  async validatePromoCode(code: string): Promise<PromoCode> {
    const response = await api.post('/payments/promo/validate', { code });
    return response.data.promo || response.data;
  }

  /**
   * Apply promo code to a ride
   */
  async applyPromoCode(rideId: string, code: string): Promise<{
    discount: number;
    newFare: number;
  }> {
    const response = await api.post(`/rides/${rideId}/promo`, { code });
    return response.data;
  }

  /**
   * Get available promo codes
   */
  async getAvailablePromoCodes(): Promise<PromoCode[]> {
    const response = await api.get('/payments/promo/available');
    return response.data.promoCodes || response.data || [];
  }
}

export const paymentService = new PaymentService();
export default paymentService;
