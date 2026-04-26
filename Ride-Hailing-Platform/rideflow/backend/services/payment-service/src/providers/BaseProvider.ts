import {
  PaymentProviderInterface,
  PaymentProvider,
  CreatePaymentMethodParams,
  PaymentMethodResult,
  CreatePaymentIntentParams,
  PaymentIntentResult,
  CaptureResult,
  CreateRefundParams,
  RefundResult,
  CreateSubscriptionParams,
  SubscriptionResult,
  UpdateSubscriptionParams,
  CreateCheckoutSessionParams,
  CheckoutSessionResult,
  WebhookEvent,
  WebhookHandlerResult,
  CreateCustomerParams,
  CustomerResult,
  PaymentError,
  ProviderNotEnabledError,
} from '../types';
import { logger } from '../config/logger';

/**
 * Base class for all payment providers.
 * Provides common functionality and enforces the provider interface.
 */
export abstract class BasePaymentProvider implements PaymentProviderInterface {
  abstract readonly name: PaymentProvider;
  abstract readonly isEnabled: boolean;

  protected logger = logger.child({ provider: this.constructor.name });

  /**
   * Check if provider is enabled, throw if not
   */
  protected ensureEnabled(): void {
    if (!this.isEnabled) {
      throw new ProviderNotEnabledError(this.name);
    }
  }

  /**
   * Wrap provider calls with error handling and logging
   */
  protected async withErrorHandling<T>(
    operation: string,
    fn: () => Promise<T>
  ): Promise<T> {
    this.ensureEnabled();
    const startTime = Date.now();

    try {
      this.logger.debug({ operation }, `Starting ${operation}`);
      const result = await fn();
      const duration = Date.now() - startTime;
      this.logger.info({ operation, duration }, `Completed ${operation}`);
      return result;
    } catch (error: any) {
      const duration = Date.now() - startTime;
      this.logger.error(
        { operation, duration, error: error.message, code: error.code },
        `Failed ${operation}`
      );
      throw this.normalizeError(error);
    }
  }

  /**
   * Normalize provider-specific errors to our PaymentError type
   */
  protected abstract normalizeError(error: any): PaymentError;

  // Abstract methods that must be implemented by each provider
  abstract createPaymentMethod(params: CreatePaymentMethodParams): Promise<PaymentMethodResult>;
  abstract deletePaymentMethod(providerToken: string): Promise<void>;
  abstract createPaymentIntent(params: CreatePaymentIntentParams): Promise<PaymentIntentResult>;
  abstract capturePayment(paymentIntentId: string, amount?: number): Promise<CaptureResult>;
  abstract cancelPayment(paymentIntentId: string): Promise<void>;
  abstract createRefund(params: CreateRefundParams): Promise<RefundResult>;
  abstract createSubscription(params: CreateSubscriptionParams): Promise<SubscriptionResult>;
  abstract cancelSubscription(subscriptionId: string, cancelImmediately?: boolean): Promise<void>;
  abstract updateSubscription(subscriptionId: string, params: UpdateSubscriptionParams): Promise<SubscriptionResult>;
  abstract createCheckoutSession(params: CreateCheckoutSessionParams): Promise<CheckoutSessionResult>;
  abstract verifyWebhook(payload: string | Buffer, signature: string): Promise<WebhookEvent>;
  abstract handleWebhook(event: WebhookEvent): Promise<WebhookHandlerResult>;
  abstract createCustomer(params: CreateCustomerParams): Promise<CustomerResult>;
  abstract getCustomer(customerId: string): Promise<CustomerResult | null>;
}

/**
 * Stub provider for disabled gateways.
 * Throws ProviderNotEnabledError for all operations.
 */
export class DisabledProvider extends BasePaymentProvider {
  readonly name: PaymentProvider;
  readonly isEnabled = false;

  constructor(name: PaymentProvider) {
    super();
    this.name = name;
  }

  protected normalizeError(error: any): PaymentError {
    return new PaymentError(error.message, 'PROVIDER_DISABLED', this.name);
  }

  async createPaymentMethod(): Promise<PaymentMethodResult> {
    throw new ProviderNotEnabledError(this.name);
  }

  async deletePaymentMethod(): Promise<void> {
    throw new ProviderNotEnabledError(this.name);
  }

  async createPaymentIntent(): Promise<PaymentIntentResult> {
    throw new ProviderNotEnabledError(this.name);
  }

  async capturePayment(): Promise<CaptureResult> {
    throw new ProviderNotEnabledError(this.name);
  }

  async cancelPayment(): Promise<void> {
    throw new ProviderNotEnabledError(this.name);
  }

  async createRefund(): Promise<RefundResult> {
    throw new ProviderNotEnabledError(this.name);
  }

  async createSubscription(): Promise<SubscriptionResult> {
    throw new ProviderNotEnabledError(this.name);
  }

  async cancelSubscription(): Promise<void> {
    throw new ProviderNotEnabledError(this.name);
  }

  async updateSubscription(): Promise<SubscriptionResult> {
    throw new ProviderNotEnabledError(this.name);
  }

  async createCheckoutSession(): Promise<CheckoutSessionResult> {
    throw new ProviderNotEnabledError(this.name);
  }

  async verifyWebhook(): Promise<WebhookEvent> {
    throw new ProviderNotEnabledError(this.name);
  }

  async handleWebhook(): Promise<WebhookHandlerResult> {
    throw new ProviderNotEnabledError(this.name);
  }

  async createCustomer(): Promise<CustomerResult> {
    throw new ProviderNotEnabledError(this.name);
  }

  async getCustomer(): Promise<CustomerResult | null> {
    throw new ProviderNotEnabledError(this.name);
  }
}
