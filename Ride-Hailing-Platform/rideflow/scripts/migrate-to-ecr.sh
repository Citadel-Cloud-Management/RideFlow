#!/bin/bash
# ===========================================
# RideFlow Migration Script: Azure ACR to AWS ECR
# ===========================================
# This script helps migrate container images and configurations
# from Azure Container Registry to AWS ECR.
#
# Usage:
#   ./migrate-to-ecr.sh --account 992382449461 --region us-east-1
# ===========================================

set -e

# Default values
AWS_ACCOUNT_ID="${AWS_ACCOUNT_ID:-}"
AWS_REGION="${AWS_REGION:-us-east-1}"
AZURE_REGISTRY="rideflowacr.azurecr.io"
DRY_RUN=false

# Colors
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

log_info() { echo -e "${GREEN}[INFO]${NC} $1"; }
log_warn() { echo -e "${YELLOW}[WARN]${NC} $1"; }
log_error() { echo -e "${RED}[ERROR]${NC} $1"; }
log_step() { echo -e "\n${BLUE}=== $1 ===${NC}"; }

# Parse arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        --account|-a)
            AWS_ACCOUNT_ID="$2"
            shift 2
            ;;
        --region|-r)
            AWS_REGION="$2"
            shift 2
            ;;
        --dry-run)
            DRY_RUN=true
            shift
            ;;
        --help|-h)
            echo "Usage: $0 [OPTIONS]"
            echo ""
            echo "Options:"
            echo "  --account, -a    AWS account ID (required)"
            echo "  --region, -r     AWS region (default: us-east-1)"
            echo "  --dry-run        Show what would be done without making changes"
            echo "  --help, -h       Show this help message"
            exit 0
            ;;
        *)
            echo "Unknown option: $1"
            exit 1
            ;;
    esac
done

# Validate
if [ -z "$AWS_ACCOUNT_ID" ]; then
    log_error "AWS_ACCOUNT_ID is required. Use --account flag or set environment variable."
    exit 1
fi

ECR_REGISTRY="${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"

echo "==========================================="
echo "RideFlow ACR to ECR Migration"
echo "==========================================="
echo "Source Registry: ${AZURE_REGISTRY}"
echo "Target Registry: ${ECR_REGISTRY}"
echo "Dry Run: ${DRY_RUN}"
echo ""

# Services to migrate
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

# ===========================================
# Step 1: Update Kubernetes manifests
# ===========================================
log_step "Step 1: Update Kubernetes Manifests"

KUBERNETES_DIR="infrastructure/kubernetes/base"
if [ -d "$KUBERNETES_DIR" ]; then
    log_info "Updating Kubernetes manifests in $KUBERNETES_DIR"

    # Update kustomization.yaml
    if [ -f "$KUBERNETES_DIR/kustomization.yaml" ]; then
        if [ "$DRY_RUN" = true ]; then
            log_warn "DRY RUN: Would update $KUBERNETES_DIR/kustomization.yaml"
            log_info "  Replace: $AZURE_REGISTRY"
            log_info "  With:    $ECR_REGISTRY/rideflow"
        else
            sed -i.bak "s|${AZURE_REGISTRY}|${ECR_REGISTRY}/rideflow|g" "$KUBERNETES_DIR/kustomization.yaml"
            log_info "Updated kustomization.yaml"
        fi
    fi

    # Update service manifests
    for service in "${SERVICES[@]}"; do
        service_file="$KUBERNETES_DIR/services/${service}.yaml"
        if [ -f "$service_file" ]; then
            if [ "$DRY_RUN" = true ]; then
                log_warn "DRY RUN: Would update $service_file"
            else
                sed -i.bak "s|${AZURE_REGISTRY}/${service}|${ECR_REGISTRY}/rideflow-${service}|g" "$service_file"
                log_info "Updated $service"
            fi
        fi
    done
else
    log_warn "Kubernetes directory not found: $KUBERNETES_DIR"
fi

