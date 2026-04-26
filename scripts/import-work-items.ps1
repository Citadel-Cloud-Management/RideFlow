<#
.SYNOPSIS
    Import work items into Azure DevOps Boards from CSV file.

.DESCRIPTION
    This script imports Epics, Features, and User Stories into Azure DevOps Boards
    using the Azure DevOps REST API. It handles parent-child relationships and
    provides detailed logging.

.PARAMETER Organization
    Azure DevOps organization name (e.g., 'citadelcloudmanagement')

.PARAMETER Project
    Azure DevOps project name (e.g., 'RideHailing')

.PARAMETER PersonalAccessToken
    Azure DevOps Personal Access Token (PAT) with work item write permissions

.PARAMETER CsvPath
    Path to the CSV file containing work items

.PARAMETER DryRun
    If specified, validates data without creating work items

.EXAMPLE
    .\import-work-items.ps1 -Organization "citadelcloudmanagement" -Project "RideHailing" -PersonalAccessToken "your-pat-here"

.EXAMPLE
    .\import-work-items.ps1 -Organization "citadelcloudmanagement" -Project "RideHailing" -PersonalAccessToken "your-pat-here" -DryRun

.NOTES
    File Name      : import-work-items.ps1
    Author         : Azure DevOps Import Specialist
    Prerequisite   : PowerShell 5.1 or later
    Requirements   : Valid Azure DevOps PAT with work item write permissions
#>

[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$Organization,

    [Parameter(Mandatory = $true)]
    [string]$Project,

    [Parameter(Mandatory = $true)]
    [string]$PersonalAccessToken,

    [Parameter(Mandatory = $false)]
    [string]$CsvPath = "C:\Users\kogun\OneDrive\Documents\RideFlow\AZURE_DEVOPS_WORK_ITEMS.csv",

    [Parameter(Mandatory = $false)]
    [switch]$DryRun
)

# Enable TLS 1.2
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

# Initialize variables
$script:CreatedWorkItems = @{}
$script:ErrorLog = @()
$script:SuccessLog = @()
$LogFile = "C:\Users\kogun\OneDrive\Documents\RideFlow\scripts\import-log-$(Get-Date -Format 'yyyyMMdd-HHmmss').txt"

# Azure DevOps API configuration
$BaseUrl = "https://dev.azure.com/$Organization/$Project/_apis"
$ApiVersion = "7.1-preview.3"

# Create authentication header
$EncodedPat = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes(":$PersonalAccessToken"))
$Headers = @{
    Authorization  = "Basic $EncodedPat"
    "Content-Type" = "application/json-patch+json"
}

#region Logging Functions
function Write-Log {
    param(
        [string]$Message,
        [ValidateSet('INFO', 'SUCCESS', 'WARNING', 'ERROR')]
        [string]$Level = 'INFO'
    )

    $timestamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    $logMessage = "[$timestamp] [$Level] $Message"

    switch ($Level) {
        'ERROR' { Write-Host $logMessage -ForegroundColor Red }
        'WARNING' { Write-Host $logMessage -ForegroundColor Yellow }
        'SUCCESS' { Write-Host $logMessage -ForegroundColor Green }
        default { Write-Host $logMessage }
    }

    Add-Content -Path $LogFile -Value $logMessage
}

function Write-Progress-Status {
    param(
        [string]$Activity,
        [string]$Status,
        [int]$PercentComplete
    )

    Write-Progress -Activity $Activity -Status $Status -PercentComplete $PercentComplete
}
#endregion

#region Azure DevOps API Functions
function Test-AzureDevOpsConnection {
    <#
    .SYNOPSIS
        Tests connection to Azure DevOps
    #>
    try {
        Write-Log "Testing connection to Azure DevOps..."
        $testUrl = "https://dev.azure.com/$Organization/$Project/_apis/wit/workitemtypes?api-version=$ApiVersion"
        $response = Invoke-RestMethod -Uri $testUrl -Headers $Headers -Method Get
        Write-Log "Connection successful! Found $($response.count) work item types." -Level SUCCESS
        return $true
    }
    catch {
        Write-Log "Connection failed: $($_.Exception.Message)" -Level ERROR
        return $false
    }
}

