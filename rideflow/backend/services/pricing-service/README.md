# Pricing Service

## Overview
The Pricing Service handles all fare calculations, surge pricing, promotional codes, and ETA estimates for the RideFlow platform. It provides real-time pricing based on distance, duration, vehicle type, and demand. The service integrates with Google Maps for route calculation and implements dynamic surge pricing algorithms.

## Tech Stack
- Runtime: Node.js 20+
- Framework: Express.js
- Language: TypeScript
- Cache: Redis (for surge multipliers and promo codes)
- Message Broker: Kafka (optional)

## Dependencies

### Internal Services
None - Pricing Service is stateless and operates independently

### External APIs
- **Google Maps API** - Distance Matrix, Directions API for route calculation

## Environment Variables

| Variable | Required | Description | Example |
|----------|----------|-------------|---------|
| NODE_ENV | Yes | Environment mode | development |
| PORT | Yes | Service port | 3008 |
| SERVICE_NAME | Yes | Service name | pricing-service |
| CORS_ORIGINS | Yes | Allowed CORS origins | http://localhost:3000 |
| REDIS_URL | Yes | Redis connection URL | redis://localhost:6379 |
| KAFKA_BROKERS | No | Kafka brokers | localhost:9092 |
| KAFKA_CLIENT_ID | No | Kafka client ID | pricing-service |
| JWT_SECRET | Yes | JWT verification secret | your-jwt-secret |
| GOOGLE_MAPS_API_KEY | No | Google Maps API key | your-google-maps-api-key |

### Pricing Configuration (NGN)

| Variable | Required | Description | Default |
|----------|----------|-------------|---------|
| BASE_FARE_ECONOMY | Yes | Economy base fare | 300 |
| BASE_FARE_COMFORT | Yes | Comfort base fare | 500 |
| BASE_FARE_PREMIUM | Yes | Premium base fare | 1000 |
| BASE_FARE_XL | Yes | XL base fare | 800 |
| BASE_FARE_BIKE | Yes | Bike base fare | 150 |
| BASE_FARE_POOL | Yes | Pool base fare | 200 |
| PER_KM_RATE_ECONOMY | Yes | Economy per km rate | 50 |
| PER_KM_RATE_COMFORT | Yes | Comfort per km rate | 80 |
| PER_KM_RATE_PREMIUM | Yes | Premium per km rate | 150 |
| PER_KM_RATE_XL | Yes | XL per km rate | 100 |
| PER_KM_RATE_BIKE | Yes | Bike per km rate | 30 |
| PER_KM_RATE_POOL | Yes | Pool per km rate | 35 |
| PER_MINUTE_RATE | Yes | Per minute rate | 10 |
| BOOKING_FEE | Yes | Booking fee | 50 |
| MIN_FARE | Yes | Minimum fare | 500 |
| SURGE_THRESHOLD_HIGH | No | High demand threshold | 0.8 |
| SURGE_THRESHOLD_CRITICAL | No | Critical threshold | 0.9 |
| MAX_SURGE_MULTIPLIER | No | Maximum surge multiplier | 3.0 |

## API Endpoints

| Method | Path | Description | Auth Required |
|--------|------|-------------|---------------|
| GET | /api/v1/health | Health check | No |
| POST | /api/v1/pricing/estimate | Get fare estimates for all vehicle types | Yes |
| POST | /api/v1/pricing/calculate | Calculate actual fare after ride | Yes |
| GET | /api/v1/pricing/eta | Calculate ETA between two points | Yes |
| GET | /api/v1/pricing/surge | Get current surge multiplier for location | Yes |
| POST | /api/v1/pricing/surge | Update surge multiplier (admin/internal) | Yes |
| POST | /api/v1/pricing/promo/apply | Apply promo code | Yes |
| POST | /api/v1/pricing/promo | Create promo code (admin) | Yes |

## Events

### Published Events (Kafka)
| Topic | Event | Description |
|-------|-------|-------------|
| pricing.events | fare.estimated | Fare estimate calculated |
| pricing.events | fare.calculated | Actual fare calculated |
| pricing.events | surge.updated | Surge multiplier updated |
| pricing.events | promo.applied | Promo code applied |
| pricing.events | promo.created | New promo code created |

### Consumed Events
None - Pricing Service does not consume events

## Database Schema

### Redis Data Structures

**Surge Multipliers**:
- Key: `surge:{area_hash}` (geohash-based)
- Type: String
- TTL: 15 minutes
- Value: Current surge multiplier (1.0 - 3.0)

**Demand Tracking**:
- Key: `demand:{area_hash}:{timestamp}`
- Type: Counter
- TTL: 1 hour
- Value: Number of ride requests

**Promo Codes**:
- Key: `promo:{code}`
- Type: Hash
- Fields: discount_type, discount_value, min_fare, max_discount, valid_until, usage_count, max_usage

**Fare Estimates Cache**:
- Key: `estimate:{hash(pickup,dropoff,vehicle_type)}`
- Type: Hash
- TTL: 5 minutes
- Fields: base_fare, distance_fare, time_fare, total, surge_multiplier

## Pricing Formula

### Fare Calculation:
```
base_fare = BASE_FARE[vehicle_type]
distance_fare = distance_km * PER_KM_RATE[vehicle_type]
time_fare = duration_minutes * PER_MINUTE_RATE
subtotal = base_fare + distance_fare + time_fare + BOOKING_FEE

surge_amount = subtotal * (surge_multiplier - 1)
total_before_discount = subtotal + surge_amount

discount = calculate_promo_discount(promo_code, total_before_discount)
final_fare = max(total_before_discount - discount, MIN_FARE)
```

### Surge Pricing Algorithm:
```
demand_ratio = active_rides / available_drivers

if demand_ratio < SURGE_THRESHOLD_HIGH:
    surge_multiplier = 1.0
elif demand_ratio < SURGE_THRESHOLD_CRITICAL:
    surge_multiplier = 1.0 + (demand_ratio - 0.8) * 5  // 1.0 - 1.5x
else:
    surge_multiplier = min(1.5 + (demand_ratio - 0.9) * 15, MAX_SURGE_MULTIPLIER)
```

## Promo Code Types

1. **Percentage Discount**: X% off total fare
2. **Fixed Amount**: Fixed NGN discount
3. **First Ride**: Special discount for new users
4. **Referral**: Referral program discounts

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

## Performance Optimizations
- Fare estimates cached for 5 minutes
- Surge calculations use geohash for area bucketing
- Batch route calculations with Google Maps
- Redis-based caching for all pricing data

## Health Checks
- Endpoint: `GET /api/v1/health`
- Checks: Redis connection, service uptime
- Response: `{ status: 'healthy', service: 'pricing-service' }`

## Deployment
- Docker image: `rideflow/pricing-service:latest`
- Kubernetes: See `/infrastructure/kubernetes/base/services/pricing-service.yaml`
- Requires: Redis instance
- Scaling: Stateless service, can scale horizontally
