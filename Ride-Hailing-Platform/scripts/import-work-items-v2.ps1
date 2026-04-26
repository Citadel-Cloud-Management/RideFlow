<#
.SYNOPSIS
    Azure DevOps Work Items Import Script v2
.DESCRIPTION
    Imports Epics, Features, and User Stories from CSV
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
Write-Host "Azure DevOps Work Items Import v2" -ForegroundColor Cyan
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

Write-Host "  Epics: $($epics.Count)" -ForegroundColor Yellow
Write-Host "  Features: $($features.Count)" -ForegroundColor Yellow
Write-Host "  User Stories: $($stories.Count)" -ForegroundColor Yellow

# Track created IDs for parent linking
$createdItems = @{}
$created = 0
$failed = 0

function Create-WorkItem {
    param(
        [string]$Type,
        [string]$Title,
        [string]$Description,
        [string]$Tags,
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

    if ($Tags) {
        $operations += @{
            op = "add"
            path = "/fields/System.Tags"
            value = $Tags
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
        return 0
    }
}

# Create Epics first
Write-Host "`nCreating Epics..." -ForegroundColor Cyan
foreach ($epic in $epics) {
    $title = $epic.Title
    Write-Host "  Creating Epic: $title" -ForegroundColor Yellow

    $id = Create-WorkItem -Type "Epic" -Title $title -Description $epic.Description -Tags $epic.Tags

    if ($id -gt 0) {
        $createdItems[$title] = $id
        Write-Host "    Created ID: $id" -ForegroundColor Green
        $created++
    } else {
        $failed++
    }
    Start-Sleep -Milliseconds 200
}

# Create Features linked to Epics
Write-Host "`nCreating Features..." -ForegroundColor Cyan
foreach ($feature in $features) {
    $title = $feature.Title
    $parentTitle = $feature.'Parent Title'
    $parentId = if ($createdItems.ContainsKey($parentTitle)) { $createdItems[$parentTitle] } else { 0 }

    Write-Host "  Creating Feature: $title" -ForegroundColor Yellow

    $id = Create-WorkItem -Type "Feature" -Title $title -Description $feature.Description -Tags $feature.Tags -ParentId $parentId

    if ($id -gt 0) {
        $createdItems[$title] = $id
        Write-Host "    Created ID: $id (Parent: $parentId)" -ForegroundColor Green
        $created++
    } else {
        $failed++
    }
    Start-Sleep -Milliseconds 200
}

# Create User Stories linked to Features
Write-Host "`nCreating User Stories..." -ForegroundColor Cyan
$storyCount = 0
foreach ($story in $stories) {
    $title = $story.Title
    $parentTitle = $story.'Parent Title'
    $parentId = if ($createdItems.ContainsKey($parentTitle)) { $createdItems[$parentTitle] } else { 0 }

    $storyCount++
    if ($storyCount % 10 -eq 0) {
        Write-Host "  Progress: $storyCount / $($stories.Count)" -ForegroundColor Cyan
    }

    $id = Create-WorkItem -Type "User Story" -Title $title -Description $story.Description -Tags $story.Tags -ParentId $parentId

    if ($id -gt 0) {
        $created++
    } else {
        $failed++
    }
    Start-Sleep -Milliseconds 100
}

Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "SUMMARY" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Created: $created work items" -ForegroundColor Green
Write-Host "Failed: $failed work items" -ForegroundColor $(if($failed -eq 0){"Green"}else{"Red"})
Write-Host "`nVisit: https://dev.azure.com/$Organization/$Project/_workitems/" -ForegroundColor Cyan
