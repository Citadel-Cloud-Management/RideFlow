# Azure DevOps Extensions Installation Guide

## Overview

This guide provides instructions for installing required marketplace extensions for Azure DevOps security scanning pipelines at https://dev.azure.com/citadelcloudmanagement.

## Required Extensions

The following extensions are required for the RideFlow security scanning pipelines:

### 1. Microsoft Security DevOps
- **Purpose**: Runs security analysis tools including CredScan
- **Publisher**: ms-securitydevops
- **Extension ID**: microsoft-security-devops-azdevops
- **Marketplace URL**: https://marketplace.visualstudio.com/items?itemName=ms-securitydevops.microsoft-security-devops-azdevops

### 2. Trivy
- **Purpose**: Container and dependency scanning
- **Publisher**: AquaSecurityOfficial
- **Extension ID**: trivy-official
- **Marketplace URL**: https://marketplace.visualstudio.com/items?itemName=AquaSecurityOfficial.trivy-official

### 3. OWASP Dependency Check
- **Purpose**: Identifies project dependencies and checks for known vulnerabilities
- **Publisher**: dependency-check
- **Extension ID**: dependencycheck
- **Marketplace URL**: https://marketplace.visualstudio.com/items?itemName=dependency-check.dependencycheck

### 4. SonarQube
- **Purpose**: Code quality and security analysis (self-hosted)
- **Publisher**: SonarSource
- **Extension ID**: sonarqube
- **Marketplace URL**: https://marketplace.visualstudio.com/items?itemName=SonarSource.sonarqube

### 5. SonarCloud
- **Purpose**: Cloud-based code quality and security analysis
- **Publisher**: SonarSource
- **Extension ID**: sonarcloud
- **Marketplace URL**: https://marketplace.visualstudio.com/items?itemName=SonarSource.sonarcloud

### 6. Snyk Security Scan
- **Purpose**: Find and fix vulnerabilities in dependencies and containers
- **Publisher**: Snyk
- **Extension ID**: snyk-security-scan
- **Marketplace URL**: https://marketplace.visualstudio.com/items?itemName=Snyk.snyk-security-scan

## Automated Installation

### Prerequisites

1. **Personal Access Token (PAT)** with the following permissions:
   - Marketplace (Read)
   - Marketplace (Install)
   - Expiration: Set appropriately for your organization

2. **Organization Permissions**:
   - You must be an organization administrator OR
   - Have "Manage Extensions" permission

### Creating a PAT Token

1. Navigate to https://dev.azure.com/citadelcloudmanagement
2. Click on your user icon (top right) → Personal access tokens
3. Click "+ New Token"
4. Configure the token:
   - Name: `Extension Management`
   - Organization: `citadelcloudmanagement`
   - Expiration: Choose appropriate duration
   - Scopes: Click "Show all scopes"
   - Check: **Marketplace (Read and Install)**
