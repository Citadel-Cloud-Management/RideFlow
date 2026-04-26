# Scaling Runbook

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
2. [Horizontal Pod Autoscaling Configuration](#horizontal-pod-autoscaling-configuration)
3. [Manual Scaling Procedures](#manual-scaling-procedures)
4. [Database Scaling](#database-scaling)
5. [Redis Scaling](#redis-scaling)
6. [When and How to Scale Each Component](#when-and-how-to-scale-each-component)
7. [Related Documentation](#related-documentation)

---

## Overview

This runbook provides procedures for scaling RideFlow platform components. Proper scaling ensures we meet performance requirements while optimizing costs.

### Scaling Principles

1. **Scale Proactively**: Scale before hitting limits, not after
2. **Monitor Before and After**: Verify scaling achieved desired effect
3. **Consider Cascading Effects**: Scaling one component may require scaling others
4. **Document Changes**: Log all manual scaling actions
5. **Cost Awareness**: Understand cost implications before scaling

### Scaling Decision Matrix

| Indicator | Threshold | Recommended Action |
|-----------|-----------|-------------------|
| CPU Utilization | > 70% sustained (5 min) | Scale up/out |
| Memory Utilization | > 80% | Scale up/out |
| Request Latency | > 2x baseline P95 | Investigate and scale |
| Queue Depth | Growing for > 5 min | Scale consumers |
| Error Rate | > 1% | Investigate, possibly scale |
| Connection Pool | > 80% utilized | Scale or increase pool |

---

## Horizontal Pod Autoscaling Configuration

### Current HPA Configuration by Service Tier

#### Critical Tier (Min: 3, Max: 20)
- API Gateway
- Auth Service
- Ride Service
- Payment Service

#### High Tier (Min: 2, Max: 15)
- Matching Service
- Pricing Service
- Notification Service

#### Medium Tier (Min: 2, Max: 10)
- All other services

### Viewing Current HPA Status

```bash
# View all HPA status
kubectl get hpa -n rideflow

# Expected output:
# NAME                    REFERENCE                      TARGETS   MINPODS   MAXPODS   REPLICAS   AGE
# api-gateway-hpa         Deployment/api-gateway         45%/70%   3         20        5          30d
# auth-service-hpa        Deployment/auth-service        30%/70%   3         20        3          30d
# ...

# View detailed HPA information
kubectl describe hpa <hpa-name> -n rideflow

# Watch HPA status in real-time
kubectl get hpa -n rideflow -w
```

### Modifying HPA Configuration

**Step 1: View Current Configuration**
```bash
kubectl get hpa api-gateway-hpa -n rideflow -o yaml
```

**Step 2: Update HPA Parameters**
```bash
# Increase max replicas for api-gateway
kubectl patch hpa api-gateway-hpa -n rideflow \
  --patch '{"spec":{"maxReplicas":30}}'

# Update CPU threshold
kubectl patch hpa api-gateway-hpa -n rideflow \
  --patch '{"spec":{"metrics":[{"type":"Resource","resource":{"name":"cpu","target":{"type":"Utilization","averageUtilization":60}}}]}}'
```

**Step 3: Verify Changes**
```bash
kubectl get hpa api-gateway-hpa -n rideflow
```

**Expected Output**: HPA shows updated maxReplicas or target values.

### HPA Configuration Example

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: api-gateway-hpa
  namespace: rideflow
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: api-gateway
  minReplicas: 3
  maxReplicas: 20
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 70
    - type: Resource
      resource:
        name: memory
        target:
          type: Utilization
          averageUtilization: 80
  behavior:
    scaleDown:
      stabilizationWindowSeconds: 300  # Wait 5 min before scaling down
      policies:
        - type: Percent
          value: 10
          periodSeconds: 60
    scaleUp:
      stabilizationWindowSeconds: 0  # Scale up immediately
      policies:
        - type: Percent
          value: 100
          periodSeconds: 15
        - type: Pods
          value: 4
          periodSeconds: 15
      selectPolicy: Max
```

---

## Manual Scaling Procedures

### When to Use Manual Scaling

- Anticipated traffic spikes (events, promotions)
- During incident response
- HPA not responding quickly enough
- Scheduled maintenance windows
- Testing and load testing

### Scaling Individual Services

**Step 1: Check Current State**
```bash
# View current replicas
kubectl get deployment <service-name> -n rideflow

# Expected output:
# NAME          READY   UP-TO-DATE   AVAILABLE   AGE
# api-gateway   5/5     5            5           30d
```

**Step 2: Scale the Deployment**
```bash
# Scale to specific replica count
kubectl scale deployment api-gateway -n rideflow --replicas=10

# Verify scaling in progress
kubectl rollout status deployment/api-gateway -n rideflow

# Watch pods come up
kubectl get pods -n rideflow -l app=api-gateway -w
```

**Expected Output**: All pods reach Running state.

**Step 3: Verify Health**
```bash
# Check all replicas are healthy
kubectl get pods -n rideflow -l app=api-gateway -o wide

# Verify service endpoints
kubectl get endpoints api-gateway -n rideflow
```

### Emergency Scale-Up All Critical Services

```bash
#!/bin/bash
# emergency-scale-up.sh
# Use during traffic spikes or incidents

echo "Scaling up critical services..."

kubectl scale deployment api-gateway -n rideflow --replicas=15
kubectl scale deployment auth-service -n rideflow --replicas=10
kubectl scale deployment ride-service -n rideflow --replicas=20
kubectl scale deployment payment-service -n rideflow --replicas=10
kubectl scale deployment matching-service -n rideflow --replicas=15
kubectl scale deployment notification-service -n rideflow --replicas=10

echo "Waiting for rollouts..."
for deploy in api-gateway auth-service ride-service payment-service matching-service notification-service; do
  kubectl rollout status deployment/$deploy -n rideflow --timeout=300s
done

echo "Scale-up complete. Current state:"
kubectl get deployments -n rideflow
```

### Scaling Down (After Traffic Reduces)

```bash
# Return to normal levels (or let HPA handle it)
kubectl scale deployment api-gateway -n rideflow --replicas=5
kubectl scale deployment ride-service -n rideflow --replicas=8

# Or let HPA manage by ensuring min replicas are set appropriately
kubectl patch hpa api-gateway-hpa -n rideflow \
  --patch '{"spec":{"minReplicas":3}}'
```

### Node Pool Scaling

**Scale AKS Node Pool**
```bash
# Check current node count
az aks nodepool show \
  --resource-group rideflow-prod-rg \
  --cluster-name rideflow-prod-aks \
  --name default \
  --query "count"

# Scale node pool
az aks scale \
  --resource-group rideflow-prod-rg \
  --name rideflow-prod-aks \
  --node-count 10 \
  --nodepool-name default

# Verify nodes are ready
kubectl get nodes
```

**Expected Output**: All nodes in Ready state.

---

## Database Scaling

### PostgreSQL Vertical Scaling (Scale Up)

**When to Scale**:
- CPU consistently > 75%
- Storage IO consistently > 80%
- Query performance degradation
- Connection limit approaching

**Available Tiers**:

| Tier | vCores | Memory | Max Connections | Est. Monthly Cost |
|------|--------|--------|-----------------|-------------------|
| GP_Standard_D2s_v3 | 2 | 8 GB | 214 | $150 |
| GP_Standard_D4s_v3 | 4 | 16 GB | 429 | $300 |
| GP_Standard_D8s_v3 | 8 | 32 GB | 859 | $600 |
| GP_Standard_D16s_v3 | 16 | 64 GB | 1,718 | $1,200 |
| GP_Standard_D32s_v3 | 32 | 128 GB | 3,437 | $2,400 |

**Step 1: Check Current Configuration**
```bash
az postgres flexible-server show \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod \
  --query "{sku:sku.name, storage:storage.storageSizeGb, state:state}"
```

**Step 2: Schedule Maintenance Window**
```bash
# Database scaling causes brief connectivity interruption (60-120 seconds)
# Schedule during low-traffic period
```

**Step 3: Scale Up Database**
```bash
az postgres flexible-server update \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod \
  --sku-name GP_Standard_D8s_v3

# Monitor scaling progress
az postgres flexible-server show \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod \
  --query "state"
```

**Expected Output**: State changes to "Updating" then "Ready".

**Step 4: Verify Connectivity**
```bash
# Test database connection
kubectl exec -n rideflow deploy/api-gateway -- \
  curl -s localhost:8080/health/db
```

### Adding Read Replicas

**Create Same-Region Read Replica**
```bash
az postgres flexible-server replica create \
  --resource-group rideflow-prod-rg \
  --source-server rideflow-db-prod \
  --replica-name rideflow-db-prod-replica-1

# Monitor replication lag
az monitor metrics list \
  --resource /subscriptions/<sub-id>/resourceGroups/rideflow-prod-rg/providers/Microsoft.DBforPostgreSQL/flexibleServers/rideflow-db-prod-replica-1 \
  --metric "physical_replication_delay_in_seconds" \
  --interval PT1M
```

**Configure Application for Read Replicas**
```bash
# Update application secrets with replica connection string
kubectl create secret generic db-credentials -n rideflow \
  --from-literal=primary-host=rideflow-db-prod.postgres.database.azure.com \
  --from-literal=replica-host=rideflow-db-prod-replica-1.postgres.database.azure.com \
  --dry-run=client -o yaml | kubectl apply -f -

# Restart services to pick up new configuration
kubectl rollout restart deployment -n rideflow -l uses-db=true
```

### Storage Scaling

```bash
# Increase storage (no downtime)
az postgres flexible-server update \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod \
  --storage-size 512

# Note: Storage can only be increased, never decreased
```

---

## Redis Scaling

### Azure Cache for Redis Scaling

**Available Tiers**:

| Tier | Memory | Max Connections | Est. Monthly Cost |
|------|--------|-----------------|-------------------|
| C0 Basic | 250 MB | 256 | $16 |
| C1 Basic | 1 GB | 1,000 | $34 |
| C2 Standard | 2.5 GB | 2,000 | $100 |
| C3 Standard | 6 GB | 5,000 | $200 |
| P1 Premium | 6 GB | 7,500 | $400 |
| P2 Premium | 13 GB | 15,000 | $800 |
| P3 Premium | 26 GB | 30,000 | $1,600 |

**Step 1: Check Current Configuration**
```bash
az redis show \
  --resource-group rideflow-prod-rg \
  --name rideflow-redis \
  --query "{sku:sku, hostName:hostName}"
```

**Step 2: Scale Up (Causes Brief Outage)**
```bash
az redis update \
  --resource-group rideflow-prod-rg \
  --name rideflow-redis \
  --sku Premium \
  --vm-size P2
```

**Step 3: Verify Redis Status**
```bash
# Check Redis is accessible
kubectl exec -n rideflow deploy/api-gateway -- \
  curl -s localhost:8080/health/redis
```

### Redis Cluster Scaling (Self-Managed)

**Add Nodes to Cluster**
```bash
# Scale StatefulSet
kubectl scale statefulset redis-cluster -n rideflow --replicas=9

# Rebalance slots after adding nodes
kubectl exec -n rideflow redis-cluster-0 -- \
  redis-cli --cluster rebalance redis-cluster-0.redis-cluster:6379 \
  --cluster-use-empty-masters
```

**Check Memory Usage**
```bash
for i in 0 1 2 3 4 5; do
  echo "Node $i:"
  kubectl exec -n rideflow redis-cluster-$i -- redis-cli info memory | grep used_memory_human
done
```

### Redis Memory Optimization

```bash
# Set memory limit and eviction policy
kubectl exec -n rideflow redis-cluster-0 -- \
  redis-cli config set maxmemory 4gb

kubectl exec -n rideflow redis-cluster-0 -- \
  redis-cli config set maxmemory-policy allkeys-lru

# Clear cache if needed (caution!)
kubectl exec -n rideflow redis-cluster-0 -- \
  redis-cli flushdb
```

---

## When and How to Scale Each Component

### API Gateway

| Trigger | Threshold | Action |
|---------|-----------|--------|
| CPU | > 70% for 3 min | HPA auto-scales (max 20) |
| Latency P95 | > 200ms | Manual scale to 15+ |
| Active connections | > 10,000/pod | Manual scale |

```bash
# Scale API Gateway
kubectl scale deployment api-gateway -n rideflow --replicas=15

# Verify
kubectl get pods -n rideflow -l app=api-gateway
```

### Ride Service

| Trigger | Threshold | Action |
|---------|-----------|--------|
| CPU | > 65% for 3 min | HPA auto-scales (max 20) |
| Queue depth | > 1000 rides pending | Manual scale to 25+ |
| WebSocket connections | > 5000/pod | Manual scale |

```bash
# Scale Ride Service
kubectl scale deployment ride-service -n rideflow --replicas=25

# Also scale matching service proportionally
kubectl scale deployment matching-service -n rideflow --replicas=15
```

### Matching Service

| Trigger | Threshold | Action |
|---------|-----------|--------|
| CPU | > 60% for 3 min | HPA auto-scales |
| Match queue | > 500 pending | Manual scale |
| Match latency | > 5 seconds | Manual scale + investigate |

```bash
# Scale Matching Service
kubectl scale deployment matching-service -n rideflow --replicas=20

# Verify Redis can handle additional connections
kubectl exec -n rideflow redis-cluster-0 -- redis-cli info clients
```

### Payment Service

| Trigger | Threshold | Action |
|---------|-----------|--------|
| CPU | > 70% for 3 min | HPA auto-scales |
| Transaction queue | > 100 pending | Manual scale |
| Payment latency | > 5 seconds | Investigate external APIs |

```bash
# Scale Payment Service (sensitive - verify health)
kubectl scale deployment payment-service -n rideflow --replicas=10

# Verify all pods healthy before proceeding
kubectl get pods -n rideflow -l app=payment-service -o wide
```

### Database (PostgreSQL)

| Trigger | Threshold | Action |
|---------|-----------|--------|
| CPU | > 75% sustained | Scale up tier |
| Connections | > 80% of max | Add read replica or scale tier |
| Storage | > 80% used | Increase storage |
| Replication lag | > 60 seconds | Investigate network/load |

### Redis Cache

| Trigger | Threshold | Action |
|---------|-----------|--------|
| Memory | > 80% used | Scale up tier or add shards |
| Connections | > 80% of max | Scale up tier |
| CPU | > 70% sustained | Add cluster nodes |
| Evictions | Increasing | Scale up memory |

---

## Scaling Checklist

### Pre-Scaling

- [ ] Identify the bottleneck (CPU, memory, IO, network)
- [ ] Verify current resource utilization
- [ ] Check downstream dependency capacity
- [ ] Calculate cost implications
- [ ] Notify relevant stakeholders
- [ ] Create rollback plan

### During Scaling

- [ ] Monitor pod/instance startup
- [ ] Verify health checks passing
- [ ] Watch for error rate changes
- [ ] Monitor downstream services

### Post-Scaling

- [ ] Verify scaling achieved desired effect
- [ ] Update documentation if configuration changed
- [ ] Review cost impact after 24 hours
- [ ] Consider updating HPA limits if manual scaling was needed
- [ ] Schedule review to scale down if temporary

---

## Troubleshooting

### Pods Not Scaling Up

**Symptoms**: HPA shows target above threshold but replicas not increasing

**Check**:
```bash
# Check HPA status
kubectl describe hpa <hpa-name> -n rideflow

# Look for events like:
# - Unable to fetch metrics
# - ScalingLimited

# Check if cluster has capacity
kubectl describe nodes | grep -A 5 "Allocated resources"

# Check for pending pods
kubectl get pods -n rideflow | grep Pending
```

### Pods Scaling But Service Still Slow

**Check**:
```bash
# Verify pods are receiving traffic
kubectl logs -n rideflow -l app=<service> --tail=100 | grep -i request

# Check service endpoints
kubectl get endpoints <service-name> -n rideflow

# Check if load balancer is updated
kubectl get svc <service-name> -n rideflow -o yaml
```

---

## Related Documentation

- [HPA Configuration](../../infrastructure/kubernetes/base/hpa.yaml)
- [Incident Response Runbook](./incident-response.md)
- [Database Operations](./database-backup-restore.md)
- [Troubleshooting Guide](./troubleshooting-guide.md)

---

## Document Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2024-12-28 | Platform Team | Initial version |
