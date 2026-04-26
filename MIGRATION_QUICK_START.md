# Quick Start: GitHub to Azure DevOps Migration
## RideFlow Ride-Hailing-Platform

**READ THIS FIRST:** This is a condensed version. See `GIT_MIGRATION_ANALYSIS_REPORT.md` for comprehensive details.

---

## Pre-Flight Checklist

- [ ] Azure DevOps organization created
- [ ] RideFlow project created in Azure DevOps
- [ ] Ride-Hailing-Platform repository created in Azure DevOps
- [ ] Azure DevOps Personal Access Token (PAT) generated
- [ ] Git Credential Manager installed
- [ ] Backup of repository created

---

## 5-Minute Migration (Windows)

### Step 1: Backup (30 seconds)

```powershell
cd "C:\Users\kogun\OneDrive\Documents\RideFlow"
$BackupName = "Ride-Hailing-Platform-backup-$(Get-Date -Format 'yyyyMMdd-HHmmss').zip"
Compress-Archive -Path "Ride-Hailing-Platform" -DestinationPath $BackupName
Write-Host "Backup: $BackupName" -ForegroundColor Green
```

### Step 2: Add Azure Remote (30 seconds)

Replace `[YOUR-ORG]` with your Azure DevOps organization name:

```bash
cd "C:\Users\kogun\OneDrive\Documents\RideFlow\Ride-Hailing-Platform"

git remote add azure https://[YOUR-ORG]@dev.azure.com/[YOUR-ORG]/RideFlow/_git/Ride-Hailing-Platform

git remote -v
```

### Step 3: Push to Azure DevOps (2 minutes)

```bash
# Push main branch with full history
git push azure main

# Push all branches (just main in this case)
git push azure --all

# Push all tags (none currently)
git push azure --tags

# Set Azure as upstream
git branch --set-upstream-to=azure/main main
```

### Step 4: Create Develop Branch (1 minute)

```bash
git checkout -b develop
git push azure develop
git branch --set-upstream-to=azure/develop develop
git checkout main
```

### Step 5: Verify (30 seconds)

```bash
# Check all 9 commits are there
git log azure/main --oneline

# Verify branch setup
git branch -vv

# Should show:
#   develop [azure/develop] ...
# * main    [azure/main] ...
```

### Step 6: Add .gitignore (30 seconds)

```bash
curl -o .gitignore https://raw.githubusercontent.com/github/gitignore/main/Node.gitignore

git add .gitignore
git commit -m "Add .gitignore for future development"
git push azure main
```

---

## Verification Checklist

Navigate to Azure DevOps web UI:

- [ ] All 9 commits visible in Azure DevOps
- [ ] Commit hashes match: a22dc6c (latest)
- [ ] Author: Citadel <citadelcloudmanagement@gmail.com>
- [ ] All 8 files visible in Files tab
- [ ] Both main and develop branches exist
- [ ] Can clone from Azure DevOps URL

---

## Azure DevOps Configuration (5 minutes)

### Configure Branch Policies

1. Navigate to: **Repos** > **Branches**
2. Click **...** next to **main** > **Branch policies**
3. Enable:
   - ✅ Require minimum 1 reviewer
   - ✅ Check for linked work items
   - ✅ Check for comment resolution
4. Click **Save**

### Set Default Branch

1. Navigate to: **Project Settings** > **Repositories** > **Ride-Hailing-Platform**
2. Set **Default branch:** main
3. Click **Save**

---

## Team Communication Template

Copy and send to your team:

```
Subject: Repository Migration Complete - Update Your Git Remote

Team,

The Ride-Hailing-Platform repository has been migrated to Azure DevOps.

NEW REPOSITORY URL:
https://dev.azure.com/[YOUR-ORG]/RideFlow/_git/Ride-Hailing-Platform

ACTION REQUIRED - Update Your Local Repository:

1. Open terminal in your local repository
2. Run these commands:

   cd path/to/Ride-Hailing-Platform
   git remote add azure https://[YOUR-ORG]@dev.azure.com/[YOUR-ORG]/RideFlow/_git/Ride-Hailing-Platform
   git fetch azure
   git branch --set-upstream-to=azure/main main

3. Verify:

   git remote -v
   git branch -vv

IMPORTANT:
- Push future commits to Azure DevOps (git push azure main)
- GitHub repository will be archived
- Use Azure DevOps for all pull requests

Questions? Contact: [YOUR-CONTACT]
```

---

## Remote Management Options

### Option 1: Keep Both Remotes (Initial)

```bash
# Current setup after migration
git remote -v
# origin  https://github.com/oks-citadel/Ride-Hailing-Platform.git
# azure   https://dev.azure.com/.../Ride-Hailing-Platform.git

# Push to both
git push origin main
git push azure main
```

### Option 2: Azure DevOps Only (Recommended)

```bash
# After team transition complete (Week 2-3)
git remote rename origin github-archive
git remote rename azure origin

# Or remove GitHub entirely
git remote remove origin
git remote rename azure origin

# Verify
git remote -v
# origin  https://dev.azure.com/.../Ride-Hailing-Platform.git
```

---

## GitHub Archive Steps (Week 3)

