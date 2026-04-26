#!/bin/bash

# RideFlow CodePipeline Setup Script
# This script creates the necessary AWS resources for the CI/CD pipeline

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Configuration
AWS_REGION="${AWS_REGION:-us-east-1}"
AWS_ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
GITHUB_ORG="${GITHUB_ORG:-your-org}"
GITHUB_REPO="${GITHUB_REPO:-rideflow}"
CODESTAR_CONNECTION_NAME="rideflow-github-connection"

echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}RideFlow CI/CD Pipeline Setup${NC}"
echo -e "${GREEN}========================================${NC}"
echo ""
echo "AWS Account ID: ${AWS_ACCOUNT_ID}"
echo "AWS Region: ${AWS_REGION}"
echo "GitHub Org: ${GITHUB_ORG}"
echo "GitHub Repo: ${GITHUB_REPO}"
echo ""

# Function to check if AWS CLI is installed
check_prerequisites() {
    echo -e "${YELLOW}Checking prerequisites...${NC}"

    if ! command -v aws &> /dev/null; then
        echo -e "${RED}AWS CLI is not installed. Please install it first.${NC}"
        exit 1
    fi

    if ! command -v jq &> /dev/null; then
        echo -e "${RED}jq is not installed. Please install it first.${NC}"
        exit 1
    fi

    # Check AWS credentials
    if ! aws sts get-caller-identity &> /dev/null; then
        echo -e "${RED}AWS credentials are not configured. Please configure them first.${NC}"
        exit 1
    fi

    echo -e "${GREEN}All prerequisites met.${NC}"
}

# Create S3 bucket for artifacts
create_artifact_bucket() {
    BUCKET_NAME="rideflow-codepipeline-artifacts-${AWS_REGION}"
    echo -e "${YELLOW}Creating S3 bucket for artifacts: ${BUCKET_NAME}${NC}"

    if aws s3 ls "s3://${BUCKET_NAME}" 2>&1 | grep -q 'NoSuchBucket'; then
        aws s3 mb "s3://${BUCKET_NAME}" --region ${AWS_REGION}
        aws s3api put-bucket-versioning \
            --bucket ${BUCKET_NAME} \
            --versioning-configuration Status=Enabled

        aws s3api put-bucket-encryption \
            --bucket ${BUCKET_NAME} \
            --server-side-encryption-configuration '{
                "Rules": [
                    {
                        "ApplyServerSideEncryptionByDefault": {
                            "SSEAlgorithm": "aws:kms"
                        }
                    }
                ]
            }'
        echo -e "${GREEN}Bucket created successfully.${NC}"
    else
        echo -e "${YELLOW}Bucket already exists.${NC}"
    fi
}

