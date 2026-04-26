# Customer Communication Templates

## Document Information

| Field | Value |
|-------|-------|
| Version | 1.0 |
| Last Updated | 2025-01-04 |
| Owner | Customer Experience Team |
| Review Cycle | Quarterly |
| Classification | Internal |

---

## Overview

This document provides standardized templates for customer communications during incidents, maintenance, and service updates. Consistent, clear communication maintains customer trust during service disruptions.

---

## Communication Channels

| Channel | Use Case | Audience | Response Time |
|---------|----------|----------|---------------|
| Status Page | All incidents, maintenance | All users | Immediate |
| In-App Banner | Active incidents affecting rides | Active users | < 5 min |
| Push Notification | Critical service disruption | Affected users | < 10 min |
| Email | Extended outages, post-mortems | All affected | < 1 hour |
| Social Media | Major incidents, PR concerns | Public | < 30 min |
| SMS | Payment/safety critical | Directly affected | < 5 min |

---

## Incident Communication Templates

### Initial Incident Notification

**Status Page - Investigating**
```markdown
**Investigating: [Brief Description]**

We are currently investigating reports of [issue description].

**What's happening:**
- [Symptom 1]
- [Symptom 2]

**Impact:**
- [Affected feature/region]

We will provide an update within 30 minutes.

Posted: [YYYY-MM-DD HH:MM UTC]
```

**In-App Banner**
```
We're experiencing temporary issues with [feature]. Your rides may be delayed. We're working on it.
```

**Push Notification**
```
RideFlow Update: We're aware of [issue] and working to resolve it. Your patience is appreciated.
```

### Incident Identified

**Status Page - Identified**
```markdown
**Identified: [Brief Description]**

We have identified the cause of [issue] and are implementing a fix.

**Root Cause:**
[Brief technical explanation in plain language]

**Current Status:**
- Fix is being deployed
- Estimated resolution: [Time estimate or "within X hours"]

**Workaround (if applicable):**
[Steps users can take]

We will provide another update in 30 minutes or when resolved.

Updated: [YYYY-MM-DD HH:MM UTC]
```

### Incident Resolved

**Status Page - Resolved**
```markdown
**Resolved: [Brief Description]**

The issue affecting [feature/service] has been resolved. All services are now operating normally.

**Summary:**
- **Duration:** [Start time] to [End time] ([X hours Y minutes])
- **Impact:** [Description of what was affected]
- **Cause:** [Plain language explanation]
- **Resolution:** [What was done to fix it]

We apologize for any inconvenience this may have caused. A detailed post-incident review will be conducted.

Resolved: [YYYY-MM-DD HH:MM UTC]
```

**Email - Incident Resolution**
```markdown
Subject: Service Restored - [Brief Description]

Dear [Customer Name],

We wanted to let you know that the service disruption affecting [feature] has been resolved.

**What happened:**
[Plain language explanation - 2-3 sentences]

**Duration:**
[Start time] to [End time]

**Impact to you:**
[Specific impact description]

**What we're doing:**
We are conducting a thorough review to prevent similar issues in the future.

**Compensation (if applicable):**
[Details of any credits or compensation]

We sincerely apologize for any inconvenience this caused. Thank you for your patience and continued trust in RideFlow.

Best regards,
The RideFlow Team
```

---

## Maintenance Communication Templates

### Scheduled Maintenance Announcement

**48 Hours Before - Email**
```markdown
Subject: Scheduled Maintenance - [Date]

Dear RideFlow User,

We will be performing scheduled maintenance to improve our services.

**When:**
[Day, Date] from [Start Time] to [End Time] [Timezone]

**What to expect:**
- [Feature 1] will be temporarily unavailable
- [Feature 2] may experience delays
- All in-progress rides will be unaffected

**Recommended actions:**
- Complete any pending transactions before maintenance
- Download offline maps if needed

We appreciate your understanding as we work to improve your RideFlow experience.

Best regards,
The RideFlow Team
```

**Status Page - Maintenance Scheduled**
```markdown
**Scheduled Maintenance: [Brief Description]**

We will be performing scheduled maintenance on [Date] from [Start] to [End] UTC.

**Affected Services:**
- [Service 1]
- [Service 2]

**Expected Impact:**
- [Impact description]

**No action required** - rides in progress will not be affected.

Posted: [YYYY-MM-DD HH:MM UTC]
```

