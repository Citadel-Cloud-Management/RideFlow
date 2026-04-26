<#
.SYNOPSIS
    Install required Azure DevOps marketplace extensions for security scanning pipelines.

.DESCRIPTION
    This script installs required marketplace extensions for Azure DevOps organization.
    It uses the Azure DevOps REST API to list currently installed extensions and install missing ones.
    If permissions are insufficient, it provides manual installation URLs.

.PARAMETER PAT
    Personal Access Token with "Marketplace (Install)" permissions for the Azure DevOps organization.

.PARAMETER Organization
    Azure DevOps organization name (default: citadelcloudmanagement)

.PARAMETER DryRun
    If specified, only lists extensions without installing them.

.EXAMPLE
    .\install-extensions.ps1 -PAT "your-pat-token"

.EXAMPLE
    .\install-extensions.ps1 -PAT "your-pat-token" -DryRun

.NOTES
    Author: RideFlow DevOps Team
    Requires: Azure DevOps PAT with Marketplace (Install) permissions
#>

[CmdletBinding()]
param(
    [Parameter(Mandatory=$true, HelpMessage="Azure DevOps Personal Access Token")]
    [string]$PAT,

    [Parameter(Mandatory=$false)]
    [string]$Organization = "citadelcloudmanagement",

    [Parameter(Mandatory=$false)]
    [switch]$DryRun
)

# Set error action preference
$ErrorActionPreference = "Stop"

# Required extensions configuration
$requiredExtensions = @(
    @{
        Name = "Microsoft Security DevOps"
        PublisherId = "ms-securitydevops"
        ExtensionId = "microsoft-security-devops-azdevops"
        Description = "Runs security analysis tools including CredScan"
        MarketplaceUrl = "https://marketplace.visualstudio.com/items?itemName=ms-securitydevops.microsoft-security-devops-azdevops"
    },
    @{
        Name = "Trivy"
        PublisherId = "AquaSecurityOfficial"
        ExtensionId = "trivy-official"
        Description = "Container and dependency scanning"
        MarketplaceUrl = "https://marketplace.visualstudio.com/items?itemName=AquaSecurityOfficial.trivy-official"
    },
    @{
        Name = "OWASP Dependency Check"
        PublisherId = "dependency-check"
        ExtensionId = "dependencycheck"
        Description = "Identifies project dependencies and checks for known vulnerabilities"
        MarketplaceUrl = "https://marketplace.visualstudio.com/items?itemName=dependency-check.dependencycheck"
    },
    @{
        Name = "SonarQube"
        PublisherId = "SonarSource"
        ExtensionId = "sonarqube"
        Description = "Code quality and security analysis"
        MarketplaceUrl = "https://marketplace.visualstudio.com/items?itemName=SonarSource.sonarqube"
    },
    @{
        Name = "SonarCloud"
        PublisherId = "SonarSource"
        ExtensionId = "sonarcloud"
        Description = "Cloud-based code quality and security analysis"
        MarketplaceUrl = "https://marketplace.visualstudio.com/items?itemName=SonarSource.sonarcloud"
    },
    @{
        Name = "Snyk Security Scan"
        PublisherId = "Snyk"
        ExtensionId = "snyk-security-scan"
        Description = "Find and fix vulnerabilities in dependencies and containers"
        MarketplaceUrl = "https://marketplace.visualstudio.com/items?itemName=Snyk.snyk-security-scan"
    }
)

# Azure DevOps API configuration
$orgUrl = "https://dev.azure.com/$Organization"
$apiVersion = "7.1-preview.1"

# Create authentication header
$base64AuthInfo = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes(":$PAT"))
$headers = @{
    Authorization = "Basic $base64AuthInfo"
    "Content-Type" = "application/json"
}

#region Helper Functions

function Write-ColorOutput {
    param(
        [string]$Message,
        [string]$Color = "White"
    )
    Write-Host $Message -ForegroundColor $Color
}

function Get-InstalledExtensions {
    param(
        [hashtable]$Headers,
        [string]$OrgUrl
    )

    try {
        Write-ColorOutput "`nFetching installed extensions..." "Cyan"
        $uri = "$OrgUrl/_apis/extensionmanagement/installedextensions?api-version=$apiVersion"

        $response = Invoke-RestMethod -Uri $uri -Headers $Headers -Method Get

        if ($response.value) {
            Write-ColorOutput "Found $($response.value.Count) installed extensions.`n" "Green"
            return $response.value
        }
        else {
            Write-ColorOutput "No installed extensions found.`n" "Yellow"
            return @()
        }
    }
    catch {
        Write-ColorOutput "Error fetching installed extensions: $($_.Exception.Message)" "Red"
        Write-ColorOutput "Status Code: $($_.Exception.Response.StatusCode.value__)" "Red"
        return $null
    }
}

