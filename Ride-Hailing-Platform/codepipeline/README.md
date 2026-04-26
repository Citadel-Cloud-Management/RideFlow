# RideFlow CI/CD Pipeline Documentation

This directory contains the AWS CodePipeline and CodeBuild configurations for the RideFlow microservices platform.

## Overview

The CI/CD pipeline follows this flow:
```
GitHub (Source) -> AWS CodePipeline (Orchestration) -> AWS CodeBuild (Build) -> Amazon ECR (Registry) -> Amazon EKS (Deploy)
```

## Directory Structure

```
codepipeline/
├── README.md                           # This documentation
├── pipeline-config.json                # Main pipeline definition
├── codebuild-projects.json             # CodeBuild project definitions
├── stages/
│   ├── buildspec-build.yml             # Build stage buildspec
│   ├── buildspec-test.yml              # Test stage buildspec
│   ├── buildspec-deploy-staging.yml    # Staging deployment buildspec
│   └── buildspec-deploy-production.yml # Production deployment buildspec
├── environments/
│   ├── dev.json                        # Development environment config
│   ├── staging.json                    # Staging environment config
│   └── prod.json                       # Production environment config
└── scripts/
    ├── setup-pipeline.sh               # Initial pipeline setup script
    ├── deploy-service.sh               # Manual service deployment script
    └── create-service-pipeline.sh      # Create service-specific pipeline
```

## Prerequisites

Before setting up the pipeline, ensure you have:

1. **AWS CLI** configured with appropriate permissions
2. **kubectl** installed for EKS deployments
3. **jq** installed for JSON processing
4. **GitHub repository** with the RideFlow codebase
5. **AWS Account** with the following services enabled:
   - CodePipeline
   - CodeBuild
   - ECR
   - EKS
   - S3
   - IAM

## Initial Setup

### Step 1: Configure AWS Credentials

```bash
aws configure
# Enter your AWS Access Key ID, Secret Access Key, and region
```

### Step 2: Set Environment Variables

```bash
export AWS_REGION=us-east-1
export AWS_ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
export GITHUB_ORG=oks-citadel
export GITHUB_REPO=rideflow
```

### Step 3: Run the Setup Script

```bash
chmod +x codepipeline/scripts/setup-pipeline.sh
./codepipeline/scripts/setup-pipeline.sh
```

This script will:
- Create S3 bucket for pipeline artifacts
- Create IAM roles for CodePipeline and CodeBuild
- Create CodeStar connection for GitHub
- Create ECR repositories for all services
- Create CodeBuild projects

### Step 4: Complete GitHub Connection

1. Go to AWS Console -> CodePipeline -> Settings -> Connections
2. Find the `rideflow-github-connection` connection
3. Click "Update pending connection"
4. Follow the OAuth flow to authorize AWS access to your GitHub repository

### Step 5: Configure Parameter Store Secrets

Create the following secrets in AWS Systems Manager Parameter Store:

```bash
# Docker Hub credentials (for rate limiting)
aws ssm put-parameter \
  --name "/rideflow/dockerhub/username" \
  --value "your-dockerhub-username" \
  --type SecureString

aws ssm put-parameter \
  --name "/rideflow/dockerhub/password" \
  --value "your-dockerhub-token" \
  --type SecureString

# Slack webhook for notifications
aws ssm put-parameter \
  --name "/rideflow/slack/webhook-url" \
  --value "https://hooks.slack.com/services/xxx" \
  --type SecureString
```

### Step 6: Configure EKS Access

Add the CodeBuild deploy role to your EKS cluster's aws-auth ConfigMap:

```bash
eksctl create iamidentitymapping \
  --cluster rideflow-staging \
  --arn arn:aws:iam::${AWS_ACCOUNT_ID}:role/RideFlowCodeBuildDeployRole \
  --group system:masters \
  --username codebuild-deploy

eksctl create iamidentitymapping \
  --cluster rideflow-prod \
  --arn arn:aws:iam::${AWS_ACCOUNT_ID}:role/RideFlowCodeBuildDeployRole \
  --group system:masters \
  --username codebuild-deploy
```

## Using the Pipeline

### Automatic Deployments

The pipeline triggers automatically when:
- Code is pushed to the `main` branch
- A pull request is merged to `main`

### Manual Deployments

To manually deploy a specific service:

```bash
./codepipeline/scripts/deploy-service.sh -s api-gateway -e staging -t abc1234
```

