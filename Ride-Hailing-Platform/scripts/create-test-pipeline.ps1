<#
.SYNOPSIS
    Create and run a simple test pipeline
#>

param(
    [Parameter(Mandatory=$true)]
    [string]$PAT,
    [string]$Organization = "citadelcloudmanagement",
    [string]$Project = "RideHailing",
    [string]$Repository = "RideHailing"
)

$ErrorActionPreference = "Continue"

$base64Auth = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes(":$PAT"))
$headers = @{
    Authorization = "Basic $base64Auth"
    "Content-Type" = "application/json"
}

Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "Creating Test Pipeline" -ForegroundColor Cyan
Write-Host "========================================`n" -ForegroundColor Cyan

# Get repo ID
$repoUrl = "https://dev.azure.com/$Organization/$Project/_apis/git/repositories/$Repository`?api-version=7.0"
$repoResponse = Invoke-RestMethod -Uri $repoUrl -Headers $headers -Method Get
$repoId = $repoResponse.id
Write-Host "Repository ID: $repoId" -ForegroundColor Green

# Create pipeline from develop branch (which has the test yaml)
$pipelineUrl = "https://dev.azure.com/$Organization/$Project/_apis/pipelines?api-version=7.1-preview.1"

$body = @{
    name = "RideFlow-Test"
    folder = "\\"
    configuration = @{
        type = "yaml"
        path = "/azure-pipelines-test.yml"
        repository = @{
            id = $repoId
            name = $Repository
            type = "azureReposGit"
        }
    }
} | ConvertTo-Json -Depth 10

Write-Host "Creating pipeline..." -ForegroundColor Yellow

try {
    $response = Invoke-RestMethod -Uri $pipelineUrl -Headers $headers -Method Post -Body $body
    $pipelineId = $response.id
    Write-Host "Pipeline created: RideFlow-Test (ID: $pipelineId)" -ForegroundColor Green
} catch {
    if ($_.Exception.Message -like "*already exists*") {
        Write-Host "Pipeline already exists, finding it..." -ForegroundColor Yellow
        $listUrl = "https://dev.azure.com/$Organization/$Project/_apis/pipelines?api-version=7.0"
        $listResponse = Invoke-RestMethod -Uri $listUrl -Headers $headers -Method Get
        $existing = $listResponse.value | Where-Object { $_.name -eq "RideFlow-Test" }
        if ($existing) {
            $pipelineId = $existing.id
            Write-Host "Found existing pipeline ID: $pipelineId" -ForegroundColor Green
        } else {
            Write-Host "Could not find pipeline" -ForegroundColor Red
            exit 1
        }
    } else {
        Write-Host "Error creating pipeline: $_" -ForegroundColor Red
        exit 1
    }
}

# Run the pipeline on develop branch
Write-Host "`nTriggering pipeline on develop branch..." -ForegroundColor Yellow

$runUrl = "https://dev.azure.com/$Organization/$Project/_apis/pipelines/$pipelineId/runs?api-version=7.0"
$runBody = @{
    resources = @{
        repositories = @{
            self = @{
                refName = "refs/heads/develop"
            }
        }
    }
} | ConvertTo-Json -Depth 10

try {
    $runResponse = Invoke-RestMethod -Uri $runUrl -Headers $headers -Method Post -Body $runBody
    Write-Host "Pipeline triggered successfully!" -ForegroundColor Green
    Write-Host "  Run ID: $($runResponse.id)" -ForegroundColor White
    Write-Host "  State: $($runResponse.state)" -ForegroundColor White
    Write-Host "`nView at: $($runResponse._links.web.href)" -ForegroundColor Cyan

    # Monitor
    Write-Host "`nMonitoring pipeline..." -ForegroundColor Yellow
    $statusUrl = "https://dev.azure.com/$Organization/$Project/_apis/pipelines/$pipelineId/runs/$($runResponse.id)?api-version=7.0"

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
    Write-Host "Error running pipeline: $_" -ForegroundColor Red
}