### Maintenance In Progress

**Status Page**
```markdown
**Maintenance In Progress: [Brief Description]**

Scheduled maintenance is currently underway.

**Status:**
- [Component 1]: Complete
- [Component 2]: In progress
- [Component 3]: Pending

**Expected completion:** [Time] UTC

No action is required on your part.

Updated: [YYYY-MM-DD HH:MM UTC]
```

### Maintenance Completed

**Status Page**
```markdown
**Maintenance Completed: [Brief Description]**

Scheduled maintenance has been completed successfully. All services are now operating normally.

**Improvements made:**
- [Improvement 1]
- [Improvement 2]

Thank you for your patience.

Completed: [YYYY-MM-DD HH:MM UTC]
```

---

## Severity-Specific Templates

### P1 - Critical (Service Unavailable)

**Initial Notification (within 5 minutes)**
```markdown
**Major Service Disruption**

We are experiencing a major service disruption affecting [all users / region / feature].

**Current Impact:**
- Unable to request rides
- Unable to complete payments
- [Other impacts]

Our engineering team is actively investigating. We will update you every 15 minutes.

We sincerely apologize for this disruption.

Posted: [YYYY-MM-DD HH:MM UTC]
```

**Executive Statement (for extended P1)**
```markdown
**Statement from RideFlow Leadership**

We understand how frustrating this disruption has been. Our entire engineering team has been working around the clock to restore services.

**Current Status:**
[Update on progress]

**What We're Doing:**
- [Immediate action 1]
- [Immediate action 2]
- [Prevention measures for future]

We are committed to providing reliable service and deeply regret this incident. Affected customers will receive [compensation details].

[Name]
[Title], RideFlow
```

### P2 - High (Degraded Service)

**Notification Template**
```markdown
**Service Degradation: [Feature]**

Some users may experience [slow performance / delays / errors] when using [feature].

**Impact:**
- [Description of degradation]
- Core ride services remain available

Our team is working to restore full functionality. Estimated resolution: [Time].

Posted: [YYYY-MM-DD HH:MM UTC]
```

### P3 - Medium (Minor Issue)

**Notification Template**
```markdown
**Minor Service Issue: [Feature]**

We're aware of an issue affecting [feature] for some users.

**Workaround:**
[Steps to work around the issue]

A fix is being deployed. This should be resolved within [timeframe].

Posted: [YYYY-MM-DD HH:MM UTC]
```

---

## Feature-Specific Templates

### Payment Issues

**Initial**
```markdown
**Payment Processing Delays**

We are experiencing delays with payment processing. Your rides can continue normally, and payments will be processed once the issue is resolved.

**What this means:**
- Ride receipts may be delayed
- Payment confirmation may take longer than usual
- Your payment method will not be charged multiple times

No action is needed on your part.

Posted: [YYYY-MM-DD HH:MM UTC]
```

**Resolution**
```markdown
**Payment Processing Restored**

Payment processing is now operating normally. Any pending transactions have been processed.

If you notice any discrepancies in your payment history, please contact support@rideflow.io.

Resolved: [YYYY-MM-DD HH:MM UTC]
```

### Map/Navigation Issues

**Notification**
```markdown
**Map Display Issue**

Some users may experience issues with map display or route visualization.

**Your ride is not affected:**
- Drivers can still navigate using their preferred apps
- Ride tracking and ETA remain functional
- All safety features are operational

We are working with our mapping provider to resolve this.

Posted: [YYYY-MM-DD HH:MM UTC]
```

### Driver Matching Issues

**Notification**
```markdown
**Extended Wait Times**

You may experience longer than usual wait times for driver matching in [affected region/time].

**What's happening:**
- High demand in your area
- [or] Technical issue affecting matching

**What you can do:**
- Try again in a few minutes
- Consider scheduling a ride for later
- Check for alternative pickup locations

We're working to improve availability.

Posted: [YYYY-MM-DD HH:MM UTC]
```

---

## Post-Incident Communication

### Post-Incident Report (Customer-Facing)

