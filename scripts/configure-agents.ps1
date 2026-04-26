# Azure DevOps Agent Configuration Script
# Organization: citadelcloudmanagement
# Project: RideHailing

param(
    [string]$Organization = "citadelcloudmanagement",
    [string]$Project = "RideHailing",
    [string]$PAT = $env:AZURE_DEVOPS_PAT
)

# Create authorization header
$base64AuthInfo = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes(":$PAT"))
$headers = @{
    Authorization = "Basic $base64AuthInfo"
    "Content-Type" = "application/json"
}

Write-Host "=======================================" -ForegroundColor Cyan
Write-Host "Azure DevOps Agent Configuration Check" -ForegroundColor Cyan
Write-Host "Organization: $Organization" -ForegroundColor Cyan
Write-Host "Project: $Project" -ForegroundColor Cyan
Write-Host "=======================================" -ForegroundColor Cyan
Write-Host ""

# Function to make API calls with error handling
function Invoke-AzureDevOpsApi {
    param(
        [string]$Uri,
        [hashtable]$Headers,
        [string]$Method = "GET"
    )

    try {
        $response = Invoke-RestMethod -Uri $Uri -Headers $Headers -Method $Method
        return $response
    }
    catch {
        Write-Host "Error calling API: $Uri" -ForegroundColor Red
        Write-Host "Status Code: $($_.Exception.Response.StatusCode.value__)" -ForegroundColor Red
        Write-Host "Error Message: $($_.Exception.Message)" -ForegroundColor Red
        return $null
    }
}

# 1. Check Agent Pools
Write-Host "1. Checking Available Agent Pools..." -ForegroundColor Yellow
Write-Host "-----------------------------------" -ForegroundColor Yellow
$poolsUri = "https://dev.azure.com/$Organization/_apis/distributedtask/pools?api-version=7.1"
$pools = Invoke-AzureDevOpsApi -Uri $poolsUri -Headers $headers

if ($pools) {
    Write-Host "Found $($pools.count) agent pool(s):" -ForegroundColor Green
    Write-Host ""

    foreach ($pool in $pools.value) {
        Write-Host "Pool Name: $($pool.name)" -ForegroundColor Cyan
        Write-Host "  Pool ID: $($pool.id)" -ForegroundColor Gray
        Write-Host "  Pool Type: $($pool.poolType)" -ForegroundColor Gray
        Write-Host "  Is Hosted: $($pool.isHosted)" -ForegroundColor Gray
        Write-Host "  Size: $($pool.size)" -ForegroundColor Gray

        if ($pool.name -eq "Azure Pipelines") {
            Write-Host "  ** This is the Microsoft-hosted agent pool **" -ForegroundColor Green
        }
        Write-Host ""
    }
} else {
    Write-Host "Failed to retrieve agent pools." -ForegroundColor Red
}

# 2. Check for Microsoft-hosted Azure Pipelines pool
Write-Host "2. Verifying Microsoft-hosted Agent Pool..." -ForegroundColor Yellow
Write-Host "-------------------------------------------" -ForegroundColor Yellow
$azurePipelinesPool = $pools.value | Where-Object { $_.name -eq "Azure Pipelines" }

if ($azurePipelinesPool) {
    Write-Host "Microsoft-hosted 'Azure Pipelines' pool found!" -ForegroundColor Green
    Write-Host "  Pool ID: $($azurePipelinesPool.id)" -ForegroundColor Gray
    Write-Host "  Is Hosted: $($azurePipelinesPool.isHosted)" -ForegroundColor Gray
    Write-Host "  Auto Provision: $($azurePipelinesPool.autoProvision)" -ForegroundColor Gray
    Write-Host ""
} else {
    Write-Host "Microsoft-hosted 'Azure Pipelines' pool NOT found." -ForegroundColor Red
    Write-Host "You may need to enable Microsoft-hosted agents in your organization settings." -ForegroundColor Yellow
    Write-Host ""
}

# 3. Check Agent Pool Capabilities (for each pool)
Write-Host "3. Checking Agent Pool Details..." -ForegroundColor Yellow
Write-Host "----------------------------------" -ForegroundColor Yellow

