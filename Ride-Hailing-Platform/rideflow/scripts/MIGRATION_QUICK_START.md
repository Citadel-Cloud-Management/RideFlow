# Migration Scripts - Quick Start Guide

Quick reference for running database migrations and seeding in RideFlow.

## Quick Commands

### Linux/macOS/Git Bash

```bash
# Run all migrations
./scripts/run-migrations.sh

# Seed database with test data
./scripts/seed-database.sh

# Both in sequence
./scripts/run-migrations.sh && ./scripts/seed-database.sh
```

### Windows PowerShell

```powershell
# Run all migrations
.\scripts\run-migrations.ps1

# Seed database with test data
.\scripts\seed-database.ps1

# Both in sequence
.\scripts\run-migrations.ps1; if ($?) { .\scripts\seed-database.ps1 }
```

### Docker

```bash
# Run migrations only
docker-compose -f docker-compose.migrate.yml up migrate

# Run migrations and seed
docker-compose -f docker-compose.migrate.yml --profile seed up

# Cleanup after
docker-compose -f docker-compose.migrate.yml down -v
```

## First Time Setup

```bash
# 1. Start databases
docker-compose up -d postgres redis mongodb

# 2. Wait for databases to be ready (check health)
docker-compose ps

# 3. Run migrations
./scripts/run-migrations.sh

# 4. Seed test data
./scripts/seed-database.sh

# 5. Verify
# Login with: rider1@example.com / Password123!
```

## Common Scenarios

### Reset Development Database

```bash
# Stop services
docker-compose down

# Remove volumes (THIS DELETES ALL DATA!)
docker-compose down -v

# Start fresh
docker-compose up -d postgres redis mongodb

# Run migrations
./scripts/run-migrations.sh

# Seed data
./scripts/seed-database.sh
```

### Update After Schema Changes

```bash
# Pull latest code
git pull

# Run new migrations
./scripts/run-migrations.sh

# No need to re-seed unless specifically required
```

### Add New Service Migration

1. Create Prisma schema: `backend/services/new-service/prisma/schema.prisma`
2. Add service to migration scripts (see [README](./MIGRATION_SCRIPTS_README.md#adding-a-new-service))
3. Run migrations: `./scripts/run-migrations.sh`

## Test Credentials

After seeding, use these credentials:

**Rider Account:**
- Email: `rider1@example.com`
- Password: `Password123!`

**Driver Account:**
- Email: `driver1@example.com`
- Password: `Password123!`

**Admin Account:**
- Email: `admin@rideflow.com`
- Password: `Admin123!`

## Troubleshooting One-Liners

```bash
# Check database connection
docker-compose exec postgres psql -U postgres -d rideflow -c "\dt"

# View migration status for a service
cd backend/services/user-service && npx prisma migrate status

# Reset Prisma client
cd backend/services/user-service && npx prisma generate

# View recent migration logs
docker-compose logs migrate --tail=50

# Check if databases are healthy
docker-compose ps | grep healthy
```

## Environment Variables Required

```env
DATABASE_URL=postgresql://postgres:postgres@localhost:5433/rideflow
REDIS_URL=redis://localhost:6380
MONGODB_URL=mongodb://localhost:27018/rideflow
```

## Script Locations

- `scripts/run-migrations.sh` - Bash migration runner
- `scripts/run-migrations.ps1` - PowerShell migration runner
- `scripts/seed-database.sh` - Bash seed script
- `scripts/seed-database.ps1` - PowerShell seed script
- `docker-compose.migrate.yml` - Docker migration service

## Full Documentation

See [MIGRATION_SCRIPTS_README.md](./MIGRATION_SCRIPTS_README.md) for complete documentation.

## Services with Prisma Schemas

1. user-service
2. driver-service
3. ride-service
4. payment-service
5. safety-service
6. pooling-service
7. driver-finance-service
8. sustainability-service
