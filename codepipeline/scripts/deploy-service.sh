#!/bin/bash

# RideFlow Service Deployment Script
# This script triggers a deployment for a specific service

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

# Default values
AWS_REGION="${AWS_REGION:-us-east-1}"
ENVIRONMENT="${ENVIRONMENT:-staging}"

# Usage function
usage() {
    echo "Usage: $0 -s <service-name> [-e <environment>] [-t <image-tag>]"
    echo ""
    echo "Options:"
    echo "  -s, --service     Service name (required)"
    echo "  -e, --environment Environment: dev, staging, production (default: staging)"
    echo "  -t, --tag         Docker image tag (default: latest)"
    echo "  -h, --help        Show this help message"
    echo ""
    echo "Example:"
    echo "  $0 -s api-gateway -e staging -t abc1234"
    exit 1
}

# Parse arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        -s|--service)
            SERVICE_NAME="$2"
            shift 2
            ;;
        -e|--environment)
            ENVIRONMENT="$2"
            shift 2
            ;;
        -t|--tag)
            IMAGE_TAG="$2"
            shift 2
            ;;
        -h|--help)
            usage
            ;;
        *)
            echo -e "${RED}Unknown option: $1${NC}"
            usage
            ;;
    esac
done

# Validate required arguments
if [ -z "${SERVICE_NAME}" ]; then
    echo -e "${RED}Error: Service name is required.${NC}"
    usage
fi

# Set defaults
IMAGE_TAG="${IMAGE_TAG:-latest}"
AWS_ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)

# Set cluster name based on environment
case ${ENVIRONMENT} in
    production|prod)
        EKS_CLUSTER_NAME="rideflow-prod"
        NAMESPACE="rideflow-prod"
        ;;
    staging)
        EKS_CLUSTER_NAME="rideflow-staging"
        NAMESPACE="rideflow-staging"
        ;;
    *)
        EKS_CLUSTER_NAME="rideflow-dev"
        NAMESPACE="rideflow-dev"
        ;;
esac

echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}RideFlow Service Deployment${NC}"
echo -e "${GREEN}========================================${NC}"
echo ""
echo "Service: ${SERVICE_NAME}"
echo "Environment: ${ENVIRONMENT}"
echo "Image Tag: ${IMAGE_TAG}"
echo "EKS Cluster: ${EKS_CLUSTER_NAME}"
echo "Namespace: ${NAMESPACE}"
echo ""

# Start CodeBuild project
echo -e "${YELLOW}Starting deployment...${NC}"

BUILD_PROJECT="rideflow-deploy-${ENVIRONMENT}"

BUILD_ID=$(aws codebuild start-build \
    --project-name ${BUILD_PROJECT} \
    --environment-variables-override \
        "name=SERVICE_NAME,value=${SERVICE_NAME},type=PLAINTEXT" \
        "name=IMAGE_TAG,value=${IMAGE_TAG},type=PLAINTEXT" \
        "name=ENVIRONMENT,value=${ENVIRONMENT},type=PLAINTEXT" \
        "name=EKS_CLUSTER_NAME,value=${EKS_CLUSTER_NAME},type=PLAINTEXT" \
    --query 'build.id' \
    --output text)

echo -e "${GREEN}Build started: ${BUILD_ID}${NC}"
echo ""

# Wait for build to complete
echo -e "${YELLOW}Waiting for deployment to complete...${NC}"

while true; do
    BUILD_STATUS=$(aws codebuild batch-get-builds \
        --ids ${BUILD_ID} \
        --query 'builds[0].buildStatus' \
        --output text)

    case ${BUILD_STATUS} in
        SUCCEEDED)
            echo -e "${GREEN}Deployment succeeded!${NC}"
            break
            ;;
        FAILED)
            echo -e "${RED}Deployment failed!${NC}"
            echo "Check the build logs for details:"
            echo "https://console.aws.amazon.com/codesuite/codebuild/projects/${BUILD_PROJECT}/build/${BUILD_ID}/log"
            exit 1
            ;;
        STOPPED)
            echo -e "${RED}Deployment was stopped.${NC}"
            exit 1
            ;;
        *)
            echo "Build status: ${BUILD_STATUS}"
            sleep 10
            ;;
    esac
done

# Get deployment info
echo ""
echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}Deployment Complete${NC}"
echo -e "${GREEN}========================================${NC}"

# Get pod status
echo ""
echo "Pod Status:"
aws eks update-kubeconfig --name ${EKS_CLUSTER_NAME} --region ${AWS_REGION} 2>/dev/null
kubectl get pods -n ${NAMESPACE} -l app=${SERVICE_NAME} 2>/dev/null || true

echo ""
echo "Service Status:"
kubectl get svc -n ${NAMESPACE} -l app=${SERVICE_NAME} 2>/dev/null || true
