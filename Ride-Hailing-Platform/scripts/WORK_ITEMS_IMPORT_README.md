# Azure DevOps Work Items Import - Complete Guide

Scripts and documentation for importing RideFlow work items into Azure DevOps Boards.

---

## Quick Links

- **Quick Start (15 min)**: `QUICK_START.md`
- **Full Guide**: `IMPORT_INSTRUCTIONS.md`
- **Validation Queries**: `VALIDATION_QUERIES.md`
- **Import Script**: `import-work-items.ps1`

---

## Overview

This toolkit automates the import of 207+ work items into Azure DevOps Boards:
- 9 Epics
- ~25 Features
- ~173 User Stories

With proper hierarchy and parent-child relationships maintained automatically.

---

## Getting Started (5 Steps)

### 1. Create Personal Access Token
Visit: https://dev.azure.com/citadelcloudmanagement/_usersSettings/tokens
- Name: `RideFlow Work Items Import`
- Scope: **Work Items (Read, write, & manage)**
- Copy the token

### 2. Open PowerShell
```powershell
cd "C:\Users\kogun\OneDrive\Documents\RideFlow\scripts"
```

### 3. Set Your Token
```powershell
$PAT = "your-token-here"
```

### 4. Test (Dry Run)
```powershell
.\import-work-items.ps1 `
    -Organization "citadelcloudmanagement" `
    -Project "RideHailing" `
    -PersonalAccessToken $PAT `
    -DryRun
```

### 5. Import
```powershell
.\import-work-items.ps1 `
    -Organization "citadelcloudmanagement" `
    -Project "RideHailing" `
    -PersonalAccessToken $PAT
```

---

## What Gets Imported

### 9 Epics
1. User Authentication System
2. Rider Mobile App
3. Driver Mobile App
4. Admin Dashboard
5. Payment Processing
6. Real-time Tracking
7. Notification System
8. Backend API Services
9. Infrastructure & DevOps

### Sample Features
- Email/Password Authentication
- Phone OTP Authentication
- OAuth Integration (Google, Apple)
- Ride Booking Interface
- Real-time Ride Tracking
- Driver Earnings Dashboard
- Payment Method Management
- API Gateway
- Docker Containerization
- CI/CD Pipeline

### Sample User Stories
- As a rider I can register with email and password
- As a rider I can login with email and password
- As a driver I can accept a ride request
- As a driver I can navigate to pickup location
- As an admin I can view all users
- As an admin I can view platform metrics
- (and 167+ more...)

---

## Features

### Automated Import
- Creates all work items in correct order (Epics → Features → Stories)
- Automatically links children to parents
- Maps CSV columns to Azure DevOps fields
- Handles 200+ items efficiently

### Progress Tracking
- Real-time console output with color coding:
  - 🟢 Green = Success
  - 🟡 Yellow = Warning
  - 🔴 Red = Error
- Progress bars for each work item type
- Detailed timestamped log files

### Data Validation
- Dry run mode to test without creating items
- Connection testing before import
- Parent ID validation
- CSV format validation

### Error Handling
- Rate limiting to avoid API throttling
- Retry logic for transient failures
- Detailed error logging
- Partial success handling

---

## Files in This Package

### Scripts
| File | Purpose |
|------|---------|
| `import-work-items.ps1` | Main PowerShell import script |

### Documentation
| File | Purpose |
|------|---------|
| `QUICK_START.md` | 15-minute quick start guide |
| `IMPORT_INSTRUCTIONS.md` | Comprehensive import guide (all methods) |
| `VALIDATION_QUERIES.md` | 25+ validation and reporting queries |
| `WORK_ITEMS_IMPORT_README.md` | This file |

### Source Data
| File | Location | Purpose |
|------|----------|---------|
| `AZURE_DEVOPS_WORK_ITEMS.csv` | Parent directory | CSV source data |
| `AZURE_DEVOPS_WORK_ITEMS.json` | Parent directory | JSON source data |

### Generated Files
| File | Purpose |
|------|---------|
| `import-log-YYYYMMDD-HHmmss.txt` | Timestamped import logs |

---

## Script Parameters

```powershell
.\import-work-items.ps1 `
    -Organization "citadelcloudmanagement" `    # Required
    -Project "RideHailing" `                    # Required
    -PersonalAccessToken "your-pat" `           # Required
    -CsvPath "path\to\file.csv" `              # Optional (auto-detected)
    -DryRun                                     # Optional (test mode)
```

