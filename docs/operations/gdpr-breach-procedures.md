# GDPR Breach Notification Procedures

**Document Owner:** Data Protection Officer
**Last Updated:** January 2026
**Review Cycle:** Annual
**Classification:** Internal Use Only

---

## Table of Contents

1. [Overview](#1-overview)
2. [Breach Classification](#2-breach-classification)
3. [72-Hour Response Timeline](#3-72-hour-response-timeline)
4. [Supervisory Authority Notification](#4-supervisory-authority-notification)
5. [Data Subject Notification](#5-data-subject-notification)
6. [Documentation Requirements](#6-documentation-requirements)
7. [Contact Information](#7-contact-information)

---

## 1. Overview

This document establishes RideFlow's procedures for handling personal data breaches in compliance with the General Data Protection Regulation (GDPR). All employees must be familiar with these procedures and act swiftly when a potential breach is identified.

### 1.1 GDPR Article 33 Requirements

Article 33 of the GDPR mandates that data controllers notify the relevant supervisory authority of a personal data breach:

- **Without undue delay** and, where feasible, **within 72 hours** of becoming aware of the breach
- Notification is required unless the breach is **unlikely to result in a risk to the rights and freedoms of natural persons**
- Where notification is not made within 72 hours, the controller must provide reasons for the delay

The notification must include:
- The nature of the breach including categories and approximate number of data subjects affected
- Name and contact details of the Data Protection Officer
- Likely consequences of the breach
- Measures taken or proposed to address the breach

### 1.2 GDPR Article 34 Requirements

Article 34 requires data controllers to notify affected data subjects when:

- The breach is likely to result in a **high risk to the rights and freedoms** of natural persons
- The communication must be made **without undue delay**
- The communication must describe in **clear and plain language** the nature of the breach

Exceptions to data subject notification exist when:
- Appropriate technical and organizational measures have rendered data unintelligible (e.g., encryption)
- Subsequent measures ensure the high risk is no longer likely to materialize
- Notification would involve disproportionate effort (in which case public communication is required)

### 1.3 72-Hour Notification Deadline

The 72-hour clock starts from the moment we become **"aware"** of a breach:

- **Awareness** is established when there is a reasonable degree of certainty that a security incident has compromised personal data
- The clock does NOT start from when an incident is merely suspected or when investigation begins
- Weekends and holidays are included in the 72-hour window
- If full information is not available within 72 hours, information may be provided in phases

### 1.4 User Notification Requirements

When notification to data subjects is required, we must:

- Communicate directly to affected individuals where possible
- Use clear, plain language avoiding technical jargon
- Provide specific information about the breach and recommended actions
- Make contact details available for further information
- Notify without undue delay after determining high risk exists

---

## 2. Breach Classification

### 2.1 Personal Data Breach Definition

Under GDPR Article 4(12), a personal data breach is defined as:

> "A breach of security leading to the accidental or unlawful destruction, loss, alteration, unauthorized disclosure of, or access to, personal data transmitted, stored, or otherwise processed."

Breaches can be categorized as:

| Type | Description | Examples |
|------|-------------|----------|
| **Confidentiality Breach** | Unauthorized or accidental disclosure of, or access to, personal data | Database exposed to unauthorized third party; employee accesses records without authorization |
| **Integrity Breach** | Unauthorized or accidental alteration of personal data | Malicious modification of user records; data corruption affecting accuracy |
| **Availability Breach** | Accidental or unauthorized loss of access to, or destruction of, personal data | Ransomware attack; permanent data loss without backup; accidental deletion |

### 2.2 Risk Assessment Matrix

When a breach is detected, assess risk using the following matrix:

#### Severity Factors

| Factor | Low (1) | Medium (2) | High (3) | Critical (4) |
|--------|---------|------------|----------|--------------|
| **Data Type** | Public data only | Basic contact info | Financial data, detailed location history | Government ID, biometric data, health data |
| **Volume** | 1-100 records | 101-1,000 records | 1,001-10,000 records | 10,000+ records |
| **Identifiability** | Pseudonymized | Some identifying data | Directly identifying | Combined with sensitive categories |
| **Harm Potential** | Minimal inconvenience | Reputational damage | Financial loss | Physical safety risk, discrimination |
| **Malicious Intent** | Accidental exposure | Opportunistic access | Targeted attack | Organized criminal activity |

#### Risk Level Calculation

**Total Score = Sum of all factors (5-20)**

| Total Score | Risk Level | Supervisory Authority Notification | Data Subject Notification |
|-------------|------------|-----------------------------------|---------------------------|
| 5-8 | Low | Likely not required (document decision) | Not required |
| 9-12 | Medium | Required | Unlikely required (assess case-by-case) |
| 13-16 | High | Required within 72 hours | Required without undue delay |
| 17-20 | Critical | Required immediately (expedite) | Required immediately |

### 2.3 Notification Decision Tree

```
Personal Data Breach Detected
            │
            ▼
Is there a risk to rights and freedoms of individuals?
            │
     ┌──────┴──────┐
     ▼             ▼
    NO            YES
     │             │
     ▼             ▼
Document       Notify Supervisory
decision -     Authority within
no SA          72 hours
notification        │
required            ▼
              Is there HIGH risk to rights
              and freedoms?
                    │
             ┌──────┴──────┐
             ▼             ▼
            NO            YES
             │             │
             ▼             ▼
        Document      Notify affected
        decision -    data subjects
        no DS         without undue
        notification  delay
        required
```

---

## 3. 72-Hour Response Timeline

### 3.1 Hour 0-4: Detection and Initial Assessment

**Objective:** Confirm the breach and activate response team.

#### Immediate Actions (First 30 Minutes)

- [ ] Document exact time breach was detected and by whom
- [ ] Do NOT attempt to fix or alter evidence
- [ ] Contact Security Team immediately: security@rideflow.io
- [ ] Preserve all relevant logs and evidence
- [ ] Initial classification: Is this actually a personal data breach?

#### Initial Assessment (30 Minutes - 4 Hours)

- [ ] Security Team confirms breach and begins investigation
- [ ] Notify Data Protection Officer (dpo@rideflow.io)
- [ ] Activate Breach Response Team:
  - Data Protection Officer (Lead)
  - Security Team Lead
  - Legal Team Representative
  - Engineering Lead (affected systems)
  - Communications Lead
- [ ] Document known facts in Breach Register
- [ ] Initial risk assessment using matrix in Section 2.2
- [ ] Determine if breach is ongoing

**Deliverable:** Initial Breach Report documenting known facts and preliminary classification.

### 3.2 Hour 4-12: Scope Determination and Containment

**Objective:** Stop the breach and understand its full scope.

#### Containment Actions

- [ ] Isolate affected systems if breach is ongoing
- [ ] Revoke compromised credentials
- [ ] Block unauthorized access points
- [ ] Implement emergency patches if applicable
- [ ] Document all containment actions taken

#### Scope Determination

- [ ] Identify all affected systems and databases
- [ ] Determine categories of personal data involved
- [ ] Estimate number of affected data subjects
- [ ] Identify geographic locations of affected individuals
- [ ] Determine time period of unauthorized access
- [ ] Assess whether data was actually accessed/exfiltrated vs. exposed

**Deliverable:** Scope Assessment Report with data categories and estimated impact.

### 3.3 Hour 12-24: Impact Assessment and Notification Preparation

**Objective:** Complete risk assessment and prepare for notifications.

#### Impact Assessment

- [ ] Complete risk assessment matrix scoring
- [ ] Document potential consequences for affected individuals
- [ ] Assess likelihood of harm materializing
- [ ] Determine if data was encrypted/protected
- [ ] Evaluate if threat actor can identify individuals from data
- [ ] Legal team assesses regulatory exposure

#### Notification Preparation

- [ ] Decision: Is supervisory authority notification required?
- [ ] Decision: Is data subject notification required?
- [ ] Begin drafting supervisory authority notification
- [ ] Begin drafting data subject notification if required
- [ ] Identify all relevant supervisory authorities (cross-border considerations)
- [ ] Prepare internal communications

**Deliverable:** Risk Assessment Report and draft notification documents.

### 3.4 Hour 24-48: Draft Notifications and Legal Review

**Objective:** Finalize notifications and obtain approvals.

#### Notification Finalization

- [ ] Complete supervisory authority notification form
- [ ] Complete data subject notification template
- [ ] Legal team reviews all notifications
- [ ] DPO approves notification content
- [ ] Executive sign-off on notifications
- [ ] Prepare communication channels for data subject notification

#### Remediation Planning

- [ ] Document immediate remediation steps taken
- [ ] Develop medium-term remediation plan
- [ ] Identify root cause (if known)
- [ ] Plan for preventing similar breaches

**Deliverable:** Approved notifications ready for submission.

### 3.5 Hour 48-72: Submit to Supervisory Authority

**Objective:** Submit official notification and begin data subject notification.

#### Supervisory Authority Submission

- [ ] Submit notification via appropriate channel (online portal preferred)
- [ ] Document submission timestamp and reference number
- [ ] If using phased notification, clearly state information is incomplete
- [ ] Prepare for potential follow-up questions

#### Data Subject Notification (if required)

- [ ] Execute notification via planned channels
- [ ] Monitor communication channels for inquiries
- [ ] Prepare FAQ for support teams
- [ ] Track notification delivery/open rates if possible

#### Post-72-Hour Actions

- [ ] Continue providing updates to supervisory authority as information becomes available
- [ ] Complete root cause analysis
- [ ] Implement remediation measures
- [ ] Schedule post-incident review

**Deliverable:** Submitted notifications and confirmation documentation.

---

## 4. Supervisory Authority Notification

### 4.1 Required Information

The notification to the supervisory authority must contain:

#### Mandatory Elements (GDPR Article 33(3))

1. **Nature of the breach:**
   - Description of the incident
   - Categories of data involved (names, email, location, financial, etc.)
   - Categories of data subjects affected (users, drivers, employees)
   - Approximate number of data subjects affected
   - Approximate number of records affected

2. **Data Protection Officer Contact:**
   - Name: [DPO Name]
   - Email: dpo@rideflow.io
   - Phone: [DPO Phone Number]

3. **Likely Consequences:**
   - Potential impact on individuals
   - Risk of identity theft, fraud, discrimination, etc.
   - Assessment of harm severity

4. **Measures Taken:**
   - Immediate containment actions
   - Remediation steps implemented
   - Future preventive measures planned

### 4.2 Contact Details for Relevant DPAs

#### Primary Supervisory Authority

**Ireland Data Protection Commission (DPC)**

As RideFlow's EU establishment is in Ireland, the Irish DPC is our lead supervisory authority.

| Contact Method | Details |
|----------------|---------|
| **Online Portal** | https://forms.dataprotection.ie/contact |
| **Breach Notification** | https://forms.dataprotection.ie/report-a-breach |
| **Email** | info@dataprotection.ie |
| **Phone** | +353 (0)1 765 0100 / +353 578 684 800 |
| **Address** | 21 Fitzwilliam Square South, Dublin 2, D02 RD28, Ireland |
| **Office Hours** | Monday to Friday, 9:30am to 5:30pm (Irish time) |

#### Other Relevant DPAs (for cross-border breaches)

| Country | Authority | Breach Portal |
|---------|-----------|---------------|
| UK | Information Commissioner's Office (ICO) | https://ico.org.uk/make-a-complaint/data-protection-complaints/data-protection-complaints/ |
| Germany | Various state authorities | Contact through BfDI: https://www.bfdi.bund.de |
| France | CNIL | https://www.cnil.fr/en/notifying-data-breach-cnil |
| Netherlands | Autoriteit Persoonsgegevens | https://www.autoriteitpersoonsgegevens.nl |
| Spain | AEPD | https://www.aepd.es |

### 4.3 Template Notification Form

```
═══════════════════════════════════════════════════════════════════════
           DATA BREACH NOTIFICATION TO SUPERVISORY AUTHORITY
                         GDPR Article 33
═══════════════════════════════════════════════════════════════════════

SECTION 1: CONTROLLER DETAILS

Organization Name:      RideFlow Technologies Ltd
Registration Number:    [Company Registration Number]
Address:               [Registered Address]
Country:               Ireland

Data Protection Officer:
Name:                  [DPO Name]
Email:                 dpo@rideflow.io
Phone:                 [DPO Phone]

───────────────────────────────────────────────────────────────────────
SECTION 2: BREACH DETAILS

Date/Time Breach Discovered:    [DD/MM/YYYY HH:MM UTC]
Date/Time Breach Occurred:      [DD/MM/YYYY HH:MM UTC] (if known)
Date/Time of this Notification: [DD/MM/YYYY HH:MM UTC]

Is this notification within 72 hours?  [ ] Yes  [ ] No
If No, provide reasons for delay:
[Explanation]

───────────────────────────────────────────────────────────────────────
SECTION 3: NATURE OF THE BREACH

Type of Breach:
[ ] Confidentiality (unauthorized disclosure/access)
[ ] Integrity (unauthorized alteration)
[ ] Availability (loss of access/destruction)

Description of the Breach:
[Detailed description of what occurred, how it was discovered,
and the circumstances leading to the breach]

Root Cause (if known):
[ ] External cyber attack
[ ] Internal malicious action
[ ] Human error
[ ] System/technical failure
[ ] Lost/stolen device
[ ] Other: ____________

───────────────────────────────────────────────────────────────────────
SECTION 4: DATA AND DATA SUBJECTS AFFECTED

Categories of Data Subjects Affected:
[ ] RideFlow Users (passengers)
[ ] RideFlow Drivers
[ ] Employees
[ ] Business partners/vendors
[ ] Other: ____________

Approximate Number of Data Subjects: [Number or range]

Categories of Personal Data Affected:
[ ] Name
[ ] Email address
[ ] Phone number
[ ] Physical address
[ ] Location data/trip history
[ ] Payment card details
[ ] Bank account information
[ ] Government ID (license, passport, etc.)
[ ] Vehicle information
[ ] Login credentials
[ ] IP addresses
[ ] Device identifiers
[ ] Biometric data
[ ] Other: ____________

Approximate Number of Records Affected: [Number or range]

Geographic Scope:
[ ] Single country: ____________
[ ] Multiple EU countries: ____________
[ ] Global

───────────────────────────────────────────────────────────────────────
SECTION 5: LIKELY CONSEQUENCES

Assessment of potential impact on affected individuals:
[Describe the likely consequences including risks of identity theft,
fraud, financial loss, discrimination, reputational damage, or other
significant harm]

Risk Level Assessment: [ ] Low  [ ] Medium  [ ] High  [ ] Critical

───────────────────────────────────────────────────────────────────────
SECTION 6: MEASURES TAKEN

Immediate containment measures:
[List all actions taken to stop the breach and limit damage]

Remediation measures implemented:
[List all technical and organizational measures taken to address
the breach]

Measures to prevent recurrence:
[List planned improvements to prevent similar incidents]

Have affected data subjects been notified?
[ ] Yes - Date: ____________
[ ] No - Will be notified on: ____________
[ ] No - Not required because: ____________

───────────────────────────────────────────────────────────────────────
SECTION 7: ADDITIONAL INFORMATION

Is this a phased notification? [ ] Yes  [ ] No
If Yes, what information is still being determined?
[Description]

Cross-border impact:
Are data subjects in other EU member states affected? [ ] Yes  [ ] No
If Yes, list affected countries: ____________

Has this breach been reported to any other supervisory authority?
[ ] Yes - Authority: ____________  Reference: ____________
[ ] No

Has this breach been reported to law enforcement?
[ ] Yes - Agency: ____________  Reference: ____________
[ ] No

Additional comments or information:
[Any other relevant information]

───────────────────────────────────────────────────────────────────────
SECTION 8: DECLARATION

I confirm that the information provided in this notification is
accurate to the best of my knowledge at the time of submission.

Name:           ________________________
Title:          Data Protection Officer
Date:           ________________________
Signature:      ________________________

═══════════════════════════════════════════════════════════════════════
                    Reference Number: [Internal Reference]
═══════════════════════════════════════════════════════════════════════
```

---

## 5. Data Subject Notification

### 5.1 When Notification Is Required

Notification to affected data subjects is required when the breach is **likely to result in a high risk to the rights and freedoms of natural persons**.

#### High Risk Indicators

Notification is likely required when the breach involves:

- Financial data that could enable fraud
- Login credentials for accounts containing sensitive data
- Government-issued identification numbers
- Data that could facilitate identity theft
- Data that could lead to discrimination
- Location data that could endanger physical safety
- Data enabling social engineering attacks
- Large volumes of personal data about individuals

#### Exceptions to Notification

Notification may NOT be required when:

1. **Technical Measures Applied:** Data was encrypted with state-of-the-art encryption and keys were not compromised, rendering data unintelligible

2. **Risk Eliminated:** Subsequent measures have been taken that ensure the high risk is no longer likely to materialize (e.g., credentials were not used and have been reset)

3. **Disproportionate Effort:** Direct notification is not feasible; in this case, a public communication or similar measure must be used

### 5.2 Plain Language Requirements

All data subject notifications must:

- Avoid technical jargon and legal terminology
- Be written at an 8th-grade reading level
- Be translated into the recipient's language where known
- Be concise while including all required information
- Clearly state what actions the individual should take
- Be distinguishable from marketing communications

#### Required Content (GDPR Article 34(2))

1. Name and contact details of the DPO or other contact point
2. Description of the likely consequences of the breach
3. Description of measures taken or proposed to address the breach
4. Specific recommendations for individuals to protect themselves

### 5.3 Template for User Notification

#### Email Template

```
Subject: Important Security Notice from RideFlow - Action May Be Required

Dear [User Name],

WHAT HAPPENED

We are writing to inform you about a security incident that may have
affected your personal information. On [DATE], we discovered that
[BRIEF DESCRIPTION OF INCIDENT].

WHAT INFORMATION WAS INVOLVED

The following types of your personal information may have been affected:
• [List specific data types in plain language]
• [e.g., "Your name and email address"]
• [e.g., "Your trip history from the past 6 months"]

WHAT WE ARE DOING

As soon as we discovered this incident, we took immediate steps to
protect your information:
• [Action taken, e.g., "Secured the affected systems"]
• [Action taken, e.g., "Reset passwords for affected accounts"]
• [Action taken, e.g., "Engaged cybersecurity experts to investigate"]

We have also notified the relevant data protection authorities and are
cooperating fully with their guidance.

WHAT YOU CAN DO

We recommend you take the following steps to protect yourself:

1. [Specific action, e.g., "Change your RideFlow password immediately"]
2. [Specific action, e.g., "Review your recent account activity"]
3. [Specific action, e.g., "Be cautious of suspicious emails or calls"]
4. [Specific action, e.g., "Monitor your bank statements if payment
   information was affected"]

FOR MORE INFORMATION

If you have questions or concerns, please contact us:

• Email: privacy@rideflow.io
• Phone: [Support Phone Number]
• Help Center: [URL to dedicated breach information page]

Our Data Protection Officer can be reached at dpo@rideflow.io.

We sincerely apologize for any concern or inconvenience this may cause.
Protecting your personal information is extremely important to us, and
we are committed to preventing incidents like this in the future.

Sincerely,

[Name]
[Title]
RideFlow

───────────────────────────────────────────────────────────────────────
This is a service message regarding your RideFlow account security.
RideFlow Technologies Ltd | [Address]
Privacy Policy: [URL] | Terms of Service: [URL]
```

#### SMS Template (for urgent notifications)

```
RideFlow Security Alert: We detected a security incident that may
affect your account. Please check your email for important details
and recommended actions, or visit [SHORT URL]. Questions? Contact
privacy@rideflow.io
```

### 5.4 Communication Channels

#### Primary Channels

| Channel | Use Case | Timeline |
|---------|----------|----------|
| **Email** | Primary notification method for all affected users | Within 24 hours of decision to notify |
| **In-App Notification** | Supplementary alert for active users | Concurrent with email |
| **SMS** | Urgent breaches requiring immediate action | Concurrent with email for high-risk breaches |
| **Push Notification** | Supplementary alert for mobile users | Concurrent with email |

#### Secondary Channels (for disproportionate effort scenarios)

| Channel | Use Case | Requirements |
|---------|----------|--------------|
| **Public Website Notice** | When individual contact not feasible | Prominent placement on homepage |
| **Press Release** | Large-scale breaches with public interest | Coordinated with Communications team |
| **Social Media** | Supplementary public communication | Official channels only |
| **Newspaper Advertisement** | Required by some jurisdictions | Legal team to advise |

#### Channel Selection Matrix

| Breach Severity | Email | In-App | SMS | Push | Public |
|-----------------|-------|--------|-----|------|--------|
| Low | If notifying | Optional | No | No | No |
| Medium | Yes | Yes | No | Optional | No |
| High | Yes | Yes | Yes | Yes | If needed |
| Critical | Yes | Yes | Yes | Yes | Yes |

---

## 6. Documentation Requirements

### 6.1 Breach Register

RideFlow maintains a Breach Register documenting all personal data breaches, regardless of whether they required notification to the supervisory authority.

#### Required Register Fields

| Field | Description | Example |
|-------|-------------|---------|
| Reference Number | Unique identifier | BR-2026-001 |
| Date Detected | When breach was discovered | 2026-01-15 14:30 UTC |
| Date Occurred | When breach actually occurred | 2026-01-14 09:00 UTC |
| Date Reported | When reported internally | 2026-01-15 14:45 UTC |
| Reported By | Person who identified breach | [Name, Department] |
| Description | Summary of the incident | [Brief description] |
| Data Categories | Types of data affected | Name, email, location |
| Data Subject Categories | Types of individuals | Users, drivers |
| Number Affected | Approximate count | ~5,000 |
| Risk Assessment Score | From risk matrix | 12 (Medium) |
| SA Notification | Yes/No and date | Yes - 2026-01-17 |
| SA Reference | Authority reference number | DPC-2026-XXXXX |
| DS Notification | Yes/No and date | No - low risk |
| Root Cause | Determined cause | Configuration error |
| Remediation | Actions taken | [Summary of actions] |
| Status | Current status | Closed |
| Closure Date | When investigation closed | 2026-02-01 |

#### Retention Period

The Breach Register must be retained for a minimum of **5 years** from the date of the breach, or longer if required by ongoing regulatory proceedings.

### 6.2 Decision Documentation

All decisions regarding breach notification must be documented and retained.

#### Non-Notification Decision Record

When a decision is made NOT to notify the supervisory authority or data subjects, document:

```
═══════════════════════════════════════════════════════════════════════
              BREACH NOTIFICATION DECISION RECORD
═══════════════════════════════════════════════════════════════════════

Breach Reference:        [BR-XXXX-XXX]
Decision Date:           [DD/MM/YYYY]
Decision Maker:          [Name, Title]
Reviewed By:             [DPO Name]

───────────────────────────────────────────────────────────────────────
SUPERVISORY AUTHORITY NOTIFICATION

Decision: [ ] Notify  [ ] Do Not Notify

If NOT notifying, rationale:
[ ] Breach unlikely to result in risk to individuals because:
    [Detailed explanation]
[ ] No personal data was actually compromised because:
    [Detailed explanation]
[ ] Other reason:
    [Detailed explanation]

───────────────────────────────────────────────────────────────────────
DATA SUBJECT NOTIFICATION

Decision: [ ] Notify  [ ] Do Not Notify

If NOT notifying, rationale:
[ ] Breach does not result in HIGH risk because:
    [Detailed explanation]
[ ] Technical measures render data unintelligible because:
    [Detailed explanation - specify encryption/protection]
[ ] Subsequent measures eliminate high risk because:
    [Detailed explanation of measures taken]
[ ] Other reason:
    [Detailed explanation]

───────────────────────────────────────────────────────────────────────
APPROVAL

DPO Approval:      ________________________  Date: ____________
Legal Approval:    ________________________  Date: ____________

═══════════════════════════════════════════════════════════════════════
```

### 6.3 Remediation Tracking

#### Remediation Action Log

| Action ID | Description | Owner | Due Date | Status | Completion Date |
|-----------|-------------|-------|----------|--------|-----------------|
| REM-001 | [Action description] | [Name] | [Date] | [Status] | [Date] |

#### Status Values

- **Identified:** Action identified, not yet assigned
- **In Progress:** Work underway
- **Blocked:** Progress impeded, escalation needed
- **Completed:** Action finished, pending verification
- **Verified:** Independently verified as complete
- **Closed:** Verified and documented

#### Post-Incident Review Requirements

Within 30 days of breach closure, complete a Post-Incident Review documenting:

1. **Timeline:** Complete chronology of events
2. **Root Cause Analysis:** Technical and organizational factors
3. **Response Evaluation:** What worked well, what could improve
4. **Lessons Learned:** Key takeaways for the organization
5. **Preventive Measures:** Changes implemented to prevent recurrence
6. **Training Needs:** Any identified gaps in staff knowledge
7. **Policy Updates:** Recommended changes to procedures

---

## 7. Contact Information

### 7.1 Internal Contacts

#### Data Protection Officer

| | |
|---|---|
| **Email** | dpo@rideflow.io |
| **Role** | Lead contact for all data protection matters; coordinates breach response |
| **Availability** | Business hours + on-call for emergencies |

#### Legal Team

| | |
|---|---|
| **Email** | legal@rideflow.io |
| **Role** | Legal review of notifications; regulatory liaison; liability assessment |
| **Availability** | Business hours + on-call for emergencies |

#### Security Team

| | |
|---|---|
| **Email** | security@rideflow.io |
| **Role** | Technical investigation; containment; forensics; remediation |
| **Availability** | 24/7 monitoring and response |

#### Additional Internal Contacts

| Team | Email | Role in Breach Response |
|------|-------|------------------------|
| Executive Leadership | exec@rideflow.io | Final approval on notifications; strategic decisions |
| Communications | comms@rideflow.io | External communications; press relations |
| Customer Support | support@rideflow.io | Handle data subject inquiries post-notification |
| Engineering | engineering@rideflow.io | Technical remediation; system changes |
| HR | hr@rideflow.io | Employee breaches; internal communications |

### 7.2 External Contacts

#### Ireland Data Protection Commission (Lead Supervisory Authority)

| | |
|---|---|
| **Website** | https://www.dataprotection.ie |
| **Breach Notification Portal** | https://forms.dataprotection.ie/report-a-breach |
| **General Inquiries** | info@dataprotection.ie |
| **Phone** | +353 (0)1 765 0100 |
| **Alternative Phone** | +353 578 684 800 |
| **Lo-Call Number** | 1890 252 231 |
| **Postal Address** | Data Protection Commission, 21 Fitzwilliam Square South, Dublin 2, D02 RD28, Ireland |
| **Office Hours** | Monday - Friday, 9:30am - 5:30pm (Irish Time) |

#### Emergency/Outside-Hours Breach Reporting

The Irish DPC breach notification portal is available 24/7 for online submissions. For urgent matters outside business hours, submit via the online portal and follow up by phone during business hours.

#### Legal Counsel (External)

| | |
|---|---|
| **Firm** | [External Law Firm Name] |
| **Contact** | [Partner Name] |
| **Email** | [Email Address] |
| **Phone** | [Phone Number] |
| **Role** | External legal advice; regulatory representation |

#### Cyber Insurance

| | |
|---|---|
| **Provider** | [Insurance Company Name] |
| **Policy Number** | [Policy Number] |
| **Claims Hotline** | [Phone Number] |
| **Breach Coach** | [Name/Contact] |
| **Note** | Notify within 24 hours of breach detection |

#### Forensics Partner

| | |
|---|---|
| **Firm** | [Forensics Firm Name] |
| **Contact** | [Contact Name] |
| **Email** | [Email Address] |
| **Phone** | [Phone Number] |
| **Role** | Digital forensics; evidence preservation; expert testimony |

---

## Appendices

### Appendix A: Quick Reference Card

```
┌─────────────────────────────────────────────────────────────────────┐
│           GDPR BREACH RESPONSE - QUICK REFERENCE                    │
├─────────────────────────────────────────────────────────────────────┤
│                                                                     │
│  STEP 1: DETECT & REPORT (Immediately)                             │
│  ───────────────────────────────────────                           │
│  • DO NOT attempt to fix - preserve evidence                       │
│  • Contact Security: security@rideflow.io                          │
│  • Contact DPO: dpo@rideflow.io                                    │
│  • Document: Who, what, when, how discovered                       │
│                                                                     │
│  STEP 2: ASSESS (Hours 0-4)                                        │
│  ──────────────────────────                                        │
│  • Is this actually a personal data breach?                        │
│  • What data? How much? How many people?                           │
│  • Is the breach ongoing?                                          │
│                                                                     │
│  STEP 3: CONTAIN (Hours 4-12)                                      │
│  ───────────────────────────                                       │
│  • Stop the breach if ongoing                                      │
│  • Isolate affected systems                                        │
│  • Revoke compromised credentials                                  │
│                                                                     │
│  STEP 4: NOTIFY (Within 72 Hours)                                  │
│  ────────────────────────────────                                  │
│  • Supervisory Authority: If risk to individuals                   │
│  • Data Subjects: If HIGH risk to individuals                      │
│  • Ireland DPC: https://forms.dataprotection.ie/report-a-breach   │
│                                                                     │
│  KEY DEADLINES                                                      │
│  ─────────────                                                      │
│  • 72 hours: Notify supervisory authority                          │
│  • Without undue delay: Notify data subjects (if high risk)        │
│  • 24 hours: Notify cyber insurance                                │
│                                                                     │
│  EMERGENCY CONTACTS                                                 │
│  ──────────────────                                                 │
│  • Security Team: security@rideflow.io                             │
│  • DPO: dpo@rideflow.io                                            │
│  • Legal Team: legal@rideflow.io                                   │
│  • Ireland DPC: +353 (0)1 765 0100                                 │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
```

### Appendix B: Document Control

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | January 2026 | Data Protection Officer | Initial document |

### Appendix C: Related Documents

- Data Protection Policy
- Information Security Policy
- Incident Response Plan
- Data Retention Policy
- Privacy Notice
- Data Processing Records (ROPA)

---

*This document is reviewed annually or following significant regulatory changes or major incidents. All RideFlow employees handling personal data must complete training on these procedures.*

**Document Classification:** Internal Use Only
**Next Review Date:** January 2027
