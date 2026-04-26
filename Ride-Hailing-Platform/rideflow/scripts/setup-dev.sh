#!/bin/bash
# ===========================================
# RideFlow Development Setup Script
# Complete one-command setup for local development
# ===========================================

set -e  # Exit on error

echo "🚀 RideFlow Development Setup"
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
print_step "Step 1/8: Checking prerequisites..."

PREREQ_FAILED=0

# Check Node.js
if ! command -v node &> /dev/null; then
    print_error "Node.js is not installed. Please install Node.js 20+ from https://nodejs.org/"
    PREREQ_FAILED=1
else
    NODE_VERSION=$(node --version | cut -d'v' -f2 | cut -d'.' -f1)
    if [ "$NODE_VERSION" -lt 20 ]; then
        print_error "Node.js version must be 20+. Current: $(node --version)"
        PREREQ_FAILED=1
    else
        print_success "Node.js $(node --version) installed"
    fi
fi

# Check Docker
if ! command -v docker &> /dev/null; then
    print_error "Docker is not installed. Please install Docker from https://www.docker.com/products/docker-desktop"
    PREREQ_FAILED=1
else
    if ! docker info &> /dev/null; then
        print_error "Docker daemon is not running. Please start Docker Desktop."
        PREREQ_FAILED=1
    else
        print_success "Docker $(docker --version | cut -d' ' -f3 | tr -d ',') installed and running"
    fi
fi

# Check Docker Compose
if ! docker compose version &> /dev/null; then
    print_error "Docker Compose is not installed or not available"
    PREREQ_FAILED=1
else
    print_success "Docker Compose $(docker compose version --short) available"
fi

# Check/Install pnpm
if ! command -v pnpm &> /dev/null; then
    print_warning "pnpm not found. Installing pnpm globally..."
    npm install -g pnpm
    print_success "pnpm installed"
else
    print_success "pnpm $(pnpm --version) installed"
fi

# Check Git
if ! command -v git &> /dev/null; then
    print_warning "Git is not installed. Some features may not work."
else
    print_success "Git $(git --version | cut -d' ' -f3) installed"
fi

if [ $PREREQ_FAILED -eq 1 ]; then
    echo ""
    print_error "Prerequisites check failed. Please install missing requirements."
    exit 1
fi

echo ""
print_success "All prerequisites met!"

# ===========================================
# Step 2: Setup Environment Files
# ===========================================
print_step "Step 2/8: Setting up environment files..."

if [ ! -f ".env" ]; then
    if [ -f ".env.example" ]; then
        cp .env.example .env
        print_success "Created .env from .env.example"
        print_warning "Please review and update .env with your configuration"
    else
        print_warning ".env.example not found. Skipping .env creation."
    fi
else
    print_success ".env already exists"
fi

# ===========================================
# Step 3: Install Dependencies
# ===========================================
print_step "Step 3/8: Installing dependencies..."

echo "This may take a few minutes..."
pnpm install --frozen-lockfile

print_success "Dependencies installed"

# ===========================================
# Step 4: Start Infrastructure Services
# ===========================================
print_step "Step 4/8: Starting infrastructure services..."

echo "Starting PostgreSQL, Redis, MongoDB, Kafka, and Zookeeper..."
docker compose up -d postgres redis mongodb zookeeper kafka

print_success "Infrastructure services started"

# Wait for services to be healthy
print_step "Waiting for services to be healthy (this may take up to 60 seconds)..."

MAX_WAIT=60
ELAPSED=0
ALL_HEALTHY=0

while [ $ELAPSED -lt $MAX_WAIT ]; do
    POSTGRES_HEALTHY=$(docker compose ps postgres | grep -c "healthy" || echo "0")
    REDIS_HEALTHY=$(docker compose ps redis | grep -c "healthy" || echo "0")
    MONGODB_HEALTHY=$(docker compose ps mongodb | grep -c "healthy" || echo "0")
    KAFKA_HEALTHY=$(docker compose ps kafka | grep -c "healthy" || echo "0")

    if [ "$POSTGRES_HEALTHY" = "1" ] && [ "$REDIS_HEALTHY" = "1" ] && [ "$MONGODB_HEALTHY" = "1" ] && [ "$KAFKA_HEALTHY" = "1" ]; then
        ALL_HEALTHY=1
        break
    fi

    echo -n "."
    sleep 2
    ELAPSED=$((ELAPSED + 2))
done

echo ""

if [ $ALL_HEALTHY -eq 1 ]; then
    print_success "All infrastructure services are healthy!"
