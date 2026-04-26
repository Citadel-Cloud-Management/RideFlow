#!/bin/bash
# ===========================================
# RideFlow Build All Services Script
# ===========================================

set -e

echo "🏗️  Building all RideFlow services..."
echo "======================================"

# Colors
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m'

# List of all services
SERVICES=(
    "api-gateway"
    "auth-service"
    "user-service"
    "driver-service"
    "ride-service"
    "payment-service"
    "notification-service"
    "pricing-service"
    "matching-service"
    "loyalty-service"
    "safety-service"
    "subscription-service"
    "negotiation-service"
    "admin-service"
    "ai-service"
)

FAILED_SERVICES=()
SUCCESSFUL_SERVICES=()

for service in "${SERVICES[@]}"; do
    echo -e "\n${YELLOW}Building ${service}...${NC}"

    SERVICE_PATH="backend/services/${service}"

    if [ -d "$SERVICE_PATH" ]; then
        cd "$SERVICE_PATH"

        # Install dependencies if node_modules doesn't exist
        if [ ! -d "node_modules" ]; then
            npm install
        fi

        # Build
        if npm run build; then
            echo -e "${GREEN}✓ ${service} built successfully${NC}"
            SUCCESSFUL_SERVICES+=("$service")
        else
            echo -e "${RED}✗ ${service} build failed${NC}"
            FAILED_SERVICES+=("$service")
        fi

        cd - > /dev/null
    else
        echo -e "${YELLOW}⚠ ${service} directory not found, skipping${NC}"
    fi
done

echo -e "\n======================================"
echo -e "Build Summary"
echo -e "======================================"

if [ ${#SUCCESSFUL_SERVICES[@]} -gt 0 ]; then
    echo -e "${GREEN}Successful (${#SUCCESSFUL_SERVICES[@]}):${NC}"
    for service in "${SUCCESSFUL_SERVICES[@]}"; do
        echo -e "  ✓ ${service}"
    done
fi

if [ ${#FAILED_SERVICES[@]} -gt 0 ]; then
    echo -e "${RED}Failed (${#FAILED_SERVICES[@]}):${NC}"
    for service in "${FAILED_SERVICES[@]}"; do
        echo -e "  ✗ ${service}"
    done
    exit 1
fi

echo -e "\n${GREEN}✅ All services built successfully!${NC}"
