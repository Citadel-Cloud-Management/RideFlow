# ===========================================
# RideFlow GitHub Environment Setup Script (PowerShell)
# ===========================================
# This script creates GitHub environments with protection rules
# and configures the required secrets.
#
# Prerequisites:
# - GitHub CLI installed and authenticated (gh auth login)
# - Repository write access
# ===========================================

param(
    [string]$GitHubOrg = "oks-citadel",
    [string]$GitHubRepo = "Ride-Hailing-Platform"
)

$ErrorActionPreference = "Stop"
$Repo = "$GitHubOrg/$GitHubRepo"

Write-Host "===========================================" -ForegroundColor Green
Write-Host "RideFlow GitHub Environment Setup"
Write-Host "===========================================" -ForegroundColor Green

# ===========================================
# Verify Prerequisites
# ===========================================
Write-Host "`nChecking prerequisites..." -ForegroundColor Yellow

try {
    $null = gh auth status 2>&1
} catch {
    Write-Host "Error: Not authenticated with GitHub CLI" -ForegroundColor Red
    Write-Host "Run: gh auth login"
    exit 1
}

Write-Host "Prerequisites verified" -ForegroundColor Green

# ===========================================
# Create Environments
# ===========================================
Write-Host "`nCreating GitHub environments..." -ForegroundColor Yellow

function New-GitHubEnvironment {
    param(
        [string]$Name,
        [int]$WaitTimer = 0
    )

    Write-Host "Creating environment: $Name"

    try {
        gh api `
            --method PUT `
            -H "Accept: application/vnd.github+json" `
            "/repos/$Repo/environments/$Name" `
            -f wait_timer="$WaitTimer" 2>&1 | Out-Null
        Write-Host "  Created: $Name" -ForegroundColor Green
    } catch {
        Write-Host "  Environment may already exist" -ForegroundColor Yellow
    }
}

# Dev environment - no restrictions
New-GitHubEnvironment -Name "dev" -WaitTimer 0

# Staging environment - 5 minute wait timer
New-GitHubEnvironment -Name "staging" -WaitTimer 300

# Production environment - 10 minute wait timer
New-GitHubEnvironment -Name "production" -WaitTimer 600

Write-Host "Environments created" -ForegroundColor Green

# ===========================================
# Check Secrets Configuration
# ===========================================
Write-Host "`nChecking repository secrets..." -ForegroundColor Yellow

function Test-GitHubSecret {
    param([string]$Name)

    $secrets = gh secret list --repo $Repo 2>&1
    if ($secrets -match $Name) {
        Write-Host "  $Name`: configured" -ForegroundColor Green
        return $true
    } else {
        Write-Host "  $Name`: missing" -ForegroundColor Red
        return $false
    }
}

Write-Host "Repository secrets:"
$missingSec = 0
if (-not (Test-GitHubSecret "AZURE_CLIENT_ID")) { $missingSec++ }
if (-not (Test-GitHubSecret "AZURE_TENANT_ID")) { $missingSec++ }
if (-not (Test-GitHubSecret "AZURE_SUBSCRIPTION_ID")) { $missingSec++ }

if ($missingSec -gt 0) {
    Write-Host "`nSome secrets are missing. Add them using:" -ForegroundColor Yellow
    Write-Host "  gh secret set AZURE_CLIENT_ID --repo $Repo"
    Write-Host "  gh secret set AZURE_TENANT_ID --repo $Repo"
    Write-Host "  gh secret set AZURE_SUBSCRIPTION_ID --repo $Repo"
}

# ===========================================
# Display Environment URLs
# ===========================================
Write-Host "`nEnvironment Configuration URLs:" -ForegroundColor Yellow
Write-Host "  Dev:        https://github.com/$Repo/settings/environments/dev"
Write-Host "  Staging:    https://github.com/$Repo/settings/environments/staging"
Write-Host "  Production: https://github.com/$Repo/settings/environments/production"

# ===========================================
# Summary
# ===========================================
Write-Host "`n===========================================" -ForegroundColor Green
Write-Host "Setup Complete!"
Write-Host "===========================================" -ForegroundColor Green

Write-Host "`nNext Steps:" -ForegroundColor Yellow
Write-Host "1. Configure protection rules for staging and production:"
Write-Host "   - Add required reviewers"
Write-Host "   - Enable 'Require approval for deployment'"
Write-Host ""
Write-Host "2. (Optional) Add environment-specific secrets:"
Write-Host "   - Database credentials"
Write-Host "   - API keys"
Write-Host "   - Other sensitive configuration"
Write-Host ""
Write-Host "3. Run the CD pipeline to deploy:"
Write-Host "   gh workflow run cd.yml --field environment=dev"
Write-Host ""
Write-Host "4. Monitor deployments:"
Write-Host "   https://github.com/$Repo/actions"