| Parameter | Required | Default | Description |
|-----------|----------|---------|-------------|
| `Organization` | Yes | - | Azure DevOps organization name |
| `Project` | Yes | - | Project name |
| `PersonalAccessToken` | Yes | - | Your PAT with work item permissions |
| `CsvPath` | No | Auto-detected | Path to CSV file |
| `DryRun` | No | False | Validate without creating items |

---

## Import Methods Comparison

### Method 1: PowerShell Script (This Tool)
**Pros**:
- ✅ Fully automated
- ✅ Handles parent-child linking
- ✅ Progress tracking and logging
- ✅ Error handling
- ✅ Dry run testing
- ✅ Efficient for 200+ items

**Cons**:
- ⚠️ Requires PowerShell
- ⚠️ Requires PAT setup

**Best For**: Bulk imports with hierarchy

### Method 2: Manual CSV Import
**Pros**:
- ✅ Built into Azure DevOps
- ✅ No scripting required
- ✅ Good for small batches

**Cons**:
- ⚠️ Manual parent-child linking
- ⚠️ Time-consuming for 200+ items
- ⚠️ Prone to human error

**Best For**: Small imports, one-off tasks

### Method 3: Azure CLI
**Pros**:
- ✅ Cross-platform
- ✅ CI/CD integration
- ✅ Scriptable

**Cons**:
- ⚠️ Requires CLI installation
- ⚠️ Manual scripting needed
- ⚠️ Complex for hierarchies

**Best For**: Automation workflows

---

## Validation After Import

### Quick Checks
1. Go to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_workitems/
2. Count work items by type (should be 207+)
3. Open a User Story → verify parent Feature
4. Open a Feature → verify parent Epic

### Run Validation Queries

#### Query 1: Count All Work Items
```
State = Any
```
Group by: Work Item Type

**Expected**:
- Epic: 9
- Feature: ~25
- User Story: ~173

#### Query 2: Find Orphaned Features
```
Work Item Type = Feature
AND Parent = (empty)
```

**Expected**: 0 results

#### Query 3: Find Orphaned User Stories
```
Work Item Type = User Story
AND Parent = (empty)
```

**Expected**: 0 results

**See `VALIDATION_QUERIES.md` for 25+ more queries**

---

## Troubleshooting

### Issue: "Connection failed"
**Cause**: Invalid PAT or network issue

**Fix**:
1. Verify PAT is correct
2. Check PAT has work item permissions
3. Verify PAT hasn't expired
4. Check internet connection

### Issue: "Access denied"
**Cause**: Insufficient permissions

**Fix**:
1. Verify you're a Contributor on the project
2. Regenerate PAT with "Work Items (Read, write, & manage)" scope

### Issue: "Parent not found"
**Cause**: Parent ID doesn't exist

**Fix**:
1. Run dry run to identify issues
2. Ensure Epics are created first
3. Check Parent ID column in CSV

### Issue: Script hangs
**Cause**: API rate limiting or network issue

**Fix**:
1. Wait for rate limit to reset
2. Check internet connection
3. Increase delay in script (edit `Start-Sleep` values)

**More troubleshooting**: See `IMPORT_INSTRUCTIONS.md`

---

## Log Files

Import logs are saved with format:
```
import-log-YYYYMMDD-HHmmss.txt
```

**Contains**:
- Connection test results
- Each work item created with ID
- Parent-child links established
- Warnings and errors
- Summary statistics

**View latest log**:
```powershell
Get-ChildItem ".\import-log-*.txt" |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1 |
    Get-Content
```

---

## Best Practices

### Before Import
1. ✅ Run dry run first
2. ✅ Backup existing work items
3. ✅ Verify CSV format
4. ✅ Test PAT permissions
5. ✅ Review work item structure

### During Import
1. ✅ Monitor console output
2. ✅ Don't interrupt the script
3. ✅ Watch for errors/warnings
4. ✅ Check rate limit messages

### After Import
1. ✅ Review log file
2. ✅ Run validation queries
3. ✅ Verify parent-child links
4. ✅ Check sample work items
5. ✅ Set Area Paths and Iterations
6. ✅ Notify team members

---

## Timeline

