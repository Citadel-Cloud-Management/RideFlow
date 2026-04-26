# Azure to AWS Migration Runbook

## RideFlow Platform Migration Procedures

---

## Pre-Migration Checklist

### Access & Permissions

- [ ] AWS Organization `o-14wy6xb785` access verified
- [ ] ClaudeMigrationRole created in all accounts
- [ ] GitHub Actions OIDC provider configured
- [ ] Terraform state bucket and DynamoDB table created
- [ ] Infracost API key configured

### Documentation

- [ ] Azure resource inventory complete
- [ ] Azure cost baseline documented
- [ ] Service mapping finalized
- [ ] DNS cutover plan approved
- [ ] Rollback procedures documented

### Technical Preparation

- [ ] Docker images building for ARM64 + AMD64
- [ ] Environment variables mapped
- [ ] Secrets inventory complete
- [ ] Database schema compatibility verified

---

## Phase 1: AWS Foundation (Days 1-5)

### Step 1.1: Apply Organization Configuration

```bash
cd infrastructure/terraform-aws/organization

# Initialize Terraform
terraform init

# Plan organization changes
terraform plan -out=org.tfplan

# Apply SCPs and OUs
terraform apply org.tfplan
```

**Verification:**
```bash
# Verify OUs created
aws organizations list-organizational-units-for-parent \
  --parent-id r-xxxx

# Verify SCPs attached
aws organizations list-policies-for-target \
  --target-id ou-xxxx-xxxxxxxx \
  --filter SERVICE_CONTROL_POLICY
```

### Step 1.2: Configure IAM Roles

```bash
# Apply IAM configuration
cd infrastructure/terraform-aws/organization
terraform apply -target=aws_iam_role.claude_migration
```

### Step 1.3: Create Terraform State Backend

```bash
# Create S3 bucket for state
aws s3api create-bucket \
  --bucket rideflow-terraform-state \
  --region us-east-1

# Enable versioning
aws s3api put-bucket-versioning \
  --bucket rideflow-terraform-state \
  --versioning-configuration Status=Enabled

# Enable encryption
aws s3api put-bucket-encryption \
  --bucket rideflow-terraform-state \
  --server-side-encryption-configuration '{
    "Rules": [{"ApplyServerSideEncryptionByDefault": {"SSEAlgorithm": "aws:kms"}}]
  }'

# Create DynamoDB table for locking
aws dynamodb create-table \
  --table-name rideflow-terraform-locks \
  --attribute-definitions AttributeName=LockID,AttributeType=S \
  --key-schema AttributeName=LockID,KeyType=HASH \
  --billing-mode PAY_PER_REQUEST
```

---

## Phase 2: Development Environment (Days 6-12)

### Step 2.1: Deploy Dev Infrastructure

```bash
cd infrastructure/terraform-aws

# Initialize with dev backend
terraform init -backend-config="key=env/dev/terraform.tfstate"

# Plan dev environment
terraform plan \
  -var-file="environments/dev/terraform.tfvars" \
  -out=dev.tfplan

# Apply (auto-approved in dev)
terraform apply dev.tfplan
```

### Step 2.2: Configure kubectl

```bash
aws eks update-kubeconfig \
  --name rideflow-dev-cluster \
  --region us-east-1
```

### Step 2.3: Deploy Base Kubernetes Resources

```bash
cd infrastructure/kubernetes-aws/overlays/dev

# Apply namespace and base resources
kubectl apply -k .

# Verify pods are running
kubectl get pods -n rideflow
```

### Step 2.4: Test Application Deployment

```bash
# Trigger GitHub Actions workflow
gh workflow run cd-aws.yml -f environment=dev

# Monitor deployment
kubectl rollout status deployment/api-gateway -n rideflow
```

### Step 2.5: Run Functional Tests

```bash
# Port forward to test locally
kubectl port-forward svc/api-gateway 3000:3000 -n rideflow

# Run test suite
curl http://localhost:3000/health
```

---

## Phase 3: Staging Environment (Days 13-20)

### Step 3.1: Deploy Staging Infrastructure

```bash
cd infrastructure/terraform-aws

terraform workspace select staging || terraform workspace new staging

terraform plan \
  -var-file="environments/staging/terraform.tfvars" \
  -out=staging.tfplan

# Review plan carefully before applying
terraform apply staging.tfplan
```

### Step 3.2: Data Migration Test

