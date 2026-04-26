import { api } from './api';
import { Platform } from 'react-native';

// =============================================================================
// Types
// =============================================================================

export type PaymentProvider = 'stripe' | 'paypal' | 'flutterwave' | 'paystack' | 'apple_iap' | 'google_play' | 'wallet';

export type PaymentMethodType = 'card' | 'bank_account' | 'paypal' | 'apple_pay' | 'google_pay' | 'mobile_money' | 'wallet';

export interface PaymentMethod {
  id: string;
  type: PaymentMethodType;
  provider: PaymentProvider;
  lastFour?: string;
  brand?: string;
  expMonth?: number;
  expYear?: number;
  bankName?: string;
  isDefault: boolean;
}

export interface Wallet {
  id: string;
  balance: number;
  currency: string;
  coins: number;
  bonusCoins: number;
}

export interface CoinPackage {
  id: string;
  name: string;
  coins: number;
  bonusCoins: number;
  price: number;
  currency: string;
  discountPercent?: number;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  description?: string;
  tier: string;
  price: number;
  currency: string;
  billingInterval: 'monthly' | 'yearly' | 'weekly';
  features: Record<string, any>;
  stripePriceId?: string;
  appleProductId?: string;
  googleProductId?: string;
}

export interface ActiveSubscription {
  id: string;
  planId: string;
  status: string;
  provider: PaymentProvider;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
}

export interface PaymentSession {
  sessionId: string;
  sessionUrl?: string;
  clientSecret?: string;
  provider: PaymentProvider;
}

export interface ProvidersInfo {
  gateways: Array<{
    id: PaymentProvider;
    name: string;
    enabled: boolean;
    supportedMethods: string[];
  }>;
  iap: {
    ios: boolean;
    android: boolean;
  };
}

// =============================================================================
// Payment Service
// =============================================================================

class PaymentService {
  /**
   * Get available payment providers
   */
  async getProviders(): Promise<ProvidersInfo> {
    const response = await api.get('/payments/providers');
    return response.data;
  }

  /**
   * Get user's payment methods
   */
  async getPaymentMethods(): Promise<PaymentMethod[]> {
    const response = await api.get('/payments/methods');
    return response.data;
  }

  /**
   * Add a new payment method
   */
  async addPaymentMethod(params: {
    type: PaymentMethodType;
    provider: PaymentProvider;
    token?: string;
    returnUrl?: string;
  }): Promise<PaymentMethod> {
    const response = await api.post('/payments/methods', params);
    return response.data;
  }

  /**
   * Delete a payment method
   */
  async deletePaymentMethod(methodId: string): Promise<void> {
    await api.delete(`/payments/methods/${methodId}`);
  }

  /**
   * Set a payment method as default
   */
  async setDefaultPaymentMethod(methodId: string): Promise<void> {
    await api.patch(`/payments/methods/${methodId}/default`);
  }

  // =============================================================================
  // Wallet Operations
  // =============================================================================

  /**
   * Get user's wallet
   */
  async getWallet(): Promise<Wallet> {
    const response = await api.get('/payments/wallet');
    return response.data;
  }

  /**
   * Top up wallet using a payment method
   */
  async topUpWallet(params: {
    amount: number;
    currency?: string;
    paymentMethodId?: string;
    provider?: PaymentProvider;
  }): Promise<PaymentSession> {
    const response = await api.post('/payments/wallet/topup', params);
    return response.data;
  }

  // =============================================================================
  // Coins (Consumables)
  // =============================================================================

  /**
   * Get available coin packages
   */
  async getCoinPackages(): Promise<CoinPackage[]> {
    const response = await api.get('/payments/coins/packages');
    return response.data;
  }

  /**
   * Purchase a coin package
   */
  async purchaseCoinPackage(params: {
    packageId: string;
    provider: PaymentProvider;
    paymentMethodId?: string;
  }): Promise<PaymentSession> {
    const response = await api.post('/payments/coins/purchase', params);
    return response.data;
  }

  // =============================================================================
  // Subscriptions
  // =============================================================================

  /**
   * Get available subscription plans
   */
  async getSubscriptionPlans(userType: 'rider' | 'driver' = 'rider'): Promise<SubscriptionPlan[]> {
    const response = await api.get('/payments/subscriptions/plans', {
      params: { userType },
    });
    return response.data;
  }

  /**
   * Get user's active subscription
   */
  async getActiveSubscription(): Promise<ActiveSubscription | null> {
    const response = await api.get('/payments/subscriptions/active');
    return response.data;
  }

  /**
   * Subscribe to a plan
   */
  async subscribe(params: {
    planId: string;
    provider: PaymentProvider;
    paymentMethodId?: string;
    returnUrl?: string;
    cancelUrl?: string;
  }): Promise<PaymentSession> {
    const response = await api.post('/payments/subscriptions/subscribe', params);
    return response.data;
  }

  /**
   * Cancel subscription
   */
  async cancelSubscription(subscriptionId: string, cancelImmediately?: boolean): Promise<void> {
    await api.post(`/payments/subscriptions/${subscriptionId}/cancel`, {
      cancelImmediately,
    });
  }

  // =============================================================================
  // IAP (In-App Purchases)
  // =============================================================================

  /**
   * Validate an IAP receipt
   */
  async validateIAPReceipt(params: {
    receipt: string;
    productId: string;
    platform?: 'ios' | 'android';
    isSubscription?: boolean;
  }): Promise<{
    valid: boolean;
    transactionId?: string;
    expirationDate?: string;
  }> {
    const platform = params.platform || (Platform.OS === 'ios' ? 'ios' : 'android');
    const response = await api.post('/payments/iap/validate', {
      ...params,
      platform,
    });
    return response.data;
  }

  // =============================================================================
  // Provider-Specific Methods
  // =============================================================================

  /**
   * Create Stripe Setup Intent (for adding cards)
   */
  async createStripeSetupIntent(): Promise<{
    setupIntentId: string;
    clientSecret: string;
  }> {
    const response = await api.post('/payments/stripe/setup-intent');
    return response.data;
  }

  /**
   * Create Stripe Billing Portal session
   */
  async createStripeBillingPortal(returnUrl: string): Promise<{ url: string }> {
    const response = await api.post('/payments/stripe/billing-portal', { returnUrl });
    return response.data;
  }

  /**
   * Initialize Flutterwave payment
   */
  async initFlutterwavePayment(params: {
    amount: number;
    email: string;
    name: string;
    phone?: string;
    redirectUrl: string;
  }): Promise<{ paymentLink: string; reference: string }> {
    const response = await api.post('/payments/flutterwave/init', params);
    return response.data;
  }

  /**
   * Initialize Paystack payment
   */
  async initPaystackPayment(params: {
    amount: number;
    email: string;
    callbackUrl: string;
  }): Promise<{ authorizationUrl: string; accessCode: string; reference: string }> {
    const response = await api.post('/payments/paystack/init', params);
    return response.data;
  }

  /**
   * Get PayPal client token
   */
  async getPayPalClientToken(): Promise<{ clientToken: string }> {
    const response = await api.post('/payments/paypal/client-token');
    return response.data;
  }

  // =============================================================================
  // Transaction History
  // =============================================================================

  /**
   * Get payment transaction history
   */
  async getTransactions(params?: {
    limit?: number;
    offset?: number;
    type?: string;
  }): Promise<{
    transactions: Array<{
      id: string;
      type: string;
      amount: number;
      currency: string;
      status: string;
      description?: string;
      createdAt: string;
    }>;
    total: number;
  }> {
    const response = await api.get('/payments/transactions', { params });
    return response.data;
  }
}

export const paymentService = new PaymentService();
