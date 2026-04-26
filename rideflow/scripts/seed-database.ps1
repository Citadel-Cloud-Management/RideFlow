# ===========================================
# RideFlow Database Seeding Script (PowerShell)
# ===========================================
# This script seeds the database with development/test data
# Usage: .\scripts\seed-database.ps1 [-Environment <environment>]
# Environment: development|staging|test (default: development)

param(
    [Parameter(Mandatory=$false)]
    [ValidateSet('development', 'staging', 'test')]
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
Write-ColorOutput "RideFlow Database Seeding" "Blue"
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

# List of services with seeding capabilities
$services = @(
    "user-service",
    "driver-service",
    "ride-service",
    "payment-service",
    "pooling-service",
    "safety-service",
    "sustainability-service",
    "driver-finance-service"
)

# Track seeding results
$successfulSeeds = @()
$failedSeeds = @()
$skippedServices = @()

# Get current directory
$rootDir = Get-Location

# Function to seed a service
function Seed-Service {
    param(
        [string]$ServiceName
    )

    $servicePath = Join-Path -Path "backend\services" -ChildPath $ServiceName
    $schemaPath = Join-Path -Path $servicePath -ChildPath "prisma\schema.prisma"
    $packageJsonPath = Join-Path -Path $servicePath -ChildPath "package.json"

    if (-not (Test-Path $servicePath)) {
        Write-ColorOutput "⊘ Skipping $ServiceName (service directory not found)" "Yellow"
        $script:skippedServices += $ServiceName
        return
    }

    if (-not (Test-Path $schemaPath)) {
        Write-ColorOutput "⊘ Skipping $ServiceName (no Prisma schema found)" "Yellow"
        $script:skippedServices += $ServiceName
        return
    }

    Write-ColorOutput "==========================================" "Blue"
    Write-ColorOutput "Seeding: $ServiceName" "Blue"
    Write-ColorOutput "==========================================" "Blue"

    Set-Location $servicePath

    try {
        # Check if service has a seed script in package.json
        if (Test-Path $packageJsonPath) {
            $packageJson = Get-Content $packageJsonPath -Raw | ConvertFrom-Json

            if ($packageJson.scripts.seed) {
                Write-ColorOutput "Running npm run seed for $ServiceName..." "Cyan"

                npm run seed

                if ($LASTEXITCODE -eq 0) {
                    Write-ColorOutput "✓ Seed completed successfully for $ServiceName" "Green"
                    Write-Host ""
                    $script:successfulSeeds += $ServiceName
                } else {
                    Write-ColorOutput "✗ Seed failed for $ServiceName" "Red"
                    Write-Host ""
                    $script:failedSeeds += $ServiceName

                    if ($Environment -eq "development") {
                        $response = Read-Host "Continue with other services? (y/n)"
                        if ($response -notmatch '^[Yy]') {
                            Set-Location $rootDir
                            return $false
                        }
                    }
                }
            }
            # Check if service has prisma seed configuration
            elseif ($packageJson.prisma.seed) {
                Write-ColorOutput "Running npx prisma db seed for $ServiceName..." "Cyan"

                npx prisma db seed

                if ($LASTEXITCODE -eq 0) {
                    Write-ColorOutput "✓ Seed completed successfully for $ServiceName" "Green"
                    Write-Host ""
                    $script:successfulSeeds += $ServiceName
                } else {
                    Write-ColorOutput "✗ Seed failed for $ServiceName" "Red"
                    Write-Host ""
                    $script:failedSeeds += $ServiceName

                    if ($Environment -eq "development") {
                        $response = Read-Host "Continue with other services? (y/n)"
                        if ($response -notmatch '^[Yy]') {
                            Set-Location $rootDir
                            return $false
                        }
                    }
                }
            }
            else {
                Write-ColorOutput "⊘ No seed script found for $ServiceName" "Yellow"
                Write-Host ""
                $script:skippedServices += $ServiceName
            }
        } else {
            Write-ColorOutput "⊘ No package.json found for $ServiceName" "Yellow"
            $script:skippedServices += $ServiceName
        }
    }
    catch {
        Write-ColorOutput "✗ Error seeding $ServiceName : $_" "Red"
        Write-Host ""
        $script:failedSeeds += $ServiceName

        if ($Environment -eq "development") {
            $response = Read-Host "Continue with other services? (y/n)"
            if ($response -notmatch '^[Yy]') {
                Set-Location $rootDir
                return $false
            }
        }
    }

    Set-Location $rootDir
    return $true
}

# Seed common/lookup tables first if available
Write-Host ""
Write-ColorOutput "==========================================" "Cyan"
Write-ColorOutput "Step 1: Seeding Lookup Tables" "Cyan"
Write-ColorOutput "==========================================" "Cyan"
Write-Host ""

# Seed user service first (base users)
if ($services -contains "user-service") {
    $result = Seed-Service -ServiceName "user-service"
    if (-not $result) { exit 1 }
}

# Seed driver service (drivers and vehicles)
if ($services -contains "driver-service") {
    $result = Seed-Service -ServiceName "driver-service"
    if (-not $result) { exit 1 }
}

Write-Host ""
Write-ColorOutput "==========================================" "Cyan"
Write-ColorOutput "Step 2: Seeding Transaction Tables" "Cyan"
Write-ColorOutput "==========================================" "Cyan"
Write-Host ""

# Seed other services
foreach ($service in $services) {
    if ($service -ne "user-service" -and $service -ne "driver-service") {
        $result = Seed-Service -ServiceName $service
        if (-not $result) { break }
    }
}

# Display seeding summary
Write-Host ""
Write-ColorOutput "==========================================" "Blue"
Write-ColorOutput "Seeding Summary" "Blue"
Write-ColorOutput "==========================================" "Blue"

if ($successfulSeeds.Count -gt 0) {
    Write-ColorOutput "Successful ($($successfulSeeds.Count)):" "Green"
    foreach ($service in $successfulSeeds) {
        Write-Host "  - $service"
    }
}

if ($failedSeeds.Count -gt 0) {
    Write-ColorOutput "Failed ($($failedSeeds.Count)):" "Red"
    foreach ($service in $failedSeeds) {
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

# Display seed data information
Write-ColorOutput "==========================================" "Cyan"
Write-ColorOutput "Seed Data Information" "Cyan"
Write-ColorOutput "==========================================" "Cyan"
Write-ColorOutput "Test Credentials:" "Yellow"
Write-Host "  Riders:"
Write-Host "    - rider1@example.com / Password123!"
Write-Host "    - rider2@example.com / Password123!"
Write-Host ""
Write-Host "  Drivers:"
Write-Host "    - driver1@example.com / Password123!"
Write-Host "    - driver2@example.com / Password123!"
Write-Host ""
Write-Host "  Admins:"
Write-Host "    - admin@rideflow.com / Admin123!"
Write-Host ""
Write-ColorOutput "Note: See TEST_CREDENTIALS.md for complete list" "Yellow"
Write-Host ""

# Exit with error if any seeds failed
if ($failedSeeds.Count -gt 0) {
    Write-ColorOutput "✗ Seeding process completed with errors" "Red"
    exit 1
} else {
    Write-ColorOutput "✓ All seeds completed successfully" "Green"
    Write-ColorOutput "Database is ready for development!" "Cyan"
    exit 0
}
