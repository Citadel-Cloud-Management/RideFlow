# Scaling Runbook

## Document Information

| Field | Value |
|-------|-------|
| Version | 2.0 |
| Last Updated | 2024-12-29 |
| Owner | Platform Engineering Team |
| Review Cycle | Quarterly |
| Classification | Internal |

---

## Table of Contents

1. [Scaling Overview](#scaling-overview)
2. [Kubernetes HPA Configuration](#kubernetes-hpa-configuration)
3. [Service-Specific Scaling](#service-specific-scaling)
4. [Database Scaling Procedures](#database-scaling-procedures)
5. [Redis Scaling Procedures](#redis-scaling-procedures)
6. [Manual Scaling Commands](#manual-scaling-commands)
7. [Scheduled Scaling](#scheduled-scaling)
8. [Scaling Troubleshooting](#scaling-troubleshooting)

---

## Scaling Overview

### Scaling Decision Matrix

| Indicator | Threshold | Action |
|-----------|-----------|--------|
| CPU Utilization | > 70% sustained (5 min) | HPA auto-scales or manual scale |
| Memory Utilization | > 80% sustained | Scale up pods or increase limits |
| Request Latency P95 | > 2x baseline | Investigate then scale |
| Queue Depth | Growing for > 5 min | Scale consumers |
| Error Rate | > 1% | Investigate first, scale if capacity issue |
| Connection Pool | > 80% utilized | Scale pods or increase pool size |
| Database CPU | > 75% sustained | Scale up database tier |
| Redis Memory | > 80% used | Scale up tier or add shards |

### Horizontal vs Vertical Scaling

| Scenario | Recommended Approach | Notes |
|----------|---------------------|-------|
| CPU bottleneck | Horizontal (more pods) | Preferred for stateless services |
| Memory pressure | Vertical (more RAM) or Horizontal | Check for memory leaks first |
| IO bound | Vertical (faster storage) | Consider caching |
| Database connections | Horizontal + Connection pooling | Use PgBouncer |
| Stateless services | Horizontal | Always preferred |
| Stateful services | Vertical first, then shard | More complex |

### Service Tier Classification

| Tier | Services | Min Replicas | Max Replicas | Priority |
|------|----------|--------------|--------------|----------|
| Critical | api-gateway, auth-service, ride-service, payment-service | 3 | 20 | Highest |
| High | matching-service, pricing-service, notification-service | 2 | 15 | High |
| Medium | All other services | 2 | 10 | Normal |

---

## Kubernetes HPA Configuration

### Current HPA Settings

```bash
# View all HPA configurations
kubectl get hpa -n rideflow

# Example output:
# NAME                      REFERENCE                        TARGETS          MINPODS   MAXPODS   REPLICAS
# api-gateway-hpa           Deployment/api-gateway           45%/70%,60%/80%  3         20        5
# auth-service-hpa          Deployment/auth-service          30%/70%,45%/80%  3         20        3
# ride-service-hpa          Deployment/ride-service          55%/70%,65%/80%  3         20        6
# payment-service-hpa       Deployment/payment-service       25%/70%,40%/80%  3         20        3
# matching-service-hpa      Deployment/matching-service      40%/70%,50%/80%  2         15        4
```

### Viewing HPA Details

```bash
# Detailed HPA status
kubectl describe hpa api-gateway-hpa -n rideflow

# Get HPA as YAML
kubectl get hpa api-gateway-hpa -n rideflow -o yaml

# Watch HPA changes in real-time
kubectl get hpa -n rideflow -w
```

### Modifying HPA Configuration

#### Update Max Replicas

```bash
# Increase max replicas for a service
kubectl patch hpa api-gateway-hpa -n rideflow \
  --patch '{"spec":{"maxReplicas":30}}'

# Verify change
kubectl get hpa api-gateway-hpa -n rideflow
```

#### Update Min Replicas

```bash
# Increase minimum replicas (for expected traffic)
kubectl patch hpa api-gateway-hpa -n rideflow \
  --patch '{"spec":{"minReplicas":5}}'
```

#### Update CPU Threshold

```bash
# Lower CPU threshold to scale earlier
kubectl patch hpa api-gateway-hpa -n rideflow \
  --patch '{
    "spec": {
      "metrics": [{
        "type": "Resource",
        "resource": {
          "name": "cpu",
          "target": {
            "type": "Utilization",
            "averageUtilization": 60
          }
        }
      }]
    }
  }'
```

#### Complete HPA Update (YAML)

```yaml
# Save to file and apply: kubectl apply -f hpa-update.yaml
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
  minReplicas: 5
  maxReplicas: 30
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 60
    - type: Resource
      resource:
        name: memory
        target:
          type: Utilization
          averageUtilization: 75
  behavior:
    scaleDown:
      stabilizationWindowSeconds: 300
      policies:
        - type: Percent
          value: 10
          periodSeconds: 60
    scaleUp:
      stabilizationWindowSeconds: 0
      policies:
        - type: Percent
          value: 100
          periodSeconds: 15
        - type: Pods
          value: 4
          periodSeconds: 15
      selectPolicy: Max
```

### HPA Behavior Tuning

**Scale Up Behavior**:
```yaml
behavior:
  scaleUp:
    stabilizationWindowSeconds: 0      # Scale up immediately
    policies:
      - type: Percent
        value: 100                      # Double pods
        periodSeconds: 15
      - type: Pods
        value: 4                        # Or add 4 pods
        periodSeconds: 15
    selectPolicy: Max                   # Use whichever adds more
```

**Scale Down Behavior**:
```yaml
behavior:
  scaleDown:
    stabilizationWindowSeconds: 300    # Wait 5 min before scaling down
    policies:
      - type: Percent
        value: 10                       # Remove max 10% of pods
        periodSeconds: 60
    selectPolicy: Min                   # Conservative scale down
```

---

## Service-Specific Scaling

### API Gateway

**Current Configuration**:
- Min Replicas: 3
- Max Replicas: 20
- CPU Target: 70%
- Memory Target: 80%

**Scaling Triggers**:
| Trigger | Threshold | Action |
|---------|-----------|--------|
| CPU | > 70% for 3 min | HPA auto-scales |
| Latency P95 | > 200ms | Manual scale to 10+ |
| Active connections | > 10,000/pod | Manual scale |
| 5xx error rate | > 0.5% | Investigate, then scale |

**Manual Scaling**:
```bash
# Scale to specific count
kubectl scale deployment api-gateway -n rideflow --replicas=15

# Verify pods are ready
kubectl get pods -n rideflow -l app=api-gateway -w

# Check rollout status
kubectl rollout status deployment/api-gateway -n rideflow
```

**Resource Adjustment**:
```bash
# Update resource requests/limits
kubectl patch deployment api-gateway -n rideflow --type=json -p='[
  {"op": "replace", "path": "/spec/template/spec/containers/0/resources/requests/cpu", "value": "500m"},
  {"op": "replace", "path": "/spec/template/spec/containers/0/resources/requests/memory", "value": "512Mi"},
  {"op": "replace", "path": "/spec/template/spec/containers/0/resources/limits/cpu", "value": "2000m"},
  {"op": "replace", "path": "/spec/template/spec/containers/0/resources/limits/memory", "value": "2Gi"}
]'
```

---

### Ride Service

**Current Configuration**:
- Min Replicas: 3
- Max Replicas: 20
- CPU Target: 70%
- Custom Metric: WebSocket connections (1000 per pod)

**Scaling Triggers**:
| Trigger | Threshold | Action |
|---------|-----------|--------|
| CPU | > 70% for 3 min | HPA auto-scales |
| Queue depth | > 1000 pending rides | Manual scale to 15+ |
| WebSocket connections | > 1000/pod | HPA auto-scales |
| Match latency | > 5 seconds | Scale matching too |

**Manual Scaling**:
```bash
# Scale ride service
kubectl scale deployment ride-service -n rideflow --replicas=20

# Also scale matching service proportionally
kubectl scale deployment matching-service -n rideflow --replicas=12
```

**Considerations**:
- Each pod uses ~2 database connections
- WebSocket connections are sticky; scale gradually
- Consider scaling notification-service together

---

### Matching Service

**Current Configuration**:
- Min Replicas: 2
- Max Replicas: 15
- CPU Target: 70%

**Scaling Triggers**:
| Trigger | Threshold | Action |
|---------|-----------|--------|
| CPU | > 70% for 3 min | HPA auto-scales |
| Match queue depth | > 500 pending | Manual scale |
| Average match time | > 5 seconds | Scale + investigate |
| Redis CPU | > 70% | Scale Redis first |

**Manual Scaling**:
```bash
# Scale matching service
kubectl scale deployment matching-service -n rideflow --replicas=15

# Verify Redis can handle additional connections
kubectl exec -n rideflow redis-cluster-0 -- redis-cli info clients
```

---

### Payment Service

**Current Configuration**:
- Min Replicas: 3
- Max Replicas: 20
- CPU Target: 70%

**Scaling Triggers**:
| Trigger | Threshold | Action |
|---------|-----------|--------|
| CPU | > 70% for 3 min | HPA auto-scales |
| Transaction queue | > 100 pending | Manual scale |
| Payment latency | > 5 seconds | Check external APIs first |
| Error rate | > 0.1% | Investigate before scaling |

**Manual Scaling**:
```bash
# Scale payment service (verify health carefully)
kubectl scale deployment payment-service -n rideflow --replicas=10

# Verify all pods healthy
kubectl get pods -n rideflow -l app=payment-service -o wide
kubectl exec -n rideflow deploy/payment-service -- curl -s localhost:8080/health
```

**Special Considerations**:
- Payment service handles financial transactions - verify thoroughly
- Check payment processor rate limits before scaling
- May need to increase worker thread pool in config

---

### Notification Service

**Current Configuration**:
- Min Replicas: 2
- Max Replicas: 15
- Custom Metric: Queue depth (100 per pod)

**Manual Scaling**:
```bash
# Scale for high notification volume
kubectl scale deployment notification-service -n rideflow --replicas=12

# Check queue depth
kubectl exec -n rideflow deploy/notification-service -- \
  curl -s localhost:8080/metrics | grep notification_queue
```

---

## Database Scaling Procedures

### PostgreSQL Vertical Scaling

**Available Tiers**:

| Tier | vCores | Memory | Max Connections | IOPS | Monthly Cost |
|------|--------|--------|-----------------|------|--------------|
| GP_Standard_D2s_v3 | 2 | 8 GB | 214 | 3,200 | ~$150 |
| GP_Standard_D4s_v3 | 4 | 16 GB | 429 | 6,400 | ~$300 |
| GP_Standard_D8s_v3 | 8 | 32 GB | 859 | 12,800 | ~$600 |
| GP_Standard_D16s_v3 | 16 | 64 GB | 1,718 | 20,000 | ~$1,200 |
| GP_Standard_D32s_v3 | 32 | 128 GB | 3,437 | 20,000 | ~$2,400 |

**Pre-Scaling Checklist**:
- [ ] Schedule during low-traffic period (2-4 AM UTC recommended)
- [ ] Notify stakeholders of potential 60-120 second interruption
- [ ] Verify application retry logic is configured
- [ ] Have rollback plan ready
- [ ] Monitor connection pool health

**Scaling Procedure**:

```bash
# Step 1: Check current configuration
az postgres flexible-server show \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod \
  --query "{sku:sku.name, tier:sku.tier, storage:storage.storageSizeGb}"

# Step 2: Scale up (causes brief interruption)
az postgres flexible-server update \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod \
  --sku-name GP_Standard_D8s_v3

# Step 3: Monitor progress
watch -n 10 "az postgres flexible-server show \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod \
  --query state -o tsv"

# Step 4: Verify connectivity
kubectl exec -n rideflow deploy/api-gateway -- curl -s localhost:8080/health/db
```

### PostgreSQL Storage Scaling

```bash
# Storage can be increased without downtime
az postgres flexible-server update \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod \
  --storage-size 512

# Note: Storage can only be increased, never decreased
```

### Adding Read Replicas

```bash
# Create same-region read replica
az postgres flexible-server replica create \
  --resource-group rideflow-prod-rg \
  --source-server rideflow-db-prod \
  --replica-name rideflow-db-prod-replica-2

# Monitor replication lag
az monitor metrics list \
  --resource /subscriptions/<sub-id>/resourceGroups/rideflow-prod-rg/providers/Microsoft.DBforPostgreSQL/flexibleServers/rideflow-db-prod-replica-2 \
  --metric "physical_replication_delay_in_seconds" \
  --interval PT1M
```

### Connection Pool Scaling (PgBouncer)

```bash
# Scale PgBouncer pods
kubectl scale deployment pgbouncer -n rideflow --replicas=5

# Update pool configuration
kubectl edit configmap pgbouncer-config -n rideflow

# Key settings:
# max_client_conn = 2000     # Total client connections
# default_pool_size = 50     # Connections per database
# reserve_pool_size = 10     # Extra for burst
# min_pool_size = 10         # Minimum maintained

# Restart to apply
kubectl rollout restart deployment pgbouncer -n rideflow
```

---

## Redis Scaling Procedures

### Azure Cache for Redis Tiers

| Tier | Memory | Max Connections | Bandwidth | Monthly Cost |
|------|--------|-----------------|-----------|--------------|
| C1 Basic | 1 GB | 1,000 | 100 Mbps | ~$34 |
| C2 Standard | 2.5 GB | 2,000 | 125 Mbps | ~$100 |
| C3 Standard | 6 GB | 5,000 | 250 Mbps | ~$200 |
| P1 Premium | 6 GB | 7,500 | 250 Mbps | ~$400 |
| P2 Premium | 13 GB | 15,000 | 500 Mbps | ~$800 |
| P3 Premium | 26 GB | 30,000 | 1 Gbps | ~$1,600 |

### Azure Redis Vertical Scaling

```bash
# Check current configuration
az redis show \
  --resource-group rideflow-prod-rg \
  --name rideflow-redis \
  --query "{sku:sku, hostName:hostName}"

# Scale up (causes brief outage ~1-2 minutes)
az redis update \
  --resource-group rideflow-prod-rg \
  --name rideflow-redis \
  --sku Premium \
  --vm-size P2

# Monitor scaling
watch -n 10 "az redis show --resource-group rideflow-prod-rg --name rideflow-redis --query provisioningState -o tsv"

# Verify after scaling
kubectl exec -n rideflow deploy/api-gateway -- curl -s localhost:8080/health/redis
```

### Redis Cluster Scaling (Self-Managed)

```bash
# Add nodes to cluster
kubectl scale statefulset redis-cluster -n rideflow --replicas=9

# Wait for pods to be ready
kubectl get pods -n rideflow -l app=redis-cluster -w

# Rebalance slots
kubectl exec -n rideflow redis-cluster-0 -- \
  redis-cli --cluster rebalance redis-cluster-0.redis-cluster.rideflow.svc.cluster.local:6379 \
  --cluster-use-empty-masters

# Verify cluster health
kubectl exec -n rideflow redis-cluster-0 -- redis-cli cluster info
kubectl exec -n rideflow redis-cluster-0 -- redis-cli cluster nodes
```

### Redis Memory Optimization

```bash
# Check memory usage across nodes
for i in 0 1 2 3 4 5; do
  echo "=== Node $i ==="
  kubectl exec -n rideflow redis-cluster-$i -- redis-cli info memory | grep -E "(used_memory_human|maxmemory_human)"
done

# Set memory limit per node
kubectl exec -n rideflow redis-cluster-0 -- redis-cli config set maxmemory 4gb

# Set eviction policy
kubectl exec -n rideflow redis-cluster-0 -- redis-cli config set maxmemory-policy allkeys-lru

# Check for memory fragmentation
kubectl exec -n rideflow redis-cluster-0 -- redis-cli info memory | grep mem_fragmentation_ratio
```

---

## Manual Scaling Commands

### Emergency Scale-Up Script

```bash
#!/bin/bash
# emergency-scale-up.sh
# Use during traffic spikes or incidents

set -e

echo "============================================"
echo "EMERGENCY SCALE-UP - RideFlow Production"
echo "Time: $(date)"
echo "============================================"

# Scale critical services
echo "Scaling critical tier services..."
kubectl scale deployment api-gateway -n rideflow --replicas=15
kubectl scale deployment auth-service -n rideflow --replicas=10
kubectl scale deployment ride-service -n rideflow --replicas=20
kubectl scale deployment payment-service -n rideflow --replicas=10

# Scale high tier services
echo "Scaling high tier services..."
kubectl scale deployment matching-service -n rideflow --replicas=15
kubectl scale deployment pricing-service -n rideflow --replicas=10
kubectl scale deployment notification-service -n rideflow --replicas=12

# Wait for rollouts
echo "Waiting for rollouts to complete..."
for deploy in api-gateway auth-service ride-service payment-service matching-service pricing-service notification-service; do
  echo "Waiting for $deploy..."
  kubectl rollout status deployment/$deploy -n rideflow --timeout=300s
done

# Verify health
echo "Verifying service health..."
for svc in api-gateway auth-service ride-service payment-service; do
  HEALTH=$(kubectl exec -n rideflow deploy/$svc -- curl -sf localhost:8080/health | jq -r .status)
  echo "$svc: $HEALTH"
done

echo "============================================"
echo "Scale-up complete. Current state:"
kubectl get deployments -n rideflow
echo "============================================"
```

### Scale Down Script

```bash
#!/bin/bash
# scale-down-to-normal.sh
# Return to normal levels after traffic subsides

echo "Scaling down to normal levels..."

# Reset to HPA-managed levels by setting low replica count
# HPA will maintain minimum based on configuration
kubectl scale deployment api-gateway -n rideflow --replicas=5
kubectl scale deployment auth-service -n rideflow --replicas=3
kubectl scale deployment ride-service -n rideflow --replicas=5
kubectl scale deployment payment-service -n rideflow --replicas=3
kubectl scale deployment matching-service -n rideflow --replicas=4
kubectl scale deployment pricing-service -n rideflow --replicas=2
kubectl scale deployment notification-service -n rideflow --replicas=3

echo "Scale-down initiated. HPA will manage from here."
kubectl get hpa -n rideflow
```

### Node Pool Scaling

```bash
# Check current node count
az aks nodepool show \
  --resource-group rideflow-prod-rg \
  --cluster-name rideflow-prod-aks \
  --name default \
  --query "count"

# Scale node pool up
az aks scale \
  --resource-group rideflow-prod-rg \
  --name rideflow-prod-aks \
  --node-count 15 \
  --nodepool-name default

# Verify nodes are ready
kubectl get nodes
kubectl describe nodes | grep -A 5 "Conditions:"

# Add node pool for burst capacity (spot instances)
az aks nodepool add \
  --resource-group rideflow-prod-rg \
  --cluster-name rideflow-prod-aks \
  --name spotpool \
  --priority Spot \
  --eviction-policy Delete \
  --spot-max-price -1 \
  --node-count 5 \
  --labels workload=burst
```

---

## Scheduled Scaling

### Pre-Scale for Known Events

```bash
# Scale up before anticipated high traffic (e.g., promotion, event)
# Run this 30 minutes before expected traffic

kubectl scale deployment api-gateway -n rideflow --replicas=12
kubectl scale deployment ride-service -n rideflow --replicas=15
kubectl scale deployment matching-service -n rideflow --replicas=10

# Update HPA minimums temporarily
kubectl patch hpa api-gateway-hpa -n rideflow --patch '{"spec":{"minReplicas":12}}'
kubectl patch hpa ride-service-hpa -n rideflow --patch '{"spec":{"minReplicas":15}}'
```

### Scheduled Scaling with CronJob

```yaml
# scheduled-scale-up.yaml
apiVersion: batch/v1
kind: CronJob
metadata:
  name: scale-up-rush-hour
  namespace: rideflow
spec:
  schedule: "0 7 * * 1-5"  # 7 AM Mon-Fri
  jobTemplate:
    spec:
      template:
        spec:
          serviceAccountName: scaling-operator
          containers:
          - name: kubectl
            image: bitnami/kubectl:latest
            command:
            - /bin/sh
            - -c
            - |
              kubectl scale deployment api-gateway --replicas=10 -n rideflow
              kubectl scale deployment ride-service --replicas=12 -n rideflow
              kubectl scale deployment matching-service --replicas=8 -n rideflow
          restartPolicy: OnFailure

---
apiVersion: batch/v1
kind: CronJob
metadata:
  name: scale-down-off-peak
  namespace: rideflow
spec:
  schedule: "0 2 * * *"  # 2 AM daily
  jobTemplate:
    spec:
      template:
        spec:
          serviceAccountName: scaling-operator
          containers:
          - name: kubectl
            image: bitnami/kubectl:latest
            command:
            - /bin/sh
            - -c
            - |
              kubectl patch hpa api-gateway-hpa -n rideflow --patch '{"spec":{"minReplicas":3}}'
              kubectl patch hpa ride-service-hpa -n rideflow --patch '{"spec":{"minReplicas":3}}'
          restartPolicy: OnFailure
```

---

## Scaling Troubleshooting

### HPA Not Scaling Up

**Symptoms**: HPA shows high CPU/memory but replicas don't increase

**Diagnosis**:
```bash
# Check HPA events
kubectl describe hpa <hpa-name> -n rideflow | tail -20

# Common issues:
# - "unable to fetch metrics"
# - "ScalingLimited"
# - "FailedGetResourceMetric"

# Check metrics server
kubectl get deployment metrics-server -n kube-system
kubectl logs -n kube-system -l k8s-app=metrics-server --tail=50

# Check if at max replicas
kubectl get hpa <hpa-name> -n rideflow

# Check cluster capacity
kubectl describe nodes | grep -A 10 "Allocated resources"
```

**Solutions**:
| Issue | Solution |
|-------|----------|
| Metrics unavailable | Restart metrics-server |
| At max replicas | Increase maxReplicas |
| Insufficient nodes | Scale node pool |
| Resource quota hit | Increase namespace quota |

### Pods Not Starting After Scale

**Symptoms**: New pods stuck in Pending state

**Diagnosis**:
```bash
# Check pending pods
kubectl get pods -n rideflow | grep Pending

# Check pod events
kubectl describe pod <pending-pod> -n rideflow

# Check resource availability
kubectl top nodes
kubectl describe nodes | grep -A 5 "Allocated resources"
```

**Solutions**:
| Issue | Solution |
|-------|----------|
| Insufficient CPU/Memory | Scale node pool |
| PVC not available | Check storage class |
| Node selector mismatch | Update pod affinity |
| Resource quota exceeded | Increase quota |

### Service Not Receiving Traffic After Scale

**Symptoms**: New pods running but not serving traffic

**Diagnosis**:
```bash
# Check endpoints
kubectl get endpoints <service-name> -n rideflow

# Check if pods pass readiness probe
kubectl get pods -n rideflow -l app=<service> -o wide

# Check service selector matches pods
kubectl get svc <service-name> -n rideflow -o yaml | grep selector -A 5
kubectl get pods -n rideflow --show-labels | grep <service>

# Test from within cluster
kubectl run debug --rm -it --image=busybox --restart=Never -- \
  wget -qO- http://<service-name>.rideflow.svc.cluster.local:8080/health
```

---

## Scaling Checklist

### Pre-Scaling
- [ ] Identify bottleneck (CPU, memory, IO, network)
- [ ] Verify current utilization metrics
- [ ] Check downstream dependencies can handle additional load
- [ ] Calculate cost implications
- [ ] Notify stakeholders if significant change
- [ ] Document reason for scaling

### During Scaling
- [ ] Monitor pod startup
- [ ] Verify health checks passing
- [ ] Watch error rates during transition
- [ ] Monitor downstream services

### Post-Scaling
- [ ] Verify scaling achieved desired effect
- [ ] Update HPA limits if manual scaling was required
- [ ] Document configuration changes
- [ ] Review cost after 24 hours
- [ ] Schedule scale-down if temporary

---

## Emergency Contacts

| Team | Email | Phone | Slack |
|------|-------|-------|-------|
| Primary On-Call | oncall@rideflow.io | +1-888-743-3356 | #oncall |
| Platform Team | platform@rideflow.io | - | #platform-alerts |
| DevOps Team | devops@rideflow.io | - | #platform-alerts |
| NOC | noc@rideflow.io | +1-888-743-3357 | #oncall |
| Engineering Leads | engineering-leads@rideflow.io | - | #oncall |

**Escalation Path for Scaling Issues:**
1. Primary On-Call (0-10 min): oncall@rideflow.io
2. Platform Team (10-20 min): platform@rideflow.io
3. Engineering Leads (20-30 min): engineering-leads@rideflow.io
4. VP Engineering (30+ min): vp-engineering@rideflow.io

---

## Quick Reference

```bash
# View all scaling resources
kubectl get hpa,deployments -n rideflow

# Quick scale
kubectl scale deployment/<name> -n rideflow --replicas=<N>

# Check resource usage
kubectl top pods -n rideflow --sort-by=cpu
kubectl top pods -n rideflow --sort-by=memory
kubectl top nodes

# Rollout status
kubectl rollout status deployment/<name> -n rideflow

# HPA status
kubectl get hpa -n rideflow -w
```

---

## Document Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2024-12-28 | Platform Team | Initial version |
| 2.0 | 2024-12-29 | Platform Team | Added detailed procedures and troubleshooting |
