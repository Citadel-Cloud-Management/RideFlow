# 🚀 Setup Guide

## RideFlow Platform Development Environment

**Version 2.0 | December 2025**

---

## Table of Contents

1. [Prerequisites](#1-prerequisites)
2. [Repository Setup](#2-repository-setup)
3. [Infrastructure Services](#3-infrastructure-services)
4. [Backend Services](#4-backend-services)
5. [Mobile Applications](#5-mobile-applications)
6. [Admin Portal](#6-admin-portal)
7. [Environment Configuration](#7-environment-configuration)
8. [Running the Platform](#8-running-the-platform)
9. [Testing](#9-testing)
10. [Troubleshooting](#10-troubleshooting)

---

## 1. Prerequisites

### Required Software

| Software | Version | Purpose | Installation |
|----------|---------|---------|--------------|
| **Docker** | 24.0+ | Container runtime | [Install Docker](https://docs.docker.com/get-docker/) |
| **Docker Compose** | 2.20+ | Multi-container orchestration | Included with Docker Desktop |
| **Node.js** | 20 LTS | Backend services | [Install Node.js](https://nodejs.org/) |
| **Go** | 1.21+ | Dispatch engine | [Install Go](https://golang.org/dl/) |
| **Python** | 3.11+ | AI/ML services | [Install Python](https://python.org/downloads/) |
| **Flutter** | 3.16+ | Mobile applications | [Install Flutter](https://flutter.dev/docs/get-started/install) |
| **Git** | 2.40+ | Version control | [Install Git](https://git-scm.com/downloads) |

### Optional Tools

| Software | Purpose |
|----------|---------|
| **VS Code** | Recommended IDE |
| **Postman** | API testing |
| **pgAdmin** | PostgreSQL GUI |
| **MongoDB Compass** | MongoDB GUI |
| **Redis Insight** | Redis GUI |

### System Requirements

| Resource | Minimum | Recommended |
|----------|---------|-------------|
| **CPU** | 4 cores | 8 cores |
| **RAM** | 8 GB | 16 GB |
| **Disk** | 50 GB SSD | 100 GB SSD |
| **OS** | macOS 12+, Ubuntu 22.04+, Windows 11 | macOS 14+, Ubuntu 24.04+ |

---

## 2. Repository Setup

### Clone the Repository

```bash
# Clone the main repository
git clone https://github.com/your-org/ridehailing-platform.git
cd ridehailing-platform

# Initialize submodules (if any)
git submodule update --init --recursive
```

### Project Structure Overview

```
ridehailing-platform/
├── apps/
│   ├── rider-app/          # Flutter rider application
│   ├── driver-app/         # Flutter driver application
│   └── admin-portal/       # React admin dashboard
├── services/
│   ├── auth-service/       # Node.js authentication
│   ├── user-service/       # Node.js user management
│   ├── driver-service/     # Node.js driver management
│   ├── trip-service/       # Go trip lifecycle
│   ├── dispatch-engine/    # Go dispatch/matching
│   ├── pricing-service/    # Python fare calculation
│   ├── payment-service/    # Node.js payments
│   ├── notification-service/ # Node.js notifications
│   ├── location-service/   # Node.js real-time
│   ├── analytics-service/  # Python analytics
│   └── ai-ml-service/      # Python AI/ML
├── infrastructure/
│   ├── docker/             # Dockerfiles
│   ├── kubernetes/         # K8s manifests
│   └── terraform/          # IaC
├── shared/
│   ├── proto/              # Protocol buffers
│   └── schemas/            # JSON schemas
├── docs/                   # Documentation
├── docker-compose.yml      # Local development
├── Makefile               # Build automation
└── .env.example           # Environment template
```

---

## 3. Infrastructure Services

### Start Infrastructure with Docker Compose

```bash
# Navigate to project root
cd ridehailing-platform

# Copy environment template
cp .env.example .env

# Start all infrastructure services
docker-compose up -d postgres mongodb redis kafka elasticsearch

# Verify services are running
docker-compose ps
```

### Infrastructure Services Details

| Service | Port | Description |
|---------|------|-------------|
| PostgreSQL | 5432 | Primary database |
| MongoDB | 27017 | Geospatial database |
| Redis | 6379 | Cache & pub/sub |
| Kafka | 9092 | Event streaming |
| Zookeeper | 2181 | Kafka coordinator |
| Elasticsearch | 9200 | Search & logging |
| Kibana | 5601 | Log visualization |

### Docker Compose Configuration

```yaml
# docker-compose.yml (excerpt)
version: '3.8'

services:
  postgres:
    image: postgres:15-alpine
    environment:
      POSTGRES_USER: rideflow
      POSTGRES_PASSWORD: rideflow_dev
      POSTGRES_DB: rideflow
    ports:
      - "5432:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data
      - ./infrastructure/docker/postgres/init.sql:/docker-entrypoint-initdb.d/init.sql

  mongodb:
    image: mongo:7.0
    environment:
      MONGO_INITDB_ROOT_USERNAME: rideflow
      MONGO_INITDB_ROOT_PASSWORD: rideflow_dev
    ports:
      - "27017:27017"
    volumes:
      - mongodb_data:/data/db

  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"
    command: redis-server --appendonly yes
    volumes:
      - redis_data:/data

  kafka:
    image: confluentinc/cp-kafka:7.5.0
    depends_on:
      - zookeeper
    ports:
      - "9092:9092"
    environment:
      KAFKA_BROKER_ID: 1
      KAFKA_ZOOKEEPER_CONNECT: zookeeper:2181
      KAFKA_ADVERTISED_LISTENERS: PLAINTEXT://localhost:9092
      KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR: 1

  zookeeper:
    image: confluentinc/cp-zookeeper:7.5.0
    environment:
      ZOOKEEPER_CLIENT_PORT: 2181
    ports:
      - "2181:2181"

  elasticsearch:
    image: elasticsearch:8.11.0
    environment:
      - discovery.type=single-node
      - xpack.security.enabled=false
    ports:
      - "9200:9200"
    volumes:
      - elasticsearch_data:/usr/share/elasticsearch/data

volumes:
  postgres_data:
  mongodb_data:
  redis_data:
  elasticsearch_data:
```

### Initialize Databases

```bash
# Run database migrations
make migrate

# Or manually:
# PostgreSQL migrations
cd services/user-service
npm run migrate

# MongoDB indexes
cd services/location-service
npm run setup-indexes

# Create Kafka topics
docker-compose exec kafka kafka-topics --create \
  --bootstrap-server localhost:9092 \
  --topic trips \
  --partitions 6 \
  --replication-factor 1
```

---

## 4. Backend Services

### Install Dependencies

```bash
# Install all Node.js service dependencies
make install-node-services

# Or manually for each service:
cd services/auth-service && npm install
cd services/user-service && npm install
cd services/driver-service && npm install
cd services/payment-service && npm install
cd services/notification-service && npm install
cd services/location-service && npm install

# Install Go service dependencies
cd services/trip-service && go mod download
cd services/dispatch-engine && go mod download

# Install Python service dependencies
cd services/pricing-service && pip install -r requirements.txt
cd services/analytics-service && pip install -r requirements.txt
cd services/ai-ml-service && pip install -r requirements.txt
```

### Start Individual Services

```bash
# Terminal 1: Auth Service
cd services/auth-service
npm run dev

# Terminal 2: User Service
cd services/user-service
npm run dev

# Terminal 3: Driver Service
cd services/driver-service
npm run dev

# Terminal 4: Trip Service (Go)
cd services/trip-service
go run cmd/server/main.go

# Terminal 5: Dispatch Engine (Go)
cd services/dispatch-engine
go run cmd/server/main.go

# Terminal 6: Pricing Service (Python)
cd services/pricing-service
uvicorn app.main:app --reload --port 8006

# Terminal 7: Payment Service
cd services/payment-service
npm run dev

# Terminal 8: Notification Service
cd services/notification-service
npm run dev

# Terminal 9: Location Service
cd services/location-service
npm run dev

# Terminal 10: Analytics Service (Python)
cd services/analytics-service
uvicorn app.main:app --reload --port 8010

# Terminal 11: AI/ML Service (Python)
cd services/ai-ml-service
uvicorn app.main:app --reload --port 8011
```

### Start All Services with Make

```bash
# Start all services (uses tmux or background processes)
make dev

# Or with Docker Compose
docker-compose up -d
```

### Service Ports

| Service | Port | Health Check |
|---------|------|--------------|
| Auth Service | 8001 | /health |
| User Service | 8002 | /health |
| Driver Service | 8003 | /health |
| Trip Service | 8004 | /health |
| Dispatch Engine | 8005 | /health |
| Pricing Service | 8006 | /health |
| Payment Service | 8007 | /health |
| Notification Service | 8008 | /health |
| Location Service | 8009 | /health |
| Analytics Service | 8010 | /health |
| AI/ML Service | 8011 | /health |

---

## 5. Mobile Applications

### Flutter Setup

```bash
# Verify Flutter installation
flutter doctor

# Expected output should show:
# [✓] Flutter
# [✓] Android toolchain
# [✓] Xcode (for iOS)
# [✓] VS Code or Android Studio
```

### Rider App Setup

```bash
# Navigate to rider app
cd apps/rider-app

# Get dependencies
flutter pub get

# Generate code (freezed, json_serializable)
flutter pub run build_runner build --delete-conflicting-outputs

# Run on iOS Simulator
flutter run -d ios

# Run on Android Emulator
flutter run -d android

# Run on Chrome (web)
flutter run -d chrome
```

### Driver App Setup

```bash
# Navigate to driver app
cd apps/driver-app

# Get dependencies
flutter pub get

# Generate code
flutter pub run build_runner build --delete-conflicting-outputs

# Run on device/emulator
flutter run
```

### Mobile Environment Configuration

Create `apps/rider-app/lib/config/env.dart`:

```dart
class Environment {
  static const String apiBaseUrl = 'http://localhost:8080/api/v1';
  static const String wsBaseUrl = 'ws://localhost:8009';
  static const String googleMapsApiKey = 'YOUR_GOOGLE_MAPS_API_KEY';
  static const String stripePublishableKey = 'pk_test_...';
}
```

### Running on Physical Device

```bash
# For iOS (requires Mac)
# 1. Open Xcode and sign the app
# 2. Connect device via USB
flutter run -d <device_id>

# For Android
# 1. Enable USB debugging on device
# 2. Connect device via USB
flutter run -d <device_id>

# List connected devices
flutter devices
```

---

## 6. Admin Portal

### React Admin Setup

```bash
# Navigate to admin portal
cd apps/admin-portal

# Install dependencies
npm install

# Start development server
npm run dev

# Access at http://localhost:3000
```

### Admin Portal Configuration

Create `apps/admin-portal/.env.local`:

```env
VITE_API_BASE_URL=http://localhost:8080/api/v1
VITE_WS_BASE_URL=ws://localhost:8009
VITE_GOOGLE_MAPS_API_KEY=YOUR_GOOGLE_MAPS_API_KEY
```

---

## 7. Environment Configuration

### Master Environment File

Create `.env` in project root:

```env
# Database Configuration
POSTGRES_HOST=localhost
POSTGRES_PORT=5432
POSTGRES_USER=rideflow
POSTGRES_PASSWORD=rideflow_dev
POSTGRES_DB=rideflow
DATABASE_URL=postgresql://rideflow:rideflow_dev@localhost:5432/rideflow

MONGODB_HOST=localhost
MONGODB_PORT=27017
MONGODB_USER=rideflow
MONGODB_PASSWORD=rideflow_dev
MONGODB_URL=mongodb://rideflow:rideflow_dev@localhost:27017/rideflow

REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_URL=redis://localhost:6379

# Kafka Configuration
KAFKA_BROKERS=localhost:9092

# Elasticsearch Configuration
ELASTICSEARCH_URL=http://localhost:9200

# JWT Configuration
JWT_ACCESS_SECRET=your-super-secret-access-key-change-in-production
JWT_REFRESH_SECRET=your-super-secret-refresh-key-change-in-production

# External Services
GOOGLE_MAPS_API_KEY=your-google-maps-api-key
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
TWILIO_ACCOUNT_SID=your-twilio-sid
TWILIO_AUTH_TOKEN=your-twilio-token
SENDGRID_API_KEY=your-sendgrid-key
FIREBASE_PROJECT_ID=your-firebase-project

# Service URLs (for inter-service communication)
AUTH_SERVICE_URL=http://localhost:8001
USER_SERVICE_URL=http://localhost:8002
DRIVER_SERVICE_URL=http://localhost:8003
TRIP_SERVICE_URL=http://localhost:8004
DISPATCH_SERVICE_URL=http://localhost:8005
PRICING_SERVICE_URL=http://localhost:8006
PAYMENT_SERVICE_URL=http://localhost:8007
NOTIFICATION_SERVICE_URL=http://localhost:8008
LOCATION_SERVICE_URL=http://localhost:8009

# Environment
NODE_ENV=development
LOG_LEVEL=debug
```

### Service-Specific Configuration

Each service has its own `.env` file that extends the root configuration:

```bash
# Copy templates for each service
cp services/auth-service/.env.example services/auth-service/.env
cp services/user-service/.env.example services/user-service/.env
# ... repeat for all services
```

---

## 8. Running the Platform

### Quick Start (All Services)

```bash
# 1. Start infrastructure
docker-compose up -d postgres mongodb redis kafka elasticsearch

# 2. Wait for services to be healthy (about 30 seconds)
sleep 30

# 3. Run migrations
make migrate

# 4. Start all application services
make dev

# 5. Start mobile app (new terminal)
cd apps/rider-app && flutter run

# 6. Access admin portal at http://localhost:3000
cd apps/admin-portal && npm run dev
```

### Health Check

```bash
# Check all services are running
make health-check

# Or manually curl each service
curl http://localhost:8001/health
curl http://localhost:8002/health
# ... etc
```

### Seed Development Data

```bash
# Seed test users, drivers, and trips
make seed

# Or manually
node scripts/seed-dev-data.js
```

---

## 9. Testing

### Running Unit Tests

```bash
# Run all tests
make test

# Node.js services
cd services/auth-service && npm test
cd services/user-service && npm test

# Go services
cd services/trip-service && go test ./...
cd services/dispatch-engine && go test ./...

# Python services
cd services/pricing-service && pytest
cd services/ai-ml-service && pytest

# Flutter apps
cd apps/rider-app && flutter test
cd apps/driver-app && flutter test
```

### Running Integration Tests

```bash
# Ensure infrastructure is running
docker-compose up -d

# Run integration tests
make test-integration

# Or manually
cd tests/integration && npm test
```

### Running E2E Tests

```bash
# Start all services
make dev

# Run E2E tests
make test-e2e

# Or with specific test file
cd tests/e2e && npx playwright test booking.spec.ts
```

### Code Coverage

```bash
# Generate coverage report
make coverage

# View HTML report
open coverage/lcov-report/index.html
```

---

## 10. Troubleshooting

### Common Issues

#### Docker Compose Won't Start

```bash
# Check Docker is running
docker info

# Reset Docker resources
docker-compose down -v
docker system prune -af
docker-compose up -d
```

#### PostgreSQL Connection Refused

```bash
# Check PostgreSQL is running
docker-compose logs postgres

# Verify port is available
lsof -i :5432

# Restart PostgreSQL
docker-compose restart postgres
```

#### Kafka Consumer Lag

```bash
# Check consumer group status
docker-compose exec kafka kafka-consumer-groups \
  --bootstrap-server localhost:9092 \
  --describe --group trip-processor

# Reset consumer offset if needed
docker-compose exec kafka kafka-consumer-groups \
  --bootstrap-server localhost:9092 \
  --group trip-processor \
  --reset-offsets --to-earliest \
  --topic trips --execute
```

#### Flutter Build Errors

```bash
# Clean and rebuild
flutter clean
flutter pub get
flutter pub run build_runner build --delete-conflicting-outputs

# For iOS: Update pods
cd ios && pod install --repo-update
```

#### Node.js Memory Issues

```bash
# Increase Node.js memory limit
export NODE_OPTIONS="--max-old-space-size=4096"
npm run dev
```

### Useful Commands

```bash
# View all logs
docker-compose logs -f

# View specific service logs
docker-compose logs -f auth-service

# Access PostgreSQL CLI
docker-compose exec postgres psql -U rideflow -d rideflow

# Access MongoDB CLI
docker-compose exec mongodb mongosh -u rideflow -p rideflow_dev

# Access Redis CLI
docker-compose exec redis redis-cli

# Kafka topics list
docker-compose exec kafka kafka-topics --list --bootstrap-server localhost:9092
```

### Getting Help

- **Documentation**: Check the `/docs` directory
- **Issues**: Open a GitHub issue
- **Slack**: #rideflow-dev channel
- **Email**: dev-support@rideflow.io

---

*This setup guide is maintained by the RideFlow Engineering Team. Last updated: December 2025*
