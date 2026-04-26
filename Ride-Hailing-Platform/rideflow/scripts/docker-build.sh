#!/bin/bash
# ===========================================
# RideFlow Docker Build Script
# ===========================================

set -e

# Default values
REGISTRY="${REGISTRY:-rideflowacr.azurecr.io}"
TAG="${TAG:-latest}"
PUSH="${PUSH:-false}"

echo "🐳 Building Docker images..."
echo "Registry: ${REGISTRY}"
echo "Tag: ${TAG}"
echo ""

# Colors
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m'

# Service configurations: name:port
SERVICES=(
    "api-gateway:3000"
    "auth-service:3001"
    "user-service:3002"
    "driver-service:3003"
    "notification-service:3004"
    "pricing-service:3005"
    "payment-service:3006"
    "matching-service:3007"
    "subscription-service:3008"
    "ride-service:3010"
    "negotiation-service:3011"
    "loyalty-service:3012"
    "admin-service:3013"
    "safety-service:3014"
    "ai-service:3015"
)

FAILED=()
SUCCESSFUL=()

for service_config in "${SERVICES[@]}"; do
    IFS=':' read -r SERVICE_NAME SERVICE_PORT <<< "$service_config"

    echo -e "\n${YELLOW}Building ${SERVICE_NAME}...${NC}"

    IMAGE_NAME="${REGISTRY}/${SERVICE_NAME}:${TAG}"

    if docker build \
        -f infrastructure/docker/Dockerfile.service \
        --build-arg SERVICE_NAME="${SERVICE_NAME}" \
        --build-arg SERVICE_PORT="${SERVICE_PORT}" \
        -t "${IMAGE_NAME}" \
        .; then

        echo -e "${GREEN}✓ ${SERVICE_NAME} built successfully${NC}"
        SUCCESSFUL+=("$SERVICE_NAME")

        if [ "$PUSH" = "true" ]; then
            echo "Pushing ${IMAGE_NAME}..."
            if docker push "${IMAGE_NAME}"; then
                echo -e "${GREEN}✓ ${SERVICE_NAME} pushed successfully${NC}"
            else
                echo -e "${RED}✗ Failed to push ${SERVICE_NAME}${NC}"
            fi
        fi
    else
        echo -e "${RED}✗ Failed to build ${SERVICE_NAME}${NC}"
        FAILED+=("$SERVICE_NAME")
    fi
done

# Build web app
echo -e "\n${YELLOW}Building web-app...${NC}"
if docker build \
    -f infrastructure/docker/Dockerfile.web \
    -t "${REGISTRY}/web-app:${TAG}" \
    .; then
    echo -e "${GREEN}✓ web-app built successfully${NC}"
    SUCCESSFUL+=("web-app")

    if [ "$PUSH" = "true" ]; then
        docker push "${REGISTRY}/web-app:${TAG}"
    fi
else
    echo -e "${RED}✗ Failed to build web-app${NC}"
    FAILED+=("web-app")
fi

echo -e "\n======================================"
echo "Build Summary"
echo "======================================"
echo -e "${GREEN}Successful: ${#SUCCESSFUL[@]}${NC}"
echo -e "${RED}Failed: ${#FAILED[@]}${NC}"

if [ ${#FAILED[@]} -gt 0 ]; then
    echo -e "\nFailed services:"
    for service in "${FAILED[@]}"; do
        echo "  - ${service}"
    done
    exit 1
fi

echo -e "\n${GREEN}✅ All Docker images built successfully!${NC}"