# ===========================================
# Step 2: Update Docker Compose files
# ===========================================
log_step "Step 2: Update Docker Compose Files"

DOCKER_COMPOSE_DIR="infrastructure/docker-compose"
if [ -d "$DOCKER_COMPOSE_DIR" ]; then
    for compose_file in "$DOCKER_COMPOSE_DIR"/docker-compose*.yml; do
        if [ -f "$compose_file" ]; then
            if [ "$DRY_RUN" = true ]; then
                log_warn "DRY RUN: Would update $compose_file"
            else
                # Add AWS ECR references to compose files
                log_info "Compose file $compose_file can be used with docker-compose.ecr.yml overlay"
            fi
        fi
    done
fi

# ===========================================
# Step 3: Update CI/CD workflows
# ===========================================
log_step "Step 3: Update CI/CD Workflows"

WORKFLOWS_DIR=".github/workflows"
if [ -d "$WORKFLOWS_DIR" ]; then
    log_info "CI/CD workflows found in $WORKFLOWS_DIR"

    # Check for Azure references
    if grep -r "azurecr.io\|azure/login\|AZURE_" "$WORKFLOWS_DIR" >/dev/null 2>&1; then
        log_warn "Azure references found in CI/CD workflows"
        log_info "Use the new cd-aws.yml workflow for AWS deployments"

        if [ "$DRY_RUN" = false ]; then
            # List files with Azure references
            echo "Files with Azure references:"
            grep -l "azurecr.io\|azure/login\|AZURE_" "$WORKFLOWS_DIR"/*.yml 2>/dev/null || true
        fi
    fi
fi

# ===========================================
# Step 4: Update environment files
# ===========================================
log_step "Step 4: Update Environment Files"

ENV_FILES=(".env.example" ".env.production.example" "infrastructure/docker-compose/.env.example")
for env_file in "${ENV_FILES[@]}"; do
    if [ -f "$env_file" ]; then
        if [ "$DRY_RUN" = true ]; then
            log_warn "DRY RUN: Would update $env_file"
        else
            log_info "Environment file $env_file found"
            log_info "Please add AWS configuration manually or use .env.aws.example"
        fi
    fi
done

# ===========================================
# Step 5: Generate migration summary
# ===========================================
log_step "Migration Summary"

cat << EOF

===========================================
AWS ECR Configuration
===========================================
AWS Account ID:    $AWS_ACCOUNT_ID
AWS Region:        $AWS_REGION
ECR Registry:      $ECR_REGISTRY

===========================================
Required GitHub Secrets
===========================================
AWS_ACCOUNT_ID:    $AWS_ACCOUNT_ID
AWS_REGION:        $AWS_REGION
AWS_ROLE_ARN:      arn:aws:iam::${AWS_ACCOUNT_ID}:role/rideflow-github-actions-role

===========================================
ECR Repository Names
===========================================
EOF

for service in "${SERVICES[@]}"; do
    echo "  rideflow-$service"
done

cat << EOF

===========================================
Next Steps
===========================================
1. Run infrastructure/scripts/setup-aws.sh to create ECR repositories
2. Update GitHub secrets with AWS credentials
3. Run the cd-aws.yml workflow for deployments
4. Use docker-compose.ecr.yml overlay for local testing:
   docker compose -f docker-compose.yml -f docker-compose.ecr.yml up

===========================================
Files to Review
===========================================
- infrastructure/docker-compose/docker-compose.ecr.yml (NEW)
- infrastructure/kubernetes-aws/base/kustomization.yaml
- .github/workflows/cd-aws.yml
- .env.aws.example (NEW)
- scripts/docker-build-ecr.sh (NEW)
- scripts/ecr-login.sh (NEW)
- infrastructure/scripts/setup-aws.sh (NEW)
- infrastructure/scripts/setup-aws.ps1 (NEW)
EOF

if [ "$DRY_RUN" = true ]; then
    echo ""
    log_warn "This was a dry run. No files were modified."
    log_info "Run without --dry-run to apply changes."
fi