1. Navigate to GitHub repository
2. Settings > General > Danger Zone
3. Click "Archive this repository"
4. Confirm

**Add Notice to README:**

```markdown
## ⚠️ Repository Archived

This repository has been migrated to Azure DevOps.

New Location: https://dev.azure.com/[YOUR-ORG]/RideFlow/_git/Ride-Hailing-Platform
Migration Date: December 2, 2025
```

---

## Troubleshooting

### Can't Push to Azure DevOps

**Error:** Authentication failed

**Solution:**
```bash
# Install Git Credential Manager
winget install Microsoft.GitCredentialManager

# Clear cached credentials
git credential-manager clear

# Try push again (will prompt for credentials)
git push azure main

# Use Personal Access Token as password
# Generate at: Azure DevOps > User Settings > Personal access tokens
# Scope: Code (Read & Write)
```

### Branch Policy Blocks Push

**Error:** TF401019: The Git repository operation failed

**Solution:**
```bash
# This is expected! Create feature branch and pull request instead
git checkout -b feature/my-update develop
git push azure feature/my-update

# Create PR in Azure DevOps web UI
```

### Commits Missing

**Error:** Only some commits appear in Azure DevOps

**Solution:**
```bash
# Verify all commits locally
git log --oneline --all

# Push all branches again
git push azure --all --force

# Verify remotely
git ls-remote azure
```

---

## Key URLs (Replace [YOUR-ORG])

| Resource | URL |
|----------|-----|
| Azure DevOps Project | https://dev.azure.com/[YOUR-ORG]/RideFlow |
| Repository Home | https://dev.azure.com/[YOUR-ORG]/RideFlow/_git/Ride-Hailing-Platform |
| Branches | https://dev.azure.com/[YOUR-ORG]/RideFlow/_git/Ride-Hailing-Platform/branches |
| Pull Requests | https://dev.azure.com/[YOUR-ORG]/RideFlow/_git/Ride-Hailing-Platform/pullrequests |
| Commits | https://dev.azure.com/[YOUR-ORG]/RideFlow/_git/Ride-Hailing-Platform/commits |

---

## Emergency Rollback

If something goes wrong:

```bash
# Remove Azure remote
git remote remove azure

# Reset tracking to GitHub
git branch --set-upstream-to=origin/main main

# Restore from backup
cd "C:\Users\kogun\OneDrive\Documents\RideFlow"
Expand-Archive -Path "Ride-Hailing-Platform-backup-*.zip" -DestinationPath "Ride-Hailing-Platform-restored"
```

---

## Success Criteria

Migration is successful when:

- ✅ All 9 commits in Azure DevOps
- ✅ Commit hash a22dc6c is HEAD of main
- ✅ All 8 documentation files accessible
- ✅ Team members can clone and push
- ✅ Branch policies working
- ✅ Pull requests functional
- ✅ No data loss or corruption

---

## Timeline

| Day | Task | Duration |
|-----|------|----------|
| Day 1 | Execute migration | 10 minutes |
| Day 1 | Configure Azure DevOps | 15 minutes |
| Day 1 | Team communication | 5 minutes |
| Day 2-5 | Team adoption | Async |
| Week 2 | Verify adoption | 30 minutes |
| Week 3 | Archive GitHub | 5 minutes |

**Total Active Time:** ~35 minutes
**Total Calendar Time:** 3 weeks

---

## Next Steps

1. ✅ Complete migration (5 minutes)
2. ✅ Configure branch policies (5 minutes)
3. ✅ Notify team members (send email)
4. ⏳ Wait for team adoption (3-5 days)
5. ⏳ Archive GitHub (Week 3)

---

## Support

**Full Documentation:** See `GIT_MIGRATION_ANALYSIS_REPORT.md`

**Azure DevOps Support:**
- Docs: https://docs.microsoft.com/azure/devops/repos/git/
- Q&A: https://aka.ms/azuredevops/qa
- Support: https://developercommunity.visualstudio.com/

**Internal Contact:** [YOUR-CONTACT-INFO]

---

## Migration Script (Copy-Paste)

```bash
#!/bin/bash
# Quick migration script - adjust YOUR-ORG

AZURE_ORG="YOUR-ORG"
AZURE_URL="https://${AZURE_ORG}@dev.azure.com/${AZURE_ORG}/RideFlow/_git/Ride-Hailing-Platform"

cd "C:\Users\kogun\OneDrive\Documents\RideFlow\Ride-Hailing-Platform"

echo "Adding Azure remote..."
git remote add azure "$AZURE_URL"

echo "Pushing to Azure DevOps..."
git push azure main
git push azure --all
git push azure --tags

echo "Setting upstream..."
git branch --set-upstream-to=azure/main main

echo "Creating develop branch..."
git checkout -b develop
git push azure develop
git branch --set-upstream-to=azure/develop develop
git checkout main

echo "Verification:"
git log azure/main --oneline -5
git branch -vv

echo ""
echo "Migration complete!"
echo "Azure DevOps: https://dev.azure.com/${AZURE_ORG}/RideFlow/_git/Ride-Hailing-Platform"
```

---

**Last Updated:** December 2, 2025
**Version:** 1.0
**Status:** Ready for execution
