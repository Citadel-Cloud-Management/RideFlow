# RideFlow Data Processing Agreement

**Document Version:** 1.0
**Effective Date:** January 4, 2026
**Last Updated:** January 4, 2026
**Document Owner:** Data Protection Officer
**Classification:** Confidential - Legal

---

## Table of Contents

1. [Definitions and Interpretation](#1-definitions-and-interpretation)
2. [Scope and Purpose](#2-scope-and-purpose)
3. [Processor Responsibilities](#3-processor-responsibilities)
4. [Sub-Processor List and Management](#4-sub-processor-list-and-management)
5. [Data Handling Procedures](#5-data-handling-procedures)
6. [Security Measures](#6-security-measures)
7. [Audit Rights](#7-audit-rights)
8. [Data Breach Notification](#8-data-breach-notification)
9. [Data Subject Rights](#9-data-subject-rights)
10. [International Transfers](#10-international-transfers)
11. [Term and Termination](#11-term-and-termination)
12. [Annexes](#12-annexes)

---

## 1. Definitions and Interpretation

### 1.1 Definitions

| Term | Definition |
|------|------------|
| **"Controller"** | RideFlow Technologies Ltd., the entity which determines the purposes and means of the processing of Personal Data |
| **"Data Protection Laws"** | GDPR, UK GDPR, and any other applicable data protection legislation |
| **"Data Subject"** | An identified or identifiable natural person whose Personal Data is processed |
| **"EEA"** | European Economic Area |
| **"GDPR"** | Regulation (EU) 2016/679 of the European Parliament and of the Council |
| **"Personal Data"** | Any information relating to an identified or identifiable natural person |
| **"Personal Data Breach"** | A breach of security leading to the accidental or unlawful destruction, loss, alteration, unauthorized disclosure of, or access to, Personal Data |
| **"Processing"** | Any operation performed on Personal Data, including collection, recording, organization, storage, adaptation, retrieval, consultation, use, disclosure, erasure, or destruction |
| **"Processor"** | An entity which processes Personal Data on behalf of the Controller |
| **"Services"** | The services to be provided by the Processor to the Controller under the Principal Agreement |
| **"Standard Contractual Clauses"** or **"SCCs"** | The contractual clauses approved by the European Commission for international data transfers |
| **"Sub-processor"** | Any entity engaged by the Processor to process Personal Data on behalf of the Controller |
| **"Supervisory Authority"** | An independent public authority established pursuant to Article 51 GDPR |
| **"Technical and Organizational Measures"** | Measures to ensure a level of security appropriate to the risk of processing |

### 1.2 Interpretation

- References to legislation include amendments, re-enactments, and successor legislation
- Headings are for convenience and do not affect interpretation
- Words in the singular include the plural and vice versa
- References to "writing" include email and other electronic communications

---

## 2. Scope and Purpose

### 2.1 Purpose of Processing

This Data Processing Agreement ("DPA") sets out the terms under which the Processor shall process Personal Data on behalf of RideFlow Technologies Ltd. ("Controller") in connection with the Services.

### 2.2 Categories of Data Subjects

| Category | Description |
|----------|-------------|
| **Riders** | Individuals using the RideFlow platform to request transportation |
| **Drivers** | Individuals providing transportation services through the platform |
| **Platform Users** | Website visitors, app users, and support contacts |
| **Employees** | RideFlow employees and contractors |
| **Business Contacts** | Representatives of corporate clients and partners |

### 2.3 Categories of Personal Data

| Category | Data Elements |
|----------|---------------|
| **Identity Data** | Name, email, phone, profile photo, date of birth |
| **Contact Data** | Addresses, emergency contacts |
| **Location Data** | GPS coordinates, trip routes, saved locations |
| **Financial Data** | Payment tokens, transaction history, bank details (drivers) |
| **Technical Data** | IP address, device identifiers, browser data |
| **Usage Data** | App interactions, search history, preferences |
| **Driver Documents** | License, insurance, vehicle registration, background check results |
| **Communications** | Support messages, reviews, ratings |

### 2.4 Nature and Purpose of Processing

| Processing Activity | Purpose | Legal Basis |
|---------------------|---------|-------------|
| Account management | Service provision | Contract |
| Trip processing | Core platform functionality | Contract |
| Payment processing | Transaction facilitation | Contract |
| Communication delivery | Service notifications | Contract |
| Analytics | Service improvement | Legitimate interest |
| Security monitoring | Fraud prevention | Legitimate interest |
| Customer support | Query resolution | Contract |
| Compliance reporting | Regulatory requirements | Legal obligation |

### 2.5 Duration of Processing

Processing shall continue for the duration of the Principal Agreement plus such additional period as required for:
- Completion of any ongoing Processing activities
- Compliance with legal retention requirements
- Resolution of any disputes or claims

---

## 3. Processor Responsibilities

### 3.1 General Obligations

The Processor shall:

| Obligation | Reference |
|------------|-----------|
| Process Personal Data only on documented instructions from the Controller | Article 28(3)(a) |
| Ensure persons authorized to process have committed to confidentiality | Article 28(3)(b) |
| Implement appropriate Technical and Organizational Measures | Article 28(3)(c) |
| Respect conditions for engaging Sub-processors | Article 28(3)(d) |
| Assist the Controller with Data Subject rights requests | Article 28(3)(e) |
| Assist the Controller with security and breach obligations | Article 28(3)(f) |
| Delete or return Personal Data after services end | Article 28(3)(g) |
| Make available information to demonstrate compliance | Article 28(3)(h) |

### 3.2 Instructions

3.2.1 The Processor shall:
- Process Personal Data only on documented instructions from the Controller
- Immediately inform the Controller if an instruction infringes Data Protection Laws
- Not process Personal Data other than as instructed unless required by law

3.2.2 Documented instructions include:
- This DPA and its Annexes
- The Principal Agreement
- Written instructions provided via authorized channels

### 3.3 Confidentiality

The Processor shall ensure that:
- Personnel processing Personal Data are subject to confidentiality obligations
- Access to Personal Data is limited to personnel who need access
- Confidentiality obligations survive termination of employment

### 3.4 Records of Processing Activities

The Processor shall maintain records containing:

| Record Element | GDPR Reference |
|----------------|----------------|
| Name and contact details of Processor | Article 30(2)(a) |
| Name and contact details of Controller | Article 30(2)(a) |
| Categories of processing on behalf of Controller | Article 30(2)(b) |
| International transfers and safeguards | Article 30(2)(c) |
| Description of Technical and Organizational Measures | Article 30(2)(d) |

---

## 4. Sub-Processor List and Management

### 4.1 Authorized Sub-Processors

The Controller authorizes the engagement of the following Sub-processors:

#### 4.1.1 Cloud Infrastructure

| Sub-processor | Location | Purpose | Data Processed | Safeguards |
|---------------|----------|---------|----------------|------------|
| Microsoft Azure | EU (Netherlands, Ireland) | Cloud hosting, storage, compute | All service data | GDPR-compliant DPA, ISO 27001 |
| Microsoft Azure (US) | United States | Backup, DR replication | Encrypted backups | SCCs + supplementary measures |

#### 4.1.2 Payment Processing

| Sub-processor | Location | Purpose | Data Processed | Safeguards |
|---------------|----------|---------|----------------|------------|
| Stripe, Inc. | United States | Payment processing | Payment tokens, transaction data | SCCs, PCI-DSS Level 1 |
| PayPal (Europe) | Luxembourg | Alternative payments | Email, transaction data | GDPR-compliant DPA |
| Flutterwave | Nigeria | African payments | Payment tokens | DPA, PCI-DSS |
| Paystack | Nigeria | African payments | Payment tokens | DPA, PCI-DSS |

#### 4.1.3 Communication Services

| Sub-processor | Location | Purpose | Data Processed | Safeguards |
|---------------|----------|---------|----------------|------------|
| Twilio, Inc. | United States | SMS notifications | Phone numbers, message content | SCCs, SOC 2 |
| SendGrid (Twilio) | United States | Email delivery | Email addresses, message content | SCCs, SOC 2 |
| Firebase (Google) | United States | Push notifications | Device tokens | SCCs, ISO 27001 |

#### 4.1.4 Analytics and Monitoring

| Sub-processor | Location | Purpose | Data Processed | Safeguards |
|---------------|----------|---------|----------------|------------|
| Google Analytics | United States | Website analytics | Anonymized usage data | SCCs, anonymization |
| Amplitude | United States | Product analytics | Pseudonymized usage data | SCCs, DPA |
| Sentry | United States | Error monitoring | Error logs, device info | SCCs, DPA |

#### 4.1.5 Customer Support

| Sub-processor | Location | Purpose | Data Processed | Safeguards |
|---------------|----------|---------|----------------|------------|
| Zendesk | United States | Support ticketing | User inquiries, account data | SCCs, SOC 2 |
| Intercom | United States | In-app support | User messages, profile data | SCCs, SOC 2 |

#### 4.1.6 Mapping and Location

| Sub-processor | Location | Purpose | Data Processed | Safeguards |
|---------------|----------|---------|----------------|------------|
| Google Maps Platform | United States | Navigation, geocoding | Anonymized location data | SCCs, data minimization |
| Azure Maps | EU (Netherlands) | Geocoding backup | Address data | GDPR-compliant |

#### 4.1.7 Verification Services

| Sub-processor | Location | Purpose | Data Processed | Safeguards |
|---------------|----------|---------|----------------|------------|
| Checkr | United States | Background checks | Driver personal data | SCCs, SOC 2 |
| Onfido | United Kingdom | Identity verification | ID documents, photos | UK Adequacy, ISO 27001 |

### 4.2 Sub-Processor Engagement Process

4.2.1 **Notification Requirement:**
- The Processor shall notify the Controller at least 30 days before engaging a new Sub-processor
- Notification shall include: name, location, purpose, data categories, and safeguards

4.2.2 **Controller Objection Right:**
- The Controller may object to a new Sub-processor within 14 days of notification
- Objections must be reasonable and based on data protection grounds
- Parties shall negotiate in good faith to resolve objections

4.2.3 **Sub-Processor Agreements:**
- All Sub-processors must enter into agreements imposing equivalent obligations
- Agreements must include audit rights for the Controller
- The Processor remains fully liable for Sub-processor compliance

### 4.3 Sub-Processor Due Diligence

Before engaging a Sub-processor, the Processor shall assess:

| Assessment Area | Requirements |
|-----------------|--------------|
| **Security Posture** | SOC 2 Type II or equivalent certification |
| **Data Protection** | GDPR-compliant processing agreement |
| **International Transfers** | Appropriate safeguards (SCCs, adequacy) |
| **Technical Measures** | Encryption, access controls, monitoring |
| **Incident Response** | Documented breach procedures |

### 4.4 Sub-Processor Monitoring

The Processor shall:
- Conduct annual reviews of Sub-processor compliance
- Obtain updated certifications and attestations
- Monitor Sub-processor security advisories
- Report material changes to the Controller

---

## 5. Data Handling Procedures

### 5.1 Data Collection

| Procedure | Requirements |
|-----------|--------------|
| **Lawful Basis** | Verify legal basis exists before collection |
| **Purpose Limitation** | Collect only for specified, explicit purposes |
| **Data Minimization** | Collect only what is necessary |
| **Accuracy** | Ensure data is accurate at collection |
| **Transparency** | Provide privacy notice at point of collection |

### 5.2 Data Storage

| Procedure | Requirements |
|-----------|--------------|
| **Location** | Store within approved regions (EU primary) |
| **Encryption** | AES-256 encryption at rest |
| **Access Controls** | Role-based access with least privilege |
| **Segmentation** | Logical separation by data type and purpose |
| **Backup** | Regular backups with tested restoration |

### 5.3 Data Processing

| Procedure | Requirements |
|-----------|--------------|
| **Authorization** | Process only as authorized by Controller |
| **Logging** | Log all access and processing activities |
| **Integrity** | Maintain data accuracy and completeness |
| **Confidentiality** | Protect against unauthorized access |

### 5.4 Data Transfer

| Procedure | Requirements |
|-----------|--------------|
| **Encryption** | TLS 1.3 for all transfers |
| **Authentication** | Mutual TLS for service-to-service |
| **Authorization** | Verify recipient authorization |
| **Logging** | Log all data transfers |
| **International** | Apply appropriate safeguards (see Section 10) |

### 5.5 Data Retention and Deletion

| Procedure | Requirements |
|-----------|--------------|
| **Retention Periods** | Apply Controller-defined retention periods |
| **Review Schedule** | Quarterly review of data for deletion |
| **Secure Deletion** | Cryptographic erasure or physical destruction |
| **Backup Cleanup** | Remove from backups within backup cycle |
| **Certificate of Deletion** | Provide written confirmation upon request |

### 5.6 Data Retention Schedule

| Data Category | Retention Period | Deletion Method |
|---------------|------------------|-----------------|
| Active account data | Duration of account | N/A |
| Deleted accounts | 30 days | Secure deletion |
| Trip records | 7 years | Anonymization |
| Payment transactions | 7 years | Anonymization |
| Security logs | 1 year | Secure deletion |
| Support communications | 3 years | Secure deletion |
| Marketing consents | Until withdrawal | Secure deletion |

---

## 6. Security Measures

### 6.1 Technical Measures

The Processor shall implement the following technical measures:

#### 6.1.1 Encryption

| Context | Measure | Standard |
|---------|---------|----------|
| Data at Rest | AES-256 encryption | FIPS 140-2 |
| Data in Transit | TLS 1.3 | Perfect Forward Secrecy |
| Database | Transparent Data Encryption | Azure TDE |
| Backups | AES-256 encryption | Customer-managed keys |
| Secrets | HSM-backed storage | FIPS 140-2 Level 2 |

#### 6.1.2 Access Control

| Measure | Implementation |
|---------|----------------|
| Authentication | Multi-factor authentication required |
| Authorization | Role-based access control (RBAC) |
| Least Privilege | Minimum necessary access granted |
| Session Management | Automatic timeout, secure tokens |
| Privileged Access | Just-in-time access, approval workflow |

#### 6.1.3 Network Security

| Measure | Implementation |
|---------|----------------|
| Firewalls | Azure Network Security Groups |
| WAF | Azure Front Door with OWASP rules |
| DDoS Protection | Azure DDoS Protection Standard |
| Segmentation | Network isolation by sensitivity |
| IDS/IPS | Azure Security Center |

#### 6.1.4 Monitoring and Detection

| Measure | Implementation |
|---------|----------------|
| SIEM | Azure Sentinel |
| Log Aggregation | Log Analytics Workspace |
| Alerting | Real-time security alerts |
| Threat Detection | Microsoft Defender |
| Audit Logging | Comprehensive audit trails |

### 6.2 Organizational Measures

| Measure | Implementation |
|---------|----------------|
| **Security Policies** | Documented and annually reviewed |
| **Staff Training** | Annual security awareness training |
| **Background Checks** | Pre-employment screening for relevant roles |
| **Confidentiality** | Contractual confidentiality obligations |
| **Access Reviews** | Quarterly access rights reviews |
| **Incident Response** | Documented procedures, trained team |
| **Business Continuity** | Tested disaster recovery plans |
| **Vendor Management** | Security assessments for all vendors |

### 6.3 Physical Security

For cloud-hosted infrastructure, physical security is managed by Microsoft Azure:

| Measure | Azure Implementation |
|---------|---------------------|
| Data Center Access | Biometric and multi-factor authentication |
| Environmental Controls | Fire suppression, climate control |
| Surveillance | 24/7 CCTV monitoring |
| Security Personnel | On-site security guards |
| Certification | ISO 27001, SOC 2 Type II |

### 6.4 Security Certifications

The Processor maintains or relies upon:

| Certification | Scope | Renewal |
|---------------|-------|---------|
| ISO 27001 | Information Security Management | Annual |
| SOC 2 Type II | Security, Availability, Confidentiality | Annual |
| PCI-DSS Level 1 | Payment Card Processing | Annual |
| CSA STAR | Cloud Security | Annual |

---

## 7. Audit Rights

### 7.1 Controller Audit Rights

The Controller has the right to:

7.1.1 **Documentary Audits:**
- Request evidence of compliance at any time
- Review security policies, procedures, and controls
- Examine Sub-processor agreements
- Review incident reports and remediation

7.1.2 **On-Site Audits:**
- Conduct on-site inspections with 30 days written notice
- Engage third-party auditors (under NDA)
- Access relevant facilities, personnel, and systems
- Review processing activities and security measures

7.1.3 **Triggered Audits:**
- Immediate access upon data breach affecting Controller data
- Audit following material non-compliance
- Regulatory-mandated audits

### 7.2 Audit Process

| Phase | Activities | Timeline |
|-------|------------|----------|
| **Request** | Written audit request with scope | 30 days notice |
| **Planning** | Agree scope, dates, personnel | 2 weeks |
| **Execution** | Conduct audit activities | As agreed |
| **Reporting** | Auditor delivers findings | 2 weeks post-audit |
| **Response** | Processor provides remediation plan | 2 weeks post-report |
| **Verification** | Controller verifies remediation | As needed |

### 7.3 Audit Scope

| Area | Evidence Types |
|------|----------------|
| **Security Controls** | Policies, configurations, test results |
| **Access Management** | Access logs, permission matrices |
| **Incident Response** | Incident records, post-mortems |
| **Data Protection** | Processing records, deletion logs |
| **Sub-processors** | Agreements, due diligence records |
| **Training** | Training records, certifications |

### 7.4 Third-Party Audit Reports

The Processor shall provide upon request:

| Report | Frequency | Coverage |
|--------|-----------|----------|
| SOC 2 Type II | Annual | Security, Availability, Confidentiality |
| Penetration Test Results | Annual | External and internal testing |
| Vulnerability Assessments | Quarterly | Infrastructure scanning |
| ISO 27001 Certificate | Annual | ISMS scope |

### 7.5 Audit Costs

- The Processor shall bear costs of providing access and information
- The Controller shall bear costs of conducting audits
- Third-party auditor costs shall be agreed in advance

### 7.6 Confidentiality of Audit Information

- Audit findings are confidential between parties
- Third-party auditors must sign NDAs
- Findings shall not be disclosed without Processor consent (except to regulators)

---

## 8. Data Breach Notification

### 8.1 Breach Detection

The Processor shall implement:

| Measure | Implementation |
|---------|----------------|
| **Monitoring** | 24/7 security event monitoring |
| **Detection Rules** | Automated anomaly detection |
| **Alerting** | Real-time alerts to security team |
| **Investigation** | Documented investigation procedures |

### 8.2 Notification Requirements

8.2.1 **Notification to Controller:**

| Timeframe | Requirement |
|-----------|-------------|
| **Immediate** | Initial notification without undue delay |
| **24 Hours** | Detailed written notification |
| **72 Hours** | Complete information for regulatory notification |
| **Ongoing** | Updates as investigation progresses |

8.2.2 **Notification Content:**

The Processor shall provide:

```
DATA BREACH NOTIFICATION

Date/Time Detected: [YYYY-MM-DD HH:MM UTC]
Date/Time Occurred (if known): [YYYY-MM-DD HH:MM UTC]

1. Nature of the Breach:
   - Categories of data affected
   - Categories of data subjects affected
   - Approximate number of data subjects
   - Approximate number of records

2. Description of Breach:
   - How the breach occurred
   - Systems/services affected
   - Attack vector (if applicable)

3. Likely Consequences:
   - Potential impact on data subjects
   - Risk assessment

4. Measures Taken:
   - Immediate containment actions
   - Steps to mitigate harm
   - Remediation plan

5. Contact Information:
   - Name: [Security Contact]
   - Phone: [Phone]
   - Email: [Email]

6. Supporting Information:
   - [Relevant logs, screenshots, evidence]
```

### 8.3 Processor Assistance

The Processor shall assist the Controller with:

| Activity | Assistance Provided |
|----------|---------------------|
| **Risk Assessment** | Analysis of breach impact |
| **Regulatory Notification** | Information for supervisory authority |
| **Data Subject Notification** | Contact information, communication support |
| **Investigation** | Forensic analysis, evidence preservation |
| **Remediation** | Root cause analysis, prevention measures |

### 8.4 Breach Response Coordination

| Responsibility | Controller | Processor |
|----------------|------------|-----------|
| Detection and Containment | Notified | Primary |
| Impact Assessment | Primary | Support |
| Regulatory Notification | Primary | Support |
| Data Subject Notification | Primary | Support |
| Forensic Investigation | Oversight | Primary |
| Remediation | Approval | Primary |

### 8.5 Breach Documentation

The Processor shall maintain records of:
- All Personal Data Breaches
- Facts relating to the breach
- Effects of the breach
- Remedial action taken

Records shall be retained for 7 years and made available to Controller and regulators.

---

## 9. Data Subject Rights

### 9.1 Assistance with Data Subject Requests

The Processor shall assist the Controller in responding to Data Subject requests for:

| Right | GDPR Article | Processor Assistance |
|-------|--------------|---------------------|
| Access | Article 15 | Provide data copies, processing information |
| Rectification | Article 16 | Correct inaccurate data |
| Erasure | Article 17 | Delete data from all systems |
| Restriction | Article 18 | Implement processing restrictions |
| Portability | Article 20 | Export data in machine-readable format |
| Objection | Article 21 | Cease processing where applicable |
| Automated Decisions | Article 22 | Provide human review |

### 9.2 Request Handling Procedure

| Step | Action | Timeline |
|------|--------|----------|
| 1 | Controller receives request | Day 0 |
| 2 | Controller notifies Processor | Day 1 |
| 3 | Processor locates relevant data | Days 2-5 |
| 4 | Processor provides data/confirmation | Days 5-14 |
| 5 | Controller responds to Data Subject | Day 30 max |

### 9.3 Technical Capabilities

The Processor shall maintain capabilities for:

| Capability | Implementation |
|------------|----------------|
| **Data Location** | Comprehensive data mapping |
| **Data Export** | Automated export in JSON/CSV |
| **Data Deletion** | Cascading deletion across systems |
| **Data Restriction** | Flagging mechanism for restricted data |
| **Data Correction** | Update propagation to all systems |

### 9.4 Response Times

| Request Complexity | Target Response |
|--------------------|-----------------|
| Simple (single system) | 5 business days |
| Standard (multiple systems) | 10 business days |
| Complex (extensive data) | 20 business days |

### 9.5 Fees

- The Processor shall not charge for assistance with Data Subject requests
- Excessive or manifestly unfounded requests may incur reasonable fees (with Controller approval)

---

## 10. International Transfers

### 10.1 Transfer Restrictions

The Processor shall not transfer Personal Data outside the EEA unless:

| Condition | Mechanism |
|-----------|-----------|
| **Adequacy Decision** | Destination has EU adequacy decision |
| **Standard Contractual Clauses** | EU-approved SCCs in place |
| **Binding Corporate Rules** | Approved BCRs in place |
| **Derogations** | Explicit consent, contract necessity, public interest |

### 10.2 Standard Contractual Clauses

For transfers to third countries without adequacy:

| SCC Module | Application |
|------------|-------------|
| Module 1 (C2C) | Controller-to-Controller transfers |
| Module 2 (C2P) | Controller-to-Processor transfers |
| Module 3 (P2P) | Processor-to-Processor transfers |
| Module 4 (P2C) | Processor-to-Controller transfers |

### 10.3 Supplementary Measures

For high-risk transfers, the following supplementary measures apply:

| Measure | Description |
|---------|-------------|
| **Encryption** | End-to-end encryption for data in transit |
| **Pseudonymization** | Remove direct identifiers where possible |
| **Access Controls** | Restrict access to EU-based personnel |
| **Legal Assessment** | Regular review of destination country laws |
| **Contractual Protections** | Additional contractual safeguards |

### 10.4 Transfer Impact Assessments

The Processor shall conduct and provide Transfer Impact Assessments for:
- New Sub-processor engagements in third countries
- Changes to destination country laws
- Upon Controller request

Assessment factors:
- Circumstances of transfer
- Laws and practices of destination country
- Contractual, technical, and organizational safeguards
- Relevant supervisory authority guidance

---

## 11. Term and Termination

### 11.1 Term

This DPA shall:
- Commence on the Effective Date
- Continue for the duration of the Principal Agreement
- Survive termination as necessary for ongoing obligations

### 11.2 Termination

11.2.1 **Termination Rights:**

| Party | Termination Right |
|-------|-------------------|
| Controller | Terminate for material breach (30 days cure period) |
| Controller | Terminate immediately for Data Protection Law breach |
| Either Party | Terminate upon Principal Agreement termination |

11.2.2 **Effect of Termination:**

Upon termination, the Processor shall:

| Action | Timeline |
|--------|----------|
| Cease Processing | Immediately |
| Return Data (if requested) | 30 days |
| Delete Data (if instructed) | 60 days |
| Certify Deletion | Upon completion |
| Maintain Confidentiality | Indefinitely |

### 11.3 Data Return and Deletion

11.3.1 **Data Return:**

Upon request, the Processor shall:
- Provide all Personal Data in industry-standard format
- Include all metadata and processing history
- Provide in secure, encrypted format

11.3.2 **Data Deletion:**

Upon instruction, the Processor shall:
- Securely delete all Personal Data
- Delete from production systems within 30 days
- Delete from backup systems within backup rotation cycle
- Ensure Sub-processors delete data
- Provide written certification of deletion

11.3.3 **Retention Exceptions:**

Data may be retained if required by:
- EU or Member State law
- Ongoing legal proceedings
- Regulatory investigation

### 11.4 Survival

The following provisions survive termination:
- Section 3.3 (Confidentiality)
- Section 7 (Audit Rights) - for 2 years post-termination
- Section 8 (Data Breach Notification)
- Section 11 (Term and Termination)

---

## 12. Annexes

### Annex I: Description of Processing

**A. List of Parties**

| Role | Entity | Contact |
|------|--------|---------|
| Data Controller | RideFlow Technologies Ltd. | dpo@rideflow.com |
| Data Processor | [Processor Name] | [Contact] |

**B. Description of Processing**

| Element | Description |
|---------|-------------|
| Subject Matter | Processing of Personal Data for RideFlow platform services |
| Duration | Duration of Principal Agreement |
| Nature | Cloud hosting, data storage, application processing |
| Purpose | Service delivery, analytics, security |
| Data Types | See Section 2.3 |
| Data Subjects | See Section 2.2 |

**C. Competent Supervisory Authority**

| Authority | Contact |
|-----------|---------|
| Data Protection Commission (Ireland) | info@dataprotection.ie |

### Annex II: Technical and Organizational Measures

See Section 6 of this DPA for complete Technical and Organizational Measures.

Summary:

| Category | Measures |
|----------|----------|
| Encryption | AES-256 at rest, TLS 1.3 in transit |
| Access Control | RBAC, MFA, least privilege |
| Network Security | Firewalls, WAF, DDoS protection |
| Monitoring | SIEM, audit logging, alerting |
| Incident Response | Documented procedures, 24/7 response |
| Business Continuity | Regular backups, tested DR |

### Annex III: List of Sub-processors

See Section 4.1 for the complete list of authorized Sub-processors.

### Annex IV: Standard Contractual Clauses

The EU Standard Contractual Clauses (Commission Implementing Decision (EU) 2021/914) are incorporated by reference for international transfers.

Module 2 (Controller to Processor) applies to transfers from Controller to Processor.
Module 3 (Processor to Processor) applies to transfers between Processor and Sub-processors.

---

## Signatures

**For and on behalf of the Data Controller:**

```
Signature: _________________________

Name: _________________________

Title: _________________________

Date: _________________________
```

**For and on behalf of the Data Processor:**

```
Signature: _________________________

Name: _________________________

Title: _________________________

Date: _________________________
```

---

## Document Control

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-01-04 | DPO | Initial document |

---

**CONFIDENTIAL - LEGAL**

*This document contains confidential legal terms. Distribution is restricted to authorized personnel and legal advisors.*
