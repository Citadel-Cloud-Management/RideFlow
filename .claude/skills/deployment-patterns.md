# EKS Deployment Patterns

> Deployment strategies and Kubernetes patterns for RideFlow services on AWS EKS.

## Blue/Green Deployment

### Strategy

Route traffic between two identical environments (blue = current, green = new). Switch at the ALB/ingress level for instant rollback.

```yaml
# helm/templates/deployment-blue.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: {{ .Values.service.name }}-blue
  labels:
    app: {{ .Values.service.name }}
    slot: blue
spec:
  replicas: {{ .Values.replicaCount }}
  selector:
    matchLabels:
      app: {{ .Values.service.name }}
      slot: blue
  template:
    metadata:
      labels:
        app: {{ .Values.service.name }}
        slot: blue
    spec:
      containers:
        - name: {{ .Values.service.name }}
          image: "{{ .Values.image.repository }}:{{ .Values.image.blueTag }}"
          ports:
            - containerPort: {{ .Values.containerPort }}
---
# Service pointing to active slot
apiVersion: v1
kind: Service
metadata:
  name: {{ .Values.service.name }}
spec:
  selector:
    app: {{ .Values.service.name }}
    slot: {{ .Values.activeSlot }}  # "blue" or "green"
  ports:
    - port: 80
      targetPort: {{ .Values.containerPort }}
```

### Blue/Green Switch Script

```bash
#!/bin/bash
# Switch traffic from blue to green (or vice versa)
NAMESPACE="rideflow"
SERVICE="$1"
TARGET_SLOT="$2"  # "blue" or "green"

kubectl patch service "$SERVICE" -n "$NAMESPACE" \
  -p "{\"spec\":{\"selector\":{\"slot\":\"$TARGET_SLOT\"}}}"

echo "Traffic switched to $TARGET_SLOT for $SERVICE"
```

## Canary Deployment

### Ingress-Based Canary (AWS ALB)

```yaml
# Primary ingress (90% traffic)
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: ride-service
  annotations:
    kubernetes.io/ingress.class: alb
spec:
  rules:
    - host: api.rideflow.io
      http:
        paths:
          - path: /api/v1/rides
            pathType: Prefix
            backend:
              service:
                name: ride-service-stable
                port:
                  number: 80
---
# Canary ingress (10% traffic)
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: ride-service-canary
  annotations:
    kubernetes.io/ingress.class: alb
    alb.ingress.kubernetes.io/actions.weighted-routing: |
      {
        "type": "forward",
        "forwardConfig": {
          "targetGroups": [
            { "serviceName": "ride-service-stable", "servicePort": 80, "weight": 90 },
            { "serviceName": "ride-service-canary", "servicePort": 80, "weight": 10 }
          ]
        }
      }
spec:
  rules:
    - host: api.rideflow.io
      http:
        paths:
          - path: /api/v1/rides
            pathType: Prefix
            backend:
              service:
                name: weighted-routing
                port:
                  name: use-annotation
```

### Canary Promotion Script

```bash
#!/bin/bash
SERVICE="$1"
CANARY_IMAGE="$2"
NAMESPACE="rideflow"

# Phase 1: Deploy canary (10%)
echo "Deploying canary at 10%..."
helm upgrade "$SERVICE-canary" ./helm/"$SERVICE" \
  --namespace "$NAMESPACE" \
  --set image.tag="$CANARY_IMAGE" \
  --set replicaCount=1

sleep 60  # Observe metrics

# Phase 2: Check error rate
ERROR_RATE=$(kubectl exec -n monitoring prometheus-0 -- \
  promql "rate(http_requests_total{service='$SERVICE-canary',status=~'5..'}[5m])" \
  | jq '.value')

if (( $(echo "$ERROR_RATE > 0.01" | bc -l) )); then
  echo "Canary error rate too high ($ERROR_RATE). Rolling back..."
  helm rollback "$SERVICE-canary" -n "$NAMESPACE"
  exit 1
fi

# Phase 3: Promote to stable
echo "Promoting canary to stable..."
helm upgrade "$SERVICE" ./helm/"$SERVICE" \
  --namespace "$NAMESPACE" \
  --set image.tag="$CANARY_IMAGE"

# Phase 4: Remove canary
helm uninstall "$SERVICE-canary" -n "$NAMESPACE"
echo "Canary promoted successfully"
```

