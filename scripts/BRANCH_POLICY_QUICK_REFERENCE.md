# Branch Policy Quick Reference Guide

## Quick Links

- **Repository Settings**: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/repositories
- **Branch Policies**: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/repositories?repo=RideHailing&_a=policiesMid
- **Pull Requests**: https://dev.azure.com/citadelcloudmanagement/RideHailing/_git/RideHailing/pullrequests
- **Pipelines**: https://dev.azure.com/citadelcloudmanagement/RideHailing/_build

---

## Policy Summary

### MAIN Branch (Production)

| Policy | Setting |
|--------|---------|
| Min Reviewers | 2 required |
| Creator Vote | No |
| Reset on Push | Yes |
| Comment Resolution | Required |
| Work Item Link | Required |
| Build Validation | CI must pass |
| Merge Type | Squash only |

### DEVELOP Branch (Integration)

| Policy | Setting |
|--------|---------|
| Min Reviewers | 1 required |
| Creator Vote | No |
| Reset on Push | Yes |
| Build Validation | CI must pass |
| Merge Type | Merge or Squash |

---

## Quick Start: Using PowerShell Script

```powershell
# 1. Navigate to scripts directory
cd C:\Users\kogun\OneDrive\Documents\RideFlow\scripts

# 2. Run the script (replace with your PAT)
.\configure-branch-policies.ps1 -PersonalAccessToken "your-pat-here"
```

---

## Quick Start: Manual Configuration

### Prerequisites
1. Navigate to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/repositories
2. Select **RideHailing** repository
3. Click **Policies** tab
4. Select the branch (main or develop)

### MAIN Branch Setup (5 steps)

1. **Minimum Reviewers**
   - Add policy: 2 reviewers
   - Uncheck "Allow requestors to approve"
   - Check "Reset votes on new changes"

2. **Work Item Linking**
   - Add policy: Required

3. **Comment Resolution**
   - Add policy: Required

4. **Build Validation**
   - Add policy: Select CI pipeline
   - Set to Required

5. **Merge Strategy**
   - Add policy: Squash only

### DEVELOP Branch Setup (3 steps)

1. **Minimum Reviewers**
   - Add policy: 1 reviewer
   - Uncheck "Allow requestors to approve"
   - Check "Reset votes on new changes"

2. **Build Validation**
   - Add policy: Select CI pipeline
   - Set to Required

3. **Merge Strategy**
   - Add policy: Merge and Squash

---

## Creating a Personal Access Token (PAT)

1. Go to: https://dev.azure.com/citadelcloudmanagement
2. Click profile picture > **User settings** > **Personal access tokens**
3. Click **+ New Token**
4. Configure:
   - Name: "Branch Policy Configuration"
   - Expiration: 90 days
   - Scopes: Custom
     - Code: Read & Write
     - Build: Read
     - Project and Team: Read
5. Click **Create** and copy token immediately

---

## PR Workflow Checklist

### For PRs to MAIN

- [ ] Create feature branch from main
- [ ] Make changes and commit
- [ ] Push to remote
- [ ] Create PR with description
- [ ] Link work items (required)
- [ ] Add 2 reviewers (required)
- [ ] Wait for CI build to pass (required)
- [ ] Address review comments
- [ ] Resolve all comments (required)
- [ ] Get 2 approvals
- [ ] Complete with squash merge

### For PRs to DEVELOP

- [ ] Create feature branch from develop
- [ ] Make changes and commit
- [ ] Push to remote
- [ ] Create PR with description
- [ ] Add 1 reviewer (required)
- [ ] Wait for CI build to pass (required)
- [ ] Get 1 approval
- [ ] Complete with merge or squash

---

## Common Commands

### Git Workflow
```bash
# Start feature
git checkout main  # or develop
git pull origin main
git checkout -b feature/my-feature

# Make changes
git add .
git commit -m "feat: description"
git push origin feature/my-feature

# Update from main
git checkout main
git pull origin main
git checkout feature/my-feature
git merge main
```

### PowerShell Script Parameters
```powershell
# Default usage
.\configure-branch-policies.ps1 -PersonalAccessToken "pat-token"

# Custom organization
.\configure-branch-policies.ps1 `
    -Organization "org-name" `
    -Project "project-name" `
    -Repository "repo-name" `
    -PersonalAccessToken "pat-token"

# Using environment variable
$env:AZURE_DEVOPS_PAT = "pat-token"
.\configure-branch-policies.ps1 -PersonalAccessToken $env:AZURE_DEVOPS_PAT
```

---

## Troubleshooting Quick Fixes

### Issue: "401 Unauthorized"
**Fix**: Check PAT expiration and scopes

### Issue: "404 Not Found"
**Fix**: Verify organization/project/repository names

### Issue: Build not triggering
**Fix**: Check build trigger configuration and policy settings

### Issue: Cannot complete PR
**Fix**: Verify all policies are satisfied:
- Required approvals received
- Comments resolved (if required)
- Work items linked (if required)
- Build passed

### Issue: Votes reset
**Fix**: This is expected when "Reset on push" is enabled. Request re-approval.

---

## Policy Type IDs (for API)

| Policy | Type ID |
|--------|---------|
| Minimum reviewers | fa4e907d-c16b-4a4c-9dfa-4906e5d171dd |
| Comment resolution | c6a1889d-b943-4856-b76f-9e46bb6b0df2 |
| Work item linking | 40e92b44-2fe1-4dd6-b3d8-74a9c21d0c6e |
| Build validation | 0609b952-1397-4640-95ec-e00a01b2c241 |
| Merge strategy | fa4e907d-c16b-4a4c-9dfa-4916e5d171ab |
| Required reviewers | fd2167ab-b0be-447a-8ec8-39368250530e |

---

## Files in This Package

1. **configure-branch-policies.ps1** - Automated configuration script
2. **BRANCH_POLICY_DOCUMENTATION.md** - Complete documentation
3. **BRANCH_POLICY_QUICK_REFERENCE.md** - This file (quick reference)

---

## Support

For detailed information, see: `BRANCH_POLICY_DOCUMENTATION.md`

For issues:
1. Create work item in Azure Boards
2. Tag: "DevOps" and "Branch-Policy"
3. Assign to DevOps team

---

**Last Updated**: 2025-12-02
