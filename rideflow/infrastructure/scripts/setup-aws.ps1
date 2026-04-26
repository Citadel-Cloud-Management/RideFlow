# ===========================================
# RideFlow AWS Infrastructure Setup Script (PowerShell)
# ===========================================
# This script sets up:
# 1. ECR repositories for all services
# 2. S3 buckets for assets and Terraform state
# 3. IAM roles and policies for GitHub Actions OIDC
# 4. DynamoDB table for Terraform locks
#
# Prerequisites:
# - AWS CLI installed and configured (aws configure)
# - PowerShell 7+
# - Appropriate IAM permissions
# ===========================================

param(
    [string]$AwsRegion = "us-east-1",
    [string]$ProjectName = "rideflow",
    [string]$GitHubOrg = "your-org",
    [string]$GitHubRepo = "rideflow"
)

$ErrorActionPreference = "Stop"

Write-Host "==========================================="
Write-Host "RideFlow AWS Infrastructure Setup" -ForegroundColor Green
Write-Host "==========================================="

# ===========================================
# Step 1: Get AWS Account Info
# ===========================================
Write-Host "`nStep 1: Getting AWS Account Information..." -ForegroundColor Yellow

$AwsAccountId = aws sts get-caller-identity --query Account --output text
$AwsUserArn = aws sts get-caller-identity --query Arn --output text

Write-Host "AWS Account ID: $AwsAccountId"
Write-Host "AWS Region: $AwsRegion"
Write-Host "Current User: $AwsUserArn"

# ===========================================
# Step 2: Create ECR Repositories
# ===========================================
Write-Host "`nStep 2: Creating ECR Repositories..." -ForegroundColor Yellow

$Services = @(
    "rideflow-web-app"
    "rideflow-api-gateway"
    "rideflow-auth-service"
    "rideflow-user-service"
    "rideflow-driver-service"
    "rideflow-ride-service"
    "rideflow-payment-service"
    "rideflow-notification-service"
    "rideflow-matching-service"
    "rideflow-pricing-service"
    "rideflow-negotiation-service"
    "rideflow-pooling-service"
    "rideflow-subscription-service"
    "rideflow-loyalty-service"
    "rideflow-admin-service"
    "rideflow-driver-finance-service"
    "rideflow-ai-service"
    "rideflow-analytics-service"
    "rideflow-maps-service"
    "rideflow-safety-service"
    "rideflow-sustainability-service"
)

foreach ($repo in $Services) {
    $exists = aws ecr describe-repositories --repository-names $repo --region $AwsRegion 2>$null
    if ($exists) {
        Write-Host "Repository $repo already exists" -ForegroundColor Yellow
    } else {
        Write-Host "Creating repository: $repo"
        aws ecr create-repository `
            --repository-name $repo `
            --region $AwsRegion `
            --image-scanning-configuration scanOnPush=true `
            --image-tag-mutability MUTABLE `
            --encryption-configuration encryptionType=AES256 `
            | Out-Null

        # Add lifecycle policy
        $lifecyclePolicy = @{
            rules = @(
                @{
                    rulePriority = 1
                    description = "Keep last 50 images"
                    selection = @{
                        tagStatus = "any"
                        countType = "imageCountMoreThan"
                        countNumber = 50
                    }
                    action = @{
                        type = "expire"
                    }
                }
            )
        } | ConvertTo-Json -Depth 5 -Compress

        aws ecr put-lifecycle-policy `
            --repository-name $repo `
            --region $AwsRegion `
            --lifecycle-policy-text $lifecyclePolicy `
            | Out-Null
    }
}

Write-Host "ECR repositories created successfully" -ForegroundColor Green

# ===========================================
# Step 3: Create S3 Buckets
# ===========================================
Write-Host "`nStep 3: Creating S3 Buckets..." -ForegroundColor Yellow

$TfStateBucket = "$ProjectName-terraform-state-$AwsAccountId"
$AssetsBucket = "$ProjectName-assets-$AwsAccountId"

