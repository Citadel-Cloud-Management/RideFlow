# Database Encryption at Rest Configuration

## Overview

This document describes the implementation of customer-managed key (CMK) encryption at rest for the PostgreSQL Flexible Server in RideFlow's infrastructure.

## What Was Implemented

### 1. Key Vault Key for Encryption
- **Location**: `modules/security/main.tf`
- **Resource**: `azurerm_key_vault_key.postgres_encryption`
- **Key Type**: RSA 2048-bit
- **Purpose**: Customer-managed encryption key for PostgreSQL data at rest

### 2. Managed Identity for PostgreSQL
- **Location**: `modules/database/main.tf`
- **Resource**: `azurerm_user_assigned_identity.postgres`
- **Purpose**: Allows PostgreSQL server to authenticate with Key Vault

### 3. RBAC Role Assignment
- **Location**: `modules/database/main.tf`
- **Resource**: `azurerm_role_assignment.postgres_kv_crypto`
- **Role**: `Key Vault Crypto Service Encryption User`
- **Purpose**: Grants PostgreSQL identity permission to use the encryption key

### 4. PostgreSQL Server Configuration
- **Location**: `modules/database/main.tf`
- **Changes Made**:
  - Added `identity` block with UserAssigned identity
  - Added `customer_managed_key` block with Key Vault key reference
  - Added `depends_on` to ensure encryption key is ready before server creation

## Security Benefits

1. **Enhanced Data Protection**: Data is encrypted at rest using customer-managed keys
2. **Key Control**: Full control over encryption keys (rotation, revocation, audit)
3. **Compliance**: Meets regulatory requirements for data sovereignty and encryption
4. **Defense in Depth**: Adds an additional layer of security beyond Azure-managed encryption

## Environment Considerations

### Development Environment
- Uses the same encryption mechanism as production
- Key rotation policies can be less strict
- Simplified for development workflows

### Production Environment
- Full encryption with customer-managed keys
- Purge protection enabled on Key Vault (see `purge_protection_enabled` in security module)
- 90-day soft delete retention on Key Vault
- Recommended: Implement key rotation policies

## Prerequisites

Before applying these changes, ensure:

1. **Azure Subscription Permissions**:
   - Key Vault Administrator (for creating and managing keys)
   - Contributor on resource group
   - User Access Administrator (for role assignments)

2. **Key Vault Requirements**:
   - Key Vault must have `enable_rbac_authorization = true`
   - Network access configured to allow Azure services
   - Soft delete and purge protection enabled for production

3. **PostgreSQL Requirements**:
   - Storage tier must support customer-managed keys (General Purpose and higher)
   - For dev environment (B_Standard_B2s), encryption is supported
   - For prod environment (GP_Standard_D4s_v3), full encryption support

## Files Modified

### Core Infrastructure
1. **`infrastructure/terraform/main.tf`**
   - Added `postgres_encryption_key_id` parameter to database module

### Security Module
2. **`infrastructure/terraform/modules/security/main.tf`**
   - Added `azurerm_key_vault_key.postgres_encryption` resource

3. **`infrastructure/terraform/modules/security/outputs.tf`**
   - Added `postgres_encryption_key_id` output
   - Added `postgres_encryption_key_vault_key_id` output

### Database Module
4. **`infrastructure/terraform/modules/database/main.tf`**
   - Added `azurerm_user_assigned_identity.postgres` resource
   - Added `azurerm_role_assignment.postgres_kv_crypto` resource
   - Updated `azurerm_postgresql_flexible_server.main` with:
     - Identity configuration
     - Customer-managed key configuration
     - Dependencies

5. **`infrastructure/terraform/modules/database/variables.tf`**
   - Added `postgres_encryption_key_id` variable

## Deployment Commands

### Initial Deployment

```bash
# Navigate to Terraform directory
cd infrastructure/terraform

# Initialize Terraform
terraform init

# Validate configuration
terraform validate

# Plan for dev environment
terraform plan -var-file=environments/dev.tfvars -out=dev.tfplan

# Apply for dev environment
terraform apply dev.tfplan

# Plan for production environment
terraform plan -var-file=environments/prod.tfvars -out=prod.tfplan

# Apply for production environment (after review)
terraform apply prod.tfplan
```

### Verification

After deployment, verify encryption is enabled:

```bash
# Check PostgreSQL server encryption status
az postgres flexible-server show \
  --resource-group <resource-group-name> \
  --name <postgres-server-name> \
  --query "{encryption: customerManagedKey, identity: identity}" \
  --output table

# Verify Key Vault key exists
az keyvault key show \
  --vault-name <key-vault-name> \
  --name postgres-encryption-key \
  --query "{name: key.kid, enabled: attributes.enabled}" \
  --output table
```

## Important Notes

### Breaking Changes
- **IMPORTANT**: Enabling customer-managed key encryption on an existing PostgreSQL server may require recreation of the server
- Always backup data before applying encryption changes
- Test in dev environment first

### Key Rotation
To rotate the encryption key:

```bash
# Create a new version of the key (Azure handles automatic rotation)
az keyvault key rotate \
  --vault-name <key-vault-name> \
  --name postgres-encryption-key

# PostgreSQL will automatically use the new key version
```

### Disaster Recovery
- Ensure Key Vault is backed up and has disaster recovery configured
- If Key Vault or key is deleted and purged, encrypted data becomes unrecoverable
- Maintain backups before key vault operations

### Cost Implications
- Key Vault operations have minimal cost impact
- Storage costs remain the same (encryption is native)
- Managed identity has no additional cost

## Troubleshooting

### Common Issues

1. **Permission Errors**:
   ```
   Error: Authorization failed for Key Vault
   ```
   Solution: Verify RBAC role assignment for PostgreSQL identity

2. **Key Not Found**:
   ```
   Error: Key vault key not found
   ```
   Solution: Ensure security module is applied before database module

3. **Identity Not Ready**:
   ```
   Error: User assigned identity not found
   ```
   Solution: Check `depends_on` configuration in PostgreSQL server resource

## References

- [Azure PostgreSQL Customer-Managed Keys](https://learn.microsoft.com/en-us/azure/postgresql/flexible-server/concepts-data-encryption)
- [AWS Secrets Manager Best Practices](https://learn.microsoft.com/en-us/azure/key-vault/general/best-practices)
- [Terraform azurerm_postgresql_flexible_server](https://registry.terraform.io/providers/hashicorp/azurerm/latest/docs/resources/postgresql_flexible_server)

## Maintenance

### Regular Tasks
1. Review key access logs monthly
2. Rotate keys annually (or per compliance requirements)
3. Audit role assignments quarterly
4. Test disaster recovery procedures semi-annually

### Key Rotation Schedule (Recommended)
- Development: Every 180 days
- Production: Every 90 days

## Compliance Notes

This implementation supports:
- GDPR (General Data Protection Regulation)
- HIPAA (Health Insurance Portability and Accountability Act)
- PCI DSS (Payment Card Industry Data Security Standard)
- SOC 2 Type II compliance requirements

Customer-managed keys provide evidence of:
- Data encryption at rest
- Customer control over encryption keys
- Audit trail of key access and usage
- Key lifecycle management
