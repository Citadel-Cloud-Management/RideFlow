# Azure DevOps Pipeline Validation Checklist

**Organization:** citadelcloudmanagement
**Project:** RideHailing
**Pipelines URL:** https://dev.azure.com/citadelcloudmanagement/RideHailing/_build

---

## Table of Contents

1. [Pre-Run Validation Checklist](#pre-run-validation-checklist)
2. [During Pipeline Run Verification](#during-pipeline-run-verification)
3. [Post-Run Validation Steps](#post-run-validation-steps)
4. [Common Errors and Solutions](#common-errors-and-solutions)
5. [Pipeline Configuration Validation](#pipeline-configuration-validation)

---

## Pre-Run Validation Checklist

### 1. Service Connections

Check that all required service connections are configured and working:

- [ ] **Azure Resource Manager Connection**
  - Navigate to: Project Settings > Service connections
  - Verify connection name and subscription
  - Test connection using "Verify" button
  - Check expiration date (if applicable)
  - Ensure proper permissions: Contributor or Owner role

- [ ] **Docker Registry Connection**
  - Verify connection to Azure Container Registry (ACR)
  - Test authentication credentials
  - Check registry URL format: `<registry-name>.azurecr.io`
  - Confirm service principal has AcrPush and AcrPull permissions

- [ ] **Kubernetes Service Connection**
  - Verify cluster connection details
  - Test kubectl access
  - Confirm service account permissions
  - Check cluster version compatibility

- [ ] **GitHub/Repository Connection**
  - Verify repository access
  - Check branch permissions
  - Ensure webhook is configured (for automatic triggers)
  - Validate PAT or OAuth token expiration

**How to Check:**
```powershell
# List all service connections
az devops service-endpoint list --organization https://dev.azure.com/citadelcloudmanagement --project RideHailing

# Test specific service connection
az devops service-endpoint show --id <connection-id> --organization https://dev.azure.com/citadelcloudmanagement --project RideHailing
```

### 2. Pipeline Variables

Verify all required variables are set and valid:

- [ ] **Environment Variables**
  - Database connection strings
  - API endpoints
  - External service URLs
  - Feature flags

- [ ] **Secret Variables**
  - API keys (marked as secret)
  - Passwords (marked as secret)
  - Tokens (marked as secret)
  - Certificates

- [ ] **Variable Groups**
  - Check variable group linking
  - Verify Key Vault integration (if used)
  - Confirm variable scope (Pipeline, Stage, Job)

**Validation Commands:**
```powershell
# List all pipeline variables
az pipelines variable list --pipeline-name <pipeline-name> --organization https://dev.azure.com/citadelcloudmanagement --project RideHailing

# Check variable group
az pipelines variable-group list --organization https://dev.azure.com/citadelcloudmanagement --project RideHailing
```

### 3. Agent Pools

Ensure build agents are available and properly configured:

- [ ] **Agent Availability**
  - Check agent pool: Project Settings > Agent pools
  - Verify at least one agent is online
  - Check agent capabilities match pipeline requirements
  - Confirm agent OS/platform compatibility

- [ ] **Agent Capacity**
  - Check running jobs count
  - Verify queue depth
  - Ensure sufficient resources (CPU, memory, disk)
  - Check agent version is up-to-date

- [ ] **Hosted vs Self-Hosted**
  - Microsoft-hosted: Check available minutes/credits
  - Self-hosted: Verify agent installation and registration
  - Confirm agent can reach required endpoints

**Agent Pool Check:**
```powershell
# List agent pools
az pipelines pool list --organization https://dev.azure.com/citadelcloudmanagement

# Show agents in pool
az pipelines agent list --pool-id <pool-id> --organization https://dev.azure.com/citadelcloudmanagement
```

### 4. Repository and Branch

Verify repository state before triggering pipeline:

- [ ] **Source Control**
  - Confirm correct branch is being built
  - Check for uncommitted changes
  - Verify last commit details
  - Ensure no merge conflicts

- [ ] **Branch Policies**
  - Review branch protection rules
  - Check required reviewers
  - Verify build validation policy
  - Confirm status checks

- [ ] **Trigger Configuration**
  - Verify CI trigger paths
  - Check PR trigger configuration
  - Confirm scheduled trigger settings
  - Validate branch filters

### 5. Pipeline Dependencies

Check all external dependencies:

- [ ] **NuGet/npm/pip Packages**
  - Verify package feed access
  - Check package version availability
  - Confirm feed authentication

- [ ] **Docker Images**
  - Verify base image availability
  - Check image registry access
  - Confirm image tags exist

- [ ] **External APIs**
  - Verify API endpoint accessibility
  - Check API credentials
  - Confirm rate limits

### 6. Permissions and Security

Validate access permissions:

- [ ] **Pipeline Permissions**
  - User has "Queue builds" permission
  - Service connections are authorized
  - Protected resources are accessible

- [ ] **Resource Access**
  - Repository access
  - Storage account access (for artifacts)
  - Key Vault access (for secrets)
  - Registry access (for Docker)

**Permission Check:**
```powershell
# Check pipeline permissions
az devops security permission show --namespace-id 33344d9c-fc72-4d6f-aba5-fa317101a7e9 --organization https://dev.azure.com/citadelcloudmanagement --project RideHailing
```

---

## During Pipeline Run Verification

### Real-Time Monitoring

While pipeline is running, monitor:

- [ ] **Job Status**
  - Track progress of each stage
  - Monitor job queue time
  - Watch for stuck jobs
  - Check job duration vs expected time

- [ ] **Live Logs**
  - Monitor console output
  - Watch for warnings
  - Identify errors immediately
  - Check performance metrics

- [ ] **Resource Usage**
  - Monitor agent CPU usage
  - Check memory consumption
  - Watch disk space
  - Track network I/O

### Stage-by-Stage Verification

#### Stage 1: Build Stage

- [ ] Code compilation successful
- [ ] Unit tests passed
- [ ] Code coverage meets threshold
- [ ] Static analysis passed
- [ ] Dependencies resolved correctly

#### Stage 2: Docker Build Stage

- [ ] Base image pulled successfully
- [ ] Dockerfile syntax valid
- [ ] Layers cached properly
- [ ] Image built without errors
- [ ] Image size reasonable

#### Stage 3: Push to Registry

- [ ] Authentication successful
- [ ] Image tagged correctly
- [ ] Push completed without errors
- [ ] Registry scan passed (if enabled)
- [ ] Image available in registry

#### Stage 4: Testing Stage

- [ ] Integration tests passed
- [ ] API tests successful
- [ ] Performance tests within limits
- [ ] Security scans completed

#### Stage 5: Deployment Stage

- [ ] Environment provisioned correctly
- [ ] Configuration applied
- [ ] Application deployed
- [ ] Health checks passed
- [ ] Smoke tests successful

### Warning Signs to Watch For

- [ ] **Unusual Duration**
  - Jobs taking longer than normal
  - Timeouts approaching
  - Stuck or hanging processes

- [ ] **Error Patterns**
  - Repeated retries
  - Flaky tests
  - Intermittent failures
  - Connection timeouts

- [ ] **Resource Issues**
  - Out of memory warnings
  - Disk space warnings
  - Network throttling
  - Rate limiting errors

---

## Post-Run Validation Steps

### 1. Build Artifacts Verification

- [ ] **Artifact Presence**
  - All expected artifacts created
  - Artifact sizes reasonable
  - Artifact naming correct
  - Artifact content valid

- [ ] **Artifact Quality**
  - No corrupted files
  - All dependencies included
  - Configuration files present
  - Documentation included

**Artifact Check:**
```powershell
# List build artifacts
az pipelines runs artifact list --run-id <run-id> --organization https://dev.azure.com/citadelcloudmanagement --project RideHailing

# Download artifact
az pipelines runs artifact download --run-id <run-id> --artifact-name <artifact-name> --path ./artifacts
```

### 2. Docker Image Verification

- [ ] **Image Registry**
  - Image pushed to correct registry
  - Image tagged appropriately
  - Image manifest valid
  - Image layers complete

- [ ] **Image Testing**
  ```bash
  # Pull and test image
  docker pull <registry>.azurecr.io/<image>:<tag>
  docker run --rm <registry>.azurecr.io/<image>:<tag> --version
  docker inspect <registry>.azurecr.io/<image>:<tag>
  ```

- [ ] **Image Security**
  - Vulnerability scan completed
  - No critical vulnerabilities
  - Compliance checks passed
  - Malware scan clean

### 3. Test Results Verification

- [ ] **Test Execution**
  - All tests ran
  - Test coverage calculated
  - Results published
  - Trends analyzed

- [ ] **Test Metrics**
  - Pass rate acceptable
  - No new test failures
  - Performance within limits
  - Code coverage maintained or improved

**Test Results Check:**
```powershell
# Get test results
az pipelines runs test list --run-id <run-id> --organization https://dev.azure.com/citadelcloudmanagement --project RideHailing
```

### 4. Deployment Verification (if applicable)

- [ ] **Application Status**
  - Application started successfully
  - Health endpoints responding
  - Logs show normal operation
  - Metrics being collected

- [ ] **Environment Verification**
  - Correct environment targeted
  - Configuration applied correctly
  - Resources provisioned
  - Networking configured

- [ ] **Smoke Tests**
  - Basic functionality works
  - Critical paths operational
  - Authentication working
  - Database connectivity confirmed

### 5. Documentation and Reporting

- [ ] **Pipeline Report**
  - Review build summary
  - Check build quality indicators
  - Review test results
  - Analyze code coverage

- [ ] **Build Tags**
  - Add relevant tags
  - Mark as validated
  - Tag release candidates
  - Document known issues

- [ ] **Notifications**
  - Verify team notifications sent
  - Check email alerts
  - Confirm Slack/Teams messages
  - Update status boards

---

## Common Errors and Solutions

### Authentication Errors

#### Error: "Service connection authorization failed"

**Symptoms:**
- Pipeline fails at deployment stage
- Error message about service principal
- Authentication denied

**Solutions:**
1. Verify service connection configuration
2. Check service principal credentials
3. Renew expired credentials
4. Grant necessary permissions
5. Recreate service connection if needed

```powershell
# Test service connection
az devops service-endpoint show --id <connection-id>

# Update service connection
az devops service-endpoint update --id <connection-id> --enable-for-all
```

#### Error: "Docker registry authentication failed"

**Solutions:**
1. Verify ACR credentials
2. Check service principal has AcrPush role
3. Test registry login manually:
   ```bash
   az acr login --name <registry-name>
   ```
4. Regenerate registry credentials
5. Update service connection

### Agent Issues

#### Error: "No hosted parallelism available"

**Symptoms:**
- Pipeline queued but not starting
- "Waiting for a hosted agent"

**Solutions:**
1. Check Microsoft-hosted parallelism limit
2. Request additional parallel jobs
3. Use self-hosted agent
4. Wait for availability
5. Purchase additional parallelism

#### Error: "Agent offline or not responding"

**Solutions:**
1. Check agent status in agent pool
2. Restart agent service
3. Check network connectivity
4. Verify agent capabilities
5. Re-register agent if needed

```powershell
# Check agent status
az pipelines agent show --pool-id <pool-id> --agent-id <agent-id>

# Restart self-hosted agent (on agent machine)
cd <agent-directory>
./svc.sh stop
./svc.sh start
```

### Build Failures

#### Error: "Dependency resolution failed"

**Solutions:**
1. Check package feed availability
2. Verify package versions exist
3. Clear package cache
4. Update package references
5. Check network connectivity to feeds

```yaml
# Add package feed authentication
- task: NuGetAuthenticate@1

# Clear cache
- task: Cache@2
  inputs:
    key: 'nuget | "$(Agent.OS)" | **/packages.lock.json'
    restoreKeys: |
      nuget | "$(Agent.OS)"
    path: $(NUGET_PACKAGES)
    cacheHitVar: CACHE_RESTORED
```

#### Error: "Docker build failed"

**Solutions:**
1. Check Dockerfile syntax
2. Verify base image availability
3. Check disk space on agent
4. Review build context size
5. Validate COPY/ADD paths

```dockerfile
# Use specific image versions
FROM node:18-alpine AS base

# Optimize build context
.dockerignore:
node_modules
.git
*.md
tests/
```

### Deployment Failures

#### Error: "Kubernetes deployment failed"

**Solutions:**
1. Check cluster connectivity
2. Verify namespace exists
3. Check resource quotas
4. Validate YAML manifests
5. Review image pull secrets

```bash
# Debug deployment
kubectl get pods -n <namespace>
kubectl describe pod <pod-name> -n <namespace>
kubectl logs <pod-name> -n <namespace>
```

#### Error: "Resource group not found"

**Solutions:**
1. Verify resource group name
2. Check subscription
3. Ensure resource group exists
4. Validate service principal permissions
5. Create resource group if missing

```powershell
# Create resource group
az group create --name <rg-name> --location <location>

# Verify access
az group show --name <rg-name>
```

### Permission Errors

#### Error: "Insufficient permissions to access resource"

**Solutions:**
1. Check service principal roles
2. Verify pipeline permissions
3. Grant necessary access
4. Review resource policies
5. Check conditional access policies

```powershell
# Grant Contributor role
az role assignment create --assignee <service-principal-id> --role Contributor --scope /subscriptions/<subscription-id>/resourceGroups/<rg-name>

# List role assignments
az role assignment list --assignee <service-principal-id>
```

### Timeout Errors

#### Error: "Job timeout reached"

**Solutions:**
1. Increase job timeout limit
2. Optimize slow steps
3. Parallelize tasks
4. Use caching
5. Break into multiple jobs

```yaml
jobs:
- job: Build
  timeoutInMinutes: 60  # Increase timeout
  cancelTimeoutInMinutes: 5
```

### Test Failures

#### Error: "Tests failed"

**Solutions:**
1. Review test logs
2. Run tests locally
3. Check environment differences
4. Verify test data
5. Update flaky tests

```yaml
- task: DotNetCoreCLI@2
  inputs:
    command: 'test'
    arguments: '--logger trx --results-directory $(Build.ArtifactStagingDirectory)/TestResults'
  continueOnError: false
```

---

## Pipeline Configuration Validation

### YAML Syntax Validation

Before committing pipeline changes:

- [ ] **Syntax Check**
  ```bash
  # Validate YAML syntax
  yamllint azure-pipelines.yml

  # Or use Azure CLI
  az pipelines show --name <pipeline-name> --organization https://dev.azure.com/citadelcloudmanagement --project RideHailing
  ```

- [ ] **Schema Validation**
  - Use VS Code Azure Pipelines extension
  - Check for deprecated tasks
  - Verify task versions
  - Validate parameter types

### Best Practices Checklist

- [ ] **Pipeline Structure**
  - Use templates for reusability
  - Define variables in one place
  - Use stages for logical separation
  - Implement proper error handling

- [ ] **Security**
  - Store secrets in Key Vault
  - Use service connections
  - Limit permissions
  - Audit pipeline runs

- [ ] **Performance**
  - Use caching for dependencies
  - Parallelize independent jobs
  - Optimize Docker builds
  - Minimize agent time

- [ ] **Maintainability**
  - Document pipeline purpose
  - Comment complex logic
  - Use descriptive names
  - Version control pipeline code

### Pipeline Health Monitoring

Regular health checks:

```powershell
# Run health check script
.\pipeline-health-check.ps1 -RecentRuns 20 -OutputFormat Html -ExportPath "C:\Reports\health-$(Get-Date -Format 'yyyyMMdd').html"

# Check for failing pipelines
.\pipeline-health-check.ps1 -ShowFailuresOnly -AlertThreshold 30
```

---

## Quick Reference Commands

### Setup Commands

```powershell
# Set Azure DevOps PAT
$env:AZURE_DEVOPS_PAT = "your-pat-here"

# Login to Azure CLI
az login

# Set default organization and project
az devops configure --defaults organization=https://dev.azure.com/citadelcloudmanagement project=RideHailing
```

### Common Operations

```powershell
# List all pipelines
.\test-pipeline.ps1 -Action List

# Trigger pipeline
.\test-pipeline.ps1 -Action Trigger -PipelineName "CI-Pipeline" -Branch "develop" -WaitForCompletion

# Monitor running build
.\test-pipeline.ps1 -Action Monitor -BuildId 12345

# Get build logs
.\test-pipeline.ps1 -Action Logs -BuildId 12345

# Check pipeline health
.\pipeline-health-check.ps1 -RecentRuns 10

# Generate health report
.\pipeline-health-check.ps1 -OutputFormat Html -ExportPath "health-report.html"
```

---

## Checklist Summary

Use this quick summary for each pipeline run:

**Pre-Run:** (5-10 minutes)
- [ ] Service connections working
- [ ] Variables configured
- [ ] Agents available
- [ ] Permissions validated

**During Run:** (Ongoing)
- [ ] Monitor job progress
- [ ] Watch for warnings
- [ ] Check resource usage
- [ ] Track stage completion

**Post-Run:** (10-15 minutes)
- [ ] Verify artifacts
- [ ] Check test results
- [ ] Validate deployment
- [ ] Document issues

**Total validation time per run:** ~20-35 minutes

---

**Last Updated:** 2025-12-02
**Version:** 1.0.0
**Maintained by:** Azure DevOps Pipeline Testing Specialist