```bash
# Create DMS replication instance
aws dms create-replication-instance \
  --replication-instance-identifier rideflow-staging-dms \
  --replication-instance-class dms.t3.medium \
  --allocated-storage 50

# Create source endpoint (Azure PostgreSQL)
aws dms create-endpoint \
  --endpoint-identifier azure-source \
  --endpoint-type source \
  --engine-name postgres \
  --server-name <azure-postgres-host> \
  --port 5432 \
  --username <username> \
  --password <password> \
  --database-name rideflow

# Create target endpoint (AWS RDS)
aws dms create-endpoint \
  --endpoint-identifier aws-target \
  --endpoint-type target \
  --engine-name postgres \
  --server-name <rds-endpoint> \
  --port 5432 \
  --username <username> \
  --password <password> \
  --database-name rideflow
```

### Step 3.3: Load Testing

```bash
# Run k6 load tests against staging
k6 run tests/load/staging-load-test.js

# Monitor metrics
kubectl top pods -n rideflow
```

### Step 3.4: Verify Cost Projections

```bash
# Check actual costs after 1 week
aws ce get-cost-and-usage \
  --time-period Start=2024-01-01,End=2024-01-07 \
  --granularity DAILY \
  --metrics UnblendedCost \
  --filter '{"Tags":{"Key":"Environment","Values":["staging"]}}'
```

---

## Phase 4: Production Preparation (Days 21-25)

### Step 4.1: Deploy Production Infrastructure

```bash
cd infrastructure/terraform-aws

terraform workspace select prod || terraform workspace new prod

terraform plan \
  -var-file="environments/prod/terraform.tfvars" \
  -out=prod.tfplan

# REQUIRES MANUAL APPROVAL
# Review the plan with the team before proceeding
```

### Step 4.2: Configure Production DMS

```bash
# Set up continuous replication from Azure to AWS
aws dms create-replication-task \
  --replication-task-identifier rideflow-prod-migration \
  --source-endpoint-arn <source-arn> \
  --target-endpoint-arn <target-arn> \
  --replication-instance-arn <instance-arn> \
  --migration-type cdc \
  --table-mappings file://table-mappings.json
```

### Step 4.3: Secrets Migration

```bash
# Export secrets from Azure Key Vault
az keyvault secret list --vault-name rideflow-prod-kv

# Import to AWS Secrets Manager
for secret in $(az keyvault secret list --vault-name rideflow-prod-kv --query '[].name' -o tsv); do
  value=$(az keyvault secret show --vault-name rideflow-prod-kv --name $secret --query 'value' -o tsv)
  aws secretsmanager create-secret \
    --name "rideflow-prod/$secret" \
    --secret-string "$value"
done
```

---

## Phase 5: DNS Cutover (Day 26)

### Pre-Cutover Checklist

- [ ] All data replicated and validated
- [ ] Production EKS cluster healthy
- [ ] All services passing health checks
- [ ] SSL certificates provisioned
- [ ] CloudFront distribution active
- [ ] Rollback procedure tested

### Step 5.1: Configure Route 53

```bash
# Create hosted zone if needed
aws route53 create-hosted-zone \
  --name rideflow.io \
  --caller-reference $(date +%s)

# Get CloudFront distribution domain
CF_DOMAIN=$(aws cloudfront list-distributions \
  --query 'DistributionList.Items[?Comment==`rideflow-prod`].DomainName' \
  --output text)
```

### Step 5.2: Weighted Routing Cutover

```bash
# Phase 1: 5% to AWS
aws route53 change-resource-record-sets \
  --hosted-zone-id Z1234567890 \
  --change-batch '{
    "Changes": [{
      "Action": "UPSERT",
      "ResourceRecordSet": {
        "Name": "api.rideflow.io",
        "Type": "A",
        "SetIdentifier": "aws",
        "Weight": 5,
        "AliasTarget": {
          "HostedZoneId": "Z2FDTNDATAQYW2",
          "DNSName": "'$CF_DOMAIN'",
          "EvaluateTargetHealth": true
        }
      }
    }]
  }'

# Monitor for 15-30 minutes
watch -n 30 'curl -s https://api.rideflow.io/health | jq'

# Phase 2: 25% to AWS
# ... update weight to 25

# Phase 3: 50% to AWS
# ... update weight to 50

# Phase 4: 100% to AWS
# ... update weight to 100, remove Azure record
```

### Step 5.3: Rollback Procedure

If issues are detected:

```bash
# Immediate rollback - set AWS weight to 0
aws route53 change-resource-record-sets \
  --hosted-zone-id Z1234567890 \
  --change-batch '{
    "Changes": [{
      "Action": "UPSERT",
      "ResourceRecordSet": {
        "Name": "api.rideflow.io",
        "Type": "A",
        "SetIdentifier": "aws",
        "Weight": 0,
        ...
      }
    }]
  }'
```

