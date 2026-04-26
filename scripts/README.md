# RideFlow Scripts Directory

This directory contains automation scripts and documentation for managing the RideFlow/RideHailing project infrastructure.

## Available Scripts

### Branch Policy Configuration

Configure Azure DevOps branch policies for the RideHailing repository.

#### Files
- `configure-branch-policies.ps1` - PowerShell script to automate branch policy setup
- `BRANCH_POLICY_DOCUMENTATION.md` - Comprehensive guide with step-by-step instructions
- `BRANCH_POLICY_QUICK_REFERENCE.md` - Quick reference for common tasks

#### Quick Start

```powershell
# Run the automated configuration
.\configure-branch-policies.ps1 -PersonalAccessToken "your-pat-token"
```

#### What It Does

The script configures the following branch policies:

**MAIN Branch (Production)**
- Requires 2 reviewers
- Requires work item linking
- Requires comment resolution
- Requires CI build to pass
- Only allows squash merge
- Resets votes on new changes

**DEVELOP Branch (Integration)**
- Requires 1 reviewer
- Requires CI build to pass
- Allows merge and squash merge
- Resets votes on new changes

## Prerequisites

### For PowerShell Script
1. PowerShell 5.1 or later
2. Azure DevOps Personal Access Token (PAT) with:
   - Code (Read & Write) permissions
   - Build (Read) permissions
   - Project and Team (Read) permissions

### Creating a PAT
1. Visit: https://dev.azure.com/citadelcloudmanagement
2. User Settings > Personal Access Tokens
3. Create new token with required scopes
4. Copy and store securely

## Documentation

- **Complete Guide**: See `BRANCH_POLICY_DOCUMENTATION.md` for:
  - Detailed policy explanations
  - Manual configuration steps
  - Troubleshooting guides
  - Best practices
  - API examples

- **Quick Reference**: See `BRANCH_POLICY_QUICK_REFERENCE.md` for:
  - Quick commands
  - Checklists
  - Common fixes
  - Policy summaries

## Repository Information

- **Organization**: citadelcloudmanagement
- **Project**: RideHailing
- **Repository**: RideHailing
- **Settings URL**: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/repositories

## Usage Examples

### Basic Usage
```powershell
.\configure-branch-policies.ps1 -PersonalAccessToken "your-pat"
```

### With Environment Variable
```powershell
$env:AZURE_DEVOPS_PAT = "your-pat"
.\configure-branch-policies.ps1 -PersonalAccessToken $env:AZURE_DEVOPS_PAT
```

### Custom Parameters
```powershell
.\configure-branch-policies.ps1 `
    -Organization "citadelcloudmanagement" `
    -Project "RideHailing" `
    -Repository "RideHailing" `
    -PersonalAccessToken "your-pat"
```

## Support

For issues or questions:
1. Check the documentation files
2. Review troubleshooting section
3. Create a work item in Azure Boards
4. Tag with "DevOps" and "Branch-Policy"

## Additional Scripts

More scripts will be added to this directory as the project evolves. Check back for:
- CI/CD pipeline configuration
- Environment setup scripts
- Database migration scripts
- Deployment automation

---

**Last Updated**: 2025-12-02
