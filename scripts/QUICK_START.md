# Azure DevOps Work Items Import - Quick Start Guide

Get your RideFlow work items imported into Azure DevOps in minutes!

---

## Prerequisites (5 minutes)

### 1. Get Your Personal Access Token (PAT)

1. Visit: https://dev.azure.com/citadelcloudmanagement
2. Click your **profile icon** (top right) → **Personal access tokens**
3. Click **+ New Token**
4. Settings:
   - Name: `RideFlow Import`
   - Expiration: 30 days
   - Scopes: **Work Items** → **Read, write, & manage**
5. Click **Create**
6. **COPY THE TOKEN** - you won't see it again!

### 2. Open PowerShell

- Press `Windows + X`
- Select **Windows PowerShell** or **Windows PowerShell (Admin)**

---

## Import Process (10 minutes)

### Step 1: Navigate to Scripts Directory

```powershell
cd "C:\Users\kogun\OneDrive\Documents\RideFlow\scripts"
```

### Step 2: Set Your PAT

```powershell
$PAT = "paste-your-token-here"
```

### Step 3: Test Connection (Dry Run)

```powershell
.\import-work-items.ps1 `
    -Organization "citadelcloudmanagement" `
    -Project "RideHailing" `
    -PersonalAccessToken $PAT `
    -DryRun
```

**Expected Output**:
```
[INFO] Testing connection to Azure DevOps...
[SUCCESS] Connection successful!
[INFO] Found 9 Epics, 25 Features, 173 User Stories
[DRY RUN] Would create: Epic - User Authentication System
...
```

### Step 4: Run Actual Import

If dry run succeeds:

```powershell
.\import-work-items.ps1 `
    -Organization "citadelcloudmanagement" `
    -Project "RideHailing" `
    -PersonalAccessToken $PAT
```

### Step 5: Monitor Progress

Watch the console output:
- ✅ Green = Success
- ⚠️ Yellow = Warning
- ❌ Red = Error

The script will:
1. Create 9 Epics
2. Create ~25 Features and link to Epics
3. Create ~173 User Stories and link to Features

**Estimated Time**: 5-10 minutes

### Step 6: View Results

Your browser will automatically open to:
```
https://dev.azure.com/citadelcloudmanagement/RideHailing/_workitems/
```

---

## Verification (2 minutes)

### Quick Checks

1. **Count Work Items**:
   - Go to **Boards** → **Work Items**
   - Should see ~207 items total

2. **Check Epics**:
   - Filter by **Work Item Type = Epic**
   - Should see 9 Epics

3. **Verify Hierarchy**:
   - Open any User Story
   - Should show parent Feature
   - Feature should show parent Epic

### Run Validation Query

1. Go to **Boards** → **Queries**
2. Click **+ New query**
3. Add: `Work Item Type = Epic`
4. Click **Run query**
5. Should return 9 Epics

---

## Troubleshooting

### ❌ "Connection failed"

**Fix**: Check your PAT is correct and has work item permissions

### ❌ "Cannot find path"

**Fix**: Ensure CSV file exists at:
```
C:\Users\kogun\OneDrive\Documents\RideFlow\AZURE_DEVOPS_WORK_ITEMS.csv
```

### ❌ "Access denied"

**Fix**:
1. Verify you're a Contributor on the RideHailing project
2. Regenerate PAT with correct scopes

### ⚠️ "Warning: Parent not found"

**Impact**: Work item created but not linked to parent

**Fix**: Manually link after import:
1. Open orphaned item
2. Click **Add link** → **Add existing item** → **Parent**
3. Select parent and save

---

## What Gets Imported?

### 9 Epics
- User Authentication System
- Rider Mobile App
- Driver Mobile App
- Admin Dashboard
- Payment Processing
- Real-time Tracking
- Notification System
- Backend API Services
- Infrastructure & DevOps

### ~25 Features
Examples:
- Email/Password Authentication
- Phone OTP Authentication
- OAuth Integration
- Password Reset Flow
- Session Management
- Ride Booking Interface
- Real-time Ride Tracking
- Driver Earnings Dashboard
- (and more...)

### ~173 User Stories
Examples:
- As a rider I can register with email and password
- As a rider I can login with email and password
- As a driver I can accept a ride request
- As an admin I can view all users
- (and many more...)

---

## Post-Import Tasks

### Immediate (5 minutes)

1. **Assign Area Paths**:
   - Select all work items
   - Set Area Path to appropriate team area

2. **Set Iteration**:
   - Assign to current or upcoming sprint
   - Or leave in Backlog

3. **Verify Tags**:
   - Check tags are correctly applied
   - Add any missing tags

### Within 24 Hours

1. **Team Review**:
   - Share Azure DevOps Boards URL with team
   - Review Epic and Feature priorities

2. **Sprint Planning**:
   - Prioritize User Stories
   - Assign story points
   - Move stories to sprint

3. **Assign Owners**:
   - Assign Epics to leads
   - Assign Features to teams
   - Assign Stories to developers

---

## File Locations

| File | Location |
|------|----------|
| Import Script | `C:\Users\kogun\OneDrive\Documents\RideFlow\scripts\import-work-items.ps1` |
| Source CSV | `C:\Users\kogun\OneDrive\Documents\RideFlow\AZURE_DEVOPS_WORK_ITEMS.csv` |
| Source JSON | `C:\Users\kogun\OneDrive\Documents\RideFlow\AZURE_DEVOPS_WORK_ITEMS.json` |
| Import Log | `C:\Users\kogun\OneDrive\Documents\RideFlow\scripts\import-log-*.txt` |
| Full Guide | `C:\Users\kogun\OneDrive\Documents\RideFlow\scripts\IMPORT_INSTRUCTIONS.md` |
| Validation Queries | `C:\Users\kogun\OneDrive\Documents\RideFlow\scripts\VALIDATION_QUERIES.md` |

---

## Azure DevOps Links

| Resource | URL |
|----------|-----|
| Organization | https://dev.azure.com/citadelcloudmanagement |
| Project | https://dev.azure.com/citadelcloudmanagement/RideHailing |
| Boards | https://dev.azure.com/citadelcloudmanagement/RideHailing/_boards |
| Work Items | https://dev.azure.com/citadelcloudmanagement/RideHailing/_workitems |
| Queries | https://dev.azure.com/citadelcloudmanagement/RideHailing/_queries |
| Settings | https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings |

---

## Command Reference

### Basic Import
```powershell
.\import-work-items.ps1 `
    -Organization "citadelcloudmanagement" `
    -Project "RideHailing" `
    -PersonalAccessToken "your-pat"
```

