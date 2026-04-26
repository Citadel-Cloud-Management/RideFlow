<#
.SYNOPSIS
    Azure DevOps Pipeline Testing and Monitoring Script

.DESCRIPTION
    Comprehensive script for listing, triggering, monitoring, and retrieving logs
    from Azure DevOps pipelines in the RideHailing project.

.PARAMETER Organization
    Azure DevOps organization name (default: citadelcloudmanagement)

.PARAMETER Project
    Azure DevOps project name (default: RideHailing)

.PARAMETER Action
    Action to perform: List, Trigger, Monitor, Logs, Status

.PARAMETER PipelineName
    Name of the pipeline to operate on

.PARAMETER PipelineId
    ID of the pipeline to operate on

.PARAMETER Branch
    Branch to trigger pipeline on (default: develop)

.PARAMETER BuildId
    Build ID for monitoring or log retrieval

.PARAMETER WaitForCompletion
    Wait for pipeline to complete when triggering

.PARAMETER OutputFormat
    Output format: Table, Json, Detailed (default: Table)

.EXAMPLE
    .\test-pipeline.ps1 -Action List
    Lists all pipelines in the project

.EXAMPLE
    .\test-pipeline.ps1 -Action Trigger -PipelineName "CI-Pipeline" -Branch "develop" -WaitForCompletion
    Triggers CI pipeline on develop branch and waits for completion

.EXAMPLE
    .\test-pipeline.ps1 -Action Monitor -BuildId 12345
    Monitors the status of build 12345

.EXAMPLE
    .\test-pipeline.ps1 -Action Logs -BuildId 12345
    Retrieves logs for build 12345

.NOTES
    Author: Azure DevOps Pipeline Testing Specialist
    Version: 1.0.0
    Requires: Azure DevOps Personal Access Token (PAT) set as environment variable AZURE_DEVOPS_PAT
#>

[CmdletBinding()]
param(
    [Parameter(Mandatory=$false)]
    [string]$Organization = "citadelcloudmanagement",

    [Parameter(Mandatory=$false)]
    [string]$Project = "RideHailing",

    [Parameter(Mandatory=$true)]
    [ValidateSet("List", "Trigger", "Monitor", "Logs", "Status")]
    [string]$Action,

    [Parameter(Mandatory=$false)]
    [string]$PipelineName,

    [Parameter(Mandatory=$false)]
    [int]$PipelineId,

    [Parameter(Mandatory=$false)]
    [string]$Branch = "develop",

    [Parameter(Mandatory=$false)]
    [int]$BuildId,

    [Parameter(Mandatory=$false)]
    [switch]$WaitForCompletion,

    [Parameter(Mandatory=$false)]
    [ValidateSet("Table", "Json", "Detailed")]
    [string]$OutputFormat = "Table"
)

# Color coding for output
$script:Colors = @{
    Success = "Green"
    Error = "Red"
    Warning = "Yellow"
    Info = "Cyan"
    Header = "Magenta"
}

function Write-ColorOutput {
    param(
        [string]$Message,
        [string]$Color = "White",
        [switch]$NoNewLine
    )

    if ($NoNewLine) {
        Write-Host $Message -ForegroundColor $Color -NoNewline
    } else {
        Write-Host $Message -ForegroundColor $Color
    }
}

function Get-AzureDevOpsPAT {
    $pat = $env:AZURE_DEVOPS_PAT

    if ([string]::IsNullOrWhiteSpace($pat)) {
        Write-ColorOutput "ERROR: Azure DevOps Personal Access Token not found!" $script:Colors.Error
        Write-ColorOutput "Please set the AZURE_DEVOPS_PAT environment variable with your PAT." $script:Colors.Warning
        Write-ColorOutput "`nTo create a PAT:" $script:Colors.Info
        Write-ColorOutput "1. Go to https://dev.azure.com/$Organization/_usersSettings/tokens" $script:Colors.Info
        Write-ColorOutput "2. Click 'New Token'" $script:Colors.Info
        Write-ColorOutput "3. Grant 'Build (Read & Execute)' permissions" $script:Colors.Info
        Write-ColorOutput "4. Set environment variable: `$env:AZURE_DEVOPS_PAT = 'your-pat-here'" $script:Colors.Info
        exit 1
    }

    return $pat
}

function Get-AuthHeader {
    param([string]$PAT)

    $base64AuthInfo = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes(":$PAT"))
    return @{
        Authorization = "Basic $base64AuthInfo"
        "Content-Type" = "application/json"
    }
}

