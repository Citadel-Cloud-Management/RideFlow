# Branch Policy Configuration Checklist

Use this checklist to verify your branch policy configuration is complete and correct.

## Pre-Configuration Checklist

### Prerequisites Verification

- [ ] Azure DevOps account has access to citadelcloudmanagement organization
- [ ] User is member of RideHailing project
- [ ] User has Project Administrator or Repository Administrator role
- [ ] PowerShell 5.1 or later is installed
- [ ] Internet connection is available
- [ ] Browser is updated (for manual configuration)

### Personal Access Token (PAT)

- [ ] PAT created in Azure DevOps
- [ ] PAT has Code (Read & Write) scope
- [ ] PAT has Build (Read) scope
- [ ] PAT has Project and Team (Read) scope
- [ ] PAT expiration date is noted (90 days recommended)
- [ ] PAT is stored securely
- [ ] PAT is not committed to source control

---

## Configuration Execution Checklist

### Option A: Automated Configuration (PowerShell Script)

#### Pre-Execution
- [ ] Downloaded or located `configure-branch-policies.ps1`
- [ ] Script location: `C:/Users/kogun/OneDrive/Documents/RideFlow/scripts/`
- [ ] PAT token is available and valid
- [ ] PowerShell execution policy allows script execution
- [ ] Opened PowerShell as regular user (not necessarily admin)

#### Execution
- [ ] Navigated to scripts directory
- [ ] Executed script with PAT parameter
- [ ] Script started without errors
- [ ] Script retrieved repository ID successfully
- [ ] Script found build definitions (or noted none found)
- [ ] Script removed existing policies (if any)
- [ ] Script created MAIN branch policies (5-6 policies)
- [ ] Script created DEVELOP branch policies (2-3 policies)
- [ ] Script completed with success message
- [ ] Script displayed summary of created policies

#### Post-Execution
- [ ] Script output saved or copied for reference
- [ ] No error messages displayed
- [ ] Completion message showed correct URL
- [ ] Total execution time was reasonable (< 2 minutes)

### Option B: Manual Configuration (UI)

#### MAIN Branch Configuration
- [ ] Navigated to repository settings
- [ ] Selected Policies tab
- [ ] Selected main branch
- [ ] Added Minimum Reviewers policy (2 reviewers)
  - [ ] Set to 2 reviewers
  - [ ] Unchecked "Allow requestors to approve"
  - [ ] Checked "Prohibit most recent pusher"
  - [ ] Checked "Reset votes on new changes"
  - [ ] Set to Required
- [ ] Added Work Item Linking policy
  - [ ] Set to Required
- [ ] Added Comment Resolution policy
  - [ ] Set to Required
- [ ] Added Build Validation policy
  - [ ] Selected CI build pipeline
  - [ ] Set trigger to Automatic
  - [ ] Set to Required
  - [ ] Set expiration to 12 hours
  - [ ] Named appropriately
- [ ] Added Merge Strategy policy
  - [ ] Enabled Squash merge only
  - [ ] Disabled all other merge types
- [ ] Saved all policies

#### DEVELOP Branch Configuration
- [ ] Navigated to repository settings
- [ ] Selected Policies tab
- [ ] Selected develop branch
- [ ] Added Minimum Reviewers policy (1 reviewer)
  - [ ] Set to 1 reviewer
  - [ ] Unchecked "Allow requestors to approve"
  - [ ] Checked "Prohibit most recent pusher"
  - [ ] Checked "Reset votes on new changes"
  - [ ] Set to Required
- [ ] Added Build Validation policy
  - [ ] Selected CI build pipeline
  - [ ] Set trigger to Automatic
  - [ ] Set to Required
  - [ ] Set expiration to 12 hours
  - [ ] Named appropriately
- [ ] Added Merge Strategy policy
  - [ ] Enabled Squash merge
  - [ ] Enabled Basic merge
  - [ ] Disabled Rebase options
- [ ] Saved all policies

---

## Verification Checklist

### Visual Verification (UI)

