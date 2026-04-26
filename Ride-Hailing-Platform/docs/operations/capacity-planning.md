# Capacity Planning Guide

## Document Information

| Field | Value |
|-------|-------|
| Version | 1.0 |
| Last Updated | 2025-01-04 |
| Owner | Platform Engineering Team |
| Review Cycle | Quarterly |
| Classification | Internal |

---

## Overview

This document provides guidelines for capacity planning, resource forecasting, and scaling strategies for the RideFlow platform. Proper capacity planning ensures the platform can handle growth while maintaining performance SLOs.

---

## Current Capacity Baseline

### Compute Resources (Production)

| Resource | Current | Peak Usage | Headroom |
|----------|---------|------------|----------|
| EKS Nodes | 10 nodes (m5.xlarge) | 65% | 35% |
| Total vCPU | 40 vCPU | 26 vCPU | 14 vCPU |
| Total Memory | 160 GB | 104 GB | 56 GB |
| Pod Count | 150 pods | 150 | 250 max |

### Database Resources

| Resource | Current | Peak Usage | Headroom |
|----------|---------|------------|----------|
| RDS Instance | db.r5.2xlarge | 45% CPU | 55% |
| RDS Storage | 500 GB | 320 GB | 180 GB |
| RDS IOPS | 10,000 | 6,000 | 4,000 |
| RDS Connections | 500 max | 180 | 320 |

### Cache Resources

| Resource | Current | Peak Usage | Headroom |
|----------|---------|------------|----------|
| ElastiCache | cache.r5.xlarge | 55% memory | 45% |
| Redis Memory | 26 GB | 14 GB | 12 GB |
| Redis Connections | 10,000 | 3,500 | 6,500 |

### Storage Resources

| Resource | Current | Capacity | Growth/Month |
|----------|---------|----------|--------------|
| S3 (Assets) | 50 GB | Unlimited | 5 GB |
| S3 (Logs) | 200 GB | Unlimited | 50 GB |
| S3 (Backups) | 100 GB | Unlimited | 20 GB |

---

## Capacity Metrics and Thresholds

### Warning Thresholds (Plan Expansion)

| Metric | Warning Threshold | Action |
|--------|-------------------|--------|
| Node CPU | > 60% sustained | Plan node addition |
| Node Memory | > 70% sustained | Plan node addition |
| Database CPU | > 60% sustained | Plan instance upgrade |
| Database Storage | > 70% used | Expand storage |
| Database Connections | > 70% of max | Optimize or upgrade |
| Cache Memory | > 70% used | Plan cache upgrade |

### Critical Thresholds (Immediate Action)

| Metric | Critical Threshold | Action |
|--------|-------------------|--------|
| Node CPU | > 80% | Scale immediately |
| Node Memory | > 85% | Scale immediately |
| Database CPU | > 80% | Scale immediately |
| Database Storage | > 85% | Expand immediately |
| Cache Memory | > 85% | Evict or upgrade |

### Prometheus Alerts for Capacity

```yaml
groups:
  - name: capacity-alerts
    rules:
      - alert: NodeCPUCapacityWarning
        expr: |
          (1 - avg by (node) (rate(node_cpu_seconds_total{mode="idle"}[5m]))) > 0.6
        for: 30m
        labels:
          severity: warning
          team: platform
        annotations:
          summary: "Node {{ $labels.node }} CPU above 60%"
          description: "Plan to add nodes to cluster"

      - alert: NodeMemoryCapacityWarning
        expr: |
          (node_memory_MemTotal_bytes - node_memory_MemAvailable_bytes) /
          node_memory_MemTotal_bytes > 0.7
        for: 30m
        labels:
          severity: warning
          team: platform
        annotations:
          summary: "Node {{ $labels.node }} memory above 70%"

      - alert: DatabaseStorageWarning
        expr: |
          (rds_storage_used_bytes / rds_storage_total_bytes) > 0.7
        for: 1h
        labels:
          severity: warning
          team: dba
        annotations:
          summary: "Database storage at {{ $value | humanizePercentage }}"

      - alert: PodCapacityWarning
        expr: |
          sum(kube_pod_info{namespace="rideflow"}) /
          sum(kube_node_status_allocatable{resource="pods"}) > 0.7
        for: 30m
        labels:
          severity: warning
          team: platform
        annotations:
          summary: "Pod capacity at {{ $value | humanizePercentage }}"
```

---

## Traffic Patterns and Projections

### Daily Traffic Pattern

