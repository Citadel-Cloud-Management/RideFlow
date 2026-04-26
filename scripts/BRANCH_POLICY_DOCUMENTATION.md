# Azure DevOps Branch Policy Configuration Guide

## Table of Contents
1. [Overview](#overview)
2. [Prerequisites](#prerequisites)
3. [Branch Policy Configurations](#branch-policy-configurations)
4. [Manual Configuration via UI](#manual-configuration-via-ui)
5. [Automated Configuration via PowerShell](#automated-configuration-via-powershell)
6. [Policy Details](#policy-details)
7. [Troubleshooting](#troubleshooting)

---

## Overview

This document provides comprehensive guidance for configuring branch policies in Azure DevOps for the RideHailing repository. Branch policies ensure code quality, enforce review processes, and maintain project standards.

### Target Repository
- **Organization**: citadelcloudmanagement
- **Project**: RideHailing
- **Repository**: RideHailing
- **Repository Settings URL**: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/repositories

### Protected Branches
1. **main** - Production branch (strict policies)
2. **develop** - Integration branch (moderate policies)

---

## Prerequisites

### For Manual Configuration
- Azure DevOps account with appropriate permissions
- Project Administrator or Repository Administrator role
- Access to the RideHailing project

### For Automated Configuration (PowerShell Script)
- PowerShell 5.1 or later
- Azure DevOps Personal Access Token (PAT) with the following scopes:
  - **Code (Read & Write)** - Required for repository policies
  - **Build (Read)** - Required for build validation policies
  - **Project and Team (Read)** - Required for reviewer configuration

### Creating a Personal Access Token (PAT)

1. Navigate to Azure DevOps: https://dev.azure.com/citadelcloudmanagement
2. Click on your profile picture (top right) > **User settings** > **Personal access tokens**
3. Click **+ New Token**
4. Configure the token:
   - **Name**: Branch Policy Configuration
   - **Organization**: citadelcloudmanagement
   - **Expiration**: Set as needed (90 days recommended)
   - **Scopes**: Custom defined
     - Code: Read & Write
     - Build: Read
     - Project and Team: Read
5. Click **Create**
6. **IMPORTANT**: Copy the token immediately and store it securely

---

## Branch Policy Configurations

### MAIN Branch Policies (Production)

The main branch requires the most stringent policies to protect production code:

| Policy | Configuration | Purpose |
|--------|--------------|---------|
| **Minimum Reviewers** | 2 reviewers required | Ensures thorough code review |
| **Creator Vote** | Does not count | Prevents self-approval |
| **Reset Votes** | Yes - on new changes | Ensures reviewers see latest code |
| **Comment Resolution** | Required | All comments must be addressed |
| **Work Item Linking** | Required | Ensures traceability to requirements |
| **Build Validation** | CI must pass | Prevents breaking changes |
| **Merge Strategy** | Squash merge only | Maintains clean commit history |
| **Required Reviewers** | Optional - can be configured | Ensures specific team members review |

### DEVELOP Branch Policies (Integration)

The develop branch has moderate policies for faster integration:

| Policy | Configuration | Purpose |
|--------|--------------|---------|
| **Minimum Reviewers** | 1 reviewer required | Ensures code review |
| **Creator Vote** | Does not count | Prevents self-approval |
| **Reset Votes** | Yes - on new changes | Ensures reviewers see latest code |
| **Build Validation** | CI must pass | Prevents breaking changes |
| **Merge Strategy** | Merge & Squash allowed | Flexibility in merge approach |
| **Comment Resolution** | Not required | Allows faster iterations |
| **Work Item Linking** | Not required | More flexible workflow |

---

## Manual Configuration via UI

### Accessing Branch Policies

1. **Navigate to Repository Settings**
   - Go to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/repositories
   - Or follow these steps:
     - Open Azure DevOps
     - Navigate to the RideHailing project
     - Click **Project Settings** (bottom left)
     - Under **Repos**, click **Repositories**
     - Select the **RideHailing** repository
     - Click **Policies** tab

2. **Select Branch**
   - In the Policies tab, you'll see a list of branches
   - Find **main** or **develop** branch
   - Click the **+** icon or branch name to configure policies

### Step-by-Step Policy Configuration

#### 1. Minimum Number of Reviewers

**For MAIN branch:**
1. Click **Add policy** under "Require a minimum number of reviewers"
2. Configure:
   - **Minimum number of reviewers**: 2
   - **Allow requestors to approve their own changes**: Unchecked
   - **Prohibit the most recent pusher from approving their own changes**: Checked
   - **Allow completion even if some reviewers vote to wait or reject**: Unchecked
   - **Reset code reviewer votes when there are new changes**: Checked
3. Click **Save**

**For DEVELOP branch:**
1. Click **Add policy** under "Require a minimum number of reviewers"
2. Configure:
   - **Minimum number of reviewers**: 1
   - **Allow requestors to approve their own changes**: Unchecked
   - **Prohibit the most recent pusher from approving their own changes**: Checked
   - **Allow completion even if some reviewers vote to wait or reject**: Unchecked
   - **Reset code reviewer votes when there are new changes**: Checked
3. Click **Save**

#### 2. Check for Linked Work Items

**For MAIN branch only:**
1. Click **Add policy** under "Check for linked work items"
2. Configure:
   - **Required**: Selected
   - This ensures all PRs to main have associated work items
3. Click **Save**

#### 3. Check for Comment Resolution

**For MAIN branch only:**
1. Click **Add policy** under "Check for comment resolution"
2. Configure:
   - **Required**: Selected
   - This ensures all PR comments are resolved before merge
3. Click **Save**

#### 4. Build Validation

**For BOTH main and develop branches:**

1. Click **Add build policy** under "Build validation"
2. Select or create build pipeline:
   - **Build pipeline**: Select your CI pipeline (e.g., "RideHailing-CI")
   - **Path filter**: Leave empty (applies to all files)
   - **Trigger**: Automatic
   - **Policy requirement**: Required
   - **Build expiration**: 12 hours (720 minutes)
   - **Display name**: "CI Build Validation - Main" or "CI Build Validation - Develop"
3. Click **Save**

**Note**: If you don't have a CI pipeline yet:
1. Navigate to **Pipelines** > **Pipelines**
2. Click **New pipeline**
3. Follow the wizard to create a CI pipeline
4. Return to branch policies to link it

#### 5. Limit Merge Types

**For MAIN branch (Squash only):**
1. Click **Add policy** under "Limit merge types"
2. Configure:
   - **Squash merge**: Checked
   - **Basic merge (no fast-forward)**: Unchecked
   - **Rebase and fast-forward**: Unchecked
   - **Rebase with merge commit**: Unchecked
3. Click **Save**

**For DEVELOP branch (Merge and Squash):**
1. Click **Add policy** under "Limit merge types"
2. Configure:
   - **Squash merge**: Checked
   - **Basic merge (no fast-forward)**: Checked
   - **Rebase and fast-forward**: Unchecked
   - **Rebase with merge commit**: Unchecked
3. Click **Save**

#### 6. Automatically Include Code Reviewers (Optional)

**For MAIN branch:**
1. Click **Add automatic reviewers** under "Automatically include code reviewers"
2. Configure:
   - **Reviewers**: Add team members or groups (e.g., "Senior Developers")
   - **Path filters**: Specify patterns if needed (e.g., `/src/**` for source code)
   - **For pull requests affecting these folders**: Any path (default)
   - **Activity feed message**: "Please review this change to the main branch"
   - **Policy requirement**: Optional or Required
3. Click **Save**

---

## Automated Configuration via PowerShell

### Using the PowerShell Script

The automated configuration script (`configure-branch-policies.ps1`) configures all branch policies programmatically using the Azure DevOps REST API.

#### Basic Usage

```powershell
# Navigate to the scripts directory
cd C:\Users\kogun\OneDrive\Documents\RideFlow\scripts

# Run the script with your PAT
.\configure-branch-policies.ps1 -PersonalAccessToken "your-pat-token-here"
```

#### Advanced Usage

```powershell
# Configure with custom organization/project/repository
.\configure-branch-policies.ps1 `
    -Organization "citadelcloudmanagement" `
    -Project "RideHailing" `
    -Repository "RideHailing" `
    -PersonalAccessToken "your-pat-token-here"
```

#### Using Environment Variable for PAT

For better security, store your PAT in an environment variable:

```powershell
# Set environment variable (PowerShell)
$env:AZURE_DEVOPS_PAT = "your-pat-token-here"

# Run script using environment variable
.\configure-branch-policies.ps1 -PersonalAccessToken $env:AZURE_DEVOPS_PAT
```

### Script Features

The PowerShell script provides:

- **Automatic cleanup**: Removes existing policies before creating new ones
- **Build definition detection**: Automatically finds and links CI pipelines
- **Comprehensive logging**: Detailed output of all operations
- **Error handling**: Robust error handling with detailed messages
- **Validation**: Verifies repository and build definitions exist
- **Idempotent**: Can be run multiple times safely

### Expected Output

```
========================================
Azure DevOps Branch Policy Configuration
========================================

Organization: citadelcloudmanagement
Project: RideHailing
Repository: RideHailing

Step 1: Retrieving repository information...
  Repository ID: 12345678-1234-1234-1234-123456789abc

Step 2: Retrieving build definitions...
  Found 2 build definition(s):
    - RideHailing-CI (ID: 1)
    - RideHailing-CD (ID: 2)

========================================
Configuring MAIN Branch Policies
========================================

Cleaning up existing policies for 'main' branch...
  Removed existing policy: Minimum number of reviewers

Creating policy: Minimum 2 reviewers...
  Policy created successfully (ID: 101)

Creating policy: Comment resolution...
  Policy created successfully (ID: 102)

Creating policy: Work item linking...
  Policy created successfully (ID: 103)

Creating policy: Merge strategy (Squash merge only)...
  Policy created successfully (ID: 104)

Creating policy: Build validation (using RideHailing-CI)...
  Policy created successfully (ID: 105)

========================================
Configuring DEVELOP Branch Policies
========================================

... (similar output for develop branch)

========================================
Branch Policy Configuration Complete!
========================================

MAIN Branch Policies:
  - Minimum 2 reviewers required
  - Comment resolution required
  - Work item linking required
  - Squash merge only
  - Build validation (if configured)
  - Reset votes on new changes

DEVELOP Branch Policies:
  - Minimum 1 reviewer required
  - Merge and squash merge allowed
  - Build validation (if configured)
  - Reset votes on new changes

View policies at: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/repositories?repo=RideHailing&_a=policiesMid
```

---

## Policy Details

### Policy Types and API IDs

The following table shows the policy types used in Azure DevOps:

| Policy Name | Policy Type ID | Description |
|-------------|---------------|-------------|
| Minimum number of reviewers | fa4e907d-c16b-4a4c-9dfa-4906e5d171dd | Requires minimum approvals |
| Comment resolution | c6a1889d-b943-4856-b76f-9e46bb6b0df2 | Requires all comments resolved |
| Work item linking | 40e92b44-2fe1-4dd6-b3d8-74a9c21d0c6e | Requires linked work items |
| Build validation | 0609b952-1397-4640-95ec-e00a01b2c241 | Requires build to pass |
| Merge strategy | fa4e907d-c16b-4a4c-9dfa-4916e5d171ab | Controls merge types |
| Required reviewers | fd2167ab-b0be-447a-8ec8-39368250530e | Requires specific reviewers |

### Understanding Policy Settings

#### Minimum Reviewers Policy

```json
{
  "minimumApproverCount": 2,
  "creatorVoteCounts": false,
  "allowDownvotes": false,
  "resetOnSourcePush": true
}
```

- **minimumApproverCount**: Number of required approvals
- **creatorVoteCounts**: Whether PR creator's vote counts
- **allowDownvotes**: Whether to allow rejections to block
- **resetOnSourcePush**: Reset approvals when new commits pushed

#### Build Validation Policy

```json
{
  "buildDefinitionId": 1,
  "displayName": "CI Build Validation",
  "queueOnSourceUpdateOnly": true,
  "manualQueueOnly": false,
  "validDuration": 720
}
```

- **buildDefinitionId**: ID of the build pipeline
- **queueOnSourceUpdateOnly**: Only build when source changes
- **manualQueueOnly**: Require manual trigger
- **validDuration**: How long build result is valid (minutes)

#### Merge Strategy Policy

```json
{
  "allowSquash": true,
  "allowMerge": false,
  "allowRebase": false,
  "allowRebaseMerge": false
}
```

- **allowSquash**: Allow squash merge (single commit)
- **allowMerge**: Allow basic merge (preserve all commits)
- **allowRebase**: Allow rebase (linear history)
- **allowRebaseMerge**: Allow rebase with merge commit

---

## Workflow Examples

### Creating a Pull Request to MAIN

1. **Create Feature Branch**
   ```bash
   git checkout develop
   git pull origin develop
   git checkout -b feature/new-feature
   ```

2. **Make Changes and Push**
   ```bash
   git add .
   git commit -m "feat: implement new feature"
   git push origin feature/new-feature
   ```

3. **Create Pull Request**
   - Navigate to Azure DevOps Repos > Pull Requests
   - Click **New pull request**
   - Source: `feature/new-feature`
   - Target: `main`
   - Fill in title and description
   - Link work items
   - Add reviewers (2 required)

4. **Address Review Comments**
   - Make requested changes
   - Push new commits
   - Resolve comments
   - Note: Approvals will reset when you push

5. **Complete Pull Request**
   - Ensure all policies pass:
     - 2 approvals received
     - All comments resolved
     - Work items linked
     - CI build passed
   - Click **Complete**
   - Select **Squash commit** (only option)
   - Complete the merge

### Creating a Pull Request to DEVELOP

1. **Create Feature Branch**
   ```bash
   git checkout develop
   git pull origin develop
   git checkout -b feature/new-feature
   ```

2. **Make Changes and Push**
   ```bash
   git add .
   git commit -m "feat: implement new feature"
   git push origin feature/new-feature
   ```

3. **Create Pull Request**
   - Navigate to Azure DevOps Repos > Pull Requests
   - Click **New pull request**
   - Source: `feature/new-feature`
   - Target: `develop`
   - Fill in title and description
   - Add reviewer (1 required)

4. **Complete Pull Request**
   - Ensure all policies pass:
     - 1 approval received
     - CI build passed
   - Click **Complete**
   - Choose merge type (Merge or Squash)
   - Complete the merge

---

## Configuring Build Validation

### Creating a CI Pipeline

If you don't have a CI pipeline yet, create one:

#### Option 1: Using YAML Pipeline

1. **Create Pipeline File**

Create `.azure-pipelines/ci-pipeline.yml`:

```yaml
trigger:
  branches:
    include:
      - main
      - develop
      - feature/*

pool:
  vmImage: 'ubuntu-latest'

stages:
- stage: Build
  displayName: 'Build and Test'
  jobs:
  - job: BuildJob
    displayName: 'Build Application'
    steps:
    - task: NodeTool@0
      inputs:
        versionSpec: '18.x'
      displayName: 'Install Node.js'

    - script: |
        npm ci
        npm run build
        npm test
      displayName: 'Install dependencies, build, and test'

    - task: PublishTestResults@2
      condition: succeededOrFailed()
      inputs:
        testResultsFormat: 'JUnit'
        testResultsFiles: '**/test-results.xml'
      displayName: 'Publish test results'
```

2. **Create Pipeline in Azure DevOps**
   - Navigate to **Pipelines** > **Pipelines**
   - Click **New pipeline**
   - Select **Azure Repos Git**
   - Select your repository
   - Select **Existing Azure Pipelines YAML file**
   - Choose the `.azure-pipelines/ci-pipeline.yml` file
   - Click **Run**

3. **Link to Branch Policies**
   - After pipeline is created, note the pipeline ID or name
   - Return to branch policies
   - Add build validation policy using this pipeline

#### Option 2: Using Classic Editor

1. Navigate to **Pipelines** > **Pipelines**
2. Click **New pipeline** > **Use the classic editor**
3. Select your repository
4. Choose a template (e.g., "Node.js")
5. Configure build steps
6. Save the pipeline
7. Link to branch policies

### Configuring Build Validation Policy

Once you have a CI pipeline:

1. Navigate to branch policies for `main` or `develop`
2. Under "Build validation", click **+**
3. Configure:
   - **Build pipeline**: Select your CI pipeline
   - **Trigger**: Automatic
   - **Policy requirement**: Required
   - **Display name**: "CI Build Validation"
   - **Build expiration**: 12 hours
4. Click **Save**

---

## Adding Required Reviewers

### Manual Reviewer Assignment

When creating a pull request:
1. In the PR creation form, click **Reviewers**
2. Search for team members or groups
3. Click to add them
4. Reviewers will receive notifications

### Automatic Reviewer Assignment

Configure automatic reviewers in branch policies:

1. Navigate to branch policies
2. Under "Automatically include code reviewers", click **+**
3. Configure:
   - **Reviewers**: Add users or groups
   - **Path filter**: Specify file patterns (optional)
   - **For pull requests affecting these folders**: Choose scope
   - **Policy requirement**: Required or Optional
4. Examples:
   - Add "Backend Team" for `/backend/**`
   - Add "Frontend Team" for `/frontend/**`
   - Add "Tech Lead" for all changes

### Reviewer Groups

Create reviewer groups for easier management:

1. Navigate to **Project Settings** > **Teams**
2. Create a new team or use existing
3. Add team members
4. Use team name in branch policies

Example groups:
- **Code Reviewers**: General code review team
- **Senior Developers**: For main branch reviews
- **Security Team**: For security-sensitive files
- **Backend Team**: For backend code
- **Frontend Team**: For frontend code

---

## Configuring Status Checks

Status checks provide additional validation beyond build policies:

### Setting Up Status Checks

1. **Via Azure DevOps Extensions**
   - Install extensions from marketplace
   - Configure in project settings
   - Link to branch policies as status checks

2. **Via Custom Services**
   - Use Azure DevOps REST API
   - Post status updates from external services
   - Examples: SonarQube, security scanners, custom validators

### Example: SonarQube Integration

1. Install SonarQube extension from marketplace
2. Configure SonarQube server connection
3. Add SonarQube task to CI pipeline:

```yaml
- task: SonarQubePrepare@5
  inputs:
    SonarQube: 'SonarQube-Server'
    scannerMode: 'CLI'
    configMode: 'manual'

- script: npm run build

- task: SonarQubeAnalyze@5

- task: SonarQubePublish@5
  inputs:
    pollingTimeoutSec: '300'
```

4. Add as status check in branch policies

---

## Troubleshooting

### Common Issues and Solutions

#### Issue: "Policy evaluation failed" Error

**Symptom**: PR shows policy evaluation error

**Solutions**:
1. Check if the repository ID is correct
2. Verify PAT has correct permissions
3. Check if branch name is exact (case-sensitive)
4. Verify build definition exists and is enabled

#### Issue: Build Validation Policy Not Triggering

**Symptom**: CI build doesn't run automatically on PR

**Solutions**:
1. Check build trigger configuration in pipeline
2. Verify build validation policy is enabled
3. Check if path filters are too restrictive
4. Ensure `queueOnSourceUpdateOnly` is set correctly

#### Issue: Cannot Complete PR - "Required reviewers" Blocking

**Symptom**: PR blocked by required reviewers policy

**Solutions**:
1. Check if all required reviewers have approved
2. Verify reviewer group membership is current
3. Check if there are path-specific required reviewers
4. Ensure no reviewers have rejected

#### Issue: Votes Reset When Pushing Changes

**Symptom**: Approvals disappear after pushing new commits

**Solutions**:
This is expected behavior when "Reset votes on new changes" is enabled:
1. Communicate with reviewers about new changes
2. Request re-approval after addressing comments
3. Consider if this policy should be disabled (not recommended for main)

#### Issue: Script Fails with "401 Unauthorized"

**Symptom**: PowerShell script returns 401 error

**Solutions**:
1. Verify PAT is not expired
2. Check PAT has correct scopes
3. Ensure PAT is for correct organization
4. Try creating a new PAT

#### Issue: Script Fails with "404 Not Found"

**Symptom**: PowerShell script cannot find repository

**Solutions**:
1. Verify organization name is correct
2. Check project name is correct
3. Ensure repository name matches exactly
4. Verify you have access to the repository

#### Issue: Cannot Create Work Item Linking Policy

**Symptom**: Script or UI fails to create work item policy

**Solutions**:
1. Ensure Azure Boards is enabled for the project
2. Verify you have permissions to configure policies
3. Check if work item types are configured
4. Try creating policy manually first to verify permissions

### Verifying Policy Configuration

After configuration, verify policies are working:

1. **Create Test PR**
   ```bash
   git checkout -b test-branch
   echo "test" > test.txt
   git add test.txt
   git commit -m "test: policy verification"
   git push origin test-branch
   ```

2. **Create PR to MAIN**
   - Should require 2 reviewers
   - Should require work item
   - Should trigger build
   - Should only allow squash merge

3. **Create PR to DEVELOP**
   - Should require 1 reviewer
   - Should trigger build
   - Should allow merge or squash

4. **Clean Up Test Branch**
   ```bash
   git checkout develop
   git push origin --delete test-branch
   git branch -d test-branch
   ```

### Getting Help

If issues persist:

1. **Azure DevOps Documentation**
   - https://docs.microsoft.com/en-us/azure/devops/repos/git/branch-policies

2. **Azure DevOps REST API Reference**
   - https://docs.microsoft.com/en-us/rest/api/azure/devops/policy

3. **Community Support**
   - Azure DevOps Community: https://developercommunity.visualstudio.com/
   - Stack Overflow: Tag `azure-devops`

4. **Contact Project Admin**
   - Reach out to project administrators for permission issues
   - Request access to required resources

---

## Best Practices

### Policy Configuration

1. **Start Strict, Relax if Needed**
   - Begin with strict policies on main
   - Adjust based on team feedback
   - Document any policy exceptions

2. **Use Consistent Policies Across Projects**
   - Maintain similar policies for similar projects
   - Document variations and reasons
   - Share policy scripts across teams

3. **Regular Policy Reviews**
   - Review policies quarterly
   - Adjust based on team size and maturity
   - Consider feedback from developers

4. **Balance Security and Velocity**
   - Don't make policies so strict they block work
   - Ensure policies serve a purpose
   - Educate team on policy benefits

### Pull Request Workflow

1. **Keep PRs Small**
   - Smaller PRs are easier to review
   - Target < 400 lines of code
   - Break large features into multiple PRs

2. **Write Good Descriptions**
   - Explain what and why
   - Link related work items
   - Include testing notes

3. **Respond to Comments Promptly**
   - Address feedback quickly
   - Ask questions if unclear
   - Mark conversations as resolved

4. **Request Reviews Early**
   - Don't wait until PR is "perfect"
   - Get feedback early in development
   - Use draft PRs for work-in-progress

### Build Validation

1. **Keep Builds Fast**
   - Target < 10 minutes for CI builds
   - Run quick tests in PR builds
   - Save longer tests for post-merge

2. **Make Builds Reliable**
   - Fix flaky tests immediately
   - Ensure builds are deterministic
   - Monitor build success rates

3. **Provide Clear Build Errors**
   - Make build failures easy to understand
   - Include relevant logs
   - Suggest fixes when possible

---

## Additional Resources

### Azure DevOps REST API Examples

#### Get Repository Policies
```powershell
$org = "citadelcloudmanagement"
$project = "RideHailing"
$repoId = "your-repo-id"
$url = "https://dev.azure.com/$org/$project/_apis/policy/configurations?api-version=7.1"

$headers = @{
    "Authorization" = "Basic $encodedPat"
}

$policies = Invoke-RestMethod -Uri $url -Headers $headers -Method Get
$policies.value | Where-Object { $_.settings.scope.repositoryId -eq $repoId }
```

#### Delete a Policy
```powershell
$policyId = 123
$url = "https://dev.azure.com/$org/$project/_apis/policy/configurations/$policyId?api-version=7.1"

Invoke-RestMethod -Uri $url -Headers $headers -Method Delete
```

#### Update a Policy
```powershell
$policyId = 123
$url = "https://dev.azure.com/$org/$project/_apis/policy/configurations/$policyId?api-version=7.1"

$updatedPolicy = @{
    isEnabled = $true
    isBlocking = $true
    type = @{ id = "fa4e907d-c16b-4a4c-9dfa-4906e5d171dd" }
    settings = @{
        minimumApproverCount = 3  # Changed from 2 to 3
        # ... rest of settings
    }
}

Invoke-RestMethod -Uri $url -Headers $headers -Method Put -Body ($updatedPolicy | ConvertTo-Json -Depth 10)
```

### Useful Links

- **Azure DevOps Portal**: https://dev.azure.com/citadelcloudmanagement
- **Project URL**: https://dev.azure.com/citadelcloudmanagement/RideHailing
- **Repository Settings**: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/repositories
- **Branch Policies**: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/repositories?repo=RideHailing&_a=policiesMid
- **Pull Requests**: https://dev.azure.com/citadelcloudmanagement/RideHailing/_git/RideHailing/pullrequests

---

## Appendix

### Policy Configuration JSON Examples

#### Complete Main Branch Policy Set

```json
{
  "branch": "refs/heads/main",
  "policies": [
    {
      "type": "Minimum reviewers",
      "settings": {
        "minimumApproverCount": 2,
        "creatorVoteCounts": false,
        "resetOnSourcePush": true
      }
    },
    {
      "type": "Comment resolution",
      "settings": {
        "required": true
      }
    },
    {
      "type": "Work item linking",
      "settings": {
        "required": true
      }
    },
    {
      "type": "Build validation",
      "settings": {
        "buildDefinitionId": 1,
        "displayName": "CI Build",
        "validDuration": 720
      }
    },
    {
      "type": "Merge strategy",
      "settings": {
        "allowSquash": true,
        "allowMerge": false,
        "allowRebase": false
      }
    }
  ]
}
```

### Script Customization Examples

#### Adding Custom Reviewer Group

Modify the script to add required reviewers:

```powershell
# After creating other policies, add required reviewers
$reviewerGroupId = "your-group-id-here"

$requiredReviewers = New-RequiredReviewersPolicy `
    -RepositoryId $repoId `
    -BranchName "main" `
    -RequiredReviewerIds @($reviewerGroupId)

$result = New-BranchPolicy -BranchName "main" -PolicyConfiguration $requiredReviewers
```

#### Custom Build Validation Settings

```powershell
# More lenient build validation for develop
$buildValidDev = New-BuildValidationPolicy `
    -RepositoryId $repoId `
    -BranchName "develop" `
    -BuildDefinitionId $ciBuild.id `
    -DisplayName "Quick CI Check" `
    -ValidDuration 1440  # 24 hours instead of 12
```

---

## Revision History

| Date | Version | Changes | Author |
|------|---------|---------|--------|
| 2025-12-02 | 1.0 | Initial documentation | Azure DevOps Branch Policy Specialist |

---

## Feedback and Support

For questions, issues, or suggestions regarding this documentation or the branch policy configuration:

1. Create a work item in Azure Boards
2. Tag with "DevOps" and "Branch-Policy"
3. Assign to the DevOps team
4. Include relevant details and logs

---

**End of Documentation**
