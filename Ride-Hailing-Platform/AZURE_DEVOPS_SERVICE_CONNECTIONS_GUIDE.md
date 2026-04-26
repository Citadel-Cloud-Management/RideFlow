# Azure DevOps Service Connections Configuration Guide

## Project Information

- **Organization**: citadelcloudmanagement
- **Project**: RideHailing
- **Project Settings**: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/

## Table of Contents

1. [Overview](#overview)
2. [Prerequisites](#prerequisites)
3. [Service Connection Naming Conventions](#service-connection-naming-conventions)
4. [Creating Service Principals in Azure](#creating-service-principals-in-azure)
5. [Service Connection Types](#service-connection-types)
6. [Automated Setup Scripts](#automated-setup-scripts)
7. [Troubleshooting](#troubleshooting)

---

## Overview

This guide provides detailed instructions for configuring all required service connections in Azure DevOps for the RideFlow project. Service connections enable Azure DevOps pipelines to securely interact with external services and Azure resources.

### Required Service Connections

1. **Azure Resource Manager (ARM)** - Deploy infrastructure and applications to Azure
2. **Azure Container Registry (ACR)** - Push and pull Docker container images
3. **Azure Kubernetes Service (AKS) - Dev** - Deploy to development cluster
4. **Azure Kubernetes Service (AKS) - Staging** - Deploy to staging cluster
5. **Azure Kubernetes Service (AKS) - Production** - Deploy to production cluster
6. **GitHub** (Optional) - Cross-repository access if needed

---

## Prerequisites

### Azure Permissions Required

To create service principals and configure service connections, you need:

- **Azure Subscription**: Owner or User Access Administrator role
- **Azure AD**: Application Administrator or Global Administrator role
- **Azure DevOps**: Project Administrator or Build Administrator role

### Azure Resources

Ensure the following Azure resources exist:

- Azure Subscription
- Azure Container Registry (ACR)
- Azure Kubernetes Service (AKS) clusters:
  - Development cluster
  - Staging cluster
  - Production cluster

### Tools Required

- Azure CLI (version 2.50.0 or higher)
- PowerShell 7.0 or higher
- Azure DevOps CLI extension
- jq (for JSON processing in scripts)

---

## Service Connection Naming Conventions

Use these standardized names for all service connections:

| Connection Type | Name | Purpose |
|----------------|------|---------|
| Azure Resource Manager | `rideflow-azure-subscription` | General Azure resource deployments |
| Azure Container Registry | `rideflow-acr-connection` | Docker image operations |
| AKS - Development | `rideflow-aks-dev` | Deploy to dev cluster |
| AKS - Staging | `rideflow-aks-staging` | Deploy to staging cluster |
| AKS - Production | `rideflow-aks-prod` | Deploy to production cluster |
| GitHub | `rideflow-github` | GitHub repository access (optional) |

---

## Creating Service Principals in Azure

### What is a Service Principal?

A Service Principal is an identity created for use with applications, services, and automation tools to access Azure resources. It acts as a "service account" with specific permissions.

### Method 1: Using Azure Portal

#### Step 1: Create App Registration

1. Navigate to [Azure Portal](https://portal.azure.com)
2. Go to **Azure Active Directory** > **App registrations**
3. Click **+ New registration**
4. Configure:
   - **Name**: `rideflow-devops-sp`
   - **Supported account types**: Accounts in this organizational directory only
   - **Redirect URI**: Leave blank
5. Click **Register**
6. Note the **Application (client) ID** and **Directory (tenant) ID**

#### Step 2: Create Client Secret

1. In the app registration, go to **Certificates & secrets**
2. Click **+ New client secret**
3. Configure:
   - **Description**: `Azure DevOps Service Connection`
   - **Expires**: 24 months (or as per your policy)
4. Click **Add**
5. **IMPORTANT**: Copy the secret value immediately (you cannot retrieve it later)

#### Step 3: Assign Azure Subscription Role

1. Navigate to **Subscriptions** > Select your subscription
2. Go to **Access control (IAM)**
3. Click **+ Add** > **Add role assignment**
4. Configure:
   - **Role**: Contributor (or specific roles as needed)
   - **Assign access to**: User, group, or service principal
   - **Select**: Search for `rideflow-devops-sp`
5. Click **Save**

### Method 2: Using Azure CLI (Recommended)

Use the automated script provided in `scripts/create-service-principal.sh`

```bash
# This script creates a service principal with appropriate roles
./scripts/create-service-principal.sh
```

---

## Service Connection Types

### 1. Azure Resource Manager (ARM) Connection

#### Purpose
Enables deployments to Azure subscription for infrastructure and application resources.

#### Configuration Steps

1. **Navigate to Service Connections**
   - Go to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/adminservices
   - Click **New service connection**

2. **Select Connection Type**
   - Choose **Azure Resource Manager**
   - Click **Next**

3. **Authentication Method**
   - Select **Service principal (manual)**
   - Click **Next**

4. **Enter Connection Details**
   ```
   Subscription ID: [Your Azure Subscription ID]
   Subscription Name: [Your Azure Subscription Name]
   Service Principal ID: [Application (client) ID from Azure AD]
   Service Principal Key: [Client Secret Value]
   Tenant ID: [Directory (tenant) ID from Azure AD]
   ```

5. **Configure Connection**
   ```
   Service connection name: rideflow-azure-subscription
   Description: Azure Resource Manager connection for RideFlow deployments
   Security: ✓ Grant access permission to all pipelines (optional)
   ```

6. **Verify and Save**
   - Click **Verify** to test the connection
   - Click **Verify and save**

#### Required Azure Roles

- **Subscription Level**: Contributor
- **Resource Group Level** (if limiting scope):
  - Contributor on resource groups containing:
    - AKS clusters
    - ACR
    - Virtual Networks
    - Storage Accounts
    - Application Insights

#### Testing the Connection

```yaml
# Add to a test pipeline
- task: AzureCLI@2
  inputs:
    azureSubscription: 'rideflow-azure-subscription'
    scriptType: 'bash'
    scriptLocation: 'inlineScript'
    inlineScript: |
      echo "Testing ARM connection..."
      az account show
      az group list --output table
```

---

### 2. Azure Container Registry (ACR) Connection

#### Purpose
Enables pushing Docker images from pipelines and pulling images for deployments.

#### Configuration Steps

1. **Navigate to Service Connections**
   - Go to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/adminservices
   - Click **New service connection**

2. **Select Connection Type**
   - Choose **Docker Registry**
   - Click **Next**

3. **Registry Type**
   - Select **Azure Container Registry**

4. **Authentication**
   - Choose **Service Principal**
   - Select your Azure subscription
   - Select your ACR from the dropdown

5. **Configure Connection**
   ```
   Service connection name: rideflow-acr-connection
   Description: Azure Container Registry connection for Docker image operations
   Security: ✓ Grant access permission to all pipelines (optional)
   ```

6. **Verify and Save**
   - Click **Verify**
   - Click **Save**

#### Alternative: Manual Configuration with Service Principal

If you need manual configuration:

1. Choose **Others** as registry type
2. Configure:
   ```
   Docker Registry: https://[your-acr-name].azurecr.io
   Docker ID: [Service Principal App ID]
   Docker Password: [Service Principal Secret]
   Service connection name: rideflow-acr-connection
   ```

#### Required Azure Roles

The service principal needs:
- **ACR**: AcrPush role (read, write, and delete images)
- Or use: AcrPull (read-only) + AcrPush (for CI/CD)

Assign roles using Azure CLI:

```bash
# Get ACR resource ID
ACR_ID=$(az acr show --name [your-acr-name] --query id --output tsv)

# Assign AcrPush role
az role assignment create \
  --assignee [service-principal-app-id] \
  --role AcrPush \
  --scope $ACR_ID
```

#### Testing the Connection

```yaml
# Build and push test
- task: Docker@2
  inputs:
    containerRegistry: 'rideflow-acr-connection'
    repository: 'test-image'
    command: 'buildAndPush'
    Dockerfile: '**/Dockerfile'
    tags: |
      $(Build.BuildId)
      latest
```

---

### 3. Azure Kubernetes Service (AKS) Connections

You need three separate connections for different environments.

#### 3A. AKS Development Connection

##### Purpose
Deploy applications to the development Kubernetes cluster.

##### Configuration Steps

1. **Navigate to Service Connections**
   - Go to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/adminservices
   - Click **New service connection**

2. **Select Connection Type**
   - Choose **Kubernetes**
   - Click **Next**

3. **Authentication Method**
   - Select **Azure Subscription**

4. **Configure AKS Connection**
   ```
   Azure subscription: [Select your subscription]
   Cluster: [Select your dev AKS cluster]
   Namespace: default (or dev, staging as needed)
   Service connection name: rideflow-aks-dev
   Description: Connection to RideFlow development Kubernetes cluster
   Security: ✓ Grant access permission to all pipelines (optional)
   ```

5. **Verify and Save**
   - Click **Verify**
   - Click **Save**

##### Required Azure Roles

The service principal needs:
- **AKS Cluster**: Azure Kubernetes Service Cluster User Role
- **Resource Group**: Reader role on the resource group containing AKS

```bash
# Get AKS resource ID
AKS_ID=$(az aks show --name [aks-dev-name] --resource-group [rg-name] --query id --output tsv)

# Assign cluster user role
az role assignment create \
  --assignee [service-principal-app-id] \
  --role "Azure Kubernetes Service Cluster User Role" \
  --scope $AKS_ID
```

##### Testing the Connection

```yaml
# Deploy to dev cluster
- task: KubernetesManifest@0
  inputs:
    action: 'deploy'
    kubernetesServiceConnection: 'rideflow-aks-dev'
    namespace: 'default'
    manifests: |
      $(Pipeline.Workspace)/manifests/deployment.yml
      $(Pipeline.Workspace)/manifests/service.yml
```

#### 3B. AKS Staging Connection

##### Configuration

Follow the same steps as AKS Development, but use:
```
Cluster: [Select your staging AKS cluster]
Namespace: staging
Service connection name: rideflow-aks-staging
Description: Connection to RideFlow staging Kubernetes cluster
```

##### Environment Protection

For staging, consider:
- Requiring approval before deployment
- Limiting pipeline access
- Using separate namespaces

#### 3C. AKS Production Connection

##### Configuration

Follow the same steps as AKS Development, but use:
```
Cluster: [Select your production AKS cluster]
Namespace: production
Service connection name: rideflow-aks-prod
Description: Connection to RideFlow production Kubernetes cluster
```

##### Production Security Best Practices

1. **DO NOT** grant access to all pipelines
2. Configure approval gates:
   - Navigate to the service connection settings
   - Enable **Approvals and checks**
   - Add required approvers
3. Use separate service principal with limited permissions
4. Enable audit logging
5. Implement change management process

##### Required Approvals Configuration

1. Go to service connection settings
2. Click on `rideflow-aks-prod`
3. Click **Approvals and checks**
4. Add:
   - Required approvers (minimum 2)
   - Business hours restriction
   - Invoke Azure function (for custom validation)
   - Required template (enforce specific pipeline structure)

---

### 4. GitHub Connection (Optional)

#### Purpose
Enable access to GitHub repositories for cross-repo access, external templates, or multi-repo builds.

#### When You Need This

- Accessing code from multiple GitHub repositories
- Using shared pipeline templates from another repo
- Triggering builds from external repos

#### Configuration Steps

##### Method 1: OAuth (Recommended)

1. **Navigate to Service Connections**
   - Go to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/adminservices
   - Click **New service connection**

2. **Select Connection Type**
   - Choose **GitHub**
   - Click **Next**

3. **Authentication**
   - Select **OAuth**
   - Click **Authorize**
   - Sign in to GitHub and authorize Azure Pipelines

4. **Configure Connection**
   ```
   Service connection name: rideflow-github
   Description: GitHub connection for RideFlow repositories
   Security: Configure based on needs
   ```

##### Method 2: Personal Access Token (PAT)

1. **Create GitHub PAT**
   - Go to GitHub: Settings > Developer settings > Personal access tokens
   - Click **Generate new token (classic)**
   - Scopes needed:
     - `repo` (Full control of private repositories)
     - `admin:repo_hook` (if you need webhooks)
   - Copy the token

2. **Configure in Azure DevOps**
   - Choose **Personal Access Token** as authentication method
   - Paste the PAT
   - Configure connection name: `rideflow-github`

##### Method 3: GitHub App (Enterprise)

For enterprise scenarios with fine-grained permissions:
- Create a GitHub App in your organization
- Install it on specific repositories
- Use the app for authentication

#### Testing the Connection

```yaml
# Access external repository
resources:
  repositories:
  - repository: templates
    type: github
    endpoint: rideflow-github
    name: your-org/pipeline-templates

trigger:
  - main

pool:
  vmImage: 'ubuntu-latest'

steps:
- checkout: templates
- script: ls -la
```

---

## Automated Setup Scripts

### Script 1: Create Service Principal (Azure CLI)

Location: `scripts/create-service-principal.sh`

This script:
- Creates a service principal in Azure AD
- Assigns appropriate roles for subscription, ACR, and AKS
- Outputs credentials needed for Azure DevOps

Usage:
```bash
cd scripts
chmod +x create-service-principal.sh
./create-service-principal.sh
```

### Script 2: Create Service Connections (PowerShell)

Location: `scripts/create-service-connections.ps1`

This script:
- Uses Azure DevOps REST API
- Creates all service connections programmatically
- Configures properties and permissions

Usage:
```powershell
cd scripts
.\create-service-connections.ps1 `
  -Organization "citadelcloudmanagement" `
  -Project "RideHailing" `
  -PAT "your-azure-devops-pat"
```

### Script 3: Verify Connections

Location: `scripts/verify-service-connections.sh`

This script tests all service connections to ensure they work correctly.

---

## Troubleshooting

### Common Issues

#### Issue 1: "Access Denied" Error

**Symptoms**: Pipeline fails with 403 or access denied errors

**Solutions**:
1. Verify service principal has correct roles in Azure
2. Check if connection is authorized for the pipeline:
   - Go to service connection settings
   - Check "Grant access permission to all pipelines" OR
   - Manually authorize the specific pipeline
3. Ensure service principal secret hasn't expired

#### Issue 2: "Service Connection Not Found"

**Symptoms**: Pipeline cannot find the service connection

**Solutions**:
1. Verify connection name matches exactly (case-sensitive)
2. Check connection is in the correct project
3. Verify pipeline has permission to use the connection

#### Issue 3: AKS Connection Fails

**Symptoms**: Cannot connect to Kubernetes cluster

**Solutions**:
1. Verify service principal has "Azure Kubernetes Service Cluster User Role"
2. Check AKS cluster is running and accessible
3. Verify namespace exists in the cluster
4. Test connection using Azure CLI:
   ```bash
   az aks get-credentials --name [cluster-name] --resource-group [rg-name]
   kubectl get nodes
   ```

#### Issue 4: ACR Push Failed

**Symptoms**: Cannot push images to Azure Container Registry

**Solutions**:
1. Verify service principal has AcrPush role
2. Check ACR allows access from Azure DevOps
3. Verify ACR name in connection settings
4. Test using Docker CLI:
   ```bash
   az acr login --name [acr-name]
   docker push [acr-name].azurecr.io/test:latest
   ```

#### Issue 5: Service Principal Secret Expired

**Symptoms**: Connection worked before but now fails with authentication errors

**Solutions**:
1. Create new client secret in Azure AD
2. Update service connection with new secret
3. Consider using certificate-based authentication for longer validity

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

# List service connections (requires Azure DevOps CLI)
az devops service-endpoint list \
  --organization https://dev.azure.com/citadelcloudmanagement \
  --project RideHailing
```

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

### 3. Access Controls

- Limit pipeline access to sensitive connections
- Require approvals for production deployments
- Enable audit logging for all connections

### 4. Monitoring and Alerts

- Monitor service principal usage
- Set up alerts for failed authentications
- Review access logs regularly

### 5. Production Isolation

- Use separate service principals for prod
- Implement approval gates
- Restrict deployment windows
- Enable additional verification checks

---

## Next Steps

After configuring service connections:

1. **Test Each Connection**
   - Run test pipelines for each service connection
   - Verify permissions work as expected

2. **Configure Pipeline Security**
   - Set up approval gates for production
   - Configure branch policies
   - Enable required reviewers

3. **Document Credentials**
   - Store service principal details securely
   - Document secret rotation schedule
   - Maintain inventory of all connections

4. **Set Up Monitoring**
   - Configure Azure Monitor for service principals
   - Set up alerts for authentication failures
   - Review access logs regularly

5. **Create Pipeline Templates**
   - Build reusable pipeline templates using these connections
   - Standardize deployment processes
   - Document pipeline usage

---

## Additional Resources

- [Azure DevOps Service Connections Documentation](https://docs.microsoft.com/azure/devops/pipelines/library/service-endpoints)
- [Azure Service Principal Documentation](https://docs.microsoft.com/azure/active-directory/develop/app-objects-and-service-principals)
- [AKS RBAC Documentation](https://docs.microsoft.com/azure/aks/concepts-identity)
- [ACR Authentication Documentation](https://docs.microsoft.com/azure/container-registry/container-registry-authentication)

---

## Support Contacts

For issues or questions:
- Azure DevOps: Contact project administrator
- Azure Resources: Contact Azure subscription owner
- Security: Contact security team for service principal issues

---

*Document Version: 1.0*
*Last Updated: 2025-12-02*
*Organization: citadelcloudmanagement*
*Project: RideHailing*
