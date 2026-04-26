# Ride Service

## Overview
The Ride Service is the core service managing the complete ride lifecycle from request creation to completion. It handles ride requests, driver matching, status transitions, real-time tracking, fare calculation, ratings, and scheduled rides. The service includes WebSocket support for real-time updates and integrates with multiple backend services.

## Tech Stack
- Runtime: Node.js 20+
- Framework: Express.js
- Language: TypeScript
- Database: PostgreSQL (trips), MongoDB (location tracking)
- ORM: Prisma
- Cache: Redis
- Message Broker: Kafka
- WebSocket: Socket.IO

## Dependencies

### Internal Services
- **auth-service** (HTTP) - Token verification
- **user-service** (HTTP) - Rider information
- **driver-service** (HTTP) - Driver information
- **payment-service** (HTTP) - Payment processing
- **notification-service** (HTTP) - Notifications
- **matching-service** (HTTP) - Driver matching
- **pricing-service** (HTTP) - Fare calculation

### External APIs
- **Google Maps API** - Route calculation, geocoding, distance matrix

## Environment Variables

| Variable | Required | Description | Example |
|----------|----------|-------------|---------|
| NODE_ENV | Yes | Environment mode | development |
| PORT | Yes | HTTP service port | 3010 |
| WS_PORT | No | WebSocket port | 3011 |
| SERVICE_NAME | Yes | Service name | ride-service |
| CORS_ORIGINS | Yes | Allowed CORS origins | http://localhost:3000,http://localhost:3001 |
| DATABASE_URL | Yes | PostgreSQL connection | postgresql://rideflow:password@localhost:5432/rideflow_rides |
| MONGODB_URL | No | MongoDB connection | mongodb://localhost:27017/rideflow_rides |
| REDIS_URL | Yes | Redis connection URL | redis://localhost:6379 |
| KAFKA_BROKERS | No | Kafka brokers | localhost:9092 |
| KAFKA_CLIENT_ID | No | Kafka client ID | ride-service |
| KAFKA_GROUP_ID | No | Kafka consumer group | ride-service-group |
| AUTH_SERVICE_URL | Yes | Auth service URL | http://localhost:3001 |
| USER_SERVICE_URL | Yes | User service URL | http://localhost:3002 |
| DRIVER_SERVICE_URL | Yes | Driver service URL | http://localhost:3003 |
| PAYMENT_SERVICE_URL | Yes | Payment service URL | http://localhost:3004 |
| NOTIFICATION_SERVICE_URL | Yes | Notification service URL | http://localhost:3005 |
| MATCHING_SERVICE_URL | Yes | Matching service URL | http://localhost:3007 |
| PRICING_SERVICE_URL | Yes | Pricing service URL | http://localhost:3008 |
| JWT_SECRET | Yes | JWT verification secret | your-super-secret-jwt-key-change-in-production |
| GOOGLE_MAPS_API_KEY | Yes | Google Maps API key | your-google-maps-api-key |
| FEATURE_SURGE_PRICING | No | Enable surge pricing | true |
| FEATURE_SCHEDULED_RIDES | No | Enable scheduled rides | true |
| FEATURE_MULTI_STOP | No | Enable multi-stop rides | false |
| DRIVER_MATCH_TIMEOUT | No | Driver match timeout (sec) | 60 |
| DRIVER_ACCEPT_TIMEOUT | No | Driver accept timeout (sec) | 30 |
| RIDE_IDLE_TIMEOUT | No | Ride idle timeout (sec) | 300 |

## API Endpoints

### Rider Endpoints

