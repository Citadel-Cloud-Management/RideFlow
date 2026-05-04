# RideFlow Payment System

This document describes the comprehensive payment system implementation for the RideFlow ride-hailing platform.

## Overview

The payment system supports multiple payment providers and methods:

| Provider | Type | Regions | Methods |
|----------|------|---------|---------|
| **Stripe** | Gateway | Global | Cards, Apple Pay, Google Pay, ACH |
| **PayPal** | Gateway | Global | PayPal Wallet, Cards, Venmo (US) |
| **Flutterwave** | Gateway | Africa | Cards, Bank Transfer, Mobile Money, USSD |
| **Paystack** | Gateway | Nigeria | Cards, Bank Transfer, USSD, Mobile Money |
| **Apple IAP** | Native IAP | iOS | App Store subscriptions & consumables |
| **Google Play** | Native IAP | Android | Play Store subscriptions & consumables |

## Architecture

```
┌──────────────────────────────────────────────────────────────┐
│                        Mobile Apps                            │
│    ┌────────────┐    ┌────────────┐    ┌────────────┐       │
│    │  iOS App   │    │ Android App│    │  Web App   │       │
│    │  StoreKit  │    │Play Billing│    │Stripe.js   │       │
│    └─────┬──────┘    └─────┬──────┘    └─────┬──────┘       │
└──────────┼─────────────────┼─────────────────┼───────────────┘
           │                 │                 │
           ▼                 ▼                 ▼
┌──────────────────────────────────────────────────────────────┐
│                      API Gateway                              │
│                   (Authentication, Rate Limiting)             │
└──────────────────────────┬───────────────────────────────────┘
                           │
                           ▼
┌──────────────────────────────────────────────────────────────┐
│                    Payment Service                            │
│  ┌─────────────────────────────────────────────────────────┐ │
│  │                 Unified Payment Service                  │ │
│  │  • Payment orchestration                                 │ │
│  │  • Provider selection                                    │ │
│  │  • Transaction management                                │ │
│  └─────────────────────────┬───────────────────────────────┘ │
│                            │                                  │
│  ┌─────────────────────────┼───────────────────────────────┐ │
│  │              Payment Providers                           │ │
│  │  ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐           │ │
│  │  │ Stripe │ │ PayPal │ │Flutterw│ │Paystack│           │ │
│  │  └────────┘ └────────┘ └────────┘ └────────┘           │ │
│  │  ┌────────┐ ┌────────┐                                  │ │
│  │  │Apple   │ │Google  │                                  │ │
│  │  │IAP     │ │Play    │                                  │ │
│  │  └────────┘ └────────┘                                  │ │
│  └─────────────────────────────────────────────────────────┘ │
└──────────────────────────┬───────────────────────────────────┘
                           │
                           ▼
┌──────────────────────────────────────────────────────────────┐
│                       PostgreSQL                              │
│  • Transactions    • Subscriptions    • Wallets              │
│  • Payment Methods • Plans            • Webhook Events       │
└──────────────────────────────────────────────────────────────┘
```

## Configuration

### Environment Variables

```env
# Stripe
STRIPE_SECRET_KEY=sk_...
STRIPE_PUBLISHABLE_KEY=pk_...
STRIPE_WEBHOOK_SECRET=whsec_...

# PayPal
PAYPAL_CLIENT_ID=...
PAYPAL_CLIENT_SECRET=...
PAYPAL_ENVIRONMENT=sandbox|production
PAYPAL_WEBHOOK_ID=...

# Flutterwave (optional)
FLUTTERWAVE_SECRET_KEY=...
FLUTTERWAVE_PUBLIC_KEY=...
FLUTTERWAVE_ENCRYPTION_KEY=...
FLUTTERWAVE_WEBHOOK_SECRET=...
FLUTTERWAVE_ENABLED=true|false

# Paystack (optional)
PAYSTACK_SECRET_KEY=...
PAYSTACK_PUBLIC_KEY=...
PAYSTACK_ENABLED=true|false

# Apple IAP
APPLE_IAP_ENABLED=true|false
APPLE_BUNDLE_ID=com.rideflow.app
APPLE_SHARED_SECRET=...
APPLE_KEY_ID=...
APPLE_ISSUER_ID=...
APPLE_PRIVATE_KEY=... (base64 encoded)

# Google Play
GOOGLE_PLAY_ENABLED=true|false
GOOGLE_PLAY_PACKAGE_NAME=com.rideflow.app
GOOGLE_PLAY_SERVICE_ACCOUNT_KEY=... (base64 encoded JSON)

# Feature Flags
WALLET_ENABLED=true|false
SUBSCRIPTIONS_ENABLED=true|false
COINS_ENABLED=true|false
```

## API Endpoints

### Payment Methods

```
GET  /api/v1/payments/providers         # Get available providers
GET  /api/v1/payments/methods           # List user's payment methods
POST /api/v1/payments/methods           # Add new payment method
DELETE /api/v1/payments/methods/:id     # Remove payment method
PATCH /api/v1/payments/methods/:id/default  # Set as default
```

### Checkout Sessions

```
POST /api/v1/payments/checkout/one-time    # Create one-time payment
POST /api/v1/payments/checkout/subscription # Create subscription
```

### Payment Intents

```
POST /api/v1/payments/intents           # Create payment intent
POST /api/v1/payments/intents/:id/capture  # Capture authorized payment
POST /api/v1/payments/intents/:id/cancel   # Cancel payment intent
```

### Wallet

```
GET  /api/v1/payments/wallet            # Get wallet balance
POST /api/v1/payments/wallet/topup      # Top up wallet
POST /api/v1/payments/wallet/debit      # Debit from wallet
```

### Coins (Consumables)

