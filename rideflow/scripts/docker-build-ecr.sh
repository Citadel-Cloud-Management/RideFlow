#!/bin/bash
# ===========================================
# RideFlow Docker Build Script for AWS ECR
# ===========================================
# Usage:
#   ./docker-build-ecr.sh                    # Build all services
#   ./docker-build-ecr.sh --push             # Build and push to ECR
#   ./docker-build-ecr.sh --service api-gateway  # Build specific service
#   TAG=v1.0.0 ./docker-build-ecr.sh --push  # Build with specific tag
# ===========================================

set -e

# Default values
AWS_ACCOUNT_ID="${AWS_ACCOUNT_ID:-}"
AWS_REGION="${AWS_REGION:-us-east-1}"
TAG="${TAG:-latest}"
PUSH="${PUSH:-false}"
SINGLE_SERVICE=""

# Parse arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        --push)
            PUSH="true"
            shift
            ;;
        --service)
            SINGLE_SERVICE="$2"
            shift 2
            ;;
        --tag)
            TAG="$2"
            shift 2
            ;;
        --region)
            AWS_REGION="$2"
            shift 2
            ;;
        --account)
            AWS_ACCOUNT_ID="$2"
            shift 2
            ;;
        *)
            echo "Unknown option: $1"
            exit 1
            ;;
    esac
done

# Validate AWS Account ID
if [ -z "$AWS_ACCOUNT_ID" ]; then
    echo "Error: AWS_ACCOUNT_ID is not set."
    echo "Please set it via environment variable or --account flag"
    exit 1
fi

# Construct ECR registry URL
ECR_REGISTRY="${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"

echo "==========================================="
echo "RideFlow Docker Build for AWS ECR"
echo "==========================================="
echo "Registry: ${ECR_REGISTRY}"
echo "Tag: ${TAG}"
echo "Push: ${PUSH}"
echo ""

# Colors
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m'

# Service configurations: name:port:dockerfile
SERVICES=(
    "api-gateway:4000:infrastructure/docker/Dockerfile.api-gateway"
    "auth-service:3001:infrastructure/docker/Dockerfile.service"
    "user-service:3002:infrastructure/docker/Dockerfile.service"
    "driver-service:3003:infrastructure/docker/Dockerfile.service"
    "notification-service:3004:infrastructure/docker/Dockerfile.service"
    "pricing-service:3005:infrastructure/docker/Dockerfile.service"
    "payment-service:3006:infrastructure/docker/Dockerfile.service"
    "matching-service:3007:infrastructure/docker/Dockerfile.service"
    "subscription-service:3008:infrastructure/docker/Dockerfile.service"
    "ride-service:3010:infrastructure/docker/Dockerfile.service"
    "negotiation-service:3011:infrastructure/docker/Dockerfile.service"
    "loyalty-service:3012:infrastructure/docker/Dockerfile.service"
    "admin-service:3013:infrastructure/docker/Dockerfile.service"
    "safety-service:3014:infrastructure/docker/Dockerfile.service"
    "ai-service:3015:infrastructure/docker/Dockerfile.service"
    "maps-service:3016:infrastructure/docker/Dockerfile.service"
    "pooling-service:3017:infrastructure/docker/Dockerfile.service"
    "driver-finance-service:3018:infrastructure/docker/Dockerfile.service"
    "sustainability-service:3019:infrastructure/docker/Dockerfile.service"
    "analytics-service:3020:infrastructure/docker/Dockerfile.python"
)

FAILED=()
SUCCESSFUL=()

# Function to login to ECR
ecr_login() {
    echo -e "${YELLOW}Logging in to ECR...${NC}"
    aws ecr get-login-password --region "${AWS_REGION}" | docker login --username AWS --password-stdin "${ECR_REGISTRY}"
    if [ $? -eq 0 ]; then
        echo -e "${GREEN}Successfully logged in to ECR${NC}"
    else
        echo -e "${RED}Failed to login to ECR${NC}"
        exit 1
    fi
}

