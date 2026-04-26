#!/bin/bash
# ===========================================
# RideFlow Test Data Seeding Script
# Seeds all services with test data
# ===========================================

set -e

echo "🌱 RideFlow Test Data Seeding"
echo "=============================="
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

# ===========================================
# Step 1: Check Prerequisites
# ===========================================
print_step "Step 1/5: Checking prerequisites..."

# Check if infrastructure is running
if ! docker compose ps postgres | grep -q "running"; then
    print_error "PostgreSQL is not running. Start with: docker compose up -d postgres"
    exit 1
fi

if ! docker compose ps redis | grep -q "running"; then
    print_warning "Redis is not running. Some features may not work."
fi

if ! docker compose ps mongodb | grep -q "running"; then
    print_warning "MongoDB is not running. Some features may not work."
fi

print_success "Infrastructure checks passed"

# ===========================================
# Step 2: Seed User Service
# ===========================================
print_step "Step 2/5: Seeding User Service..."

if [ -d "backend/services/user-service" ]; then
    echo "Seeding user data (riders, drivers, admins)..."
    (
        cd backend/services/user-service
        if [ -f "prisma/seed.ts" ] || [ -f "prisma/seed.js" ]; then
            pnpm prisma db seed 2>/dev/null || print_warning "User seed failed (may already exist)"
        else
            print_warning "No seed file found for user-service"
        fi
    )
    print_success "User service seeded"
else
    print_warning "User service not found"
fi

# ===========================================
# Step 3: Seed Driver Service
# ===========================================
print_step "Step 3/5: Seeding Driver Service..."

if [ -d "backend/services/driver-service" ]; then
    echo "Seeding driver data (profiles, vehicles, documents)..."
    (
        cd backend/services/driver-service
        if [ -f "prisma/seed.ts" ] || [ -f "prisma/seed.js" ]; then
            pnpm prisma db seed 2>/dev/null || print_warning "Driver seed failed (may already exist)"
        else
            print_warning "No seed file found for driver-service"
        fi
    )
    print_success "Driver service seeded"
else
    print_warning "Driver service not found"
fi

# ===========================================
# Step 4: Seed Other Services
# ===========================================
print_step "Step 4/5: Seeding other services..."

# Payment Service
if [ -d "backend/services/payment-service" ]; then
    echo "Seeding payment methods and test transactions..."
    (
        cd backend/services/payment-service
        if [ -f "prisma/seed.ts" ] || [ -f "prisma/seed.js" ]; then
            pnpm prisma db seed 2>/dev/null || print_warning "Payment seed failed"
        fi
    )
fi

# Loyalty Service
if [ -d "backend/services/loyalty-service" ]; then
    echo "Seeding loyalty tiers and rewards..."
    (
        cd backend/services/loyalty-service
        if [ -f "prisma/seed.ts" ] || [ -f "prisma/seed.js" ]; then
            pnpm prisma db seed 2>/dev/null || print_warning "Loyalty seed failed"
        fi
    )
fi

# Subscription Service
if [ -d "backend/services/subscription-service" ]; then
    echo "Seeding subscription plans..."
    (
        cd backend/services/subscription-service
        if [ -f "prisma/seed.ts" ] || [ -f "prisma/seed.js" ]; then
            pnpm prisma db seed 2>/dev/null || print_warning "Subscription seed failed"
        fi
    )
fi

# Admin Service
if [ -d "backend/services/admin-service" ]; then
    echo "Seeding admin configurations..."
    (
        cd backend/services/admin-service
        if [ -f "prisma/seed.ts" ] || [ -f "prisma/seed.js" ]; then
            pnpm prisma db seed 2>/dev/null || print_warning "Admin seed failed"
        fi
    )
fi

print_success "Additional services seeded"

# ===========================================
# Step 5: Verify Seeded Data
# ===========================================
print_step "Step 5/5: Verifying seeded data..."

# Count users in database
USER_COUNT=$(docker exec rideflow-postgres psql -U postgres -d rideflow -t -c "SELECT COUNT(*) FROM users;" 2>/dev/null | tr -d ' ' || echo "0")

if [ "$USER_COUNT" -gt 0 ]; then
    print_success "Found $USER_COUNT users in database"
else
    print_warning "No users found. Seed may have failed."
fi

# ===========================================
# Seeding Complete!
# ===========================================
echo ""
echo "=============================="
print_success "Test data seeding complete!"
echo "=============================="
echo ""
echo "Test Credentials:"
echo ""
echo "  ${GREEN}Riders:${NC}"
echo "    Email:    rider1@rideflow.test"
echo "    Email:    rider2@rideflow.test"
echo "    Email:    rider3@rideflow.test"
echo "    Password: Test@123"
echo ""
echo "  ${GREEN}Drivers:${NC}"
echo "    Email:    driver1@rideflow.test"
echo "    Email:    driver2@rideflow.test"
echo "    Email:    driver3@rideflow.test"
echo "    Password: Test@123"
echo ""
echo "  ${GREEN}Admin:${NC}"
echo "    Email:    admin@rideflow.test"
echo "    Password: Admin@123"
echo ""
echo "  ${GREEN}Support:${NC}"
echo "    Email:    support@rideflow.test"
echo "    Password: Admin@123"
echo ""
echo "Promo Codes:"
echo "  - WELCOME10  (10% off first ride)"
echo "  - FLAT5      (\$5 off any ride)"
echo "  - PREMIUM50  (50% off for premium users)"
echo ""
echo "Next steps:"
echo "  1. Start services: ${GREEN}pnpm dev${NC}"
echo "  2. Login with test credentials"
echo "  3. Test the application features"
echo ""
echo "For more test data details, see TEST_CREDENTIALS.md"
echo ""
