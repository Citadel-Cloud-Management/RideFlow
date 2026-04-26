# Azure DevOps Extensions - Quick Reference

## Organization
**Target**: https://dev.azure.com/citadelcloudmanagement

## Installation Script
```powershell
# Location
C:\Users\kogun\OneDrive\Documents\RideFlow\scripts\install-extensions.ps1

# Usage
.\install-extensions.ps1 -PAT "your-pat-token"

# Dry run (check status only)
.\install-extensions.ps1 -PAT "your-pat-token" -DryRun
```

## Manual Installation URLs

### 1. Microsoft Security DevOps (CredScan)
**URL**: https://marketplace.visualstudio.com/items?itemName=ms-securitydevops.microsoft-security-devops-azdevops
- Publisher: `ms-securitydevops`
- Extension ID: `microsoft-security-devops-azdevops`

### 2. Trivy (Container Scanning)
**URL**: https://marketplace.visualstudio.com/items?itemName=AquaSecurityOfficial.trivy-official
- Publisher: `AquaSecurityOfficial`
- Extension ID: `trivy-official`

### 3. OWASP Dependency Check
**URL**: https://marketplace.visualstudio.com/items?itemName=dependency-check.dependencycheck
- Publisher: `dependency-check`
- Extension ID: `dependencycheck`

### 4. SonarQube
**URL**: https://marketplace.visualstudio.com/items?itemName=SonarSource.sonarqube
- Publisher: `SonarSource`
- Extension ID: `sonarqube`

### 5. SonarCloud
**URL**: https://marketplace.visualstudio.com/items?itemName=SonarSource.sonarcloud
- Publisher: `SonarSource`
- Extension ID: `sonarcloud`

### 6. Snyk Security Scan
**URL**: https://marketplace.visualstudio.com/items?itemName=Snyk.snyk-security-scan
- Publisher: `Snyk`
- Extension ID: `snyk-security-scan`

## Manual Installation Steps

1. Click on the marketplace URL
2. Click "Get it free" button
3. Select organization: **citadelcloudmanagement**
4. Click "Install"
5. Confirm installation

## PAT Token Requirements

### Required Permissions
- Marketplace (Read)
- Marketplace (Install)

### Creating PAT
1. Go to: https://dev.azure.com/citadelcloudmanagement/_usersSettings/tokens
2. Click "+ New Token"
3. Name: "Extension Management"
4. Scopes: Select "Marketplace (Read and Install)"
5. Create and copy token

## Verification

Check installed extensions at:
https://dev.azure.com/citadelcloudmanagement/_settings/extensions

## Extension Status Check

Use Azure DevOps UI to verify:
1. Navigate to Organization Settings
2. Click "Extensions"
3. Check "Installed" tab
4. Verify all 6 extensions are present and enabled

---

**Quick Install**: Copy and run all 6 marketplace URLs in browser while logged into Azure DevOps
