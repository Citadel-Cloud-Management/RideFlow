param(
    [Parameter(Mandatory=$true)]
    [string]$PAT,

    [Parameter(Mandatory=$false)]
    [string]$Organization = "citadelcloudmanagement",

    [Parameter(Mandatory=$false)]
    [string]$Project = "RideHailing"
)

# Convert PAT to Base64 for authentication
$base64AuthInfo = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes(":$PAT"))
$headers = @{
    Authorization = "Basic $base64AuthInfo"
    "Content-Type" = "application/json"
}

# API endpoint
$apiVersion = "7.1-preview.1"
$baseUrl = "https://dev.azure.com/$Organization/$Project/_apis/distributedtask/environments"

# Define environments to create
$environments = @(
    @{
        name = "rideflow-dev"
        description = "Development environment for RideFlow application"
    },
    @{
        name = "rideflow-staging"
        description = "Staging environment for RideFlow application"
    },
    @{
        name = "rideflow-production"
        description = "Production environment for RideFlow application"
    },
    @{
        name = "rideflow-infra-dev"
        description = "Development environment for RideFlow infrastructure"
    },
    @{
        name = "rideflow-infra-staging"
        description = "Staging environment for RideFlow infrastructure"
    },
    @{
        name = "rideflow-infra-production"
        description = "Production environment for RideFlow infrastructure"
    }
)

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Azure DevOps Environment Creator" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Organization: $Organization" -ForegroundColor Yellow
Write-Host "Project: $Project" -ForegroundColor Yellow
Write-Host ""

$results = @()

foreach ($env in $environments) {
    Write-Host "Creating environment: $($env.name)..." -ForegroundColor White

    $body = @{
        name = $env.name
        description = $env.description
    } | ConvertTo-Json

    try {
        # Try to create the environment
        $response = Invoke-RestMethod -Uri "$baseUrl`?api-version=$apiVersion" `
            -Method Post `
            -Headers $headers `
            -Body $body `
            -ErrorAction Stop

        $results += [PSCustomObject]@{
            Name = $env.name
            Status = "Created"
            ID = $response.id
            Message = "Successfully created"
        }

        Write-Host "  [SUCCESS] Created with ID: $($response.id)" -ForegroundColor Green
    }
    catch {
        $statusCode = $_.Exception.Response.StatusCode.value__
        $errorMessage = $_.Exception.Message

        if ($statusCode -eq 409) {
            # Environment already exists
            Write-Host "  [EXISTS] Environment already exists" -ForegroundColor Yellow

            # Try to get the existing environment ID
            try {
                $listUrl = "$baseUrl`?api-version=$apiVersion"
                $existingEnvs = Invoke-RestMethod -Uri $listUrl -Method Get -Headers $headers
                $existingEnv = $existingEnvs.value | Where-Object { $_.name -eq $env.name }

                $results += [PSCustomObject]@{
                    Name = $env.name
                    Status = "Already Exists"
                    ID = $existingEnv.id
                    Message = "Environment already exists"
                }

                Write-Host "  [INFO] Existing ID: $($existingEnv.id)" -ForegroundColor Cyan
            }
            catch {
                $results += [PSCustomObject]@{
                    Name = $env.name
                    Status = "Already Exists"
                    ID = "Unknown"
                    Message = "Environment already exists (unable to retrieve ID)"
                }
            }
        }
        else {
            # Other error
            Write-Host "  [ERROR] $errorMessage" -ForegroundColor Red

            $results += [PSCustomObject]@{
                Name = $env.name
                Status = "Failed"
                ID = "N/A"
                Message = $errorMessage
            }
        }
    }

    Write-Host ""
}

# Display summary
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Summary" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
$results | Format-Table -AutoSize

Write-Host ""
Write-Host "Next Steps:" -ForegroundColor Yellow
Write-Host "1. Configure approvals for production environments via Azure DevOps UI:" -ForegroundColor White
Write-Host "   - rideflow-production: Add 2 approvers" -ForegroundColor White
Write-Host "   - rideflow-infra-production: Add 2 approvers" -ForegroundColor White
Write-Host "   - rideflow-staging: Configure optional approval" -ForegroundColor White
Write-Host ""
Write-Host "2. Access environments at:" -ForegroundColor White
Write-Host "   https://dev.azure.com/$Organization/$Project/_environments" -ForegroundColor Cyan
Write-Host ""

# Return results for programmatic access
return $results