# Terraform state bucket
$bucketExists = aws s3api head-bucket --bucket $TfStateBucket 2>$null
if ($LASTEXITCODE -eq 0) {
    Write-Host "Bucket $TfStateBucket already exists" -ForegroundColor Yellow
} else {
    Write-Host "Creating Terraform state bucket: $TfStateBucket"

    if ($AwsRegion -eq "us-east-1") {
        aws s3api create-bucket --bucket $TfStateBucket --region $AwsRegion | Out-Null
    } else {
        aws s3api create-bucket --bucket $TfStateBucket --region $AwsRegion `
            --create-bucket-configuration LocationConstraint=$AwsRegion | Out-Null
    }

    # Enable versioning
    aws s3api put-bucket-versioning `
        --bucket $TfStateBucket `
        --versioning-configuration Status=Enabled

    # Enable encryption
    $encryptionConfig = @{
        Rules = @(
            @{
                ApplyServerSideEncryptionByDefault = @{
                    SSEAlgorithm = "AES256"
                }
                BucketKeyEnabled = $true
            }
        )
    } | ConvertTo-Json -Depth 5

    aws s3api put-bucket-encryption `
        --bucket $TfStateBucket `
        --server-side-encryption-configuration $encryptionConfig

    # Block public access
    aws s3api put-public-access-block `
        --bucket $TfStateBucket `
        --public-access-block-configuration "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true"
}

# Assets bucket
$bucketExists = aws s3api head-bucket --bucket $AssetsBucket 2>$null
if ($LASTEXITCODE -eq 0) {
    Write-Host "Bucket $AssetsBucket already exists" -ForegroundColor Yellow
} else {
    Write-Host "Creating assets bucket: $AssetsBucket"

    if ($AwsRegion -eq "us-east-1") {
        aws s3api create-bucket --bucket $AssetsBucket --region $AwsRegion | Out-Null
    } else {
        aws s3api create-bucket --bucket $AssetsBucket --region $AwsRegion `
            --create-bucket-configuration LocationConstraint=$AwsRegion | Out-Null
    }
}

Write-Host "S3 buckets created successfully" -ForegroundColor Green

# ===========================================
# Step 4: Create IAM Role for GitHub Actions OIDC
# ===========================================
Write-Host "`nStep 4: Creating IAM Role for GitHub Actions OIDC..." -ForegroundColor Yellow

$OidcRoleName = "$ProjectName-github-actions-role"
$OidcProviderArn = "arn:aws:iam::${AwsAccountId}:oidc-provider/token.actions.githubusercontent.com"

# Check if OIDC provider exists
$providerExists = aws iam get-open-id-connect-provider --open-id-connect-provider-arn $OidcProviderArn 2>$null
if (-not $providerExists) {
    Write-Host "Creating GitHub OIDC provider"
    aws iam create-open-id-connect-provider `
        --url "https://token.actions.githubusercontent.com" `
        --client-id-list "sts.amazonaws.com" `
        --thumbprint-list "6938fd4d98bab03faadb97b34396831e3780aea1" `
        | Out-Null
}

# Create trust policy
$TrustPolicy = @{
    Version = "2012-10-17"
    Statement = @(
        @{
            Effect = "Allow"
            Principal = @{
                Federated = $OidcProviderArn
            }
            Action = "sts:AssumeRoleWithWebIdentity"
            Condition = @{
                StringEquals = @{
                    "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
                }
                StringLike = @{
                    "token.actions.githubusercontent.com:sub" = "repo:${GitHubOrg}/${GitHubRepo}:*"
                }
            }
        }
    )
} | ConvertTo-Json -Depth 10 -Compress

# Create or update role
$roleExists = aws iam get-role --role-name $OidcRoleName 2>$null
if ($roleExists) {
    Write-Host "Role $OidcRoleName already exists, updating trust policy" -ForegroundColor Yellow
    aws iam update-assume-role-policy `
        --role-name $OidcRoleName `
        --policy-document $TrustPolicy
} else {
    Write-Host "Creating IAM role: $OidcRoleName"
    aws iam create-role `
        --role-name $OidcRoleName `
        --assume-role-policy-document $TrustPolicy `
        --description "Role for GitHub Actions to deploy RideFlow" `
        | Out-Null
}

# Create ECR policy
$EcrPolicyName = "$ProjectName-github-ecr-policy"
$EcrPolicy = @{
    Version = "2012-10-17"
    Statement = @(
        @{
            Effect = "Allow"
            Action = @("ecr:GetAuthorizationToken")
            Resource = "*"
        },
        @{
            Effect = "Allow"
            Action = @(
                "ecr:BatchCheckLayerAvailability"
                "ecr:GetDownloadUrlForLayer"
                "ecr:BatchGetImage"
                "ecr:PutImage"
                "ecr:InitiateLayerUpload"
                "ecr:UploadLayerPart"
                "ecr:CompleteLayerUpload"
                "ecr:DescribeRepositories"
                "ecr:CreateRepository"
                "ecr:TagResource"
            )
            Resource = "arn:aws:ecr:${AwsRegion}:${AwsAccountId}:repository/rideflow-*"
        }
    )
} | ConvertTo-Json -Depth 5 -Compress

