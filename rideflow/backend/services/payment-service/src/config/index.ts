import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'staging', 'production']).default('development'),
  PORT: z.string().default('3004'),
  SERVICE_NAME: z.string().default('payment-service'),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),

  DATABASE_URL: z.string(),
  REDIS_URL: z.string().default('redis://localhost:6379'),

  KAFKA_BROKERS: z.string().default('localhost:9092'),
  KAFKA_CLIENT_ID: z.string().default('payment-service'),

  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),

  PAYMENT_ENCRYPTION_KEY: z
    .string()
    .optional()
    .refine(
      (val) => {
        const isProduction = process.env.NODE_ENV === 'production';
        if (isProduction && !val) {
          return false;
        }
        return true;
      },
      { message: 'PAYMENT_ENCRYPTION_KEY is required in production' }
    )
    .refine(
      (val) => {
        const isProduction = process.env.NODE_ENV === 'production';
        if (isProduction && val && !/^[0-9a-fA-F]{64}$/.test(val)) {
          return false;
        }
        return true;
      },
      { message: 'PAYMENT_ENCRYPTION_KEY must be exactly 64 hexadecimal characters in production' }
    ),

  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_PUBLISHABLE_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_CONNECT_CLIENT_ID: z.string().optional(),

  PAYPAL_ENABLED: z.string().default('false'),
  PAYPAL_CLIENT_ID: z.string().optional(),
  PAYPAL_CLIENT_SECRET: z.string().optional(),
  PAYPAL_WEBHOOK_ID: z.string().optional(),
  PAYPAL_MODE: z.enum(['sandbox', 'live']).default('sandbox'),

  BRAINTREE_ENABLED: z.string().default('false'),
  BRAINTREE_MERCHANT_ID: z.string().optional(),
  BRAINTREE_PUBLIC_KEY: z.string().optional(),
  BRAINTREE_PRIVATE_KEY: z.string().optional(),
  BRAINTREE_ENVIRONMENT: z.enum(['sandbox', 'production']).default('sandbox'),

  FLUTTERWAVE_ENABLED: z.string().default('false'),
  FLUTTERWAVE_SECRET_KEY: z.string().optional(),
  FLUTTERWAVE_PUBLIC_KEY: z.string().optional(),
  FLUTTERWAVE_ENCRYPTION_KEY: z.string().optional(),
  FLUTTERWAVE_WEBHOOK_SECRET: z.string().optional(),

  PAYSTACK_ENABLED: z.string().default('false'),
  PAYSTACK_SECRET_KEY: z.string().optional(),
  PAYSTACK_PUBLIC_KEY: z.string().optional(),
  PAYSTACK_WEBHOOK_SECRET: z.string().optional(),

  APPLE_IAP_ENABLED: z.string().default('false'),
  APPLE_SHARED_SECRET: z.string().optional(),
  APPLE_BUNDLE_ID: z.string().optional(),
  APPLE_ISSUER_ID: z.string().optional(),
  APPLE_KEY_ID: z.string().optional(),
  APPLE_PRIVATE_KEY: z.string().optional(),
  APPLE_ENVIRONMENT: z.enum(['sandbox', 'production']).default('sandbox'),

  GOOGLE_PLAY_ENABLED: z.string().default('false'),
  GOOGLE_PLAY_PACKAGE_NAME: z.string().optional(),
  GOOGLE_SERVICE_ACCOUNT_KEY: z.string().optional(),
  GOOGLE_RTDN_TOPIC: z.string().optional(),

  PLATFORM_FEE_PERCENT: z.string().default('20'),
  CANCELLATION_FEE: z.string().default('5'),
  DEFAULT_CURRENCY: z.string().default('USD'),

  TAX_ENABLED: z.string().default('false'),
  TAX_RATE_DEFAULT: z.string().default('0'),

  WEBHOOK_BASE_URL: z.string().optional(),

  FEATURE_WALLET_TOPUP: z.string().default('true'),
  FEATURE_SUBSCRIPTIONS: z.string().default('true'),
  FEATURE_COINS: z.string().default('true'),
});

const env = envSchema.parse(process.env);

