# RideFlow Development Environment Setup

Complete guide for setting up the RideFlow development environment on your local machine.

## Table of Contents
1. [Prerequisites](#prerequisites)
2. [Quick Start (5-minute setup)](#quick-start-5-minute-setup)
3. [Detailed Setup Steps](#detailed-setup-steps)
4. [Environment Variables](#environment-variables)
5. [Running Services](#running-services)
6. [Database Setup](#database-setup)
7. [Testing](#testing)
8. [Common Issues & Troubleshooting](#common-issues--troubleshooting)
9. [IDE Setup](#ide-setup)

---

## Prerequisites

Before setting up RideFlow, ensure you have the following installed:

### Required Software

| Software | Minimum Version | Installation |
|----------|----------------|--------------|
| **Node.js** | 20.0.0+ | [Download](https://nodejs.org/) |
| **pnpm** | 8.0.0+ | `npm install -g pnpm` |
| **Docker** | 24.0+ | [Download](https://www.docker.com/products/docker-desktop) |
| **Docker Compose** | 2.0+ | Included with Docker Desktop |
| **Git** | 2.30+ | [Download](https://git-scm.com/) |

### Optional but Recommended

- **VS Code** - Recommended IDE with excellent TypeScript support
- **Postman** or **Insomnia** - For API testing
- **MongoDB Compass** - MongoDB GUI (optional)
- **pgAdmin** - PostgreSQL GUI (optional)

### Verify Installation

Run these commands to verify your setup:

```bash
node --version    # Should be v20.0.0 or higher
pnpm --version    # Should be 8.0.0 or higher
docker --version  # Should be 24.0 or higher
docker compose version  # Should be v2.0 or higher
git --version     # Should be 2.30 or higher
```

---

## Quick Start (5-minute setup)

For developers who want to get up and running quickly:

```bash
# 1. Clone the repository
git clone https://github.com/rideflow/rideflow.git
cd rideflow

# 2. Run the automated setup script
chmod +x scripts/setup-dev.sh
./scripts/setup-dev.sh

# 3. Start all services
pnpm dev

# 4. Access the application
# API Gateway: http://localhost:3000
# Admin Dashboard: http://localhost:5173
```

That's it! The setup script will:
- Install all dependencies
- Start infrastructure services (PostgreSQL, Redis, MongoDB, Kafka)
- Run database migrations
- Seed test data
- Generate Prisma clients

---

## Detailed Setup Steps

For those who prefer manual setup or need to understand each step:

### Step 1: Clone the Repository

```bash
git clone https://github.com/rideflow/rideflow.git
cd rideflow
```

### Step 2: Install Dependencies

RideFlow uses pnpm for package management in a monorepo structure.

```bash
# Install pnpm globally (if not already installed)
npm install -g pnpm

# Install all workspace dependencies
pnpm install
```

This will install dependencies for:
- Root workspace
- All backend services
- All frontend applications
- Shared packages

### Step 3: Copy Environment Files

Each service requires environment configuration:

```bash
# Copy the main environment file
cp .env.example .env

# For production environment variables reference
cp .env.production.example .env.production
```

**Important:** Edit `.env` and update the following variables:
- Database passwords
- JWT secrets (minimum 32 characters)
- API keys for external services (optional for local development)

### Step 4: Start Infrastructure Services

RideFlow requires several infrastructure services:

```bash
# Start all infrastructure services
docker compose up -d postgres redis mongodb zookeeper kafka

# Verify services are running
docker compose ps
```

**Services started:**
- **PostgreSQL** (port 5433) - Main relational database
- **Redis** (port 6380) - Caching and session storage
- **MongoDB** (port 27018) - Document storage for ride tracking
- **Kafka** (port 9092/29092) - Event streaming
- **Zookeeper** (port 2181) - Kafka coordination

**Wait for health checks:**
```bash
# Check service health (wait until all show "healthy")
docker compose ps

# Or watch logs
docker compose logs -f postgres redis mongodb kafka
```

### Step 5: Run Database Migrations

Each service with a database has Prisma migrations:

```bash
# Run all migrations using turbo
pnpm db:migrate

# Or run migrations for individual services
cd backend/services/user-service && pnpm prisma migrate dev
cd backend/services/driver-service && pnpm prisma migrate dev
cd backend/services/ride-service && pnpm prisma migrate dev
cd backend/services/payment-service && pnpm prisma migrate dev
cd backend/services/admin-service && pnpm prisma migrate dev
cd backend/services/auth-service && pnpm prisma migrate dev
cd backend/services/loyalty-service && pnpm prisma migrate dev
cd backend/services/subscription-service && pnpm prisma migrate dev
```

### Step 6: Seed Test Data

Populate the database with test data:

```bash
# Seed all databases
pnpm db:seed

# Or use the seed script
chmod +x scripts/seed-data.sh
./scripts/seed-data.sh
```

This creates:
- Test users (riders, drivers, admins)
- Sample rides and transactions
- Loyalty program data
- Test payment methods

### Step 7: Generate Prisma Clients

```bash
# Generate Prisma clients for all services
pnpm prisma generate
```

### Step 8: Start Development Servers

You can start all services or individual services:

**Option A: Start all services with Turbo**
```bash
pnpm dev
```

**Option B: Start specific services**
```bash
# Start API Gateway
pnpm --filter api-gateway dev

# Start Auth Service
pnpm --filter auth-service dev

# Start User Service
pnpm --filter user-service dev
```

**Option C: Start services individually in separate terminals**
```bash
# Terminal 1
cd backend/services/api-gateway && pnpm dev

# Terminal 2
cd backend/services/auth-service && pnpm dev

# Terminal 3
cd backend/services/user-service && pnpm dev
```

---

## Environment Variables

### Required Variables

These variables MUST be set for the application to run:

| Variable | Description | Default | Required |
|----------|-------------|---------|----------|
| `NODE_ENV` | Environment (development/production) | `development` | Yes |
| `POSTGRES_URL` | PostgreSQL connection string | - | Yes |
| `REDIS_URL` | Redis connection string | - | Yes |
| `MONGODB_URL` | MongoDB connection string | - | Yes |
| `JWT_SECRET` | Secret for JWT token signing (min 32 chars) | - | Yes |
| `JWT_REFRESH_SECRET` | Secret for refresh tokens (min 32 chars) | - | Yes |

### Optional Variables (with defaults)

| Variable | Description | Default |
|----------|-------------|---------|
| `JWT_EXPIRES_IN` | Access token expiration | `15m` |
| `JWT_REFRESH_EXPIRES_IN` | Refresh token expiration | `7d` |
| `LOG_LEVEL` | Logging level | `debug` |
| `LOG_FORMAT` | Log format (json/pretty) | `json` |

### External Service Variables (Optional for Development)

These are only needed if testing specific features:

**Payment Providers:**
- `STRIPE_SECRET_KEY` - Stripe payments
- `PAYSTACK_SECRET_KEY` - Paystack (Africa) payments
- `FLUTTERWAVE_SECRET_KEY` - Flutterwave payments

**Maps & Location:**
- `GOOGLE_MAPS_API_KEY` - Google Maps integration
- `MAPBOX_ACCESS_TOKEN` - Mapbox integration

**Communication:**
- `SENDGRID_API_KEY` - Email notifications
- `TWILIO_AUTH_TOKEN` - SMS notifications
- `FCM_PROJECT_ID` - Push notifications

**Monitoring:**
- `SENTRY_DSN` - Error tracking
- `DATADOG_API_KEY` - Application monitoring

### Environment File Structure

```env
# .env
NODE_ENV=development

# Database - PostgreSQL
POSTGRES_URL=postgresql://postgres:postgres@localhost:5433/rideflow

# Database - MongoDB
MONGODB_URL=mongodb://localhost:27018/rideflow

# Cache - Redis
REDIS_URL=redis://localhost:6380

# Message Queue - Kafka
KAFKA_BROKERS=localhost:9092,localhost:29092

# Authentication
JWT_SECRET=your_jwt_secret_minimum_32_characters_for_security
JWT_REFRESH_SECRET=your_refresh_secret_minimum_32_characters_here
JWT_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d

# Feature Flags
FEATURE_SURGE_PRICING=true
FEATURE_SCHEDULED_RIDES=true
FEATURE_RIDE_SHARING=false
FEATURE_PREMIUM_TIER=true
```

---

## Running Services

### Start All Services

The recommended way to run all services during development:

```bash
# Using turbo (parallelized)
pnpm dev
```

### Start Individual Services

Sometimes you only need specific services:

```bash
# Using pnpm workspace filters
pnpm --filter api-gateway dev
pnpm --filter auth-service dev
pnpm --filter user-service dev
pnpm --filter driver-service dev
pnpm --filter ride-service dev
```

### Service URLs and Ports

| Service | Port | URL | Health Check |
|---------|------|-----|--------------|
| **API Gateway** | 3000 | http://localhost:3000 | http://localhost:3000/health |
| **Auth Service** | 3001 | http://localhost:3001 | http://localhost:3001/health |
| **User Service** | 3002 | http://localhost:3002 | http://localhost:3002/health |
| **Driver Service** | 3003 | http://localhost:3003 | http://localhost:3003/health |
| **Notification Service** | 3004 | http://localhost:3004 | http://localhost:3004/health |
| **Pricing Service** | 3005 | http://localhost:3005 | http://localhost:3005/health |
| **Payment Service** | 3006 | http://localhost:3006 | http://localhost:3006/health |
| **Matching Service** | 3007 | http://localhost:3007 | http://localhost:3007/health |
| **Subscription Service** | 3008 | http://localhost:3008 | http://localhost:3008/health |
| **Ride Service** | 3010 | http://localhost:3010 | http://localhost:3010/health |
| **Negotiation Service** | 3011 | http://localhost:3011 | http://localhost:3011/health |
| **Loyalty Service** | 3012 | http://localhost:3012 | http://localhost:3012/health |
| **Admin Service** | 3013 | http://localhost:3013 | http://localhost:3013/health |
| **Safety Service** | 3014 | http://localhost:3014 | http://localhost:3014/health |
| **AI Service** | 3015 | http://localhost:3015 | http://localhost:3015/health |

### Infrastructure Services

| Service | Port | Connection String |
|---------|------|-------------------|
| **PostgreSQL** | 5433 | `postgresql://postgres:postgres@localhost:5433/rideflow` |
| **Redis** | 6380 | `redis://localhost:6380` |
| **MongoDB** | 27018 | `mongodb://localhost:27018/rideflow` |
| **Kafka** | 9092, 29092 | `localhost:9092` (internal), `localhost:29092` (external) |
| **Zookeeper** | 2181 | `localhost:2181` |

### Verify Services are Running

```bash
# Check all Docker services
docker compose ps

# Check specific service health
curl http://localhost:3000/health

# Check all service health
for port in 3000 3001 3002 3003 3004 3005 3006 3007 3010 3011 3012 3013 3014 3015; do
  echo "Checking port $port..."
  curl -s http://localhost:$port/health || echo "Service not running"
done
```

---

## Database Setup

### Prisma Migration Commands

RideFlow uses Prisma for database management.

**Run migrations:**
```bash
# All services
pnpm db:migrate

# Specific service
cd backend/services/user-service
pnpm prisma migrate dev

# Create a new migration
pnpm prisma migrate dev --name add_user_preferences
```

**View migration status:**
```bash
pnpm prisma migrate status
```

**Apply migrations to production:**
```bash
pnpm prisma migrate deploy
```

### Seeding Commands

**Seed all databases:**
```bash
# Using turbo
pnpm db:seed

# Using script
chmod +x scripts/seed-data.sh
./scripts/seed-data.sh
```

**Seed specific service:**
```bash
cd backend/services/user-service
pnpm prisma db seed
```

### Reset Databases

**Warning:** This will delete all data!

```bash
# Reset all databases
chmod +x scripts/reset-db.sh
./scripts/reset-db.sh

# Reset specific service database
cd backend/services/user-service
pnpm prisma migrate reset
```

### Database Access

**PostgreSQL:**
```bash
# Using psql
docker exec -it rideflow-postgres psql -U postgres -d rideflow

# Using pgAdmin
# Connect to: localhost:5433
# Username: postgres
# Password: postgres
```

**MongoDB:**
```bash
# Using mongosh
docker exec -it rideflow-mongodb mongosh

# Using MongoDB Compass
# Connection string: mongodb://localhost:27018
```

**Redis:**
```bash
# Using redis-cli
docker exec -it rideflow-redis redis-cli

# List all keys
docker exec -it rideflow-redis redis-cli KEYS '*'

# Flush all data (Warning: deletes everything!)
docker exec -it rideflow-redis redis-cli FLUSHALL
```

---

## Testing

### Run All Tests

```bash
# All tests (unit + integration + e2e)
pnpm test

# Watch mode
pnpm test -- --watch
```

### Unit Tests

Test individual functions and components in isolation:

```bash
# All unit tests
pnpm test:unit

# Specific service
pnpm --filter user-service test:unit

# With coverage
pnpm test:unit -- --coverage
```

### Integration Tests

Test service interactions and database operations:

```bash
# All integration tests
pnpm test:integration

# Specific service
pnpm --filter ride-service test:integration
```

**Prerequisites for integration tests:**
- Infrastructure services must be running (PostgreSQL, Redis, MongoDB)
- Test databases will be created automatically

### End-to-End Tests

Test complete user flows using Playwright:

```bash
# Run E2E tests
pnpm test:e2e

# Run with UI
pnpm test:e2e:ui

# View test report
pnpm test:e2e:ui:report

# Run specific test file
npx playwright test tests/e2e/auth.spec.ts

# Debug mode
npx playwright test --debug
```

### Test Coverage

```bash
# Generate coverage report
pnpm test -- --coverage

# View coverage in browser
open coverage/lcov-report/index.html
```

### Test Credentials

See [TEST_CREDENTIALS.md](./TEST_CREDENTIALS.md) for all test accounts.

Quick reference:
- **Admin:** admin@rideflow.test / Admin@123
- **Rider:** rider1@rideflow.test / Test@123
- **Driver:** driver1@rideflow.test / Test@123

---

## Common Issues & Troubleshooting

### Port Already in Use

**Problem:** Service fails to start due to port conflict

```bash
# Find process using the port (Windows)
netstat -ano | findstr :3000

# Kill process (Windows)
taskkill /PID <PID> /F

# Find process using the port (Mac/Linux)
lsof -ti:3000

# Kill process (Mac/Linux)
kill -9 $(lsof -ti:3000)
```

**Solution:** Stop the conflicting process or change the port in the service's `.env` file.

### Database Connection Issues

**Problem:** Cannot connect to PostgreSQL

```bash
# Check if PostgreSQL is running
docker compose ps postgres

# Check PostgreSQL logs
docker compose logs postgres

# Restart PostgreSQL
docker compose restart postgres

# Connect to PostgreSQL directly
docker exec -it rideflow-postgres psql -U postgres -d rideflow
```

**Common fixes:**
- Ensure PostgreSQL container is healthy: `docker compose ps`
- Verify connection string in `.env` matches docker-compose port (5433)
- Check if firewall is blocking the port

### Redis Connection Issues

**Problem:** Cannot connect to Redis

```bash
# Check if Redis is running
docker compose ps redis

# Test Redis connection
docker exec -it rideflow-redis redis-cli ping
# Should return: PONG

# Check Redis logs
docker compose logs redis

# Restart Redis
docker compose restart redis
```

### Docker Issues on Windows/Mac

**Problem:** Docker containers won't start or are slow

**Windows:**
- Ensure WSL2 is installed and enabled
- Allocate more resources to Docker Desktop (Settings → Resources)
- Enable Docker integration with WSL2 distros
- Check Windows Firewall isn't blocking Docker

**Mac:**
- Allocate more CPU and memory to Docker Desktop
- Use Docker Desktop 4.0+ for better performance
- Check macOS firewall settings

```bash
# Reset Docker if issues persist
docker compose down -v
docker system prune -a
docker compose up -d
```

### MongoDB Connection Issues

**Problem:** Cannot connect to MongoDB

```bash
# Check MongoDB status
docker compose ps mongodb

# Check MongoDB logs
docker compose logs mongodb

# Connect to MongoDB
docker exec -it rideflow-mongodb mongosh

# Restart MongoDB
docker compose restart mongodb
```

### Kafka Connection Issues

**Problem:** Kafka not accepting connections

```bash
# Check Kafka and Zookeeper are running
docker compose ps kafka zookeeper

# Check Kafka logs
docker compose logs kafka

# Verify Kafka topics
docker exec -it rideflow-kafka kafka-topics --bootstrap-server localhost:9092 --list
```

**Note:** Kafka can take 30-60 seconds to fully start. Wait for health check to pass.

### Prisma Migration Errors

**Problem:** Migration fails or database is out of sync

```bash
# Reset database (Warning: deletes all data)
cd backend/services/<service-name>
pnpm prisma migrate reset

# Generate Prisma client
pnpm prisma generate

# Apply migrations without prompting
pnpm prisma migrate deploy
```

### pnpm Installation Issues

**Problem:** pnpm install fails or is slow

```bash
# Clear pnpm cache
pnpm store prune

# Delete node_modules and reinstall
rm -rf node_modules
pnpm install

# Install with frozen lockfile
pnpm install --frozen-lockfile
```

### Service Won't Start

**Problem:** Service crashes immediately or won't start

1. Check service logs:
```bash
# If running with Docker
docker compose logs <service-name>

# If running locally
cd backend/services/<service-name>
pnpm dev
```

2. Verify environment variables:
```bash
# Check .env file exists
ls -la .env

# Verify required variables are set
cat .env | grep -E "DATABASE_URL|REDIS_URL|JWT_SECRET"
```

3. Check dependencies:
```bash
# Reinstall dependencies
pnpm install

# Check for peer dependency issues
pnpm list
```

### Clean Slate Reset

If all else fails, start fresh:

```bash
# Stop all services
docker compose down -v

# Remove all containers and volumes
docker system prune -a --volumes

# Remove node_modules
find . -name "node_modules" -type d -prune -exec rm -rf '{}' +

# Reinstall everything
pnpm install

# Restart setup
./scripts/setup-dev.sh
```

---

## IDE Setup

### VS Code (Recommended)

#### Required Extensions

Install these extensions for the best development experience:

```json
{
  "recommendations": [
    "dbaeumer.vscode-eslint",
    "esbenp.prettier-vscode",
    "prisma.prisma",
    "ms-azuretools.vscode-docker",
    "bradlc.vscode-tailwindcss",
    "christian-kohler.path-intellisense",
    "visualstudioexptteam.vscodeintellicode",
    "eamodio.gitlens",
    "ms-vscode.vscode-typescript-next"
  ]
}
```

**Install all recommended extensions:**
1. Open VS Code
2. Press `Cmd/Ctrl + Shift + P`
3. Type "Extensions: Show Recommended Extensions"
4. Click "Install All"

#### VS Code Settings

Create `.vscode/settings.json`:

```json
{
  "editor.formatOnSave": true,
  "editor.defaultFormatter": "esbenp.prettier-vscode",
  "editor.codeActionsOnSave": {
    "source.fixAll.eslint": true,
    "source.organizeImports": true
  },
  "typescript.tsdk": "node_modules/typescript/lib",
  "typescript.enablePromptUseWorkspaceTsdk": true,
  "files.exclude": {
    "**/.git": true,
    "**/.DS_Store": true,
    "**/node_modules": true,
    "**/dist": true,
    "**/.next": true
  },
  "search.exclude": {
    "**/node_modules": true,
    "**/dist": true,
    "**/.next": true,
    "**/coverage": true
  },
  "[prisma]": {
    "editor.defaultFormatter": "Prisma.prisma"
  },
  "[typescript]": {
    "editor.defaultFormatter": "esbenp.prettier-vscode"
  },
  "[javascript]": {
    "editor.defaultFormatter": "esbenp.prettier-vscode"
  }
}
```

#### Debugging Configuration

Create `.vscode/launch.json`:

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "type": "node",
      "request": "attach",
      "name": "Attach to API Gateway",
      "port": 9229,
      "restart": true,
      "skipFiles": ["<node_internals>/**"]
    },
    {
      "type": "node",
      "request": "launch",
      "name": "Debug Current Service",
      "program": "${workspaceFolder}/node_modules/.bin/tsx",
      "args": ["${file}"],
      "skipFiles": ["<node_internals>/**"]
    }
  ]
}
```

### ESLint Configuration

The project uses ESLint for code quality. Configuration is in `.eslintrc.js`:

```bash
# Run ESLint
pnpm lint

# Fix auto-fixable issues
pnpm lint --fix
```

### Prettier Configuration

Prettier handles code formatting. Configuration is in `.prettierrc`:

```bash
# Format all files
pnpm format

# Check formatting without changing files
pnpm format:check
```

### Git Hooks

The project uses Husky for git hooks:

- **pre-commit**: Runs linting and formatting on staged files
- **commit-msg**: Validates commit messages follow conventional commits

```bash
# Setup hooks (automatic after pnpm install)
pnpm prepare

# Skip hooks if needed (not recommended)
git commit --no-verify
```

---

## Next Steps

After completing setup:

1. **Explore the API**
   - Visit http://localhost:3000/health
   - Check the API documentation (if available)
   - Test endpoints with Postman/Insomnia

2. **Review Test Credentials**
   - See [TEST_CREDENTIALS.md](./TEST_CREDENTIALS.md)
   - Try logging in as different user types

3. **Run Tests**
   - Ensure all tests pass: `pnpm test`
   - Review test coverage: `pnpm test -- --coverage`

4. **Start Building**
   - Read the architecture docs in `/docs`
   - Check open issues and pick a task
   - Review code style and contribution guidelines

---

## Additional Resources

- [Architecture Documentation](./docs/ARCHITECTURE.md)
- [API Documentation](./docs/API.md)
- [Testing Guide](./docs/TESTING.md)
- [Contributing Guidelines](./CONTRIBUTING.md)
- [Security Guide](./SECURITY_FIXES.md)
- [Migration Checklist](./MIGRATION_CHECKLIST.md)

---

## Getting Help

If you encounter issues not covered in this guide:

1. Check existing documentation in `/docs`
2. Search closed issues on GitHub
3. Ask in the team Slack channel
4. Create a new issue with:
   - Your OS and version
   - Node.js and pnpm versions
   - Error messages and logs
   - Steps to reproduce

---

**Happy Coding!** 🚀