#### MAIN Branch Policies
- [ ] Navigate to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/repositories?repo=RideHailing&_a=policiesMid
- [ ] Select main branch from dropdown
- [ ] Verify policies display:
  - [ ] Minimum 2 reviewers (Required, green checkmark)
  - [ ] Work item linking (Required, green checkmark)
  - [ ] Comment resolution (Required, green checkmark)
  - [ ] Build validation (Required, shows pipeline name)
  - [ ] Merge strategy (Shows "Squash merge")
- [ ] No error indicators visible
- [ ] All policies show "Enabled" status

#### DEVELOP Branch Policies
- [ ] Navigate to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/repositories?repo=RideHailing&_a=policiesMid
- [ ] Select develop branch from dropdown
- [ ] Verify policies display:
  - [ ] Minimum 1 reviewer (Required, green checkmark)
  - [ ] Build validation (Required, shows pipeline name)
  - [ ] Merge strategy (Shows "Merge or Squash")
- [ ] No error indicators visible
- [ ] All policies show "Enabled" status

### Functional Verification (Testing)

#### Test PR to MAIN Branch
- [ ] Created test feature branch from main
- [ ] Made test change (added test file)
- [ ] Committed and pushed test change
- [ ] Created pull request targeting main branch
- [ ] Verified PR shows policy requirements:
  - [ ] Shows "2 reviewers required" (failing)
  - [ ] Shows "Work item required" (failing)
  - [ ] Shows "Build validation" (pending or running)
  - [ ] Complete button is disabled
- [ ] Added 1 reviewer:
  - [ ] Still shows "1 of 2 reviewers"
  - [ ] Complete button still disabled
- [ ] Added 2nd reviewer:
  - [ ] Shows "0 of 2 approved" or similar
- [ ] Linked work item:
  - [ ] Work item policy satisfied
  - [ ] Green checkmark appears
- [ ] Added test comment:
  - [ ] Comment appears in conversation
- [ ] Tried to complete PR:
  - [ ] Cannot complete without resolving comment
  - [ ] Comment resolution required shows
- [ ] Resolved comment:
  - [ ] Comment resolution policy satisfied
- [ ] Waited for build:
  - [ ] Build completed (pass or fail noted)
  - [ ] If passed, build policy satisfied
- [ ] Got approvals from 2 reviewers:
  - [ ] Both reviewers approved
  - [ ] Reviewer policy satisfied
- [ ] Clicked Complete:
  - [ ] Only "Squash commit" option available
  - [ ] Other merge options not shown/disabled
- [ ] Abandoned test PR (did not actually merge)
- [ ] Deleted test branch

#### Test PR to DEVELOP Branch
- [ ] Created test feature branch from develop
- [ ] Made test change (added test file)
- [ ] Committed and pushed test change
- [ ] Created pull request targeting develop branch
- [ ] Verified PR shows policy requirements:
  - [ ] Shows "1 reviewer required" (failing)
  - [ ] Shows "Build validation" (pending or running)
  - [ ] Complete button is disabled
- [ ] Added 1 reviewer:
  - [ ] Shows "0 of 1 approved" or similar
- [ ] Waited for build:
  - [ ] Build completed (pass or fail noted)
  - [ ] If passed, build policy satisfied
- [ ] Got approval from 1 reviewer:
  - [ ] Reviewer approved
  - [ ] Reviewer policy satisfied
- [ ] Clicked Complete:
  - [ ] Both "Merge commit" and "Squash commit" options available
  - [ ] Can choose either option
- [ ] Abandoned test PR (did not actually merge)
- [ ] Deleted test branch

### Policy Behavior Verification

#### Vote Reset on Push
- [ ] Created test PR
- [ ] Got approval from reviewer(s)
- [ ] Pushed new commit to PR branch
- [ ] Verified approvals were reset
- [ ] Reviewer count returned to 0
- [ ] Complete button disabled again
- [ ] Abandoned test PR

#### Self-Approval Prevention
- [ ] Created test PR with your own commits
- [ ] Attempted to approve own PR
- [ ] Verified cannot approve own changes
- [ ] Or approval doesn't count toward minimum
- [ ] Abandoned test PR

