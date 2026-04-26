# RideFlow Multi-Region Terraform Configuration

This directory contains Terraform configurations for deploying RideFlow across multiple Azure regions for high availability and disaster recovery.

## Architecture Overview

- **Primary Region**: US East (eastus) - Active production workload
- **Secondary Region**: US West (westus2) - Hot standby with automatic failover
- **Tertiary Region**: EU West (westeurope) - Warm standby for GDPR and disaster recovery

## Components

### Global Resources
- Azure Traffic Manager for geo-routing
- Azure Front Door for global application delivery
- Multi-region Cosmos DB with automatic failover
- Shared state storage with geo-redundancy

### Regional Resources (per region)
- EKS cluster with zone redundancy
- PostgreSQL Flexible Server with cross-region replication
- Redis Premium cache with zone redundancy
- VNet with peering to other regions
- Log Analytics workspace

## Prerequisites

1. Azure CLI installed and configured
2. Terraform >= 1.5.0
3. Appropriate Azure permissions
4. Backend storage account created

## Quick Start

1. **Initialize Backend Storage**:
```bash
# Create resource group for Terraform state
az group create --name rideflow-global-tfstate --location eastus

# Create storage account
az storage account create \
  --name rideflowglobaltfstate \
  --resource-group rideflow-global-tfstate \
  --location eastus \
  --sku Standard_GRS \
  --encryption-services blob

# Create container
az storage container create \
  --name multi-region-tfstate \
  --account-name rideflowglobaltfstate
```

2. **Configure Variables**:
```bash
cp terraform.tfvars.example terraform.tfvars
# Edit terraform.tfvars with your specific values
```

3. **Deploy Infrastructure**:
```bash
terraform init
terraform plan
terraform apply
```

## Deployment Strategy

### Initial Deployment
1. Deploy primary region first
2. Validate primary region health
3. Deploy secondary region
4. Configure replication and peering
5. Deploy tertiary region
6. Enable Traffic Manager

### Phased Rollout
- Use `-target` to deploy specific regions:
```bash
terraform apply -target=module.region_primary
terraform apply -target=module.region_secondary
terraform apply -target=module.region_tertiary
```

## Cost Optimization

Estimated monthly costs:
- Primary region: $5,000-7,000
- Secondary region: $3,000-5,000
- Tertiary region: $1,500-2,500
- Global services: $500-1,000
- **Total: $10,000-15,500/month**

Cost-saving strategies:
- Scale down tertiary region when not needed
- Use spot instances for non-critical workloads
- Implement auto-scaling policies
- Set up budget alerts

## State Management

The Terraform state is stored in Azure Storage with:
- Geo-redundant storage (GZRS)
- State locking enabled
- Versioning enabled
- 30-day retention policy

## Outputs

After deployment, retrieve important information:
```bash
# Get Traffic Manager FQDN
terraform output traffic_manager_fqdn

# Get kubeconfig commands
terraform output kubeconfig_commands

# Get health check endpoints
terraform output health_check_endpoints
```

## Disaster Recovery

See [../../../docs/MULTI_REGION_DEPLOYMENT.md](../../../docs/MULTI_REGION_DEPLOYMENT.md) for:
- Failover procedures
- RTO/RPO configurations
- Recovery testing
- Runbooks

## Maintenance

### Adding a New Region
1. Add region configuration to `variables.tf`
2. Add region module in `main.tf`
3. Configure VNet peering
4. Update Traffic Manager endpoints
5. Apply changes with `terraform apply`

### Removing a Region
1. Remove Traffic Manager endpoint
2. Drain workloads from region
3. Remove region module from `main.tf`
4. Apply changes with `terraform apply`

## Security

- All resources use managed identities
- Network isolation with VNets and subnets
- Private endpoints for PaaS services
- TLS 1.2+ enforced
- Azure RBAC enabled

## Monitoring

Each region includes:
- Log Analytics workspace
- Application Insights integration
- Azure Monitor alerts
- Traffic Manager health checks

## Support

For issues or questions:
- Check documentation: `docs/MULTI_REGION_DEPLOYMENT.md`
- Review runbooks: `docs/runbooks/`
- Contact: platform-team@rideflow.com
