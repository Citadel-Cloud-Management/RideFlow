<#
.SYNOPSIS
    Azure DevOps Pipeline Health Check and Monitoring Script

.DESCRIPTION
    Monitors pipeline health, lists recent runs, identifies failing pipelines,
    and provides comprehensive health status reports.

.PARAMETER Organization
    Azure DevOps organization name (default: citadelcloudmanagement)

.PARAMETER Project
    Azure DevOps project name (default: RideHailing)

.PARAMETER RecentRuns
    Number of recent runs to retrieve per pipeline (default: 10)

.PARAMETER ShowFailuresOnly
    Show only failed pipeline runs

.PARAMETER OutputFormat
    Output format: Table, Json, Html (default: Table)

.PARAMETER ExportPath
    Path to export health report (optional)

.PARAMETER AlertThreshold
    Failure rate percentage threshold for alerts (default: 50)

.EXAMPLE
    .\pipeline-health-check.ps1
    Performs basic health check on all pipelines

.EXAMPLE
    .\pipeline-health-check.ps1 -RecentRuns 20 -ShowFailuresOnly
    Shows only failed runs from the last 20 builds per pipeline

.EXAMPLE
    .\pipeline-health-check.ps1 -OutputFormat Html -ExportPath "C:\Reports\pipeline-health.html"
    Generates HTML health report and exports to file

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

    [Parameter(Mandatory=$false)]
    [int]$RecentRuns = 10,

    [Parameter(Mandatory=$false)]
    [switch]$ShowFailuresOnly,

    [Parameter(Mandatory=$false)]
    [ValidateSet("Table", "Json", "Html")]
    [string]$OutputFormat = "Table",

    [Parameter(Mandatory=$false)]
    [string]$ExportPath,

    [Parameter(Mandatory=$false)]
    [int]$AlertThreshold = 50
)

# Color coding for output
$script:Colors = @{
    Success = "Green"
    Error = "Red"
    Warning = "Yellow"
    Info = "Cyan"
    Header = "Magenta"
}

# Health check results
$script:HealthReport = @{
    CheckTime = Get-Date
    Organization = $Organization
    Project = $Project
    Pipelines = @()
    Summary = @{
        TotalPipelines = 0
        HealthyPipelines = 0
        UnhealthyPipelines = 0
        FailingPipelines = 0
        NoBuildsPipelines = 0
    }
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
    $pat = Get-AzureDevOpsPAT
    $headers = Get-AuthHeader -PAT $pat
    $baseUrl = Get-BaseUrl

    try {
        $url = "$baseUrl/pipelines?api-version=7.1"
        $response = Invoke-RestMethod -Uri $url -Headers $headers -Method Get
        return $response.value
    }
    catch {
        Write-ColorOutput "ERROR: Failed to retrieve pipelines" $script:Colors.Error
        Write-ColorOutput $_.Exception.Message $script:Colors.Error
        exit 1
    }
}

function Get-PipelineRuns {
    param(
        [int]$PipelineId,
        [int]$Top = 10
    )

    $pat = Get-AzureDevOpsPAT
    $headers = Get-AuthHeader -PAT $pat
    $baseUrl = Get-BaseUrl

    try {
        $url = "$baseUrl/pipelines/$PipelineId/runs?api-version=7.1&`$top=$Top"
        $response = Invoke-RestMethod -Uri $url -Headers $headers -Method Get
        return $response.value
    }
    catch {
        Write-ColorOutput "WARNING: Failed to retrieve runs for pipeline $PipelineId" $script:Colors.Warning
        return @()
    }
}

