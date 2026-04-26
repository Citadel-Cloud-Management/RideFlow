# RideFlow Database Migration Scripts

This directory contains scripts for managing database migrations and seeding across all RideFlow microservices.

## Overview

RideFlow uses Prisma for database management across multiple services. These scripts provide a unified way to run migrations and seed data for all services.

## Scripts

### 1. run-migrations.sh (Bash)

Runs Prisma migrations for all services with database schemas.

**Platforms:** Linux, macOS, Git Bash (Windows)

**Usage:**
```bash
# Run migrations for development environment
./scripts/run-migrations.sh

# Run migrations for specific environment
./scripts/run-migrations.sh production
./scripts/run-migrations.sh staging
```

**Features:**
- Automatically detects all services with Prisma schemas
- Runs `npx prisma migrate deploy` for each service
- Handles errors gracefully with user prompts (in development mode)
- Color-coded output for easy reading
- Comprehensive migration summary
- Environment-specific configuration support

**Services Included:**
- user-service
- driver-service
- ride-service
- payment-service
- safety-service
- pooling-service
- driver-finance-service
- sustainability-service

### 2. run-migrations.ps1 (PowerShell)

Windows PowerShell version of the migration script with identical functionality.

**Platforms:** Windows (PowerShell 5.1+)

**Usage:**
```powershell
# Run migrations for development environment
.\scripts\run-migrations.ps1

# Run migrations for specific environment
.\scripts\run-migrations.ps1 -Environment production
.\scripts\run-migrations.ps1 -Environment staging
```

**Features:**
- Same functionality as bash script
- Windows-native path handling
- PowerShell parameter validation
- Color-coded console output

### 3. seed-database.sh

Seeds the database with development and test data.

**Platforms:** Linux, macOS, Git Bash (Windows)

**Usage:**
```bash
# Seed database for development
./scripts/seed-database.sh

# Seed database for test environment
./scripts/seed-database.sh test
```

**Features:**
- Seeds services in correct dependency order
- Creates test users, drivers, and vehicles
- Initializes lookup tables
- Loads sample transaction data
- Displays test credentials after completion
- Graceful error handling

**Seed Data Created:**

**Users:**
- `rider1@example.com` / `Password123!`
- `rider2@example.com` / `Password123!`

**Drivers:**
- `driver1@example.com` / `Password123!`
- `driver2@example.com` / `Password123!`

**Admins:**
- `admin@rideflow.com` / `Admin123!`

See `TEST_CREDENTIALS.md` in the root directory for the complete list.

### 4. docker-compose.migrate.yml

Docker Compose configuration for running migrations in containerized environments.

**Usage:**

**Run migrations only:**
```bash
# With existing docker-compose.yml running
docker-compose -f docker-compose.yml -f docker-compose.migrate.yml up migrate

# Standalone (starts databases + runs migrations)
docker-compose -f docker-compose.migrate.yml up
```

**Run migrations and seed:**
```bash
docker-compose -f docker-compose.migrate.yml --profile seed up
```

**Features:**
- Waits for database health checks before starting
- Runs all migrations in correct order
- Optional seeding service (via profile)
- Self-contained with database services
- Automatic cleanup on completion

**Services:**
- `migrate` - Runs all Prisma migrations
- `seed` - Seeds database with test data (optional, use `--profile seed`)
- `postgres` - PostgreSQL database
- `redis` - Redis cache
- `mongodb` - MongoDB for event sourcing

## Environment Configuration

All scripts support environment-specific configuration through `.env` files:

```bash
# Development (default)
.env
.env.development

# Staging
.env.staging

# Production
.env.production
```

**Required Environment Variables:**
```env
DATABASE_URL=postgresql://user:password@host:port/database
REDIS_URL=redis://host:port
MONGODB_URL=mongodb://host:port/database
```

## Migration Workflow

### Local Development

1. **Initial Setup:**
   ```bash
   # Start databases
   docker-compose up -d postgres redis mongodb

   # Run migrations
   ./scripts/run-migrations.sh

   # Seed database
   ./scripts/seed-database.sh
   ```

2. **After Schema Changes:**
   ```bash
   # Create migration in specific service
   cd backend/services/user-service
   npx prisma migrate dev --name add_user_preferences

   # Apply to other environments
   ./scripts/run-migrations.sh staging
   ```

### Docker/Container Environment

1. **Run migrations in Docker:**
   ```bash
   docker-compose -f docker-compose.migrate.yml up migrate
   ```

2. **Run migrations and seed:**
   ```bash
   docker-compose -f docker-compose.migrate.yml --profile seed up
   ```

### CI/CD Pipeline

Example GitHub Actions workflow:

```yaml
- name: Run Database Migrations
  run: |
    ./scripts/run-migrations.sh production
  env:
    DATABASE_URL: ${{ secrets.DATABASE_URL }}
```

## Troubleshooting

### Common Issues

**1. "DATABASE_URL environment variable is not set"**
- Create a `.env` file with your database connection string
- Or export the variable: `export DATABASE_URL="postgresql://..."`

**2. "No Prisma schema found"**
- The service doesn't have a `prisma/schema.prisma` file
- Service will be skipped automatically

**3. Migration fails with "relation already exists"**
- Database might be out of sync
- Check migration status: `npx prisma migrate status`
- Reset database (development only): `./scripts/reset-db.sh`

**4. Seed script fails**
- Ensure migrations have run successfully first
- Check that service has a seed script in `package.json`
- Review seed script logs for specific errors

**5. Docker migration container exits with error**
- Check database health: `docker-compose ps`
- View migration logs: `docker-compose logs migrate`
- Ensure databases are fully started before running migrations

### Debug Mode

Enable detailed output:

```bash
# Bash
set -x
./scripts/run-migrations.sh

# PowerShell
$VerbosePreference = "Continue"
.\scripts\run-migrations.ps1
```

## Adding a New Service

When adding a new service with Prisma:

1. **Update migration scripts:**

   Edit `scripts/run-migrations.sh` and `scripts/run-migrations.ps1`:
   ```bash
   SERVICES=(
       ...
       "your-new-service"  # Add here
   )
   ```

2. **Update seed script:**

   Edit `scripts/seed-database.sh`:
   ```bash
   SERVICES_TO_SEED=(
       ...
       "your-new-service"  # Add here
   )
   ```

3. **Update Docker Compose:**

   Edit `docker-compose.migrate.yml`:
   ```yaml
   services='... your-new-service';  # Add to migration command
   ```

4. **Create seed script in service:**
   ```json
   // backend/services/your-new-service/package.json
   {
     "scripts": {
       "seed": "ts-node prisma/seed.ts"
     }
   }
   ```

## Best Practices

1. **Always backup production databases before migrations**
2. **Test migrations in staging environment first**
3. **Run migrations during low-traffic periods**
4. **Keep migration scripts in version control**
5. **Document breaking changes in migration commits**
6. **Use transactions in seed scripts**
7. **Never edit applied migration files**

## Related Documentation

- [Prisma Migration Guide](https://www.prisma.io/docs/concepts/components/prisma-migrate)
- [RideFlow Development Setup](../DEVELOPMENT_SETUP.md)
- [Database Schema Documentation](../docs/database-schema.md)
- [Test Credentials](../TEST_CREDENTIALS.md)

## Support

For issues or questions:
- Check the [Troubleshooting](#troubleshooting) section
- Review Prisma migration logs
- Consult the development team
- Open an issue in the project repository