# Function to create ECR repository if it doesn't exist
ensure_ecr_repo() {
    local repo_name="rideflow-$1"

    # Check if repository exists
    if ! aws ecr describe-repositories --repository-names "${repo_name}" --region "${AWS_REGION}" >/dev/null 2>&1; then
        echo -e "${YELLOW}Creating ECR repository: ${repo_name}${NC}"
        aws ecr create-repository \
            --repository-name "${repo_name}" \
            --region "${AWS_REGION}" \
            --image-scanning-configuration scanOnPush=true \
            --image-tag-mutability MUTABLE \
            --encryption-configuration encryptionType=AES256 \
            >/dev/null 2>&1

        # Add lifecycle policy to clean old images
        aws ecr put-lifecycle-policy \
            --repository-name "${repo_name}" \
            --region "${AWS_REGION}" \
            --lifecycle-policy-text '{
                "rules": [
                    {
                        "rulePriority": 1,
                        "description": "Keep last 30 images",
                        "selection": {
                            "tagStatus": "any",
                            "countType": "imageCountMoreThan",
                            "countNumber": 30
                        },
                        "action": {
                            "type": "expire"
                        }
                    }
                ]
            }' \
            >/dev/null 2>&1
    fi
}

# Function to build and optionally push a service
build_service() {
    local service_config="$1"
    IFS=':' read -r SERVICE_NAME SERVICE_PORT DOCKERFILE <<< "$service_config"

    if [ -n "$SINGLE_SERVICE" ] && [ "$SINGLE_SERVICE" != "$SERVICE_NAME" ]; then
        return 0
    fi

    echo -e "\n${YELLOW}Building ${SERVICE_NAME}...${NC}"

    IMAGE_NAME="${ECR_REGISTRY}/rideflow-${SERVICE_NAME}:${TAG}"

    # Build arguments based on Dockerfile type
    BUILD_ARGS=""
    if [[ "$DOCKERFILE" == *"Dockerfile.service"* ]]; then
        BUILD_ARGS="--build-arg SERVICE_NAME=${SERVICE_NAME} --build-arg SERVICE_PORT=${SERVICE_PORT}"
    elif [[ "$DOCKERFILE" == *"Dockerfile.python"* ]]; then
        BUILD_ARGS="--build-arg SERVICE_NAME=${SERVICE_NAME}"
    fi

    if docker build \
        -f "${DOCKERFILE}" \
        ${BUILD_ARGS} \
        -t "${IMAGE_NAME}" \
        .; then

        echo -e "${GREEN}Built ${SERVICE_NAME} successfully${NC}"
        SUCCESSFUL+=("$SERVICE_NAME")

        if [ "$PUSH" = "true" ]; then
            ensure_ecr_repo "${SERVICE_NAME}"
            echo "Pushing ${IMAGE_NAME}..."
            if docker push "${IMAGE_NAME}"; then
                echo -e "${GREEN}Pushed ${SERVICE_NAME} successfully${NC}"

                # Also tag and push with git SHA if available
                if [ -n "${GIT_SHA:-}" ]; then
                    SHA_TAG="${ECR_REGISTRY}/rideflow-${SERVICE_NAME}:${GIT_SHA}"
                    docker tag "${IMAGE_NAME}" "${SHA_TAG}"
                    docker push "${SHA_TAG}"
                fi
            else
                echo -e "${RED}Failed to push ${SERVICE_NAME}${NC}"
            fi
        fi
    else
        echo -e "${RED}Failed to build ${SERVICE_NAME}${NC}"
        FAILED+=("$SERVICE_NAME")
    fi
}

# Login to ECR if pushing
if [ "$PUSH" = "true" ]; then
    ecr_login
fi

# Build services
for service_config in "${SERVICES[@]}"; do
    build_service "$service_config"
done

# Build web app
if [ -z "$SINGLE_SERVICE" ] || [ "$SINGLE_SERVICE" = "web-app" ]; then
    echo -e "\n${YELLOW}Building web-app...${NC}"
    IMAGE_NAME="${ECR_REGISTRY}/rideflow-web-app:${TAG}"

    if docker build \
        -f infrastructure/docker/Dockerfile.web \
        -t "${IMAGE_NAME}" \
        .; then
        echo -e "${GREEN}Built web-app successfully${NC}"
        SUCCESSFUL+=("web-app")

        if [ "$PUSH" = "true" ]; then
            ensure_ecr_repo "web-app"
            docker push "${IMAGE_NAME}"
        fi
    else
        echo -e "${RED}Failed to build web-app${NC}"
        FAILED+=("web-app")
    fi
fi

# Summary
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

echo -e "\n${GREEN}All Docker images built successfully!${NC}"
echo ""
echo "ECR Registry: ${ECR_REGISTRY}"
echo "Tag: ${TAG}"

if [ "$PUSH" = "true" ]; then
    echo ""
    echo "Images have been pushed to ECR."
    echo "You can pull them using:"
    echo "  docker pull ${ECR_REGISTRY}/rideflow-api-gateway:${TAG}"
fi
