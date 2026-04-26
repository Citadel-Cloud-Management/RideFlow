# Azure DevOps CI/CD Setup Guide for RideFlow Platform

## Table of Contents
1. [Prerequisites](#prerequisites)
2. [Azure DevOps Project Setup](#azure-devops-project-setup)
3. [Service Connections](#service-connections)
4. [Variable Groups](#variable-groups)
5. [Environments](#environments)
6. [Pipeline Configuration](#pipeline-configuration)
7. [Required Secrets](#required-secrets)
8. [Dockerfile Templates](#dockerfile-templates)
9. [Terraform Configuration](#terraform-configuration)
10. [Troubleshooting](#troubleshooting)

---

## Prerequisites

### Azure Resources Required
- Azure Subscription with Contributor access
- Azure Container Registry (ACR)
- Azure Kubernetes Service (AKS) clusters (dev, staging, prod)
- Azure Storage Account for Terraform state
- Azure Key Vault for secrets management
- Azure DNS Zone (optional, for custom domains)

### Azure DevOps Requirements
- Azure DevOps Organization
- Azure DevOps Project
- Pipeline agent pool (Microsoft-hosted or self-hosted)

---

## Azure DevOps Project Setup

### 1. Create Azure DevOps Project

```bash
# Using Azure CLI
az devops project create \
  --name "RideFlow" \
  --description "Ride-hailing platform CI/CD" \
  --organization "https://dev.azure.com/your-org" \
  --visibility private
```

### 2. Import Repository

```bash
# Import from GitHub
az repos import create \
  --git-source-url "https://github.com/your-org/ridehailing-platform.git" \
  --repository RideFlow-Platform \
  --project RideFlow
```

---

## Service Connections

### 1. Azure Resource Manager Service Connection

Create service connections for Azure subscriptions:

**Navigate to:** Project Settings > Service Connections > New Service Connection

#### Connection Details:
```yaml
Name: rideflow-azure-subscription
Type: Azure Resource Manager
Authentication: Service Principal (automatic)
Scope: Subscription
Subscription: Your Azure Subscription
Resource Group: (leave empty for subscription-level)
```

### 2. Azure Container Registry Service Connection

```yaml
Name: rideflow-acr-connection
Type: Docker Registry
Registry Type: Azure Container Registry
Azure Subscription: rideflow-azure-subscription
Azure Container Registry: rideflowacr.azurecr.io
Service Connection Name: rideflow-acr-connection
```

### 3. Kubernetes Service Connections

Create separate connections for each environment:

#### Dev Environment
```yaml
Name: rideflow-aks-dev-connection
Type: Kubernetes
Authentication: Azure Subscription
Azure Subscription: rideflow-azure-subscription
Cluster: rideflow-aks-dev
Namespace: rideflow-dev
```

#### Staging Environment
```yaml
Name: rideflow-aks-staging-connection
Type: Kubernetes
Authentication: Azure Subscription
Azure Subscription: rideflow-azure-subscription
Cluster: rideflow-aks-staging
Namespace: rideflow-staging
```

#### Production Environment
```yaml
Name: rideflow-aks-prod-connection
Type: Kubernetes
Authentication: Azure Subscription
Azure Subscription: rideflow-azure-subscription
Cluster: rideflow-aks-prod
Namespace: rideflow-prod
```

---

## Variable Groups

### 1. Common Variables (rideflow-common)

**Navigate to:** Pipelines > Library > Variable Groups > New Variable Group

```yaml
Name: rideflow-common
Description: Common variables across all environments

Variables:
  - acrName: rideflowacr
  - acrLoginServer: rideflowacr.azurecr.io
  - nodeVersion: 20.x
  - goVersion: 1.21
  - pythonVersion: 3.11
  - flutterVersion: 3.16.0
  - terraformVersion: 1.6.0
  - helmVersion: 3.13.0
```

### 2. Dev Environment Variables (rideflow-dev-variables)

```yaml
Name: rideflow-dev-variables
Description: Development environment configuration
Link to Azure Key Vault: rideflow-kv-dev

Variables:
  - environment: dev
  - aksClusterName: rideflow-aks-dev
  - resourceGroupName: rideflow-rg-dev
  - ingressHost: dev.rideflow.io
  - logLevel: debug
  - POSTGRES_HOST: rideflow-postgres-dev.postgres.database.azure.com
  - POSTGRES_PORT: 5432
  - POSTGRES_USER: rideflow_admin
  - POSTGRES_DB: rideflow_dev
  - MONGODB_HOST: rideflow-mongodb-dev.mongo.cosmos.azure.com
  - MONGODB_PORT: 10255
  - REDIS_HOST: rideflow-redis-dev.redis.cache.windows.net
  - REDIS_PORT: 6380
  - KAFKA_BROKERS: rideflow-eventhub-dev.servicebus.windows.net:9093

Secrets (from Key Vault):
  - POSTGRES_PASSWORD
  - MONGODB_PASSWORD
  - REDIS_PASSWORD
  - JWT_ACCESS_SECRET
  - JWT_REFRESH_SECRET
  - STRIPE_SECRET_KEY
  - STRIPE_WEBHOOK_SECRET
  - GOOGLE_MAPS_API_KEY
  - TWILIO_ACCOUNT_SID
  - TWILIO_AUTH_TOKEN
  - SENDGRID_API_KEY
  - FIREBASE_PROJECT_ID
  - FIREBASE_PRIVATE_KEY
```

### 3. Staging Environment Variables (rideflow-staging-variables)

```yaml
Name: rideflow-staging-variables
Description: Staging environment configuration
Link to Azure Key Vault: rideflow-kv-staging

Variables:
  - environment: staging
  - aksClusterName: rideflow-aks-staging
  - resourceGroupName: rideflow-rg-staging
  - ingressHost: staging.rideflow.io
  - logLevel: info
  - POSTGRES_HOST: rideflow-postgres-staging.postgres.database.azure.com
  - POSTGRES_PORT: 5432
  - POSTGRES_USER: rideflow_admin
  - POSTGRES_DB: rideflow_staging
  - MONGODB_HOST: rideflow-mongodb-staging.mongo.cosmos.azure.com
  - REDIS_HOST: rideflow-redis-staging.redis.cache.windows.net

Secrets (from Key Vault):
  - [Same as dev, but staging-specific values]
```

### 4. Production Environment Variables (rideflow-prod-variables)

```yaml
Name: rideflow-prod-variables
Description: Production environment configuration
Link to Azure Key Vault: rideflow-kv-prod

Variables:
  - environment: production
  - aksClusterName: rideflow-aks-prod
  - resourceGroupName: rideflow-rg-prod
  - ingressHost: api.rideflow.io
  - logLevel: warn
  - POSTGRES_HOST: rideflow-postgres-prod.postgres.database.azure.com
  - POSTGRES_PORT: 5432
  - POSTGRES_USER: rideflow_admin
  - POSTGRES_DB: rideflow_prod
  - MONGODB_HOST: rideflow-mongodb-prod.mongo.cosmos.azure.com
  - REDIS_HOST: rideflow-redis-prod.redis.cache.windows.net

Secrets (from Key Vault):
  - [Same structure as dev/staging, but production values]
```

### 5. Security & Compliance Variables (rideflow-security)

```yaml
Name: rideflow-security
Description: Security scanning and compliance tools

Variables:
  - SNYK_TOKEN: [Snyk API token for vulnerability scanning]
  - SONARCLOUD_TOKEN: [SonarCloud token for code quality]
  - INFRACOST_API_KEY: [Infracost API key for cost estimation]
  - SLACK_WEBHOOK_URL: [Slack webhook for notifications]
  - PAGERDUTY_API_KEY: [PagerDuty integration key]
```

---

## Environments

Create environments for approval gates and deployment tracking.

### 1. Development Environment

**Navigate to:** Pipelines > Environments > New Environment

```yaml
Name: rideflow-dev
Description: Development environment
Type: Kubernetes
Resource: Azure Kubernetes Service
  - Subscription: rideflow-azure-subscription
  - Cluster: rideflow-aks-dev
  - Namespace: rideflow-dev

Approvals: None (automatic deployment)
Checks: None
```

### 2. Staging Environment

```yaml
Name: rideflow-staging
Description: Staging environment
Type: Kubernetes
Resource: Azure Kubernetes Service
  - Subscription: rideflow-azure-subscription
  - Cluster: rideflow-aks-staging
  - Namespace: rideflow-staging

Approvals:
  - Approvers: QA Team, Lead Developer
  - Timeout: 24 hours
  - Instructions: "Review staging deployment before approval"

Checks:
  - Invoke Azure Function: Run smoke tests
```

### 3. Production Environment

```yaml
Name: rideflow-production
Description: Production environment
Type: Kubernetes
Resource: Azure Kubernetes Service
  - Subscription: rideflow-azure-subscription
  - Cluster: rideflow-aks-prod
  - Namespace: rideflow-prod

Approvals:
  - Approvers: DevOps Lead, CTO, Product Manager
  - Timeout: 48 hours
  - Instructions: "CRITICAL: Production deployment requires multiple approvals"
  - Minimum approvers: 2

Checks:
  - Business Hours: Mon-Fri 9AM-5PM EST
  - Invoke Azure Function: Pre-deployment validation
  - Query Azure Monitor: Error rate < 1%
```

### 4. Infrastructure Environments

Create separate environments for infrastructure changes:

```yaml
Name: rideflow-infra-dev
Name: rideflow-infra-staging
Name: rideflow-infra-production

Type: Generic
Approvals: Same as application environments
```

---

## Pipeline Configuration

### 1. Build Pipeline

**Navigate to:** Pipelines > New Pipeline

```yaml
Name: RideFlow-Build-Pipeline
Repository: RideFlow-Platform
YAML file: azure-pipelines-build.yml
Branch: main

Triggers:
  - Branch: main, dev, feature/*
  - Path filters: Exclude docs/**

Variables:
  - Variable Group: rideflow-common
  - Variable Group: rideflow-security
```

### 2. Release Pipeline

```yaml
Name: RideFlow-Release-Pipeline
Repository: RideFlow-Platform
YAML file: azure-pipelines-release.yml
Trigger: After successful build pipeline

Variables:
  - Variable Group: rideflow-common
  - Variable Group: rideflow-dev-variables (for dev stage)
  - Variable Group: rideflow-staging-variables (for staging stage)
  - Variable Group: rideflow-prod-variables (for prod stage)
```

### 3. Infrastructure Pipeline

```yaml
Name: RideFlow-Infrastructure-Pipeline
Repository: RideFlow-Platform
YAML file: azure-pipelines-infra.yml
Trigger: Manual or path-based (infrastructure/terraform/**)

Variables:
  - Variable Group: rideflow-common
  - Variable Group: rideflow-security
```

---

## Required Secrets

### Store in Azure Key Vault

For each environment (dev, staging, prod), create these secrets in Azure Key Vault:

#### Database Secrets
```yaml
POSTGRES_PASSWORD: Strong password for PostgreSQL
MONGODB_PASSWORD: Strong password for MongoDB/CosmosDB
REDIS_PASSWORD: Strong password for Redis Cache
```

#### Authentication Secrets
```yaml
JWT_ACCESS_SECRET: Random 256-bit secret for access tokens
JWT_REFRESH_SECRET: Random 256-bit secret for refresh tokens
```

#### Payment Provider Secrets
```yaml
STRIPE_SECRET_KEY: Stripe secret key (sk_test_... or sk_live_...)
STRIPE_WEBHOOK_SECRET: Stripe webhook signing secret (whsec_...)
PAYSTACK_SECRET_KEY: Paystack secret key (for African markets)
FLUTTERWAVE_SECRET_KEY: Flutterwave secret key
```

#### External API Secrets
```yaml
GOOGLE_MAPS_API_KEY: Google Maps Platform API key
MAPBOX_ACCESS_TOKEN: Mapbox API token (alternative to Google Maps)
```

#### Communication Secrets
```yaml
TWILIO_ACCOUNT_SID: Twilio account SID
TWILIO_AUTH_TOKEN: Twilio authentication token
SENDGRID_API_KEY: SendGrid API key for emails
FIREBASE_PROJECT_ID: Firebase project ID
FIREBASE_PRIVATE_KEY: Firebase service account private key
FIREBASE_CLIENT_EMAIL: Firebase service account email
```

#### Background Check Services
```yaml
CHECKR_API_KEY: Checkr API key for driver verification
STERLING_API_KEY: Sterling background check API key
```

#### Monitoring & Analytics
```yaml
DATADOG_API_KEY: Datadog API key
SENTRY_DSN: Sentry error tracking DSN
GRAFANA_ADMIN_PASSWORD: Grafana admin password
```

### Generate Secrets Script

```bash
#!/bin/bash
# generate-secrets.sh

# Generate JWT secrets
JWT_ACCESS_SECRET=$(openssl rand -base64 64 | tr -d '\n')
JWT_REFRESH_SECRET=$(openssl rand -base64 64 | tr -d '\n')

# Generate database passwords
POSTGRES_PASSWORD=$(openssl rand -base64 32 | tr -d '\n')
MONGODB_PASSWORD=$(openssl rand -base64 32 | tr -d '\n')
REDIS_PASSWORD=$(openssl rand -base64 32 | tr -d '\n')

# Store in Azure Key Vault
ENVIRONMENT="dev"  # or staging, prod
KEY_VAULT="rideflow-kv-${ENVIRONMENT}"

az keyvault secret set --vault-name $KEY_VAULT --name "JWT-ACCESS-SECRET" --value "$JWT_ACCESS_SECRET"
az keyvault secret set --vault-name $KEY_VAULT --name "JWT-REFRESH-SECRET" --value "$JWT_REFRESH_SECRET"
az keyvault secret set --vault-name $KEY_VAULT --name "POSTGRES-PASSWORD" --value "$POSTGRES_PASSWORD"
az keyvault secret set --vault-name $KEY_VAULT --name "MONGODB-PASSWORD" --value "$MONGODB_PASSWORD"
az keyvault secret set --vault-name $KEY_VAULT --name "REDIS-PASSWORD" --value "$REDIS_PASSWORD"

echo "Secrets generated and stored in Key Vault: $KEY_VAULT"
```

---

## Dockerfile Templates

Create Dockerfiles for each service type:

### Node.js Service Dockerfile

```dockerfile
# services/auth-service/Dockerfile
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci --only=production

# Copy source code
COPY . .

# Build TypeScript
RUN npm run build

# Production stage
FROM node:20-alpine

WORKDIR /app

# Copy dependencies and built files
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/package*.json ./

# Create non-root user
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodejs -u 1001

USER nodejs

EXPOSE 8001

HEALTHCHECK --interval=30s --timeout=3s --start-period=40s --retries=3 \
  CMD node -e "require('http').get('http://localhost:8001/health', (r) => process.exit(r.statusCode === 200 ? 0 : 1))"

CMD ["node", "dist/index.js"]
```

### Go Service Dockerfile

```dockerfile
# services/trip-service/Dockerfile
FROM golang:1.21-alpine AS builder

WORKDIR /app

# Copy go mod files
COPY go.mod go.sum ./
RUN go mod download

# Copy source code
COPY . .

# Build binary
RUN CGO_ENABLED=0 GOOS=linux go build -a -installsuffix cgo -o trip-service ./cmd/server

# Production stage
FROM alpine:latest

RUN apk --no-cache add ca-certificates

WORKDIR /root/

# Copy binary from builder
COPY --from=builder /app/trip-service .

# Create non-root user
RUN addgroup -g 1001 -S appuser && \
    adduser -S appuser -u 1001 -G appuser

USER appuser

EXPOSE 8004

HEALTHCHECK --interval=30s --timeout=3s --start-period=40s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:8004/health || exit 1

CMD ["./trip-service"]
```

### Python Service Dockerfile

```dockerfile
# services/pricing-service/Dockerfile
FROM python:3.11-slim AS builder

WORKDIR /app

# Install dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir --user -r requirements.txt

# Production stage
FROM python:3.11-slim

WORKDIR /app

# Copy dependencies
COPY --from=builder /root/.local /root/.local

# Copy source code
COPY . .

# Create non-root user
RUN useradd -m -u 1001 appuser && chown -R appuser:appuser /app

USER appuser

# Update PATH
ENV PATH=/root/.local/bin:$PATH

EXPOSE 8006

HEALTHCHECK --interval=30s --timeout=3s --start-period=40s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8006/health').read()"

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8006"]
```

### React Admin Portal Dockerfile

```dockerfile
# apps/admin-portal/Dockerfile
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci

# Copy source code
COPY . .

# Build for production
RUN npm run build

# Production stage with nginx
FROM nginx:alpine

# Copy built files
COPY --from=builder /app/dist /usr/share/nginx/html

# Copy nginx config
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Create non-root user
RUN chown -R nginx:nginx /usr/share/nginx/html && \
    chown -R nginx:nginx /var/cache/nginx && \
    chown -R nginx:nginx /var/log/nginx && \
    chown -R nginx:nginx /etc/nginx/conf.d

USER nginx

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=40s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:80/health || exit 1

CMD ["nginx", "-g", "daemon off;"]
```

---

## Terraform Configuration

### Directory Structure

```
infrastructure/terraform/
├── modules/
│   ├── aks/
│   │   ├── main.tf
│   │   ├── variables.tf
│   │   └── outputs.tf
│   ├── database/
│   │   ├── main.tf
│   │   ├── variables.tf
│   │   └── outputs.tf
│   ├── networking/
│   │   ├── main.tf
│   │   ├── variables.tf
│   │   └── outputs.tf
│   └── storage/
│       ├── main.tf
│       ├── variables.tf
│       └── outputs.tf
└── environments/
    ├── dev/
    │   ├── main.tf
    │   ├── variables.tf
    │   ├── dev.tfvars
    │   └── backend.tf
    ├── staging/
    │   ├── main.tf
    │   ├── variables.tf
    │   ├── staging.tfvars
    │   └── backend.tf
    └── production/
        ├── main.tf
        ├── variables.tf
        ├── production.tfvars
        └── backend.tf
```

### Backend Configuration

```hcl
# infrastructure/terraform/environments/dev/backend.tf
terraform {
  backend "azurerm" {
    resource_group_name  = "rideflow-rg"
    storage_account_name = "rideflowterraformstate"
    container_name       = "tfstate"
    key                  = "dev.tfstate"
  }
}
```

### Example Main Configuration

```hcl
# infrastructure/terraform/environments/dev/main.tf
module "networking" {
  source = "../../modules/networking"

  environment         = "dev"
  vnet_address_space  = ["10.0.0.0/16"]
  subnet_prefixes     = ["10.0.1.0/24", "10.0.2.0/24"]
}

module "aks" {
  source = "../../modules/aks"

  environment           = "dev"
  cluster_name          = "rideflow-aks-dev"
  node_count            = 2
  vm_size               = "Standard_D4s_v3"
  vnet_subnet_id        = module.networking.aks_subnet_id
}

module "database" {
  source = "../../modules/database"

  environment           = "dev"
  postgres_server_name  = "rideflow-postgres-dev"
  postgres_sku          = "B_Gen5_2"
  mongodb_account_name  = "rideflow-mongodb-dev"
  redis_name            = "rideflow-redis-dev"
  redis_sku             = "Basic"
}
```

---

## Troubleshooting

### Common Issues

#### 1. Docker Build Failures

**Problem:** Docker build fails with permission errors

**Solution:**
```bash
# Ensure Dockerfile has correct user permissions
RUN chown -R appuser:appuser /app
USER appuser
```

#### 2. Kubernetes Deployment Failures

**Problem:** Pods fail to start due to ImagePullBackOff

**Solution:**
```bash
# Verify ACR service connection
az acr login --name rideflowacr

# Create image pull secret
kubectl create secret docker-registry acr-secret \
  --docker-server=rideflowacr.azurecr.io \
  --docker-username=<acr-username> \
  --docker-password=<acr-password> \
  --namespace=rideflow-dev
```

#### 3. Terraform State Lock

**Problem:** Terraform state is locked

**Solution:**
```bash
# Force unlock (use with caution)
terraform force-unlock <lock-id>
```

#### 4. Variable Group Not Found

**Problem:** Pipeline fails with "Variable group not found"

**Solution:**
- Verify variable group exists in Azure DevOps
- Check pipeline has permissions to access variable group
- Grant pipeline access: Library > Variable Groups > [group] > Pipeline permissions

#### 5. Service Connection Permission Issues

**Problem:** Pipeline fails with authorization errors

**Solution:**
```bash
# Grant service principal required permissions
az role assignment create \
  --assignee <service-principal-id> \
  --role Contributor \
  --scope /subscriptions/<subscription-id>
```

---

## Next Steps

1. **Create Azure Resources**
   - Run Terraform to create base infrastructure
   - Set up Key Vaults and store secrets

2. **Configure Pipelines**
   - Import YAML files into Azure DevOps
   - Set up service connections
   - Create variable groups
   - Configure environments with approval gates

3. **Test Pipelines**
   - Run build pipeline on dev branch
   - Verify Docker images are pushed to ACR
   - Test deployment to dev environment

4. **Production Readiness**
   - Set up monitoring and alerting
   - Configure backup strategies
   - Implement disaster recovery plan
   - Document runbooks

---

## Support

For issues or questions:
- **Email:** devops@rideflow.io
- **Slack:** #rideflow-devops
- **Documentation:** https://docs.rideflow.io/cicd

---

**Last Updated:** December 2025
**Version:** 1.0