export const config = {
  env: env.NODE_ENV,
  isDev: env.NODE_ENV === 'development',
  isProd: env.NODE_ENV === 'production',

  server: {
    port: parseInt(env.PORT, 10),
    serviceName: env.SERVICE_NAME,
    corsOrigins: env.CORS_ORIGINS.split(','),
    jwtSecret: env.JWT_SECRET,
  },

  database: {
    url: env.DATABASE_URL,
    redisUrl: env.REDIS_URL,
  },

  kafka: {
    brokers: env.KAFKA_BROKERS.split(','),
    clientId: env.KAFKA_CLIENT_ID,
  },

  security: {
    paymentEncryptionKey: env.PAYMENT_ENCRYPTION_KEY,
  },

  stripe: {
    enabled: !!env.STRIPE_SECRET_KEY,
    secretKey: env.STRIPE_SECRET_KEY || '',
    publishableKey: env.STRIPE_PUBLISHABLE_KEY || '',
    webhookSecret: env.STRIPE_WEBHOOK_SECRET || '',
    connectClientId: env.STRIPE_CONNECT_CLIENT_ID,
  },

  paypal: {
    enabled: env.PAYPAL_ENABLED === 'true',
    clientId: env.PAYPAL_CLIENT_ID || '',
    clientSecret: env.PAYPAL_CLIENT_SECRET || '',
    webhookId: env.PAYPAL_WEBHOOK_ID || '',
    mode: env.PAYPAL_MODE,
  },

  braintree: {
    enabled: env.BRAINTREE_ENABLED === 'true',
    merchantId: env.BRAINTREE_MERCHANT_ID || '',
    publicKey: env.BRAINTREE_PUBLIC_KEY || '',
    privateKey: env.BRAINTREE_PRIVATE_KEY || '',
    environment: env.BRAINTREE_ENVIRONMENT,
  },

  flutterwave: {
    enabled: env.FLUTTERWAVE_ENABLED === 'true',
    secretKey: env.FLUTTERWAVE_SECRET_KEY || '',
    publicKey: env.FLUTTERWAVE_PUBLIC_KEY || '',
    encryptionKey: env.FLUTTERWAVE_ENCRYPTION_KEY || '',
    webhookSecret: env.FLUTTERWAVE_WEBHOOK_SECRET || '',
  },

  paystack: {
    enabled: env.PAYSTACK_ENABLED === 'true',
    secretKey: env.PAYSTACK_SECRET_KEY || '',
    publicKey: env.PAYSTACK_PUBLIC_KEY || '',
    webhookSecret: env.PAYSTACK_WEBHOOK_SECRET || '',
  },

  appleIap: {
    enabled: env.APPLE_IAP_ENABLED === 'true',
    sharedSecret: env.APPLE_SHARED_SECRET || '',
    bundleId: env.APPLE_BUNDLE_ID || '',
    issuerId: env.APPLE_ISSUER_ID || '',
    keyId: env.APPLE_KEY_ID || '',
    privateKey: env.APPLE_PRIVATE_KEY || '',
    environment: env.APPLE_ENVIRONMENT,
    isSandbox: env.APPLE_ENVIRONMENT === 'sandbox',
  },

  googlePlay: {
    enabled: env.GOOGLE_PLAY_ENABLED === 'true',
    packageName: env.GOOGLE_PLAY_PACKAGE_NAME || '',
    serviceAccountKey: env.GOOGLE_SERVICE_ACCOUNT_KEY || '',
    rtdnTopic: env.GOOGLE_RTDN_TOPIC || '',
  },

  fees: {
    platformFeePercent: parseFloat(env.PLATFORM_FEE_PERCENT) / 100,
    cancellationFee: parseFloat(env.CANCELLATION_FEE),
  },

  currency: {
    default: env.DEFAULT_CURRENCY,
  },

  tax: {
    enabled: env.TAX_ENABLED === 'true',
    defaultRate: parseFloat(env.TAX_RATE_DEFAULT) / 100,
  },

  // Fraud service integration
  fraudServiceUrl: process.env.FRAUD_SERVICE_URL || 'http://localhost:3006',
  fraudServiceApiKey: process.env.FRAUD_SERVICE_API_KEY,

  webhooks: {
    baseUrl: env.WEBHOOK_BASE_URL || '',
  },

  features: {
    walletTopup: env.FEATURE_WALLET_TOPUP === 'true',
    subscriptions: env.FEATURE_SUBSCRIPTIONS === 'true',
    coins: env.FEATURE_COINS === 'true',
  },

  hasAnyGateway(): boolean {
    return (
      this.stripe.enabled ||
      this.paypal.enabled ||
      this.braintree.enabled ||
      this.flutterwave.enabled ||
      this.paystack.enabled
    );
  },

  getEnabledGateways(): string[] {
    const gateways: string[] = [];
    if (this.stripe.enabled) gateways.push('stripe');
    if (this.paypal.enabled) gateways.push('paypal');
    if (this.braintree.enabled) gateways.push('braintree');
    if (this.flutterwave.enabled) gateways.push('flutterwave');
    if (this.paystack.enabled) gateways.push('paystack');
    if (this.appleIap.enabled) gateways.push('apple_iap');
    if (this.googlePlay.enabled) gateways.push('google_play');
    return gateways;
  },
} as const;

export type Config = typeof config;
