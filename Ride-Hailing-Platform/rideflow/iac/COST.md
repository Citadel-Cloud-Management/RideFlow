# RideFlow Cost Management Documentation

This document provides comprehensive cost management guidance for the RideFlow ride-hailing platform infrastructure on AWS, based on the actual Terraform configurations in the `cost-optimization` and `budgets` modules.

---

## Table of Contents

1. [Current Spend](#1-current-spend)
2. [Budget Configuration](#2-budget-configuration)
3. [Cost Allocation](#3-cost-allocation)
4. [Optimization Opportunities](#4-optimization-opportunities)
5. [Scaling Cost Projections](#5-scaling-cost-projections)
6. [Per-Environment Costs](#6-per-environment-costs)
7. [Data Transfer Costs](#7-data-transfer-costs)
8. [Third-Party Costs](#8-third-party-costs)
9. [Cost Alerts](#9-cost-alerts)
10. [FinOps Practices](#10-finops-practices)

---

## 1. Current Spend

### Service Category Breakdown

| Service Category | Description | Typical % of Total |
|------------------|-------------|-------------------|
| **Compute (EC2/EKS)** | EKS worker nodes, control plane, EC2 instances | 35-45% |
| **Database (RDS/ElastiCache/DynamoDB)** | PostgreSQL RDS, Redis clusters, DynamoDB tables | 25-30% |
| **Data Transfer** | Internet egress, cross-AZ, cross-region | 10-15% |
| **Storage (S3/EBS)** | Application data, logs, backups | 5-10% |
| **Lambda** | Serverless functions, event processing | 3-5% |
| **Networking (VPC/ALB)** | Load balancers, NAT Gateways, VPC endpoints | 5-8% |
| **Monitoring (CloudWatch)** | Logs, metrics, dashboards | 2-5% |
| **Other Services** | KMS, Secrets Manager, Route53, etc. | 2-5% |

### Services Tracked by Cost Optimization Module

The following services have dedicated CloudWatch log groups with cost-optimized retention:

```
- api-gateway
- auth-service
- user-service
- driver-service
- ride-service
- payment-service
- notification-service
- matching-service
- pricing-service
- ai-service
- analytics-service
```

### Cost Explorer Access

View detailed spend breakdown:
- AWS Console: https://console.aws.amazon.com/cost-management/home#/cost-explorer
- Cost Categories: `RideFlowWorkloadTier-{environment}`

---

## 2. Budget Configuration

### AWS Budgets Setup

The `budgets` module (`infrastructure/terraform/modules/budgets/main.tf`) configures comprehensive budget tracking.

#### Monthly Total Budget

```hcl
resource "aws_budgets_budget" "monthly_total" {
  name         = "${var.resource_prefix}-monthly-total"
  budget_type  = "COST"
  limit_amount = var.monthly_budget  # Configurable per environment
  limit_unit   = "USD"
  time_unit    = "MONTHLY"
}
```

**Notification Thresholds:**
| Threshold | Type | Action |
|-----------|------|--------|
| 50% | Forecasted | Email notification |
| 75% | Actual | Email + SNS notification |
| 90% | Actual | Email + SNS notification |
| 100% | Actual | Email + SNS notification |

#### Daily Budget (Anomaly Detection)

```hcl
daily_budget = monthly_budget / 30
```

**Spike Detection Thresholds:**
| Threshold | Type | Severity |
|-----------|------|----------|
| 150% | Actual | Warning - Daily spike detected |
| 200% | Actual | Critical - Major daily spike |

#### Service-Specific Budgets

| Budget | Services Covered | Purpose |
|--------|-----------------|---------|
| **Compute** | EC2, EKS | Monitor compute costs |
| **Database** | RDS, ElastiCache, DynamoDB | Track database expenses |
| **Data Transfer** | DataTransfer-Out-Bytes | Monitor egress costs |
| **Lambda** | AWS Lambda | Serverless cost tracking |

#### Usage-Based Budgets

| Budget | Unit | Purpose |
|--------|------|---------|
| **EC2 Hours** | Hours | Track compute usage |

### Budget Variables (Default Values)

```hcl
variable "monthly_budget" {
  default = 5000  # From cost-optimization module
}

variable "compute_budget" {
  default = 0  # Set per environment
}

variable "database_budget" {
  default = 0  # Set per environment
}

variable "data_transfer_budget" {
  default = 0  # Set per environment
}

variable "lambda_budget" {
  default = 0  # Set per environment
}
```

---

## 3. Cost Allocation

### Tagging Strategy

The cost optimization module enables AWS Cost Allocation Tags for granular cost tracking.

#### Active Cost Allocation Tags

```hcl
resource "aws_ce_cost_allocation_tag" "environment" {
  tag_key = "Environment"
  status  = "Active"
}

resource "aws_ce_cost_allocation_tag" "cost_center" {
  tag_key = "CostCenter"
  status  = "Active"
}

resource "aws_ce_cost_allocation_tag" "service" {
  tag_key = "Service"
  status  = "Active"
}

resource "aws_ce_cost_allocation_tag" "workload_tier" {
  tag_key = "WorkloadTier"
  status  = "Active"
}
```

#### Standard Tags Applied to All Resources

```hcl
cost_tags = {
  CostCenter    = "rideflow-cost-optimization"
  Environment   = var.environment  # dev, staging, prod
  ManagedBy     = "terraform"
  CostOptimized = "true"
}
```

### Workload Tier Cost Categories

The module creates Cost Categories for workload classification:

```hcl
resource "aws_ce_cost_category" "workload_tier" {
  name = "RideFlowWorkloadTier-${var.environment}"

  # Categories:
  # - Critical: Core ride-hailing services
  # - Standard: Supporting services
  # - AI-ML: Machine learning workloads
  # - Untagged: Resources without WorkloadTier tag
}
```

### Required Tags for All Resources

| Tag Key | Required | Purpose | Example Values |
|---------|----------|---------|----------------|
| `Environment` | Yes | Environment identification | `dev`, `staging`, `prod` |
| `CostCenter` | Yes | Cost tracking | `rideflow-api`, `rideflow-ml` |
| `Service` | Yes | Service identification | `ride-service`, `payment-service` |
| `WorkloadTier` | Yes | Workload classification | `critical`, `standard`, `ai-ml` |
| `ManagedBy` | Yes | IaC tracking | `terraform` |
| `Owner` | Recommended | Team ownership | `platform-team` |

---

## 4. Optimization Opportunities

### Reserved Instances

#### Recommendations (from cost-optimization module)

**RDS Reserved Instances:**
- Production: 1-year, All Upfront for primary database
- Consider Multi-AZ reserved for production databases

**ElastiCache Reserved Nodes:**
- 1-year reserved for production Redis clusters

**Review Console:**
https://console.aws.amazon.com/cost-management/home#/reservations/recommendations

### Savings Plans

#### Recommended Strategy

```
1. Start with No Upfront, 1-year Compute Savings Plans for predictable baseline
2. Use EC2 Instance Savings Plans for steady-state critical workloads
3. Reserve approximately 60-70% of baseline compute with Savings Plans
4. Use Spot Instances for variable/non-critical workloads (remaining 30-40%)
```

**Savings Plans Console:**
https://console.aws.amazon.com/cost-management/home#/savings-plans/recommendations

#### Savings Plans Coverage Budget

```hcl
resource "aws_budgets_budget" "savings_coverage" {
  budget_type       = "SAVINGS_PLANS_COVERAGE"
  limit_amount      = var.savings_coverage_threshold  # Default: 80%
  notification_type = "ACTUAL"
  # Alerts when coverage drops below threshold
}
```

#### RI Utilization Budget

```hcl
resource "aws_budgets_budget" "ri_utilization" {
  budget_type       = "RI_UTILIZATION"
  limit_amount      = var.ri_utilization_threshold  # Default: 80%
  # Alerts when RI utilization drops below threshold
}
```

### Spot Instances

**Recommended Workloads for Spot:**
- Non-critical batch processing
- Development/testing workloads
- Analytics jobs
- AI/ML training (with checkpointing)

**NOT Recommended for Spot:**
- Real-time ride matching service
- Payment processing
- Production databases

### S3 Lifecycle Optimization

The cost-optimization module configures automatic S3 tiering:

#### Logs Bucket Lifecycle

```hcl
# Transition timeline:
# Day 0-30:    STANDARD (frequent access)
# Day 30-90:  STANDARD_IA (infrequent access)
# Day 90+:    GLACIER (archival)
# Expiration: 365 days (prod) / 90 days (non-prod)
```

#### Backups Bucket Lifecycle

```hcl
# Transition timeline:
# Day 0-7:    STANDARD
# Day 7-30:   STANDARD_IA
# Day 30-90:  GLACIER
# Day 90+:    DEEP_ARCHIVE
# Expiration: 2555 days/7 years (prod) / 365 days (non-prod)
```

### CloudWatch Log Retention

| Log Type | Production | Non-Production |
|----------|------------|----------------|
| EKS Cluster | 30 days | 7 days |
| Application Services | 30 days | 7 days |
| Lambda Functions | 14 days | 3 days |

### AWS Compute Optimizer

Enabled via Terraform for right-sizing recommendations:

```hcl
resource "aws_compute_optimizer_enrollment_status" "main" {
  status                  = "Active"
  include_member_accounts = true
}
```

---

## 5. Scaling Cost Projections

### Cost Per 1,000 Users

| Component | Cost/1K Users/Month | Notes |
|-----------|---------------------|-------|
| **EKS Compute** | $150-200 | Scales with request volume |
| **RDS Database** | $80-120 | Scales with data/IOPS |
| **ElastiCache** | $40-60 | Session/cache data |
| **Data Transfer** | $30-50 | Mobile app traffic |
| **S3 Storage** | $10-20 | Ride history, images |
| **CloudWatch** | $10-15 | Logs and metrics |
| **Other** | $20-35 | ALB, Route53, etc. |
| **Total** | $340-500 | Per 1,000 MAU |

### Growth Projections

| Users (MAU) | Est. Monthly Cost | Key Scaling Points |
|-------------|-------------------|-------------------|
| 1,000 | $400-500 | Baseline setup |
| 10,000 | $3,500-4,500 | Add read replicas |
| 50,000 | $15,000-20,000 | Multi-AZ required |
| 100,000 | $30,000-40,000 | Consider Reserved Instances |
| 500,000 | $120,000-150,000 | Multi-region recommended |
| 1,000,000+ | $200,000+ | Enterprise optimization needed |

### Scaling Triggers and Cost Impact

| Trigger | Action | Cost Impact |
|---------|--------|-------------|
| CPU > 70% sustained | Add EKS nodes | +$50-100/node/month |
| DB connections > 80% | Scale RDS | +$100-500/month |
| Cache hit < 90% | Scale ElastiCache | +$50-150/month |
| Latency > 200ms | Add compute | Variable |

---

## 6. Per-Environment Costs

### Environment Sizing Guidelines

#### Development Environment

| Resource | Size | Est. Monthly Cost |
|----------|------|-------------------|
| EKS Nodes | 2x t3.medium | $60 |
| RDS | db.t3.small (single-AZ) | $25 |
| ElastiCache | cache.t3.micro | $12 |
| NAT Gateway | 1 (optional) | $32 |
| **Total** | | **$130-180** |

**Cost Optimizations Applied:**
- 7-day log retention
- 90-day log expiration
- Single-AZ deployments
- Spot instances where possible

#### Staging Environment

| Resource | Size | Est. Monthly Cost |
|----------|------|-------------------|
| EKS Nodes | 3x t3.large | $180 |
| RDS | db.t3.medium (single-AZ) | $50 |
| ElastiCache | cache.t3.small | $25 |
| NAT Gateway | 1 | $32 |
| **Total** | | **$290-350** |

**Cost Optimizations Applied:**
- 7-day log retention
- 90-day log expiration
- Production-like but scaled down

#### Production Environment

| Resource | Size | Est. Monthly Cost |
|----------|------|-------------------|
| EKS Nodes | 5x m5.xlarge (min) | $700 |
| RDS | db.r5.large (Multi-AZ) | $400 |
| ElastiCache | cache.r5.large cluster | $250 |
| NAT Gateway | 2 (HA) | $64 |
| ALB | Production | $25 |
| **Total** | | **$1,500-2,500** |

**Cost Optimizations Applied:**
- 30-day log retention
- 365-day log expiration
- 7-year backup retention
- Reserved Instances/Savings Plans recommended

### Environment Cost Comparison

```
Development  : ████                    ~$150/month
Staging      : ██████                  ~$320/month
Production   : ██████████████████████  ~$2,000+/month
```

---

## 7. Data Transfer Costs

### Data Transfer Budget

```hcl
resource "aws_budgets_budget" "data_transfer" {
  name         = "${var.resource_prefix}-data-transfer"
  budget_type  = "COST"
  limit_amount = var.data_transfer_budget

  cost_filter {
    name   = "UsageType"
    values = ["DataTransfer-Out-Bytes", "USE1-DataTransfer-Out-Bytes"]
  }

  # Alert at 75% threshold
}
```

### Data Transfer Pricing (us-east-1)

| Transfer Type | Cost | Notes |
|--------------|------|-------|
| **Internet Egress (first 10TB)** | $0.09/GB | Most expensive |
| **Internet Egress (10-50TB)** | $0.085/GB | Volume discount |
| **Internet Egress (50-150TB)** | $0.07/GB | Volume discount |
| **Cross-AZ** | $0.01/GB | Each direction |
| **Same AZ** | Free | Use AZ affinity |
| **S3 to CloudFront** | Free | Use CloudFront for static assets |
| **VPC Peering (same region)** | $0.01/GB | Each direction |
| **Cross-region** | $0.02/GB | Minimize cross-region calls |

### Cost Optimization Strategies

1. **Use CloudFront for Static Content**
   - Driver/rider app assets
   - Profile images
   - Map tiles (if self-hosted)

2. **Implement VPC Endpoints**
   - S3 Gateway Endpoint (free)
   - DynamoDB Gateway Endpoint (free)
   - Interface Endpoints for other services

3. **Optimize API Responses**
   - Enable compression (gzip)
   - Implement pagination
   - Use efficient serialization (Protocol Buffers)

4. **Regional Architecture**
   - Keep services in same region
   - Use same-AZ deployments where possible
   - Implement regional caching

### Estimated Monthly Data Transfer

| Source | Destination | Est. Volume | Est. Cost |
|--------|-------------|-------------|-----------|
| API to Mobile Apps | Internet | 500 GB | $45 |
| Inter-service | Cross-AZ | 200 GB | $4 |
| Database Replication | Cross-AZ | 50 GB | $1 |
| Logs to S3 | Same region | 100 GB | Free |
| **Total** | | | **~$50/month** |

---

## 8. Third-Party Costs

### Stripe Payment Processing

| Fee Type | Rate | Notes |
|----------|------|-------|
| **Card Processing** | 2.9% + $0.30 | Per successful charge |
| **International Cards** | +1% | Additional for non-US cards |
| **Currency Conversion** | +1% | If applicable |
| **Disputes/Chargebacks** | $15/dispute | Plus transaction reversal |
| **Refunds** | Original fee retained | No refund on processing fee |

**Estimated Cost per $1,000 in Transactions:**
- Domestic: ~$32
- International: ~$42

### Other External Services

| Service | Estimated Cost | Purpose |
|---------|---------------|---------|
| **Twilio (SMS/Voice)** | $0.0075/SMS | Notifications, 2FA |
| **SendGrid/SES (Email)** | $0.10/1K emails | Email notifications |
| **Google Maps API** | $7/1K requests | Geocoding, routing |
| **Firebase (Push)** | Free tier | Push notifications |
| **Datadog/New Relic** | $15-50/host | If used instead of CloudWatch |

### Third-Party Cost Projections

| Monthly Active Users | Stripe Fees* | SMS/Email | Maps API | Total External |
|---------------------|--------------|-----------|----------|----------------|
| 1,000 | $500 | $20 | $50 | ~$570 |
| 10,000 | $5,000 | $150 | $350 | ~$5,500 |
| 100,000 | $50,000 | $1,200 | $2,500 | ~$53,700 |

*Assuming $15 average ride value

---

## 9. Cost Alerts

### Alert Configuration

The `budgets` module configures comprehensive alerting via SNS:

```hcl
resource "aws_sns_topic" "budget_alerts" {
  name              = "${var.resource_prefix}-budget-alerts"
  kms_master_key_id = var.kms_key_id != "" ? var.kms_key_id : "alias/aws/sns"
}
```

### Alert Thresholds Summary

| Budget Type | Threshold | Alert Type | Action Required |
|-------------|-----------|------------|-----------------|
| Monthly Total | 50% forecast | Email | Review spending trends |
| Monthly Total | 75% actual | Email + SNS | Investigate anomalies |
| Monthly Total | 90% actual | Email + SNS | Cost review meeting |
| Monthly Total | 100% actual | Email + SNS | Immediate action required |
| Daily | 150% | Email + SNS | Investigate spike |
| Daily | 200% | Email + SNS | Critical - immediate review |
| Compute | 80% | Email + SNS | Review compute usage |
| Database | 80% | Email + SNS | Review database scaling |
| Data Transfer | 75% | Email + SNS | Investigate traffic patterns |
| Savings Coverage | Below 80% | Email + SNS | Review Savings Plans |
| RI Utilization | Below 80% | Email + SNS | Optimize RI usage |

### Cost Anomaly Detection

```hcl
resource "aws_ce_anomaly_monitor" "service" {
  name              = "rideflow-service-anomaly-monitor-${var.environment}"
  monitor_type      = "DIMENSIONAL"
  monitor_dimension = "SERVICE"
}

resource "aws_ce_anomaly_subscription" "alerts" {
  frequency = "DAILY"  # Options: DAILY, IMMEDIATE, WEEKLY

  threshold_expression {
    dimension {
      key           = "ANOMALY_TOTAL_IMPACT_PERCENTAGE"
      values        = [var.cost_anomaly_threshold_percentage]  # Default: 10%
      match_options = ["GREATER_THAN_OR_EQUAL"]
    }
  }
}
```

### Auto-Remediation (Optional)

```hcl
resource "aws_budgets_budget_action" "stop_ec2" {
  count = var.enable_auto_remediation ? 1 : 0

  action_type        = "RUN_SSM_DOCUMENTS"
  approval_model     = "AUTOMATIC"

  action_threshold {
    action_threshold_type  = "PERCENTAGE"
    action_threshold_value = var.auto_remediation_threshold  # Default: 100%
  }

  definition {
    ssm_action_definition {
      action_sub_type = "STOP_EC2_INSTANCES"
      instance_ids    = var.remediation_ec2_instances
    }
  }
}
```

### Alert Response Procedures

| Alert Level | Response Time | Actions |
|-------------|---------------|---------|
| 50% Forecast | 1 week | Review trends, adjust forecasts |
| 75% Actual | 48 hours | Identify cost drivers, optimize |
| 90% Actual | 24 hours | Emergency cost review, scale down non-critical |
| 100% Actual | Immediate | Escalate, emergency budget or scale down |
| Daily 150%+ | 4 hours | Investigate anomaly source |
| Daily 200%+ | 1 hour | Potential security incident, immediate action |

---

## 10. FinOps Practices

### Regular Review Cadence

| Review Type | Frequency | Participants | Focus Areas |
|-------------|-----------|--------------|-------------|
| **Daily Cost Check** | Daily | On-call engineer | Anomaly detection, spike investigation |
| **Weekly Cost Review** | Weekly | Engineering leads | Service-level costs, optimization opportunities |
| **Monthly Cost Analysis** | Monthly | FinOps team, management | Budget vs. actual, forecasting |
| **Quarterly Business Review** | Quarterly | Executive team | Strategic cost decisions, capacity planning |

### Weekly Review Checklist

- [ ] Review AWS Cost Explorer for past 7 days
- [ ] Check for untagged resources
- [ ] Review Compute Optimizer recommendations
- [ ] Check Savings Plans/RI coverage
- [ ] Verify budget alert thresholds
- [ ] Review data transfer patterns
- [ ] Check for idle resources

### Monthly Review Checklist

- [ ] Full cost breakdown by service and environment
- [ ] Review and update budget allocations
- [ ] Analyze cost trends and projections
- [ ] Review Savings Plans recommendations
- [ ] Check Reserved Instance utilization
- [ ] Right-sizing analysis
- [ ] Storage tier optimization review
- [ ] Update cost allocation tags

### Optimization Processes

#### 1. Right-Sizing Process

```
1. Enable Compute Optimizer (configured in Terraform)
2. Review recommendations weekly
3. Test changes in staging first
4. Apply during maintenance windows
5. Monitor performance post-change
```

#### 2. Resource Cleanup Process

```
1. Run weekly cleanup scripts
2. Identify idle resources (CPU < 5% for 7 days)
3. Check for orphaned EBS volumes
4. Review unused Elastic IPs
5. Clean old snapshots (beyond retention policy)
6. Remove unused security groups
```

#### 3. Tagging Compliance

```
1. Run tagging compliance report weekly
2. Set up AWS Config rules for required tags
3. Block untagged resource creation (via SCPs)
4. Auto-remediate missing tags where possible
5. Report on tagging compliance monthly
```

### Cost Optimization Tools

| Tool | Purpose | Access |
|------|---------|--------|
| AWS Cost Explorer | Cost analysis | Console |
| AWS Budgets | Budget tracking | Console/API |
| AWS Compute Optimizer | Right-sizing | Console |
| AWS Trusted Advisor | Optimization checks | Console (Business/Enterprise) |
| Cost Anomaly Detection | Anomaly alerts | Configured via Terraform |
| AWS Cost & Usage Report | Detailed billing | S3 export |

### Key Performance Indicators (KPIs)

| KPI | Target | Measurement |
|-----|--------|-------------|
| Budget Variance | < 10% | (Actual - Budget) / Budget |
| Savings Plans Coverage | > 70% | Covered spend / Total spend |
| RI Utilization | > 80% | Used RI hours / Purchased RI hours |
| Cost per Ride | Decreasing | Total cost / Completed rides |
| Cost per User | Stable/Decreasing | Total cost / Active users |
| Untagged Resources | < 5% | Untagged cost / Total cost |

### Terraform Module Usage

#### Cost Optimization Module

```hcl
module "cost_optimization" {
  source = "./modules/cost-optimization"

  environment                       = var.environment
  aws_account_id                   = data.aws_caller_identity.current.account_id
  logs_bucket_id                   = module.storage.logs_bucket_id
  backups_bucket_id                = module.storage.backups_bucket_id
  cost_alert_sns_topic_arn         = module.budgets.alerts_sns_topic_arn
  cost_anomaly_threshold_percentage = "10"
  monthly_budget_amount            = "5000"
  budget_alert_emails              = var.alert_emails

  tags = var.tags
}
```

#### Budgets Module

```hcl
module "budgets" {
  source = "./modules/budgets"

  resource_prefix = "rideflow-${var.environment}"
  environment     = var.environment

  # Budget amounts
  monthly_budget       = 5000
  compute_budget       = 2000
  database_budget      = 1500
  data_transfer_budget = 500
  lambda_budget        = 200

  # Alerts
  alert_emails = ["platform-team@company.com", "finops@company.com"]

  # Savings/RI monitoring
  enable_savings_coverage_budget = true
  savings_coverage_threshold     = 80
  enable_ri_utilization_budget   = true
  ri_utilization_threshold       = 80

  # Anomaly detection
  anomaly_threshold_amount  = 100
  anomaly_alert_frequency   = "DAILY"

  tags = var.tags
}
```

---

## Appendix: Quick Reference

### Important AWS Console Links

- Cost Explorer: https://console.aws.amazon.com/cost-management/home#/cost-explorer
- Budgets: https://console.aws.amazon.com/billing/home#/budgets
- Savings Plans: https://console.aws.amazon.com/cost-management/home#/savings-plans
- Reserved Instances: https://console.aws.amazon.com/ec2/v2/home#ReservedInstances
- Compute Optimizer: https://console.aws.amazon.com/compute-optimizer/home

### Emergency Cost Reduction Actions

1. **Immediate (minutes):**
   - Stop non-production environments
   - Disable auto-scaling scale-out
   - Enable auto-remediation actions

2. **Short-term (hours):**
   - Scale down non-critical services
   - Reduce log retention
   - Delete unused resources

3. **Medium-term (days):**
   - Implement Spot instances for batch workloads
   - Right-size over-provisioned resources
   - Optimize data transfer patterns

### Contact Information

- **FinOps Team:** finops@company.com
- **Platform Team:** platform-team@company.com
- **On-call:** Check PagerDuty rotation

---

*Last Updated: 2024*
*Maintained by: Platform Engineering Team*
*Related Terraform Modules: `modules/cost-optimization`, `modules/budgets`*
