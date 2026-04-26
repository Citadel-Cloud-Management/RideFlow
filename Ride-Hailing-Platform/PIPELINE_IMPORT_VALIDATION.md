# Pipeline Import Validation Checklist
# RideFlow Platform - Azure DevOps

**Purpose:** Validate successful pipeline import and configuration
**Date:** 2025-12-02

---

## Pre-Import Validation

### Repository Check

- [ ] Repository migrated to Azure DevOps
- [ ] All 6 YAML files present in repository root:
  - [ ] azure-pipelines-build.yml
  - [ ] azure-pipelines-ci.yml
  - [ ] azure-pipelines-release.yml
  - [ ] azure-pipelines-infra.yml
  - [ ] azure-pipelines-cd-staging.yml
  - [ ] azure-pipelines-cd-prod.yml
- [ ] Main branch is default branch
- [ ] Repository is accessible via: https://dev.azure.com/citadelcloudmanagement/_git/RideHailing

### Access & Permissions

- [ ] Access to citadelcloudmanagement organization
- [ ] Member of RideHailing project
- [ ] Build Administrator or Project Administrator role
- [ ] Personal Access Token generated with Build permissions

---

## Script Execution Validation

### Script File

- [ ] Script exists at: C:/Users/kogun/OneDrive/Documents/RideFlow/scripts/import-pipelines.ps1
- [ ] Script is 13KB, 415 lines
- [ ] PowerShell execution policy allows script execution

### Script Execution

```powershell
# Test script syntax
Get-Command C:/Users/kogun/OneDrive/Documents/RideFlow/scripts/import-pipelines.ps1

# Dry run
.\import-pipelines.ps1 -PAT "YOUR_TOKEN" -DryRun

# Actual import
.\import-pipelines.ps1 -PAT "YOUR_TOKEN"
```

**Expected output:**
- [ ] "Azure DevOps Pipeline Import Script" header displayed
- [ ] Repository found message
- [ ] 6 pipelines created or skipped
- [ ] Summary table displayed
- [ ] Next steps listed
- [ ] Success message at end

---

## Post-Import Validation

### Pipeline Creation

Navigate to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_build

Verify pipelines exist:

- [ ] **RideFlow-Build**
  - [ ] Listed in \Build folder (or root)
  - [ ] Status: Never run (grey) or Ready
  - [ ] YAML path: azure-pipelines-build.yml

- [ ] **RideFlow-CI**
  - [ ] Listed in \CI folder (or root)
  - [ ] Status: Never run or Ready
  - [ ] YAML path: azure-pipelines-ci.yml

- [ ] **RideFlow-Release**
  - [ ] Listed in \Release folder (or root)
  - [ ] Status: Never run or Ready
  - [ ] YAML path: azure-pipelines-release.yml

- [ ] **RideFlow-Infrastructure**
  - [ ] Listed in \Infrastructure folder (or root)
  - [ ] Status: Never run or Ready
  - [ ] YAML path: azure-pipelines-infra.yml

- [ ] **RideFlow-Deploy-Staging**
  - [ ] Listed in \Deploy folder (or root)
  - [ ] Status: Never run or Ready
  - [ ] YAML path: azure-pipelines-cd-staging.yml

- [ ] **RideFlow-Deploy-Production**
  - [ ] Listed in \Deploy folder (or root)
  - [ ] Status: Never run or Ready
  - [ ] YAML path: azure-pipelines-cd-prod.yml

### Pipeline Configuration Check

For each pipeline, click to view and verify:

