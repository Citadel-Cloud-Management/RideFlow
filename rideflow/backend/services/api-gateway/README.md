# API Gateway

## Overview
The API Gateway serves as the single entry point for all client requests to the RideFlow microservices architecture. It handles request routing, authentication, rate limiting, CORS, and provides WebSocket support for real-time features. The gateway routes requests to appropriate backend services and manages cross-cutting concerns like security and monitoring.

## Tech Stack
- Runtime: Node.js 20+
- Framework: Express.js
- Language: TypeScript
- Cache/Session Store: Redis
- WebSocket: Socket.IO

## Dependencies

### Internal Services
The gateway proxies requests to the following internal services:
- **auth-service** (HTTP) - Authentication and authorization
- **user-service** (HTTP) - User profile management
- **driver-service** (HTTP) - Driver management
- **ride-service** (HTTP) - Ride operations
- **payment-service** (HTTP) - Payment processing
- **notification-service** (HTTP) - Notifications
- **matching-service** (HTTP) - Driver-rider matching
- **pricing-service** (HTTP) - Fare calculation
- **negotiation-service** (HTTP) - Fare negotiation
- **loyalty-service** (HTTP) - Loyalty programs
- **safety-service** (HTTP) - Safety features
- **subscription-service** (HTTP) - Subscription management
- **admin-service** (HTTP) - Admin operations

### External APIs
- None (all external API calls handled by downstream services)

## Environment Variables

| Variable | Required | Description | Example |
|----------|----------|-------------|---------|
| NODE_ENV | Yes | Environment mode | development |
| PORT | Yes | Service port | 3000 |
| REDIS_URL | Yes | Redis connection URL | redis://localhost:6379 |
| JWT_SECRET | Yes | JWT signing secret | your_jwt_secret_minimum_32_characters_here |
| CORS_ORIGINS | Yes | Allowed CORS origins | http://localhost:3000,http://localhost:5173 |
| RATE_LIMIT_WINDOW_MS | No | Rate limit window (ms) | 60000 |
| RATE_LIMIT_MAX_REQUESTS | No | Max requests per window | 100 |
| AUTH_SERVICE_URL | Yes | Auth service URL | http://localhost:3001 |
| USER_SERVICE_URL | Yes | User service URL | http://localhost:3002 |
| DRIVER_SERVICE_URL | Yes | Driver service URL | http://localhost:3003 |
| NOTIFICATION_SERVICE_URL | Yes | Notification service URL | http://localhost:3004 |
| PAYMENT_SERVICE_URL | Yes | Payment service URL | http://localhost:3006 |
| MATCHING_SERVICE_URL | Yes | Matching service URL | http://localhost:3007 |
| PRICING_SERVICE_URL | Yes | Pricing service URL | http://localhost:3008 |
| NEGOTIATION_SERVICE_URL | Yes | Negotiation service URL | http://localhost:3009 |
| RIDE_SERVICE_URL | Yes | Ride service URL | http://localhost:3010 |
| SUBSCRIPTION_SERVICE_URL | Yes | Subscription service URL | http://localhost:3011 |
| LOYALTY_SERVICE_URL | Yes | Loyalty service URL | http://localhost:3012 |
| SAFETY_SERVICE_URL | Yes | Safety service URL | http://localhost:3014 |
| ADMIN_SERVICE_URL | Yes | Admin service URL | http://localhost:3016 |

## API Endpoints

### Public Routes (No Authentication)

| Method | Path | Description | Auth Required |
|--------|------|-------------|---------------|
| GET | /health | Health check | No |
| ALL | /api/v1/auth/* | Auth endpoints (proxy) | No |
| ALL | /api/v1/pricing/* | Pricing endpoints (proxy) | No |
| GET | /api/v1/promos/active | Active promotions (proxy) | No |
| ALL | /api/v1/geocode/* | Geocoding (proxy) | No |

### Protected Routes (Authentication Required)

| Method | Path | Description | Auth Required |
|--------|------|-------------|---------------|
| ALL | /api/v1/users/* | User management (proxy) | Yes |
| ALL | /api/v1/rides/* | Ride operations (proxy) | Yes |
| ALL | /api/v1/drivers/* | Driver operations (proxy) | Yes |
| ALL | /api/v1/payments/* | Payment operations (proxy) | Yes |
| ALL | /api/v1/notifications/* | Notifications (proxy) | Yes |
| ALL | /api/v1/matching/* | Matching operations (proxy) | Yes |
| ALL | /api/v1/loyalty/* | Loyalty operations (proxy) | Yes |
| ALL | /api/v1/safety/* | Safety operations (proxy) | Yes |
| ALL | /api/v1/subscriptions/* | Subscription operations (proxy) | Yes |
| ALL | /api/v1/negotiations/* | Negotiation operations (proxy) | Yes |
| ALL | /api/v1/admin/* | Admin operations (proxy) | Yes |
| ALL | /api/v1/promos/* | Promo management (proxy) | Yes |

## WebSocket Events

The API Gateway provides WebSocket support via Socket.IO for real-time features:

### Client Events (Incoming)

| Event | Description | Payload |
|-------|-------------|---------|
| join:ride | Join a ride room for updates | `{ rideId: string }` |
| leave:ride | Leave a ride room | `{ rideId: string }` |
| driver:location | Driver location update | `{ driverId, latitude, longitude }` |
| driver:status | Driver status change | `{ driverId, status: 'online' \| 'offline' }` |
| ride:status | Ride status update | `{ rideId, status }` |

### Server Events (Outgoing)

| Event | Description | Payload |
|-------|-------------|---------|
| driver:{driverId}:location | Broadcast driver location | Location data |
| driver:{driverId}:status | Broadcast driver status | Status data |
| ride:status:update | Ride status update (to room) | Status update |

## Events

### Published Events (Kafka)
None - API Gateway does not publish to Kafka

### Consumed Events
None - API Gateway does not consume from Kafka

## Database Schema
No direct database access - uses Redis for rate limiting and session management only.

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

## Health Checks
- Endpoint: `GET /health`
- Response: `{ status: 'healthy', service: 'api-gateway', timestamp: '...' }`
- Checks: Service uptime (no database checks)

## Rate Limiting
- Strategy: Token bucket using Redis
- Default: 100 requests per 60 seconds per IP
- Configurable via environment variables

## Deployment
- Docker image: `rideflow/api-gateway:latest`
- Kubernetes: See `/infrastructure/kubernetes/base/services/api-gateway.yaml`
- Requires: Redis instance for rate limiting