#### Recent Pusher Prevention
- [ ] Created test PR
- [ ] Had another user push changes to PR branch
- [ ] Verified that user cannot approve PR
- [ ] Or their approval doesn't count
- [ ] Abandoned test PR

---

## Documentation Verification Checklist

### File Existence
- [ ] `configure-branch-policies.ps1` exists and is readable
- [ ] `BRANCH_POLICY_DOCUMENTATION.md` exists and is readable
- [ ] `BRANCH_POLICY_QUICK_REFERENCE.md` exists and is readable
- [ ] `AZURE_DEVOPS_UI_NAVIGATION_GUIDE.md` exists and is readable
- [ ] `README.md` exists in scripts directory
- [ ] `BRANCH_POLICY_CONFIGURATION_SUMMARY.md` exists in root
- [ ] `CONFIGURATION_CHECKLIST.md` (this file) exists

### Documentation Review
- [ ] Read through README.md for overview
- [ ] Reviewed BRANCH_POLICY_QUICK_REFERENCE.md for quick commands
- [ ] Skimmed BRANCH_POLICY_DOCUMENTATION.md for detailed info
- [ ] Noted location of AZURE_DEVOPS_UI_NAVIGATION_GUIDE.md for UI help
- [ ] Bookmarked key sections for future reference

---

## Team Communication Checklist

### Announcement Preparation
- [ ] Drafted team announcement about new branch policies
- [ ] Included link to documentation
- [ ] Explained reason for policies
- [ ] Provided timeline for enforcement
- [ ] Identified key contact for questions

### Training and Onboarding
- [ ] Scheduled team meeting to discuss policies
- [ ] Prepared demo of PR workflow
- [ ] Shared documentation links with team
- [ ] Created FAQ document (optional)
- [ ] Designated policy champions/advocates

### Communication Channels
- [ ] Posted announcement in team chat/channel
- [ ] Sent email to all developers
- [ ] Updated team wiki/confluence
- [ ] Added to onboarding documentation
- [ ] Created pinned message in relevant channels

---

## Ongoing Maintenance Checklist

### Weekly Tasks
- [ ] Review PRs blocked by policies
- [ ] Check for policy-related questions
- [ ] Monitor build validation pass rates
- [ ] Address any policy issues

### Monthly Tasks
- [ ] Review policy effectiveness metrics
- [ ] Gather team feedback on policies
- [ ] Check for abandoned PRs
- [ ] Update documentation if needed
- [ ] Review and rotate PAT if needed

### Quarterly Tasks
- [ ] Audit all branch policies
- [ ] Review policy compliance rates
- [ ] Assess need for policy adjustments
- [ ] Update team training materials
- [ ] Plan policy improvements

---

## Troubleshooting Checklist

### If Script Fails

#### Authentication Issues
- [ ] Verified PAT is not expired
- [ ] Checked PAT has correct scopes
- [ ] Tried creating new PAT
- [ ] Verified organization name is correct
- [ ] Checked spelling of project/repository names

#### Permission Issues
- [ ] Verified user role in project
- [ ] Checked repository-specific permissions
- [ ] Confirmed with project administrator
- [ ] Reviewed Azure DevOps audit logs

#### Connection Issues
- [ ] Verified internet connectivity
- [ ] Checked Azure DevOps service status
- [ ] Tried from different network
- [ ] Checked firewall/proxy settings

#### Script Errors
- [ ] Read error message carefully
- [ ] Checked script output for details
- [ ] Reviewed troubleshooting section in docs
- [ ] Searched error message online
- [ ] Attempted manual configuration as fallback

### If Policies Not Working

#### Policy Not Enforcing
- [ ] Verified policy is enabled (not just created)
- [ ] Checked policy is set to "Required" not "Optional"
- [ ] Confirmed branch name is correct (case-sensitive)
- [ ] Refreshed browser cache
- [ ] Tried different browser