5. Click "Create"
6. **IMPORTANT**: Copy the token immediately (you won't be able to see it again)

### Running the Script

#### Basic Usage

```powershell
# Navigate to scripts directory
cd C:\Users\kogun\OneDrive\Documents\RideFlow\scripts

# Run the installation script
.\install-extensions.ps1 -PAT "your-pat-token-here"
```

#### Dry Run (Check Status Without Installing)

```powershell
.\install-extensions.ps1 -PAT "your-pat-token-here" -DryRun
```

#### Custom Organization

```powershell
.\install-extensions.ps1 -PAT "your-pat-token-here" -Organization "your-org-name"
```

### Script Features

- **Lists currently installed extensions**: Shows what's already installed
- **Identifies missing extensions**: Compares installed vs. required
- **Automatic installation**: Attempts to install missing extensions
- **Error handling**: Handles permission issues gracefully
- **Manual fallback**: Provides marketplace URLs if automatic installation fails
- **Color-coded output**: Easy to read status reports
- **Rate limiting**: Delays between installations to avoid API throttling

## Manual Installation

If automatic installation fails or you prefer manual installation:

### Step-by-Step Process

1. **Navigate to Marketplace**: Click on any extension URL from the list above
2. **Get Extension**: Click the "Get it free" button
3. **Select Organization**: Choose "citadelcloudmanagement"
4. **Install**: Click "Install" button
5. **Confirm**: Review and confirm the installation

### Bulk Manual Installation

Visit each marketplace URL in order:

1. [Microsoft Security DevOps](https://marketplace.visualstudio.com/items?itemName=ms-securitydevops.microsoft-security-devops-azdevops)
2. [Trivy](https://marketplace.visualstudio.com/items?itemName=AquaSecurityOfficial.trivy-official)
3. [OWASP Dependency Check](https://marketplace.visualstudio.com/items?itemName=dependency-check.dependencycheck)
4. [SonarQube](https://marketplace.visualstudio.com/items?itemName=SonarSource.sonarqube)
5. [SonarCloud](https://marketplace.visualstudio.com/items?itemName=SonarSource.sonarcloud)
6. [Snyk Security Scan](https://marketplace.visualstudio.com/items?itemName=Snyk.snyk-security-scan)

## Troubleshooting

### Common Issues

#### 1. Authentication Failed (401)

**Error**: `Authentication failed. Please check your PAT token.`

**Solutions**:
- Verify the PAT token is correct and not expired
- Ensure the PAT was created for the correct organization
- Regenerate the PAT if needed

#### 2. Permission Denied (403)

**Error**: `Permission denied. Your PAT needs 'Marketplace (Install)' permissions.`

**Solutions**:
- Create a new PAT with "Marketplace (Install)" scope
- Contact your organization administrator to grant extension management permissions
- Use manual installation instead

#### 3. Extension Already Installed (409)

**Error**: `Extension may already be installed or pending installation.`

**Solutions**:
- Check the extension status in Azure DevOps UI
- Wait a few minutes and re-run the script
- The extension may be installing in the background

#### 4. Cannot Fetch Installed Extensions

**Error**: `Failed to retrieve installed extensions.`

**Solutions**:
- Verify the organization name is correct
- Check that the PAT has "Marketplace (Read)" permission
- Confirm network connectivity to dev.azure.com

### Verification

After installation, verify extensions in Azure DevOps:

1. Navigate to https://dev.azure.com/citadelcloudmanagement/_settings/extensions
2. Check the "Installed" tab
3. Verify all required extensions appear with "Enabled" status

## Extension Configuration

After installation, some extensions may require additional configuration:

### Microsoft Security DevOps
- No additional configuration needed for basic CredScan
- Uses default analyzers automatically

### Trivy
- No service connection required
- Configure scan options in pipeline YAML

### OWASP Dependency Check
- No initial configuration needed
- Can customize CVE sources in pipeline

### SonarQube
- Requires SonarQube server connection
- Create service connection in Azure DevOps
- See: Project Settings → Service connections → New service connection → SonarQube

### SonarCloud
- Requires SonarCloud account
- Create service connection with SonarCloud token
- See: Project Settings → Service connections → New service connection → SonarCloud

### Snyk
- Requires Snyk account
- Create API token at https://app.snyk.io/account
- Add Snyk service connection with API token
- See: Project Settings → Service connections → New service connection → Snyk

## Security Best Practices

1. **PAT Token Security**:
   - Never commit PAT tokens to source control
   - Use environment variables or secure password managers
   - Set minimal required scopes
   - Set appropriate expiration dates
   - Revoke tokens after use if one-time operation

2. **Extension Management**:
   - Review extension permissions before installation
   - Only install extensions from verified publishers
   - Regularly audit installed extensions
   - Remove unused extensions

3. **Organization Security**:
   - Limit extension installation permissions to administrators
   - Review extension update policies
   - Monitor extension activity logs

## Support

### Getting Help

1. **Script Issues**: Check the troubleshooting section above
2. **Extension Issues**: Refer to individual extension documentation
3. **Permission Issues**: Contact your Azure DevOps organization administrator
4. **Azure DevOps Support**: https://developercommunity.visualstudio.com/

### Useful Links

- [Azure DevOps Extensions Overview](https://learn.microsoft.com/en-us/azure/devops/marketplace/overview)
- [Manage Extensions](https://learn.microsoft.com/en-us/azure/devops/marketplace/install-extension)
- [Personal Access Tokens](https://learn.microsoft.com/en-us/azure/devops/organizations/accounts/use-personal-access-tokens-to-authenticate)
- [Azure DevOps REST API](https://learn.microsoft.com/en-us/rest/api/azure/devops/)

## Quick Reference

### Script Location
```
C:\Users\kogun\OneDrive\Documents\RideFlow\scripts\install-extensions.ps1
```

### Quick Install Command
```powershell
.\install-extensions.ps1 -PAT "your-pat-token"
```

### Extension Count
- **Total Required**: 6 extensions
- **Primary Use**: Security scanning and code quality analysis

---

**Last Updated**: 2025-12-02
**Organization**: https://dev.azure.com/citadelcloudmanagement
**Project**: RideFlow