| Task | Duration |
|------|----------|
| Get PAT | 2 min |
| Setup PowerShell | 1 min |
| Dry run | 2 min |
| Actual import | 8 min |
| Validation | 2 min |
| **Total** | **15 min** |

---

## Azure DevOps Links

| Resource | URL |
|----------|-----|
| Organization | https://dev.azure.com/citadelcloudmanagement |
| Project | https://dev.azure.com/citadelcloudmanagement/RideHailing |
| Boards | https://dev.azure.com/citadelcloudmanagement/RideHailing/_boards |
| Work Items | https://dev.azure.com/citadelcloudmanagement/RideHailing/_workitems |
| Queries | https://dev.azure.com/citadelcloudmanagement/RideHailing/_queries |
| Create PAT | https://dev.azure.com/citadelcloudmanagement/_usersSettings/tokens |

---

## Post-Import Tasks

### Immediate (5 min)
1. Verify all work items imported
2. Check parent-child links
3. Run validation queries

### Within 24 Hours
1. Set Area Paths for teams
2. Assign to Iterations/Sprints
3. Review and refine priorities
4. Add additional tags if needed

### Within Week
1. Assign owners to Epics
2. Assign Features to teams
3. Estimate User Stories (story points)
4. Start sprint planning

---

## Support Resources

### Documentation Files
- **Quick Start**: `QUICK_START.md` - Start here!
- **Full Guide**: `IMPORT_INSTRUCTIONS.md` - Detailed instructions
- **Validation**: `VALIDATION_QUERIES.md` - 25+ queries

### Microsoft Documentation
- **Azure DevOps REST API**: https://docs.microsoft.com/rest/api/azure/devops/
- **Work Items Guide**: https://docs.microsoft.com/azure/devops/boards/work-items/
- **CSV Import**: https://docs.microsoft.com/azure/devops/boards/queries/import-work-items-from-csv

### Log Files
Check `import-log-*.txt` files for detailed operation history

---

## Customization

### Modify CSV Before Import
Edit `AZURE_DEVOPS_WORK_ITEMS.csv`:
- Update titles, descriptions
- Change priorities
- Add/modify tags
- Adjust effort estimates

### Customize Script
Edit `import-work-items.ps1`:
- Add custom fields
- Modify rate limiting
- Change work item types
- Add validation logic

### Create Custom CSV
Required columns:
- Work Item Type (Epic, Feature, User Story)
- Title

Recommended columns:
- Description
- Priority (1-4)
- Tags (comma-separated)
- State (New, Active, Resolved, Closed)
- Parent ID (for linking)
- Acceptance Criteria (User Stories)
- Estimated Effort (Hours)

---

## Examples

### Basic Import
```powershell
.\import-work-items.ps1 `
    -Organization "citadelcloudmanagement" `
    -Project "RideHailing" `
    -PersonalAccessToken "your-pat"
```

### Dry Run Test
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
    -CsvPath "C:\custom\path\workitems.csv"
```

### Using Environment Variable
```powershell
$env:AZURE_DEVOPS_PAT = "your-pat"

.\import-work-items.ps1 `
    -Organization "citadelcloudmanagement" `
    -Project "RideHailing" `
    -PersonalAccessToken $env:AZURE_DEVOPS_PAT
```

---

## Success Indicators

✅ Script completes without errors
✅ Browser opens to Azure DevOps Boards
✅ Log shows "Successfully created: 207 work items"
✅ Log shows "Errors encountered: 0"
✅ All 9 Epics visible in Boards
✅ User Stories show parent Features
✅ Features show parent Epics
✅ Validation queries return expected counts

---

## Next Steps After Import

1. **Review Documentation**
   - Read `IMPORT_INSTRUCTIONS.md` for advanced topics
   - Study `VALIDATION_QUERIES.md` for reporting

2. **Configure Work Items**
   - Set Area Paths
   - Assign to Iterations
   - Update priorities
   - Add assignees

3. **Plan Sprints**
   - Create sprint iterations
   - Move stories to sprints
   - Assign story points
   - Start development

4. **Team Onboarding**
   - Share Azure DevOps Boards link
   - Train team on work item usage
   - Establish workflow practices
   - Set up notifications

---

## Version

**Version**: 1.0
**Date**: 2025-12-02
**Status**: Production Ready

---

## License

Internal use for RideFlow/RideHailing project.

---

**Ready to start? Open `QUICK_START.md` for step-by-step instructions!** 🚀
