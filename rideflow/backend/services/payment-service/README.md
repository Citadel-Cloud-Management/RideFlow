# Payment Service

## Overview
The Payment Service handles all payment operations for the RideFlow platform including payment method management, transaction processing, wallets, refunds, tips, and driver earnings. It integrates with multiple payment providers (Paystack, Flutterwave) and manages the complete payment lifecycle with PCI DSS compliance considerations.

## Tech Stack
- Runtime: Node.js 20+
- Framework: Express.js
- Language: TypeScript
- Database: PostgreSQL
- ORM: Prisma
- Cache: Redis
- Message Broker: Kafka

## Dependencies

### Internal Services
None - Payment Service is called by other services but doesn't make outbound calls

### External APIs
- **Paystack** - Primary payment gateway (Nigeria)
- **Flutterwave** - Alternative payment gateway (Africa)

## Environment Variables

| Variable | Required | Description | Example |
|----------|----------|-------------|---------|
| NODE_ENV | Yes | Environment mode | development |
| PORT | Yes | Service port | 3004 |
| SERVICE_NAME | Yes | Service name | payment-service |
| CORS_ORIGINS | Yes | Allowed CORS origins | http://localhost:3000 |
| DATABASE_URL | Yes | PostgreSQL connection | postgresql://rideflow:password@localhost:5432/rideflow_payments |
| REDIS_URL | Yes | Redis connection URL | redis://localhost:6379 |
| KAFKA_BROKERS | No | Kafka brokers | localhost:9092 |
| KAFKA_CLIENT_ID | No | Kafka client ID | payment-service |
| JWT_SECRET | Yes | JWT verification secret | your-jwt-secret |
| PAYMENT_ENCRYPTION_KEY | Yes | Payment token encryption key (32 bytes hex) | 64-char-hex-string |
| PAYSTACK_SECRET_KEY | Yes | Paystack secret key | sk_test_xxx |
| PAYSTACK_PUBLIC_KEY | Yes | Paystack public key | pk_test_xxx |
| FLUTTERWAVE_SECRET_KEY | No | Flutterwave secret key | FLWSECK_TEST-xxx |
| FLUTTERWAVE_PUBLIC_KEY | No | Flutterwave public key | FLWPUBK_TEST-xxx |
| PLATFORM_FEE_PERCENT | Yes | Platform fee percentage | 20 |
| CANCELLATION_FEE | Yes | Cancellation fee (NGN) | 200 |

## API Endpoints

### Payment Methods

| Method | Path | Description | Auth Required |
|--------|------|-------------|---------------|
| GET | /api/v1/health | Health check | No |
| GET | /api/v1/payments/users/:userId/payment-method | Verify payment method | Yes |
| GET | /api/v1/payments/users/:userId/methods | Get payment methods | Yes |
| POST | /api/v1/payments/users/:userId/methods | Add payment method | Yes |
| DELETE | /api/v1/payments/users/:userId/methods/:methodId | Delete payment method | Yes |

### Wallet

| Method | Path | Description | Auth Required |
|--------|------|-------------|---------------|
| GET | /api/v1/payments/wallets/:userId/balance | Get wallet balance | Yes |

### Transactions

| Method | Path | Description | Auth Required |
|--------|------|-------------|---------------|
| POST | /api/v1/payments/authorize | Authorize payment (pre-auth) | Yes |
| POST | /api/v1/payments/capture | Capture authorized payment | Yes |
| POST | /api/v1/payments/void | Void authorization | Yes |
| POST | /api/v1/payments/refund | Process refund | Yes |
| POST | /api/v1/payments/cancellation-fee | Charge cancellation fee | Yes |
| POST | /api/v1/payments/tip | Process tip payment | Yes |

### Driver Earnings

| Method | Path | Description | Auth Required |
|--------|------|-------------|---------------|
| POST | /api/v1/payments/calculate-earnings | Calculate driver earnings | Yes |
| POST | /api/v1/payments/transfer | Transfer to driver | Yes |

### History

| Method | Path | Description | Auth Required |
|--------|------|-------------|---------------|
| GET | /api/v1/payments/users/:userId/history | Get payment history | Yes |

### Webhooks

| Method | Path | Description | Auth Required |
|--------|------|-------------|---------------|
| POST | /api/webhooks/paystack | Paystack webhook | No (signed) |
| POST | /api/webhooks/flutterwave | Flutterwave webhook | No (signed) |

## Events

### Published Events (Kafka)
| Topic | Event | Description |
|-------|-------|-------------|
| payment.events | payment.authorized | Payment pre-authorized |
| payment.events | payment.captured | Payment captured |
| payment.events | payment.completed | Payment completed |
| payment.events | payment.failed | Payment failed |
| payment.events | payment.refunded | Refund processed |
| payment.events | payment.cancelled | Payment cancelled |
| payment.events | tip.processed | Tip payment processed |
| payment.events | driver.earnings.calculated | Driver earnings calculated |
| payment.events | driver.transfer.completed | Transfer to driver completed |

### Consumed Events
| Topic | Event | Handler |
|-------|-------|---------|
| ride.events | ride.completed | Process final payment |
| ride.events | ride.cancelled | Handle cancellation fee |

## Database Schema (Prisma)

### Main Tables
- **payment_methods** - Stored payment methods (tokenized)
  - Types: card, bank_account, mobile_money, wallet
  - Provider tokens stored encrypted

- **transactions** - Payment transactions
  - Types: ride_payment, refund, tip, cancellation_fee, wallet_topup
  - Status: pending, authorized, captured, completed, failed, refunded

- **wallets** - User wallet balances

- **driver_earnings** - Driver earnings records
  - Breakdown: base_fare, platform_fee, net_amount, tip

- **payouts** - Driver payout records

- **promo_codes** - Promotional codes and discounts

## Local Development

```bash
# Install dependencies
npm install

# Copy environment variables
cp .env.example .env

# Run database migrations
npx prisma migrate dev

# Generate Prisma client
npx prisma generate

# Start development server
npm run dev

# Build for production
npm run build

# Start production server
npm start
```

## Testing

```bash
# Run unit tests
npm test

# Run tests with coverage
npm run test:coverage

# Run tests in watch mode
npm test:watch
```

## Payment Flow
1. **Authorization**: Pre-authorize payment before ride starts
2. **Capture**: Capture actual fare after ride completion
3. **Settlement**: Calculate platform fee and driver earnings
4. **Payout**: Transfer earnings to driver account

## Security
- **PCI DSS Compliance**: Never store raw card details
- **Encryption**: Payment tokens encrypted at rest
- **Webhook Validation**: Verify webhook signatures
- **Idempotency**: Prevent duplicate charges

## Webhook Security
- Paystack: Verify signature using secret key
- Flutterwave: Verify signature with webhook hash
- All webhooks logged for audit

## Health Checks
- Endpoint: `GET /api/v1/health`
- Checks: Database connection, payment provider connectivity
- Response: `{ status: 'healthy', service: 'payment-service' }`

## Deployment
- Docker image: `rideflow/payment-service:latest`
- Kubernetes: See `/infrastructure/kubernetes/base/services/payment-service.yaml`
- Requires: PostgreSQL database, Redis, secure key vault for encryption keys
