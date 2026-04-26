# RideFlow Terraform Environment Configuration

This directory contains Terraform variable files for each deployment environment (development, staging, production) of the RideFlow ride-hailing platform.

## Directory Structure

```
environments/
├── README.md           # This documentation file
├── backend.tfvars      # Terraform state backend configuration
├── dev.tfvars          # Development environment variables
├── staging.tfvars      # Staging environment variables
├── prod.tfvars         # Production environment variables
├── dev.tfvars.example  # Example template for dev
├── staging.tfvars.example  # Example template for staging
└── prod.tfvars.example # Example template for production
```

## Prerequisites

Before using these configuration files, ensure you have:

1. **Azure CLI** installed and authenticated:
   ```bash
   az login
   az account set --subscription "YOUR_SUBSCRIPTION_ID"
   ```

2. **Terraform** (version 1.5.0 or later):
   ```bash
   terraform version
   ```

3. **Bootstrap completed** (for remote state):
   ```bash
   cd infrastructure/terraform/bootstrap
   terraform init
   terraform apply -var="subscription_id=YOUR_SUBSCRIPTION_ID"
   ```

## Quick Start

### 1. Initialize Terraform with Remote Backend

```bash
cd infrastructure/terraform

# Initialize with backend configuration
terraform init -backend-config="environments/backend.tfvars"
```

### 2. Plan Changes for an Environment

```bash
# Development
terraform plan -var-file="environments/dev.tfvars" -out=dev.tfplan

# Staging
terraform plan -var-file="environments/staging.tfvars" -out=staging.tfplan

# Production
terraform plan -var-file="environments/prod.tfvars" -out=prod.tfplan
```

### 3. Apply Changes

```bash
# Apply the plan
terraform apply dev.tfplan
```

## Environment Configurations

### Development (`dev.tfvars`)

Optimized for cost-effective development and testing:

| Resource | Configuration | Monthly Cost Estimate |
|----------|---------------|----------------------|
| EKS | 2-5 nodes, D2s_v3 | ~$200-500 |
| PostgreSQL | Burstable B2s, 32GB | ~$40 |
| Redis | Basic C1 | ~$20 |
| Service Bus | Standard | ~$10 |
| SignalR | Free tier | $0 |
| Front Door | Standard + WAF Detection | ~$35 |

**Key characteristics:**
- Smaller instance sizes
- Single replicas (no HA)
- WAF in Detection mode
- 7-day log retention
- No private endpoints
- Relaxed CORS settings

### Staging (`staging.tfvars`)

Production-like environment for testing and QA:

| Resource | Configuration | Monthly Cost Estimate |
|----------|---------------|----------------------|
| EKS | 3-8 nodes, D4s_v3 | ~$700-1800 |
| PostgreSQL | GP D2s_v3, 64GB | ~$150 |
| Redis | Standard C2 | ~$80 |
| Service Bus | Standard | ~$10 |
| SignalR | Standard S1 (1 unit) | ~$50 |
| Front Door | Standard + WAF Prevention | ~$35 |

**Key characteristics:**
- Medium instance sizes
- 2+ replicas for HA testing
- WAF in Prevention mode
- 14-day log retention
- Production-like security
- Staging domain CORS

### Production (`prod.tfvars`)

High-availability production configuration:

| Resource | Configuration | Monthly Cost Estimate |
|----------|---------------|----------------------|
| EKS | 5-20 nodes, D8s_v3 | ~$2000-8000 |
| PostgreSQL | GP D4s_v3, 256GB | ~$400 |
| Redis | Premium P2 | ~$400 |
| Service Bus | Premium | ~$700 |
| SignalR | Standard S1 (5 units) | ~$250 |
| Front Door | Premium + WAF Prevention | ~$350 |

**Key characteristics:**
- Production-scale instances
- 3+ replicas, auto-scaling up to 20
- WAF in Prevention mode
- 90-day log retention
- Private endpoints enabled
- Strict CORS settings
- DDoS protection

## Variable Reference

### General Settings

