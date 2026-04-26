# ===========================================
# RideFlow Azure Infrastructure Setup Script (PowerShell)
# ===========================================
# This script sets up:
# 1. Azure AD App Registration for GitHub OIDC
# 2. Terraform backend (Resource Group, Storage Account)
# 3. Required role assignments
#
# Prerequisites:
# - Azure CLI installed and logged in (az login)
# - Permissions to create App Registrations and assign roles
# ===========================================

param(
    [string]$SubscriptionId = "ba233460-2dbe-4603-a594-68f93ec9deb3",
    [string]$Location = "eastus",
    [string]$ProjectName = "rideflow",
    [string]$GitHubOrg = "oks-citadel",
    [string]$GitHubRepo = "Ride-Hailing-Platform"
)

$ErrorActionPreference = "Stop"

Write-Host "==========================================="
Write-Host "RideFlow Azure Setup" -ForegroundColor Green
Write-Host "==========================================="

# ===========================================
# Step 1: Set subscription
# ===========================================
Write-Host "`nStep 1: Setting Azure subscription..." -ForegroundColor Yellow
az account set --subscription $SubscriptionId
$TenantId = az account show --query tenantId -o tsv
Write-Host "Subscription: $SubscriptionId"
Write-Host "Tenant: $TenantId"

# ===========================================
# Step 2: Create Terraform Backend
# ===========================================
Write-Host "`nStep 2: Creating Terraform backend resources..." -ForegroundColor Yellow

$TfRgName = "$ProjectName-tfstate"
$TfStorageName = "${ProjectName}terraform"

Write-Host "Creating resource group: $TfRgName"
az group create `
    --name $TfRgName `
    --location $Location `
    --tags Project=RideFlow Purpose=TerraformState `
    --output none

Write-Host "Creating storage account: $TfStorageName"
az storage account create `
    --name $TfStorageName `
    --resource-group $TfRgName `
    --location $Location `
    --sku Standard_LRS `
    --kind StorageV2 `
    --https-only true `
    --min-tls-version TLS1_2 `
    --allow-blob-public-access false `
    --tags Project=RideFlow Purpose=TerraformState `
    --output none

Write-Host "Creating blob container: tfstate"
az storage container create `
    --name tfstate `
    --account-name $TfStorageName `
    --auth-mode login `
    --output none

Write-Host "Terraform backend created" -ForegroundColor Green

# ===========================================
# Step 3: Create Azure AD App Registration
# ===========================================
Write-Host "`nStep 3: Creating Azure AD App Registration..." -ForegroundColor Yellow

$AppName = "$ProjectName-github-actions"

# Check if app already exists
$ExistingApp = az ad app list --display-name $AppName --query "[0].appId" -o tsv 2>$null

if ($ExistingApp) {
    Write-Host "App registration already exists: $ExistingApp"
    $AppId = $ExistingApp
} else {
    Write-Host "Creating app registration: $AppName"
    $AppId = az ad app create --display-name $AppName --query appId -o tsv
    Write-Host "Created app: $AppId"
}

# Create service principal if not exists
$SpId = az ad sp list --filter "appId eq '$AppId'" --query "[0].id" -o tsv 2>$null
if (-not $SpId) {
    Write-Host "Creating service principal..."
    $SpId = az ad sp create --id $AppId --query id -o tsv
}
Write-Host "Service Principal ID: $SpId"

# ===========================================
# Step 4: Configure Federated Credentials
# ===========================================
Write-Host "`nStep 4: Configuring GitHub OIDC federation..." -ForegroundColor Yellow

function Add-FederatedCredential {
    param($Name, $Subject)

    $Existing = az ad app federated-credential list --id $AppId --query "[?name=='$Name'].name" -o tsv 2>$null

    if ($Existing) {
        Write-Host "  Federated credential '$Name' already exists"
    } else {
        Write-Host "  Creating federated credential: $Name"
        $params = @{
            name = $Name
            issuer = "https://token.actions.githubusercontent.com"
            subject = $Subject
            audiences = @("api://AzureADTokenExchange")
        } | ConvertTo-Json -Compress

        az ad app federated-credential create --id $AppId --parameters $params --output none
    }
}

Add-FederatedCredential "github-main" "repo:${GitHubOrg}/${GitHubRepo}:ref:refs/heads/main"
Add-FederatedCredential "github-develop" "repo:${GitHubOrg}/${GitHubRepo}:ref:refs/heads/develop"
Add-FederatedCredential "github-pr" "repo:${GitHubOrg}/${GitHubRepo}:pull_request"

foreach ($env in @("dev", "staging", "production")) {
    Add-FederatedCredential "github-env-$env" "repo:${GitHubOrg}/${GitHubRepo}:environment:$env"
}

Write-Host "Federated credentials configured" -ForegroundColor Green

# ===========================================
# Step 5: Assign RBAC Roles
# ===========================================
Write-Host "`nStep 5: Assigning RBAC roles..." -ForegroundColor Yellow

$SpObjectId = az ad sp show --id $AppId --query id -o tsv

Write-Host "Assigning Contributor role..."
az role assignment create `
    --assignee-object-id $SpObjectId `
    --assignee-principal-type ServicePrincipal `
    --role "Contributor" `
    --scope "/subscriptions/$SubscriptionId" `
    --output none 2>$null

Write-Host "Assigning User Access Administrator role..."
az role assignment create `
    --assignee-object-id $SpObjectId `
    --assignee-principal-type ServicePrincipal `
    --role "User Access Administrator" `
    --scope "/subscriptions/$SubscriptionId" `
    --output none 2>$null

Write-Host "Assigning Storage Blob Data Contributor role..."
az role assignment create `
    --assignee-object-id $SpObjectId `
    --assignee-principal-type ServicePrincipal `
    --role "Storage Blob Data Contributor" `
    --scope "/subscriptions/$SubscriptionId/resourceGroups/$TfRgName/providers/Microsoft.Storage/storageAccounts/$TfStorageName" `
    --output none 2>$null

Write-Host "RBAC roles assigned" -ForegroundColor Green

# ===========================================
# Step 6: Output Configuration
# ===========================================
Write-Host "`n==========================================="
Write-Host "Setup Complete!" -ForegroundColor Green
Write-Host "==========================================="

Write-Host "`nGitHub Secrets to Configure:" -ForegroundColor Yellow
Write-Host "Go to: https://github.com/$GitHubOrg/$GitHubRepo/settings/secrets/actions"
Write-Host ""
Write-Host "Add these secrets:"
Write-Host "  AZURE_CLIENT_ID:       $AppId"
Write-Host "  AZURE_TENANT_ID:       $TenantId"
Write-Host "  AZURE_SUBSCRIPTION_ID: $SubscriptionId"

Write-Host "`nTerraform Backend Configuration:" -ForegroundColor Yellow
Write-Host "  Resource Group:  $TfRgName"
Write-Host "  Storage Account: $TfStorageName"
Write-Host "  Container:       tfstate"

# Save configuration
$Config = @{
    subscriptionId = $SubscriptionId
    tenantId = $TenantId
    clientId = $AppId
    servicePrincipalId = $SpObjectId
    terraformBackend = @{
        resourceGroupName = $TfRgName
        storageAccountName = $TfStorageName
        containerName = "tfstate"
    }
    github = @{
        org = $GitHubOrg
        repo = $GitHubRepo
    }
}

$Config | ConvertTo-Json -Depth 3 | Out-File "azure-config.json" -Encoding UTF8
Write-Host "`nConfiguration saved to: azure-config.json" -ForegroundColor Green