function New-AzureDevOpsWorkItem {
    <#
    .SYNOPSIS
        Creates a work item in Azure DevOps
    #>
    param(
        [Parameter(Mandatory = $true)]
        [string]$WorkItemType,

        [Parameter(Mandatory = $true)]
        [string]$Title,

        [Parameter(Mandatory = $false)]
        [string]$Description,

        [Parameter(Mandatory = $false)]
        [string]$AcceptanceCriteria,

        [Parameter(Mandatory = $false)]
        [int]$ParentId,

        [Parameter(Mandatory = $false)]
        [int]$Priority = 2,

        [Parameter(Mandatory = $false)]
        [int]$EffortHours,

        [Parameter(Mandatory = $false)]
        [string]$Tags,

        [Parameter(Mandatory = $false)]
        [string]$State = "New"
    )

    if ($DryRun) {
        Write-Log "[DRY RUN] Would create: $WorkItemType - $Title" -Level INFO
        return $null
    }

    # Build the JSON patch document
    $patchDocument = @()

    # Required fields
    $patchDocument += @{
        op    = "add"
        path  = "/fields/System.Title"
        value = $Title
    }

    # Optional fields
    if ($Description) {
        $patchDocument += @{
            op    = "add"
            path  = "/fields/System.Description"
            value = $Description
        }
    }

    if ($AcceptanceCriteria) {
        $patchDocument += @{
            op    = "add"
            path  = "/fields/Microsoft.VSTS.Common.AcceptanceCriteria"
            value = $AcceptanceCriteria
        }
    }

    if ($Priority) {
        $patchDocument += @{
            op    = "add"
            path  = "/fields/Microsoft.VSTS.Common.Priority"
            value = $Priority
        }
    }

    if ($EffortHours) {
        # For User Stories, use Story Points (EffortHours / 8 = Story Points)
        $storyPoints = [math]::Round($EffortHours / 8, 1)
        $patchDocument += @{
            op    = "add"
            path  = "/fields/Microsoft.VSTS.Scheduling.Effort"
            value = $storyPoints
        }
    }

    if ($Tags) {
        $patchDocument += @{
            op    = "add"
            path  = "/fields/System.Tags"
            value = $Tags
        }
    }

    if ($State) {
        $patchDocument += @{
            op    = "add"
            path  = "/fields/System.State"
            value = $State
        }
    }

    # Convert to JSON
    $body = $patchDocument | ConvertTo-Json -Depth 10

    try {
        # Create the work item
        $createUrl = "$BaseUrl/wit/workitems/`$$WorkItemType`?api-version=$ApiVersion"
        $workItem = Invoke-RestMethod -Uri $createUrl -Headers $Headers -Method Post -Body $body

        Write-Log "Created $WorkItemType #$($workItem.id): $Title" -Level SUCCESS

        # If parent ID is specified, create the parent-child link
        if ($ParentId) {
            Add-ParentChildLink -ChildId $workItem.id -ParentId $ParentId
        }

        $script:SuccessLog += @{
            Type  = $WorkItemType
            Id    = $workItem.id
            Title = $Title
        }

        return $workItem
    }
    catch {
        $errorMessage = "Failed to create $WorkItemType '$Title': $($_.Exception.Message)"
        Write-Log $errorMessage -Level ERROR
        $script:ErrorLog += $errorMessage
        return $null
    }
}

