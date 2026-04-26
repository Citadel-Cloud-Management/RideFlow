# Azure DevOps Service Connection Setup Script
# This script creates placeholder service connections that can be updated later with real credentials

param(
    [string]$Organization = "citadelcloudmanagement",
    [string]$Project = "RideHailing",
    [string]$PAT = $env:AZURE_DEVOPS_PAT
)

# Set error action preference
$ErrorActionPreference = "Stop"

# Azure DevOps REST API base URL
$baseUrl = "https://dev.azure.com/$Organization/$Project/_apis"

# Create authentication header
$encodedPat = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes(":$PAT"))
$headers = @{
    "Authorization" = "Basic $encodedPat"
    "Content-Type" = "application/json"
}

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Azure DevOps Service Connection Setup" -ForegroundColor Cyan
Write-Host "Organization: $Organization" -ForegroundColor Cyan
Write-Host "Project: $Project" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Get Project ID
Write-Host "Fetching project information..." -ForegroundColor Yellow
try {
    $projectUrl = "https://dev.azure.com/$Organization/_apis/projects/$Project`?api-version=7.1"
    $projectInfo = Invoke-RestMethod -Uri $projectUrl -Method Get -Headers $headers
    $projectId = $projectInfo.id
    Write-Host "Project ID: $projectId" -ForegroundColor Green
    Write-Host ""
}
catch {
    Write-Host "Error fetching project information: $_" -ForegroundColor Red
    exit 1
}

# Function to check if service connection exists
function Test-ServiceConnectionExists {
    param(
        [string]$ConnectionName
    )

    try {
        $url = "$baseUrl/serviceendpoint/endpoints?api-version=7.1-preview.4"
        $response = Invoke-RestMethod -Uri $url -Method Get -Headers $headers

        $existing = $response.value | Where-Object { $_.name -eq $ConnectionName }
        return $null -ne $existing
    }
    catch {
        Write-Warning "Error checking for existing connection: $_"
        return $false
    }
}

# Function to create Azure Resource Manager service connection (placeholder)
function New-AzureRMServiceConnection {
    param(
        [string]$Name,
        [string]$Description
    )

    Write-Host "Creating Azure RM Service Connection: $Name..." -ForegroundColor Yellow

    if (Test-ServiceConnectionExists -ConnectionName $Name) {
        Write-Host "  Service connection '$Name' already exists. Skipping." -ForegroundColor Green
        return
    }

    $body = @{
        name = $Name
        type = "azurerm"
        url = "https://management.azure.com/"
        description = $Description
        authorization = @{
            parameters = @{
                tenantid = "00000000-0000-0000-0000-000000000000"
                serviceprincipalid = "00000000-0000-0000-0000-000000000000"
                authenticationType = "spnKey"
                serviceprincipalkey = "placeholder-key-update-later"
            }
            scheme = "ServicePrincipal"
        }
        data = @{
            subscriptionId = "00000000-0000-0000-0000-000000000000"
            subscriptionName = "Placeholder Subscription"
            environment = "AzureCloud"
            scopeLevel = "Subscription"
            creationMode = "Manual"
        }
        serviceEndpointProjectReferences = @(
            @{
                projectReference = @{
                    id = $projectId
                    name = $Project
                }
                name = $Name
            }
        )
        isShared = $false
        isReady = $false
    } | ConvertTo-Json -Depth 10

    try {
        $url = "$baseUrl/serviceendpoint/endpoints?api-version=7.1-preview.4"
        $response = Invoke-RestMethod -Uri $url -Method Post -Headers $headers -Body $body
        Write-Host "  Successfully created: $Name (ID: $($response.id))" -ForegroundColor Green
        return $response
    }
    catch {
        Write-Host "  Error creating $Name : $_" -ForegroundColor Red
        Write-Host "  Response: $($_.Exception.Response)" -ForegroundColor Red
    }
}

# Function to create Docker Registry service connection (placeholder)
function New-DockerRegistryServiceConnection {
    param(
        [string]$Name,
        [string]$Description
    )

    Write-Host "Creating Docker Registry Service Connection: $Name..." -ForegroundColor Yellow

    if (Test-ServiceConnectionExists -ConnectionName $Name) {
        Write-Host "  Service connection '$Name' already exists. Skipping." -ForegroundColor Green
        return
    }

    $body = @{
        name = $Name
        type = "dockerregistry"
        url = "https://placeholderacr.azurecr.io"
        description = $Description
        authorization = @{
            parameters = @{
                username = "placeholder-username"
                password = "placeholder-password"
                email = "placeholder@example.com"
                registry = "https://placeholderacr.azurecr.io"
            }
            scheme = "UsernamePassword"
        }
        serviceEndpointProjectReferences = @(
            @{
                projectReference = @{
                    id = $projectId
                    name = $Project
                }
                name = $Name
            }
        )
        isShared = $false
        isReady = $false
    } | ConvertTo-Json -Depth 10

    try {
        $url = "$baseUrl/serviceendpoint/endpoints?api-version=7.1-preview.4"
        $response = Invoke-RestMethod -Uri $url -Method Post -Headers $headers -Body $body
        Write-Host "  Successfully created: $Name (ID: $($response.id))" -ForegroundColor Green
        return $response
    }
    catch {
        Write-Host "  Error creating $Name : $_" -ForegroundColor Red
        Write-Host "  Response: $($_.Exception.Response)" -ForegroundColor Red
    }
}

