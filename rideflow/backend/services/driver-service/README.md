# Driver Service

## Overview
The Driver Service manages all driver-related operations including driver profiles, vehicles, documents, verification, real-time location tracking, earnings, and ratings. It handles driver onboarding, status management, and provides geospatial capabilities for driver location tracking using Redis geospatial indexing.

## Tech Stack
- Runtime: Node.js 20+
- Framework: Express.js
- Language: TypeScript
- Database: PostgreSQL
- ORM: Prisma
- Cache/Geo: Redis (with geospatial support)
- Message Broker: Kafka

## Dependencies

### Internal Services
- **matching-service** (HTTP) - Driver matching operations
- **notification-service** (HTTP) - Driver notifications

### External APIs
None directly (document uploads handled via storage service)

## Environment Variables

| Variable | Required | Description | Example |
|----------|----------|-------------|---------|
| NODE_ENV | Yes | Environment mode | development |
| PORT | Yes | Service port | 3003 |
| SERVICE_NAME | Yes | Service name | driver-service |
| CORS_ORIGINS | Yes | Allowed CORS origins | http://localhost:3000 |
| DATABASE_URL | Yes | PostgreSQL connection | postgresql://rideflow:password@localhost:5432/rideflow_drivers |
| REDIS_URL | Yes | Redis connection URL | redis://localhost:6379 |
| KAFKA_BROKERS | Yes | Kafka brokers | localhost:9092 |
| KAFKA_CLIENT_ID | Yes | Kafka client ID | driver-service |
| KAFKA_GROUP_ID | Yes | Kafka consumer group | driver-service-group |
| MATCHING_SERVICE_URL | No | Matching service URL | http://localhost:3007 |
| NOTIFICATION_SERVICE_URL | No | Notification service URL | http://localhost:3005 |
| JWT_SECRET | Yes | JWT verification secret | your-jwt-secret |
| UPLOAD_DIR | No | Upload directory | ./uploads |
| MAX_FILE_SIZE | No | Max upload size | 5242880 (5MB) |

## API Endpoints

| Method | Path | Description | Auth Required |
|--------|------|-------------|---------------|
| GET | /api/v1/health | Health check | No |
| POST | /api/v1/drivers | Create driver profile | Yes |
| GET | /api/v1/drivers/:driverId | Get driver details | Yes |
| GET | /api/v1/drivers/user/:userId | Get driver by user ID | Yes |
| PATCH | /api/v1/drivers/:driverId | Update driver | Yes |
| PUT | /api/v1/drivers/:driverId/vehicle | Set/update vehicle | Yes |
| PATCH | /api/v1/drivers/:driverId/status | Update online status | Yes |
| POST | /api/v1/drivers/:driverId/location | Update driver location | Yes |
| GET | /api/v1/drivers/:driverId/location | Get driver location | Yes |
| PATCH | /api/v1/drivers/:driverId/current-ride | Set current ride | Yes |
| GET | /api/v1/drivers/:driverId/stats | Get driver statistics | Yes |
| POST | /api/v1/drivers/:driverId/ratings | Add driver rating | Yes |
| GET | /api/v1/drivers/:driverId/earnings | Get earnings (with date filter) | Yes |
| POST | /api/v1/drivers/bulk | Get multiple drivers | Yes |

## Events

### Published Events (Kafka)
| Topic | Event | Description |
|-------|-------|-------------|
| driver.events | driver.created | New driver registered |
| driver.events | driver.approved | Driver application approved |
| driver.events | driver.suspended | Driver suspended |
| driver.events | driver.status.changed | Driver online/offline status changed |
| driver.events | driver.location.updated | Driver location updated |
| driver.events | driver.vehicle.updated | Vehicle information updated |

### Consumed Events
None currently

## Database Schema (Prisma)

### Main Tables
- **drivers** - Core driver data (personal info, status, verification, statistics, location)
  - Columns: id, user_id, first_name, last_name, email, phone, status, online_status
  - Stats: rating, total_rides, completed_rides, acceptance_rate, total_earnings
  - Location: last_location_lat, last_location_lng, last_location_update

- **vehicles** - Driver vehicle information
  - Columns: type, make, model, year, color, license_plate
  - Insurance: insurance_number, insurance_expiry, insurance_verified

- **documents** - Driver verification documents
  - Types: license, insurance, registration, photo
  - Status tracking: pending, approved, rejected

- **earnings** - Driver earnings records
  - Per-ride earnings with platform fee breakdown

- **ratings** - Driver ratings from riders

### Key Indexes
- Composite index on (status, online_status) for finding available drivers
- Geospatial index in Redis for location-based queries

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

## Geospatial Features
- Real-time driver location tracking using Redis GEOADD
- Efficient radius-based driver search
- Location updates stored with timestamp
- Historical location data in PostgreSQL

## Driver Verification
- Multi-step verification process
- Document upload and verification
- Background check integration
- License verification
- Insurance verification

## Health Checks
- Endpoint: `GET /api/v1/health`
- Checks: Service uptime, database connection
- Response: `{ status: 'healthy', service: 'driver-service' }`

## Deployment
- Docker image: `rideflow/driver-service:latest`
- Kubernetes: See `/infrastructure/kubernetes/base/services/driver-service.yaml`
- Requires: PostgreSQL database, Redis instance, Kafka cluster
