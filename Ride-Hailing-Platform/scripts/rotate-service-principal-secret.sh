#!/bin/bash

################################################################################
# RideFlow - Service Principal Secret Rotation Script
#
# Purpose: Rotates the client secret for an existing service principal
#          and provides instructions to update Azure DevOps connections
#
# Prerequisites:
#   - Azure CLI installed and logged in (az login)
#   - Sufficient permissions to manage service principals
#   - Service principal name or App ID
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
APP_ID=""
SECRET_DESCRIPTION="Rotated on $(date +%Y-%m-%d)"
SECRET_VALIDITY_YEARS=2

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

    # Check Azure login
    if ! az account show &> /dev/null; then
        print_error "Not logged in to Azure. Please run 'az login' first."
        exit 1
    fi
    print_success "Logged in to Azure"

    TENANT_ID=$(az account show --query tenantId -o tsv)
    print_info "Tenant ID: $TENANT_ID"
}

get_service_principal() {
    print_section "Locating Service Principal"

    # Ask user for SP name or App ID
    echo "Enter service principal name or App ID"
    read -p "Press Enter to use default ($SP_NAME): " input_name

    if [[ -n "$input_name" ]]; then
        SP_NAME="$input_name"
    fi

    print_info "Looking for service principal: $SP_NAME"

    # Try to find by display name first
    APP_ID=$(az ad sp list --display-name "$SP_NAME" --query "[0].appId" -o tsv 2>/dev/null || echo "")

    # If not found, check if input was an App ID
    if [[ -z "$APP_ID" ]]; then
        print_info "Not found by display name, checking if it's an App ID..."
        if az ad sp show --id "$SP_NAME" &> /dev/null; then
            APP_ID="$SP_NAME"
            SP_NAME=$(az ad sp show --id "$APP_ID" --query "displayName" -o tsv)
            print_success "Found service principal by App ID"
        fi
    fi

    if [[ -z "$APP_ID" ]]; then
        print_error "Service principal not found"
        print_info "Listing available service principals (showing first 10):"
        az ad sp list --query "[0:10].{Name:displayName, AppId:appId}" -o table
        exit 1
    fi

    print_success "Found service principal"
    print_info "Display Name: $SP_NAME"
    print_info "App ID: $APP_ID"

    # Show existing secrets (without values)
    print_info "Checking existing secrets..."
    SECRETS_COUNT=$(az ad app credential list --id "$APP_ID" --query "length([?keyId != null])" -o tsv)
    print_info "Current number of client secrets: $SECRETS_COUNT"

    if [[ "$SECRETS_COUNT" -gt 0 ]]; then
        print_info "Existing secrets:"
        az ad app credential list --id "$APP_ID" \
            --query "[].{Description:customKeyIdentifier, Expires:endDateTime}" \
            -o table 2>/dev/null || echo "  (Unable to list secrets)"
    fi
}

confirm_rotation() {
    print_section "Confirmation"

    echo "You are about to rotate the client secret for:"
    echo "  Service Principal: $SP_NAME"
    echo "  App ID: $APP_ID"
    echo ""
    print_warning "After rotation, you must update the following Azure DevOps service connections:"
    echo "  - rideflow-azure-subscription"
    echo "  - rideflow-acr-connection"
    echo "  - rideflow-aks-dev"
    echo "  - rideflow-aks-staging"
    echo "  - rideflow-aks-prod"
    echo ""
    read -p "Do you want to proceed? (y/n): " confirm

    if [[ "$confirm" != "y" ]]; then
        print_error "Aborted by user"
        exit 0
    fi
}

create_new_secret() {
    print_section "Creating New Secret"

    print_info "Creating new client secret..."
    print_info "Secret will be valid for $SECRET_VALIDITY_YEARS year(s)"

    # Calculate expiration date (years from now)
    if [[ "$OSTYPE" == "darwin"* ]]; then
        # macOS
        END_DATE=$(date -u -v+${SECRET_VALIDITY_YEARS}y +"%Y-%m-%dT%H:%M:%SZ")
    else
        # Linux and others
        END_DATE=$(date -u -d "+${SECRET_VALIDITY_YEARS} years" +"%Y-%m-%dT%H:%M:%SZ")
    fi

    # Create new secret
    SECRET_OUTPUT=$(az ad app credential reset \
        --id "$APP_ID" \
        --append \
        --display-name "$SECRET_DESCRIPTION" \
        --end-date "$END_DATE" \
        --query "{appId:appId, password:password, tenant:tenant}" \
        -o json)

    NEW_SECRET=$(echo "$SECRET_OUTPUT" | jq -r '.password')
    TENANT_ID=$(echo "$SECRET_OUTPUT" | jq -r '.tenant')

    print_success "New client secret created successfully"
    print_info "Secret will expire on: $END_DATE"
    print_warning "Save this secret securely - it cannot be retrieved later!"
}

