#!/bin/bash
# ===========================================
# RideFlow Database Migrations Script
# ===========================================
# This script runs Prisma migrations for all services
# Usage: ./scripts/run-migrations.sh [environment]
# Environment: development|staging|production (default: development)

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Get environment from argument or default to development
ENVIRONMENT=${1:-development}

echo -e "${BLUE}=========================================="
echo "RideFlow Database Migrations"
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

# List of services with Prisma schemas
SERVICES=(
    "user-service"
    "driver-service"
    "ride-service"
    "payment-service"
    "safety-service"
    "pooling-service"
    "driver-finance-service"
    "sustainability-service"
)

# Track migration results
SUCCESSFUL_MIGRATIONS=()
FAILED_MIGRATIONS=()
SKIPPED_SERVICES=()

# Run migrations for each service
for service in "${SERVICES[@]}"; do
    SERVICE_PATH="backend/services/$service"

    if [ -d "$SERVICE_PATH" ] && [ -f "$SERVICE_PATH/prisma/schema.prisma" ]; then
        echo -e "${BLUE}=========================================="
        echo "Service: $service"
        echo -e "==========================================${NC}"

        cd "$SERVICE_PATH"

        # Check if there are pending migrations
        if npx prisma migrate status 2>&1 | grep -q "Database schema is up to date"; then
            echo -e "${GREEN}No pending migrations for $service${NC}\n"
            SUCCESSFUL_MIGRATIONS+=("$service")
        else
            echo -e "${YELLOW}Running migrations for $service...${NC}"

            # Run migration deployment
            if npx prisma migrate deploy; then
                echo -e "${GREEN}✓ Migrations completed successfully for $service${NC}\n"
                SUCCESSFUL_MIGRATIONS+=("$service")
            else
                echo -e "${RED}✗ Migrations failed for $service${NC}\n"
                FAILED_MIGRATIONS+=("$service")

                # Ask user if they want to continue or abort
                if [ "$ENVIRONMENT" == "development" ]; then
                    read -p "Continue with other services? (y/n) " -n 1 -r
                    echo
                    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
                        cd - > /dev/null
                        break
                    fi
                fi
            fi
        fi

        cd - > /dev/null
    else
        echo -e "${YELLOW}⊘ Skipping $service (no Prisma schema found)${NC}"
        SKIPPED_SERVICES+=("$service")
    fi
done

# Display migration summary
echo -e "\n${BLUE}=========================================="
echo "Migration Summary"
echo -e "==========================================${NC}"

if [ ${#SUCCESSFUL_MIGRATIONS[@]} -gt 0 ]; then
    echo -e "${GREEN}Successful (${#SUCCESSFUL_MIGRATIONS[@]}):${NC}"
    printf '  - %s\n' "${SUCCESSFUL_MIGRATIONS[@]}"
fi

if [ ${#FAILED_MIGRATIONS[@]} -gt 0 ]; then
    echo -e "${RED}Failed (${#FAILED_MIGRATIONS[@]}):${NC}"
    printf '  - %s\n' "${FAILED_MIGRATIONS[@]}"
fi

if [ ${#SKIPPED_SERVICES[@]} -gt 0 ]; then
    echo -e "${YELLOW}Skipped (${#SKIPPED_SERVICES[@]}):${NC}"
    printf '  - %s\n' "${SKIPPED_SERVICES[@]}"
fi

echo ""

# Exit with error if any migrations failed
if [ ${#FAILED_MIGRATIONS[@]} -gt 0 ]; then
    echo -e "${RED}✗ Migration process completed with errors${NC}"
    exit 1
else
    echo -e "${GREEN}✓ All migrations completed successfully${NC}"
    exit 0
fi
