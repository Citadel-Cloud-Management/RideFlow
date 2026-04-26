# Scaling Runbook

## Document Information

| Field | Value |
|-------|-------|
| Version | 1.0 |
| Last Updated | 2024-12-28 |
| Owner | Platform Engineering Team |
| Review Cycle | Quarterly |

---

## Table of Contents

1. [Overview](#overview)
2. [Scaling Decision Framework](#scaling-decision-framework)
3. [Service Scaling Procedures](#service-scaling-procedures)
4. [Database Scaling](#database-scaling)
5. [Cache and Redis Scaling](#cache-and-redis-scaling)
6. [Message Queue Scaling](#message-queue-scaling)
7. [Cost Implications](#cost-implications)
8. [Automated Scaling Configuration](#automated-scaling-configuration)

---

## Overview

This runbook provides procedures for scaling RideFlow platform components. Proper scaling ensures we meet performance requirements while optimizing costs.

### Scaling Principles

1. **Scale Proactively**: Scale before hitting limits, not after
2. **Monitor Before and After**: Verify scaling achieved desired effect
3. **Consider Cascading Effects**: Scaling one component may require scaling others
4. **Document Changes**: Log all manual scaling actions
5. **Cost Awareness**: Understand cost implications before scaling

### When to Scale

| Indicator | Threshold | Action |
|-----------|-----------|--------|
| CPU Utilization | > 70% sustained | Scale up/out |
| Memory Utilization | > 80% | Scale up/out |
| Request Latency | > 2x baseline | Investigate and scale |
| Queue Depth | Growing for > 5 min | Scale consumers |
| Error Rate | > 1% | Investigate, possibly scale |
| Connection Pool | > 80% utilized | Scale or increase pool |

---

## Scaling Decision Framework

### Decision Tree

```
┌─────────────────────────────────────────────────────────────┐
│                   SCALING DECISION                          │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│           Is this a predictable traffic pattern?            │
│                    (e.g., rush hour)                        │
└─────────────────────────────────────────────────────────────┘
          │                                    │
         YES                                  NO
          │                                    │
          ▼                                    ▼
┌─────────────────────┐          ┌─────────────────────────────┐
│ Use scheduled       │          │ Is it a sudden spike?       │
│ scaling rules       │          └─────────────────────────────┘
└─────────────────────┘                   │           │
                                         YES          NO
                                          │           │
                                          ▼           ▼
                              ┌───────────────┐ ┌────────────────┐
                              │ Manual scale  │ │ Adjust HPA     │
                              │ immediately   │ │ thresholds     │
                              └───────────────┘ └────────────────┘
```

### Horizontal vs Vertical Scaling

| Scenario | Recommended Approach |
|----------|---------------------|
| CPU bottleneck | Horizontal (add replicas) |
| Memory pressure | Vertical (increase memory) or Horizontal |
| IO bound operations | Vertical (faster disks) |
| Database connections | Horizontal with connection pooling |
| Stateless services | Horizontal preferred |
| Stateful services | Vertical preferred, then shard |

---

## Service Scaling Procedures

### API Gateway

**Current Configuration**:
- Min replicas: 3
- Max replicas: 20
- CPU threshold: 70%

**Scaling Triggers**:
- Request latency > 200ms (P95)
- CPU > 70% for 3+ minutes
- Active connections > 10,000 per pod

**Manual Scaling**:
```bash
# Scale to specific replica count
kubectl scale deployment api-gateway -n production --replicas=10

# Verify scaling
kubectl get deployment api-gateway -n production

# Watch pod rollout
kubectl rollout status deployment/api-gateway -n production
```

**Update HPA**:
```bash
# Increase max replicas
kubectl patch hpa api-gateway -n production \
  --patch '{"spec":{"maxReplicas":30}}'

# View current HPA status
kubectl get hpa api-gateway -n production
```

**Resource Adjustment**:
```yaml
# Edit deployment resources
kubectl edit deployment api-gateway -n production

# Update these values:
resources:
  requests:
    cpu: "500m"
    memory: "512Mi"
  limits:
    cpu: "2000m"
    memory: "2Gi"
```

---

### Ride Service

**Current Configuration**:
- Min replicas: 5
- Max replicas: 50
- CPU threshold: 65%
- Memory threshold: 75%

**Scaling Triggers**:
- Ride request queue depth > 1000
- Match latency > 3 seconds
- Active rides > 5000 per pod

**Manual Scaling**:
```bash
# Emergency scale-up
kubectl scale deployment ride-service -n production --replicas=25

# Verify pods are ready
kubectl get pods -n production -l app=ride-service -w
```

**Considerations**:
- Each ride-service pod requires approximately 2 database connections
- Ensure database connection pool can handle additional pods
- Consider scaling matching-service proportionally

---

### Matching Service

**Current Configuration**:
- Min replicas: 3
- Max replicas: 30
- CPU threshold: 60%

**Scaling Triggers**:
- Match queue depth > 500
- Average match time > 5 seconds
- Redis CPU > 60%

**Manual Scaling**:
```bash
# Scale matching service
kubectl scale deployment matching-service -n production --replicas=15

# Also scale geospatial workers if needed
kubectl scale deployment geo-worker -n production --replicas=10
```

**Dependencies**:
- Redis cluster must have capacity for additional connections
- Consider scaling notification-service if match volume increases

---

### Payment Service

**Current Configuration**:
- Min replicas: 3
- Max replicas: 15
- CPU threshold: 70%

**Scaling Triggers**:
- Payment processing latency > 5 seconds
- Transaction queue depth > 100
- Payment processor rate limiting

**Manual Scaling**:
```bash
# Scale payment service
kubectl scale deployment payment-service -n production --replicas=8
```

**Special Considerations**:
- Payment service handles sensitive operations - verify pod health carefully
- Coordinate with payment processor if hitting rate limits
- May need to increase worker thread pool in configuration

---

### Notification Service

**Current Configuration**:
- Min replicas: 2
- Max replicas: 20
- CPU threshold: 75%

**Scaling Triggers**:
- Notification queue depth > 5000
- Delivery latency > 30 seconds
- Push notification failures > 5%

**Manual Scaling**:
```bash
# Scale notification workers
kubectl scale deployment notification-service -n production --replicas=10
```

---

### Auth Service

**Current Configuration**:
- Min replicas: 3
- Max replicas: 10
- CPU threshold: 70%

**Scaling Triggers**:
- Login latency > 500ms
- Token validation latency > 100ms
- Authentication failures spike

**Manual Scaling**:
```bash
# Scale auth service
kubectl scale deployment auth-service -n production --replicas=6

# Verify Redis session store can handle additional load
kubectl exec -n production deploy/redis-session -- redis-cli info clients
```

---

## Database Scaling

### PostgreSQL (Azure Flexible Server)

#### Vertical Scaling (Scale Up)

**When to Scale Up**:
- CPU consistently > 75%
- Storage IO consistently > 80%
- Query performance degradation
- Connection limit approaching

**Scaling Tiers**:

| Tier | vCores | Memory | Max Connections | Storage IOPS | Monthly Cost (Est.) |
|------|--------|--------|-----------------|--------------|---------------------|
| GP_Standard_D2s_v3 | 2 | 8 GB | 214 | 3,200 | $150 |
| GP_Standard_D4s_v3 | 4 | 16 GB | 429 | 6,400 | $300 |
| GP_Standard_D8s_v3 | 8 | 32 GB | 859 | 12,800 | $600 |
| GP_Standard_D16s_v3 | 16 | 64 GB | 1,718 | 20,000 | $1,200 |
| GP_Standard_D32s_v3 | 32 | 128 GB | 3,437 | 20,000 | $2,400 |

**Scaling Procedure**:
```bash
# Check current configuration
az postgres flexible-server show \
  --resource-group rideflow-prod \
  --name rideflow-db-prod \
  --query "{sku:sku, storage:storage}"

# Scale up (causes brief connectivity interruption)
az postgres flexible-server update \
  --resource-group rideflow-prod \
  --name rideflow-db-prod \
  --sku-name GP_Standard_D8s_v3

# Monitor scaling progress
az postgres flexible-server show \
  --resource-group rideflow-prod \
  --name rideflow-db-prod \
  --query "state"
```

**Pre-scaling Checklist**:
- [ ] Schedule during low-traffic period
- [ ] Notify stakeholders of brief interruption
- [ ] Verify application retry logic is configured
- [ ] Have rollback plan ready
- [ ] Monitor connection pool health during operation

#### Storage Scaling

```bash
# Increase storage (does not cause downtime)
az postgres flexible-server update \
  --resource-group rideflow-prod \
  --name rideflow-db-prod \
  --storage-size 512

# Note: Storage can only be increased, never decreased
```

#### Read Replica Scaling

**Add Read Replica**:
```bash
# Create read replica in same region
az postgres flexible-server replica create \
  --resource-group rideflow-prod \
  --source-server rideflow-db-prod \
  --replica-name rideflow-db-prod-replica-1

# Create cross-region replica for DR
az postgres flexible-server replica create \
  --resource-group rideflow-dr \
  --source-server rideflow-db-prod \
  --replica-name rideflow-db-dr-replica \
  --location westus2
```

**Configure Application for Read Replicas**:
```yaml
# Update connection strings in Kubernetes secrets
kubectl create secret generic db-credentials -n production \
  --from-literal=primary-host=rideflow-db-prod.postgres.database.azure.com \
  --from-literal=replica-host=rideflow-db-prod-replica-1.postgres.database.azure.com \
  --dry-run=client -o yaml | kubectl apply -f -
```

### Connection Pool Scaling (PgBouncer)

```bash
# Scale PgBouncer deployment
kubectl scale deployment pgbouncer -n production --replicas=3

# Update pool size in configmap
kubectl edit configmap pgbouncer-config -n production

# Key settings to adjust:
# max_client_conn = 1000  (increase for more app connections)
# default_pool_size = 50  (connections per database)
# reserve_pool_size = 5   (extra connections for burst)
```

---

## Cache and Redis Scaling

### Azure Cache for Redis

#### Scaling Tiers

| Tier | Memory | Max Connections | Bandwidth | Monthly Cost (Est.) |
|------|--------|-----------------|-----------|---------------------|
| C0 Basic | 250 MB | 256 | 5 Mbps | $16 |
| C1 Basic | 1 GB | 1,000 | 100 Mbps | $34 |
| C2 Standard | 2.5 GB | 2,000 | 125 Mbps | $100 |
| C3 Standard | 6 GB | 5,000 | 250 Mbps | $200 |
| P1 Premium | 6 GB | 7,500 | 250 Mbps | $400 |
| P2 Premium | 13 GB | 15,000 | 500 Mbps | $800 |
| P3 Premium | 26 GB | 30,000 | 1 Gbps | $1,600 |

#### Vertical Scaling

```bash
# Check current tier
az redis show \
  --resource-group rideflow-prod \
  --name rideflow-redis \
  --query "{sku:sku, hostName:hostName}"

# Scale up (causes brief outage)
az redis update \
  --resource-group rideflow-prod \
  --name rideflow-redis \
  --sku Premium \
  --vm-size P2
```

#### Horizontal Scaling (Clustering)

```bash
# Enable clustering (Premium tier only)
az redis update \
  --resource-group rideflow-prod \
  --name rideflow-redis \
  --shard-count 3

# Add shards to existing cluster
az redis update \
  --resource-group rideflow-prod \
  --name rideflow-redis \
  --shard-count 6
```

### Redis Cluster (Self-managed on Kubernetes)

**Scale Redis Cluster**:
```bash
# Add nodes to cluster
kubectl scale statefulset redis-cluster -n production --replicas=9

# Rebalance slots after adding nodes
kubectl exec -n production redis-cluster-0 -- \
  redis-cli --cluster rebalance redis-cluster-0.redis-cluster:6379 \
  --cluster-use-empty-masters
```

**Memory Optimization**:
```bash
# Check memory usage per node
for i in 0 1 2 3 4 5; do
  echo "Node $i:"
  kubectl exec -n production redis-cluster-$i -- redis-cli info memory | grep used_memory_human
done

# Set memory limit and eviction policy
kubectl exec -n production redis-cluster-0 -- \
  redis-cli config set maxmemory 4gb
kubectl exec -n production redis-cluster-0 -- \
  redis-cli config set maxmemory-policy allkeys-lru
```

---

## Message Queue Scaling

### Azure Service Bus

**Scaling Considerations**:
- Standard tier: 1 messaging unit (fixed)
- Premium tier: 1-16 messaging units

**Scale Premium Tier**:
```bash
# Check current capacity
az servicebus namespace show \
  --resource-group rideflow-prod \
  --name rideflow-servicebus \
  --query "{sku:sku, capacity:sku.capacity}"

# Scale up messaging units
az servicebus namespace update \
  --resource-group rideflow-prod \
  --name rideflow-servicebus \
  --capacity 4
```

### Queue Consumer Scaling

**Scale by Queue Depth**:
```bash
# Check queue metrics
az servicebus queue show \
  --resource-group rideflow-prod \
  --namespace-name rideflow-servicebus \
  --name ride-requests \
  --query "{messageCount:countDetails.activeMessageCount}"

# Scale consumers based on queue depth
if [ $(az servicebus queue show ... --query countDetails.activeMessageCount) -gt 1000 ]; then
  kubectl scale deployment ride-processor -n production --replicas=10
fi
```

---

## Cost Implications

### Cost Summary by Component

| Component | Base Cost/Month | Scaled Cost/Month | Notes |
|-----------|-----------------|-------------------|-------|
| API Gateway (3-10 pods) | $150 | $500 | CPU-based scaling |
| Ride Service (5-25 pods) | $250 | $1,250 | Linear scaling |
| PostgreSQL (D4s) | $300 | $600-2,400 | Tier-based |
| Redis Premium (P1-P3) | $400 | $800-1,600 | Tier-based |
| AKS Nodes (3-10) | $450 | $1,500 | Significant impact |

### Cost Optimization Strategies

1. **Use Spot Instances for Non-critical Workloads**:
   ```bash
   # Create spot node pool
   az aks nodepool add \
     --resource-group rideflow-prod \
     --cluster-name rideflow-aks \
     --name spotpool \
     --priority Spot \
     --eviction-policy Delete \
     --spot-max-price -1 \
     --node-count 3
   ```

2. **Schedule Scale-down During Off-peak**:
   ```yaml
   # CronJob for scheduled scaling
   apiVersion: batch/v1
   kind: CronJob
   metadata:
     name: scale-down-off-peak
   spec:
     schedule: "0 2 * * *"  # 2 AM daily
     jobTemplate:
       spec:
         template:
           spec:
             containers:
             - name: kubectl
               image: bitnami/kubectl
               command:
               - /bin/sh
               - -c
               - |
                 kubectl scale deployment api-gateway --replicas=3 -n production
                 kubectl scale deployment ride-service --replicas=5 -n production
   ```

3. **Right-size Resources**:
   ```bash
   # Check actual resource usage
   kubectl top pods -n production --sort-by=cpu
   kubectl top pods -n production --sort-by=memory

   # Use Vertical Pod Autoscaler recommendations
   kubectl get vpa -n production
   ```

### Cost Alerts

```bash
# Set up Azure cost alerts
az consumption budget create \
  --budget-name "RideFlow-Prod-Monthly" \
  --amount 10000 \
  --category Cost \
  --resource-group rideflow-prod \
  --time-grain Monthly \
  --start-date 2024-01-01 \
  --end-date 2025-12-31
```

---

## Automated Scaling Configuration

### Horizontal Pod Autoscaler (HPA)

**Standard HPA Configuration**:
```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: api-gateway-hpa
  namespace: production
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

### Custom Metrics Scaling

**Scale on Request Queue Depth**:
```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: ride-service-hpa
  namespace: production
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: ride-service
  minReplicas: 5
  maxReplicas: 50
  metrics:
  - type: External
    external:
      metric:
        name: azure_servicebus_queue_message_count
        selector:
          matchLabels:
            queue_name: ride-requests
      target:
        type: AverageValue
        averageValue: 100
```

### Cluster Autoscaler Configuration

```bash
# View cluster autoscaler status
kubectl -n kube-system logs -l app=cluster-autoscaler --tail=100

# Update autoscaler parameters
az aks update \
  --resource-group rideflow-prod \
  --name rideflow-aks \
  --cluster-autoscaler-profile \
    scale-down-delay-after-add=10m \
    scale-down-unneeded-time=10m \
    max-graceful-termination-sec=600
```

### KEDA (Kubernetes Event-Driven Autoscaling)

**Install KEDA**:
```bash
helm repo add kedacore https://kedacore.github.io/charts
helm install keda kedacore/keda --namespace keda --create-namespace
```

**KEDA ScaledObject Example**:
```yaml
apiVersion: keda.sh/v1alpha1
kind: ScaledObject
metadata:
  name: notification-scaler
  namespace: production
spec:
  scaleTargetRef:
    name: notification-service
  minReplicaCount: 2
  maxReplicaCount: 20
  triggers:
  - type: azure-servicebus
    metadata:
      queueName: notifications
      messageCount: "50"
      connectionFromEnv: SERVICEBUS_CONNECTION_STRING
```

---

## Scaling Checklist

### Pre-Scaling

- [ ] Identify the bottleneck (CPU, memory, IO, network)
- [ ] Verify current resource utilization
- [ ] Check for downstream dependency capacity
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

## Appendix: Quick Reference

### Emergency Scale Commands

```bash
# Emergency scale-up all critical services
kubectl scale deployment api-gateway -n production --replicas=15
kubectl scale deployment ride-service -n production --replicas=30
kubectl scale deployment matching-service -n production --replicas=20
kubectl scale deployment payment-service -n production --replicas=10

# Emergency node scale-up
az aks scale \
  --resource-group rideflow-prod \
  --name rideflow-aks \
  --node-count 15 \
  --nodepool-name default
```

### Monitoring Commands

```bash
# Watch HPA status
kubectl get hpa -n production -w

# View resource usage
kubectl top pods -n production --sort-by=cpu
kubectl top nodes

# Check pending pods (might need more nodes)
kubectl get pods -n production | grep Pending
```

---

## Document Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2024-12-28 | Platform Team | Initial version |
