#!/bin/bash
set -euo pipefail

echo "[hook] pre-deploy: Starting pre-deployment checks..."

DEPLOY_TIMESTAMP=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
DEPLOY_COMMIT=$(git rev-parse --short HEAD 2>/dev/null || echo "unknown")
DEPLOY_BRANCH=$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo "unknown")
STAGING_URL="${STAGING_URL:-http://staging.rideflow.internal}"
IMAGE_TAG="${IMAGE_TAG:-latest}"
ECR_REGISTRY="${ECR_REGISTRY:-}"

# --- Container Image Scan with Trivy ---
echo "[hook] pre-deploy: Running container image security scan with trivy..."

if command -v trivy &>/dev/null; then
  SERVICES=("user-service" "ride-service" "payment-service" "auth-service" "api-gateway" "notification-service" "driver-service" "admin-service")
  SCAN_FAILURES=0

  for SERVICE in "${SERVICES[@]}"; do
    IMAGE="${ECR_REGISTRY:+${ECR_REGISTRY}/}rideflow/${SERVICE}:${IMAGE_TAG}"
    echo "[hook] pre-deploy: Scanning image $IMAGE..."

    trivy image --severity HIGH,CRITICAL --exit-code 1 --no-progress "$IMAGE" 2>&1 || {
      echo "[hook] pre-deploy: CRITICAL/HIGH vulnerabilities found in $IMAGE"
      SCAN_FAILURES=$((SCAN_FAILURES + 1))
    }
  done

  if [ "$SCAN_FAILURES" -gt 0 ]; then
    echo "[hook] pre-deploy: BLOCKED - $SCAN_FAILURES image(s) have critical/high vulnerabilities."
    echo "[hook] pre-deploy: Fix vulnerabilities before deploying to production."
    exit 1
  fi

  echo "[hook] pre-deploy: All container images passed security scan."
else
  echo "[hook] pre-deploy: WARNING - trivy not installed. Skipping container image scan."
  echo "[hook] pre-deploy: Install with: brew install aquasecurity/trivy/trivy"
fi

# --- Smoke Test Staging ---
echo "[hook] pre-deploy: Running smoke tests against staging environment..."

SMOKE_ENDPOINTS=(
  "/health"
  "/api/v1/health"
)

SMOKE_FAILURES=0

for ENDPOINT in "${SMOKE_ENDPOINTS[@]}"; do
  URL="${STAGING_URL}${ENDPOINT}"
  echo "[hook] pre-deploy: Smoke testing $URL..."

  HTTP_STATUS=$(curl -s -o /dev/null -w "%{http_code}" --connect-timeout 10 --max-time 30 "$URL" 2>/dev/null || echo "000")

  if [ "$HTTP_STATUS" = "200" ]; then
    echo "[hook] pre-deploy: $ENDPOINT - OK (HTTP $HTTP_STATUS)"
  else
    echo "[hook] pre-deploy: $ENDPOINT - FAILED (HTTP $HTTP_STATUS)"
    SMOKE_FAILURES=$((SMOKE_FAILURES + 1))
  fi
done

if [ "$SMOKE_FAILURES" -gt 0 ]; then
  echo "[hook] pre-deploy: BLOCKED - $SMOKE_FAILURES smoke test(s) failed on staging."
  echo "[hook] pre-deploy: Fix staging issues before deploying to production."
  exit 1
fi

echo "[hook] pre-deploy: Staging smoke tests passed."

# --- Verify All Tests Pass ---
echo "[hook] pre-deploy: Running full test suite..."

if command -v npx &>/dev/null; then
  npx vitest run 2>&1 || {
    echo "[hook] pre-deploy: BLOCKED - Test suite failed. All tests must pass before deployment."
    exit 1
  }
  echo "[hook] pre-deploy: Full test suite passed."
else
  echo "[hook] pre-deploy: WARNING - npx not available. Skipping test suite."
fi

# --- Type Check ---
echo "[hook] pre-deploy: Running TypeScript type-check..."

if command -v npx &>/dev/null; then
  npx tsc --noEmit 2>&1 || {
    echo "[hook] pre-deploy: BLOCKED - TypeScript type errors found. Fix before deploying."
    exit 1
  }
  echo "[hook] pre-deploy: Type-check passed."
fi

# --- Tag Current State ---
echo "[hook] pre-deploy: Tagging current state for deployment..."

DEPLOY_TAG="deploy-${DEPLOY_BRANCH}-${DEPLOY_COMMIT}-$(date +%Y%m%d%H%M%S)"

if git tag "$DEPLOY_TAG" 2>/dev/null; then
  echo "[hook] pre-deploy: Created tag $DEPLOY_TAG"
  git push origin "$DEPLOY_TAG" 2>/dev/null || {
    echo "[hook] pre-deploy: WARNING - Could not push tag to remote. Push manually: git push origin $DEPLOY_TAG"
  }
else
  echo "[hook] pre-deploy: WARNING - Could not create tag. Continuing deployment."
fi

echo "[hook] pre-deploy: All pre-deployment checks passed."
echo "[hook] pre-deploy: Deployment tag: $DEPLOY_TAG"
echo "[hook] pre-deploy: Commit: $DEPLOY_COMMIT"
echo "[hook] pre-deploy: Branch: $DEPLOY_BRANCH"
echo "[hook] pre-deploy: Timestamp: $DEPLOY_TIMESTAMP"
