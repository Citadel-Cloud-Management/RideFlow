# AWS EKS DevOps Rules

## Docker

Multi-stage builds for all services:

```dockerfile
# Stage 1: Install dependencies
FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN corepack enable && pnpm install --frozen-lockfile --prod

# Stage 2: Build
FROM node:20-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN pnpm build

# Stage 3: Runtime
FROM node:20-alpine AS runner
WORKDIR /app
RUN addgroup -g 1001 -S appgroup && adduser -S appuser -u 1001 -G appgroup
COPY --from=builder --chown=appuser:appgroup /app/dist ./dist
COPY --from=deps --chown=appuser:appgroup /app/node_modules ./node_modules
USER appuser
EXPOSE 3000
CMD ["node", "dist/index.js"]
```

- Always use `node:20-alpine` — minimal attack surface
- Run as non-root user in production
- Use `.dockerignore` to exclude `node_modules`, `.git`, tests, docs
- Pin base image digest for reproducible builds

## ECR Image Registry

- One ECR repository per service: `rideflow/<service-name>`
- Tag images with git SHA and semantic version: `rideflow/ride-service:abc123`, `rideflow/ride-service:1.3.0`
- Enable image scanning on push
- Lifecycle policy: keep last 10 tagged images, expire untagged after 7 days

## GitHub Actions CI/CD

```yaml
# Trigger on PR and push to main
on:
  pull_request:
    branches: [main]
  push:
    branches: [main]

jobs:
  lint-typecheck:
    # pnpm lint && pnpm typecheck (Turbo cached)
  test:
    # pnpm test (parallel per service via Turbo)
  build-push:
    needs: [lint-typecheck, test]
    if: github.ref == 'refs/heads/main'
    # Build Docker images, push to ECR
  deploy:
    needs: [build-push]
    # Deploy to EKS via Helm
```

- Turbo caching for lint/typecheck/test — only run affected services
- Parallel jobs for independent steps
- Deploy only on main branch after all checks pass
- Use OIDC for AWS credentials — no long-lived access keys

## Terraform

- One module per infrastructure concern: `modules/eks`, `modules/rds`, `modules/redis`, `modules/kafka`
- State stored in S3 with DynamoDB locking
- Separate workspaces per environment: `dev`, `staging`, `production`
- Plan on PR, apply on merge to main
- Tag all resources: `Project=RideFlow`, `Environment=<env>`, `ManagedBy=Terraform`

## Helm Charts

```
helm/
├── charts/
│   ├── ride-service/
│   ├── payment-service/
│   ├── user-service/
│   └── api-gateway/
└── values/
    ├── dev.yaml
    ├── staging.yaml
    └── production.yaml
```

- One Helm chart per microservice
- Environment-specific values files — never hardcode env-specific config in templates
- Use Helm hooks for database migrations (pre-upgrade)

## Kubernetes Resources

### Resource Limits (mandatory on every pod)

```yaml
resources:
  requests:
    cpu: 100m
    memory: 256Mi
  limits:
    cpu: 500m
    memory: 512Mi
```

### Horizontal Pod Autoscaler

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
spec:
  minReplicas: 2
  maxReplicas: 10
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 70
```

### Pod Disruption Budgets

```yaml
apiVersion: policy/v1
kind: PodDisruptionBudget
spec:
  minAvailable: 1
```

- Every service has a PDB — never allow zero available during rollout
- Set `minAvailable: 1` for services with 2+ replicas

## Deployment Strategy

- **Blue/green** for production deployments
- Rolling updates for staging/dev
- Readiness probes must pass before receiving traffic
- Liveness probes restart unresponsive pods
- Set `terminationGracePeriodSeconds: 30` for graceful shutdown