$policyExists = aws iam get-policy --policy-arn "arn:aws:iam::${AwsAccountId}:policy/${EcrPolicyName}" 2>$null
if (-not $policyExists) {
    Write-Host "Creating ECR policy: $EcrPolicyName"
    aws iam create-policy `
        --policy-name $EcrPolicyName `
        --policy-document $EcrPolicy `
        | Out-Null
}

# Attach policies
aws iam attach-role-policy `
    --role-name $OidcRoleName `
    --policy-arn "arn:aws:iam::${AwsAccountId}:policy/${EcrPolicyName}" 2>$null

aws iam attach-role-policy `
    --role-name $OidcRoleName `
    --policy-arn "arn:aws:iam::aws:policy/AmazonS3FullAccess" 2>$null

aws iam attach-role-policy `
    --role-name $OidcRoleName `
    --policy-arn "arn:aws:iam::aws:policy/SecretsManagerReadWrite" 2>$null

$RoleArn = (aws iam get-role --role-name $OidcRoleName --query 'Role.Arn' --output text)
Write-Host "IAM Role ARN: $RoleArn" -ForegroundColor Green

# ===========================================
# Step 5: Create DynamoDB table for Terraform locks
# ===========================================
Write-Host "`nStep 5: Creating DynamoDB Table for Terraform Locks..." -ForegroundColor Yellow

$TfLockTable = "$ProjectName-terraform-locks"
$tableExists = aws dynamodb describe-table --table-name $TfLockTable --region $AwsRegion 2>$null
if ($tableExists) {
    Write-Host "DynamoDB table $TfLockTable already exists" -ForegroundColor Yellow
} else {
    Write-Host "Creating DynamoDB table: $TfLockTable"
    aws dynamodb create-table `
        --table-name $TfLockTable `
        --attribute-definitions AttributeName=LockID,AttributeType=S `
        --key-schema AttributeName=LockID,KeyType=HASH `
        --billing-mode PAY_PER_REQUEST `
        --region $AwsRegion `
        | Out-Null
}

# ===========================================
# Step 6: Output Configuration
# ===========================================
Write-Host "`n===========================================" -ForegroundColor Green
Write-Host "Setup Complete!" -ForegroundColor Green
Write-Host "===========================================" -ForegroundColor Green

Write-Host "`nAWS Configuration:" -ForegroundColor Yellow
Write-Host "  Account ID:      $AwsAccountId"
Write-Host "  Region:          $AwsRegion"
Write-Host "  ECR Registry:    ${AwsAccountId}.dkr.ecr.${AwsRegion}.amazonaws.com"

Write-Host "`nS3 Buckets:" -ForegroundColor Yellow
Write-Host "  Terraform State: $TfStateBucket"
Write-Host "  Assets:          $AssetsBucket"

Write-Host "`nIAM Role:" -ForegroundColor Yellow
Write-Host "  Role Name:       $OidcRoleName"
Write-Host "  Role ARN:        $RoleArn"

Write-Host "`nGitHub Actions Secrets to Configure:" -ForegroundColor Yellow
Write-Host "Go to: https://github.com/$GitHubOrg/$GitHubRepo/settings/secrets/actions"
Write-Host ""
Write-Host "Add these secrets:"
Write-Host "  AWS_ACCOUNT_ID:     $AwsAccountId"
Write-Host "  AWS_REGION:         $AwsRegion"
Write-Host "  AWS_ROLE_ARN:       $RoleArn"

Write-Host "`nEnvironment Variables for Local Development:" -ForegroundColor Yellow
Write-Host "`$env:AWS_ACCOUNT_ID = `"$AwsAccountId`""
Write-Host "`$env:AWS_REGION = `"$AwsRegion`""
Write-Host "`$env:AWS_S3_BUCKET = `"$AssetsBucket`""

# Save configuration
$Config = @{
    accountId = $AwsAccountId
    region = $AwsRegion
    ecrRegistry = "${AwsAccountId}.dkr.ecr.${AwsRegion}.amazonaws.com"
    s3Buckets = @{
        terraformState = $TfStateBucket
        assets = $AssetsBucket
    }
    iam = @{
        roleName = $OidcRoleName
        roleArn = $RoleArn
    }
    dynamodb = @{
        lockTable = $TfLockTable
    }
    github = @{
        org = $GitHubOrg
        repo = $GitHubRepo
    }
}

$Config | ConvertTo-Json -Depth 3 | Out-File "aws-config.json" -Encoding UTF8
Write-Host "`nConfiguration saved to: aws-config.json" -ForegroundColor Green
