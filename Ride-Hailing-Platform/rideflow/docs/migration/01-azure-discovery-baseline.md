# Azure Discovery & Cost Baseline Report

**Generated:** 2025-12-30
**Migration Target:** AWS Organization `o-14wy6xb785`

## Executive Summary

This document captures the current Azure infrastructure state for RideFlow platform migration to AWS.

---

## 1. Current Azure Resource Inventory

### 1.1 Resource Groups

| Resource Group | Environment | Region | Purpose |
|----------------|-------------|--------|---------|
| `rideflow-dev-rg` | Development | East US | Dev workloads |
| `rideflow-staging-rg` | Staging | East US | Pre-production |
| `rideflow-prod-rg` | Production | East US | Production workloads |
| `rideflow-tfstate` | Shared | East US | Terraform state storage |

### 1.2 Compute Resources (AKS)

| Cluster | Environment | Node Size | Node Count | Auto-Scale |
|---------|-------------|-----------|------------|------------|
| `rideflow-dev-aks` | Dev | Standard_D2s_v3 | 2 | 2-5 nodes |
| `rideflow-staging-aks` | Staging | Standard_D4s_v3 | 3 | 3-7 nodes |
| `rideflow-prod-aks` | Prod | Standard_D4s_v3 | 3 | 3-10 nodes |

**Kubernetes Version:** 1.28

### 1.3 Database Resources

| Service | Type | Environment | SKU | Storage |
|---------|------|-------------|-----|---------|
| PostgreSQL | Azure Database Flexible | Dev | B_Standard_B2s | 32 GB |
| PostgreSQL | Azure Database Flexible | Staging | GP_Standard_D2s_v3 | 64 GB |
| PostgreSQL | Azure Database Flexible | Prod | GP_Standard_D4s_v3 | 128 GB |
| Cosmos DB | MongoDB API | Dev | 1000 RU/s | Auto |
| Cosmos DB | MongoDB API | Staging | 2000 RU/s | Auto |
| Cosmos DB | MongoDB API | Prod | 4000 RU/s | Auto |

### 1.4 Cache Resources (Redis)

| Cache | Environment | SKU | Capacity | Clustering |
|-------|-------------|-----|----------|------------|
| `rideflow-dev-redis` | Dev | Basic C1 | 1 GB | No |
| `rideflow-staging-redis` | Staging | Standard C2 | 6 GB | No |
| `rideflow-prod-redis` | Prod | Premium P1 | 6 GB | Yes |

### 1.5 Messaging Resources

| Service | Type | Environment | SKU |
|---------|------|-------------|-----|
| Service Bus | Namespace | Dev | Standard |
| Service Bus | Namespace | Staging | Standard |
| Service Bus | Namespace | Prod | Premium |
| Event Hubs | Namespace | Dev | Basic (1 TU) |
| Event Hubs | Namespace | Staging | Standard (2 TU) |
| Event Hubs | Namespace | Prod | Standard (4 TU) |

### 1.6 Container Registry

| Registry | SKU | Geo-Replication |
|----------|-----|-----------------|
| `rideflowacr` | Premium | Enabled (East US, West US 2) |

### 1.7 Networking

| Resource | Configuration |
|----------|---------------|
| VNet Address Space | 10.0.0.0/16 |
| AKS Subnet | 10.0.0.0/20 |
| Database Subnet | 10.0.16.0/24 |
| Cache Subnet | 10.0.17.0/24 |
| App Gateway Subnet | 10.0.18.0/24 |

### 1.8 Security Resources

| Resource | Configuration |
|----------|---------------|
| Key Vault | Per environment, soft-delete enabled |
| Azure AD B2C | Authentication provider |
| Application Gateway | WAF v2 enabled |

---

## 2. Application Services Inventory

### 2.1 Microservices (16 Services)

| Service | Port | Database | Cache | Message Queue |
|---------|------|----------|-------|---------------|
| api-gateway | 3000 | - | Redis | - |
| auth-service | 3001 | PostgreSQL | Redis | - |
| user-service | 3002 | PostgreSQL | Redis | Kafka |
| driver-service | 3003 | PostgreSQL | Redis | Kafka |
| ride-service | 3010 | PostgreSQL | Redis | Kafka |
| payment-service | 3006 | PostgreSQL | Redis | Kafka |
| notification-service | 3005 | PostgreSQL | Redis | Kafka |
| pricing-service | 3005 | PostgreSQL | Redis | - |
| matching-service | 3007 | PostgreSQL | Redis | Kafka |
| loyalty-service | 3012 | PostgreSQL | Redis | - |
| safety-service | 3014 | PostgreSQL | Redis | - |
| subscription-service | 3008 | PostgreSQL | Redis | - |
| negotiation-service | 3011 | PostgreSQL | Redis | Kafka |
| admin-service | 3013 | PostgreSQL | Redis | - |
| ai-service | 3015 | MongoDB | Redis | Kafka |
| web-app | 3000 | - | - | - |

