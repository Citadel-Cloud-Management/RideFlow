#!/bin/bash
# ===========================================
# RideFlow Azure Infrastructure Setup Script
# ===========================================
# This script sets up:
# 1. Azure AD App Registration for GitHub OIDC
# 2. Terraform backend (Resource Group, Storage Account)
# 3. Required role assignments
#
# Prerequisites:
# - Azure CLI installed and logged in (az login)
# - GitHub CLI installed and logged in (gh auth login)
# - Permissions to create App Registrations and assign roles
# ===========================================

set -e

# Configuration
SUBSCRIPTION_ID="${AZURE_SUBSCRIPTION_ID:-ba233460-2dbe-4603-a594-68f93ec9deb3}"
LOCATION="${AZURE_LOCATION:-eastus}"
PROJECT_NAME="rideflow"
GITHUB_ORG="${GITHUB_ORG:-oks-citadel}"
GITHUB_REPO="${GITHUB_REPO:-Ride-Hailing-Platform}"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

echo -e "${GREEN}===========================================
RideFlow Azure Setup
===========================================${NC}"

# ===========================================
# Step 1: Set subscription
# ===========================================
echo -e "\n${YELLOW}Step 1: Setting Azure subscription...${NC}"
az account set --subscription "$SUBSCRIPTION_ID"
TENANT_ID=$(az account show --query tenantId -o tsv)
echo "Subscription: $SUBSCRIPTION_ID"
echo "Tenant: $TENANT_ID"

# ===========================================
# Step 2: Create Terraform Backend
# ===========================================
echo -e "\n${YELLOW}Step 2: Creating Terraform backend resources...${NC}"

# Create resource group for Terraform state
TF_RG_NAME="${PROJECT_NAME}-tfstate"
echo "Creating resource group: $TF_RG_NAME"
az group create \
  --name "$TF_RG_NAME" \
  --location "$LOCATION" \
  --tags Project=RideFlow Purpose=TerraformState \
  --output none

# Create storage account (name must be globally unique)
TF_STORAGE_NAME="${PROJECT_NAME}terraform"
echo "Creating storage account: $TF_STORAGE_NAME"
az storage account create \
  --name "$TF_STORAGE_NAME" \
  --resource-group "$TF_RG_NAME" \
  --location "$LOCATION" \
  --sku Standard_LRS \
  --kind StorageV2 \
  --https-only true \
  --min-tls-version TLS1_2 \
  --allow-blob-public-access false \
  --tags Project=RideFlow Purpose=TerraformState \
  --output none

# Create blob container for state files
echo "Creating blob container: tfstate"
az storage container create \
  --name tfstate \
  --account-name "$TF_STORAGE_NAME" \
  --auth-mode login \
  --output none

echo -e "${GREEN}✓ Terraform backend created${NC}"

# ===========================================
# Step 3: Create Azure AD App Registration
# ===========================================
echo -e "\n${YELLOW}Step 3: Creating Azure AD App Registration for GitHub OIDC...${NC}"

APP_NAME="${PROJECT_NAME}-github-actions"

# Check if app already exists
EXISTING_APP=$(az ad app list --display-name "$APP_NAME" --query "[0].appId" -o tsv 2>/dev/null || echo "")

if [ -n "$EXISTING_APP" ]; then
  echo "App registration already exists: $EXISTING_APP"
  APP_ID="$EXISTING_APP"
else
  echo "Creating app registration: $APP_NAME"
  APP_ID=$(az ad app create \
    --display-name "$APP_NAME" \
    --query appId -o tsv)
  echo "Created app: $APP_ID"
fi

# Create service principal if not exists
SP_ID=$(az ad sp list --filter "appId eq '$APP_ID'" --query "[0].id" -o tsv 2>/dev/null || echo "")
if [ -z "$SP_ID" ]; then
  echo "Creating service principal..."
  SP_ID=$(az ad sp create --id "$APP_ID" --query id -o tsv)
fi
echo "Service Principal ID: $SP_ID"

# ===========================================
# Step 4: Configure Federated Credentials for GitHub OIDC
# ===========================================
echo -e "\n${YELLOW}Step 4: Configuring GitHub OIDC federation...${NC}"

# Function to create federated credential
create_federated_credential() {
  local name=$1
  local subject=$2

  # Check if credential exists
  EXISTING=$(az ad app federated-credential list --id "$APP_ID" --query "[?name=='$name'].name" -o tsv 2>/dev/null || echo "")

  if [ -n "$EXISTING" ]; then
    echo "  Federated credential '$name' already exists"
  else
    echo "  Creating federated credential: $name"
    az ad app federated-credential create \
      --id "$APP_ID" \
      --parameters "{
        \"name\": \"$name\",
        \"issuer\": \"https://token.actions.githubusercontent.com\",
        \"subject\": \"$subject\",
        \"audiences\": [\"api://AzureADTokenExchange\"]
      }" \
      --output none
  fi
}

