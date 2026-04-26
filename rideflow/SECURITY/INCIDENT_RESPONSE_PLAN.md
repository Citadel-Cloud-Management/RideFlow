# RideFlow Incident Response Plan

**Document Version:** 1.0
**Last Updated:** January 4, 2026
**Document Owner:** Chief Information Security Officer (CISO)
**Classification:** Internal - Security Operations
**Review Cycle:** Annual (or after significant incidents)

---

## Table of Contents

1. [Purpose and Scope](#1-purpose-and-scope)
2. [Incident Classification](#2-incident-classification)
3. [Incident Response Team](#3-incident-response-team)
4. [Response Procedures](#4-response-procedures)
5. [GDPR Breach Notification Requirements](#5-gdpr-breach-notification-requirements)
6. [Communication Templates](#6-communication-templates)
7. [Forensics Procedures](#7-forensics-procedures)
8. [Post-Incident Review Process](#8-post-incident-review-process)
9. [Training and Testing](#9-training-and-testing)
10. [Document Control](#10-document-control)

---

## 1. Purpose and Scope

### 1.1 Purpose

This Incident Response Plan (IRP) establishes procedures for identifying, responding to, containing, and recovering from security incidents affecting RideFlow's information systems, data, and operations. The plan ensures compliance with GDPR Article 33 (72-hour breach notification), PCI-DSS Requirement 12.10, and SOC 2 Common Criteria 7.4.

### 1.2 Scope

This plan applies to:

- All RideFlow information systems and infrastructure
- All personal data processed by RideFlow (riders, drivers, employees)
- All payment card data environments (CDE)
- All third-party systems processing RideFlow data
- All RideFlow employees, contractors, and service providers

### 1.3 Objectives

| Objective | Description |
|-----------|-------------|
| **Minimize Impact** | Reduce damage and recovery time from incidents |
| **Preserve Evidence** | Maintain forensic integrity for investigation |
| **Ensure Compliance** | Meet regulatory notification requirements |
| **Continuous Improvement** | Learn from incidents to prevent recurrence |
| **Stakeholder Communication** | Keep appropriate parties informed |

---

## 2. Incident Classification

### 2.1 Priority Levels

#### P1 - Critical (Response within 15 minutes)

| Criteria | Examples |
|----------|----------|
| **Business Impact** | Complete service outage; Revenue-generating systems down |
| **Data Impact** | Confirmed breach of >1,000 user records; Payment data exposure |
| **Security Impact** | Active intrusion in progress; Ransomware attack |
| **Regulatory Impact** | Likely GDPR reportable; PCI-DSS breach |

**Response Requirements:**
- Immediate incident bridge call
- Executive notification within 30 minutes
- All-hands response from security team
- Consider external forensics engagement
- GDPR clock starts immediately

#### P2 - High (Response within 1 hour)

| Criteria | Examples |
|----------|----------|
| **Business Impact** | Major feature unavailable; Significant performance degradation |
| **Data Impact** | Potential breach of 100-1,000 user records; Sensitive data exposure |
| **Security Impact** | Confirmed malware; Compromised credentials; Privilege escalation |
| **Regulatory Impact** | Potential GDPR reportable; Security policy violation |

**Response Requirements:**
- Incident response team activation
- Management notification within 2 hours
- Investigation initiated immediately
- Assess GDPR notification requirement

#### P3 - Medium (Response within 4 hours)

| Criteria | Examples |
|----------|----------|
| **Business Impact** | Minor feature unavailable; Isolated performance issues |
| **Data Impact** | Potential breach of <100 user records; Non-sensitive data exposure |
| **Security Impact** | Suspicious activity detected; Policy violations |
| **Regulatory Impact** | Internal policy breach; Documentation gaps |

**Response Requirements:**
- Security team lead notification
- Investigation during business hours
- Document and track resolution
- Assess for escalation

#### P4 - Low (Response within 24 hours)

| Criteria | Examples |
|----------|----------|
| **Business Impact** | Cosmetic issues; Non-critical bugs |
| **Data Impact** | No PII involved; Public information only |
| **Security Impact** | Minor policy deviations; False positive alerts |
| **Regulatory Impact** | No regulatory implications |

**Response Requirements:**
- Log and track in ticketing system
- Address during normal operations
- Review for patterns

### 2.2 Incident Categories

| Category | Description | Typical Priority |
|----------|-------------|-----------------|
| **Data Breach** | Unauthorized access to or disclosure of personal data | P1-P2 |
| **Malware** | Ransomware, trojan, virus, or other malicious software | P1-P2 |
| **Denial of Service** | Service unavailability due to attack | P1-P3 |
| **Unauthorized Access** | Illegitimate access to systems or data | P1-P3 |
| **Insider Threat** | Malicious or negligent employee activity | P1-P3 |
| **Phishing** | Social engineering attacks targeting employees | P2-P3 |
| **Account Compromise** | User or service account takeover | P2-P3 |
| **Vulnerability Exploitation** | Active exploitation of security weakness | P1-P3 |
| **Physical Security** | Unauthorized physical access or theft | P2-P4 |
| **Policy Violation** | Non-compliance with security policies | P3-P4 |

### 2.3 Escalation Matrix

| Priority | Initial Response | 30 min Escalation | 2 hr Escalation | 8 hr Escalation |
|----------|-----------------|-------------------|-----------------|-----------------|
| P1 | Security On-Call | CISO + CTO | CEO + Legal | Board notification |
| P2 | Security Team Lead | CISO | CTO | Executive team |
| P3 | Security Analyst | Security Team Lead | CISO | Management |
| P4 | Assigned Engineer | Security Team Lead | - | - |

---

## 3. Incident Response Team

### 3.1 Core Team Structure

| Role | Primary | Backup | Responsibilities |
|------|---------|--------|------------------|
| **Incident Commander** | CISO | Security Team Lead | Overall coordination, decisions, communication |
| **Security Lead** | Security Analyst | DevOps Engineer | Technical investigation, containment |
| **Communications Lead** | PR Manager | Marketing Director | External/internal communications |
| **Legal Counsel** | General Counsel | External Counsel | Legal guidance, regulatory notification |
| **Technical Lead** | CTO | Principal Engineer | System access, remediation |
| **DPO** | Data Protection Officer | CISO | GDPR compliance, data subject rights |

### 3.2 Extended Team (Activated as Needed)

| Role | Activation Criteria | Responsibilities |
|------|---------------------|------------------|
| **HR Representative** | Employee-related incidents | Employee matters, disciplinary actions |
| **Finance Lead** | Financial impact | Fraud assessment, insurance claims |
| **Customer Support Lead** | Customer-facing incidents | User communication, support escalation |
| **External Forensics** | P1 incidents, legal hold | Evidence preservation, expert analysis |
| **External Legal** | Litigation risk, regulatory investigation | Legal representation |
| **Law Enforcement Liaison** | Criminal activity suspected | Police coordination |

### 3.3 Contact Information

| Role | Contact Method | On-Call Schedule |
|------|---------------|------------------|
| Security On-Call | PagerDuty: security-oncall | 24/7 rotation |
| CISO | Mobile: [REDACTED] | Business hours + P1/P2 |
| CTO | Mobile: [REDACTED] | Business hours + P1/P2 |
| Legal | Mobile: [REDACTED] | Business hours + P1 |
| DPO | Email: dpo@rideflow.com | Business hours |

**Escalation Path:**
```
Security Alert
     │
     ▼
PagerDuty (security-oncall)
     │
     ▼
Security Analyst On-Call
     │
     ├── P4/P3 ──► Handle during business hours
     │
     ├── P2 ──► Escalate to Security Team Lead ──► CISO if needed
     │
     └── P1 ──► Immediate escalation to CISO ──► Executive team
```

---

## 4. Response Procedures

### 4.1 Phase 1: Detection and Initial Assessment (0-30 minutes)

#### 4.1.1 Detection Sources

| Source | Alert Method | Response SLA |
|--------|-------------|--------------|
| SIEM (Azure Sentinel) | PagerDuty alert | 15 minutes |
| WAF Alerts | PagerDuty alert | 15 minutes |
| User Reports | Support ticket | 1 hour |
| Third-party Notification | Email/phone | 30 minutes |
| Automated Scanners | Slack notification | 4 hours |
| Employee Reports | Security hotline | 30 minutes |

#### 4.1.2 Initial Assessment Checklist

```
□ Acknowledge alert and log incident start time
□ Gather initial information:
  □ What systems/data are affected?
  □ How was the incident detected?
  □ What is the apparent scope?
  □ Is the incident ongoing or contained?
□ Assign initial priority level (P1-P4)
□ Create incident ticket (INC-YYYY-NNNN)
□ Notify appropriate personnel per escalation matrix
□ Begin incident timeline documentation
□ Preserve initial evidence (screenshots, logs)
□ Assess GDPR reporting requirement
```

#### 4.1.3 Incident Ticket Template

```
Incident ID: INC-[YEAR]-[NUMBER]
Date/Time Detected: [YYYY-MM-DD HH:MM UTC]
Date/Time Reported: [YYYY-MM-DD HH:MM UTC]
Reporter: [Name/System]
Assigned To: [Name]
Priority: [P1/P2/P3/P4]
Category: [Category from 2.2]
Status: [Open/Investigating/Contained/Resolved/Closed]

Summary:
[Brief description of the incident]

Affected Systems:
- [System 1]
- [System 2]

Affected Data:
- [Data type and estimated volume]

Initial Assessment:
- GDPR Reportable: [Yes/No/TBD]
- PCI Impact: [Yes/No]
- Customer Impact: [Yes/No]

Timeline:
[Chronological events]

Actions Taken:
[List of response actions]
```

### 4.2 Phase 2: Containment (30 minutes - 4 hours)

#### 4.2.1 Short-term Containment

| Action | Responsibility | Timeline |
|--------|---------------|----------|
| Isolate affected systems | Security Lead | Immediate |
| Block malicious IPs/users | DevOps | 15 minutes |
| Disable compromised accounts | Security Lead | 15 minutes |
| Capture volatile evidence | Security Lead | 30 minutes |
| Preserve logs | DevOps | 30 minutes |
| Activate backup systems if needed | DevOps | 1 hour |

#### 4.2.2 Containment Decision Tree

```
Is the attack ongoing?
├── YES ──► Immediate isolation required
│           ├── Network isolation (NSG rules)
│           ├── Account suspension
│           └── Service shutdown (if necessary)
│
└── NO ──► Evidence preservation priority
           ├── Memory dump if applicable
           ├── Log preservation
           └── System snapshot
```

#### 4.2.3 System Isolation Procedures

**Network Isolation:**
```bash
# Azure NSG - Isolate compromised VM
az network nsg rule create \
  --resource-group rideflow-prod \
  --nsg-name compromised-vm-nsg \
  --name block-all-inbound \
  --priority 100 \
  --access Deny \
  --direction Inbound \
  --source-address-prefixes '*'

# Kubernetes - Isolate pod
kubectl label pod <pod-name> quarantine=true
kubectl apply -f quarantine-network-policy.yaml
```

**Account Isolation:**
```bash
# Disable Azure AD user
az ad user update --id <user-id> --account-enabled false

# Revoke all sessions
az rest --method POST \
  --uri "https://graph.microsoft.com/v1.0/users/<user-id>/revokeSignInSessions"
```

### 4.3 Phase 3: Eradication (4-24 hours)

#### 4.3.1 Eradication Activities

| Activity | Description | Responsibility |
|----------|-------------|----------------|
| Identify root cause | Determine how breach occurred | Security Lead |
| Remove malware | Clean or rebuild affected systems | DevOps |
| Close vulnerabilities | Patch exploited weaknesses | DevOps |
| Reset credentials | All potentially compromised credentials | Security Lead |
| Update security controls | Firewall rules, detection rules | Security Lead |
| Verify clean state | Confirm threat is eliminated | Security Lead |

#### 4.3.2 Root Cause Analysis Questions

```
□ How did the attacker gain initial access?
□ What vulnerabilities or weaknesses were exploited?
□ What tools/techniques did the attacker use?
□ What data was accessed or exfiltrated?
□ How long was the attacker in the environment?
□ Were any accounts or credentials compromised?
□ Did the attacker establish persistence?
□ Were any other systems affected?
```

### 4.4 Phase 4: Recovery (24-72 hours)

#### 4.4.1 Recovery Checklist

```
□ Verify eradication is complete
□ Restore systems from clean backups
□ Validate system integrity
□ Re-enable user access (phased)
□ Monitor for re-infection (enhanced monitoring)
□ Update incident documentation
□ Communicate recovery status
□ Return to normal operations
```

#### 4.4.2 Recovery Validation

| Check | Method | Responsible |
|-------|--------|-------------|
| System integrity | File integrity monitoring | DevOps |
| No malware present | Anti-malware scan | Security |
| Credentials rotated | Audit of credential changes | Security |
| Vulnerabilities patched | Vulnerability scan | Security |
| Monitoring restored | Alert verification | DevOps |
| Backup integrity | Test restore | DevOps |

### 4.5 Phase 5: Post-Incident Activities (72+ hours)

See [Section 8: Post-Incident Review Process](#8-post-incident-review-process)

---

## 5. GDPR Breach Notification Requirements

### 5.1 72-Hour Notification Requirement

Under GDPR Article 33, RideFlow must notify the supervisory authority within **72 hours** of becoming aware of a personal data breach, unless the breach is unlikely to result in a risk to individuals.

#### 5.1.1 Notification Timeline

```
Hour 0: Breach Detected
    │
    ├─── Immediate: Begin investigation
    │
    ├─── Hour 4: Initial risk assessment
    │    └── Determine if notification required
    │
    ├─── Hour 24: Draft notification (if required)
    │    └── Legal review
    │
    ├─── Hour 48: Executive approval
    │    └── Final review
    │
    └─── Hour 72: Submit notification
         └── ABSOLUTE DEADLINE
```

#### 5.1.2 Risk Assessment Criteria

A breach must be reported unless it is **unlikely to result in a risk to individuals' rights and freedoms**:

| Factor | Low Risk | High Risk |
|--------|----------|-----------|
| Data Type | Non-sensitive, public | PII, financial, health |
| Data Volume | Small number of records | Large number affected |
| Identifiability | Data is encrypted/pseudonymized | Data easily identifies individuals |
| Potential Harm | Unlikely to cause harm | Financial, reputational, safety risk |
| Special Categories | No special category data | Includes special category data |

### 5.2 Supervisory Authority Notification

#### 5.2.1 Lead Supervisory Authority

| Jurisdiction | Authority | Contact |
|--------------|-----------|---------|
| Ireland (Primary) | Data Protection Commission | breachnotification@dataprotection.ie |
| UK (if applicable) | ICO | casework@ico.org.uk |
| Germany (if applicable) | State DPA | [Varies by state] |

#### 5.2.2 Notification Content (Article 33(3))

```
GDPR Data Breach Notification

1. Nature of the Personal Data Breach:
   □ Categories of data affected
   □ Approximate number of data subjects affected
   □ Categories of personal data records affected
   □ Approximate number of records affected

2. Data Protection Officer Contact:
   Name: [DPO Name]
   Email: dpo@rideflow.com
   Phone: [Phone Number]

3. Likely Consequences of the Breach:
   [Description of potential impact on data subjects]

4. Measures Taken or Proposed:
   □ Immediate containment measures
   □ Steps to mitigate adverse effects
   □ Future prevention measures
```

### 5.3 Data Subject Notification (Article 34)

Data subjects must be notified when the breach is likely to result in a **high risk** to their rights and freedoms.

#### 5.3.1 Data Subject Notification Criteria

Notification required when:
- Breach likely to result in high risk
- AND no technical measures rendered data unintelligible (encryption)
- AND no measures to ensure high risk no longer likely
- AND notification would not involve disproportionate effort

#### 5.3.2 Data Subject Notification Content

```
Subject: Important Security Notice from RideFlow

Dear [User Name],

We are writing to inform you of a security incident affecting your RideFlow account.

WHAT HAPPENED:
[Clear description of the incident]

WHAT INFORMATION WAS INVOLVED:
[Specific data types affected]

WHAT WE ARE DOING:
[Steps taken to address the incident]

WHAT YOU CAN DO:
[Recommended protective actions]
- Change your password
- Monitor your accounts
- [Additional recommendations]

FOR MORE INFORMATION:
Contact our Data Protection Officer at dpo@rideflow.com
or visit [incident-specific URL]

We sincerely apologize for any concern this may cause.

RideFlow Security Team
```

### 5.4 Documentation Requirements

All breach decisions and notifications must be documented for regulatory inspection:

| Document | Retention | Location |
|----------|-----------|----------|
| Breach assessment | 7 years | Compliance SharePoint |
| Risk analysis | 7 years | Compliance SharePoint |
| Notification decision rationale | 7 years | Compliance SharePoint |
| Copy of notifications sent | 7 years | Compliance SharePoint |
| Communication with supervisory authority | 7 years | Legal repository |
| Timeline of events | 7 years | Incident management system |

---

## 6. Communication Templates

### 6.1 Internal Communications

#### 6.1.1 Initial Incident Alert (Internal)

```
Subject: [P1/P2/P3] Security Incident - INC-YYYY-NNNN

Team,

A security incident has been detected and the Incident Response Team has been activated.

Incident ID: INC-YYYY-NNNN
Priority: [P1/P2/P3]
Status: [Investigating/Containing]
Incident Commander: [Name]

Summary:
[Brief factual description]

Current Actions:
- [Action 1]
- [Action 2]

Bridge Call: [Link to call]
Incident Channel: #incident-YYYYMMDD

Please direct all questions to the Incident Commander. Do not discuss this incident outside official channels.

Next update: [Time]
```

#### 6.1.2 Executive Briefing Template

```
CONFIDENTIAL - EXECUTIVE BRIEFING

Date: [Date]
Time: [Time]
Incident ID: INC-YYYY-NNNN
Briefing #: [Number]

SITUATION SUMMARY:
[2-3 sentence summary]

IMPACT ASSESSMENT:
- Customer Impact: [Description]
- Business Impact: [Description]
- Financial Impact: [Estimated if known]
- Regulatory Impact: [GDPR/PCI implications]

CURRENT STATUS:
[Contained/Ongoing/Resolved]

KEY ACTIONS:
1. [Action and owner]
2. [Action and owner]
3. [Action and owner]

DECISIONS REQUIRED:
□ [Decision 1]
□ [Decision 2]

NEXT STEPS:
[Immediate priorities]

Next Briefing: [Date/Time]
```

#### 6.1.3 All-Staff Communication (P1 Only)

```
Subject: Security Incident Notice

Team,

RideFlow is currently responding to a security incident. Our Incident Response Team is actively working to address the situation.

WHAT YOU NEED TO KNOW:
- [Impact to daily operations, if any]
- [Any actions employees should take]

IMPORTANT REMINDERS:
- Do not discuss this incident on social media or external channels
- Direct all media inquiries to [PR contact]
- Direct all customer inquiries to [Support channel]
- Report any suspicious activity to security@rideflow.com

We will provide updates as the situation develops.

Thank you for your cooperation.

[Executive Name]
```

### 6.2 External Communications

#### 6.2.1 Customer Notification (General)

```
Subject: Important Security Notice from RideFlow

Dear Valued Customer,

At RideFlow, protecting your personal information is our top priority. We are writing to inform you about a security incident that may have affected your data.

WHAT HAPPENED:
On [date], we discovered [brief factual description without technical jargon].

WHAT INFORMATION WAS INVOLVED:
[Specific types of data, e.g., names, email addresses]

WHAT WE ARE DOING:
- [Action 1]
- [Action 2]
- We have notified the appropriate regulatory authorities
- We have engaged third-party security experts

WHAT YOU CAN DO:
- Change your RideFlow password
- Be cautious of suspicious emails or messages
- Monitor your financial accounts for unusual activity
- [Additional specific recommendations]

ADDITIONAL RESOURCES:
- FAQ: [URL]
- Support: [Contact information]
- Identity protection services: [If applicable]

We deeply regret any concern this may cause and are committed to preventing similar incidents in the future.

Sincerely,
[CEO/CISO Name]
RideFlow
```

#### 6.2.2 Press Statement Template

```
FOR IMMEDIATE RELEASE

RideFlow Statement on Security Incident

[City, Date] - RideFlow is responding to a security incident that was discovered on [date].

Upon discovering the incident, we immediately took steps to secure our systems and began an investigation with the assistance of leading cybersecurity experts. We have also notified law enforcement and relevant regulatory authorities.

Based on our investigation, [what was/was not affected]. We are notifying affected individuals and providing [resources/services offered].

Protecting our customers' information is a top priority. We continue to enhance our security measures and remain committed to transparency as we work through this matter.

For more information, affected individuals can visit [URL] or contact [contact information].

###

Media Contact:
[Name]
[Email]
[Phone]
```

#### 6.2.3 Regulatory Notification Cover Letter

```
[Date]

[Supervisory Authority Name]
[Address]

RE: Personal Data Breach Notification - Article 33 GDPR

Dear Data Protection Authority,

Pursuant to Article 33 of the General Data Protection Regulation, RideFlow Technologies Ltd. hereby notifies you of a personal data breach discovered on [date].

Please find attached our completed breach notification form containing:
- Nature of the breach
- Categories and approximate number of data subjects affected
- Name and contact details of our Data Protection Officer
- Likely consequences of the breach
- Measures taken and proposed to address the breach

We are committed to cooperating fully with your office and will provide additional information as our investigation continues.

If you require any further information, please contact our Data Protection Officer:

[DPO Name]
Email: dpo@rideflow.com
Phone: [Phone]

Respectfully submitted,

[Signature]
[Name]
Data Protection Officer
RideFlow Technologies Ltd.

Enclosures: Breach Notification Form
```

### 6.3 Communication Approval Matrix

| Communication Type | Author | Reviewer | Approver |
|-------------------|--------|----------|----------|
| Internal team updates | Security Lead | Incident Commander | - |
| Executive briefings | Incident Commander | Legal | CISO |
| All-staff notices | PR Lead | Legal | CEO |
| Customer notifications | PR Lead | Legal + DPO | CEO |
| Press releases | PR Lead | Legal | CEO |
| Regulatory notifications | DPO | Legal | CISO + CEO |

---

## 7. Forensics Procedures

### 7.1 Evidence Collection Principles

#### 7.1.1 Chain of Custody

All evidence must maintain an unbroken chain of custody:

```
EVIDENCE CHAIN OF CUSTODY FORM

Evidence ID: EV-YYYY-NNNN
Incident ID: INC-YYYY-NNNN

Description: [Detailed description of evidence]
Location Collected: [Physical/logical location]
Date/Time Collected: [YYYY-MM-DD HH:MM UTC]
Collected By: [Name and title]

Hash Values:
- MD5: [hash]
- SHA-256: [hash]

Chain of Custody Log:
| Date/Time | Released By | Received By | Purpose | Location |
|-----------|-------------|-------------|---------|----------|
| [Date]    | [Name]      | [Name]      | [Why]   | [Where]  |
```

#### 7.1.2 Evidence Handling Rules

| Rule | Description |
|------|-------------|
| **Integrity** | Never modify original evidence |
| **Documentation** | Document every action taken |
| **Duplication** | Work only on forensic copies |
| **Security** | Store evidence in secure, access-controlled location |
| **Hash Verification** | Verify hashes before and after analysis |

### 7.2 Digital Evidence Collection

#### 7.2.1 Volatile Evidence (Order of Volatility)

Collect in this order (most to least volatile):

1. **Memory (RAM)**
   ```bash
   # Linux memory capture
   sudo ./avml /mnt/evidence/memory-$(hostname)-$(date +%Y%m%d%H%M).raw

   # Windows memory capture
   winpmem_mini_x64.exe memory_dump.raw
   ```

2. **Network Connections**
   ```bash
   netstat -tulpn > /mnt/evidence/netstat-$(hostname)-$(date +%Y%m%d%H%M).txt
   ss -tulpn >> /mnt/evidence/netstat-$(hostname)-$(date +%Y%m%d%H%M).txt
   ```

3. **Running Processes**
   ```bash
   ps auxf > /mnt/evidence/processes-$(hostname)-$(date +%Y%m%d%H%M).txt
   ```

4. **System Time**
   ```bash
   date -u > /mnt/evidence/timestamp-$(hostname)-$(date +%Y%m%d%H%M).txt
   hwclock >> /mnt/evidence/timestamp-$(hostname)-$(date +%Y%m%d%H%M).txt
   ```

5. **Logged-in Users**
   ```bash
   who > /mnt/evidence/users-$(hostname)-$(date +%Y%m%d%H%M).txt
   w >> /mnt/evidence/users-$(hostname)-$(date +%Y%m%d%H%M).txt
   ```

#### 7.2.2 Non-Volatile Evidence

| Evidence Type | Collection Method | Priority |
|---------------|-------------------|----------|
| System logs | Log aggregator export | High |
| Application logs | kubectl logs / Log Analytics | High |
| Database audit logs | Database export | High |
| Authentication logs | Azure AD export | High |
| Network flow logs | Azure NSG flow logs | Medium |
| Disk images | Azure Disk Snapshot | Medium |
| Configuration files | Azure Resource export | Medium |

#### 7.2.3 Cloud Evidence Collection

**Azure-Specific Evidence:**
```bash
# Export Activity Log
az monitor activity-log list \
  --start-time $(date -d '7 days ago' -u +%Y-%m-%dT%H:%M:%SZ) \
  --output json > activity-log-export.json

# Export Azure AD Sign-in Logs
az rest --method GET \
  --uri "https://graph.microsoft.com/v1.0/auditLogs/signIns" \
  --output json > signin-logs.json

# Create disk snapshot
az snapshot create \
  --resource-group rideflow-prod \
  --name incident-snapshot-$(date +%Y%m%d) \
  --source /subscriptions/.../disks/affected-disk

# Export Key Vault logs
az monitor diagnostic-settings list \
  --resource /subscriptions/.../keyVaults/rideflow-kv
```

**Kubernetes Evidence:**
```bash
# Export pod logs
kubectl logs <pod-name> --all-containers --since=24h > pod-logs.txt

# Export events
kubectl get events --all-namespaces -o json > k8s-events.json

# Export audit logs
kubectl logs -n kube-system -l component=kube-apiserver | grep audit > audit.log
```

### 7.3 Log Preservation

#### 7.3.1 Critical Logs to Preserve

| Log Source | Retention Location | Retention Period |
|------------|-------------------|------------------|
| Azure Activity Logs | Azure Storage (immutable) | 7 years |
| Azure AD Sign-in Logs | Log Analytics | 2 years |
| Application Logs | Log Analytics | 90 days |
| WAF Logs | Azure Storage | 1 year |
| Database Audit Logs | Azure Storage | 7 years |
| Kubernetes Audit Logs | Log Analytics | 1 year |

#### 7.3.2 Log Integrity Protection

```hcl
# Terraform - Immutable storage for evidence
resource "azurerm_storage_account" "evidence" {
  name                     = "rideflowevidence"
  resource_group_name      = var.resource_group_name
  location                 = var.location
  account_tier             = "Standard"
  account_replication_type = "GRS"

  blob_properties {
    container_delete_retention_policy {
      days = 365
    }
    delete_retention_policy {
      days = 365
    }
    versioning_enabled = true
  }

  immutability_policy {
    state                         = "Locked"
    period_since_creation_in_days = 2555  # 7 years
  }
}
```

### 7.4 External Forensics Engagement

#### 7.4.1 When to Engage External Forensics

| Scenario | Required |
|----------|----------|
| P1 incidents with data breach | Strongly recommended |
| Potential litigation | Required |
| Law enforcement involvement | Required |
| Insurance claim | Typically required |
| Regulatory investigation | Strongly recommended |
| Advanced persistent threat suspected | Strongly recommended |

#### 7.4.2 Pre-Approved Forensics Vendors

| Vendor | Contact | Specialty |
|--------|---------|-----------|
| [Vendor 1] | [Contact] | General incident response |
| [Vendor 2] | [Contact] | Payment card forensics (PFI) |
| [Vendor 3] | [Contact] | Cloud forensics |

#### 7.4.3 Forensics Engagement Checklist

```
□ Legal engagement letter signed
□ NDA in place
□ Scope of work defined
□ Evidence handoff documented
□ Chain of custody maintained
□ Communication protocols established
□ Reporting requirements defined
□ Budget approved
```

---

## 8. Post-Incident Review Process

### 8.1 Post-Incident Review Meeting

#### 8.1.1 Meeting Requirements

| Item | Requirement |
|------|-------------|
| Timing | Within 5 business days of incident closure |
| Attendees | All incident response team members |
| Duration | 1-2 hours |
| Facilitator | Security Team Lead (not Incident Commander) |
| Documentation | Required; distributed within 3 days |

#### 8.1.2 Meeting Agenda

```
POST-INCIDENT REVIEW AGENDA

Incident: INC-YYYY-NNNN
Date: [Date]
Facilitator: [Name]

1. Incident Summary (10 min)
   - What happened?
   - Timeline of events
   - Final impact assessment

2. Response Evaluation (30 min)
   - What worked well?
   - What didn't work?
   - Were procedures followed?
   - Were tools adequate?

3. Root Cause Analysis (30 min)
   - 5 Whys analysis
   - Contributing factors
   - Prevention opportunities

4. Action Items (20 min)
   - Immediate fixes
   - Long-term improvements
   - Process updates needed

5. Lessons Learned Summary (10 min)
   - Key takeaways
   - Knowledge sharing needs
```

### 8.2 Root Cause Analysis

#### 8.2.1 5 Whys Template

```
INCIDENT: INC-YYYY-NNNN

Problem Statement: [Clear statement of what happened]

Why #1: [First-level cause]
Why #2: [Second-level cause]
Why #3: [Third-level cause]
Why #4: [Fourth-level cause]
Why #5: [Root cause]

Root Cause(s) Identified:
- [Root cause 1]
- [Root cause 2]

Contributing Factors:
- [Factor 1]
- [Factor 2]
```

#### 8.2.2 Root Cause Categories

| Category | Examples |
|----------|----------|
| **People** | Inadequate training, error, malicious action |
| **Process** | Missing procedure, inadequate controls |
| **Technology** | Misconfiguration, vulnerability, failure |
| **External** | Third-party failure, attack, natural disaster |

### 8.3 Post-Incident Report

#### 8.3.1 Report Template

```
POST-INCIDENT REPORT

Report ID: PIR-YYYY-NNNN
Incident ID: INC-YYYY-NNNN
Date: [Date]
Author: [Name]
Classification: [Internal/Confidential]

═══════════════════════════════════════════════════════════════

1. EXECUTIVE SUMMARY
   [2-3 paragraph summary for leadership]

2. INCIDENT DETAILS
   2.1 Description
   2.2 Timeline
   2.3 Systems Affected
   2.4 Data Affected
   2.5 Root Cause

3. IMPACT ASSESSMENT
   3.1 Business Impact
   3.2 Customer Impact
   3.3 Financial Impact
   3.4 Regulatory Impact
   3.5 Reputational Impact

4. RESPONSE EVALUATION
   4.1 Detection Effectiveness
   4.2 Response Timeliness
   4.3 Containment Effectiveness
   4.4 Communication Effectiveness

5. LESSONS LEARNED
   5.1 What Worked Well
   5.2 What Could Be Improved
   5.3 Gaps Identified

6. REMEDIATION ACTIONS
   | Action | Owner | Due Date | Status |
   |--------|-------|----------|--------|
   |        |       |          |        |

7. METRICS
   - Time to Detect (TTD): [Duration]
   - Time to Contain (TTC): [Duration]
   - Time to Resolve (TTR): [Duration]
   - Total Downtime: [Duration]

8. APPENDICES
   - A: Complete Timeline
   - B: Technical Details
   - C: Evidence Inventory

═══════════════════════════════════════════════════════════════

Prepared by: [Name]
Reviewed by: [Name]
Approved by: [Name]
```

### 8.4 Remediation Tracking

#### 8.4.1 Action Item Template

```
ACTION ITEM

ID: ACT-YYYY-NNNN
Source Incident: INC-YYYY-NNNN
Category: [Prevention/Detection/Response/Recovery]
Priority: [Critical/High/Medium/Low]

Description:
[Detailed description of the action required]

Rationale:
[Why this action is necessary]

Owner: [Name]
Due Date: [Date]
Status: [Not Started/In Progress/Blocked/Complete]

Progress Notes:
| Date | Update | By |
|------|--------|-----|
|      |        |     |

Completion Criteria:
□ [Criterion 1]
□ [Criterion 2]

Verification:
[How completion will be verified]
```

#### 8.4.2 Remediation Review Schedule

| Review Type | Frequency | Attendees |
|-------------|-----------|-----------|
| Action item status | Weekly | Security Team |
| Overdue items | Bi-weekly | CISO + Owners |
| Completed items verification | Monthly | Security Team |
| Trend analysis | Quarterly | CISO + Executive |

---

## 9. Training and Testing

### 9.1 Training Requirements

| Role | Training | Frequency |
|------|----------|-----------|
| All Employees | Security awareness, incident reporting | Annual |
| IT Staff | Incident detection, initial response | Annual |
| Security Team | Forensics, advanced response | Semi-annual |
| Incident Response Team | Tabletop exercises | Quarterly |
| Executives | Crisis management, communication | Annual |

### 9.2 Tabletop Exercises

#### 9.2.1 Exercise Schedule

| Quarter | Scenario Type | Participants |
|---------|---------------|--------------|
| Q1 | Data breach | Full IRT |
| Q2 | Ransomware | Full IRT + Executive |
| Q3 | Insider threat | Full IRT |
| Q4 | Third-party breach | Full IRT + Legal |

#### 9.2.2 Exercise Documentation

```
TABLETOP EXERCISE REPORT

Exercise ID: TTX-YYYY-NN
Date: [Date]
Scenario: [Brief description]
Duration: [Hours]
Participants: [List]

Objectives:
□ [Objective 1]
□ [Objective 2]

Scenario Summary:
[Description of the scenario presented]

Key Decisions Made:
1. [Decision and rationale]
2. [Decision and rationale]

Observations:
- Strengths: [What worked well]
- Weaknesses: [Areas for improvement]
- Gaps: [Missing capabilities or procedures]

Action Items:
| Item | Owner | Due Date |
|------|-------|----------|
|      |       |          |

Overall Assessment: [Effective/Partially Effective/Ineffective]
```

### 9.3 Technical Testing

| Test Type | Frequency | Scope |
|-----------|-----------|-------|
| Detection rule testing | Monthly | SIEM, WAF rules |
| Communication testing | Quarterly | Contact trees, bridges |
| Forensics tools testing | Semi-annual | Collection, analysis tools |
| Backup restoration | Monthly | See BACKUP_TESTING_PROCEDURES.md |

---

## 10. Document Control

### 10.1 Review and Update Schedule

| Review Type | Frequency | Responsible |
|-------------|-----------|-------------|
| Full document review | Annual | CISO |
| Contact information | Quarterly | Security Team Lead |
| Post-incident updates | After each P1/P2 | Security Team |
| Regulatory updates | As needed | Legal + DPO |

### 10.2 Document History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-01-04 | CISO | Initial document |

### 10.3 Distribution

| Recipient | Version | Access Method |
|-----------|---------|---------------|
| Security Team | Full | SharePoint + GitHub |
| IT Staff | Summary | SharePoint |
| All Employees | Quick Reference | Intranet |
| Executive Team | Full | SharePoint |
| External Auditors | Full (on request) | Secure sharing |

### 10.4 Related Documents

| Document | Location |
|----------|----------|
| GDPR Compliance Documentation | SECURITY/GDPR_COMPLIANCE.md |
| PCI-DSS Compliance Documentation | SECURITY/PCI_DSS_COMPLIANCE.md |
| Security Procedures | SECURITY/SECURITY_PROCEDURES.md |
| Backup Testing Procedures | SECURITY/BACKUP_TESTING_PROCEDURES.md |
| Disaster Recovery Plan | iac/DISASTER-RECOVERY.md |

---

**CONFIDENTIAL - FOR INTERNAL USE ONLY**

*This document contains sensitive security procedures. Unauthorized distribution is prohibited.*
