# Pre-Migration Checklist
## RideFlow Platform - GitHub to Azure DevOps Migration

**Migration Date**: ________________
**Migration Lead**: ________________
**Start Time**: ________________

---

## 48 Hours Before Migration

### Team Communication
- [ ] Migration announcement email sent to all team members
- [ ] Slack/Teams channel announcement posted
- [ ] Calendar invite created for migration window
- [ ] Code freeze notification sent
- [ ] Emergency contact list prepared and distributed

### Team Verification
- [ ] All team members acknowledged email
- [ ] All team members confirmed Azure DevOps access
- [ ] All team members confirmed latest changes pushed
- [ ] All team members noted current branch and commit SHA

---

## 24 Hours Before Migration

### Repository Preparation
- [ ] Verified all PRs are merged or documented
- [ ] Verified all branches are documented
- [ ] Verified no critical work in progress
- [ ] GitHub repository status documented

### Backup Preparation
- [ ] Backup destination verified: `C:\Users\kogun\OneDrive\Documents\RideFlow\Backups`
- [ ] Sufficient disk space confirmed (>1GB free)
- [ ] Previous backups archived (if any)

---

## Migration Day - Pre-Start (T-1 hour)

### Local Repository
- [ ] Navigated to: `C:\Users\kogun\OneDrive\Documents\RideFlow\Ride-Hailing-Platform`
- [ ] `git status` shows clean working tree
- [ ] `git remote -v` shows GitHub origin
- [ ] `git log --oneline -5` verified (9 commits total)
- [ ] No uncommitted changes present

### Backup Creation
- [ ] Git bundle created: `repo-backup.bundle`
- [ ] Git bundle verified: `git bundle verify repo-backup.bundle`
- [ ] Filesystem backup created (copy entire directory)
- [ ] Backup integrity verified
- [ ] Backup location documented: _______________________

### Pre-Migration Snapshot
- [ ] Commit history saved: `git log > pre-migration-commits.txt`
- [ ] Branch list saved: `git branch -a > pre-migration-branches.txt`
- [ ] File list saved: `git ls-files > pre-migration-files.txt`
- [ ] Remote configuration saved: `git remote -v > pre-migration-remotes.txt`

### Azure DevOps Verification
- [ ] Can access: https://dev.azure.com/citadelcloudmanagement
- [ ] Can access project: https://dev.azure.com/citadelcloudmanagement/RideHailing
- [ ] Personal Access Token (PAT) generated
- [ ] PAT saved securely
- [ ] PAT tested (Git Credential Manager configured)

### GitHub Status
- [ ] All team members confirmed latest push
- [ ] No pending pull requests
- [ ] Repository set to read-only (if possible)
- [ ] Final commit SHA recorded: _______________________

---

## Migration Execution Checklist

### Phase 1: Add Remote (15 minutes)
- [ ] Started: _______________________
- [ ] Ran: `git remote add azure [URL]`
- [ ] Verified: `git remote -v` shows azure remote
- [ ] Completed: _______________________

### Phase 2: Push to Azure DevOps (15 minutes)
- [ ] Started: _______________________
- [ ] Ran: `git push azure main`
- [ ] Authentication succeeded
- [ ] Push completed successfully
- [ ] Completed: _______________________

### Phase 3: Verification (30 minutes)
- [ ] Started: _______________________
- [ ] Repository visible in browser
- [ ] All 8 files present
- [ ] Commit count correct (9 commits)
- [ ] Latest commit SHA matches: _______________________
- [ ] File count matches
- [ ] No differences: `git diff origin/main azure/main` is empty
- [ ] Completed: _______________________

### Phase 4: Branch Creation (15 minutes)
- [ ] Started: _______________________
- [ ] Created `develop` branch
- [ ] Pushed `develop` to Azure
- [ ] Created `staging` branch
- [ ] Pushed `staging` to Azure
- [ ] Set default branch to `main` in Azure DevOps UI
- [ ] Completed: _______________________

