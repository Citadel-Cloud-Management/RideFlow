# Azure Pipelines Quick Start Guide

## Prerequisites Checklist

Before running any pipeline, ensure these are configured in Azure DevOps:

### 1. Variable Groups (Required)
Create these variable groups in: **Project Settings → Pipelines → Library**

#### RideHailing-Shared
```yaml
Variables:
  - AZURE_SUBSCRIPTION_ID: <your-subscription-id>
  - AZURE_TENANT_ID: <your-tenant-id>
  - PROJECT_NAME: RideHailing
  - PLATFORM_VERSION: 1.0.0
```

#### RideHailing-Dev
```yaml
Variables:
  - ENVIRONMENT: dev
  - RESOURCE_GROUP: rg-ridehailing-dev
  - AKS_CLUSTER: aks-ridehailing-dev
  - ACR_NAME: acrridehailingdev
```

#### RideHailing-Staging (Optional - for CD pipelines)
```yaml
Variables:
  - ENVIRONMENT: staging
  - RESOURCE_GROUP: rg-ridehailing-staging
  - AKS_CLUSTER: aks-ridehailing-staging
  - ACR_NAME: acrridehailingstaging
```

#### RideHailing-Production (Optional - for CD pipelines)
```yaml
Variables:
  - ENVIRONMENT: production
  - RESOURCE_GROUP: rg-ridehailing-prod
  - AKS_CLUSTER: aks-ridehailing-prod
  - ACR_NAME: acrridehailingprod
```

### 2. Service Connections (Required)
Create these in: **Project Settings → Service connections**

#### Azure-Production
- Type: Azure Resource Manager
- Authentication: Service Principal
- Scope: Subscription level
- Name: Azure-Production

#### rideflow-acr-connection (Optional - for builds)
- Type: Docker Registry
- Registry type: Azure Container Registry
- Name: rideflow-acr-connection

---

## Pipeline Execution Guide

### Step 1: Validate Azure DevOps Setup

**Pipeline:** `azure-pipelines-test.yml`

**Purpose:** Verify your Azure DevOps environment is working

**How to Run:**
1. Go to Pipelines → New pipeline
2. Select "Azure Repos Git" → Your repository
3. Choose "Existing Azure Pipelines YAML file"
4. Select `/azure-pipelines-test.yml`
5. Click "Run"

**Expected Output:**
```
✓ Repository structure validated
✓ Available tools detected
✓ Environment variables checked
✓ Pipeline test completed successfully
```

**Troubleshooting:**
- If fails: Check repository permissions
- If agent issues: Verify agent pool availability

---

### Step 2: Run CI Pipeline

**Pipeline:** `azure-pipelines-ci.yml`

**Purpose:** Validate code quality and run basic security checks

**Triggers:**
- Automatically on: Push to main, develop, staging branches
- Automatically on: Pull requests to main, develop, staging

**Manual Run:**
1. Pipelines → Select CI pipeline
2. Click "Run pipeline"
3. Select branch (e.g., main, develop)
4. Click "Run"

**What It Does:**
- ✅ Runs linters (placeholder - will work when services exist)
- ✅ Basic security scanning (grep-based)
- ✅ Validates documentation structure
- ✅ Runs documentation tests
- ✅ Publishes artifacts

**Expected Results:**
- All stages: Green (Success)
- Security warnings: May show (non-blocking)
- Artifacts: Documentation files published

---

### Step 3: Build Services (When Ready)

**Pipeline:** `azure-pipelines-build.yml`

**Purpose:** Build, test, and create Docker images for all services

**Prerequisites:**
- Service directories created
- Dockerfiles present
- Unit tests written
- ACR configured

**Triggers:**
- Push to: main, dev branches
- Pull requests to: main, dev

**Manual Run:**
1. Pipelines → Build pipeline
2. Click "Run pipeline"
3. Select branch
4. Click "Run"

**Stages:**
1. **CodeQuality** - Runs tests for all services
2. **BuildDockerImages** - Creates and pushes images
3. **PublishArtifacts** - Publishes manifests
4. **IntegrationTests** - Runs integration test suite (dev only)

**Expected Duration:** 15-30 minutes (when services exist)

**Current State:**
- Will show warnings about missing services
- Security scans will run
- All set to `continueOnError: true`

---

### Step 4: Deploy Infrastructure (Future)

**Pipeline:** `azure-pipelines-infra.yml`

**Purpose:** Deploy Azure infrastructure using Terraform

**Current State:**
- ⚠️ Validation stages active
- ⚠️ Apply stages DISABLED (condition: false)

**To Enable:**
1. Create Terraform configuration files
2. Set up Azure Storage for state
3. Configure service principal
4. Change stage conditions from `false` to `succeeded()`

**Manual Run (Validation Only):**
1. Pipelines → Infrastructure pipeline
2. Click "Run pipeline"
3. Only ValidateTerraform stage will run

---

### Step 5: Deploy Applications (When Ready)

**Pipeline:** `azure-pipelines-release.yml`

**Purpose:** Deploy services to Dev → Staging → Production

**Prerequisites:**
- Docker images built
- Kubernetes clusters deployed
- Helm charts created
- Environments configured

