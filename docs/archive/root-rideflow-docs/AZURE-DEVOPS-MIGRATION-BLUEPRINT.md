# Azure DevOps Migration Blueprint
## GitHub to Azure DevOps Complete Migration Guide

**Project**: RideFlow - Ride-Hailing Platform
**Source**: https://github.com/oks-citadel/Ride-Hailing-Platform
**Target**: Azure DevOps - Citadel Cloud Management
**Date**: December 2025
**Version**: 1.0

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Pre-Migration Checklist](#2-pre-migration-checklist)
3. [Azure DevOps Setup](#3-azure-devops-setup)
4. [Git Migration Commands](#4-git-migration-commands)
5. [Branch Strategy](#5-branch-strategy)
6. [Duplicate Prevention](#6-duplicate-prevention)
7. [Secrets Migration](#7-secrets-migration)
8. [CI/CD Pipeline Setup](#8-cicd-pipeline-setup)
9. [Post-Migration Validation](#9-post-migration-validation)
10. [Rollback Plan](#10-rollback-plan)
11. [Team Communication](#11-team-communication)

---

## 1. Executive Summary

### Migration Overview

| Aspect | Details |
|--------|---------|
| **Source Repository** | https://github.com/oks-citadel/Ride-Hailing-Platform |
| **Local Path** | `C:\Users\kogun\OneDrive\Documents\RideFlow\Ride-Hailing-Platform` |
| **Target Organization** | Citadel Cloud Management |
| **Azure DevOps Project** | RideHailing |
| **Repository Size** | 303 KB (8 documentation files) |
| **Total Commits** | 9 commits |
| **Branches** | main (single branch) |
| **Tags** | None |

### Target Azure DevOps URLs

```
Organization: https://dev.azure.com/citadelcloudmanagement
Project:      https://dev.azure.com/citadelcloudmanagement/RideHailing
Repository:   https://dev.azure.com/citadelcloudmanagement/_git/RideHailing
Pipelines:    https://dev.azure.com/citadelcloudmanagement/RideHailing/_build
Boards:       https://dev.azure.com/citadelcloudmanagement/RideHailing/_workitems/
```

### Migration Timeline

| Phase | Duration | Description |
|-------|----------|-------------|
| **Pre-Migration** | 1 hour | Backup, cleanup, team notification |
| **Azure Setup** | 2 hours | Configure project, permissions, policies |
| **Git Migration** | 30 minutes | Push repository to Azure DevOps |
| **Pipeline Setup** | 3 hours | Create CI/CD pipelines |
| **Validation** | 1 hour | Test and verify migration |
| **Total** | **7.5 hours** | Complete migration window |

---

## 2. Pre-Migration Checklist

### 2.1 Local Repository Cleanup

Execute these commands in order:

```bash
# Navigate to repository
cd "C:\Users\kogun\OneDrive\Documents\RideFlow\Ride-Hailing-Platform"

# Verify current remote
git remote -v
# Expected output:
# origin  https://github.com/oks-citadel/Ride-Hailing-Platform.git (fetch)
# origin  https://github.com/oks-citadel/Ride-Hailing-Platform.git (push)

# Check repository status
git status
# Expected: "nothing to commit, working tree clean"

# Verify branch
git branch -a
# Expected: main and remotes/origin/main

# Check commit history
git log --oneline --all --graph --decorate
```

### 2.2 Verify No Uncommitted Changes

```bash
# Check for uncommitted files
git status

# If there are uncommitted changes, commit them:
git add .
git commit -m "Pre-migration cleanup: Commit pending changes

🤖 Generated with [Claude Code](https://claude.com/claude-code)

Co-Authored-By: Claude <noreply@anthropic.com>"

# Push to GitHub to ensure sync
git push origin main
```

### 2.3 Create Backups

```bash
# Create timestamped backup
$timestamp = Get-Date -Format "yyyy-MM-dd_HH-mm-ss"
$backupPath = "C:\Users\kogun\OneDrive\Documents\RideFlow\Backups\Ride-Hailing-Platform_$timestamp"

# Create backup directory
New-Item -ItemType Directory -Path $backupPath -Force

# Copy entire repository
Copy-Item -Path "C:\Users\kogun\OneDrive\Documents\RideFlow\Ride-Hailing-Platform\*" -Destination $backupPath -Recurse

# Create git bundle (complete git history backup)
cd "C:\Users\kogun\OneDrive\Documents\RideFlow\Ride-Hailing-Platform"
git bundle create "$backupPath\repo-backup.bundle" --all

# Verify bundle
git bundle verify "$backupPath\repo-backup.bundle"
```

### 2.4 Document Current State

Create a pre-migration snapshot:

```bash
# Generate repository report
cd "C:\Users\kogun\OneDrive\Documents\RideFlow\Ride-Hailing-Platform"

# Save commit history
git log --all --pretty=format:"%h|%an|%ae|%ad|%s" --date=iso > pre-migration-commits.txt

# Save branch information
git branch -a -v > pre-migration-branches.txt

# Save remote configuration
git remote -v > pre-migration-remotes.txt

# List all files
git ls-files > pre-migration-files.txt

# Create archive
git archive --format=zip --output="../pre-migration-archive.zip" HEAD
```

### 2.5 Team Notification Checklist

**Send notification 48 hours before migration:**

```
Subject: RideFlow Platform - GitHub to Azure DevOps Migration

Team,

We will be migrating the RideFlow platform repository from GitHub to Azure DevOps.

Migration Window: [DATE] [TIME] - [TIME] (EST)
Expected Duration: 7.5 hours
Impact: READ-ONLY during migration

Pre-Migration Actions Required:
☐ Commit and push all local changes to GitHub by [DATE/TIME]
☐ Create local backups of your work
☐ Note your current branch and commit SHA
☐ Ensure you have Azure DevOps access (citadelcloudmanagement organization)

Post-Migration Actions Required:
☐ Update remote URLs in local repositories
☐ Clone from new Azure DevOps repository
☐ Verify your latest commits are present

Azure DevOps Access:
- Organization: citadelcloudmanagement
- Project: RideHailing
- Repository: https://dev.azure.com/citadelcloudmanagement/_git/RideHailing

Questions? Contact: [MIGRATION LEAD EMAIL]

Regards,
DevOps Team
```

**Checklist:**
- [ ] Email sent to all developers
- [ ] Slack/Teams announcement posted
- [ ] Calendar invite created for migration window
- [ ] Freeze GitHub repository (set to read-only if possible)
- [ ] Document freeze communicated
- [ ] Emergency contact list prepared

---

## 3. Azure DevOps Setup

### 3.1 Organization and Project Verification

**Step 1: Verify Organization Access**

1. Navigate to: https://dev.azure.com/citadelcloudmanagement
2. Verify you have **Project Collection Administrators** or **Project Administrator** permissions
3. Check team members have appropriate access levels

**Step 2: Verify Project Exists**

1. Navigate to: https://dev.azure.com/citadelcloudmanagement/RideHailing
2. Confirm project is created
3. If not created, create new project:
   - Name: `RideHailing`
   - Visibility: `Private`
   - Version control: `Git`
   - Work item process: `Agile`

### 3.2 Repository Setup

**Option A: Using Existing Repository**

If repository already exists at https://dev.azure.com/citadelcloudmanagement/_git/RideHailing:

```bash
# Check if repository is empty
# Navigate to repository URL in browser
# If empty, proceed to migration
# If not empty, see Section 6: Duplicate Prevention
```

**Option B: Creating New Repository**

1. Go to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_git
2. Click **+ New repository**
3. Configure:
   - Name: `RideHailing`
   - Add a README: `No` (we're importing)
   - Add .gitignore: `None`
4. Click **Create**

### 3.3 Service Connections Configuration

**Step 1: Create Azure Service Connection**

1. Navigate to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/adminservices
2. Click **New service connection**
3. Select **Azure Resource Manager**
4. Choose **Service principal (automatic)**
5. Configure:
   - Subscription: [YOUR AZURE SUBSCRIPTION]
   - Resource group: [YOUR RESOURCE GROUP]
   - Service connection name: `Azure-Production`
   - Grant access to all pipelines: ☑️
6. Click **Save**

**Step 2: Create Docker Registry Connection (if needed)**

1. Click **New service connection** → **Docker Registry**
2. Configure:
   - Registry type: `Azure Container Registry`
   - Subscription: [YOUR SUBSCRIPTION]
   - Azure container registry: [YOUR ACR]
   - Service connection name: `ACR-RideHailing`
3. Click **Save**

**Step 3: Create External Service Connections**

```yaml
# Google Maps API (for pipelines)
Service Connection Type: Generic
Connection Name: GoogleMapsAPI
Server URL: https://maps.googleapis.com
Token/API Key: [STORED IN KEY VAULT]

# Stripe (for integration tests)
Service Connection Type: Generic
Connection Name: Stripe-Test
Server URL: https://api.stripe.com
Token: [STORED IN KEY VAULT]

# Twilio (for notification tests)
Service Connection Type: Generic
Connection Name: Twilio
Server URL: https://api.twilio.com
```

### 3.4 Variable Groups for Secrets

**Step 1: Create Variable Group - Shared**

1. Navigate to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_library
2. Click **+ Variable group**
3. Name: `RideHailing-Shared`
4. Link to Azure Key Vault: ☑️ (recommended)
   - Azure subscription: [SELECT]
   - Key vault: [SELECT]
5. Add variables:

```yaml
DATABASE_URL: [LINK TO KEY VAULT SECRET]
REDIS_URL: [LINK TO KEY VAULT SECRET]
MONGODB_URL: [LINK TO KEY VAULT SECRET]
KAFKA_BROKERS: [LINK TO KEY VAULT SECRET]
JWT_ACCESS_SECRET: [LINK TO KEY VAULT SECRET]
JWT_REFRESH_SECRET: [LINK TO KEY VAULT SECRET]
```

**Step 2: Create Variable Group - External Services**

Name: `RideHailing-External`

```yaml
GOOGLE_MAPS_API_KEY: [LINK TO KEY VAULT]
STRIPE_SECRET_KEY: [LINK TO KEY VAULT]
STRIPE_WEBHOOK_SECRET: [LINK TO KEY VAULT]
TWILIO_ACCOUNT_SID: [LINK TO KEY VAULT]
TWILIO_AUTH_TOKEN: [LINK TO KEY VAULT]
SENDGRID_API_KEY: [LINK TO KEY VAULT]
FIREBASE_PROJECT_ID: [LINK TO KEY VAULT]
```

**Step 3: Create Variable Group - Environment Specific**

Name: `RideHailing-Dev`
```yaml
ENVIRONMENT: development
API_BASE_URL: https://dev-api.ridehailing.citadel.cloud
LOG_LEVEL: debug
```

Name: `RideHailing-Staging`
```yaml
ENVIRONMENT: staging
API_BASE_URL: https://staging-api.ridehailing.citadel.cloud
LOG_LEVEL: info
```

Name: `RideHailing-Production`
```yaml
ENVIRONMENT: production
API_BASE_URL: https://api.ridehailing.citadel.cloud
LOG_LEVEL: warn
```

### 3.5 Agent Pool Setup

**Step 1: Verify Microsoft-hosted agents**

1. Navigate to: https://dev.azure.com/citadelcloudmanagement/_settings/agentpools
2. Verify available pools:
   - `Azure Pipelines` (Microsoft-hosted)
   - Available images: `ubuntu-latest`, `windows-latest`, `macos-latest`

**Step 2: (Optional) Create Self-hosted Agent Pool**

If you need self-hosted agents for specific build requirements:

1. Click **Add pool**
2. Pool type: `Self-hosted`
3. Name: `RideHailing-Builders`
4. Grant access to all pipelines: ☑️
5. Click **Create**

**Step 3: Install Self-hosted Agent (if created)**

```powershell
# On Windows build machine
# Download agent
Invoke-WebRequest -Uri "https://vstsagentpackage.azureedge.net/agent/3.232.0/vsts-agent-win-x64-3.232.0.zip" -OutFile "agent.zip"

# Extract
Expand-Archive -Path "agent.zip" -DestinationPath "C:\agent"

# Configure
cd C:\agent
.\config.cmd --url https://dev.azure.com/citadelcloudmanagement --auth pat --token [YOUR_PAT] --pool RideHailing-Builders --agent RideHailing-Win-01 --runAsService

# Start service
.\run.cmd
```

### 3.6 Branch Policies Configuration

**Will be configured after migration in Section 5**

---

## 4. Git Migration Commands

### 4.1 Authentication Setup

**Step 1: Generate Personal Access Token (PAT)**

1. Navigate to: https://dev.azure.com/citadelcloudmanagement/_usersSettings/tokens
2. Click **+ New Token**
3. Configure:
   - Name: `Git-Migration-Token`
   - Organization: `citadelcloudmanagement`
   - Expiration: `Custom (1 month)`
   - Scopes:
     - ☑️ Code: Read, write, & manage
     - ☑️ Build: Read & execute
     - ☑️ Release: Read, write, & execute
4. Click **Create**
5. **COPY AND SAVE TOKEN** (shown only once)

**Step 2: Configure Git Credential Manager**

```bash
# Windows Git Credential Manager will automatically handle Azure DevOps authentication
# Verify Git Credential Manager is installed
git credential-manager --version

# If not installed, install from: https://github.com/git-ecosystem/git-credential-manager/releases
```

### 4.2 Add Azure DevOps Remote

```bash
# Navigate to repository
cd "C:\Users\kogun\OneDrive\Documents\RideFlow\Ride-Hailing-Platform"

# Add Azure DevOps as new remote (named 'azure')
git remote add azure https://citadelcloudmanagement@dev.azure.com/citadelcloudmanagement/RideHailing/_git/RideHailing

# Verify remotes
git remote -v
# Expected output:
# azure   https://citadelcloudmanagement@dev.azure.com/citadelcloudmanagement/RideHailing/_git/RideHailing (fetch)
# azure   https://citadelcloudmanagement@dev.azure.com/citadelcloudmanagement/RideHailing/_git/RideHailing (push)
# origin  https://github.com/oks-citadel/Ride-Hailing-Platform.git (fetch)
# origin  https://github.com/oks-citadel/Ride-Hailing-Platform.git (push)
```

### 4.3 Push All Branches

**Step 1: Fetch latest from GitHub**

```bash
# Ensure we have latest from GitHub
git fetch origin --prune

# Verify no divergence
git status
```

**Step 2: Push to Azure DevOps**

```bash
# Push main branch to Azure DevOps
git push azure main

# When prompted, use your PAT as password
# Username: citadelcloudmanagement
# Password: [YOUR_PAT]

# Verify push success
git ls-remote azure
```

**Step 3: Push all branches (if multiple exist)**

```bash
# List all branches
git branch -a

# Push all branches at once
git push azure --all

# Verify all branches pushed
git branch -r | grep azure
```

### 4.4 Push All Tags

**Current State**: No tags exist in repository

**For future tag migrations:**

```bash
# List all tags
git tag -l

# Push all tags to Azure DevOps
git push azure --tags

# Verify tags pushed
git ls-remote --tags azure
```

### 4.5 Verify Migration

```bash
# Compare local with Azure DevOps remote
git fetch azure

# Verify commit history matches
git log origin/main --oneline
git log azure/main --oneline

# They should be identical

# Verify file list matches
git ls-tree -r origin/main --name-only > github-files.txt
git ls-tree -r azure/main --name-only > azure-files.txt
diff github-files.txt azure-files.txt
# Should show no differences

# Verify latest commit SHA matches
git rev-parse origin/main
git rev-parse azure/main
# Should output same SHA
```

### 4.6 Set Azure DevOps as Default Remote (Optional)

**After verifying successful migration:**

```bash
# Option A: Rename remotes (keep GitHub as backup)
git remote rename origin github
git remote rename azure origin

# Option B: Change origin URL
git remote set-url origin https://citadelcloudmanagement@dev.azure.com/citadelcloudmanagement/RideHailing/_git/RideHailing

# Add GitHub as secondary remote
git remote add github https://github.com/oks-citadel/Ride-Hailing-Platform.git

# Verify
git remote -v
```

---

## 5. Branch Strategy

### 5.1 Branch Structure

```
main (production)
├── develop (integration)
├── staging (pre-production)
├── feature/* (feature development)
│   ├── feature/user-authentication
│   ├── feature/payment-gateway
│   └── feature/real-time-tracking
├── release/* (release candidates)
│   ├── release/v1.0.0
│   └── release/v1.1.0
└── hotfix/* (emergency fixes)
    ├── hotfix/critical-payment-bug
    └── hotfix/security-patch
```

### 5.2 Create Initial Branch Structure

```bash
cd "C:\Users\kogun\OneDrive\Documents\RideFlow\Ride-Hailing-Platform"

# Ensure on main
git checkout main

# Create develop branch
git checkout -b develop
git push azure develop

# Create staging branch
git checkout -b staging
git push azure staging

# Return to main
git checkout main

# Set default branch on Azure DevOps (via UI)
# Navigate to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/repositories
# Select repository: RideHailing
# Set default branch: main
```

### 5.3 Branch Naming Conventions

| Branch Type | Pattern | Example | Purpose |
|-------------|---------|---------|---------|
| **Main** | `main` | `main` | Production-ready code |
| **Develop** | `develop` | `develop` | Integration branch |
| **Staging** | `staging` | `staging` | Pre-production testing |
| **Feature** | `feature/<description>` | `feature/rider-app-ui` | New features |
| **Bugfix** | `bugfix/<issue-id>-<description>` | `bugfix/RH-123-login-error` | Bug fixes |
| **Release** | `release/v<version>` | `release/v1.0.0` | Release preparation |
| **Hotfix** | `hotfix/<issue-id>-<description>` | `hotfix/RH-456-payment-crash` | Production fixes |

### 5.4 Configure Branch Policies

**Step 1: Protect main branch**

1. Navigate to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/repositories?repo=RideHailing&_a=policiesMid
2. Select branch: `main`
3. Click **Branch policies**

Configure policies:

```yaml
Require a minimum number of reviewers:
  ☑️ Enabled
  Minimum: 2
  ☑️ Allow requestors to approve their own changes: ☐
  ☑️ Prohibit the most recent pusher from approving their own changes: ☑️
  ☑️ Allow completion even if some reviewers vote to wait or reject: ☐
  When new changes are pushed:
    - Reset all approval votes

Check for linked work items:
  ☑️ Required

Check for comment resolution:
  ☑️ Required

Limit merge types:
  ☑️ Squash merge
  ☑️ Rebase and fast-forward
  ☐ Rebase with merge commit
  ☐ Basic merge (no fast-forward)

Build validation:
  ☑️ Add build policy
  Build pipeline: RideHailing-CI
  Trigger: Automatic
  Policy requirement: Required
  Build expiration: 12 hours
  Display name: CI Build Validation

Status checks:
  ☑️ Add status policy
  Status to check: Security scan
  Policy requirement: Required
```

**Step 2: Protect develop branch**

Similar policies but with:
- Minimum reviewers: 1
- Build validation: Required
- Linked work items: Optional

**Step 3: Protect staging branch**

Similar to develop with:
- Minimum reviewers: 1
- Build validation: Required
- Deployment validation: Required

### 5.5 Branch Workflow

```mermaid
graph LR
    F[feature/*] -->|PR| D[develop]
    D -->|PR + CI| S[staging]
    S -->|PR + Full QA| M[main]
    M -->|Hotfix needed| H[hotfix/*]
    H -->|Emergency PR| M
    H -->|Backport| D
```

**Workflow Rules:**

1. **Feature Development**
   - Branch from: `develop`
   - Merge to: `develop`
   - Requires: 1 approval, CI pass

2. **Release Preparation**
   - Branch from: `develop`
   - Create: `release/vX.Y.Z`
   - Merge to: `staging` → `main`

3. **Hotfix Process**
   - Branch from: `main`
   - Create: `hotfix/issue-description`
   - Merge to: `main` and `develop`

---

## 6. Duplicate Prevention

### 6.1 Compare Local vs GitHub vs Azure

**Step 1: Create comparison script**

Create `C:\Users\kogun\OneDrive\Documents\RideFlow\compare-repos.ps1`:

```powershell
# Repository Comparison Script

$localPath = "C:\Users\kogun\OneDrive\Documents\RideFlow\Ride-Hailing-Platform"
cd $localPath

Write-Host "=== REPOSITORY COMPARISON ===" -ForegroundColor Cyan

# Compare commit counts
Write-Host "`n1. Commit Count Comparison:" -ForegroundColor Yellow
$localCommits = (git rev-list --all --count)
$githubCommits = (git rev-list --count origin/main)
$azureCommits = (git rev-list --count azure/main)

Write-Host "Local:  $localCommits commits"
Write-Host "GitHub: $githubCommits commits"
Write-Host "Azure:  $azureCommits commits"

if ($localCommits -eq $githubCommits -and $githubCommits -eq $azureCommits) {
    Write-Host "✓ Commit counts match!" -ForegroundColor Green
} else {
    Write-Host "✗ Commit counts DO NOT match!" -ForegroundColor Red
}

# Compare latest commit SHA
Write-Host "`n2. Latest Commit SHA:" -ForegroundColor Yellow
$localSHA = (git rev-parse HEAD)
$githubSHA = (git rev-parse origin/main)
$azureSHA = (git rev-parse azure/main)

Write-Host "Local:  $localSHA"
Write-Host "GitHub: $githubSHA"
Write-Host "Azure:  $azureSHA"

if ($localSHA -eq $githubSHA -and $githubSHA -eq $azureSHA) {
    Write-Host "✓ Latest commits match!" -ForegroundColor Green
} else {
    Write-Host "✗ Latest commits DO NOT match!" -ForegroundColor Red
}

# Compare file lists
Write-Host "`n3. File List Comparison:" -ForegroundColor Yellow
git ls-tree -r HEAD --name-only | Sort-Object > local-files.txt
git ls-tree -r origin/main --name-only | Sort-Object > github-files.txt
git ls-tree -r azure/main --name-only | Sort-Object > azure-files.txt

$localFiles = Get-Content local-files.txt
$githubFiles = Get-Content github-files.txt
$azureFiles = Get-Content azure-files.txt

$localCount = $localFiles.Count
$githubCount = $githubFiles.Count
$azureCount = $azureFiles.Count

Write-Host "Local:  $localCount files"
Write-Host "GitHub: $githubCount files"
Write-Host "Azure:  $azureCount files"

if ($localCount -eq $githubCount -and $githubCount -eq $azureCount) {
    Write-Host "✓ File counts match!" -ForegroundColor Green
} else {
    Write-Host "✗ File counts DO NOT match!" -ForegroundColor Red
}

# Check for divergence
Write-Host "`n4. Branch Divergence Check:" -ForegroundColor Yellow
git fetch origin
git fetch azure

$divergenceGH = git rev-list --left-right --count main...origin/main
$divergenceAZ = git rev-list --left-right --count main...azure/main

Write-Host "GitHub divergence: $divergenceGH"
Write-Host "Azure divergence:  $divergenceAZ"

# Summary
Write-Host "`n=== SUMMARY ===" -ForegroundColor Cyan
Write-Host "Repository comparison complete. Review results above."
Write-Host "Generated files: local-files.txt, github-files.txt, azure-files.txt"
```

**Step 2: Run comparison**

```powershell
cd "C:\Users\kogun\OneDrive\Documents\RideFlow"
.\compare-repos.ps1
```

### 6.2 Git Commands to Verify Sync

```bash
cd "C:\Users\kogun\OneDrive\Documents\RideFlow\Ride-Hailing-Platform"

# Fetch all remotes
git fetch --all --prune

# Compare branch tips
git show-ref | grep "refs/remotes"

# Verify main branch is identical across remotes
git diff origin/main azure/main
# Should output: (empty - no differences)

# Check for unpushed commits
git log origin/main..main
git log azure/main..main
# Both should be empty

# Verify all files are identical
git diff --stat origin/main azure/main
# Should output: (empty)

# Check for uncommitted changes
git status
# Should be: "nothing to commit, working tree clean"
```

### 6.3 Handling Divergent Histories

**Scenario A: Azure DevOps has newer commits**

```bash
# DON'T FORCE PUSH! This destroys history
# Instead, merge Azure DevOps changes

git fetch azure
git checkout main
git merge azure/main --no-ff -m "Merge Azure DevOps changes

Reconciling divergent history during migration.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

Co-Authored-By: Claude <noreply@anthropic.com>"

git push origin main
git push azure main
```

**Scenario B: Local has uncommitted changes**

```bash
# Stash changes temporarily
git stash save "Pre-migration stash"

# Complete migration

# Restore changes
git stash pop
```

**Scenario C: Repository already exists with different content**

```bash
# Option 1: Force push (DESTRUCTIVE - use with caution!)
git push azure main --force-with-lease

# Option 2: Create new branch for existing content
git fetch azure
git checkout -b azure-existing-main azure/main
git push azure azure-existing-main

# Then push main as new default
git checkout main
git push azure main
```

### 6.4 Pre-Migration Verification Checklist

- [ ] All local changes committed
- [ ] Latest changes pushed to GitHub
- [ ] `git status` shows clean working tree
- [ ] GitHub and local repos are in sync
- [ ] Backup created
- [ ] Comparison script run successfully
- [ ] No divergent branches
- [ ] Team notified of freeze

---

## 7. Secrets Migration

### 7.1 Required Secrets/Environment Variables

Based on documentation analysis, the following secrets are required:

#### Database Secrets
```yaml
POSTGRES_HOST: localhost
POSTGRES_PORT: 5432
POSTGRES_USER: rideflow
POSTGRES_PASSWORD: [SECRET]
POSTGRES_DB: rideflow
DATABASE_URL: postgresql://[USER]:[PASSWORD]@[HOST]:[PORT]/rideflow

MONGODB_HOST: localhost
MONGODB_PORT: 27017
MONGODB_USER: rideflow
MONGODB_PASSWORD: [SECRET]
MONGODB_URL: mongodb://[USER]:[PASSWORD]@[HOST]:[PORT]/rideflow

REDIS_HOST: localhost
REDIS_PORT: 6379
REDIS_URL: redis://localhost:6379
```

#### Infrastructure Secrets
```yaml
KAFKA_BROKERS: localhost:9092
ELASTICSEARCH_URL: http://localhost:9200
```

#### Authentication Secrets
```yaml
JWT_ACCESS_SECRET: [SECRET - Generate 256-bit key]
JWT_REFRESH_SECRET: [SECRET - Generate 256-bit key]
SESSION_SECRET: [SECRET - Generate 256-bit key]
```

#### External Service Secrets
```yaml
GOOGLE_MAPS_API_KEY: [SECRET]
STRIPE_SECRET_KEY: sk_test_[SECRET] (test) / sk_live_[SECRET] (prod)
STRIPE_PUBLISHABLE_KEY: pk_test_[SECRET] (test) / pk_live_[SECRET] (prod)
STRIPE_WEBHOOK_SECRET: whsec_[SECRET]
TWILIO_ACCOUNT_SID: [SECRET]
TWILIO_AUTH_TOKEN: [SECRET]
TWILIO_PHONE_NUMBER: [PHONE]
SENDGRID_API_KEY: [SECRET]
FIREBASE_PROJECT_ID: [PROJECT_ID]
FIREBASE_PRIVATE_KEY: [SECRET]
FIREBASE_CLIENT_EMAIL: [EMAIL]
```

#### Cloud Provider Secrets
```yaml
AZURE_TENANT_ID: [SECRET]
AZURE_CLIENT_ID: [SECRET]
AZURE_CLIENT_SECRET: [SECRET]
AZURE_SUBSCRIPTION_ID: [SECRET]
AZURE_STORAGE_ACCOUNT: [SECRET]
AZURE_STORAGE_KEY: [SECRET]
```

### 7.2 Azure Key Vault Setup

**Step 1: Create Azure Key Vault**

```bash
# Via Azure CLI
az login

# Create resource group (if not exists)
az group create --name rg-ridehailing-prod --location eastus

# Create Key Vault
az keyvault create \
  --name kv-ridehailing-prod \
  --resource-group rg-ridehailing-prod \
  --location eastus \
  --enable-rbac-authorization false

# Get Key Vault URL
az keyvault show --name kv-ridehailing-prod --query "properties.vaultUri" --output tsv
```

**Step 2: Add Secrets to Key Vault**

```bash
# Database secrets
az keyvault secret set --vault-name kv-ridehailing-prod --name "POSTGRES-PASSWORD" --value "[SECRET]"
az keyvault secret set --vault-name kv-ridehailing-prod --name "MONGODB-PASSWORD" --value "[SECRET]"
az keyvault secret set --vault-name kv-ridehailing-prod --name "DATABASE-URL" --value "postgresql://user:pass@host:5432/db"

# Authentication secrets
az keyvault secret set --vault-name kv-ridehailing-prod --name "JWT-ACCESS-SECRET" --value "[SECRET]"
az keyvault secret set --vault-name kv-ridehailing-prod --name "JWT-REFRESH-SECRET" --value "[SECRET]"

# External services
az keyvault secret set --vault-name kv-ridehailing-prod --name "GOOGLE-MAPS-API-KEY" --value "[SECRET]"
az keyvault secret set --vault-name kv-ridehailing-prod --name "STRIPE-SECRET-KEY" --value "[SECRET]"
az keyvault secret set --vault-name kv-ridehailing-prod --name "STRIPE-WEBHOOK-SECRET" --value "[SECRET]"
az keyvault secret set --vault-name kv-ridehailing-prod --name "TWILIO-ACCOUNT-SID" --value "[SECRET]"
az keyvault secret set --vault-name kv-ridehailing-prod --name "TWILIO-AUTH-TOKEN" --value "[SECRET]"
az keyvault secret set --vault-name kv-ridehailing-prod --name "SENDGRID-API-KEY" --value "[SECRET]"
```

**Step 3: Grant Azure DevOps Access**

```bash
# Get Azure DevOps service principal ID
# From: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/adminservices

# Grant access
az keyvault set-policy \
  --name kv-ridehailing-prod \
  --object-id [SERVICE_PRINCIPAL_ID] \
  --secret-permissions get list
```

### 7.3 Link Key Vault to Azure DevOps Variable Groups

**Step 1: Create Variable Group with Key Vault Link**

1. Navigate to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_library
2. Click **+ Variable group**
3. Name: `RideHailing-KeyVault`
4. ☑️ Link secrets from an Azure key vault as variables
5. Azure subscription: [SELECT YOUR SUBSCRIPTION]
6. Key vault name: `kv-ridehailing-prod`
7. Click **Authorize**
8. Click **+ Add** to select secrets:
   - Select all secrets you added to Key Vault
9. Click **Save**

### 7.4 Pipeline Variable Configuration

**For azure-pipelines.yml:**

```yaml
variables:
  - group: RideHailing-KeyVault
  - group: RideHailing-Shared
  - group: RideHailing-$(Environment)

  # Non-secret variables (can be in YAML)
  - name: NODE_VERSION
    value: '20.x'
  - name: GO_VERSION
    value: '1.21.x'
  - name: PYTHON_VERSION
    value: '3.11'
```

### 7.5 Secret Generation Commands

```bash
# Generate secure random secrets

# JWT secrets (256-bit)
openssl rand -base64 32

# Session secret
openssl rand -hex 32

# Database passwords (strong)
openssl rand -base64 24

# Webhook secrets
openssl rand -hex 40
```

### 7.6 Secret Rotation Plan

| Secret | Rotation Frequency | Owner | Process |
|--------|-------------------|-------|---------|
| Database passwords | 90 days | DevOps | Azure Key Vault rotation + service restart |
| JWT secrets | 180 days | Security | Key Vault rotation + graceful transition |
| API keys (external) | As needed | External provider | Update in Key Vault |
| Service principals | 90 days | DevOps | Azure AD rotation |

---

## 8. CI/CD Pipeline Setup

### 8.1 Pipeline Structure

```
pipelines/
├── azure-pipelines-ci.yml          # Main CI pipeline
├── azure-pipelines-cd-staging.yml  # Staging deployment
├── azure-pipelines-cd-prod.yml     # Production deployment
└── templates/
    ├── build-node-service.yml      # Node.js service template
    ├── build-go-service.yml         # Go service template
    ├── build-python-service.yml     # Python service template
    ├── build-flutter-app.yml        # Flutter app template
    ├── security-scan.yml            # Security scanning
    └── deploy-aks.yml               # AKS deployment
```

### 8.2 Create Main CI Pipeline

Create `azure-pipelines-ci.yml` in repository root:

```yaml
# Azure Pipelines CI for RideFlow Platform
# Trigger: Pull requests and commits to main, develop, staging

name: $(Date:yyyyMMdd)$(Rev:.r)

trigger:
  branches:
    include:
      - main
      - develop
      - staging
      - feature/*
      - release/*
      - hotfix/*
  paths:
    exclude:
      - README.md
      - docs/**
      - '**/*.md'

pr:
  branches:
    include:
      - main
      - develop
      - staging
  paths:
    exclude:
      - README.md
      - docs/**
      - '**/*.md'

pool:
  vmImage: 'ubuntu-latest'

variables:
  - group: RideHailing-Shared
  - group: RideHailing-Dev
  - name: NODE_VERSION
    value: '20.x'
  - name: GO_VERSION
    value: '1.21.x'
  - name: PYTHON_VERSION
    value: '3.11'
  - name: FLUTTER_VERSION
    value: '3.16.0'

stages:
  - stage: Build
    displayName: 'Build and Test'
    jobs:
      - job: Lint
        displayName: 'Code Quality Checks'
        steps:
          - checkout: self
            fetchDepth: 1

          - task: NodeTool@0
            displayName: 'Install Node.js'
            inputs:
              versionSpec: $(NODE_VERSION)

          - script: |
              echo "Running linters..."
              # Add linting commands when codebase exists
            displayName: 'Lint Code'

      - job: SecurityScan
        displayName: 'Security Scanning'
        steps:
          - checkout: self
            fetchDepth: 0

          - task: SonarCloudPrepare@1
            displayName: 'Prepare SonarCloud Analysis'
            inputs:
              SonarCloud: 'SonarCloud-Connection'
              organization: 'citadelcloudmanagement'
              scannerMode: 'CLI'
              projectKey: 'citadel_ridehailing'
              projectName: 'RideHailing Platform'

          - task: CredScan@3
            displayName: 'Run Credential Scanner'
            inputs:
              outputFormat: 'pre'

          - task: SonarCloudAnalyze@1
            displayName: 'Run SonarCloud Analysis'

          - task: SonarCloudPublish@1
            displayName: 'Publish SonarCloud Results'
            inputs:
              pollingTimeoutSec: '300'

      - job: BuildNodeServices
        displayName: 'Build Node.js Services'
        dependsOn: Lint
        steps:
          - checkout: self

          - task: NodeTool@0
            inputs:
              versionSpec: $(NODE_VERSION)

          - script: |
              echo "Building Node.js services..."
              # Add build commands when services exist
            displayName: 'Build Services'

      - job: BuildGoServices
        displayName: 'Build Go Services'
        dependsOn: Lint
        steps:
          - checkout: self

          - task: GoTool@0
            displayName: 'Install Go'
            inputs:
              version: $(GO_VERSION)

          - script: |
              echo "Building Go services..."
              # Add build commands when services exist
            displayName: 'Build Services'

      - job: BuildFlutterApps
        displayName: 'Build Flutter Apps'
        dependsOn: Lint
        pool:
          vmImage: 'macos-latest'
        steps:
          - checkout: self

          - task: FlutterInstall@0
            displayName: 'Install Flutter'
            inputs:
              channel: 'stable'
              version: $(FLUTTER_VERSION)

          - script: |
              echo "Building Flutter apps..."
              # Add build commands when apps exist
            displayName: 'Build Apps'

  - stage: Test
    displayName: 'Testing'
    dependsOn: Build
    jobs:
      - job: UnitTests
        displayName: 'Unit Tests'
        steps:
          - script: |
              echo "Running unit tests..."
              # Add test commands
            displayName: 'Run Unit Tests'

      - job: IntegrationTests
        displayName: 'Integration Tests'
        steps:
          - script: |
              echo "Running integration tests..."
              # Add test commands
            displayName: 'Run Integration Tests'

  - stage: Publish
    displayName: 'Publish Artifacts'
    dependsOn: Test
    condition: and(succeeded(), in(variables['Build.SourceBranchName'], 'main', 'develop', 'staging'))
    jobs:
      - job: PublishArtifacts
        displayName: 'Publish Build Artifacts'
        steps:
          - task: PublishBuildArtifacts@1
            displayName: 'Publish Artifacts'
            inputs:
              PathtoPublish: '$(Build.ArtifactStagingDirectory)'
              ArtifactName: 'drop'
              publishLocation: 'Container'
```

### 8.3 Create Staging Deployment Pipeline

Create `azure-pipelines-cd-staging.yml`:

```yaml
# Staging Deployment Pipeline

name: Deploy-Staging-$(Date:yyyyMMdd)$(Rev:.r)

trigger: none

pr: none

resources:
  pipelines:
    - pipeline: buildPipeline
      source: 'RideHailing-CI'
      trigger:
        branches:
          include:
            - staging

pool:
  vmImage: 'ubuntu-latest'

variables:
  - group: RideHailing-Shared
  - group: RideHailing-Staging
  - name: ENVIRONMENT
    value: 'staging'
  - name: AKS_CLUSTER
    value: 'aks-ridehailing-staging'
  - name: RESOURCE_GROUP
    value: 'rg-ridehailing-staging'
  - name: ACR_NAME
    value: 'acrridehailingstaging'

stages:
  - stage: DeployStaging
    displayName: 'Deploy to Staging'
    jobs:
      - deployment: DeployAKS
        displayName: 'Deploy to AKS Staging'
        environment: 'RideHailing-Staging'
        strategy:
          runOnce:
            deploy:
              steps:
                - download: buildPipeline
                  displayName: 'Download Artifacts'

                - task: AzureCLI@2
                  displayName: 'Deploy to AKS'
                  inputs:
                    azureSubscription: 'Azure-Production'
                    scriptType: 'bash'
                    scriptLocation: 'inlineScript'
                    inlineScript: |
                      echo "Deploying to staging environment..."
                      az aks get-credentials --resource-group $(RESOURCE_GROUP) --name $(AKS_CLUSTER)
                      kubectl apply -f kubernetes/staging/
                      kubectl rollout status deployment/ridehailing-api -n ridehailing-staging

  - stage: SmokeTests
    displayName: 'Smoke Tests'
    dependsOn: DeployStaging
    jobs:
      - job: RunSmokeTests
        steps:
          - script: |
              echo "Running smoke tests against staging..."
              # Add smoke test commands
            displayName: 'Run Smoke Tests'
```

### 8.4 Create Production Deployment Pipeline

Create `azure-pipelines-cd-prod.yml`:

```yaml
# Production Deployment Pipeline

name: Deploy-Production-$(Date:yyyyMMdd)$(Rev:.r)

trigger: none

pr: none

pool:
  vmImage: 'ubuntu-latest'

variables:
  - group: RideHailing-Shared
  - group: RideHailing-Production
  - name: ENVIRONMENT
    value: 'production'
  - name: AKS_CLUSTER
    value: 'aks-ridehailing-prod'
  - name: RESOURCE_GROUP
    value: 'rg-ridehailing-prod'

stages:
  - stage: Approval
    displayName: 'Production Approval'
    jobs:
      - job: WaitForApproval
        displayName: 'Wait for Manual Approval'
        pool: server
        steps:
          - task: ManualValidation@0
            timeoutInMinutes: 1440 # 24 hours
            inputs:
              notifyUsers: |
                devops@citadelcloudmanagement.com
              instructions: 'Please review and approve production deployment'
              onTimeout: 'reject'

  - stage: DeployProduction
    displayName: 'Deploy to Production'
    dependsOn: Approval
    jobs:
      - deployment: DeployAKS
        displayName: 'Deploy to AKS Production'
        environment: 'RideHailing-Production'
        strategy:
          canary:
            increments: [25, 50, 100]
            preDeploy:
              steps:
                - script: |
                    echo "Pre-deployment checks..."
                  displayName: 'Pre-deployment Checks'
            deploy:
              steps:
                - download: current
                  displayName: 'Download Artifacts'

                - task: AzureCLI@2
                  displayName: 'Canary Deployment'
                  inputs:
                    azureSubscription: 'Azure-Production'
                    scriptType: 'bash'
                    scriptLocation: 'inlineScript'
                    inlineScript: |
                      echo "Deploying canary to production..."
                      az aks get-credentials --resource-group $(RESOURCE_GROUP) --name $(AKS_CLUSTER)
                      kubectl apply -f kubernetes/production/
            postRouteTra ffic:
              steps:
                - script: |
                    echo "Monitoring canary deployment..."
                  displayName: 'Monitor Deployment'

  - stage: PostDeployment
    displayName: 'Post-Deployment'
    dependsOn: DeployProduction
    jobs:
      - job: HealthCheck
        steps:
          - script: |
              echo "Running health checks..."
            displayName: 'Health Checks'

      - job: NotifyTeam
        steps:
          - task: SendEmail@1
            inputs:
              To: 'team@citadelcloudmanagement.com'
              Subject: 'Production Deployment Complete'
              Body: 'RideHailing platform deployed to production successfully.'
```

### 8.5 Setup Pipelines in Azure DevOps

**Step 1: Create CI Pipeline**

1. Navigate to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_build
2. Click **New pipeline**
3. Select **Azure Repos Git**
4. Select repository: **RideHailing**
5. Select **Existing Azure Pipelines YAML file**
6. Path: `/azure-pipelines-ci.yml`
7. Click **Continue**
8. Click **Save** (don't run yet)
9. Rename to: `RideHailing-CI`

**Step 2: Create Staging Deployment Pipeline**

Repeat above steps with:
- Path: `/azure-pipelines-cd-staging.yml`
- Name: `RideHailing-CD-Staging`

**Step 3: Create Production Deployment Pipeline**

Repeat above steps with:
- Path: `/azure-pipelines-cd-prod.yml`
- Name: `RideHailing-CD-Production`

### 8.6 Configure Environments

**Step 1: Create Staging Environment**

1. Navigate to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_environments
2. Click **Create environment**
3. Name: `RideHailing-Staging`
4. Resource: `None` (select Kubernetes if using AKS)
5. Click **Create**
6. Configure approvals:
   - Approvals: Optional
   - Checks: Add `Branch control` to limit to `staging` branch

**Step 2: Create Production Environment**

1. Click **Create environment**
2. Name: `RideHailing-Production`
3. Configure approvals:
   - ☑️ Required approvers
   - Approvers: [ADD TEAM LEADS]
   - Minimum approvers: 2
   - Timeout: 24 hours
4. Add checks:
   - Branch control: Only `main` branch
   - Business hours: Optional
   - Required template: Optional

---

## 9. Post-Migration Validation

### 9.1 Verification Checklist

**Repository Verification**

- [ ] Navigate to: https://dev.azure.com/citadelcloudmanagement/_git/RideHailing
- [ ] Verify all 8 files are present:
  - [ ] README.md
  - [ ] Executive-Summary.md
  - [ ] Platform Operational Structure.md
  - [ ] Platform Requirement.md
  - [ ] Setup Guide.md
  - [ ] Tech Stack.md
  - [ ] Technical Implementation.md
  - [ ] documentation-index.md
- [ ] Verify commit history (9 commits)
- [ ] Verify latest commit SHA matches local
- [ ] Check file contents render correctly

**Branch Verification**

- [ ] Main branch exists and is default
- [ ] Develop branch created
- [ ] Staging branch created
- [ ] Branch policies applied to main
- [ ] Branch policies applied to develop
- [ ] Protected branches cannot be force-pushed

**Pipeline Verification**

- [ ] CI pipeline created and visible
- [ ] CD Staging pipeline created
- [ ] CD Production pipeline created
- [ ] Pipelines have correct triggers
- [ ] Variable groups linked to pipelines

**Permissions Verification**

- [ ] All team members can clone repository
- [ ] All team members can create branches
- [ ] Branch policies enforce PR reviews
- [ ] Only admins can modify branch policies

### 9.2 Test Pipeline Runs

**Step 1: Test CI Pipeline**

```bash
# Create test branch
cd "C:\Users\kogun\OneDrive\Documents\RideFlow\Ride-Hailing-Platform"
git checkout -b test/ci-validation

# Make trivial change
echo "# CI Pipeline Test" >> CI-TEST.md
git add CI-TEST.md
git commit -m "Test: Validate CI pipeline

Testing Azure DevOps CI pipeline execution.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

Co-Authored-By: Claude <noreply@anthropic.com>"

# Push to trigger CI
git push azure test/ci-validation

# Monitor pipeline at:
# https://dev.azure.com/citadelcloudmanagement/RideHailing/_build
```

**Expected Results:**
- Pipeline triggers automatically
- Build stage completes successfully
- Test stage completes successfully
- Pipeline runs in < 10 minutes

**Step 2: Test PR Creation**

1. Navigate to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_git/RideHailing/pullrequests
2. Click **New pull request**
3. Source: `test/ci-validation`
4. Target: `develop`
5. Title: "Test: CI Pipeline Validation"
6. Click **Create**
7. Verify:
   - CI pipeline runs automatically
   - Build validation required
   - Cannot complete without approval

**Step 3: Test Branch Policy**

Try to push directly to main (should fail):

```bash
git checkout main
echo "test" >> test.txt
git add test.txt
git commit -m "Test: Should fail"
git push azure main
# Expected: Error due to branch policy
```

### 9.3 Clone Test from Team Member

**Provide instructions to team:**

```bash
# Clone from Azure DevOps
git clone https://citadelcloudmanagement@dev.azure.com/citadelcloudmanagement/RideHailing/_git/RideHailing

cd RideHailing

# Verify commit history
git log --oneline

# Verify files
ls -la

# Create test branch
git checkout -b test/team-member-validation

# Make change
echo "# Team Member Test" >> TEST-$(whoami).md
git add TEST-$(whoami).md
git commit -m "Test: Team member validation"

# Push
git push origin test/team-member-validation
```

### 9.4 Security Verification

```bash
# Verify no secrets in repository
cd "C:\Users\kogun\OneDrive\Documents\RideFlow\Ride-Hailing-Platform"

# Scan for potential secrets
git log -p | grep -i "password\|secret\|api_key\|token" --color

# Should find no actual secrets (only documentation references)
```

### 9.5 Performance Verification

**Clone Performance:**

```bash
# Time the clone operation
Measure-Command {
  git clone https://citadelcloudmanagement@dev.azure.com/citadelcloudmanagement/RideHailing/_git/RideHailing test-clone
}

# Expected: < 5 seconds for 303KB repository
```

**Push Performance:**

```bash
cd "C:\Users\kogun\OneDrive\Documents\RideFlow\Ride-Hailing-Platform"

# Create test file
echo "Performance test" > perf-test.txt
git add perf-test.txt
git commit -m "Test: Performance validation"

# Time push
Measure-Command {
  git push azure main
}

# Expected: < 3 seconds
```

### 9.6 Documentation Update

After successful migration, update repository documentation:

Create `MIGRATION-COMPLETED.md`:

```markdown
# Migration Completed

Repository successfully migrated from GitHub to Azure DevOps.

## Details

- **Date**: [MIGRATION DATE]
- **Source**: https://github.com/oks-citadel/Ride-Hailing-Platform
- **Target**: https://dev.azure.com/citadelcloudmanagement/_git/RideHailing
- **Commits Migrated**: 9
- **Files Migrated**: 8
- **Branches Migrated**: 1 (main)

## New Repository URLs

- Repository: https://dev.azure.com/citadelcloudmanagement/_git/RideHailing
- Pipelines: https://dev.azure.com/citadelcloudmanagement/RideHailing/_build
- Boards: https://dev.azure.com/citadelcloudmanagement/RideHailing/_workitems/

## Team Actions Required

All team members must:

1. Update remote URLs in local repositories
2. Clone from new Azure DevOps location
3. Configure authentication (PAT or SSH)
4. Verify access to pipelines and boards

See AZURE-DEVOPS-MIGRATION-BLUEPRINT.md for details.
```

---

## 10. Rollback Plan

### 10.1 Rollback Scenarios

| Scenario | Trigger | Rollback Action | Time |
|----------|---------|-----------------|------|
| **Migration Failed** | Push errors | Restore from backup | 15 min |
| **Data Loss** | Missing commits/files | Restore from bundle | 20 min |
| **Team Cannot Access** | Auth issues | Fix permissions | 30 min |
| **Pipeline Failures** | Build errors | Use GitHub Actions temp | 1 hour |
| **Complete Rollback** | Major issues | Revert to GitHub | 2 hours |

### 10.2 Restore from GitHub

**If migration fails and you need to start over:**

```bash
cd "C:\Users\kogun\OneDrive\Documents\RideFlow\Ride-Hailing-Platform"

# Remove Azure remote
git remote remove azure

# Verify GitHub is still primary
git remote -v

# Ensure local matches GitHub
git fetch origin
git reset --hard origin/main

# Delete any Azure-related branches
git branch -D azure-backup-* 2>/dev/null

# Clean state
git status
```

### 10.3 Restore from Git Bundle

**If local repository is corrupted:**

```bash
# Navigate to backup location
cd "C:\Users\kogun\OneDrive\Documents\RideFlow\Backups\Ride-Hailing-Platform_[TIMESTAMP]"

# Verify bundle
git bundle verify repo-backup.bundle

# Clone from bundle
cd "C:\Users\kogun\OneDrive\Documents\RideFlow"
git clone Backups\Ride-Hailing-Platform_[TIMESTAMP]\repo-backup.bundle RideHailing-Restored

# Verify restoration
cd RideHailing-Restored
git log --oneline
git branch -a

# Re-add remotes
git remote add origin https://github.com/oks-citadel/Ride-Hailing-Platform.git
git remote add azure https://citadelcloudmanagement@dev.azure.com/citadelcloudmanagement/RideHailing/_git/RideHailing
```

### 10.4 Restore from Filesystem Backup

**If git bundle is corrupted:**

```bash
# Copy backup to new location
$timestamp = "[BACKUP_TIMESTAMP]"
Copy-Item -Path "C:\Users\kogun\OneDrive\Documents\RideFlow\Backups\Ride-Hailing-Platform_$timestamp" `
          -Destination "C:\Users\kogun\OneDrive\Documents\RideFlow\RideHailing-Restored" `
          -Recurse

cd "C:\Users\kogun\OneDrive\Documents\RideFlow\RideHailing-Restored"

# Verify .git directory intact
Test-Path .git

# Verify repository health
git fsck

# Re-add remotes if needed
git remote add azure https://citadelcloudmanagement@dev.azure.com/citadelcloudmanagement/RideHailing/_git/RideHailing
```

### 10.5 Rollback Azure DevOps Repository

**If Azure DevOps repository needs to be reset:**

```bash
# Option 1: Delete and recreate (requires admin)
# 1. Go to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/repositories
# 2. Select RideHailing repository
# 3. Click "..." → Delete
# 4. Recreate empty repository
# 5. Re-run migration from Section 4

# Option 2: Force push from backup
cd "C:\Users\kogun\OneDrive\Documents\RideFlow\Ride-Hailing-Platform"

# Ensure local is correct
git fetch origin
git reset --hard origin/main

# Force push to Azure (DESTRUCTIVE!)
git push azure main --force

# Verify
git ls-remote azure
```

### 10.6 Emergency Contact List

| Role | Name | Contact | Responsibility |
|------|------|---------|----------------|
| **Migration Lead** | [NAME] | [EMAIL/PHONE] | Overall migration |
| **DevOps Lead** | [NAME] | [EMAIL/PHONE] | Azure DevOps config |
| **Security Lead** | [NAME] | [EMAIL/PHONE] | Secrets & permissions |
| **Team Lead** | [NAME] | [EMAIL/PHONE] | Team communication |
| **Azure Support** | Microsoft | Azure Portal | Infrastructure issues |

### 10.7 Rollback Decision Matrix

```
START: Issue Detected
  │
  ├─ Can fix in < 30 min?
  │     YES → Fix and continue
  │     NO  ↓
  │
  ├─ Is data lost?
  │     YES → ROLLBACK IMMEDIATELY
  │     NO  ↓
  │
  ├─ Can team access repository?
  │     NO  → Fix permissions (30 min max)
  │     YES ↓
  │
  ├─ Are pipelines critical path?
  │     YES → Use GitHub temporarily
  │     NO  → Continue troubleshooting
  │
  └─ After 2 hours with no resolution?
        → FULL ROLLBACK to GitHub
```

---

## 11. Team Communication

### 11.1 Pre-Migration Announcement (T-48 hours)

**Email Template:**

```
Subject: [ACTION REQUIRED] RideFlow Platform - GitHub to Azure DevOps Migration

Team,

We are migrating our RideFlow platform repository from GitHub to Azure DevOps.

MIGRATION SCHEDULE:
📅 Date: [DATE]
🕐 Time: [START TIME] - [END TIME] EST
⏱️ Duration: ~7.5 hours

WHAT THIS MEANS FOR YOU:

BEFORE MIGRATION (by [DATE/TIME]):
✅ Commit and push ALL local changes to GitHub
✅ Note your current branch name
✅ Note your latest commit SHA: git rev-parse HEAD
✅ Create local backup: git bundle create backup.bundle --all
✅ Verify you have Azure DevOps access: https://dev.azure.com/citadelcloudmanagement

DURING MIGRATION:
⛔ GitHub repository will be READ-ONLY
⛔ Do NOT push to GitHub
⛔ Do NOT create new branches
⛔ Take a break or work on non-code tasks

AFTER MIGRATION:
🔄 Update your local remote URLs (instructions will be sent)
🔄 Or clone fresh from Azure DevOps
✅ Verify your commits are present
✅ Test pushing to new repository

NEW REPOSITORY URLS:
- Repository: https://dev.azure.com/citadelcloudmanagement/_git/RideHailing
- Pipelines: https://dev.azure.com/citadelcloudmanagement/RideHailing/_build
- Boards: https://dev.azure.com/citadelcloudmanagement/RideHailing/_workitems/

NEED HELP?
- Migration guide: [LINK TO THIS DOCUMENT]
- Slack: #ridehailing-devops
- Email: devops@citadelcloudmanagement.com
- Emergency: [PHONE NUMBER]

Questions? Reply to this email.

Thanks,
DevOps Team
```

### 11.2 Migration Day Updates

**Update 1: Migration Started**

```
Subject: [IN PROGRESS] RideFlow Migration - Started

Team,

Migration has started. GitHub is now READ-ONLY.

Status: 🟡 In Progress
Time: [START TIME]
Next Update: +2 hours

Do NOT push to GitHub until further notice.

- DevOps Team
```

**Update 2: Mid-Migration**

```
Subject: [IN PROGRESS] RideFlow Migration - 50% Complete

Team,

Migration progressing smoothly.

Completed:
✅ Repository pushed to Azure DevOps
✅ Branch policies configured
✅ Service connections created

In Progress:
🔄 Pipeline configuration
🔄 Secret migration

Status: 🟡 In Progress (50%)
ETA: +3 hours

- DevOps Team
```

**Update 3: Migration Complete**

```
Subject: [COMPLETE] RideFlow Migration - Action Required

Team,

✅ Migration COMPLETE! Repository is now on Azure DevOps.

NEW REPOSITORY: https://dev.azure.com/citadelcloudmanagement/_git/RideHailing

IMMEDIATE ACTIONS REQUIRED:

Option A: Update Existing Local Repository
```bash
cd /path/to/your/Ride-Hailing-Platform

# Add Azure DevOps remote
git remote add azure https://citadelcloudmanagement@dev.azure.com/citadelcloudmanagement/RideHailing/_git/RideHailing

# Or change origin
git remote set-url origin https://citadelcloudmanagement@dev.azure.com/citadelcloudmanagement/RideHailing/_git/RideHailing

# Verify
git remote -v

# Fetch
git fetch azure
```

Option B: Clone Fresh
```bash
git clone https://citadelcloudmanagement@dev.azure.com/citadelcloudmanagement/RideHailing/_git/RideHailing
```

VERIFICATION:
```bash
# Verify your commits are present
git log --oneline --all

# Verify your latest commit
git log -1
```

AUTHENTICATION:
- You will be prompted for Azure DevOps credentials
- Use your Azure AD account OR
- Generate PAT: https://dev.azure.com/citadelcloudmanagement/_usersSettings/tokens

WHAT'S NEW:
✅ Branch policies enforce code reviews
✅ CI/CD pipelines auto-run on push
✅ Work items integration
✅ Enhanced security scanning

NEED HELP?
- Post-migration guide: [LINK]
- Slack: #ridehailing-devops
- Office hours: [TIME] in [ROOM/CALL]

Thanks for your patience!
DevOps Team
```

### 11.3 Post-Migration Office Hours

**Schedule:**

```
Post-Migration Support Schedule:

Day 1 (Migration Day):
  10:00 AM - 12:00 PM: Dedicated support
  2:00 PM - 4:00 PM: Dedicated support

Day 2-3:
  9:00 AM - 10:00 AM: Office hours
  3:00 PM - 4:00 PM: Office hours

Contact: #ridehailing-devops or devops@citadelcloudmanagement.com
```

### 11.4 Training Session

**Schedule team training:**

```
📚 Azure DevOps Training Session

Date: [1 week after migration]
Time: [TIME]
Duration: 1 hour
Location: [ROOM/ZOOM LINK]

Agenda:
1. Azure Repos overview (10 min)
2. Creating branches and PRs (15 min)
3. CI/CD pipelines (15 min)
4. Work items and boards (10 min)
5. Q&A (10 min)

Recording will be available.

RSVP: [LINK]
```

### 11.5 FAQ Document

Create `MIGRATION-FAQ.md`:

```markdown
# Azure DevOps Migration FAQ

## General Questions

### Q: Why are we migrating?
A: Azure DevOps provides better integration with our Azure infrastructure, enhanced security features, and unified work item tracking.

### Q: What happens to the GitHub repository?
A: It will be archived and kept as read-only backup for 90 days.

### Q: Can I still use Git the same way?
A: Yes! Git commands are identical. Only the remote URL changes.

## Authentication

### Q: How do I authenticate?
A: Use Azure AD credentials or generate a PAT at https://dev.azure.com/citadelcloudmanagement/_usersSettings/tokens

### Q: My push is rejected, what do I do?
A: Verify you have correct permissions and are pushing to the right remote.

## Workflow

### Q: How do I create a pull request?
A: Navigate to Repos → Pull requests → New pull request

### Q: Are branch policies different?
A: Yes, main requires 2 reviewers and passing CI. Develop requires 1 reviewer.

### Q: How do I link commits to work items?
A: Include #[WorkItemID] in commit message. Example: "Fix login bug #1234"

## Troubleshooting

### Q: I can't see the repository
A: Contact devops@citadelcloudmanagement.com to check permissions.

### Q: CI pipeline is failing
A: Check pipeline logs at https://dev.azure.com/citadelcloudmanagement/RideHailing/_build

### Q: I accidentally committed a secret
A: Contact security@citadelcloudmanagement.com immediately!

## More Help

- Documentation: [LINK TO AZURE DEVOPS DOCS]
- Support: #ridehailing-devops
- Email: devops@citadelcloudmanagement.com
```

---

## Appendix A: Quick Reference Commands

### Local Repository Setup

```bash
# Clone from Azure DevOps
git clone https://citadelcloudmanagement@dev.azure.com/citadelcloudmanagement/RideHailing/_git/RideHailing

# Update existing repository
cd /path/to/repository
git remote add azure https://citadelcloudmanagement@dev.azure.com/citadelcloudmanagement/RideHailing/_git/RideHailing
git fetch azure

# Change default remote
git remote set-url origin https://citadelcloudmanagement@dev.azure.com/citadelcloudmanagement/RideHailing/_git/RideHailing
```

### Common Operations

```bash
# Create feature branch
git checkout -b feature/my-feature
git push -u azure feature/my-feature

# Update branch
git pull azure main

# Create PR (via browser)
# Navigate to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_git/RideHailing/pullrequests

# Link work item in commit
git commit -m "Add new feature #123"

# Check CI status
# Navigate to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_build
```

### Troubleshooting

```bash
# Verify remote
git remote -v

# Check authentication
git ls-remote azure

# Reset local branch
git fetch azure
git reset --hard azure/main

# Clean local state
git clean -fdx
```

---

## Appendix B: Migration Timeline (Detailed)

```
PRE-MIGRATION DAY (T-1):
├─ 08:00 - Final team reminder email
├─ 10:00 - Verify all team members committed changes
├─ 14:00 - Create final backups
├─ 16:00 - Set GitHub to read-only (if possible)
└─ 17:00 - Migration team briefing

MIGRATION DAY:
├─ 08:00 - Migration start announcement
├─ 08:15 - Verify local repository state
├─ 08:30 - Create git bundle backup
├─ 08:45 - Add Azure DevOps remote
├─ 09:00 - Push main branch to Azure
│   └─ Expected duration: 5 minutes
├─ 09:15 - Verify git history integrity
├─ 09:30 - Create develop and staging branches
├─ 10:00 - Configure branch policies
│   ├─ Main branch policies
│   ├─ Develop branch policies
│   └─ Staging branch policies
├─ 11:00 - Setup service connections
│   ├─ Azure subscription
│   ├─ Docker registry
│   └─ External services
├─ 12:00 - LUNCH BREAK
├─ 13:00 - Create variable groups
│   ├─ Shared variables
│   ├─ Environment-specific variables
│   └─ Link to Key Vault
├─ 14:00 - Setup Key Vault integration
│   └─ Add all secrets
├─ 15:00 - Create CI/CD pipelines
│   ├─ CI pipeline
│   ├─ Staging CD pipeline
│   └─ Production CD pipeline
├─ 16:00 - Test pipeline execution
├─ 16:30 - Verify team access
├─ 17:00 - Run validation checklist
├─ 17:30 - Send completion announcement
└─ 18:00 - Post-migration monitoring

POST-MIGRATION (T+1):
├─ 09:00 - Office hours start
├─ 09:00-12:00 - Team onboarding support
├─ 14:00-16:00 - Team onboarding support
└─ 17:00 - Day 1 retrospective
```

---

## Appendix C: Checklist Summary

### Pre-Migration Checklist
- [ ] All changes committed and pushed to GitHub
- [ ] Local repository status is clean
- [ ] Backup created (git bundle)
- [ ] Backup created (filesystem)
- [ ] Pre-migration snapshot documented
- [ ] Team notified 48 hours in advance
- [ ] Team confirmed all changes pushed
- [ ] Azure DevOps access verified for all team members
- [ ] GitHub set to read-only (if possible)

### Migration Execution Checklist
- [ ] Azure DevOps repository created/verified empty
- [ ] Git remote added for Azure DevOps
- [ ] Main branch pushed to Azure DevOps
- [ ] All branches pushed (if multiple exist)
- [ ] All tags pushed (if any exist)
- [ ] Git history verified (commit SHAs match)
- [ ] File list verified (all files present)

### Azure DevOps Setup Checklist
- [ ] Branch policies configured for main
- [ ] Branch policies configured for develop
- [ ] Branch policies configured for staging
- [ ] Service connections created
- [ ] Variable groups created
- [ ] Key Vault integration configured
- [ ] Secrets migrated to Key Vault
- [ ] CI pipeline created
- [ ] Staging CD pipeline created
- [ ] Production CD pipeline created
- [ ] Environments created with approvals
- [ ] Team permissions configured

### Post-Migration Validation Checklist
- [ ] Repository accessible via browser
- [ ] All files visible in Azure DevOps
- [ ] Commit history complete (9 commits)
- [ ] Branch policies enforced
- [ ] Test pipeline run successful
- [ ] Test PR creation successful
- [ ] Team members can clone repository
- [ ] Team members can push changes
- [ ] No secrets exposed in repository
- [ ] Clone performance acceptable
- [ ] Push performance acceptable

### Team Communication Checklist
- [ ] Migration complete announcement sent
- [ ] Update instructions provided
- [ ] FAQ document published
- [ ] Office hours scheduled
- [ ] Training session scheduled
- [ ] Support channel monitored

---

## Document Control

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2025-12-02 | DevOps Team | Initial migration blueprint |

**Document Location**: `C:\Users\kogun\OneDrive\Documents\RideFlow\Ride-Hailing-Platform\AZURE-DEVOPS-MIGRATION-BLUEPRINT.md`

**For Questions Contact**:
- Email: devops@citadelcloudmanagement.com
- Slack: #ridehailing-devops
- Repository: https://dev.azure.com/citadelcloudmanagement/_git/RideHailing

---

**END OF MIGRATION BLUEPRINT**
