# Subscription Service

RideFlow Subscription Service for managing rider and driver subscription plans with Stripe Billing integration. This service handles plan management, subscription lifecycle, billing, and benefits tracking.

## Tech Stack

- **Runtime**: Node.js >= 18.0.0
- **Framework**: Express.js
- **Language**: TypeScript
- **Cache**: Redis (ioredis)
- **Message Queue**: Apache Kafka (kafkajs)
- **Payments**: Stripe
- **HTTP Client**: Axios
- **Date Handling**: date-fns
- **Validation**: Zod
- **Logging**: Pino
- **Security**: Helmet, JWT

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Service port | `3000` |
| `NODE_ENV` | Environment (development/production) | `development` |
| `REDIS_URL` | Redis connection string | `redis://localhost:6379` |
| `KAFKA_BROKERS` | Comma-separated Kafka broker addresses | `localhost:9092` |
| `STRIPE_SECRET_KEY` | Stripe secret API key | - |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret | - |
| `STRIPE_PUBLISHABLE_KEY` | Stripe publishable key | - |
| `JWT_SECRET` | JWT signing secret | - |
| `INTERNAL_API_KEY` | API key for service-to-service auth | - |
| `CORS_ORIGINS` | Allowed CORS origins | `*` |

## Getting Started

### Prerequisites

- Node.js 18+
- Redis
- Kafka (for event streaming)
- Stripe account

### Installation

```bash
# Install dependencies
npm install

# Start development server
npm run dev
```

### Production

```bash
# Build the application
npm run build

# Start production server
npm start
```

### Stripe Webhook Setup

Configure your Stripe webhook endpoint to point to `/webhooks/stripe` and include the following events:
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `invoice.paid`
- `invoice.payment_failed`

## API Endpoints

Base path: `/api/v1/subscriptions`

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Health check endpoint |
| `GET` | `/plans` | List all subscription plans (public) |
| `GET` | `/plans/:planId` | Get plan details (public) |
| `POST` | `/subscribe` | Subscribe to a plan |
| `GET` | `/current` | Get current subscription |
| `POST` | `/cancel` | Cancel subscription |
| `POST` | `/reactivate` | Reactivate cancelled subscription |
| `POST` | `/upgrade` | Upgrade subscription plan |
| `POST` | `/downgrade` | Downgrade subscription plan |
| `GET` | `/benefits` | Get subscription benefits |
| `GET` | `/benefits/:userId` | Check user benefits (service-to-service) |
| `GET` | `/billing/history` | Get billing history |
| `POST` | `/billing/payment-method` | Update payment method |
| `POST` | `/webhooks/stripe` | Stripe webhook endpoint |

## Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Start development server with hot reload |
| `npm run build` | Build TypeScript to JavaScript |
| `npm start` | Start production server |
| `npm test` | Run tests with Jest |
| `npm run lint` | Run ESLint |