foreach ($pool in $pools.value) {
    Write-Host "Pool: $($pool.name) (ID: $($pool.id))" -ForegroundColor Cyan

    # Get agents in pool
    $agentsUri = "https://dev.azure.com/$Organization/_apis/distributedtask/pools/$($pool.id)/agents?api-version=7.1"
    $agents = Invoke-AzureDevOpsApi -Uri $agentsUri -Headers $headers

    if ($agents) {
        Write-Host "  Total Agents: $($agents.count)" -ForegroundColor Gray

        if ($agents.count -gt 0) {
            foreach ($agent in $agents.value) {
                Write-Host "    Agent: $($agent.name)" -ForegroundColor White
                Write-Host "      ID: $($agent.id)" -ForegroundColor Gray
                Write-Host "      Status: $($agent.status)" -ForegroundColor $(if($agent.status -eq "online") { "Green" } else { "Yellow" })
                Write-Host "      Enabled: $($agent.enabled)" -ForegroundColor Gray
                Write-Host "      Version: $($agent.version)" -ForegroundColor Gray
            }
        } else {
            Write-Host "    No agents available in this pool." -ForegroundColor Yellow
        }
    }
    Write-Host ""
}

# 4. Check Parallelism Settings
Write-Host "4. Checking Parallelism Settings..." -ForegroundColor Yellow
Write-Host "------------------------------------" -ForegroundColor Yellow

# Check project-level parallelism
$parallelismUri = "https://dev.azure.com/$Organization/$Project/_apis/build/resourceusage?api-version=7.1"
$parallelism = Invoke-AzureDevOpsApi -Uri $parallelismUri -Headers $headers

if ($parallelism) {
    Write-Host "Parallelism Information:" -ForegroundColor Green

    foreach ($resource in $parallelism.value) {
        Write-Host "  Resource Type: $($resource.resourceType)" -ForegroundColor Cyan
        Write-Host "    Total Available: $($resource.resourceLimit.totalCount)" -ForegroundColor Gray
        Write-Host "    Currently Used: $($resource.usage)" -ForegroundColor Gray
        Write-Host "    Parallelism: $($resource.resourceLimit.parallelismTag)" -ForegroundColor Gray

        if ($resource.resourceLimit.totalCount -eq 0) {
            Write-Host "    WARNING: No parallel jobs available!" -ForegroundColor Red
            Write-Host "    You need to request free tier or purchase parallelism." -ForegroundColor Yellow
        }
        Write-Host ""
    }
} else {
    Write-Host "Failed to retrieve parallelism settings." -ForegroundColor Red
    Write-Host ""
}

# 5. Check Organization-level Settings
Write-Host "5. Checking Organization Settings..." -ForegroundColor Yellow
Write-Host "-------------------------------------" -ForegroundColor Yellow

# Check if we can access organization settings
$orgSettingsUri = "https://dev.azure.com/$Organization/_apis/organization?api-version=7.1"
$orgSettings = Invoke-AzureDevOpsApi -Uri $orgSettingsUri -Headers $headers

if ($orgSettings) {
    Write-Host "Organization Name: $($orgSettings.name)" -ForegroundColor Green
    Write-Host "Organization URL: $($orgSettings.url)" -ForegroundColor Gray
    Write-Host ""
}

# 6. Summary and Recommendations
Write-Host "=======================================" -ForegroundColor Cyan
Write-Host "Summary and Recommendations" -ForegroundColor Cyan
Write-Host "=======================================" -ForegroundColor Cyan
Write-Host ""

$issues = @()
$recommendations = @()

if (-not $azurePipelinesPool) {
    $issues += "Microsoft-hosted agent pool not found"
    $recommendations += "Enable Microsoft-hosted agents in Organization Settings"
}

if ($parallelism) {
    $hasZeroParallelism = $false
    foreach ($resource in $parallelism.value) {
        if ($resource.resourceLimit.totalCount -eq 0) {
            $hasZeroParallelism = $true
            $issues += "No parallel jobs available for $($resource.resourceType)"
        }
    }

    if ($hasZeroParallelism) {
        $recommendations += "Request free tier parallelism at: https://aka.ms/azpipelines-parallelism-request"
        $recommendations += "OR set up self-hosted agents"
    }
}

if ($issues.Count -gt 0) {
    Write-Host "Issues Found:" -ForegroundColor Red
    foreach ($issue in $issues) {
        Write-Host "  - $issue" -ForegroundColor Red
    }
    Write-Host ""
}

if ($recommendations.Count -gt 0) {
    Write-Host "Recommendations:" -ForegroundColor Yellow
    foreach ($recommendation in $recommendations) {
        Write-Host "  - $recommendation" -ForegroundColor Yellow
    }
    Write-Host ""
} else {
    Write-Host "All checks passed! Your agent configuration looks good." -ForegroundColor Green
    Write-Host ""
}

Write-Host "Configuration check complete!" -ForegroundColor Cyan
Write-Host ""
Write-Host "For more information, see AGENT_CONFIGURATION.md" -ForegroundColor Gray
