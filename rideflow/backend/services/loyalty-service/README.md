# Loyalty Service

RideFlow Loyalty and Rewards Program service. This service manages points accumulation, tier progression, gamification features, and reward redemption for riders and drivers.

## Tech Stack

- **Runtime**: Node.js >= 18.0.0
- **Framework**: Express.js
- **Language**: TypeScript
- **Cache**: Redis (ioredis)
- **Message Queue**: Apache Kafka (kafkajs)
- **HTTP Client**: Axios
- **Date Handling**: date-fns
- **Scheduling**: Cron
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
| `JWT_SECRET` | JWT signing secret | - |
| `CORS_ORIGINS` | Allowed CORS origins | `*` |
| `USER_SERVICE_URL` | User service base URL | - |
| `NOTIFICATION_SERVICE_URL` | Notification service base URL | - |

## Getting Started

### Prerequisites

- Node.js 18+
- Redis
- Kafka (for event streaming)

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

## API Endpoints

Base path: `/api/v1/loyalty`

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Health check endpoint |
| `GET` | `/tiers` | Get all loyalty tiers (public) |
| `GET` | `/points/:userId` | Get user points balance |
| `POST` | `/points/earn` | Award points to user |
| `POST` | `/points/ride` | Award points for ride (service-to-service) |
| `POST` | `/points/redeem` | Redeem points for rewards |
| `GET` | `/rewards` | List available rewards |
| `GET` | `/rewards/:userId` | Get user redeemed rewards |
| `GET` | `/tier/:userId` | Get user tier status |
| `GET` | `/benefits/:userId` | Get user benefits (service-to-service) |
| `GET` | `/history/:userId` | Get points history |
| `GET` | `/leaderboard` | Get points leaderboard |

## Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Start development server with hot reload |
| `npm run build` | Build TypeScript to JavaScript |
| `npm start` | Start production server |
| `npm test` | Run tests with Jest |
| `npm run lint` | Run ESLint |