#### Build Validation Not Triggering
- [ ] Verified build pipeline exists and is enabled
- [ ] Checked build trigger configuration
- [ ] Confirmed build pipeline has required permissions
- [ ] Reviewed build queue for stuck builds
- [ ] Checked build agent availability

#### Cannot Complete PR Despite Satisfying Policies
- [ ] Verified all policies show green checkmarks
- [ ] Checked for hidden policies or requirements
- [ ] Confirmed merge conflict is resolved
- [ ] Verified target branch is correct
- [ ] Refreshed PR page
- [ ] Checked browser console for errors

---

## Rollback Checklist

### If Policies Need to be Removed

#### Via Script
- [ ] Backed up current policy configuration
- [ ] Modified script to remove policies
- [ ] Tested on develop branch first
- [ ] Verified policies removed
- [ ] Documented reason for removal

#### Via UI
- [ ] Navigated to branch policies page
- [ ] Selected policy to remove
- [ ] Clicked Delete icon
- [ ] Confirmed deletion
- [ ] Verified policy removed
- [ ] Repeated for all policies if needed

#### Via API
- [ ] Retrieved policy IDs
- [ ] Used DELETE endpoint for each policy
- [ ] Verified successful deletion
- [ ] Documented removal

---

## Success Criteria

Configuration is successful when ALL of the following are true:

### MAIN Branch
- [ ] Requires exactly 2 reviewers
- [ ] Requires linked work items
- [ ] Requires comment resolution
- [ ] Requires passing build
- [ ] Only allows squash merge
- [ ] Resets votes on new changes
- [ ] Prevents self-approval
- [ ] Prevents recent pusher approval

### DEVELOP Branch
- [ ] Requires exactly 1 reviewer
- [ ] Requires passing build
- [ ] Allows merge or squash (both options)
- [ ] Resets votes on new changes
- [ ] Prevents self-approval
- [ ] Prevents recent pusher approval

### General
- [ ] Policies visible in UI
- [ ] Policies enforce on test PRs
- [ ] Team is informed
- [ ] Documentation is accessible
- [ ] No critical errors or warnings
- [ ] Build validation works correctly
- [ ] PR workflow functions as expected

---

## Sign-off

### Configuration Completed By
- **Name**: _______________________________
- **Date**: _______________________________
- **Time**: _______________________________
- **Method Used**: [ ] Automated Script  [ ] Manual UI

### Verification Completed By
- **Name**: _______________________________
- **Date**: _______________________________
- **Test PRs Created**: [ ] MAIN  [ ] DEVELOP
- **All Policies Working**: [ ] Yes  [ ] No (explain below)

### Issues Encountered
_____________________________________________________________________________
_____________________________________________________________________________
_____________________________________________________________________________

### Resolution
_____________________________________________________________________________
_____________________________________________________________________________
_____________________________________________________________________________

### Additional Notes
_____________________________________________________________________________
_____________________________________________________________________________
_____________________________________________________________________________

---

## Appendix: Quick Command Reference

### PowerShell Script Execution
```powershell
# Navigate to scripts directory
cd C:\Users\kogun\OneDrive\Documents\RideFlow\scripts

# Execute with PAT
.\configure-branch-policies.ps1 -PersonalAccessToken "your-pat"
```

### Git Commands for Testing
```bash
# Create test branch
git checkout main
git checkout -b test-branch
echo "test" > test.txt
git add test.txt
git commit -m "test: policy verification"
git push origin test-branch

# Clean up
git checkout main
git push origin --delete test-branch
git branch -d test-branch
```

### Direct URLs
- **Repository Settings**: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/repositories
- **Branch Policies**: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/repositories?repo=RideHailing&_a=policiesMid
- **Pull Requests**: https://dev.azure.com/citadelcloudmanagement/RideHailing/_git/RideHailing/pullrequests
- **Pipelines**: https://dev.azure.com/citadelcloudmanagement/RideHailing/_build

---

**Checklist Version**: 1.0
**Last Updated**: 2025-12-02

This checklist should be completed each time branch policies are configured or updated.
Keep a copy of completed checklists for audit purposes.
