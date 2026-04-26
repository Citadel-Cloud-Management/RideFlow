# Azure DevOps Service Connections - Implementation Checklist

**Organization**: citadelcloudmanagement
**Project**: RideHailing
**Date**: 2025-12-02

Use this checklist to track your progress through the service connections setup process.

## Pre-Implementation

### Prerequisites Verification

- [ ] Azure CLI installed (version 2.50.0+)
  ```bash
  az --version
  ```

- [ ] PowerShell 7.0+ installed
  ```powershell
  $PSVersionTable.PSVersion
  ```

- [ ] jq installed (for JSON processing)
  ```bash
  jq --version
  ```

- [ ] Azure DevOps CLI extension installed
  ```bash
  az extension list | grep azure-devops
  # If not installed: az extension add --name azure-devops
  ```

### Azure Permissions

- [ ] Azure subscription access confirmed
- [ ] Role verified: Owner or User Access Administrator
- [ ] Azure AD role verified: Application Administrator or Global Administrator
- [ ] Access to Azure Container Registry confirmed
- [ ] Access to AKS clusters confirmed (dev, staging, production)

### Azure DevOps Permissions

- [ ] Project access confirmed
- [ ] Role verified: Project Administrator or Build Administrator
- [ ] Can access project settings: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/

### Azure Resources Inventory

- [ ] Azure Subscription ID: ________________
- [ ] Azure Subscription Name: ________________
- [ ] Tenant ID: ________________
- [ ] ACR Name: ________________
- [ ] AKS Dev Cluster: ________________
- [ ] AKS Dev Resource Group: ________________
- [ ] AKS Staging Cluster: ________________
- [ ] AKS Staging Resource Group: ________________
- [ ] AKS Production Cluster: ________________
- [ ] AKS Production Resource Group: ________________

## Phase 1: Service Principal Creation (10-15 minutes)

### Step 1.1: Prepare Environment

- [ ] Opened terminal/command prompt
- [ ] Navigated to scripts directory
  ```bash
  cd C:/Users/kogun/OneDrive/Documents/RideFlow/scripts
  ```

- [ ] Logged in to Azure
  ```bash
  az login
  ```

- [ ] Verified correct subscription is selected
  ```bash
  az account show
  ```

### Step 1.2: Run Service Principal Creation Script

- [ ] Made script executable
  ```bash
  chmod +x create-service-principal.sh
  ```

- [ ] Ran the script
  ```bash
  ./create-service-principal.sh
  ```

- [ ] Provided Azure subscription information
- [ ] Provided ACR name
- [ ] Provided AKS cluster information (dev, staging, production)
- [ ] Confirmed configuration summary
- [ ] Script completed successfully

### Step 1.3: Save Credentials

- [ ] Verified `service-principal-credentials.txt` was created
- [ ] Copied credentials to secure location (password manager)
- [ ] Documented the following:
  - Service Principal Name: ________________
  - Application (Client) ID: ________________
  - Directory (Tenant) ID: ________________
  - Client Secret: ________________ (stored securely)
  - Secret Expiration Date: ________________

### Step 1.4: Verify Service Principal

- [ ] Service principal visible in Azure Portal
  - Navigate to: Azure Active Directory > App registrations
  - Search for: rideflow-devops-sp

- [ ] Role assignments verified in Azure Portal
  - Navigate to: Subscription > Access control (IAM)
  - Verify Contributor role assigned

- [ ] ACR role verified
  - Navigate to: ACR > Access control (IAM)
  - Verify AcrPush role assigned

- [ ] AKS roles verified
  - Navigate to: AKS cluster > Access control (IAM)
  - Verify Cluster User role assigned

## Phase 2: Azure DevOps Personal Access Token (5 minutes)

### Step 2.1: Create PAT

- [ ] Navigated to Azure DevOps
  - URL: https://dev.azure.com/citadelcloudmanagement

- [ ] Accessed Personal Access Tokens
  - Click profile icon > Personal access tokens

- [ ] Created new token
  - Name: "Service Connections Management"
  - Organization: citadelcloudmanagement
  - Expiration: 90 days (or as per policy)
  - Scopes: Custom defined
    - Service Connections: Read, query & manage

- [ ] Copied and saved PAT securely
  - PAT: ________________ (stored in password manager)

## Phase 3: Create Service Connections (5-10 minutes)

### Step 3.1: Prepare PowerShell Script

- [ ] Opened PowerShell 7
  ```powershell
  pwsh
  ```