function Install-Extension {
    param(
        [hashtable]$Headers,
        [string]$OrgUrl,
        [string]$PublisherId,
        [string]$ExtensionId,
        [string]$ExtensionName
    )

    try {
        Write-ColorOutput "Installing $ExtensionName..." "Cyan"

        $uri = "$OrgUrl/_apis/extensionmanagement/installedextensionsbyname/$PublisherId/$ExtensionId?api-version=$apiVersion"

        $body = @{
            publisherId = $PublisherId
            extensionId = $ExtensionId
        } | ConvertTo-Json

        $response = Invoke-RestMethod -Uri $uri -Headers $Headers -Method Post -Body $body

        if ($response.installState.state -eq "installed" -or $response.installState.state -eq "enabled") {
            Write-ColorOutput "Successfully installed $ExtensionName" "Green"
            return $true
        }
        else {
            Write-ColorOutput "Extension state: $($response.installState.state)" "Yellow"
            return $false
        }
    }
    catch {
        $statusCode = $_.Exception.Response.StatusCode.value__
        $errorMessage = $_.Exception.Message

        if ($statusCode -eq 401) {
            Write-ColorOutput "Authentication failed. Please check your PAT token." "Red"
        }
        elseif ($statusCode -eq 403) {
            Write-ColorOutput "Permission denied. Your PAT needs 'Marketplace (Install)' permissions." "Red"
        }
        elseif ($statusCode -eq 409) {
            Write-ColorOutput "Extension may already be installed or pending installation." "Yellow"
        }
        else {
            Write-ColorOutput "Error installing extension: $errorMessage" "Red"
            Write-ColorOutput "Status Code: $statusCode" "Red"
        }

        return $false
    }
}

function Show-ExtensionStatus {
    param(
        [array]$InstalledExtensions,
        [array]$RequiredExtensions
    )

    Write-ColorOutput "`n========================================" "Cyan"
    Write-ColorOutput "EXTENSION STATUS REPORT" "Cyan"
    Write-ColorOutput "========================================`n" "Cyan"

    $installedCount = 0
    $missingCount = 0

    foreach ($required in $RequiredExtensions) {
        $isInstalled = $InstalledExtensions | Where-Object {
            $_.publisherId -eq $required.PublisherId -and $_.extensionId -eq $required.ExtensionId
        }

        if ($isInstalled) {
            Write-ColorOutput "[INSTALLED] $($required.Name)" "Green"
            Write-ColorOutput "            Publisher: $($required.PublisherId)" "Gray"
            Write-ColorOutput "            Extension: $($required.ExtensionId)" "Gray"
            $installedCount++
        }
        else {
            Write-ColorOutput "[MISSING] $($required.Name)" "Yellow"
            Write-ColorOutput "          Publisher: $($required.PublisherId)" "Gray"
            Write-ColorOutput "          Extension: $($required.ExtensionId)" "Gray"
            Write-ColorOutput "          Description: $($required.Description)" "Gray"
            $missingCount++
        }
        Write-Host ""
    }

    Write-ColorOutput "========================================" "Cyan"
    Write-ColorOutput "Summary: $installedCount installed, $missingCount missing" "Cyan"
    Write-ColorOutput "========================================`n" "Cyan"

    return $missingCount
}

function Show-ManualInstallationUrls {
    param(
        [array]$RequiredExtensions
    )

    Write-ColorOutput "`n========================================" "Cyan"
    Write-ColorOutput "MANUAL INSTALLATION URLS" "Cyan"
    Write-ColorOutput "========================================`n" "Cyan"

    Write-ColorOutput "If automatic installation fails, you can install extensions manually:" "Yellow"
    Write-ColorOutput "1. Click on the URL below" "Yellow"
    Write-ColorOutput "2. Click 'Get it free' button" "Yellow"
    Write-ColorOutput "3. Select your organization: $Organization" "Yellow"
    Write-ColorOutput "4. Click 'Install'`n" "Yellow"

    foreach ($ext in $RequiredExtensions) {
        Write-ColorOutput "$($ext.Name):" "White"
        Write-ColorOutput "  $($ext.MarketplaceUrl)" "Cyan"
        Write-ColorOutput "  Description: $($ext.Description)`n" "Gray"
    }

    Write-ColorOutput "========================================`n" "Cyan"
}

