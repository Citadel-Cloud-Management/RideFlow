# Service Restart Procedures

## Table of Contents
- [Overview](#overview)
- [Kubernetes Restart Procedures](#kubernetes-restart-procedures)
- [Docker Compose Restart Procedures](#docker-compose-restart-procedures)
- [Service-Specific Procedures](#service-specific-procedures)
- [Graceful Shutdown Verification](#graceful-shutdown-verification)
- [Troubleshooting](#troubleshooting)

## Overview

This runbook provides procedures for safely restarting RideFlow services in various environments. Always ensure graceful shutdown to prevent data loss and maintain service reliability.

### When to Restart Services

**Valid Reasons:**
- Deploying new configuration
- Applying security patches
- Recovering from memory leaks
- Clearing stuck connections
- Applying resource limit changes
- Investigating intermittent issues

**Warning Signs You May Need Restart:**
- High memory usage (>80% of limit)
- Connection pool exhaustion
- Slow response times
- Stuck background jobs
- Redis connection issues
- Database deadlocks

### Pre-Restart Checklist

- [ ] Verify you're in the correct environment
- [ ] Check current service health
- [ ] Review recent changes (git log, deployment history)
- [ ] Backup critical data if needed
- [ ] Notify team members
- [ ] Check dependent services
- [ ] Have rollback plan ready

## Kubernetes Restart Procedures

### Individual Service Restart

#### Standard Restart (Recommended)
```bash
# This creates a rolling restart with zero downtime
kubectl rollout restart deployment/api-gateway -n rideflow-production

# Monitor the rollout
kubectl rollout status deployment/api-gateway -n rideflow-production

# Verify new pods are running
kubectl get pods -l app=api-gateway -n rideflow-production
```

#### Force Delete and Recreate
```bash
# List current pods
kubectl get pods -l app=api-gateway -n rideflow-production

# Delete specific pod (will auto-recreate)
kubectl delete pod api-gateway-7d4f5c6b8-abcde -n rideflow-production

# Force delete if pod is stuck
kubectl delete pod api-gateway-7d4f5c6b8-abcde -n rideflow-production --force --grace-period=0
```

#### Restart with Verification
```bash
#!/bin/bash
# restart-service-safe.sh

SERVICE_NAME=$1
NAMESPACE=${2:-rideflow-production}

echo "Restarting $SERVICE_NAME in namespace $NAMESPACE..."

# Check current status
echo "Current status:"
kubectl get deployment/$SERVICE_NAME -n $NAMESPACE

# Get initial pod names
INITIAL_PODS=$(kubectl get pods -l app=$SERVICE_NAME -n $NAMESPACE -o name)
echo "Initial pods: $INITIAL_PODS"

# Perform restart
kubectl rollout restart deployment/$SERVICE_NAME -n $NAMESPACE

# Wait for rollout to complete
echo "Waiting for rollout to complete..."
kubectl rollout status deployment/$SERVICE_NAME -n $NAMESPACE --timeout=5m

# Verify new pods are running
echo "New pod status:"
kubectl get pods -l app=$SERVICE_NAME -n $NAMESPACE

# Check for errors in new pods
echo "Checking logs for errors..."
kubectl logs -l app=$SERVICE_NAME -n $NAMESPACE --tail=50 | grep -i "error\|exception" || echo "No errors found"

# Test health endpoint
echo "Testing health endpoint..."
POD_NAME=$(kubectl get pods -l app=$SERVICE_NAME -n $NAMESPACE -o jsonpath='{.items[0].metadata.name}')
kubectl exec $POD_NAME -n $NAMESPACE -- wget -qO- localhost:3000/health || echo "Health check failed!"

echo "Restart complete!"
```

### Restart All Services

#### Rolling Restart (Safest)
```bash
#!/bin/bash
# restart-all-services.sh

NAMESPACE=rideflow-production
SERVICES=(
  api-gateway
  auth-service
  user-service
  driver-service
  ride-service
  payment-service
  matching-service
  notification-service
  pricing-service
  loyalty-service
  safety-service
  subscription-service
  negotiation-service
  admin-service
  ai-service
)

for service in "${SERVICES[@]}"; do
  echo "======================================"
  echo "Restarting $service..."
  echo "======================================"

  kubectl rollout restart deployment/$service -n $NAMESPACE

  # Wait for rollout to complete before moving to next
  kubectl rollout status deployment/$service -n $NAMESPACE --timeout=3m

  if [ $? -eq 0 ]; then
    echo "✓ $service restarted successfully"
  else
    echo "✗ $service restart failed!"
    echo "Stopping restart process. Please investigate."
    exit 1
  fi

  # Wait 10 seconds between services
  echo "Waiting 10 seconds before next service..."
  sleep 10
done

echo "======================================"
echo "All services restarted successfully!"
echo "======================================"

# Final verification
kubectl get pods -n $NAMESPACE
```

#### Restart by Order of Dependency
```bash
#!/bin/bash
# restart-by-dependency.sh

NAMESPACE=rideflow-production

# Phase 1: Infrastructure services
echo "Phase 1: Restarting infrastructure services..."
kubectl rollout restart deployment/api-gateway -n $NAMESPACE
kubectl rollout status deployment/api-gateway -n $NAMESPACE --timeout=3m

# Phase 2: Core services
echo "Phase 2: Restarting core services..."
for service in auth-service user-service driver-service; do
  kubectl rollout restart deployment/$service -n $NAMESPACE
  kubectl rollout status deployment/$service -n $NAMESPACE --timeout=3m
  sleep 5
done

# Phase 3: Business logic services
echo "Phase 3: Restarting business logic services..."
for service in ride-service payment-service matching-service pricing-service; do
  kubectl rollout restart deployment/$service -n $NAMESPACE
  kubectl rollout status deployment/$service -n $NAMESPACE --timeout=3m
  sleep 5
done

# Phase 4: Supporting services
echo "Phase 4: Restarting supporting services..."
for service in notification-service loyalty-service safety-service subscription-service; do
  kubectl rollout restart deployment/$service -n $NAMESPACE
  kubectl rollout status deployment/$service -n $NAMESPACE --timeout=3m
  sleep 5
done

# Phase 5: Additional services
echo "Phase 5: Restarting additional services..."
for service in negotiation-service admin-service ai-service; do
  kubectl rollout restart deployment/$service -n $NAMESPACE
  kubectl rollout status deployment/$service -n $NAMESPACE --timeout=3m
  sleep 5
done

echo "All services restarted in dependency order!"
```

### Scale Operations

#### Scale Up
```bash
# Scale specific service
kubectl scale deployment/api-gateway --replicas=5 -n rideflow-production

# Scale multiple services
for service in api-gateway auth-service user-service; do
  kubectl scale deployment/$service --replicas=3 -n rideflow-production
done

# Verify scaling
kubectl get deployments -n rideflow-production
```

#### Scale Down
```bash
# Scale down for maintenance
kubectl scale deployment/ride-service --replicas=0 -n rideflow-production

# Wait for pods to terminate
kubectl wait --for=delete pod -l app=ride-service -n rideflow-production --timeout=60s

# Verify no pods running
kubectl get pods -l app=ride-service -n rideflow-production
```

#### Auto-Scaling Check
```bash
# Check HPA (Horizontal Pod Autoscaler) status
kubectl get hpa -n rideflow-production

# Describe specific HPA
kubectl describe hpa api-gateway-hpa -n rideflow-production

# Temporarily disable HPA (for manual scaling)
kubectl delete hpa api-gateway-hpa -n rideflow-production

# Re-enable HPA
kubectl apply -f infrastructure/kubernetes/base/hpa.yaml -n rideflow-production
```

### Restart Infrastructure Components

#### PostgreSQL Restart
```bash
# Check StatefulSet
kubectl get statefulset postgres -n rideflow-production

# Restart PostgreSQL (careful - will cause brief downtime)
kubectl rollout restart statefulset/postgres -n rideflow-production

# Or delete pod to restart
kubectl delete pod postgres-0 -n rideflow-production

# Wait for pod to be ready
kubectl wait --for=condition=ready pod/postgres-0 -n rideflow-production --timeout=300s

# Verify database is accessible
kubectl exec -it postgres-0 -n rideflow-production -- psql -U postgres -c "SELECT 1;"
```

#### Redis Restart
```bash
# Check Redis pod
kubectl get pods -l app=redis -n rideflow-production

# Restart Redis
kubectl delete pod redis-0 -n rideflow-production

# Wait for restart
kubectl wait --for=condition=ready pod/redis-0 -n rideflow-production --timeout=120s

# Test Redis connection
kubectl exec -it redis-0 -n rideflow-production -- redis-cli PING
```

#### MongoDB Restart
```bash
# Restart MongoDB
kubectl delete pod mongodb-0 -n rideflow-production

# Wait and verify
kubectl wait --for=condition=ready pod/mongodb-0 -n rideflow-production --timeout=300s
kubectl exec -it mongodb-0 -n rideflow-production -- mongosh --eval "db.adminCommand('ping')"
```

#### Kafka Restart
```bash
# Check Kafka and Zookeeper
kubectl get pods -l app=kafka -n rideflow-production
kubectl get pods -l app=zookeeper -n rideflow-production

# Restart Kafka (restart Zookeeper first if needed)
kubectl delete pod zookeeper-0 -n rideflow-production
kubectl wait --for=condition=ready pod/zookeeper-0 -n rideflow-production --timeout=180s

kubectl delete pod kafka-0 -n rideflow-production
kubectl wait --for=condition=ready pod/kafka-0 -n rideflow-production --timeout=180s

# Verify Kafka is working
kubectl exec -it kafka-0 -n rideflow-production -- kafka-topics --list --bootstrap-server localhost:9092
```

## Docker Compose Restart Procedures

### Individual Service Restart

```bash
# Restart single service
docker-compose restart api-gateway

# Restart with rebuild
docker-compose up -d --build api-gateway

# Restart and view logs
docker-compose restart api-gateway && docker-compose logs -f api-gateway

# Stop, remove, and recreate
docker-compose stop api-gateway
docker-compose rm -f api-gateway
docker-compose up -d api-gateway
```

### All Services Restart

```bash
# Restart all services
docker-compose restart

# Restart with fresh containers
docker-compose down
docker-compose up -d

# Complete cleanup and restart
docker-compose down -v  # Warning: removes volumes!
docker-compose up -d --build

# Restart in specific order
docker-compose restart postgres redis mongodb
sleep 5
docker-compose restart kafka
sleep 5
docker-compose restart api-gateway auth-service user-service
sleep 3
docker-compose restart ride-service payment-service matching-service
```

### Infrastructure Services Restart

```bash
# Restart database
docker-compose restart postgres

# Verify database is healthy
docker-compose exec postgres pg_isready -U postgres

# Restart Redis
docker-compose restart redis
docker-compose exec redis redis-cli PING

# Restart MongoDB
docker-compose restart mongodb
docker-compose exec mongodb mongosh --eval "db.adminCommand('ping')"

# Restart Kafka ecosystem
docker-compose restart zookeeper
sleep 10  # Wait for Zookeeper to be ready
docker-compose restart kafka
sleep 15  # Wait for Kafka to be ready
```

### Service Status Check

```bash
# Check all services
docker-compose ps

# Check specific service logs
docker-compose logs api-gateway --tail=100

# Follow logs for multiple services
docker-compose logs -f api-gateway auth-service ride-service

# Check service health
docker-compose exec api-gateway wget -qO- localhost:3000/health

# Check resource usage
docker stats --no-stream
```

## Service-Specific Procedures

### API Gateway Restart

**Impact:** Brief interruption to all API requests during rolling restart

```bash
# Kubernetes
kubectl rollout restart deployment/api-gateway -n rideflow-production
kubectl rollout status deployment/api-gateway -n rideflow-production

# Verify all routes are working
curl https://api.rideflow.com/health
curl https://api.rideflow.com/api/auth/health
curl https://api.rideflow.com/api/users/health

# Docker Compose
docker-compose restart api-gateway
docker-compose logs api-gateway --tail=50
```

### Auth Service Restart

**Impact:** Temporary inability to login/register during restart

```bash
# Kubernetes - use rolling restart for zero downtime
kubectl rollout restart deployment/auth-service -n rideflow-production
kubectl rollout status deployment/auth-service -n rideflow-production

# Test authentication
curl -X POST https://api.rideflow.com/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"test123"}'

# Docker Compose
docker-compose restart auth-service
```

### Ride Service Restart

**Impact:** Active rides continue, new ride requests may be delayed

```bash
# Kubernetes
kubectl rollout restart deployment/ride-service -n rideflow-production

# Check for any stuck rides before restart
kubectl exec -it $(kubectl get pod -l app=ride-service -n rideflow-production -o jsonpath='{.items[0].metadata.name}') \
  -n rideflow-production -- wget -qO- localhost:3010/admin/active-rides

# After restart, verify ride matching is working
kubectl logs -l app=ride-service -n rideflow-production --tail=100 | grep "Ride matched"

# Docker Compose
docker-compose restart ride-service
docker-compose logs ride-service --tail=100
```

### Payment Service Restart

**Critical:** Restart during low transaction periods (avoid peak hours)

```bash
# Check pending transactions before restart
kubectl exec -it $(kubectl get pod -l app=payment-service -n rideflow-production -o jsonpath='{.items[0].metadata.name}') \
  -n rideflow-production -- wget -qO- localhost:3006/admin/pending-payments

# Restart with extra caution
kubectl rollout restart deployment/payment-service -n rideflow-production
kubectl rollout status deployment/payment-service -n rideflow-production

# Verify payment processing
curl https://api.rideflow.com/api/payments/health

# Check for any failed transactions after restart
kubectl logs -l app=payment-service -n rideflow-production --tail=200 | grep -i "error\|failed"
```

### Database Service Restart

**Critical:** High impact - coordinate with team

```bash
# Check for active connections
kubectl exec -it postgres-0 -n rideflow-production -- \
  psql -U postgres -d rideflow -c "SELECT count(*) FROM pg_stat_activity WHERE state = 'active';"

# Notify team before restart
# Post in Slack: "Restarting PostgreSQL in 5 minutes. Expect brief disruption."

# Wait 5 minutes for graceful connection cleanup

# Perform restart
kubectl delete pod postgres-0 -n rideflow-production

# Monitor restart
kubectl get pod postgres-0 -n rideflow-production -w

# Wait for pod to be ready
kubectl wait --for=condition=ready pod/postgres-0 -n rideflow-production --timeout=300s

# Verify database health
kubectl exec -it postgres-0 -n rideflow-production -- \
  psql -U postgres -d rideflow -c "SELECT version();"

# Check replication status (if applicable)
kubectl exec -it postgres-0 -n rideflow-production -- \
  psql -U postgres -c "SELECT * FROM pg_stat_replication;"

# Verify all services can connect
for service in api-gateway auth-service user-service driver-service ride-service; do
  echo "Testing $service database connection..."
  kubectl logs -l app=$service -n rideflow-production --tail=10 | grep -i "database\|connected" || echo "Check $service logs"
done
```

## Graceful Shutdown Verification

### Check Pod Termination

```bash
# Watch pod termination in real-time
kubectl get pods -l app=api-gateway -n rideflow-production -w

# Check pod termination logs
kubectl describe pod <pod-name> -n rideflow-production | grep -A 10 "Events:"

# Verify graceful shutdown in logs
kubectl logs <pod-name> -n rideflow-production --tail=50 | grep -i "shutdown\|stopping\|graceful"
```

### Verify Active Connections Closed

```bash
# Check database connections before/after restart
kubectl exec -it postgres-0 -n rideflow-production -- \
  psql -U postgres -d rideflow -c "
    SELECT
      usename,
      application_name,
      client_addr,
      state,
      query_start
    FROM pg_stat_activity
    WHERE datname = 'rideflow'
    ORDER BY query_start DESC;
  "

# Check Redis connections
kubectl exec -it redis-0 -n rideflow-production -- \
  redis-cli CLIENT LIST

# Check for TIME_WAIT connections (should decrease after restart)
kubectl exec -it <pod-name> -n rideflow-production -- netstat -an | grep TIME_WAIT | wc -l
```

### Verify No Data Loss

```bash
# Check message queue depths
kubectl exec -it kafka-0 -n rideflow-production -- \
  kafka-consumer-groups --bootstrap-server localhost:9092 --describe --all-groups

# Verify no pending jobs lost
kubectl exec -it redis-0 -n rideflow-production -- \
  redis-cli LLEN job-queue

# Check for any errors during shutdown
kubectl logs <old-pod-name> -n rideflow-production | grep -i "error\|failed\|lost"
```

### Health Check After Restart

```bash
#!/bin/bash
# verify-service-health.sh

SERVICE=$1
NAMESPACE=${2:-rideflow-production}

echo "Verifying health of $SERVICE..."

# 1. Check pod status
echo "1. Pod Status:"
kubectl get pods -l app=$SERVICE -n $NAMESPACE

# 2. Check readiness probe
echo "2. Readiness Check:"
kubectl get pods -l app=$SERVICE -n $NAMESPACE -o jsonpath='{range .items[*]}{.metadata.name}{"\t"}{.status.conditions[?(@.type=="Ready")].status}{"\n"}{end}'

# 3. Check service endpoints
echo "3. Service Endpoints:"
kubectl get endpoints $SERVICE -n $NAMESPACE

# 4. Test health endpoint
echo "4. Health Endpoint Test:"
POD=$(kubectl get pod -l app=$SERVICE -n $NAMESPACE -o jsonpath='{.items[0].metadata.name}')
kubectl exec $POD -n $NAMESPACE -- wget -qO- localhost:3000/health || echo "Health check failed!"

# 5. Check for errors in logs
echo "5. Recent Logs (checking for errors):"
kubectl logs -l app=$SERVICE -n $NAMESPACE --tail=50 | grep -i "error\|exception" || echo "No errors found"

# 6. Check resource usage
echo "6. Resource Usage:"
kubectl top pod -l app=$SERVICE -n $NAMESPACE

echo "Health verification complete!"
```

## Troubleshooting

### Pod Won't Restart

**Symptoms:** Pod stuck in Pending, CrashLoopBackOff, or ImagePullBackOff

```bash
# Check pod status and events
kubectl describe pod <pod-name> -n rideflow-production

# Common issues and solutions:

# Issue: ImagePullBackOff
# Check image exists and registry credentials
kubectl get pods <pod-name> -n rideflow-production -o jsonpath='{.spec.containers[*].image}'
kubectl describe pod <pod-name> -n rideflow-production | grep -A 5 "Failed to pull image"

# Solution: Verify image tag and registry credentials
kubectl get secret -n rideflow-production
kubectl describe secret registry-credentials -n rideflow-production

# Issue: CrashLoopBackOff
# Check application logs
kubectl logs <pod-name> -n rideflow-production
kubectl logs <pod-name> -n rideflow-production --previous  # Previous crash logs

# Solution: Fix application error, check environment variables
kubectl get deployment <service-name> -n rideflow-production -o yaml | grep -A 20 "env:"

# Issue: Pending (insufficient resources)
# Check node resources
kubectl top nodes
kubectl describe nodes | grep -A 5 "Allocated resources"

# Solution: Scale down other services or add nodes
kubectl scale deployment/non-critical-service --replicas=0 -n rideflow-production
```

### Service Not Responding After Restart

```bash
# Check pod logs
kubectl logs -l app=<service> -n rideflow-production --tail=200

# Check service and endpoints
kubectl get svc <service> -n rideflow-production
kubectl get endpoints <service> -n rideflow-production

# Test connectivity from another pod
kubectl run -it --rm debug --image=curlimages/curl --restart=Never -n rideflow-production -- \
  curl http://<service>:3000/health

# Check network policies
kubectl get networkpolicies -n rideflow-production
kubectl describe networkpolicy <policy-name> -n rideflow-production

# Verify DNS resolution
kubectl run -it --rm debug --image=busybox --restart=Never -n rideflow-production -- \
  nslookup <service>
```

### Database Connections Not Released

```bash
# Check active connections
kubectl exec -it postgres-0 -n rideflow-production -- \
  psql -U postgres -d rideflow -c "
    SELECT
      pid,
      usename,
      application_name,
      client_addr,
      state,
      state_change,
      query
    FROM pg_stat_activity
    WHERE state = 'idle'
    AND state_change < now() - interval '5 minutes';
  "

# Kill idle connections (if needed)
kubectl exec -it postgres-0 -n rideflow-production -- \
  psql -U postgres -d rideflow -c "
    SELECT pg_terminate_backend(pid)
    FROM pg_stat_activity
    WHERE state = 'idle'
    AND state_change < now() - interval '10 minutes'
    AND pid <> pg_backend_pid();
  "

# Restart application pools
kubectl rollout restart deployment/<service> -n rideflow-production
```

### Stuck in Terminating State

```bash
# Check why pod is stuck
kubectl describe pod <pod-name> -n rideflow-production

# Check for finalizers
kubectl get pod <pod-name> -n rideflow-production -o yaml | grep finalizers -A 5

# Force delete (last resort)
kubectl delete pod <pod-name> -n rideflow-production --force --grace-period=0

# If still stuck, remove finalizers
kubectl patch pod <pod-name> -n rideflow-production -p '{"metadata":{"finalizers":null}}'
```

### Rolling Restart Failed

```bash
# Check rollout status
kubectl rollout status deployment/<service> -n rideflow-production

# Check rollout history
kubectl rollout history deployment/<service> -n rideflow-production

# Pause rollout
kubectl rollout pause deployment/<service> -n rideflow-production

# Fix the issue, then resume
kubectl rollout resume deployment/<service> -n rideflow-production

# Rollback if needed
kubectl rollout undo deployment/<service> -n rideflow-production
```

## Emergency Procedures

### Complete System Restart

**Use only in emergencies - causes full downtime**

```bash
#!/bin/bash
# emergency-full-restart.sh

NAMESPACE=rideflow-production

echo "⚠️  WARNING: This will restart ALL services and cause downtime!"
echo "Press Ctrl+C to cancel, or Enter to continue..."
read

# 1. Scale down all application services
echo "Scaling down application services..."
kubectl scale deployment --all --replicas=0 -n $NAMESPACE

# 2. Wait for pods to terminate
echo "Waiting for pods to terminate..."
sleep 30

# 3. Restart infrastructure
echo "Restarting infrastructure services..."
kubectl delete pod postgres-0 redis-0 mongodb-0 -n $NAMESPACE
kubectl wait --for=condition=ready pod/postgres-0 pod/redis-0 pod/mongodb-0 -n $NAMESPACE --timeout=300s

# 4. Restart Kafka
echo "Restarting Kafka..."
kubectl delete pod zookeeper-0 kafka-0 -n $NAMESPACE
kubectl wait --for=condition=ready pod/zookeeper-0 pod/kafka-0 -n $NAMESPACE --timeout=300s

# 5. Scale up services in order
echo "Scaling up services..."
kubectl scale deployment/api-gateway --replicas=3 -n $NAMESPACE
sleep 10

kubectl scale deployment/auth-service deployment/user-service deployment/driver-service --replicas=2 -n $NAMESPACE
sleep 10

kubectl scale deployment/ride-service deployment/payment-service deployment/matching-service --replicas=2 -n $NAMESPACE
sleep 10

kubectl scale deployment --all --replicas=1 -n $NAMESPACE

# 6. Verify all services
echo "Verifying services..."
kubectl get pods -n $NAMESPACE

echo "Emergency restart complete. Please verify system health!"
```

## Best Practices

1. **Always use rolling restarts** for zero downtime
2. **Monitor during restart** - watch logs and metrics
3. **Restart during low traffic** periods when possible
4. **Test in staging first** before production restarts
5. **Have rollback plan** ready before restarting
6. **Document reason** for restart in changelog
7. **Verify health** after restart before moving on
8. **Restart dependencies in order** (database first, then services)
9. **Use grace periods** to allow connections to close
10. **Check for data loss** after infrastructure restarts

---

**Document Version:** 1.0
**Last Updated:** 2025-12-02
**Next Review:** 2026-03-02
**Owner:** DevOps Team
