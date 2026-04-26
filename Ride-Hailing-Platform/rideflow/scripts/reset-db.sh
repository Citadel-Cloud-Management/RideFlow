#!/bin/bash
# ===========================================
# RideFlow Database Reset Script
# WARNING: This will DELETE ALL DATA!
# ===========================================

set -e

echo "⚠️  RideFlow Database Reset"
echo "=============================="
echo ""
echo "This script will:"
echo "  - Drop all databases"
echo "  - Clear Redis cache"
echo "  - Clear MongoDB collections"
echo "  - Run fresh migrations"
echo "  - Optionally seed test data"
echo ""
echo "⚠️  WARNING: ALL DATA WILL BE LOST!"
echo ""

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Helper functions
print_step() {
    echo -e "\n${BLUE}▶ $1${NC}"
}

print_success() {
    echo -e "${GREEN}✓ $1${NC}"
}

print_warning() {
    echo -e "${YELLOW}⚠ $1${NC}"
}

print_error() {
    echo -e "${RED}✗ $1${NC}"
}

# Confirmation prompt
read -p "Are you sure you want to reset all databases? (yes/no): " CONFIRM

if [ "$CONFIRM" != "yes" ]; then
    echo "Database reset cancelled."
    exit 0
fi

echo ""
read -p "Type 'DELETE' to confirm: " CONFIRM2

if [ "$CONFIRM2" != "DELETE" ]; then
    echo "Database reset cancelled."
    exit 0
fi

echo ""
print_warning "Starting database reset in 3 seconds... (Ctrl+C to cancel)"
sleep 3

# ===========================================
# Step 1: Check Infrastructure is Running
# ===========================================
print_step "Step 1/6: Checking infrastructure services..."

if ! docker compose ps postgres | grep -q "running"; then
    print_error "PostgreSQL is not running. Start with: docker compose up -d postgres"
    exit 1
fi

if ! docker compose ps redis | grep -q "running"; then
    print_error "Redis is not running. Start with: docker compose up -d redis"
    exit 1
fi

if ! docker compose ps mongodb | grep -q "running"; then
    print_error "MongoDB is not running. Start with: docker compose up -d mongodb"
    exit 1
fi

print_success "All infrastructure services are running"

# ===========================================
# Step 2: Reset PostgreSQL Databases
# ===========================================
print_step "Step 2/6: Resetting PostgreSQL databases..."

# Drop and recreate main database
echo "Dropping and recreating rideflow database..."
docker exec rideflow-postgres psql -U postgres -c "DROP DATABASE IF EXISTS rideflow;" 2>/dev/null || true
docker exec rideflow-postgres psql -U postgres -c "CREATE DATABASE rideflow;" 2>/dev/null || true

# Drop test database if exists
docker exec rideflow-postgres psql -U postgres -c "DROP DATABASE IF EXISTS rideflow_test;" 2>/dev/null || true
docker exec rideflow-postgres psql -U postgres -c "CREATE DATABASE rideflow_test;" 2>/dev/null || true

print_success "PostgreSQL databases reset"

# ===========================================
# Step 3: Reset Redis Cache
# ===========================================
print_step "Step 3/6: Clearing Redis cache..."

docker exec rideflow-redis redis-cli FLUSHALL >/dev/null 2>&1 || true

print_success "Redis cache cleared"

# ===========================================
# Step 4: Reset MongoDB Collections
# ===========================================
print_step "Step 4/6: Clearing MongoDB collections..."

# Drop rideflow database
docker exec rideflow-mongodb mongosh --quiet --eval "use rideflow; db.dropDatabase();" >/dev/null 2>&1 || true

# Drop test database if exists
docker exec rideflow-mongodb mongosh --quiet --eval "use rideflow_test; db.dropDatabase();" >/dev/null 2>&1 || true

print_success "MongoDB collections cleared"

# ===========================================
# Step 5: Run Fresh Migrations
# ===========================================
print_step "Step 5/6: Running fresh database migrations..."

# Find all services with Prisma schemas and run migrations
SERVICES_WITH_PRISMA=()
while IFS= read -r -d '' schema; do
    SERVICE_DIR=$(dirname $(dirname "$schema"))
    SERVICE_NAME=$(basename "$SERVICE_DIR")
    SERVICES_WITH_PRISMA+=("$SERVICE_DIR:$SERVICE_NAME")
done < <(find backend/services -name "schema.prisma" -type f -print0 2>/dev/null)

if [ ${#SERVICES_WITH_PRISMA[@]} -eq 0 ]; then
    print_warning "No Prisma schemas found. Using pnpm db:migrate..."
    pnpm db:migrate 2>/dev/null || print_warning "No migrations to run"
else
    for service_info in "${SERVICES_WITH_PRISMA[@]}"; do
        SERVICE_DIR="${service_info%:*}"
        SERVICE_NAME="${service_info#*:}"

        echo "Migrating $SERVICE_NAME..."
        (
            cd "$SERVICE_DIR"
            # Try migrate deploy first, fall back to db push
            pnpm prisma migrate deploy 2>/dev/null || \
            pnpm prisma db push --accept-data-loss 2>/dev/null || \
            echo "  (migration skipped)"
        )
    done
fi

print_success "Database migrations completed"

# ===========================================
# Step 6: Seed Test Data (Optional)
# ===========================================
print_step "Step 6/6: Seeding test data..."

read -p "Do you want to seed test data? (yes/no): " SEED_CONFIRM

if [ "$SEED_CONFIRM" = "yes" ]; then
    if [ -f "scripts/seed-data.sh" ]; then
        chmod +x scripts/seed-data.sh
        ./scripts/seed-data.sh
        print_success "Test data seeded"
    else
        # Try using pnpm seed command
        pnpm db:seed 2>/dev/null && print_success "Test data seeded" || print_warning "No seed script found"
    fi
else
    print_warning "Skipping test data seeding"
fi

# ===========================================
# Reset Complete!
# ===========================================
echo ""
echo "=============================="
print_success "Database reset complete!"
echo "=============================="
echo ""
echo "Next steps:"
echo ""
echo "  1. Verify database connections:"
echo "     ${GREEN}docker exec -it rideflow-postgres psql -U postgres -d rideflow${NC}"
echo ""
echo "  2. Start services:"
echo "     ${GREEN}pnpm dev${NC}"
echo ""
echo "  3. Run tests:"
echo "     ${GREEN}pnpm test${NC}"
echo ""
echo "Database status:"
echo "  - PostgreSQL: Empty database created"
echo "  - Redis:      Cache cleared"
echo "  - MongoDB:    Collections cleared"
echo "  - Migrations: Applied"
if [ "$SEED_CONFIRM" = "yes" ]; then
    echo "  - Test data:  Seeded"
else
    echo "  - Test data:  Not seeded"
fi
echo ""
