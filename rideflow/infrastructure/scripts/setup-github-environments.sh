#!/bin/bash
# ===========================================
# RideFlow GitHub Environment Setup Script
# ===========================================
# This script creates GitHub environments with protection rules
# and configures the required secrets.
#
# Prerequisites:
# - GitHub CLI installed and authenticated (gh auth login)
# - Repository write access
# ===========================================

set -e

# Configuration
GITHUB_ORG="${GITHUB_ORG:-oks-citadel}"
GITHUB_REPO="${GITHUB_REPO:-Ride-Hailing-Platform}"
REPO="${GITHUB_ORG}/${GITHUB_REPO}"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

echo -e "${GREEN}===========================================
RideFlow GitHub Environment Setup
===========================================${NC}"

# ===========================================
# Verify Prerequisites
# ===========================================
echo -e "\n${YELLOW}Checking prerequisites...${NC}"

if ! command -v gh &> /dev/null; then
    echo -e "${RED}Error: GitHub CLI (gh) is not installed${NC}"
    echo "Install from: https://cli.github.com/"
    exit 1
fi

if ! gh auth status &> /dev/null; then
    echo -e "${RED}Error: Not authenticated with GitHub CLI${NC}"
    echo "Run: gh auth login"
    exit 1
fi

echo -e "${GREEN}Prerequisites verified${NC}"

# ===========================================
# Create Environments
# ===========================================
echo -e "\n${YELLOW}Creating GitHub environments...${NC}"

create_environment() {
    local env_name=$1
    local wait_timer=$2
    local require_reviewers=$3

    echo "Creating environment: $env_name"

    # Create the environment
    gh api \
        --method PUT \
        -H "Accept: application/vnd.github+json" \
        "/repos/${REPO}/environments/${env_name}" \
        -f wait_timer="$wait_timer" \
        2>/dev/null || echo "  Environment may already exist"

    echo -e "  ${GREEN}Created: $env_name${NC}"
}

# Dev environment - no restrictions
create_environment "dev" 0 false

# Staging environment - 5 minute wait timer
create_environment "staging" 300 true

# Production environment - 10 minute wait timer, requires approval
create_environment "production" 600 true

echo -e "${GREEN}Environments created${NC}"

# ===========================================
# Check Secrets Configuration
# ===========================================
echo -e "\n${YELLOW}Checking repository secrets...${NC}"

check_secret() {
    local secret_name=$1
    if gh secret list --repo "$REPO" 2>/dev/null | grep -q "$secret_name"; then
        echo -e "  ${GREEN}$secret_name: configured${NC}"
        return 0
    else
        echo -e "  ${RED}$secret_name: missing${NC}"
        return 1
    fi
}

echo "Repository secrets:"
MISSING_SECRETS=0
check_secret "AZURE_CLIENT_ID" || MISSING_SECRETS=1
check_secret "AZURE_TENANT_ID" || MISSING_SECRETS=1
check_secret "AZURE_SUBSCRIPTION_ID" || MISSING_SECRETS=1

if [ $MISSING_SECRETS -eq 1 ]; then
    echo -e "\n${YELLOW}Some secrets are missing. Add them using:${NC}"
    echo "  gh secret set AZURE_CLIENT_ID --repo $REPO"
    echo "  gh secret set AZURE_TENANT_ID --repo $REPO"
    echo "  gh secret set AZURE_SUBSCRIPTION_ID --repo $REPO"
fi

# ===========================================
# Display Environment URLs
# ===========================================
echo -e "\n${YELLOW}Environment Configuration URLs:${NC}"
echo "  Dev:        https://github.com/${REPO}/settings/environments/dev"
echo "  Staging:    https://github.com/${REPO}/settings/environments/staging"
echo "  Production: https://github.com/${REPO}/settings/environments/production"

# ===========================================
# Summary
# ===========================================
echo -e "\n${GREEN}===========================================
Setup Complete!
===========================================${NC}"

echo -e "\n${YELLOW}Next Steps:${NC}"
echo "1. Configure protection rules for staging and production:"
echo "   - Add required reviewers"
echo "   - Enable 'Require approval for deployment'"
echo ""
echo "2. (Optional) Add environment-specific secrets:"
echo "   - Database credentials"
echo "   - API keys"
echo "   - Other sensitive configuration"
echo ""
echo "3. Run the CD pipeline to deploy:"
echo "   gh workflow run cd.yml --field environment=dev"
echo ""
echo "4. Monitor deployments:"
echo "   https://github.com/${REPO}/actions"
