#!/bin/bash
# ===========================================
# RideFlow Database Seeding Script
# ===========================================
# This script seeds the database with development/test data
# Usage: ./scripts/seed-database.sh [environment]
# Environment: development|staging|test (default: development)

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

# Get environment from argument or default to development
ENVIRONMENT=${1:-development}

echo -e "${BLUE}=========================================="
echo "RideFlow Database Seeding"
echo "Environment: $ENVIRONMENT"
echo -e "==========================================${NC}\n"

# Load environment variables based on environment
if [ -f ".env.$ENVIRONMENT" ]; then
    echo -e "${GREEN}Loading environment variables from .env.$ENVIRONMENT${NC}"
    set -a
    source ".env.$ENVIRONMENT"
    set +a
elif [ -f ".env" ]; then
    echo -e "${GREEN}Loading environment variables from .env${NC}"
    set -a
    source ".env"
    set +a
else
    echo -e "${YELLOW}Warning: No .env file found. Using system environment variables.${NC}"
fi

# Verify DATABASE_URL is set
if [ -z "$DATABASE_URL" ]; then
    echo -e "${RED}Error: DATABASE_URL environment variable is not set${NC}"
    echo "Please set DATABASE_URL or create a .env file"
    exit 1
fi

echo -e "${GREEN}Database URL configured${NC}\n"

# List of services with seeding capabilities
SERVICES_TO_SEED=(
    "user-service"
    "driver-service"
    "ride-service"
    "payment-service"
    "pooling-service"
    "safety-service"
    "sustainability-service"
    "driver-finance-service"
)

# Track seeding results
SUCCESSFUL_SEEDS=()
FAILED_SEEDS=()
SKIPPED_SERVICES=()

# Function to seed a service
seed_service() {
    local service=$1
    local service_path="backend/services/$service"

    if [ ! -d "$service_path" ]; then
        echo -e "${YELLOW}⊘ Skipping $service (service directory not found)${NC}"
        SKIPPED_SERVICES+=("$service")
        return
    fi

    if [ ! -f "$service_path/prisma/schema.prisma" ]; then
        echo -e "${YELLOW}⊘ Skipping $service (no Prisma schema found)${NC}"
        SKIPPED_SERVICES+=("$service")
        return
    fi

    echo -e "${BLUE}=========================================="
    echo "Seeding: $service"
    echo -e "==========================================${NC}"

    cd "$service_path"

    # Check if service has a seed script in package.json
    if grep -q '"seed"' package.json 2>/dev/null; then
        echo -e "${CYAN}Running npm run seed for $service...${NC}"

        if npm run seed; then
            echo -e "${GREEN}✓ Seed completed successfully for $service${NC}\n"
            SUCCESSFUL_SEEDS+=("$service")
        else
            echo -e "${RED}✗ Seed failed for $service${NC}\n"
            FAILED_SEEDS+=("$service")

            if [ "$ENVIRONMENT" == "development" ]; then
                read -p "Continue with other services? (y/n) " -n 1 -r
                echo
                if [[ ! $REPLY =~ ^[Yy]$ ]]; then
                    cd - > /dev/null
                    return 1
                fi
            fi
        fi
    # Check if service has prisma seed configuration
    elif grep -q '"prisma".*"seed"' package.json 2>/dev/null; then
        echo -e "${CYAN}Running npx prisma db seed for $service...${NC}"

        if npx prisma db seed; then
            echo -e "${GREEN}✓ Seed completed successfully for $service${NC}\n"
            SUCCESSFUL_SEEDS+=("$service")
        else
            echo -e "${RED}✗ Seed failed for $service${NC}\n"
            FAILED_SEEDS+=("$service")

            if [ "$ENVIRONMENT" == "development" ]; then
                read -p "Continue with other services? (y/n) " -n 1 -r
                echo
                if [[ ! $REPLY =~ ^[Yy]$ ]]; then
                    cd - > /dev/null
                    return 1
                fi
            fi
        fi
    else
        echo -e "${YELLOW}⊘ No seed script found for $service${NC}\n"
        SKIPPED_SERVICES+=("$service")
    fi

    cd - > /dev/null
}

# Seed common/lookup tables first if available
echo -e "${CYAN}=========================================="
echo "Step 1: Seeding Lookup Tables"
echo -e "==========================================${NC}\n"

# Seed user service first (base users)
if [[ " ${SERVICES_TO_SEED[@]} " =~ " user-service " ]]; then
    seed_service "user-service"
fi

# Seed driver service (drivers and vehicles)
if [[ " ${SERVICES_TO_SEED[@]} " =~ " driver-service " ]]; then
    seed_service "driver-service"
fi

echo -e "\n${CYAN}=========================================="
echo "Step 2: Seeding Transaction Tables"
echo -e "==========================================${NC}\n"

# Seed other services
for service in "${SERVICES_TO_SEED[@]}"; do
    if [ "$service" != "user-service" ] && [ "$service" != "driver-service" ]; then
        seed_service "$service" || break
    fi
done

# Display seeding summary
echo -e "\n${BLUE}=========================================="
echo "Seeding Summary"
echo -e "==========================================${NC}"

if [ ${#SUCCESSFUL_SEEDS[@]} -gt 0 ]; then
    echo -e "${GREEN}Successful (${#SUCCESSFUL_SEEDS[@]}):${NC}"
    printf '  - %s\n' "${SUCCESSFUL_SEEDS[@]}"
fi

if [ ${#FAILED_SEEDS[@]} -gt 0 ]; then
    echo -e "${RED}Failed (${#FAILED_SEEDS[@]}):${NC}"
    printf '  - %s\n' "${FAILED_SEEDS[@]}"
fi

if [ ${#SKIPPED_SERVICES[@]} -gt 0 ]; then
    echo -e "${YELLOW}Skipped (${#SKIPPED_SERVICES[@]}):${NC}"
    printf '  - %s\n' "${SKIPPED_SERVICES[@]}"
fi

echo ""

# Display seed data information
echo -e "${CYAN}=========================================="
echo "Seed Data Information"
echo -e "==========================================${NC}"
echo -e "${YELLOW}Test Credentials:${NC}"
echo "  Riders:"
echo "    - rider1@example.com / Password123!"
echo "    - rider2@example.com / Password123!"
echo ""
echo "  Drivers:"
echo "    - driver1@example.com / Password123!"
echo "    - driver2@example.com / Password123!"
echo ""
echo "  Admins:"
echo "    - admin@rideflow.com / Admin123!"
echo ""
echo -e "${YELLOW}Note: See TEST_CREDENTIALS.md for complete list${NC}"
echo ""

# Exit with error if any seeds failed
if [ ${#FAILED_SEEDS[@]} -gt 0 ]; then
    echo -e "${RED}✗ Seeding process completed with errors${NC}"
    exit 1
else
    echo -e "${GREEN}✓ All seeds completed successfully${NC}"
    echo -e "${CYAN}Database is ready for development!${NC}"
    exit 0
fi
