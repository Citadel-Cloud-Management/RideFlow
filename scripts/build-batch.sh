#!/bin/bash
# Quick batch build script
VERSION="v1.5.0"
ECR="992382449461.dkr.ecr.us-east-1.amazonaws.com"
BASE="/c/Users/citad/OneDrive/Documents/RideFlow"

build_service() {
  local platform=$1
  local service=$2
  local path=$3
  local prefix=$4

  echo "Building ${platform}/${service}..."

  if [ ! -d "${BASE}/${path}" ]; then
    echo "SKIP: ${service} - directory not found"
    return 1
  fi

  if [ ! -f "${BASE}/${path}/Dockerfile" ]; then
    echo "SKIP: ${service} - no Dockerfile"
    return 1
  fi

  # Create repo if not exists
  aws ecr describe-repositories --repository-names "${prefix}/${service}" --region us-east-1 2>/dev/null || \
    aws ecr create-repository --repository-name "${prefix}/${service}" --region us-east-1 >/dev/null 2>&1

  docker build -t "${ECR}/${prefix}/${service}:${VERSION}" "${BASE}/${path}" && \
  docker push "${ECR}/${prefix}/${service}:${VERSION}" && \
  echo "SUCCESS: ${service}" || echo "FAILED: ${service}"
}

# Export for parallel execution
export -f build_service
export VERSION ECR BASE

echo "=== Building Ride-Hailing Platform ==="
SERVICES="api-gateway auth-service user-service driver-service ride-service payment-service notification-service matching-service pricing-service negotiation-service pooling-service subscription-service loyalty-service admin-service driver-finance-service ai-service analytics-service maps-service safety-service sustainability-service audit-service file-service fraud-service"

for svc in $SERVICES; do
  build_service "ride-hailing" "$svc" "Ride-Hailing-Platform/rideflow/backend/services/${svc}" "rideflow"
done

echo ""
echo "=== Building Marketing Platform ==="
MARKETING="seo-service content-service growth-service email-service social-service analytics-service personalization-service reputation-service localization-service commerce-service ai-content-service"

for svc in $MARKETING; do
  build_service "marketing" "$svc" "marketing-platform/backend/services/${svc}" "marketing"
done

echo ""
echo "=== Build Complete ==="