## Rolling Update Configuration

```yaml
# deployment.yaml
spec:
  replicas: 3
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxUnavailable: 0       # Never reduce below desired count
      maxSurge: 1             # Add one pod at a time
  minReadySeconds: 30         # Wait 30s after ready before continuing
  progressDeadlineSeconds: 300 # Fail if not complete in 5 min
  template:
    spec:
      terminationGracePeriodSeconds: 60
      containers:
        - name: app
          lifecycle:
            preStop:
              exec:
                command: ["/bin/sh", "-c", "sleep 15"]  # Drain connections
```

## Horizontal Pod Autoscaler (HPA)

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: ride-service-hpa
  namespace: rideflow
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: ride-service
  minReplicas: 2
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
    - type: Pods
      pods:
        metric:
          name: http_requests_per_second
        target:
          type: AverageValue
          averageValue: "100"
  behavior:
    scaleUp:
      stabilizationWindowSeconds: 60
      policies:
        - type: Pods
          value: 4
          periodSeconds: 60
        - type: Percent
          value: 100
          periodSeconds: 60
      selectPolicy: Max
    scaleDown:
      stabilizationWindowSeconds: 300
      policies:
        - type: Pods
          value: 1
          periodSeconds: 120
      selectPolicy: Min
```

## Resource Limits

### Per-Service Guidelines

| Service | CPU Request | CPU Limit | Memory Request | Memory Limit |
|---------|------------|-----------|---------------|-------------|
| api-gateway | 200m | 1000m | 256Mi | 512Mi |
| auth-service | 100m | 500m | 256Mi | 512Mi |
| ride-service | 200m | 1000m | 512Mi | 1Gi |
| payment-service | 100m | 500m | 256Mi | 512Mi |
| driver-service | 200m | 1000m | 512Mi | 1Gi |
| notification-service | 100m | 500m | 256Mi | 512Mi |
| admin-service | 100m | 500m | 256Mi | 512Mi |
| analytics-service | 200m | 1000m | 512Mi | 1Gi |

### Resource Quota per Namespace

```yaml
apiVersion: v1
kind: ResourceQuota
metadata:
  name: rideflow-quota
  namespace: rideflow
spec:
  hard:
    requests.cpu: "8"
    requests.memory: 16Gi
    limits.cpu: "16"
    limits.memory: 32Gi
    pods: "100"
    services: "20"
```

## Health Probes

```yaml
# Comprehensive probe configuration
containers:
  - name: ride-service
    ports:
      - containerPort: 3000

    # Startup: allow up to 5 * 30 = 150 seconds for initial startup
    startupProbe:
      httpGet:
        path: /health
        port: 3000
      initialDelaySeconds: 5
      periodSeconds: 5
      failureThreshold: 30

    # Readiness: should this pod receive traffic?
    readinessProbe:
      httpGet:
        path: /health/ready
        port: 3000
      initialDelaySeconds: 0
      periodSeconds: 5
      timeoutSeconds: 3
      failureThreshold: 3
      successThreshold: 1

    # Liveness: should this pod be restarted?
    livenessProbe:
      httpGet:
        path: /health/live
        port: 3000
      initialDelaySeconds: 0
      periodSeconds: 10
      timeoutSeconds: 5
      failureThreshold: 3
      successThreshold: 1
```

### Health Endpoint Implementation

```typescript
// src/routes/health.ts
router.get('/health/ready', async (_req, res) => {
  // Check all dependencies
  const dbOk = await checkDatabase();
  const redisOk = await checkRedis();
  const kafkaOk = await checkKafka();

  if (dbOk && redisOk && kafkaOk) {
    res.status(200).json({ status: 'ready' });
  } else {
    res.status(503).json({ status: 'not_ready', db: dbOk, redis: redisOk, kafka: kafkaOk });
  }
});

router.get('/health/live', (_req, res) => {
  // Only check if the process is alive, not dependencies
  res.status(200).json({ status: 'alive', uptime: process.uptime() });
});
```

## Deployment Checklist

1. All tests pass (unit + integration)
2. Container image scanned with Trivy (no HIGH/CRITICAL)
3. Staging smoke tests pass
4. Database migrations applied
5. Feature flags configured
6. Monitoring dashboards ready
7. Rollback plan documented
8. On-call engineer notified
9. Deploy tag created
10. Post-deploy health checks pass
