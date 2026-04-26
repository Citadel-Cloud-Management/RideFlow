# Azure DevOps Service Connections - Complete Package

**Organization**: citadelcloudmanagement  
**Project**: RideHailing  
**Created**: 2025-12-02

## Quick Navigation

### Get Started Quickly
- **New to Service Connections?** → Start with [SERVICE_CONNECTIONS_QUICK_START.md](./SERVICE_CONNECTIONS_QUICK_START.md)
- **Want Full Details?** → Read [AZURE_DEVOPS_SERVICE_CONNECTIONS_GUIDE.md](./AZURE_DEVOPS_SERVICE_CONNECTIONS_GUIDE.md)
- **Ready to Implement?** → Use [SERVICE_CONNECTIONS_IMPLEMENTATION_CHECKLIST.md](./SERVICE_CONNECTIONS_IMPLEMENTATION_CHECKLIST.md)
- **Need Overview?** → See [SERVICE_CONNECTIONS_SETUP_SUMMARY.md](./SERVICE_CONNECTIONS_SETUP_SUMMARY.md)

### Scripts
All automation scripts are in: `C:/Users/kogun/OneDrive/Documents/RideFlow/scripts/`

## What This Package Includes

### Documentation (4 files)
1. **AZURE_DEVOPS_SERVICE_CONNECTIONS_GUIDE.md** (19 KB)
   - Complete reference guide
   - All connection types covered
   - Step-by-step instructions

2. **SERVICE_CONNECTIONS_QUICK_START.md** (6.3 KB)
   - Fast-track setup
   - 3-step process
   - Quick fixes

3. **SERVICE_CONNECTIONS_SETUP_SUMMARY.md** (13 KB)
   - Project overview
   - Scripts reference
   - Maintenance guide

4. **SERVICE_CONNECTIONS_IMPLEMENTATION_CHECKLIST.md** (13 KB)
   - Phase-by-phase tracking
   - Verification steps
   - Sign-off section

### Scripts (4 files)
1. **create-service-principal.sh** (16 KB)
   - Creates Azure service principal
   - Assigns required roles
   - Outputs credentials

2. **create-service-connections.ps1** (20 KB)
   - Creates 5 service connections
   - Uses Azure DevOps REST API
   - Validates configuration

3. **verify-service-connections.sh** (14 KB)
   - Tests all connections
   - Generates report
   - Validates access

4. **rotate-service-principal-secret.sh** (15 KB)
   - Rotates secrets safely
   - Zero-downtime rotation
   - Update instructions

### Scripts Documentation
- **scripts/SERVICE_CONNECTIONS_README.md** (9.2 KB)
  - Detailed script usage
  - Troubleshooting
  - Best practices

## Service Connections Created

| Name | Type | Purpose |
|------|------|---------|
| `rideflow-azure-subscription` | Azure RM | Deploy Azure resources |
| `rideflow-acr-connection` | Docker Registry | Container images |
| `rideflow-aks-dev` | Kubernetes | Dev deployments |
| `rideflow-aks-staging` | Kubernetes | Staging deployments |
| `rideflow-aks-prod` | Kubernetes | Production deployments |

## Quick Setup (3 Commands)

```bash
# 1. Create Service Principal
cd C:/Users/kogun/OneDrive/Documents/RideFlow/scripts
chmod +x create-service-principal.sh
./create-service-principal.sh

# 2. Create Service Connections
pwsh -Command ".\create-service-connections.ps1 -PAT 'your-pat'"

# 3. Verify Connections
chmod +x verify-service-connections.sh
./verify-service-connections.sh
```

**Time Required**: ~20 minutes

## Prerequisites Checklist

- [ ] Azure CLI installed
- [ ] PowerShell 7.0+ installed
- [ ] Azure subscription access (Owner role)
- [ ] Azure DevOps access (Project Admin)
- [ ] ACR and AKS resources exist

## What Each Script Does

### create-service-principal.sh
- Creates Azure AD service principal
- Assigns Contributor role (subscription)
- Assigns AcrPush role (ACR)
- Assigns Cluster User role (AKS)
- Saves credentials to file

