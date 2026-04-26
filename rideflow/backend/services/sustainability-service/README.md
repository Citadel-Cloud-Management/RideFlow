# Sustainability Service

EV support, carbon tracking, charging stations, and green incentives service for RideFlow. This service promotes eco-friendly transportation by tracking carbon emissions, managing EV charging infrastructure integration, and providing green incentives.

## Tech Stack

- **Runtime**: Node.js >= 18.0.0
- **Framework**: Express.js
- **Language**: TypeScript
- **Database**: PostgreSQL (via Prisma ORM)
- **Cache**: Redis (ioredis)
- **Message Queue**: Apache Kafka (kafkajs)
- **Rate Limiting**: express-rate-limit with Redis store
- **Geospatial**: geolib
- **HTTP Client**: Axios
- **Validation**: Zod
- **Logging**: Pino

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Service port | `3019` |
| `NODE_ENV` | Environment (development/production) | `development` |
| `DATABASE_URL` | PostgreSQL connection string | - |
| `REDIS_URL` | Redis connection string | `redis://localhost:6379` |
| `KAFKA_BROKERS` | Comma-separated Kafka broker addresses | `localhost:9092` |
| `CHARGING_NETWORK_API_KEY` | EV charging network API key | - |
| `CARBON_API_KEY` | Carbon offset API key | - |
| `RATE_LIMIT_WINDOW_MS` | Rate limit window in ms | `60000` |
| `RATE_LIMIT_MAX_REQUESTS` | Max requests per window | `100` |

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

Base path: `/sustainability`

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Health check endpoint |
| `GET` | `/carbon/:userId` | Get user carbon footprint |
| `GET` | `/carbon/:userId/history` | Get carbon tracking history |
| `POST` | `/carbon/calculate` | Calculate trip carbon emissions |
| `GET` | `/carbon/offset/options` | Get carbon offset options |
| `POST` | `/carbon/offset` | Purchase carbon offset |
| `GET` | `/charging-stations` | Find nearby charging stations |
| `GET` | `/charging-stations/:stationId` | Get charging station details |
| `GET` | `/charging-stations/:stationId/availability` | Check station availability |
| `POST` | `/ev/register` | Register EV vehicle |
| `GET` | `/ev/:vehicleId` | Get EV details |
| `GET` | `/incentives` | List green incentives |
| `GET` | `/incentives/:userId` | Get user earned incentives |
| `POST` | `/incentives/claim` | Claim green incentive |
| `GET` | `/leaderboard` | Get sustainability leaderboard |
| `GET` | `/stats/platform` | Get platform sustainability stats |

## Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Start development server with hot reload |
| `npm run build` | Build TypeScript to JavaScript |
| `npm start` | Start production server |
| `npm test` | Run tests with Jest |
| `npm run prisma:generate` | Generate Prisma client |
| `npm run prisma:migrate` | Run database migrations |
