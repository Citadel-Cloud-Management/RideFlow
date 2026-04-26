<#
.SYNOPSIS
    Configure Branch Policies for RideHailing Repository in Azure DevOps

.DESCRIPTION
    This PowerShell script configures branch policies for the main and develop branches
    in the RideHailing repository using Azure DevOps REST API.

.PARAMETER Organization
    Azure DevOps Organization name (default: citadelcloudmanagement)

.PARAMETER Project
    Azure DevOps Project name (default: RideHailing)

.PARAMETER Repository
    Repository name (default: RideHailing)

.PARAMETER PersonalAccessToken
    Azure DevOps Personal Access Token with Code (Read & Write) permissions

.EXAMPLE
    .\configure-branch-policies.ps1 -PersonalAccessToken "your-pat-here"

.NOTES
    Author: Azure DevOps Branch Policy Specialist
    Date: 2025-12-02
    Requires: Azure DevOps Personal Access Token with appropriate permissions
#>

[CmdletBinding()]
param(
    [Parameter(Mandatory=$false)]
    [string]$Organization = "citadelcloudmanagement",

    [Parameter(Mandatory=$false)]
    [string]$Project = "RideHailing",

    [Parameter(Mandatory=$false)]
    [string]$Repository = "RideHailing",

    [Parameter(Mandatory=$true)]
    [string]$PersonalAccessToken
)

# Set error action preference
$ErrorActionPreference = "Stop"

# Azure DevOps REST API version
$ApiVersion = "7.1-preview.1"
$BaseUrl = "https://dev.azure.com/$Organization/$Project/_apis"

# Encode PAT for authentication
$EncodedPat = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes(":$PersonalAccessToken"))
$Headers = @{
    "Authorization" = "Basic $EncodedPat"
    "Content-Type" = "application/json"
}

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Azure DevOps Branch Policy Configuration" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Organization: $Organization" -ForegroundColor Yellow
Write-Host "Project: $Project" -ForegroundColor Yellow
Write-Host "Repository: $Repository" -ForegroundColor Yellow
Write-Host ""

#region Helper Functions

function Get-RepositoryId {
    param(
        [string]$RepositoryName
    )

    try {
        $url = "$BaseUrl/git/repositories/$RepositoryName`?api-version=$ApiVersion"
        $response = Invoke-RestMethod -Uri $url -Headers $Headers -Method Get
        return $response.id
    }
    catch {
        Write-Error "Failed to get repository ID: $_"
        throw
    }
}

function Get-BuildDefinitions {
    try {
        $url = "$BaseUrl/build/definitions?api-version=7.1"
        $response = Invoke-RestMethod -Uri $url -Headers $Headers -Method Get
        return $response.value
    }
    catch {
        Write-Warning "Failed to get build definitions: $_"
        return @()
    }
}

function Remove-ExistingPolicies {
    param(
        [string]$BranchName
    )

    try {
        $url = "$BaseUrl/policy/configurations?api-version=$ApiVersion"
        $policies = Invoke-RestMethod -Uri $url -Headers $Headers -Method Get

        $branchRef = "refs/heads/$BranchName"
        $policiesToDelete = $policies.value | Where-Object {
            $_.settings.scope | Where-Object { $_.refName -eq $branchRef }
        }

        foreach ($policy in $policiesToDelete) {
            $deleteUrl = "$BaseUrl/policy/configurations/$($policy.id)?api-version=$ApiVersion"
            Invoke-RestMethod -Uri $deleteUrl -Headers $Headers -Method Delete | Out-Null
            Write-Host "  Removed existing policy: $($policy.type.displayName)" -ForegroundColor Gray
        }
    }
    catch {
        Write-Warning "Error removing existing policies: $_"
    }
}

function New-BranchPolicy {
    param(
        [string]$BranchName,
        [hashtable]$PolicyConfiguration
    )

    try {
        $url = "$BaseUrl/policy/configurations?api-version=$ApiVersion"
        $body = $PolicyConfiguration | ConvertTo-Json -Depth 10

        $response = Invoke-RestMethod -Uri $url -Headers $Headers -Method Post -Body $body
        return $response
    }
    catch {
        Write-Error "Failed to create policy for branch '$BranchName': $_"
        Write-Error "Request Body: $body"
        throw
    }
}

