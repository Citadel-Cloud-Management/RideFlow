################################################################################
# RideFlow - Azure DevOps Service Connections Creation Script
#
# Purpose: Programmatically creates service connections in Azure DevOps using REST API
#
# Prerequisites:
#   - PowerShell 7.0 or higher
#   - Azure DevOps Personal Access Token (PAT) with Service Connections (Read, query & manage) permissions
#   - Service Principal credentials from create-service-principal.sh
#
# Organization: citadelcloudmanagement
# Project: RideHailing
################################################################################

[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$Organization = "citadelcloudmanagement",

    [Parameter(Mandatory = $true)]
    [string]$Project = "RideHailing",

    [Parameter(Mandatory = $true)]
    [string]$PAT,

    [Parameter(Mandatory = $false)]
    [string]$CredentialsFile = "service-principal-credentials.txt"
)

# Script configuration
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

################################################################################
# Helper Functions
################################################################################

function Write-ColorOutput {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Message,

        [Parameter(Mandatory = $false)]
        [ValidateSet("Info", "Success", "Warning", "Error", "Section")]
        [string]$Type = "Info"
    )

    $color = switch ($Type) {
        "Info"    { "Cyan" }
        "Success" { "Green" }
        "Warning" { "Yellow" }
        "Error"   { "Red" }
        "Section" { "Magenta" }
    }

    $prefix = switch ($Type) {
        "Info"    { "[INFO]" }
        "Success" { "[SUCCESS]" }
        "Warning" { "[WARNING]" }
        "Error"   { "[ERROR]" }
        "Section" { "========================================" }
    }

    Write-Host "$prefix $Message" -ForegroundColor $color
}

function Write-Section {
    param([string]$Title)
    Write-Host ""
    Write-ColorOutput -Message "========================================" -Type Section
    Write-ColorOutput -Message $Title -Type Section
    Write-ColorOutput -Message "========================================" -Type Section
    Write-Host ""
}

function Get-AzureDevOpsHeader {
    $base64AuthInfo = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes(":$PAT"))
    return @{
        Authorization  = "Basic $base64AuthInfo"
        "Content-Type" = "application/json"
    }
}

function Test-AzureDevOpsConnection {
    Write-Section "Verifying Azure DevOps Connection"

    $headers = Get-AzureDevOpsHeader
    $url = "https://dev.azure.com/$Organization/_apis/projects/$Project?api-version=7.0"

    try {
        $response = Invoke-RestMethod -Uri $url -Headers $headers -Method Get
        Write-ColorOutput -Message "Successfully connected to Azure DevOps" -Type Success
        Write-ColorOutput -Message "Project: $($response.name)" -Type Info
        return $true
    }
    catch {
        Write-ColorOutput -Message "Failed to connect to Azure DevOps: $($_.Exception.Message)" -Type Error
        return $false
    }
}