### create-service-connections.ps1
- Connects to Azure DevOps
- Reads service principal credentials
- Creates 5 service connections
- Configures connection properties
- Validates each connection

### verify-service-connections.sh
- Lists all connections
- Tests ARM subscription access
- Tests ACR registry access
- Tests AKS cluster access
- Generates verification report

### rotate-service-principal-secret.sh
- Finds existing service principal
- Creates new secret
- Tests new credentials
- Provides update instructions
- Optional old secret removal

## Documentation Guide

### For First-Time Users
1. Read: `SERVICE_CONNECTIONS_QUICK_START.md`
2. Follow: `SERVICE_CONNECTIONS_IMPLEMENTATION_CHECKLIST.md`
3. Reference: `AZURE_DEVOPS_SERVICE_CONNECTIONS_GUIDE.md` (as needed)

### For Experienced Users
1. Read: `SERVICE_CONNECTIONS_QUICK_START.md`
2. Run: Scripts directly
3. Reference: `scripts/SERVICE_CONNECTIONS_README.md`

### For Project Managers
1. Read: `SERVICE_CONNECTIONS_SETUP_SUMMARY.md`
2. Track: `SERVICE_CONNECTIONS_IMPLEMENTATION_CHECKLIST.md`
3. Reference: All documentation

## Pipeline Usage Examples

### Use Azure RM Connection
```yaml
- task: AzureCLI@2
  inputs:
    azureSubscription: 'rideflow-azure-subscription'
    scriptType: 'bash'
    scriptLocation: 'inlineScript'
    inlineScript: 'az group list'
```

### Use ACR Connection
```yaml
- task: Docker@2
  inputs:
    containerRegistry: 'rideflow-acr-connection'
    repository: 'my-app'
    command: 'buildAndPush'
```

### Use AKS Connection
```yaml
- task: KubernetesManifest@0
  inputs:
    action: 'deploy'
    kubernetesServiceConnection: 'rideflow-aks-dev'
    namespace: 'default'
    manifests: 'k8s/*.yml'
```

## Important URLs

- **Service Connections**: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/adminservices
- **Azure Portal**: https://portal.azure.com
- **Azure AD**: https://portal.azure.com/#blade/Microsoft_AAD_IAM/ActiveDirectoryMenuBlade

## Security Reminders

1. **Delete credential files** after use
2. **Never commit secrets** to Git
3. **Rotate secrets** every 90-180 days
4. **Protect production** with approval gates
5. **Review permissions** monthly

## Getting Help

### Documentation
- Main guide: `AZURE_DEVOPS_SERVICE_CONNECTIONS_GUIDE.md`
- Scripts help: `scripts/SERVICE_CONNECTIONS_README.md`

### Troubleshooting
- Check: Troubleshooting sections in documentation
- Review: Error messages in script output
- Verify: Prerequisites are met

### Support Contacts
- Azure Administrator: [Contact info]
- Azure DevOps Administrator: [Contact info]
- DevOps Team: [Contact info]

## Success Criteria

✓ All 5 service connections created  
✓ All connections show "Ready" status  
✓ Test pipeline runs successfully  
✓ Production security configured  
✓ Credentials secured and files deleted  
✓ Team trained on usage

## Next Steps After Setup

1. Create CI/CD pipelines
2. Test deployments to each environment
3. Configure additional security
4. Set up monitoring
5. Document team processes

## File Inventory

### Root Directory
- AZURE_DEVOPS_SERVICE_CONNECTIONS_GUIDE.md
- SERVICE_CONNECTIONS_QUICK_START.md
- SERVICE_CONNECTIONS_SETUP_SUMMARY.md
- SERVICE_CONNECTIONS_IMPLEMENTATION_CHECKLIST.md
- README_SERVICE_CONNECTIONS.md (this file)

### Scripts Directory
- create-service-principal.sh
- create-service-connections.ps1
- verify-service-connections.sh
- rotate-service-principal-secret.sh
- SERVICE_CONNECTIONS_README.md

**Total**: 10 files (~120 KB)

---

**Status**: Ready for Implementation  
**Version**: 1.0  
**Last Updated**: 2025-12-02  
**Organization**: citadelcloudmanagement  
**Project**: RideHailing
