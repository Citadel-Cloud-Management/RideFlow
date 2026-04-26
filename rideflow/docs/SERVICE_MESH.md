# RideFlow Service Mesh Documentation

## Table of Contents
1. [Overview](#overview)
2. [Istio Architecture for RideFlow](#istio-architecture-for-rideflow)
3. [mTLS Configuration](#mtls-configuration)
4. [Traffic Management](#traffic-management)
5. [Authorization Policies](#authorization-policies)
6. [Monitoring with Kiali](#monitoring-with-kiali)
7. [Troubleshooting](#troubleshooting)
8. [Migration Guide](#migration-guide)

---

## Overview

RideFlow uses Istio service mesh to provide:
- **Mutual TLS (mTLS)** for secure service-to-service communication
- **Traffic management** with retries, timeouts, and circuit breakers
- **Authorization policies** for fine-grained access control
- **Observability** with distributed tracing and metrics
- **Gateway management** for external traffic

### Key Components
- **Istio Pilot**: Service discovery and configuration
- **Istio Ingress Gateway**: Entry point for external traffic
- **Istio Egress Gateway**: Controlled external service access
- **Envoy Proxies**: Sidecar proxies for each service
- **Kiali**: Service mesh visualization
- **Jaeger**: Distributed tracing

---

## Istio Architecture for RideFlow

### Architecture Diagram

```
┌─────────────────────────────────────────────────────────────┐
│                      External Traffic                        │
│                  (api.rideflow.com:443)                      │
└──────────────────────────┬──────────────────────────────────┘
                           │
                           v
┌─────────────────────────────────────────────────────────────┐
│                 Istio Ingress Gateway                        │
│              (LoadBalancer - TLS Termination)                │
└──────────────────────────┬──────────────────────────────────┘
                           │
                           v
┌─────────────────────────────────────────────────────────────┐
│                   RideFlow Gateway                           │
│              (Virtual Service Routing)                       │
└──────────────┬────────────────────────────┬─────────────────┘
               │                            │
               v                            v
┌──────────────────────┐      ┌──────────────────────────┐
│   API Gateway        │      │   Direct Service Access  │
│   (Envoy Sidecar)    │      │   (Envoy Sidecar)        │
└──────────┬───────────┘      └──────────┬───────────────┘
           │                              │
           v                              v
┌─────────────────────────────────────────────────────────────┐
│                  RideFlow Microservices                      │
│                                                              │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐   │
│  │  Auth    │  │  User    │  │  Driver  │  │  Ride    │   │
│  │ Service  │  │ Service  │  │ Service  │  │ Service  │   │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘   │
│       │             │              │             │          │
│  ┌────▼─────────────▼──────────────▼─────────────▼─────┐   │
│  │         mTLS Encrypted Communication              │   │
│  │         (STRICT mode - All traffic encrypted)      │   │
│  └─────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────┘
```

### Component Breakdown

#### 1. Istio Control Plane (istio-system namespace)
- **Pilot (Istiod)**: Central configuration and service discovery
- **Resource Limits**:
  - Requests: 100m CPU, 256Mi Memory
  - Limits: 500m CPU, 512Mi Memory
- **Auto-scaling**: Min 1, Max 3 replicas

#### 2. Ingress Gateway
- **Type**: LoadBalancer
- **Ports**: 80 (HTTP - redirects to HTTPS), 443 (HTTPS)
- **Resource Limits**:
  - Requests: 100m CPU, 128Mi Memory
  - Limits: 500m CPU, 256Mi Memory

#### 3. Sidecar Proxies (Envoy)
- **Injection**: Automatic (istio-injection=enabled on rideflow namespace)
- **Resource Limits per sidecar**:
  - Requests: 50m CPU, 64Mi Memory
  - Limits: 200m CPU, 128Mi Memory

#### 4. Egress Gateway
- Enabled for controlled external service access
- Monitors outbound traffic
- Enforces security policies

---

## mTLS Configuration

### Overview
RideFlow implements **STRICT mTLS** across all services in the rideflow namespace, ensuring all inter-service communication is encrypted.

### Configuration Details

#### 1. PeerAuthentication Policy
```yaml
apiVersion: security.istio.io/v1beta1
kind: PeerAuthentication
metadata:
  name: default
  namespace: rideflow
spec:
  mtls:
    mode: STRICT
```

**Modes Available**:
- `STRICT`: Only mTLS traffic accepted (RideFlow uses this)
- `PERMISSIVE`: Both mTLS and plaintext accepted
- `DISABLE`: No mTLS enforcement

#### 2. DestinationRule for mTLS
```yaml
apiVersion: networking.istio.io/v1beta1
kind: DestinationRule
metadata:
  name: default
  namespace: rideflow
spec:
  host: "*.rideflow.svc.cluster.local"
  trafficPolicy:
    tls:
      mode: ISTIO_MUTUAL
```

### mTLS Verification

#### Check mTLS Status
```bash
# Verify mTLS is enabled
istioctl authn tls-check <pod-name> -n rideflow

# Expected output: mTLS status should show "STRICT" for all services
```

#### Test Service-to-Service Communication
```bash
# From inside a pod, test connection
kubectl exec -it <auth-service-pod> -n rideflow -c auth-service -- \
  curl -v http://user-service:3002/health

# Should succeed with mTLS encryption
```

#### View Certificates
```bash
# Check Envoy certificate details
istioctl proxy-config secret <pod-name> -n rideflow
```

### Certificate Rotation
- **Auto-rotation**: Enabled by default
- **Certificate Lifetime**: 24 hours (default)
- **Grace Period**: 12 hours before expiration

### Security Benefits
1. **Encryption**: All traffic encrypted with TLS 1.3
2. **Authentication**: Mutual authentication between services
3. **Identity Verification**: SPIFFE-based service identity
4. **Zero Trust**: No plaintext communication allowed

---

## Traffic Management

### 1. Retries

#### Configuration
```yaml
retries:
  attempts: 3
  perTryTimeout: 2s
  retryOn: connect-failure,refused-stream,unavailable,cancelled,resource-exhausted
```

**Retry Conditions**:
- `connect-failure`: Connection to upstream failed
- `refused-stream`: Upstream refused the stream
- `unavailable`: Service unavailable (503)
- `cancelled`: Request cancelled
- `resource-exhausted`: Rate limit exceeded

#### Best Practices
- Set `perTryTimeout` lower than overall request timeout
- Use exponential backoff (configured in service code)
- Monitor retry metrics to avoid retry storms

### 2. Timeouts

#### Default Timeout Settings
```yaml
# Auth Service Example
http:
- match:
  - uri:
      prefix: /api/v1/auth
  route:
  - destination:
      host: auth-service
  timeout: 10s  # Overall request timeout
  retries:
    perTryTimeout: 2s  # Per-retry timeout
```

#### Timeout Strategy
- **API Gateway → Services**: 10s
- **Inter-service calls**: 5s
- **Database operations**: 3s
- **External APIs**: 15s

### 3. Circuit Breakers

#### Ride Service Circuit Breaker
```yaml
apiVersion: networking.istio.io/v1beta1
kind: DestinationRule
metadata:
  name: ride-service-circuit-breaker
spec:
  host: ride-service
  trafficPolicy:
    connectionPool:
      tcp:
        maxConnections: 100
      http:
        http1MaxPendingRequests: 100
        http2MaxRequests: 1000
        maxRequestsPerConnection: 10
        maxRetries: 3
    outlierDetection:
      consecutive5xxErrors: 5      # Open circuit after 5 errors
      interval: 30s                 # Check every 30s
      baseEjectionTime: 30s         # Eject for 30s minimum
      maxEjectionPercent: 50        # Max 50% of instances ejected
      minHealthPercent: 30          # Keep at least 30% healthy
```

#### Circuit Breaker States
1. **Closed**: Normal operation, traffic flows
2. **Open**: Too many failures, traffic blocked
3. **Half-Open**: Testing if service recovered

#### Monitoring Circuit Breakers
```bash
# View circuit breaker stats
kubectl exec -it <pod-name> -n rideflow -c istio-proxy -- \
  curl localhost:15000/stats | grep outlier_detection
```

### 4. Load Balancing

#### Strategy: LEAST_CONN
```yaml
loadBalancer:
  simple: LEAST_CONN
```

**Available Strategies**:
- `LEAST_CONN`: Route to instance with fewest connections (RideFlow uses this)
- `ROUND_ROBIN`: Distribute evenly across instances
- `RANDOM`: Random selection
- `PASSTHROUGH`: Forward to original destination

### 5. Connection Pool Management

#### Configuration
```yaml
connectionPool:
  tcp:
    maxConnections: 100
  http:
    h2UpgradePolicy: UPGRADE
    http1MaxPendingRequests: 100
    http2MaxRequests: 1000
```

**Benefits**:
- Prevents resource exhaustion
- Manages backend load
- Improves response times

### 6. Rate Limiting

#### Local Rate Limiting (API Gateway)
```yaml
token_bucket:
  max_tokens: 1000          # Burst capacity
  tokens_per_fill: 100      # Refill rate
  fill_interval: 1s         # Refill interval
```

**Effective Rate**: 100 requests/second with burst up to 1000

#### Rate Limit Monitoring
```bash
# Check rate limit stats
kubectl logs -n rideflow <api-gateway-pod> -c istio-proxy | \
  grep rate_limit
```

---

## Authorization Policies

### Security Model: Default Deny

RideFlow implements a **default deny** policy, explicitly allowing only required traffic.

### 1. Default Deny All Policy
```yaml
apiVersion: security.istio.io/v1beta1
kind: AuthorizationPolicy
metadata:
  name: deny-all
  namespace: rideflow
spec:
  {}
```

**Effect**: Blocks all traffic unless explicitly allowed by other policies.

### 2. Allow Ingress Gateway to API Gateway
```yaml
apiVersion: security.istio.io/v1beta1
kind: AuthorizationPolicy
metadata:
  name: allow-api-gateway
spec:
  selector:
    matchLabels:
      app: api-gateway
  rules:
  - from:
    - source:
        principals: ["cluster.local/ns/istio-system/sa/istio-ingressgateway-service-account"]
```

**Purpose**: Allow external traffic through ingress gateway to API gateway.

### 3. Allow Internal Service Communication
```yaml
apiVersion: security.istio.io/v1beta1
kind: AuthorizationPolicy
metadata:
  name: allow-internal
spec:
  rules:
  - from:
    - source:
        namespaces: ["rideflow"]
```

**Purpose**: Services within rideflow namespace can communicate with each other.

### 4. Service-Specific Policies

#### Auth Service Policy
```yaml
apiVersion: security.istio.io/v1beta1
kind: AuthorizationPolicy
metadata:
  name: auth-service-policy
spec:
  selector:
    matchLabels:
      app: auth-service
  rules:
  - from:
    - source:
        principals: ["cluster.local/ns/rideflow/sa/api-gateway"]
  - to:
    - operation:
        methods: ["GET", "POST"]
        paths: ["/api/v1/auth/*", "/health"]
```

**Restrictions**:
- Only API Gateway can call Auth Service
- Only GET and POST methods allowed
- Only specific paths accessible

### Authorization Policy Testing

#### Test Denied Access
```bash
# Try to access auth-service directly (should fail)
kubectl exec -it <ride-service-pod> -n rideflow -- \
  curl http://auth-service:3001/api/v1/auth/login

# Expected: RBAC: access denied
```

#### Test Allowed Access
```bash
# Access through API gateway (should succeed)
kubectl exec -it <api-gateway-pod> -n rideflow -- \
  curl http://auth-service:3001/api/v1/auth/login

# Expected: 200 OK or appropriate auth response
```

### Policy Best Practices
1. **Principle of Least Privilege**: Grant minimum required access
2. **Service Accounts**: Use dedicated service accounts per service
3. **Path-Level Security**: Restrict access to specific endpoints
4. **Method Restrictions**: Allow only necessary HTTP methods
5. **Audit Regularly**: Review and update policies quarterly

---

## Monitoring with Kiali

### Accessing Kiali Dashboard

#### Port Forward Method
```bash
kubectl port-forward svc/kiali -n istio-system 20001:20001
```

Then open: http://localhost:20001

#### Token Authentication
```bash
# Get authentication token
kubectl -n istio-system create token kiali

# Use token to log in to Kiali dashboard
```

### Kiali Features

#### 1. Service Graph
- **View**: Graph view of all services
- **Colors**: Traffic health (green=healthy, red=errors)
- **Arrows**: Request flow and direction
- **Metrics**: Request rate, error rate, latency

**Navigation**: Graph → Select "rideflow" namespace → Display options

#### 2. Traffic Metrics
- **Request Volume**: Requests per second
- **Success Rate**: Percentage of successful requests
- **Duration**: P50, P95, P99 latencies
- **Error Rate**: 4xx and 5xx errors

#### 3. Distributed Tracing
- **Integration**: Connected to Jaeger
- **Trace View**: End-to-end request flow
- **Span Details**: Service latency breakdown

**Usage**: Click on service → Traces tab → View individual traces

#### 4. Configuration Validation
- **Istio Config**: View all Istio resources
- **Validation**: Red flags for configuration errors
- **Details**: YAML view of each resource

#### 5. Service Health
- **Health Indicators**:
  - Green: Healthy (>95% success rate)
  - Yellow: Degraded (90-95% success rate)
  - Red: Unhealthy (<90% success rate)

### Monitoring Checklist

Daily:
- [ ] Check service graph for error rates
- [ ] Review traffic patterns
- [ ] Verify mTLS status (padlock icons)

Weekly:
- [ ] Analyze latency trends
- [ ] Review circuit breaker activations
- [ ] Check for configuration warnings

Monthly:
- [ ] Audit authorization policies
- [ ] Review resource utilization
- [ ] Update Istio version if needed

### Kiali Configuration

```yaml
external_services:
  prometheus:
    url: http://prometheus:9090
  grafana:
    url: http://grafana:3000
  jaeger:
    url: http://jaeger-query.observability:16686
```

### Custom Dashboards in Grafana

Kiali links to Grafana dashboards:
- **Service Dashboard**: Per-service metrics
- **Workload Dashboard**: Pod-level metrics
- **Performance Dashboard**: Latency percentiles

---

## Troubleshooting

### Common Issues and Solutions

#### 1. mTLS Connection Failures

**Symptoms**:
- Services cannot communicate
- Error: "upstream connect error or disconnect/reset before headers"

**Diagnosis**:
```bash
# Check mTLS status
istioctl authn tls-check <pod-name> -n rideflow

# Check proxy status
istioctl proxy-status
```

**Solutions**:
- Verify PeerAuthentication is applied: `kubectl get peerauthentication -n rideflow`
- Check DestinationRule: `kubectl get destinationrule -n rideflow`
- Restart pods to refresh certificates: `kubectl rollout restart deployment/<service> -n rideflow`

#### 2. Sidecar Injection Not Working

**Symptoms**:
- Pods have only 1 container instead of 2
- No istio-proxy sidecar

**Diagnosis**:
```bash
# Check namespace label
kubectl get namespace rideflow --show-labels

# Check pod annotation
kubectl get pod <pod-name> -n rideflow -o yaml | grep sidecar.istio.io/inject
```

**Solutions**:
```bash
# Enable injection on namespace
kubectl label namespace rideflow istio-injection=enabled --overwrite

# Restart deployments
kubectl rollout restart deployment -n rideflow
```

#### 3. Gateway Not Routing Traffic

**Symptoms**:
- 404 errors from ingress gateway
- Traffic not reaching services

**Diagnosis**:
```bash
# Check gateway status
kubectl get gateway -n rideflow

# Check virtual service
kubectl get virtualservice -n rideflow

# Check gateway logs
kubectl logs -n istio-system <istio-ingressgateway-pod>
```

**Solutions**:
- Verify gateway selector matches ingress gateway: `istio: ingressgateway`
- Check virtual service gateway reference
- Verify DNS/hosts configuration
- Check TLS certificate: `kubectl get secret rideflow-tls-cert -n rideflow`

#### 4. High Latency

**Symptoms**:
- Requests taking longer than expected
- Timeouts occurring

**Diagnosis**:
```bash
# Check Envoy stats
kubectl exec <pod-name> -n rideflow -c istio-proxy -- \
  curl localhost:15000/stats | grep latency

# View traces in Jaeger
kubectl port-forward -n observability svc/jaeger-query 16686:16686
```

**Solutions**:
- Increase timeout values in VirtualService
- Check for circuit breaker activation
- Review resource limits (CPU/memory)
- Analyze traces for slow services

#### 5. Circuit Breaker Triggering

**Symptoms**:
- 503 errors (Service Unavailable)
- Traffic being rejected

**Diagnosis**:
```bash
# Check outlier detection stats
kubectl exec <pod-name> -n rideflow -c istio-proxy -- \
  curl localhost:15000/stats | grep outlier_detection

# View in Kiali
# Graph → Select service → Side panel shows circuit breaker status
```

**Solutions**:
- Increase `consecutive5xxErrors` threshold
- Extend `baseEjectionTime` if service needs more recovery time
- Check backend service health
- Scale up service replicas

#### 6. Authorization Policy Blocking Traffic

**Symptoms**:
- RBAC: access denied errors
- 403 Forbidden responses

**Diagnosis**:
```bash
# Check authorization policies
kubectl get authorizationpolicy -n rideflow

# View policy details
kubectl describe authorizationpolicy <policy-name> -n rideflow

# Check logs
kubectl logs <pod-name> -n rideflow -c istio-proxy
```

**Solutions**:
- Verify service account principals are correct
- Check namespace in source rules
- Temporarily disable deny-all policy for testing
- Review method and path restrictions

#### 7. Rate Limiting Issues

**Symptoms**:
- 429 Too Many Requests errors
- Legitimate traffic being throttled

**Diagnosis**:
```bash
# Check rate limit stats
kubectl exec <api-gateway-pod> -n rideflow -c istio-proxy -- \
  curl localhost:15000/stats | grep rate_limit
```

**Solutions**:
- Increase `max_tokens` for burst capacity
- Increase `tokens_per_fill` for sustained rate
- Implement distributed rate limiting with Redis
- Add rate limit exemptions for specific clients

### Debug Commands

#### General Istio Debug
```bash
# Get Istio configuration for a pod
istioctl proxy-config all <pod-name> -n rideflow

# Get clusters (upstream services)
istioctl proxy-config cluster <pod-name> -n rideflow

# Get listeners
istioctl proxy-config listener <pod-name> -n rideflow

# Get routes
istioctl proxy-config route <pod-name> -n rideflow

# Get endpoints
istioctl proxy-config endpoint <pod-name> -n rideflow
```

#### Envoy Admin Interface
```bash
# Access Envoy admin (port 15000)
kubectl port-forward <pod-name> -n rideflow 15000:15000

# Useful endpoints:
# http://localhost:15000/config_dump  - Full configuration
# http://localhost:15000/stats        - Metrics
# http://localhost:15000/clusters     - Upstream clusters
# http://localhost:15000/listeners    - Listeners
# http://localhost:15000/logging      - Change log levels
```

#### Analyze Configuration
```bash
# Analyze Istio configuration for issues
istioctl analyze -n rideflow

# Validate specific resource
istioctl analyze gateway.yaml
```

### Performance Tuning

#### Reduce Sidecar Memory
```yaml
# In istio-config.yaml
values:
  global:
    proxy:
      resources:
        requests:
          memory: 32Mi  # Reduced from 64Mi
```

#### Disable Tracing for Performance
```yaml
meshConfig:
  defaultConfig:
    tracing:
      sampling: 1.0  # Reduce from 100.0 to 1%
```

#### Optimize Connection Pool
```yaml
connectionPool:
  tcp:
    maxConnections: 200  # Increase if needed
  http:
    http2MaxRequests: 2000  # Increase for high traffic
```

---

## Migration Guide

### Phase 1: Preparation (Week 1)

#### 1.1 Install Istio Control Plane
```bash
# Run installation script
cd /c/Users/kogun/OneDrive/Documents/RideFlow/rideflow/scripts
chmod +x install-istio.sh
./install-istio.sh
```

#### 1.2 Verify Installation
```bash
# Check Istio components
kubectl get pods -n istio-system

# Expected output:
# - istiod-* (Running)
# - istio-ingressgateway-* (Running)
# - istio-egressgateway-* (Running)

# Verify installation
istioctl verify-install
```

#### 1.3 Enable Sidecar Injection
```bash
# Label namespace for automatic injection
kubectl label namespace rideflow istio-injection=enabled --overwrite

# Verify label
kubectl get namespace rideflow --show-labels
```

### Phase 2: Gradual Service Migration (Week 2-3)

#### 2.1 Start with Non-Critical Service
```bash
# Restart user-service to inject sidecar
kubectl rollout restart deployment/user-service -n rideflow

# Verify sidecar injection
kubectl get pod -n rideflow -l app=user-service
# Should show 2/2 containers (service + istio-proxy)
```

#### 2.2 Apply Permissive mTLS Initially
```yaml
# Create temporary permissive policy
apiVersion: security.istio.io/v1beta1
kind: PeerAuthentication
metadata:
  name: default
  namespace: rideflow
spec:
  mtls:
    mode: PERMISSIVE  # Allows both mTLS and plaintext
```

```bash
kubectl apply -f permissive-mtls.yaml
```

#### 2.3 Migrate Services One by One
```bash
# Order of migration (least to most critical):
# 1. user-service
# 2. driver-service
# 3. payment-service
# 4. ride-service
# 5. notification-service
# 6. auth-service
# 7. api-gateway

# For each service:
kubectl rollout restart deployment/<service-name> -n rideflow

# Wait and verify health
kubectl get pods -n rideflow -l app=<service-name>
kubectl logs <pod-name> -n rideflow -c istio-proxy

# Check service communication
kubectl exec -it <pod-name> -n rideflow -c <service-name> -- \
  curl http://<another-service>:port/health
```

#### 2.4 Monitor During Migration
- Watch Kiali service graph
- Check for errors in logs
- Monitor latency in Grafana
- Verify mTLS adoption: `istioctl authn tls-check`

### Phase 3: Enable Strict mTLS (Week 4)

#### 3.1 Verify All Services Using mTLS
```bash
# Check mTLS status for all services
for pod in $(kubectl get pods -n rideflow -o name); do
  echo "Checking $pod"
  istioctl authn tls-check $pod -n rideflow
done

# All should show mTLS enabled
```

#### 3.2 Switch to Strict Mode
```bash
# Apply strict mTLS policy
kubectl apply -f infrastructure/kubernetes/base/istio/mtls-policy.yaml

# This changes mode from PERMISSIVE to STRICT
```

#### 3.3 Verify No Connection Issues
```bash
# Test inter-service communication
kubectl exec -it <auth-service-pod> -n rideflow -- \
  curl http://user-service:3002/health

# Should succeed with 200 OK
```

### Phase 4: Apply Traffic Policies (Week 5)

#### 4.1 Apply Gateway and Virtual Services
```bash
kubectl apply -f infrastructure/kubernetes/base/istio/gateway.yaml
```

#### 4.2 Test External Access
```bash
# Get ingress gateway IP
kubectl get svc istio-ingressgateway -n istio-system

# Test access (update with actual IP/domain)
curl -H "Host: api.rideflow.com" http://<GATEWAY_IP>/api/v1/auth/health
```

#### 4.3 Apply Traffic Management
```bash
# Apply circuit breakers and rate limiting
kubectl apply -f infrastructure/kubernetes/base/istio/traffic-management.yaml
```

#### 4.4 Test Circuit Breaker
```bash
# Generate load to trigger circuit breaker
kubectl exec -it <test-pod> -n rideflow -- \
  for i in {1..100}; do curl http://ride-service:3010/api/v1/rides & done

# Check circuit breaker status in Kiali
```

### Phase 5: Security Hardening (Week 6)

#### 5.1 Apply Authorization Policies
```bash
# Apply default deny and allow rules
kubectl apply -f infrastructure/kubernetes/base/istio/authorization.yaml
```

#### 5.2 Test Access Control
```bash
# Test denied access (should fail)
kubectl exec -it <ride-service-pod> -n rideflow -- \
  curl http://auth-service:3001/api/v1/auth/login

# Test allowed access (should succeed)
kubectl exec -it <api-gateway-pod> -n rideflow -- \
  curl http://auth-service:3001/api/v1/auth/login
```

#### 5.3 Create Service-Specific Policies
For each service, create authorization policies following the auth-service example.

### Phase 6: Observability Setup (Week 7)

#### 6.1 Apply Observability Configuration
```bash
kubectl apply -f infrastructure/kubernetes/base/istio/observability.yaml
```

#### 6.2 Install Kiali
```bash
kubectl apply -f https://raw.githubusercontent.com/istio/istio/release-1.20/samples/addons/kiali.yaml
```

#### 6.3 Access Dashboards
```bash
# Kiali
kubectl port-forward svc/kiali -n istio-system 20001:20001

# Jaeger (if not already running)
kubectl port-forward -n observability svc/jaeger-query 16686:16686

# Grafana (if not already running)
kubectl port-forward -n observability svc/grafana 3000:3000
```

### Migration Rollback Plan

If issues occur during migration:

#### 1. Rollback to Plaintext Communication
```bash
# Remove mTLS policy
kubectl delete peerauthentication default -n rideflow

# Remove destination rules
kubectl delete destinationrule default -n rideflow
```

#### 2. Remove Sidecar Injection
```bash
# Remove namespace label
kubectl label namespace rideflow istio-injection-

# Restart all deployments
kubectl rollout restart deployment -n rideflow
```

#### 3. Remove Gateway Routes
```bash
# Delete gateway and virtual services
kubectl delete -f infrastructure/kubernetes/base/istio/gateway.yaml

# Revert to original ingress
kubectl apply -f infrastructure/kubernetes/base/ingress.yaml
```

### Post-Migration Checklist

- [ ] All services have sidecars (2/2 containers)
- [ ] mTLS enabled in STRICT mode
- [ ] All service-to-service communication working
- [ ] External traffic routing through Istio gateway
- [ ] Authorization policies enforced
- [ ] Circuit breakers configured
- [ ] Rate limiting active
- [ ] Kiali dashboard accessible
- [ ] Distributed tracing working
- [ ] Metrics flowing to Prometheus
- [ ] No increase in error rates
- [ ] Latency within acceptable limits
- [ ] Documentation updated
- [ ] Team trained on Istio operations

### Maintenance

#### Monthly Tasks
- Update Istio to latest patch version
- Review and optimize resource limits
- Audit authorization policies
- Analyze traffic patterns

#### Quarterly Tasks
- Upgrade Istio minor version
- Review and update circuit breaker thresholds
- Security audit
- Disaster recovery drill

---

## Additional Resources

### Official Documentation
- [Istio Documentation](https://istio.io/latest/docs/)
- [Kiali Documentation](https://kiali.io/docs/)
- [Envoy Proxy Documentation](https://www.envoyproxy.io/docs)

### RideFlow Specific Resources
- Runbook: `/rideflow/docs/RUNBOOK.md`
- Architecture: `/rideflow/docs/ARCHITECTURE.md`
- Deployment: `/rideflow/docs/DEPLOYMENT.md`

### Support Contacts
- Platform Team: platform@rideflow.com
- On-Call: Use PagerDuty for urgent issues
- Slack: #rideflow-platform channel

---

## Glossary

- **mTLS**: Mutual Transport Layer Security - Both client and server authenticate each other
- **Sidecar**: Envoy proxy container running alongside application container
- **Control Plane**: Istio management components (Pilot/Istiod)
- **Data Plane**: Envoy proxies handling actual traffic
- **Service Mesh**: Infrastructure layer for service-to-service communication
- **Circuit Breaker**: Pattern to prevent cascading failures
- **Outlier Detection**: Identifying and ejecting unhealthy instances
- **Gateway**: Entry/exit point for traffic in the mesh
- **Virtual Service**: Traffic routing rules
- **Destination Rule**: Policies for traffic to a service

---

**Document Version**: 1.0
**Last Updated**: 2025-12-02
**Maintained By**: RideFlow Platform Team