### Phase 5: Azure DevOps Configuration (2 hours)
- [ ] Started: _______________________
- [ ] Branch policy configured for `main`
- [ ] Branch policy configured for `develop`
- [ ] Branch policy configured for `staging`
- [ ] Service connections created
- [ ] Variable groups created
- [ ] Key Vault integration configured
- [ ] Completed: _______________________

### Phase 6: CI/CD Pipeline Setup (2 hours)
- [ ] Started: _______________________
- [ ] CI pipeline created from `azure-pipelines-ci.yml`
- [ ] Staging CD pipeline created
- [ ] Production CD pipeline created
- [ ] Test run of CI pipeline successful
- [ ] Pipeline permissions configured
- [ ] Completed: _______________________

---

## Post-Migration Verification

### Repository Verification
- [ ] Repository accessible at: https://dev.azure.com/citadelcloudmanagement/_git/RideHailing
- [ ] All files visible and readable
- [ ] Commit history complete
- [ ] README.md renders correctly
- [ ] Branch structure correct (main, develop, staging)

### Branch Policy Verification
- [ ] Cannot push directly to `main`
- [ ] Pull request required for `main`
- [ ] Build validation required
- [ ] Minimum reviewers enforced

### Pipeline Verification
- [ ] CI pipeline visible in Pipelines tab
- [ ] CD pipelines visible
- [ ] Pipeline triggered by test commit
- [ ] Pipeline ran successfully
- [ ] Build artifacts published

### Team Access Verification
- [ ] Test team member can view repository
- [ ] Test team member can clone repository
- [ ] Test team member can create branch
- [ ] Test team member can push branch
- [ ] Test team member can create PR

### Performance Verification
- [ ] Clone time acceptable (< 10 seconds)
- [ ] Push time acceptable (< 5 seconds)
- [ ] Browser load time acceptable (< 3 seconds)

---

## Team Notification

### Post-Migration Announcement
- [ ] Migration complete email sent
- [ ] Slack/Teams announcement posted
- [ ] Instructions for updating local repos provided
- [ ] New repository URLs shared
- [ ] Quick start guide shared
- [ ] FAQ document shared

### Support Readiness
- [ ] Office hours scheduled
- [ ] Support channel monitored (#ridehailing-devops)
- [ ] Email monitored (devops@citadelcloudmanagement.com)
- [ ] Training session scheduled

---

## Rollback Decision Points

### After Each Phase, Check:
- [ ] Phase completed successfully
- [ ] No errors encountered
- [ ] Verification passed
- [ ] Team can proceed to next phase

### Rollback Triggered If:
- [ ] Data loss detected
- [ ] Unable to access Azure DevOps
- [ ] Push failures persist
- [ ] Corruption detected
- [ ] Team cannot access repository
- [ ] Critical blocker identified

### Rollback Procedure Ready:
- [ ] Backup location confirmed
- [ ] Rollback commands documented
- [ ] Rollback can be executed in < 30 minutes

---

## Sign-off

### Pre-Migration Sign-off
- [ ] Repository prepared and backed up
- [ ] Azure DevOps access verified
- [ ] Team notified and ready
- [ ] Rollback plan understood

**Signed**: ________________ **Date**: ________ **Time**: ________

### Post-Migration Sign-off
- [ ] Migration completed successfully
- [ ] All verification passed
- [ ] Team notified
- [ ] Monitoring in place

**Signed**: ________________ **Date**: ________ **Time**: ________

---

## Notes / Issues Encountered

```
[Use this space to document any issues, resolutions, or important notes]











```

---

## Contact Information

**Migration Lead**: ________________
**Email**: ________________
**Phone**: ________________

**Azure DevOps Admin**: ________________
**Email**: ________________
**Phone**: ________________

**Emergency Contact**: ________________
**Phone**: ________________

---

**Document Version**: 1.0
**Last Updated**: December 2025
**Reference**: See AZURE-DEVOPS-MIGRATION-BLUEPRINT.md for full details
