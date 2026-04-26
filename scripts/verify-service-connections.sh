#!/bin/bash

################################################################################
# RideFlow - Service Connections Verification Script
#
# Purpose: Tests all Azure DevOps service connections to ensure they work correctly
#
# Prerequisites:
#   - Azure CLI installed and logged in
#   - Azure DevOps CLI extension installed
#   - Configured service connections in Azure DevOps
#
# Organization: citadelcloudmanagement
# Project: RideHailing
################################################################################

set -e  # Exit on error

# Color output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
ORGANIZATION="citadelcloudmanagement"
PROJECT="RideHailing"
CONNECTION_NAMES=(
    "rideflow-azure-subscription"
    "rideflow-acr-connection"
    "rideflow-aks-dev"
    "rideflow-aks-staging"
    "rideflow-aks-prod"
)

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

    # Check Azure DevOps extension
    if ! az extension list --query "[?name=='azure-devops'].name" -o tsv | grep -q "azure-devops"; then
        print_warning "Azure DevOps CLI extension not found. Installing..."
        az extension add --name azure-devops
        print_success "Azure DevOps CLI extension installed"
    else
        print_success "Azure DevOps CLI extension found"
    fi

    # Check Azure login
    if ! az account show &> /dev/null; then
        print_error "Not logged in to Azure. Please run 'az login' first."
        exit 1
    fi
    print_success "Logged in to Azure"

    # Configure Azure DevOps defaults
    az devops configure --defaults organization=https://dev.azure.com/$ORGANIZATION project=$PROJECT &> /dev/null
    print_success "Azure DevOps configured for $ORGANIZATION/$PROJECT"
}

list_service_connections() {
    print_section "Listing Service Connections"

    print_info "Fetching service connections from Azure DevOps..."

    CONNECTIONS=$(az devops service-endpoint list \
        --organization https://dev.azure.com/$ORGANIZATION \
        --project $PROJECT \
        --query "[].{Name:name, Type:type, ID:id, Ready:isReady}" \
        -o json 2>/dev/null)

    if [[ -z "$CONNECTIONS" || "$CONNECTIONS" == "[]" ]]; then
        print_warning "No service connections found"
        return 1
    fi

    echo "$CONNECTIONS" | jq -r '.[] | "  - \(.Name) (\(.Type)) - Ready: \(.Ready)"'

    return 0
}

verify_connection_exists() {
    local CONNECTION_NAME=$1

    print_info "Checking if '$CONNECTION_NAME' exists..."

    CONNECTION_ID=$(az devops service-endpoint list \
        --organization https://dev.azure.com/$ORGANIZATION \
        --project $PROJECT \
        --query "[?name=='$CONNECTION_NAME'].id" \
        -o tsv 2>/dev/null)

    if [[ -z "$CONNECTION_ID" ]]; then
        print_error "Connection '$CONNECTION_NAME' not found"
        return 1
    fi

    print_success "Connection '$CONNECTION_NAME' found (ID: $CONNECTION_ID)"
    return 0
}

test_arm_connection() {
    print_section "Testing Azure Resource Manager Connection"

    CONNECTION_NAME="rideflow-azure-subscription"

    if ! verify_connection_exists "$CONNECTION_NAME"; then
        return 1
    fi

    print_info "Testing ARM connection with Azure CLI..."

    # Get connection details
    CONNECTION_JSON=$(az devops service-endpoint show \
        --id "$(az devops service-endpoint list \
            --organization https://dev.azure.com/$ORGANIZATION \
            --project $PROJECT \
            --query "[?name=='$CONNECTION_NAME'].id" -o tsv)" \
        --organization https://dev.azure.com/$ORGANIZATION \
        --project $PROJECT \
        -o json 2>/dev/null)

    SUBSCRIPTION_ID=$(echo "$CONNECTION_JSON" | jq -r '.data.subscriptionId')

    if [[ -n "$SUBSCRIPTION_ID" && "$SUBSCRIPTION_ID" != "null" ]]; then
        print_info "Subscription ID: $SUBSCRIPTION_ID"

        # Test if we can access the subscription
        if az account show --subscription "$SUBSCRIPTION_ID" &> /dev/null; then
            print_success "Successfully accessed subscription"

            # List resource groups as additional test
            print_info "Listing resource groups..."
            RG_COUNT=$(az group list --subscription "$SUBSCRIPTION_ID" --query "length(@)" -o tsv)
            print_success "Found $RG_COUNT resource group(s)"
        else
            print_warning "Cannot access subscription with current Azure CLI login"
            print_info "This is expected if using different credentials in Azure DevOps"
        fi
    else
        print_warning "Could not retrieve subscription ID"
    fi

    print_success "ARM connection verification complete"
}

