# RideFlow Deployment Runbook

## Table of Contents
- [Pre-Deployment Checklist](#pre-deployment-checklist)
- [Environment Setup](#environment-setup)
- [Deployment Steps](#deployment-steps)
- [Rollback Procedures](#rollback-procedures)
- [Post-Deployment Verification](#post-deployment-verification)
- [Troubleshooting](#troubleshooting)

## Pre-Deployment Checklist

### Code Quality
- [ ] All unit tests passing (run `npm test` in each service)
- [ ] Integration tests passing
- [ ] E2E tests passing
- [ ] Code review approved and merged to main branch
- [ ] Security scan completed (no critical vulnerabilities)
- [ ] Load testing completed (if applicable)

### Database
- [ ] Database migrations reviewed and tested
- [ ] Migration rollback scripts prepared
- [ ] Database backup completed
- [ ] Index optimization verified
- [ ] Data migration scripts tested in staging

### Infrastructure
- [ ] Environment variables configured in Kubernetes secrets
- [ ] SSL certificates valid and not expiring soon
- [ ] Resource limits and requests reviewed
- [ ] Auto-scaling policies configured
- [ ] Load balancer health checks configured

### Monitoring & Alerting
- [ ] Monitoring dashboards reviewed
- [ ] Alert thresholds verified
- [ ] On-call schedule confirmed
- [ ] Rollback plan documented and communicated

### Communication
- [ ] Deployment window scheduled
- [ ] Stakeholders notified
- [ ] Maintenance page prepared (if needed)
- [ ] Release notes prepared

## Environment Setup

### Development Environment
```bash
# Start all services locally
cd C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow
docker-compose up -d

# Verify all services are running
docker-compose ps

# Check service health
curl http://localhost:3000/health  # API Gateway
curl http://localhost:3001/health  # Auth Service
curl http://localhost:3002/health  # User Service
```

### Staging Environment
```bash
# Set kubectl context to staging
kubectl config use-context staging-rideflow

# Verify context
kubectl config current-context

# Check namespace
kubectl get ns rideflow-staging
```

### Production Environment
```bash
# Set kubectl context to production
kubectl config use-context production-rideflow

# Verify context (CRITICAL - double check!)
kubectl config current-context

# Check namespace
kubectl get ns rideflow-production
```

## Deployment Steps

### Staging Deployment

#### 1. Pre-Deployment Verification
```bash
# Verify you're in the correct context
kubectl config current-context  # Should show: staging-rideflow

# Check current deployment status
kubectl get deployments -n rideflow-staging

# Check pod health
kubectl get pods -n rideflow-staging -o wide
```

#### 2. Build and Push Docker Images
```bash
# Set environment variables
export VERSION=v1.2.3
export REGISTRY=992382449461.dkr.ecr.us-east-1.amazonaws.com
export ENVIRONMENT=staging

# Build all service images
docker build -f infrastructure/docker/Dockerfile.service \
  --build-arg SERVICE_NAME=api-gateway \
  --build-arg SERVICE_PORT=3000 \
  -t $REGISTRY/rideflow-api-gateway:$VERSION .

docker build -f infrastructure/docker/Dockerfile.service \
  --build-arg SERVICE_NAME=auth-service \
  --build-arg SERVICE_PORT=3001 \
  -t $REGISTRY/rideflow-auth-service:$VERSION .

# Continue for all services...
# Or use the build script:
./scripts/build-all-services.sh $VERSION

# Push images to registry
docker push $REGISTRY/rideflow-api-gateway:$VERSION
docker push $REGISTRY/rideflow-auth-service:$VERSION
# ... or use: ./scripts/push-all-services.sh $VERSION
```

#### 3. Update Kubernetes Manifests
```bash
# Update image tags in kustomization overlay
cd infrastructure/kubernetes/overlays/staging

# Edit kustomization.yaml to update image tags
# Or use kustomize CLI:
kustomize edit set image \
  rideflow-api-gateway=$REGISTRY/rideflow-api-gateway:$VERSION \
  rideflow-auth-service=$REGISTRY/rideflow-auth-service:$VERSION
```

#### 4. Apply Database Migrations
```bash
# Create a migration job pod
kubectl apply -f infrastructure/kubernetes/jobs/migration-job.yaml -n rideflow-staging

# Monitor migration progress
kubectl logs -f job/migration-job -n rideflow-staging

# Verify migration completed successfully
kubectl get jobs -n rideflow-staging
```

#### 5. Deploy Services
```bash
# Apply Kustomize configuration
kubectl apply -k infrastructure/kubernetes/overlays/staging

# Monitor rollout status for each service
kubectl rollout status deployment/api-gateway -n rideflow-staging
kubectl rollout status deployment/auth-service -n rideflow-staging
kubectl rollout status deployment/user-service -n rideflow-staging
kubectl rollout status deployment/driver-service -n rideflow-staging
kubectl rollout status deployment/ride-service -n rideflow-staging
kubectl rollout status deployment/payment-service -n rideflow-staging
kubectl rollout status deployment/matching-service -n rideflow-staging
kubectl rollout status deployment/notification-service -n rideflow-staging

# Watch pods come up
kubectl get pods -n rideflow-staging -w
```

#### 6. Verify Deployment
```bash
# Check pod status
kubectl get pods -n rideflow-staging

# Check service endpoints
kubectl get svc -n rideflow-staging

# Test API Gateway health
STAGING_URL=$(kubectl get ingress -n rideflow-staging -o jsonpath='{.items[0].spec.rules[0].host}')
curl https://$STAGING_URL/health

# Run smoke tests
npm run test:smoke -- --env=staging
```

### Production Deployment

#### 1. Pre-Deployment Safety Checks
```bash
# CRITICAL: Verify you're in production context
kubectl config current-context  # Must show: production-rideflow

# Create deployment backup
kubectl get all -n rideflow-production -o yaml > backup-$(date +%Y%m%d-%H%M%S).yaml

# Check current service versions
kubectl get deployments -n rideflow-production -o wide

# Verify staging deployment was successful
# Review staging metrics for at least 2 hours
```

#### 2. Enable Maintenance Mode (Optional)
```bash
# If you need to enable maintenance mode
kubectl apply -f infrastructure/kubernetes/maintenance/maintenance-page.yaml -n rideflow-production

# Verify maintenance page is active
curl https://api.rideflow.com
```

#### 3. Database Migrations
```bash
# Scale down services that write to database (if necessary)
kubectl scale deployment/ride-service --replicas=0 -n rideflow-production
kubectl scale deployment/payment-service --replicas=0 -n rideflow-production

# Wait for pods to terminate gracefully
kubectl wait --for=delete pod -l app=ride-service -n rideflow-production --timeout=60s

# Run migrations
kubectl apply -f infrastructure/kubernetes/jobs/migration-job-prod.yaml -n rideflow-production

# Monitor migration
kubectl logs -f job/migration-job-prod -n rideflow-production

# Verify migration success
kubectl get jobs -n rideflow-production
```

#### 4. Rolling Deployment
```bash
# Deploy services in specific order to minimize disruption

# 1. Deploy infrastructure services first
kubectl apply -k infrastructure/kubernetes/overlays/production

# 2. Deploy API Gateway (entry point)
kubectl rollout restart deployment/api-gateway -n rideflow-production
kubectl rollout status deployment/api-gateway -n rideflow-production

# 3. Deploy core services
for service in auth-service user-service driver-service; do
  kubectl rollout restart deployment/$service -n rideflow-production
  kubectl rollout status deployment/$service -n rideflow-production
  sleep 10  # Wait between services
done

# 4. Deploy business logic services
for service in ride-service payment-service matching-service pricing-service; do
  kubectl rollout restart deployment/$service -n rideflow-production
  kubectl rollout status deployment/$service -n rideflow-production
  sleep 10
done

# 5. Deploy supporting services
for service in notification-service loyalty-service safety-service; do
  kubectl rollout restart deployment/$service -n rideflow-production
  kubectl rollout status deployment/$service -n rideflow-production
  sleep 10
done
```

#### 5. Gradual Traffic Shift (Blue-Green/Canary)
```bash
# If using canary deployment, gradually increase traffic
# Start with 10% traffic to new version
kubectl patch service api-gateway -n rideflow-production -p '{"spec":{"selector":{"version":"v1.2.3","canary":"true"}}}'

# Monitor metrics for 15 minutes
# Check error rates, latency, success rates

# If metrics are good, increase to 50%
# Then 100% after another 15 minutes

# Update main service selector to new version
kubectl patch service api-gateway -n rideflow-production -p '{"spec":{"selector":{"version":"v1.2.3"}}}'
```

#### 6. Disable Maintenance Mode
```bash
# Remove maintenance page
kubectl delete -f infrastructure/kubernetes/maintenance/maintenance-page.yaml -n rideflow-production

# Verify main application is responding
curl https://api.rideflow.com/health
```

## Rollback Procedures

### Immediate Rollback (Emergency)

#### Docker Compose Rollback
```bash
# Stop current containers
docker-compose down

# Checkout previous version
git checkout v1.2.2  # Previous stable version

# Rebuild and restart
docker-compose up -d --build

# Verify services
docker-compose ps
```

#### Kubernetes Rollback
```bash
# Quick rollback to previous revision
kubectl rollout undo deployment/api-gateway -n rideflow-production
kubectl rollout undo deployment/auth-service -n rideflow-production
kubectl rollout undo deployment/ride-service -n rideflow-production

# Rollback all services
for deployment in $(kubectl get deployments -n rideflow-production -o name); do
  kubectl rollout undo $deployment -n rideflow-production
done

# Monitor rollback status
kubectl rollout status deployment/api-gateway -n rideflow-production

# Verify previous version is running
kubectl get pods -n rideflow-production -o wide
```

#### Rollback to Specific Revision
```bash
# View revision history
kubectl rollout history deployment/api-gateway -n rideflow-production

# Rollback to specific revision
kubectl rollout undo deployment/api-gateway --to-revision=3 -n rideflow-production

# Verify rollback
kubectl rollout status deployment/api-gateway -n rideflow-production
```

### Database Rollback
```bash
# If migrations need to be rolled back
kubectl apply -f infrastructure/kubernetes/jobs/migration-rollback-job.yaml -n rideflow-production

# Monitor rollback
kubectl logs -f job/migration-rollback-job -n rideflow-production

# Or restore from backup (see DATABASE_OPERATIONS.md)
```

### DNS/Traffic Rollback
```bash
# If using external DNS/CDN
# Point traffic back to previous environment

# Update ingress to route to old version
kubectl apply -f infrastructure/kubernetes/overlays/production-rollback/ingress.yaml -n rideflow-production

# Verify traffic is going to old version
kubectl get ingress -n rideflow-production
```

## Post-Deployment Verification

### Health Checks

#### Service Health Endpoints
```bash
# API Gateway
curl https://api.rideflow.com/health
curl https://api.rideflow.com/health/ready

# Individual Services (via API Gateway)
curl https://api.rideflow.com/api/auth/health
curl https://api.rideflow.com/api/users/health
curl https://api.rideflow.com/api/rides/health
curl https://api.rideflow.com/api/payments/health
```

#### Infrastructure Health
```bash
# Check all pods are running
kubectl get pods -n rideflow-production

# Check pod readiness
kubectl get pods -n rideflow-production -o wide | grep -v "Running\|Completed"

# Check service endpoints
kubectl get endpoints -n rideflow-production

# Check ingress
kubectl describe ingress -n rideflow-production
```

#### Database Health
```bash
# Connect to database pod
kubectl exec -it postgres-0 -n rideflow-production -- psql -U postgres -d rideflow

# Check connection pool
SELECT count(*) FROM pg_stat_activity;

# Check for long-running queries
SELECT pid, now() - pg_stat_activity.query_start AS duration, query
FROM pg_stat_activity
WHERE state = 'active' AND now() - pg_stat_activity.query_start > interval '1 minute';
```

### Smoke Tests

#### Critical User Flows
```bash
# Run automated smoke tests
npm run test:smoke -- --env=production

# Manual verification checklist:
# - [ ] User registration
# - [ ] User login
# - [ ] Driver login
# - [ ] Ride request
# - [ ] Driver matching
# - [ ] Ride completion
# - [ ] Payment processing
# - [ ] Notifications sent
```

#### API Testing
```bash
# Test critical endpoints
./scripts/test-critical-endpoints.sh production

# Sample critical endpoint tests:
curl -X POST https://api.rideflow.com/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"test123"}'

curl -X GET https://api.rideflow.com/api/rides \
  -H "Authorization: Bearer $TOKEN"
```

### Performance Verification

#### Response Time Checks
```bash
# Check average response times
curl -w "\n\nTotal time: %{time_total}s\n" https://api.rideflow.com/health

# Run performance tests
npm run test:performance -- --env=production --duration=5m
```

#### Resource Usage
```bash
# Check CPU and memory usage
kubectl top pods -n rideflow-production

# Check resource limits
kubectl describe pod api-gateway-xxxxx -n rideflow-production | grep -A 5 "Limits\|Requests"

# Check HPA status
kubectl get hpa -n rideflow-production
```

### Monitoring Dashboard Review

#### Metrics to Monitor (First 2 Hours)
- Request rate (should be normal)
- Error rate (should be <1%)
- Response time p50, p95, p99
- Database connection pool utilization
- Redis cache hit rate
- Kafka consumer lag
- Memory usage trends
- CPU usage trends

#### Alert Verification
```bash
# Check for any firing alerts
# Review Grafana dashboards:
# - https://grafana.rideflow.com/d/overview
# - https://grafana.rideflow.com/d/services
# - https://grafana.rideflow.com/d/database

# Check Prometheus alerts
kubectl port-forward -n monitoring svc/prometheus 9090:9090
# Navigate to http://localhost:9090/alerts
```

### Log Verification
```bash
# Check for errors in logs
kubectl logs -l app=api-gateway -n rideflow-production --tail=100 | grep -i error

# Check all services for errors
for app in api-gateway auth-service user-service ride-service; do
  echo "Checking $app..."
  kubectl logs -l app=$app -n rideflow-production --tail=50 | grep -i "error\|exception"
done

# Stream logs from all services
stern -n rideflow-production . --since=10m
```

## Troubleshooting

### Common Issues

#### Pods Not Starting
```bash
# Check pod events
kubectl describe pod <pod-name> -n rideflow-production

# Common causes:
# - Image pull errors: Check registry credentials
# - Resource limits: Check node capacity
# - ConfigMap/Secret missing: Verify ConfigMaps and Secrets exist

# Check node resources
kubectl top nodes

# Check pod resource requests
kubectl describe nodes | grep -A 5 "Allocated resources"
```

#### Service Not Accessible
```bash
# Check service endpoints
kubectl get endpoints <service-name> -n rideflow-production

# Check ingress configuration
kubectl describe ingress -n rideflow-production

# Test service connectivity from within cluster
kubectl run -it --rm debug --image=curlimages/curl --restart=Never -n rideflow-production -- \
  curl http://api-gateway:3000/health
```

#### Database Connection Issues
```bash
# Check database pod status
kubectl get pods -l app=postgres -n rideflow-production

# Test database connectivity
kubectl run -it --rm psql-test --image=postgres:16-alpine --restart=Never -n rideflow-production -- \
  psql -h postgres -U postgres -d rideflow -c "SELECT 1;"

# Check connection pool settings
# Review service environment variables
kubectl get deployment api-gateway -n rideflow-production -o yaml | grep -A 5 DATABASE
```

#### High Error Rate
```bash
# Check application logs
kubectl logs -l app=api-gateway -n rideflow-production --tail=200

# Check error distribution by service
# Review Grafana error rate dashboard

# If error rate >5%, consider rollback
# See Rollback Procedures section above
```

#### Slow Response Times
```bash
# Check for database slow queries
# Connect to database and check pg_stat_statements

# Check Redis performance
kubectl exec -it redis-0 -n rideflow-production -- redis-cli INFO stats

# Check for resource throttling
kubectl top pods -n rideflow-production

# Review application profiling data
# Check if auto-scaling is working
kubectl get hpa -n rideflow-production
```

### Emergency Contacts

| Role | Name | Contact |
|------|------|---------|
| DevOps Lead | [Name] | [Phone/Slack] |
| Backend Lead | [Name] | [Phone/Slack] |
| Database Admin | [Name] | [Phone/Slack] |
| Security Lead | [Name] | [Phone/Slack] |
| On-Call Engineer | [Check PagerDuty] | [PagerDuty] |

### Escalation Path
1. On-call engineer (15 minutes)
2. DevOps Lead (30 minutes)
3. Engineering Manager (45 minutes)
4. CTO (1 hour)

## Deployment Checklist Summary

### Before Deployment
- [ ] All pre-deployment checks completed
- [ ] Stakeholders notified
- [ ] Rollback plan ready
- [ ] Team on standby

### During Deployment
- [ ] Correct environment verified
- [ ] Database migrations successful
- [ ] Services deployed in order
- [ ] No critical errors in logs

### After Deployment
- [ ] All health checks passing
- [ ] Smoke tests successful
- [ ] Metrics within normal range
- [ ] No firing alerts
- [ ] Stakeholders notified of success

### Deployment Sign-off
- Deployed by: _______________
- Date/Time: _______________
- Version: _______________
- Reviewed by: _______________