function Get-ServicePrincipalCredentials {
    Write-Section "Loading Service Principal Credentials"

    if (-not (Test-Path $CredentialsFile)) {
        Write-ColorOutput -Message "Credentials file not found: $CredentialsFile" -Type Warning
        Write-ColorOutput -Message "Please enter credentials manually" -Type Info

        return @{
            AppId          = Read-Host "Enter Application (Client) ID"
            ClientSecret   = Read-Host "Enter Client Secret" -AsSecureString | ConvertFrom-SecureString -AsPlainText
            TenantId       = Read-Host "Enter Directory (Tenant) ID"
            SubscriptionId = Read-Host "Enter Subscription ID"
            SubscriptionName = Read-Host "Enter Subscription Name"
            AcrName        = Read-Host "Enter ACR Name"
            AksDevName     = Read-Host "Enter AKS Dev Cluster Name"
            AksDevRG       = Read-Host "Enter AKS Dev Resource Group"
            AksStagingName = Read-Host "Enter AKS Staging Cluster Name"
            AksStagingRG   = Read-Host "Enter AKS Staging Resource Group"
            AksProdName    = Read-Host "Enter AKS Production Cluster Name"
            AksProdRG      = Read-Host "Enter AKS Production Resource Group"
        }
    }

    Write-ColorOutput -Message "Reading credentials from: $CredentialsFile" -Type Info
    $content = Get-Content $CredentialsFile -Raw

    $credentials = @{
        AppId            = ($content -match 'Application \(Client\) ID: (.+)') ? $Matches[1].Trim() : ""
        ClientSecret     = ($content -match 'Client Secret: (.+)') ? $Matches[1].Trim() : ""
        TenantId         = ($content -match 'Directory \(Tenant\) ID: (.+)') ? $Matches[1].Trim() : ""
        SubscriptionId   = ($content -match 'Subscription ID: (.+)') ? $Matches[1].Trim() : ""
        SubscriptionName = ($content -match 'Subscription Name: (.+)') ? $Matches[1].Trim() : ""
        AcrName          = ($content -match 'Azure Container Registry: (.+)') ? $Matches[1].Trim() : ""
        AksDevName       = ($content -match 'AKS Dev Cluster: (.+)') ? $Matches[1].Trim() : ""
        AksStagingName   = ($content -match 'AKS Staging Cluster: (.+)') ? $Matches[1].Trim() : ""
        AksProdName      = ($content -match 'AKS Production Cluster: (.+)') ? $Matches[1].Trim() : ""
    }

    Write-ColorOutput -Message "Credentials loaded successfully" -Type Success
    Write-ColorOutput -Message "App ID: $($credentials.AppId)" -Type Info
    Write-ColorOutput -Message "Subscription: $($credentials.SubscriptionName)" -Type Info

    return $credentials
}

function Test-ServiceConnectionExists {
    param(
        [string]$ConnectionName
    )

    $headers = Get-AzureDevOpsHeader
    $url = "https://dev.azure.com/$Organization/$Project/_apis/serviceendpoint/endpoints?api-version=7.0"

    try {
        $response = Invoke-RestMethod -Uri $url -Headers $headers -Method Get
        $existing = $response.value | Where-Object { $_.name -eq $ConnectionName }

        if ($existing) {
            return $existing.id
        }
        return $null
    }
    catch {
        Write-ColorOutput -Message "Error checking for existing connection: $($_.Exception.Message)" -Type Warning
        return $null
    }
}

function New-AzureRMServiceConnection {
    param(
        [hashtable]$Credentials
    )

    Write-Section "Creating Azure Resource Manager Service Connection"

    $connectionName = "rideflow-azure-subscription"

    # Check if exists
    $existingId = Test-ServiceConnectionExists -ConnectionName $connectionName
    if ($existingId) {
        Write-ColorOutput -Message "Connection '$connectionName' already exists (ID: $existingId)" -Type Warning
        $response = Read-Host "Do you want to delete and recreate? (y/n)"
        if ($response -eq 'y') {
            Remove-ServiceConnection -ConnectionId $existingId -ConnectionName $connectionName
        }
        else {
            Write-ColorOutput -Message "Skipping Azure RM connection creation" -Type Info
            return
        }
    }

    $body = @{
        data = @{
            subscriptionId   = $Credentials.SubscriptionId
            subscriptionName = $Credentials.SubscriptionName
            environment      = "AzureCloud"
            scopeLevel       = "Subscription"
            creationMode     = "Manual"
        }
        name = $connectionName
        type = "AzureRM"
        url  = "https://management.azure.com/"
        authorization = @{
            parameters = @{
                tenantid            = $Credentials.TenantId
                serviceprincipalid  = $Credentials.AppId
                authenticationType  = "spnKey"
                serviceprincipalkey = $Credentials.ClientSecret
            }
            scheme = "ServicePrincipal"
        }
        isShared = $false
        isReady  = $true
        serviceEndpointProjectReferences = @(
            @{
                projectReference = @{
                    id   = (Get-ProjectId)
                    name = $Project
                }
                name = $connectionName
                description = "Azure Resource Manager connection for RideFlow deployments"
            }
        )
    } | ConvertTo-Json -Depth 10

    try {
        $headers = Get-AzureDevOpsHeader
        $url = "https://dev.azure.com/$Organization/$Project/_apis/serviceendpoint/endpoints?api-version=7.0"

        $response = Invoke-RestMethod -Uri $url -Headers $headers -Method Post -Body $body
        Write-ColorOutput -Message "Created Azure RM connection: $connectionName" -Type Success
        Write-ColorOutput -Message "Connection ID: $($response.id)" -Type Info
        return $response.id
    }
    catch {
        Write-ColorOutput -Message "Failed to create Azure RM connection: $($_.Exception.Message)" -Type Error
        Write-ColorOutput -Message "Response: $($_.ErrorDetails.Message)" -Type Error
    }
}

