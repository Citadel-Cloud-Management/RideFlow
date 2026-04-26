#!/bin/bash

################################################################################
# RideFlow - Azure Service Principal Creation Script
#
# Purpose: Creates a service principal with appropriate roles for:
#   - Azure Resource Manager (ARM) deployments
#   - Azure Container Registry (ACR) access
#   - Azure Kubernetes Service (AKS) access
#
# Prerequisites:
#   - Azure CLI installed and logged in (az login)
#   - Sufficient permissions (Owner or User Access Administrator)
#   - jq installed for JSON processing
#
# Organization: citadelcloudmanagement
# Project: RideHailing
################################################################################

set -e  # Exit on error
set -u  # Exit on undefined variable

# Color output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
SP_NAME="rideflow-devops-sp"
SUBSCRIPTION_ID=""
ACR_NAME=""
AKS_DEV_NAME=""
AKS_DEV_RG=""
AKS_STAGING_NAME=""
AKS_STAGING_RG=""
AKS_PROD_NAME=""
AKS_PROD_RG=""
RESOURCE_GROUP=""

################################################################################
# Functions
################################################################################

print_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

print_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

print_section() {
    echo ""
    echo -e "${GREEN}========================================${NC}"
    echo -e "${GREEN}$1${NC}"
    echo -e "${GREEN}========================================${NC}"
    echo ""
}

check_prerequisites() {
    print_section "Checking Prerequisites"

    # Check Azure CLI
    if ! command -v az &> /dev/null; then
        print_error "Azure CLI not found. Please install it first."
        exit 1
    fi
    print_success "Azure CLI found: $(az version --query '\"azure-cli\"' -o tsv)"

    # Check jq
    if ! command -v jq &> /dev/null; then
        print_warning "jq not found. Installing jq is recommended for better output formatting."
    else
        print_success "jq found"
    fi

    # Check Azure login
    if ! az account show &> /dev/null; then
        print_error "Not logged in to Azure. Please run 'az login' first."
        exit 1
    fi
    print_success "Logged in to Azure"

    # Get current subscription
    CURRENT_SUB=$(az account show --query name -o tsv)
    SUBSCRIPTION_ID=$(az account show --query id -o tsv)
    print_info "Current subscription: $CURRENT_SUB"
    print_info "Subscription ID: $SUBSCRIPTION_ID"
}

get_configuration() {
    print_section "Configuration Setup"

    echo "Please provide the following information:"
    echo ""

    # Subscription confirmation
    read -p "Use current subscription? (y/n): " use_current
    if [[ "$use_current" != "y" ]]; then
        echo "Available subscriptions:"
        az account list --query "[].{Name:name, ID:id, State:state}" -o table
        read -p "Enter subscription ID: " SUBSCRIPTION_ID
        az account set --subscription "$SUBSCRIPTION_ID"
        print_success "Switched to subscription: $(az account show --query name -o tsv)"
    fi

    # Azure Container Registry
    echo ""
    print_info "Azure Container Registry Configuration"
    read -p "Enter ACR name (e.g., rideflowacr): " ACR_NAME

    # AKS Development Cluster
    echo ""
    print_info "AKS Development Cluster Configuration"
    read -p "Enter AKS Dev cluster name: " AKS_DEV_NAME
    read -p "Enter AKS Dev resource group: " AKS_DEV_RG

    # AKS Staging Cluster
    echo ""
    print_info "AKS Staging Cluster Configuration"
    read -p "Enter AKS Staging cluster name: " AKS_STAGING_NAME
    read -p "Enter AKS Staging resource group: " AKS_STAGING_RG

    # AKS Production Cluster
    echo ""
    print_info "AKS Production Cluster Configuration"
    read -p "Enter AKS Production cluster name: " AKS_PROD_NAME
    read -p "Enter AKS Production resource group: " AKS_PROD_RG

    # Resource Group for general access (optional)
    echo ""
    print_info "General Resource Group (optional)"
    print_info "If you want to grant Contributor access to a specific resource group"
    read -p "Enter resource group name (or press Enter to skip): " RESOURCE_GROUP

    # Confirmation
    echo ""
    print_section "Configuration Summary"
    echo "Service Principal Name: $SP_NAME"
    echo "Subscription ID: $SUBSCRIPTION_ID"
    echo "ACR Name: $ACR_NAME"
    echo "AKS Dev: $AKS_DEV_NAME (RG: $AKS_DEV_RG)"
    echo "AKS Staging: $AKS_STAGING_NAME (RG: $AKS_STAGING_RG)"
    echo "AKS Production: $AKS_PROD_NAME (RG: $AKS_PROD_RG)"
    if [[ -n "$RESOURCE_GROUP" ]]; then
        echo "Resource Group: $RESOURCE_GROUP"
    fi
    echo ""
    read -p "Proceed with this configuration? (y/n): " confirm
    if [[ "$confirm" != "y" ]]; then
        print_error "Aborted by user"
        exit 1
    fi
}

