<#
.SYNOPSIS
    Azure DevOps Pipeline Import Script for RideFlow Platform

.DESCRIPTION
    This script automates the creation of Azure Pipelines using the Azure DevOps REST API.
    It creates all 6 pipelines from the YAML files in the repository.

.PARAMETER Organization
    Azure DevOps Organization name (default: citadelcloudmanagement)

.PARAMETER Project
    Azure DevOps Project name (default: RideHailing)

.PARAMETER RepositoryId
    Repository ID or name (default: RideHailing)

.PARAMETER PAT
    Personal Access Token for authentication (required)

.EXAMPLE
    .\import-pipelines.ps1 -PAT "your-pat-token-here"

.EXAMPLE
    .\import-pipelines.ps1 -Organization "citadelcloudmanagement" -Project "RideHailing" -PAT "your-pat-token"

.NOTES
    Author: Azure DevOps Pipeline Import Specialist
    Version: 1.0
    Created: 2025-12-02

    Prerequisites:
    - Azure DevOps Personal Access Token with Build (Read & Execute) permissions
    - Repository must be migrated to Azure DevOps
    - YAML files must exist in the repository root
#>

[CmdletBinding()]
param(
    [Parameter(Mandatory=$false)]
    [string]$Organization = "citadelcloudmanagement",

    [Parameter(Mandatory=$false)]
    [string]$Project = "RideHailing",

    [Parameter(Mandatory=$false)]
    [string]$RepositoryId = "RideHailing",

    [Parameter(Mandatory=$true)]
    [string]$PAT,

    [Parameter(Mandatory=$false)]
    [switch]$DryRun = $false
)

# Set strict mode
Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

# Color output functions
function Write-ColorOutput {
    param(
        [string]$Message,
        [string]$Color = "White"
    )
    Write-Host $Message -ForegroundColor $Color
}

function Write-Success {
    param([string]$Message)
    Write-ColorOutput "SUCCESS: $Message" -Color Green
}

function Write-Info {
    param([string]$Message)
    Write-ColorOutput "INFO: $Message" -Color Cyan
}

function Write-Warning {
    param([string]$Message)
    Write-ColorOutput "WARNING: $Message" -Color Yellow
}

function Write-Failure {
    param([string]$Message)
    Write-ColorOutput "ERROR: $Message" -Color Red
}

# Azure DevOps API Configuration
$ApiVersion = "7.1-preview.1"
$BaseUrl = "https://dev.azure.com/$Organization/$Project"

# Create authentication header
$base64AuthInfo = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes(":$PAT"))
$Headers = @{
    Authorization = "Basic $base64AuthInfo"
    "Content-Type" = "application/json"
}

# Pipeline configurations
$Pipelines = @(
    @{
        Name = "RideFlow-Build"
        YamlPath = "azure-pipelines-build.yml"
        Description = "Main build pipeline - Builds, tests, and pushes Docker images for all services"
        Folder = "\\Build"
    },
    @{
        Name = "RideFlow-CI"
        YamlPath = "azure-pipelines-ci.yml"
        Description = "Continuous Integration pipeline - Code quality checks and validation"
        Folder = "\\CI"
    },
    @{
        Name = "RideFlow-Release"
        YamlPath = "azure-pipelines-release.yml"
        Description = "Release pipeline - Deploys to Dev, Staging, and Production environments"
        Folder = "\\Release"
    },
    @{
        Name = "RideFlow-Infrastructure"
        YamlPath = "azure-pipelines-infra.yml"
        Description = "Infrastructure pipeline - Terraform-based infrastructure provisioning"
        Folder = "\\Infrastructure"
    },
    @{
        Name = "RideFlow-Deploy-Staging"
        YamlPath = "azure-pipelines-cd-staging.yml"
        Description = "Staging deployment pipeline - Continuous deployment to staging environment"
        Folder = "\\Deploy"
    },
    @{
        Name = "RideFlow-Deploy-Production"
        YamlPath = "azure-pipelines-cd-prod.yml"
        Description = "Production deployment pipeline - Canary deployment to production with approvals"
        Folder = "\\Deploy"
    }
)