function New-ACRServiceConnection {
    param(
        [hashtable]$Credentials
    )

    Write-Section "Creating Azure Container Registry Service Connection"

    $connectionName = "rideflow-acr-connection"

    # Check if exists
    $existingId = Test-ServiceConnectionExists -ConnectionName $connectionName
    if ($existingId) {
        Write-ColorOutput -Message "Connection '$connectionName' already exists (ID: $existingId)" -Type Warning
        $response = Read-Host "Do you want to delete and recreate? (y/n)"
        if ($response -eq 'y') {
            Remove-ServiceConnection -ConnectionId $existingId -ConnectionName $connectionName
        }
        else {
            Write-ColorOutput -Message "Skipping ACR connection creation" -Type Info
            return
        }
    }

    if ([string]::IsNullOrWhiteSpace($Credentials.AcrName)) {
        Write-ColorOutput -Message "ACR name not provided, skipping ACR connection" -Type Warning
        return
    }

    $acrLoginServer = "$($Credentials.AcrName).azurecr.io"

    $body = @{
        data = @{
            registrytype = "ACR"
            subscriptionId = $Credentials.SubscriptionId
            subscriptionName = $Credentials.SubscriptionName
            resourceGroup = ""
            registryId = "/subscriptions/$($Credentials.SubscriptionId)/resourceGroups/*/providers/Microsoft.ContainerRegistry/registries/$($Credentials.AcrName)"
        }
        name = $connectionName
        type = "dockerregistry"
        url  = "https://$acrLoginServer"
        authorization = @{
            parameters = @{
                loginServer = $acrLoginServer
                username    = $Credentials.AppId
                password    = $Credentials.ClientSecret
                email       = "azuredevops@rideflow.com"
                registry    = "https://$acrLoginServer"
            }
            scheme = "UsernamePassword"
        }
        isShared = $false
        isReady  = $true
        serviceEndpointProjectReferences = @(
            @{
                projectReference = @{
                    id   = (Get-ProjectId)
                    name = $Project
                }
                name = $connectionName
                description = "Azure Container Registry connection for Docker image operations"
            }
        )
    } | ConvertTo-Json -Depth 10

    try {
        $headers = Get-AzureDevOpsHeader
        $url = "https://dev.azure.com/$Organization/$Project/_apis/serviceendpoint/endpoints?api-version=7.0"

        $response = Invoke-RestMethod -Uri $url -Headers $headers -Method Post -Body $body
        Write-ColorOutput -Message "Created ACR connection: $connectionName" -Type Success
        Write-ColorOutput -Message "Connection ID: $($response.id)" -Type Info
        return $response.id
    }
    catch {
        Write-ColorOutput -Message "Failed to create ACR connection: $($_.Exception.Message)" -Type Error
        Write-ColorOutput -Message "Response: $($_.ErrorDetails.Message)" -Type Error
    }
}

