# Matching Service

## Overview
The Matching Service is responsible for intelligent driver-rider matching using geospatial algorithms. It maintains real-time driver locations in Redis and performs efficient radius-based searches to find the best available drivers for ride requests. The service implements smart matching algorithms considering distance, ratings, acceptance rate, and driver preferences.

## Tech Stack
- Runtime: Node.js 20+
- Framework: Express.js
- Language: TypeScript
- Database: Redis (primary - geospatial indexing)
- Message Broker: Kafka

## Dependencies

### Internal Services
- **driver-service** (HTTP) - Driver information and status

### External APIs
None

## Environment Variables

| Variable | Required | Description | Example |
|----------|----------|-------------|---------|
| NODE_ENV | Yes | Environment mode | development |
| PORT | Yes | Service port | 3007 |
| SERVICE_NAME | Yes | Service name | matching-service |
| CORS_ORIGINS | Yes | Allowed CORS origins | http://localhost:3000 |
| REDIS_URL | Yes | Redis connection URL | redis://localhost:6379 |
| KAFKA_BROKERS | No | Kafka brokers | localhost:9092 |
| KAFKA_CLIENT_ID | No | Kafka client ID | matching-service |
| KAFKA_GROUP_ID | No | Kafka consumer group | matching-service-group |
| DRIVER_SERVICE_URL | Yes | Driver service URL | http://localhost:3003 |
| JWT_SECRET | Yes | JWT verification secret | your-jwt-secret |
| MAX_SEARCH_RADIUS_KM | No | Maximum search radius | 10 |
| DEFAULT_SEARCH_RADIUS_KM | No | Default search radius | 5 |
| MAX_DRIVERS_TO_NOTIFY | No | Max drivers to notify | 5 |
| DRIVER_ACCEPT_TIMEOUT_SECONDS | No | Driver accept timeout | 30 |
| MIN_DRIVER_RATING | No | Minimum driver rating | 3.5 |

## API Endpoints

| Method | Path | Description | Auth Required |
|--------|------|-------------|---------------|
| GET | /api/v1/health | Health check | No |
| POST | /api/v1/matching/find | Find drivers for a ride | Yes |
| POST | /api/v1/matching/best | Get best match for a ride | Yes |
| POST | /api/v1/matching/assigned | Notify ride assignment | Yes |
| POST | /api/v1/matching/cancelled | Notify ride cancellation | Yes |
| GET | /api/v1/matching/stats | Get area statistics | Yes |
| GET | /api/v1/matching/driver/:driverId/available | Check driver availability | Yes |
| POST | /api/v1/drivers/:driverId/location | Update driver location (internal) | Yes |
| DELETE | /api/v1/drivers/:driverId | Remove driver from pool | Yes |

## Events

### Published Events (Kafka)
| Topic | Event | Description |
|-------|-------|-------------|
| matching.events | drivers.found | Drivers found for ride request |
| matching.events | driver.matched | Best driver matched to ride |
| matching.events | driver.notified | Driver notified of ride request |
| matching.events | match.timeout | Matching timeout occurred |

### Consumed Events
| Topic | Event | Handler |
|-------|-------|---------|
| driver.events | driver.location.updated | Update driver location in geospatial index |
| driver.events | driver.status.changed | Update driver availability status |
| ride.events | ride.accepted | Mark driver as busy |
| ride.events | ride.completed | Mark driver as available |
| ride.events | ride.cancelled | Mark driver as available |

## Database Schema

### Redis Data Structures

**Geospatial Index**:
- Key: `drivers:locations`
- Type: Sorted Set (GEOADD)
- Data: Driver locations with lat/lng coordinates
- Commands: GEORADIUS for proximity search

**Driver Status**:
- Key: `driver:{driverId}:status`
- Type: Hash
- Fields: online_status, vehicle_type, rating, acceptance_rate, current_ride_id

**Driver Metadata**:
- Key: `driver:{driverId}:meta`
- Type: Hash
- Fields: heading, speed, last_update_timestamp

**Active Matches**:
- Key: `ride:{rideId}:matching`
- Type: Hash
- TTL: 5 minutes
- Fields: notified_drivers, declined_drivers, timestamp

## Local Development

```bash
# Install dependencies
npm install

# Copy environment variables
cp .env.example .env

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

## Matching Algorithm

### Driver Search Criteria:
1. **Location**: Within search radius of pickup point
2. **Status**: Online and available (not on active ride)
3. **Vehicle Type**: Matches requested vehicle type
4. **Rating**: Above minimum threshold (3.5+)
5. **Acceptance Rate**: Prioritize higher acceptance rates

### Scoring Formula:
```
score = (distance_weight * distance_score) +
        (rating_weight * rating_score) +
        (acceptance_weight * acceptance_score)
```

### Search Strategy:
1. Initial search: 5km radius
2. If no drivers found: Expand to 10km
3. If still no drivers: Notify rider of no availability
4. Notify up to 5 best-matched drivers sequentially

## Geospatial Operations
- **GEOADD**: Add/update driver location
- **GEORADIUS**: Find drivers within radius
- **GEOPOS**: Get driver position
- **GEODIST**: Calculate distance between points
- **ZREM**: Remove driver from location index

## Performance Optimizations
- Redis geospatial indexing for O(log N) search
- Driver status cached in memory
- Batch operations for multiple driver updates
- TTL-based cleanup of stale data

## Health Checks
- Endpoint: `GET /api/v1/health`
- Checks: Redis connection, service uptime
- Response: `{ status: 'healthy', service: 'matching-service', timestamp: '...' }`

## Deployment
- Docker image: `rideflow/matching-service:latest`
- Kubernetes: See `/infrastructure/kubernetes/base/services/matching-service.yaml`
- Requires: Redis instance (with geospatial support), Kafka cluster (optional)
- Scaling: Stateless service, can scale horizontally
