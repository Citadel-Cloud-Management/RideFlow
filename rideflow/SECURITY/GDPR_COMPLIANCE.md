# RideFlow GDPR Compliance Documentation

**Document Version:** 1.0
**Last Updated:** 2025-12-28
**Document Owner:** RideFlow Data Protection Officer
**Classification:** Internal - Compliance

---

## Table of Contents

1. [Introduction](#1-introduction)
2. [Legal Basis for Processing](#2-legal-basis-for-processing)
3. [Personal Data Inventory](#3-personal-data-inventory)
4. [Data Storage and Locations](#4-data-storage-and-locations)
5. [Data Retention Policies](#5-data-retention-policies)
6. [Data Subject Rights](#6-data-subject-rights)
7. [Data Protection Measures](#7-data-protection-measures)
8. [Third-Party Processors](#8-third-party-processors)
9. [Data Breach Procedures](#9-data-breach-procedures)
10. [Audit and Compliance](#10-audit-and-compliance)

---

## 1. Introduction

### 1.1 Purpose

This document outlines RideFlow's compliance with the General Data Protection Regulation (GDPR) (EU) 2016/679 and applicable data protection laws. It serves as a reference for internal stakeholders, auditors, and regulatory authorities.

### 1.2 Scope

This policy applies to all personal data processed by RideFlow, including:
- Rider personal data
- Driver personal data
- Administrative user data
- Support staff data
- Third-party integration data

### 1.3 Data Controller Information

| Attribute | Value |
|-----------|-------|
| **Legal Entity** | RideFlow Technologies Ltd. |
| **Registration Number** | [Company Registration Number] |
| **Registered Address** | [Company Address] |
| **Data Protection Officer** | dpo@rideflow.com |
| **EU Representative** | [EU Representative Details] |

---

## 2. Legal Basis for Processing

RideFlow processes personal data under the following legal bases as defined in GDPR Article 6:

### 2.1 Contract Performance (Article 6(1)(b))

| Data Category | Purpose | Services |
|---------------|---------|----------|
| User identification data | Account creation and management | All services |
| Contact information | Service delivery notifications | Notification, SMS, Email |
| Location data | Ride matching and navigation | Ride, Matching, Maps services |
| Payment data | Transaction processing | Payment, Subscription services |
| Driver verification | Service enablement | Driver, Safety services |

### 2.2 Legal Obligation (Article 6(1)(c))

| Data Category | Purpose | Regulatory Requirement |
|---------------|---------|----------------------|
| Transaction records | Tax compliance | Local tax authorities |
| Driver documents | Transportation licensing | Transport regulatory bodies |
| Safety incident data | Regulatory reporting | Transport safety authorities |
| Financial records | Anti-money laundering | Financial regulators |

### 2.3 Legitimate Interest (Article 6(1)(f))

| Data Category | Purpose | Legitimate Interest Assessment |
|---------------|---------|------------------------------|
| Usage analytics | Platform improvement | Documented LIA available |
| Fraud indicators | Security protection | Documented LIA available |
| Performance metrics | Service optimization | Documented LIA available |

### 2.4 Consent (Article 6(1)(a))

| Data Category | Purpose | Consent Mechanism |
|---------------|---------|-------------------|
| Marketing communications | Promotional offers | Opt-in checkbox, revocable |
| Location tracking (background) | Enhanced features | Explicit permission request |
| Third-party data sharing | Partner promotions | Separate consent form |

---

## 3. Personal Data Inventory

### 3.1 Rider Personal Data

#### 3.1.1 Identity Data

| Field | Data Type | Sensitivity | Service | Database Table |
|-------|-----------|-------------|---------|----------------|
| `id` | UUID | Low | User Service | `users` |
| `email` | String | High (PII) | User Service | `users` |
| `phone` | String | High (PII) | User Service | `users` |
| `firstName` | String | Medium (PII) | User Service | `users` |
| `lastName` | String | Medium (PII) | User Service | `users` |
| `profilePhotoUrl` | URL | Medium | User Service | `users` |
| `dateOfBirth` | DateTime | High (PII) | User Service | `profiles` |
| `gender` | Enum | Medium (PII) | User Service | `profiles` |

#### 3.1.2 Contact and Location Data

| Field | Data Type | Sensitivity | Service | Database Table |
|-------|-----------|-------------|---------|----------------|
| `streetAddress` | String | High (PII) | User Service | `addresses` |
| `city` | String | Medium | User Service | `addresses` |
| `state` | String | Medium | User Service | `addresses` |
| `postalCode` | String | Medium (PII) | User Service | `addresses` |
| `latitude` | Float | High (PII) | User Service | `addresses`, `favorites` |
| `longitude` | Float | High (PII) | User Service | `addresses`, `favorites` |

#### 3.1.3 Emergency Contact Data

| Field | Data Type | Sensitivity | Service | Database Table |
|-------|-----------|-------------|---------|----------------|
| `name` | String | Medium (PII) | User Service | `emergency_contacts` |
| `phone` | String | High (PII) | User Service | `emergency_contacts` |
| `relationship` | String | Low | User Service | `emergency_contacts` |

### 3.2 Driver Personal Data

#### 3.2.1 Identity and Verification Data

| Field | Data Type | Sensitivity | Service | Database Table |
|-------|-----------|-------------|---------|----------------|
| `first_name` | String | Medium (PII) | Driver Service | `drivers` |
| `last_name` | String | Medium (PII) | Driver Service | `drivers` |
| `email` | String | High (PII) | Driver Service | `drivers` |
| `phone` | String | High (PII) | Driver Service | `drivers` |
| `date_of_birth` | DateTime | High (PII) | Driver Service | `drivers` |
| `license_number` | String | High (PII) | Driver Service | `drivers` |
| `license_expiry` | DateTime | Medium | Driver Service | `drivers` |

#### 3.2.2 Vehicle Data

| Field | Data Type | Sensitivity | Service | Database Table |
|-------|-----------|-------------|---------|----------------|
| `license_plate` | String | High (PII) | Driver Service | `vehicles` |
| `insurance_number` | String | High (PII) | Driver Service | `vehicles` |
| `make` | String | Low | Driver Service | `vehicles` |
| `model` | String | Low | Driver Service | `vehicles` |

#### 3.2.3 Document Data

| Field | Data Type | Sensitivity | Service | Database Table |
|-------|-----------|-------------|---------|----------------|
| `file_url` | URL | High (PII) | Driver Service | `documents` |
| `type` | String | Low | Driver Service | `documents` |

### 3.3 Authentication Data

| Field | Data Type | Sensitivity | Service | Database Table |
|-------|-----------|-------------|---------|----------------|
| `passwordHash` | String | Critical | Auth Service | `users` |
| `tokenHash` | String | Critical | Auth Service | `refresh_tokens` |
| `ipAddress` | String | Medium (PII) | Auth Service | `sessions`, `login_attempts` |
| `userAgent` | String | Low | Auth Service | `sessions` |
| `deviceId` | String | Medium | Auth Service | `sessions` |

### 3.4 Payment Data

| Field | Data Type | Sensitivity | Service | Database Table |
|-------|-----------|-------------|---------|----------------|
| `last_four` | String | Medium | Payment Service | `payment_methods` |
| `brand` | String | Low | Payment Service | `payment_methods` |
| `billing_name` | String | High (PII) | Payment Service | `payment_methods` |
| `billing_email` | String | High (PII) | Payment Service | `payment_methods` |
| `billing_address` | JSON | High (PII) | Payment Service | `payment_methods` |
| `provider_token` | String | Critical | Payment Service | `payment_methods` |

### 3.5 Trip/Ride Data

| Field | Data Type | Sensitivity | Service | Database Table |
|-------|-----------|-------------|---------|----------------|
| `pickup_location` | JSON | High (PII) | Ride Service | `trips` |
| `pickup_address` | String | High (PII) | Ride Service | `trips` |
| `dropoff_location` | JSON | High (PII) | Ride Service | `trips` |
| `dropoff_address` | String | High (PII) | Ride Service | `trips` |
| `route_polyline` | String | High (PII) | Ride Service | `trips` |

---

## 4. Data Storage and Locations

### 4.1 Primary Data Stores

| Storage System | Location | Data Categories | Encryption |
|----------------|----------|-----------------|------------|
| Azure PostgreSQL | West Europe | All structured data | AES-256 at rest, TLS 1.3 in transit |
| Azure Blob Storage | West Europe | Documents, Photos | AES-256 at rest, TLS 1.3 in transit |
| Azure Redis Cache | West Europe | Session data, Tokens | In-memory, TLS 1.3 in transit |
| Azure Cosmos DB | West Europe | Geolocation, Analytics | AES-256 at rest, TLS 1.3 in transit |

### 4.2 Secondary/Backup Locations

| Storage System | Location | Purpose | Retention |
|----------------|----------|---------|-----------|
| Azure Backup | West Europe | Disaster recovery | 30 days |
| Azure Archive | North Europe | Long-term compliance | Per retention policy |

### 4.3 Data Processing Locations

All data processing occurs within the European Economic Area (EEA) unless:
- Explicit user consent is obtained
- Standard Contractual Clauses (SCCs) are in place
- Adequacy decision exists for destination country

### 4.4 International Transfers

| Destination | Safeguard | Data Categories |
|-------------|-----------|-----------------|
| United States (Payment Processors) | SCCs + DPA | Tokenized payment data only |
| No other international transfers | N/A | N/A |

---

## 5. Data Retention Policies

### 5.1 Active User Data

| Data Category | Retention Period | Trigger for Deletion |
|---------------|------------------|---------------------|
| Account profile data | Duration of account + 30 days | Account deletion request |
| Contact information | Duration of account + 30 days | Account deletion request |
| Emergency contacts | Duration of account | Account deletion or manual removal |
| Saved addresses | Duration of account | Account deletion or manual removal |
| Preferences | Duration of account | Account deletion |

### 5.2 Trip and Transaction Data

| Data Category | Retention Period | Legal Basis |
|---------------|------------------|-------------|
| Trip records | 7 years from trip date | Tax compliance, legal claims |
| Payment transactions | 7 years from transaction date | Financial regulations |
| Invoices and receipts | 7 years from issue date | Tax compliance |
| Dispute records | 7 years from resolution | Legal claims period |

### 5.3 Driver Verification Data

| Data Category | Retention Period | Legal Basis |
|---------------|------------------|-------------|
| License documents | Duration of employment + 3 years | Regulatory compliance |
| Insurance documents | Duration of validity + 3 years | Regulatory compliance |
| Background check results | Duration of employment + 1 year | Legitimate interest |
| Vehicle inspection records | Duration of vehicle use + 2 years | Safety regulations |

### 5.4 Security and Audit Data

| Data Category | Retention Period | Legal Basis |
|---------------|------------------|-------------|
| Login attempts | 90 days | Security monitoring |
| Session logs | 90 days | Security and debugging |
| Audit trails | 7 years | Compliance and legal |
| Security incidents | 7 years | Legal and regulatory |

### 5.5 Marketing Data

| Data Category | Retention Period | Trigger for Deletion |
|---------------|------------------|---------------------|
| Marketing preferences | Until consent withdrawal | User opt-out |
| Campaign interaction data | 2 years from interaction | Automatic expiry |
| Analytics data | 26 months (anonymized) | Automatic anonymization |

### 5.6 Data Deletion Schedule

```
Daily:    Expired OTP codes, expired sessions
Weekly:   Failed login attempts > 90 days
Monthly:  Anonymize analytics data > 26 months
Yearly:   Review and purge data exceeding retention periods
```

---

## 6. Data Subject Rights

### 6.1 Right of Access (Article 15)

**Implementation:**

| Method | Endpoint | Response Time |
|--------|----------|---------------|
| In-App | Settings > Privacy > Download My Data | 30 days |
| API | `POST /api/v1/privacy/data-export` | 30 days |
| Email | privacy@rideflow.com | 30 days |

**Data Provided:**
- Complete profile information
- Trip history with locations
- Payment transaction history
- Communication preferences
- Account activity logs
- Any data shared with third parties

### 6.2 Right to Rectification (Article 16)

**Implementation:**

| Method | Capability |
|--------|------------|
| In-App | Edit profile, addresses, payment methods |
| API | `PUT /api/v1/users/{userId}` |
| Support | Contact support for data corrections |

**Verification Required:**
- Email/phone verification for contact changes
- Re-authentication for sensitive data changes

### 6.3 Right to Erasure (Article 17)

**Implementation:**

| Method | Endpoint | Processing Time |
|--------|----------|-----------------|
| In-App | Settings > Account > Delete Account | 30 days |
| API | `DELETE /api/v1/privacy/data-deletion` | 30 days |
| Email | privacy@rideflow.com | 30 days |

**Data Deleted:**
- Profile and identity information
- Saved addresses and favorites
- Emergency contacts
- Payment method tokens
- Preferences and settings
- Photo and document files

**Data Retained (Legal Obligation):**
- Transaction records (anonymized) - 7 years
- Tax-relevant data (anonymized) - 7 years
- Safety incident data (anonymized) - 7 years
- Fraud investigation data - Until case closure + 7 years

### 6.4 Right to Data Portability (Article 20)

**Implementation:**

| Method | Format | Endpoint |
|--------|--------|----------|
| In-App Export | JSON, CSV | Settings > Privacy > Export Data |
| API | JSON | `POST /api/v1/privacy/data-export` |

**Portable Data Categories:**
- Profile information
- Trip history
- Payment history
- Preferences
- Ratings given and received

### 6.5 Right to Restrict Processing (Article 18)

**Implementation:**

Users can restrict processing in the following scenarios:
- Accuracy contested (pending verification)
- Processing is unlawful (erasure not desired)
- Data needed for legal claims
- Pending objection verification

**Method:** Contact privacy@rideflow.com or support

### 6.6 Right to Object (Article 21)

**Implementation:**

| Processing Activity | Objection Method | Effect |
|--------------------|------------------|--------|
| Direct marketing | In-app toggle or unsubscribe link | Immediate cessation |
| Profiling | Settings > Privacy > Disable Profiling | Disables AI recommendations |
| Analytics | Settings > Privacy > Analytics | Opt-out of analytics |

### 6.7 Right Not to be Subject to Automated Decision-Making (Article 22)

**Automated Decisions Made:**
- Surge pricing calculation
- Driver-rider matching
- Fraud detection blocking

**Safeguards:**
- Human review available for all blocking decisions
- Appeal mechanism via support
- Transparent explanation of factors

---

## 7. Data Protection Measures

### 7.1 Technical Measures

#### 7.1.1 Encryption

| Layer | Method | Standard |
|-------|--------|----------|
| Data at Rest | AES-256 | FIPS 140-2 validated |
| Data in Transit | TLS 1.3 | Perfect Forward Secrecy |
| Database Fields | Application-level encryption | For PII fields |
| Backups | AES-256 | Customer-managed keys |

#### 7.1.2 Access Controls

| Control | Implementation |
|---------|----------------|
| Authentication | JWT tokens with short expiry |
| Authorization | Role-based access control (RBAC) |
| Session Management | Secure session tokens, automatic expiry |
| API Security | Rate limiting, WAF protection |

#### 7.1.3 Data Minimization

- Only required data collected during registration
- Optional fields clearly marked
- Location data collected only when necessary
- Payment data tokenized via third-party processors

### 7.2 Organizational Measures

| Measure | Implementation |
|---------|----------------|
| Staff Training | Annual GDPR training for all employees |
| Access Review | Quarterly access rights review |
| Vendor Assessment | Privacy impact assessment for all vendors |
| Incident Response | 72-hour notification procedure |
| DPO Appointment | Designated Data Protection Officer |

### 7.3 Privacy by Design

- Privacy impact assessments for new features
- Data minimization in schema design
- Pseudonymization where possible
- Default privacy-protective settings
- Secure development lifecycle (SDLC)

---

## 8. Third-Party Processors

### 8.1 Payment Processors

| Processor | Purpose | Data Shared | Safeguards |
|-----------|---------|-------------|------------|
| Stripe | Card payments | Tokenized card data | DPA, PCI-DSS |
| PayPal | Alternative payments | Email, transaction amount | DPA, SCCs |
| Paystack | African payments | Tokenized data | DPA |
| Flutterwave | African payments | Tokenized data | DPA |

### 8.2 Infrastructure Providers

| Provider | Purpose | Data Processed | Safeguards |
|----------|---------|----------------|------------|
| Microsoft Azure | Cloud hosting | All data | DPA, ISO 27001, SOC 2 |
| Azure Cache | Session storage | Session tokens | DPA, encryption |
| Azure CDN | Content delivery | Static content only | DPA |

### 8.3 Communication Providers

| Provider | Purpose | Data Shared | Safeguards |
|----------|---------|-------------|------------|
| Twilio | SMS notifications | Phone numbers, messages | DPA, SOC 2 |
| SendGrid | Email communications | Email addresses | DPA, SOC 2 |
| Firebase | Push notifications | Device tokens | DPA, SOC 2 |

### 8.4 Mapping Services

| Provider | Purpose | Data Shared | Safeguards |
|----------|---------|-------------|------------|
| Google Maps | Navigation | Anonymized routes | DPA, SCCs |
| Azure Maps | Geocoding | Address data | DPA |

---

## 9. Data Breach Procedures

### 9.1 Detection and Classification

| Severity | Criteria | Response Time |
|----------|----------|---------------|
| Critical | PII of >1000 users, payment data | Immediate |
| High | PII of 100-1000 users | 4 hours |
| Medium | PII of <100 users | 24 hours |
| Low | Non-PII data | 72 hours |

### 9.2 Notification Requirements

#### 9.2.1 Supervisory Authority

| Condition | Timeline | Method |
|-----------|----------|--------|
| Risk to rights and freedoms | Within 72 hours | Official breach form |

#### 9.2.2 Data Subjects

| Condition | Timeline | Method |
|-----------|----------|--------|
| High risk to rights and freedoms | Without undue delay | Email + In-app notification |

### 9.3 Breach Response Team

| Role | Responsibility |
|------|---------------|
| DPO | Regulatory coordination, notification decisions |
| CISO | Technical investigation, containment |
| Legal | Legal assessment, documentation |
| Communications | User notifications, PR |
| CEO | Executive decisions |

---

## 10. Audit and Compliance

### 10.1 Internal Audits

| Audit Type | Frequency | Scope |
|------------|-----------|-------|
| Data inventory review | Quarterly | All data stores |
| Access rights review | Quarterly | All systems |
| Retention compliance | Monthly | Automated checks |
| Third-party review | Annually | All processors |

### 10.2 External Audits

| Audit Type | Frequency | Certifier |
|------------|-----------|-----------|
| ISO 27001 | Annually | [Certification body] |
| SOC 2 Type II | Annually | [Audit firm] |
| GDPR compliance | Annually | [DPA-approved auditor] |

### 10.3 Documentation

| Document | Location | Update Frequency |
|----------|----------|------------------|
| Record of Processing Activities | Internal wiki | Quarterly |
| Data Protection Impact Assessments | Compliance folder | Per project |
| Third-party DPAs | Legal repository | Per contract |
| Consent records | Database | Real-time |

### 10.4 Compliance Contacts

| Contact | Email | Responsibility |
|---------|-------|---------------|
| Data Protection Officer | dpo@rideflow.com | Overall GDPR compliance |
| Privacy Team | privacy@rideflow.com | Data subject requests |
| Security Team | security@rideflow.com | Security incidents |
| Legal Team | legal@rideflow.com | Regulatory matters |

---

## Document History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2025-12-28 | DPO | Initial document |

---

## Appendices

### Appendix A: Data Flow Diagrams

Available in separate technical documentation.

### Appendix B: Record of Processing Activities (ROPA)

Available upon request to DPO.

### Appendix C: Standard Contractual Clauses Template

Available from Legal team.

---

*This document is maintained by the Data Protection Officer and reviewed quarterly or upon significant changes to data processing activities.*
