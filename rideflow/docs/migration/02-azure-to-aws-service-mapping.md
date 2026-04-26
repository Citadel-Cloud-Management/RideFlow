# Azure to AWS Service Mapping

## Cost-Optimized Migration Reference

---

## 1. Compute Services

### 1.1 Container Orchestration

| Azure Service | AWS Equivalent | Cost Optimization |
|---------------|----------------|-------------------|
| AKS (Azure Kubernetes Service) | EKS (Elastic Kubernetes Service) | Karpenter + Spot Instances (70% savings) |
| Standard_D2s_v3 | m6g.medium (Graviton) | ARM64 = 20% cheaper |
| Standard_D4s_v3 | m6g.large (Graviton) | ARM64 = 20% cheaper |
| Premium SSD | gp3 EBS | gp3 is 20% cheaper than gp2 |

**Migration Notes:**
- Enable multi-arch Docker builds (amd64 + arm64)
- Use Karpenter instead of Cluster Autoscaler
- Configure Spot interruption handling
- Use Bottlerocket OS for nodes (minimal, secure)

### 1.2 Container Registry

| Azure | AWS | Notes |
|-------|-----|-------|
| ACR (Azure Container Registry) | ECR (Elastic Container Registry) | ECR lifecycle policies for cost control |
| Premium SKU | Private ECR | Cross-region replication available |

**Cost Optimization:**
- Delete untagged images after 7 days
- Keep only last 10-50 images per tag
- Use ECR pull-through cache for public images

---

## 2. Database Services

### 2.1 PostgreSQL

| Azure | AWS | Cost Optimization |
|-------|-----|-------------------|
| Azure Database for PostgreSQL | Amazon RDS PostgreSQL | Reserved Instances (30-40% savings) |
| Flexible Server B_Standard_B2s | db.t4g.micro | Free tier eligible |
| GP_Standard_D2s_v3 | db.t4g.medium | Graviton (20% cheaper) |
| GP_Standard_D4s_v3 | db.r6g.large | Reserved capacity recommended |

**Migration Strategy:**
- Use AWS DMS for continuous replication
- Plan for ~24 hour parallel running period
- Test read replica promotion procedure

### 2.2 MongoDB (Cosmos DB)

| Azure | AWS | Notes |
|-------|-----|-------|
| Cosmos DB (MongoDB API) | Amazon DocumentDB | OR use self-managed MongoDB on EKS |
| 1000 RU/s | dc.r5.large | Consider on-demand capacity |
| 4000 RU/s | dc.r6g.xlarge | |

**Alternative:** Deploy MongoDB on EKS with Percona Operator for 50% cost savings.

### 2.3 Redis Cache

| Azure | AWS | Cost Optimization |
|-------|-----|-------------------|
| Azure Cache for Redis | Amazon ElastiCache | Reserved Nodes (30% savings) |
| Basic C1 | cache.t4g.micro | |
| Standard C2 | cache.t4g.small | |
| Premium P1 | cache.r6g.large | Cluster mode for HA |

---

## 3. Messaging & Queuing

### 3.1 Message Queues

| Azure | AWS | Cost Impact |
|-------|-----|-------------|
| Azure Service Bus (Premium) | Amazon SQS | **80% cost reduction** |
| ~$670/month | ~$50/month | |

**Migration Notes:**
- SQS is per-request pricing (no base cost)
- Use SQS FIFO for ordering guarantees
- Dead letter queues included at no extra cost

### 3.2 Event Streaming

| Azure | AWS | Notes |
|-------|-----|-------|
| Azure Event Hubs | Amazon MSK or Amazon Kinesis | |
| Standard (2 TU) | MSK Serverless | Pay per data |

**Recommendation:** Use MSK Serverless for Kafka compatibility, or Amazon Kinesis for simpler use cases.

---

## 4. Identity & Authentication

### 4.1 Identity Provider

| Azure | AWS | Notes |
|-------|-----|-------|
| Azure AD B2C | Amazon Cognito | MAU-based pricing |
| Custom policies | Lambda triggers | |
| Social identity | Social identity providers | |

**Cognito Pricing (us-east-1):**
- First 50,000 MAU: Free
- 50,001 - 100,000: $0.0055/MAU
- 100,001+: $0.0046/MAU

**Migration Steps:**
1. Configure Cognito User Pool with matching attributes
2. Set up social identity providers
3. Implement Lambda triggers for custom logic
4. Parallel running period for auth migration
5. Gradual user migration via password reset flow

---

## 5. Networking

### 5.1 Virtual Network

| Azure | AWS | Cost Notes |
|-------|-----|------------|
| VNet | VPC | Free |
| Subnet | Subnet | Free |
| NSG | Security Groups | Free |
| NAT Gateway | NAT Gateway | **$0.045/hr + data** |
| Application Gateway WAF | ALB + AWS WAF | |

