#!/bin/bash
# ===========================================
# RideFlow Development Setup Script
# ===========================================

set -e

echo "🚀 RideFlow Development Setup"
echo "=============================="

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Check prerequisites
echo -e "\n${YELLOW}Checking prerequisites...${NC}"

if ! command -v docker &> /dev/null; then
    echo -e "${RED}❌ Docker is not installed. Please install Docker first.${NC}"
    exit 1
fi

if ! command -v node &> /dev/null; then
    echo -e "${RED}❌ Node.js is not installed. Please install Node.js 20+.${NC}"
    exit 1
fi

if ! command -v pnpm &> /dev/null; then
    echo -e "${YELLOW}📦 Installing pnpm...${NC}"
    npm install -g pnpm
fi

echo -e "${GREEN}✓ All prerequisites met${NC}"

# Start infrastructure
echo -e "\n${YELLOW}Starting infrastructure services...${NC}"
docker compose up -d postgres redis mongodb zookeeper kafka

echo -e "${YELLOW}Waiting for services to be healthy...${NC}"
sleep 10

# Check service health
for service in postgres redis mongodb kafka; do
    if docker compose ps | grep -q "${service}.*healthy"; then
        echo -e "${GREEN}✓ ${service} is healthy${NC}"
    else
        echo -e "${YELLOW}⚠ ${service} may still be starting...${NC}"
    fi
done

# Install dependencies
echo -e "\n${YELLOW}Installing dependencies...${NC}"
pnpm install

# Generate Prisma clients
echo -e "\n${YELLOW}Generating Prisma clients...${NC}"
pnpm prisma generate

# Run database migrations
echo -e "\n${YELLOW}Running database migrations...${NC}"
pnpm prisma db push

# Seed database (if seed script exists)
if [ -f "prisma/seed.ts" ]; then
    echo -e "\n${YELLOW}Seeding database...${NC}"
    pnpm prisma db seed
fi

echo -e "\n${GREEN}=============================="
echo "✅ Development setup complete!"
echo "=============================="
echo ""
echo "Next steps:"
echo "  1. Start all services: docker compose up -d"
echo "  2. Start a specific service: cd backend/services/<service-name> && pnpm dev"
echo "  3. Run tests: pnpm test"
echo -e "${NC}"
