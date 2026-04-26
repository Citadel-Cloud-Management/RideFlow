<#
.SYNOPSIS
    Azure DevOps Features and Stories Import Script
.DESCRIPTION
    Imports Features and User Stories from CSV, linking them to existing Epics
.NOTES
    This script assumes Epics 1-9 are already created in Azure DevOps
#>

param(
    [Parameter(Mandatory=$true)]
    [string]$PAT,
    [string]$Organization = "citadelcloudmanagement",
    [string]$Project = "RideHailing"
)

$ErrorActionPreference = "Continue"

# Auth header
$base64Auth = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes(":$PAT"))
$headers = @{
    Authorization = "Basic $base64Auth"
    "Content-Type" = "application/json-patch+json"
}

$csvPath = "C:\Users\kogun\OneDrive\Documents\RideFlow\AZURE_DEVOPS_WORK_ITEMS.csv"

Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "Azure DevOps Features & Stories Import" -ForegroundColor Cyan
Write-Host "========================================`n" -ForegroundColor Cyan

# Read CSV
if (-not (Test-Path $csvPath)) {
    Write-Host "CSV file not found: $csvPath" -ForegroundColor Red
    exit 1
}

$workItems = Import-Csv -Path $csvPath
Write-Host "Loaded $($workItems.Count) work items from CSV" -ForegroundColor Green

# Separate by type
$epics = $workItems | Where-Object { $_.'Work Item Type' -eq 'Epic' }
$features = $workItems | Where-Object { $_.'Work Item Type' -eq 'Feature' }
$stories = $workItems | Where-Object { $_.'Work Item Type' -eq 'User Story' }

Write-Host "  Epics in CSV: $($epics.Count) (already created)" -ForegroundColor Yellow
Write-Host "  Features to import: $($features.Count)" -ForegroundColor Yellow
Write-Host "  User Stories to import: $($stories.Count)" -ForegroundColor Yellow

# Map Epic Parent IDs to actual Azure DevOps IDs (already created)
$epicMapping = @{
    "EPIC-001" = 1  # User Authentication System
    "EPIC-002" = 2  # Rider Mobile App
    "EPIC-003" = 3  # Driver Mobile App
    "EPIC-004" = 4  # Admin Dashboard
    "EPIC-005" = 5  # Payment Processing
    "EPIC-006" = 6  # Real-time Tracking
    "EPIC-007" = 7  # Notification System
    "EPIC-008" = 8  # Backend API Services
    "EPIC-009" = 9  # Infrastructure and DevOps
}

# Track created Feature IDs for User Story linking
$featureMapping = @{}
$created = 0
$failed = 0

function Create-WorkItem {
    param(
        [string]$Type,
        [string]$Title,
        [string]$Description,
        [string]$AcceptanceCriteria,
        [string]$Tags,
        [string]$State,
        [int]$Priority,
        [string]$EstimatedEffort,
        [int]$ParentId = 0
    )

    $url = "https://dev.azure.com/$Organization/$Project/_apis/wit/workitems/`$$Type`?api-version=7.0"

    $operations = @(
        @{
            op = "add"
            path = "/fields/System.Title"
            value = $Title
        }
    )

    if ($Description) {
        $operations += @{
            op = "add"
            path = "/fields/System.Description"
            value = $Description
        }
    }

    if ($AcceptanceCriteria) {
        $operations += @{
            op = "add"
            path = "/fields/Microsoft.VSTS.Common.AcceptanceCriteria"
            value = $AcceptanceCriteria
        }
    }

    if ($Tags) {
        $operations += @{
            op = "add"
            path = "/fields/System.Tags"
            value = $Tags
        }
    }

    if ($State) {
        $operations += @{
            op = "add"
            path = "/fields/System.State"
            value = $State
        }
    }

    if ($Priority) {
        $operations += @{
            op = "add"
            path = "/fields/Microsoft.VSTS.Common.Priority"
            value = [int]$Priority
        }
    }

    if ($EstimatedEffort) {
        $operations += @{
            op = "add"
            path = "/fields/Microsoft.VSTS.Scheduling.Effort"
            value = [decimal]$EstimatedEffort
        }
    }

    if ($ParentId -gt 0) {
        $operations += @{
            op = "add"
            path = "/relations/-"
            value = @{
                rel = "System.LinkTypes.Hierarchy-Reverse"
                url = "https://dev.azure.com/$Organization/_apis/wit/workItems/$ParentId"
            }
        }
    }

    $body = $operations | ConvertTo-Json -Depth 10

    try {
        $response = Invoke-RestMethod -Uri $url -Headers $headers -Method Post -Body $body
        return $response.id
    } catch {
        Write-Host "    Error: $($_.Exception.Message)" -ForegroundColor Red
        if ($_.Exception.Response) {
            $reader = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream())
            $reader.BaseStream.Position = 0
            $reader.DiscardBufferedData()
            $responseBody = $reader.ReadToEnd()
            Write-Host "    Response: $responseBody" -ForegroundColor Red
        }
        return 0
    }
}

