# Multi-Region Deployment - File Index

## Quick Navigation

### Getting Started
- [QUICK_START.md](./QUICK_START.md) - 5-minute setup guide
- [README.md](./README.md) - Complete Terraform guide
- [terraform.tfvars.example](./terraform.tfvars.example) - Configuration template

### Main Configuration
- [main.tf](./main.tf) - Primary Terraform configuration
- [variables.tf](./variables.tf) - Input variables
- [outputs.tf](./outputs.tf) - Output values

### Modules
- [modules/regional-infrastructure/](./modules/regional-infrastructure/) - Regional deployment module
  - [main.tf](./modules/regional-infrastructure/main.tf) - Regional resources
  - [variables.tf](./modules/regional-infrastructure/variables.tf) - Regional variables
  - [outputs.tf](./modules/regional-infrastructure/outputs.tf) - Regional outputs

### Related Resources
- [Kubernetes Manifests](../../kubernetes/multi-region/) - K8s configurations
- [DR Scripts](../../scripts/disaster-recovery/) - Disaster recovery automation
- [Full Documentation](../../../docs/MULTI_REGION_DEPLOYMENT.md) - Complete guide

## File Purposes

| File | Purpose | Lines |
|------|---------|-------|
| main.tf | Global resources, regional modules, networking | 320 |
| variables.tf | All configuration variables | 250 |
| outputs.tf | Resource outputs and endpoints | 180 |
| terraform.tfvars.example | Example configuration | 90 |
| modules/regional-infrastructure/main.tf | Regional infrastructure | 200 |
| modules/regional-infrastructure/variables.tf | Regional variables | 140 |
| modules/regional-infrastructure/outputs.tf | Regional outputs | 80 |

## Deployment Order

1. **Backend Setup** (one-time)
   ```bash
   # See QUICK_START.md
   ```

2. **Initialize Terraform**
   ```bash
   terraform init
   ```

3. **Deploy Global Resources**
   ```bash
   terraform apply -target=azurerm_resource_group.global
   terraform apply -target=azurerm_traffic_manager_profile.global
   terraform apply -target=azurerm_cosmosdb_account.global
   ```

4. **Deploy Regional Infrastructure**
   ```bash
   terraform apply -target=module.region_primary
   terraform apply -target=module.region_secondary
   terraform apply -target=module.region_tertiary
   ```

5. **Configure Networking**
   ```bash
   terraform apply  # Apply remaining resources
   ```

## Key Resources Created

### Global Resources
- Resource Group: `rideflow-prod-global-rg`
- Traffic Manager: `rideflow-prod-tm-profile`
- Front Door: `rideflow-prod-fd-profile`
- Cosmos DB: `rideflow-prod-cosmos-global`
- Storage: Shared state storage

### Per Region (Primary, Secondary, Tertiary)
- Resource Group
- Virtual Network with subnets
- EKS Cluster
- PostgreSQL Flexible Server
- Redis Premium Cache
- Log Analytics Workspace
- Storage Account

## Variables Overview

### Required Variables
- `environment` - Environment name (dev/staging/prod)
- `primary_region` - Primary Azure region
- `secondary_region` - Secondary Azure region
- `tertiary_region` - Tertiary Azure region

### Optional Variables
- `traffic_routing_method` - Traffic Manager routing method
- `enable_multi_master` - Cosmos DB multi-master writes
- `rto_minutes` - Recovery Time Objective
- `rpo_minutes` - Recovery Point Objective

See [variables.tf](./variables.tf) for complete list.

## Outputs Overview

### Global Outputs
- `traffic_manager_fqdn` - Global endpoint
- `frontdoor_endpoint_fqdn` - CDN endpoint
- `cosmos_db_endpoint` - Database endpoint

### Regional Outputs (per region)
- `{region}_aks_cluster_name` - EKS cluster name
- `{region}_postgres_server_fqdn` - Database endpoint
- `{region}_redis_hostname` - Cache endpoint

See [outputs.tf](./outputs.tf) for complete list.

## Cost Estimates

| Component | Monthly Cost |
|-----------|-------------|
| Primary Region | $5,000-7,000 |
| Secondary Region | $3,000-5,000 |
| Tertiary Region | $1,500-2,500 |
| Global Services | $500-1,000 |
| **Total** | **$10,000-15,500** |

## Support

- Documentation: [docs/MULTI_REGION_DEPLOYMENT.md](../../../docs/MULTI_REGION_DEPLOYMENT.md)
- Implementation Summary: [infrastructure/MULTI_REGION_IMPLEMENTATION_SUMMARY.md](../../MULTI_REGION_IMPLEMENTATION_SUMMARY.md)
- Issues: Contact platform-team@rideflow.com