| Variable | Description | Dev | Staging | Prod |
|----------|-------------|-----|---------|------|
| `subscription_id` | Azure subscription | Required | Required | Required |
| `project_name` | Resource name prefix | rideflow | rideflow | rideflow |
| `environment` | Environment name | dev | staging | prod |
| `location` | Azure region | eastus | eastus | eastus |
| `owner` | Resource owner tag | platform-team | platform-team | platform-team |

### Networking

| Variable | Description | Dev | Staging | Prod |
|----------|-------------|-----|---------|------|
| `vnet_address_space` | VNet CIDR | 10.0.0.0/16 | 10.1.0.0/16 | 10.2.0.0/16 |
| `aks_subnet_prefix` | EKS subnet | 10.0.0.0/20 | 10.1.0.0/20 | 10.2.0.0/20 |
| `db_subnet_prefix` | Database subnet | 10.0.16.0/24 | 10.1.16.0/24 | 10.2.16.0/24 |
| `cache_subnet_prefix` | Redis subnet | 10.0.17.0/24 | 10.1.17.0/24 | 10.2.17.0/24 |

### EKS (Kubernetes)

| Variable | Description | Dev | Staging | Prod |
|----------|-------------|-----|---------|------|
| `kubernetes_version` | K8s version | 1.28 | 1.28 | 1.28 |
| `aks_node_count` | Initial nodes | 2 | 3 | 5 |
| `aks_vm_size` | Node VM size | D2s_v3 | D4s_v3 | D8s_v3 |
| `aks_enable_auto_scaling` | Enable autoscaler | true | true | true |
| `aks_min_count` | Min nodes | 2 | 3 | 5 |
| `aks_max_count` | Max nodes | 5 | 8 | 20 |

### Database (PostgreSQL)

| Variable | Description | Dev | Staging | Prod |
|----------|-------------|-----|---------|------|
| `postgres_sku` | Server SKU | B_Standard_B2s | GP_Standard_D2s_v3 | GP_Standard_D4s_v3 |
| `postgres_storage_mb` | Storage size | 32768 (32GB) | 65536 (64GB) | 262144 (256GB) |
| `postgres_admin_login` | Admin username | rideflow_admin | rideflow_admin | rideflow_admin |

### Cache (Redis)

| Variable | Description | Dev | Staging | Prod |
|----------|-------------|-----|---------|------|
| `redis_sku` | Redis tier | Basic | Standard | Premium |
| `redis_family` | SKU family | C | C | P |
| `redis_capacity` | Cache size | 1 | 2 | 2 |

### SignalR Service

| Variable | Description | Dev | Staging | Prod |
|----------|-------------|-----|---------|------|
| `signalr_sku` | SKU tier | Free_F1 | Standard_S1 | Standard_S1 |
| `signalr_capacity` | Unit count | 1 | 1 | 5 |
| `signalr_enable_private_endpoint` | Private link | false | false | true |

### Front Door & WAF

| Variable | Description | Dev | Staging | Prod |
|----------|-------------|-----|---------|------|
| `frontdoor_sku` | SKU tier | Standard | Standard | Premium |
| `frontdoor_enable_waf` | Enable WAF | true | true | true |
| `frontdoor_waf_mode` | WAF mode | Detection | Prevention | Prevention |
| `frontdoor_rate_limit` | Rate limit/min | 500 | 1000 | 2000 |

### Monitoring

| Variable | Description | Dev | Staging | Prod |
|----------|-------------|-----|---------|------|
| `log_retention_days` | Log retention | 7 | 14 | 90 |
| `alert_email_recipients` | Alert emails | [] | [QA team] | [Ops, Platform, OnCall] |

## Usage Examples

### Deploy Development Environment

```bash
# Set subscription ID
export TF_VAR_subscription_id="your-dev-subscription-id"

# Initialize and plan
cd infrastructure/terraform
terraform init -backend-config="environments/backend.tfvars" \
               -backend-config="key=dev/terraform.tfstate"
terraform plan -var-file="environments/dev.tfvars"

# Apply changes
terraform apply -var-file="environments/dev.tfvars"
```

### Deploy with Environment-Specific State

```bash
# Use separate state files per environment
terraform init -backend-config="environments/backend.tfvars" \
               -backend-config="key=staging/terraform.tfstate" \
               -reconfigure

terraform apply -var-file="environments/staging.tfvars"
```