function New-MinimumReviewersPolicy {
    param(
        [string]$RepositoryId,
        [string]$BranchName,
        [int]$MinimumReviewers,
        [bool]$CreatorVoteCounts = $false,
        [bool]$AllowDownvotes = $false,
        [bool]$ResetOnSourcePush = $true
    )

    $branchRef = "refs/heads/$BranchName"

    $policy = @{
        isEnabled = $true
        isBlocking = $true
        type = @{
            id = "fa4e907d-c16b-4a4c-9dfa-4906e5d171dd" # Minimum number of reviewers policy type
        }
        settings = @{
            minimumApproverCount = $MinimumReviewers
            creatorVoteCounts = $CreatorVoteCounts
            allowDownvotes = $AllowDownvotes
            resetOnSourcePush = $ResetOnSourcePush
            scope = @(
                @{
                    repositoryId = $RepositoryId
                    refName = $branchRef
                    matchKind = "exact"
                }
            )
        }
    }

    return $policy
}

function New-CommentResolutionPolicy {
    param(
        [string]$RepositoryId,
        [string]$BranchName
    )

    $branchRef = "refs/heads/$BranchName"

    $policy = @{
        isEnabled = $true
        isBlocking = $true
        type = @{
            id = "c6a1889d-b943-4856-b76f-9e46bb6b0df2" # Comment resolution policy type
        }
        settings = @{
            scope = @(
                @{
                    repositoryId = $RepositoryId
                    refName = $branchRef
                    matchKind = "exact"
                }
            )
        }
    }

    return $policy
}

function New-WorkItemLinkingPolicy {
    param(
        [string]$RepositoryId,
        [string]$BranchName
    )

    $branchRef = "refs/heads/$BranchName"

    $policy = @{
        isEnabled = $true
        isBlocking = $true
        type = @{
            id = "40e92b44-2fe1-4dd6-b3d8-74a9c21d0c6e" # Work item linking policy type
        }
        settings = @{
            scope = @(
                @{
                    repositoryId = $RepositoryId
                    refName = $branchRef
                    matchKind = "exact"
                }
            )
        }
    }

    return $policy
}

function New-BuildValidationPolicy {
    param(
        [string]$RepositoryId,
        [string]$BranchName,
        [string]$BuildDefinitionId,
        [string]$DisplayName = "CI Build Validation",
        [int]$ValidDuration = 720
    )

    $branchRef = "refs/heads/$BranchName"

    $policy = @{
        isEnabled = $true
        isBlocking = $true
        type = @{
            id = "0609b952-1397-4640-95ec-e00a01b2c241" # Build validation policy type
        }
        settings = @{
            buildDefinitionId = [int]$BuildDefinitionId
            displayName = $DisplayName
            queueOnSourceUpdateOnly = $true
            manualQueueOnly = $false
            validDuration = $ValidDuration
            scope = @(
                @{
                    repositoryId = $RepositoryId
                    refName = $branchRef
                    matchKind = "exact"
                }
            )
        }
    }

    return $policy
}

function New-MergeStrategyPolicy {
    param(
        [string]$RepositoryId,
        [string]$BranchName,
        [bool]$AllowSquash = $true,
        [bool]$AllowMerge = $false,
        [bool]$AllowRebase = $false,
        [bool]$AllowRebaseMerge = $false
    )

    $branchRef = "refs/heads/$BranchName"

    $policy = @{
        isEnabled = $true
        isBlocking = $true
        type = @{
            id = "fa4e907d-c16b-4a4c-9dfa-4916e5d171ab" # Merge strategy policy type
        }
        settings = @{
            allowSquash = $AllowSquash
            allowMerge = $AllowMerge
            allowRebase = $AllowRebase
            allowRebaseMerge = $AllowRebaseMerge
            scope = @(
                @{
                    repositoryId = $RepositoryId
                    refName = $branchRef
                    matchKind = "exact"
                }
            )
        }
    }

    return $policy
}

function New-RequiredReviewersPolicy {
    param(
        [string]$RepositoryId,
        [string]$BranchName,
        [array]$RequiredReviewerIds
    )

    $branchRef = "refs/heads/$BranchName"

    $policy = @{
        isEnabled = $true
        isBlocking = $true
        type = @{
            id = "fd2167ab-b0be-447a-8ec8-39368250530e" # Required reviewers policy type
        }
        settings = @{
            requiredReviewerIds = $RequiredReviewerIds
            filenamePatterns = @("*")
            scope = @(
                @{
                    repositoryId = $RepositoryId
                    refName = $branchRef
                    matchKind = "exact"
                }
            )
        }
    }

    return $policy
}

#endregion

#region Main Script