remove_old_secrets() {
    print_section "Managing Old Secrets"

    print_info "Listing all secrets..."
    CREDENTIALS=$(az ad app credential list --id "$APP_ID" -o json)

    # Count secrets
    SECRET_COUNT=$(echo "$CREDENTIALS" | jq 'length')

    if [[ "$SECRET_COUNT" -le 1 ]]; then
        print_info "Only one secret exists (the new one), no old secrets to remove"
        return
    fi

    print_info "Found $SECRET_COUNT secrets"
    echo ""
    echo "It's recommended to remove old secrets after verifying the new one works."
    read -p "Do you want to remove old secrets now? (y/n): " remove_old

    if [[ "$remove_old" != "y" ]]; then
        print_warning "Old secrets not removed. Remember to remove them after verifying the new secret."
        print_info "To remove later, use: az ad app credential delete --id $APP_ID --key-id <key-id>"
        return
    fi

    # List secrets with indices
    echo "$CREDENTIALS" | jq -r 'to_entries[] | "\(.key + 1). \(.value.customKeyIdentifier // "No description") - Expires: \(.value.endDateTime)"'
    echo ""

    print_warning "The most recent secret is the new one you just created."
    read -p "Enter the number(s) of secrets to delete (comma-separated) or 'all' for all except newest: " to_delete

    if [[ "$to_delete" == "all" ]]; then
        # Delete all except the most recent
        print_info "Removing all secrets except the newest..."
        echo "$CREDENTIALS" | jq -r '.[:-1][].keyId' | while read KEY_ID; do
            print_info "Deleting secret: $KEY_ID"
            az ad app credential delete --id "$APP_ID" --key-id "$KEY_ID"
        done
        print_success "Old secrets removed"
    else
        # Delete specific secrets by index
        IFS=',' read -ra INDICES <<< "$to_delete"
        for index in "${INDICES[@]}"; do
            index=$(echo "$index" | xargs)  # Trim whitespace
            KEY_ID=$(echo "$CREDENTIALS" | jq -r ".[$((index - 1))].keyId")
            if [[ -n "$KEY_ID" && "$KEY_ID" != "null" ]]; then
                print_info "Deleting secret at index $index: $KEY_ID"
                az ad app credential delete --id "$APP_ID" --key-id "$KEY_ID"
            else
                print_warning "Invalid index: $index"
            fi
        done
        print_success "Selected secrets removed"
    fi
}

save_credentials() {
    print_section "Saving Credentials"

    CREDS_FILE="service-principal-rotated-credentials.txt"
    SUBSCRIPTION_ID=$(az account show --query id -o tsv)
    SUBSCRIPTION_NAME=$(az account show --query name -o tsv)

    cat > "$CREDS_FILE" <<EOF
RideFlow Azure DevOps Service Principal - Rotated Credentials
Generated: $(date)

IMPORTANT: Store these credentials securely and delete this file after use.

Service Principal Name: $SP_NAME
Application (Client) ID: $APP_ID
Directory (Tenant) ID: $TENANT_ID
New Client Secret: $NEW_SECRET
Subscription ID: $SUBSCRIPTION_ID
Subscription Name: $SUBSCRIPTION_NAME

Secret Expiration: $END_DATE

========================================
Next Steps - Update Azure DevOps Service Connections
========================================

You must update the following service connections with the new secret:

1. Azure Resource Manager Connection: rideflow-azure-subscription
   - Go to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/adminservices
   - Click on "rideflow-azure-subscription"
   - Click "Edit"
   - Update "Service principal key" with the new secret above
   - Click "Verify" to test
   - Click "Save"

2. Docker Registry Connection: rideflow-acr-connection
   - Click on "rideflow-acr-connection"
   - Click "Edit"
   - Update "Password" with the new secret above
   - Click "Verify" to test
   - Click "Save"

3. Kubernetes Connections (repeat for each):
   - rideflow-aks-dev
   - rideflow-aks-staging
   - rideflow-aks-prod

   For each:
   - Click on the connection
   - Click "Edit"
   - Update "Service principal key" with the new secret above
   - Click "Verify" to test
   - Click "Save"

========================================
Verification Steps
========================================

After updating all connections:

1. Test each connection:
   - In Azure DevOps, go to each service connection
   - Click "Verify" button
   - Ensure it shows "Verified successfully"

2. Run a test pipeline:
   - Create or run an existing pipeline
   - Verify it can access Azure resources
   - Check for any authentication errors

3. Monitor for issues:
   - Watch pipeline runs for the next few days
   - Check for authentication failures
   - Review Azure DevOps logs

========================================
Rollback Procedure (If Needed)
========================================

If the new secret doesn't work:

1. The old secret(s) are still valid until their expiration date
2. You can switch back to an old secret in Azure DevOps connections
3. Create a new secret if needed:
   az ad app credential reset --id $APP_ID --append

========================================

After successfully updating all connections, DELETE THIS FILE!

EOF

    print_success "Credentials saved to: $CREDS_FILE"
    print_warning "Remember to delete this file after updating Azure DevOps!"
}

