# Azure DevOps UI Navigation Guide for Branch Policies

This guide provides step-by-step navigation instructions with screenshots descriptions for configuring branch policies in Azure DevOps.

## Table of Contents
1. [Accessing Repository Settings](#accessing-repository-settings)
2. [Navigating to Branch Policies](#navigating-to-branch-policies)
3. [Configuring Individual Policies](#configuring-individual-policies)
4. [Verifying Policy Configuration](#verifying-policy-configuration)

---

## Accessing Repository Settings

### Method 1: Direct URL
Simply navigate to:
```
https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/repositories
```

### Method 2: Via Azure DevOps Portal

**Step 1: Log in to Azure DevOps**
- URL: https://dev.azure.com/citadelcloudmanagement
- Sign in with your credentials

**Step 2: Navigate to RideHailing Project**
- From the home page, click on **RideHailing** project
- Or use the project selector dropdown at the top

**Step 3: Access Project Settings**
- Look at the bottom-left corner of the page
- Click on **Project Settings** (gear icon)
- This opens the project settings panel

**Step 4: Navigate to Repositories**
- In the left sidebar, under **Repos** section
- Click on **Repositories**
- You'll see a list of all repositories in the project

**Step 5: Select RideHailing Repository**
- In the repository list, find **RideHailing**
- Click on the repository name
- This opens the repository settings page

---

## Navigating to Branch Policies

### From Repository Settings Page

**Step 1: Access Policies Tab**
- At the top of the repository settings page
- You'll see several tabs: **Options**, **Policies**, **Security**, **Network**
- Click on the **Policies** tab

**Step 2: View Protected Branches**
- The Policies tab shows:
  - List of branches with existing policies
  - Option to add policies to new branches
  - Policy status indicators

**Step 3: Select Branch to Configure**
- Find the branch you want to configure (e.g., **main** or **develop**)
- Click on the branch name or the **+** icon next to it
- This opens the branch policy configuration page

### Policy Configuration Page Layout

The branch policy page is divided into sections:

```
+---------------------------------------+
|  Branch: refs/heads/main              |
+---------------------------------------+
|  Branch Policies for 'main'           |
|                                       |
|  Require a minimum number of         |
|  reviewers                           |
|    [+ Add policy]                    |
|                                       |
|  Check for linked work items         |
|    [+ Add policy]                    |
|                                       |
|  Check for comment resolution        |
|    [+ Add policy]                    |
|                                       |
|  Limit merge types                   |
|    [+ Add policy]                    |
|                                       |
|  Build validation                    |
|    [+ Add build policy]              |
|                                       |
|  Automatically include code reviewers|
|    [+ Add automatic reviewers]       |
|                                       |
|  Status checks                       |
|    [+ Add status policy]             |
+---------------------------------------+
```

---

## Configuring Individual Policies

### 1. Minimum Number of Reviewers

**Location**: First section in policies page

**Steps**:
1. Click **+ Add policy** under "Require a minimum number of reviewers"
2. A configuration panel opens on the right side
3. Configure settings:

   ```
   +----------------------------------------+
   | Require a minimum number of reviewers  |
   +----------------------------------------+
   | Minimum number of reviewers: [2]       |
   |                                        |
   | ☐ Allow requestors to approve their   |
   |   own changes                          |
   |                                        |
   | ☑ Prohibit the most recent pusher     |
   |   from approving their own changes    |
   |                                        |
   | ☐ Allow completion even if some       |
   |   reviewers vote to wait or reject    |
   |                                        |
   | ☑ Reset code reviewer votes when      |
   |   there are new changes               |
   |                                        |
   | Policy requirement:                    |
   | ⦿ Required  ○ Optional                |
   |                                        |
   |           [Save]  [Cancel]             |
   +----------------------------------------+
   ```

4. Set "Minimum number of reviewers" to **2** (for main) or **1** (for develop)
5. **Uncheck** "Allow requestors to approve their own changes"
6. **Check** "Prohibit the most recent pusher from approving"
7. **Check** "Reset code reviewer votes when there are new changes"
8. Select "Required" for policy requirement
9. Click **Save**

**Visual Indicator**:
- Green checkmark appears next to the policy
- Policy details show in collapsed view

---

### 2. Check for Linked Work Items

**Location**: Second section in policies page

**Steps**:
1. Click **+ Add policy** under "Check for linked work items"
2. Configuration panel opens:

   ```
   +----------------------------------------+
   | Check for linked work items            |
   +----------------------------------------+
   | Require pull requests to have at least |
   | one linked work item.                  |
   |                                        |
   | Policy requirement:                    |
   | ⦿ Required  ○ Optional                |
   |                                        |
   |           [Save]  [Cancel]             |
   +----------------------------------------+
   ```

3. Select **Required**
4. Click **Save**

**Note**: This is only required for MAIN branch

**Visual Indicator**:
- Policy appears with "Required" badge
- Shows link icon indicator

---

### 3. Check for Comment Resolution

**Location**: Third section in policies page

**Steps**:
1. Click **+ Add policy** under "Check for comment resolution"
2. Configuration panel opens:

   ```
   +----------------------------------------+
   | Check for comment resolution           |
   +----------------------------------------+
   | Require all comments to be resolved    |
   | before completing pull request.        |
   |                                        |
   | Policy requirement:                    |
   | ⦿ Required  ○ Optional                |
   |                                        |
   |           [Save]  [Cancel]             |
   +----------------------------------------+
   ```

3. Select **Required**
4. Click **Save**

**Note**: This is only required for MAIN branch

**Visual Indicator**:
- Shows comment bubble icon
- "Required" badge visible

---

### 4. Limit Merge Types

**Location**: Fourth section in policies page

**Steps**:
1. Click **+ Add policy** under "Limit merge types"
2. Configuration panel opens:

   ```
   +----------------------------------------+
   | Limit merge types                      |
   +----------------------------------------+
   | Control which merge types can be used  |
   | to complete pull requests.             |
   |                                        |
   | Allowed merge types:                   |
   | ☑ Basic merge (no fast-forward)       |
   | ☑ Squash merge                         |
   | ☐ Rebase and fast-forward              |
   | ☐ Rebase with merge commit             |
   |                                        |
   |           [Save]  [Cancel]             |
   +----------------------------------------+
   ```

3. For **MAIN branch**:
   - **Uncheck** "Basic merge (no fast-forward)"
   - **Check** "Squash merge"
   - **Uncheck** "Rebase and fast-forward"
   - **Uncheck** "Rebase with merge commit"

4. For **DEVELOP branch**:
   - **Check** "Basic merge (no fast-forward)"
   - **Check** "Squash merge"
   - **Uncheck** "Rebase and fast-forward"
   - **Uncheck** "Rebase with merge commit"

5. Click **Save**

**Visual Indicator**:
- Shows allowed merge types in summary
- Merge icon displayed

---

### 5. Build Validation

**Location**: Fifth section in policies page

**Steps**:
1. Click **+ Add build policy** under "Build validation"
2. Configuration panel opens:

   ```
   +----------------------------------------+
   | Build validation                       |
   +----------------------------------------+
   | Build pipeline: [Select pipeline ▼]   |
   |                                        |
   | Path filter:                           |
   | [                                   ]  |
   |                                        |
   | Trigger:                               |
   | ⦿ Automatic  ○ Manual                 |
   |                                        |
   | Policy requirement:                    |
   | ⦿ Required  ○ Optional                |
   |                                        |
   | Build expiration:                      |
   | [12] hours                             |
   |                                        |
   | Display name:                          |
   | [CI Build Validation - Main         ]  |
   |                                        |
   |           [Save]  [Cancel]             |
   +----------------------------------------+
   ```

3. Click **Build pipeline** dropdown
4. Select your CI pipeline (e.g., "RideHailing-CI")
5. Leave **Path filter** empty (applies to all files)
6. Select **Automatic** trigger
7. Select **Required** policy requirement
8. Set **Build expiration** to **12** hours
9. Enter **Display name**: "CI Build Validation - Main" or "CI Build Validation - Develop"
10. Click **Save**

**If No Pipeline Exists**:
- You'll see "No build definitions found"
- Click the link to create a new pipeline
- Or navigate to Pipelines > Pipelines > New pipeline

**Visual Indicator**:
- Shows pipeline name and status
- Build icon displayed
- "Required" badge visible

---

### 6. Automatically Include Code Reviewers (Optional)

**Location**: Sixth section in policies page

**Steps**:
1. Click **+ Add automatic reviewers** under "Automatically include code reviewers"
2. Configuration panel opens:

   ```
   +----------------------------------------+
   | Automatically include code reviewers   |
   +----------------------------------------+
   | Reviewers:                             |
   | [Search for users or groups...      ]  |
   |                                        |
   | For pull requests affecting these     |
   | folders:                               |
   | [/*                                 ]  |
   |                                        |
   | Policy requirement:                    |
   | ⦿ Required  ○ Optional                |
   |                                        |
   | Activity feed message:                 |
   | [Please review this change...       ]  |
   |                                        |
   |           [Save]  [Cancel]             |
   +----------------------------------------+
   ```

3. Click in **Reviewers** field
4. Search and select users or groups
5. Configure **path filter** if needed (e.g., `/backend/**` for backend team)
6. Select **Required** or **Optional**
7. Enter message for reviewers
8. Click **Save**

**Example Configurations**:

- **Backend Team**: `/backend/**` → Backend Team (Required)
- **Frontend Team**: `/frontend/**` → Frontend Team (Required)
- **Security Team**: `/**/*.security*` → Security Team (Optional)
- **Tech Lead**: `/*` → Tech Lead (Optional)

**Visual Indicator**:
- Shows reviewer names/groups
- Path filters displayed
- Requirement badge shown

---

## Verifying Policy Configuration

### Viewing All Policies for a Branch

**Step 1: Navigate to Branch Policies**
- Follow steps in "Navigating to Branch Policies" section
- Select the branch (main or develop)

**Step 2: Review Policy List**
The policies page shows all configured policies with visual indicators:

```
+---------------------------------------+
| Branch: refs/heads/main               |
+---------------------------------------+
| Require a minimum number of reviewers |
| ✓ 2 reviewers required (Required)    |
|   - Reset on new changes              |
|   - Creator vote doesn't count        |
+---------------------------------------+
| Check for linked work items           |
| ✓ Required                            |
+---------------------------------------+
| Check for comment resolution          |
| ✓ Required                            |
+---------------------------------------+
| Limit merge types                     |
| ✓ Squash merge only                   |
+---------------------------------------+
| Build validation                      |
| ✓ CI Build Validation (Required)     |
|   Pipeline: RideHailing-CI            |
+---------------------------------------+
```

**Step 3: Test Policy Enforcement**

Create a test pull request to verify policies:

1. **Create test branch**:
   ```bash
   git checkout -b test-policy-verification
   echo "test" > test.txt
   git add test.txt
   git commit -m "test: policy verification"
   git push origin test-policy-verification
   ```

2. **Create Pull Request**:
   - Navigate to Repos > Pull Requests
   - Click **New pull request**
   - Select source: test-policy-verification
   - Select target: main (or develop)
   - Click **Create**

3. **Verify Policy Checks**:
   The PR page should show:

   ```
   +---------------------------------------+
   | Policies                              |
   +---------------------------------------+
   | ⊗ 2 reviewers required (0/2)         |
   | ⊗ Work item linked (0 linked)        |
   | ⊗ All comments resolved              |
   | ⏳ Build validation (pending...)     |
   +---------------------------------------+
   | Complete button: [Disabled]           |
   +---------------------------------------+
   ```

4. **Clean Up**:
   - Abandon the test PR
   - Delete the test branch

---

## Policy Status Indicators

### Visual Status Icons

- **✓ Green checkmark**: Policy satisfied
- **⊗ Red X**: Policy not satisfied
- **⚠ Yellow warning**: Policy optional but not satisfied
- **⏳ Clock**: Policy check in progress
- **ℹ Info**: Policy informational

### Policy Requirement Badges

- **Required**: Policy must be satisfied to complete PR
- **Optional**: Policy check runs but doesn't block PR

### Policy Details Hover

- Hover over any policy to see detailed status
- Shows who approved, build status, etc.

---

## Common UI Elements and Their Meanings

### Repository Settings

| Element | Location | Purpose |
|---------|----------|---------|
| **Options** tab | Top menu | General repository settings |
| **Policies** tab | Top menu | Branch protection settings |
| **Security** tab | Top menu | Access permissions |
| **Network** tab | Top menu | Network settings |

### Branch Policy Page

| Element | Purpose |
|---------|---------|
| **+ Add policy** | Create new policy |
| **Edit** (pencil icon) | Modify existing policy |
| **Delete** (trash icon) | Remove policy |
| **Enabled** toggle | Enable/disable policy |
| **Collapse/Expand** (arrow) | Show/hide policy details |

### Pull Request Page

| Element | Purpose |
|---------|---------|
| **Policies** section | Shows all policy statuses |
| **Reviewers** panel | Manage PR reviewers |
| **Work Items** panel | Link/view work items |
| **Files** tab | View changed files |
| **Updates** tab | View PR history |
| **Complete** button | Merge the PR (enabled when policies pass) |

---

## Navigating Between Related Pages

### From Repository Settings to Pull Requests

```
Repository Settings
    ↓
Click "Repos" in left sidebar
    ↓
Select "Pull requests"
    ↓
Pull Requests page
```

### From Branch Policies to Build Pipelines

```
Branch Policies page
    ↓
Click "Build pipeline" dropdown in build validation
    ↓
Click "View build definition" link
    ↓
Pipeline details page
```

### From Pull Request to Branch Policies

```
Pull Request page
    ↓
Click on policy name in Policies section
    ↓
Branch policies page
```

---

## Keyboard Shortcuts

Useful shortcuts when navigating Azure DevOps:

| Shortcut | Action |
|----------|--------|
| `Ctrl + Shift + ,` | Project settings |
| `g, p` | Go to pull requests |
| `g, b` | Go to branches |
| `?` | Show keyboard shortcuts |
| `Esc` | Close dialog/panel |

---

## Mobile/Responsive View

Azure DevOps is responsive and works on mobile devices:

- **Navigation menu**: Hamburger menu (≡) on mobile
- **Policies**: Vertically stacked on smaller screens
- **Configuration panels**: Full-screen overlays on mobile
- **Tables**: Horizontal scroll on narrow screens

---

## Accessibility Features

Azure DevOps includes accessibility features:

- **Screen reader support**: All elements properly labeled
- **Keyboard navigation**: Full keyboard support
- **High contrast**: Respects OS high contrast settings
- **Focus indicators**: Clear focus outlines
- **ARIA labels**: Proper ARIA attributes

---

## Tips for Efficient Navigation

1. **Use Direct URLs**
   - Bookmark frequently accessed pages
   - Share direct links with team members

2. **Browser Extensions**
   - Use Azure DevOps extension for quick access
   - Pin tabs for common pages

3. **Search Functionality**
   - Use the search bar (top) to find work items, PRs, etc.
   - Filter lists using built-in filters

4. **Favorites**
   - Star important repositories
   - Add dashboards to favorites

5. **Recent Items**
   - Click your profile icon to see recent items
   - Quick access to recently viewed pages

---

## Common Navigation Paths

### Path 1: Configure Branch Policy
```
Home → RideHailing Project → Project Settings →
Repositories → RideHailing → Policies → main branch
```

### Path 2: Review Pull Request
```
Home → RideHailing Project → Repos → Pull requests →
Select PR → Review changes
```

### Path 3: Check Build Status
```
Home → RideHailing Project → Pipelines → Pipelines →
Select pipeline → Recent runs
```

### Path 4: View Repository
```
Home → RideHailing Project → Repos → Files →
Select branch → Browse files
```

---

## Troubleshooting Navigation Issues

### Issue: Cannot Find Project Settings

**Solution**:
- Look for gear icon at bottom-left
- Ensure you have project admin permissions
- Try direct URL: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings

### Issue: Policies Tab Not Showing

**Solution**:
- Ensure you selected a specific repository
- Check you have "Edit policies" permission
- Try refreshing the page

### Issue: Cannot Add Build Policy

**Solution**:
- Verify build definitions exist (Pipelines > Pipelines)
- Check you have "Use build resources" permission
- Ensure pipeline is enabled

### Issue: Changes Not Saving

**Solution**:
- Check for error messages
- Verify form fields are valid
- Try logging out and back in
- Check browser console for errors

---

## Additional Resources

### Official Documentation
- Azure DevOps Docs: https://docs.microsoft.com/azure/devops
- Branch Policies: https://docs.microsoft.com/azure/devops/repos/git/branch-policies

### Video Tutorials
- Search YouTube for "Azure DevOps branch policies tutorial"
- Microsoft Learn video courses

### Community Support
- Azure DevOps Community: https://developercommunity.visualstudio.com
- Stack Overflow: Tag `azure-devops`

---

## Quick Reference: UI Navigation

### Main Menu Structure
```
Azure DevOps
├── Overview
│   ├── Dashboard
│   ├── Summary
│   └── Wiki
├── Boards
│   ├── Work Items
│   ├── Boards
│   └── Backlogs
├── Repos
│   ├── Files
│   ├── Commits
│   ├── Pushes
│   ├── Branches
│   ├── Tags
│   └── Pull requests
├── Pipelines
│   ├── Pipelines
│   ├── Releases
│   ├── Library
│   └── Task groups
├── Test Plans
└── Artifacts

Project Settings
├── Overview
├── Teams
├── Security
├── Notifications
├── Service hooks
├── Dashboards
├── Boards
├── Repos
│   └── Repositories ← (Branch policies here)
├── Pipelines
│   └── Service connections
└── Extensions
```

---

**Last Updated**: 2025-12-02

For complete documentation, see: `BRANCH_POLICY_DOCUMENTATION.md`
