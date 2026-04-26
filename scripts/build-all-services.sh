#!/bin/bash
# ============================================================================
# Unified Build Script - Build and Push ALL Services to ECR
# ============================================================================
# Usage: ./scripts/build-all-services.sh [version] [platform]
#   version:  Tag version (default: v1.5.0)
#   platform: all|ride-hailing|marketing (default: all)
# ============================================================================

set -e

# Configuration
VERSION="${1:-v1.5.0}"
PLATFORM="${2:-all}"
AWS_REGION="us-east-1"
AWS_ACCOUNT_ID="992382449461"
ECR_REGISTRY="${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"

# Color codes
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Counters
TOTAL_SUCCESS=0
TOTAL_FAILED=0
FAILED_SERVICES=()

# Project root
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# Ride-Hailing Platform Services
RIDE_HAILING_SERVICES=(
  "api-gateway"
  "auth-service"
  "user-service"
  "driver-service"
  "ride-service"
  "payment-service"
  "notification-service"
  "matching-service"
  "pricing-service"
  "negotiation-service"
  "pooling-service"
  "subscription-service"
  "loyalty-service"
  "admin-service"
  "driver-finance-service"
  "ai-service"
  "analytics-service"
  "maps-service"
  "safety-service"
  "sustainability-service"
  "audit-service"
  "file-service"
  "fraud-service"
)

# Marketing Platform Services
MARKETING_SERVICES=(
  "seo-service"
  "content-service"
  "growth-service"
  "email-service"
  "social-service"
  "analytics-service"
  "personalization-service"
  "reputation-service"
  "localization-service"
  "commerce-service"
  "ai-content-service"
)

# ============================================================================
# Functions
# ============================================================================

log_info() {
  echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
  echo -e "${GREEN}[SUCCESS]${NC} $1"
}

log_warning() {
  echo -e "${YELLOW}[WARNING]${NC} $1"
}

log_error() {
  echo -e "${RED}[ERROR]${NC} $1"
}

print_header() {
  echo ""
  echo "============================================================================"
  echo -e "${BLUE}$1${NC}"
  echo "============================================================================"
}

login_ecr() {
  log_info "Logging into ECR..."
  aws ecr get-login-password --region $AWS_REGION | docker login --username AWS --password-stdin $ECR_REGISTRY
  if [ $? -eq 0 ]; then
    log_success "ECR login successful"
  else
    log_error "ECR login failed"
    exit 1
  fi
}

create_ecr_repo() {
  local repo_name=$1
  aws ecr describe-repositories --repository-names "$repo_name" --region $AWS_REGION 2>/dev/null || \
  aws ecr create-repository \
    --repository-name "$repo_name" \
    --image-scanning-configuration scanOnPush=true \
    --encryption-configuration encryptionType=AES256 \
    --region $AWS_REGION >/dev/null 2>&1
}

build_and_push_service() {
  local platform=$1
  local service=$2
  local service_path=$3
  local ecr_prefix=$4

  local full_path="${PROJECT_ROOT}/${service_path}"
  local image_name="${ECR_REGISTRY}/${ecr_prefix}/${service}"

  echo ""
  log_info "Building ${platform}/${service}..."

  # Check if service directory exists
  if [ ! -d "$full_path" ]; then
    log_warning "Directory not found: $full_path - Skipping"
    return 1
  fi

  # Check if Dockerfile exists
  if [ ! -f "${full_path}/Dockerfile" ]; then
    log_warning "Dockerfile not found in $full_path - Skipping"
    return 1
  fi

  # Create ECR repo if needed
  create_ecr_repo "${ecr_prefix}/${service}"

  # Build the image
  if docker build -t "${image_name}:${VERSION}" -t "${image_name}:latest" "$full_path" 2>&1; then
    # Push both tags
    if docker push "${image_name}:${VERSION}" 2>&1 && docker push "${image_name}:latest" 2>&1; then
      log_success "${service} built and pushed successfully"
      return 0
    else
      log_error "Failed to push ${service}"
      return 1
    fi
  else
    log_error "Failed to build ${service}"
    return 1
  fi
}

# ============================================================================
# Main Execution
# ============================================================================

print_header "RideFlow Unified Build Pipeline"
echo "Version: ${VERSION}"
echo "Platform: ${PLATFORM}"
echo "ECR Registry: ${ECR_REGISTRY}"
echo "Date: $(date)"

# Login to ECR
print_header "ECR Authentication"
login_ecr

# Build Ride-Hailing Platform
if [ "$PLATFORM" == "all" ] || [ "$PLATFORM" == "ride-hailing" ]; then
  print_header "Building Ride-Hailing Platform Services (${#RIDE_HAILING_SERVICES[@]} services)"

  for service in "${RIDE_HAILING_SERVICES[@]}"; do
    if build_and_push_service "ride-hailing" "$service" "Ride-Hailing-Platform/rideflow/backend/services/${service}" "rideflow"; then
      ((TOTAL_SUCCESS++))
    else
      ((TOTAL_FAILED++))
      FAILED_SERVICES+=("ride-hailing/${service}")
    fi
  done
fi

# Build Marketing Platform
if [ "$PLATFORM" == "all" ] || [ "$PLATFORM" == "marketing" ]; then
  print_header "Building Marketing Platform Services (${#MARKETING_SERVICES[@]} services)"

  for service in "${MARKETING_SERVICES[@]}"; do
    if build_and_push_service "marketing" "$service" "marketing-platform/backend/services/${service}" "marketing"; then
      ((TOTAL_SUCCESS++))
    else
      ((TOTAL_FAILED++))
      FAILED_SERVICES+=("marketing/${service}")
    fi
  done
fi

# ============================================================================
# Summary
# ============================================================================

print_header "Build Summary"
echo ""
echo -e "Total Successful: ${GREEN}${TOTAL_SUCCESS}${NC}"
echo -e "Total Failed:     ${RED}${TOTAL_FAILED}${NC}"
echo ""

if [ ${#FAILED_SERVICES[@]} -gt 0 ]; then
  echo -e "${RED}Failed Services:${NC}"
  for svc in "${FAILED_SERVICES[@]}"; do
    echo "  - $svc"
  done
  echo ""
fi

echo "Images pushed to:"
echo "  ${ECR_REGISTRY}/rideflow/<service>:${VERSION}"
echo "  ${ECR_REGISTRY}/marketing/<service>:${VERSION}"
echo ""

if [ $TOTAL_FAILED -gt 0 ]; then
  log_error "Build completed with $TOTAL_FAILED failures"
  exit 1
else
  log_success "All builds completed successfully!"
  exit 0
fi