create_service_principal() {
    print_section "Creating Service Principal"

    # Check if service principal already exists
    EXISTING_SP=$(az ad sp list --display-name "$SP_NAME" --query "[0].appId" -o tsv 2>/dev/null || echo "")

    if [[ -n "$EXISTING_SP" ]]; then
        print_warning "Service principal '$SP_NAME' already exists with App ID: $EXISTING_SP"
        read -p "Do you want to: (1) Use existing (2) Delete and recreate (3) Abort: " choice

        case $choice in
            1)
                print_info "Using existing service principal"
                APP_ID="$EXISTING_SP"
                TENANT_ID=$(az account show --query tenantId -o tsv)
                print_warning "You'll need to create a new client secret manually or reset it."
                return
                ;;
            2)
                print_info "Deleting existing service principal..."
                OBJECT_ID=$(az ad sp list --display-name "$SP_NAME" --query "[0].id" -o tsv)
                az ad sp delete --id "$OBJECT_ID"
                print_success "Deleted existing service principal"
                ;;
            3)
                print_error "Aborted by user"
                exit 1
                ;;
            *)
                print_error "Invalid choice"
                exit 1
                ;;
        esac
    fi

    print_info "Creating service principal: $SP_NAME"

    # Create service principal with a client secret
    SP_OUTPUT=$(az ad sp create-for-rbac \
        --name "$SP_NAME" \
        --role Contributor \
        --scopes "/subscriptions/$SUBSCRIPTION_ID" \
        --query "{appId:appId, password:password, tenant:tenant}" \
        -o json)

    APP_ID=$(echo "$SP_OUTPUT" | jq -r '.appId')
    CLIENT_SECRET=$(echo "$SP_OUTPUT" | jq -r '.password')
    TENANT_ID=$(echo "$SP_OUTPUT" | jq -r '.tenant')

    print_success "Service principal created successfully"
    print_info "App ID: $APP_ID"
    print_info "Tenant ID: $TENANT_ID"
    print_warning "Client Secret: [HIDDEN - will be shown at the end]"

    # Wait for service principal to propagate
    print_info "Waiting for service principal to propagate (30 seconds)..."
    sleep 30
}

assign_acr_role() {
    print_section "Configuring Azure Container Registry Access"

    if [[ -z "$ACR_NAME" ]]; then
        print_warning "ACR name not provided, skipping ACR role assignment"
        return
    fi

    print_info "Getting ACR resource ID..."
    ACR_ID=$(az acr show --name "$ACR_NAME" --query id -o tsv 2>/dev/null || echo "")

    if [[ -z "$ACR_ID" ]]; then
        print_error "ACR '$ACR_NAME' not found. Please verify the name and try again."
        print_warning "Skipping ACR role assignment"
        return
    fi

    print_info "Assigning AcrPush role to service principal..."
    az role assignment create \
        --assignee "$APP_ID" \
        --role AcrPush \
        --scope "$ACR_ID" \
        --output none 2>/dev/null || print_warning "Role may already be assigned"

    print_success "ACR access configured"
    print_info "Service principal can now push and pull images from: $ACR_NAME"
}

