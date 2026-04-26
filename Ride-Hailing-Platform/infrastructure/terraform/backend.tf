# =============================================================================
# RideFlow Terraform Remote State Backend Configuration
# =============================================================================
#
# This file configures remote state storage in Azure Blob Storage.
# The backend block in main.tf uses partial configuration, allowing
# environment-specific values to be passed during terraform init.
#
# =============================================================================
# USAGE
# =============================================================================
#
# Initialize with environment-specific state:
#
#   Development:
#     terraform init \
#       -backend-config="environments/backend.tfvars" \
#       -backend-config="key=dev/terraform.tfstate"
#
#   Staging:
#     terraform init \
#       -backend-config="environments/backend.tfvars" \
#       -backend-config="key=staging/terraform.tfstate"
#
#   Production:
#     terraform init \
#       -backend-config="environments/backend.tfvars" \
#       -backend-config="key=prod/terraform.tfstate"
#
# =============================================================================
# BACKEND CONFIGURATION VARIABLES
# =============================================================================
#
# The following variables are set via backend.tfvars or command line:
#
# | Variable             | Description                    | Default               |
# |---------------------|--------------------------------|-----------------------|
# | resource_group_name  | Resource group for state       | rideflow-tfstate      |
# | storage_account_name | Storage account name           | rideflowterraform     |
# | container_name       | Blob container name            | tfstate               |
# | key                  | State file path                | rideflow.tfstate      |
# | use_azuread_auth     | Use Azure AD authentication    | true (recommended)    |
#
# =============================================================================
# ENVIRONMENT-SPECIFIC STATE ISOLATION
# =============================================================================
#
# Each environment uses a separate state file within the same container:
#
#   tfstate/
#   ├── dev/terraform.tfstate       # Development environment state
#   ├── staging/terraform.tfstate   # Staging environment state
#   ├── prod/terraform.tfstate      # Production environment state
#   └── bootstrap.tfstate           # Bootstrap resources state
#
# This isolation ensures:
# - Changes in one environment don't affect others
# - Parallel development across environments
# - Clear audit trail per environment
# - Easy state recovery per environment
#
# =============================================================================
# SECURITY CONSIDERATIONS
# =============================================================================
#
# 1. STATE FILE CONTAINS SENSITIVE DATA
#    - Passwords, keys, and connection strings are stored in state
#    - Never commit state files to version control
#    - Use Azure Storage encryption (enabled by default)
#
# 2. ACCESS CONTROL
#    - Use Azure RBAC for storage account access
#    - Service principals need "Storage Blob Data Contributor" role
#    - Enable Azure AD authentication (use_azuread_auth = true)
#
# 3. STATE LOCKING
#    - Azure Blob leases automatically prevent concurrent modifications
#    - Never use -lock=false in production
#
# 4. BACKUP AND RECOVERY
#    - Blob versioning enabled for point-in-time recovery
#    - Soft delete protects against accidental deletion
#    - Consider geo-redundant storage (GRS) for disaster recovery
#
# =============================================================================
# CI/CD INTEGRATION
# =============================================================================
#
# GitHub Actions Example:
#
#   - name: Setup Terraform
#     uses: hashicorp/setup-terraform@v3
#
#   - name: Azure Login (OIDC)
#     uses: azure/login@v2
#     with:
#       client-id: ${{ secrets.AZURE_CLIENT_ID }}
#       tenant-id: ${{ secrets.AZURE_TENANT_ID }}
#       subscription-id: ${{ secrets.AZURE_SUBSCRIPTION_ID }}
#
#   - name: Terraform Init
#     run: |
#       terraform init \
#         -backend-config="resource_group_name=rideflow-tfstate" \
#         -backend-config="storage_account_name=rideflowterraform" \
#         -backend-config="container_name=tfstate" \
#         -backend-config="key=${{ env.ENVIRONMENT }}/terraform.tfstate" \
#         -backend-config="use_azuread_auth=true"
#
# =============================================================================
# TROUBLESHOOTING
# =============================================================================
#
# 1. "Error acquiring state lock"
#    - Check if another process is running
#    - Use: terraform force-unlock LOCK_ID (with caution)
#
# 2. "Access denied to storage account"
#    - Verify Azure CLI authentication: az account show
#    - Check RBAC permissions on storage account
#    - Ensure use_azuread_auth matches your auth method
#
# 3. "Backend configuration changed"
#    - Re-initialize: terraform init -reconfigure
#    - For state migration: terraform init -migrate-state
#
# =============================================================================

# The actual backend configuration is in main.tf
# This file serves as documentation and configuration reference

# Example of how to override backend configuration via locals
# (useful for multi-tenant scenarios)

locals {
  # Backend configuration reference
  backend_config = {
    resource_group_name  = "rideflow-tfstate"
    storage_account_name = "rideflowterraform"
    container_name       = "tfstate"

    # Environment-specific state keys
    state_keys = {
      dev     = "dev/terraform.tfstate"
      staging = "staging/terraform.tfstate"
      prod    = "prod/terraform.tfstate"
    }

    # Security settings
    use_azuread_auth = true

    # Storage features (configured during bootstrap)
    features = {
      versioning_enabled     = true
      soft_delete_enabled    = true
      soft_delete_days       = 30
      https_only             = true
      min_tls_version        = "TLS1_2"
      public_access          = "None"
      allow_blob_public_access = false
    }
  }
}

# Output backend configuration for reference
output "backend_config" {
  description = "Backend configuration reference (for documentation)"
  value = {
    resource_group_name  = local.backend_config.resource_group_name
    storage_account_name = local.backend_config.storage_account_name
    container_name       = local.backend_config.container_name
    state_keys           = local.backend_config.state_keys
  }
}
