# Safety Service

Safety features service for RideFlow. This service handles SOS alerts, trip sharing, incident reporting, driver verification, and real-time safety monitoring.

## Tech Stack

- **Runtime**: Node.js >= 18.0.0
- **Framework**: Express.js
- **Language**: TypeScript
- **Database**: PostgreSQL (via Prisma ORM)
- **Cache**: Redis (ioredis)
- **Message Queue**: Apache Kafka (kafkajs)
- **Geospatial**: geolib
- **SMS/Voice**: Twilio
- **Validation**: Zod
- **Logging**: Pino

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Service port | `3017` |
| `NODE_ENV` | Environment (development/production) | `development` |
| `DATABASE_URL` | PostgreSQL connection string | - |
| `REDIS_URL` | Redis connection string | `redis://localhost:6379` |
| `KAFKA_BROKERS` | Comma-separated Kafka broker addresses | `localhost:9092` |
| `TWILIO_ACCOUNT_SID` | Twilio account SID | - |
| `TWILIO_AUTH_TOKEN` | Twilio auth token | - |
| `TWILIO_PHONE_NUMBER` | Twilio phone number for SMS/calls | - |
| `EMERGENCY_CONTACTS_LIMIT` | Max emergency contacts per user | `5` |
| `SOS_RESPONSE_TIMEOUT_MS` | SOS response timeout | `30000` |

## Getting Started

### Prerequisites

- Node.js 18+
- PostgreSQL
- Redis
- Kafka (for event streaming)
- Twilio account (for SMS/Voice alerts)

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

Base path: `/safety`

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Health check endpoint |
| `POST` | `/sos/trigger` | Trigger SOS alert |
| `POST` | `/sos/cancel/:alertId` | Cancel SOS alert |
| `GET` | `/sos/status/:alertId` | Get SOS alert status |
| `POST` | `/trip/share` | Share trip with contacts |
| `GET` | `/trip/shared/:shareId` | Get shared trip details |
| `DELETE` | `/trip/share/:shareId` | Stop sharing trip |
| `POST` | `/incident/report` | Report safety incident |
| `GET` | `/incident/:incidentId` | Get incident details |
| `GET` | `/incidents/:userId` | Get user incident history |
| `POST` | `/emergency-contacts` | Add emergency contact |
| `GET` | `/emergency-contacts/:userId` | Get emergency contacts |
| `DELETE` | `/emergency-contacts/:contactId` | Remove emergency contact |
| `POST` | `/driver/verify` | Verify driver identity |
| `GET` | `/driver/:driverId/verification` | Get driver verification status |

## Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Start development server with hot reload |
| `npm run build` | Build TypeScript to JavaScript |
| `npm start` | Start production server |
| `npm test` | Run tests with Jest |
| `npm run prisma:generate` | Generate Prisma client |
| `npm run prisma:migrate` | Run database migrations |