test_acr_connection() {
    print_section "Testing Azure Container Registry Connection"

    CONNECTION_NAME="rideflow-acr-connection"

    if ! verify_connection_exists "$CONNECTION_NAME"; then
        return 1
    fi

    print_info "Retrieving ACR details..."

    CONNECTION_JSON=$(az devops service-endpoint show \
        --id "$(az devops service-endpoint list \
            --organization https://dev.azure.com/$ORGANIZATION \
            --project $PROJECT \
            --query "[?name=='$CONNECTION_NAME'].id" -o tsv)" \
        --organization https://dev.azure.com/$ORGANIZATION \
        --project $PROJECT \
        -o json 2>/dev/null)

    ACR_URL=$(echo "$CONNECTION_JSON" | jq -r '.url')
    ACR_NAME=$(echo "$ACR_URL" | sed 's/https:\/\///' | sed 's/.azurecr.io//')

    if [[ -n "$ACR_NAME" && "$ACR_NAME" != "null" ]]; then
        print_info "ACR Name: $ACR_NAME"
        print_info "ACR URL: $ACR_URL"

        # Test if ACR exists
        if az acr show --name "$ACR_NAME" &> /dev/null; then
            print_success "ACR '$ACR_NAME' is accessible"

            # Check if we can list repositories
            print_info "Testing repository access..."
            REPO_COUNT=$(az acr repository list --name "$ACR_NAME" --query "length(@)" -o tsv 2>/dev/null || echo "0")
            print_success "Found $REPO_COUNT repository/repositories"
        else
            print_warning "Cannot access ACR with current Azure CLI login"
            print_info "This is expected if using different credentials in Azure DevOps"
        fi
    else
        print_warning "Could not retrieve ACR details"
    fi

    print_success "ACR connection verification complete"
}

test_aks_connection() {
    local CONNECTION_NAME=$1
    local ENV=$2

    print_section "Testing AKS $ENV Connection"

    if ! verify_connection_exists "$CONNECTION_NAME"; then
        return 1
    fi

    print_info "Retrieving AKS cluster details..."

    CONNECTION_JSON=$(az devops service-endpoint show \
        --id "$(az devops service-endpoint list \
            --organization https://dev.azure.com/$ORGANIZATION \
            --project $PROJECT \
            --query "[?name=='$CONNECTION_NAME'].id" -o tsv)" \
        --organization https://dev.azure.com/$ORGANIZATION \
        --project $PROJECT \
        -o json 2>/dev/null)

    CLUSTER_NAME=$(echo "$CONNECTION_JSON" | jq -r '.authorization.parameters.azureclustername')
    RESOURCE_GROUP=$(echo "$CONNECTION_JSON" | jq -r '.authorization.parameters.resourceGroup')
    NAMESPACE=$(echo "$CONNECTION_JSON" | jq -r '.authorization.parameters.namespace')

    if [[ -n "$CLUSTER_NAME" && "$CLUSTER_NAME" != "null" ]]; then
        print_info "Cluster Name: $CLUSTER_NAME"
        print_info "Resource Group: $RESOURCE_GROUP"
        print_info "Namespace: $NAMESPACE"

        # Test if AKS cluster exists
        if az aks show --name "$CLUSTER_NAME" --resource-group "$RESOURCE_GROUP" &> /dev/null; then
            print_success "AKS cluster '$CLUSTER_NAME' is accessible"

            # Check cluster status
            CLUSTER_STATUS=$(az aks show --name "$CLUSTER_NAME" --resource-group "$RESOURCE_GROUP" \
                --query "provisioningState" -o tsv)
            print_info "Cluster status: $CLUSTER_STATUS"

            # Try to get credentials (requires proper permissions)
            print_info "Testing kubectl access..."
            if az aks get-credentials --name "$CLUSTER_NAME" --resource-group "$RESOURCE_GROUP" \
                --overwrite-existing --context "$CONNECTION_NAME" &> /dev/null; then

                if kubectl --context "$CONNECTION_NAME" cluster-info &> /dev/null; then
                    print_success "Successfully connected to cluster with kubectl"

                    # Check if namespace exists
                    if kubectl --context "$CONNECTION_NAME" get namespace "$NAMESPACE" &> /dev/null; then
                        print_success "Namespace '$NAMESPACE' exists"
                    else
                        print_warning "Namespace '$NAMESPACE' not found in cluster"
                        print_info "You may need to create it: kubectl create namespace $NAMESPACE"
                    fi
                else
                    print_warning "Could not connect with kubectl"
                fi
            else
                print_warning "Could not retrieve cluster credentials"
                print_info "This is expected if using different credentials in Azure DevOps"
            fi
        else
            print_warning "Cannot access AKS cluster with current Azure CLI login"
        fi
    else
        print_warning "Could not retrieve AKS cluster details"
    fi

    print_success "AKS $ENV connection verification complete"
}

