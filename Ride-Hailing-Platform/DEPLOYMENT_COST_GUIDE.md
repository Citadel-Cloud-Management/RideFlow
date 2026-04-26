# RideFlow AWS Deployment Cost Guide

## Resource Efficiency Strategy

**Principle**: All resources remain OFF until fully needed for deployment and going live. This minimizes unnecessary resource usage and reduces costs.

---

## Current State (Development Phase)

### Active Resources (Low/No Cost)
| Resource | Status | Monthly Cost |
|----------|--------|--------------|
| S3 Terraform State | ✅ Active | ~$0.02 |
| DynamoDB Locks | ✅ Active | ~$0 (on-demand) |
| ECR Repositories (21) | ✅ Active | $0 (no images yet) |
| S3 Pipeline Artifacts | ✅ Active | ~$0.02 |
| CodeStar Connection | ✅ Created | $0 |

### Inactive Resources (High Cost - Deploy Only When Needed)
| Resource | Status | Monthly Cost (if active) |
|----------|--------|--------------------------|
| EKS Cluster | ❌ NOT DEPLOYED | ~$73/month (control plane) |
| EKS Node Groups | ❌ NOT DEPLOYED | ~$100-500/month |
| RDS PostgreSQL | ❌ NOT DEPLOYED | ~$15-200/month |
| DocumentDB | ❌ NOT DEPLOYED | ~$60-300/month |
| ElastiCache Redis | ❌ NOT DEPLOYED | ~$12-100/month |
| NAT Gateway | ❌ NOT DEPLOYED | ~$45/month |
| ALB | ❌ NOT DEPLOYED | ~$22/month |

---

## Phase 1: CI Only (Current)

Deploy CodePipeline for CI builds only:
```bash
# Pay-per-build pricing: $0.005 per build minute
cd infrastructure/terraform
terraform apply -target=module.cicd -var="enable_eks=false"
```

**Cost**: ~$1-5/month for typical development

---

## Phase 2: Staging Environment

When ready for integration testing:
```bash
# Deploy minimal staging environment
terraform apply -var-file=environments/staging.tfvars \
  -var="eks_node_min=1" \
  -var="eks_node_max=2" \
  -var="rds_instance_class=db.t3.micro" \
  -var="elasticache_node_type=cache.t3.micro"
```

**Cost**: ~$150-200/month

---

## Phase 3: Production Environment

When ready to go live:
```bash
# Deploy full production
terraform apply -var-file=environments/prod.tfvars
```

**Cost**: ~$500-1500/month (depends on scale)

---

## Cost Optimization Features Implemented

### 1. Scale-to-Zero (AI Services)
- AI/ML services use KEDA for scale-to-zero
- Lambda functions for inference (pay-per-request)
- No idle compute costs

### 2. Spot Instances (60-90% savings)
```hcl
# Already configured in Terraform
use_spot_instances = true
spot_instance_pools = 3
```

### 3. Aurora Serverless v2 (Variable workloads)
- Auto-scales from 0.5 to 64 ACUs
- Auto-pause during off-hours (dev/staging)

### 4. Graviton/ARM64 Nodes (40% cheaper)
```hcl
# Already configured
graviton_enabled = true
```

### 5. Resource Cleanup Automation
- ECR: Keep last 10 images only
- S3: Glacier after 90 days, delete after 365
- CloudWatch: 30-day retention (prod), 7-day (dev)

---

## Deployment Commands

### Complete GitHub Connection (Required First)
1. Go to AWS Console → CodePipeline → Settings → Connections
2. Find "rideflow-github" connection
3. Click "Update pending connection"
4. Authorize GitHub access
5. Select repository: `oks-citadel/Ride-Hailing-Platform`

### Deploy CI Pipeline Only
```bash
cd rideflow/infrastructure/terraform
terraform init -backend-config="bucket=rideflow-terraform-state-992382449461"
terraform apply -var="enable_eks=false" -var="enable_rds=false"
```

### Deploy Staging (When Needed)
```bash
terraform apply -var-file=environments/staging.tfvars
```

### Deploy Production (When Ready)
```bash
terraform apply -var-file=environments/prod.tfvars
```

---

## Cost Monitoring

### Set Up Budget Alerts
Already configured to alert at:
- 80% of monthly budget
- 100% of monthly budget

### View Current Costs
```bash
aws ce get-cost-and-usage \
  --time-period Start=2024-01-01,End=2024-01-31 \
  --granularity MONTHLY \
  --metrics "BlendedCost" \
  --filter '{"Tags":{"Key":"Project","Values":["RideFlow"]}}'
```

---

## AWS Resources Summary

| Resource | ARN/ID |
|----------|--------|
| AWS Account | 992382449461 |
| Region | us-east-1 |
| Terraform State Bucket | rideflow-terraform-state-992382449461 |
| DynamoDB Lock Table | rideflow-terraform-locks |
| ECR Registry | 992382449461.dkr.ecr.us-east-1.amazonaws.com |
| CodeStar Connection | arn:aws:codestar-connections:us-east-1:992382449461:connection/33efb928-31b8-4af6-b5a6-1dafafe7c8e9 |
| Pipeline Artifacts Bucket | rideflow-codepipeline-artifacts-992382449461 |
| GitHub Repository | https://github.com/oks-citadel/Ride-Hailing-Platform |

---

## Next Steps

1. **Complete GitHub Connection** - Required for CI/CD
2. **Build Docker Images** - Push to ECR when code is ready
3. **Deploy Staging** - When ready for integration testing
4. **Deploy Production** - When ready to go live

**Remember**: Only deploy resources when actually needed!
