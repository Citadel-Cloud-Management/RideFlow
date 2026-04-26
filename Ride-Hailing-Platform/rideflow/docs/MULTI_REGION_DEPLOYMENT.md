# RideFlow Multi-Region Deployment Guide

## Table of Contents
1. [Architecture Overview](#architecture-overview)
2. [Regional Configuration](#regional-configuration)
3. [Deployment Guide](#deployment-guide)
4. [Failover Procedures](#failover-procedures)
5. [Region Management](#region-management)
6. [Cost Considerations](#cost-considerations)
7. [Latency Optimization](#latency-optimization)
8. [Monitoring and Alerts](#monitoring-and-alerts)
9. [Disaster Recovery Testing](#disaster-recovery-testing)

## Architecture Overview

### Multi-Region Architecture

RideFlow is deployed across three Azure regions for high availability, disaster recovery, and geographic distribution:

```
┌─────────────────────────────────────────────────────────────────┐
│                    Global Services Layer                         │
│  ┌─────────────────┐  ┌──────────────────┐  ┌────────────────┐ │
│  │ Traffic Manager │  │  Azure Front     │  │  Cosmos DB     │ │
│  │ (Geo-routing)   │  │  Door (CDN)      │  │  (Multi-master)│ │
│  └─────────────────┘  └──────────────────┘  └────────────────┘ │
└─────────────────────────────────────────────────────────────────┘
                              │
        ┌─────────────────────┼─────────────────────┐
        │                     │                     │
┌───────▼──────────┐  ┌───────▼──────────┐  ┌──────▼───────────┐
│  PRIMARY REGION  │  │ SECONDARY REGION │  │ TERTIARY REGION  │
│   (US East)      │  │   (US West)      │  │   (EU West)      │
│   Active         │  │   Hot Standby    │  │   Warm Standby   │
│                  │  │                  │  │                  │
│  ┌────────────┐  │  │  ┌────────────┐  │  │  ┌────────────┐  │
│  │    AKS     │  │  │  │    AKS     │  │  │  │    AKS     │  │
│  │  5 nodes   │  │  │  │  3 nodes   │  │  │  │  2 nodes   │  │
│  └────────────┘  │  │  └────────────┘  │  │  └────────────┘  │
│  ┌────────────┐  │  │  ┌────────────┐  │  │  ┌────────────┐  │
│  │ PostgreSQL │──┼──┼─▶│ PostgreSQL │  │  │  │ PostgreSQL │  │
│  │  (Primary) │  │  │  │  (Replica) │  │  │  │  (Replica) │  │
│  └────────────┘  │  │  └────────────┘  │  │  └────────────┘  │
│  ┌────────────┐  │  │  ┌────────────┐  │  │  ┌────────────┐  │
│  │   Redis    │  │  │  │   Redis    │  │  │  │   Redis    │  │
│  │  Premium   │  │  │  │  Premium   │  │  │  │  Premium   │  │
│  └────────────┘  │  │  └────────────┘  │  │  └────────────┘  │
└──────────────────┘  └──────────────────┘  └──────────────────┘
```

### Design Principles

**High Availability:**
- Zone-redundant deployment within each region
- Automatic health monitoring and failover
- Multi-region data replication

**Disaster Recovery:**
- RTO (Recovery Time Objective): 15 minutes
- RPO (Recovery Point Objective): 5 minutes
- Automated failover capabilities
- Regular DR testing procedures

**Geographic Distribution:**
- Low-latency access for global users
- Data residency compliance (GDPR in EU region)
- Performance-based routing

### Traffic Routing Strategy

**Primary Strategy: Performance-based**
- Users automatically routed to nearest healthy region
- Real-time health monitoring (30-second intervals)
- Automatic traffic shifting on failures

**Failover Behavior:**
1. Traffic Manager detects 3 consecutive health check failures (~90 seconds)
2. Endpoint marked as degraded
3. Traffic automatically routed to next healthy region
4. Alerts sent to operations team

## Regional Configuration

### Region Specifications

#### Primary Region (US East)
- **Location:** `eastus`
- **Role:** Active production workload
- **AKS Nodes:** 5-15 (auto-scaling)
- **Database:** Primary PostgreSQL server
- **Traffic Weight:** 100%
- **Resource Allocation:** Full capacity

#### Secondary Region (US West)
- **Location:** `westus2`
- **Role:** Hot standby, automatic failover
- **AKS Nodes:** 3-12 (auto-scaling)
- **Database:** Read replica with replication
- **Traffic Weight:** 50% (when primary fails)
- **Resource Allocation:** 60% capacity

#### Tertiary Region (EU West)
- **Location:** `westeurope`
- **Role:** Warm standby, GDPR compliance
- **AKS Nodes:** 2-10 (auto-scaling)
- **Database:** Read replica with replication
- **Traffic Weight:** 25% (when others fail)
- **Resource Allocation:** 40% capacity

### Network Architecture

**VNet Address Spaces:**
- Primary: `10.0.0.0/16`
- Secondary: `10.1.0.0/16`
- Tertiary: `10.2.0.0/16`

**VNet Peering:**
- Full mesh connectivity between all regions
- Allows cross-region communication
- Enables service discovery across clusters

**Subnet Allocation (per region):**
- AKS: `/20` (4,096 addresses)
- Database: `/24` (256 addresses)
- Cache: `/24` (256 addresses)

## Deployment Guide

### Prerequisites

1. **Azure CLI** (v2.50+)
   ```bash
   az --version
   az login
   ```

2. **Terraform** (v1.5+)
   ```bash
   terraform --version
   ```

3. **kubectl** (v1.28+)
   ```bash
   kubectl version --client
   ```

4. **Permissions:**
   - Owner or Contributor on subscription
   - Network Contributor for Traffic Manager
   - AKS Cluster Admin

### Initial Deployment

#### Step 1: Deploy Global Infrastructure

```bash
cd infrastructure/terraform/multi-region

# Initialize Terraform
terraform init

# Review the plan
terraform plan

# Deploy global resources
terraform apply -auto-approve
```

This creates:
- Global resource group
- Traffic Manager profile
- Azure Front Door
- Cosmos DB with multi-region replication
- Shared state storage

#### Step 2: Deploy Regional Infrastructure

**Deploy Primary Region First:**
```bash
terraform apply -target=module.region_primary -auto-approve
```

Wait for completion (~15-20 minutes), then verify:
```bash
az aks show --name rideflow-prod-primary-aks \
  --resource-group rideflow-prod-primary-rg \
  --query "provisioningState"
```

**Deploy Secondary Region:**
```bash
terraform apply -target=module.region_secondary -auto-approve
```

**Deploy Tertiary Region:**
```bash
terraform apply -target=module.region_tertiary -auto-approve
```

#### Step 3: Configure VNet Peering

```bash
terraform apply -target=azurerm_virtual_network_peering.primary_to_secondary -auto-approve
terraform apply -target=azurerm_virtual_network_peering.secondary_to_primary -auto-approve
terraform apply -target=azurerm_virtual_network_peering.primary_to_tertiary -auto-approve
terraform apply -target=azurerm_virtual_network_peering.tertiary_to_primary -auto-approve
```

#### Step 4: Deploy Kubernetes Applications

**Get AKS Credentials:**
```bash
# Primary region
az aks get-credentials \
  --resource-group rideflow-prod-primary-rg \
  --name rideflow-prod-primary-aks \
  --context rideflow-prod-primary

# Secondary region
az aks get-credentials \
  --resource-group rideflow-prod-secondary-rg \
  --name rideflow-prod-secondary-aks \
  --context rideflow-prod-secondary

# Tertiary region
az aks get-credentials \
  --resource-group rideflow-prod-tertiary-rg \
  --name rideflow-prod-tertiary-aks \
  --context rideflow-prod-tertiary
```

**Deploy to Each Region:**
```bash
# Primary region
kubectl apply -k infrastructure/kubernetes/multi-region/overlays/us-east \
  --context rideflow-prod-primary

# Secondary region
kubectl apply -k infrastructure/kubernetes/multi-region/overlays/us-west \
  --context rideflow-prod-secondary

# Tertiary region
kubectl apply -k infrastructure/kubernetes/multi-region/overlays/eu-west \
  --context rideflow-prod-tertiary
```

#### Step 5: Configure Traffic Manager Endpoints

```bash
# Verify all endpoints are enabled
az network traffic-manager endpoint list \
  --profile-name rideflow-prod-tm-profile \
  --resource-group rideflow-prod-global-rg \
  --query "[].{name:name,status:endpointStatus,priority:priority}" \
  --output table
```

#### Step 6: Verify Deployment

```bash
# Run health check
./infrastructure/scripts/disaster-recovery/health-check.sh

# Verify replication
./infrastructure/scripts/disaster-recovery/verify-replication.sh

# Test global endpoint
curl -I https://rideflow-prod-global.trafficmanager.net/health
```

### Post-Deployment Configuration

1. **SSL/TLS Certificates:**
   ```bash
   # Install cert-manager in each cluster
   kubectl apply -f https://github.com/cert-manager/cert-manager/releases/download/v1.13.0/cert-manager.yaml

   # Configure Let's Encrypt issuer
   kubectl apply -f infrastructure/kubernetes/multi-region/base/cert-issuer.yaml
   ```

2. **Configure DNS:**
   - Point your domain to Traffic Manager FQDN
   - Configure custom domains in Front Door

3. **Set Up Monitoring:**
   ```bash
   # Deploy monitoring stack to each region
   kubectl apply -k infrastructure/kubernetes/base/monitoring
   ```

## Failover Procedures

### Automatic Failover

Traffic Manager handles automatic failover based on health checks:

**Detection:**
- Health check every 30 seconds
- 3 consecutive failures trigger failover
- Total detection time: ~90 seconds

**Traffic Routing:**
- Unhealthy endpoint disabled
- Traffic routed to next priority endpoint
- No manual intervention required

### Manual Failover

When manual intervention is needed:

#### 1. Assess the Situation

```bash
# Check overall health
./infrastructure/scripts/disaster-recovery/health-check.sh

# Check replication status
./infrastructure/scripts/disaster-recovery/verify-replication.sh
```

#### 2. Execute Failover (Dry Run)

```bash
./infrastructure/scripts/disaster-recovery/failover.sh primary secondary --dry-run
```

Review the output to understand what changes will be made.

#### 3. Execute Actual Failover

```bash
./infrastructure/scripts/disaster-recovery/failover.sh primary secondary
```

This script will:
- ✓ Verify target region health
- ✓ Update Traffic Manager routing
- ✓ Promote database replica to primary
- ✓ Scale up target region resources
- ✓ Verify failover success

**Expected Duration:** 5-15 minutes

#### 4. Monitor Failover

Watch the failover logs:
```bash
tail -f infrastructure/scripts/disaster-recovery/failover_*.log
```

Verify services:
```bash
# Check all services are running
kubectl get pods -n rideflow --context rideflow-prod-secondary

# Test endpoint
curl https://rideflow-prod-global.trafficmanager.net/health
```

#### 5. Post-Failover Actions

- [ ] Verify application functionality
- [ ] Check database replication status
- [ ] Monitor error rates and latency
- [ ] Communicate status to stakeholders
- [ ] Document incident

### Failback Procedures

After the original region is restored:

#### 1. Verify Original Region Health

```bash
./infrastructure/scripts/disaster-recovery/health-check.sh
```

Ensure all checks pass for the recovered region.

#### 2. Sync Data

PostgreSQL replication should automatically sync data. Verify:

```bash
# Check replication lag
az postgres flexible-server replica list \
  --resource-group rideflow-prod-secondary-rg \
  --server-name rideflow-prod-secondary-postgres
```

#### 3. Schedule Failback Window

Choose a low-traffic period (e.g., 2-4 AM local time).

#### 4. Execute Failback

```bash
# During maintenance window
./infrastructure/scripts/disaster-recovery/failover.sh secondary primary
```

#### 5. Verify and Monitor

Monitor closely for 24 hours after failback:
- Application metrics
- Database performance
- Error rates
- User reports

## Region Management

### Adding a New Region

#### 1. Update Terraform Configuration

Add region to `variables.tf`:
```hcl
variable "quaternary_region" {
  description = "Fourth region for expansion"
  type        = string
  default     = "southeastasia"
}
```

#### 2. Add Regional Module

In `main.tf`:
```hcl
module "region_quaternary" {
  source = "./modules/regional-infrastructure"

  region_name = "quaternary"
  location    = var.quaternary_region
  # ... other configuration
}
```

#### 3. Configure VNet Peering

```hcl
resource "azurerm_virtual_network_peering" "primary_to_quaternary" {
  # ... peering configuration
}
```

#### 4. Add Traffic Manager Endpoint

```hcl
resource "azurerm_traffic_manager_azure_endpoint" "quaternary" {
  name     = "quaternary-endpoint"
  priority = 4
  # ... endpoint configuration
}
```

#### 5. Deploy Infrastructure

```bash
terraform apply -target=module.region_quaternary
```

#### 6. Deploy Kubernetes Resources

Create overlay in `infrastructure/kubernetes/multi-region/overlays/southeast-asia/`

```bash
kubectl apply -k infrastructure/kubernetes/multi-region/overlays/southeast-asia
```

### Removing a Region

#### 1. Drain Traffic

```bash
# Disable Traffic Manager endpoint
az network traffic-manager endpoint update \
  --name tertiary-endpoint \
  --profile-name rideflow-prod-tm-profile \
  --resource-group rideflow-prod-global-rg \
  --endpoint-status Disabled
```

#### 2. Wait for Connections to Drain

Monitor active connections for 30 minutes.

#### 3. Delete Kubernetes Resources

```bash
kubectl delete namespace rideflow --context rideflow-prod-tertiary
```

#### 4. Remove from Terraform

Comment out or remove the region module from `main.tf`.

#### 5. Destroy Resources

```bash
terraform destroy -target=module.region_tertiary
```

### Scaling a Region

#### Scale Up (Increase Capacity)

```bash
# Scale AKS nodes
az aks scale \
  --resource-group rideflow-prod-primary-rg \
  --name rideflow-prod-primary-aks \
  --node-count 10

# Scale application replicas
kubectl scale deployment/api-gateway --replicas=10 -n rideflow
```

#### Scale Down (Reduce Capacity)

```bash
# Scale application first
kubectl scale deployment/api-gateway --replicas=3 -n rideflow

# Then scale nodes
az aks scale \
  --resource-group rideflow-prod-primary-rg \
  --name rideflow-prod-primary-aks \
  --node-count 5
```

## Cost Considerations

### Estimated Monthly Costs

| Region | Infrastructure | Data Transfer | Total |
|--------|---------------|---------------|-------|
| Primary (US East) | $4,500 | $500 | $5,000 |
| Secondary (US West) | $2,700 | $300 | $3,000 |
| Tertiary (EU West) | $1,350 | $150 | $1,500 |
| **Global Services** | $800 | $200 | $1,000 |
| **Total** | **$9,350** | **$1,150** | **$10,500** |

### Cost Breakdown by Service

**Per Region:**
- AKS Cluster: $1,200-2,500/month
- PostgreSQL: $800-1,500/month
- Redis Premium: $500-800/month
- Storage: $100-200/month
- Networking: $200-400/month
- Monitoring: $100-200/month

**Global Services:**
- Traffic Manager: $50/month
- Front Door: $300-500/month
- Cosmos DB: $400-600/month
- Shared Storage: $50-100/month

### Cost Optimization Strategies

#### 1. Right-Size Resources

**Analyze utilization:**
```bash
# Check AKS node utilization
kubectl top nodes

# Check pod resource usage
kubectl top pods -n rideflow
```

**Adjust accordingly:**
- Reduce VM sizes if CPU < 50%
- Decrease node count if cluster utilization < 60%
- Lower PostgreSQL SKU if connections < 50%

#### 2. Use Auto-Scaling

Already configured in Terraform:
```hcl
aks_enable_auto_scaling = true
aks_min_count          = 3
aks_max_count          = 12
```

#### 3. Implement Cost Alerts

```bash
az consumption budget create \
  --budget-name rideflow-prod-budget \
  --category cost \
  --amount 12000 \
  --time-grain monthly \
  --resource-group rideflow-prod-global-rg
```

#### 4. Optimize Data Transfer

- Use VNet peering for inter-region communication
- Enable CDN for static content
- Implement caching to reduce database queries

#### 5. Schedule Scaling

For tertiary (warm standby) region:
```bash
# Scale down during off-peak hours (example: 10 PM - 6 AM)
0 22 * * * az aks scale --name rideflow-prod-tertiary-aks --node-count 1
0 6 * * * az aks scale --name rideflow-prod-tertiary-aks --node-count 2
```

**Potential savings:** $300-500/month

#### 6. Use Reserved Instances

For predictable baseline:
- Purchase 1-year reserved instances for primary region
- Use pay-as-you-go for secondary/tertiary
- **Estimated savings:** 20-30% on primary region

#### 7. Optimize Storage

```bash
# Enable lifecycle management
az storage account management-policy create \
  --account-name rideflowprodsharedstate \
  --policy @storage-lifecycle-policy.json
```

### Cost Monitoring

**Set up cost alerts:**
```bash
# Alert at 80% of budget
az monitor action-group create \
  --name cost-alerts \
  --resource-group rideflow-prod-global-rg \
  --short-name cost \
  --email-receiver name=ops email=ops@rideflow.com
```

**Regular cost review:**
- Weekly: Review cost anomalies
- Monthly: Analyze trends and optimize
- Quarterly: Re-evaluate architecture for cost efficiency

## Latency Optimization

### Current Latency Targets

| User Location | Target Latency | Routing |
|---------------|----------------|---------|
| US East Coast | < 50ms | Primary region |
| US West Coast | < 80ms | Primary or Secondary |
| Europe | < 100ms | Tertiary region |
| Global | < 200ms | Nearest region |

### Optimization Strategies

#### 1. Performance-Based Routing

Traffic Manager uses performance routing:
```hcl
traffic_routing_method = "Performance"
```

This automatically routes users to the lowest-latency endpoint.

#### 2. CDN for Static Content

Azure Front Door caches static content globally:

**Configuration:**
```bash
az cdn endpoint create \
  --resource-group rideflow-prod-global-rg \
  --profile-name rideflow-cdn \
  --name static-content \
  --origin static.rideflow.io
```

**Cacheable content:**
- Images, CSS, JavaScript
- API responses with cache headers
- Public configuration files

#### 3. Edge Computing

Deploy edge functions for:
- Authentication token validation
- Request routing logic
- Simple API responses

#### 4. Database Query Optimization

**Use read replicas:**
```javascript
// Read from local replica
const result = await db.query('SELECT ...', {
  readPreference: 'nearest'
});
```

**Implement caching:**
```javascript
// Check Redis first
const cached = await redis.get(key);
if (cached) return cached;

// Query database if cache miss
const data = await db.query(...);
await redis.setex(key, 3600, data);
```

#### 5. Regional Affinity

Use session affinity to keep users in same region:

**Ingress annotation:**
```yaml
nginx.ingress.kubernetes.io/affinity: "cookie"
nginx.ingress.kubernetes.io/session-cookie-name: "rideflow-region"
```

#### 6. Connection Pooling

Configure PostgreSQL connection pooling:
```yaml
max_connections: 100
pool_size: 20
min_connections: 5
```

### Latency Monitoring

**Set up latency metrics:**
```bash
# Azure Monitor query
az monitor metrics list \
  --resource <traffic-manager-id> \
  --metric "ProbeAgentCurrentEndpointStateByProfileResourceId" \
  --interval PT1M
```

**Application-level monitoring:**
```javascript
// Track latency per region
const startTime = Date.now();
const response = await fetch(endpoint);
const latency = Date.now() - startTime;

// Send to monitoring
metrics.histogram('api.latency', latency, {
  region: currentRegion,
  endpoint: endpoint
});
```

## Monitoring and Alerts

### Health Monitoring

**Automated health checks:**
```bash
# Run every 5 minutes
*/5 * * * * /path/to/health-check.sh >> /var/log/health-check.log
```

**Health check endpoints:**
- Primary: `https://rideflow-prod-primary.azurewebsites.net/health`
- Secondary: `https://rideflow-prod-secondary.azurewebsites.net/health`
- Tertiary: `https://rideflow-prod-tertiary.azurewebsites.net/health`
- Global: `https://rideflow-prod-global.trafficmanager.net/health`

### Alert Configuration

#### Critical Alerts (PagerDuty)

1. **Region Down**
   - Condition: Health check fails for 3 consecutive attempts
   - Action: Page on-call engineer
   - Auto-remediation: Trigger failover script

2. **Database Replication Lag > 60s**
   - Condition: Replication lag exceeds 1 minute
   - Action: Page database team
   - Impact: RPO at risk

3. **Cluster CPU > 85%**
   - Condition: Average CPU across nodes > 85% for 5 minutes
   - Action: Alert operations team
   - Auto-remediation: Trigger cluster scale-up

#### Warning Alerts (Slack)

1. **Response Time > 2s**
2. **Error Rate > 1%**
3. **Certificate Expiring < 30 days**
4. **Cost > 90% of budget**

### Dashboards

**Azure Monitor Dashboard:**
- Overall system health
- Traffic distribution by region
- Database replication status
- Cost trends

**Grafana Dashboards:**
- Application metrics per region
- Latency by endpoint and region
- Error rates and types
- Resource utilization

## Disaster Recovery Testing

### Test Schedule

**Quarterly DR Tests:**
- Q1: Primary → Secondary failover
- Q2: Replication verification
- Q3: Secondary → Tertiary failover
- Q4: Full multi-region test

### DR Test Procedure

#### Pre-Test Checklist

- [ ] Announce test window to stakeholders
- [ ] Backup current configuration
- [ ] Verify all regions healthy
- [ ] Prepare rollback plan
- [ ] Set up monitoring for test

#### Test Execution

1. **Announce Test Start**
   ```bash
   # Send notification
   echo "DR test starting at $(date)" | mail -s "DR Test" ops@rideflow.com
   ```

2. **Simulate Failure**
   ```bash
   # Disable primary region endpoint
   az network traffic-manager endpoint update \
     --name primary-endpoint \
     --profile-name rideflow-prod-tm-profile \
     --resource-group rideflow-prod-global-rg \
     --endpoint-status Disabled
   ```

3. **Verify Automatic Failover**
   - Monitor Traffic Manager routing
   - Check application availability
   - Measure failover time (should be < 2 minutes)

4. **Execute Manual Failover** (if needed)
   ```bash
   ./infrastructure/scripts/disaster-recovery/failover.sh primary secondary --dry-run
   ./infrastructure/scripts/disaster-recovery/failover.sh primary secondary
   ```

5. **Run Smoke Tests**
   ```bash
   # Test critical user flows
   ./tests/smoke-tests.sh --region secondary
   ```

6. **Verify Data Integrity**
   ```bash
   ./infrastructure/scripts/disaster-recovery/verify-replication.sh
   ```

7. **Failback to Primary**
   ```bash
   ./infrastructure/scripts/disaster-recovery/failover.sh secondary primary
   ```

#### Post-Test Actions

- [ ] Document test results
- [ ] Record actual RTO/RPO
- [ ] Identify improvements
- [ ] Update runbooks
- [ ] Share results with team

### Test Metrics

Track these metrics during tests:

| Metric | Target | Actual |
|--------|--------|--------|
| Failover detection time | < 2 min | ___ |
| Traffic routing switch time | < 1 min | ___ |
| Application availability during failover | > 99.9% | ___ |
| Data loss (RPO) | 0 records | ___ |
| Full recovery time (RTO) | < 15 min | ___ |

## Appendix

### Useful Commands

```bash
# Get Traffic Manager status
az network traffic-manager profile show \
  --name rideflow-prod-tm-profile \
  --resource-group rideflow-prod-global-rg

# List all AKS clusters
az aks list --output table

# Check database replication
az postgres flexible-server replica list \
  --resource-group rideflow-prod-primary-rg \
  --server-name rideflow-prod-primary-postgres

# View recent failovers
grep "FAILOVER" infrastructure/scripts/disaster-recovery/*.log

# Export cost report
az consumption usage list \
  --start-date 2025-01-01 \
  --end-date 2025-01-31 \
  --output table
```

### Troubleshooting Guide

**Issue: High latency from specific region**
- Check Traffic Manager routing
- Verify region health
- Review network latency metrics
- Check application logs in that region

**Issue: Replication lag increasing**
- Check database server load
- Verify network connectivity
- Review replication configuration
- Consider scaling database resources

**Issue: Failover not triggering**
- Verify Traffic Manager health check configuration
- Check endpoint health status
- Review health check logs
- Manually test health endpoints

### Support Contacts

- **Operations:** ops@rideflow.com
- **Platform Team:** platform@rideflow.com
- **On-Call:** Use PagerDuty
- **Azure Support:** Premium support plan

### References

- [Azure Traffic Manager Documentation](https://docs.microsoft.com/azure/traffic-manager/)
- [Azure Front Door Documentation](https://docs.microsoft.com/azure/frontdoor/)
- [PostgreSQL Replication](https://docs.microsoft.com/azure/postgresql/flexible-server/concepts-read-replicas)
- [Cosmos DB Multi-Region](https://docs.microsoft.com/azure/cosmos-db/distribute-data-globally)
- [Disaster Recovery Best Practices](https://docs.microsoft.com/azure/architecture/resiliency/disaster-recovery)
