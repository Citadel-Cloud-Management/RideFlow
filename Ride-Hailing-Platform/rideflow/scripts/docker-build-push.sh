#!/bin/bash
# ===========================================
# RideFlow Docker Build and Push Script
# ===========================================

set -e

# Configuration
DOCKER_REGISTRY="citadelplatforms/rail-hailing"
SERVICES=(
    "auth-service"
    "user-service"
    "ride-service"
    "driver-service"
    "payment-service"
    "notification-service"
    "matching-service"
    "pricing-service"
    "api-gateway"
)

# Get script directory
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

log_info() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

log_warn() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Parse arguments
TAG="${1:-latest}"

log_info "Building and pushing RideFlow Docker images"
log_info "Registry: $DOCKER_REGISTRY"
log_info "Tag: $TAG"
log_info "Project root: $PROJECT_ROOT"

# Change to project root
cd "$PROJECT_ROOT"

# Build and push each service
for SERVICE in "${SERVICES[@]}"; do
    log_info "Building $SERVICE..."

    IMAGE_NAME="$DOCKER_REGISTRY:$SERVICE-$TAG"

    # Determine the correct Dockerfile
    if [ "$SERVICE" == "api-gateway" ]; then
        DOCKERFILE="infrastructure/docker/Dockerfile.api-gateway"
    else
        DOCKERFILE="infrastructure/docker/Dockerfile.service"
    fi

    # Build the image
    docker build \
        -f "$DOCKERFILE" \
        --build-arg SERVICE_NAME="$SERVICE" \
        -t "$IMAGE_NAME" \
        .

    log_info "Pushing $IMAGE_NAME..."
    docker push "$IMAGE_NAME"

    log_info "Successfully built and pushed $SERVICE"
    echo ""
done

# Build and push web app
log_info "Building web-app..."
docker build \
    -f "infrastructure/docker/Dockerfile.web" \
    -t "$DOCKER_REGISTRY:web-app-$TAG" \
    .
docker push "$DOCKER_REGISTRY:web-app-$TAG"
log_info "Successfully built and pushed web-app"

log_info "All images built and pushed successfully!"
log_info "Images pushed to: $DOCKER_REGISTRY"
