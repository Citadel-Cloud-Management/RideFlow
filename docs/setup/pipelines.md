# Azure Pipelines Configuration Guide

**Organization:** citadelcloudmanagement
**Project:** RideHailing
**Repository:** https://dev.azure.com/citadelcloudmanagement/_git/RideHailing
**Pipelines URL:** https://dev.azure.com/citadelcloudmanagement/RideHailing/_build

---

## Table of Contents

1. [Overview](#overview)
2. [Quick Start](#quick-start)
3. [Pipeline Summary](#pipeline-summary)
4. [Prerequisites](#prerequisites)
5. [Pipeline Configuration Details](#pipeline-configuration-details)
6. [Variable Groups](#variable-groups)
7. [Environments](#environments)
8. [Automation Scripts](#automation-scripts)
9. [Testing and Validation](#testing-and-validation)
10. [Troubleshooting](#troubleshooting)
11. [Best Practices](#best-practices)

---

## Overview

This guide covers the complete Azure Pipelines configuration for the RideFlow platform, including 6 pipelines for CI/CD, infrastructure management, and multi-environment deployments.

### Pipeline Architecture

```
RideFlow-Build (main)
    |-- Builds Docker images
    |-- Publishes artifacts (manifests, charts)
    |-- Triggers --> RideFlow-Release

RideFlow-Release
    |-- Consumes: RideFlow-Build artifacts
    |-- Deploys: Dev --> Staging --> Production

RideFlow-Infrastructure
    |-- Independent (Terraform)
    |-- Creates: AKS, ACR, databases, networking

RideFlow-CI
    |-- Lightweight validation
    |-- Triggers --> RideFlow-Deploy-Staging

RideFlow-Deploy-Staging
    |-- Deploys to: AKS staging

RideFlow-Deploy-Production
    |-- Manual trigger only
    |-- Canary deployment
    |-- Requires approval
```

---

## Quick Start

### Automated Import

```powershell
# Navigate to scripts directory
cd scripts

# Run import script (replace YOUR_PAT with actual token)
.\import-pipelines.ps1 -PAT "YOUR_PAT_TOKEN"

# Optional: Dry run
.\import-pipelines.ps1 -PAT "YOUR_PAT_TOKEN" -DryRun
```

### Generate Personal Access Token

1. Navigate to: https://dev.azure.com/citadelcloudmanagement/_usersSettings/tokens
2. Click "New Token"
3. Configure:
   - Name: Pipeline Import Script
   - Organization: citadelcloudmanagement
   - Scopes: Build (Read & Execute), Code (Read), Project and Team (Read)
4. Copy the token immediately

### Verify Pipeline Creation

1. Navigate to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_build
2. Verify all 6 pipelines are listed
3. Check each pipeline's configuration

---

## Pipeline Summary

| # | Pipeline Name | YAML File | Folder | Trigger | Duration | Purpose |
|---|---------------|-----------|--------|---------|----------|---------|
| 1 | RideFlow-Build | azure-pipelines-build.yml | \Build | main, dev, feature/* | 45-60m | Build & test all services |
| 2 | RideFlow-CI | azure-pipelines-ci.yml | \CI | main, develop, staging | 5-10m | Lightweight CI validation |
| 3 | RideFlow-Release | azure-pipelines-release.yml | \Release | Manual | 90-120m | Multi-env deployment |
| 4 | RideFlow-Infrastructure | azure-pipelines-infra.yml | \Infrastructure | main (terraform/**) | 30-45m | Terraform infrastructure |
| 5 | RideFlow-Deploy-Staging | azure-pipelines-cd-staging.yml | \Deploy | Pipeline (CI/staging) | 15-20m | Staging deployment |
| 6 | RideFlow-Deploy-Production | azure-pipelines-cd-prod.yml | \Deploy | Manual | 45-60m | Production deployment |

---

## Prerequisites

### Azure DevOps Access

- [ ] Access to citadelcloudmanagement organization
- [ ] Member of RideHailing project
- [ ] Build Administrator or Project Administrator role

### Repository Setup

- [ ] RideHailing repository migrated to Azure DevOps
- [ ] All 6 YAML files present in repository root
- [ ] Main branch configured as default

### Azure Resources

- [ ] Azure Container Registry (ACR)
- [ ] Azure Kubernetes Service (AKS) clusters (Dev, Staging, Production)
- [ ] Azure Storage Account (for Terraform state)
- [ ] Azure Key Vault (for secrets)

### Service Connections

- [ ] `rideflow-azure-subscription` (Azure Resource Manager)
- [ ] `rideflow-acr-connection` (Docker Registry)
- [ ] `rideflow-aks-dev-connection` (Kubernetes)
- [ ] `rideflow-aks-staging-connection` (Kubernetes)
- [ ] `rideflow-aks-prod-connection` (Kubernetes)

---

## Pipeline Configuration Details

### 1. RideFlow-Build Pipeline

**Purpose:** Builds, tests, and containerizes all services

| Setting | Value |
|---------|-------|
| Name | RideFlow-Build |
| YAML Path | azure-pipelines-build.yml |
| Trigger Branches | main, dev, feature/* |
| Trigger Paths (Exclude) | docs/**, *.md |
| PR Triggers | main, dev |
| Agent Pool | Azure Pipelines (ubuntu-latest) |
| Estimated Duration | 45-60 minutes |

**Stages:**
1. CodeQuality - Run linters, tests, security scans
2. BuildDockerImages - Build and push Docker images
3. PublishArtifacts - Publish K8s manifests and Helm charts
4. IntegrationTests - Run integration test suite

**Artifacts Produced:**
- Docker images in ACR (tagged with Build ID)
- kubernetes-manifests artifact
- helm-charts artifact
- build-report artifact

**Required Variables:**
- `acrName`: rideflowacr
- `acrServiceConnection`: rideflow-acr-connection
- `imageTag`: $(Build.BuildId)
- `nodeVersion`: 20.x
- `goVersion`: 1.21
- `pythonVersion`: 3.11
- `flutterVersion`: 3.16.0

### 2. RideFlow-CI Pipeline

**Purpose:** Lightweight CI for validation

| Setting | Value |
|---------|-------|
| Name | RideFlow-CI |
| YAML Path | azure-pipelines-ci.yml |
| Trigger Branches | main, develop, staging, feature/*, release/*, hotfix/* |
| Trigger Paths (Exclude) | README.md, docs/**, **/*.md |
| PR Triggers | main, develop, staging |
| Agent Pool | Azure Pipelines (ubuntu-latest) |
| Estimated Duration | 5-10 minutes |

**Stages:**
1. Build - Lint, security scan, validate structure
2. Test - Documentation tests
3. Publish - Publish artifacts

**Variable Groups:**
- RideHailing-Shared
- RideHailing-Dev

### 3. RideFlow-Release Pipeline

**Purpose:** Deploy to Dev, Staging, and Production with progressive rollout

| Setting | Value |
|---------|-------|
| Name | RideFlow-Release |
| YAML Path | azure-pipelines-release.yml |
| Trigger | Manual (none) |
| Resource Pipeline | RideFlow-Build-Pipeline |
| Agent Pool | Azure Pipelines (ubuntu-latest) |
| Estimated Duration | 90-120 minutes (with approvals) |

**Stages:**
1. DeployDev - Deploy to development (automatic)
2. DeployStaging - Canary deployment (25%, 50%, 100%)
3. DeployProduction - Blue-green with approval gate
4. Notifications - Send deployment notifications

**Deployment Strategies:**
- Dev: Direct deployment
- Staging: Canary (25% -> 50% -> 100%)
- Production: Blue-Green with manual approval

**Variable Groups:**
- rideflow-dev-variables
- rideflow-staging-variables
- rideflow-prod-variables

**Environments:**
- rideflow-dev
- rideflow-staging
- rideflow-production (with approvals)

### 4. RideFlow-Infrastructure Pipeline

**Purpose:** Provision and manage Azure infrastructure using Terraform

| Setting | Value |
|---------|-------|
| Name | RideFlow-Infrastructure |
| YAML Path | azure-pipelines-infra.yml |
| Trigger Branches | main |
| Trigger Paths (Include) | infrastructure/terraform/** |
| Agent Pool | Azure Pipelines (ubuntu-latest) |
| Estimated Duration | 30-45 minutes |

**Stages:**
1. ValidateTerraform - Format check, validate, security scan
2. PlanInfrastructure - Generate Terraform plans
3. ApplyDev - Apply to Dev
4. ApplyStaging - Apply to Staging
5. ApplyProduction - Apply to Production (with approval)
6. PostDeployment - Configure K8s, DNS, backups
7. ValidateInfrastructure - Verify all resources

**Required Variables:**
- `terraformVersion`: 1.6.0
- `azureSubscription`: rideflow-azure-subscription
- `resourceGroupName`: rideflow-rg
- `location`: eastus
- `terraformStateStorageAccount`: rideflowterraformstate
- `terraformStateContainer`: tfstate

### 5. RideFlow-Deploy-Staging Pipeline

**Purpose:** Dedicated staging deployment

| Setting | Value |
|---------|-------|
| Name | RideFlow-Deploy-Staging |
| YAML Path | azure-pipelines-cd-staging.yml |
| Trigger | Pipeline trigger (RideHailing-CI, staging branch) |
| Agent Pool | Azure Pipelines (ubuntu-latest) |
| Estimated Duration | 15-20 minutes |

**Stages:**
1. PreDeployment - Environment validation
2. DeployStaging - Deploy to AKS
3. SmokeTests - Run smoke tests
4. Notification - Notify team

**Variable Groups:**
- RideHailing-Shared
- RideHailing-Staging

### 6. RideFlow-Deploy-Production Pipeline

**Purpose:** Production deployment with canary rollout and approval gates

| Setting | Value |
|---------|-------|
| Name | RideFlow-Deploy-Production |
| YAML Path | azure-pipelines-cd-prod.yml |
| Trigger | Manual (none) |
| Agent Pool | Azure Pipelines (ubuntu-latest) |
| Estimated Duration | 45-60 minutes |

**Stages:**
1. PreDeploymentChecks - Validate production readiness
2. Approval - Manual approval gate (24-hour timeout)
3. DeployProduction - Canary (25%, 50%, 100%)
4. PostDeployment - Health checks and smoke tests
5. Rollback - Automatic rollback on failure

**Variable Groups:**
- RideHailing-Shared
- RideHailing-Production

---

## Variable Groups

### RideHailing-Shared

**Used by:** RideFlow-CI, RideFlow-Deploy-Staging, RideFlow-Deploy-Production

| Variable | Value | Secret |
|----------|-------|--------|
| ACR_NAME | rideflowacr | No |
| DOCKER_BUILDKIT | 1 | No |
| HELM_VERSION | 3.13.0 | No |
| NODE_VERSION | 20.x | No |
| GO_VERSION | 1.21.x | No |
| PYTHON_VERSION | 3.11 | No |

### RideHailing-Dev

**Used by:** RideFlow-CI

| Variable | Value | Secret |
|----------|-------|--------|
| ENVIRONMENT | dev | No |
| AKS_CLUSTER | aks-ridehailing-dev | No |
| RESOURCE_GROUP | rg-ridehailing-dev | No |
| LOG_LEVEL | debug | No |

### RideHailing-Staging

**Used by:** RideFlow-Deploy-Staging

| Variable | Value | Secret |
|----------|-------|--------|
| ENVIRONMENT | staging | No |
| AKS_CLUSTER | aks-ridehailing-staging | No |
| RESOURCE_GROUP | rg-ridehailing-staging | No |
| ACR_NAME | acrridehailingstaging | No |
| LOG_LEVEL | info | No |

### RideHailing-Production

**Used by:** RideFlow-Deploy-Production

| Variable | Value | Secret |
|----------|-------|--------|
| ENVIRONMENT | production | No |
| AKS_CLUSTER | aks-ridehailing-prod | No |
| RESOURCE_GROUP | rg-ridehailing-prod | No |
| ACR_NAME | acrridehailingprod | No |
| LOG_LEVEL | warn | No |

### rideflow-dev-variables (Secrets)

| Variable | Secret | Notes |
|----------|--------|-------|
| POSTGRES_PASSWORD | Yes | PostgreSQL password |
| MONGODB_PASSWORD | Yes | MongoDB password |
| REDIS_PASSWORD | Yes | Redis password |
| JWT_ACCESS_SECRET | Yes | JWT signing key |
| JWT_REFRESH_SECRET | Yes | JWT refresh token key |

### rideflow-staging-variables (Secrets)

| Variable | Secret | Notes |
|----------|--------|-------|
| POSTGRES_PASSWORD | Yes | Staging DB password |
| MONGODB_PASSWORD | Yes | Staging MongoDB |
| REDIS_PASSWORD | Yes | Staging Redis |
| JWT_ACCESS_SECRET | Yes | Staging JWT |
| STRIPE_SECRET_KEY | Yes | Stripe test API key |
| GOOGLE_MAPS_API_KEY | Yes | Maps API key |

### rideflow-prod-variables (Secrets)

| Variable | Secret | Notes |
|----------|--------|-------|
| POSTGRES_PASSWORD | Yes | Production DB password |
| MONGODB_PASSWORD | Yes | Production MongoDB |
| REDIS_PASSWORD | Yes | Production Redis |
| JWT_ACCESS_SECRET | Yes | Production JWT |
| STRIPE_SECRET_KEY | Yes | Production Stripe |
| GOOGLE_MAPS_API_KEY | Yes | Maps API key |
| TWILIO_AUTH_TOKEN | Yes | Twilio token |
| SENDGRID_API_KEY | Yes | SendGrid key |
| SLACK_WEBHOOK_URL | Yes | Notifications |
| SNYK_TOKEN | Yes | Security scanning |

---

## Environments

| Environment Name | Description | Approvals | Used By |
|------------------|-------------|-----------|---------|
| rideflow-dev | Development | None | RideFlow-Release |
| rideflow-staging | Staging | Optional (1) | RideFlow-Release |
| rideflow-production | Production | REQUIRED (2) | RideFlow-Release |
| RideHailing-Staging | Staging deployment | None | RideFlow-Deploy-Staging |
| RideHailing-Production | Production deployment | REQUIRED (1) | RideFlow-Deploy-Production |
| rideflow-infra-dev | Dev infrastructure | None | RideFlow-Infrastructure |
| rideflow-infra-staging | Staging infrastructure | None | RideFlow-Infrastructure |
| rideflow-infra-production | Prod infrastructure | REQUIRED (2) | RideFlow-Infrastructure |

### Production Approval Configuration

1. Navigate to: Pipelines > Environments > rideflow-production
2. Click "Approvals and checks"
3. Add "Approvals" check:
   - Approvers: DevOps Lead, Engineering Manager (minimum 2)
   - Timeout: 24 hours
   - Instructions: Review staging deployment and approve production release

---

## Automation Scripts

### Pipeline Testing Scripts

| Script | Purpose |
|--------|---------|
| test-pipeline.ps1 | Test and monitor pipelines |
| pipeline-health-check.ps1 | Health monitoring and reporting |
| import-pipelines.ps1 | Import all pipelines via API |

### Usage Examples

**List All Pipelines:**
```powershell
.\test-pipeline.ps1 -Action List
```

**Trigger Pipeline:**
```powershell
.\test-pipeline.ps1 -Action Trigger -PipelineName "CI-Pipeline" -Branch "develop" -WaitForCompletion
```

**Check Health:**
```powershell
.\pipeline-health-check.ps1 -RecentRuns 10
```

**Get Build Logs:**
```powershell
.\test-pipeline.ps1 -Action Logs -BuildId 12345 -OutputFormat Detailed
```

**Generate Health Report:**
```powershell
.\pipeline-health-check.ps1 -OutputFormat Html -ExportPath "health-report.html"
```

---

## Testing and Validation

### Pre-Run Checklist

- [ ] Service connections working
- [ ] Variable groups configured
- [ ] Environments created
- [ ] Agents available
- [ ] Repository access verified

### Test Scenarios

1. **CI Pipeline Test**
   - Trigger on develop branch
   - Verify lint, test, build stages
   - Check artifacts published

2. **Build Pipeline Test**
   - Trigger on main branch
   - Verify Docker images built
   - Check images pushed to ACR

3. **Deployment Test**
   - Deploy to dev environment
   - Verify application health
   - Run smoke tests

4. **PR Validation Test**
   - Create PR to main
   - Verify PR build triggers
   - Check status checks

### Validation Commands

```powershell
# List pipelines
az pipelines list --organization https://dev.azure.com/citadelcloudmanagement --project RideHailing

# Get pipeline details
az pipelines show --name "RideFlow-Build" --organization https://dev.azure.com/citadelcloudmanagement --project RideHailing

# List runs
az pipelines runs list --organization https://dev.azure.com/citadelcloudmanagement --project RideHailing
```

---

## Troubleshooting

### Common Issues

#### Issue: Pipeline Not Found

**Symptoms:** Pipeline cannot be found when selecting YAML

**Solutions:**
1. Ensure YAML files are committed to main branch
2. Refresh repository in Azure DevOps
3. Check file permissions

#### Issue: Service Connection Not Found

**Symptoms:** Pipeline fails with "service connection not found"

**Solutions:**
1. Verify connection exists in Project Settings
2. Check connection name matches YAML exactly
3. Grant permissions: Edit connection > Security > Grant access to all pipelines

#### Issue: No Hosted Parallelism

**Symptoms:** "No hosted parallelism has been purchased or granted"

**Solutions:**
1. Request free tier: https://aka.ms/azpipelines-parallelism-request
2. Purchase parallelism in organization settings
3. Use self-hosted agents

#### Issue: Docker Push Fails

**Symptoms:** "denied: authentication required"

**Solutions:**
1. Verify ACR service connection
2. Check service principal has AcrPush role
3. Regenerate service connection

#### Issue: Kubernetes Deployment Fails

**Symptoms:** "Unable to connect to cluster"

**Solutions:**
1. Verify AKS service connection
2. Check cluster is running: `az aks show`
3. Verify namespace exists
4. Check RBAC permissions

#### Issue: Terraform State Lock

**Symptoms:** "Error locking state"

**Solutions:**
```bash
az storage blob lease break \
  --account-name rideflowterraformstate \
  --container-name tfstate \
  --blob-name production.tfstate
```

#### Issue: Agent Offline

**Solutions:**
1. Check agent status in agent pool
2. Restart agent service
3. Verify network connectivity
4. Re-register agent if needed

#### Issue: Variable Not Found

**Solutions:**
1. Check variable group is linked to pipeline
2. Verify variable name spelling
3. Check variable scope (Pipeline, Stage, Job)

### Diagnostic Commands

```powershell
# Check agent status
az pipelines agent list --pool-id <pool-id>

# Verify ACR access
az acr login --name <registry-name>
az acr repository list --name <registry-name>

# Test AKS connection
az aks get-credentials --name <cluster-name> --resource-group <rg-name>
kubectl cluster-info

# Check Azure permissions
az role assignment list --assignee <service-principal-id>
```

---

## Best Practices

### Pipeline Structure

- Use templates for reusability
- Define variables in one place
- Use stages for logical separation
- Implement proper error handling

### Security

- Store secrets in Key Vault
- Use service connections
- Limit permissions
- Audit pipeline runs
- Never commit secrets to YAML files

### Performance

- Use caching for dependencies
- Parallelize independent jobs
- Optimize Docker builds with BuildKit
- Minimize agent time

### Maintainability

- Document pipeline purpose
- Comment complex logic
- Use descriptive names
- Version control pipeline code

### Monitoring

- Run daily health checks
- Generate weekly reports
- Set up alerts for failure rate > 25%
- Monitor build duration trends

---

## Services Built

### Node.js Services (6)
1. auth-service
2. user-service
3. driver-service
4. payment-service
5. notification-service
6. location-service

### Go Services (2)
7. trip-service
8. dispatch-engine

### Python Services (3)
9. pricing-service
10. analytics-service
11. ai-ml-service

### Frontend (1)
12. admin-portal (React)

### Mobile Apps (2)
13. rider-app (Flutter)
14. driver-app (Flutter)

**Total: 14 components**

---

## Important URLs

| Resource | URL |
|----------|-----|
| Project Home | https://dev.azure.com/citadelcloudmanagement/RideHailing |
| Pipelines | https://dev.azure.com/citadelcloudmanagement/RideHailing/_build |
| Environments | https://dev.azure.com/citadelcloudmanagement/RideHailing/_environments |
| Library | https://dev.azure.com/citadelcloudmanagement/RideHailing/_library |
| Service Connections | https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/adminservices |
| Repository | https://dev.azure.com/citadelcloudmanagement/_git/RideHailing |

---

## Support Resources

### Documentation

- [Azure DevOps Pipelines](https://docs.microsoft.com/azure/devops/pipelines/)
- [YAML Schema Reference](https://docs.microsoft.com/azure/devops/pipelines/yaml-schema)
- [Service Endpoints](https://docs.microsoft.com/azure/devops/pipelines/library/service-endpoints)

### Contact Information

- DevOps Team: devops@citadelcloudmanagement.com
- Platform Team: platform@citadelcloudmanagement.com

---

*Document Version: 2.0 (Consolidated)*
*Last Updated: 2026-01-12*
*Organization: citadelcloudmanagement*
*Project: RideHailing*
