# RideFlow Azure DevOps Service Connections Scripts

This directory contains scripts for setting up and managing Azure DevOps service connections for the RideFlow project.

## Organization Information

- **Organization**: citadelcloudmanagement
- **Project**: RideHailing
- **Project Settings**: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/

## Scripts Overview

### 1. create-service-principal.sh

**Purpose**: Creates an Azure service principal with appropriate roles for Azure DevOps.

**What it does**:
- Creates a service principal in Azure Active Directory
- Assigns Contributor role at subscription level
- Assigns AcrPush role for Azure Container Registry
- Assigns Azure Kubernetes Service Cluster User Role for AKS clusters
- Outputs credentials needed for Azure DevOps configuration

**Prerequisites**:
- Azure CLI installed
- Logged in to Azure (`az login`)
- Owner or User Access Administrator role in Azure subscription
- Application Administrator role in Azure AD

**Usage**:
```bash
cd scripts
chmod +x create-service-principal.sh
./create-service-principal.sh
```

**Interactive Prompts**:
The script will ask for:
- Azure subscription confirmation
- ACR name
- AKS cluster names and resource groups (dev, staging, production)
- Resource group for general access (optional)

**Output**:
- Displays service principal credentials
- Saves credentials to `service-principal-credentials.txt`
- Shows role assignments

**Important**:
- Save the credentials securely
- Delete the credentials file after configuring Azure DevOps
- The client secret cannot be retrieved later

---

### 2. create-service-connections.ps1

**Purpose**: Programmatically creates service connections in Azure DevOps using REST API.

**What it does**:
- Creates Azure Resource Manager connection
- Creates Azure Container Registry connection
- Creates AKS connections (dev, staging, production)
- Configures connection properties and descriptions

**Prerequisites**:
- PowerShell 7.0 or higher
- Azure DevOps Personal Access Token (PAT)
- Service principal credentials from `create-service-principal.sh`

**PAT Required Permissions**:
- Service Connections: Read, query & manage

**Usage**:
```powershell
cd scripts
.\create-service-connections.ps1 `
  -Organization "citadelcloudmanagement" `
  -Project "RideHailing" `
  -PAT "your-azure-devops-pat"
```

**Optional Parameters**:
- `-CredentialsFile`: Path to credentials file (default: `service-principal-credentials.txt`)

**Features**:
- Checks for existing connections
- Offers to delete and recreate if connection exists
- Validates connection to Azure DevOps before proceeding
- Lists all connections after creation

**Creating a PAT**:
1. Go to Azure DevOps: https://dev.azure.com/citadelcloudmanagement
2. Click on User Settings (profile icon) > Personal access tokens
3. Click "New Token"
4. Configure:
   - Name: "Service Connections Management"
   - Organization: citadelcloudmanagement
   - Scopes: Custom defined
   - Service Connections: Read, query & manage
5. Click "Create" and copy the token

---

### 3. verify-service-connections.sh

**Purpose**: Tests all service connections to ensure they work correctly.

**What it does**:
- Lists all service connections in Azure DevOps
- Verifies each connection exists
- Tests ARM connection with subscription access
- Tests ACR connection with registry access
- Tests AKS connections with cluster access
- Generates a verification report

**Prerequisites**:
- Azure CLI with Azure DevOps extension
- Logged in to Azure
- Configured service connections in Azure DevOps

**Usage**:
```bash
cd scripts
chmod +x verify-service-connections.sh
./verify-service-connections.sh
```

**Output**:
- Console output showing test results
- `service-connections-verification-report.txt` with detailed status

**Tests Performed**:
- Connection existence
- Connection readiness status
- Resource accessibility
- Cluster connectivity
- Namespace verification

---

## Service Connection Naming Conventions

All scripts use these standardized names:

| Connection Name | Type | Purpose |
|----------------|------|---------|
| `rideflow-azure-subscription` | Azure Resource Manager | General Azure deployments |
| `rideflow-acr-connection` | Docker Registry (ACR) | Container image operations |
| `rideflow-aks-dev` | Kubernetes | Development cluster |
| `rideflow-aks-staging` | Kubernetes | Staging cluster |
| `rideflow-aks-prod` | Kubernetes | Production cluster |

## Workflow

### Complete Setup Process

1. **Create Service Principal**
   ```bash
   ./create-service-principal.sh
   ```
   - Follow interactive prompts
   - Save the output credentials

2. **Create Service Connections**
   ```powershell
   .\create-service-connections.ps1 -PAT "your-pat-here"
   ```
   - Ensure `service-principal-credentials.txt` exists
   - Or provide credentials interactively

3. **Verify Connections**
   ```bash
   ./verify-service-connections.sh
   ```
   - Review verification report
   - Test in actual pipelines

4. **Clean Up**
   - Delete `service-principal-credentials.txt`
   - Store credentials securely in password manager
   - Document service principal name and App ID

### Manual Setup Alternative

If you prefer manual setup, follow the comprehensive guide:
`../AZURE_DEVOPS_SERVICE_CONNECTIONS_GUIDE.md`

## Troubleshooting

### Common Issues

#### Script Permission Denied (Bash)
```bash
chmod +x create-service-principal.sh
chmod +x verify-service-connections.sh
```

#### Azure CLI Not Found
```bash
# Install Azure CLI
# Windows: https://aka.ms/installazurecliwindows
# macOS: brew install azure-cli
# Linux: curl -sL https://aka.ms/InstallAzureCLIDeb | sudo bash
```

#### Azure DevOps Extension Missing
```bash
az extension add --name azure-devops
```

#### PowerShell Version Too Old
```powershell
# Check version
$PSVersionTable.PSVersion