function Measure-PipelineHealth {
    param(
        [array]$Runs
    )

    if ($Runs.Count -eq 0) {
        return @{
            Status = "NoBuilds"
            SuccessRate = 0
            FailureRate = 0
            TotalRuns = 0
            SuccessfulRuns = 0
            FailedRuns = 0
            CanceledRuns = 0
            AverageDuration = 0
            LastRunStatus = "Unknown"
            LastRunResult = "Unknown"
        }
    }

    $completedRuns = $Runs | Where-Object { $_.state -eq "completed" }
    $successfulRuns = $completedRuns | Where-Object { $_.result -eq "succeeded" }
    $failedRuns = $completedRuns | Where-Object { $_.result -eq "failed" }
    $canceledRuns = $completedRuns | Where-Object { $_.result -eq "canceled" }

    $successRate = if ($completedRuns.Count -gt 0) {
        [math]::Round(($successfulRuns.Count / $completedRuns.Count) * 100, 2)
    } else { 0 }

    $failureRate = if ($completedRuns.Count -gt 0) {
        [math]::Round(($failedRuns.Count / $completedRuns.Count) * 100, 2)
    } else { 0 }

    # Calculate average duration
    $durations = $completedRuns | ForEach-Object {
        if ($_.finishedDate -and $_.createdDate) {
            ((Get-Date $_.finishedDate) - (Get-Date $_.createdDate)).TotalSeconds
        }
    } | Where-Object { $_ -ne $null }

    $avgDuration = if ($durations.Count -gt 0) {
        [math]::Round(($durations | Measure-Object -Average).Average, 2)
    } else { 0 }

    $lastRun = $Runs | Select-Object -First 1

    $health = if ($failureRate -ge $AlertThreshold) {
        "Critical"
    } elseif ($failureRate -ge ($AlertThreshold / 2)) {
        "Warning"
    } elseif ($successRate -ge 80) {
        "Healthy"
    } else {
        "Fair"
    }

    return @{
        Status = $health
        SuccessRate = $successRate
        FailureRate = $failureRate
        TotalRuns = $Runs.Count
        CompletedRuns = $completedRuns.Count
        SuccessfulRuns = $successfulRuns.Count
        FailedRuns = $failedRuns.Count
        CanceledRuns = $canceledRuns.Count
        AverageDuration = $avgDuration
        LastRunStatus = $lastRun.state
        LastRunResult = $lastRun.result
        LastRunDate = $lastRun.createdDate
    }
}

function Show-PipelineHealth {
    Write-ColorOutput @"

================================================
  Azure DevOps Pipeline Health Check
================================================
  Organization: $Organization
  Project: $Project
  Check Time: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')
  Recent Runs: $RecentRuns per pipeline
================================================

"@ $script:Colors.Header

    Write-ColorOutput "Retrieving pipelines..." $script:Colors.Info
    $pipelines = Get-AllPipelines

    $script:HealthReport.Summary.TotalPipelines = $pipelines.Count
    Write-ColorOutput "Found $($pipelines.Count) pipeline(s)`n" $script:Colors.Success

    $pipelineResults = @()

    foreach ($pipeline in $pipelines) {
        Write-ColorOutput "Analyzing: $($pipeline.name)..." $script:Colors.Info

        $runs = Get-PipelineRuns -PipelineId $pipeline.id -Top $RecentRuns
        $health = Measure-PipelineHealth -Runs $runs

        $pipelineInfo = [PSCustomObject]@{
            Id = $pipeline.id
            Name = $pipeline.name
            Folder = $pipeline.folder
            Status = $health.Status
            SuccessRate = "$($health.SuccessRate)%"
            FailureRate = "$($health.FailureRate)%"
            TotalRuns = $health.TotalRuns
            SuccessfulRuns = $health.SuccessfulRuns
            FailedRuns = $health.FailedRuns
            CanceledRuns = $health.CanceledRuns
            AvgDuration = "$($health.AverageDuration)s"
            LastRunResult = $health.LastRunResult
            LastRunDate = $health.LastRunDate
        }

        $pipelineResults += $pipelineInfo

        # Update summary
        switch ($health.Status) {
            "Healthy" { $script:HealthReport.Summary.HealthyPipelines++ }
            "Fair" { $script:HealthReport.Summary.HealthyPipelines++ }
            "Warning" { $script:HealthReport.Summary.UnhealthyPipelines++ }
            "Critical" { $script:HealthReport.Summary.FailingPipelines++ }
            "NoBuilds" { $script:HealthReport.Summary.NoBuildsPipelines++ }
        }

        # Add to health report
        $script:HealthReport.Pipelines += @{
            Pipeline = $pipeline
            Health = $health
            Runs = if ($ShowFailuresOnly) {
                $runs | Where-Object { $_.result -eq "failed" }
            } else {
                $runs
            }
        }
    }

    Write-ColorOutput "`n================================================" $script:Colors.Header
    Write-ColorOutput "  Health Check Results" $script:Colors.Header
    Write-ColorOutput "================================================`n" $script:Colors.Header

    if ($OutputFormat -eq "Table") {
        if ($ShowFailuresOnly) {
            $pipelineResults | Where-Object { $_.FailedRuns -gt 0 } | Format-Table -AutoSize
        } else {
            $pipelineResults | Format-Table -AutoSize
        }
    }

    Write-ColorOutput "`n================================================" $script:Colors.Header
    Write-ColorOutput "  Summary Statistics" $script:Colors.Header
    Write-ColorOutput "================================================`n" $script:Colors.Header

    Write-ColorOutput "Total Pipelines: $($script:HealthReport.Summary.TotalPipelines)" $script:Colors.Info
    Write-ColorOutput "Healthy Pipelines: $($script:HealthReport.Summary.HealthyPipelines)" $script:Colors.Success
    Write-ColorOutput "Unhealthy Pipelines: $($script:HealthReport.Summary.UnhealthyPipelines)" $script:Colors.Warning
    Write-ColorOutput "Failing Pipelines: $($script:HealthReport.Summary.FailingPipelines)" $script:Colors.Error
    Write-ColorOutput "Pipelines with No Builds: $($script:HealthReport.Summary.NoBuildsPipelines)" $script:Colors.Warning

    # Alert on critical issues
    if ($script:HealthReport.Summary.FailingPipelines -gt 0) {
        Write-ColorOutput "`n!!! ALERT: $($script:HealthReport.Summary.FailingPipelines) pipeline(s) have failure rate >= $AlertThreshold% !!!" $script:Colors.Error

        $criticalPipelines = $pipelineResults | Where-Object { $_.Status -eq "Critical" }

        Write-ColorOutput "`nCritical Pipelines:" $script:Colors.Error
        foreach ($cp in $criticalPipelines) {
            Write-ColorOutput "  - $($cp.Name) (Failure Rate: $($cp.FailureRate))" $script:Colors.Error
        }
    }

    return $pipelineResults
}