function Get-BaseUrl {
    return "https://dev.azure.com/$Organization/$Project/_apis"
}

function Get-AllPipelines {
    Write-ColorOutput "`n=== Listing All Pipelines ===" $script:Colors.Header

    $pat = Get-AzureDevOpsPAT
    $headers = Get-AuthHeader -PAT $pat
    $baseUrl = Get-BaseUrl

    try {
        $url = "$baseUrl/pipelines?api-version=7.1"
        Write-ColorOutput "Fetching pipelines from: $url" $script:Colors.Info

        $response = Invoke-RestMethod -Uri $url -Headers $headers -Method Get

        if ($response.count -eq 0) {
            Write-ColorOutput "No pipelines found in the project." $script:Colors.Warning
            return
        }

        Write-ColorOutput "`nFound $($response.count) pipeline(s):`n" $script:Colors.Success

        if ($OutputFormat -eq "Json") {
            $response.value | ConvertTo-Json -Depth 5
        } elseif ($OutputFormat -eq "Detailed") {
            foreach ($pipeline in $response.value) {
                Write-ColorOutput "Pipeline ID: $($pipeline.id)" $script:Colors.Info
                Write-ColorOutput "  Name: $($pipeline.name)" $script:Colors.Info
                Write-ColorOutput "  Folder: $($pipeline.folder)" $script:Colors.Info
                Write-ColorOutput "  Revision: $($pipeline.revision)" $script:Colors.Info
                Write-ColorOutput "  URL: $($pipeline._links.web.href)`n" $script:Colors.Info
            }
        } else {
            $response.value | Format-Table -Property id, name, folder, revision -AutoSize
        }

        return $response.value
    }
    catch {
        Write-ColorOutput "ERROR: Failed to retrieve pipelines" $script:Colors.Error
        Write-ColorOutput $_.Exception.Message $script:Colors.Error
        if ($_.Exception.Response) {
            Write-ColorOutput "Status Code: $($_.Exception.Response.StatusCode.value__)" $script:Colors.Error
        }
        exit 1
    }
}

function Start-PipelineRun {
    param(
        [int]$PipelineId,
        [string]$Branch
    )

    Write-ColorOutput "`n=== Triggering Pipeline Run ===" $script:Colors.Header

    $pat = Get-AzureDevOpsPAT
    $headers = Get-AuthHeader -PAT $pat
    $baseUrl = Get-BaseUrl

    # If pipeline name provided instead of ID, get the ID
    if (-not $PipelineId -and $PipelineName) {
        $pipelines = Get-AllPipelines
        $pipeline = $pipelines | Where-Object { $_.name -eq $PipelineName }

        if (-not $pipeline) {
            Write-ColorOutput "ERROR: Pipeline '$PipelineName' not found" $script:Colors.Error
            exit 1
        }

        $PipelineId = $pipeline.id
        Write-ColorOutput "Found pipeline '$PipelineName' with ID: $PipelineId" $script:Colors.Success
    }

    if (-not $PipelineId) {
        Write-ColorOutput "ERROR: Pipeline ID or Pipeline Name must be provided" $script:Colors.Error
        exit 1
    }

    try {
        $url = "$baseUrl/pipelines/$PipelineId/runs?api-version=7.1"

        $body = @{
            resources = @{
                repositories = @{
                    self = @{
                        refName = "refs/heads/$Branch"
                    }
                }
            }
        } | ConvertTo-Json -Depth 5

        Write-ColorOutput "Triggering pipeline ID $PipelineId on branch '$Branch'..." $script:Colors.Info

        $response = Invoke-RestMethod -Uri $url -Headers $headers -Method Post -Body $body

        $buildId = $response.id
        $buildUrl = $response._links.web.href

        Write-ColorOutput "`nPipeline triggered successfully!" $script:Colors.Success
        Write-ColorOutput "Build ID: $buildId" $script:Colors.Info
        Write-ColorOutput "Build URL: $buildUrl" $script:Colors.Info
        Write-ColorOutput "State: $($response.state)" $script:Colors.Info

        if ($WaitForCompletion) {
            Write-ColorOutput "`nWaiting for pipeline completion..." $script:Colors.Info
            Wait-PipelineCompletion -BuildId $buildId
        }

        return $response
    }
    catch {
        Write-ColorOutput "ERROR: Failed to trigger pipeline" $script:Colors.Error
        Write-ColorOutput $_.Exception.Message $script:Colors.Error
        exit 1
    }
}

