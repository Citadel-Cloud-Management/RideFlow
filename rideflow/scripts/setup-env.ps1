#!/usr/bin/env pwsh

##############################################################################
# RideFlow Environment Setup Script (PowerShell)
#
# This script automates the setup of environment variables for RideFlow:
# - Copies all .env.example files to .env
# - Generates secure random values for secrets
# - Sets default development values
# - Creates necessary directories
#
# Usage: .\scripts\setup-env.ps1 [-Force]
#   -Force: Overwrite existing .env files
##############################################################################

param(
    [switch]$Force = $false
)

# Set strict mode for better error handling
Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

# Script directory and project root
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = Split-Path -Parent $ScriptDir

##############################################################################
# Helper Functions
##############################################################################

function Write-ColorOutput {
    param(
        [string]$Message,
        [string]$Color = "White"
    )
    Write-Host $Message -ForegroundColor $Color
}

function Write-Header {
    param([string]$Title)
    Write-ColorOutput "`n================================================================" -Color Cyan
    Write-ColorOutput "  $Title" -Color Cyan
    Write-ColorOutput "================================================================`n" -Color Cyan
}

function Write-Box {
    param([string]$Title)
    Write-ColorOutput "`n╔════════════════════════════════════════════════════════════╗" -Color Blue
    Write-ColorOutput "║  $($Title.PadRight(58))║" -Color Blue
    Write-ColorOutput "╚════════════════════════════════════════════════════════════╝`n" -Color Blue
}

# Generate random alphanumeric string using .NET
function Get-RandomString {
    param([int]$Length = 64)

    $chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"
    $random = New-Object System.Security.Cryptography.RNGCryptoServiceProvider
    $bytes = New-Object byte[] $Length
    $random.GetBytes($bytes)

    $result = ""
    for ($i = 0; $i -lt $Length; $i++) {
        $result += $chars[$bytes[$i] % $chars.Length]
    }

    return $result
}

# Generate random hex string using .NET
function Get-RandomHexString {
    param([int]$ByteLength = 32)

    $random = New-Object System.Security.Cryptography.RNGCryptoServiceProvider
    $bytes = New-Object byte[] $ByteLength
    $random.GetBytes($bytes)

    return ($bytes | ForEach-Object { $_.ToString("x2") }) -join ""
}

# Generate secure password
function Get-SecurePassword {
    param([int]$Length = 32)

    $chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*()_+"
    $random = New-Object System.Security.Cryptography.RNGCryptoServiceProvider
    $bytes = New-Object byte[] $Length
    $random.GetBytes($bytes)

    $result = ""
    for ($i = 0; $i -lt $Length; $i++) {
        $result += $chars[$bytes[$i] % $chars.Length]
    }

    return $result
}

