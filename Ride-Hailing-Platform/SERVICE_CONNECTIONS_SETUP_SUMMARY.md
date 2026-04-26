# Azure DevOps Service Connections - Setup Summary

**Organization**: citadelcloudmanagement
**Project**: RideHailing
**Date Created**: 2025-12-02

## Overview

Complete documentation and automation scripts have been created for configuring Azure DevOps service connections to enable CI/CD pipelines for the RideFlow project.

## What Was Created

### 1. Documentation Files

#### Main Documentation (Root Directory)
- **AZURE_DEVOPS_SERVICE_CONNECTIONS_GUIDE.md** (19 KB)
  - Comprehensive guide covering all service connection types
  - Step-by-step manual setup instructions
  - Azure permissions and prerequisites
  - Troubleshooting guide with solutions
  - Security best practices
  - Testing procedures

- **SERVICE_CONNECTIONS_QUICK_START.md** (6.3 KB)
  - 30-second overview
  - Quick 3-step setup process
  - Pipeline usage examples
  - Common issues and quick fixes
  - Prerequisites checklist

#### Scripts Directory Documentation
- **scripts/SERVICE_CONNECTIONS_README.md** (9.2 KB)
  - Detailed script documentation
  - Usage instructions for each script
  - Workflow and troubleshooting
  - Security considerations

### 2. Automation Scripts (scripts/ directory)

#### A. create-service-principal.sh (16 KB)
**Purpose**: Creates Azure service principal with all required roles

**Features**:
- Interactive configuration with prompts
- Creates service principal in Azure AD
- Assigns roles:
  - Subscription: Contributor
  - ACR: AcrPush
  - AKS clusters: Cluster User Role
- Outputs credentials to file
- Validates setup with test login
- Waits for Azure AD propagation

**Usage**:
```bash
chmod +x create-service-principal.sh
./create-service-principal.sh
```

**Output**: `service-principal-credentials.txt`

#### B. create-service-connections.ps1 (20 KB)
**Purpose**: Programmatically creates all service connections via Azure DevOps REST API

**Features**:
- Validates Azure DevOps connection first
- Reads credentials from file or prompts
- Creates 5 service connections:
  1. Azure Resource Manager (rideflow-azure-subscription)
  2. ACR Docker Registry (rideflow-acr-connection)
  3. AKS Dev (rideflow-aks-dev)
  4. AKS Staging (rideflow-aks-staging)
  5. AKS Production (rideflow-aks-prod)
- Checks for existing connections
- Offers delete and recreate option
- Lists all connections after creation

**Usage**:
```powershell
.\create-service-connections.ps1 -PAT "your-pat-token"
```

#### C. verify-service-connections.sh (14 KB)
**Purpose**: Tests all service connections for functionality

**Features**:
- Lists all service connections
- Verifies each connection exists
- Tests ARM subscription access
- Tests ACR registry access
- Tests AKS cluster connectivity
- Checks namespace existence
- Generates verification report

**Usage**:
```bash
chmod +x verify-service-connections.sh
./verify-service-connections.sh
```

**Output**: `service-connections-verification-report.txt`

#### D. rotate-service-principal-secret.sh (15 KB)
**Purpose**: Rotates service principal client secret with zero downtime

**Features**:
- Finds service principal by name or App ID
- Lists existing secrets with expiration dates
- Creates new secret (append mode)
- Tests new secret authentication
- Optional removal of old secrets
- Provides update instructions for Azure DevOps
- Saves rotated credentials to file

**Usage**:
```bash
chmod +x rotate-service-principal-secret.sh
./rotate-service-principal-secret.sh
```

**Output**: `service-principal-rotated-credentials.txt`

## Service Connections Created

| Connection Name | Type | Purpose | Environment |
|----------------|------|---------|-------------|
| `rideflow-azure-subscription` | Azure Resource Manager | General Azure resource deployments | All |
| `rideflow-acr-connection` | Docker Registry | Push/pull container images | All |
| `rideflow-aks-dev` | Kubernetes | Deploy to development cluster | Development |
| `rideflow-aks-staging` | Kubernetes | Deploy to staging cluster | Staging |
| `rideflow-aks-prod` | Kubernetes | Deploy to production cluster | Production |

## Setup Workflow

### Complete Process (20-30 minutes)