**RideFlow-Build:**
- [ ] Triggers: Enabled for main, dev, feature/*
- [ ] PR triggers: Enabled for main, dev
- [ ] Variables visible (acrName, imageTag, etc.)
- [ ] YAML loads without errors

**RideFlow-CI:**
- [ ] Triggers: Enabled for main, develop, staging
- [ ] Variable groups referenced (if linked)
- [ ] YAML loads without errors

**RideFlow-Release:**
- [ ] Triggers: Disabled (manual only)
- [ ] Pipeline resources configured
- [ ] YAML loads without errors

**RideFlow-Infrastructure:**
- [ ] Triggers: Enabled for main (terraform paths)
- [ ] YAML loads without errors

**RideFlow-Deploy-Staging:**
- [ ] Triggers: Disabled or pipeline trigger
- [ ] YAML loads without errors

**RideFlow-Deploy-Production:**
- [ ] Triggers: Disabled (manual only)
- [ ] YAML loads without errors

---

## Service Connections Validation

Navigate to: Project Settings → Service connections

### Azure Container Registry

- [ ] Connection exists: `rideflow-acr-connection`
- [ ] Type: Docker Registry
- [ ] Registry: rideflowacr.azurecr.io
- [ ] Status: Ready (green checkmark)
- [ ] Access: Granted to all pipelines

**Test connection:**
```bash
# From Azure DevOps pipeline or local with Azure CLI
az acr login --name rideflowacr
```

### Kubernetes Connections

- [ ] Connection exists: `rideflow-aks-dev-connection`
  - [ ] Type: Kubernetes
  - [ ] Cluster: rideflow-aks-dev
  - [ ] Namespace: rideflow-dev
  - [ ] Status: Ready

- [ ] Connection exists: `rideflow-aks-staging-connection`
  - [ ] Type: Kubernetes
  - [ ] Cluster: rideflow-aks-staging
  - [ ] Namespace: rideflow-staging
  - [ ] Status: Ready

- [ ] Connection exists: `rideflow-aks-prod-connection`
  - [ ] Type: Kubernetes
  - [ ] Cluster: rideflow-aks-prod
  - [ ] Namespace: rideflow-prod
  - [ ] Status: Ready

**Test connection:**
```bash
# Verify AKS clusters exist
az aks list --query "[].{Name:name, Status:provisioningState}"
```

### Azure Subscription

- [ ] Connection exists: `rideflow-azure-subscription`
  - [ ] Type: Azure Resource Manager
  - [ ] Scope: Subscription
  - [ ] Status: Ready

- [ ] Connection exists: `Azure-Production`
  - [ ] Type: Azure Resource Manager
  - [ ] Status: Ready

---

## Variable Groups Validation

Navigate to: Pipelines → Library

### Verify Groups Exist

- [ ] **RideHailing-Shared**
  - [ ] 6 variables present
  - [ ] No secrets (all visible)
  - [ ] Linked to: RideFlow-CI, RideFlow-Deploy-Staging, RideFlow-Deploy-Production

- [ ] **RideHailing-Dev**
  - [ ] 4 variables present
  - [ ] Linked to: RideFlow-CI

- [ ] **RideHailing-Staging**
  - [ ] 5 variables present
  - [ ] Linked to: RideFlow-Deploy-Staging

- [ ] **RideHailing-Production**
  - [ ] 5 variables present
  - [ ] Linked to: RideFlow-Deploy-Production

- [ ] **rideflow-dev-variables**
  - [ ] 5+ secret variables
  - [ ] All secrets hidden
  - [ ] Linked to: RideFlow-Release

- [ ] **rideflow-staging-variables**
  - [ ] 8+ secret variables
  - [ ] All secrets hidden
  - [ ] Linked to: RideFlow-Release

- [ ] **rideflow-prod-variables**
  - [ ] 14+ secret variables
  - [ ] All secrets hidden
  - [ ] Linked to: RideFlow-Release

### Verify Variable Values

**RideHailing-Shared:**
```
ACR_NAME = rideflowacr
DOCKER_BUILDKIT = 1
HELM_VERSION = 3.13.0
NODE_VERSION = 20.x
GO_VERSION = 1.21.x
PYTHON_VERSION = 3.11
```

**RideHailing-Dev:**
```
ENVIRONMENT = dev
AKS_CLUSTER = aks-ridehailing-dev
RESOURCE_GROUP = rg-ridehailing-dev
LOG_LEVEL = debug
```

---

## Environments Validation

Navigate to: Pipelines → Environments

### Verify Environments Exist

- [ ] **rideflow-dev**
  - [ ] No approvals configured
  - [ ] No checks configured
  - [ ] Used by: RideFlow-Release

- [ ] **rideflow-staging**
  - [ ] Optional approvals (or none)
  - [ ] Used by: RideFlow-Release

- [ ] **rideflow-production**
  - [ ] Approvals REQUIRED
  - [ ] Minimum 2 approvers configured
  - [ ] 24-hour timeout
  - [ ] Used by: RideFlow-Release

- [ ] **RideHailing-Staging**
  - [ ] No approvals
  - [ ] Used by: RideFlow-Deploy-Staging

- [ ] **RideHailing-Production**
  - [ ] Approvals REQUIRED
  - [ ] Minimum 1 approver
  - [ ] 24-hour timeout
  - [ ] Used by: RideFlow-Deploy-Production

- [ ] **rideflow-infra-dev**
  - [ ] No approvals
  - [ ] Used by: RideFlow-Infrastructure

- [ ] **rideflow-infra-staging**
  - [ ] No approvals
  - [ ] Used by: RideFlow-Infrastructure

- [ ] **rideflow-infra-production**
  - [ ] Approvals REQUIRED
  - [ ] Minimum 2 approvers
  - [ ] 24-hour timeout
  - [ ] Used by: RideFlow-Infrastructure

### Verify Approval Configuration

For production environments, check:

**rideflow-production:**
- [ ] Approvals and checks configured
- [ ] Approvers added (DevOps Lead, Engineering Manager)
- [ ] Instructions provided
- [ ] Email notifications enabled

**RideHailing-Production:**
- [ ] Approvals configured
- [ ] Approvers: devops@citadelcloudmanagement.com
- [ ] Instructions clear

**rideflow-infra-production:**
- [ ] Approvals configured
- [ ] Approvers from DevOps and Platform teams
- [ ] Critical warning in instructions

---

## Test Pipeline Execution

### Test 1: RideFlow-CI (Safest First Test)

This is the safest pipeline to test first (no deployments).

1. Navigate to: RideFlow-CI pipeline
2. Click "Run pipeline"
3. Select branch: main
4. Click "Run"

**Expected behavior:**
- [ ] Pipeline queues
- [ ] Agent assigned (ubuntu-latest)
- [ ] Checkout completes
- [ ] Lint stage runs
- [ ] Security scan runs
- [ ] Validation runs
- [ ] Tests run
- [ ] Artifacts published
- [ ] Pipeline succeeds (green checkmark)

**If fails:**
- [ ] Check error logs
- [ ] Verify variable groups linked
- [ ] Verify repository access

---

### Test 2: RideFlow-Build (If Code is Ready)

**Prerequisites:**
- [ ] Service connection to ACR exists
- [ ] ACR is accessible
- [ ] Code has required structure

**Note:** This will attempt to build Docker images. Only run if:
- Services have Dockerfiles
- package.json files exist for Node services
- go.mod files exist for Go services

1. Navigate to: RideFlow-Build pipeline
2. Click "Run pipeline"
3. Select branch: main
4. Click "Run"

**Expected behavior:**
- [ ] Code quality stage runs
- [ ] Unit tests run for all services
- [ ] Docker images build
- [ ] Images push to ACR
- [ ] Artifacts published
- [ ] Pipeline succeeds

**If fails:**
- Check specific stage that failed
- Review logs for missing dependencies
- Verify Dockerfiles exist

---

### Test 3: Trigger Tests

**Branch Trigger Test:**

1. Create feature branch:
```bash
git checkout -b feature/test-pipeline
git commit --allow-empty -m "Test pipeline trigger"
git push origin feature/test-pipeline
```

2. Verify:
- [ ] RideFlow-Build triggers automatically
- [ ] RideFlow-CI triggers automatically

**PR Trigger Test:**

1. Create PR from feature/test-pipeline to main
2. Verify:
- [ ] RideFlow-Build runs for PR
- [ ] RideFlow-CI runs for PR
- [ ] Status checks appear on PR

---

## Infrastructure Pipeline Validation

**CAUTION:** Only run after reviewing costs and impact.

### Prerequisites Check

- [ ] Azure subscription has sufficient quota
- [ ] Terraform state storage account exists
- [ ] Service principal has required permissions
- [ ] Cost estimates reviewed

### Dry Run (Validation Only)

1. Navigate to: RideFlow-Infrastructure pipeline
2. Edit pipeline
3. Run validation stage only (comment out apply stages)
4. Run pipeline

**Expected behavior:**
- [ ] Terraform format check passes
- [ ] Terraform validate passes
- [ ] Security scan runs (tfsec)
- [ ] Plans generated for all environments

---

## Deployment Pipeline Validation

**CAUTION:** Only test deployments to dev environment initially.

### Prerequisites

- [ ] AKS clusters provisioned
- [ ] Namespaces created
- [ ] Service connections configured
- [ ] Variable groups have all secrets

### Staging Deployment Test

1. Ensure RideFlow-CI has run successfully on staging branch
2. Navigate to: RideFlow-Deploy-Staging
3. Manually run pipeline

**Expected behavior:**
- [ ] Pre-deployment checks pass
- [ ] Deployment to AKS succeeds
- [ ] Smoke tests run
- [ ] Notification sent

### Production Deployment Test (Dev Environment First)

**DO NOT run against production initially**

1. Modify pipeline to target dev environment
2. Run manually
3. Verify canary deployment works
4. Verify approval gate triggers
5. Approve and verify deployment completes

---

## Rollback Test

### Test Rollback Procedure

1. Deploy version A to dev
2. Deploy version B to dev
3. Trigger rollback to version A

**Commands:**
```bash
# Verify current deployment
kubectl get deployments -n rideflow-dev

# Check Helm releases
helm list -n rideflow-dev

# Rollback
helm rollback [release-name] -n rideflow-dev
```

**Verify:**
- [ ] Rollback completes successfully
- [ ] Services return to previous version
- [ ] No downtime during rollback

---

## Monitoring & Alerting Validation

### Pipeline Notifications

- [ ] Configure pipeline notifications:
  - Project Settings → Notifications
  - Add notification for build completion
  - Add notification for deployment approval

- [ ] Test email notifications:
  - Trigger pipeline
  - Verify email received

### Build Status Badge

Add to repository README:

```markdown
[![Build Status](https://dev.azure.com/citadelcloudmanagement/RideHailing/_apis/build/status/RideFlow-Build?branchName=main)](https://dev.azure.com/citadelcloudmanagement/RideHailing/_build/latest?definitionId=1&branchName=main)
```

- [ ] Badge displays correctly
- [ ] Badge updates with build status

---

## Documentation Validation

### Verify Documentation Files

All files should exist at: C:/Users/kogun/OneDrive/Documents/RideFlow/

- [ ] **import-pipelines.ps1** (scripts folder)
  - 13 KB, 415 lines
  - PowerShell automation script

- [ ] **AZURE_PIPELINES_IMPORT_GUIDE.md**
  - 30 KB
  - Complete step-by-step instructions

- [ ] **PIPELINE_CONFIGURATION_SUMMARY.md**
  - 19 KB
  - Quick reference for all configurations

- [ ] **PIPELINE_IMPORT_VALIDATION.md** (this file)
  - Validation checklist

### Documentation Review

- [ ] Read through import guide
- [ ] Follow manual import steps for one pipeline
- [ ] Verify all URLs work
- [ ] Verify all commands are correct
- [ ] Check for typos or errors

---

## Performance Validation

### Build Performance

**RideFlow-Build baseline:**
- [ ] Code quality stage: < 15 minutes
- [ ] Docker build stage: < 30 minutes
- [ ] Total pipeline: < 60 minutes

**If slower:**
- Review parallel job limits
- Check agent pool capacity
- Optimize Docker builds (caching)

### Deployment Performance

**RideFlow-Release baseline:**
- [ ] Dev deployment: < 10 minutes
- [ ] Staging deployment: < 20 minutes
- [ ] Production deployment: < 30 minutes (excluding approval wait)

---

## Security Validation

### Secrets Management

- [ ] No secrets in YAML files
- [ ] All secrets in variable groups
- [ ] Secret variables marked as secret
- [ ] No secrets in build logs

### RBAC Validation

- [ ] Service principals have minimum required permissions
- [ ] Pipeline permissions follow least privilege
- [ ] Production environments have approval gates

### Compliance

- [ ] Audit logs enabled
- [ ] Pipeline retention policies configured
- [ ] Security scanning enabled (Snyk, tfsec)

---

## Final Validation

### Integration Test

**End-to-end pipeline flow:**

1. Commit code to feature branch
2. Verify RideFlow-CI runs
3. Create PR to main
4. Verify PR checks pass
5. Merge PR
6. Verify RideFlow-Build triggers
7. Verify Docker images pushed to ACR
8. Verify artifacts published
9. Manually trigger RideFlow-Release
10. Verify dev deployment succeeds
11. Approve staging deployment
12. Verify staging deployment succeeds
13. Review approval for production
14. Approve production
15. Verify production deployment succeeds

**All steps complete:**
- [ ] Yes - System is fully functional
- [ ] No - Review failed steps

---

## Troubleshooting Checklist

If pipeline fails, check:

- [ ] Service connections are valid
- [ ] Variable groups are linked
- [ ] Secrets are populated
- [ ] Azure resources exist
- [ ] Permissions are correct
- [ ] YAML syntax is valid
- [ ] Repository is accessible
- [ ] Agent pool has capacity

Common issues reference: See AZURE_PIPELINES_IMPORT_GUIDE.md → Troubleshooting section

---

## Sign-off

### Validation Completed By

**Name:** ___________________________
**Date:** ___________________________
**Role:** ___________________________

### Validation Results

- [ ] All pipelines imported successfully
- [ ] All service connections configured
- [ ] All variable groups created
- [ ] All environments configured
- [ ] Test runs successful
- [ ] Documentation reviewed
- [ ] System ready for production use

**Notes:**
_____________________________________________________________
_____________________________________________________________
_____________________________________________________________

---

**Next Steps After Validation:**

1. Train team on pipeline usage
2. Set up monitoring dashboards
3. Configure backup procedures
4. Document runbooks
5. Schedule regular maintenance
6. Begin using pipelines for deployments

---

**Validation Checklist Version:** 1.0
**Last Updated:** 2025-12-02