# Function to get repository information
function Get-Repository {
    param(
        [string]$RepoName
    )

    Write-Info "Fetching repository information for '$RepoName'..."

    $uri = "$BaseUrl/_apis/git/repositories/$RepoName`?api-version=6.0"

    try {
        $response = Invoke-RestMethod -Uri $uri -Headers $Headers -Method Get
        Write-Success "Repository found: $($response.name) (ID: $($response.id))"
        return $response
    }
    catch {
        Write-Failure "Failed to fetch repository: $_"
        throw
    }
}

# Function to create pipeline folder
function New-PipelineFolder {
    param(
        [string]$FolderPath
    )

    if ([string]::IsNullOrEmpty($FolderPath) -or $FolderPath -eq "\\") {
        return
    }

    Write-Info "Creating pipeline folder: $FolderPath"

    $uri = "$BaseUrl/_apis/build/folders$($FolderPath)?api-version=6.0"

    try {
        $body = @{
            path = $FolderPath
            description = "Auto-created folder for RideFlow pipelines"
        } | ConvertTo-Json

        $response = Invoke-RestMethod -Uri $uri -Headers $Headers -Method Put -Body $body
        Write-Success "Folder created: $FolderPath"
    }
    catch {
        if ($_.Exception.Response.StatusCode -eq 409) {
            Write-Info "Folder already exists: $FolderPath"
        }
        else {
            Write-Warning "Failed to create folder '$FolderPath': $_"
        }
    }
}

# Function to check if pipeline exists
function Test-PipelineExists {
    param(
        [string]$PipelineName
    )

    Write-Info "Checking if pipeline '$PipelineName' exists..."

    $uri = "$BaseUrl/_apis/build/definitions?name=$PipelineName&api-version=6.0"

    try {
        $response = Invoke-RestMethod -Uri $uri -Headers $Headers -Method Get

        if ($response.count -gt 0) {
            Write-Warning "Pipeline '$PipelineName' already exists (ID: $($response.value[0].id))"
            return $true
        }
        return $false
    }
    catch {
        Write-Warning "Error checking pipeline existence: $_"
        return $false
    }
}

# Function to create pipeline
function New-Pipeline {
    param(
        [hashtable]$PipelineConfig,
        [string]$RepoId,
        [string]$RepoName
    )

    Write-Info "Creating pipeline: $($PipelineConfig.Name)"

    # Check if pipeline already exists
    if (Test-PipelineExists -PipelineName $PipelineConfig.Name) {
        Write-Warning "Skipping pipeline creation: $($PipelineConfig.Name)"
        return $null
    }

    # Create folder if specified
    if (![string]::IsNullOrEmpty($PipelineConfig.Folder)) {
        New-PipelineFolder -FolderPath $PipelineConfig.Folder
    }

    # Prepare pipeline definition
    $definition = @{
        name = $PipelineConfig.Name
        type = "build"
        quality = "definition"
        path = if ($PipelineConfig.Folder) { $PipelineConfig.Folder } else { "\\" }
        repository = @{
            id = $RepoId
            name = $RepoName
            type = "TfsGit"
            defaultBranch = "refs/heads/main"
        }
        process = @{
            type = 2  # YAML process type
            yamlFilename = $PipelineConfig.YamlPath
        }
        queue = @{
            name = "Azure Pipelines"
        }
        queueStatus = "enabled"
        description = $PipelineConfig.Description
    }

    $body = $definition | ConvertTo-Json -Depth 10

    if ($DryRun) {
        Write-Info "DRY RUN: Would create pipeline with configuration:"
        Write-Host $body
        return $null
    }

    $uri = "$BaseUrl/_apis/build/definitions?api-version=$ApiVersion"

    try {
        $response = Invoke-RestMethod -Uri $uri -Headers $Headers -Method Post -Body $body
        Write-Success "Pipeline created: $($response.name) (ID: $($response.id))"
        Write-Info "Pipeline URL: $BaseUrl/_build?definitionId=$($response.id)"
        return $response
    }
    catch {
        Write-Failure "Failed to create pipeline '$($PipelineConfig.Name)': $_"
        Write-Host "Response: $($_.Exception.Response)" -ForegroundColor Red
        return $null
    }
}

# Function to configure variable groups
function Set-PipelineVariableGroups {
    param(
        [int]$PipelineId,
        [string[]]$VariableGroups
    )

    Write-Info "Configuring variable groups for pipeline ID: $PipelineId"

    foreach ($group in $VariableGroups) {
        Write-Info "Linking variable group: $group"
        # This would require additional API calls to link variable groups
        # Placeholder for future implementation
    }
}