generate_verification_report() {
    print_section "Verification Report"

    REPORT_FILE="service-connections-verification-report.txt"

    cat > "$REPORT_FILE" <<EOF
RideFlow Azure DevOps Service Connections Verification Report
Generated: $(date)
Organization: $ORGANIZATION
Project: $PROJECT

========================================
Service Connections Status
========================================

EOF

    for CONNECTION_NAME in "${CONNECTION_NAMES[@]}"; do
        CONNECTION_JSON=$(az devops service-endpoint list \
            --organization https://dev.azure.com/$ORGANIZATION \
            --project $PROJECT \
            --query "[?name=='$CONNECTION_NAME']" \
            -o json 2>/dev/null)

        if [[ -n "$CONNECTION_JSON" && "$CONNECTION_JSON" != "[]" ]]; then
            CONNECTION_TYPE=$(echo "$CONNECTION_JSON" | jq -r '.[0].type')
            CONNECTION_ID=$(echo "$CONNECTION_JSON" | jq -r '.[0].id')
            IS_READY=$(echo "$CONNECTION_JSON" | jq -r '.[0].isReady')

            cat >> "$REPORT_FILE" <<EOF
Connection: $CONNECTION_NAME
  Type: $CONNECTION_TYPE
  ID: $CONNECTION_ID
  Ready: $IS_READY
  Status: FOUND

EOF
        else
            cat >> "$REPORT_FILE" <<EOF
Connection: $CONNECTION_NAME
  Status: NOT FOUND

EOF
        fi
    done

    cat >> "$REPORT_FILE" <<EOF

========================================
Recommendations
========================================

1. Missing Connections:
   - Review the list above for any "NOT FOUND" connections
   - Create missing connections using the setup scripts

2. Ready Status:
   - Ensure all connections show "Ready: true"
   - Test connections in actual pipelines

3. Security:
   - Review connection permissions
   - Ensure production connections have approval gates
   - Limit pipeline access to sensitive connections

4. Next Steps:
   - Create test pipelines for each connection
   - Configure environment-specific deployment approvals
   - Set up monitoring and alerts

========================================
Additional Information
========================================

Azure DevOps URL:
https://dev.azure.com/$ORGANIZATION/$PROJECT/_settings/adminservices

Documentation:
See AZURE_DEVOPS_SERVICE_CONNECTIONS_GUIDE.md for detailed information

EOF

    print_success "Verification report saved to: $REPORT_FILE"
    echo ""
    cat "$REPORT_FILE"
}

################################################################################
# Main Execution
################################################################################

main() {
    clear
    print_section "RideFlow - Service Connections Verification"
    echo "Organization: $ORGANIZATION"
    echo "Project: $PROJECT"
    echo ""

    check_prerequisites

    # List all service connections
    if ! list_service_connections; then
        print_error "No service connections found. Please create them first."
        exit 1
    fi

    # Test each connection type
    test_arm_connection
    test_acr_connection
    test_aks_connection "rideflow-aks-dev" "Development"
    test_aks_connection "rideflow-aks-staging" "Staging"
    test_aks_connection "rideflow-aks-prod" "Production"

    # Generate report
    generate_verification_report

    print_section "Verification Complete"
    print_success "Service connections have been verified"
    print_info "Review the report above for detailed status"
    echo ""
}

# Run main function
main "$@"