### Rollback Thresholds

Trigger rollback if ANY of the following occur:
- 5xx error rate > 0.5% for 5 minutes
- p95 latency increase > 30% for 10 minutes
- Auth success rate drops > 1%
- Database error rate > 0.1%
- Cost anomaly alert triggered

---

## Phase 6: Post-Migration (Days 27-35)

### Step 6.1: Verify Production Stability

```bash
# Monitor for 7 days
# Check CloudWatch dashboards
# Review cost reports
# Validate all integrations
```

### Step 6.2: Stop Azure DMS Replication

```bash
aws dms stop-replication-task \
  --replication-task-arn <task-arn>
```

### Step 6.3: Right-Size Resources

```bash
# Analyze actual utilization
aws ce get-rightsizing-recommendation \
  --service "AmazonEC2"

# Apply rightsizing recommendations
```

### Step 6.4: Purchase Reserved Capacity

After 2 weeks of stable production:

```bash
# Review Savings Plans recommendations
aws ce get-savings-plans-purchase-recommendation \
  --savings-plans-type COMPUTE_SP \
  --term-in-years ONE_YEAR \
  --payment-option NO_UPFRONT

# Purchase Reserved Instances for RDS
aws rds purchase-reserved-db-instances-offering \
  --reserved-db-instances-offering-id <offering-id> \
  --db-instance-count 1
```

---

## Phase 7: Azure Decommissioning (Days 36-42)

### Step 7.1: Pre-Decommission Verification

```bash
# Verify no traffic to Azure
# Check Azure Monitor for any remaining connections
az monitor metrics list \
  --resource <azure-resource-id> \
  --metric "NetworkIn,NetworkOut"
```

### Step 7.2: Archive Logs and Backups

```bash
# Download Azure logs to S3 Glacier
azcopy copy \
  "https://rideflowlogs.blob.core.windows.net/logs" \
  "https://rideflow-archives.s3.amazonaws.com/azure-logs" \
  --recursive

# Set Glacier Deep Archive storage class
aws s3 cp s3://rideflow-archives/azure-logs s3://rideflow-archives/azure-logs \
  --storage-class DEEP_ARCHIVE \
  --recursive
```

### Step 7.3: Remove Resources

```bash
# Delete AKS cluster
az aks delete \
  --name rideflow-prod-aks \
  --resource-group rideflow-prod-rg \
  --yes

# Delete databases (after final backup)
az postgres flexible-server delete \
  --name rideflow-prod-postgres \
  --resource-group rideflow-prod-rg \
  --yes

# Delete remaining resources
az group delete \
  --name rideflow-prod-rg \
  --yes
```

### Step 7.4: Cancel Azure Reservations

Contact Azure support to cancel any remaining reservations.

### Step 7.5: Final Cost Report

Generate final comparison report:

| Category | Azure (Final Month) | AWS (First Month) | Savings |
|----------|---------------------|-------------------|---------|
| Compute  | $X,XXX | $X,XXX | XX% |
| Database | $X,XXX | $X,XXX | XX% |
| Storage  | $X,XXX | $X,XXX | XX% |
| **Total**| **$X,XXX** | **$X,XXX** | **XX%** |

---

## Emergency Contacts

| Role | Contact |
|------|---------|
| Platform Lead | [email] |
| SRE On-Call | [pager] |
| AWS Support | Enterprise Support |
| Security | [email] |

---

## Appendix: Useful Commands

### EKS Commands

```bash
# Get cluster info
aws eks describe-cluster --name rideflow-prod-cluster

# Update kubeconfig
aws eks update-kubeconfig --name rideflow-prod-cluster

# Get nodes
kubectl get nodes -o wide

# Get pod logs
kubectl logs -f deployment/api-gateway -n rideflow
```

### RDS Commands

```bash
# Get RDS status
aws rds describe-db-instances \
  --db-instance-identifier rideflow-prod-postgres

# Create snapshot
aws rds create-db-snapshot \
  --db-instance-identifier rideflow-prod-postgres \
  --db-snapshot-identifier rideflow-prod-$(date +%Y%m%d)
```

### Cost Commands

```bash
# Get current month costs
aws ce get-cost-and-usage \
  --time-period Start=$(date -d '1 month ago' +%Y-%m-01),End=$(date +%Y-%m-%d) \
  --granularity MONTHLY \
  --metrics UnblendedCost

# Get cost forecast
aws ce get-cost-forecast \
  --time-period Start=$(date +%Y-%m-%d),End=$(date -d '1 month' +%Y-%m-%d) \
  --granularity MONTHLY \
  --metric UNBLENDED_COST
```