# Create Features linked to Epics
Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "CREATING FEATURES" -ForegroundColor Cyan
Write-Host "========================================`n" -ForegroundColor Cyan

foreach ($feature in $features) {
    $title = $feature.Title
    $parentIdCode = $feature.'Parent ID'

    # Map parent ID to actual Epic ID
    $parentId = 0
    if ($parentIdCode -and $epicMapping.ContainsKey($parentIdCode)) {
        $parentId = $epicMapping[$parentIdCode]
    }

    Write-Host "Creating Feature: $title" -ForegroundColor Yellow
    Write-Host "  Parent ID Code: $parentIdCode -> Epic ID: $parentId" -ForegroundColor Gray

    $id = Create-WorkItem `
        -Type "Feature" `
        -Title $title `
        -Description $feature.Description `
        -Tags $feature.Tags `
        -State $feature.State `
        -Priority $feature.Priority `
        -EstimatedEffort $feature.'Estimated Effort (Hours)' `
        -ParentId $parentId

    if ($id -gt 0) {
        # Store mapping using the Parent ID from the CSV for User Stories to reference
        $featureMapping[$feature.'Parent ID'] = $id
        # Also store by title as fallback
        $featureMapping[$title] = $id

        Write-Host "  ✓ Created Feature ID: $id" -ForegroundColor Green
        $created++
    } else {
        Write-Host "  ✗ Failed to create Feature" -ForegroundColor Red
        $failed++
    }

    # Rate limiting
    Start-Sleep -Milliseconds 300
}

Write-Host "`nFeatures Created: $created" -ForegroundColor Green
Write-Host "Features Failed: $failed" -ForegroundColor $(if($failed -eq 0){"Green"}else{"Red"})

# Create User Stories linked to Features
Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "CREATING USER STORIES" -ForegroundColor Cyan
Write-Host "========================================`n" -ForegroundColor Cyan

$storyCreated = 0
$storyFailed = 0
$storyCount = 0
$totalStories = $stories.Count

foreach ($story in $stories) {
    $storyCount++
    $title = $story.Title
    $parentIdCode = $story.'Parent ID'

    # Map parent ID to actual Feature ID
    $parentId = 0
    if ($parentIdCode -and $featureMapping.ContainsKey($parentIdCode)) {
        $parentId = $featureMapping[$parentIdCode]
    }

    if ($storyCount % 20 -eq 0 -or $storyCount -eq 1) {
        Write-Host "`nProgress: $storyCount / $totalStories" -ForegroundColor Cyan
    }

    Write-Host "[$storyCount/$totalStories] $title" -ForegroundColor Yellow

    $id = Create-WorkItem `
        -Type "User Story" `
        -Title $title `
        -Description $story.Description `
        -AcceptanceCriteria $story.'Acceptance Criteria' `
        -Tags $story.Tags `
        -State $story.State `
        -Priority $story.Priority `
        -EstimatedEffort $story.'Estimated Effort (Hours)' `
        -ParentId $parentId

    if ($id -gt 0) {
        Write-Host "  ✓ Created User Story ID: $id (Feature: $parentId)" -ForegroundColor Green
        $storyCreated++
    } else {
        Write-Host "  ✗ Failed (Parent: $parentIdCode -> $parentId)" -ForegroundColor Red
        $storyFailed++
    }

    # Rate limiting - slower for stories
    Start-Sleep -Milliseconds 200
}

# Final Summary
Write-Host ""
Write-Host "========================================"
Write-Host "IMPORT SUMMARY"
Write-Host "========================================"
Write-Host ""
Write-Host "FEATURES:"
Write-Host "  Created: $created"
Write-Host "  Failed:  $failed"
Write-Host ""
Write-Host "USER STORIES:"
Write-Host "  Created: $storyCreated"
Write-Host "  Failed:  $storyFailed"
Write-Host ""
Write-Host "TOTALS:"
Write-Host "  Total Created: $($created + $storyCreated)"
Write-Host "  Total Failed:  $($failed + $storyFailed)"
Write-Host ""
Write-Host "View work items at:"
Write-Host "https://dev.azure.com/$Organization/$Project/_workitems"
Write-Host ""