function New-AKSServiceConnection {
    param(
        [hashtable]$Credentials,
        [string]$Environment,
        [string]$ClusterName,
        [string]$ResourceGroup
    )

    $connectionNameMap = @{
        "dev"        = "rideflow-aks-dev"
        "staging"    = "rideflow-aks-staging"
        "production" = "rideflow-aks-prod"
    }

    $connectionName = $connectionNameMap[$Environment.ToLower()]

    Write-Section "Creating AKS $Environment Service Connection"

    # Check if exists
    $existingId = Test-ServiceConnectionExists -ConnectionName $connectionName
    if ($existingId) {
        Write-ColorOutput -Message "Connection '$connectionName' already exists (ID: $existingId)" -Type Warning
        $response = Read-Host "Do you want to delete and recreate? (y/n)"
        if ($response -eq 'y') {
            Remove-ServiceConnection -ConnectionId $existingId -ConnectionName $connectionName
        }
        else {
            Write-ColorOutput -Message "Skipping AKS $Environment connection creation" -Type Info
            return
        }
    }

    if ([string]::IsNullOrWhiteSpace($ClusterName)) {
        Write-ColorOutput -Message "AKS $Environment cluster name not provided, skipping" -Type Warning
        return
    }

    $namespace = switch ($Environment.ToLower()) {
        "dev"        { "dev" }
        "staging"    { "staging" }
        "production" { "production" }
        default      { "default" }
    }

    $body = @{
        data = @{
            subscriptionId      = $Credentials.SubscriptionId
            subscriptionName    = $Credentials.SubscriptionName
            resourceGroup       = $ResourceGroup
            azureEnvironment    = "AzureCloud"
            authorizationType   = "AzureSubscription"
        }
        name = $connectionName
        type = "kubernetes"
        url  = ""
        authorization = @{
            parameters = @{
                tenantid           = $Credentials.TenantId
                serviceprincipalid = $Credentials.AppId
                serviceprincipalkey = $Credentials.ClientSecret
                azureEnvironment   = "AzureCloud"
                resourceGroup      = $ResourceGroup
                azureclustername   = $ClusterName
                namespace          = $namespace
            }
            scheme = "Kubernetes"
        }
        isShared = $false
        isReady  = $true
        serviceEndpointProjectReferences = @(
            @{
                projectReference = @{
                    id   = (Get-ProjectId)
                    name = $Project
                }
                name = $connectionName
                description = "Connection to RideFlow $Environment Kubernetes cluster"
            }
        )
    } | ConvertTo-Json -Depth 10

    try {
        $headers = Get-AzureDevOpsHeader
        $url = "https://dev.azure.com/$Organization/$Project/_apis/serviceendpoint/endpoints?api-version=7.0"

        $response = Invoke-RestMethod -Uri $url -Headers $headers -Method Post -Body $body
        Write-ColorOutput -Message "Created AKS $Environment connection: $connectionName" -Type Success
        Write-ColorOutput -Message "Connection ID: $($response.id)" -Type Info
        return $response.id
    }
    catch {
        Write-ColorOutput -Message "Failed to create AKS $Environment connection: $($_.Exception.Message)" -Type Error
        Write-ColorOutput -Message "Response: $($_.ErrorDetails.Message)" -Type Error
    }
}

function Remove-ServiceConnection {
    param(
        [string]$ConnectionId,
        [string]$ConnectionName
    )

    try {
        $headers = Get-AzureDevOpsHeader
        $url = "https://dev.azure.com/$Organization/$Project/_apis/serviceendpoint/endpoints/$($ConnectionId)?api-version=7.0"

        Invoke-RestMethod -Uri $url -Headers $headers -Method Delete | Out-Null
        Write-ColorOutput -Message "Deleted existing connection: $ConnectionName" -Type Success
    }
    catch {
        Write-ColorOutput -Message "Failed to delete connection: $($_.Exception.Message)" -Type Error
    }
}

function Get-ProjectId {
    $headers = Get-AzureDevOpsHeader
    $url = "https://dev.azure.com/$Organization/_apis/projects/$Project?api-version=7.0"

    try {
        $response = Invoke-RestMethod -Uri $url -Headers $headers -Method Get
        return $response.id
    }
    catch {
        Write-ColorOutput -Message "Failed to get project ID: $($_.Exception.Message)" -Type Error
        throw
    }
}