**Cost Optimization:**
- Single NAT Gateway for non-prod (saves $90+/month)
- VPC Endpoints for S3/DynamoDB (free, reduces NAT traffic)
- Interface Endpoints for ECR/Logs (reduces NAT traffic)

### 5.2 Load Balancing

| Azure | AWS | Notes |
|-------|-----|-------|
| Application Gateway | ALB (Application Load Balancer) | Target tracking scaling |
| Standard Load Balancer | NLB (Network Load Balancer) | Cheaper if no L7 needed |

---

## 6. Storage

### 6.1 Object Storage

| Azure | AWS | Cost Optimization |
|-------|-----|-------------------|
| Blob Storage (Hot) | S3 Standard | S3 Intelligent-Tiering |
| Blob Storage (Cool) | S3 Standard-IA | |
| Blob Storage (Archive) | S3 Glacier Deep Archive | |

**Recommendations:**
- Enable S3 Intelligent-Tiering by default
- Lifecycle policies for log archival
- Delete incomplete multipart uploads

### 6.2 File Storage

| Azure | AWS | Notes |
|-------|-----|-------|
| Azure Files | EFS (Elastic File System) | EFS-IA for 92% cost reduction |
| Azure Managed Disks | EBS gp3 | gp3 is default recommendation |

---

## 7. Monitoring & Observability

### 7.1 Logging & Metrics

| Azure | AWS | Cost Optimization |
|-------|-----|-------------------|
| Azure Monitor | CloudWatch | Log class selection |
| Log Analytics | CloudWatch Logs | Infrequent Access class (50% off) |
| Application Insights | CloudWatch + X-Ray | Sampling rates |

**CloudWatch Cost Tips:**
- Use Infrequent Access log class for archives
- Reduce log retention in non-prod
- Use metric math instead of custom metrics
- Enable Container Insights selectively

### 7.2 Alerting

| Azure | AWS | Notes |
|-------|-----|-------|
| Azure Alerts | CloudWatch Alarms | |
| Action Groups | SNS Topics | |

---

## 8. Security

### 8.1 Secrets Management

| Azure | AWS | Notes |
|-------|-----|-------|
| Azure Key Vault | AWS Secrets Manager | $0.40/secret/month |
| Key Vault Keys | AWS KMS | Customer managed keys |
| Key Vault Certificates | ACM | Free public certificates |

### 8.2 Web Application Firewall

| Azure | AWS | Notes |
|-------|-----|-------|
| Azure WAF | AWS WAF | Managed rule groups available |
| Application Gateway WAF | ALB + WAF | |

---

## 9. CDN

| Azure | AWS | Notes |
|-------|-----|-------|
| Azure CDN | CloudFront | |
| Standard_Microsoft | Price Class 100 | North America & Europe only |
| Premium_Verizon | Price Class All | Global distribution |

**Cost Optimization:**
- Use Price Class 100/200 for non-global apps
- Enable caching for static assets
- Origin Shield for origin protection

---

## 10. CI/CD

| Azure | AWS / GitHub | Cost Impact |
|-------|--------------|-------------|
| Azure DevOps Pipelines | GitHub Actions | |
| Microsoft-hosted agents | GitHub-hosted runners | Free tier: 2,000 min/month |
| Self-hosted agents | Self-hosted on Spot EC2 | **70% savings** |

**Recommendation:**
- Use GitHub-hosted runners for most jobs
- Self-hosted Spot runners for heavy builds
- Arm64 runners for arm64 builds

---

## Cost Projection Summary

### Monthly Cost Comparison

| Environment | Azure | AWS (On-Demand) | AWS (Optimized) | Savings |
|-------------|-------|-----------------|-----------------|---------|
| Development | $268 | $220 | $150 | 44% |
| Staging | $886 | $700 | $500 | 44% |
| Production | $3,000 | $2,400 | $1,800 | 40% |
| **Total** | **$4,154** | **$3,320** | **$2,450** | **41%** |

### Optimization Breakdown

| Optimization | Monthly Savings |
|--------------|-----------------|
| Replace Service Bus with SQS | $600 |
| Graviton instances (20% off) | $300 |
| Spot instances (70% of workers) | $400 |
| Single NAT (non-prod) | $180 |
| Reserved capacity (prod) | $500 |
| Storage tiering | $100 |
| **Total Potential Savings** | **$2,080/month** |

---

## Migration Timeline

| Phase | Duration | Activities |
|-------|----------|------------|
| 1. Foundation | Week 1-2 | AWS Organization, SCPs, IAM, networking |
| 2. Dev Environment | Week 3-4 | Deploy to dev, functional testing |
| 3. Staging | Week 5-6 | Production-like testing, load tests |
| 4. Data Migration | Week 7 | Database migration with DMS |
| 5. Cutover | Week 8 | DNS cutover, parallel running |
| 6. Optimization | Week 9-10 | Reserved capacity, right-sizing |
| 7. Decommission | Week 11-12 | Azure resource cleanup |