| Method | Path | Description | Auth Required |
|--------|------|-------------|---------------|
| POST | /api/v1/rides/estimate | Get fare estimates | Yes (rider) |
| POST | /api/v1/rides | Create ride request | Yes (rider) |
| GET | /api/v1/rides/:rideId | Get ride details | Yes |
| GET | /api/v1/rides/:rideId/status | Get ride status | Yes |
| GET | /api/v1/rides/:rideId/tracking | Get real-time tracking | Yes |
| POST | /api/v1/rides/:rideId/cancel | Cancel ride | Yes |
| POST | /api/v1/rides/:rideId/rating | Rate completed ride | Yes |
| GET | /api/v1/rides/rider/active | Get active ride | Yes (rider) |
| GET | /api/v1/rides/rider/history | Get ride history | Yes (rider) |

### Driver Endpoints

| Method | Path | Description | Auth Required |
|--------|------|-------------|---------------|
| POST | /api/v1/rides/:rideId/accept | Accept ride request | Yes (driver) |
| POST | /api/v1/rides/:rideId/decline | Decline ride request | Yes (driver) |
| POST | /api/v1/rides/:rideId/arrived | Mark arrived at pickup | Yes (driver) |
| POST | /api/v1/rides/:rideId/start | Start ride | Yes (driver) |
| POST | /api/v1/rides/:rideId/complete | Complete ride | Yes (driver) |
| GET | /api/v1/rides/driver/active | Get active ride | Yes (driver) |
| GET | /api/v1/rides/driver/history | Get ride history | Yes (driver) |
| POST | /api/v1/rides/:rideId/location | Update location during ride | Yes (driver) |

### Admin Endpoints

| Method | Path | Description | Auth Required |
|--------|------|-------------|---------------|
| GET | /api/v1/rides/admin/list | List all rides | Yes (admin) |
| GET | /api/v1/rides/admin/stats | Get ride statistics | Yes (admin) |
| POST | /api/v1/rides/admin/:rideId/refund | Issue refund | Yes (admin) |

## Events

### Published Events (Kafka)
| Topic | Event | Description |
|-------|-------|-------------|
| ride.events | ride.requested | New ride request created |
| ride.events | ride.matched | Driver matched to ride |
| ride.events | ride.accepted | Driver accepted ride |
| ride.events | ride.declined | Driver declined ride |
| ride.events | ride.driver_arrived | Driver arrived at pickup |
| ride.events | ride.started | Ride started |
| ride.events | ride.completed | Ride completed |
| ride.events | ride.cancelled | Ride cancelled |
| ride.events | ride.rated | Ride rated by rider/driver |

### Consumed Events
| Topic | Event | Handler |
|-------|-------|---------|
| payment.events | payment.completed | Update ride payment status |
| payment.events | payment.failed | Handle payment failure |
| driver.events | driver.location.updated | Update driver location in active rides |

## Database Schema (Prisma)

### Main Tables
- **trips** - Core ride/trip data
  - Status: pending, matched, accepted, arrived, in_progress, completed, cancelled
  - Locations: pickup_location, dropoff_location (JSON with lat/lng)
  - Pricing: estimated_fare, actual_fare, surge_multiplier, discount_amount
  - Payment: payment_method, payment_status, transaction_id
  - Ratings: rider_rating, driver_rating, comments

- **trip_events** - Audit trail of ride events
  - Event types: status_changed, location_updated, payment_processed

- **scheduled_trips** - Future scheduled rides
  - Status: scheduled, dispatched, cancelled

- **fare_estimates** - Cached fare estimates (TTL)

### Key Indexes
- (rider_id, status) - Active rides by rider
- (driver_id, status) - Active rides by driver
- (status, created_at) - Ride filtering and sorting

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

# Start development server (with WebSocket)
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

## WebSocket Events
Real-time ride updates via Socket.IO:
- Ride status changes
- Driver location updates
- ETA updates
- Arrival notifications

## Health Checks
- Endpoint: `GET /api/v1/health`
- Checks: PostgreSQL, MongoDB, Redis connections
- Response: Service health status

## Deployment
- Docker image: `rideflow/ride-service:latest`
- Kubernetes: See `/infrastructure/kubernetes/base/services/ride-service.yaml`
- Requires: PostgreSQL, MongoDB (optional), Redis, Kafka (optional)