display_credentials() {
    print_section "New Service Principal Credentials"

    echo ""
    echo "=========================================="
    echo "SAVE THESE CREDENTIALS SECURELY"
    echo "=========================================="
    echo ""
    echo "Service Principal Name: $SP_NAME"
    echo "Application (Client) ID: $APP_ID"
    echo "Directory (Tenant) ID: $TENANT_ID"
    echo "New Client Secret: $NEW_SECRET"
    echo ""
    echo "Secret Expires: $END_DATE"
    echo ""
    echo "=========================================="
    echo ""
}

show_update_instructions() {
    print_section "Update Instructions"

    echo "IMPORTANT: Update Azure DevOps service connections immediately!"
    echo ""
    echo "Service connections to update:"
    echo "  1. rideflow-azure-subscription (Azure RM)"
    echo "  2. rideflow-acr-connection (Docker Registry)"
    echo "  3. rideflow-aks-dev (Kubernetes)"
    echo "  4. rideflow-aks-staging (Kubernetes)"
    echo "  5. rideflow-aks-prod (Kubernetes)"
    echo ""
    echo "How to update:"
    echo "  1. Go to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/adminservices"
    echo "  2. Click on each connection"
    echo "  3. Click 'Edit'"
    echo "  4. Update the secret/password field"
    echo "  5. Click 'Verify' to test"
    echo "  6. Click 'Save'"
    echo ""
    echo "Detailed instructions saved to: service-principal-rotated-credentials.txt"
    echo ""
}

test_new_secret() {
    print_section "Testing New Secret"

    print_info "Testing service principal authentication with new secret..."

    # Try to login with new credentials
    if az login --service-principal \
        -u "$APP_ID" \
        -p "$NEW_SECRET" \
        --tenant "$TENANT_ID" \
        --output none 2>/dev/null; then
        print_success "Service principal authentication successful!"

        # Test subscription access
        print_info "Testing subscription access..."
        SUBSCRIPTION_NAME=$(az account show --query name -o tsv 2>/dev/null || echo "")
        if [[ -n "$SUBSCRIPTION_NAME" ]]; then
            print_success "Successfully accessed subscription: $SUBSCRIPTION_NAME"
        fi

        # Switch back to user account
        print_info "Switching back to user account..."
        az login --output none 2>/dev/null || true
    else
        print_error "Service principal authentication failed"
        print_warning "The secret may need time to propagate. Wait a few minutes and try again."
    fi
}

################################################################################
# Main Execution
################################################################################

main() {
    clear
    print_section "RideFlow - Service Principal Secret Rotation"
    echo "Organization: citadelcloudmanagement"
    echo "Project: RideHailing"
    echo ""

    check_prerequisites
    get_service_principal
    confirm_rotation
    create_new_secret
    display_credentials
    save_credentials
    test_new_secret

    # Optional: Remove old secrets
    remove_old_secrets

    show_update_instructions

    print_section "Secret Rotation Complete"
    print_success "New client secret created successfully!"
    print_warning "NEXT STEPS:"
    echo "  1. Update all Azure DevOps service connections (see instructions above)"
    echo "  2. Test each connection in Azure DevOps"
    echo "  3. Run test pipelines to verify"
    echo "  4. Delete the credentials file: service-principal-rotated-credentials.txt"
    echo ""
}

# Run main function
main "$@"