- [ ] Navigated to scripts directory
  ```powershell
  cd C:/Users/kogun/OneDrive/Documents/RideFlow/scripts
  ```

- [ ] Verified credentials file exists
  ```powershell
  Test-Path ./service-principal-credentials.txt
  ```

### Step 3.2: Run Service Connections Script

- [ ] Executed the script
  ```powershell
  .\create-service-connections.ps1 -PAT "your-pat-here"
  ```

- [ ] Script connected to Azure DevOps successfully
- [ ] Script loaded service principal credentials
- [ ] Confirmed creation of 5 service connections
- [ ] Script completed successfully

### Step 3.3: Verify Service Connections Created

- [ ] Azure Resource Manager connection created: `rideflow-azure-subscription`
- [ ] ACR connection created: `rideflow-acr-connection`
- [ ] AKS Dev connection created: `rideflow-aks-dev`
- [ ] AKS Staging connection created: `rideflow-aks-staging`
- [ ] AKS Production connection created: `rideflow-aks-prod`

### Step 3.4: Visual Verification in Azure DevOps

- [ ] Opened Azure DevOps service connections page
  - URL: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/adminservices

- [ ] Verified each connection appears in the list
- [ ] Checked "Ready" status for each connection

## Phase 4: Verify and Test Connections (5-10 minutes)

### Step 4.1: Run Verification Script

- [ ] Returned to bash/terminal
  ```bash
  cd C:/Users/kogun/OneDrive/Documents/RideFlow/scripts
  ```

- [ ] Made script executable
  ```bash
  chmod +x verify-service-connections.sh
  ```

- [ ] Ran verification script
  ```bash
  ./verify-service-connections.sh
  ```

- [ ] Script completed successfully
- [ ] Reviewed verification report
- [ ] All connections show as "FOUND"
- [ ] All connections show as "Ready: true"

### Step 4.2: Manual Verification in Azure DevOps

For each connection, verify manually:

#### rideflow-azure-subscription
- [ ] Opened connection in Azure DevOps
- [ ] Clicked "Verify" button
- [ ] Verification succeeded
- [ ] Subscription details displayed correctly

#### rideflow-acr-connection
- [ ] Opened connection in Azure DevOps
- [ ] Clicked "Verify" button
- [ ] Verification succeeded
- [ ] ACR URL correct

#### rideflow-aks-dev
- [ ] Opened connection in Azure DevOps
- [ ] Clicked "Verify" button
- [ ] Verification succeeded
- [ ] Cluster name correct

#### rideflow-aks-staging
- [ ] Opened connection in Azure DevOps
- [ ] Clicked "Verify" button
- [ ] Verification succeeded
- [ ] Cluster name correct

#### rideflow-aks-prod
- [ ] Opened connection in Azure DevOps
- [ ] Clicked "Verify" button
- [ ] Verification succeeded
- [ ] Cluster name correct

### Step 4.3: Test with Pipeline (Optional but Recommended)

- [ ] Created test pipeline or used existing pipeline
- [ ] Added tasks using service connections:
  - [ ] Azure CLI task with `rideflow-azure-subscription`
  - [ ] Docker task with `rideflow-acr-connection`
  - [ ] Kubernetes task with AKS connection
- [ ] Ran pipeline
- [ ] Pipeline succeeded
- [ ] No authentication errors

## Phase 5: Security Configuration (10-15 minutes)

### Step 5.1: Configure Production Connection Security

- [ ] Opened `rideflow-aks-prod` connection settings
- [ ] Removed global pipeline access
  - Unchecked "Grant access permission to all pipelines"
- [ ] Saved changes

### Step 5.2: Add Approval Gates

- [ ] Clicked "Approvals and checks" on production connection
- [ ] Added "Approvals" check
  - Minimum approvers: 2
  - Required approvers added: ________________, ________________
  - Timeout: 30 days
- [ ] Added "Business hours" check (optional)
  - Time zone: ________________
  - Allowed hours: ________________
- [ ] Saved all checks

### Step 5.3: Configure Staging Security (Optional)

- [ ] Opened `rideflow-aks-staging` connection settings
- [ ] Considered adding approval gate
- [ ] Configured as needed for your workflow

### Step 5.4: Document Security Configuration

- [ ] Documented approvers for production
- [ ] Documented approval process
- [ ] Created runbook for emergency deployments
- [ ] Communicated process to team

## Phase 6: Cleanup and Documentation (5 minutes)

### Step 6.1: Secure Credentials

- [ ] Verified all credentials saved to password manager:
  - [ ] Service Principal App ID
  - [ ] Service Principal Tenant ID
  - [ ] Service Principal Secret
  - [ ] Azure DevOps PAT
  - [ ] Secret expiration date