```
                   Peak Hours (7AM-9AM, 5PM-8PM)
                          ▲
Traffic     ███████       │       ███████████
Level    ██████████████   │    ██████████████████
        ████████████████  │  ████████████████████
       ██████████████████ │ ██████████████████████
      ────────────────────┼──────────────────────────
      12AM  4AM  8AM  12PM  4PM  8PM  12AM

Peak traffic: 3-4x baseline
Night traffic: 0.3x baseline
```

### Weekly Pattern

| Day | Traffic vs Baseline | Notes |
|-----|---------------------|-------|
| Monday | 1.0x | Normal |
| Tuesday | 1.0x | Normal |
| Wednesday | 1.0x | Normal |
| Thursday | 1.1x | Slightly higher |
| Friday | 1.3x | Weekend starts |
| Saturday | 1.4x | Peak weekend |
| Sunday | 1.2x | Weekend |

### Growth Projections

| Metric | Current | 6 Months | 12 Months | 24 Months |
|--------|---------|----------|-----------|-----------|
| Daily Rides | 10,000 | 15,000 | 25,000 | 50,000 |
| Peak RPS | 200 | 300 | 500 | 1,000 |
| Active Users | 50,000 | 80,000 | 150,000 | 300,000 |
| Active Drivers | 5,000 | 8,000 | 15,000 | 30,000 |
| Data Size | 500 GB | 800 GB | 1.5 TB | 3 TB |

---

## Resource Sizing Guidelines

### Service Scaling Recommendations

| Service | Base Replicas | Per 100 RPS | Max Replicas | Resource/Pod |
|---------|---------------|-------------|--------------|--------------|
| api-gateway | 3 | +2 | 20 | 1 CPU, 2GB |
| auth-service | 2 | +1 | 10 | 0.5 CPU, 1GB |
| ride-service | 3 | +2 | 25 | 1 CPU, 2GB |
| matching-service | 3 | +2 | 20 | 1 CPU, 2GB |
| payment-service | 2 | +1 | 15 | 0.5 CPU, 1GB |
| notification-service | 2 | +1 | 10 | 0.5 CPU, 1GB |
| driver-service | 2 | +1 | 15 | 0.5 CPU, 1GB |

### Database Sizing Guide

| Daily Rides | RDS Instance | Storage | Read Replicas |
|-------------|--------------|---------|---------------|
| < 10,000 | db.r5.xlarge | 500 GB | 0 |
| 10,000-25,000 | db.r5.2xlarge | 1 TB | 1 |
| 25,000-50,000 | db.r5.4xlarge | 2 TB | 2 |
| 50,000-100,000 | db.r5.8xlarge | 4 TB | 3 |
| > 100,000 | db.r5.12xlarge | 8 TB | 4+ |

### Cache Sizing Guide

| Concurrent Users | ElastiCache | Memory | Nodes |
|------------------|-------------|--------|-------|
| < 10,000 | cache.r5.large | 13 GB | 2 |
| 10,000-50,000 | cache.r5.xlarge | 26 GB | 2 |
| 50,000-100,000 | cache.r5.2xlarge | 52 GB | 3 |
| > 100,000 | cache.r5.4xlarge | 104 GB | 3+ |

---

## Scaling Procedures

### Horizontal Pod Autoscaler (HPA) Configuration

```yaml
# Already configured for all services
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
    scaleUp:
      stabilizationWindowSeconds: 60
      policies:
        - type: Percent
          value: 100
          periodSeconds: 60
    scaleDown:
      stabilizationWindowSeconds: 300
      policies:
        - type: Percent
          value: 10
          periodSeconds: 60
```

### Cluster Autoscaler / Karpenter

```yaml
# Karpenter Provisioner
apiVersion: karpenter.sh/v1alpha5
kind: Provisioner
metadata:
  name: default
spec:
  requirements:
    - key: karpenter.sh/capacity-type
      operator: In
      values: ["on-demand", "spot"]
    - key: kubernetes.io/arch
      operator: In
      values: ["amd64"]
    - key: node.kubernetes.io/instance-type
      operator: In
      values: ["m5.xlarge", "m5.2xlarge", "m5.4xlarge"]
  limits:
    resources:
      cpu: 1000
      memory: 4000Gi
  provider:
    subnetSelector:
      karpenter.sh/discovery: rideflow-prod
    securityGroupSelector:
      karpenter.sh/discovery: rideflow-prod
  ttlSecondsAfterEmpty: 300
```

### Database Scaling Procedure