function Get-BuildStatus {
    param([int]$BuildId)

    $pat = Get-AzureDevOpsPAT
    $headers = Get-AuthHeader -PAT $pat
    $baseUrl = Get-BaseUrl

    try {
        $url = "$baseUrl/build/builds/$BuildId`?api-version=7.1"
        $response = Invoke-RestMethod -Uri $url -Headers $headers -Method Get
        return $response
    }
    catch {
        Write-ColorOutput "ERROR: Failed to get build status" $script:Colors.Error
        Write-ColorOutput $_.Exception.Message $script:Colors.Error
        return $null
    }
}

function Wait-PipelineCompletion {
    param([int]$BuildId)

    $startTime = Get-Date
    $checkInterval = 10  # seconds
    $maxWaitTime = 3600  # 1 hour

    while ($true) {
        $build = Get-BuildStatus -BuildId $BuildId

        if (-not $build) {
            Write-ColorOutput "Failed to retrieve build status" $script:Colors.Error
            break
        }

        $elapsed = ((Get-Date) - $startTime).TotalSeconds
        $status = $build.status
        $result = $build.result

        Write-ColorOutput "`r[$(Get-Date -Format 'HH:mm:ss')] Status: $status" $script:Colors.Info -NoNewLine

        if ($status -eq "completed") {
            Write-ColorOutput "`n`nPipeline completed!" $script:Colors.Success
            Write-ColorOutput "Result: $result" $(if ($result -eq "succeeded") { $script:Colors.Success } else { $script:Colors.Error })
            Write-ColorOutput "Duration: $([math]::Round($elapsed, 2)) seconds" $script:Colors.Info

            if ($result -eq "succeeded") {
                Write-ColorOutput "`nPIPELINE RUN SUCCESSFUL!" $script:Colors.Success
                exit 0
            } else {
                Write-ColorOutput "`nPIPELINE RUN FAILED!" $script:Colors.Error
                Get-BuildLogs -BuildId $BuildId
                exit 1
            }
        }

        if ($elapsed -gt $maxWaitTime) {
            Write-ColorOutput "`n`nTimeout: Pipeline did not complete within $maxWaitTime seconds" $script:Colors.Warning
            break
        }

        Start-Sleep -Seconds $checkInterval
    }
}

function Show-BuildMonitor {
    param([int]$BuildId)

    Write-ColorOutput "`n=== Monitoring Build $BuildId ===" $script:Colors.Header

    $build = Get-BuildStatus -BuildId $BuildId

    if (-not $build) {
        return
    }

    Write-ColorOutput "`nBuild Information:" $script:Colors.Header
    Write-ColorOutput "Build Number: $($build.buildNumber)" $script:Colors.Info
    Write-ColorOutput "Status: $($build.status)" $(if ($build.status -eq "completed") { $script:Colors.Success } else { $script:Colors.Warning })
    Write-ColorOutput "Result: $($build.result)" $(if ($build.result -eq "succeeded") { $script:Colors.Success } elseif ($build.result -eq "failed") { $script:Colors.Error } else { $script:Colors.Warning })
    Write-ColorOutput "Source Branch: $($build.sourceBranch)" $script:Colors.Info
    Write-ColorOutput "Source Version: $($build.sourceVersion.Substring(0, 8))" $script:Colors.Info
    Write-ColorOutput "Requested By: $($build.requestedFor.displayName)" $script:Colors.Info
    Write-ColorOutput "Started: $($build.startTime)" $script:Colors.Info

    if ($build.finishTime) {
        Write-ColorOutput "Finished: $($build.finishTime)" $script:Colors.Info
        $duration = (Get-Date $build.finishTime) - (Get-Date $build.startTime)
        Write-ColorOutput "Duration: $($duration.ToString('mm\:ss'))" $script:Colors.Info
    }

    Write-ColorOutput "URL: $($build._links.web.href)" $script:Colors.Info

    if ($OutputFormat -eq "Json") {
        Write-ColorOutput "`nFull Build Details (JSON):" $script:Colors.Header
        $build | ConvertTo-Json -Depth 5
    }
}

