# RideFlow Local Development Setup Guide

## Prerequisites

- Node.js 18+ 
- Docker & Docker Compose
- PostgreSQL 14+
- Redis 7+
- MongoDB 6+

## Quick Start

### 1. Clone and Install Dependencies

```bash
# Install root dependencies
npm install

# Install all service dependencies
npm run install:all
```

### 2. Start Infrastructure (Docker)

```bash
# Start databases and message queue
docker-compose -f infrastructure/docker/docker-compose.yml up -d

# Services started:
# - PostgreSQL: localhost:5432
# - Redis: localhost:6379
# - MongoDB: localhost:27017
# - Kafka: localhost:9092
```

### 3. Run Database Migrations

```bash
# Run migrations for all services
npm run prisma:migrate

# Or individually:
cd backend/services/user-service && npx prisma migrate dev
cd backend/services/driver-service && npx prisma migrate dev
cd backend/services/ride-service && npx prisma migrate dev
cd backend/services/payment-service && npx prisma migrate dev
```

### 4. Seed Test Data

```bash
npm run db:seed
```

### 5. Start Backend Services

**Option A: Start all services (Docker)**
```bash
docker-compose up -d
```

**Option B: Start services individually (Development)**
```bash
# Terminal 1: API Gateway
cd backend/services/api-gateway && npm run dev

# Terminal 2: Auth Service
cd backend/services/auth-service && npm run dev

# Terminal 3: User Service
cd backend/services/user-service && npm run dev

# Terminal 4: Driver Service  
cd backend/services/driver-service && npm run dev

# Terminal 5: Ride Service
cd backend/services/ride-service && npm run dev

# ... continue for other services
```

### 6. Start Frontend Applications

**Admin Dashboard:**
```bash
cd apps/web-app/admin && npm run dev
# Open: http://localhost:5173
```

**Mobile App (React Native):**
```bash
cd apps/mobile-app/mobile

# iOS
npm run ios

# Android
npm run android
```

## Service Ports Reference

| Service | Port | Health Check |
|---------|------|--------------|
| API Gateway | 3000 | http://localhost:3000/health |
| Auth Service | 3001 | http://localhost:3001/health |
| User Service | 3002 | http://localhost:3002/health |
| Driver Service | 3003 | http://localhost:3003/health |
| Notification | 3004 | http://localhost:3004/health |
| Pricing | 3005 | http://localhost:3005/health |
| Payment | 3006 | http://localhost:3006/health |
| Matching | 3007 | http://localhost:3007/health |
| Ride | 3010 | http://localhost:3010/health |
| Negotiation | 3011 | http://localhost:3011/health |
| Loyalty | 3012 | http://localhost:3012/health |
| Admin | 3013 | http://localhost:3013/health |
| Safety | 3014 | http://localhost:3014/health |
| Subscription | 3015 | http://localhost:3015/health |

## Test User Credentials

See [TEST_CREDENTIALS.md](./TEST_CREDENTIALS.md) for all test accounts.

### Quick Login (Admin Dashboard)
- Email: `admin@rideflow.test`
- Password: `Admin@123`

### Quick Login (Mobile App - Rider)
- Email: `rider1@rideflow.test`
- Password: `Test@123`

### Quick Login (Mobile App - Driver)
- Email: `driver1@rideflow.test`
- Password: `Test@123`

## API Testing

### Using cURL

```bash
# Login
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"rider1@rideflow.test","password":"Test@123"}'

# Get Profile (with token)
curl http://localhost:3000/api/v1/users/profile \
  -H "Authorization: Bearer YOUR_TOKEN"

# Get Loyalty Status
curl http://localhost:3000/api/v1/loyalty/status \
  -H "Authorization: Bearer YOUR_TOKEN"

# Request a Ride
curl -X POST http://localhost:3000/api/v1/rides \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -d '{
    "pickupLocation": {"lat": 40.7128, "lng": -74.0060},
    "pickupAddress": "123 Main St, New York",
    "dropoffLocation": {"lat": 40.7580, "lng": -73.9855},
    "dropoffAddress": "Times Square, New York",
    "vehicleType": "STANDARD"
  }'
```

## Troubleshooting

### Port Already in Use
```bash
# Find process using port
netstat -ano | findstr :3000
# Kill process
taskkill /PID <PID> /F
```

### Database Connection Issues
```bash
# Check PostgreSQL is running
docker ps | grep postgres

# Restart database
docker-compose restart postgres
```

### Redis Connection Issues
```bash
# Check Redis is running
docker ps | grep redis

# Test Redis connection
redis-cli ping
```

### Clear All Data
```bash
# Reset databases
npm run db:reset

# Clear Redis cache
redis-cli FLUSHALL
```

## Environment Variables

Each service requires a `.env` file. Copy from `.env.example`:

```bash
# For each service
cp backend/services/<service-name>/.env.example backend/services/<service-name>/.env
```

### Required Environment Variables

```env
# Database
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/rideflow

# Redis
REDIS_URL=redis://localhost:6379

# JWT
JWT_SECRET=your_jwt_secret_here
JWT_EXPIRES_IN=24h

# Service URLs (for inter-service communication)
AUTH_SERVICE_URL=http://localhost:3001
USER_SERVICE_URL=http://localhost:3002
DRIVER_SERVICE_URL=http://localhost:3003
RIDE_SERVICE_URL=http://localhost:3010
```

## Mobile App Configuration

### iOS Setup
1. Install CocoaPods: `sudo gem install cocoapods`
2. Install pods: `cd ios && pod install`
3. Run: `npm run ios`

### Android Setup
1. Set ANDROID_HOME environment variable
2. Accept SDK licenses: `sdkmanager --licenses`
3. Run: `npm run android`

### Connecting to Local Backend
For physical devices, update API_URL in `.env`:
```
API_URL=http://YOUR_COMPUTER_IP:3000/api/v1
```

## Running Tests

```bash
# Unit tests
npm test

# Integration tests
npm run test:integration

# E2E tests
npm run test:e2e
```