function Add-ParentChildLink {
    <#
    .SYNOPSIS
        Creates a parent-child link between work items
    #>
    param(
        [Parameter(Mandatory = $true)]
        [int]$ChildId,

        [Parameter(Mandatory = $true)]
        [int]$ParentId
    )

    if ($DryRun) {
        Write-Log "[DRY RUN] Would link: Child #$ChildId to Parent #$ParentId" -Level INFO
        return
    }

    $linkPatch = @(
        @{
            op    = "add"
            path  = "/relations/-"
            value = @{
                rel = "System.LinkTypes.Hierarchy-Reverse"
                url = "https://dev.azure.com/$Organization/$Project/_apis/wit/workItems/$ParentId"
            }
        }
    )

    $body = $linkPatch | ConvertTo-Json -Depth 10

    try {
        $updateUrl = "$BaseUrl/wit/workitems/$ChildId`?api-version=$ApiVersion"
        $null = Invoke-RestMethod -Uri $updateUrl -Headers $Headers -Method Patch -Body $body
        Write-Log "Linked work item #$ChildId to parent #$ParentId" -Level SUCCESS
    }
    catch {
        Write-Log "Failed to link #$ChildId to parent #$ParentId: $($_.Exception.Message)" -Level WARNING
    }
}
#endregion

#region Data Processing Functions
function Import-WorkItemsFromCsv {
    <#
    .SYNOPSIS
        Imports work items from CSV file
    #>
    param(
        [Parameter(Mandatory = $true)]
        [string]$CsvPath
    )

    if (-not (Test-Path $CsvPath)) {
        Write-Log "CSV file not found: $CsvPath" -Level ERROR
        return $false
    }

    Write-Log "Loading work items from CSV: $CsvPath"
    $workItems = Import-Csv -Path $CsvPath
    Write-Log "Loaded $($workItems.Count) work items from CSV" -Level SUCCESS

    # Group work items by type
    $epics = $workItems | Where-Object { $_.'Work Item Type' -eq 'Epic' }
    $features = $workItems | Where-Object { $_.'Work Item Type' -eq 'Feature' }
    $userStories = $workItems | Where-Object { $_.'Work Item Type' -eq 'User Story' }

    Write-Log "Found $($epics.Count) Epics, $($features.Count) Features, $($userStories.Count) User Stories"

    return @{
        Epics       = $epics
        Features    = $features
        UserStories = $userStories
    }
}