# Install PowerShell 7+
# https://github.com/PowerShell/PowerShell
```

#### Service Principal Creation Fails

**Problem**: Insufficient permissions

**Solution**: Ensure you have:
- Owner or User Access Administrator role in Azure subscription
- Application Administrator role in Azure AD
- Contact your Azure administrator if needed

#### Connection Creation Fails (401 Unauthorized)

**Problem**: Invalid or expired PAT

**Solution**:
- Verify PAT is correct
- Check PAT hasn't expired
- Ensure PAT has "Service Connections (Read, query & manage)" permission
- Create a new PAT if needed

#### Connection Creation Fails (403 Forbidden)

**Problem**: Insufficient Azure DevOps permissions

**Solution**:
- Ensure you're a Project Administrator or Build Administrator
- Request elevated permissions from project owner

#### AKS Connection Cannot Access Cluster

**Problem**: Missing Kubernetes RBAC permissions

**Solution**:
```bash
# Verify role assignment
az role assignment list --assignee <service-principal-app-id>

# Add required role if missing
az role assignment create \
  --assignee <service-principal-app-id> \
  --role "Azure Kubernetes Service Cluster User Role" \
  --scope <aks-resource-id>
```

## Script Outputs

### Files Generated

- `service-principal-credentials.txt` - Service principal credentials (from create-service-principal.sh)
- `service-connections-verification-report.txt` - Verification results (from verify-service-connections.sh)

**Security Note**: Delete `service-principal-credentials.txt` after use. Never commit these files to source control.

## Environment-Specific Considerations

### Development
- Grants access to all pipelines (optional)
- Less restrictive permissions
- Good for testing and iteration

### Staging
- Consider requiring approvals
- Mirror production setup
- Use for final testing before production

### Production
- **DO NOT** grant access to all pipelines
- Require manual approvals
- Configure approval gates:
  - Minimum 2 approvers
  - Business hours restriction
  - Change management process
- Use separate service principal with limited scope
- Enable audit logging

## Security Best Practices

1. **Least Privilege**: Grant minimum required permissions
2. **Secret Rotation**: Rotate service principal secrets every 90-180 days
3. **Access Control**: Limit who can use production connections
4. **Monitoring**: Set up alerts for authentication failures
5. **Audit Logs**: Regularly review service principal usage
6. **Secure Storage**: Store credentials in Azure Key Vault or password manager
7. **No Commits**: Never commit credentials to source control

## Additional Resources

- [Main Documentation](../AZURE_DEVOPS_SERVICE_CONNECTIONS_GUIDE.md)
- [Azure DevOps Service Connections](https://docs.microsoft.com/azure/devops/pipelines/library/service-endpoints)
- [Azure Service Principals](https://docs.microsoft.com/azure/active-directory/develop/app-objects-and-service-principals)
- [AKS RBAC](https://docs.microsoft.com/azure/aks/concepts-identity)
- [ACR Authentication](https://docs.microsoft.com/azure/container-registry/container-registry-authentication)

## Support

For issues or questions:
- Check the main documentation: `../AZURE_DEVOPS_SERVICE_CONNECTIONS_GUIDE.md`
- Review Azure DevOps service connection settings
- Contact project administrator for access issues
- Contact Azure subscription owner for permission issues

---

*Last Updated: 2025-12-02*
*Organization: citadelcloudmanagement*
*Project: RideHailing*
