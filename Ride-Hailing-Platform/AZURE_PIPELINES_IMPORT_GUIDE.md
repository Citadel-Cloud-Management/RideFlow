# Azure Pipelines Import Guide
# RideFlow Platform - Complete Pipeline Configuration

**Organization:** citadelcloudmanagement
**Project:** RideHailing
**Repository:** https://dev.azure.com/citadelcloudmanagement/_git/RideHailing
**Pipelines URL:** https://dev.azure.com/citadelcloudmanagement/RideHailing/_build

**Document Version:** 1.0
**Created:** 2025-12-02

---

## Table of Contents

1. [Overview](#overview)
2. [Prerequisites](#prerequisites)
3. [Quick Start - Automated Import](#quick-start---automated-import)
4. [Manual Import Instructions](#manual-import-instructions)
5. [Pipeline Configuration Details](#pipeline-configuration-details)
6. [Service Connections Setup](#service-connections-setup)
7. [Variable Groups Configuration](#variable-groups-configuration)
8. [Environment Configuration](#environment-configuration)
9. [Agent Pool Settings](#agent-pool-settings)
10. [Trigger Configuration](#trigger-configuration)
11. [Approval Gates Setup](#approval-gates-setup)
12. [Troubleshooting](#troubleshooting)

---

## Overview

This guide provides comprehensive instructions for importing 6 Azure Pipelines into the RideHailing project:

| Pipeline | YAML File | Purpose |
|----------|-----------|---------|
| RideFlow-Build | azure-pipelines-build.yml | Build, test, and push Docker images |
| RideFlow-CI | azure-pipelines-ci.yml | Continuous integration and validation |
| RideFlow-Release | azure-pipelines-release.yml | Multi-environment deployment |
| RideFlow-Infrastructure | azure-pipelines-infra.yml | Terraform infrastructure management |
| RideFlow-Deploy-Staging | azure-pipelines-cd-staging.yml | Staging environment deployment |
| RideFlow-Deploy-Production | azure-pipelines-cd-prod.yml | Production deployment with approvals |

---

## Prerequisites

### 1. Azure DevOps Access
- [ ] Access to citadelcloudmanagement organization
- [ ] Member of RideHailing project
- [ ] Build Administrator or Project Administrator role

### 2. Repository Setup
- [ ] RideHailing repository migrated to Azure DevOps
- [ ] All 6 YAML files present in repository root
- [ ] Main branch configured as default

### 3. Azure Resources (Required for pipelines to run)
- [ ] Azure Container Registry (ACR)
- [ ] Azure Kubernetes Service (AKS) clusters (Dev, Staging, Production)
- [ ] Azure Storage Account (for Terraform state)
- [ ] Azure Key Vault (for secrets)

### 4. Authentication
- [ ] Personal Access Token (PAT) with Build permissions
- [ ] Azure service principal for deployments

---

## Quick Start - Automated Import

### Using PowerShell Script

The automated script creates all pipelines via Azure DevOps REST API.

**Step 1:** Generate Personal Access Token

1. Navigate to: https://dev.azure.com/citadelcloudmanagement/_usersSettings/tokens
2. Click "New Token"
3. Configure:
   - **Name:** Pipeline Import Script
   - **Organization:** citadelcloudmanagement
   - **Expiration:** 90 days
   - **Scopes:**
     - Build (Read & Execute)
     - Code (Read)
     - Project and Team (Read)
4. Click "Create"
5. **Copy the token immediately** (you won't see it again)

**Step 2:** Run the Import Script

```powershell
# Navigate to scripts directory
cd C:\Users\kogun\OneDrive\Documents\RideFlow\scripts

# Run the script (replace YOUR_PAT_TOKEN with actual token)
.\import-pipelines.ps1 -PAT "YOUR_PAT_TOKEN"

# Optional: Dry run to see what would be created
.\import-pipelines.ps1 -PAT "YOUR_PAT_TOKEN" -DryRun

# Optional: Specify different organization/project
.\import-pipelines.ps1 `
    -Organization "citadelcloudmanagement" `
    -Project "RideHailing" `
    -RepositoryId "RideHailing" `
    -PAT "YOUR_PAT_TOKEN"
```

**Step 3:** Verify Pipeline Creation

1. Navigate to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_build
2. Verify all 6 pipelines are listed
3. Check each pipeline's configuration

**Expected Output:**

```
========================================
Azure DevOps Pipeline Import Script
RideFlow Platform
========================================

INFO: Organization: citadelcloudmanagement
INFO: Project: RideHailing
INFO: Repository: RideHailing

STEP 1: Fetching Repository Information
SUCCESS: Repository found: RideHailing (ID: xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx)

STEP 2: Creating Pipelines

----------------------------------------
INFO: Creating pipeline: RideFlow-Build
SUCCESS: Pipeline created: RideFlow-Build (ID: 1)
INFO: Pipeline URL: https://dev.azure.com/citadelcloudmanagement/RideHailing/_build?definitionId=1

[... repeated for all 6 pipelines ...]

========================================
PIPELINE IMPORT SUMMARY
========================================

Pipeline: RideFlow-Build
  Status: Created
  ID: 1
  URL: https://dev.azure.com/citadelcloudmanagement/RideHailing/_build?definitionId=1

[... summary for all pipelines ...]

========================================
NEXT STEPS
========================================
```

---

## Manual Import Instructions

If you prefer manual creation or the script fails, follow these step-by-step instructions.

### Pipeline 1: RideFlow-Build

**Screenshot Description 1: Navigate to Pipelines**
1. Open browser to: https://dev.azure.com/citadelcloudmanagement/RideHailing
2. Click "Pipelines" in left navigation menu
3. Click "Pipelines" submenu
4. You'll see the pipelines list page (may be empty initially)

**Screenshot Description 2: Create New Pipeline**
1. Click the "New pipeline" button (blue button, top-right)
2. You'll see "Where is your code?" screen

**Screenshot Description 3: Select Repository Location**
1. Click "Azure Repos Git" (first option)
2. On the next screen, select "RideHailing" repository
3. Click "Continue"

**Screenshot Description 4: Configure Pipeline**
1. On "Configure your pipeline" screen, select "Existing Azure Pipelines YAML file"
2. A panel will slide in from the right

**Screenshot Description 5: Select YAML File**
1. In the right panel:
   - **Branch:** main (dropdown)
   - **Path:** /azure-pipelines-build.yml (dropdown)
2. Click "Continue"

**Screenshot Description 6: Review Pipeline YAML**
1. You'll see the YAML content displayed
2. Click the dropdown arrow next to "Run" button
3. Select "Save" (don't run yet)

**Screenshot Description 7: Rename Pipeline**
1. After saving, click the three dots (•••) next to "Run pipeline"
2. Select "Rename/move"
3. Enter:
   - **Name:** RideFlow-Build
   - **Folder:** \Build (optional, creates organization)
4. Click "Save"

**Screenshot Description 8: Configure Triggers (Optional)**
1. Click "Edit" on the pipeline
2. Click the three dots (•••) in top-right
3. Select "Triggers"
4. Configure:
   - **Enable continuous integration:** Checked
   - **Branch filters:** Include main, dev, feature/*
   - **Path filters:** Exclude docs/**, *.md
5. Click "Save & queue" dropdown, select "Save"

**Repeat Steps for Remaining Pipelines:**

### Pipeline 2: RideFlow-CI
- YAML Path: `/azure-pipelines-ci.yml`
- Name: `RideFlow-CI`
- Folder: `\CI`

### Pipeline 3: RideFlow-Release
- YAML Path: `/azure-pipelines-release.yml`
- Name: `RideFlow-Release`
- Folder: `\Release`
- **Note:** Set trigger to "none" (manual only)

### Pipeline 4: RideFlow-Infrastructure
- YAML Path: `/azure-pipelines-infra.yml`
- Name: `RideFlow-Infrastructure`
- Folder: `\Infrastructure`

### Pipeline 5: RideFlow-Deploy-Staging
- YAML Path: `/azure-pipelines-cd-staging.yml`
- Name: `RideFlow-Deploy-Staging`
- Folder: `\Deploy`
- **Note:** Set trigger to "none" (triggered by build)

### Pipeline 6: RideFlow-Deploy-Production
- YAML Path: `/azure-pipelines-cd-prod.yml`
- Name: `RideFlow-Deploy-Production`
- Folder: `\Deploy`
- **Note:** Set trigger to "none" (manual only, requires approval)

---

## Pipeline Configuration Details

### 1. RideFlow-Build Pipeline

**Purpose:** Builds, tests, and containerizes all services

**Configuration:**

| Setting | Value |
|---------|-------|
| **Name** | RideFlow-Build |
| **YAML Path** | azure-pipelines-build.yml |
| **Trigger Branches** | main, dev, feature/* |
| **Trigger Paths (Exclude)** | docs/**, *.md |
| **PR Triggers** | main, dev |
| **Agent Pool** | Azure Pipelines (ubuntu-latest) |
| **Estimated Duration** | 45-60 minutes |

**Variable Groups to Link:**
- None (uses inline variables)

**Required Variables:**
- `acrName`: rideflowacr
- `acrServiceConnection`: rideflow-acr-connection
- `imageTag`: $(Build.BuildId)
- `nodeVersion`: 20.x
- `goVersion`: 1.21
- `pythonVersion`: 3.11
- `flutterVersion`: 3.16.0

**Service Connections Required:**
- `rideflow-acr-connection` (Azure Container Registry)

**Stages:**
1. **CodeQuality** - Run linters, tests, security scans
2. **BuildDockerImages** - Build and push Docker images
3. **PublishArtifacts** - Publish K8s manifests and Helm charts
4. **IntegrationTests** - Run integration test suite

**Artifacts Produced:**
- Docker images in ACR (tagged with Build ID)
- kubernetes-manifests artifact
- helm-charts artifact
- build-report artifact

---

### 2. RideFlow-CI Pipeline

**Purpose:** Lightweight CI for documentation and basic validation

**Configuration:**

| Setting | Value |
|---------|-------|
| **Name** | RideFlow-CI |
| **YAML Path** | azure-pipelines-ci.yml |
| **Trigger Branches** | main, develop, staging, feature/*, release/*, hotfix/* |
| **Trigger Paths (Exclude)** | README.md, docs/**, **/*.md |
| **PR Triggers** | main, develop, staging |
| **Agent Pool** | Azure Pipelines (ubuntu-latest) |
| **Estimated Duration** | 5-10 minutes |

**Variable Groups to Link:**
- RideHailing-Shared
- RideHailing-Dev

**Required Variables:**
- `NODE_VERSION`: 20.x
- `GO_VERSION`: 1.21.x
- `PYTHON_VERSION`: 3.11
- `FLUTTER_VERSION`: 3.16.0

**Stages:**
1. **Build** - Lint, security scan, validate structure
2. **Test** - Documentation tests
3. **Publish** - Publish artifacts

---

### 3. RideFlow-Release Pipeline

**Purpose:** Deploy to Dev, Staging, and Production with progressive rollout

**Configuration:**

| Setting | Value |
|---------|-------|
| **Name** | RideFlow-Release |
| **YAML Path** | azure-pipelines-release.yml |
| **Trigger** | Manual (none) |
| **Resource Pipeline** | RideFlow-Build-Pipeline |
| **Agent Pool** | Azure Pipelines (ubuntu-latest) |
| **Estimated Duration** | 90-120 minutes (with approvals) |

**Variable Groups to Link:**
- rideflow-dev-variables
- rideflow-staging-variables
- rideflow-prod-variables

**Required Service Connections:**
- `rideflow-acr-connection`
- `rideflow-aks-dev-connection`
- `rideflow-aks-staging-connection`
- `rideflow-aks-prod-connection`

**Environments Required:**
- rideflow-dev
- rideflow-staging
- rideflow-production (with approvals)

**Stages:**
1. **DeployDev** - Deploy to development (automatic)
2. **DeployStaging** - Canary deployment to staging (25%, 50%, 100%)
3. **DeployProduction** - Blue-green deployment with approval gate
4. **Notifications** - Send deployment notifications

**Deployment Strategy:**
- **Dev:** Direct deployment
- **Staging:** Canary (25% → 50% → 100%)
- **Production:** Blue-Green with manual approval

---

### 4. RideFlow-Infrastructure Pipeline

**Purpose:** Provision and manage Azure infrastructure using Terraform

**Configuration:**

| Setting | Value |
|---------|-------|
| **Name** | RideFlow-Infrastructure |
| **YAML Path** | azure-pipelines-infra.yml |
| **Trigger Branches** | main |
| **Trigger Paths (Include)** | infrastructure/terraform/** |
| **Agent Pool** | Azure Pipelines (ubuntu-latest) |
| **Estimated Duration** | 30-45 minutes |

**Required Variables:**
- `terraformVersion`: 1.6.0
- `azureSubscription`: rideflow-azure-subscription
- `resourceGroupName`: rideflow-rg
- `location`: eastus
- `terraformStateStorageAccount`: rideflowterraformstate
- `terraformStateContainer`: tfstate
- `terraformStateKey`: rideflow.tfstate

**Service Connections Required:**
- `rideflow-azure-subscription` (Azure Resource Manager)

**Environments Required:**
- rideflow-infra-dev
- rideflow-infra-staging
- rideflow-infra-production (with approvals)

**Stages:**
1. **ValidateTerraform** - Format check, validate, security scan
2. **PlanInfrastructure** - Generate Terraform plans for all environments
3. **ApplyDev** - Apply infrastructure to Dev
4. **ApplyStaging** - Apply infrastructure to Staging
5. **ApplyProduction** - Apply infrastructure to Production (with approval)
6. **PostDeployment** - Configure K8s, DNS, backups
7. **ValidateInfrastructure** - Verify all resources

---

### 5. RideFlow-Deploy-Staging Pipeline

**Purpose:** Dedicated staging deployment pipeline

**Configuration:**

| Setting | Value |
|---------|-------|
| **Name** | RideFlow-Deploy-Staging |
| **YAML Path** | azure-pipelines-cd-staging.yml |
| **Trigger** | Pipeline trigger (RideHailing-CI, staging branch) |
| **Agent Pool** | Azure Pipelines (ubuntu-latest) |
| **Estimated Duration** | 15-20 minutes |

**Variable Groups to Link:**
- RideHailing-Shared
- RideHailing-Staging

**Required Variables:**
- `ENVIRONMENT`: staging
- `AKS_CLUSTER`: aks-ridehailing-staging
- `RESOURCE_GROUP`: rg-ridehailing-staging
- `ACR_NAME`: acrridehailingstaging

**Environment Required:**
- RideHailing-Staging

**Stages:**
1. **PreDeployment** - Environment validation
2. **DeployStaging** - Deploy to AKS
3. **SmokeTests** - Run smoke tests
4. **Notification** - Notify team

---

### 6. RideFlow-Deploy-Production Pipeline

**Purpose:** Production deployment with canary rollout and approval gates

**Configuration:**

| Setting | Value |
|---------|-------|
| **Name** | RideFlow-Deploy-Production |
| **YAML Path** | azure-pipelines-cd-prod.yml |
| **Trigger** | Manual (none) |
| **Agent Pool** | Azure Pipelines (ubuntu-latest) |
| **Estimated Duration** | 45-60 minutes (with approvals and monitoring) |

**Variable Groups to Link:**
- RideHailing-Shared
- RideHailing-Production

**Required Variables:**
- `ENVIRONMENT`: production
- `AKS_CLUSTER`: aks-ridehailing-prod
- `RESOURCE_GROUP`: rg-ridehailing-prod
- `ACR_NAME`: acrridehailingprod

**Environment Required:**
- RideHailing-Production (with manual approval)

**Stages:**
1. **PreDeploymentChecks** - Validate production readiness
2. **Approval** - Manual approval gate (24-hour timeout)
3. **DeployProduction** - Canary deployment (25%, 50%, 100%)
4. **PostDeployment** - Health checks and smoke tests
5. **Rollback** - Automatic rollback on failure

**Deployment Strategy:**
- Canary increments: 25% → 50% → 100%
- Monitoring period: 30 seconds between increments
- Automatic rollback on errors

---

## Service Connections Setup

Service connections authenticate pipelines to external services.

### 1. Azure Container Registry Connection

**Screenshot Description: Create ACR Service Connection**

1. Navigate to: Project Settings → Service connections
2. Click "New service connection"
3. Select "Docker Registry"
4. Configure:
   - **Registry type:** Azure Container Registry
   - **Subscription:** Select your Azure subscription
   - **Azure container registry:** Select or create ACR
   - **Service connection name:** `rideflow-acr-connection`
   - **Grant access permission to all pipelines:** Checked
5. Click "Save"

**Required ACR Details:**
- **Registry name:** rideflowacr
- **Login server:** rideflowacr.azurecr.io
- **Subscription:** Your Azure subscription

---

### 2. Azure Kubernetes Service Connections

Create separate connections for each environment:

**Dev Connection:**
- **Name:** `rideflow-aks-dev-connection`
- **Cluster:** rideflow-aks-dev
- **Namespace:** rideflow-dev

**Staging Connection:**
- **Name:** `rideflow-aks-staging-connection`
- **Cluster:** rideflow-aks-staging
- **Namespace:** rideflow-staging

**Production Connection:**
- **Name:** `rideflow-aks-prod-connection`
- **Cluster:** rideflow-aks-prod
- **Namespace:** rideflow-prod

**Setup Steps:**
1. Navigate to: Project Settings → Service connections
2. Click "New service connection"
3. Select "Kubernetes"
4. Choose authentication method: "Azure Subscription"
5. Configure:
   - **Azure subscription:** Your subscription
   - **Cluster:** Select AKS cluster
   - **Namespace:** Enter namespace
   - **Service connection name:** Use naming above
   - **Grant access permission:** Checked
6. Click "Save"

---

### 3. Azure Resource Manager Connection

**For Infrastructure Pipeline:**

1. Navigate to: Project Settings → Service connections
2. Click "New service connection"
3. Select "Azure Resource Manager"
4. Choose "Service principal (automatic)"
5. Configure:
   - **Subscription:** Your Azure subscription
   - **Resource group:** rideflow-rg (or leave empty for subscription-level)
   - **Service connection name:** `rideflow-azure-subscription`
   - **Grant access permission:** Checked
6. Click "Save"

---

## Variable Groups Configuration

Variable groups store shared configuration across pipelines.

### How to Create Variable Groups

**Screenshot Description: Create Variable Group**

1. Navigate to: Pipelines → Library
2. Click "+ Variable group"
3. Enter group name
4. Add variables
5. Configure security
6. Click "Save"

---

### Variable Group 1: RideHailing-Shared

**Purpose:** Variables shared across all environments

**Variables to Add:**

| Variable Name | Value | Secret | Description |
|---------------|-------|--------|-------------|
| ACR_NAME | rideflowacr | No | Container registry name |
| DOCKER_BUILDKIT | 1 | No | Enable Docker BuildKit |
| HELM_VERSION | 3.13.0 | No | Helm version |
| NODE_VERSION | 20.x | No | Node.js version |
| GO_VERSION | 1.21.x | No | Go version |
| PYTHON_VERSION | 3.11 | No | Python version |

**Pipeline Permissions:**
- Grant access to: RideFlow-CI, RideFlow-Deploy-Staging, RideFlow-Deploy-Production

---

### Variable Group 2: RideHailing-Dev

**Purpose:** Development environment variables

**Variables to Add:**

| Variable Name | Value | Secret | Description |
|---------------|-------|--------|-------------|
| ENVIRONMENT | dev | No | Environment name |
| AKS_CLUSTER | aks-ridehailing-dev | No | AKS cluster name |
| RESOURCE_GROUP | rg-ridehailing-dev | No | Resource group |
| LOG_LEVEL | debug | No | Application log level |

---

### Variable Group 3: RideHailing-Staging

**Purpose:** Staging environment variables

**Variables to Add:**

| Variable Name | Value | Secret | Description |
|---------------|-------|--------|-------------|
| ENVIRONMENT | staging | No | Environment name |
| AKS_CLUSTER | aks-ridehailing-staging | No | AKS cluster name |
| RESOURCE_GROUP | rg-ridehailing-staging | No | Resource group |
| ACR_NAME | acrridehailingstaging | No | ACR name |
| LOG_LEVEL | info | No | Application log level |

---

### Variable Group 4: RideHailing-Production

**Purpose:** Production environment variables

**Variables to Add:**

| Variable Name | Value | Secret | Description |
|---------------|-------|--------|-------------|
| ENVIRONMENT | production | No | Environment name |
| AKS_CLUSTER | aks-ridehailing-prod | No | AKS cluster name |
| RESOURCE_GROUP | rg-ridehailing-prod | No | Resource group |
| ACR_NAME | acrridehailingprod | No | ACR name |
| LOG_LEVEL | warn | No | Application log level |

---

### Variable Group 5: rideflow-dev-variables

**Purpose:** Detailed dev configuration for release pipeline

**Variables to Add:**

| Variable Name | Value | Secret | Description |
|---------------|-------|--------|-------------|
| POSTGRES_PASSWORD | [Generate secure password] | Yes | PostgreSQL password |
| MONGODB_PASSWORD | [Generate secure password] | Yes | MongoDB password |
| REDIS_PASSWORD | [Generate secure password] | Yes | Redis password |
| JWT_ACCESS_SECRET | [Generate random string] | Yes | JWT access token secret |
| JWT_REFRESH_SECRET | [Generate random string] | Yes | JWT refresh token secret |

---

### Variable Group 6: rideflow-staging-variables

**Purpose:** Staging configuration for release pipeline

**Variables to Add:** (Same as dev but with staging-specific values)

| Variable Name | Value | Secret |
|---------------|-------|--------|
| POSTGRES_PASSWORD | [Staging password] | Yes |
| MONGODB_PASSWORD | [Staging password] | Yes |
| REDIS_PASSWORD | [Staging password] | Yes |
| JWT_ACCESS_SECRET | [Staging secret] | Yes |
| JWT_REFRESH_SECRET | [Staging secret] | Yes |
| STRIPE_SECRET_KEY | [Staging Stripe key] | Yes |
| STRIPE_WEBHOOK_SECRET | [Staging webhook secret] | Yes |
| GOOGLE_MAPS_API_KEY | [Google Maps API key] | Yes |

---

### Variable Group 7: rideflow-prod-variables

**Purpose:** Production configuration for release pipeline

**Variables to Add:**

| Variable Name | Value | Secret | Description |
|---------------|-------|--------|-------------|
| POSTGRES_PASSWORD | [Prod password] | Yes | Production DB password |
| MONGODB_PASSWORD | [Prod password] | Yes | Production MongoDB password |
| REDIS_PASSWORD | [Prod password] | Yes | Production Redis password |
| JWT_ACCESS_SECRET | [Prod secret] | Yes | Production JWT access secret |
| JWT_REFRESH_SECRET | [Prod secret] | Yes | Production JWT refresh secret |
| STRIPE_SECRET_KEY | [Production Stripe key] | Yes | Production Stripe API key |
| STRIPE_WEBHOOK_SECRET | [Prod webhook] | Yes | Stripe webhook secret |
| GOOGLE_MAPS_API_KEY | [Google Maps key] | Yes | Google Maps API key |
| TWILIO_AUTH_TOKEN | [Twilio token] | Yes | Twilio authentication |
| SENDGRID_API_KEY | [SendGrid key] | Yes | SendGrid email API |
| SLACK_WEBHOOK_URL | [Slack webhook] | Yes | Notifications webhook |
| SNYK_TOKEN | [Snyk token] | Yes | Security scanning |
| INFRACOST_API_KEY | [Infracost key] | Yes | Cost estimation |
| GRAFANA_ADMIN_PASSWORD | [Grafana password] | Yes | Monitoring dashboard |

---

## Environment Configuration

Environments provide deployment gates, approvals, and history.

### How to Create Environments

**Screenshot Description: Create Environment**

1. Navigate to: Pipelines → Environments
2. Click "New environment"
3. Enter environment name
4. Select resource: "None" (or Kubernetes if integrating)
5. Click "Create"
6. Configure approvals and checks

---

### Environment 1: rideflow-dev

**Configuration:**
- **Name:** rideflow-dev
- **Description:** Development environment for RideFlow platform
- **Approvals:** None (automatic deployment)
- **Checks:** None

---

### Environment 2: rideflow-staging

**Configuration:**
- **Name:** rideflow-staging
- **Description:** Staging environment for RideFlow platform
- **Approvals:** Optional (recommended: 1 approver from DevOps team)
- **Checks:** None

**Recommended Approvers:**
- DevOps lead
- Platform engineer

---

### Environment 3: rideflow-production

**Configuration:**
- **Name:** rideflow-production
- **Description:** Production environment for RideFlow platform
- **Approvals:** REQUIRED (minimum 2 approvers)
- **Checks:** Required

**How to Add Approvals:**
1. Navigate to environment: rideflow-production
2. Click "More actions" (•••) → "Approvals and checks"
3. Click "+" → "Approvals"
4. Configure:
   - **Approvers:** Add DevOps team members (minimum 2)
   - **Timeout:** 24 hours
   - **Instructions:** "Review staging deployment and approve for production release"
5. Click "Create"

**Recommended Approvers:**
- DevOps Lead
- Platform Architect
- Engineering Manager

**Recommended Checks:**
- Business hours gate (optional)
- Required template (optional)

---

### Environment 4: RideHailing-Staging

**Configuration:**
- **Name:** RideHailing-Staging
- **Description:** Staging deployment environment
- **Approvals:** None (automatic)

---

### Environment 5: RideHailing-Production

**Configuration:**
- **Name:** RideHailing-Production
- **Description:** Production deployment environment
- **Approvals:** REQUIRED

**Approval Configuration:**
- Minimum 1 approver
- Timeout: 1440 minutes (24 hours)
- Notify: devops@citadelcloudmanagement.com

---

### Infrastructure Environments

Create these for the infrastructure pipeline:

**rideflow-infra-dev:**
- Approvals: None

**rideflow-infra-staging:**
- Approvals: None

**rideflow-infra-production:**
- Approvals: REQUIRED (2 approvers)
- Instructions: "CRITICAL: Review Terraform plan before approving"

---

## Agent Pool Settings

All pipelines use Microsoft-hosted agents.

### Default Agent Pool Configuration

**For all pipelines:**
- **Pool:** Azure Pipelines
- **VM Image:** ubuntu-latest
- **Specifications:** Standard_DS2_v2 (2 vCPUs, 7 GB RAM)

### Self-Hosted Agents (Optional)

If you need self-hosted agents:

1. Navigate to: Organization Settings → Agent pools
2. Click "Add pool"
3. Select "Self-hosted"
4. Configure and install agent
5. Update pipelines to use custom pool:

```yaml
pool:
  name: 'YourCustomPool'
```

---

## Trigger Configuration

### Build Pipeline Triggers

**RideFlow-Build:**
```yaml
trigger:
  branches:
    include:
      - main
      - dev
      - feature/*
  paths:
    exclude:
      - docs/**
      - README.md
      - '*.md'
```

**How to Configure in UI:**
1. Edit pipeline → Triggers tab
2. Enable continuous integration
3. Add branch filters: main, dev, feature/*
4. Add path exclusions: docs/**, *.md

---

### CI Pipeline Triggers

**RideFlow-CI:**
```yaml
trigger:
  branches:
    include:
      - main
      - develop
      - staging
      - feature/*
      - release/*
      - hotfix/*
```

---

### Release Pipeline Triggers

**RideFlow-Release:**
- Manual trigger only (trigger: none)
- Resource pipeline trigger from RideFlow-Build

**How to Configure:**
1. Edit pipeline
2. Triggers → Disable continuous integration
3. Add pipeline resource trigger:
   - Source: RideFlow-Build-Pipeline
   - Branches: main, dev

---

## Approval Gates Setup

### Production Deployment Approval

**For RideFlow-Deploy-Production pipeline:**

1. Navigate to: Pipelines → Environments → RideHailing-Production
2. Click "Approvals and checks"
3. Add approval:
   - **Type:** Approvals
   - **Approvers:**
     - DevOps Lead
     - Engineering Manager
   - **Timeout:** 1440 minutes (24 hours)
   - **Instructions:**
     ```
     Please review and approve production deployment.

     Checklist:
     - [ ] Staging deployment verified
     - [ ] All tests passing
     - [ ] No critical bugs reported
     - [ ] Change request approved
     - [ ] Rollback plan confirmed

     Staging URL: https://staging.rideflow.io
     ```
   - **Minimum approvers:** 1
   - **Timeout action:** Reject

---

### Infrastructure Approval Gate

**For RideFlow-Infrastructure pipeline (Production stage):**

1. Navigate to: Environments → rideflow-infra-production
2. Add approval with instructions:
   ```
   CRITICAL: Infrastructure changes to PRODUCTION

   Review required:
   - [ ] Terraform plan reviewed (tfplan-production artifact)
   - [ ] Cost estimates verified
   - [ ] Impact on running services assessed
   - [ ] Backup strategy confirmed

   Only approve if changes are safe and necessary.
   ```

---

## Troubleshooting

### Common Issues and Solutions

#### Issue 1: Pipeline Not Found in Dropdown

**Problem:** When selecting existing YAML, pipeline not shown

**Solution:**
- Ensure YAML files are committed to main branch
- Refresh the repository in Azure DevOps
- Check file permissions

---

#### Issue 2: Service Connection Not Found

**Problem:** Pipeline fails with "service connection not found"

**Solution:**
1. Verify service connection exists: Project Settings → Service connections
2. Check service connection name matches YAML
3. Grant permissions: Edit connection → Security → Grant access to all pipelines

---

#### Issue 3: Variable Group Not Linked

**Problem:** Pipeline can't access variables

**Solution:**
1. Navigate to: Pipelines → Library → [Variable Group]
2. Click "Pipeline permissions"
3. Add the pipeline to allowed list

---

#### Issue 4: Build Fails - No Hosted Parallelism

**Problem:** "No hosted parallelism has been purchased or granted"

**Solution:**
- Request free tier: https://aka.ms/azpipelines-parallelism-request
- Or purchase parallelism in organization settings

---

#### Issue 5: Docker Push Fails - Authentication Error

**Problem:** "denied: authentication required"

**Solution:**
1. Verify ACR service connection is configured
2. Check service principal has AcrPush role
3. Regenerate service connection if needed

---

#### Issue 6: Kubernetes Deployment Fails

**Problem:** "Unable to connect to cluster"

**Solution:**
1. Verify AKS service connection
2. Check cluster is running: `az aks show`
3. Verify namespace exists
4. Check RBAC permissions

---

#### Issue 7: Terraform State Lock

**Problem:** "Error locking state: resource temporarily unavailable"

**Solution:**
```bash
# Break state lock (use with caution)
az storage blob lease break \
  --account-name rideflowterraformstate \
  --container-name tfstate \
  --blob-name production.tfstate
```

---

### Getting Help

**Azure DevOps Documentation:**
- Pipelines: https://docs.microsoft.com/azure/devops/pipelines/
- YAML Schema: https://docs.microsoft.com/azure/devops/pipelines/yaml-schema

**Support Channels:**
- Azure DevOps Forums: https://developercommunity.visualstudio.com/
- Stack Overflow: Tag with [azure-devops] and [azure-pipelines]

**Internal Contacts:**
- DevOps Team: devops@citadelcloudmanagement.com
- Platform Team: platform@citadelcloudmanagement.com

---

## Appendix: Quick Reference

### Pipeline URLs

| Pipeline | URL |
|----------|-----|
| All Pipelines | https://dev.azure.com/citadelcloudmanagement/RideHailing/_build |
| Environments | https://dev.azure.com/citadelcloudmanagement/RideHailing/_environments |
| Service Connections | https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/adminservices |
| Variable Groups | https://dev.azure.com/citadelcloudmanagement/RideHailing/_library?itemType=VariableGroups |

---

### Pipeline Execution Order

**Recommended First Run:**

1. **RideFlow-Infrastructure** - Provision Azure resources
2. **RideFlow-Build** - Build and push images
3. **RideFlow-Release** - Deploy to environments
4. **RideFlow-CI** - Validate on future commits

---

### Security Best Practices

- [ ] Use variable groups for secrets
- [ ] Enable secret scanning
- [ ] Require approval for production
- [ ] Use service principals with minimum permissions
- [ ] Enable audit logging
- [ ] Rotate secrets regularly
- [ ] Use Azure Key Vault integration
- [ ] Enable branch protection policies

---

**Document End**

For questions or issues with this guide, contact the DevOps team.