# Function to create Kubernetes service connection (placeholder)
function New-KubernetesServiceConnection {
    param(
        [string]$Name,
        [string]$Description,
        [string]$Environment
    )

    Write-Host "Creating Kubernetes Service Connection: $Name..." -ForegroundColor Yellow

    if (Test-ServiceConnectionExists -ConnectionName $Name) {
        Write-Host "  Service connection '$Name' already exists. Skipping." -ForegroundColor Green
        return
    }

    # Use Kubeconfig authentication for placeholder
    $kubeconfigContent = @"
apiVersion: v1
kind: Config
clusters:
- cluster:
    server: https://placeholder-aks-$Environment.hcp.eastus.azmk8s.io:443
  name: placeholder-cluster
contexts:
- context:
    cluster: placeholder-cluster
    user: placeholder-user
  name: placeholder-context
current-context: placeholder-context
users:
- name: placeholder-user
  user:
    token: placeholder-token
"@

    $body = @{
        name = $Name
        type = "kubernetes"
        url = "https://placeholder-aks-$Environment.hcp.eastus.azmk8s.io:443"
        description = $Description
        authorization = @{
            parameters = @{
                kubeconfig = $kubeconfigContent
            }
            scheme = "Kubernetes"
        }
        data = @{
            authorizationType = "Kubeconfig"
        }
        serviceEndpointProjectReferences = @(
            @{
                projectReference = @{
                    id = $projectId
                    name = $Project
                }
                name = $Name
            }
        )
        isShared = $false
        isReady = $false
    } | ConvertTo-Json -Depth 10

    try {
        $url = "$baseUrl/serviceendpoint/endpoints?api-version=7.1-preview.4"
        $response = Invoke-RestMethod -Uri $url -Method Post -Headers $headers -Body $body
        Write-Host "  Successfully created: $Name (ID: $($response.id))" -ForegroundColor Green
        return $response
    }
    catch {
        Write-Host "  Error creating $Name : $_" -ForegroundColor Red
        Write-Host "  Response: $($_.Exception.Response)" -ForegroundColor Red
    }
}

# Main execution
Write-Host ""
Write-Host "Starting service connection creation..." -ForegroundColor Cyan
Write-Host ""

# Create service connections
$connections = @()

# 1. Azure Resource Manager connection
$connections += New-AzureRMServiceConnection `
    -Name "rideflow-azure-subscription" `
    -Description "Azure Resource Manager connection for RideFlow project - UPDATE WITH REAL CREDENTIALS"

# 2. Docker Registry (ACR) connection
$connections += New-DockerRegistryServiceConnection `
    -Name "rideflow-acr-connection" `
    -Description "Azure Container Registry connection for RideFlow - UPDATE WITH REAL CREDENTIALS"

# 3. Kubernetes connections
$connections += New-KubernetesServiceConnection `
    -Name "rideflow-aks-dev" `
    -Description "AKS Development cluster connection - UPDATE WITH REAL CREDENTIALS" `
    -Environment "dev"

$connections += New-KubernetesServiceConnection `
    -Name "rideflow-aks-staging" `
    -Description "AKS Staging cluster connection - UPDATE WITH REAL CREDENTIALS" `
    -Environment "staging"

$connections += New-KubernetesServiceConnection `
    -Name "rideflow-aks-prod" `
    -Description "AKS Production cluster connection - UPDATE WITH REAL CREDENTIALS" `
    -Environment "prod"

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Service Connection Creation Complete" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "IMPORTANT NEXT STEPS:" -ForegroundColor Yellow
Write-Host "1. All service connections have been created with PLACEHOLDER values" -ForegroundColor Yellow
Write-Host "2. You MUST update them with real Azure credentials before use" -ForegroundColor Yellow
Write-Host "3. Refer to SERVICE_CONNECTIONS_SETUP.md for detailed instructions" -ForegroundColor Yellow
Write-Host ""
Write-Host "To update service connections:" -ForegroundColor Cyan
Write-Host "  - Go to: https://dev.azure.com/$Organization/$Project/_settings/adminservices" -ForegroundColor White
Write-Host "  - Click on each connection and update with real credentials" -ForegroundColor White
Write-Host ""
Write-Host "Service connections created:" -ForegroundColor Cyan
Write-Host "  - rideflow-azure-subscription" -ForegroundColor White
Write-Host "  - rideflow-acr-connection" -ForegroundColor White
Write-Host "  - rideflow-aks-dev" -ForegroundColor White
Write-Host "  - rideflow-aks-staging" -ForegroundColor White
Write-Host "  - rideflow-aks-prod" -ForegroundColor White
Write-Host ""
