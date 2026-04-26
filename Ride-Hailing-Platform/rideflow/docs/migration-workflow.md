# Database Migration Workflow

This document illustrates the database migration and seeding workflow for RideFlow.

## Migration Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                    RideFlow Migration System                        │
└─────────────────────────────────────────────────────────────────────┘

┌──────────────────┐
│   Developer      │
│   Workstation    │
└────────┬─────────┘
         │
         ├─────────────────────────────────────────────────┐
         │                                                 │
         ▼                                                 ▼
┌─────────────────┐                              ┌──────────────────┐
│  Bash Scripts   │                              │ PowerShell       │
│  (Linux/macOS)  │                              │ Scripts (Win)    │
├─────────────────┤                              ├──────────────────┤
│ run-migrations  │                              │ run-migrations   │
│ seed-database   │                              │ seed-database    │
└────────┬────────┘                              └────────┬─────────┘
         │                                                │
         └────────────────────┬───────────────────────────┘
                              │
                              ▼
                    ┌──────────────────┐
                    │   Docker Setup   │
                    ├──────────────────┤
                    │ docker-compose   │
                    │   migrate.yml    │
                    └─────────┬────────┘
                              │
                              ▼
                ┌──────────────────────────────┐
                │     Database Services        │
                ├──────────────────────────────┤
                │  ┌───────────────────────┐  │
                │  │   PostgreSQL (5433)   │  │
                │  │   Health Check: ✓     │  │
                │  └───────────────────────┘  │
                │  ┌───────────────────────┐  │
                │  │   Redis (6380)        │  │
                │  │   Health Check: ✓     │  │
                │  └───────────────────────┘  │
                │  ┌───────────────────────┐  │
                │  │   MongoDB (27018)     │  │
                │  │   Health Check: ✓     │  │
                │  └───────────────────────┘  │
                └──────────────────────────────┘
```

## Migration Flow

```
┌─────────────────────────────────────────────────────────────────────┐
│                        Migration Process Flow                        │
└─────────────────────────────────────────────────────────────────────┘

START
  │
  ├─► Load Environment Variables (.env files)
  │
  ├─► Verify DATABASE_URL is set
  │
  ├─► Loop through services:
  │   │
  │   ├─► 1. user-service
  │   │   ├─► Check: prisma/schema.prisma exists?
  │   │   ├─► Run: npx prisma migrate status
  │   │   ├─► If needed: npx prisma migrate deploy
  │   │   └─► Status: ✓ Success | ✗ Failed | ⊘ Skipped
  │   │
  │   ├─► 2. driver-service
  │   │   └─► [same process]
  │   │
  │   ├─► 3. ride-service
  │   │   └─► [same process]
  │   │
  │   ├─► 4. payment-service
  │   │   └─► [same process]
  │   │
  │   ├─► 5. safety-service
  │   │   └─► [same process]
  │   │
  │   ├─► 6. pooling-service
  │   │   └─► [same process]
  │   │
  │   ├─► 7. driver-finance-service
  │   │   └─► [same process]
  │   │
  │   └─► 8. sustainability-service
  │       └─► [same process]
  │
  ├─► Generate Summary Report
  │   ├─► Successful: [count]
  │   ├─► Failed: [count]
  │   └─► Skipped: [count]
  │
  └─► EXIT
      ├─► Code 0: All successful
      └─► Code 1: One or more failed
```

## Seeding Flow

```
┌─────────────────────────────────────────────────────────────────────┐
│                        Seeding Process Flow                          │
└─────────────────────────────────────────────────────────────────────┘

