#!/bin/bash
set -euo pipefail

echo "[hook] post-deploy: Starting post-deployment verification..."

DEPLOY_TIMESTAMP=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
DEPLOY_COMMIT=$(git rev-parse --short HEAD 2>/dev/null || echo "unknown")
DEPLOY_BRANCH=$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo "unknown")
LOG_FILE=".claude/memory/run.log"
NAMESPACE="${K8S_NAMESPACE:-rideflow}"

# Services and their health endpoints
declare -A SERVICES=(
  ["user-service"]="http://user-service.${NAMESPACE}.svc.cluster.local:3000/health"
  ["ride-service"]="http://ride-service.${NAMESPACE}.svc.cluster.local:3000/health"
  ["payment-service"]="http://payment-service.${NAMESPACE}.svc.cluster.local:3000/health"
  ["auth-service"]="http://auth-service.${NAMESPACE}.svc.cluster.local:3000/health"
  ["api-gateway"]="http://api-gateway.${NAMESPACE}.svc.cluster.local:3000/health"
  ["notification-service"]="http://notification-service.${NAMESPACE}.svc.cluster.local:3000/health"
  ["driver-service"]="http://driver-service.${NAMESPACE}.svc.cluster.local:3000/health"
  ["admin-service"]="http://admin-service.${NAMESPACE}.svc.cluster.local:3000/health"
)

HEALTH_FAILURES=0
HEALTH_RESULTS=""

# --- Health Check All Deployed Services ---
echo "[hook] post-deploy: Running health checks on all services..."

for SERVICE in "${!SERVICES[@]}"; do
  URL="${SERVICES[$SERVICE]}"
  echo "[hook] post-deploy: Checking $SERVICE at $URL..."

  HTTP_STATUS=$(curl -s -o /dev/null -w "%{http_code}" --connect-timeout 10 --max-time 30 "$URL" 2>/dev/null || echo "000")

  if [ "$HTTP_STATUS" = "200" ]; then
    echo "[hook] post-deploy: $SERVICE - HEALTHY (HTTP $HTTP_STATUS)"
    HEALTH_RESULTS="${HEALTH_RESULTS}  ${SERVICE}: HEALTHY (HTTP ${HTTP_STATUS})\n"
  else
    echo "[hook] post-deploy: $SERVICE - UNHEALTHY (HTTP $HTTP_STATUS)"
    HEALTH_RESULTS="${HEALTH_RESULTS}  ${SERVICE}: UNHEALTHY (HTTP ${HTTP_STATUS})\n"
    HEALTH_FAILURES=$((HEALTH_FAILURES + 1))
  fi
done

# --- Verify Pod Readiness with kubectl ---
echo "[hook] post-deploy: Verifying pod readiness in namespace $NAMESPACE..."

if command -v kubectl &>/dev/null; then
  NOT_READY_PODS=$(kubectl get pods -n "$NAMESPACE" --no-headers 2>/dev/null | grep -v "Running\|Completed" || true)

  if [ -n "$NOT_READY_PODS" ]; then
    echo "[hook] post-deploy: WARNING - Some pods are not ready:"
    echo "$NOT_READY_PODS"
    HEALTH_FAILURES=$((HEALTH_FAILURES + 1))
  else
    echo "[hook] post-deploy: All pods in $NAMESPACE namespace are running."
  fi

  # Check for recent restarts
  RESTART_PODS=$(kubectl get pods -n "$NAMESPACE" --no-headers 2>/dev/null | awk '$4 > 0 {print $1, "restarts:", $4}' || true)

  if [ -n "$RESTART_PODS" ]; then
    echo "[hook] post-deploy: WARNING - Pods with restarts detected:"
    echo "$RESTART_PODS"
  fi

  # Check deployment rollout status
  DEPLOYMENTS=$(kubectl get deployments -n "$NAMESPACE" --no-headers 2>/dev/null | awk '{print $1}' || true)

  for DEPLOY in $DEPLOYMENTS; do
    kubectl rollout status deployment/"$DEPLOY" -n "$NAMESPACE" --timeout=120s 2>/dev/null || {
      echo "[hook] post-deploy: WARNING - Deployment $DEPLOY rollout not complete."
      HEALTH_FAILURES=$((HEALTH_FAILURES + 1))
    }
  done
else
  echo "[hook] post-deploy: WARNING - kubectl not available. Skipping pod readiness check."
fi

# --- Log Deployment Event ---
echo "[hook] post-deploy: Logging deployment event..."

mkdir -p "$(dirname "$LOG_FILE")"

DEPLOY_STATUS="SUCCESS"
if [ "$HEALTH_FAILURES" -gt 0 ]; then
  DEPLOY_STATUS="DEGRADED"
fi

cat >> "$LOG_FILE" <<EOF
---
event: deployment
timestamp: $DEPLOY_TIMESTAMP
commit: $DEPLOY_COMMIT
branch: $DEPLOY_BRANCH
namespace: $NAMESPACE
status: $DEPLOY_STATUS
health_failures: $HEALTH_FAILURES
health_results:
$(echo -e "$HEALTH_RESULTS")
EOF

echo "[hook] post-deploy: Deployment event logged to $LOG_FILE"

if [ "$HEALTH_FAILURES" -gt 0 ]; then
  echo "[hook] post-deploy: WARNING - $HEALTH_FAILURES health check(s) failed. Deployment is DEGRADED."
  echo "[hook] post-deploy: Review logs and consider rollback if issues persist."
else
  echo "[hook] post-deploy: All post-deployment checks passed. Deployment is HEALTHY."
fi
