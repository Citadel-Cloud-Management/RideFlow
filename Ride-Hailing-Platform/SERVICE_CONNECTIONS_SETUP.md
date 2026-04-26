# Azure DevOps Service Connections Setup Guide

This guide provides step-by-step instructions to update the placeholder service connections with real Azure credentials.

## Overview

The following service connections have been created in Azure DevOps with placeholder values:

1. **rideflow-azure-subscription** - Azure Resource Manager connection
2. **rideflow-acr-connection** - Azure Container Registry (Docker) connection
3. **rideflow-aks-dev** - AKS Development cluster connection
4. **rideflow-aks-staging** - AKS Staging cluster connection
5. **rideflow-aks-prod** - AKS Production cluster connection

## Prerequisites

Before updating the service connections, ensure you have:

- Azure Subscription with appropriate permissions
- Azure CLI installed (`az --version` to verify)
- Owner or Contributor role on the Azure subscription
- Access to Azure DevOps project settings

## Step 1: Create Azure Service Principal

A Service Principal is required for Azure DevOps to authenticate with Azure.

### Using Azure CLI:

```bash
# Login to Azure
az login

# Set your subscription
az account set --subscription "<your-subscription-id>"

# Create Service Principal with Contributor role
az ad sp create-for-rbac --name "rideflow-devops-sp" \
    --role Contributor \
    --scopes /subscriptions/<your-subscription-id>
```

### Expected Output:

```json
{
  "appId": "00000000-0000-0000-0000-000000000000",
  "displayName": "rideflow-devops-sp",
  "password": "your-secret-password",
  "tenant": "00000000-0000-0000-0000-000000000000"
}
```

**IMPORTANT:** Save these credentials securely! You'll need them for the next steps.

- **appId** = Service Principal ID (Client ID)
- **password** = Service Principal Key (Client Secret)
- **tenant** = Tenant ID

## Step 2: Get Your Azure Subscription Information

```bash
# Get subscription details
az account show

# Note down:
# - id (Subscription ID)
# - name (Subscription Name)
# - tenantId (Tenant ID)
```

## Step 3: Update Azure Resource Manager Service Connection

### Manual Update via Azure DevOps UI:

1. Navigate to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/adminservices

2. Click on **rideflow-azure-subscription**

3. Click **Edit** in the top right

4. Update the following fields:
   - **Subscription ID**: Your Azure subscription ID
   - **Subscription Name**: Your Azure subscription name
   - **Service Principal Client ID**: The `appId` from Step 1
   - **Service Principal Key**: The `password` from Step 1
   - **Tenant ID**: The `tenant` from Step 1

5. Click **Verify** to test the connection

6. Click **Save**

### Using PowerShell Script (Alternative):

```powershell
$connectionId = "<service-connection-id>"
$organization = "citadelcloudmanagement"
$project = "RideHailing"
$pat = "<your-pat>"

$body = @{
    authorization = @{
        parameters = @{
            tenantid = "<your-tenant-id>"
            serviceprincipalid = "<your-app-id>"
            serviceprincipalkey = "<your-service-principal-key>"
            authenticationType = "spnKey"
        }
        scheme = "ServicePrincipal"
    }
    data = @{
        subscriptionId = "<your-subscription-id>"
        subscriptionName = "<your-subscription-name>"
        environment = "AzureCloud"
        scopeLevel = "Subscription"
    }
} | ConvertTo-Json -Depth 10

$encodedPat = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes(":$pat"))
$headers = @{
    "Authorization" = "Basic $encodedPat"
    "Content-Type" = "application/json"
}

$url = "https://dev.azure.com/$organization/$project/_apis/serviceendpoint/endpoints/$connectionId`?api-version=7.1-preview.4"
Invoke-RestMethod -Uri $url -Method Put -Headers $headers -Body $body
```

## Step 4: Create and Configure Azure Container Registry

### Create ACR:

```bash
# Create resource group (if not exists)
az group create --name rideflow-rg --location eastus

# Create Azure Container Registry
az acr create \
    --resource-group rideflow-rg \
    --name rideflowacr \
    --sku Standard \
    --admin-enabled true
```

### Get ACR Credentials:

```bash
# Get ACR login server
az acr show --name rideflowacr --query loginServer --output tsv
# Output: rideflowacr.azurecr.io

# Get admin credentials
az acr credential show --name rideflowacr

# Note down:
# - username
# - password (or password2)
```

### Update Docker Registry Service Connection:

1. Navigate to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/adminservices

2. Click on **rideflow-acr-connection**

3. Click **Edit**

4. Update fields:
   - **Docker Registry**: `https://rideflowacr.azurecr.io`
   - **Docker ID**: Username from ACR credentials
   - **Password**: Password from ACR credentials
   - **Email**: Your email address

5. Click **Verify** and then **Save**

### Alternative: Use Service Principal for ACR:

```bash
# Grant Service Principal access to ACR
az role assignment create \
    --assignee <service-principal-app-id> \
    --scope /subscriptions/<subscription-id>/resourceGroups/rideflow-rg/providers/Microsoft.ContainerRegistry/registries/rideflowacr \
    --role AcrPush
```

Then use the Service Principal credentials instead of admin credentials.

## Step 5: Create AKS Clusters

### Create AKS Clusters for Each Environment:

```bash
# Development cluster
az aks create \
    --resource-group rideflow-rg \
    --name rideflow-aks-dev \
    --node-count 2 \
    --node-vm-size Standard_DS2_v2 \
    --enable-managed-identity \
    --generate-ssh-keys \
    --attach-acr rideflowacr

# Staging cluster
az aks create \
    --resource-group rideflow-rg \
    --name rideflow-aks-staging \
    --node-count 2 \
    --node-vm-size Standard_DS2_v2 \
    --enable-managed-identity \
    --generate-ssh-keys \
    --attach-acr rideflowacr

# Production cluster
az aks create \
    --resource-group rideflow-rg \
    --name rideflow-aks-prod \
    --node-count 3 \
    --node-vm-size Standard_DS3_v2 \
    --enable-managed-identity \
    --generate-ssh-keys \
    --attach-acr rideflowacr
```