# Main execution
try {
    Write-ColorOutput "`n========================================" -Color Cyan
    Write-ColorOutput "Azure DevOps Pipeline Import Script" -Color Cyan
    Write-ColorOutput "RideFlow Platform" -Color Cyan
    Write-ColorOutput "========================================`n" -Color Cyan

    Write-Info "Organization: $Organization"
    Write-Info "Project: $Project"
    Write-Info "Repository: $RepositoryId"

    if ($DryRun) {
        Write-Warning "DRY RUN MODE - No changes will be made"
    }

    Write-Host ""

    # Step 1: Get repository information
    Write-ColorOutput "`nSTEP 1: Fetching Repository Information" -Color Yellow
    $repo = Get-Repository -RepoName $RepositoryId

    if (-not $repo) {
        throw "Repository not found: $RepositoryId"
    }

    # Step 2: Create pipelines
    Write-ColorOutput "`nSTEP 2: Creating Pipelines" -Color Yellow
    $results = @()

    foreach ($pipeline in $Pipelines) {
        Write-Host "`n----------------------------------------"
        $result = New-Pipeline -PipelineConfig $pipeline -RepoId $repo.id -RepoName $repo.name

        if ($result) {
            $results += @{
                Name = $pipeline.Name
                Id = $result.id
                Url = "$BaseUrl/_build?definitionId=$($result.id)"
                Status = "Created"
            }
        }
        else {
            $results += @{
                Name = $pipeline.Name
                Id = $null
                Url = $null
                Status = "Failed or Skipped"
            }
        }

        Start-Sleep -Seconds 1  # Rate limiting
    }

    # Step 3: Display summary
    Write-ColorOutput "`n========================================" -Color Cyan
    Write-ColorOutput "PIPELINE IMPORT SUMMARY" -Color Cyan
    Write-ColorOutput "========================================`n" -Color Cyan

    $results | ForEach-Object {
        Write-Host "Pipeline: $($_.Name)" -ForegroundColor White
        Write-Host "  Status: $($_.Status)" -ForegroundColor $(if ($_.Status -eq "Created") { "Green" } else { "Yellow" })
        if ($_.Id) {
            Write-Host "  ID: $($_.Id)" -ForegroundColor Gray
            Write-Host "  URL: $($_.Url)" -ForegroundColor Blue
        }
        Write-Host ""
    }

    # Step 4: Next steps
    Write-ColorOutput "========================================" -Color Cyan
    Write-ColorOutput "NEXT STEPS" -Color Cyan
    Write-ColorOutput "========================================`n" -Color Cyan

    Write-Info "1. Configure service connections for:"
    Write-Host "   - Azure Container Registry (rideflow-acr-connection)"
    Write-Host "   - Azure Kubernetes Service (rideflow-aks-*-connection)"
    Write-Host "   - Azure Subscription (rideflow-azure-subscription)"

    Write-Info "`n2. Create variable groups:"
    Write-Host "   - RideHailing-Shared"
    Write-Host "   - RideHailing-Dev"
    Write-Host "   - RideHailing-Staging"
    Write-Host "   - RideHailing-Production"
    Write-Host "   - rideflow-dev-variables"
    Write-Host "   - rideflow-staging-variables"
    Write-Host "   - rideflow-prod-variables"

    Write-Info "`n3. Configure environments:"
    Write-Host "   - rideflow-dev"
    Write-Host "   - rideflow-staging"
    Write-Host "   - rideflow-production"
    Write-Host "   - rideflow-infra-dev"
    Write-Host "   - rideflow-infra-staging"
    Write-Host "   - rideflow-infra-production"

    Write-Info "`n4. Set up approval gates for production environments"

    Write-Info "`n5. Configure pipeline triggers and branch policies"

    Write-Info "`n6. Visit the pipelines page:"
    Write-Host "   $BaseUrl/_build" -ForegroundColor Blue

    Write-ColorOutput "`n========================================" -Color Cyan
    Write-Success "Pipeline import completed successfully!"
    Write-ColorOutput "========================================`n" -Color Cyan
}
catch {
    Write-ColorOutput "`n========================================" -Color Red
    Write-Failure "Pipeline import failed!"
    Write-ColorOutput "========================================`n" -Color Red
    Write-Host $_.Exception.Message -ForegroundColor Red
    Write-Host $_.ScriptStackTrace -ForegroundColor Red
    exit 1
}
