#!/bin/bash
# ===========================================
# RideFlow ECR Login Script
# ===========================================
# Authenticates Docker with AWS ECR
#
# Usage:
#   ./ecr-login.sh                          # Use default region from env/config
#   ./ecr-login.sh --region us-west-2       # Specify region
#   ./ecr-login.sh --profile production     # Use specific AWS profile
# ===========================================

set -e

# Default values
AWS_REGION="${AWS_REGION:-us-east-1}"
AWS_PROFILE="${AWS_PROFILE:-}"
AWS_ACCOUNT_ID="${AWS_ACCOUNT_ID:-}"

# Colors
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m'

# Parse arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        --region|-r)
            AWS_REGION="$2"
            shift 2
            ;;
        --profile|-p)
            AWS_PROFILE="$2"
            shift 2
            ;;
        --account|-a)
            AWS_ACCOUNT_ID="$2"
            shift 2
            ;;
        --help|-h)
            echo "Usage: $0 [OPTIONS]"
            echo ""
            echo "Options:"
            echo "  --region, -r    AWS region (default: us-east-1)"
            echo "  --profile, -p   AWS profile to use"
            echo "  --account, -a   AWS account ID"
            echo "  --help, -h      Show this help message"
            exit 0
            ;;
        *)
            echo -e "${RED}Unknown option: $1${NC}"
            exit 1
            ;;
    esac
done

echo "==========================================="
echo "RideFlow ECR Login"
echo "==========================================="

# Build AWS CLI command with profile if specified
AWS_CMD="aws"
if [ -n "$AWS_PROFILE" ]; then
    AWS_CMD="aws --profile $AWS_PROFILE"
    echo -e "${YELLOW}Using AWS Profile: ${AWS_PROFILE}${NC}"
fi

# Get AWS Account ID if not provided
if [ -z "$AWS_ACCOUNT_ID" ]; then
    echo -e "${YELLOW}Fetching AWS Account ID...${NC}"
    AWS_ACCOUNT_ID=$($AWS_CMD sts get-caller-identity --query Account --output text 2>/dev/null)

    if [ -z "$AWS_ACCOUNT_ID" ]; then
        echo -e "${RED}Error: Could not determine AWS Account ID.${NC}"
        echo "Please ensure you are logged in to AWS CLI or provide --account flag."
        exit 1
    fi
fi

# Construct ECR registry URL
ECR_REGISTRY="${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"

echo "AWS Account ID: ${AWS_ACCOUNT_ID}"
echo "AWS Region: ${AWS_REGION}"
echo "ECR Registry: ${ECR_REGISTRY}"
echo ""

# Login to ECR
echo -e "${YELLOW}Logging in to ECR...${NC}"

if $AWS_CMD ecr get-login-password --region "${AWS_REGION}" | docker login --username AWS --password-stdin "${ECR_REGISTRY}"; then
    echo ""
    echo -e "${GREEN}Successfully logged in to ECR!${NC}"
    echo ""
    echo "You can now push/pull images:"
    echo "  docker pull ${ECR_REGISTRY}/rideflow-api-gateway:latest"
    echo "  docker push ${ECR_REGISTRY}/rideflow-api-gateway:latest"
    echo ""
    echo "ECR login is valid for 12 hours."

    # Export for use in other scripts
    export AWS_ACCOUNT_ID
    export AWS_REGION
    export ECR_REGISTRY
else
    echo ""
    echo -e "${RED}Failed to login to ECR.${NC}"
    echo ""
    echo "Please check:"
    echo "  1. AWS CLI is installed and configured"
    echo "  2. You have appropriate IAM permissions for ECR"
    echo "  3. The region is correct"
    exit 1
fi