---

## 3. Estimated Azure Monthly Costs

### 3.1 Development Environment

| Service | Estimated Monthly Cost |
|---------|----------------------|
| AKS (2 nodes D2s_v3) | $140 |
| PostgreSQL (B2s, 32GB) | $25 |
| Cosmos DB (1000 RU/s) | $58 |
| Redis Cache (Basic C1) | $16 |
| Service Bus (Standard) | $10 |
| Event Hubs (Basic 1TU) | $11 |
| ACR (shared) | $5 |
| Key Vault | $3 |
| **Dev Total** | **~$268/month** |

### 3.2 Staging Environment

| Service | Estimated Monthly Cost |
|---------|----------------------|
| AKS (3 nodes D4s_v3) | $420 |
| PostgreSQL (D2s_v3, 64GB) | $200 |
| Cosmos DB (2000 RU/s) | $116 |
| Redis Cache (Standard C2) | $80 |
| Service Bus (Standard) | $10 |
| Event Hubs (Standard 2TU) | $45 |
| ACR (shared) | $10 |
| Key Vault | $5 |
| **Staging Total** | **~$886/month** |

### 3.3 Production Environment

| Service | Estimated Monthly Cost |
|---------|----------------------|
| AKS (3-10 nodes D4s_v3) | $420-$1,400 |
| PostgreSQL (D4s_v3, 128GB) | $400 |
| Cosmos DB (4000 RU/s) | $233 |
| Redis Cache (Premium P1) | $200 |
| Service Bus (Premium) | $670 |
| Event Hubs (Standard 4TU) | $90 |
| ACR (Premium, geo-rep) | $150 |
| Application Gateway WAF v2 | $325 |
| Key Vault | $10 |
| CDN | $50 |
| **Prod Total** | **~$2,548-$3,528/month** |

### 3.4 Shared/Other

| Service | Estimated Monthly Cost |
|---------|----------------------|
| Terraform State Storage | $5 |
| Azure AD B2C (MAU) | $0-$300 |
| Networking (NAT, etc.) | $50 |
| **Shared Total** | **~$55-$355/month** |

### 3.5 Total Azure Spend Baseline

| Environment | Monthly Cost |
|-------------|--------------|
| Development | $268 |
| Staging | $886 |
| Production | $2,548-$3,528 |
| Shared | $55-$355 |
| **Total** | **$3,757-$5,037/month** |
| **Annual** | **$45,084-$60,444/year** |

---

## 4. Cost Optimization Opportunities Identified

### 4.1 Immediate Savings (Azure → AWS Migration)

| Opportunity | Estimated Savings |
|-------------|-------------------|
| Replace Premium Service Bus with AWS SQS/SNS | 80% ($536/mo) |
| EKS with Spot instances (70% of nodes) | 40% ($200-$500/mo) |
| Graviton instances (ARM64) | 20% additional |
| S3 Intelligent-Tiering vs Blob | 15-20% |
| NAT Gateway optimization | $50-$100/mo |

### 4.2 Reserved Capacity (Post-Migration)

| Resource | Commitment | Savings |
|----------|------------|---------|
| Compute Savings Plans (1-yr) | 70% baseline | 30-40% |
| RDS Reserved Instances | Production DBs | 30-40% |
| ElastiCache Reserved | Production cache | 30% |

### 4.3 Projected AWS Monthly Cost (Optimized)

| Environment | Projected AWS Cost |
|-------------|-------------------|
| Development | $150-$200 |
| Staging | $500-$600 |
| Production | $1,800-$2,500 |
| Shared | $100-$150 |
| **Total** | **$2,550-$3,450/month** |

**Projected Annual Savings: $14,400-$19,000 (32-40%)**

---

## 5. Dependencies and Risks

### 5.1 Critical Dependencies

1. **DNS**: Domain registrar access for cutover
2. **SSL Certificates**: Certificate management migration
3. **Identity**: Azure AD B2C to AWS Cognito migration
4. **Secrets**: Key Vault to Secrets Manager migration
5. **Data**: Database migration with minimal downtime

### 5.2 Risk Matrix

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| Data migration downtime | Medium | High | Use DMS with CDC |
| Auth flow disruption | Medium | High | Parallel Cognito testing |
| Cost overrun during parallel run | Low | Medium | Budget alerts at $500 |
| Performance regression | Low | High | Load testing in staging |

---

## 6. Next Steps

1. **Validate AWS Organization** - Confirm account structure and SCPs
2. **Create AWS Terraform** - Convert Azure IaC to AWS
3. **Setup CI/CD** - Migrate GitHub Actions to deploy to AWS
4. **Dev Environment** - Build and validate in workload-dev
5. **Staging Environment** - Full regression testing
6. **Production Cutover** - Zero-downtime DNS migration
