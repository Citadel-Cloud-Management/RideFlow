# Audit Service

RideFlow Audit Logging Service for compliance and security. This service provides immutable audit trails, data retention management, and compliance reporting (COMP-001 compliant).

## Tech Stack

- **Runtime**: Node.js >= 18.0.0
- **Framework**: Express.js
- **Language**: TypeScript
- **Database**: PostgreSQL (via Prisma ORM)
- **Cache**: Redis (ioredis)
- **Storage**: AWS S3 (for archived logs)
- **Scheduling**: Cron
- **Validation**: Zod
- **Logging**: Pino

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Service port | `3000` |
| `NODE_ENV` | Environment (development/production) | `development` |
| `DATABASE_URL` | PostgreSQL connection string | - |
| `REDIS_URL` | Redis connection string | `redis://localhost:6379` |
| `AWS_ACCESS_KEY_ID` | AWS access key for S3 | - |
| `AWS_SECRET_ACCESS_KEY` | AWS secret key | - |
| `AWS_REGION` | AWS region | `us-east-1` |
| `S3_BUCKET` | S3 bucket for archived logs | - |
| `JWT_SECRET` | JWT signing secret | - |
| `CORS_ORIGINS` | Allowed CORS origins | `*` |
| `ENABLE_RETENTION_ENFORCEMENT` | Enable retention scheduler | `false` |
| `RETENTION_ENFORCEMENT_SCHEDULE` | Cron schedule for retention | `0 2 * * *` |

## Getting Started

### Prerequisites

- Node.js 18+
- PostgreSQL
- Redis
- AWS S3 (for log archival)

### Installation

```bash
# Install dependencies
npm install

# Generate Prisma client
npx prisma generate

# Run database migrations
npx prisma migrate dev

# Start development server
npm run dev
```

### Production

```bash
# Build the application
npm run build

# Run migrations
npx prisma migrate deploy

# Start production server
npm start
```

## API Endpoints

Base path: `/api/v1/audit`

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Health check with immutability status |
| `GET` | `/ready` | Readiness probe |
| `GET` | `/live` | Liveness probe |
| `POST` | `/logs` | Create audit log entry |
| `GET` | `/logs` | Query audit logs |
| `GET` | `/logs/:id` | Get specific audit log |
| `GET` | `/retention/status` | Get retention policy status |
| `POST` | `/retention/archive` | Manually trigger log archival |

## Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Start development server with hot reload |
| `npm run build` | Build TypeScript to JavaScript |
| `npm start` | Start production server |
| `npm test` | Run tests with Jest |
| `npm run lint` | Run ESLint |
| `npm run type-check` | Run TypeScript type checking |
| `npm run prisma:generate` | Generate Prisma client |
| `npm run prisma:migrate` | Run database migrations (dev) |
| `npm run prisma:deploy` | Deploy migrations (production) |
| `npm run migrate:run` | Run custom migrations |