### Get AKS Credentials:

```bash
# Development
az aks get-credentials --resource-group rideflow-rg --name rideflow-aks-dev

# Staging
az aks get-credentials --resource-group rideflow-rg --name rideflow-aks-staging

# Production
az aks get-credentials --resource-group rideflow-rg --name rideflow-aks-prod
```

## Step 6: Update Kubernetes Service Connections

For each AKS cluster (dev, staging, prod):

### Option 1: Using Azure Subscription (Recommended):

1. Navigate to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/adminservices

2. Click on the Kubernetes connection (e.g., **rideflow-aks-dev**)

3. Click **Edit**

4. Select **Azure Subscription** as authentication method

5. Update fields:
   - **Azure Subscription**: Select "rideflow-azure-subscription" (the ARM connection created earlier)
   - **Cluster**: Select the appropriate AKS cluster from dropdown
   - **Namespace**: Enter "default" or your preferred namespace

6. Click **Save**

### Option 2: Using Kubeconfig (Alternative):

1. Get the kubeconfig content:

```bash
# For development cluster
az aks get-credentials --resource-group rideflow-rg --name rideflow-aks-dev --file -
```

2. Copy the output

3. In Azure DevOps:
   - Click on the service connection
   - Select **Kubeconfig** as authentication method
   - Paste the kubeconfig content
   - Click **Save**

Repeat for staging and production clusters.

## Step 7: Grant Service Principal Access to AKS

```bash
# Get AKS cluster resource ID
AKS_ID=$(az aks show --resource-group rideflow-rg --name rideflow-aks-dev --query id -o tsv)

# Grant Service Principal "Azure Kubernetes Service Cluster User" role
az role assignment create \
    --assignee <service-principal-app-id> \
    --role "Azure Kubernetes Service Cluster User Role" \
    --scope $AKS_ID

# Repeat for staging and prod clusters
```

## Required Azure Permissions

To complete all the steps above, you need:

### Azure Subscription Level:
- **Owner** or **Contributor** role
- **User Access Administrator** role (for granting permissions to Service Principal)

### Azure Active Directory:
- Permission to create Service Principals
- **Application Developer** or **Cloud Application Administrator** role

### Azure DevOps:
- **Project Administrator** role
- Permission to create and manage service connections

## Verification

### Test Azure RM Connection:

```bash
# Using Azure DevOps UI
# 1. Go to service connection
# 2. Click "Verify"
# 3. Should show green checkmark
```

### Test ACR Connection:

```bash
# Test Docker login
az acr login --name rideflowacr

# Test pushing an image
docker pull hello-world
docker tag hello-world rideflowacr.azurecr.io/hello-world:test
docker push rideflowacr.azurecr.io/hello-world:test
```

### Test AKS Connection:

```bash
# Test kubectl access
kubectl get nodes --context rideflow-aks-dev
kubectl get nodes --context rideflow-aks-staging
kubectl get nodes --context rideflow-aks-prod
```

## Troubleshooting

### Service Principal Authentication Failed:

- Verify the Client ID, Client Secret, and Tenant ID are correct
- Ensure the Service Principal has proper permissions
- Check if the Service Principal is expired (default 1 year)

### ACR Push/Pull Errors:

- Verify admin user is enabled: `az acr update --name rideflowacr --admin-enabled true`
- Check ACR credentials are correct
- Ensure proper network rules allow access

### AKS Connection Fails:

- Verify the Service Principal has "Azure Kubernetes Service Cluster User Role"
- Check if AKS cluster is running: `az aks show --resource-group rideflow-rg --name rideflow-aks-dev`
- Ensure kubectl context is properly configured

### Permission Denied Errors:

- Verify you have sufficient permissions in Azure subscription
- Check Azure AD permissions for creating Service Principals
- Ensure Azure DevOps permissions are set correctly

## Security Best Practices

1. **Use Service Principals with minimum required permissions**
   - Grant specific roles instead of Owner
   - Use separate Service Principals for different environments

2. **Rotate credentials regularly**
   - Set expiration dates on Service Principal secrets
   - Rotate every 90 days

3. **Use Azure Key Vault for secrets**
   - Store Service Principal secrets in Key Vault
   - Reference from Azure DevOps variable groups

4. **Enable audit logging**
   - Monitor Service Principal usage
   - Review Azure DevOps pipeline logs

5. **Implement network security**
   - Use private endpoints for ACR
   - Configure AKS network policies
   - Restrict service connection access to specific pipelines

## Additional Resources

- [Azure DevOps Service Connections Documentation](https://learn.microsoft.com/azure/devops/pipelines/library/service-endpoints)
- [Azure Service Principal Documentation](https://learn.microsoft.com/azure/active-directory/develop/app-objects-and-service-principals)
- [Azure Container Registry Documentation](https://learn.microsoft.com/azure/container-registry/)
- [Azure Kubernetes Service Documentation](https://learn.microsoft.com/azure/aks/)

## Next Steps

After updating all service connections:

1. Test each connection in Azure DevOps
2. Update your pipeline YAML files to reference these connections
3. Run a test pipeline to verify everything works
4. Document the configuration in your team wiki
5. Set up monitoring and alerts for failed authentications

## Support

If you encounter issues:

1. Check Azure DevOps service connection logs
2. Review Azure Activity Log for Service Principal activities
3. Contact your Azure administrator
4. Refer to Azure DevOps support documentation
