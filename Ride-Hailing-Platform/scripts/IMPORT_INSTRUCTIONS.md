# Azure DevOps Work Items Import Instructions

This guide provides comprehensive instructions for importing work items into Azure DevOps Boards.

---

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Method 1: PowerShell Script Import (Recommended)](#method-1-powershell-script-import-recommended)
3. [Method 2: Manual CSV Import](#method-2-manual-csv-import)
4. [Method 3: Azure DevOps CLI](#method-3-azure-devops-cli)
5. [Validation Queries](#validation-queries)
6. [Troubleshooting](#troubleshooting)

---

## Prerequisites

### Required Software
- **PowerShell 5.1 or later** (Windows) or **PowerShell Core 7+** (Cross-platform)
- **Azure DevOps Personal Access Token (PAT)** with work item write permissions
- **Internet connection** to access Azure DevOps

### Azure DevOps Setup
1. Navigate to: https://dev.azure.com/citadelcloudmanagement
2. Select the **RideHailing** project
3. Ensure you have **Basic** or higher access level
4. Verify you have **Contributor** permissions

### Creating a Personal Access Token (PAT)

1. In Azure DevOps, click your profile icon (top right)
2. Select **Personal access tokens**
3. Click **+ New Token**
4. Configure the token:
   - **Name**: `RideFlow Work Items Import`
   - **Organization**: `citadelcloudmanagement`
   - **Expiration**: 30 days (or custom)
   - **Scopes**: Select **Work Items (Read, Write & Manage)**
5. Click **Create**
6. **IMPORTANT**: Copy the token immediately - you won't be able to see it again!

---

## Method 1: PowerShell Script Import (Recommended)

### Step 1: Prepare Files

Ensure you have:
- `C:\Users\kogun\OneDrive\Documents\RideFlow\AZURE_DEVOPS_WORK_ITEMS.csv`
- `C:\Users\kogun\OneDrive\Documents\RideFlow\scripts\import-work-items.ps1`

### Step 2: Test Connection (Dry Run)

Before importing, test the connection and validate data:

```powershell
# Open PowerShell as Administrator
cd "C:\Users\kogun\OneDrive\Documents\RideFlow\scripts"

# Set your PAT
$PAT = "YOUR_PERSONAL_ACCESS_TOKEN_HERE"

# Run dry run to validate without creating items
.\import-work-items.ps1 `
    -Organization "citadelcloudmanagement" `
    -Project "RideHailing" `
    -PersonalAccessToken $PAT `
    -DryRun
```

### Step 3: Execute Import

If dry run succeeds, run the actual import:

```powershell
.\import-work-items.ps1 `
    -Organization "citadelcloudmanagement" `
    -Project "RideHailing" `
    -PersonalAccessToken $PAT
```

### Step 4: Monitor Progress

The script will:
- Test connection to Azure DevOps
- Create all 9 Epics first
- Create all Features and link them to Epics
- Create all User Stories and link them to Features
- Display progress for each work item type
- Log all actions to a timestamped log file

### Step 5: Review Results

After completion:
1. Check the console output for summary
2. Review the log file: `import-log-YYYYMMDD-HHmmss.txt`
3. Browser window will open to Azure DevOps Boards
4. Verify work items were created correctly

### Script Parameters

| Parameter | Required | Description | Example |
|-----------|----------|-------------|---------|
| `Organization` | Yes | Azure DevOps org name | `citadelcloudmanagement` |
| `Project` | Yes | Project name | `RideHailing` |
| `PersonalAccessToken` | Yes | Your PAT | `your-pat-here` |
| `CsvPath` | No | Path to CSV file | Defaults to source CSV |
| `DryRun` | No | Validate without creating | Add `-DryRun` flag |

### Expected Output

```
[2025-12-02 10:30:00] [INFO] Testing connection to Azure DevOps...
[2025-12-02 10:30:01] [SUCCESS] Connection successful! Found 7 work item types.
[2025-12-02 10:30:01] [INFO] Loading work items from CSV...
[2025-12-02 10:30:02] [SUCCESS] Loaded 207 work items from CSV
[2025-12-02 10:30:02] [INFO] Found 9 Epics, 25 Features, 173 User Stories

========== CREATING EPICS ==========
[2025-12-02 10:30:03] [SUCCESS] Created Epic #1: User Authentication System
[2025-12-02 10:30:04] [SUCCESS] Created Epic #2: Rider Mobile App
...

Successfully created: 207 work items
Errors encountered: 0
```

---

## Method 2: Manual CSV Import

Azure DevOps provides a built-in CSV import feature for simpler scenarios.

### Step 1: Prepare CSV Format

The CSV must match Azure DevOps schema. Your current CSV needs these columns:
- `Work Item Type` → Required
- `Title` → Required
- `Description` → Optional
- `Acceptance Criteria` → Optional (User Stories only)
- `Priority` → Optional (1-4)
- `Assigned To` → Optional (email or name)
- `State` → Optional (New, Active, Resolved, Closed)
- `Tags` → Optional (semicolon-separated)

### Step 2: Import Epics First

1. Go to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_workitems/
2. Click **Boards** → Select a board (e.g., "RideHailing Team")
3. Click the **•••** (more options) → **Import Work Items**
4. Click **Choose File** and select your CSV
5. Map columns:
   - `Work Item Type` → **Work Item Type**
   - `Title` → **Title**
   - `Description` → **Description**
   - `Priority` → **Priority**
   - `Tags` → **Tags**
6. Click **Import**

### Step 3: Create Parent-Child Links

After importing, you need to manually link items:

1. Open a Feature work item
2. Click **Add link** → **Add existing item**
3. Select **Parent** as link type
4. Search for and select the parent Epic
5. Click **OK**
6. Save the Feature

Repeat for all Features and User Stories.

### Column Mapping Guide

| CSV Column | Azure Field | Work Item Types | Notes |
|------------|-------------|-----------------|-------|
| Work Item Type | `Work Item Type` | All | Epic, Feature, User Story |
| Title | `System.Title` | All | Required, max 255 chars |
| Description | `System.Description` | All | HTML supported |
| Acceptance Criteria | `Microsoft.VSTS.Common.AcceptanceCriteria` | User Story | HTML supported |
| Priority | `Microsoft.VSTS.Common.Priority` | All | 1=High, 2=Medium, 3=Low, 4=Very Low |
| Estimated Effort | `Microsoft.VSTS.Scheduling.Effort` | All | Convert hours to story points (÷8) |
| Tags | `System.Tags` | All | Comma or semicolon separated |
| State | `System.State` | All | New, Active, Resolved, Closed |
| Parent ID | Not directly supported | - | Use linking after import |

---

## Method 3: Azure DevOps CLI

For automation and scripting, use Azure CLI.

### Install Azure CLI

```powershell
# Install Azure CLI
winget install Microsoft.AzureCLI

# Install Azure DevOps extension
az extension add --name azure-devops
```

### Authenticate

```bash
# Login to Azure DevOps
az devops login --organization https://dev.azure.com/citadelcloudmanagement

# Or use PAT
export AZURE_DEVOPS_EXT_PAT=your-pat-here
```

### Create Work Items

```bash
# Set default organization and project
az devops configure --defaults organization=https://dev.azure.com/citadelcloudmanagement project=RideHailing

# Create an Epic
az boards work-item create \
  --title "User Authentication System" \
  --type "Epic" \
  --description "Complete authentication and authorization system" \
  --area "RideHailing" \
  --iteration "RideHailing"

# Create a Feature linked to Epic
az boards work-item create \
  --title "Email/Password Authentication" \
  --type "Feature" \
  --description "Implement email and password authentication" \
  --parent 1  # Epic ID

# Create a User Story linked to Feature
az boards work-item create \
  --title "As a rider I can register with email and password" \
  --type "User Story" \
  --description "Implement registration endpoint" \
  --parent 2  # Feature ID
```

---

## Validation Queries

After import, run these queries to validate the work items.

### Query 1: List All Epics

1. Go to **Boards** → **Queries**
2. Click **+ New query**
3. Configure:
   ```
   Work Item Type = Epic
   AND State = Any
   ```
4. Columns to display:
   - ID
   - Title
   - State
   - Priority
   - Tags

**Expected Result**: 9 Epics

### Query 2: List Features Without Parents

This identifies orphaned Features:

```
Work Item Type = Feature
AND Parent = (empty)
```

**Expected Result**: 0 Features (all should have Epic parents)

### Query 3: List Orphaned User Stories

This identifies User Stories without Feature parents:

```
Work Item Type = User Story
AND Parent = (empty)
```

**Expected Result**: 0 User Stories (all should have Feature parents)

### Query 4: Count Work Items by Type

```
State = Any
```

Group by: `Work Item Type`

**Expected Results**:
- Epics: 9
- Features: 25 (estimated, see CSV)
- User Stories: 173 (estimated, see CSV)

### Query 5: Work Items by Priority

```
State <> Closed
```

Group by: `Priority`

Helps understand high-priority work.

### Query 6: Validate Parent-Child Hierarchy

Run this advanced query:

```
Tree of Work Items
└─ Epics (Parent)
   └─ Features (Child)
      └─ User Stories (Child)
```

In Query Editor:
1. Click **Query Type** → **Work items and direct links**
2. Set:
   ```
   Top-level: Work Item Type = Epic
   Linked: Work Item Type = Feature OR User Story
   Link Type = Child
   ```

---

## Troubleshooting

### Issue: "TF401243: Work item type not found"

**Cause**: Work item type name doesn't match project process template

**Solution**:
1. Check your project's process template (Agile, Scrum, CMMI)
2. Use correct work item type names:
   - Agile: Epic, Feature, User Story
   - Scrum: Epic, Feature, Product Backlog Item
   - CMMI: Epic, Feature, Requirement

### Issue: "VS403403: Access denied"

**Cause**: PAT doesn't have sufficient permissions

**Solution**:
1. Regenerate PAT with **Work Items (Read, Write & Manage)** scope
2. Verify you're a project Contributor

### Issue: "Parent work item not found"

**Cause**: Parent ID in CSV doesn't match created work item ID

**Solution**:
1. Run script dry run to identify issues
2. Ensure Epics are created before Features
3. Check `$script:CreatedWorkItems` hashtable in script

### Issue: Import hangs or times out

**Cause**: Network issues or API rate limiting

**Solution**:
1. Check internet connection
2. Increase `Start-Sleep` duration in script (line ~500ms)
3. Reduce batch size by splitting CSV

### Issue: "Invalid field value"

**Cause**: Field value doesn't match Azure DevOps validation rules

**Solution**:
1. Check Priority is 1-4
2. Verify State values match project workflow
3. Ensure numeric fields contain valid numbers

### Issue: Acceptance Criteria not imported

**Cause**: Field not available for work item type

**Solution**:
- Acceptance Criteria is only available for User Stories
- For Epics/Features, put in Description field instead

### Issue: Tags not appearing

**Cause**: Incorrect tag format

**Solution**:
- Use comma-separated values: `"Tag1,Tag2,Tag3"`
- Or semicolon-separated: `"Tag1;Tag2;Tag3"`
- Remove extra spaces

### Issue: Estimated Effort not showing

**Cause**: Using wrong field name

**Solution**:
- For Agile: Use `Microsoft.VSTS.Scheduling.StoryPoints`
- For Scrum: Use `Microsoft.VSTS.Scheduling.Effort`
- Convert hours to story points (÷8)

---

## Common Import Errors

### Error: Row X - Missing required field

**Fix**: Ensure all rows have `Work Item Type` and `Title` columns filled

### Error: Duplicate work items detected

**Fix**: Run query to find duplicates, delete them, then re-import

### Error: Cannot link to parent - Parent ID invalid

**Fix**:
1. Export current work items to get actual IDs
2. Update Parent ID references
3. Use script's hashtable to track created IDs

---

## Best Practices

1. **Always run dry run first** - Validates data without creating items
2. **Create in order** - Epics → Features → User Stories
3. **Backup existing work items** - Export before bulk import
4. **Use tags consistently** - Helps with filtering and reporting
5. **Set priorities accurately** - Guides team focus
6. **Add descriptions** - Provides context for team members
7. **Review after import** - Check samples from each work item type
8. **Document custom fields** - If you add custom fields, document them
9. **Test with small batch** - Import 5-10 items first to validate
10. **Monitor API limits** - Azure DevOps has rate limits, add delays

---

## Post-Import Checklist

- [ ] All Epics created and visible in Boards
- [ ] All Features created and linked to Epics
- [ ] All User Stories created and linked to Features
- [ ] No orphaned work items (run validation queries)
- [ ] Tags applied correctly
- [ ] Priorities set appropriately
- [ ] Descriptions are readable and formatted
- [ ] Acceptance criteria populated for User Stories
- [ ] Work items appear in correct Area Path
- [ ] Work items appear in correct Iteration
- [ ] Team members notified of new work items
- [ ] Backlog is prioritized and ready for planning

---

## Additional Resources

- **Azure DevOps REST API**: https://docs.microsoft.com/rest/api/azure/devops/
- **Work Items Guide**: https://docs.microsoft.com/azure/devops/boards/work-items/
- **CSV Import**: https://docs.microsoft.com/azure/devops/boards/queries/import-work-items-from-csv
- **Azure CLI Boards**: https://docs.microsoft.com/cli/azure/boards/work-item
- **PAT Management**: https://docs.microsoft.com/azure/devops/organizations/accounts/use-personal-access-tokens-to-authenticate

---

## Support

If you encounter issues:

1. Check the log file: `C:\Users\kogun\OneDrive\Documents\RideFlow\scripts\import-log-*.txt`
2. Review this troubleshooting guide
3. Consult Azure DevOps documentation
4. Contact your Azure DevOps administrator

---

**Script Location**: `C:\Users\kogun\OneDrive\Documents\RideFlow\scripts\import-work-items.ps1`

**CSV Location**: `C:\Users\kogun\OneDrive\Documents\RideFlow\AZURE_DEVOPS_WORK_ITEMS.csv`

**Azure DevOps**: https://dev.azure.com/citadelcloudmanagement/RideHailing/_workitems/
