# RideFlow Disaster Recovery Scripts

This directory contains automated scripts for disaster recovery operations across multiple Azure regions.

## Scripts Overview

### 1. failover.sh
Automates failover from a failed region to a healthy region.

**Usage:**
```bash
# Dry run (no changes)
./failover.sh primary secondary --dry-run

# Actual failover
./failover.sh primary secondary

# Regions: primary, secondary, tertiary
```

**What it does:**
- Verifies target region health
- Updates Traffic Manager routing
- Promotes database replica to primary
- Scales up target region resources
- Verifies failover success

**Estimated failover time:** 5-15 minutes (depends on region scale-up)

### 2. health-check.sh
Monitors all regions and generates comprehensive health reports.

**Usage:**
```bash
./health-check.sh
```

**Checks performed:**
- AKS cluster health and node status
- PostgreSQL server health and replication
- Redis cache health and configuration
- Application endpoint responses
- Traffic Manager status
- Cosmos DB multi-region status

**Output:** Health report saved to `health_report_<timestamp>.txt`

### 3. verify-replication.sh
Verifies data replication and consistency across regions.

**Usage:**
```bash
./verify-replication.sh
```

**Verifications:**
- PostgreSQL replication status and lag
- Redis geo-replication status
- Cosmos DB multi-region configuration
- Storage account replication type
- RTO/RPO compliance

**Output:** Verification report saved to `replication_verification_<timestamp>.log`

## Prerequisites

### Azure CLI
```bash
# Install Azure CLI
curl -sL https://aka.ms/InstallAzureCLIDeb | sudo bash

# Login to Azure
az login

# Set default subscription
az account set --subscription <subscription-id>
```

### kubectl
```bash
# Install kubectl
az aks install-cli

# Get AKS credentials for all regions
az aks get-credentials --resource-group rideflow-prod-primary-rg --name rideflow-prod-primary-aks
az aks get-credentials --resource-group rideflow-prod-secondary-rg --name rideflow-prod-secondary-aks
az aks get-credentials --resource-group rideflow-prod-tertiary-rg --name rideflow-prod-tertiary-aks
```

### Permissions Required
- Contributor access to all resource groups
- Network Contributor for Traffic Manager updates
- AKS Cluster Admin for kubectl operations

## Automated Monitoring

### Schedule Health Checks
Add to cron for continuous monitoring:

```bash
# Check health every 5 minutes
*/5 * * * * /path/to/health-check.sh >> /var/log/rideflow/health-check.log 2>&1

# Verify replication every 30 minutes
*/30 * * * * /path/to/verify-replication.sh >> /var/log/rideflow/replication.log 2>&1
```

### Integration with Monitoring Systems

**Azure Monitor:**
```bash
# Send metrics to Azure Monitor
az monitor metrics alert create \
  --name region-health-alert \
  --resource-group rideflow-prod-global-rg \
  --scopes <resource-id> \
  --condition "avg Percentage CPU > 80" \
  --description "Region health degraded"
```

**PagerDuty Integration:**
Modify scripts to call PagerDuty API on critical failures.

**Slack Notifications:**
Modify scripts to send Slack webhooks for alerts.

## Failover Procedures

### Automatic Failover (Traffic Manager)
Traffic Manager automatically routes traffic away from unhealthy endpoints based on:
- Health check interval: 30 seconds
- Failure threshold: 3 consecutive failures
- Detection time: ~90 seconds

### Manual Failover
When automatic failover is insufficient or needs manual intervention:

1. **Assess the situation:**
   ```bash
   ./health-check.sh
   ```

2. **Verify replication status:**
   ```bash
   ./verify-replication.sh
   ```

3. **Execute failover (dry run first):**
   ```bash
   ./failover.sh primary secondary --dry-run
   ```

4. **Execute actual failover:**
   ```bash
   ./failover.sh primary secondary
   ```

5. **Monitor failover progress:**
   Check logs and wait for confirmation.

6. **Verify new primary region:**
   ```bash
   ./health-check.sh
   ```

## Failback Procedures

After the original region is restored:

1. **Verify original region is healthy:**
   ```bash
   ./health-check.sh
   ```

2. **Sync data from current primary to original region**
   (Database replication should handle this automatically)

3. **Prepare for failback:**
   ```bash
   ./failover.sh secondary primary --dry-run
   ```

4. **Execute failback during maintenance window:**
   ```bash
   ./failover.sh secondary primary
   ```

## Testing Disaster Recovery

### Quarterly DR Tests
Recommended schedule: Every 3 months

**Test Plan:**
1. Announce planned DR test
2. Execute failover to secondary region
3. Verify all services operational
4. Run smoke tests
5. Execute failback to primary
6. Document results and issues

### Chaos Engineering
Periodically test resilience:
```bash
# Simulate region failure
az network traffic-manager endpoint update \
  --name primary-endpoint \
  --profile-name rideflow-prod-tm-profile \
  --resource-group rideflow-prod-global-rg \
  --type azureEndpoints \
  --endpoint-status Disabled
```

## Troubleshooting

### Failover Script Fails
- Check Azure CLI authentication: `az account show`
- Verify permissions: `az role assignment list --assignee <your-email>`
- Check script logs in current directory

### Health Check Shows Failures
- Review detailed error messages in health report
- Check Azure Portal for resource status
- Verify network connectivity between regions

### Replication Lag Too High
- Check database server performance
- Verify network bandwidth between regions
- Review Azure Database for PostgreSQL metrics

## Recovery Time Objectives (RTO)

| Scenario | Target RTO | Actual Performance |
|----------|------------|-------------------|
| Automatic Traffic Manager Failover | 2 minutes | ~90 seconds |
| Manual Failover (Script) | 15 minutes | 5-15 minutes |
| Complete Region Recovery | 30 minutes | 20-30 minutes |

## Recovery Point Objectives (RPO)

| Data Store | Target RPO | Replication Method |
|------------|------------|-------------------|
| PostgreSQL | 5 minutes | Streaming replication |
| Cosmos DB | 0 seconds | Multi-master writes |
| Redis Cache | N/A | Independent caches |
| Blob Storage | 15 minutes | GRS replication |

## Support and Escalation

**L1 - Operations Team:**
- Run health checks
- Monitor alerts
- Execute scripted failover

**L2 - Platform Team:**
- Investigate replication issues
- Manual intervention for complex failures
- Update failover procedures

**L3 - Engineering Team:**
- Code changes for resilience
- Infrastructure modifications
- Post-mortem analysis

**Emergency Contact:**
- Email: oncall@rideflow.com
- PagerDuty: rideflow-platform-oncall
- Slack: #rideflow-incidents

## Compliance and Audit

All failover operations are logged for audit purposes:
- Script execution logs: `./failover_*.log`
- Health check reports: `./health_report_*.txt`
- Replication verification: `./replication_verification_*.log`

Retain logs for minimum 1 year for compliance requirements.
