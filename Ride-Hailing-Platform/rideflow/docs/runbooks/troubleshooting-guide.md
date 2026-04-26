# Troubleshooting Guide

## Document Information

| Field | Value |
|-------|-------|
| Version | 1.0 |
| Last Updated | 2024-12-28 |
| Owner | Platform Engineering Team |
| Review Cycle | Quarterly |
| Priority | MEDIUM |

---

## Table of Contents

1. [Overview](#overview)
2. [Service Not Responding](#service-not-responding)
3. [High Latency Issues](#high-latency-issues)
4. [Database Connection Issues](#database-connection-issues)
5. [Memory/CPU Alerts](#memorycpu-alerts)
6. [Pod Crash Loops](#pod-crash-loops)
7. [Authentication Failures](#authentication-failures)
8. [Related Documentation](#related-documentation)

---

## Overview

This guide provides troubleshooting procedures for common issues encountered in the RideFlow platform. Each section includes symptoms, diagnostic commands, expected outputs, and resolution steps.

### General Troubleshooting Approach

1. **Identify** the symptoms and affected scope
2. **Gather** information using diagnostic commands
3. **Analyze** logs and metrics
4. **Implement** resolution
5. **Verify** the fix
6. **Document** the issue and resolution

### Quick Health Check

```bash
# Overall cluster health
kubectl get nodes
kubectl get pods -n rideflow --field-selector=status.phase!=Running

# Critical services health
for svc in api-gateway auth-service ride-service payment-service; do
  echo "=== $svc ==="
  kubectl get pods -n rideflow -l app=$svc
  kubectl exec -n rideflow deploy/$svc -- curl -s localhost:8080/health 2>/dev/null || echo "Failed"
done
```

---

## Service Not Responding

### Symptoms
- HTTP 502/503/504 errors from API Gateway
- Service health checks failing
- Clients receiving timeout errors
- Monitoring alerts for service availability

### Diagnostic Steps

**Step 1: Check Pod Status**
```bash
# List pods for the affected service
kubectl get pods -n rideflow -l app=<service-name> -o wide

# Expected output for healthy service:
# NAME                          READY   STATUS    RESTARTS   AGE
# api-gateway-7d8f9b6c5-abc12   1/1     Running   0          2d

# Check for any non-Running pods
kubectl get pods -n rideflow --field-selector=status.phase!=Running
```

**Step 2: Check Pod Events**
```bash
kubectl describe pod <pod-name> -n rideflow | tail -30

# Look for events like:
# - FailedScheduling
# - FailedMount
# - Unhealthy (liveness/readiness probe failures)
```

**Step 3: Check Service Endpoints**
```bash
kubectl get endpoints <service-name> -n rideflow

# Expected: List of IP addresses for healthy pods
# If empty, no healthy pods are available
```

**Step 4: Check Recent Logs**
```bash
kubectl logs -n rideflow -l app=<service-name> --tail=100 | grep -i error
```

### Resolution

**Issue: Pod is in CrashLoopBackOff**
```bash
# Check previous container logs
kubectl logs -n rideflow <pod-name> --previous

# Common causes:
# - Application error on startup
# - Missing configuration/secrets
# - Database connection failure
```

**Issue: Pod is Pending**
```bash
kubectl describe pod <pod-name> -n rideflow | grep -A 10 Events

# Common causes and resolutions:
# - Insufficient resources: Scale up nodes or reduce resource requests
# - Node selector mismatch: Check nodeSelector configuration
# - PVC not bound: Check PersistentVolumeClaim status
```

**Issue: Pod is Running but Not Ready**
```bash
# Check readiness probe
kubectl describe pod <pod-name> -n rideflow | grep -A 5 "Readiness"

# Test health endpoint manually
kubectl exec -n rideflow <pod-name> -- curl -s localhost:8080/health
```

**Issue: Service has no endpoints**
```bash
# Check pod labels match service selector
kubectl get pods -n rideflow -l app=<service-name> --show-labels
kubectl get svc <service-name> -n rideflow -o yaml | grep selector -A 5
```

### Quick Fix Commands

```bash
# Restart all pods for a service
kubectl rollout restart deployment <service-name> -n rideflow

# Force delete stuck pod
kubectl delete pod <pod-name> -n rideflow --force --grace-period=0

# Scale service up/down to force recreation
kubectl scale deployment <service-name> -n rideflow --replicas=0
kubectl scale deployment <service-name> -n rideflow --replicas=3
```

---

## High Latency Issues

### Symptoms
- Slow API response times (P95 > 500ms)
- User complaints about app performance
- Monitoring alerts for latency thresholds
- Timeout errors increasing

### Diagnostic Steps

**Step 1: Identify Latency Source**
```bash
# Check service response times
kubectl exec -n rideflow deploy/api-gateway -- \
  curl -s localhost:8080/metrics | grep -E "http_request_duration"

# Check which services are slow
for svc in api-gateway auth-service ride-service payment-service matching-service; do
  echo "=== $svc ==="
  kubectl exec -n rideflow deploy/$svc -- \
    curl -s localhost:8080/health/dependencies 2>/dev/null | head -20
done
```

**Step 2: Check Database Performance**
```bash
# PostgreSQL - Check slow queries
kubectl exec -n rideflow deploy/postgres-proxy -- \
  psql -c "SELECT pid, now() - query_start AS duration, query
           FROM pg_stat_activity
           WHERE state != 'idle'
           ORDER BY duration DESC LIMIT 10;"

# Check connection pool
kubectl exec -n rideflow deploy/api-gateway -- \
  curl -s localhost:8080/metrics | grep -E "db_pool"
```

**Expected Output**: Queries should complete in < 100ms.

**Step 3: Check Redis Latency**
```bash
kubectl exec -n rideflow deploy/redis-cluster-0 -- \
  redis-cli --latency -c

# Expected: Average latency should be < 1ms
# Alert if > 10ms
```

**Step 4: Check Pod Resource Usage**
```bash
kubectl top pods -n rideflow --sort-by=cpu | head -20

# Look for pods near their resource limits
kubectl get pods -n rideflow -o jsonpath='{range .items[*]}{.metadata.name} CPU:{.spec.containers[0].resources.limits.cpu} MEM:{.spec.containers[0].resources.limits.memory}{"\n"}{end}'
```

### Resolution

**Issue: Database Slow Queries**
```bash
# Identify problematic queries
kubectl exec -n rideflow deploy/postgres-proxy -- \
  psql -c "SELECT query, calls, mean_time, total_time
           FROM pg_stat_statements
           ORDER BY mean_time DESC LIMIT 10;"

# Resolution options:
# 1. Add missing indexes
# 2. Optimize query
# 3. Increase database tier
# 4. Add read replicas
```

**Issue: High CPU on Pods**
```bash
# Scale horizontally
kubectl scale deployment <service-name> -n rideflow --replicas=10

# Or increase resource limits
kubectl patch deployment <service-name> -n rideflow \
  --patch '{"spec":{"template":{"spec":{"containers":[{"name":"<container-name>","resources":{"limits":{"cpu":"2000m"}}}]}}}}'
```

**Issue: Network Latency**
```bash
# Test internal network latency
kubectl run nettest --rm -it --image=busybox --restart=Never -- \
  sh -c "time wget -q -O /dev/null http://<service-name>.rideflow.svc.cluster.local:8080/health"

# Expected: < 5ms internal network latency
```

**Issue: External API Latency**
```bash
# Check external dependency response times
kubectl exec -n rideflow deploy/payment-service -- \
  curl -w "@/tmp/curl-format.txt" -s -o /dev/null https://api.stripe.com/health

# If external API is slow, enable circuit breaker
```

---

## Database Connection Issues

### Symptoms
- "Connection refused" errors in logs
- "Too many connections" errors
- Slow queries or timeouts
- Services failing health checks for database

### Diagnostic Steps

**Step 1: Check Database Status**
```bash
# Azure PostgreSQL status
az postgres flexible-server show \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod \
  --query "{state:state, fullyQualifiedDomainName:fullyQualifiedDomainName}"
```

**Expected Output**: `"state": "Ready"`

**Step 2: Check Connection Count**
```bash
# Current connections
az postgres flexible-server show \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod \
  --query "sku.tier"

# Query active connections
kubectl exec -n rideflow deploy/postgres-proxy -- \
  psql -c "SELECT count(*) as total_connections,
           count(*) FILTER (WHERE state = 'active') as active,
           count(*) FILTER (WHERE state = 'idle') as idle
           FROM pg_stat_activity;"
```

**Step 3: Check Application Connection Pool**
```bash
kubectl exec -n rideflow deploy/api-gateway -- \
  curl -s localhost:8080/metrics | grep -E "db_pool_(size|waiting|available)"
```

**Step 4: Test Database Connectivity**
```bash
# From application pod
kubectl exec -n rideflow deploy/api-gateway -- \
  curl -s localhost:8080/health/db

# Direct connection test
kubectl run dbtest --rm -it --image=postgres:15 --restart=Never -n rideflow -- \
  psql "host=rideflow-db-prod.postgres.database.azure.com \
        user=rideflow_admin \
        dbname=rideflow_core \
        sslmode=require" \
  -c "SELECT 1;"
```

### Resolution

**Issue: Too Many Connections**
```bash
# Kill idle connections
kubectl exec -n rideflow deploy/postgres-proxy -- \
  psql -c "SELECT pg_terminate_backend(pid)
           FROM pg_stat_activity
           WHERE state = 'idle'
           AND query_start < now() - interval '30 minutes';"

# Increase max_connections (requires restart)
az postgres flexible-server parameter set \
  --resource-group rideflow-prod-rg \
  --server-name rideflow-db-prod \
  --name max_connections \
  --value 500
```

**Issue: Connection Refused**
```bash
# Check firewall rules
az postgres flexible-server firewall-rule list \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod

# Add firewall rule if needed
az postgres flexible-server firewall-rule create \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod \
  --rule-name AllowKubernetes \
  --start-ip-address <pod-ip-range-start> \
  --end-ip-address <pod-ip-range-end>
```

**Issue: Long-Running Queries Blocking**
```bash
# Identify blocking queries
kubectl exec -n rideflow deploy/postgres-proxy -- \
  psql -c "SELECT blocked.pid AS blocked_pid,
           blocked.query AS blocked_query,
           blocking.pid AS blocking_pid,
           blocking.query AS blocking_query
           FROM pg_stat_activity blocked
           JOIN pg_stat_activity blocking ON blocking.pid = ANY(pg_blocking_pids(blocked.pid));"

# Terminate blocking query
kubectl exec -n rideflow deploy/postgres-proxy -- \
  psql -c "SELECT pg_terminate_backend(<blocking_pid>);"
```

---

## Memory/CPU Alerts

### Symptoms
- Pod OOMKilled events
- High CPU utilization alerts
- Service degradation during peak hours
- Node pressure conditions

### Diagnostic Steps

**Step 1: Check Node Resources**
```bash
kubectl top nodes

# Expected output shows usage < 80% for healthy cluster:
# NAME                       CPU(cores)   CPU%   MEMORY(bytes)   MEMORY%
# aks-default-12345678-vmss0 1200m        30%    8Gi             50%
```

**Step 2: Check Pod Resource Usage**
```bash
kubectl top pods -n rideflow --sort-by=memory | head -20

# Compare with limits
kubectl get pods -n rideflow -o custom-columns=\
"NAME:.metadata.name,\
CPU_REQ:.spec.containers[0].resources.requests.cpu,\
CPU_LIM:.spec.containers[0].resources.limits.cpu,\
MEM_REQ:.spec.containers[0].resources.requests.memory,\
MEM_LIM:.spec.containers[0].resources.limits.memory"
```

**Step 3: Check for OOMKilled Pods**
```bash
kubectl get pods -n rideflow -o json | \
  jq '.items[] | select(.status.containerStatuses[]?.lastState.terminated.reason == "OOMKilled") | .metadata.name'
```

**Step 4: Check Node Conditions**
```bash
kubectl describe nodes | grep -E "(MemoryPressure|DiskPressure|PIDPressure)"

# Expected: All should be "False"
```

### Resolution

**Issue: Pod OOMKilled**
```bash
# Increase memory limits
kubectl patch deployment <service-name> -n rideflow \
  --patch '{"spec":{"template":{"spec":{"containers":[{"name":"<container>","resources":{"limits":{"memory":"2Gi"},"requests":{"memory":"1Gi"}}}]}}}}'

# Or scale horizontally
kubectl scale deployment <service-name> -n rideflow --replicas=10
```

**Issue: High CPU Utilization**
```bash
# Scale horizontally (preferred)
kubectl scale deployment <service-name> -n rideflow --replicas=10

# Or increase CPU limits
kubectl patch deployment <service-name> -n rideflow \
  --patch '{"spec":{"template":{"spec":{"containers":[{"name":"<container>","resources":{"limits":{"cpu":"2000m"}}}]}}}}'
```

**Issue: Node Pressure**
```bash
# Add more nodes
az aks scale \
  --resource-group rideflow-prod-rg \
  --name rideflow-prod-aks \
  --node-count 10 \
  --nodepool-name default

# Or use cluster autoscaler
kubectl patch configmap cluster-autoscaler-status -n kube-system \
  --patch '{"data":{"status":"pending"}}'
```

**Issue: Memory Leak Investigation**
```bash
# Check container memory over time
kubectl exec -n rideflow deploy/<service-name> -- \
  cat /sys/fs/cgroup/memory/memory.usage_in_bytes

# Generate heap dump (Node.js)
kubectl exec -n rideflow <pod-name> -- \
  kill -USR1 1

# Restart pod to clear memory
kubectl delete pod <pod-name> -n rideflow
```

---

## Pod Crash Loops

### Symptoms
- Pod status shows CrashLoopBackOff
- Multiple restarts in pod description
- Service intermittently unavailable
- Error events in pod events

### Diagnostic Steps

**Step 1: Check Pod Status**
```bash
kubectl get pods -n rideflow | grep CrashLoopBackOff

# Get restart count
kubectl get pods -n rideflow -o custom-columns=\
"NAME:.metadata.name,RESTARTS:.status.containerStatuses[0].restartCount,STATUS:.status.phase"
```

**Step 2: Check Current Logs**
```bash
kubectl logs -n rideflow <pod-name> --tail=100
```

**Step 3: Check Previous Container Logs**
```bash
kubectl logs -n rideflow <pod-name> --previous --tail=100
```

**Step 4: Check Pod Events**
```bash
kubectl describe pod <pod-name> -n rideflow | grep -A 20 Events
```

### Common Causes and Resolutions

**Issue: Application Error on Startup**
```bash
# Check logs for specific error
kubectl logs -n rideflow <pod-name> --previous | grep -i error

# Common issues:
# - Missing environment variable
# - Invalid configuration
# - Database migration failure

# Resolution: Fix configuration and redeploy
kubectl set env deployment/<service-name> -n rideflow KEY=value
```

**Issue: Missing Secrets/ConfigMaps**
```bash
# Check if secrets exist
kubectl get secrets -n rideflow | grep <expected-secret>

# Check if ConfigMaps exist
kubectl get configmaps -n rideflow | grep <expected-configmap>

# Create missing secret
kubectl create secret generic <secret-name> -n rideflow \
  --from-literal=key=value
```

**Issue: Liveness Probe Failure**
```bash
# Check probe configuration
kubectl get deployment <service-name> -n rideflow -o yaml | grep -A 10 livenessProbe

# Test health endpoint manually
kubectl exec -n rideflow <pod-name> -- curl -s localhost:8080/health

# Increase probe timeouts if needed
kubectl patch deployment <service-name> -n rideflow \
  --patch '{"spec":{"template":{"spec":{"containers":[{"name":"<container>","livenessProbe":{"initialDelaySeconds":60,"periodSeconds":30}}]}}}}'
```

**Issue: Resource Exhaustion**
```bash
# Check if pod was OOMKilled
kubectl describe pod <pod-name> -n rideflow | grep -i oom

# Increase resources
kubectl patch deployment <service-name> -n rideflow \
  --patch '{"spec":{"template":{"spec":{"containers":[{"name":"<container>","resources":{"limits":{"memory":"2Gi"}}}]}}}}'
```

**Issue: Dependency Not Available**
```bash
# Check if dependencies are healthy
kubectl exec -n rideflow <pod-name> -- curl -s localhost:8080/health/dependencies

# Check init containers
kubectl describe pod <pod-name> -n rideflow | grep -A 10 "Init Containers"
```

### Quick Fix Commands

```bash
# Force pod restart
kubectl delete pod <pod-name> -n rideflow

# Rollback to previous deployment
kubectl rollout undo deployment <service-name> -n rideflow

# Rollback to specific revision
kubectl rollout history deployment <service-name> -n rideflow
kubectl rollout undo deployment <service-name> -n rideflow --to-revision=<revision>
```

---

## Authentication Failures

### Symptoms
- Users unable to log in
- 401 Unauthorized errors
- Token validation failures
- Session expiration issues

### Diagnostic Steps

**Step 1: Check Auth Service Health**
```bash
kubectl get pods -n rideflow -l app=auth-service
kubectl exec -n rideflow deploy/auth-service -- curl -s localhost:8080/health
```

**Step 2: Check Auth Service Logs**
```bash
kubectl logs -n rideflow -l app=auth-service --tail=200 | grep -i -E "(error|fail|invalid)"
```

**Step 3: Verify JWT Configuration**
```bash
# Check JWT secret is present
kubectl get secret jwt-secret -n rideflow

# Verify secret has expected keys
kubectl get secret jwt-secret -n rideflow -o jsonpath='{.data}' | jq 'keys'
```

**Step 4: Check Redis Session Store**
```bash
kubectl exec -n rideflow deploy/redis-cluster-0 -- redis-cli ping
# Expected: PONG

# Check session keys
kubectl exec -n rideflow deploy/redis-cluster-0 -- redis-cli keys "session:*" | head -10
```

### Resolution

**Issue: JWT Token Invalid**
```bash
# Verify JWT_SECRET is consistent across services
kubectl get secret jwt-secret -n rideflow -o jsonpath='{.data.JWT_SECRET}' | base64 -d

# Ensure all services use the same secret
for deploy in api-gateway auth-service ride-service payment-service; do
  kubectl get deployment $deploy -n rideflow -o yaml | grep -A 2 "JWT_SECRET"
done
```

**Issue: Token Expired**
```bash
# Check token expiration settings
kubectl exec -n rideflow deploy/auth-service -- \
  env | grep -E "(JWT_EXPIRY|TOKEN_TTL)"

# Increase token TTL if needed (via ConfigMap)
kubectl patch configmap auth-config -n rideflow \
  --patch '{"data":{"JWT_EXPIRY":"3600"}}'

# Restart auth service
kubectl rollout restart deployment auth-service -n rideflow
```

**Issue: Redis Session Store Unavailable**
```bash
# Check Redis connection
kubectl exec -n rideflow deploy/auth-service -- \
  curl -s localhost:8080/health/redis

# Restart Redis if needed
kubectl rollout restart statefulset redis-cluster -n rideflow
```

**Issue: OAuth Provider Issues**
```bash
# Check OAuth configuration
kubectl get secret oauth-credentials -n rideflow

# Verify OAuth provider is accessible
kubectl exec -n rideflow deploy/auth-service -- \
  curl -s https://oauth.provider.com/.well-known/openid-configuration

# Check callback URL configuration
kubectl get configmap auth-config -n rideflow -o yaml | grep -E "(CALLBACK|REDIRECT)"
```

**Issue: Rate Limiting**
```bash
# Check if user is rate limited
kubectl exec -n rideflow deploy/redis-cluster-0 -- \
  redis-cli get "ratelimit:auth:<user-id>"

# Clear rate limit
kubectl exec -n rideflow deploy/redis-cluster-0 -- \
  redis-cli del "ratelimit:auth:<user-id>"
```

---

## Common Error Codes Reference

| Code | Service | Meaning | Resolution |
|------|---------|---------|------------|
| AUTH001 | Auth | Invalid credentials | Verify username/password |
| AUTH002 | Auth | Token expired | Request new token |
| AUTH003 | Auth | Invalid OTP | Request new OTP |
| RIDE001 | Ride | No drivers available | Wait or expand search radius |
| RIDE002 | Ride | Ride already cancelled | Refresh ride status |
| RIDE003 | Ride | Invalid ride state | Check ride lifecycle |
| PAY001 | Payment | Card declined | Try different payment method |
| PAY002 | Payment | Insufficient funds | Top up wallet |
| PAY003 | Payment | Payment timeout | Retry payment |
| MATCH001 | Matching | Matching timeout | Retry ride request |
| DB001 | Database | Connection refused | Check database status |
| DB002 | Database | Query timeout | Optimize query or scale DB |
| CACHE001 | Redis | Cache miss | Normal operation |
| CACHE002 | Redis | Connection failed | Check Redis cluster |

---

## Useful Commands Quick Reference

```bash
# Get all unhealthy pods
kubectl get pods -n rideflow --field-selector=status.phase!=Running

# Get recent events
kubectl get events -n rideflow --sort-by=.lastTimestamp | head -30

# Watch logs across all pods
kubectl logs -n rideflow -l app=<service> -f --tail=100

# Execute command in pod
kubectl exec -n rideflow deploy/<service> -- <command>

# Port forward for debugging
kubectl port-forward -n rideflow svc/<service> 8080:8080

# Get pod resource usage
kubectl top pods -n rideflow --sort-by=memory

# Describe problematic pod
kubectl describe pod <pod-name> -n rideflow

# Rollback deployment
kubectl rollout undo deployment <service-name> -n rideflow
```

---

## Related Documentation

- [Incident Response Runbook](./incident-response.md)
- [Scaling Runbook](./scaling-runbook.md)
- [Database Operations](./database-backup-restore.md)
- [Development Troubleshooting](../guides/TROUBLESHOOTING.md)

---

## Document Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2024-12-28 | Platform Team | Initial version |