function Process-Epics {
    param($Epics)

    Write-Log "`n========== CREATING EPICS =========="
    $total = $Epics.Count
    $current = 0

    foreach ($epic in $Epics) {
        $current++
        $percentComplete = [math]::Round(($current / $total) * 100)
        Write-Progress-Status -Activity "Creating Epics" -Status "Processing $($epic.Title)" -PercentComplete $percentComplete

        $createdEpic = New-AzureDevOpsWorkItem `
            -WorkItemType "Epic" `
            -Title $epic.Title `
            -Description $epic.Description `
            -Priority ([int]$epic.Priority) `
            -EffortHours ([int]$epic.'Estimated Effort (Hours)') `
            -Tags $epic.Tags `
            -State $epic.State

        if ($createdEpic) {
            # Store mapping of Parent ID to actual Azure DevOps ID
            $script:CreatedWorkItems[$epic.'Parent ID'] = $createdEpic.id
        }

        Start-Sleep -Milliseconds 500  # Rate limiting
    }

    Write-Progress-Status -Activity "Creating Epics" -Status "Completed" -PercentComplete 100
    Write-Log "Completed creating $($Epics.Count) Epics`n"
}

function Process-Features {
    param($Features)

    Write-Log "`n========== CREATING FEATURES =========="
    $total = $Features.Count
    $current = 0

    foreach ($feature in $Features) {
        $current++
        $percentComplete = [math]::Round(($current / $total) * 100)
        Write-Progress-Status -Activity "Creating Features" -Status "Processing $($feature.Title)" -PercentComplete $percentComplete

        # Get parent Epic ID
        $parentEpicId = $script:CreatedWorkItems[$feature.'Parent ID']

        if (-not $parentEpicId -and $feature.'Parent ID') {
            Write-Log "Warning: Parent Epic not found for Feature '$($feature.Title)' (Parent ID: $($feature.'Parent ID'))" -Level WARNING
        }

        $createdFeature = New-AzureDevOpsWorkItem `
            -WorkItemType "Feature" `
            -Title $feature.Title `
            -Description $feature.Description `
            -ParentId $parentEpicId `
            -Priority ([int]$feature.Priority) `
            -EffortHours ([int]$feature.'Estimated Effort (Hours)') `
            -Tags $feature.Tags `
            -State $feature.State

        if ($createdFeature) {
            # Store mapping for user stories to reference
            $script:CreatedWorkItems[$feature.'Parent ID'] = $createdFeature.id
        }

        Start-Sleep -Milliseconds 500  # Rate limiting
    }

    Write-Progress-Status -Activity "Creating Features" -Status "Completed" -PercentComplete 100
    Write-Log "Completed creating $($Features.Count) Features`n"
}

function Process-UserStories {
    param($UserStories)

    Write-Log "`n========== CREATING USER STORIES =========="
    $total = $UserStories.Count
    $current = 0

    foreach ($story in $UserStories) {
        $current++
        $percentComplete = [math]::Round(($current / $total) * 100)
        Write-Progress-Status -Activity "Creating User Stories" -Status "Processing $($story.Title)" -PercentComplete $percentComplete

        # Get parent Feature ID
        $parentFeatureId = $script:CreatedWorkItems[$story.'Parent ID']

        if (-not $parentFeatureId -and $story.'Parent ID') {
            Write-Log "Warning: Parent Feature not found for User Story '$($story.Title)' (Parent ID: $($story.'Parent ID'))" -Level WARNING
        }

        $createdStory = New-AzureDevOpsWorkItem `
            -WorkItemType "User Story" `
            -Title $story.Title `
            -Description $story.Description `
            -AcceptanceCriteria $story.'Acceptance Criteria' `
            -ParentId $parentFeatureId `
            -Priority ([int]$story.Priority) `
            -EffortHours ([int]$story.'Estimated Effort (Hours)') `
            -Tags $story.Tags `
            -State $story.State

        if ($createdStory) {
            $script:CreatedWorkItems["Story-$($story.Title)"] = $createdStory.id
        }

        Start-Sleep -Milliseconds 500  # Rate limiting
    }

    Write-Progress-Status -Activity "Creating User Stories" -Status "Completed" -PercentComplete 100
    Write-Log "Completed creating $($UserStories.Count) User Stories`n"
}
#endregion

#region Main Execution
function Start-Import {
    Write-Log "`n=========================================="
    Write-Log "Azure DevOps Work Items Import Script"
    Write-Log "=========================================="
    Write-Log "Organization: $Organization"
    Write-Log "Project: $Project"
    Write-Log "CSV Path: $CsvPath"
    Write-Log "Dry Run: $DryRun"
    Write-Log "Log File: $LogFile"
    Write-Log "==========================================`n"

    # Test connection
    if (-not (Test-AzureDevOpsConnection)) {
        Write-Log "Aborting import due to connection failure." -Level ERROR
        return
    }

    # Load CSV data
    $workItemData = Import-WorkItemsFromCsv -CsvPath $CsvPath
    if (-not $workItemData) {
        return
    }

    # Process work items in order: Epics -> Features -> User Stories
    Process-Epics -Epics $workItemData.Epics
    Process-Features -Features $workItemData.Features
    Process-UserStories -UserStories $workItemData.UserStories

    # Summary
    Write-Log "`n=========================================="
    Write-Log "IMPORT SUMMARY"
    Write-Log "=========================================="
    Write-Log "Successfully created: $($script:SuccessLog.Count) work items"
    Write-Log "Errors encountered: $($script:ErrorLog.Count)"

    if ($script:ErrorLog.Count -gt 0) {
        Write-Log "`nERROR DETAILS:" -Level ERROR
        $script:ErrorLog | ForEach-Object { Write-Log $_ -Level ERROR }
    }

    Write-Log "`nLog saved to: $LogFile"
    Write-Log "=========================================="

    # Open Azure DevOps Boards in browser
    if (-not $DryRun) {
        $boardsUrl = "https://dev.azure.com/$Organization/$Project/_workitems/"
        Write-Log "`nOpening Azure DevOps Boards: $boardsUrl"
        Start-Process $boardsUrl
    }
}

# Execute import
Start-Import
#endregion