# Create IAM roles
create_iam_roles() {
    echo -e "${YELLOW}Creating IAM roles...${NC}"

    # CodePipeline Role
    CODEPIPELINE_ROLE_NAME="RideFlowCodePipelineRole"
    if ! aws iam get-role --role-name ${CODEPIPELINE_ROLE_NAME} 2>/dev/null; then
        aws iam create-role \
            --role-name ${CODEPIPELINE_ROLE_NAME} \
            --assume-role-policy-document '{
                "Version": "2012-10-17",
                "Statement": [
                    {
                        "Effect": "Allow",
                        "Principal": {
                            "Service": "codepipeline.amazonaws.com"
                        },
                        "Action": "sts:AssumeRole"
                    }
                ]
            }'

        aws iam attach-role-policy \
            --role-name ${CODEPIPELINE_ROLE_NAME} \
            --policy-arn arn:aws:iam::aws:policy/AWSCodePipeline_FullAccess

        echo -e "${GREEN}CodePipeline role created.${NC}"
    else
        echo -e "${YELLOW}CodePipeline role already exists.${NC}"
    fi

    # CodeBuild Role
    CODEBUILD_ROLE_NAME="RideFlowCodeBuildRole"
    if ! aws iam get-role --role-name ${CODEBUILD_ROLE_NAME} 2>/dev/null; then
        aws iam create-role \
            --role-name ${CODEBUILD_ROLE_NAME} \
            --assume-role-policy-document '{
                "Version": "2012-10-17",
                "Statement": [
                    {
                        "Effect": "Allow",
                        "Principal": {
                            "Service": "codebuild.amazonaws.com"
                        },
                        "Action": "sts:AssumeRole"
                    }
                ]
            }'

        # Attach necessary policies
        aws iam attach-role-policy \
            --role-name ${CODEBUILD_ROLE_NAME} \
            --policy-arn arn:aws:iam::aws:policy/AmazonEC2ContainerRegistryFullAccess

        aws iam attach-role-policy \
            --role-name ${CODEBUILD_ROLE_NAME} \
            --policy-arn arn:aws:iam::aws:policy/CloudWatchLogsFullAccess

        aws iam attach-role-policy \
            --role-name ${CODEBUILD_ROLE_NAME} \
            --policy-arn arn:aws:iam::aws:policy/AmazonS3FullAccess

        echo -e "${GREEN}CodeBuild role created.${NC}"
    else
        echo -e "${YELLOW}CodeBuild role already exists.${NC}"
    fi

    # CodeBuild Deploy Role (with EKS access)
    CODEBUILD_DEPLOY_ROLE_NAME="RideFlowCodeBuildDeployRole"
    if ! aws iam get-role --role-name ${CODEBUILD_DEPLOY_ROLE_NAME} 2>/dev/null; then
        aws iam create-role \
            --role-name ${CODEBUILD_DEPLOY_ROLE_NAME} \
            --assume-role-policy-document '{
                "Version": "2012-10-17",
                "Statement": [
                    {
                        "Effect": "Allow",
                        "Principal": {
                            "Service": "codebuild.amazonaws.com"
                        },
                        "Action": "sts:AssumeRole"
                    }
                ]
            }'

        aws iam attach-role-policy \
            --role-name ${CODEBUILD_DEPLOY_ROLE_NAME} \
            --policy-arn arn:aws:iam::aws:policy/AmazonEKSClusterPolicy

        aws iam attach-role-policy \
            --role-name ${CODEBUILD_DEPLOY_ROLE_NAME} \
            --policy-arn arn:aws:iam::aws:policy/CloudWatchLogsFullAccess

        aws iam attach-role-policy \
            --role-name ${CODEBUILD_DEPLOY_ROLE_NAME} \
            --policy-arn arn:aws:iam::aws:policy/AmazonS3ReadOnlyAccess

        echo -e "${GREEN}CodeBuild Deploy role created.${NC}"
    else
        echo -e "${YELLOW}CodeBuild Deploy role already exists.${NC}"
    fi
}

# Create CodeStar connection for GitHub
create_codestar_connection() {
    echo -e "${YELLOW}Creating CodeStar connection for GitHub...${NC}"

    CONNECTION_ARN=$(aws codestar-connections list-connections \
        --provider-type GitHub \
        --query "Connections[?ConnectionName=='${CODESTAR_CONNECTION_NAME}'].ConnectionArn" \
        --output text)

    if [ -z "${CONNECTION_ARN}" ]; then
        CONNECTION_ARN=$(aws codestar-connections create-connection \
            --provider-type GitHub \
            --connection-name ${CODESTAR_CONNECTION_NAME} \
            --query 'ConnectionArn' \
            --output text)

        echo -e "${YELLOW}Connection created but needs to be completed in AWS Console.${NC}"
        echo -e "${YELLOW}Please go to: https://console.aws.amazon.com/codesuite/settings/connections${NC}"
        echo -e "Connection ARN: ${CONNECTION_ARN}"
    else
        echo -e "${GREEN}CodeStar connection already exists: ${CONNECTION_ARN}${NC}"
    fi

    export CODESTAR_CONNECTION_ARN=${CONNECTION_ARN}
}

# Create ECR repositories
create_ecr_repositories() {
    echo -e "${YELLOW}Creating ECR repositories...${NC}"

    SERVICES=(
        "api-gateway"
        "auth-service"
        "user-service"
        "driver-service"
        "ride-service"
        "payment-service"
        "notification-service"
        "matching-service"
        "pricing-service"
        "negotiation-service"
        "pooling-service"
        "subscription-service"
        "loyalty-service"
        "admin-service"
        "driver-finance-service"
        "ai-service"
        "analytics-service"
        "maps-service"
        "safety-service"
        "sustainability-service"
        "web-app"
    )

    for service in "${SERVICES[@]}"; do
        REPO_NAME="rideflow/${service}"
        if ! aws ecr describe-repositories --repository-names ${REPO_NAME} 2>/dev/null; then
            aws ecr create-repository \
                --repository-name ${REPO_NAME} \
                --image-scanning-configuration scanOnPush=true \
                --encryption-configuration encryptionType=AES256 \
                --region ${AWS_REGION}
            echo -e "${GREEN}Created ECR repository: ${REPO_NAME}${NC}"
        else
            echo -e "${YELLOW}ECR repository already exists: ${REPO_NAME}${NC}"
        fi
    done
}

