#!/bin/bash
# ===========================================
# RideFlow AWS Infrastructure Setup Script
# ===========================================
# This script sets up:
# 1. ECR repositories for all services
# 2. S3 buckets for assets and Terraform state
# 3. IAM roles and policies for GitHub Actions OIDC
# 4. Secrets Manager setup
# 5. Initial EKS cluster configuration
#
# Prerequisites:
# - AWS CLI installed and configured (aws configure)
# - Permissions to create IAM roles, ECR, S3, etc.
# - GitHub CLI (optional, for configuring secrets)
# ===========================================

set -e

# Configuration
AWS_REGION="${AWS_REGION:-us-east-1}"
PROJECT_NAME="rideflow"
GITHUB_ORG="${GITHUB_ORG:-your-org}"
GITHUB_REPO="${GITHUB_REPO:-rideflow}"
ENVIRONMENT="${ENVIRONMENT:-dev}"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

log_info() { echo -e "${GREEN}[INFO]${NC} $1"; }
log_warn() { echo -e "${YELLOW}[WARN]${NC} $1"; }
log_error() { echo -e "${RED}[ERROR]${NC} $1"; }
log_step() { echo -e "\n${BLUE}=== $1 ===${NC}"; }

echo -e "${GREEN}===========================================
RideFlow AWS Infrastructure Setup
===========================================${NC}"

# ===========================================
# Step 1: Get AWS Account Info
# ===========================================
log_step "Step 1: Getting AWS Account Information"

AWS_ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
AWS_USER_ARN=$(aws sts get-caller-identity --query Arn --output text)

log_info "AWS Account ID: $AWS_ACCOUNT_ID"
log_info "AWS Region: $AWS_REGION"
log_info "Current User: $AWS_USER_ARN"

# ===========================================
# Step 2: Create ECR Repositories
# ===========================================
log_step "Step 2: Creating ECR Repositories"

SERVICES=(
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

for repo in "${SERVICES[@]}"; do
    if aws ecr describe-repositories --repository-names "$repo" --region "$AWS_REGION" >/dev/null 2>&1; then
        log_warn "Repository $repo already exists"
    else
        log_info "Creating repository: $repo"
        aws ecr create-repository \
            --repository-name "$repo" \
            --region "$AWS_REGION" \
            --image-scanning-configuration scanOnPush=true \
            --image-tag-mutability MUTABLE \
            --encryption-configuration encryptionType=AES256 \
            >/dev/null

        # Add lifecycle policy
        aws ecr put-lifecycle-policy \
            --repository-name "$repo" \
            --region "$AWS_REGION" \
            --lifecycle-policy-text '{
                "rules": [
                    {
                        "rulePriority": 1,
                        "description": "Keep last 50 images",
                        "selection": {
                            "tagStatus": "any",
                            "countType": "imageCountMoreThan",
                            "countNumber": 50
                        },
                        "action": {
                            "type": "expire"
                        }
                    }
                ]
            }' \
            >/dev/null
    fi
done

log_info "ECR repositories created successfully"

# ===========================================
# Step 3: Create S3 Buckets
# ===========================================
log_step "Step 3: Creating S3 Buckets"

# Terraform state bucket
TF_STATE_BUCKET="${PROJECT_NAME}-terraform-state-${AWS_ACCOUNT_ID}"
if aws s3api head-bucket --bucket "$TF_STATE_BUCKET" 2>/dev/null; then
    log_warn "Bucket $TF_STATE_BUCKET already exists"
else
    log_info "Creating Terraform state bucket: $TF_STATE_BUCKET"
    aws s3api create-bucket \
        --bucket "$TF_STATE_BUCKET" \
        --region "$AWS_REGION" \
        $([ "$AWS_REGION" != "us-east-1" ] && echo "--create-bucket-configuration LocationConstraint=$AWS_REGION") \
        >/dev/null

    # Enable versioning
    aws s3api put-bucket-versioning \
        --bucket "$TF_STATE_BUCKET" \
        --versioning-configuration Status=Enabled

    # Enable encryption
    aws s3api put-bucket-encryption \
        --bucket "$TF_STATE_BUCKET" \
        --server-side-encryption-configuration '{
            "Rules": [
                {
                    "ApplyServerSideEncryptionByDefault": {
                        "SSEAlgorithm": "AES256"
                    },
                    "BucketKeyEnabled": true
                }
            ]
        }'

    # Block public access
    aws s3api put-public-access-block \
        --bucket "$TF_STATE_BUCKET" \
        --public-access-block-configuration \
        "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true"
fi

# Assets bucket
ASSETS_BUCKET="${PROJECT_NAME}-assets-${AWS_ACCOUNT_ID}"
if aws s3api head-bucket --bucket "$ASSETS_BUCKET" 2>/dev/null; then
    log_warn "Bucket $ASSETS_BUCKET already exists"
