<#
.SYNOPSIS
    Simple Azure DevOps Pipeline Runner
#>

param(
    [Parameter(Mandatory=$true)]
    [string]$PAT,
    [string]$Organization = "citadelcloudmanagement",
    [string]$Project = "RideHailing",
    [string]$PipelineName = "RideFlow-CI",
    [string]$Branch = "main"
)

$ErrorActionPreference = "Continue"

# Auth header
$base64Auth = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes(":$PAT"))
$headers = @{
    Authorization = "Basic $base64Auth"
    "Content-Type" = "application/json"
}

Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "Azure DevOps Pipeline Runner" -ForegroundColor Cyan
Write-Host "========================================`n" -ForegroundColor Cyan

# List pipelines
Write-Host "Fetching pipelines..." -ForegroundColor Yellow
$pipelinesUrl = "https://dev.azure.com/$Organization/$Project/_apis/pipelines?api-version=7.0"
try {
    $response = Invoke-RestMethod -Uri $pipelinesUrl -Headers $headers -Method Get
    Write-Host "`nAvailable Pipelines:" -ForegroundColor Green
    foreach ($pipeline in $response.value) {
        Write-Host "  ID: $($pipeline.id) - $($pipeline.name)" -ForegroundColor White
    }
} catch {
    Write-Host "Error listing pipelines: $_" -ForegroundColor Red
    exit 1
}

# Find the pipeline
$targetPipeline = $response.value | Where-Object { $_.name -eq $PipelineName }
if (-not $targetPipeline) {
    Write-Host "`nPipeline '$PipelineName' not found!" -ForegroundColor Red
    exit 1
}

Write-Host "`nTriggering pipeline: $PipelineName (ID: $($targetPipeline.id))" -ForegroundColor Yellow
Write-Host "Branch: $Branch" -ForegroundColor Yellow

# Trigger the pipeline
$runUrl = "https://dev.azure.com/$Organization/$Project/_apis/pipelines/$($targetPipeline.id)/runs?api-version=7.0"
$body = @{
    resources = @{
        repositories = @{
            self = @{
                refName = "refs/heads/$Branch"
            }
        }
    }
} | ConvertTo-Json -Depth 10

try {
    $runResponse = Invoke-RestMethod -Uri $runUrl -Headers $headers -Method Post -Body $body
    Write-Host "`nPipeline triggered successfully!" -ForegroundColor Green
    Write-Host "  Run ID: $($runResponse.id)" -ForegroundColor White
    Write-Host "  State: $($runResponse.state)" -ForegroundColor White
    Write-Host "  URL: $($runResponse._links.web.href)" -ForegroundColor Cyan

    # Monitor for a bit
    Write-Host "`nMonitoring pipeline (30 seconds)..." -ForegroundColor Yellow
    $statusUrl = "https://dev.azure.com/$Organization/$Project/_apis/pipelines/$($targetPipeline.id)/runs/$($runResponse.id)?api-version=7.0"

    for ($i = 1; $i -le 6; $i++) {
        Start-Sleep -Seconds 5
        try {
            $status = Invoke-RestMethod -Uri $statusUrl -Headers $headers -Method Get
            Write-Host "  [$i/6] State: $($status.state) | Result: $($status.result)" -ForegroundColor $(if($status.state -eq "completed"){"Green"}else{"Yellow"})
            if ($status.state -eq "completed") {
                break
            }
        } catch {
            Write-Host "  Error checking status" -ForegroundColor Red
        }
    }

    Write-Host "`n========================================" -ForegroundColor Cyan
    Write-Host "View full run at:" -ForegroundColor White
    Write-Host "$($runResponse._links.web.href)" -ForegroundColor Cyan
    Write-Host "========================================" -ForegroundColor Cyan

} catch {
    Write-Host "Error triggering pipeline: $_" -ForegroundColor Red
    exit 1
}
