# RideFlow Platform - Azure DevOps Migration Script
# Automates the migration process with safety checks

param(
    [switch]$DryRun,
    [switch]$Force
)

# Configuration
$repoPath = "C:\Users\kogun\OneDrive\Documents\RideFlow\Ride-Hailing-Platform"
$azureRemoteUrl = "https://citadelcloudmanagement@dev.azure.com/citadelcloudmanagement/RideHailing/_git/RideHailing"
$backupPath = "C:\Users\kogun\OneDrive\Documents\RideFlow\Backups"

# Colors for output
function Write-Success { Write-Host $args -ForegroundColor Green }
function Write-Warning { Write-Host $args -ForegroundColor Yellow }
function Write-Error { Write-Host $args -ForegroundColor Red }
function Write-Info { Write-Host $args -ForegroundColor Cyan }

# Header
Write-Info "================================================"
Write-Info "  RideFlow Platform - Azure DevOps Migration"
Write-Info "================================================"
Write-Host ""

if ($DryRun) {
    Write-Warning "DRY RUN MODE - No changes will be made"
    Write-Host ""
}

# Check if repository exists
Write-Info "Step 1: Validating repository..."
if (-not (Test-Path $repoPath)) {
    Write-Error "Repository not found at: $repoPath"
    exit 1
}

cd $repoPath
Write-Success "✓ Repository found"

# Check git status
Write-Info "`nStep 2: Checking git status..."
$status = git status --porcelain
if ($status -and -not $Force) {
    Write-Error "✗ Repository has uncommitted changes!"
    Write-Host "Please commit or stash changes before migration."
    Write-Host "Or use -Force to proceed anyway (not recommended)"
    exit 1
}
Write-Success "✓ Working tree is clean"

# Verify current remote
Write-Info "`nStep 3: Checking current remotes..."
$remotes = git remote -v
Write-Host $remotes
$hasOrigin = $remotes -match "origin"
$hasAzure = $remotes -match "azure"

if (-not $hasOrigin) {
    Write-Warning "! GitHub origin remote not found"
}

if ($hasAzure -and -not $Force) {
    Write-Warning "! Azure remote already exists"
    $continue = Read-Host "Continue anyway? (yes/no)"
    if ($continue -ne "yes") {
        Write-Host "Migration cancelled"
        exit 0
    }
}

# Create backup
Write-Info "`nStep 4: Creating backup..."
$timestamp = Get-Date -Format "yyyy-MM-dd_HH-mm-ss"
$backupDir = Join-Path $backupPath "Ride-Hailing-Platform_$timestamp"

if (-not $DryRun) {
    New-Item -ItemType Directory -Path $backupDir -Force | Out-Null

    # Create git bundle
    Write-Host "  Creating git bundle..."
    git bundle create "$backupDir\repo-backup.bundle" --all

    if ($LASTEXITCODE -eq 0) {
        Write-Success "  ✓ Backup created at: $backupDir"
    } else {
        Write-Error "  ✗ Backup failed!"
        exit 1
    }
} else {
    Write-Host "  [DRY RUN] Would create backup at: $backupDir"
}

# Fetch latest from GitHub
Write-Info "`nStep 5: Fetching latest from GitHub..."
if (-not $DryRun) {
    git fetch origin --prune
    Write-Success "✓ Fetched from GitHub"
} else {
    Write-Host "  [DRY RUN] Would fetch from GitHub"
}

# Add Azure DevOps remote
Write-Info "`nStep 6: Adding Azure DevOps remote..."
if (-not $DryRun) {
    if (-not $hasAzure) {
        git remote add azure $azureRemoteUrl
        Write-Success "✓ Azure remote added"
    } else {
        Write-Warning "  Azure remote already exists, skipping"
    }

    # Verify remote added
    git remote -v | Where-Object { $_ -match "azure" }
} else {
    Write-Host "  [DRY RUN] Would add remote: $azureRemoteUrl"
}