# Create CodeBuild projects
create_codebuild_projects() {
    echo -e "${YELLOW}Creating CodeBuild projects...${NC}"

    # Read the projects configuration
    PROJECTS_CONFIG=$(cat codepipeline/codebuild-projects.json)

    # Replace placeholders
    PROJECTS_CONFIG=$(echo "${PROJECTS_CONFIG}" | \
        sed "s/\${AWS_ACCOUNT_ID}/${AWS_ACCOUNT_ID}/g" | \
        sed "s/\${AWS_REGION}/${AWS_REGION}/g")

    # Create each project
    echo "${PROJECTS_CONFIG}" | jq -c '.projects[]' | while read -r project; do
        PROJECT_NAME=$(echo "${project}" | jq -r '.name')

        if ! aws codebuild batch-get-projects --names ${PROJECT_NAME} --query 'projects[0].name' --output text 2>/dev/null | grep -q ${PROJECT_NAME}; then
            aws codebuild create-project --cli-input-json "${project}"
            echo -e "${GREEN}Created CodeBuild project: ${PROJECT_NAME}${NC}"
        else
            echo -e "${YELLOW}CodeBuild project already exists: ${PROJECT_NAME}${NC}"
        fi
    done
}

# Create the pipeline
create_pipeline() {
    echo -e "${YELLOW}Creating CodePipeline...${NC}"

    PIPELINE_CONFIG=$(cat codepipeline/pipeline-config.json)

    # Replace placeholders
    PIPELINE_CONFIG=$(echo "${PIPELINE_CONFIG}" | \
        sed "s/\${AWS_ACCOUNT_ID}/${AWS_ACCOUNT_ID}/g" | \
        sed "s/\${AWS_REGION}/${AWS_REGION}/g" | \
        sed "s/\${GITHUB_ORG}/${GITHUB_ORG}/g" | \
        sed "s/\${GITHUB_REPO}/${GITHUB_REPO}/g" | \
        sed "s/\${CODESTAR_CONNECTION_ID}/${CODESTAR_CONNECTION_ID}/g")

    PIPELINE_NAME=$(echo "${PIPELINE_CONFIG}" | jq -r '.pipeline.name')

    if ! aws codepipeline get-pipeline --name ${PIPELINE_NAME} 2>/dev/null; then
        aws codepipeline create-pipeline --cli-input-json "${PIPELINE_CONFIG}"
        echo -e "${GREEN}Created pipeline: ${PIPELINE_NAME}${NC}"
    else
        echo -e "${YELLOW}Pipeline already exists: ${PIPELINE_NAME}${NC}"
    fi
}

# Create SNS topic for approvals
create_sns_topic() {
    echo -e "${YELLOW}Creating SNS topic for deployment approvals...${NC}"

    TOPIC_NAME="rideflow-deployment-approval"
    TOPIC_ARN=$(aws sns create-topic --name ${TOPIC_NAME} --query 'TopicArn' --output text)
    echo -e "${GREEN}SNS topic created: ${TOPIC_ARN}${NC}"
}

# Main execution
main() {
    check_prerequisites
    create_artifact_bucket
    create_iam_roles
    create_codestar_connection
    create_ecr_repositories
    create_codebuild_projects
    create_sns_topic
    # create_pipeline  # Uncomment after CodeStar connection is completed

    echo ""
    echo -e "${GREEN}========================================${NC}"
    echo -e "${GREEN}Setup Complete!${NC}"
    echo -e "${GREEN}========================================${NC}"
    echo ""
    echo "Next steps:"
    echo "1. Complete the CodeStar connection in AWS Console"
    echo "2. Run this script again to create the pipeline"
    echo "3. Configure Parameter Store secrets"
    echo "4. Update EKS cluster auth ConfigMap for CodeBuild role"
}

main "$@"