function Export-HealthReport {
    param(
        [array]$Results,
        [string]$Path
    )

    if ([string]::IsNullOrWhiteSpace($Path)) {
        return
    }

    $directory = Split-Path -Path $Path -Parent
    if (-not (Test-Path $directory)) {
        New-Item -Path $directory -ItemType Directory -Force | Out-Null
    }

    if ($OutputFormat -eq "Json") {
        $script:HealthReport | ConvertTo-Json -Depth 10 | Out-File -FilePath $Path -Encoding UTF8
        Write-ColorOutput "`nHealth report exported to: $Path" $script:Colors.Success
    }
    elseif ($OutputFormat -eq "Html") {
        $html = Generate-HtmlReport -Results $Results
        $html | Out-File -FilePath $Path -Encoding UTF8
        Write-ColorOutput "`nHealth report exported to: $Path" $script:Colors.Success
    }
    else {
        $Results | Export-Csv -Path $Path -NoTypeInformation
        Write-ColorOutput "`nHealth report exported to: $Path" $script:Colors.Success
    }
}

function Generate-HtmlReport {
    param([array]$Results)

    $html = @"
<!DOCTYPE html>
<html>
<head>
    <title>Azure DevOps Pipeline Health Report</title>
    <style>
        body {
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            margin: 20px;
            background-color: #f5f5f5;
        }
        .header {
            background-color: #0078d4;
            color: white;
            padding: 20px;
            border-radius: 5px;
            margin-bottom: 20px;
        }
        .summary {
            background-color: white;
            padding: 20px;
            border-radius: 5px;
            margin-bottom: 20px;
            box-shadow: 0 2px 4px rgba(0,0,0,0.1);
        }
        .summary-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
            gap: 15px;
            margin-top: 15px;
        }
        .summary-card {
            padding: 15px;
            border-radius: 5px;
            text-align: center;
        }
        .summary-card.healthy { background-color: #dff6dd; color: #107c10; }
        .summary-card.warning { background-color: #fff4ce; color: #ca5010; }
        .summary-card.critical { background-color: #fde7e9; color: #d13438; }
        .summary-card.info { background-color: #e1f5fe; color: #0078d4; }
        .summary-card h3 {
            margin: 0;
            font-size: 2em;
        }
        .summary-card p {
            margin: 5px 0 0 0;
            font-size: 0.9em;
        }
        table {
            width: 100%;
            border-collapse: collapse;
            background-color: white;
            box-shadow: 0 2px 4px rgba(0,0,0,0.1);
            border-radius: 5px;
            overflow: hidden;
        }
        th {
            background-color: #0078d4;
            color: white;
            padding: 12px;
            text-align: left;
        }
        td {
            padding: 12px;
            border-bottom: 1px solid #e0e0e0;
        }
        tr:hover {
            background-color: #f5f5f5;
        }
        .status-healthy { color: #107c10; font-weight: bold; }
        .status-fair { color: #498205; font-weight: bold; }
        .status-warning { color: #ca5010; font-weight: bold; }
        .status-critical { color: #d13438; font-weight: bold; }
        .status-nobuilds { color: #8a8886; font-weight: bold; }
        .footer {
            margin-top: 20px;
            text-align: center;
            color: #666;
            font-size: 0.9em;
        }
    </style>
</head>
<body>
    <div class="header">
        <h1>Azure DevOps Pipeline Health Report</h1>
        <p>Organization: $Organization | Project: $Project</p>
        <p>Generated: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')</p>
    </div>

    <div class="summary">
        <h2>Summary Statistics</h2>
        <div class="summary-grid">
            <div class="summary-card info">
                <h3>$($script:HealthReport.Summary.TotalPipelines)</h3>
                <p>Total Pipelines</p>
            </div>
            <div class="summary-card healthy">
                <h3>$($script:HealthReport.Summary.HealthyPipelines)</h3>
                <p>Healthy Pipelines</p>
            </div>
            <div class="summary-card warning">
                <h3>$($script:HealthReport.Summary.UnhealthyPipelines)</h3>
                <p>Unhealthy Pipelines</p>
            </div>
            <div class="summary-card critical">
                <h3>$($script:HealthReport.Summary.FailingPipelines)</h3>
                <p>Failing Pipelines</p>
            </div>
        </div>
    </div>

    <h2>Pipeline Details</h2>
    <table>
        <thead>
            <tr>
                <th>Pipeline Name</th>
                <th>Status</th>
                <th>Success Rate</th>
                <th>Failure Rate</th>
                <th>Total Runs</th>
                <th>Failed Runs</th>
                <th>Avg Duration</th>
                <th>Last Run</th>
            </tr>
        </thead>
        <tbody>
"@

    foreach ($result in $Results) {
        $statusClass = switch ($result.Status) {
            "Healthy" { "status-healthy" }
            "Fair" { "status-fair" }
            "Warning" { "status-warning" }
            "Critical" { "status-critical" }
            "NoBuilds" { "status-nobuilds" }
        }

        $html += @"
            <tr>
                <td>$($result.Name)</td>
                <td class="$statusClass">$($result.Status)</td>
                <td>$($result.SuccessRate)</td>
                <td>$($result.FailureRate)</td>
                <td>$($result.TotalRuns)</td>
                <td>$($result.FailedRuns)</td>
                <td>$($result.AvgDuration)</td>
                <td>$($result.LastRunResult)</td>
            </tr>
"@
    }

    $html += @"
        </tbody>
    </table>

    <div class="footer">
        <p>Azure DevOps Pipeline Health Check Report</p>
        <p>Alert Threshold: $AlertThreshold% failure rate</p>
    </div>
</body>
</html>
"@

    return $html
}

function Show-RecentFailures {
    Write-ColorOutput "`n================================================" $script:Colors.Header
    Write-ColorOutput "  Recent Failed Pipeline Runs" $script:Colors.Header
    Write-ColorOutput "================================================`n" $script:Colors.Header

    $hasFailures = $false

    foreach ($pipelineData in $script:HealthReport.Pipelines) {
        $failedRuns = $pipelineData.Runs | Where-Object { $_.result -eq "failed" }

        if ($failedRuns.Count -gt 0) {
            $hasFailures = $true
            Write-ColorOutput "`nPipeline: $($pipelineData.Pipeline.name)" $script:Colors.Warning

            foreach ($run in $failedRuns | Select-Object -First 5) {
                Write-ColorOutput "  Build: $($run.name) | Date: $($run.createdDate) | Branch: $($run.sourceBranch)" $script:Colors.Error
                Write-ColorOutput "    URL: $($run._links.web.href)" $script:Colors.Info
            }
        }
    }

    if (-not $hasFailures) {
        Write-ColorOutput "No recent failures found!" $script:Colors.Success
    }
}

# Main execution
try {
    $results = Show-PipelineHealth

    if ($ShowFailuresOnly) {
        Show-RecentFailures
    }

    if ($ExportPath) {
        Export-HealthReport -Results $results -Path $ExportPath
    }

    Write-ColorOutput "`n=== Health Check Completed ===" $script:Colors.Success

    # Exit with appropriate code
    if ($script:HealthReport.Summary.FailingPipelines -gt 0) {
        exit 1
    } else {
        exit 0
    }
}
catch {
    Write-ColorOutput "`nERROR: Health check failed" $script:Colors.Error
    Write-ColorOutput $_.Exception.Message $script:Colors.Error
    exit 1
}
