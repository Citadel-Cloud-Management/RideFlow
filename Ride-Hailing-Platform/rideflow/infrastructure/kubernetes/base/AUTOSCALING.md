# RideFlow Kubernetes Autoscaling Configuration

This document describes the Horizontal Pod Autoscaler (HPA), pod anti-affinity, topology spread, and resource quota configurations for the RideFlow platform.

## Table of Contents

- [Overview](#overview)
- [Service Criticality Tiers](#service-criticality-tiers)
- [Horizontal Pod Autoscaler (HPA)](#horizontal-pod-autoscaler-hpa)
- [Pod Anti-Affinity Rules](#pod-anti-affinity-rules)
- [Topology Spread Constraints](#topology-spread-constraints)
- [Resource Quotas](#resource-quotas)
- [Priority Classes](#priority-classes)
- [Configuration Files](#configuration-files)
- [Usage](#usage)
- [Monitoring](#monitoring)
- [Troubleshooting](#troubleshooting)

## Overview

The RideFlow platform uses Kubernetes autoscaling and scheduling features to ensure high availability, efficient resource utilization, and fault tolerance. The configuration is designed to:

- Scale services automatically based on CPU and memory utilization
- Spread pods across nodes and availability zones
- Prevent resource exhaustion with namespace quotas
- Prioritize critical workloads during resource contention

## Service Criticality Tiers

Services are categorized into three tiers based on their criticality to the platform:

### Critical Tier

Core services essential for platform operation. Downtime directly impacts users.

| Service | Min Replicas | Max Replicas | Description |
|---------|--------------|--------------|-------------|
| api-gateway | 3 | 20 | Primary entry point for all API requests |
| auth-service | 3 | 20 | Authentication and authorization |
| ride-service | 3 | 20 | Core ride management and real-time tracking |
| payment-service | 3 | 20 | Payment processing and transactions |

### High Tier

Important services that significantly impact user experience.

| Service | Min Replicas | Max Replicas | Description |
|---------|--------------|--------------|-------------|
| matching-service | 2 | 15 | Driver-rider matching algorithm |
| pricing-service | 2 | 15 | Dynamic pricing calculations |
| notification-service | 2 | 15 | Push notifications and alerts |

### Medium Tier

Supporting services that can tolerate brief disruptions.

| Service | Min Replicas | Max Replicas | Description |
|---------|--------------|--------------|-------------|
| user-service | 2 | 10 | User profile management |
| driver-service | 2 | 10 | Driver profile management |
| negotiation-service | 2 | 10 | Fare negotiation |
| pooling-service | 2 | 10 | Ride pooling logic |
| subscription-service | 2 | 10 | Subscription management |
| loyalty-service | 2 | 10 | Loyalty rewards |
| admin-service | 2 | 10 | Admin dashboard backend |
| driver-finance-service | 2 | 10 | Driver earnings and payouts |
| ai-service | 2 | 10 | AI/ML predictions |
| analytics-service | 2 | 10 | Analytics and reporting |
| maps-service | 2 | 10 | Maps and routing |
| safety-service | 2 | 10 | Safety features |
| sustainability-service | 2 | 10 | Carbon footprint tracking |

## Horizontal Pod Autoscaler (HPA)

### Configuration

All HPAs use the `autoscaling/v2` API with the following thresholds:

- **CPU Target**: 70% average utilization
- **Memory Target**: 80% average utilization

### Scaling Behavior

#### Scale Up

- **Stabilization Window**: 0 seconds (immediate scale-up)
- **Policies**:
  - Scale by 100% of current replicas every 15 seconds
  - Scale by 4 pods every 15 seconds
  - Uses `Max` policy (whichever adds more pods)

#### Scale Down

- **Stabilization Window**: 300 seconds (5 minutes)
- **Policies**:
  - Scale down by 10% every 60 seconds
  - Scale down by 2 pods every 60 seconds
  - Uses `Min` policy (conservative scale-down)

### Custom Metrics

Some services use additional custom metrics:

| Service | Custom Metric | Target |
|---------|--------------|--------|
| ride-service | websocket_connections | 1000 average per pod |
| notification-service | notification_queue_depth | 100 average per pod |

### HPA Configuration Example

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: api-gateway-hpa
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
    scaleUp:
      stabilizationWindowSeconds: 0
```

## Pod Anti-Affinity Rules

### Critical Tier (Strict Anti-Affinity)

- **Required**: Pods must not be co-located on the same node
- **Preferred**: Pods should spread across availability zones (weight: 100)

```yaml
affinity:
  podAntiAffinity:
    requiredDuringSchedulingIgnoredDuringExecution:
      - labelSelector:
          matchLabels:
            app: api-gateway
        topologyKey: kubernetes.io/hostname
    preferredDuringSchedulingIgnoredDuringExecution:
      - weight: 100
        podAffinityTerm:
          labelSelector:
            matchLabels:
              app: api-gateway
          topologyKey: topology.kubernetes.io/zone
```

### High Tier (Strong Anti-Affinity)

- **Required**: Pods must not be co-located on the same node
- **Preferred**: Pods should spread across zones (weight: 80)

### Medium Tier (Standard Anti-Affinity)

- **Preferred**: Pods should not be co-located on the same node (weight: 100)
- **Preferred**: Pods should spread across zones (weight: 50)

## Topology Spread Constraints

### Critical Services

```yaml
topologySpreadConstraints:
  - maxSkew: 1
    topologyKey: topology.kubernetes.io/zone
    whenUnsatisfiable: DoNotSchedule
    labelSelector:
      matchLabels:
        app: api-gateway
  - maxSkew: 1
    topologyKey: kubernetes.io/hostname
    whenUnsatisfiable: ScheduleAnyway
    labelSelector:
      matchLabels:
        app: api-gateway
```

### Node Affinity

Production workloads are configured to:
- **Avoid**: Spot/preemptible instances
- **Require**: Nodes labeled with `workload-type: production` or `workload-type: general`
- **Prefer**: Nodes labeled with `workload-type: production`

## Resource Quotas

### Production Environment

| Resource | Request Limit | Limit |
|----------|---------------|-------|
| CPU | 200 cores | 400 cores |
| Memory | 400Gi | 800Gi |
| Pods | 500 | - |
| Services | 100 | - |
| Load Balancers | 5 | - |
| Storage | 500Gi | - |

### Staging Environment

| Resource | Request Limit | Limit |
|----------|---------------|-------|
| CPU | 100 cores | 200 cores |
| Memory | 200Gi | 400Gi |
| Pods | 250 | - |
| Services | 50 | - |
| Load Balancers | 3 | - |
| Storage | 200Gi | - |

### Development Environment

| Resource | Request Limit | Limit |
|----------|---------------|-------|
| CPU | 50 cores | 100 cores |
| Memory | 100Gi | 200Gi |
| Pods | 100 | - |
| Services | 30 | - |
| Load Balancers | 2 | - |
| Storage | 100Gi | - |

### Container Limit Ranges

| Environment | Default CPU | Default Memory | Max CPU | Max Memory |
|-------------|-------------|----------------|---------|------------|
| Production | 500m | 512Mi | 4 | 8Gi |
| Staging | 250m | 256Mi | 2 | 4Gi |
| Development | 200m | 256Mi | 1 | 2Gi |

## Priority Classes

| Priority Class | Value | Preemption | Description |
|----------------|-------|------------|-------------|
| rideflow-critical | 1,000,000 | Yes | Core services (gateway, auth, ride, payment) |
| rideflow-high | 750,000 | Yes | Important services (matching, pricing, notification) |
| rideflow-medium | 500,000 | Yes | Standard services |
| rideflow-low | 250,000 | No | Background services |

## Configuration Files

| File | Description |
|------|-------------|
| `base/hpa.yaml` | HPA configurations for all 20 services |
| `base/resource-quotas.yaml` | Namespace quotas and limit ranges |
| `overlays/production/anti-affinity-patches.yaml` | Production anti-affinity rules |
| `overlays/production/kustomization.yaml` | Production overlay with HPA patches |

## Usage

### Apply Base Configuration

```bash
kubectl apply -k infrastructure/kubernetes/base/
```

### Apply Production Configuration

```bash
kubectl apply -k infrastructure/kubernetes/overlays/production/
```

### View HPA Status

```bash
# View all HPAs
kubectl get hpa -n rideflow

# Watch HPA scaling
kubectl get hpa -n rideflow -w

# Describe specific HPA
kubectl describe hpa api-gateway-hpa -n rideflow
```

### View Resource Quotas

```bash
# View quota usage
kubectl describe resourcequota -n rideflow

# View limit ranges
kubectl describe limitrange -n rideflow
```

## Monitoring

### Prometheus Metrics

The following metrics are available for monitoring autoscaling:

```promql
# Current replicas vs desired
kube_deployment_status_replicas{namespace="rideflow"}
kube_deployment_spec_replicas{namespace="rideflow"}

# HPA scaling activity
kube_horizontalpodautoscaler_status_current_replicas
kube_horizontalpodautoscaler_status_desired_replicas

# Resource utilization
container_cpu_usage_seconds_total
container_memory_usage_bytes
```

### Grafana Dashboards

Import the following dashboards for monitoring:
- Kubernetes / Compute Resources / Namespace (Pods)
- Kubernetes / Compute Resources / Namespace (Workloads)
- HPA Status Dashboard

## Troubleshooting

### HPA Not Scaling

1. Check if metrics-server is running:
   ```bash
   kubectl get deployment metrics-server -n kube-system
   ```

2. Verify metrics are available:
   ```bash
   kubectl top pods -n rideflow
   ```

3. Check HPA conditions:
   ```bash
   kubectl describe hpa <hpa-name> -n rideflow
   ```

### Pods Not Spreading Across Nodes

1. Verify node labels:
   ```bash
   kubectl get nodes --show-labels
   ```

2. Check topology zone labels:
   ```bash
   kubectl get nodes -L topology.kubernetes.io/zone
   ```

3. Review pod scheduling events:
   ```bash
   kubectl get events -n rideflow --field-selector reason=FailedScheduling
   ```

### Resource Quota Exceeded

1. Check current usage:
   ```bash
   kubectl describe resourcequota -n rideflow
   ```

2. Review limit ranges:
   ```bash
   kubectl describe limitrange -n rideflow
   ```

3. Adjust resource requests/limits in deployment specs if needed.

### Priority Class Issues

1. Verify priority classes exist:
   ```bash
   kubectl get priorityclasses | grep rideflow
   ```

2. Check pod priority:
   ```bash
   kubectl get pods -n rideflow -o custom-columns=NAME:.metadata.name,PRIORITY:.spec.priority
   ```

## Best Practices

1. **Monitor HPA Events**: Set up alerts for frequent scale-up/down events which may indicate instability.

2. **Gradual Rollouts**: When changing HPA configurations, apply changes gradually and monitor impact.

3. **Test in Staging**: Always test autoscaling configurations in staging before production.

4. **Review Regularly**: Periodically review HPA metrics and adjust thresholds based on actual usage patterns.

5. **Document Changes**: Update this document when making changes to autoscaling configuration.