assign_aks_role() {
    local CLUSTER_NAME=$1
    local RESOURCE_GROUP=$2
    local ENV=$3

    print_info "Configuring AKS $ENV cluster access..."

    AKS_ID=$(az aks show --name "$CLUSTER_NAME" --resource-group "$RESOURCE_GROUP" --query id -o tsv 2>/dev/null || echo "")

    if [[ -z "$AKS_ID" ]]; then
        print_error "AKS cluster '$CLUSTER_NAME' not found in resource group '$RESOURCE_GROUP'"
        print_warning "Skipping AKS $ENV role assignment"
        return
    fi

    print_info "Assigning Azure Kubernetes Service Cluster User Role..."
    az role assignment create \
        --assignee "$APP_ID" \
        --role "Azure Kubernetes Service Cluster User Role" \
        --scope "$AKS_ID" \
        --output none 2>/dev/null || print_warning "Role may already be assigned"

    # Also assign Reader role on the resource group
    RG_ID=$(az group show --name "$RESOURCE_GROUP" --query id -o tsv)
    az role assignment create \
        --assignee "$APP_ID" \
        --role "Reader" \
        --scope "$RG_ID" \
        --output none 2>/dev/null || print_warning "Reader role may already be assigned"

    print_success "AKS $ENV cluster access configured"
}

assign_aks_roles() {
    print_section "Configuring Azure Kubernetes Service Access"

    # Dev cluster
    if [[ -n "$AKS_DEV_NAME" && -n "$AKS_DEV_RG" ]]; then
        assign_aks_role "$AKS_DEV_NAME" "$AKS_DEV_RG" "Development"
    fi

    # Staging cluster
    if [[ -n "$AKS_STAGING_NAME" && -n "$AKS_STAGING_RG" ]]; then
        assign_aks_role "$AKS_STAGING_NAME" "$AKS_STAGING_RG" "Staging"
    fi

    # Production cluster
    if [[ -n "$AKS_PROD_NAME" && -n "$AKS_PROD_RG" ]]; then
        assign_aks_role "$AKS_PROD_NAME" "$AKS_PROD_RG" "Production"
    fi
}

assign_resource_group_role() {
    print_section "Configuring Resource Group Access"

    if [[ -z "$RESOURCE_GROUP" ]]; then
        print_info "No specific resource group provided, using subscription-level access"
        return
    fi

    print_info "Verifying resource group exists..."
    if ! az group show --name "$RESOURCE_GROUP" &> /dev/null; then
        print_error "Resource group '$RESOURCE_GROUP' not found"
        print_warning "Skipping resource group role assignment"
        return
    fi

    RG_ID=$(az group show --name "$RESOURCE_GROUP" --query id -o tsv)

    print_info "Assigning Contributor role on resource group..."
    az role assignment create \
        --assignee "$APP_ID" \
        --role "Contributor" \
        --scope "$RG_ID" \
        --output none 2>/dev/null || print_warning "Role may already be assigned"

    print_success "Resource group access configured"
}