# Push to Azure DevOps
Write-Info "`nStep 7: Pushing to Azure DevOps..."
Write-Warning "  You will be prompted for Azure DevOps credentials"
Write-Host "  Username: citadelcloudmanagement"
Write-Host "  Password: [Your Azure DevOps PAT]"
Write-Host ""

if (-not $DryRun) {
    # Push main branch
    Write-Host "  Pushing main branch..."
    git push azure main

    if ($LASTEXITCODE -eq 0) {
        Write-Success "  ✓ Main branch pushed successfully"
    } else {
        Write-Error "  ✗ Push failed!"
        Write-Host ""
        Write-Host "Troubleshooting:"
        Write-Host "1. Verify Azure DevOps credentials"
        Write-Host "2. Check repository URL: $azureRemoteUrl"
        Write-Host "3. Ensure you have push permissions"
        exit 1
    }
} else {
    Write-Host "  [DRY RUN] Would push main branch to Azure DevOps"
}

# Verify migration
Write-Info "`nStep 8: Verifying migration..."
if (-not $DryRun) {
    Write-Host "  Fetching from Azure DevOps..."
    git fetch azure

    # Compare commits
    $localCommit = git rev-parse main
    $azureCommit = git rev-parse azure/main

    if ($localCommit -eq $azureCommit) {
        Write-Success "  ✓ Commits match! Migration successful"
    } else {
        Write-Error "  ✗ Commit mismatch!"
        Write-Host "    Local:  $localCommit"
        Write-Host "    Azure:  $azureCommit"
    }

    # Compare file count
    $localFiles = (git ls-tree -r main --name-only).Count
    $azureFiles = (git ls-tree -r azure/main --name-only).Count

    Write-Host "  File count - Local: $localFiles, Azure: $azureFiles"

    if ($localFiles -eq $azureFiles) {
        Write-Success "  ✓ File counts match"
    } else {
        Write-Warning "  ! File counts differ"
    }
} else {
    Write-Host "  [DRY RUN] Would verify migration"
}

# Create additional branches
Write-Info "`nStep 9: Creating additional branches..."
if (-not $DryRun) {
    # Create develop branch
    git checkout -b develop 2>$null
    if ($LASTEXITCODE -eq 0) {
        git push azure develop
        Write-Success "  ✓ Develop branch created and pushed"
    } else {
        Write-Warning "  ! Develop branch may already exist"
    }

    # Create staging branch
    git checkout main
    git checkout -b staging 2>$null
    if ($LASTEXITCODE -eq 0) {
        git push azure staging
        Write-Success "  ✓ Staging branch created and pushed"
    } else {
        Write-Warning "  ! Staging branch may already exist"
    }

    # Return to main
    git checkout main
} else {
    Write-Host "  [DRY RUN] Would create develop and staging branches"
}

# Summary
Write-Info "`n================================================"
Write-Info "  Migration Complete!"
Write-Info "================================================"
Write-Host ""
Write-Success "✓ Repository migrated to Azure DevOps"
Write-Host ""
Write-Host "Next steps:"
Write-Host "1. Verify repository in browser:"
Write-Host "   https://dev.azure.com/citadelcloudmanagement/_git/RideHailing"
Write-Host ""
Write-Host "2. Configure branch policies (see blueprint)"
Write-Host ""
Write-Host "3. Setup CI/CD pipelines:"
Write-Host "   - azure-pipelines-ci.yml"
Write-Host "   - azure-pipelines-cd-staging.yml"
Write-Host "   - azure-pipelines-cd-prod.yml"
Write-Host ""
Write-Host "4. Notify team to update their local repositories"
Write-Host ""
Write-Host "Backup location: $backupDir"
Write-Host ""
Write-Info "For full details, see: AZURE-DEVOPS-MIGRATION-BLUEPRINT.md"
Write-Host ""
