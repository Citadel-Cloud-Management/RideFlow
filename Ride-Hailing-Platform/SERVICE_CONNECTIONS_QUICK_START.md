# Azure DevOps Service Connections - Quick Start Guide

**Organization**: citadelcloudmanagement
**Project**: RideHailing

## 30-Second Overview

Service connections allow Azure DevOps pipelines to securely access Azure resources. This guide helps you set up:

1. Azure Resource Manager connection
2. Azure Container Registry connection
3. Azure Kubernetes Service connections (dev, staging, production)

## Prerequisites Checklist

- [ ] Azure CLI installed
- [ ] PowerShell 7.0+ installed
- [ ] Azure subscription access (Owner/Contributor role)
- [ ] Azure DevOps project access (Project Admin)
- [ ] Service principals to be created or existing credentials

## Quick Setup (3 Steps)

### Step 1: Create Service Principal (5-10 minutes)

```bash
cd C:/Users/kogun/OneDrive/Documents/RideFlow/scripts
chmod +x create-service-principal.sh
./create-service-principal.sh
```

**What you'll need**:
- Azure subscription ID (or use current)
- ACR name (e.g., rideflowacr)
- AKS cluster names and resource groups for dev/staging/prod

**Output**: Credentials saved to `service-principal-credentials.txt`

### Step 2: Create Service Connections (5 minutes)

```powershell
cd C:/Users/kogun/OneDrive/Documents/RideFlow/scripts
.\create-service-connections.ps1 -PAT "your-azure-devops-pat"
```

**What you'll need**:
- Azure DevOps Personal Access Token with "Service Connections (Read, query & manage)" permission
- `service-principal-credentials.txt` from Step 1

**Output**: 5 service connections created in Azure DevOps

### Step 3: Verify Connections (2 minutes)

```bash
cd C:/Users/kogun/OneDrive/Documents/RideFlow/scripts
chmod +x verify-service-connections.sh
./verify-service-connections.sh
```

**Output**: Verification report showing connection status

## Service Connections Created

| Name | Type | Use In Pipeline As |
|------|------|-------------------|
| `rideflow-azure-subscription` | Azure RM | `azureSubscription: 'rideflow-azure-subscription'` |
| `rideflow-acr-connection` | Docker Registry | `containerRegistry: 'rideflow-acr-connection'` |
| `rideflow-aks-dev` | Kubernetes | `kubernetesServiceConnection: 'rideflow-aks-dev'` |
| `rideflow-aks-staging` | Kubernetes | `kubernetesServiceConnection: 'rideflow-aks-staging'` |
| `rideflow-aks-prod` | Kubernetes | `kubernetesServiceConnection: 'rideflow-aks-prod'` |

## Pipeline Examples

### Deploy to Azure

```yaml
- task: AzureCLI@2
  inputs:
    azureSubscription: 'rideflow-azure-subscription'
    scriptType: 'bash'
    scriptLocation: 'inlineScript'
    inlineScript: |
      az group list
```

### Build and Push Docker Image

```yaml
- task: Docker@2
  inputs:
    containerRegistry: 'rideflow-acr-connection'
    repository: 'rideflow-api'
    command: 'buildAndPush'
    Dockerfile: '**/Dockerfile'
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
      $(Pipeline.Workspace)/manifests/deployment.yml
      $(Pipeline.Workspace)/manifests/service.yml
```

## Getting a Personal Access Token (PAT)

1. Go to: https://dev.azure.com/citadelcloudmanagement
2. Click profile icon (top right) > Personal access tokens
3. Click "New Token"
4. Configure:
   - **Name**: Service Connections Management
   - **Organization**: citadelcloudmanagement
   - **Scopes**: Custom defined
     - Check: Service Connections (Read, query & manage)
5. Click "Create" and copy the token immediately

## Manual Setup Alternative

If you prefer to create connections manually:

1. Go to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/adminservices
2. Click "New service connection"
3. Follow the wizard for each connection type
4. See full guide: `AZURE_DEVOPS_SERVICE_CONNECTIONS_GUIDE.md`

## Common Issues & Quick Fixes

### "Permission denied" on scripts
```bash
chmod +x create-service-principal.sh
chmod +x verify-service-connections.sh
```

### "Azure CLI not found"
- Windows: Download from https://aka.ms/installazurecliwindows
- Mac: `brew install azure-cli`
- Linux: `curl -sL https://aka.ms/InstallAzureCLIDeb | sudo bash`

### "Azure DevOps extension not found"
```bash
az extension add --name azure-devops
```

### "Service principal creation failed"
- Ensure you have Owner or User Access Administrator role
- Verify you have Application Administrator in Azure AD
- Run `az login` to authenticate

### "Connection creation failed (401)"
- Verify PAT is correct and not expired
- Ensure PAT has "Service Connections (Read, query & manage)" permission
- Create a new PAT if needed

### "Cannot access AKS cluster"
```bash
# Verify role assignment
az role assignment list --assignee <service-principal-app-id>

# Add required role
az role assignment create \
  --assignee <service-principal-app-id> \
  --role "Azure Kubernetes Service Cluster User Role" \
  --scope <aks-resource-id>
```

## Security Reminders

1. **Delete credentials file**: After creating connections, delete `service-principal-credentials.txt`
2. **Never commit secrets**: Don't add credentials to Git
3. **Production protection**: Don't grant production connections to all pipelines
4. **Enable approvals**: Set up approval gates for production deployments
5. **Rotate secrets**: Change service principal secrets every 90-180 days

## Next Steps

After setup:

1. [ ] Test connections in a pipeline
2. [ ] Configure production approval gates
3. [ ] Set up branch policies
4. [ ] Create CI/CD pipelines
5. [ ] Document service principal details securely

## View Connections

**Azure DevOps Portal**:
https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/adminservices

**Using Azure CLI**:
```bash
az devops service-endpoint list \
  --organization https://dev.azure.com/citadelcloudmanagement \
  --project RideHailing
```

## Complete Documentation

For detailed information, see:
- **Full Guide**: `AZURE_DEVOPS_SERVICE_CONNECTIONS_GUIDE.md`
- **Scripts README**: `scripts/SERVICE_CONNECTIONS_README.md`

## Support

- Documentation: Check the guides mentioned above
- Azure DevOps: https://dev.azure.com/citadelcloudmanagement/RideHailing
- Issues: Create work item in Azure Boards

---

**Last Updated**: 2025-12-02
**Organization**: citadelcloudmanagement
**Project**: RideHailing