START
  │
  ├─► Load Environment Variables
  │
  ├─► Verify DATABASE_URL is set
  │
  ├─► PHASE 1: Seed Lookup Tables
  │   │
  │   ├─► user-service
  │   │   ├─► Check: Has seed script?
  │   │   ├─► Run: npm run seed OR npx prisma db seed
  │   │   └─► Creates:
  │   │       ├─► Test riders (rider1@, rider2@)
  │   │       ├─► Test drivers (driver1@, driver2@)
  │   │       └─► Admin users (admin@)
  │   │
  │   └─► driver-service
  │       ├─► Run: npm run seed
  │       └─► Creates:
  │           ├─► Driver profiles
  │           └─► Vehicle records
  │
  ├─► PHASE 2: Seed Transaction Tables
  │   │
  │   ├─► ride-service
  │   │   └─► Creates: Sample rides
  │   │
  │   ├─► payment-service
  │   │   └─► Creates: Payment records
  │   │
  │   ├─► pooling-service
  │   │   └─► Creates: Pool configurations
  │   │
  │   ├─► safety-service
  │   │   └─► Creates: Safety records
  │   │
  │   ├─► driver-finance-service
  │   │   └─► Creates: Earning records
  │   │
  │   └─► sustainability-service
  │       └─► Creates: Carbon tracking data
  │
  ├─► Display Test Credentials
  │   ├─► Riders: rider1@example.com / Password123!
  │   ├─► Drivers: driver1@example.com / Password123!
  │   └─► Admins: admin@rideflow.com / Admin123!
  │
  └─► EXIT
      ├─► Code 0: All successful
      └─► Code 1: One or more failed
```

## Docker Migration Flow

```
┌─────────────────────────────────────────────────────────────────────┐
│                    Docker Migration Workflow                         │
└─────────────────────────────────────────────────────────────────────┘

Command: docker-compose -f docker-compose.migrate.yml up

┌──────────────────────────────────────────────────────────────────┐
│  1. Start Database Services                                      │
│     ├─► postgres (wait for health check)                         │
│     ├─► redis (wait for health check)                            │
│     └─► mongodb (wait for health check)                          │
└──────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌──────────────────────────────────────────────────────────────────┐
│  2. Start Migration Container                                    │
│     ├─► Image: node:20-alpine                                    │
│     ├─► Working Dir: /app                                        │
│     ├─► Volume Mount: ./ → /app                                  │
│     └─► Depends On: postgres, redis, mongodb (healthy)           │
└──────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌──────────────────────────────────────────────────────────────────┐
│  3. Run Migration Script                                         │
│     ├─► npm install -g prisma                                    │
│     ├─► Loop through all services                                │
│     ├─► npx prisma migrate deploy (per service)                  │
│     └─► Generate summary report                                  │
└──────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌──────────────────────────────────────────────────────────────────┐
│  4. Optional: Start Seed Container (--profile seed)              │
│     ├─► Wait for migrations to complete                          │
│     ├─► Loop through services with seed scripts                  │
│     ├─► npm run seed (per service)                               │
│     └─► Display test credentials                                 │
└──────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌──────────────────────────────────────────────────────────────────┐
│  5. Exit and Cleanup                                             │
│     ├─► Migration container exits                                │
│     ├─► Seed container exits (if used)                           │
│     └─► Databases remain running                                 │
└──────────────────────────────────────────────────────────────────┘
```

## Service Dependencies

```
Migration Order (Independent - can run in parallel):
┌────────────────────────────────────────────────────────┐
│  All services use the same database but different      │
│  schemas/tables, so migrations can run concurrently    │
└────────────────────────────────────────────────────────┘

user-service          ─┐
driver-service        ─┤
ride-service          ─┤
payment-service       ─┼─► Run in any order
pooling-service       ─┤
safety-service        ─┤
driver-finance-service─┤
sustainability-service─┘


Seeding Order (Sequential - has dependencies):
┌────────────────────────────────────────────────────────┐
│  Lookup tables must be seeded before transaction data  │
└────────────────────────────────────────────────────────┘

1. user-service        ──► Creates: Users (riders, drivers, admins)
        │
        ▼
2. driver-service      ──► Creates: Driver profiles, vehicles
        │
        ▼
3. ride-service        ──► Uses: Users, Drivers
        │
        ▼
4. payment-service     ──► Uses: Users, Rides
        │
        ▼
5. pooling-service     ──► Uses: Rides
        │
        ▼
6. safety-service      ──► Uses: Rides, Users
        │
        ▼
7. driver-finance      ──► Uses: Drivers, Rides
        │
        ▼
8. sustainability      ──► Uses: Rides
```

## Error Handling Flow

```
┌─────────────────────────────────────────────────────────────────────┐
│                      Error Handling Strategy                         │
└─────────────────────────────────────────────────────────────────────┘