function Get-AllServiceConnections {
    Write-Section "Listing All Service Connections"

    $headers = Get-AzureDevOpsHeader
    $url = "https://dev.azure.com/$Organization/$Project/_apis/serviceendpoint/endpoints?api-version=7.0"

    try {
        $response = Invoke-RestMethod -Uri $url -Headers $headers -Method Get

        Write-ColorOutput -Message "Found $($response.count) service connection(s)" -Type Info

        foreach ($endpoint in $response.value) {
            Write-Host ""
            Write-ColorOutput -Message "Name: $($endpoint.name)" -Type Info
            Write-ColorOutput -Message "  Type: $($endpoint.type)" -Type Info
            Write-ColorOutput -Message "  ID: $($endpoint.id)" -Type Info
            Write-ColorOutput -Message "  Ready: $($endpoint.isReady)" -Type Info
        }
    }
    catch {
        Write-ColorOutput -Message "Failed to list service connections: $($_.Exception.Message)" -Type Error
    }
}

################################################################################
# Main Execution
################################################################################

function Main {
    Write-Section "RideFlow - Azure DevOps Service Connections Setup"
    Write-Host "Organization: $Organization"
    Write-Host "Project: $Project"
    Write-Host ""

    # Validate connection to Azure DevOps
    if (-not (Test-AzureDevOpsConnection)) {
        Write-ColorOutput -Message "Cannot proceed without Azure DevOps connection" -Type Error
        exit 1
    }

    # Load credentials
    $credentials = Get-ServicePrincipalCredentials

    # Confirmation
    Write-Host ""
    Write-ColorOutput -Message "Ready to create the following service connections:" -Type Info
    Write-Host "  1. rideflow-azure-subscription (Azure RM)"
    Write-Host "  2. rideflow-acr-connection (ACR)"
    Write-Host "  3. rideflow-aks-dev (AKS Dev)"
    Write-Host "  4. rideflow-aks-staging (AKS Staging)"
    Write-Host "  5. rideflow-aks-prod (AKS Production)"
    Write-Host ""
    $confirm = Read-Host "Proceed? (y/n)"

    if ($confirm -ne 'y') {
        Write-ColorOutput -Message "Aborted by user" -Type Warning
        exit 0
    }

    # Create service connections
    New-AzureRMServiceConnection -Credentials $credentials
    New-ACRServiceConnection -Credentials $credentials

    # Create AKS connections
    if ($credentials.AksDevName) {
        New-AKSServiceConnection -Credentials $credentials -Environment "dev" `
            -ClusterName $credentials.AksDevName -ResourceGroup $credentials.AksDevRG
    }

    if ($credentials.AksStagingName) {
        New-AKSServiceConnection -Credentials $credentials -Environment "staging" `
            -ClusterName $credentials.AksStagingName -ResourceGroup $credentials.AksStagingRG
    }

    if ($credentials.AksProdName) {
        New-AKSServiceConnection -Credentials $credentials -Environment "production" `
            -ClusterName $credentials.AksProdName -ResourceGroup $credentials.AksProdRG
    }

    # List all connections
    Get-AllServiceConnections

    Write-Section "Setup Complete"
    Write-ColorOutput -Message "Service connections have been created successfully!" -Type Success
    Write-Host ""
    Write-ColorOutput -Message "Next steps:" -Type Info
    Write-Host "1. Verify connections in Azure DevOps:"
    Write-Host "   https://dev.azure.com/$Organization/$Project/_settings/adminservices"
    Write-Host "2. Test connections in your pipelines"
    Write-Host "3. Configure approval gates for production connections"
    Write-Host ""
}

# Run main function
try {
    Main
}
catch {
    Write-ColorOutput -Message "An error occurred: $($_.Exception.Message)" -Type Error
    Write-ColorOutput -Message "Stack trace: $($_.ScriptStackTrace)" -Type Error
    exit 1
}