# Create credentials for main branch
create_federated_credential "github-main" "repo:${GITHUB_ORG}/${GITHUB_REPO}:ref:refs/heads/main"

# Create credentials for develop branch
create_federated_credential "github-develop" "repo:${GITHUB_ORG}/${GITHUB_REPO}:ref:refs/heads/develop"

# Create credentials for pull requests
create_federated_credential "github-pr" "repo:${GITHUB_ORG}/${GITHUB_REPO}:pull_request"

# Create credentials for environments
for env in dev staging production; do
  create_federated_credential "github-env-$env" "repo:${GITHUB_ORG}/${GITHUB_REPO}:environment:$env"
done

echo -e "${GREEN}✓ Federated credentials configured${NC}"

# ===========================================
# Step 5: Assign RBAC Roles
# ===========================================
echo -e "\n${YELLOW}Step 5: Assigning RBAC roles...${NC}"

# Get Object ID of the service principal
SP_OBJECT_ID=$(az ad sp show --id "$APP_ID" --query id -o tsv)

# Assign Contributor role at subscription level
echo "Assigning Contributor role..."
az role assignment create \
  --assignee-object-id "$SP_OBJECT_ID" \
  --assignee-principal-type ServicePrincipal \
  --role "Contributor" \
  --scope "/subscriptions/$SUBSCRIPTION_ID" \
  --output none 2>/dev/null || echo "  Role may already be assigned"

# Assign User Access Administrator for RBAC management
echo "Assigning User Access Administrator role..."
az role assignment create \
  --assignee-object-id "$SP_OBJECT_ID" \
  --assignee-principal-type ServicePrincipal \
  --role "User Access Administrator" \
  --scope "/subscriptions/$SUBSCRIPTION_ID" \
  --output none 2>/dev/null || echo "  Role may already be assigned"

# Assign Storage Blob Data Contributor for Terraform state
echo "Assigning Storage Blob Data Contributor role..."
az role assignment create \
  --assignee-object-id "$SP_OBJECT_ID" \
  --assignee-principal-type ServicePrincipal \
  --role "Storage Blob Data Contributor" \
  --scope "/subscriptions/$SUBSCRIPTION_ID/resourceGroups/$TF_RG_NAME/providers/Microsoft.Storage/storageAccounts/$TF_STORAGE_NAME" \
  --output none 2>/dev/null || echo "  Role may already be assigned"

echo -e "${GREEN}✓ RBAC roles assigned${NC}"

# ===========================================
# Step 6: Output Configuration
# ===========================================
echo -e "\n${GREEN}===========================================
Setup Complete!
===========================================${NC}"

echo -e "\n${YELLOW}GitHub Secrets to Configure:${NC}"
echo "Go to: https://github.com/${GITHUB_ORG}/${GITHUB_REPO}/settings/secrets/actions"
echo ""
echo "Add these secrets:"
echo "  AZURE_CLIENT_ID:       $APP_ID"
echo "  AZURE_TENANT_ID:       $TENANT_ID"
echo "  AZURE_SUBSCRIPTION_ID: $SUBSCRIPTION_ID"

echo -e "\n${YELLOW}Terraform Backend Configuration:${NC}"
echo "  Resource Group:  $TF_RG_NAME"
echo "  Storage Account: $TF_STORAGE_NAME"
echo "  Container:       tfstate"

echo -e "\n${YELLOW}Environment Variables for Local Development:${NC}"
echo "export ARM_CLIENT_ID=\"$APP_ID\""
echo "export ARM_TENANT_ID=\"$TENANT_ID\""
echo "export ARM_SUBSCRIPTION_ID=\"$SUBSCRIPTION_ID\""
echo "export ARM_USE_OIDC=true"

echo -e "\n${YELLOW}Next Steps:${NC}"
echo "1. Add the GitHub secrets listed above"
echo "2. Create GitHub environments (dev, staging, production)"
echo "3. Run 'terraform init' in infrastructure/terraform/"
echo "4. Run 'terraform plan -var-file=environments/dev.tfvars'"

# Save configuration to file
CONFIG_FILE="azure-config.json"
cat > "$CONFIG_FILE" << EOF
{
  "subscriptionId": "$SUBSCRIPTION_ID",
  "tenantId": "$TENANT_ID",
  "clientId": "$APP_ID",
  "servicePrincipalId": "$SP_OBJECT_ID",
  "terraformBackend": {
    "resourceGroupName": "$TF_RG_NAME",
    "storageAccountName": "$TF_STORAGE_NAME",
    "containerName": "tfstate"
  },
  "github": {
    "org": "$GITHUB_ORG",
    "repo": "$GITHUB_REPO"
  }
}
EOF

echo -e "\n${GREEN}Configuration saved to: $CONFIG_FILE${NC}"
