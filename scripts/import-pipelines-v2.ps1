<#
.SYNOPSIS
    Azure DevOps Pipeline Import Script v2 for RideFlow Platform
.DESCRIPTION
    Creates Azure Pipelines using the correct API endpoints
#>

param(
    [Parameter(Mandatory=$true)]
    [string]$PAT,
    [string]$Organization = "citadelcloudmanagement",
    [string]$Project = "RideHailing",
    [string]$Repository = "RideHailing"
)

$ErrorActionPreference = "Continue"

# Auth header
$base64Auth = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes(":$PAT"))
$headers = @{
    Authorization = "Basic $base64Auth"
    "Content-Type" = "application/json"
}

Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "Azure DevOps Pipeline Import Script v2" -ForegroundColor Cyan
Write-Host "========================================`n" -ForegroundColor Cyan

# Get Repository ID first
Write-Host "Getting repository information..." -ForegroundColor Yellow
$repoUrl = "https://dev.azure.com/$Organization/$Project/_apis/git/repositories/$Repository`?api-version=7.0"
try {
    $repoResponse = Invoke-RestMethod -Uri $repoUrl -Headers $headers -Method Get
    $repoId = $repoResponse.id
    Write-Host "Repository ID: $repoId" -ForegroundColor Green
} catch {
    Write-Host "Error getting repository: $_" -ForegroundColor Red
    exit 1
}

# Pipeline definitions
$pipelines = @(
    @{ name = "RideFlow-Build"; yaml = "azure-pipelines-build.yml" },
    @{ name = "RideFlow-CI"; yaml = "azure-pipelines-ci.yml" },
    @{ name = "RideFlow-Release"; yaml = "azure-pipelines-release.yml" },
    @{ name = "RideFlow-Infrastructure"; yaml = "azure-pipelines-infra.yml" },
    @{ name = "RideFlow-Deploy-Staging"; yaml = "azure-pipelines-cd-staging.yml" },
    @{ name = "RideFlow-Deploy-Production"; yaml = "azure-pipelines-cd-prod.yml" }
)

$created = 0
$failed = 0

foreach ($pipeline in $pipelines) {
    Write-Host "`nCreating pipeline: $($pipeline.name)" -ForegroundColor Yellow

    $body = @{
        name = $pipeline.name
        folder = "\\"
        configuration = @{
            type = "yaml"
            path = "/$($pipeline.yaml)"
            repository = @{
                id = $repoId
                name = $Repository
                type = "azureReposGit"
            }
        }
    } | ConvertTo-Json -Depth 10

    $pipelineUrl = "https://dev.azure.com/$Organization/$Project/_apis/pipelines?api-version=7.1-preview.1"

    try {
        $response = Invoke-RestMethod -Uri $pipelineUrl -Headers $headers -Method Post -Body $body
        Write-Host "  SUCCESS: Created pipeline '$($pipeline.name)' (ID: $($response.id))" -ForegroundColor Green
        $created++
    } catch {
        $errorMsg = $_.Exception.Message
        if ($errorMsg -like "*already exists*" -or $errorMsg -like "*409*") {
            Write-Host "  INFO: Pipeline '$($pipeline.name)' already exists" -ForegroundColor Cyan
        } else {
            Write-Host "  FAILED: $errorMsg" -ForegroundColor Red
            $failed++
        }
    }
}

Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "SUMMARY: Created $created pipelines, $failed failed" -ForegroundColor $(if($failed -eq 0){"Green"}else{"Yellow"})
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "`nVisit: https://dev.azure.com/$Organization/$Project/_build" -ForegroundColor Cyan