**Deployment Flow:**
```
DeployDev (Automatic)
    ↓
DeployStaging (Canary - 25%, 50%, 100%)
    ↓
DeployProduction (Manual Approval + Blue-Green)
```

**To Run:**
1. Pipelines → Release pipeline
2. Click "Run pipeline"
3. Select branch (main for staging/prod, dev for dev)
4. Monitor deployment progress
5. Approve production deployment when prompted

---

## Common Commands

### Check Pipeline Status
```bash
# Using Azure CLI
az pipelines runs list --organization https://dev.azure.com/YourOrg --project YourProject

# Check specific pipeline
az pipelines runs show --id <run-id>
```

### View Pipeline Logs
```bash
# Download logs
az pipelines runs artifact download --artifact-name drop --path ./artifacts --run-id <run-id>
```

### Trigger Pipeline Manually
```bash
# Trigger specific pipeline
az pipelines run --name "azure-pipelines-ci.yml" --branch main
```

---

## Pipeline Status Indicators

### ✅ Success Scenarios

**CI Pipeline:**
- All documentation files found
- No critical secrets detected
- Structure validation passed

**Build Pipeline:**
- All tests passed (when services exist)
- Docker images built successfully
- Security scans completed (may have warnings)

**Infrastructure Pipeline:**
- Terraform format check passed
- Validation succeeded
- Security scan completed

### ⚠️ Warning Scenarios (Non-Blocking)

**Common Warnings:**
- "Service directory not found" - Expected until services created
- "Trivy scan warnings" - Dependencies may have vulnerabilities
- "npm audit found vulnerabilities" - Can be addressed incrementally

**Action Required:**
- Review warnings
- Plan fixes for next iteration
- Update dependencies as needed

### ❌ Failure Scenarios

**Pipeline Fails If:**
- Required documentation missing
- Variable groups not configured
- Service connection not found
- Syntax errors in YAML

**Resolution:**
1. Check error message in pipeline logs
2. Verify prerequisites above
3. Fix and re-run pipeline

---

## Debugging Tips

### Pipeline Won't Start
```yaml
# Check:
1. Repository permissions
2. Pipeline YAML syntax (use validator)
3. Variable groups exist
4. Service connections configured
```

### Tasks Failing
```yaml
# Check task output:
1. Look for red X in pipeline visualization
2. Click failing task to see logs
3. Check "View raw log" for details
```

### Variables Not Working
```yaml
# Verify:
1. Variable group linked in pipeline YAML
2. Variable names match (case-sensitive)
3. Group permissions set correctly
```

### Service Connection Errors
```yaml
# Verify:
1. Connection exists in Project Settings
2. Name matches exactly in YAML
3. Permissions granted to pipeline
4. Service principal not expired
```

---

## Environment Setup Order

### Phase 1: Basic Setup (Now)
1. ✅ Create variable groups
2. ✅ Configure service connections
3. ✅ Run test pipeline
4. ✅ Run CI pipeline

### Phase 2: Infrastructure (Next)
1. Create Terraform files
2. Set up state storage
3. Run infrastructure pipeline
4. Deploy AKS clusters

### Phase 3: Services (Later)
1. Develop microservices
2. Write tests
3. Create Dockerfiles
4. Run build pipeline

### Phase 4: Deployment (Final)
1. Create Helm charts
2. Configure environments
3. Run release pipeline
4. Deploy to production

---

## Quick Reference: Pipeline Files

| File | Purpose | Trigger | Duration |
|------|---------|---------|----------|
| `azure-pipelines-test.yml` | Setup validation | Manual | 1-2 min |
| `azure-pipelines-ci.yml` | Code quality | PR/Push | 3-5 min |
| `azure-pipelines-build.yml` | Build & test | PR/Push | 15-30 min |
| `azure-pipelines-infra.yml` | Infrastructure | Manual | 5-10 min |
| `azure-pipelines-release.yml` | Multi-env deploy | Manual | 30-60 min |
| `azure-pipelines-cd-staging.yml` | Staging deploy | Push staging | 10-15 min |
| `azure-pipelines-cd-prod.yml` | Prod deploy | Manual | 15-30 min |

---

## Getting Help

### Documentation
- Azure Pipelines: https://docs.microsoft.com/azure/devops/pipelines/
- YAML Schema: https://docs.microsoft.com/azure/devops/pipelines/yaml-schema

### Common Issues
- Variable groups: Check Library permissions
- Service connections: Verify service principal
- Agent issues: Check agent pool availability

### Support Contacts
- Azure DevOps support: https://developercommunity.visualstudio.com/
- Project documentation: See repository README.md

---

## Success Checklist

Before considering pipelines "production ready":

- [ ] All variable groups created and populated
- [ ] Service connections configured and tested
- [ ] Test pipeline runs successfully
- [ ] CI pipeline runs on commits
- [ ] Build pipeline configured (ready for services)
- [ ] Infrastructure pipeline validates Terraform
- [ ] Environments created in Azure DevOps
- [ ] Approval gates configured for production
- [ ] Monitoring and alerting set up
- [ ] Team trained on pipeline usage

---

**Last Updated:** December 2, 2025
**Pipeline Version:** 1.0.0
**Status:** Ready for basic validation and testing