try {
    # Get Repository ID
    Write-Host "Step 1: Retrieving repository information..." -ForegroundColor Cyan
    $repoId = Get-RepositoryId -RepositoryName $Repository
    Write-Host "  Repository ID: $repoId" -ForegroundColor Green
    Write-Host ""

    # Get Build Definitions
    Write-Host "Step 2: Retrieving build definitions..." -ForegroundColor Cyan
    $buildDefinitions = Get-BuildDefinitions
    if ($buildDefinitions.Count -gt 0) {
        Write-Host "  Found $($buildDefinitions.Count) build definition(s):" -ForegroundColor Green
        foreach ($build in $buildDefinitions) {
            Write-Host "    - $($build.name) (ID: $($build.id))" -ForegroundColor Gray
        }
    } else {
        Write-Warning "  No build definitions found. Build validation policies will need to be configured manually."
    }
    Write-Host ""

    #region Configure MAIN Branch Policies

    Write-Host "========================================" -ForegroundColor Cyan
    Write-Host "Configuring MAIN Branch Policies" -ForegroundColor Cyan
    Write-Host "========================================" -ForegroundColor Cyan
    Write-Host ""

    # Remove existing policies for main branch
    Write-Host "Cleaning up existing policies for 'main' branch..." -ForegroundColor Yellow
    Remove-ExistingPolicies -BranchName "main"
    Write-Host ""

    # 1. Minimum Reviewers Policy (2 reviewers required)
    Write-Host "Creating policy: Minimum 2 reviewers..." -ForegroundColor Yellow
    $minReviewersMain = New-MinimumReviewersPolicy `
        -RepositoryId $repoId `
        -BranchName "main" `
        -MinimumReviewers 2 `
        -CreatorVoteCounts $false `
        -AllowDownvotes $false `
        -ResetOnSourcePush $true

    $result = New-BranchPolicy -BranchName "main" -PolicyConfiguration $minReviewersMain
    Write-Host "  Policy created successfully (ID: $($result.id))" -ForegroundColor Green
    Write-Host ""

    # 2. Comment Resolution Policy
    Write-Host "Creating policy: Comment resolution..." -ForegroundColor Yellow
    $commentResMain = New-CommentResolutionPolicy `
        -RepositoryId $repoId `
        -BranchName "main"

    $result = New-BranchPolicy -BranchName "main" -PolicyConfiguration $commentResMain
    Write-Host "  Policy created successfully (ID: $($result.id))" -ForegroundColor Green
    Write-Host ""

    # 3. Work Item Linking Policy
    Write-Host "Creating policy: Work item linking..." -ForegroundColor Yellow
    $workItemMain = New-WorkItemLinkingPolicy `
        -RepositoryId $repoId `
        -BranchName "main"

    $result = New-BranchPolicy -BranchName "main" -PolicyConfiguration $workItemMain
    Write-Host "  Policy created successfully (ID: $($result.id))" -ForegroundColor Green
    Write-Host ""

    # 4. Merge Strategy Policy (Squash only)
    Write-Host "Creating policy: Merge strategy (Squash merge only)..." -ForegroundColor Yellow
    $mergeStratMain = New-MergeStrategyPolicy `
        -RepositoryId $repoId `
        -BranchName "main" `
        -AllowSquash $true `
        -AllowMerge $false `
        -AllowRebase $false `
        -AllowRebaseMerge $false

    $result = New-BranchPolicy -BranchName "main" -PolicyConfiguration $mergeStratMain
    Write-Host "  Policy created successfully (ID: $($result.id))" -ForegroundColor Green
    Write-Host ""

    # 5. Build Validation Policy (if build definitions exist)
    if ($buildDefinitions.Count -gt 0) {
        $ciBuild = $buildDefinitions | Where-Object { $_.name -like "*CI*" -or $_.name -like "*Build*" } | Select-Object -First 1

        if ($ciBuild) {
            Write-Host "Creating policy: Build validation (using $($ciBuild.name))..." -ForegroundColor Yellow
            $buildValidMain = New-BuildValidationPolicy `
                -RepositoryId $repoId `
                -BranchName "main" `
                -BuildDefinitionId $ciBuild.id `
                -DisplayName "CI Build Validation - Main" `
                -ValidDuration 720

            $result = New-BranchPolicy -BranchName "main" -PolicyConfiguration $buildValidMain
            Write-Host "  Policy created successfully (ID: $($result.id))" -ForegroundColor Green
        } else {
            Write-Warning "  No CI build definition found. Skipping build validation policy."
        }
    }
    Write-Host ""

    #endregion

    #region Configure DEVELOP Branch Policies

    Write-Host "========================================" -ForegroundColor Cyan
    Write-Host "Configuring DEVELOP Branch Policies" -ForegroundColor Cyan
    Write-Host "========================================" -ForegroundColor Cyan
    Write-Host ""

    # Remove existing policies for develop branch
    Write-Host "Cleaning up existing policies for 'develop' branch..." -ForegroundColor Yellow
    Remove-ExistingPolicies -BranchName "develop"
    Write-Host ""

    # 1. Minimum Reviewers Policy (1 reviewer required)
    Write-Host "Creating policy: Minimum 1 reviewer..." -ForegroundColor Yellow
    $minReviewersDev = New-MinimumReviewersPolicy `
        -RepositoryId $repoId `
        -BranchName "develop" `
        -MinimumReviewers 1 `
        -CreatorVoteCounts $false `
        -AllowDownvotes $false `
        -ResetOnSourcePush $true

    $result = New-BranchPolicy -BranchName "develop" -PolicyConfiguration $minReviewersDev
    Write-Host "  Policy created successfully (ID: $($result.id))" -ForegroundColor Green
    Write-Host ""

    # 2. Merge Strategy Policy (Allow merge and squash)
    Write-Host "Creating policy: Merge strategy (Merge and Squash allowed)..." -ForegroundColor Yellow
    $mergeStratDev = New-MergeStrategyPolicy `
        -RepositoryId $repoId `
        -BranchName "develop" `
        -AllowSquash $true `
        -AllowMerge $true `
        -AllowRebase $false `
        -AllowRebaseMerge $false

    $result = New-BranchPolicy -BranchName "develop" -PolicyConfiguration $mergeStratDev
    Write-Host "  Policy created successfully (ID: $($result.id))" -ForegroundColor Green
    Write-Host ""

    # 3. Build Validation Policy (if build definitions exist)
    if ($buildDefinitions.Count -gt 0) {
        $ciBuild = $buildDefinitions | Where-Object { $_.name -like "*CI*" -or $_.name -like "*Build*" } | Select-Object -First 1

        if ($ciBuild) {
            Write-Host "Creating policy: Build validation (using $($ciBuild.name))..." -ForegroundColor Yellow
            $buildValidDev = New-BuildValidationPolicy `
                -RepositoryId $repoId `
                -BranchName "develop" `
                -BuildDefinitionId $ciBuild.id `
                -DisplayName "CI Build Validation - Develop" `
                -ValidDuration 720

            $result = New-BranchPolicy -BranchName "develop" -PolicyConfiguration $buildValidDev
            Write-Host "  Policy created successfully (ID: $($result.id))" -ForegroundColor Green
        } else {
            Write-Warning "  No CI build definition found. Skipping build validation policy."
        }
    }
    Write-Host ""

    #endregion

    # Summary
    Write-Host "========================================" -ForegroundColor Green
    Write-Host "Branch Policy Configuration Complete!" -ForegroundColor Green
    Write-Host "========================================" -ForegroundColor Green
    Write-Host ""
    Write-Host "MAIN Branch Policies:" -ForegroundColor Cyan
    Write-Host "  - Minimum 2 reviewers required" -ForegroundColor White
    Write-Host "  - Comment resolution required" -ForegroundColor White
    Write-Host "  - Work item linking required" -ForegroundColor White
    Write-Host "  - Squash merge only" -ForegroundColor White
    Write-Host "  - Build validation (if configured)" -ForegroundColor White
    Write-Host "  - Reset votes on new changes" -ForegroundColor White
    Write-Host ""
    Write-Host "DEVELOP Branch Policies:" -ForegroundColor Cyan
    Write-Host "  - Minimum 1 reviewer required" -ForegroundColor White
    Write-Host "  - Merge and squash merge allowed" -ForegroundColor White
    Write-Host "  - Build validation (if configured)" -ForegroundColor White
    Write-Host "  - Reset votes on new changes" -ForegroundColor White
    Write-Host ""
    Write-Host "View policies at: https://dev.azure.com/$Organization/$Project/_settings/repositories?repo=$Repository&_a=policiesMid" -ForegroundColor Yellow
    Write-Host ""

}
catch {
    Write-Error "An error occurred: $_"
    Write-Error $_.Exception.Message
    Write-Error $_.ScriptStackTrace
    exit 1
}

#endregion