Migration Error Detected
         │
         ├─► Log error details
         │
         ├─► Mark service as FAILED
         │
         ├─► Environment = development?
         │   │
         │   ├─► YES: Prompt user
         │   │   ├─► Continue? (y)
         │   │   │   └─► Process next service
         │   │   └─► Abort? (n)
         │       │   └─► Exit with error code 1
         │       │
         │   └─► NO (staging/production)
         │       └─► Continue with next service
         │           (log but don't stop)
         │
         └─► Display in summary report
             └─► Exit with code 1 if any failures
```

## Platform-Specific Execution

```
┌─────────────────────────────────────────────────────────────────────┐
│                    Platform Selection Matrix                         │
└─────────────────────────────────────────────────────────────────────┘

┌──────────────┬───────────────────┬─────────────────────────────────┐
│   Platform   │   Script to Use   │         Command                 │
├──────────────┼───────────────────┼─────────────────────────────────┤
│   Linux      │  *.sh (Bash)      │  ./scripts/run-migrations.sh    │
│   macOS      │  *.sh (Bash)      │  ./scripts/run-migrations.sh    │
│   Windows    │  *.ps1 (PowerShell│  .\scripts\run-migrations.ps1   │
│   (Git Bash) │  *.sh (Bash)      │  ./scripts/run-migrations.sh    │
│   Docker     │  docker-compose   │  docker-compose -f *.yml up     │
│   CI/CD      │  *.sh (usually)   │  ./scripts/run-migrations.sh    │
└──────────────┴───────────────────┴─────────────────────────────────┘
```

## Environment Configuration

```
┌─────────────────────────────────────────────────────────────────────┐
│                    Environment File Loading                          │
└─────────────────────────────────────────────────────────────────────┘

Script Execution
      │
      ├─► Look for: .env.{ENVIRONMENT}
      │   (e.g., .env.production, .env.staging)
      │   │
      │   ├─► Found?
      │   │   └─► Load variables
      │   │
      │   └─► Not Found?
      │       └─► Look for: .env
      │           │
      │           ├─► Found?
      │           │   └─► Load variables
      │           │
      │           └─► Not Found?
      │               └─► Use system environment variables
      │
      └─► Verify required variables:
          ├─► DATABASE_URL (required)
          ├─► REDIS_URL (optional)
          └─► MONGODB_URL (optional)
```

## Output Format

```
==========================================
RideFlow Database Migrations
Environment: development
==========================================

Loading environment variables from .env
Database URL configured

==========================================
Service: user-service
==========================================
Running migrations for user-service...
✓ Migrations completed successfully for user-service

==========================================
Service: driver-service
==========================================
No pending migrations for driver-service

==========================================
Service: ride-service
==========================================
Running migrations for ride-service...
✓ Migrations completed successfully for ride-service

[... continues for all services ...]

==========================================
Migration Summary
==========================================
Successful (8):
  - user-service
  - driver-service
  - ride-service
  - payment-service
  - safety-service
  - pooling-service
  - driver-finance-service
  - sustainability-service

Failed (0):

Skipped (0):

✓ All migrations completed successfully
```

## Integration Points

```
┌─────────────────────────────────────────────────────────────────────┐
│                    System Integration Points                         │
└─────────────────────────────────────────────────────────────────────┘

Migration Scripts
      │
      ├─► Prisma CLI
      │   ├─► prisma migrate status
      │   ├─► prisma migrate deploy
      │   └─► prisma db seed
      │
      ├─► npm Scripts
      │   └─► npm run seed
      │
      ├─► Environment Variables
      │   ├─► DATABASE_URL
      │   ├─► REDIS_URL
      │   └─► MONGODB_URL
      │
      ├─► Docker Services
      │   ├─► postgres:16-alpine
      │   ├─► redis:7-alpine
      │   └─► mongo:6
      │
      └─► CI/CD Pipelines
          ├─► GitHub Actions
          ├─► Azure Pipelines
          └─► Jenkins
```

## Quick Reference

### Local Development
```bash
# Full setup
./scripts/run-migrations.sh && ./scripts/seed-database.sh
```

### Docker
```bash
# Migrations only
docker-compose -f docker-compose.migrate.yml up migrate

# With seeding
docker-compose -f docker-compose.migrate.yml --profile seed up
```

### Production
```bash
# Production migrations (requires confirmation)
./scripts/run-migrations.sh production
```

### Windows
```powershell
# PowerShell
.\scripts\run-migrations.ps1
.\scripts\seed-database.ps1
```
