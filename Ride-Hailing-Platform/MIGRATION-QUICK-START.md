# Azure DevOps Migration - Quick Start Guide

**For**: RideFlow Platform Team
**Date**: December 2025

---

## Before You Start

- [ ] Read full migration blueprint: `AZURE-DEVOPS-MIGRATION-BLUEPRINT.md`
- [ ] Have Azure DevOps access: https://dev.azure.com/citadelcloudmanagement
- [ ] Local changes committed and pushed to GitHub
- [ ] Backup created

---

## Migration Commands (Copy & Paste)

### Step 1: Navigate to Repository

```powershell
cd "C:\Users\kogun\OneDrive\Documents\RideFlow\Ride-Hailing-Platform"
```

### Step 2: Verify Clean State

```powershell
git status
git remote -v
git log --oneline -5
```

**Expected**: Clean working tree, GitHub origin, 9 commits total

### Step 3: Add Azure DevOps Remote

```powershell
git remote add azure https://citadelcloudmanagement@dev.azure.com/citadelcloudmanagement/RideHailing/_git/RideHailing
git remote -v
```

### Step 4: Push to Azure DevOps

```powershell
# Push main branch
git push azure main

# You will be prompted for credentials:
# Username: citadelcloudmanagement
# Password: [YOUR AZURE DEVOPS PAT]
```

### Step 5: Verify Migration

```powershell
# Verify push succeeded
git ls-remote azure

# Compare with GitHub
git fetch origin
git diff origin/main azure/main
# Should be empty (no differences)
```

### Step 6: Create Additional Branches

```powershell
# Create develop branch
git checkout -b develop
git push azure develop

# Create staging branch
git checkout -b staging
git push azure staging

# Return to main
git checkout main
```

---

## Post-Migration (For Team Members)

### Update Existing Local Repository

```bash
cd /path/to/your/Ride-Hailing-Platform

# Add Azure DevOps remote
git remote add azure https://citadelcloudmanagement@dev.azure.com/citadelcloudmanagement/RideHailing/_git/RideHailing

# Or change origin URL
git remote set-url origin https://citadelcloudmanagement@dev.azure.com/citadelcloudmanagement/RideHailing/_git/RideHailing

# Verify
git remote -v
git fetch azure
```

### Clone Fresh from Azure DevOps

```bash
git clone https://citadelcloudmanagement@dev.azure.com/citadelcloudmanagement/RideHailing/_git/RideHailing
cd RideHailing
git log --oneline
```

---

## Azure DevOps URLs

- **Repository**: https://dev.azure.com/citadelcloudmanagement/_git/RideHailing
- **Pipelines**: https://dev.azure.com/citadelcloudmanagement/RideHailing/_build
- **Boards**: https://dev.azure.com/citadelcloudmanagement/RideHailing/_workitems/
- **Generate PAT**: https://dev.azure.com/citadelcloudmanagement/_usersSettings/tokens

---

## Troubleshooting

### Authentication Failed

```powershell
# Generate PAT at: https://dev.azure.com/citadelcloudmanagement/_usersSettings/tokens
# Required scopes: Code (Read, write, & manage)
# Use PAT as password when prompted
```

### Push Rejected

```powershell
# Verify remote URL
git remote -v

# Verify branch name
git branch

# Try again
git push azure main
```

### Can't See Repository in Browser

- Check Azure DevOps access: https://dev.azure.com/citadelcloudmanagement
- Contact: devops@citadelcloudmanagement.com

---

## Need Help?

- **Full Guide**: `AZURE-DEVOPS-MIGRATION-BLUEPRINT.md`
- **Slack**: #ridehailing-devops
- **Email**: devops@citadelcloudmanagement.com
- **Emergency**: [PHONE NUMBER]

---

**Last Updated**: December 2025
