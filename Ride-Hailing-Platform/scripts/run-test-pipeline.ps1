<#
.SYNOPSIS
    Run test pipeline on feature branch
#>

param(
    [Parameter(Mandatory=$true)]
    [string]$PAT,
    [string]$Organization = "citadelcloudmanagement",
    [string]$Project = "RideHailing"
)

$ErrorActionPreference = "Continue"

$base64Auth = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes(":$PAT"))
$headers = @{
    Authorization = "Basic $base64Auth"
    "Content-Type" = "application/json"
}

Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "Running Test Pipeline" -ForegroundColor Cyan
Write-Host "========================================`n" -ForegroundColor Cyan

# Run pipeline on feature branch
$runUrl = "https://dev.azure.com/$Organization/$Project/_apis/pipelines/8/runs?api-version=7.0"
$runBody = @{
    resources = @{
        repositories = @{
            self = @{
                refName = "refs/heads/feature/test-pipeline"
            }
        }
    }
} | ConvertTo-Json -Depth 10

Write-Host "Triggering pipeline on feature/test-pipeline branch..." -ForegroundColor Yellow

try {
    $runResponse = Invoke-RestMethod -Uri $runUrl -Headers $headers -Method Post -Body $runBody
    Write-Host "Pipeline triggered successfully!" -ForegroundColor Green
    Write-Host "  Run ID: $($runResponse.id)" -ForegroundColor White
    Write-Host "  State: $($runResponse.state)" -ForegroundColor White
    Write-Host "`nView at: $($runResponse._links.web.href)" -ForegroundColor Cyan

    # Monitor
    Write-Host "`nMonitoring pipeline (up to 2 minutes)..." -ForegroundColor Yellow
    $statusUrl = "https://dev.azure.com/$Organization/$Project/_apis/pipelines/8/runs/$($runResponse.id)?api-version=7.0"

    for ($i = 1; $i -le 12; $i++) {
        Start-Sleep -Seconds 10
        $status = Invoke-RestMethod -Uri $statusUrl -Headers $headers -Method Get
        $state = $status.state
        $result = $status.result

        $color = switch ($state) {
            "completed" { if ($result -eq "succeeded") { "Green" } else { "Red" } }
            "inProgress" { "Yellow" }
            default { "White" }
        }

        Write-Host "  [$i/12] State: $state | Result: $result" -ForegroundColor $color

        if ($state -eq "completed") {
            if ($result -eq "succeeded") {
                Write-Host "`n========================================" -ForegroundColor Green
                Write-Host "PIPELINE SUCCEEDED!" -ForegroundColor Green
                Write-Host "========================================" -ForegroundColor Green
            } else {
                Write-Host "`n========================================" -ForegroundColor Red
                Write-Host "PIPELINE FAILED: $result" -ForegroundColor Red
                Write-Host "========================================" -ForegroundColor Red
            }
            break
        }
    }

    Write-Host "`nFull details: $($runResponse._links.web.href)" -ForegroundColor Cyan

} catch {
    Write-Host "Error: $_" -ForegroundColor Red
}