### Override Variables at Runtime

```bash
# Override specific variables
terraform apply -var-file="environments/dev.tfvars" \
                -var="aks_node_count=3" \
                -var="log_retention_days=30"
```

### Destroy Environment

```bash
# Destroy development environment
terraform destroy -var-file="environments/dev.tfvars"

# Production requires additional confirmation
terraform destroy -var-file="environments/prod.tfvars"
```

## CI/CD Integration

### GitHub Actions Workflow

The CI/CD pipeline uses these files with OIDC authentication:

```yaml
- name: Terraform Init
  run: |
    terraform init \
      -backend-config="resource_group_name=rideflow-tfstate" \
      -backend-config="storage_account_name=rideflowterraform" \
      -backend-config="container_name=tfstate" \
      -backend-config="key=${{ env.ENVIRONMENT }}/terraform.tfstate" \
      -backend-config="use_azuread_auth=true"

- name: Terraform Plan
  run: |
    terraform plan \
      -var-file="environments/${{ env.ENVIRONMENT }}.tfvars" \
      -var="subscription_id=${{ secrets.AZURE_SUBSCRIPTION_ID }}" \
      -out=tfplan

- name: Terraform Apply
  if: github.ref == 'refs/heads/main'
  run: terraform apply -auto-approve tfplan
```

### Environment Protection

Configure GitHub environment protection rules:

- **dev**: No protection required
- **staging**: Require approval from QA team
- **production**: Require approval from platform team + delay timer

## Best Practices

### 1. Never Commit Secrets

- Use `PLACEHOLDER_` prefix for sensitive values
- Set actual values via environment variables or CI/CD secrets
- Use AWS Secrets Manager for runtime secrets

### 2. Use Workspaces for Isolation

```bash
# Create workspace per environment (alternative to separate state keys)
terraform workspace new dev
terraform workspace new staging
terraform workspace new prod

terraform workspace select staging
terraform apply -var-file="environments/staging.tfvars"
```

### 3. Plan Before Apply

Always review the plan output before applying changes, especially for production:

```bash
terraform plan -var-file="environments/prod.tfvars" -out=prod.tfplan
# Review the plan carefully
terraform apply prod.tfplan
```

### 4. Lock State Files

Enable state locking to prevent concurrent modifications:

```bash
terraform init -backend-config="environments/backend.tfvars" \
               -lock=true
```

### 5. Tag All Resources

Ensure all resources have proper tags for cost allocation:

```hcl
# Tags are automatically applied via locals in main.tf
tags = {
  Project     = "RideFlow"
  Environment = var.environment
  ManagedBy   = "Terraform"
  Owner       = var.owner
}
```

## Troubleshooting

### State Lock Issues

If Terraform reports a state lock:

```bash
# List locks
az storage blob lease show \
  --account-name rideflowterraform \
  --container-name tfstate \
  --blob-name dev/terraform.tfstate

# Force unlock (use with caution)
terraform force-unlock LOCK_ID
```

### Authentication Errors

Ensure Azure CLI is authenticated:

```bash
az login
az account show
```

For service principal authentication:

```bash
export ARM_CLIENT_ID="your-client-id"
export ARM_TENANT_ID="your-tenant-id"
export ARM_SUBSCRIPTION_ID="your-subscription-id"
export ARM_USE_OIDC=true
```

### Backend Configuration Errors

Re-initialize with the correct backend:

```bash
terraform init -reconfigure \
  -backend-config="environments/backend.tfvars"
```

## Security Considerations

1. **Production Subscription Isolation**: Use a dedicated Azure subscription for production
2. **RBAC**: Grant minimum required permissions to service principals
3. **State Encryption**: Azure Storage encrypts data at rest by default
4. **Network Security**: Production uses private endpoints for database and cache
5. **WAF Protection**: Production uses Prevention mode to block attacks
6. **DDoS Protection**: Production includes Azure DDoS Protection Plan

## Support

For issues or questions:

1. Check existing GitHub issues
2. Review Terraform documentation
3. Contact the platform team

---

Last updated: December 2024