```bash
#!/bin/bash
# scripts/scale-database.sh

NEW_INSTANCE_CLASS="$1"
APPLY_IMMEDIATELY="${2:-false}"

echo "Scaling RDS to $NEW_INSTANCE_CLASS"
echo "Apply immediately: $APPLY_IMMEDIATELY"

# Create pre-scaling snapshot
echo "Creating snapshot..."
aws rds create-db-snapshot \
  --db-instance-identifier rideflow-db-prod \
  --db-snapshot-identifier "pre-scale-$(date +%Y%m%d-%H%M%S)"

# Modify instance
echo "Modifying instance class..."
aws rds modify-db-instance \
  --db-instance-identifier rideflow-db-prod \
  --db-instance-class "$NEW_INSTANCE_CLASS" \
  --apply-immediately "$APPLY_IMMEDIATELY"

# Wait for modification
echo "Waiting for modification to complete..."
aws rds wait db-instance-available \
  --db-instance-identifier rideflow-db-prod

echo "Scaling complete!"
aws rds describe-db-instances \
  --db-instance-identifier rideflow-db-prod \
  --query 'DBInstances[0].{Class:DBInstanceClass,Status:DBInstanceStatus}'
```

### Cache Scaling Procedure

```bash
#!/bin/bash
# scripts/scale-cache.sh

NEW_NODE_TYPE="$1"

echo "Scaling ElastiCache to $NEW_NODE_TYPE"

# Modify replication group
aws elasticache modify-replication-group \
  --replication-group-id rideflow-redis \
  --cache-node-type "$NEW_NODE_TYPE" \
  --apply-immediately

# Monitor progress
echo "Monitoring scaling progress..."
while true; do
  STATUS=$(aws elasticache describe-replication-groups \
    --replication-group-id rideflow-redis \
    --query 'ReplicationGroups[0].Status' --output text)

  echo "Status: $STATUS"

  if [ "$STATUS" == "available" ]; then
    echo "Scaling complete!"
    break
  fi

  sleep 30
done
```

---

## Capacity Planning Calendar

### Quarterly Review Checklist

```
[ ] Current Capacity Assessment
    [ ] Review current resource utilization
    [ ] Identify bottlenecks
    [ ] Document growth since last quarter

[ ] Growth Analysis
    [ ] Review traffic growth trends
    [ ] Analyze user growth
    [ ] Project next quarter needs

[ ] Cost Analysis
    [ ] Current infrastructure costs
    [ ] Projected costs with growth
    [ ] Cost optimization opportunities

[ ] Scaling Plan
    [ ] Resources to be scaled
    [ ] Timeline for scaling
    [ ] Budget approval if needed

[ ] Documentation Updates
    [ ] Update capacity baseline
    [ ] Update sizing guidelines
    [ ] Update runbooks
```

### Event-Based Planning

| Event Type | Lead Time | Capacity Increase | Duration |
|------------|-----------|-------------------|----------|
| Holiday Peak | 2 weeks | 2x | 1 week |
| Marketing Campaign | 1 week | 1.5x | Campaign duration |
| New Market Launch | 1 month | 1.5x (new region) | Ongoing |
| Major Feature Release | 2 weeks | 1.3x | 1 week |
| Sports Event | 1 week | 1.5x (local) | Event duration |

### Pre-Event Scaling Script

```bash
#!/bin/bash
# scripts/pre-event-scaling.sh

EVENT_NAME="$1"
SCALE_FACTOR="${2:-1.5}"

echo "Pre-event scaling for: $EVENT_NAME"
echo "Scale factor: ${SCALE_FACTOR}x"

# Scale up min replicas
for deployment in api-gateway ride-service matching-service; do
  CURRENT=$(kubectl get hpa $deployment -n rideflow -o jsonpath='{.spec.minReplicas}')
  NEW=$(echo "$CURRENT * $SCALE_FACTOR" | bc | cut -d. -f1)

  echo "Scaling $deployment: $CURRENT -> $NEW min replicas"

  kubectl patch hpa $deployment -n rideflow \
    --type='json' \
    -p="[{\"op\": \"replace\", \"path\": \"/spec/minReplicas\", \"value\": $NEW}]"
done

# Add nodes if needed
CURRENT_NODES=$(kubectl get nodes --no-headers | wc -l)
NEEDED_NODES=$(echo "$CURRENT_NODES * $SCALE_FACTOR" | bc | cut -d. -f1)

if [ "$NEEDED_NODES" -gt "$CURRENT_NODES" ]; then
  echo "Scaling nodes: $CURRENT_NODES -> $NEEDED_NODES"
  # Karpenter will auto-provision, but we can pre-warm
  kubectl scale deployment warmup-pods -n rideflow --replicas=$((NEEDED_NODES * 5))
fi

echo "Pre-event scaling complete"
echo "Remember to run post-event scaling after the event!"
```

---

## Cost Optimization

### Reserved Capacity Recommendations

