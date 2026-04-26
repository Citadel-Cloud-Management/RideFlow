# Multi-Region Deployment - Quick Start Guide

## Prerequisites Checklist

- [ ] Azure CLI installed (`az --version`)
- [ ] Terraform installed (`terraform --version >= 1.5.0`)
- [ ] kubectl installed (`kubectl version --client`)
- [ ] Azure subscription with appropriate permissions
- [ ] Backend storage account created

## 5-Minute Setup

### 1. Backend Storage (One-time setup)

```bash
# Create resource group
az group create --name rideflow-global-tfstate --location eastus

# Create storage account
az storage account create \
  --name rideflowglobaltfstate \
  --resource-group rideflow-global-tfstate \
  --location eastus \
  --sku Standard_GRS

# Create container
az storage container create \
  --name multi-region-tfstate \
  --account-name rideflowglobaltfstate
```

### 2. Configure Variables

```bash
cd infrastructure/terraform/multi-region
cp terraform.tfvars.example terraform.tfvars

# Edit terraform.tfvars with your values
nano terraform.tfvars
```

### 3. Deploy Infrastructure

```bash
# Initialize
terraform init

# Plan (review changes)
terraform plan

# Apply
terraform apply -auto-approve
```

**Deployment time:** ~30-40 minutes

### 4. Get Credentials

```bash
# Get outputs
terraform output

# Get kubeconfig for all clusters
az aks get-credentials --resource-group rideflow-prod-primary-rg --name rideflow-prod-primary-aks
az aks get-credentials --resource-group rideflow-prod-secondary-rg --name rideflow-prod-secondary-aks
az aks get-credentials --resource-group rideflow-prod-tertiary-rg --name rideflow-prod-tertiary-aks
```

### 5. Deploy Applications

```bash
cd ../../../

# Deploy to all regions
kubectl apply -k infrastructure/kubernetes/multi-region/overlays/us-east
kubectl apply -k infrastructure/kubernetes/multi-region/overlays/us-west
kubectl apply -k infrastructure/kubernetes/multi-region/overlays/eu-west
```

### 6. Verify Deployment

```bash
# Run health check
./infrastructure/scripts/disaster-recovery/health-check.sh

# Verify replication
./infrastructure/scripts/disaster-recovery/verify-replication.sh

# Test global endpoint
curl -I https://$(terraform output -raw traffic_manager_fqdn)/health
```

## Common Operations

### Check Health

```bash
./infrastructure/scripts/disaster-recovery/health-check.sh
```

### Test Failover (Dry Run)

```bash
./infrastructure/scripts/disaster-recovery/failover.sh primary secondary --dry-run
```

### View Traffic Distribution

```bash
az network traffic-manager endpoint list \
  --profile-name rideflow-prod-tm-profile \
  --resource-group rideflow-prod-global-rg \
  --output table
```

### Scale a Region

```bash
# Scale EKS
az aks scale \
  --name rideflow-prod-primary-aks \
  --resource-group rideflow-prod-primary-rg \
  --node-count 8

# Scale deployments
kubectl scale deployment/api-gateway --replicas=7 -n rideflow
```

## Troubleshooting

### Terraform Errors

```bash
# Refresh state
terraform refresh

# Re-initialize
terraform init -upgrade

# Force unlock if stuck
terraform force-unlock <lock-id>
```

### Health Check Failures

```bash
# Check Azure resources
az resource list --resource-group rideflow-prod-primary-rg --output table

# Check pods
kubectl get pods -n rideflow --all-namespaces

# View logs
kubectl logs -n rideflow deployment/api-gateway
```

### Networking Issues

```bash
# Check VNet peering
az network vnet peering list \
  --resource-group rideflow-prod-primary-rg \
  --vnet-name rideflow-prod-primary-vnet

# Test connectivity
kubectl run test-pod --image=busybox -it --rm -- ping <target-ip>
```

## Emergency Contacts

- **Ops Team:** ops@rideflow.com
- **Platform Team:** platform@rideflow.com
- **PagerDuty:** rideflow-platform-oncall

## Next Steps

1. Review [MULTI_REGION_DEPLOYMENT.md](../../../docs/MULTI_REGION_DEPLOYMENT.md) for detailed documentation
2. Set up monitoring and alerts
3. Configure DNS and SSL certificates
4. Schedule DR tests
5. Implement cost monitoring

## Resource Cleanup

**To destroy everything:**

```bash
# ⚠️ WARNING: This will delete all resources!

# Delete Kubernetes resources first
kubectl delete namespace rideflow --all-contexts

# Destroy Terraform infrastructure
terraform destroy -auto-approve
```

**To destroy specific region:**

```bash
terraform destroy -target=module.region_tertiary -auto-approve
```
