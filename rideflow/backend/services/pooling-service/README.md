# Pooling Service

Smart ride pooling and sharing service for RideFlow. This service handles ride matching, route optimization for shared rides, and fare splitting for carpooling functionality.

## Tech Stack

- **Runtime**: Node.js >= 18.0.0
- **Framework**: Express.js
- **Language**: TypeScript
- **Database**: PostgreSQL (via Prisma ORM)
- **Cache**: Redis (ioredis)
- **Message Queue**: Apache Kafka (kafkajs)
- **Geospatial**: geolib
- **Validation**: Zod
- **Logging**: Pino
- **Auth**: JWT

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Service port | `3015` |
| `NODE_ENV` | Environment (development/production) | `development` |
| `DATABASE_URL` | PostgreSQL connection string | - |
| `REDIS_URL` | Redis connection string | `redis://localhost:6379` |
| `KAFKA_BROKERS` | Comma-separated Kafka broker addresses | `localhost:9092` |
| `JWT_SECRET` | JWT signing secret | - |
| `CORS_ORIGINS` | Allowed CORS origins | `*` |
| `MAX_POOL_SIZE` | Maximum riders per pool | `4` |
| `MAX_DETOUR_PERCENTAGE` | Maximum allowed route detour | `25` |
| `MATCHING_RADIUS_KM` | Radius for pool matching | `2` |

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

Base path: `/pool`

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Health check endpoint |
| `POST` | `/request` | Request a pooled ride |
| `GET` | `/request/:requestId` | Get pool request status |
| `POST` | `/match` | Find matching pool rides |
| `POST` | `/join/:poolId` | Join existing pool |
| `DELETE` | `/leave/:poolId` | Leave a pool |
| `GET` | `/:poolId` | Get pool details |
| `GET` | `/:poolId/route` | Get optimized pool route |
| `POST` | `/:poolId/fare` | Calculate fare split |
| `GET` | `/active/:userId` | Get user's active pools |
| `GET` | `/history/:userId` | Get user's pool history |

## Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Start development server with hot reload |
| `npm run build` | Build TypeScript to JavaScript |
| `npm start` | Start production server |
| `npm test` | Run tests with Jest |
| `npm run prisma:generate` | Generate Prisma client |
| `npm run prisma:migrate` | Run database migrations |
