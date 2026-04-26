# RideFlow PCI-DSS Compliance Documentation

**Document Version:** 1.0
**Last Updated:** December 28, 2025
**Document Owner:** Chief Information Security Officer (CISO)
**Classification:** Confidential - Internal Use Only
**PCI-DSS Version:** 4.0

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Scope and Merchant Level](#2-scope-and-merchant-level)
3. [Cardholder Data Environment](#3-cardholder-data-environment)
4. [PCI-DSS Requirements Compliance](#4-pci-dss-requirements-compliance)
5. [Payment Data Handling](#5-payment-data-handling)
6. [Encryption Measures](#6-encryption-measures)
7. [Access Control](#7-access-control)
8. [Network Security](#8-network-security)
9. [Vulnerability Management](#9-vulnerability-management)
10. [Monitoring and Logging](#10-monitoring-and-logging)
11. [Third-Party Payment Processors](#11-third-party-payment-processors)
12. [Incident Response](#12-incident-response)
13. [Compliance Status and Attestation](#13-compliance-status-and-attestation)
14. [Remediation Tracking](#14-remediation-tracking)

---

## 1. Executive Summary

### 1.1 Purpose

This document describes RideFlow's compliance with the Payment Card Industry Data Security Standard (PCI-DSS) version 4.0 for processing, storing, and transmitting cardholder data.

### 1.2 Compliance Approach

RideFlow employs a **tokenization-first** approach to minimize PCI-DSS scope:

| Approach | Description | Benefit |
|----------|-------------|---------|
| **Tokenization** | Card data is tokenized by payment processors | No card storage on RideFlow systems |
| **PCI-Compliant Processors** | Use only Level 1 PCI-DSS compliant processors | Reduced scope and liability |
| **Secure Elements** | Mobile SDK handles card input | Card data never touches RideFlow servers |
| **P2PE** | Point-to-point encryption for all transactions | Data encrypted end-to-end |

### 1.3 Compliance Status Summary

| Requirement Category | Status | Notes |
|---------------------|--------|-------|
| Build and Maintain Secure Network | Compliant | WAF, network segmentation implemented |
| Protect Cardholder Data | Compliant | Tokenization, no CHD storage |
| Vulnerability Management | Compliant | Regular scanning, patching |
| Access Control | Compliant | RBAC, MFA, least privilege |
| Monitoring and Testing | Compliant | SIEM, regular penetration testing |
| Security Policy | Compliant | Documented and enforced |

---

## 2. Scope and Merchant Level

### 2.1 Merchant Level Classification

| Attribute | Value |
|-----------|-------|
| **Card Brand** | Visa, Mastercard, Amex, Discover |
| **Annual Transactions** | [To be determined based on volume] |
| **Merchant Level** | Level 2/3 (based on transaction volume) |
| **SAQ Type** | SAQ A (card data not touched) |
| **External Scan Required** | Quarterly ASV scans |
| **Penetration Test Required** | Annual |
| **QSA Audit Required** | Not required (self-assessment) |

### 2.2 Scope Definition

**In Scope Systems:**

| System | Component | Justification |
|--------|-----------|---------------|
| API Gateway | Payment routes | Transmits (tokenized) payment requests |
| Payment Service | Transaction processor | Communicates with payment providers |
| Database | payment_methods table | Stores tokens (not CHD) |
| Key Vault | API keys | Stores payment provider API keys |

**Out of Scope Systems (Justified):**

| System | Justification |
|--------|---------------|
| User Service | No payment data |
| Driver Service | No payment data |
| Ride Service | Only transaction references, no CHD |
| Mobile Apps | Use Stripe/PayPal SDK secure elements |
| Web Frontend | Redirect to hosted payment pages |

### 2.3 Data Flow Diagram

```
┌──────────────┐    ┌──────────────┐    ┌──────────────┐    ┌──────────────┐
│  Mobile App  │───►│ Payment SDK  │───►│   Payment    │───►│   Card       │
│  (User)      │    │ (Stripe/etc) │    │   Processor  │    │   Network    │
└──────────────┘    └──────────────┘    └──────────────┘    └──────────────┘
                           │                    │
                           │ Token              │ Token
                           ▼                    ▼
                    ┌──────────────┐    ┌──────────────┐
                    │  RideFlow    │───►│  RideFlow    │
                    │  API Gateway │    │  Payment Svc │
                    └──────────────┘    └──────────────┘
                                               │
                                               │ Token Only
                                               ▼
                                        ┌──────────────┐
                                        │  PostgreSQL  │
                                        │  (Tokens)    │
                                        └──────────────┘
```

**Note:** Card numbers (PAN), CVV, and magnetic stripe data NEVER enter RideFlow systems.

---

## 3. Cardholder Data Environment

### 3.1 Cardholder Data Definition

| Data Element | Stored | Transmitted | Processing | Notes |
|--------------|--------|-------------|------------|-------|
| Primary Account Number (PAN) | No | No | No | Tokenized by processor |
| Cardholder Name | No | No | No | Not collected |
| Expiration Date | No | No | No | Held by processor |
| Service Code | No | No | No | Not applicable |
| CVV/CVC | No | No | No | Never stored |
| PIN/PIN Block | No | No | No | Not applicable |

### 3.2 Data We DO Store

| Data Element | Purpose | Sensitivity | Protection |
|--------------|---------|-------------|------------|
| `provider_token` | Payment method reference | Medium | Encrypted at rest |
| `last_four` | Card identification | Low | Display only |
| `brand` | Card type display | Low | Plain text |
| `exp_month/exp_year` | Expiration warning | Low | Plain text |
| `provider_customer_id` | Customer reference | Medium | Encrypted at rest |
| `provider_transaction_id` | Transaction reference | Low | Plain text |

### 3.3 CDE Network Segmentation

```
┌────────────────────────────────────────────────────────────────────┐
│                         Azure VNet                                  │
│  ┌────────────────────────────────────────────────────────────┐    │
│  │                    AKS Cluster                              │    │
│  │  ┌─────────────────┐  ┌─────────────────────────────────┐  │    │
│  │  │  Non-CDE Zone   │  │         CDE Zone                │  │    │
│  │  │  ─────────────  │  │  ─────────────────────────────  │  │    │
│  │  │  User Service   │  │  Payment Service                │  │    │
│  │  │  Driver Service │  │  ├── Isolated namespace         │  │    │
│  │  │  Ride Service   │  │  ├── Network policies           │  │    │
│  │  │  Notification   │  │  ├── Restricted ingress         │  │    │
│  │  │  Analytics      │  │  └── Encrypted egress only      │  │    │
│  │  └────────┬────────┘  └──────────────┬──────────────────┘  │    │
│  │           │                          │                      │    │
│  │           └──────────────┬───────────┘                      │    │
│  │                          │ Network Policy                   │    │
│  └──────────────────────────┼──────────────────────────────────┘    │
│                             │                                       │
│  ┌──────────────────────────▼──────────────────────────────────┐    │
│  │                     API Gateway                              │    │
│  │                 (WAF + Rate Limiting)                        │    │
│  └──────────────────────────────────────────────────────────────┘    │
└────────────────────────────────────────────────────────────────────┘
```

---

## 4. PCI-DSS Requirements Compliance

### Requirement 1: Install and Maintain Network Security Controls

| Sub-Requirement | Status | Implementation |
|-----------------|--------|----------------|
| 1.1 Processes and mechanisms defined | Compliant | Documented in this document and network policies |
| 1.2 Network security controls configured | Compliant | Azure NSGs, Kubernetes Network Policies |
| 1.3 Network access restricted | Compliant | WAF, ingress controllers, deny-by-default |
| 1.4 Network connections controlled | Compliant | Only HTTPS allowed, TLS 1.3 minimum |
| 1.5 Risks from untrusted networks mitigated | Compliant | Azure Front Door WAF, DDoS protection |

**Evidence:**
- `infrastructure/kubernetes/base/network-policies.yaml`
- `infrastructure/terraform/modules/security/main.tf` (WAF configuration)

### Requirement 2: Apply Secure Configurations

| Sub-Requirement | Status | Implementation |
|-----------------|--------|----------------|
| 2.1 Processes and mechanisms defined | Compliant | Configuration standards documented |
| 2.2 System components securely configured | Compliant | CIS benchmarks, hardened container images |
| 2.3 Wireless environments secured | N/A | No wireless in CDE |

**Evidence:**
- Multi-stage Docker builds with non-root users
- Minimal base images (distroless/alpine)
- Security scanning in CI/CD pipeline

### Requirement 3: Protect Stored Account Data

| Sub-Requirement | Status | Implementation |
|-----------------|--------|----------------|
| 3.1 Processes and mechanisms defined | Compliant | No CHD storage |
| 3.2 Storage of SAD prohibited | Compliant | CVV/PIN never stored |
| 3.3 SAD not retained after authorization | N/A | SAD never enters system |
| 3.4 PAN masked when displayed | Compliant | Only last_four stored |
| 3.5 PAN secured using encryption | N/A | PAN not stored |
| 3.6 Encryption key management | Compliant | AWS Secrets Manager |
| 3.7 Access to stored account data managed | Compliant | RBAC, audit logging |

**Tokenization Architecture:**

```
Card Input (User)
       │
       ▼
┌─────────────────┐
│  Stripe SDK     │  ◄── Card data collected in secure iframe
│  (Secure Frame) │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│  Stripe API     │  ◄── Card data tokenized
│  (PCI Level 1)  │
└────────┬────────┘
         │
         ▼ Token Only (tok_xxx or pm_xxx)
┌─────────────────┐
│  RideFlow API   │  ◄── Only receives token
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│  PostgreSQL     │  ◄── Stores token, last_four, brand only
│  (Encrypted)    │
└─────────────────┘
```

### Requirement 4: Protect Cardholder Data in Transit

| Sub-Requirement | Status | Implementation |
|-----------------|--------|----------------|
| 4.1 Processes and mechanisms defined | Compliant | TLS policy documented |
| 4.2 PAN protected during transmission | Compliant | Tokens only; TLS 1.3 for all traffic |

**Encryption in Transit:**

| Connection | Protocol | Certificate |
|------------|----------|-------------|
| Client to API Gateway | TLS 1.3 | Azure-managed wildcard |
| API Gateway to Services | mTLS | Internal PKI |
| Services to Database | TLS 1.2+ | Azure-managed |
| Services to Payment Processor | TLS 1.3 | Processor certificate |

### Requirement 5: Protect from Malicious Software

| Sub-Requirement | Status | Implementation |
|-----------------|--------|----------------|
| 5.1 Processes and mechanisms defined | Compliant | Vulnerability scanning in CI/CD |
| 5.2 Malware prevented or detected | Compliant | Trivy scanning, Microsoft Defender |
| 5.3 Anti-malware mechanisms current | Compliant | Automated updates |
| 5.4 Anti-phishing mechanisms | Compliant | Email security, security training |

**Evidence:**
- Trivy vulnerability scanning in `.github/workflows/ci.yml`
- Container image scanning before deployment
- No direct user file uploads in payment flow

### Requirement 6: Develop and Maintain Secure Systems

| Sub-Requirement | Status | Implementation |
|-----------------|--------|----------------|
| 6.1 Processes and mechanisms defined | Compliant | SDLC documentation |
| 6.2 Secure development practices | Compliant | Code review, security training |
| 6.3 Security vulnerabilities identified | Compliant | Dependency scanning, SAST |
| 6.4 Public-facing apps protected | Compliant | WAF with OWASP rules |
| 6.5 Changes managed securely | Compliant | Git-based workflow, approvals |

**Secure Development Practices:**

| Practice | Implementation |
|----------|----------------|
| Code Review | Required for all PRs |
| Security Training | Annual security awareness |
| Dependency Scanning | Automated in CI (npm audit, Trivy) |
| SAST | Planned implementation |
| DAST | Planned implementation |

### Requirement 7: Restrict Access to System Components

| Sub-Requirement | Status | Implementation |
|-----------------|--------|----------------|
| 7.1 Processes and mechanisms defined | Compliant | Access control policy |
| 7.2 Access appropriately defined and assigned | Compliant | RBAC with least privilege |
| 7.3 Access controlled via access control systems | Compliant | Azure RBAC, K8s RBAC |

**Access Control Matrix:**

| Role | Payment Service Access | Database Access | Key Vault Access |
|------|----------------------|-----------------|------------------|
| Developer | Read logs only | None | None |
| Senior Developer | Debug access | Read-only | None |
| DevOps | Deploy only | None | Rotate keys |
| Security Team | Full audit | Read-only | Full access |
| DBA | None | Full access | Database keys only |

### Requirement 8: Identify Users and Authenticate Access

| Sub-Requirement | Status | Implementation |
|-----------------|--------|----------------|
| 8.1 Processes and mechanisms defined | Compliant | Identity management policy |
| 8.2 User identification and accounts managed | Compliant | AWS IAM, unique accounts |
| 8.3 Strong authentication | Compliant | MFA required for all access |
| 8.4 MFA implemented | Compliant | AWS IAM MFA |
| 8.5 MFA systems configured properly | Compliant | FIDO2 + TOTP options |
| 8.6 Service accounts managed | Compliant | Workload Identity, no shared secrets |

**Authentication Requirements:**

| Access Type | Authentication Method |
|-------------|----------------------|
| Production console | AWS IAM + MFA + JIT |
| Database admin | AWS IAM + MFA + approval |
| CI/CD pipeline | Workload Identity (OIDC) |
| Service-to-service | Mutual TLS |
| API access | JWT + rate limiting |

### Requirement 9: Restrict Physical Access

| Sub-Requirement | Status | Implementation |
|-----------------|--------|----------------|
| 9.1 Processes and mechanisms defined | Compliant | Cloud provider responsibility |
| 9.2 Physical access controls | Compliant | Azure data center security |
| 9.3 Physical access authorized | Compliant | No on-premises CDE |
| 9.4 Media with CHD secured | N/A | No physical media with CHD |
| 9.5 POI devices protected | N/A | No POI devices |

**Note:** RideFlow operates entirely in Azure cloud. Physical security is managed by Microsoft Azure, which maintains PCI-DSS Level 1 certification.

### Requirement 10: Log and Monitor All Access

| Sub-Requirement | Status | Implementation |
|-----------------|--------|----------------|
| 10.1 Processes and mechanisms defined | Compliant | Logging and monitoring policy |
| 10.2 Audit logs implemented | Compliant | Comprehensive logging |
| 10.3 Audit logs protected | Compliant | Immutable storage, encryption |
| 10.4 Audit logs reviewed | Compliant | Automated + manual review |
| 10.5 Audit log history retained | Compliant | 1 year online, 7 years archive |
| 10.6 Time synchronization | Compliant | NTP to Azure time service |
| 10.7 Critical security events detected | Compliant | SIEM alerting |

**Logged Events:**

| Event Type | Log Level | Retention |
|------------|-----------|-----------|
| Authentication attempts | All | 90 days |
| Payment transactions | All | 7 years |
| Administrative access | All | 7 years |
| Configuration changes | All | 7 years |
| Security alerts | All | 7 years |
| API access | Summary | 90 days |

### Requirement 11: Test Security of Systems Regularly

| Sub-Requirement | Status | Implementation |
|-----------------|--------|----------------|
| 11.1 Processes and mechanisms defined | Compliant | Security testing policy |
| 11.2 Wireless access points identified | N/A | No wireless in CDE |
| 11.3 Vulnerabilities identified and addressed | Compliant | Quarterly ASV scans |
| 11.4 External and internal penetration testing | Compliant | Annual penetration test |
| 11.5 Intrusions detected and responded to | Compliant | IDS/IPS, SIEM alerts |
| 11.6 Unauthorized changes detected | Compliant | File integrity monitoring |

**Testing Schedule:**

| Test Type | Frequency | Responsible Party |
|-----------|-----------|-------------------|
| Vulnerability scan (internal) | Weekly | Security Team |
| ASV scan (external) | Quarterly | Approved Scanning Vendor |
| Penetration test | Annually | Third-party firm |
| Segmentation test | Annually | Third-party firm |
| Web application test | Annually | Third-party firm |

### Requirement 12: Support Information Security with Policies

| Sub-Requirement | Status | Implementation |
|-----------------|--------|----------------|
| 12.1 Security policy maintained | Compliant | This document + policy suite |
| 12.2 Acceptable usage policies | Compliant | Employee handbook |
| 12.3 Risks formally identified | Compliant | Annual risk assessment |
| 12.4 PCI-DSS responsibilities defined | Compliant | RACI matrix |
| 12.5 Information security assigned | Compliant | CISO role |
| 12.6 Security awareness education | Compliant | Annual training |
| 12.7 Personnel screened | Compliant | Background checks |
| 12.8 TPSP relationships managed | Compliant | Vendor management |
| 12.9 TPSPs acknowledge responsibilities | Compliant | Contractual requirements |
| 12.10 Incident response plan | Compliant | Documented and tested |

---

## 5. Payment Data Handling

### 5.1 Payment Flow Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           RIDER FLOW                                     │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│  1. Add Payment Method                                                   │
│  ┌────────────┐    ┌────────────┐    ┌────────────┐    ┌────────────┐   │
│  │ RideFlow   │───►│ Stripe     │───►│ Stripe     │───►│ RideFlow   │   │
│  │ Mobile App │    │ SDK        │    │ API        │    │ Backend    │   │
│  │            │    │ (Secure    │    │            │    │            │   │
│  │ "Add Card" │    │ Element)   │    │ Tokenize   │    │ Store Token│   │
│  └────────────┘    └────────────┘    └────────────┘    └────────────┘   │
│                    Card data          Returns           Only token       │
│                    entered here       token             stored           │
│                                                                          │
│  2. Process Payment                                                      │
│  ┌────────────┐    ┌────────────┐    ┌────────────┐    ┌────────────┐   │
│  │ RideFlow   │───►│ RideFlow   │───►│ Stripe     │───►│ Card       │   │
│  │ Payment    │    │ Payment    │    │ API        │    │ Network    │   │
│  │ Service    │    │ Service    │    │            │    │            │   │
│  │ Send token │    │ Forward    │    │ Process    │    │ Authorize  │   │
│  │ + amount   │    │ to Stripe  │    │ payment    │    │ transaction│   │
│  └────────────┘    └────────────┘    └────────────┘    └────────────┘   │
│                                                                          │
└─────────────────────────────────────────────────────────────────────────┘
```

### 5.2 Supported Payment Methods

| Method | Provider | PCI Scope |
|--------|----------|-----------|
| Credit/Debit Card | Stripe, Braintree | Tokenized via SDK |
| Apple Pay | Stripe | Device tokenization |
| Google Pay | Stripe | Device tokenization |
| PayPal | PayPal | Redirect-based, no CHD |
| Mobile Money | Flutterwave, Paystack | Alternative payment |
| RideFlow Wallet | Internal | Prepaid balance |

### 5.3 Data Storage Schema

```sql
-- payment_methods table
CREATE TABLE payment_methods (
    id              UUID PRIMARY KEY,
    user_id         UUID NOT NULL,
    type            VARCHAR(50) NOT NULL,  -- 'card', 'paypal', etc.
    provider        VARCHAR(50) NOT NULL,  -- 'stripe', 'paypal', etc.

    -- Display information only (NOT sensitive)
    last_four       VARCHAR(4),            -- Last 4 digits only
    brand           VARCHAR(50),           -- 'visa', 'mastercard', etc.
    exp_month       INTEGER,               -- Expiration month
    exp_year        INTEGER,               -- Expiration year
    fingerprint     VARCHAR(255),          -- Duplicate detection

    -- Tokenized references (encrypted at rest)
    provider_customer_id VARCHAR(255),     -- Customer ID at provider
    provider_token  VARCHAR(255) NOT NULL, -- Payment method token

    -- Metadata
    billing_name    VARCHAR(255),          -- Optional billing name
    billing_email   VARCHAR(255),          -- Optional billing email
    billing_address JSONB,                 -- Optional address (encrypted)

    is_default      BOOLEAN DEFAULT FALSE,
    is_verified     BOOLEAN DEFAULT FALSE,

    created_at      TIMESTAMP DEFAULT NOW(),
    updated_at      TIMESTAMP,
    deleted_at      TIMESTAMP              -- Soft delete
);

-- Indexes for performance
CREATE INDEX idx_payment_methods_user ON payment_methods(user_id);
CREATE INDEX idx_payment_methods_provider ON payment_methods(provider);
```

### 5.4 Data Not Stored

The following data is NEVER stored in RideFlow systems:

| Data Element | Handling |
|--------------|----------|
| Full card number (PAN) | Never received; tokenized by payment SDK |
| CVV/CVC/CVV2 | Never received; entered directly to processor |
| PIN | Not applicable |
| Magnetic stripe data | Not applicable |
| Track 1/Track 2 data | Not applicable |

---

## 6. Encryption Measures

### 6.1 Encryption at Rest

| Data Type | Encryption Method | Key Management |
|-----------|-------------------|----------------|
| PostgreSQL Database | Azure TDE (AES-256) | Azure-managed |
| Blob Storage | Azure SSE (AES-256) | Customer-managed (Key Vault) |
| Redis Cache | In-memory only | N/A |
| Backups | AES-256 | Customer-managed |
| Secrets | AWS Secrets Manager | HSM-backed |

### 6.2 Encryption in Transit

| Connection | Protocol | Cipher Suites |
|------------|----------|---------------|
| External API | TLS 1.3 | AEAD ciphers only |
| Internal services | mTLS 1.2+ | Strong ciphers |
| Database connections | TLS 1.2+ | Azure-enforced |
| Payment processor | TLS 1.3 | Processor-specified |

**TLS Configuration:**

```yaml
# Minimum TLS settings
tls_minimum_version: "TLSv1.2"
tls_preferred_version: "TLSv1.3"
cipher_suites:
  - TLS_AES_256_GCM_SHA384
  - TLS_CHACHA20_POLY1305_SHA256
  - TLS_AES_128_GCM_SHA256
  - ECDHE-ECDSA-AES256-GCM-SHA384
  - ECDHE-RSA-AES256-GCM-SHA384
```

### 6.3 Key Management

| Key Type | Storage | Rotation | Access |
|----------|---------|----------|--------|
| Database encryption keys | AWS Secrets Manager | Annual | DBA + Security only |
| API signing keys | AWS Secrets Manager | Annual | Security only |
| Payment provider keys | AWS Secrets Manager | Per provider policy | Payment team only |
| SSL/TLS certificates | AWS Secrets Manager | 90 days | Automated |
| Service-to-service keys | Workload Identity | N/A (short-lived) | Automated |

### 6.4 Key Vault Configuration

```hcl
resource "azurerm_key_vault" "pci" {
  name                = "rideflow-pci-kv"
  resource_group_name = var.resource_group_name
  location            = var.location
  sku_name            = "premium"  # HSM-backed

  tenant_id = var.tenant_id

  # Network ACL - restrict to allowed networks only
  network_acls {
    bypass                     = "AzureServices"
    default_action             = "Deny"
    virtual_network_subnet_ids = [var.aks_subnet_id]
    ip_rules                   = []
  }

  # Soft delete and purge protection
  soft_delete_retention_days = 90
  purge_protection_enabled   = true

  # Audit logging
  enable_rbac_authorization = true
}
```

---

## 7. Access Control

### 7.1 Role-Based Access Control

**CDE Access Roles:**

| Role | Access Level | Approval Required |
|------|--------------|-------------------|
| Payment Service Admin | Full access to payment service | CISO + CTO |
| Payment Support | Read access to transactions | Manager |
| Developer | Deploy only, no data access | Team Lead |
| Security Auditor | Read logs, configurations | CISO |
| Incident Responder | Temporary elevated access | Security Team + JIT |

### 7.2 Least Privilege Implementation

```yaml
# Kubernetes RBAC for Payment Service
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: payment-service-role
  namespace: payment
rules:
  - apiGroups: [""]
    resources: ["pods", "services"]
    verbs: ["get", "list"]
  - apiGroups: [""]
    resources: ["pods/log"]
    verbs: ["get"]
  # No access to secrets, configmaps with sensitive data
```

### 7.3 Multi-Factor Authentication

| Access Point | MFA Method | Enforcement |
|--------------|------------|-------------|
| Azure Portal | AWS IAM MFA | Required |
| Kubernetes (kubectl) | AWS IAM + MFA | Required |
| Database Admin | AWS IAM + MFA + JIT | Required |
| Payment Provider Dashboard | Provider MFA | Required |
| VPN Access | Certificate + MFA | Required |

### 7.4 Access Review Schedule

| Review Type | Frequency | Reviewer |
|-------------|-----------|----------|
| CDE access list | Monthly | Security Team |
| Admin privileges | Quarterly | CISO |
| Service accounts | Quarterly | DevOps + Security |
| Third-party access | Semi-annually | Vendor Management |

---

## 8. Network Security

### 8.1 Network Segmentation

```
┌─────────────────────────────────────────────────────────────────────┐
│                           Internet                                   │
└─────────────────────────────────┬───────────────────────────────────┘
                                  │
                    ┌─────────────▼─────────────┐
                    │    Azure Front Door       │
                    │    (WAF + DDoS)           │
                    └─────────────┬─────────────┘
                                  │
        ┌─────────────────────────┼─────────────────────────┐
        │                    Azure VNet                      │
        │  ┌─────────────────────┴─────────────────────┐    │
        │  │              DMZ Subnet                    │    │
        │  │        (API Gateway / Ingress)             │    │
        │  └─────────────────────┬─────────────────────┘    │
        │                        │                          │
        │  ┌──────────────┬──────┴──────┬──────────────┐   │
        │  │              │             │              │   │
        │  ▼              ▼             ▼              ▼   │
        │ ┌────┐       ┌────┐       ┌─────┐       ┌────┐   │
        │ │App │       │App │       │ CDE │       │App │   │
        │ │Zone│       │Zone│       │Zone │       │Zone│   │
        │ │ 1  │       │ 2  │       │     │       │ 3  │   │
        │ └────┘       └────┘       └──┬──┘       └────┘   │
        │                              │                    │
        │  ┌───────────────────────────┼───────────────┐   │
        │  │                 Data Subnet               │   │
        │  │    PostgreSQL (CDE)    │   Redis          │   │
        │  └───────────────────────────────────────────┘   │
        └───────────────────────────────────────────────────┘
```

### 8.2 Network Policies

```yaml
# Kubernetes Network Policy - Payment Service
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: payment-service-network-policy
  namespace: payment
spec:
  podSelector:
    matchLabels:
      app: payment-service
  policyTypes:
    - Ingress
    - Egress
  ingress:
    - from:
        - namespaceSelector:
            matchLabels:
              name: api-gateway
        - podSelector:
            matchLabels:
              app: api-gateway
      ports:
        - protocol: TCP
          port: 3006
  egress:
    - to:
        - namespaceSelector:
            matchLabels:
              name: database
      ports:
        - protocol: TCP
          port: 5432
    - to:
        - ipBlock:
            cidr: 0.0.0.0/0  # Payment processors
      ports:
        - protocol: TCP
          port: 443
```

### 8.3 Firewall Rules

| Source | Destination | Port | Protocol | Action |
|--------|-------------|------|----------|--------|
| Internet | Azure Front Door | 443 | HTTPS | Allow |
| Azure Front Door | API Gateway | 443 | HTTPS | Allow |
| API Gateway | Payment Service | 3006 | HTTP | Allow |
| Payment Service | PostgreSQL | 5432 | PostgreSQL | Allow |
| Payment Service | Stripe API | 443 | HTTPS | Allow |
| Payment Service | PayPal API | 443 | HTTPS | Allow |
| * | * | * | * | Deny |

---

## 9. Vulnerability Management

### 9.1 Vulnerability Scanning

| Scan Type | Tool | Frequency | Scope |
|-----------|------|-----------|-------|
| Container images | Trivy | Every build | All images |
| Dependencies | npm audit, Snyk | Daily | All packages |
| Infrastructure | Qualys/Nessus | Weekly | All systems |
| External (ASV) | Approved Vendor | Quarterly | Public-facing |
| Web application | OWASP ZAP | Monthly | APIs, web apps |

### 9.2 Patch Management

| Severity | Patch Timeline | Notes |
|----------|----------------|-------|
| Critical | 24-48 hours | Emergency change process |
| High | 7 days | Standard change process |
| Medium | 30 days | Standard change process |
| Low | 90 days | Scheduled maintenance |

### 9.3 Secure Development

| Practice | Implementation |
|----------|----------------|
| Code Review | Required for all changes |
| Security Review | For payment-related changes |
| Dependency Scanning | Automated in CI |
| Secret Detection | Pre-commit hooks |
| SAST | Planned - Semgrep |
| DAST | Planned - OWASP ZAP |

---

## 10. Monitoring and Logging

### 10.1 Logged Events

| Event Category | Log Contents | Retention |
|----------------|--------------|-----------|
| Payment transactions | Transaction ID, amount, status, timestamp | 7 years |
| Authentication | User ID, result, IP, timestamp | 1 year |
| Authorization | User ID, resource, action, result | 1 year |
| Admin actions | Admin ID, action, target, timestamp | 7 years |
| Configuration changes | User, change description, before/after | 7 years |
| Security events | Event type, details, severity | 7 years |

### 10.2 Log Protection

| Protection Measure | Implementation |
|-------------------|----------------|
| Immutability | Azure Immutable Blob Storage |
| Encryption | AES-256 at rest |
| Access Control | Security team only |
| Integrity | Hash verification |
| Backup | Separate storage account |

### 10.3 Monitoring Alerts

| Alert | Threshold | Response |
|-------|-----------|----------|
| Failed payment attempts | 10/minute | Investigate immediately |
| Unusual transaction volume | 200% of baseline | Review within 15 minutes |
| Admin access to CDE | Any access | Log and review |
| Configuration changes | Any change | Review within 1 hour |
| Firewall denies | 100/minute | Investigate within 15 minutes |

### 10.4 SIEM Integration

All CDE logs are forwarded to Azure Sentinel for:

- Correlation with other security events
- Anomaly detection using ML
- Automated playbook execution
- Compliance reporting

---

## 11. Third-Party Payment Processors

### 11.1 Processor Compliance Status

| Processor | PCI-DSS Level | AoC Received | Last Validated |
|-----------|---------------|--------------|----------------|
| Stripe | Level 1 | Yes | [Date] |
| PayPal | Level 1 | Yes | [Date] |
| Braintree | Level 1 | Yes | [Date] |
| Flutterwave | Level 1 | Yes | [Date] |
| Paystack | Level 1 | Yes | [Date] |

### 11.2 Processor Responsibilities

| Responsibility | RideFlow | Processor |
|----------------|----------|-----------|
| Card data collection | No | Yes |
| Card data storage | No | Yes |
| Card data transmission | No | Yes |
| Token storage | Yes | Yes |
| Transaction processing | No | Yes |
| Fraud detection | Partial | Yes |
| PCI compliance | SAQ A | Level 1 certification |

### 11.3 Processor Integration Security

| Processor | Integration Method | Security Features |
|-----------|-------------------|-------------------|
| Stripe | SDK + API | Secure Elements, 3D Secure, Radar |
| PayPal | Redirect | OAuth, Webhooks HMAC |
| Braintree | Drop-in UI | Encrypted fields, 3D Secure |
| Flutterwave | SDK | Encrypted payloads |
| Paystack | Inline popup | Encrypted connection |

---

## 12. Incident Response

### 12.1 Payment-Related Incidents

| Incident Type | Severity | Response Time |
|---------------|----------|---------------|
| Suspected data breach | Critical | Immediate |
| Unauthorized transactions | High | 15 minutes |
| Payment processing failure | High | 30 minutes |
| Fraud attempt detected | Medium | 1 hour |
| Failed security scan | Medium | 4 hours |

### 12.2 Incident Response Team

| Role | Responsibility | Contact |
|------|---------------|---------|
| Incident Commander | Overall coordination | On-call rotation |
| Security Lead | Investigation, containment | CISO |
| Payment Lead | Transaction analysis | Payment team lead |
| Legal | Regulatory notification | Legal counsel |
| Communications | Stakeholder communication | PR team |

### 12.3 Breach Response Procedure

```
1. Detection and Containment (0-1 hour)
   ├── Identify scope of potential breach
   ├── Preserve evidence
   ├── Isolate affected systems
   └── Notify Incident Commander

2. Investigation (1-24 hours)
   ├── Forensic analysis
   ├── Identify attack vector
   ├── Determine data affected
   └── Document findings

3. Notification (24-72 hours)
   ├── Card brands (via processor)
   ├── Regulatory authorities
   ├── Affected customers
   └── Law enforcement (if applicable)

4. Recovery (24-168 hours)
   ├── Remediate vulnerabilities
   ├── Restore services
   ├── Implement additional controls
   └── Update documentation

5. Post-Incident (1-4 weeks)
   ├── Root cause analysis
   ├── Lessons learned
   ├── Control improvements
   └── Report to stakeholders
```

---

## 13. Compliance Status and Attestation

### 13.1 Current Compliance Status

| Requirement | Status | Evidence |
|-------------|--------|----------|
| Requirement 1: Network Security | Compliant | Network diagrams, firewall rules |
| Requirement 2: Secure Configuration | Compliant | Configuration standards |
| Requirement 3: Protect Stored Data | Compliant | Tokenization architecture |
| Requirement 4: Encrypt Transmission | Compliant | TLS configuration |
| Requirement 5: Anti-Malware | Compliant | Scanning reports |
| Requirement 6: Secure Development | Compliant | SDLC documentation |
| Requirement 7: Restrict Access | Compliant | RBAC policies |
| Requirement 8: Authentication | Compliant | MFA configuration |
| Requirement 9: Physical Security | N/A (Cloud) | Azure attestation |
| Requirement 10: Logging | Compliant | Log configurations |
| Requirement 11: Testing | Compliant | Scan and test reports |
| Requirement 12: Security Policy | Compliant | Policy documents |

### 13.2 Self-Assessment Questionnaire

| SAQ Type | Applicability |
|----------|---------------|
| SAQ A | Applicable - Card data fully outsourced |
| SAQ A-EP | Not applicable |
| SAQ B | Not applicable |
| SAQ C | Not applicable |
| SAQ D | Not applicable |

### 13.3 Attestation of Compliance

RideFlow attests that:

1. We do not store, process, or transmit cardholder data on our systems
2. All cardholder data is handled exclusively by PCI-DSS Level 1 certified payment processors
3. We have implemented all applicable controls for an SAQ A merchant
4. We undergo quarterly ASV scans of our public-facing systems
5. We conduct annual penetration testing
6. We maintain this documentation and review it annually

**Attestation Date:** December 28, 2025
**Attested By:** [CISO Name], Chief Information Security Officer

---

## 14. Remediation Tracking

### 14.1 Open Items

| ID | Finding | Severity | Status | Target Date |
|----|---------|----------|--------|-------------|
| PCI-001 | Implement SAST in CI pipeline | Medium | In Progress | Q1 2026 |
| PCI-002 | Add DAST scanning | Medium | Planned | Q2 2026 |
| PCI-003 | Formalize annual PCI training | Low | Planned | Q1 2026 |

### 14.2 Completed Remediations

| ID | Finding | Severity | Completed | Evidence |
|----|---------|----------|-----------|----------|
| PCI-000 | Initial documentation | N/A | Dec 2025 | This document |

### 14.3 Review Schedule

| Review Type | Frequency | Next Review |
|-------------|-----------|-------------|
| This document | Annually | December 2026 |
| Control effectiveness | Quarterly | March 2026 |
| Processor AoC collection | Annually | December 2026 |
| Penetration test | Annually | Q2 2026 |
| ASV scan | Quarterly | Q1 2026 |

---

## Document History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | December 28, 2025 | CISO | Initial document |

---

*This document is classified as CONFIDENTIAL and intended for internal use only. Unauthorized distribution is prohibited.*