Options:
- `-s, --service`: Service name (required)
- `-e, --environment`: Target environment (dev, staging, production)
- `-t, --tag`: Docker image tag

### Creating Service-Specific Pipelines

To create a dedicated pipeline for a single service:

```bash
./codepipeline/scripts/create-service-pipeline.sh -s api-gateway
```

## Pipeline Stages

### 1. Source Stage
- Pulls code from GitHub using CodeStar connection
- Triggers on push to configured branch

### 2. Build Stage
- Installs dependencies
- Builds Docker image
- Pushes to Amazon ECR
- Uses layer caching for faster builds

### 3. Test Stage
- Runs linting
- Runs unit tests
- Runs integration tests
- Generates coverage reports

### 4. Deploy to Staging
- Updates kubeconfig for staging cluster
- Applies Kubernetes manifests
- Performs health checks
- Sends Slack notification

### 5. Manual Approval
- Requires manual approval before production deployment
- Sends notification to configured SNS topic

### 6. Deploy to Production
- Updates kubeconfig for production cluster
- Applies Kubernetes manifests with production settings
- Extended health checks
- Automatic rollback on failure
- Sends notifications to Slack and PagerDuty

## Services

The following services are configured for CI/CD:

| Service | Description |
|---------|-------------|
| api-gateway | API Gateway service |
| auth-service | Authentication service |
| user-service | User management service |
| driver-service | Driver management service |
| ride-service | Ride management service |
| payment-service | Payment processing service |
| notification-service | Notification service |
| matching-service | Driver-rider matching service |
| pricing-service | Dynamic pricing service |
| negotiation-service | Price negotiation service |
| pooling-service | Ride pooling service |
| subscription-service | Subscription management |
| loyalty-service | Loyalty program service |
| admin-service | Admin dashboard service |
| driver-finance-service | Driver earnings service |
| ai-service | AI/ML service |
| analytics-service | Analytics service |
| maps-service | Maps and routing service |
| safety-service | Safety features service |
| sustainability-service | Carbon tracking service |
| web-app | Frontend web application |

## Environment Configuration

Each environment has specific settings in `environments/*.json`:

### Development
- Single replica
- Debug logging enabled
- No autoscaling
- 7-day log retention

### Staging
- 2 replicas minimum
- Autoscaling enabled (2-4 replicas)
- Integration and E2E tests
- 14-day log retention

### Production
- 3 replicas minimum
- Autoscaling enabled (3-10 replicas)
- Enhanced monitoring
- PagerDuty integration
- 90-day log retention
- Automatic rollback

## Buildspec Files

### Root buildspec.yml
Shared buildspec that can build any service by setting the `SERVICE_NAME` environment variable.

### Service-specific buildspec files
Located in `services/<service-name>/buildspec.yml`, these provide service-specific configurations.

### Stage buildspecs
Located in `codepipeline/stages/`, these are used by CodePipeline for different stages.

## Troubleshooting

### Build Failures

1. Check CodeBuild logs:
   ```bash
   aws logs get-log-events \
     --log-group-name /aws/codebuild/rideflow-build \
     --log-stream-name <build-id>
   ```

2. Common issues:
   - Docker Hub rate limiting: Ensure Docker Hub credentials are configured
   - ECR login failures: Check IAM permissions
   - npm install failures: Clear cache and try again

### Deployment Failures

1. Check deployment logs:
   ```bash
   kubectl logs -l app=<service-name> -n rideflow-staging --tail=100
   ```

2. Check events:
   ```bash
   kubectl get events -n rideflow-staging --sort-by='.lastTimestamp'
   ```

3. Common issues:
   - Image pull errors: Verify ECR permissions
   - Health check failures: Check service health endpoint
   - Resource limits: Adjust CPU/memory limits

### Pipeline Stuck

1. Check for pending approvals in AWS Console
2. Verify CodeStar connection is active
3. Check for resource limits or quotas

## Security Considerations

1. **Secrets Management**: All secrets are stored in AWS Parameter Store or Secrets Manager
2. **IAM Roles**: Follow least-privilege principle
3. **Network Security**: Use VPC endpoints for AWS services
4. **Image Scanning**: ECR scans images for vulnerabilities on push
5. **Audit Logging**: CloudTrail logs all API calls

## Cost Optimization

1. Use reserved capacity for CodeBuild if running frequently
2. Implement lifecycle policies for ECR images
3. Use spot instances for non-production EKS nodes
4. Clean up unused resources regularly

## Support

For issues or questions, contact the DevOps team or open an issue in the repository.