| Resource | Current Spend | RI/SP Savings | Recommendation |
|----------|---------------|---------------|----------------|
| EKS Nodes | $X,XXX/mo | 30-40% | 3-year Compute SP for baseline |
| RDS | $X,XXX/mo | 40-50% | 1-year Reserved for prod |
| ElastiCache | $XXX/mo | 35-45% | 1-year Reserved |

### Right-Sizing Analysis

```promql
# Find over-provisioned pods (using < 30% of requested CPU)
(
  sum by (pod) (rate(container_cpu_usage_seconds_total[5m])) /
  sum by (pod) (kube_pod_container_resource_requests{resource="cpu"})
) < 0.3

# Find over-provisioned pods (using < 30% of requested memory)
(
  sum by (pod) (container_memory_working_set_bytes) /
  sum by (pod) (kube_pod_container_resource_requests{resource="memory"})
) < 0.3
```

### Spot Instance Usage

| Workload | Spot Eligible | Savings | Risk |
|----------|---------------|---------|------|
| Background jobs | Yes | 60-70% | Low (retriable) |
| Analytics | Yes | 60-70% | Low (batch) |
| Dev/Staging | Yes | 60-70% | Low |
| Production services | Mixed | 40-50% | Medium |
| Stateful services | No | N/A | High |

---

## Disaster Capacity

### DR Region Capacity

| Resource | Primary | DR (Warm) | DR (Active) |
|----------|---------|-----------|-------------|
| EKS Nodes | 10 | 3 | 10 |
| Pod Replicas | 100% | 10% | 100% |
| RDS | Multi-AZ | Read Replica | Promoted |
| ElastiCache | Cluster | Single Node | Cluster |

### Capacity for Failover

```bash
#!/bin/bash
# scripts/dr-capacity-check.sh

echo "DR Region Capacity Check"
echo "========================"

# Check DR cluster has capacity
DR_NODES=$(kubectl --context rideflow-dr get nodes --no-headers | wc -l)
DR_CPU=$(kubectl --context rideflow-dr top nodes --no-headers | awk '{sum += $3} END {print sum}')
DR_MEM=$(kubectl --context rideflow-dr top nodes --no-headers | awk '{sum += $5} END {print sum}')

echo "DR Nodes: $DR_NODES"
echo "DR CPU Usage: $DR_CPU%"
echo "DR Memory Usage: $DR_MEM%"

# Calculate needed capacity
PROD_PODS=$(kubectl --context rideflow-prod get pods -n rideflow --no-headers | wc -l)
echo "Production pods to migrate: $PROD_PODS"

# Check if DR can handle
if [ "$DR_CPU" -lt 30 ] && [ "$DR_MEM" -lt 40 ]; then
  echo "✅ DR region has sufficient capacity for failover"
else
  echo "⚠️  DR region may need scaling before failover"
fi
```

---

## Capacity Monitoring Dashboard

### Grafana Dashboard

```json
{
  "dashboard": {
    "title": "Capacity Planning",
    "panels": [
      {
        "title": "Cluster CPU Capacity",
        "type": "gauge",
        "targets": [{
          "expr": "1 - avg(rate(node_cpu_seconds_total{mode=\"idle\"}[5m]))"
        }],
        "thresholds": {
          "steps": [
            {"color": "green", "value": 0},
            {"color": "yellow", "value": 0.6},
            {"color": "red", "value": 0.8}
          ]
        }
      },
      {
        "title": "Cluster Memory Capacity",
        "type": "gauge",
        "targets": [{
          "expr": "1 - sum(node_memory_MemAvailable_bytes) / sum(node_memory_MemTotal_bytes)"
        }]
      },
      {
        "title": "Database CPU",
        "type": "gauge",
        "targets": [{
          "expr": "rds_cpu_utilization"
        }]
      },
      {
        "title": "Database Storage",
        "type": "gauge",
        "targets": [{
          "expr": "rds_storage_used_bytes / rds_storage_total_bytes"
        }]
      },
      {
        "title": "Pod Capacity Used",
        "type": "gauge",
        "targets": [{
          "expr": "sum(kube_pod_info{namespace=\"rideflow\"}) / sum(kube_node_status_allocatable{resource=\"pods\"})"
        }]
      },
      {
        "title": "Resource Utilization Trend",
        "type": "timeseries",
        "targets": [
          {"expr": "avg(1 - rate(node_cpu_seconds_total{mode=\"idle\"}[1h]))", "legendFormat": "CPU"},
          {"expr": "1 - avg(node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)", "legendFormat": "Memory"}
        ]
      }
    ]
  }
}
```

---

## Document Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2025-01-04 | Platform Team | Initial capacity planning guide |
