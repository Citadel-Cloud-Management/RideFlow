#!/bin/bash

# RideFlow - Create Service-Specific Pipeline
# This script creates a CodePipeline for a specific service

set -e

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

# Default values
AWS_REGION="${AWS_REGION:-us-east-1}"
AWS_ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)

usage() {
    echo "Usage: $0 -s <service-name> [-b <branch>]"
    echo ""
    echo "Options:"
    echo "  -s, --service   Service name (required)"
    echo "  -b, --branch    Git branch to track (default: main)"
    echo "  -h, --help      Show this help message"
    exit 1
}

while [[ $# -gt 0 ]]; do
    case $1 in
        -s|--service)
            SERVICE_NAME="$2"
            shift 2
            ;;
        -b|--branch)
            BRANCH="$2"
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

if [ -z "${SERVICE_NAME}" ]; then
    echo -e "${RED}Error: Service name is required.${NC}"
    usage
fi

BRANCH="${BRANCH:-main}"
PIPELINE_NAME="rideflow-${SERVICE_NAME}-pipeline"

echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}Creating Pipeline for ${SERVICE_NAME}${NC}"
echo -e "${GREEN}========================================${NC}"

# Create the pipeline configuration
cat > /tmp/pipeline-${SERVICE_NAME}.json << EOF
{
  "pipeline": {
    "name": "${PIPELINE_NAME}",
    "roleArn": "arn:aws:iam::${AWS_ACCOUNT_ID}:role/RideFlowCodePipelineRole",
    "artifactStore": {
      "type": "S3",
      "location": "rideflow-codepipeline-artifacts-${AWS_REGION}"
    },
    "stages": [
      {
        "name": "Source",
        "actions": [
          {
            "name": "GitHub_Source",
            "actionTypeId": {
              "category": "Source",
              "owner": "AWS",
              "provider": "CodeStarSourceConnection",
              "version": "1"
            },
            "runOrder": 1,
            "configuration": {
              "ConnectionArn": "arn:aws:codestar-connections:${AWS_REGION}:${AWS_ACCOUNT_ID}:connection/\${CODESTAR_CONNECTION_ID}",
              "FullRepositoryId": "\${GITHUB_ORG}/rideflow",
              "BranchName": "${BRANCH}",
              "OutputArtifactFormat": "CODE_ZIP",
              "DetectChanges": "true"
            },
            "outputArtifacts": [{"name": "SourceOutput"}]
          }
        ]
      },
      {
        "name": "Build",
        "actions": [
          {
            "name": "Build_${SERVICE_NAME}",
            "actionTypeId": {
              "category": "Build",
              "owner": "AWS",
              "provider": "CodeBuild",
              "version": "1"
            },
            "runOrder": 1,
            "configuration": {
              "ProjectName": "rideflow-build",
              "EnvironmentVariables": "[{\"name\":\"SERVICE_NAME\",\"value\":\"${SERVICE_NAME}\",\"type\":\"PLAINTEXT\"}]"
            },
            "inputArtifacts": [{"name": "SourceOutput"}],
            "outputArtifacts": [{"name": "BuildOutput"}]
          }
        ]
      },
      {
        "name": "Test",
        "actions": [
          {
            "name": "Test_${SERVICE_NAME}",
            "actionTypeId": {
              "category": "Build",
              "owner": "AWS",
              "provider": "CodeBuild",
              "version": "1"
            },
            "runOrder": 1,
            "configuration": {
              "ProjectName": "rideflow-test",
              "EnvironmentVariables": "[{\"name\":\"SERVICE_NAME\",\"value\":\"${SERVICE_NAME}\",\"type\":\"PLAINTEXT\"}]"
            },
            "inputArtifacts": [{"name": "SourceOutput"}],
            "outputArtifacts": [{"name": "TestOutput"}]
          }
        ]
      },
      {
        "name": "Deploy_Staging",
        "actions": [
          {
            "name": "Deploy_Staging_${SERVICE_NAME}",
            "actionTypeId": {
              "category": "Build",
              "owner": "AWS",
              "provider": "CodeBuild",
              "version": "1"
            },
            "runOrder": 1,
            "configuration": {
              "ProjectName": "rideflow-deploy-staging",
              "EnvironmentVariables": "[{\"name\":\"SERVICE_NAME\",\"value\":\"${SERVICE_NAME}\",\"type\":\"PLAINTEXT\"}]"
            },
            "inputArtifacts": [{"name": "SourceOutput"}, {"name": "BuildOutput"}],
            "outputArtifacts": [{"name": "StagingOutput"}]
          }
        ]
      },
      {
        "name": "Approval",
        "actions": [
          {
            "name": "Production_Approval",
            "actionTypeId": {
              "category": "Approval",
              "owner": "AWS",
              "provider": "Manual",
              "version": "1"
            },
            "runOrder": 1,
            "configuration": {
              "CustomData": "Approve deployment of ${SERVICE_NAME} to production?"
            }
          }
        ]
      },
      {
        "name": "Deploy_Production",
        "actions": [
          {
            "name": "Deploy_Production_${SERVICE_NAME}",
            "actionTypeId": {
              "category": "Build",
              "owner": "AWS",
              "provider": "CodeBuild",
              "version": "1"
            },
            "runOrder": 1,
            "configuration": {
              "ProjectName": "rideflow-deploy-production",
              "EnvironmentVariables": "[{\"name\":\"SERVICE_NAME\",\"value\":\"${SERVICE_NAME}\",\"type\":\"PLAINTEXT\"}]"
            },
            "inputArtifacts": [{"name": "SourceOutput"}, {"name": "BuildOutput"}],
            "outputArtifacts": [{"name": "ProductionOutput"}]
          }
        ]
      }
    ],
    "version": 1
  }
}
EOF

# Create the pipeline
if ! aws codepipeline get-pipeline --name ${PIPELINE_NAME} 2>/dev/null; then
    aws codepipeline create-pipeline --cli-input-json file:///tmp/pipeline-${SERVICE_NAME}.json
    echo -e "${GREEN}Pipeline created: ${PIPELINE_NAME}${NC}"
else
    aws codepipeline update-pipeline --cli-input-json file:///tmp/pipeline-${SERVICE_NAME}.json
    echo -e "${YELLOW}Pipeline updated: ${PIPELINE_NAME}${NC}"
fi

rm /tmp/pipeline-${SERVICE_NAME}.json

echo ""
echo -e "${GREEN}Pipeline URL:${NC}"
echo "https://console.aws.amazon.com/codesuite/codepipeline/pipelines/${PIPELINE_NAME}/view"
