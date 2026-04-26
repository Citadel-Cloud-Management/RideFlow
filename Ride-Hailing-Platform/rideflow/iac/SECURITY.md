# RideFlow Security Documentation

> **Document Version:** 1.0
> **Last Updated:** January 2026
> **Classification:** Internal - Confidential
> **Owner:** Security Team

---

## Table of Contents

1. [Threat Model](#1-threat-model)
2. [IAM Architecture](#2-iam-architecture)
3. [Encryption Strategy](#3-encryption-strategy)
4. [Network Security](#4-network-security)
5. [Authentication & Authorization](#5-authentication--authorization)
6. [Secrets Management](#6-secrets-management)
7. [Incident Response](#7-incident-response)
8. [Compliance](#8-compliance)
9. [Security Monitoring](#9-security-monitoring)
10. [Vulnerability Management](#10-vulnerability-management)

---

## 1. Threat Model

### 1.1 Assets

| Asset Category | Description | Sensitivity |
|----------------|-------------|-------------|
| **User PII** | Names, emails, phone numbers, addresses | High |
| **Payment Data** | Credit cards, bank accounts, transaction history | Critical |
| **Location Data** | Real-time GPS coordinates, ride history | High |
| **Driver Information** | License details, vehicle information, earnings | High |
| **Authentication Credentials** | Passwords, tokens, API keys | Critical |
| **Business Data** | Pricing algorithms, matching logic | Medium |

### 1.2 Threat Actors

| Actor | Motivation | Capability | Target Assets |
|-------|------------|------------|---------------|
| **External Attackers** | Financial gain, data theft | Medium-High | Payment data, PII |
| **Malicious Insiders** | Financial gain, revenge | High | All assets |
| **Competitors** | Business intelligence | Medium | Business data, algorithms |
| **Script Kiddies** | Notoriety | Low | Public-facing services |
| **Nation-State Actors** | Espionage | Very High | All assets |

### 1.3 Attack Vectors

```
+------------------+     +------------------+     +------------------+
|   Edge Threats   |     | Application      |     | Infrastructure   |
+------------------+     | Threats          |     | Threats          |
| - DDoS Attacks   |     +------------------+     +------------------+
| - Bot Traffic    |     | - SQL Injection  |     | - Misconfigured  |
| - Credential     |     | - XSS Attacks    |     |   Security Groups|
|   Stuffing       |     | - IDOR           |     | - Exposed S3     |
| - API Abuse      |     | - Broken Auth    |     |   Buckets        |
| - Rate Limit     |     | - Data Exposure  |     | - Unpatched      |
|   Bypass         |     | - Insecure       |     |   Systems        |
+------------------+     |   Deserialization|     | - IAM Privilege  |
                         +------------------+     |   Escalation     |
                                                  +------------------+
```

### 1.4 Risk Assessment Matrix

| Threat | Likelihood | Impact | Risk Level | Mitigations |
|--------|------------|--------|------------|-------------|
| DDoS Attack | High | High | Critical | WAF, CloudFront, Rate Limiting |
| SQL Injection | Medium | Critical | High | WAF Rules, Parameterized Queries |
| Data Breach | Low | Critical | High | Encryption, Access Controls |
| Insider Threat | Low | High | Medium | RBAC, Audit Logging, MFA |
| API Abuse | High | Medium | High | Rate Limiting, API Authentication |
| Account Takeover | Medium | High | High | MFA, Device Tracking, Anomaly Detection |

### 1.5 STRIDE Analysis

| Category | Threat | Implemented Controls |
|----------|--------|---------------------|
| **Spoofing** | Identity impersonation | Cognito MFA, JWT validation |
| **Tampering** | Data modification | Input validation, checksums, TLS |
| **Repudiation** | Denying actions | CloudTrail, EKS audit logs |
| **Information Disclosure** | Data leakage | Encryption, access controls |
| **Denial of Service** | Service disruption | WAF, rate limiting, auto-scaling |
| **Elevation of Privilege** | Unauthorized access | IRSA, least privilege IAM |

---

## 2. IAM Architecture

### 2.1 Role Hierarchy

```
+----------------------------------------------------------+
|                    AWS Organizations                       |
|  +------------------------------------------------------+ |
|  |              Service Control Policies                 | |
|  |  - DenyRootUsage                                     | |
|  |  - DenyOrganizationsChanges                          | |
|  |  - ProtectAuditLogs                                  | |
|  |  - ProtectProductionDeletes                          | |
|  |  - EnforceRegionRestriction (us-east-1, us-west-2)   | |
|  |  - RequireMandatoryTags                              | |
|  +------------------------------------------------------+ |
+----------------------------------------------------------+
                              |
       +----------------------+----------------------+
       |                      |                      |
+------v------+       +-------v-----+       +-------v-----+
|  Security   |       |   Shared    |       |  Workloads  |
|     OU      |       |  Services   |       |     OU      |
+-------------+       +-------------+       +------+------+
                                                   |
                            +----------------------+----------------------+
                            |                      |                      |
                      +-----v----+          +------v-----+         +------v-----+
                      |   Dev    |          |  Staging   |         |   Prod     |
                      |    OU    |          |     OU     |         |    OU      |
                      +----------+          +------------+         +------------+
```

### 2.2 EKS IAM Roles

| Role | Purpose | Trust Policy | Permissions |
|------|---------|--------------|-------------|
| `rideflow-eks-cluster-role` | EKS control plane | eks.amazonaws.com | AmazonEKSClusterPolicy, AmazonEKSVPCResourceController |
| `rideflow-eks-node-role` | Worker nodes | ec2.amazonaws.com | AmazonEKSWorkerNodePolicy, AmazonEKS_CNI_Policy, AmazonEC2ContainerRegistryReadOnly |
| `rideflow-{env}-app-role` | Application pods | OIDC Provider | Secrets Manager, KMS decrypt |

### 2.3 IAM Roles for Service Accounts (IRSA)

**Implementation Location:** `infrastructure/terraform/modules/compute/main.tf`

```hcl
# OIDC Provider Configuration
resource "aws_iam_openid_connect_provider" "eks" {
  client_id_list  = ["sts.amazonaws.com"]
  thumbprint_list = [data.tls_certificate.eks.certificates[0].sha1_fingerprint]
  url             = aws_eks_cluster.main.identity[0].oidc[0].issuer
}

# Application Role with Web Identity Federation
resource "aws_iam_role" "app_role" {
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Principal = { Federated = var.eks_oidc_provider_arn }
      Action = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = {
          "${var.eks_oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })
}
```

### 2.4 Service-Specific IAM Policies

| Service | IAM Policy | Resource Scope |
|---------|------------|----------------|
| **Application Pods** | SecretsManager GetSecretValue, KMS Decrypt | `rideflow/{env}/*` secrets |
| **CodeBuild** | ECR Push/Pull, EKS Describe, Secrets Manager | Scoped to resource prefixes |
| **CodePipeline** | S3 Artifacts, CodeBuild, SNS | Specific pipeline resources |
| **EKS Deployer** | EKS AccessKubernetesApi | Cluster resources |
| **RDS Monitoring** | AmazonRDSEnhancedMonitoringRole | RDS instances |
| **AWS Backup** | AWSBackupServiceRolePolicyForBackup | Tagged resources |

### 2.5 Least Privilege Implementation

**Policy Example (CodeBuild):**
```json
{
  "Sid": "ECRPush",
  "Effect": "Allow",
  "Action": [
    "ecr:BatchCheckLayerAvailability",
    "ecr:GetDownloadUrlForLayer",
    "ecr:BatchGetImage",
    "ecr:PutImage",
    "ecr:InitiateLayerUpload",
    "ecr:UploadLayerPart",
    "ecr:CompleteLayerUpload"
  ],
  "Resource": "arn:aws:ecr:${region}:${account_id}:repository/*"
}
```

### 2.6 Service Control Policies (SCPs)

| SCP | Target | Effect |
|-----|--------|--------|
| DenyRootUsage | All accounts | Blocks root user actions |
| DenyOrganizationsChanges | Security, Shared, Workloads OUs | Prevents org modifications |
| ProtectAuditLogs | Security, Workloads OUs | Protects CloudTrail, logs |
| ProtectProductionDeletes | Prod OU only | Prevents critical resource deletion |
| DenyExpensiveServices | Dev, Staging OUs | Blocks costly instance types |
| EnforceRegionRestriction | All OUs | Limits to us-east-1, us-west-2 |
| RequireMandatoryTags | All Workload OUs | Enforces Environment, Owner, CostCenter tags |

---

## 3. Encryption Strategy

### 3.1 Encryption at Rest

| Service | Encryption Type | Key Management | Key Rotation |
|---------|-----------------|----------------|--------------|
| **RDS PostgreSQL** | AES-256 | AWS KMS (CMK) | Automatic (annual) |
| **DocumentDB** | AES-256 | AWS KMS (CMK) | Automatic (annual) |
| **ElastiCache Redis** | AES-256 | AWS managed | Automatic |
| **S3 Buckets** | AES-256 (SSE-S3) | AWS managed | N/A |
| **EBS Volumes** | AES-256 | AWS KMS (CMK) | Automatic (annual) |
| **Secrets Manager** | AES-256 | AWS KMS (CMK) | Automatic (annual) |
| **SQS Queues** | SSE-SQS | AWS managed | N/A |
| **SNS Topics** | SSE-SNS | alias/aws/sns | N/A |
| **Kinesis Streams** | AES-256 | alias/aws/kinesis | N/A |

### 3.2 KMS Key Configuration

**Implementation Location:** `infrastructure/terraform/modules/security/main.tf`

```hcl
resource "aws_kms_key" "main" {
  description             = "KMS key for RideFlow encryption"
  deletion_window_in_days = 30
  enable_key_rotation     = true

  policy = jsonencode({
    Statement = [
      {
        Sid    = "Enable IAM User Permissions"
        Effect = "Allow"
        Principal = { AWS = "arn:aws:iam::${account_id}:root" }
        Action   = "kms:*"
        Resource = "*"
      },
      {
        Sid    = "Allow EKS to use the key"
        Effect = "Allow"
        Principal = { Service = "eks.amazonaws.com" }
        Action = ["kms:Encrypt", "kms:Decrypt", "kms:ReEncrypt*",
                  "kms:GenerateDataKey*", "kms:DescribeKey"]
        Resource = "*"
      }
    ]
  })
}
```

### 3.3 Encryption in Transit

| Connection | Protocol | Minimum TLS | Implementation |
|------------|----------|-------------|----------------|
| **CloudFront to ALB** | HTTPS | TLS 1.2 | origin_ssl_protocols = ["TLSv1.2"] |
| **ALB to EKS** | HTTPS | TLS 1.3 | ELBSecurityPolicy-TLS13-1-2-2021-06 |
| **Client to CloudFront** | HTTPS | TLS 1.2 | minimum_protocol_version = "TLSv1.2_2021" |
| **EKS to RDS** | TLS | TLS 1.2 | ssl_mode = require |
| **EKS to DocumentDB** | TLS | TLS 1.2 | tls = enabled |
| **EKS to ElastiCache** | TLS | TLS 1.2 | transit_encryption_enabled = true |
| **VPC Endpoints** | HTTPS | TLS 1.2 | private_dns_enabled = true |

### 3.4 Key Management Procedures

1. **Key Creation:** Automated via Terraform with `enable_key_rotation = true`
2. **Key Rotation:** Automatic annual rotation for CMKs
3. **Key Access:** Controlled via KMS key policies and IAM policies
4. **Key Deletion:** 30-day deletion window (`deletion_window_in_days = 30`)
5. **Key Audit:** CloudTrail logs all KMS API calls

### 3.5 Data Classification and Encryption Requirements

| Data Class | At Rest | In Transit | Key Type |
|------------|---------|------------|----------|
| Critical (Payment) | CMK | TLS 1.3 | Dedicated CMK |
| Confidential (PII) | CMK | TLS 1.2+ | Shared CMK |
| Internal | AWS managed | TLS 1.2+ | AWS managed |
| Public | Optional | HTTPS | N/A |

---

## 4. Network Security

### 4.1 VPC Architecture

```
VPC CIDR: 10.0.0.0/16
|
+-- Public Subnets (10.0.1-3.0/24)
|   |-- Internet Gateway
|   |-- NAT Gateways
|   |-- Application Load Balancer
|   +-- Security Group: rideflow-{env}-alb-sg
|       - Ingress: 80, 443 from 0.0.0.0/0
|       - Egress: All traffic
|
+-- Private Subnets (10.0.11-13.0/24)
|   |-- EKS Worker Nodes
|   |-- CodeBuild Projects
|   +-- Security Group: rideflow-{env}-eks-sg
|       - Ingress: 443 from VPC CIDR
|       - Egress: All traffic
|
+-- Database Subnets (10.0.21-23.0/24)
    |-- RDS PostgreSQL
    |-- DocumentDB
    |-- ElastiCache Redis
    +-- Security Groups:
        rideflow-{env}-database-sg
        - Ingress: 5432 (PostgreSQL), 27017 (MongoDB) from EKS SG
        - Egress: None

        rideflow-{env}-cache-sg
        - Ingress: 6379 (Redis) from EKS SG
        - Egress: None
```

### 4.2 Security Groups

**Implementation Location:** `infrastructure/terraform/modules/networking/main.tf`

| Security Group | Inbound Rules | Outbound Rules | Associated Resources |
|----------------|---------------|----------------|---------------------|
| `rideflow-{env}-alb-sg` | TCP 80, 443 from 0.0.0.0/0 | All traffic | ALB |
| `rideflow-{env}-eks-sg` | TCP 443 from VPC CIDR | All traffic | EKS Cluster, Nodes |
| `rideflow-{env}-database-sg` | TCP 5432, 27017 from EKS SG | None | RDS, DocumentDB |
| `rideflow-{env}-cache-sg` | TCP 6379 from EKS SG | None | ElastiCache |
| `rideflow-vpc-endpoints-sg` | TCP 443 from VPC CIDR | All traffic | VPC Endpoints |
| `rideflow-codebuild-sg` | None | All traffic | CodeBuild |

### 4.3 Network ACLs

| NACL | Subnet Type | Inbound Rules | Outbound Rules |
|------|-------------|---------------|----------------|
| Default | All | Allow all from VPC | Allow all |
| Custom (Prod) | Database | Allow 5432, 27017, 6379 from private subnets | Allow ephemeral ports |

### 4.4 VPC Endpoints (Private AWS Access)

**Implementation Location:** `infrastructure/terraform-aws/modules/networking/main.tf`

| Endpoint | Type | Purpose | Cost Impact |
|----------|------|---------|-------------|
| S3 | Gateway | ECR layers, assets | Free |
| DynamoDB | Gateway | WebSocket state | Free |
| ECR API | Interface | Container registry API | $0.01/hr/AZ |
| ECR DKR | Interface | Docker registry | $0.01/hr/AZ |
| CloudWatch Logs | Interface | Log shipping | $0.01/hr/AZ |
| Secrets Manager | Interface | Secrets retrieval | $0.01/hr/AZ |
| STS | Interface | IRSA authentication | $0.01/hr/AZ |

### 4.5 WAF Configuration

**Implementation Location:** `infrastructure/terraform/modules/security/main.tf`

```hcl
resource "aws_wafv2_web_acl" "main" {
  name        = "${var.resource_prefix}-waf"
  scope       = "REGIONAL"
  default_action { allow {} }

  # Rate Limiting Rule
  rule {
    name     = "RateLimitRule"
    priority = 1
    statement {
      rate_based_statement {
        limit              = 2000  # requests per 5 minutes per IP
        aggregate_key_type = "IP"
      }
    }
  }

  # AWS Managed Rules - Common Rule Set
  rule {
    name     = "AWSManagedRulesCommonRuleSet"
    priority = 2
    statement {
      managed_rule_group_statement {
        name        = "AWSManagedRulesCommonRuleSet"
        vendor_name = "AWS"
      }
    }
  }

  # AWS Managed Rules - SQL Injection
  rule {
    name     = "AWSManagedRulesSQLiRuleSet"
    priority = 3
    statement {
      managed_rule_group_statement {
        name        = "AWSManagedRulesSQLiRuleSet"
        vendor_name = "AWS"
      }
    }
  }
}
```

### 4.6 WAF Rules Summary

| Rule | Priority | Action | Description |
|------|----------|--------|-------------|
| RateLimitRule | 1 | Block (>2000 req/5min) | IP-based rate limiting |
| AWSManagedRulesCommonRuleSet | 2 | Block | OWASP Top 10, bad bots |
| AWSManagedRulesSQLiRuleSet | 3 | Block | SQL injection protection |

### 4.7 VPC Flow Logs

```hcl
resource "aws_flow_log" "main" {
  vpc_id               = aws_vpc.main.id
  traffic_type         = "ALL"
  log_destination_type = "cloud-watch-logs"
  log_destination      = aws_cloudwatch_log_group.flow_logs.arn
  iam_role_arn         = aws_iam_role.flow_logs.arn
}
```

---

## 5. Authentication & Authorization

### 5.1 Cognito User Pool Configuration

**Implementation Location:** `infrastructure/terraform/modules/cognito/main.tf`

```
+----------------------------------------------------------+
|                    Cognito User Pool                       |
|                    rideflow-{env}-users                    |
+----------------------------------------------------------+
|  Password Policy:                                          |
|  - Minimum length: Configurable (default 8)               |
|  - Require lowercase, uppercase, numbers, symbols          |
|  - Temporary password validity: 7 days                    |
+----------------------------------------------------------+
|  MFA Configuration:                                        |
|  - Software token MFA enabled                             |
|  - Can be OPTIONAL, REQUIRED, or OFF per environment      |
+----------------------------------------------------------+
|  Advanced Security:                                        |
|  - ENFORCED in production                                 |
|  - AUDIT in non-production                                |
|  - Compromised credential protection                       |
|  - Adaptive authentication                                |
+----------------------------------------------------------+
```

### 5.2 User Groups and RBAC

| Group | Precedence | Description | Associated IAM Role |
|-------|------------|-------------|---------------------|
| `admins` | 1 | Administrative users | `var.admin_role_arn` |
| `support` | 5 | Support staff | `var.support_role_arn` |
| `riders` | 10 | Rider users | `var.rider_role_arn` |
| `drivers` | 10 | Driver users | `var.driver_role_arn` |

### 5.3 OAuth 2.0 Scopes

**Resource Server:** `https://api.{domain}/`

| Scope | Description | Used By |
|-------|-------------|---------|
| `ride.read` | Read ride information | Rider, Driver apps |
| `ride.write` | Create and update rides | Rider, Driver apps |
| `driver.read` | Read driver information | Driver app |
| `driver.write` | Update driver information | Driver app |
| `payment.read` | Read payment information | Rider app |
| `payment.write` | Process payments | Rider app, Backend |
| `admin` | Administrative access | Admin dashboard |

### 5.4 App Clients

| Client | Type | Auth Flows | Token Validity |
|--------|------|------------|----------------|
| Rider App | Public | SRP, Password, Refresh | Access: 1hr, Refresh: 30d |
| Driver App | Public | SRP, Password, Refresh | Access: 1hr, Refresh: 30d |
| Backend | Confidential | Client Credentials | Access: 1hr |
| Admin Dashboard | Confidential | SRP, Refresh | Access: 1hr, Refresh: 7d |

### 5.5 JWT Token Configuration

```json
{
  "access_token_validity": 1,
  "id_token_validity": 1,
  "refresh_token_validity": 30,
  "token_validity_units": {
    "access_token": "hours",
    "id_token": "hours",
    "refresh_token": "days"
  },
  "enable_token_revocation": true,
  "prevent_user_existence_errors": "ENABLED"
}
```

### 5.6 Identity Pool Configuration

```hcl
resource "aws_cognito_identity_pool" "main" {
  identity_pool_name               = "${var.resource_prefix}-identity"
  allow_unauthenticated_identities = false  # Deny unauthenticated access
  allow_classic_flow               = false  # Use enhanced flow only

  cognito_identity_providers {
    client_id               = aws_cognito_user_pool_client.rider_app.id
    provider_name           = aws_cognito_user_pool.main.endpoint
    server_side_token_check = true  # Verify tokens server-side
  }
}
```

### 5.7 Role Mapping Rules

```hcl
role_mapping {
  identity_provider         = "${user_pool_endpoint}:${client_id}"
  ambiguous_role_resolution = "AuthenticatedRole"
  type                      = "Rules"

  mapping_rule {
    claim      = "cognito:groups"
    match_type = "Contains"
    role_arn   = var.rider_role_arn
    value      = "riders"
  }
  # Additional rules for drivers, admins
}
```

### 5.8 Device Tracking

```hcl
device_configuration {
  challenge_required_on_new_device      = true   # MFA on new devices
  device_only_remembered_on_user_prompt = true   # User opt-in
}
```

---

## 6. Secrets Management

### 6.1 Secrets Manager Configuration

**Implementation Location:** `infrastructure/terraform/modules/security/main.tf`

| Secret | Path | Contents | Rotation |
|--------|------|----------|----------|
| App Secrets | `rideflow/{env}/app-secrets` | JWT secret, API key, encryption key | Manual |
| PostgreSQL | `{prefix}/postgres-password` | Username, password, host, port, database | Manual |
| DocumentDB | `{prefix}/documentdb-password` | Username, password, host, port | Manual |
| Redis | `{prefix}/redis-connection-string` | Host, port, auth token | Manual |

### 6.2 Secret Structure

**Application Secrets:**
```json
{
  "jwt_secret": "64-character-random-string",
  "api_key": "32-character-random-string",
  "encryption_key": "32-character-random-string"
}
```

**Database Secrets:**
```json
{
  "username": "rideflow_admin",
  "password": "32-character-random-string",
  "host": "rideflow-{env}-postgres.xxx.rds.amazonaws.com",
  "port": 5432,
  "database": "rideflow"
}
```

### 6.3 Secret Generation

```hcl
resource "random_password" "jwt_secret" {
  length  = 64
  special = true
}

resource "random_password" "api_key" {
  length  = 32
  special = false
}

resource "random_password" "postgres" {
  length           = 32
  special          = true
  override_special = "!#$%&()*+,-.:;<=>?[]^_{|}~"
}
```

### 6.4 Access Control for Secrets

```hcl
resource "aws_iam_role_policy" "app_secrets_access" {
  policy = jsonencode({
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["secretsmanager:GetSecretValue", "secretsmanager:DescribeSecret"]
        Resource = [
          aws_secretsmanager_secret.app_secrets.arn,
          "${aws_secretsmanager_secret.app_secrets.arn}/*"
        ]
      },
      {
        Effect   = "Allow"
        Action   = ["kms:Decrypt", "kms:DescribeKey"]
        Resource = aws_kms_key.main.arn
      }
    ]
  })
}
```

### 6.5 SSM Parameter Store Usage

| Parameter Path | Type | Description |
|----------------|------|-------------|
| `/{prefix}/config/*` | SecureString | Application configuration |
| `/{prefix}/features/*` | String | Feature flags |

### 6.6 Secret Rotation Procedures

1. **Database Credentials:**
   - Generate new password using Terraform `random_password`
   - Update Secrets Manager secret version
   - Restart application pods to pick up new credentials

2. **API Keys:**
   - Generate new key
   - Deploy with both old and new keys valid
   - Migrate clients to new key
   - Revoke old key

3. **JWT Secrets:**
   - Generate new secret
   - Update secret in Secrets Manager
   - Rolling restart of services
   - Old tokens remain valid until expiry

---

## 7. Incident Response

### 7.1 Incident Classification

| Severity | Description | Examples | Response Time |
|----------|-------------|----------|---------------|
| **SEV1** | Critical business impact | Data breach, complete outage | 15 minutes |
| **SEV2** | Major impact | Partial outage, degraded performance | 30 minutes |
| **SEV3** | Minor impact | Single service degradation | 4 hours |
| **SEV4** | Informational | Security advisory, anomaly | 24 hours |

### 7.2 Detection Mechanisms

| Source | Detection Type | Alert Destination |
|--------|---------------|-------------------|
| CloudWatch Alarms | CPU, Memory, Errors | SNS -> PagerDuty |
| WAF Logs | Attack patterns | CloudWatch Logs |
| VPC Flow Logs | Network anomalies | CloudWatch Logs |
| CloudTrail | API anomalies | Security Hub |
| GuardDuty | Threat detection | Security Hub |
| EKS Audit Logs | Cluster events | CloudWatch Logs |

### 7.3 Incident Response Workflow

```
+-------------+     +-------------+     +-------------+     +-------------+
|   Detect    |---->|    Triage   |---->|   Contain   |---->|  Eradicate  |
|   (Auto)    |     |  (On-Call)  |     |   (Team)    |     |   (Team)    |
+-------------+     +-------------+     +-------------+     +-------------+
                                                                    |
+-------------+     +-------------+     +-------------+              |
|   Close     |<----|   Review    |<----|   Recover   |<-------------+
| (Document)  |     |   (Team)    |     |   (Team)    |
+-------------+     +-------------+     +-------------+
```

### 7.4 Containment Procedures

| Incident Type | Containment Action | Terraform/CLI Command |
|---------------|-------------------|----------------------|
| Compromised Credentials | Rotate secrets | `terraform apply -target=module.security` |
| DDoS Attack | Enable stricter WAF rules | Update WAF rate limit |
| Unauthorized Access | Disable compromised IAM role | `aws iam update-assume-role-policy` |
| Data Exfiltration | Isolate affected resources | Update security groups |
| Malicious Pod | Delete pod, scale down | `kubectl delete pod` |

### 7.5 Recovery Procedures

1. **Database Recovery:**
   - Identify point-in-time for recovery
   - Use AWS Backup to restore from vault: `rideflow-{env}-backup-vault`
   - Backup retention: Dev/Staging 7 days, Prod 30 days

2. **Application Recovery:**
   - Rolling deployment from last known good image in ECR
   - `kubectl rollout undo deployment/{service}`

3. **Infrastructure Recovery:**
   - Apply Terraform from state stored in S3: `rideflow-terraform-state-{account}`
   - State locking via DynamoDB: `rideflow-terraform-locks`

### 7.6 Communication Plan

| Stakeholder | Method | Timing | Owner |
|-------------|--------|--------|-------|
| Security Team | Slack #security-incidents | Immediate | On-Call |
| Engineering | Slack #engineering | 15 minutes | Incident Commander |
| Management | Email | 30 minutes | Incident Commander |
| Legal | Email | 1 hour (if data breach) | Security Lead |
| Customers | Status page | As appropriate | Communications |

---

## 8. Compliance

### 8.1 GDPR Compliance

| Requirement | Implementation | Evidence |
|-------------|----------------|----------|
| **Data Minimization** | Collect only necessary PII | Schema review |
| **Right to Access** | API endpoint for data export | `/api/users/{id}/data` |
| **Right to Erasure** | Soft delete with 30-day purge | Database procedures |
| **Data Portability** | JSON export capability | Export API |
| **Breach Notification** | 72-hour notification process | Incident response plan |
| **Encryption** | At-rest and in-transit encryption | KMS, TLS configs |
| **Access Controls** | RBAC via Cognito groups | IAM policies |
| **Audit Logging** | CloudTrail, EKS audit logs | Log retention policies |

### 8.2 PCI DSS Compliance

| Requirement | Control | Implementation |
|-------------|---------|----------------|
| **1. Firewall** | Security groups, WAF | Terraform modules |
| **2. Secure Defaults** | No default passwords | random_password resources |
| **3. Protect Stored Data** | KMS encryption | storage_encrypted = true |
| **4. Encrypt Transmission** | TLS 1.2+ | ssl_policy configurations |
| **5. Anti-Malware** | Container scanning | ECR scanning |
| **6. Secure Systems** | Patching procedures | AMI updates |
| **7. Restrict Access** | RBAC, least privilege | IAM policies |
| **8. Unique IDs** | Cognito user management | User pool |
| **9. Restrict Physical** | AWS managed | AWS compliance |
| **10. Logging** | CloudTrail, CloudWatch | Log groups |
| **11. Test Security** | Vulnerability scanning | Dependabot, Trivy |
| **12. Security Policy** | This document | Security.md |

### 8.3 SOC 2 Controls

| Trust Service Criteria | Control | Implementation |
|-----------------------|---------|----------------|
| **CC6.1 - Logical Access** | Authentication required | Cognito, IAM |
| **CC6.2 - Access Revocation** | Token revocation, IAM removal | Cognito config |
| **CC6.3 - Role-Based Access** | Cognito groups, IAM roles | RBAC implementation |
| **CC6.6 - External Access** | VPN, bastion (if needed) | VPC configuration |
| **CC6.7 - Data Transmission** | TLS encryption | All endpoints |
| **CC7.1 - Threat Detection** | GuardDuty, CloudTrail | AWS services |
| **CC7.2 - Monitoring** | CloudWatch, alarms | Monitoring module |
| **CC7.3 - Evaluation** | Security Hub findings | Automated scanning |

### 8.4 Compliance Evidence Collection

| Evidence Type | Source | Retention | Location |
|---------------|--------|-----------|----------|
| Access Logs | CloudTrail | 90 days (prod) | S3, CloudWatch |
| API Logs | CloudWatch Logs | 90 days (prod) | CloudWatch |
| Database Audit | RDS logs | 30 days | RDS |
| Infrastructure Changes | Terraform state | Indefinite | S3 |
| Security Findings | Security Hub | 90 days | Security Hub |

---

## 9. Security Monitoring

### 9.1 CloudWatch Alarms

**Implementation Location:** `infrastructure/terraform/modules/monitoring/main.tf`

| Alarm | Metric | Threshold | Action |
|-------|--------|-----------|--------|
| `rideflow-{env}-cpu-high` | EKS CPUUtilization | > 80% for 10 min | SNS notification |
| `rideflow-{env}-rds-cpu-high` | RDS CPUUtilization | > 80% for 10 min | SNS notification |
| `rideflow-{env}-elasticache-cpu-high` | ElastiCache CPUUtilization | > 75% for 10 min | SNS notification |

### 9.2 Log Groups

| Log Group | Retention | Contents |
|-----------|-----------|----------|
| `/aws/eks/{prefix}/app` | 30d (dev), 90d (prod) | Application logs |
| `/aws/eks/{prefix}/cluster` | 30d (dev), 90d (prod) | EKS cluster logs |
| `/aws/vpc/rideflow/flow-logs` | Configurable | VPC flow logs |
| `/aws/codebuild/rideflow-*` | 30 days | Build logs |

### 9.3 EKS Cluster Logging

```hcl
enabled_cluster_log_types = [
  "api",           # Kubernetes API server logs
  "audit",         # Audit logs
  "authenticator", # IAM authenticator logs
  "controllerManager",
  "scheduler"
]
```

### 9.4 Security Hub Integration

| Finding Type | Source | Severity | Auto-Remediation |
|--------------|--------|----------|------------------|
| Unencrypted S3 | Config Rules | High | Lambda function |
| Public Security Group | Config Rules | Critical | Alert only |
| Unused IAM Credentials | IAM Access Analyzer | Medium | Alert only |
| GuardDuty Findings | GuardDuty | Varies | Alert + Investigation |

### 9.5 CloudTrail Configuration

| Setting | Value | Purpose |
|---------|-------|---------|
| Multi-region | Yes | All API calls |
| Log file validation | Enabled | Integrity verification |
| S3 bucket | `rideflow-cloudtrail-{account}` | Log storage |
| Encryption | KMS | At-rest encryption |
| Data events | S3, Lambda (optional) | Data plane logging |

### 9.6 Dashboard Metrics

```
+------------------------------------------------------------------+
|                    RideFlow Security Dashboard                    |
+------------------------------------------------------------------+
| WAF Blocked Requests    | Failed Auth Attempts  | API Error Rate |
| [     Graph           ] | [     Graph        ]  | [   Graph    ] |
+------------------------------------------------------------------+
| Active Sessions         | IAM Events            | Network Traffic|
| [     Graph           ] | [     Graph        ]  | [   Graph    ] |
+------------------------------------------------------------------+
| GuardDuty Findings      | Security Hub Score    | Compliance     |
| [     Count           ] | [     Score        ]  | [  Status    ] |
+------------------------------------------------------------------+
```

---

## 10. Vulnerability Management

### 10.1 Container Image Scanning

| Stage | Tool | Frequency | Blocking Severity |
|-------|------|-----------|-------------------|
| Build | ECR Scanning | Every push | Critical, High |
| Registry | ECR Enhanced Scanning | Continuous | N/A (alerting) |
| Runtime | Optional (Falco) | Continuous | N/A (alerting) |

### 10.2 ECR Lifecycle Policy

```json
{
  "rules": [
    {
      "rulePriority": 1,
      "description": "Keep last 30 tagged images",
      "selection": {
        "tagStatus": "tagged",
        "countType": "imageCountMoreThan",
        "countNumber": 30
      },
      "action": { "type": "expire" }
    },
    {
      "rulePriority": 2,
      "description": "Expire untagged after 7 days",
      "selection": {
        "tagStatus": "untagged",
        "countType": "sinceImagePushed",
        "countUnit": "days",
        "countNumber": 7
      },
      "action": { "type": "expire" }
    }
  ]
}
```

### 10.3 Dependency Scanning

| Tool | Scope | Integration | Frequency |
|------|-------|-------------|-----------|
| Dependabot | Application dependencies | GitHub | Daily |
| npm audit | Node.js packages | CI pipeline | Every build |
| Trivy | Container images | CodeBuild | Every build |
| tfsec | Terraform configs | CI pipeline | Every PR |

### 10.4 Patching Schedule

| Component | Patching Window | Approval Required | Downtime |
|-----------|-----------------|-------------------|----------|
| EKS Control Plane | Quarterly | Yes | None |
| EKS Node Groups | Monthly | Yes | Rolling |
| RDS | Maintenance window (Sun 03:00) | Auto (minor) | Brief |
| ElastiCache | Maintenance window (Sun 03:00) | Auto (minor) | Brief |
| Lambda Runtimes | Quarterly | Yes | None |

### 10.5 Vulnerability Response SLA

| Severity | CVSS Score | Response Time | Resolution Time |
|----------|------------|---------------|-----------------|
| Critical | 9.0 - 10.0 | 4 hours | 24 hours |
| High | 7.0 - 8.9 | 24 hours | 7 days |
| Medium | 4.0 - 6.9 | 7 days | 30 days |
| Low | 0.1 - 3.9 | 30 days | 90 days |

### 10.6 Security Testing

| Test Type | Frequency | Scope | Owner |
|-----------|-----------|-------|-------|
| SAST | Every PR | Application code | DevOps |
| DAST | Weekly | Running applications | Security |
| Penetration Test | Annually | Full infrastructure | External |
| Red Team Exercise | Annually | Full organization | External |

### 10.7 Remediation Workflow

```
+-------------+     +-------------+     +-------------+     +-------------+
|   Detect    |---->|  Prioritize |---->|    Fix      |---->|   Verify    |
| (Automated) |     |   (Triage)  |     | (Developer) |     |    (QA)     |
+-------------+     +-------------+     +-------------+     +-------------+
       |                   |                   |                   |
       v                   v                   v                   v
   Security Hub        Jira Ticket        Pull Request         Deploy
   GuardDuty           Assignment         Code Review          to Prod
   Dependabot                             CI Pipeline
```

---

## Appendix A: Security Contacts

| Role | Contact | Escalation Path |
|------|---------|-----------------|
| Security Lead | security@rideflow.com | 24/7 PagerDuty |
| Incident Commander | oncall@rideflow.com | PagerDuty rotation |
| Cloud Security | cloud-security@rideflow.com | Normal hours |
| Compliance | compliance@rideflow.com | Normal hours |

---

## Appendix B: Related Documents

| Document | Location | Description |
|----------|----------|-------------|
| ARCHITECTURE.md | `iac/ARCHITECTURE.md` | Infrastructure architecture |
| Runbook | Internal wiki | Operational procedures |
| Disaster Recovery Plan | Internal wiki | DR procedures |
| Business Continuity Plan | Internal wiki | Business continuity |

---

## Document History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | January 2026 | Security Team | Initial security documentation |