```
GET  /api/v1/payments/coins/packages    # Get coin packages
POST /api/v1/payments/coins/purchase    # Purchase coin package
```

### Subscriptions

```
GET  /api/v1/payments/subscriptions/plans    # Get available plans
GET  /api/v1/payments/subscriptions/active   # Get user's active subscription
POST /api/v1/payments/subscriptions/subscribe # Subscribe to plan
POST /api/v1/payments/subscriptions/:id/cancel # Cancel subscription
```

### IAP Validation

```
POST /api/v1/payments/iap/validate      # Validate IAP receipt
```

### Webhooks

```
POST /api/webhooks/stripe      # Stripe webhook handler
POST /api/webhooks/paypal      # PayPal webhook handler
POST /api/webhooks/flutterwave # Flutterwave webhook handler
POST /api/webhooks/paystack    # Paystack webhook handler
POST /api/webhooks/apple       # Apple App Store Server Notifications
POST /api/webhooks/google      # Google Play RTDN (Pub/Sub)
```

## Provider Selection

The system automatically selects the best provider based on:

1. **Region**: African countries use Flutterwave/Paystack, others use Stripe
2. **Platform**: iOS uses Apple IAP for subscriptions, Android uses Google Play
3. **Feature flags**: Providers can be enabled/disabled via environment variables
4. **User preference**: Users can choose their preferred provider where multiple are available

```typescript
// Region-based selection example
const africanCountries = ['NG', 'GH', 'KE', 'ZA', ...];

if (africanCountries.includes(countryCode)) {
  if (countryCode === 'NG') return 'paystack';
  return 'flutterwave';
}
return 'stripe';
```

## Subscription Plans

### Rider Plans

| Plan | Price | Features |
|------|-------|----------|
| **Basic** | Free | Standard service |
| **Premium** | $9.99/mo | 10% discount, 1.5x surge cap, 2 free cancellations |
| **VIP** | $24.99/mo | 20% discount, 1.2x surge cap, 5 free cancellations, priority matching |

### Driver Plans

| Plan | Price | Features |
|------|-------|----------|
| **Basic** | Free | Standard commission |
| **Pro** | $14.99/mo | Reduced commission, priority rides |
| **Elite** | $29.99/mo | Lowest commission, VIP ride access |

## Wallet & Coins

### Wallet
- Cash balance for ride payments
- Top-up via any payment provider
- Automatic deduction for rides

### Coins (Consumables)
- Virtual currency for premium features
- Purchased via IAP or payment providers
- Use cases: Ride boosts, priority matching, gifting

## Webhook Processing

All webhooks are:
- **Idempotent**: Duplicate events are safely ignored
- **Verified**: Signature validation for all providers
- **Logged**: All events stored in `webhook_events` table

### Event Handling

```typescript
// Stripe events
- payment_intent.succeeded → Update transaction status
- customer.subscription.updated → Update subscription
- invoice.payment_failed → Mark subscription past_due

// Apple notifications
- SUBSCRIBED → Activate subscription
- DID_RENEW → Extend subscription period
- DID_FAIL_TO_RENEW → Mark past_due
- EXPIRED → Expire subscription
- REFUND → Process refund

// Google RTDN
- PURCHASED (4) → Activate subscription
- RENEWED (2) → Extend period
- CANCELED (3) → Cancel subscription
- REVOKED (12) → Revoke access
```

## Mobile Integration

### iOS (StoreKit)

```swift
// Using StoreKit 2
let product = try await Product.products(for: ["premium_monthly"])
let result = try await product.first?.purchase()

// Validate with backend
let receipt = try await AppTransaction.shared
api.validateIAPReceipt(receipt: receipt, productId: productId)
```

### Android (Google Play Billing)

```kotlin
// Using BillingClient
val productList = listOf(
    QueryProductDetailsParams.Product.newBuilder()
        .setProductId("premium_monthly")
        .setProductType(BillingClient.ProductType.SUBS)
        .build()
)

billingClient.launchBillingFlow(activity, billingFlowParams)

// Validate with backend
api.validateIAPReceipt(purchaseToken, productId, platform = "android")
```

### React Native

The mobile app includes screens for:
- `PaymentMethodsScreen` - Manage payment methods
- `SubscriptionScreen` - Subscribe/manage plans
- `TopUpWalletScreen` - Add funds to wallet

## Security

### PCI Compliance
- No card data stored on our servers
- All card processing via tokenization
- Provider SDK handles sensitive data

### Webhook Security
- HTTPS only
- Signature verification
- IP allowlisting (optional)

### Data Protection
- Payment tokens encrypted at rest
- Minimal PII stored
- Audit logging for all transactions

## Testing

### Test Cards

**Stripe:**
- Success: `4242 4242 4242 4242`
- Decline: `4000 0000 0000 0002`
- 3DS Required: `4000 0027 6000 3184`

**PayPal:**
- Use sandbox accounts from PayPal Developer Dashboard

**Flutterwave:**
- Test card: `4187 4274 1556 4246`, CVV: 828, PIN: 3310

**Paystack:**
- Test card: `4084 0840 8408 4081`, CVV: 408

### Sandbox/Test Environments

All providers support sandbox mode:
```env
STRIPE_SECRET_KEY=sk_test_...
PAYPAL_ENVIRONMENT=sandbox
FLUTTERWAVE_SECRET_KEY=FLWSECK_TEST-...
PAYSTACK_SECRET_KEY=sk_test_...
```

## Monitoring

### Key Metrics
- Payment success rate
- Average processing time
- Failed payment reasons
- Subscription churn rate
- Revenue by provider

### Alerts
- High failure rate (>5%)
- Webhook processing delays
- Provider API errors

## Support

For payment issues:
1. Check `transactions` table for status
2. Review `webhook_events` for processing
3. Check provider dashboard for details
4. Contact provider support if needed