- [ ] Deleted credential files:
  ```bash
  rm service-principal-credentials.txt
  ```

- [ ] Verified files deleted:
  ```bash
  ls *.txt
  ```

### Step 6.2: Team Documentation

- [ ] Documented service connection names in team wiki
- [ ] Created pipeline examples using connections
- [ ] Documented approval process for production
- [ ] Added runbook for troubleshooting connection issues

### Step 6.3: Set Calendar Reminders

- [ ] Monthly: Review service principal permissions
- [ ] 60 days before expiration: Rotate service principal secret
- [ ] 60 days before expiration: Rotate Azure DevOps PAT
- [ ] Quarterly: Audit service connection usage

## Post-Implementation

### Immediate Tasks (This Week)

- [ ] Create CI/CD pipelines using the connections
- [ ] Test complete deployment workflow
- [ ] Train team on using service connections
- [ ] Document any issues encountered
- [ ] Update team runbooks

### Short-term Tasks (This Month)

- [ ] Monitor pipeline runs for authentication issues
- [ ] Review service principal usage in Azure AD logs
- [ ] Optimize permissions if needed (reduce to minimum required)
- [ ] Create additional test pipelines
- [ ] Document best practices for team

### Ongoing Maintenance

- [ ] Monthly permission review
- [ ] Quarterly secret rotation
- [ ] Regular audit log review
- [ ] Keep documentation updated
- [ ] Train new team members

## Troubleshooting

### If Service Principal Creation Fails

- [ ] Verified Azure AD permissions
- [ ] Checked subscription permissions
- [ ] Contacted Azure administrator
- [ ] Reviewed error messages in script output
- [ ] Checked Azure CLI version

### If Connection Creation Fails

- [ ] Verified PAT is valid and not expired
- [ ] Checked PAT has correct permissions
- [ ] Verified Azure DevOps project access
- [ ] Reviewed PowerShell error messages
- [ ] Tried manual connection creation

### If Connection Verification Fails

- [ ] Waited for Azure AD propagation (up to 30 minutes)
- [ ] Checked Azure resources exist and are accessible
- [ ] Verified role assignments in Azure Portal
- [ ] Tested service principal login with Azure CLI
- [ ] Contacted Azure administrator

## Sign-off

### Implementation Team

- [ ] Implementer: ________________ Date: ________________
- [ ] Reviewer: ________________ Date: ________________
- [ ] Approver: ________________ Date: ________________

### Verification Checklist

- [ ] All 5 service connections created
- [ ] All connections verified in Azure DevOps
- [ ] Production security configured
- [ ] Test pipeline ran successfully
- [ ] Credentials secured and files deleted
- [ ] Team documentation updated
- [ ] Calendar reminders set
- [ ] Team trained

### Notes and Issues

Document any issues encountered during implementation:

```
Issue 1:
Description:
Resolution:
Date:

Issue 2:
Description:
Resolution:
Date:
```

---

## Reference Information

### Created Files

**Documentation** (C:/Users/kogun/OneDrive/Documents/RideFlow/)
- AZURE_DEVOPS_SERVICE_CONNECTIONS_GUIDE.md (19 KB)
- SERVICE_CONNECTIONS_QUICK_START.md (6.3 KB)
- SERVICE_CONNECTIONS_SETUP_SUMMARY.md (13 KB)
- SERVICE_CONNECTIONS_IMPLEMENTATION_CHECKLIST.md (this file)

**Scripts** (C:/Users/kogun/OneDrive/Documents/RideFlow/scripts/)
- create-service-principal.sh (16 KB)
- create-service-connections.ps1 (20 KB)
- verify-service-connections.sh (14 KB)
- rotate-service-principal-secret.sh (15 KB)
- SERVICE_CONNECTIONS_README.md (9.2 KB)

### Important URLs

- Service Connections: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/adminservices
- Azure Portal: https://portal.azure.com
- Azure AD: https://portal.azure.com/#blade/Microsoft_AAD_IAM/ActiveDirectoryMenuBlade
- PAT Management: https://dev.azure.com/citadelcloudmanagement/_usersSettings/tokens

### Support Contacts

- Azure Administrator: ________________
- Azure DevOps Administrator: ________________
- Security Team: ________________
- DevOps Team Lead: ________________

---

**Status**: Ready for Implementation
**Version**: 1.0
**Last Updated**: 2025-12-02
**Organization**: citadelcloudmanagement
**Project**: RideHailing