else
    log_info "Creating assets bucket: $ASSETS_BUCKET"
    aws s3api create-bucket \
        --bucket "$ASSETS_BUCKET" \
        --region "$AWS_REGION" \
        $([ "$AWS_REGION" != "us-east-1" ] && echo "--create-bucket-configuration LocationConstraint=$AWS_REGION") \
        >/dev/null

    # Enable encryption
    aws s3api put-bucket-encryption \
        --bucket "$ASSETS_BUCKET" \
        --server-side-encryption-configuration '{
            "Rules": [
                {
                    "ApplyServerSideEncryptionByDefault": {
                        "SSEAlgorithm": "AES256"
                    }
                }
            ]
        }'
fi

log_info "S3 buckets created successfully"

# ===========================================
# Step 4: Create IAM Role for GitHub Actions OIDC
# ===========================================
log_step "Step 4: Creating IAM Role for GitHub Actions OIDC"

OIDC_ROLE_NAME="${PROJECT_NAME}-github-actions-role"

# Check if OIDC provider exists
OIDC_PROVIDER_ARN="arn:aws:iam::${AWS_ACCOUNT_ID}:oidc-provider/token.actions.githubusercontent.com"
if ! aws iam get-open-id-connect-provider --open-id-connect-provider-arn "$OIDC_PROVIDER_ARN" >/dev/null 2>&1; then
    log_info "Creating GitHub OIDC provider"
    aws iam create-open-id-connect-provider \
        --url "https://token.actions.githubusercontent.com" \
        --client-id-list "sts.amazonaws.com" \
        --thumbprint-list "6938fd4d98bab03faadb97b34396831e3780aea1" \
        >/dev/null
fi

# Create trust policy
TRUST_POLICY=$(cat <<EOF
{
    "Version": "2012-10-17",
    "Statement": [
        {
            "Effect": "Allow",
            "Principal": {
                "Federated": "${OIDC_PROVIDER_ARN}"
            },
            "Action": "sts:AssumeRoleWithWebIdentity",
            "Condition": {
                "StringEquals": {
                    "token.actions.githubusercontent.com:aud": "sts.amazonaws.com"
                },
                "StringLike": {
                    "token.actions.githubusercontent.com:sub": "repo:${GITHUB_ORG}/${GITHUB_REPO}:*"
                }
            }
        }
    ]
}
EOF
)

# Create or update role
if aws iam get-role --role-name "$OIDC_ROLE_NAME" >/dev/null 2>&1; then
    log_warn "Role $OIDC_ROLE_NAME already exists, updating trust policy"
    aws iam update-assume-role-policy \
        --role-name "$OIDC_ROLE_NAME" \
        --policy-document "$TRUST_POLICY"
else
    log_info "Creating IAM role: $OIDC_ROLE_NAME"
    aws iam create-role \
        --role-name "$OIDC_ROLE_NAME" \
        --assume-role-policy-document "$TRUST_POLICY" \
        --description "Role for GitHub Actions to deploy RideFlow" \
        >/dev/null
fi

# Create and attach policies
ECR_POLICY=$(cat <<EOF
{
    "Version": "2012-10-17",
    "Statement": [
        {
            "Effect": "Allow",
            "Action": [
                "ecr:GetAuthorizationToken"
            ],
            "Resource": "*"
        },
        {
            "Effect": "Allow",
            "Action": [
                "ecr:BatchCheckLayerAvailability",
                "ecr:GetDownloadUrlForLayer",
                "ecr:BatchGetImage",
                "ecr:PutImage",
                "ecr:InitiateLayerUpload",
                "ecr:UploadLayerPart",
                "ecr:CompleteLayerUpload",
                "ecr:DescribeRepositories",
                "ecr:CreateRepository",
                "ecr:TagResource"
            ],
            "Resource": "arn:aws:ecr:${AWS_REGION}:${AWS_ACCOUNT_ID}:repository/rideflow-*"
        }
    ]
}
EOF
)

EKS_POLICY=$(cat <<EOF
{
    "Version": "2012-10-17",
    "Statement": [
        {
            "Effect": "Allow",
            "Action": [
                "eks:DescribeCluster",
                "eks:ListClusters"
            ],
            "Resource": "*"
        },
        {
            "Effect": "Allow",
            "Action": [
                "eks:*"
            ],
            "Resource": "arn:aws:eks:${AWS_REGION}:${AWS_ACCOUNT_ID}:cluster/${PROJECT_NAME}-*"
        }
    ]
}
EOF
)