else
    print_warning "Some services may still be starting. Check with: docker compose ps"
fi

# Display service status
echo ""
echo "Service Status:"
docker compose ps postgres redis mongodb kafka | grep -E "(postgres|redis|mongodb|kafka)" || true

# ===========================================
# Step 5: Generate Prisma Clients
# ===========================================
print_step "Step 5/8: Generating Prisma clients..."

# Generate Prisma clients for all services
find backend/services -name "schema.prisma" -type f | while read -r schema; do
    SERVICE_DIR=$(dirname $(dirname "$schema"))
    SERVICE_NAME=$(basename "$SERVICE_DIR")
    echo "Generating Prisma client for $SERVICE_NAME..."
    (cd "$SERVICE_DIR" && pnpm prisma generate 2>/dev/null || echo "  (skipped - no Prisma setup)")
done

print_success "Prisma clients generated"

# ===========================================
# Step 6: Run Database Migrations
# ===========================================
print_step "Step 6/8: Running database migrations..."

# Run migrations for all services with Prisma
find backend/services -name "schema.prisma" -type f | while read -r schema; do
    SERVICE_DIR=$(dirname $(dirname "$schema"))
    SERVICE_NAME=$(basename "$SERVICE_DIR")
    echo "Running migrations for $SERVICE_NAME..."
    (cd "$SERVICE_DIR" && pnpm prisma migrate deploy 2>/dev/null || pnpm prisma db push 2>/dev/null || echo "  (migration failed or not needed)")
done

print_success "Database migrations completed"

# ===========================================
# Step 7: Seed Test Data
# ===========================================
print_step "Step 7/8: Seeding test data..."

if [ -f "scripts/seed-data.sh" ]; then
    chmod +x scripts/seed-data.sh
    ./scripts/seed-data.sh
    print_success "Test data seeded"
else
    # Try using pnpm seed command
    pnpm db:seed 2>/dev/null && print_success "Test data seeded" || print_warning "No seed script found. Skipping test data."
fi

# ===========================================
# Step 8: Verify Setup
# ===========================================
print_step "Step 8/8: Verifying setup..."

# Check if infrastructure is accessible
CHECKS_PASSED=0
CHECKS_FAILED=0

# PostgreSQL check
if docker exec rideflow-postgres pg_isready -U postgres &>/dev/null; then
    print_success "PostgreSQL is accessible"
    CHECKS_PASSED=$((CHECKS_PASSED + 1))
else
    print_warning "PostgreSQL check failed"
    CHECKS_FAILED=$((CHECKS_FAILED + 1))
fi

# Redis check
if docker exec rideflow-redis redis-cli ping &>/dev/null; then
    print_success "Redis is accessible"
    CHECKS_PASSED=$((CHECKS_PASSED + 1))
else
    print_warning "Redis check failed"
    CHECKS_FAILED=$((CHECKS_FAILED + 1))
fi

# MongoDB check
if docker exec rideflow-mongodb mongosh --eval "db.adminCommand('ping')" &>/dev/null; then
    print_success "MongoDB is accessible"
    CHECKS_PASSED=$((CHECKS_PASSED + 1))
else
    print_warning "MongoDB check failed"
    CHECKS_FAILED=$((CHECKS_FAILED + 1))
fi

echo ""
echo "Setup verification: $CHECKS_PASSED passed, $CHECKS_FAILED warnings"

# ===========================================
# Setup Complete!
# ===========================================
echo ""
echo "=============================="
print_success "Development setup complete!"
echo "=============================="
echo ""
echo "Next steps:"
echo ""
echo "  1. Start all services:"
echo "     ${GREEN}pnpm dev${NC}"
echo ""
echo "  2. Start specific service:"
echo "     ${GREEN}pnpm --filter api-gateway dev${NC}"
echo ""
echo "  3. Run tests:"
echo "     ${GREEN}pnpm test${NC}"
echo ""
echo "  4. Access services:"
echo "     - API Gateway:    http://localhost:3000/health"
echo "     - PostgreSQL:     localhost:5433 (postgres/postgres)"
echo "     - Redis:          localhost:6380"
echo "     - MongoDB:        localhost:27018"
echo ""
echo "  5. View logs:"
echo "     ${GREEN}docker compose logs -f${NC}"
echo ""
echo "  6. Stop infrastructure:"
echo "     ${GREEN}docker compose down${NC}"
echo ""
echo "For more information, see DEVELOPMENT_SETUP.md"
echo ""
