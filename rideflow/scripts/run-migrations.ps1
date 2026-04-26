# ===========================================
# RideFlow Database Migrations Script (PowerShell)
# ===========================================
# This script runs Prisma migrations for all services
# Usage: .\scripts\run-migrations.ps1 [-Environment <environment>]
# Environment: development|staging|production (default: development)

param(
    [Parameter(Mandatory=$false)]
    [ValidateSet('development', 'staging', 'production')]
    [string]$Environment = 'development'
)

# Stop on errors
$ErrorActionPreference = "Stop"

# Colors for output
function Write-ColorOutput {
    param(
        [string]$Message,
        [string]$Color = 'White'
    )
    Write-Host $Message -ForegroundColor $Color
}

Write-ColorOutput "==========================================" "Blue"
Write-ColorOutput "RideFlow Database Migrations" "Blue"
Write-ColorOutput "Environment: $Environment" "Blue"
Write-ColorOutput "==========================================" "Blue"
Write-Host ""

# Load environment variables based on environment
$envFile = ".env.$Environment"
if (-not (Test-Path $envFile)) {
    $envFile = ".env"
}

if (Test-Path $envFile) {
    Write-ColorOutput "Loading environment variables from $envFile" "Green"
    Get-Content $envFile | ForEach-Object {
        if ($_ -match '^([^=]+)=(.*)$') {
            $key = $matches[1].Trim()
            $value = $matches[2].Trim()
            [System.Environment]::SetEnvironmentVariable($key, $value, "Process")
        }
    }
} else {
    Write-ColorOutput "Warning: No .env file found. Using system environment variables." "Yellow"
}

# Verify DATABASE_URL is set
$databaseUrl = [System.Environment]::GetEnvironmentVariable("DATABASE_URL", "Process")
if ([string]::IsNullOrEmpty($databaseUrl)) {
    Write-ColorOutput "Error: DATABASE_URL environment variable is not set" "Red"
    Write-Host "Please set DATABASE_URL or create a .env file"
    exit 1
}

Write-ColorOutput "Database URL configured" "Green"
Write-Host ""

# List of services with Prisma schemas
$services = @(
    "user-service",
    "driver-service",
    "ride-service",
    "payment-service",
    "safety-service",
    "pooling-service",
    "driver-finance-service",
    "sustainability-service"
)

# Track migration results
$successfulMigrations = @()
$failedMigrations = @()
$skippedServices = @()

# Get current directory
$rootDir = Get-Location

# Run migrations for each service
foreach ($service in $services) {
    $servicePath = Join-Path -Path "backend\services" -ChildPath $service
    $schemaPath = Join-Path -Path $servicePath -ChildPath "prisma\schema.prisma"

    if ((Test-Path $servicePath) -and (Test-Path $schemaPath)) {
        Write-ColorOutput "==========================================" "Blue"
        Write-ColorOutput "Service: $service" "Blue"
        Write-ColorOutput "==========================================" "Blue"

        Set-Location $servicePath

        try {
            # Check if there are pending migrations
            $migrateStatus = npx prisma migrate status 2>&1

            if ($migrateStatus -match "Database schema is up to date") {
                Write-ColorOutput "No pending migrations for $service" "Green"
                Write-Host ""
                $successfulMigrations += $service
            } else {
                Write-ColorOutput "Running migrations for $service..." "Yellow"

                # Run migration deployment
                npx prisma migrate deploy

                if ($LASTEXITCODE -eq 0) {
                    Write-ColorOutput "✓ Migrations completed successfully for $service" "Green"
                    Write-Host ""
                    $successfulMigrations += $service
                } else {
                    Write-ColorOutput "✗ Migrations failed for $service" "Red"
                    Write-Host ""
                    $failedMigrations += $service

                    # Ask user if they want to continue or abort (only in development)
                    if ($Environment -eq "development") {
                        $response = Read-Host "Continue with other services? (y/n)"
                        if ($response -notmatch '^[Yy]') {
                            Set-Location $rootDir
                            break
                        }
                    }
                }
            }
        }
        catch {
            Write-ColorOutput "✗ Error running migrations for $service : $_" "Red"
            Write-Host ""
            $failedMigrations += $service

            if ($Environment -eq "development") {
                $response = Read-Host "Continue with other services? (y/n)"
                if ($response -notmatch '^[Yy]') {
                    Set-Location $rootDir
                    break
                }
            }
        }

        Set-Location $rootDir
    } else {
        Write-ColorOutput "⊘ Skipping $service (no Prisma schema found)" "Yellow"
        $skippedServices += $service
    }
}

# Display migration summary
Write-Host ""
Write-ColorOutput "==========================================" "Blue"
Write-ColorOutput "Migration Summary" "Blue"
Write-ColorOutput "==========================================" "Blue"

if ($successfulMigrations.Count -gt 0) {
    Write-ColorOutput "Successful ($($successfulMigrations.Count)):" "Green"
    foreach ($service in $successfulMigrations) {
        Write-Host "  - $service"
    }
}

if ($failedMigrations.Count -gt 0) {
    Write-ColorOutput "Failed ($($failedMigrations.Count)):" "Red"
    foreach ($service in $failedMigrations) {
        Write-Host "  - $service"
    }
}

if ($skippedServices.Count -gt 0) {
    Write-ColorOutput "Skipped ($($skippedServices.Count)):" "Yellow"
    foreach ($service in $skippedServices) {
        Write-Host "  - $service"
    }
}

Write-Host ""

# Exit with error if any migrations failed
if ($failedMigrations.Count -gt 0) {
    Write-ColorOutput "✗ Migration process completed with errors" "Red"
    exit 1
} else {
    Write-ColorOutput "✓ All migrations completed successfully" "Green"
    exit 0
}
