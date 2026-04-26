<#
.SYNOPSIS
    Create Variable Groups for RideFlow Pipelines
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
    "Content-Type" = "application/json"
}

Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "Creating Variable Groups" -ForegroundColor Cyan
Write-Host "========================================`n" -ForegroundColor Cyan

# Get project ID
$projectUrl = "https://dev.azure.com/$Organization/_apis/projects/$Project`?api-version=7.0"
try {
    $projectResponse = Invoke-RestMethod -Uri $projectUrl -Headers $headers -Method Get
    $projectId = $projectResponse.id
    Write-Host "Project ID: $projectId" -ForegroundColor Green
} catch {
    Write-Host "Error getting project: $_" -ForegroundColor Red
    exit 1
}

# Variable groups to create
$variableGroups = @(
    @{
        name = "RideHailing-Shared"
        description = "Shared variables for all environments"
        variables = @{
            "ACR_NAME" = @{ value = "rideflowacr" }
            "ACR_LOGIN_SERVER" = @{ value = "rideflowacr.azurecr.io" }
            "DOCKER_REGISTRY" = @{ value = "rideflowacr.azurecr.io" }
            "NODE_VERSION" = @{ value = "20" }
            "PYTHON_VERSION" = @{ value = "3.11" }
            "GO_VERSION" = @{ value = "1.21" }
        }
    },
    @{
        name = "RideHailing-Dev"
        description = "Development environment variables"
        variables = @{
            "ENVIRONMENT" = @{ value = "dev" }
            "AKS_CLUSTER" = @{ value = "rideflow-aks-dev" }
            "RESOURCE_GROUP" = @{ value = "rideflow-dev-rg" }
            "NAMESPACE" = @{ value = "rideflow-dev" }
        }
    },
    @{
        name = "RideHailing-Staging"
        description = "Staging environment variables"
        variables = @{
            "ENVIRONMENT" = @{ value = "staging" }
            "AKS_CLUSTER" = @{ value = "rideflow-aks-staging" }
            "RESOURCE_GROUP" = @{ value = "rideflow-staging-rg" }
            "NAMESPACE" = @{ value = "rideflow-staging" }
        }
    },
    @{
        name = "RideHailing-Production"
        description = "Production environment variables"
        variables = @{
            "ENVIRONMENT" = @{ value = "production" }
            "AKS_CLUSTER" = @{ value = "rideflow-aks-prod" }
            "RESOURCE_GROUP" = @{ value = "rideflow-prod-rg" }
            "NAMESPACE" = @{ value = "rideflow-prod" }
        }
    },
    @{
        name = "rideflow-dev-variables"
        description = "Development secrets and config"
        variables = @{
            "DB_HOST" = @{ value = "localhost" }
            "DB_PORT" = @{ value = "5432" }
            "DB_NAME" = @{ value = "rideflow_dev" }
            "REDIS_HOST" = @{ value = "localhost" }
            "JWT_SECRET" = @{ value = "dev-jwt-secret-change-me"; isSecret = $true }
        }
    },
    @{
        name = "rideflow-staging-variables"
        description = "Staging secrets and config"
        variables = @{
            "DB_HOST" = @{ value = "staging-db.postgres.database.azure.com" }
            "DB_PORT" = @{ value = "5432" }
            "DB_NAME" = @{ value = "rideflow_staging" }
            "REDIS_HOST" = @{ value = "staging-redis.redis.cache.windows.net" }
            "JWT_SECRET" = @{ value = "staging-jwt-secret-change-me"; isSecret = $true }
        }
    },
    @{
        name = "rideflow-prod-variables"
        description = "Production secrets and config"
        variables = @{
            "DB_HOST" = @{ value = "prod-db.postgres.database.azure.com" }
            "DB_PORT" = @{ value = "5432" }
            "DB_NAME" = @{ value = "rideflow_prod" }
            "REDIS_HOST" = @{ value = "prod-redis.redis.cache.windows.net" }
            "JWT_SECRET" = @{ value = "prod-jwt-secret-change-me"; isSecret = $true }
        }
    },
    @{
        name = "rideflow-security"
        description = "Security scanning API keys"
        variables = @{
            "SNYK_TOKEN" = @{ value = "placeholder-snyk-token"; isSecret = $true }
            "SONAR_TOKEN" = @{ value = "placeholder-sonar-token"; isSecret = $true }
        }
    }
)

$createUrl = "https://dev.azure.com/$Organization/$Project/_apis/distributedtask/variablegroups?api-version=7.1-preview.2"

foreach ($group in $variableGroups) {
    Write-Host "Creating variable group: $($group.name)" -ForegroundColor Yellow

    $body = @{
        name = $group.name
        description = $group.description
        type = "Vsts"
        variables = $group.variables
        variableGroupProjectReferences = @(
            @{
                projectReference = @{
                    id = $projectId
                    name = $Project
                }
                name = $group.name
                description = $group.description
            }
        )
    } | ConvertTo-Json -Depth 10

    try {
        $response = Invoke-RestMethod -Uri $createUrl -Headers $headers -Method Post -Body $body
        Write-Host "  Created: $($group.name) (ID: $($response.id))" -ForegroundColor Green
    } catch {
        $errorMsg = $_.Exception.Message
        if ($errorMsg -like "*already exists*" -or $_.Exception.Response.StatusCode -eq 409) {
            Write-Host "  Already exists: $($group.name)" -ForegroundColor Cyan
        } else {
            Write-Host "  Error: $errorMsg" -ForegroundColor Red
        }
    }
    Start-Sleep -Milliseconds 500
}

Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "Variable Groups Created!" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "`nView at: https://dev.azure.com/$Organization/$Project/_library?itemType=VariableGroups" -ForegroundColor Cyan