### Dry Run (Test Only)
```powershell
.\import-work-items.ps1 `
    -Organization "citadelcloudmanagement" `
    -Project "RideHailing" `
    -PersonalAccessToken "your-pat" `
    -DryRun
```

### Custom CSV Path
```powershell
.\import-work-items.ps1 `
    -Organization "citadelcloudmanagement" `
    -Project "RideHailing" `
    -PersonalAccessToken "your-pat" `
    -CsvPath "C:\path\to\custom.csv"
```

---

## Script Parameters

| Parameter | Required | Default | Description |
|-----------|----------|---------|-------------|
| `Organization` | Yes | - | Azure DevOps org name |
| `Project` | Yes | - | Project name |
| `PersonalAccessToken` | Yes | - | Your PAT |
| `CsvPath` | No | Auto-detected | Path to CSV file |
| `DryRun` | No | False | Test without creating |

---

## Success Indicators

✅ Script completes without errors
✅ Browser opens to Azure DevOps Boards
✅ Log file shows "Successfully created: X work items"
✅ Log file shows "Errors encountered: 0"
✅ You can see Epics in Boards view
✅ User Stories show parent Features
✅ Features show parent Epics

---

## Next Steps

1. **Read Full Documentation**:
   - `IMPORT_INSTRUCTIONS.md` - Detailed import guide
   - `VALIDATION_QUERIES.md` - Queries to validate import

2. **Customize Work Items**:
   - Update descriptions
   - Refine acceptance criteria
   - Adjust priorities

3. **Plan First Sprint**:
   - Create sprint/iteration
   - Move stories to sprint
   - Assign to team members
   - Start development!

---

## Support

### Documentation
- Import Instructions: `IMPORT_INSTRUCTIONS.md`
- Validation Queries: `VALIDATION_QUERIES.md`
- Azure DevOps Docs: https://docs.microsoft.com/azure/devops/boards/

### Logs
Check log file for detailed output:
```powershell
# View latest log
Get-ChildItem "C:\Users\kogun\OneDrive\Documents\RideFlow\scripts\import-log-*.txt" |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1 |
    Get-Content
```

### Common Issues
See "Troubleshooting" section in `IMPORT_INSTRUCTIONS.md`

---

## One-Liner Commands

### Import Everything (Copy-Paste Ready)
```powershell
cd "C:\Users\kogun\OneDrive\Documents\RideFlow\scripts"; .\import-work-items.ps1 -Organization "citadelcloudmanagement" -Project "RideHailing" -PersonalAccessToken "YOUR_PAT_HERE"
```

### Dry Run Test (Copy-Paste Ready)
```powershell
cd "C:\Users\kogun\OneDrive\Documents\RideFlow\scripts"; .\import-work-items.ps1 -Organization "citadelcloudmanagement" -Project "RideHailing" -PersonalAccessToken "YOUR_PAT_HERE" -DryRun
```

**Remember to replace `YOUR_PAT_HERE` with your actual token!**

---

## Estimated Timeline

| Task | Time | Status |
|------|------|--------|
| Get PAT | 2 min | ⏳ |
| Open PowerShell | 1 min | ⏳ |
| Run dry run | 2 min | ⏳ |
| Run import | 8 min | ⏳ |
| Verify results | 2 min | ⏳ |
| **Total** | **15 min** | |

---

**You're ready to import! Start with Step 1 above.** 🚀