function Get-BuildLogs {
    param([int]$BuildId)

    Write-ColorOutput "`n=== Retrieving Build Logs for Build $BuildId ===" $script:Colors.Header

    $pat = Get-AzureDevOpsPAT
    $headers = Get-AuthHeader -PAT $pat
    $baseUrl = Get-BaseUrl

    try {
        # Get timeline (stages, jobs, tasks)
        $timelineUrl = "$baseUrl/build/builds/$BuildId/timeline?api-version=7.1"
        $timeline = Invoke-RestMethod -Uri $timelineUrl -Headers $headers -Method Get

        Write-ColorOutput "`nBuild Timeline:" $script:Colors.Header

        foreach ($record in $timeline.records | Where-Object { $_.type -eq "Job" }) {
            $statusColor = switch ($record.result) {
                "succeeded" { $script:Colors.Success }
                "failed" { $script:Colors.Error }
                "canceled" { $script:Colors.Warning }
                default { $script:Colors.Info }
            }

            Write-ColorOutput "`nJob: $($record.name)" $script:Colors.Info
            Write-ColorOutput "  State: $($record.state)" $statusColor
            Write-ColorOutput "  Result: $($record.result)" $statusColor

            if ($record.startTime) {
                Write-ColorOutput "  Started: $($record.startTime)" $script:Colors.Info
            }
            if ($record.finishTime) {
                Write-ColorOutput "  Finished: $($record.finishTime)" $script:Colors.Info
            }

            # Get tasks for this job
            $tasks = $timeline.records | Where-Object { $_.parentId -eq $record.id -and $_.type -eq "Task" }

            foreach ($task in $tasks) {
                $taskStatusColor = switch ($task.result) {
                    "succeeded" { $script:Colors.Success }
                    "failed" { $script:Colors.Error }
                    "skipped" { $script:Colors.Warning }
                    default { $script:Colors.Info }
                }

                Write-ColorOutput "    Task: $($task.name)" $taskStatusColor
                Write-ColorOutput "      Result: $($task.result)" $taskStatusColor

                if ($task.issues) {
                    foreach ($issue in $task.issues) {
                        $issueColor = if ($issue.type -eq "error") { $script:Colors.Error } else { $script:Colors.Warning }
                        Write-ColorOutput "      $($issue.type.ToUpper()): $($issue.message)" $issueColor
                    }
                }
            }
        }

        # Get logs
        Write-ColorOutput "`n=== Retrieving Log Files ===" $script:Colors.Header
        $logsUrl = "$baseUrl/build/builds/$BuildId/logs?api-version=7.1"
        $logs = Invoke-RestMethod -Uri $logsUrl -Headers $headers -Method Get

        Write-ColorOutput "Available log files: $($logs.count)" $script:Colors.Info

        if ($OutputFormat -eq "Detailed") {
            foreach ($log in $logs.value) {
                Write-ColorOutput "`n--- Log ID: $($log.id) ---" $script:Colors.Header

                try {
                    $logContent = Invoke-RestMethod -Uri $log.url -Headers $headers -Method Get
                    Write-ColorOutput $logContent $script:Colors.Info
                }
                catch {
                    Write-ColorOutput "Failed to retrieve log content" $script:Colors.Warning
                }
            }
        } else {
            $logs.value | Format-Table -Property id, type, url -AutoSize
        }

    }
    catch {
        Write-ColorOutput "ERROR: Failed to retrieve build logs" $script:Colors.Error
        Write-ColorOutput $_.Exception.Message $script:Colors.Error
    }
}

# Main execution
Write-ColorOutput @"

================================================
  Azure DevOps Pipeline Testing Script
================================================
  Organization: $Organization
  Project: $Project
  Action: $Action
================================================

"@ $script:Colors.Header

switch ($Action) {
    "List" {
        Get-AllPipelines
    }

    "Trigger" {
        if (-not $PipelineId -and -not $PipelineName) {
            Write-ColorOutput "ERROR: Either -PipelineId or -PipelineName must be provided for Trigger action" $script:Colors.Error
            exit 1
        }
        Start-PipelineRun -PipelineId $PipelineId -Branch $Branch
    }

    "Monitor" {
        if (-not $BuildId) {
            Write-ColorOutput "ERROR: -BuildId must be provided for Monitor action" $script:Colors.Error
            exit 1
        }
        Show-BuildMonitor -BuildId $BuildId

        $response = Read-Host "`nContinue monitoring? (Y/N)"
        if ($response -eq "Y" -or $response -eq "y") {
            Wait-PipelineCompletion -BuildId $BuildId
        }
    }

    "Logs" {
        if (-not $BuildId) {
            Write-ColorOutput "ERROR: -BuildId must be provided for Logs action" $script:Colors.Error
            exit 1
        }
        Get-BuildLogs -BuildId $BuildId
    }

    "Status" {
        if (-not $BuildId) {
            Write-ColorOutput "ERROR: -BuildId must be provided for Status action" $script:Colors.Error
            exit 1
        }
        Show-BuildMonitor -BuildId $BuildId
    }
}

Write-ColorOutput "`n=== Script Completed ===" $script:Colors.Success