display_credentials() {
    print_section "Service Principal Credentials"

    echo ""
    echo "=========================================="
    echo "SAVE THESE CREDENTIALS SECURELY"
    echo "You will need them to configure Azure DevOps"
    echo "=========================================="
    echo ""
    echo "Service Principal Name: $SP_NAME"
    echo "Application (Client) ID: $APP_ID"
    echo "Directory (Tenant) ID: $TENANT_ID"
    echo "Client Secret: $CLIENT_SECRET"
    echo "Subscription ID: $SUBSCRIPTION_ID"
    echo ""
    echo "=========================================="
    echo ""

    # Save to file
    CREDS_FILE="service-principal-credentials.txt"
    cat > "$CREDS_FILE" <<EOF
RideFlow Azure DevOps Service Principal Credentials
Generated: $(date)

IMPORTANT: Store these credentials securely and delete this file after use.

Service Principal Name: $SP_NAME
Application (Client) ID: $APP_ID
Directory (Tenant) ID: $TENANT_ID
Client Secret: $CLIENT_SECRET
Subscription ID: $SUBSCRIPTION_ID
Subscription Name: $(az account show --query name -o tsv)

Azure Container Registry: $ACR_NAME
AKS Dev Cluster: $AKS_DEV_NAME
AKS Staging Cluster: $AKS_STAGING_NAME
AKS Production Cluster: $AKS_PROD_NAME

Role Assignments:
- Subscription: Contributor
- ACR ($ACR_NAME): AcrPush
- AKS Clusters: Azure Kubernetes Service Cluster User Role

Next Steps:
1. Use these credentials to create service connections in Azure DevOps
2. Navigate to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/adminservices
3. Create the following connections:
   - Azure Resource Manager: rideflow-azure-subscription
   - Docker Registry (ACR): rideflow-acr-connection
   - Kubernetes (Dev): rideflow-aks-dev
   - Kubernetes (Staging): rideflow-aks-staging
   - Kubernetes (Production): rideflow-aks-prod

Documentation: See AZURE_DEVOPS_SERVICE_CONNECTIONS_GUIDE.md
EOF

    print_success "Credentials saved to: $CREDS_FILE"
    print_warning "Remember to delete this file after configuring Azure DevOps!"
}

verify_setup() {
    print_section "Verifying Setup"

    print_info "Testing service principal authentication..."
    if az login --service-principal \
        -u "$APP_ID" \
        -p "$CLIENT_SECRET" \
        --tenant "$TENANT_ID" \
        --output none 2>/dev/null; then
        print_success "Service principal authentication successful"

        # Switch back to original account
        az login --output none 2>/dev/null
    else
        print_error "Service principal authentication failed"
        print_warning "The credentials may need time to propagate. Wait a few minutes and try again."
    fi

    print_info "Listing role assignments..."
    az role assignment list \
        --assignee "$APP_ID" \
        --query "[].{Role:roleDefinitionName, Scope:scope}" \
        -o table
}

print_next_steps() {
    print_section "Next Steps"

    echo "1. Configure Azure DevOps Service Connections:"
    echo "   - Open: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/adminservices"
    echo ""
    echo "2. Create the following service connections using the credentials above:"
    echo "   a. Azure Resource Manager"
    echo "      Name: rideflow-azure-subscription"
    echo ""
    echo "   b. Docker Registry (Azure Container Registry)"
    echo "      Name: rideflow-acr-connection"
    echo ""
    echo "   c. Kubernetes (Development)"
    echo "      Name: rideflow-aks-dev"
    echo ""
    echo "   d. Kubernetes (Staging)"
    echo "      Name: rideflow-aks-staging"
    echo ""
    echo "   e. Kubernetes (Production)"
    echo "      Name: rideflow-aks-prod"
    echo ""
    echo "3. Alternatively, use the automated PowerShell script:"
    echo "   ./create-service-connections.ps1"
    echo ""
    echo "4. Refer to the documentation:"
    echo "   AZURE_DEVOPS_SERVICE_CONNECTIONS_GUIDE.md"
    echo ""
    echo "5. IMPORTANT: Securely store the credentials and delete:"
    echo "   $CREDS_FILE"
    echo ""
}

################################################################################
# Main Execution
################################################################################

main() {
    clear
    print_section "RideFlow - Azure Service Principal Setup"
    echo "This script will create a service principal for Azure DevOps"
    echo "Organization: citadelcloudmanagement"
    echo "Project: RideHailing"
    echo ""

    check_prerequisites
    get_configuration
    create_service_principal

    if [[ -n "$CLIENT_SECRET" ]]; then
        assign_acr_role
        assign_aks_roles
        assign_resource_group_role
        display_credentials
        verify_setup
    fi

    print_next_steps

    print_success "Service principal setup complete!"
}

# Run main function
main "$@"