#endregion

#region Main Script

try {
    Write-ColorOutput "========================================" "Cyan"
    Write-ColorOutput "Azure DevOps Extension Installer" "Cyan"
    Write-ColorOutput "========================================" "Cyan"
    Write-ColorOutput "Organization: https://dev.azure.com/$Organization" "White"
    Write-ColorOutput "Target: Security Scanning Extensions" "White"
    Write-ColorOutput "========================================`n" "Cyan"

    # Get currently installed extensions
    $installedExtensions = Get-InstalledExtensions -Headers $headers -OrgUrl $orgUrl

    if ($null -eq $installedExtensions) {
        Write-ColorOutput "`nFailed to retrieve installed extensions. This could be due to:" "Red"
        Write-ColorOutput "1. Invalid PAT token" "Yellow"
        Write-ColorOutput "2. Insufficient permissions (need 'Marketplace (Read)' at minimum)" "Yellow"
        Write-ColorOutput "3. Organization name is incorrect`n" "Yellow"

        Show-ManualInstallationUrls -RequiredExtensions $requiredExtensions
        exit 1
    }

    # Show current status
    $missingCount = Show-ExtensionStatus -InstalledExtensions $installedExtensions -RequiredExtensions $requiredExtensions

    if ($missingCount -eq 0) {
        Write-ColorOutput "All required extensions are already installed!" "Green"
        exit 0
    }

    # Check if dry run
    if ($DryRun) {
        Write-ColorOutput "DRY RUN MODE: No extensions will be installed." "Yellow"
        Show-ManualInstallationUrls -RequiredExtensions $requiredExtensions
        exit 0
    }

    # Install missing extensions
    Write-ColorOutput "`nAttempting to install missing extensions...`n" "Cyan"

    $successCount = 0
    $failureCount = 0

    foreach ($required in $requiredExtensions) {
        $isInstalled = $installedExtensions | Where-Object {
            $_.publisherId -eq $required.PublisherId -and $_.extensionId -eq $required.ExtensionId
        }

        if (-not $isInstalled) {
            $result = Install-Extension -Headers $headers -OrgUrl $orgUrl `
                                       -PublisherId $required.PublisherId `
                                       -ExtensionId $required.ExtensionId `
                                       -ExtensionName $required.Name

            if ($result) {
                $successCount++
            }
            else {
                $failureCount++
            }

            # Add delay between installations to avoid rate limiting
            Start-Sleep -Seconds 2
        }
    }

    # Final summary
    Write-ColorOutput "`n========================================" "Cyan"
    Write-ColorOutput "INSTALLATION SUMMARY" "Cyan"
    Write-ColorOutput "========================================" "Cyan"
    Write-ColorOutput "Successfully installed: $successCount" "Green"
    Write-ColorOutput "Failed: $failureCount" "$(if($failureCount -gt 0){'Red'}else{'Green'})"
    Write-ColorOutput "========================================`n" "Cyan"

    if ($failureCount -gt 0) {
        Write-ColorOutput "Some extensions failed to install automatically." "Yellow"
        Write-ColorOutput "This is often due to permission requirements.`n" "Yellow"
        Show-ManualInstallationUrls -RequiredExtensions $requiredExtensions

        Write-ColorOutput "`nTROUBLESHOOTING:" "Yellow"
        Write-ColorOutput "1. Ensure your PAT has 'Marketplace (Install)' permissions" "White"
        Write-ColorOutput "2. You must be an organization administrator or have extension management permissions" "White"
        Write-ColorOutput "3. Try manual installation using the URLs above" "White"
        Write-ColorOutput "4. Contact your Azure DevOps organization administrator`n" "White"
    }
    else {
        Write-ColorOutput "All missing extensions have been installed successfully!" "Green"
    }

    # Refresh and show final status
    Write-ColorOutput "Refreshing extension list...`n" "Cyan"
    Start-Sleep -Seconds 3
    $finalExtensions = Get-InstalledExtensions -Headers $headers -OrgUrl $orgUrl

    if ($null -ne $finalExtensions) {
        Show-ExtensionStatus -InstalledExtensions $finalExtensions -RequiredExtensions $requiredExtensions | Out-Null
    }
}
catch {
    Write-ColorOutput "`nUnexpected error occurred:" "Red"
    Write-ColorOutput $_.Exception.Message "Red"
    Write-ColorOutput "`nStack Trace:" "Red"
    Write-ColorOutput $_.ScriptStackTrace "Gray"
    exit 1
}

#endregion

Write-ColorOutput "Script execution completed.`n" "Cyan"