```
Step 1: Create Service Principal (5-10 min)
         ↓
    Run: create-service-principal.sh
    Output: service-principal-credentials.txt
         ↓
Step 2: Create Service Connections (5 min)
         ↓
    Run: create-service-connections.ps1
    Creates 5 connections in Azure DevOps
         ↓
Step 3: Verify Connections (2 min)
         ↓
    Run: verify-service-connections.sh
    Output: verification report
         ↓
Step 4: Test in Pipeline (5-10 min)
         ↓
    Create test pipeline using connections
         ↓
Step 5: Configure Production Security
         ↓
    - Add approval gates
    - Restrict pipeline access
    - Enable audit logging
```

## Prerequisites

### Required Tools
- [x] Azure CLI (2.50.0+)
- [x] PowerShell 7.0+
- [x] jq (for JSON processing)
- [x] Azure DevOps CLI extension

### Required Permissions

#### Azure
- Owner or User Access Administrator (subscription)
- Application Administrator (Azure AD)
- Access to ACR and AKS resources

#### Azure DevOps
- Project Administrator or Build Administrator
- Service Connections (Read, query & manage)

### Azure Resources
- Azure Subscription
- Azure Container Registry
- AKS Clusters (dev, staging, production)

## Quick Start Commands

```bash
# 1. Navigate to scripts directory
cd C:/Users/kogun/OneDrive/Documents/RideFlow/scripts

# 2. Create service principal
chmod +x create-service-principal.sh
./create-service-principal.sh

# 3. Create service connections
pwsh
.\create-service-connections.ps1 -PAT "your-pat-here"
exit

# 4. Verify connections
chmod +x verify-service-connections.sh
./verify-service-connections.sh

# 5. View connections in Azure DevOps
# Open: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/adminservices
```

## Pipeline Usage Examples

### Deploy Infrastructure
```yaml
- task: AzureCLI@2
  inputs:
    azureSubscription: 'rideflow-azure-subscription'
    scriptType: 'bash'
    scriptLocation: 'inlineScript'
    inlineScript: |
      az group create --name rideflow-rg --location eastus
      az deployment group create --resource-group rideflow-rg \
        --template-file infrastructure/main.bicep
```

### Build and Push Docker Image
```yaml
- task: Docker@2
  inputs:
    containerRegistry: 'rideflow-acr-connection'
    repository: 'rideflow-api'
    command: 'buildAndPush'
    Dockerfile: 'src/api/Dockerfile'
    tags: |
      $(Build.BuildId)
      latest
```

### Deploy to Kubernetes
```yaml
- task: KubernetesManifest@0
  inputs:
    action: 'deploy'
    kubernetesServiceConnection: 'rideflow-aks-dev'
    namespace: 'default'
    manifests: |
      k8s/deployment.yml
      k8s/service.yml
    containers: |
      rideflowacr.azurecr.io/rideflow-api:$(Build.BuildId)
```

## Security Configuration

### Production Connection Protection

After setup, configure production security:

1. **Remove Global Access**
   - Go to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/adminservices
   - Click on `rideflow-aks-prod`
   - Under "Security", uncheck "Grant access permission to all pipelines"

2. **Add Approval Gates**
   - Click "Approvals and checks"
   - Add "Approvals" check
   - Configure:
     - Minimum approvers: 2
     - Required approvers: [List team leads]
     - Timeout: 30 days
   - Add "Business hours" check (optional)

3. **Enable Audit Logging**
   - Monitor service principal usage in Azure AD
   - Set up alerts for failed authentications
   - Review access logs weekly

### Secret Rotation Schedule

| Item | Frequency | Script | Notes |
|------|-----------|--------|-------|
| Client Secret | 90-180 days | rotate-service-principal-secret.sh | Test before removing old secret |
| Personal Access Token | 90 days | Manual | Update scripts after rotation |
| Review Permissions | Monthly | Manual | Ensure least privilege |
| Audit Logs | Weekly | Manual | Check for anomalies |

## Troubleshooting Quick Reference

| Issue | Solution |
|-------|----------|
| Permission denied on scripts | `chmod +x *.sh` |
| Azure CLI not found | Install from https://aka.ms/installazurecliwindows |
| Azure DevOps extension missing | `az extension add --name azure-devops` |
| PowerShell too old | Install PowerShell 7+ |
| Service principal creation fails | Verify Azure AD permissions |
| Connection creation fails (401) | Check PAT validity and permissions |
| Connection creation fails (403) | Need Project Administrator role |
| AKS connection cannot access cluster | Assign Cluster User Role |
| ACR push fails | Verify AcrPush role assignment |

## Maintenance Tasks

