# Driver Finance Service

Driver financial services for the RideFlow platform. This service manages instant pay, loans, savings programs, and earnings tracking for drivers.

## Tech Stack

- **Runtime**: Node.js >= 18.0.0
- **Framework**: Express.js
- **Language**: TypeScript
- **Database**: PostgreSQL (via Prisma ORM)
- **Cache**: Redis (ioredis)
- **Message Queue**: Apache Kafka (kafkajs)
- **HTTP Client**: Axios
- **Validation**: Zod
- **Logging**: Pino

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Service port | `3016` |
| `NODE_ENV` | Environment (development/production) | `development` |
| `DATABASE_URL` | PostgreSQL connection string | - |
| `REDIS_URL` | Redis connection string | `redis://localhost:6379` |
| `KAFKA_BROKERS` | Comma-separated Kafka broker addresses | `localhost:9092` |
| `PAYMENT_PROVIDER_API_KEY` | Payment provider API key | - |
| `PAYMENT_PROVIDER_URL` | Payment provider base URL | - |

## Getting Started

### Prerequisites

- Node.js 18+
- PostgreSQL
- Redis
- Kafka (for event streaming)

### Installation

```bash
# Install dependencies
npm install

# Generate Prisma client
npm run prisma:generate

# Run database migrations
npm run prisma:migrate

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

Base path: `/finance`

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Health check endpoint |
| `GET` | `/earnings/:driverId` | Get driver earnings summary |
| `POST` | `/instant-pay` | Request instant payout |
| `GET` | `/instant-pay/status/:requestId` | Check instant pay status |
| `POST` | `/loans/apply` | Apply for driver loan |
| `GET` | `/loans/:driverId` | Get driver loan history |
| `POST` | `/savings/deposit` | Make savings deposit |
| `GET` | `/savings/:driverId` | Get savings account details |
| `GET` | `/transactions/:driverId` | Get transaction history |

## Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Start development server with hot reload |
| `npm run build` | Build TypeScript to JavaScript |
| `npm start` | Start production server |
| `npm test` | Run tests with Jest |
| `npm run prisma:generate` | Generate Prisma client |
| `npm run prisma:migrate` | Run database migrations |
