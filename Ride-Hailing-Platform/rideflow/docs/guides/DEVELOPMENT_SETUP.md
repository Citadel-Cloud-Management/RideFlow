# RideFlow Development Setup Guide

## Overview

This guide walks you through setting up the RideFlow platform for local development. By the end, you'll have all 20+ microservices running locally with supporting infrastructure.

---

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Quick Start](#quick-start)
3. [Detailed Setup](#detailed-setup)
4. [Running Services](#running-services)
5. [Development Workflows](#development-workflows)
6. [Testing](#testing)
7. [Common Issues](#common-issues)
8. [IDE Setup](#ide-setup)

---

## Prerequisites

### Required Software

| Software | Version | Installation |
|----------|---------|--------------|
| Node.js | 20.x LTS | [nodejs.org](https://nodejs.org) |
| npm | 10.x | Comes with Node.js |
| Docker | 24.x+ | [docker.com](https://docker.com) |
| Docker Compose | 2.x+ | Included with Docker Desktop |
| Git | 2.40+ | [git-scm.com](https://git-scm.com) |
| Python | 3.11+ | For Analytics Service |

### Optional but Recommended

| Software | Purpose |
|----------|---------|
| VS Code | IDE with excellent TypeScript support |
| Postman/Insomnia | API testing |
| TablePlus/pgAdmin | Database GUI |
| Redis Insight | Redis visualization |
| MongoDB Compass | MongoDB GUI |

### System Requirements

- **CPU**: 4+ cores recommended
- **RAM**: 16GB minimum (8GB possible with limited services)
- **Disk**: 20GB free space
- **OS**: Windows 10/11, macOS 12+, Ubuntu 20.04+

---

## Quick Start

For experienced developers who want to get running quickly:

```bash
# Clone repository
git clone https://github.com/your-org/Ride-Hailing-Platform.git
cd Ride-Hailing-Platform

# Start infrastructure (databases, message queue)
docker-compose up -d postgres redis mongodb kafka zookeeper

# Wait for services to be healthy
docker-compose ps

# Install dependencies for all services
npm run install:all

# Copy environment files
npm run setup:env

# Run database migrations
npm run migrate:all

# Start all services in development mode
npm run dev
```

---

## Detailed Setup

### Step 1: Clone the Repository

```bash
# HTTPS
git clone https://github.com/your-org/Ride-Hailing-Platform.git

# SSH
git clone git@github.com:your-org/Ride-Hailing-Platform.git

cd Ride-Hailing-Platform
```

### Step 2: Start Infrastructure

The platform requires several infrastructure components:

```bash
# Start all infrastructure
docker-compose up -d postgres redis mongodb kafka zookeeper

# Verify containers are running
docker-compose ps
```

**Expected output:**
```
NAME                   STATUS          PORTS
rideflow-postgres      Up (healthy)    0.0.0.0:5433->5432/tcp
rideflow-redis         Up (healthy)    0.0.0.0:6380->6379/tcp
rideflow-mongodb       Up (healthy)    0.0.0.0:27018->27017/tcp
rideflow-kafka         Up (healthy)    0.0.0.0:9092->9092/tcp
rideflow-zookeeper     Up (healthy)    0.0.0.0:2181->2181/tcp
```

### Step 3: Configure Environment Variables

Each service needs its own `.env` file:

```bash
# Automated setup (copies all .env.example files)
npm run setup:env

# Or manually for each service
cd backend/services/auth-service
cp .env.example .env
# Edit .env with your values
```

**Key variables to update:**
- `JWT_SECRET`: Set a secure random string (min 32 chars)
- `DATABASE_URL`: Already configured for Docker
- `REDIS_URL`: Already configured for Docker

### Step 4: Install Dependencies

```bash
# Install all dependencies (monorepo)
npm install

# Install for specific service
cd backend/services/auth-service
npm install
```

### Step 5: Database Setup

**Run Migrations:**
```bash
# For each service with Prisma
cd backend/services/auth-service
npx prisma migrate dev

# Or run all migrations
npm run migrate:all
```

**Seed Data (Optional):**
```bash
# Apply seed data for development
npm run seed
```

### Step 6: Start Development Servers

**Option 1: Start All Services**
```bash
npm run dev
```

**Option 2: Start Specific Services**
```bash
# In separate terminals
cd backend/services/api-gateway && npm run dev
cd backend/services/auth-service && npm run dev
cd backend/services/ride-service && npm run dev
# ... etc
```

**Option 3: Docker Compose (Full Stack)**
```bash
docker-compose up --build
```

---

## Running Services

### Service Ports

| Service | Port | URL |
|---------|------|-----|
| API Gateway | 3000 | http://localhost:3000 |
| Auth Service | 3001 | http://localhost:3001 |
| User Service | 3002 | http://localhost:3002 |
| Driver Service | 3003 | http://localhost:3003 |
| Notification Service | 3004 | http://localhost:3004 |
| Pricing Service | 3005 | http://localhost:3005 |
| Payment Service | 3006 | http://localhost:3006 |
| Matching Service | 3007 | http://localhost:3007 |
| Subscription Service | 3008 | http://localhost:3008 |
| Negotiation Service | 3009 | http://localhost:3009 |
| Ride Service | 3010 | http://localhost:3010 |
| Loyalty Service | 3012 | http://localhost:3012 |
| Maps Service | 3013 | http://localhost:3013 |
| Safety Service | 3014 | http://localhost:3014 |
| AI Service | 3015 | http://localhost:3015 |
| Admin Service | 3016 | http://localhost:3016 |
| Pooling Service | 3017 | http://localhost:3017 |
| Driver Finance Service | 3018 | http://localhost:3018 |
| Sustainability Service | 3019 | http://localhost:3019 |
| Analytics Service | 8000 | http://localhost:8000 |

### Infrastructure Ports

| Service | Port | URL |
|---------|------|-----|
| PostgreSQL | 5433 | localhost:5433 |
| Redis | 6380 | localhost:6380 |
| MongoDB | 27018 | localhost:27018 |
| Kafka | 9092 | localhost:9092 |
| Zookeeper | 2181 | localhost:2181 |

### Frontend Applications

| App | Port | Start Command |
|-----|------|---------------|
| Rider Web App | 5173 | `cd apps/web-app/rider && npm run dev` |
| Driver Web App | 5174 | `cd apps/web-app/driver && npm run dev` |
| Admin Dashboard | 5175 | `cd apps/web-app/admin && npm run dev` |

---

## Development Workflows

### Common Commands

```bash
# Start development (with hot reload)
npm run dev

# Build for production
npm run build

# Run tests
npm run test

# Run linter
npm run lint

# Format code
npm run format

# Type check
npm run type-check
```

### Working with a Single Service

```bash
cd backend/services/auth-service

# Start development server
npm run dev

# Run tests
npm run test
npm run test:watch    # Watch mode
npm run test:coverage # With coverage

# Build
npm run build

# Start production build
npm start
```

### Database Operations

```bash
# Prisma commands
cd backend/services/auth-service

# Create migration
npx prisma migrate dev --name add_user_field

# Apply migrations
npx prisma migrate deploy

# Reset database
npx prisma migrate reset

# Open Prisma Studio (GUI)
npx prisma studio

# Generate client
npx prisma generate
```

### Working with Docker

```bash
# Start infrastructure
docker-compose up -d postgres redis mongodb kafka zookeeper

# Start all services
docker-compose up -d

# View logs
docker-compose logs -f auth-service
docker-compose logs -f --tail=100

# Restart a service
docker-compose restart auth-service

# Rebuild and restart
docker-compose up -d --build auth-service

# Stop everything
docker-compose down

# Stop and remove volumes (reset data)
docker-compose down -v
```

### Git Workflow

```bash
# Create feature branch
git checkout -b feature/your-feature

# Make changes and commit
git add .
git commit -m "feat: add your feature"

# Push and create PR
git push origin feature/your-feature

# Keep branch updated
git fetch origin
git rebase origin/main
```

---

## Testing

### Unit Tests

```bash
# Run all tests
npm run test

# Run for specific service
cd backend/services/auth-service
npm run test

# Watch mode
npm run test:watch

# With coverage
npm run test:coverage
```

### Integration Tests

```bash
# Ensure infrastructure is running
docker-compose up -d postgres redis mongodb

# Run integration tests
npm run test:integration
```

### E2E Tests

```bash
# Start all services
docker-compose up -d

# Run E2E tests
npm run test:e2e
```

### API Testing with Postman

1. Import collection: `docs/api/postman_collection.json`
2. Set environment variables:
   - `BASE_URL`: `http://localhost:3000`
   - `AUTH_TOKEN`: (obtained from login)
3. Run requests

---

## Common Issues

### Port Already in Use

```bash
# Find process using port
lsof -i :3000
# or on Windows
netstat -ano | findstr :3000

# Kill process
kill -9 <PID>
# or on Windows
taskkill /PID <PID> /F
```

### Docker Issues

```bash
# Reset Docker environment
docker-compose down -v
docker system prune -af --volumes
docker-compose up -d
```

### Node Modules Issues

```bash
# Clean install
rm -rf node_modules package-lock.json
npm install
```

### Database Connection Issues

```bash
# Check if database is running
docker-compose ps postgres

# Test connection
docker exec -it rideflow-postgres psql -U postgres -c "\l"

# Check logs
docker-compose logs postgres
```

### Prisma Issues

```bash
# Regenerate client
npx prisma generate

# Reset database
npx prisma migrate reset

# Check migration status
npx prisma migrate status
```

---

## IDE Setup

### VS Code

**Recommended Extensions:**
- ESLint
- Prettier
- TypeScript and JavaScript Language Features
- Prisma
- Docker
- GitLens
- REST Client

**Workspace Settings** (`.vscode/settings.json`):
```json
{
  "editor.formatOnSave": true,
  "editor.defaultFormatter": "esbenp.prettier-vscode",
  "editor.codeActionsOnSave": {
    "source.fixAll.eslint": true
  },
  "typescript.preferences.importModuleSpecifier": "relative",
  "typescript.updateImportsOnFileMove.enabled": "always"
}
```

**Launch Configuration** (`.vscode/launch.json`):
```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "name": "Debug Auth Service",
      "type": "node",
      "request": "launch",
      "runtimeExecutable": "npm",
      "runtimeArgs": ["run", "dev"],
      "cwd": "${workspaceFolder}/backend/services/auth-service",
      "console": "integratedTerminal"
    }
  ]
}
```

### WebStorm/IntelliJ

1. Open project as existing project
2. Enable ESLint: Settings > Languages > JavaScript > Code Quality Tools > ESLint
3. Enable Prettier: Settings > Languages > JavaScript > Prettier
4. Configure TypeScript: Settings > Languages > TypeScript

---

## Project Structure

```
Ride-Hailing-Platform/
├── apps/
│   ├── mobile-app/             # React Native mobile app
│   └── web-app/
│       ├── admin/              # Admin dashboard (React)
│       ├── driver/             # Driver web app (React)
│       └── rider/              # Rider web app (React)
├── backend/
│   ├── services/
│   │   ├── admin-service/
│   │   ├── ai-service/
│   │   ├── api-gateway/
│   │   ├── auth-service/
│   │   ├── driver-finance-service/
│   │   ├── driver-service/
│   │   ├── loyalty-service/
│   │   ├── maps-service/
│   │   ├── matching-service/
│   │   ├── negotiation-service/
│   │   ├── notification-service/
│   │   ├── payment-service/
│   │   ├── pooling-service/
│   │   ├── pricing-service/
│   │   ├── ride-service/
│   │   ├── safety-service/
│   │   ├── subscription-service/
│   │   ├── sustainability-service/
│   │   └── user-service/
│   └── shared/
│       ├── database/           # Database migrations, seeds
│       └── proto/              # Protobuf definitions
├── docs/
│   ├── api/                    # API documentation
│   ├── architecture/           # Architecture docs
│   └── guides/                 # User and dev guides
├── infrastructure/
│   ├── docker/                 # Dockerfiles
│   ├── docker-compose/         # Compose files
│   ├── kubernetes/             # K8s manifests
│   ├── monitoring/             # Grafana, Prometheus
│   └── terraform/              # IaC for Azure
├── tests/
│   ├── e2e/                    # End-to-end tests
│   ├── integration/            # Integration tests
│   └── security/               # Security tests
├── docker-compose.yml          # Main compose file
├── package.json                # Root package.json
└── README.md
```

---

## Next Steps

After completing setup:

1. **Explore the API**: Check `docs/api/` for API documentation
2. **Read Architecture**: Review `docs/architecture/` for system design
3. **Run Tests**: Ensure everything works with `npm run test`
4. **Make a Change**: Try modifying a service and see hot reload
5. **Create a PR**: Follow the contributing guidelines

---

## Getting Help

- **Documentation**: Check the `docs/` folder
- **Issues**: Search existing GitHub issues
- **Slack**: Join #platform-dev channel
- **Email**: dev-support@rideflow.com

---

Happy coding!