```markdown
Subject: Post-Incident Report: [Incident Title]

Dear RideFlow Community,

We want to share details about the service disruption that occurred on [Date] and the steps we're taking to prevent similar issues.

**Incident Summary**
- **Date/Time:** [Start] to [End] ([Duration])
- **Impact:** [Description]
- **Users Affected:** [Number or percentage]

**What Happened**
[Clear, non-technical explanation of what went wrong - 2-3 paragraphs]

**How We Responded**
- [Timeline of response actions]
- [Key decisions made]
- [How service was restored]

**Prevention Measures**
We are implementing the following to prevent recurrence:
1. [Measure 1]
2. [Measure 2]
3. [Measure 3]

**Compensation**
[Details of any credits, refunds, or other compensation]

We take reliability seriously and are committed to learning from this incident. Thank you for your continued trust in RideFlow.

Sincerely,
[Name]
VP of Engineering, RideFlow
```

### Apology Email (Significant Impact)

```markdown
Subject: Our Apology and Commitment to You

Dear [Customer Name],

I want to personally apologize for the disruption you experienced on [Date]. As someone who relies on RideFlow, you deserved better, and we fell short.

**What happened:** [1-2 sentences]

**The impact on you:** [Specific to customer if known]

**Our commitment:**
- We are investing in [specific improvement]
- We have [specific action taken]
- Your next [X] rides will include [compensation]

Your trust means everything to us, and we are working hard to earn it back every day.

Thank you for your patience and understanding.

Warm regards,
[Name]
CEO, RideFlow
```

---

## Social Media Templates

### Twitter/X - Incident Acknowledgment
```
We're aware some users are experiencing issues with [feature]. Our team is investigating and we'll share updates here. We apologize for any inconvenience. Status: status.rideflow.io
```

### Twitter/X - Incident Update
```
Update: We've identified the cause of [issue] and are implementing a fix. [Feature] should be restored within [time]. Thanks for your patience. Status: status.rideflow.io
```

### Twitter/X - Incident Resolved
```
All systems operational. The issue affecting [feature] has been resolved. We apologize for the disruption and thank you for your patience. Full details: status.rideflow.io
```

### Response to Customer Complaint
```
Hi [Name], we're sorry you experienced this. Our team is aware and working on it. Please DM us your details and we'll make this right. -[Agent Name]
```

---

## Communication Workflow

### Incident Communication Checklist

```
[ ] Initial Detection (0-5 min)
    [ ] Confirm incident severity
    [ ] Assign communications lead
    [ ] Draft initial message

[ ] First Update (5-15 min)
    [ ] Post to status page
    [ ] Send in-app notification (P1/P2)
    [ ] Notify support team

[ ] Ongoing Updates (every 15-30 min)
    [ ] Update status page
    [ ] Brief support team
    [ ] Monitor social media

[ ] Resolution
    [ ] Post resolution to status page
    [ ] Send resolution notification
    [ ] Update support team
    [ ] Schedule post-incident review

[ ] Post-Incident (24-48 hours)
    [ ] Publish post-incident report
    [ ] Process compensation (if applicable)
    [ ] Respond to customer inquiries
```

### Approval Matrix

| Severity | Status Page | Email | Social Media | Press Release |
|----------|-------------|-------|--------------|---------------|
| P1 | Comms Lead | VP Eng | PR Team | CEO + PR |
| P2 | Comms Lead | Eng Manager | PR Team | N/A |
| P3 | On-Call | Auto | N/A | N/A |
| Maintenance | On-Call | Auto | N/A | N/A |

---

## Tone and Style Guidelines

### Do's
- Be honest and transparent
- Use plain language (avoid jargon)
- Acknowledge the impact on users
- Provide specific, actionable information
- Show empathy
- Give concrete timelines when possible

### Don'ts
- Don't blame third parties publicly
- Don't make promises you can't keep
- Don't use overly technical language
- Don't be defensive
- Don't ignore or delete negative feedback
- Don't over-communicate minor issues

### Voice Examples

**Too Technical:**
> "We experienced a cascading failure in our microservices mesh due to a memory leak in the connection pooler."

**Better:**
> "A technical issue caused some of our systems to become overloaded, resulting in slow response times."

**Too Vague:**
> "We're experiencing some issues."

**Better:**
> "Some users are unable to request rides. We've identified the cause and expect to resolve this within the next 30 minutes."

---

## Document Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2025-01-04 | Customer Experience Team | Initial templates |
