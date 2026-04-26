# Azure DevOps Service Connections Guide

**Organization**: citadelcloudmanagement
**Project**: RideHailing
**Service Connections URL**: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/adminservices

---

## Table of Contents

1. [Overview](#overview)
2. [Quick Start](#quick-start)
3. [Prerequisites](#prerequisites)
4. [Service Connections Summary](#service-connections-summary)
5. [Creating Service Principals](#creating-service-principals)
6. [Service Connection Types](#service-connection-types)
7. [Automation Scripts](#automation-scripts)
8. [Implementation Checklist](#implementation-checklist)
9. [Security Best Practices](#security-best-practices)
10. [Troubleshooting](#troubleshooting)
11. [Maintenance](#maintenance)

---

## Overview

Service connections enable Azure DevOps pipelines to securely interact with external services and Azure resources. This guide covers the configuration of all required service connections for the RideFlow platform.

### Required Service Connections

| Name | Type | Purpose |
|------|------|---------|
| `rideflow-azure-subscription` | Azure Resource Manager | Deploy Azure resources |
| `rideflow-acr-connection` | Docker Registry | Container images |
| `rideflow-aks-dev` | Kubernetes | Dev deployments |
| `rideflow-aks-staging` | Kubernetes | Staging deployments |
| `rideflow-aks-prod` | Kubernetes | Production deployments |

---

## Quick Start

### 3-Step Setup (20 minutes)

```bash
# 1. Create Service Principal
cd scripts
chmod +x create-service-principal.sh
./create-service-principal.sh

# 2. Create Service Connections
pwsh -Command ".\create-service-connections.ps1 -PAT 'your-pat'"

# 3. Verify Connections
chmod +x verify-service-connections.sh
./verify-service-connections.sh
```

### Pipeline Usage Examples

**Azure RM Connection:**
```yaml
- task: AzureCLI@2
  inputs:
    azureSubscription: 'rideflow-azure-subscription'
    scriptType: 'bash'
    scriptLocation: 'inlineScript'
    inlineScript: 'az group list'
```

**ACR Connection:**
```yaml
- task: Docker@2
  inputs:
    containerRegistry: 'rideflow-acr-connection'
    repository: 'my-app'
    command: 'buildAndPush'
```

**AKS Connection:**
```yaml
- task: KubernetesManifest@0
  inputs:
    action: 'deploy'
    kubernetesServiceConnection: 'rideflow-aks-dev'
    namespace: 'default'
    manifests: 'k8s/*.yml'
```

---

## Prerequisites

### Required Permissions

**Azure:**
- Owner or User Access Administrator role on subscription
- Application Administrator or Global Administrator in Azure AD
- Access to ACR and AKS resources

**Azure DevOps:**
- Project Administrator or Build Administrator role

### Required Tools

- Azure CLI (version 2.50.0+)
- PowerShell 7.0+
- jq (for JSON processing)
- Azure DevOps CLI extension: `az extension add --name azure-devops`

### Azure Resources

Ensure these resources exist:
- Azure Subscription
- Azure Container Registry (ACR)
- Azure Kubernetes Service (AKS) clusters for dev, staging, production

---

## Service Connections Summary

### 1. Azure Resource Manager (rideflow-azure-subscription)

**Purpose:** Deploy infrastructure and applications to Azure

**Configuration:**
- Subscription ID: Your Azure Subscription ID
- Service Principal ID: Application (client) ID from Azure AD
- Service Principal Key: Client Secret Value
- Tenant ID: Directory (tenant) ID

**Required Roles:**
- Subscription Level: Contributor
- Resource Group Level: Contributor (if limiting scope)

### 2. Azure Container Registry (rideflow-acr-connection)

**Purpose:** Push and pull Docker container images

**Configuration:**
- Registry type: Azure Container Registry
- Docker Registry: https://[your-acr-name].azurecr.io

**Required Roles:**
- AcrPush role (read, write, and delete images)

### 3. Azure Kubernetes Service Connections

| Connection | Cluster | Namespace | Environment |
|------------|---------|-----------|-------------|
| rideflow-aks-dev | rideflow-aks-dev | rideflow-dev | Development |
| rideflow-aks-staging | rideflow-aks-staging | rideflow-staging | Staging |
| rideflow-aks-prod | rideflow-aks-prod | rideflow-prod | Production |

**Required Roles:**
- Azure Kubernetes Service Cluster User Role

---

## Creating Service Principals

### Method 1: Azure Portal

1. Navigate to Azure Active Directory > App registrations
2. Click "+ New registration"
3. Configure:
   - Name: `rideflow-devops-sp`
   - Supported account types: Accounts in this organizational directory only
4. Click "Register"
5. Note the Application (client) ID and Directory (tenant) ID
6. Go to Certificates & secrets > New client secret
7. Copy the secret value immediately (cannot be retrieved later)
8. Navigate to Subscriptions > Access control (IAM)
9. Add role assignment: Contributor to the service principal

### Method 2: Azure CLI (Recommended)

```bash
# Login to Azure
az login

# Create service principal with Contributor role
az ad sp create-for-rbac --name "rideflow-devops-sp" \
    --role Contributor \
    --scopes /subscriptions/<your-subscription-id>

# Output will include:
# - appId (Service Principal ID)
# - password (Client Secret)
# - tenant (Tenant ID)
```

### Assign Additional Roles

```bash
# Get ACR resource ID
ACR_ID=$(az acr show --name [your-acr-name] --query id --output tsv)

# Assign AcrPush role
az role assignment create \
  --assignee [service-principal-app-id] \
  --role AcrPush \
  --scope $ACR_ID

# Get AKS resource ID
AKS_ID=$(az aks show --name [aks-dev-name] --resource-group [rg-name] --query id --output tsv)

# Assign Cluster User role
az role assignment create \
  --assignee [service-principal-app-id] \
  --role "Azure Kubernetes Service Cluster User Role" \
  --scope $AKS_ID
```

---

## Service Connection Types

### Azure Resource Manager Connection

1. Navigate to Project Settings > Service connections
2. Click "New service connection"
3. Choose "Azure Resource Manager"
4. Select "Service principal (manual)"
5. Enter connection details:
   - Subscription ID
   - Subscription Name
   - Service Principal ID
   - Service Principal Key
   - Tenant ID
6. Name: `rideflow-azure-subscription`
7. Click "Verify and save"

### Docker Registry Connection

1. Click "New service connection"
2. Choose "Docker Registry"
3. Select "Azure Container Registry"
4. Select your subscription and ACR
5. Name: `rideflow-acr-connection`
6. Click "Save"

### Kubernetes Connection

1. Click "New service connection"
2. Choose "Kubernetes"
3. Select "Azure Subscription"
4. Configure:
   - Azure subscription: Your subscription
   - Cluster: Select AKS cluster
   - Namespace: default or environment-specific
   - Name: `rideflow-aks-dev` (or staging/prod)
5. Click "Save"

---

## Automation Scripts

### Available Scripts

| Script | Purpose | Location |
|--------|---------|----------|
| create-service-principal.sh | Creates Azure service principal with roles | scripts/ |
| create-service-connections.ps1 | Creates all service connections via API | scripts/ |
| verify-service-connections.sh | Tests all connections | scripts/ |
| rotate-service-principal-secret.sh | Rotates secrets safely | scripts/ |

### Script Usage

**Create Service Principal:**
```bash
cd scripts
chmod +x create-service-principal.sh
./create-service-principal.sh
# Output: service-principal-credentials.txt
```

**Create Service Connections:**
```powershell
cd scripts
.\create-service-connections.ps1 -Organization "citadelcloudmanagement" `
  -Project "RideHailing" `
  -PAT "your-azure-devops-pat"
```

**Verify Connections:**
```bash
chmod +x verify-service-connections.sh
./verify-service-connections.sh
# Output: service-connections-verification-report.txt
```

**Rotate Secrets:**
```bash
chmod +x rotate-service-principal-secret.sh
./rotate-service-principal-secret.sh
# Output: service-principal-rotated-credentials.txt
```

---

## Implementation Checklist

### Phase 1: Prerequisites (10 minutes)

- [ ] Azure CLI installed (version 2.50.0+)
- [ ] PowerShell 7.0+ installed
- [ ] Azure DevOps CLI extension installed
- [ ] Azure subscription access confirmed
- [ ] Azure DevOps project access confirmed

### Phase 2: Service Principal Creation (10-15 minutes)

- [ ] Logged in to Azure
- [ ] Created service principal
- [ ] Assigned Contributor role to subscription
- [ ] Assigned AcrPush role to ACR
- [ ] Assigned Cluster User role to AKS clusters
- [ ] Saved credentials securely

### Phase 3: Service Connections (5-10 minutes)

- [ ] Created Azure DevOps PAT
- [ ] Created rideflow-azure-subscription connection
- [ ] Created rideflow-acr-connection
- [ ] Created rideflow-aks-dev connection
- [ ] Created rideflow-aks-staging connection
- [ ] Created rideflow-aks-prod connection

### Phase 4: Verification (5 minutes)

- [ ] Verified each connection in Azure DevOps
- [ ] Ran verification script
- [ ] Tested with sample pipeline

### Phase 5: Security Configuration (10 minutes)

- [ ] Removed global pipeline access from production connection
- [ ] Added approval gates for production (minimum 2 approvers)
- [ ] Documented approval process
- [ ] Deleted credential files

---

## Security Best Practices

### 1. Least Privilege Principle

- Grant minimum required permissions
- Use resource group scoping instead of subscription-wide access
- Create separate service principals for production

### 2. Secret Management

- Rotate service principal secrets every 90-180 days
- Use Azure Key Vault for sensitive values
- Never commit secrets to source control
- Delete credential files after use

### 3. Access Controls

- Limit pipeline access to sensitive connections
- Require approvals for production deployments
- Enable audit logging for all connections

### 4. Production Security

For production connections:
1. DO NOT grant access to all pipelines
2. Configure approval gates with minimum 2 approvers
3. Enable business hours restriction (optional)
4. Add required reviewers
5. Set 24-hour approval timeout

### 5. Monitoring

- Monitor service principal usage
- Set up alerts for failed authentications
- Review access logs regularly

---

## Troubleshooting

### Issue: Access Denied Error

**Symptoms:** Pipeline fails with 403 or access denied errors

**Solutions:**
1. Verify service principal has correct roles in Azure
2. Check if connection is authorized for the pipeline
3. Ensure service principal secret hasn't expired

### Issue: Service Connection Not Found

**Symptoms:** Pipeline cannot find the service connection

**Solutions:**
1. Verify connection name matches exactly (case-sensitive)
2. Check connection is in the correct project
3. Verify pipeline has permission to use the connection

### Issue: AKS Connection Fails

**Symptoms:** Cannot connect to Kubernetes cluster

**Solutions:**
1. Verify service principal has "Azure Kubernetes Service Cluster User Role"
2. Check AKS cluster is running: `az aks show --name [cluster-name] --resource-group [rg-name]`
3. Verify namespace exists in the cluster
4. Test connection: `kubectl get nodes`

### Issue: ACR Push Failed

**Symptoms:** Cannot push images to Azure Container Registry

**Solutions:**
1. Verify service principal has AcrPush role
2. Check ACR allows access from Azure DevOps
3. Test using: `az acr login --name [acr-name]`

### Issue: Service Principal Secret Expired

**Symptoms:** Connection worked before but now fails

**Solutions:**
1. Create new client secret in Azure AD
2. Update service connection with new secret
3. Consider using certificate-based authentication

### Verification Commands

```bash
# Test Azure CLI authentication
az login --service-principal \
  -u [app-id] \
  -p [secret] \
  --tenant [tenant-id]

# Test ACR access
az acr login --name [acr-name]

# Test AKS access
az aks get-credentials --name [cluster-name] --resource-group [rg-name]
kubectl cluster-info

# List service connections
az devops service-endpoint list \
  --organization https://dev.azure.com/citadelcloudmanagement \
  --project RideHailing
```

---

## Maintenance

### Monthly Tasks

- [ ] Review service principal permissions
- [ ] Check secret expiration dates
- [ ] Audit service connection usage
- [ ] Review pipeline access to connections

### Quarterly Tasks

- [ ] Rotate service principal secrets
- [ ] Update Azure DevOps PATs
- [ ] Review and update documentation
- [ ] Test disaster recovery procedures

### Secret Rotation Schedule

| Item | Frequency | Script | Notes |
|------|-----------|--------|-------|
| Client Secret | 90-180 days | rotate-service-principal-secret.sh | Test before removing old secret |
| Personal Access Token | 90 days | Manual | Update scripts after rotation |
| Review Permissions | Monthly | Manual | Ensure least privilege |

---

## Important URLs

- **Service Connections**: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/adminservices
- **Azure Portal**: https://portal.azure.com
- **Azure AD**: https://portal.azure.com/#blade/Microsoft_AAD_IAM/ActiveDirectoryMenuBlade
- **PAT Management**: https://dev.azure.com/citadelcloudmanagement/_usersSettings/tokens

---

## Additional Resources

- [Azure DevOps Service Connections Documentation](https://docs.microsoft.com/azure/devops/pipelines/library/service-endpoints)
- [Azure Service Principal Documentation](https://docs.microsoft.com/azure/active-directory/develop/app-objects-and-service-principals)
- [AKS RBAC Documentation](https://docs.microsoft.com/azure/aks/concepts-identity)
- [ACR Authentication Documentation](https://docs.microsoft.com/azure/container-registry/container-registry-authentication)

---

## Support Contacts

- Azure DevOps: Contact project administrator
- Azure Resources: Contact Azure subscription owner
- Security: Contact security team for service principal issues
- DevOps Team: devops@citadelcloudmanagement.com

---

*Document Version: 2.0 (Consolidated)*
*Last Updated: 2026-01-12*
*Organization: citadelcloudmanagement*
*Project: RideHailing*