# Copy .env.example to .env with substitutions
function Copy-EnvFile {
    param(
        [string]$ExampleFile,
        [hashtable]$Secrets
    )

    $envFile = $ExampleFile -replace '\.example$', ''
    $relativePath = $ExampleFile.Replace("$ProjectRoot\", "").Replace("$ProjectRoot/", "")

    if ((Test-Path $envFile) -and -not $Force) {
        Write-ColorOutput "⚠ Skipping $relativePath (already exists)" -Color Yellow
        return $false
    }

    Write-ColorOutput "✓ Creating $($relativePath -replace '\.example$', '')" -Color Green

    # Read the example file
    $content = Get-Content $ExampleFile -Raw

    # Replace placeholder values with generated secrets
    foreach ($key in $Secrets.Keys) {
        $placeholders = @(
            "your_jwt_secret_minimum_32_characters_here",
            "your_refresh_secret_minimum_32_characters_here",
            "your_jwt_secret_at_least_32_chars",
            "your_refresh_secret_at_least_32_chars",
            "your-jwt-secret",
            "your_64_character_hex_string_32_bytes_here_____________",
            "your-64-character-hex-key-here",
            "your_secure_password_here",
            "your_secure_grafana_password"
        )

        switch ($key) {
            "JWT_SECRET" {
                $content = $content -replace "your_jwt_secret_minimum_32_characters_here", $Secrets[$key]
                $content = $content -replace "your_jwt_secret_at_least_32_chars", $Secrets[$key]
                $content = $content -replace "your-jwt-secret", $Secrets[$key]
            }
            "JWT_REFRESH_SECRET" {
                $content = $content -replace "your_refresh_secret_minimum_32_characters_here", $Secrets[$key]
                $content = $content -replace "your_refresh_secret_at_least_32_chars", $Secrets[$key]
            }
            "PAYMENT_ENCRYPTION_KEY" {
                $content = $content -replace "your_64_character_hex_string_32_bytes_here_____________", $Secrets[$key]
                $content = $content -replace "your-64-character-hex-key-here", $Secrets[$key]
            }
            "DB_PASSWORD" {
                $content = $content -replace "your_secure_password_here", $Secrets[$key]
            }
            "GRAFANA_PASSWORD" {
                $content = $content -replace "your_secure_grafana_password", $Secrets[$key]
            }
        }
    }

    # Write to .env file
    $content | Out-File -FilePath $envFile -Encoding UTF8 -NoNewline

    return $true
}

##############################################################################
# Main Script
##############################################################################

Write-Box "RideFlow Environment Setup Script (PowerShell)"

##############################################################################
# Generate Secrets
##############################################################################

Write-Header "Step 1: Generating Secure Secrets"

Write-ColorOutput "→ Generating JWT secrets (64 characters each)..." -Color Green
$JWT_SECRET = Get-RandomString -Length 64
$JWT_REFRESH_SECRET = Get-RandomString -Length 64

Write-ColorOutput "→ Generating payment encryption key (64 hex characters)..." -Color Green
$PAYMENT_ENCRYPTION_KEY = Get-RandomHexString -ByteLength 32

Write-ColorOutput "→ Generating database passwords..." -Color Green
$DB_PASSWORD = Get-SecurePassword -Length 32
$GRAFANA_PASSWORD = Get-SecurePassword -Length 24

$Secrets = @{
    JWT_SECRET = $JWT_SECRET
    JWT_REFRESH_SECRET = $JWT_REFRESH_SECRET
    PAYMENT_ENCRYPTION_KEY = $PAYMENT_ENCRYPTION_KEY
    DB_PASSWORD = $DB_PASSWORD
    GRAFANA_PASSWORD = $GRAFANA_PASSWORD
}

Write-ColorOutput "`n✓ All secrets generated successfully`n" -Color Green

##############################################################################
# Create Necessary Directories
##############################################################################

Write-Header "Step 2: Creating Necessary Directories"

$directories = @(
    "$ProjectRoot\logs",
    "$ProjectRoot\uploads",
    "$ProjectRoot\temp",
    "$ProjectRoot\.cache",
    "$ProjectRoot\infrastructure\postgres\data",
    "$ProjectRoot\infrastructure\mongo\data",
    "$ProjectRoot\infrastructure\redis\data"
)

foreach ($dir in $directories) {
    if (-not (Test-Path $dir)) {
        New-Item -ItemType Directory -Path $dir -Force | Out-Null
        $relativeDir = $dir.Replace("$ProjectRoot\", "").Replace("$ProjectRoot/", "")
        Write-ColorOutput "✓ Created directory: $relativeDir" -Color Green
    } else {
        $relativeDir = $dir.Replace("$ProjectRoot\", "").Replace("$ProjectRoot/", "")
        Write-ColorOutput "⚠ Directory already exists: $relativeDir" -Color Yellow
    }
}

##############################################################################
# Copy Environment Files
##############################################################################

Write-Header "Step 3: Setting Up Environment Files"

# Find all .env.example files
$envExampleFiles = Get-ChildItem -Path $ProjectRoot -Filter ".env.example" -Recurse -File |
    Where-Object {
        $_.FullName -notmatch 'node_modules' -and
        $_.FullName -notmatch '\.git' -and
        $_.FullName -notmatch 'dist'
    }

$createdCount = 0
$skippedCount = 0

foreach ($exampleFile in $envExampleFiles) {
    $created = Copy-EnvFile -ExampleFile $exampleFile.FullName -Secrets $Secrets
    if ($created) {
        $createdCount++
    } else {
        $skippedCount++
    }
}

Write-ColorOutput "`n✓ Processed $($createdCount + $skippedCount) environment files" -Color Green
Write-ColorOutput "  - Created: $createdCount" -Color Green
Write-ColorOutput "  - Skipped: $skippedCount" -Color Yellow

##############################################################################
# Save Secrets to File
##############################################################################

Write-Header "Step 4: Saving Generated Secrets"

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$secretsFile = "$ProjectRoot\.secrets-$timestamp.env"

$secretsContent = @"
# RideFlow Generated Secrets
# Generated on: $(Get-Date)
#
# IMPORTANT: Keep this file secure and do not commit to version control!
# Store these secrets in a secure password manager or vault.

# JWT Secrets
JWT_SECRET=$JWT_SECRET
JWT_REFRESH_SECRET=$JWT_REFRESH_SECRET

# Payment Encryption
PAYMENT_ENCRYPTION_KEY=$PAYMENT_ENCRYPTION_KEY

# Database Passwords
DB_PASSWORD=$DB_PASSWORD
GRAFANA_PASSWORD=$GRAFANA_PASSWORD

"@

$secretsContent | Out-File -FilePath $secretsFile -Encoding UTF8

# Set file as read-only for security
Set-ItemProperty -Path $secretsFile -Name IsReadOnly -Value $true

$relativeSecretsFile = $secretsFile.Replace("$ProjectRoot\", "").Replace("$ProjectRoot/", "")
Write-ColorOutput "✓ Secrets saved to: $relativeSecretsFile" -Color Green
Write-ColorOutput "⚠ IMPORTANT: Store these secrets securely and delete this file!`n" -Color Yellow

##############################################################################
# Summary and Next Steps
##############################################################################

Write-Box "Setup Complete!"

Write-ColorOutput "✓ Environment files created successfully" -Color Green
Write-ColorOutput "✓ Secure secrets generated" -Color Green
Write-ColorOutput "✓ Directories created`n" -Color Green

Write-ColorOutput "Next Steps:" -Color Yellow
Write-ColorOutput "  1. Review and update external API keys in .env files" -Color White
Write-ColorOutput "  2. Configure OAuth provider credentials" -Color White
Write-ColorOutput "  3. Set up payment gateway keys (Stripe, Paystack, etc.)" -Color White
Write-ColorOutput "  4. Configure third-party services (Twilio, SendGrid, etc.)" -Color White
Write-ColorOutput "  5. Run: " -NoNewline -Color White
Write-ColorOutput "npm run validate:env" -NoNewline -Color Green
Write-ColorOutput " to validate configuration`n" -Color White

Write-ColorOutput "Important Files to Configure:" -Color Yellow
Write-ColorOutput "  - rideflow\.env (Main configuration)" -Color Cyan
Write-ColorOutput "  - infrastructure\docker-compose\.env (Docker services)" -Color Cyan
Write-ColorOutput "  - backend\services\*\.env (Service-specific configs)`n" -Color Cyan

Write-ColorOutput "Security Reminders:" -Color Red
Write-ColorOutput "  ⚠ Never commit .env files to version control" -Color White
Write-ColorOutput "  ⚠ Store secrets in a secure vault (Azure Key Vault, AWS KMS, etc.)" -Color White
Write-ColorOutput "  ⚠ Delete the .secrets-*.env file after storing the secrets" -Color White
Write-ColorOutput "  ⚠ Rotate secrets regularly in production`n" -Color White

Write-ColorOutput "Setup script completed successfully!`n" -Color Green
