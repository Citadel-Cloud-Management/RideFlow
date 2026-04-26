import { PaymentProvider, PaymentProviderInterface, PaymentError } from '../types';
import { BasePaymentProvider, DisabledProvider } from './BaseProvider';
import { StripeProvider, stripeProvider } from './StripeProvider';
import { PayPalProvider, paypalProvider } from './PayPalProvider';
import { FlutterwaveProvider, flutterwaveProvider } from './FlutterwaveProvider';
import { PaystackProvider, paystackProvider } from './PaystackProvider';
import { AppleIAPProvider, appleIAPProvider } from './AppleIAPProvider';
import { GooglePlayProvider, googlePlayProvider } from './GooglePlayProvider';
import { config } from '../config';
import { logger } from '../config/logger';

export {
  BasePaymentProvider,
  DisabledProvider,
  StripeProvider,
  PayPalProvider,
  FlutterwaveProvider,
  PaystackProvider,
  AppleIAPProvider,
  GooglePlayProvider,
};

/**
 * Payment Provider Manager
 * Provides a unified interface for accessing all payment providers
 */
class PaymentProviderManager {
  private providers: Map<PaymentProvider, PaymentProviderInterface>;

  constructor() {
    this.providers = new Map();

    // Register all providers
    this.providers.set(PaymentProvider.stripe, stripeProvider);
    this.providers.set(PaymentProvider.paypal, paypalProvider);
    this.providers.set(PaymentProvider.flutterwave, flutterwaveProvider);
    this.providers.set(PaymentProvider.paystack, paystackProvider);
    this.providers.set(PaymentProvider.apple_iap, appleIAPProvider);
    this.providers.set(PaymentProvider.google_play, googlePlayProvider);

    // Log enabled providers
    const enabledProviders = this.getEnabledProviders();
    logger.info({ providers: enabledProviders }, 'Payment providers initialized');
  }

  /**
   * Get a specific provider
   */
  getProvider(provider: PaymentProvider): PaymentProviderInterface {
    const p = this.providers.get(provider);
    if (!p) {
      throw new PaymentError(`Provider ${provider} not found`, 'PROVIDER_NOT_FOUND');
    }
    return p;
  }

  /**
   * Get Stripe provider (strongly typed)
   */
  get stripe(): StripeProvider {
    return stripeProvider;
  }

  /**
   * Get PayPal provider (strongly typed)
   */
  get paypal(): PayPalProvider {
    return paypalProvider;
  }

  /**
   * Get Flutterwave provider (strongly typed)
   */
  get flutterwave(): FlutterwaveProvider {
    return flutterwaveProvider;
  }

  /**
   * Get Paystack provider (strongly typed)
   */
  get paystack(): PaystackProvider {
    return paystackProvider;
  }

  /**
   * Get Apple IAP provider (strongly typed)
   */
  get appleIAP(): AppleIAPProvider {
    return appleIAPProvider;
  }

  /**
   * Get Google Play provider (strongly typed)
   */
  get googlePlay(): GooglePlayProvider {
    return googlePlayProvider;
  }

  /**
   * Get all enabled providers
   */
  getEnabledProviders(): PaymentProvider[] {
    const enabled: PaymentProvider[] = [];
    this.providers.forEach((provider, name) => {
      if (provider.isEnabled) {
        enabled.push(name);
      }
    });
    return enabled;
  }

  /**
   * Get enabled web/gateway providers (excludes IAP)
   */
  getEnabledGatewayProviders(): PaymentProvider[] {
    return this.getEnabledProviders().filter(
      (p) => p !== PaymentProvider.apple_iap && p !== PaymentProvider.google_play
    );
  }

  /**
   * Get enabled IAP providers
   */
  getEnabledIAPProviders(): PaymentProvider[] {
    return this.getEnabledProviders().filter(
      (p) => p === PaymentProvider.apple_iap || p === PaymentProvider.google_play
    );
  }

  /**
   * Check if a specific provider is enabled
   */
  isProviderEnabled(provider: PaymentProvider): boolean {
    return this.providers.get(provider)?.isEnabled || false;
  }

  /**
   * Get the default/primary provider
   */
  getDefaultProvider(): PaymentProviderInterface {
    // Priority: Stripe > PayPal > Flutterwave > Paystack
    if (stripeProvider.isEnabled) return stripeProvider;
    if (paypalProvider.isEnabled) return paypalProvider;
    if (flutterwaveProvider.isEnabled) return flutterwaveProvider;
    if (paystackProvider.isEnabled) return paystackProvider;

    throw new PaymentError('No payment provider is enabled', 'NO_PROVIDER_AVAILABLE');
  }

  /**
   * Get provider for a specific region/country
   */
  getProviderForRegion(countryCode: string): PaymentProviderInterface {
    // African countries - prefer Flutterwave/Paystack
    const africanCountries = ['NG', 'GH', 'KE', 'ZA', 'UG', 'TZ', 'RW', 'CI', 'SN', 'CM'];

    if (africanCountries.includes(countryCode)) {
      // Nigeria - prefer Paystack
      if (countryCode === 'NG' && paystackProvider.isEnabled) {
        return paystackProvider;
      }
      // Other African countries - prefer Flutterwave
      if (flutterwaveProvider.isEnabled) {
        return flutterwaveProvider;
      }
      if (paystackProvider.isEnabled) {
        return paystackProvider;
      }
    }

    // All other countries - prefer Stripe
    if (stripeProvider.isEnabled) {
      return stripeProvider;
    }

    // Fallback to PayPal
    if (paypalProvider.isEnabled) {
      return paypalProvider;
    }

    return this.getDefaultProvider();
  }

  /**
   * Get IAP provider for a platform
   */
  getIAPProvider(platform: 'ios' | 'android'): AppleIAPProvider | GooglePlayProvider {
    if (platform === 'ios') {
      if (!appleIAPProvider.isEnabled) {
        throw new PaymentError('Apple IAP is not enabled', 'PROVIDER_NOT_ENABLED');
      }
      return appleIAPProvider;
    } else {
      if (!googlePlayProvider.isEnabled) {
        throw new PaymentError('Google Play is not enabled', 'PROVIDER_NOT_ENABLED');
      }
      return googlePlayProvider;
    }
  }

  /**
   * Get provider information for client
   */
  getProvidersInfo(): {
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
  } {
    return {
      gateways: [
        {
          id: PaymentProvider.stripe,
          name: 'Stripe',
          enabled: stripeProvider.isEnabled,
          supportedMethods: ['card', 'apple_pay', 'google_pay', 'ach'],
        },
        {
          id: PaymentProvider.paypal,
          name: 'PayPal',
          enabled: paypalProvider.isEnabled,
          supportedMethods: ['paypal', 'card', 'venmo'],
        },
        {
          id: PaymentProvider.flutterwave,
          name: 'Flutterwave',
          enabled: flutterwaveProvider.isEnabled,
          supportedMethods: ['card', 'bank_transfer', 'mobile_money', 'ussd'],
        },
        {
          id: PaymentProvider.paystack,
          name: 'Paystack',
          enabled: paystackProvider.isEnabled,
          supportedMethods: ['card', 'bank_transfer', 'ussd', 'mobile_money'],
        },
      ],
      iap: {
        ios: appleIAPProvider.isEnabled,
        android: googlePlayProvider.isEnabled,
      },
    };
  }
}

// Export singleton instance
export const providerManager = new PaymentProviderManager();

// Export individual provider instances
export {
  stripeProvider,
  paypalProvider,
  flutterwaveProvider,
  paystackProvider,
  appleIAPProvider,
  googlePlayProvider,
};