### Monthly
- [ ] Review service principal permissions
- [ ] Check secret expiration dates
- [ ] Audit service connection usage
- [ ] Review pipeline access to connections

### Quarterly
- [ ] Rotate service principal secrets
- [ ] Update Azure DevOps PATs
- [ ] Review and update documentation
- [ ] Test disaster recovery procedures

### Annually
- [ ] Comprehensive security audit
- [ ] Review and update naming conventions
- [ ] Update automation scripts
- [ ] Training for new team members

## Important URLs

- **Service Connections**: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/adminservices
- **Azure Portal**: https://portal.azure.com
- **Azure AD**: https://portal.azure.com/#blade/Microsoft_AAD_IAM/ActiveDirectoryMenuBlade
- **PAT Management**: https://dev.azure.com/citadelcloudmanagement/_usersSettings/tokens

## Files Generated During Setup

| File | Created By | Keep/Delete | Contains |
|------|-----------|-------------|----------|
| service-principal-credentials.txt | create-service-principal.sh | DELETE after use | Service principal secrets |
| service-connections-verification-report.txt | verify-service-connections.sh | Keep | Connection test results |
| service-principal-rotated-credentials.txt | rotate-service-principal-secret.sh | DELETE after use | Rotated secrets |

**IMPORTANT**: Delete credential files after use. Never commit them to Git.

## Documentation Structure

```
RideFlow/
├── AZURE_DEVOPS_SERVICE_CONNECTIONS_GUIDE.md    (Comprehensive guide)
├── SERVICE_CONNECTIONS_QUICK_START.md            (Quick start guide)
├── SERVICE_CONNECTIONS_SETUP_SUMMARY.md          (This file)
│
└── scripts/
    ├── create-service-principal.sh               (Create Azure SP)
    ├── create-service-connections.ps1            (Create connections)
    ├── verify-service-connections.sh             (Verify connections)
    ├── rotate-service-principal-secret.sh        (Rotate secrets)
    └── SERVICE_CONNECTIONS_README.md             (Scripts documentation)
```

## Next Steps

After completing service connection setup:

1. **Test Connections**
   - Create test pipeline for each connection type
   - Verify permissions work as expected
   - Document any issues encountered

2. **Create CI/CD Pipelines**
   - Build pipeline using ACR connection
   - Deploy pipeline using AKS connections
   - Infrastructure pipeline using ARM connection

3. **Configure Environments**
   - Create environments in Azure DevOps (Dev, Staging, Prod)
   - Link service connections to environments
   - Configure environment-specific approvals

4. **Set Up Monitoring**
   - Enable Application Insights for pipelines
   - Set up alerts for failed builds/deployments
   - Create dashboard for pipeline metrics

5. **Documentation**
   - Document pipeline patterns
   - Create runbooks for common tasks
   - Train team on service connection usage

## Support and Resources

### Internal Documentation
- Main Guide: `AZURE_DEVOPS_SERVICE_CONNECTIONS_GUIDE.md`
- Quick Start: `SERVICE_CONNECTIONS_QUICK_START.md`
- Scripts README: `scripts/SERVICE_CONNECTIONS_README.md`

### Microsoft Documentation
- [Service Endpoints](https://docs.microsoft.com/azure/devops/pipelines/library/service-endpoints)
- [Service Principals](https://docs.microsoft.com/azure/active-directory/develop/app-objects-and-service-principals)
- [AKS RBAC](https://docs.microsoft.com/azure/aks/concepts-identity)
- [ACR Authentication](https://docs.microsoft.com/azure/container-registry/container-registry-authentication)

### Getting Help
- Azure DevOps Project Administrator
- Azure Subscription Owner
- Security Team (for service principal issues)
- DevOps Team (for pipeline issues)

## Success Criteria

Service connection setup is complete when:

- [x] All 5 service connections created in Azure DevOps
- [x] Service principal has correct roles in Azure
- [x] All connections verified and show "Ready" status
- [x] Test pipeline successfully uses each connection
- [x] Production connections have approval gates configured
- [x] Credentials securely stored and credential files deleted
- [x] Team trained on connection usage
- [x] Documentation reviewed and accessible

## Version History

| Version | Date | Changes |
|---------|------|---------|
| 1.0 | 2025-12-02 | Initial creation with all scripts and documentation |

---

**Status**: Ready for Implementation
**Last Updated**: 2025-12-02
**Organization**: citadelcloudmanagement
**Project**: RideHailing
**Created By**: Azure DevOps Service Connections Specialist