# Create policies
for policy_name in "ecr" "eks"; do
    policy_full_name="${PROJECT_NAME}-github-${policy_name}-policy"
    policy_document_var="${policy_name^^}_POLICY"

    if aws iam get-policy --policy-arn "arn:aws:iam::${AWS_ACCOUNT_ID}:policy/${policy_full_name}" >/dev/null 2>&1; then
        log_warn "Policy ${policy_full_name} already exists"
    else
        log_info "Creating policy: ${policy_full_name}"
        aws iam create-policy \
            --policy-name "${policy_full_name}" \
            --policy-document "${!policy_document_var}" \
            >/dev/null
    fi

    # Attach policy to role
    aws iam attach-role-policy \
        --role-name "$OIDC_ROLE_NAME" \
        --policy-arn "arn:aws:iam::${AWS_ACCOUNT_ID}:policy/${policy_full_name}" \
        2>/dev/null || true
done

# Also attach S3 and Secrets Manager access
aws iam attach-role-policy \
    --role-name "$OIDC_ROLE_NAME" \
    --policy-arn "arn:aws:iam::aws:policy/AmazonS3FullAccess" \
    2>/dev/null || true

aws iam attach-role-policy \
    --role-name "$OIDC_ROLE_NAME" \
    --policy-arn "arn:aws:iam::aws:policy/SecretsManagerReadWrite" \
    2>/dev/null || true

ROLE_ARN=$(aws iam get-role --role-name "$OIDC_ROLE_NAME" --query 'Role.Arn' --output text)
log_info "IAM Role ARN: $ROLE_ARN"

# ===========================================
# Step 5: Create DynamoDB table for Terraform locks
# ===========================================
log_step "Step 5: Creating DynamoDB Table for Terraform Locks"

TF_LOCK_TABLE="${PROJECT_NAME}-terraform-locks"
if aws dynamodb describe-table --table-name "$TF_LOCK_TABLE" --region "$AWS_REGION" >/dev/null 2>&1; then
    log_warn "DynamoDB table $TF_LOCK_TABLE already exists"
else
    log_info "Creating DynamoDB table: $TF_LOCK_TABLE"
    aws dynamodb create-table \
        --table-name "$TF_LOCK_TABLE" \
        --attribute-definitions AttributeName=LockID,AttributeType=S \
        --key-schema AttributeName=LockID,KeyType=HASH \
        --billing-mode PAY_PER_REQUEST \
        --region "$AWS_REGION" \
        >/dev/null
fi

# ===========================================
# Step 6: Output Configuration
# ===========================================
log_step "Setup Complete!"

echo -e "\n${GREEN}===========================================
Configuration Summary
===========================================${NC}"

echo -e "\n${YELLOW}AWS Configuration:${NC}"
echo "  Account ID:      $AWS_ACCOUNT_ID"
echo "  Region:          $AWS_REGION"
echo "  ECR Registry:    ${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"

echo -e "\n${YELLOW}S3 Buckets:${NC}"
echo "  Terraform State: $TF_STATE_BUCKET"
echo "  Assets:          $ASSETS_BUCKET"

echo -e "\n${YELLOW}IAM Role:${NC}"
echo "  Role Name:       $OIDC_ROLE_NAME"
echo "  Role ARN:        $ROLE_ARN"

echo -e "\n${YELLOW}Terraform Backend Configuration:${NC}"
cat <<EOF
terraform {
  backend "s3" {
    bucket         = "$TF_STATE_BUCKET"
    key            = "terraform.tfstate"
    region         = "$AWS_REGION"
    dynamodb_table = "$TF_LOCK_TABLE"
    encrypt        = true
  }
}
EOF

echo -e "\n${YELLOW}GitHub Actions Secrets to Configure:${NC}"
echo "Go to: https://github.com/${GITHUB_ORG}/${GITHUB_REPO}/settings/secrets/actions"
echo ""
echo "Add these secrets:"
echo "  AWS_ACCOUNT_ID:     $AWS_ACCOUNT_ID"
echo "  AWS_REGION:         $AWS_REGION"
echo "  AWS_ROLE_ARN:       $ROLE_ARN"

echo -e "\n${YELLOW}Environment Variables for Local Development:${NC}"
echo "export AWS_ACCOUNT_ID=\"$AWS_ACCOUNT_ID\""
echo "export AWS_REGION=\"$AWS_REGION\""
echo "export AWS_S3_BUCKET=\"$ASSETS_BUCKET\""

# Save configuration to file
CONFIG_FILE="aws-config.json"
cat > "$CONFIG_FILE" << EOF
{
    "accountId": "$AWS_ACCOUNT_ID",
    "region": "$AWS_REGION",
    "ecrRegistry": "${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com",
    "s3Buckets": {
        "terraformState": "$TF_STATE_BUCKET",
        "assets": "$ASSETS_BUCKET"
    },
    "iam": {
        "roleName": "$OIDC_ROLE_NAME",
        "roleArn": "$ROLE_ARN"
    },
    "dynamodb": {
        "lockTable": "$TF_LOCK_TABLE"
    },
    "github": {
        "org": "$GITHUB_ORG",
        "repo": "$GITHUB_REPO"
    }
}
EOF

echo -e "\n${GREEN}Configuration saved to: $CONFIG_FILE${NC}"
