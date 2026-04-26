# Azure DevOps Boards - Validation Queries

This document provides queries to validate imported work items and ensure data integrity.

---

## Table of Contents

1. [Basic Validation Queries](#basic-validation-queries)
2. [Hierarchy Validation Queries](#hierarchy-validation-queries)
3. [Data Quality Queries](#data-quality-queries)
4. [Reporting Queries](#reporting-queries)
5. [How to Use Queries](#how-to-use-queries)

---

## Basic Validation Queries

### Query 1: All Epics

**Purpose**: List all Epic work items to verify they were imported.

**Query**:
```
Work Item Type = Epic
AND State <> Removed
```

**Expected Result**: 9 Epics

**Columns to Display**:
- ID
- Title
- State
- Priority
- Tags
- Created Date

**How to Create**:
1. Go to **Boards** → **Queries**
2. Click **+ New query**
3. Add clause: `Work Item Type = Epic`
4. Add clause: `AND State <> Removed`
5. Click **Save query as** → Name: "All Epics"

---

### Query 2: All Features

**Purpose**: List all Feature work items.

**Query**:
```
Work Item Type = Feature
AND State <> Removed
```

**Expected Result**: ~25 Features (based on EPIC-001 structure)

**Columns to Display**:
- ID
- Title
- Parent (shows Epic title)
- State
- Priority
- Tags

---

### Query 3: All User Stories

**Purpose**: List all User Story work items.

**Query**:
```
Work Item Type = User Story
AND State <> Removed
```

**Expected Result**: ~173 User Stories

**Columns to Display**:
- ID
- Title
- Parent (shows Feature title)
- State
- Priority
- Story Points
- Tags

---

### Query 4: Count by Work Item Type

**Purpose**: Get count of each work item type.

**Query**:
```
State = Any
AND Area Path = RideHailing
```

**Configuration**:
1. Create query as above
2. Click **Column Options**
3. Add: `Work Item Type`
4. Click **Results** → **Group by** → **Work Item Type**

**Expected Results**:
- Epic: 9
- Feature: ~25
- User Story: ~173
- **Total**: ~207

---

## Hierarchy Validation Queries

### Query 5: Features Without Parents (Orphaned Features)

**Purpose**: Identify Features not linked to any Epic.

**Query**:
```
Work Item Type = Feature
AND Parent = (empty)
AND State <> Removed
```

**Expected Result**: 0 work items (no orphaned Features)

**If Found**:
1. Open each orphaned Feature
2. Click **Add link** → **Add existing item**
3. Link Type: **Parent**
4. Find and select the correct Epic
5. Save

---

### Query 6: User Stories Without Parents (Orphaned User Stories)

**Purpose**: Identify User Stories not linked to any Feature.

**Query**:
```
Work Item Type = User Story
AND Parent = (empty)
AND State <> Removed
```

**Expected Result**: 0 work items (no orphaned User Stories)

**If Found**:
1. Open each orphaned User Story
2. Click **Add link** → **Add existing item**
3. Link Type: **Parent**
4. Find and select the correct Feature
5. Save

---

### Query 7: Complete Hierarchy Tree

**Purpose**: Visualize the entire Epic → Feature → User Story hierarchy.

**Query Type**: Tree of Work Items

**Configuration**:
1. Create new query
2. Change **Query type** to: **Tree of work items**
3. Tree query clauses:
   ```
   Work Item Type = Epic
   OR Work Item Type = Feature
   OR Work Item Type = User Story
   ```
4. Link Type: **Parent/Child**

**Expected Structure**:
```
Epic: User Authentication System
├── Feature: Email/Password Authentication
│   ├── User Story: As a rider I can register with email...
│   ├── User Story: As a rider I can login with email...
│   ├── User Story: As a driver I can register...
│   ├── User Story: As a driver I can login...
│   └── User Story: As an admin I can login...
├── Feature: Phone OTP Authentication
│   ├── User Story: As a rider I can login with phone OTP...
│   └── (more stories...)
└── (more features...)
```

---

### Query 8: Epic with All Children

**Purpose**: See a specific Epic and all its children (Features and User Stories).

**Query Type**: Work items and direct links

**Configuration**:
1. Query Type: **Work items and direct links**
2. Top-level work items:
   ```
   Work Item Type = Epic
   AND Title Contains "Authentication"
   ```
3. Linked work items:
   ```
   Work Item Type = Feature
   OR Work Item Type = User Story
   ```
4. Link Type: **Child**

---

## Data Quality Queries

### Query 9: Work Items Without Descriptions

**Purpose**: Find work items missing descriptions.

**Query**:
```
Description = (empty)
AND State <> Removed
AND State <> Closed
```

**Action**: Add descriptions to provide context.

---

### Query 10: User Stories Without Acceptance Criteria

**Purpose**: Find User Stories missing acceptance criteria.

**Query**:
```
Work Item Type = User Story
AND Acceptance Criteria = (empty)
AND State <> Removed
```

**Action**: Add acceptance criteria to define "done" clearly.

---

### Query 11: Work Items Without Tags

**Purpose**: Identify work items that need tagging.

**Query**:
```
Tags = (empty)
AND State <> Removed
AND State <> Closed
```

**Action**: Add relevant tags for better categorization.

---

### Query 12: High Priority Work Items

**Purpose**: List all high-priority work.

**Query**:
```
Priority = 1
AND State <> Closed
AND State <> Removed
ORDER BY Work Item Type DESC
```

**Use Case**: Sprint planning, focus areas.

---

### Query 13: Work Items Without Effort Estimates

**Purpose**: Find User Stories without story points.

**Query**:
```
Work Item Type = User Story
AND Story Points = (empty)
AND State <> Removed
```

**Action**: Estimate story points for sprint planning.

---

## Reporting Queries

### Query 14: Work Items by Epic

**Purpose**: Group all work by Epic for reporting.

**Query**:
```
Work Item Type = Epic
OR Work Item Type = Feature
OR Work Item Type = User Story
```

**Configuration**:
- Save as: "Work Items by Epic"
- View: **Group by Parent**

---

### Query 15: Work Items by Tag

**Purpose**: Filter work by specific tags.

**Query Example - Authentication Work**:
```
Tags Contains "Authentication"
AND State <> Removed
```

**Query Example - Frontend Work**:
```
Tags Contains "Frontend"
AND State <> Removed
```

**Query Example - Backend Work**:
```
Tags Contains "Backend"
AND State <> Removed
```

---

### Query 16: Work Items by State

**Purpose**: Track progress by state.

**Query - New Work**:
```
State = New
```

**Query - Active Work**:
```
State = Active
```

**Query - Completed Work**:
```
State = Closed
OR State = Resolved
```

---

### Query 17: Recently Created Work Items

**Purpose**: Track newly added work items.

**Query**:
```
Created Date >= @Today - 7
ORDER BY Created Date DESC
```

**Use Case**: Review recent imports or additions.

---

### Query 18: Work Distribution by Epic

**Purpose**: Count Features and User Stories per Epic.

**Configuration**:
1. Create query:
   ```
   Work Item Type = Epic
   ```
2. Add columns:
   - Child Count
   - Descendant Count
3. View results

**Expected**:
- EPIC-001 (Authentication): ~5 Features, ~30+ User Stories
- EPIC-002 (Rider App): ~4 Features, ~40+ User Stories
- EPIC-003 (Driver App): ~4 Features, ~40+ User Stories
- Etc.

---

### Query 19: Epics by Priority

**Purpose**: Prioritize Epic-level work.

**Query**:
```
Work Item Type = Epic
ORDER BY Priority ASC
```

**Columns**:
- ID
- Title
- Priority
- State
- Child Count
- Tags

---

### Query 20: Burndown Data - Sprint Ready Stories

**Purpose**: Get User Stories ready for sprint planning.

**Query**:
```
Work Item Type = User Story
AND Story Points > 0
AND Acceptance Criteria <> (empty)
AND State = New
ORDER BY Priority ASC
```

---

## How to Use Queries

### Creating a Query

1. Navigate to **Boards** → **Queries**
2. Click **+ New query**
3. Build query using clauses:
   - Click **+ Add new clause**
   - Select field (e.g., Work Item Type)
   - Select operator (e.g., =, Contains, <>)
   - Enter value
4. Add multiple clauses with AND/OR
5. Configure columns to display
6. Click **Run query**
7. Click **Save query as...** to save

### Query Types

**Flat list of work items**:
- Simple list view
- Good for: Listing items of same type

**Work items and direct links**:
- Shows linked work items
- Good for: Parent-child relationships

**Tree of work items**:
- Hierarchical view
- Good for: Visualizing Epic → Feature → Story structure

### Sharing Queries

1. Save query under **Shared Queries** folder
2. Right-click query → **Security**
3. Add team members with **Read** permission

### Favoriting Queries

1. Find query in list
2. Click ⭐ icon to favorite
3. Appears in **Favorites** section for quick access

---

## Advanced Query Examples

### Query 21: Cross-Epic Dependencies

**Purpose**: Find links between different Epics.

**Query Type**: Work items and direct links

**Configuration**:
1. Top-level:
   ```
   Work Item Type = Feature
   OR Work Item Type = User Story
   ```
2. Linked items:
   ```
   Link Type = Related
   ```

---

### Query 22: Blocked Work Items

**Purpose**: Identify blocked work.

**Query**:
```
Tags Contains "Blocked"
OR State = Blocked
AND State <> Closed
```

---

### Query 23: Work Items Modified Recently

**Purpose**: Track recent changes.

**Query**:
```
Changed Date >= @Today - 3
ORDER BY Changed Date DESC
```

---

### Query 24: Sprint Planning - Story Point Summary

**Purpose**: Calculate total story points.

**Query**:
```
Work Item Type = User Story
AND Story Points > 0
AND State = New OR State = Active
```

**View**: Pivot to sum Story Points

---

### Query 25: Work Items by Assigned User

**Purpose**: See who's working on what.

**Query**:
```
Assigned To = @Me
AND State = Active
```

**Variation - Team View**:
```
Assigned To <> (empty)
AND State = Active
ORDER BY Assigned To
```

---

## Query Folders Structure

Organize queries in folders:

```
Shared Queries/
├── 00-Validation/
│   ├── All Epics
│   ├── All Features
│   ├── All User Stories
│   ├── Orphaned Features
│   └── Orphaned User Stories
├── 01-By Type/
│   ├── Epics by Priority
│   ├── Features by Epic
│   └── Stories by Feature
├── 02-By Status/
│   ├── New Work Items
│   ├── Active Work Items
│   └── Completed Work Items
├── 03-Data Quality/
│   ├── Missing Descriptions
│   ├── Missing Acceptance Criteria
│   ├── Missing Effort
│   └── Missing Tags
└── 04-Reporting/
    ├── Work Distribution
    ├── Sprint Planning
    └── Burndown Data
```

---

## Exporting Query Results

### To Excel
1. Run query
2. Click **⋮** (more options)
3. Select **Export to Excel**
4. Open downloaded file

### To CSV
1. Run query
2. Open in Excel (as above)
3. **File** → **Save As** → **CSV**

### To Email
1. Run query
2. Click **⋮** → **Email query**
3. Enter recipients
4. Add message
5. Send

---

## Query Shortcuts

| Shortcut | Description |
|----------|-------------|
| `Ctrl + Q` | Open query search |
| `Alt + Q` | New query |
| `Ctrl + S` | Save query |
| `F5` | Refresh query results |
| `Ctrl + Shift + F` | Advanced filter |

---

## Query Macros

Use macros for dynamic queries:

| Macro | Description |
|-------|-------------|
| `@Me` | Current user |
| `@Today` | Today's date |
| `@StartOfWeek` | Start of current week |
| `@StartOfMonth` | Start of current month |
| `@Project` | Current project |
| `@CurrentIteration` | Current sprint/iteration |

**Example**:
```
Created Date >= @StartOfWeek
AND Assigned To = @Me
```

---

## Validation Checklist

After import, verify:

- [ ] Query 1: All 9 Epics exist
- [ ] Query 2: All Features exist and counted
- [ ] Query 3: All User Stories exist and counted
- [ ] Query 5: No orphaned Features (result = 0)
- [ ] Query 6: No orphaned User Stories (result = 0)
- [ ] Query 7: Hierarchy tree shows proper structure
- [ ] Query 9: Descriptions populated
- [ ] Query 10: Acceptance criteria added to User Stories
- [ ] Query 11: Tags applied
- [ ] Query 12: High priority items identified
- [ ] All work items have Area Path set
- [ ] All work items have correct Work Item Type

---

## Troubleshooting Query Issues

### Issue: Query returns no results

**Check**:
- Area Path filter (should include "RideHailing")
- Iteration Path filter
- State filter (exclude "Removed")
- Work Item Type spelling

### Issue: Parent field shows "(empty)"

**Solution**:
- Work item has no parent link
- Create parent-child link manually

### Issue: Can't see all columns

**Solution**:
1. Click **Column Options**
2. Add missing columns
3. Save query

---

## Additional Resources

- **Query Documentation**: https://docs.microsoft.com/azure/devops/boards/queries/
- **WIQL Reference**: https://docs.microsoft.com/azure/devops/boards/queries/wiql-syntax
- **Query Operators**: https://docs.microsoft.com/azure/devops/boards/queries/query-operators-variables

---

**For more validation and import instructions, see**: `IMPORT_INSTRUCTIONS.md`
