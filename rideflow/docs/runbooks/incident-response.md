# Incident Response Runbook

## Document Information

| Field | Value |
|-------|-------|
| Version | 1.0 |
| Last Updated | 2024-12-28 |
| Owner | Platform Engineering Team |
| Review Cycle | Quarterly |
| Priority | MEDIUM |

---

## Table of Contents

1. [Overview](#overview)
2. [Incident Severity Classification](#incident-severity-classification)
3. [On-Call Escalation Procedures](#on-call-escalation-procedures)
4. [Communication Templates](#communication-templates)
5. [War Room Procedures](#war-room-procedures)
6. [Post-Incident Review Process](#post-incident-review-process)
7. [Related Documentation](#related-documentation)

---

## Overview

This runbook provides standardized procedures for responding to incidents affecting the RideFlow platform. All on-call engineers and team members should be familiar with these procedures and follow them consistently during any incident.

### Key Principles

1. **Customer Impact First**: Always prioritize restoring service to customers
2. **Communicate Early and Often**: Keep stakeholders informed throughout
3. **Document Everything**: Maintain detailed logs for post-incident analysis
4. **No Blame Culture**: Focus on fixing issues, not assigning blame
5. **Escalate When Needed**: Don't hesitate to bring in additional help

### Incident Response Lifecycle

```
Detection -> Triage -> Investigation -> Mitigation -> Resolution -> Post-Incident Review
```

---

## Incident Severity Classification

### P1 - Critical

**Definition**: Complete service outage or critical functionality unavailable affecting all users.

| Metric | Target |
|--------|--------|
| Response Time | 5 minutes |
| Update Frequency | Every 15 minutes |
| Resolution Target | 1 hour |
| Escalation | Immediate to CTO and VP Engineering |

**Examples**:
- Complete platform outage
- Payment processing failure affecting all transactions
- Authentication service down (no users can log in)
- Major data breach or security incident
- Database cluster failure
- All ride requests failing

**Required Actions**:
```bash
# 1. Immediately acknowledge the alert in PagerDuty
# 2. Create incident Slack channel
slack create-channel "#incident-$(date +%Y-%m-%d)-<brief-description>"

# 3. Notify executive stakeholders within 15 minutes
# 4. Post public status page update within 20 minutes
# 5. All hands on deck until resolution
```

**Commands to Run**:
```bash
# Check overall platform health
kubectl get pods -n rideflow --field-selector=status.phase!=Running

# View recent events
kubectl get events -n rideflow --sort-by=.lastTimestamp | head -30

# Check service health endpoints
for svc in api-gateway auth-service ride-service payment-service; do
  echo "=== $svc ==="
  kubectl exec -n rideflow deploy/$svc -- curl -s localhost:8080/health
done
```

**Expected Output**: List of pods in non-Running state and recent cluster events.

---

### P2 - High

**Definition**: Major functionality impaired or significant subset of users affected.

| Metric | Target |
|--------|--------|
| Response Time | 15 minutes |
| Update Frequency | Every 30 minutes |
| Resolution Target | 4 hours |
| Escalation | Engineering Manager within 30 minutes |

**Examples**:
- Ride matching delays > 5 minutes
- One payment processor down (backup available)
- Mobile app crashes for specific device/OS
- Single region outage (other regions operational)
- Real-time tracking not updating
- Push notifications significantly delayed

**Required Actions**:
1. Page on-call engineer via PagerDuty
2. Create incident Slack channel
3. Notify product and customer support teams
4. Update internal status dashboard
5. Consider public communication if impact > 30 minutes

**Commands to Run**:
```bash
# Check specific service logs
kubectl logs -n rideflow -l app=<affected-service> --tail=200 | grep -i error

# Check service metrics
kubectl exec -n rideflow deploy/api-gateway -- \
  curl -s localhost:8080/metrics | grep -E "(http_requests|error_rate)"

# Check database connections
kubectl exec -n rideflow deploy/api-gateway -- \
  curl -s localhost:8080/health/dependencies
```

---

### P3 - Medium

**Definition**: Partial functionality impaired with workaround available.

| Metric | Target |
|--------|--------|
| Response Time | 1 hour |
| Update Frequency | Every 2 hours |
| Resolution Target | 24 hours |
| Escalation | Team Lead within 2 hours |

**Examples**:
- Push notifications delayed (< 5 minutes)
- Analytics dashboard showing stale data
- Non-critical API endpoint errors
- Slow performance (2x normal response times)
- Individual driver/rider app features broken
- Promotional feature unavailable

**Required Actions**:
1. Notify on-call engineer via Slack (not PagerDuty page)
2. Log incident in tracking system (JIRA)
3. Assess workaround availability
4. Schedule fix for next available window
5. Communicate with affected users if needed

---

### P4 - Low

**Definition**: Minor issue with minimal user impact.

| Metric | Target |
|--------|--------|
| Response Time | 4 hours |
| Update Frequency | Daily |
| Resolution Target | 1 week |
| Escalation | During next business day |

**Examples**:
- Cosmetic UI bugs
- Minor documentation errors
- Non-critical feature requests
- Performance optimization opportunities
- Internal tooling issues

**Required Actions**:
1. Log in issue tracking system (JIRA)
2. Prioritize in next sprint planning
3. No immediate action required

---

## On-Call Escalation Procedures

### Escalation Matrix

| Time in Incident | P1 Escalation | P2 Escalation |
|------------------|---------------|---------------|
| 0-15 minutes | On-call Engineer | On-call Engineer |
| 15-30 minutes | Engineering Manager + SME | Team Lead |
| 30-60 minutes | VP Engineering | Engineering Manager |
| 1-2 hours | CTO | VP Engineering |
| 2+ hours | CEO Notification | CTO |

### Contact Information

```
+----------------------------------------------------------+
|                    ESCALATION CONTACTS                    |
+----------------------------------------------------------+
| Role                  | Primary Contact Method            |
+----------------------------------------------------------+
| Primary On-Call       | PagerDuty Schedule                |
| Secondary On-Call     | PagerDuty Schedule                |
| Engineering Manager   | Slack @eng-manager / Phone        |
| VP Engineering        | Slack @vp-eng / Phone             |
| CTO                   | Phone / SMS                       |
| Customer Support Lead | Slack @support-lead               |
| Communications Lead   | Slack @comms-lead                 |
+----------------------------------------------------------+
```

### How to Escalate

**Step 1: Page via PagerDuty**
```bash
# Trigger escalation policy
curl -X POST "https://api.pagerduty.com/incidents" \
  -H "Authorization: Token token=$PAGERDUTY_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "incident": {
      "type": "incident",
      "title": "P1: <Brief Description>",
      "service": {"id": "<service-id>", "type": "service_reference"},
      "urgency": "high",
      "escalation_policy": {"id": "<escalation-policy-id>", "type": "escalation_policy_reference"}
    }
  }'
```

**Step 2: Add to Incident Channel**
```
@engineering-manager - Escalating P1 incident
Current Impact: <describe impact>
Duration: <X> minutes
Actions Taken: <list actions>
Help Needed: <specific request>
```

### When to Escalate

**Escalate Immediately When**:
- Impact is broader than initially assessed
- No progress on mitigation after 15 minutes
- Additional expertise is needed
- External communication is required
- Legal/compliance implications exist
- Data breach suspected
- Financial transactions affected

---

## Communication Templates

### Internal Incident Notification (Slack)

```
:rotating_light: **INCIDENT DECLARED** :rotating_light:

**Severity**: P[1/2/3/4]
**Service(s) Affected**: [List services]
**Impact**: [User-facing impact description]
**Start Time**: [YYYY-MM-DD HH:MM UTC]

**Current Status**: Investigating

**Incident Commander**: @[name]
**Technical Lead**: @[name]

**Incident Channel**: #incident-YYYY-MM-DD-description

Updates will be posted every [15/30/60] minutes.
```

### Status Page - Investigating

```
**Investigating Issues with [Service Name]**

We are currently investigating issues affecting [brief description of impact].

Some users may experience [specific symptoms].

Our team is actively working on this issue and we will provide updates as we have more information.

Started: [Time] UTC
```

### Status Page - Identified

```
**[Service Name] Issue Identified**

We have identified the cause of the [service name] issues and are implementing a fix.

The issue is caused by [brief, non-technical explanation].

Users may continue to experience [symptoms] while we deploy the fix.

Next update in [X] minutes.

Started: [Time] UTC
```

### Status Page - Monitoring

```
**[Service Name] Fix Deployed - Monitoring**

We have deployed a fix for the [service name] issue and are monitoring the results.

Most users should see normal service restored. If you continue to experience issues, please contact support.

We will provide a final update once we confirm the issue is fully resolved.

Started: [Time] UTC
Last Updated: [Time] UTC
```

### Status Page - Resolved

```
**[Service Name] Issue Resolved**

The issue affecting [service name] has been resolved.

**Summary**: [Brief summary of what happened and impact]
**Duration**: [Start time] to [End time] UTC ([X] hours [Y] minutes)
**Impact**: [Approximate number of affected users/transactions]

We apologize for any inconvenience this may have caused. We are conducting a review to prevent similar issues in the future.
```

### Customer Communication Email (P1/P2)

```
Subject: [RESOLVED] RideFlow Service Disruption - [Date]

Dear Valued Customer,

We want to inform you about a service disruption that occurred on [date].

**What Happened**
Between [start time] and [end time] UTC, some users experienced [symptoms].

**Impact**
Approximately [X]% of [rides/payments/etc.] were affected during this period.

**What We Did**
Our engineering team identified the issue as [brief, non-technical explanation] and implemented a fix. Service was fully restored at [end time] UTC.

**Compensation** (if applicable)
[Details of any credits or compensation being offered]

**Preventing Future Incidents**
We are implementing the following improvements:
- [Improvement 1]
- [Improvement 2]

We sincerely apologize for any inconvenience this may have caused.

If you have any questions, please contact our support team at support@rideflow.com.

Sincerely,
The RideFlow Team
```

---

## War Room Procedures

### Setting Up the War Room

**Step 1: Create Communication Channels**
```bash
# Create Slack channel
Channel name: #incident-YYYY-MM-DD-<brief-description>

# Set up video bridge
Teams/Zoom link: https://rideflow.zoom.us/j/<warroom-id>
```

**Step 2: Assign Roles**

| Role | Responsibilities |
|------|------------------|
| **Incident Commander (IC)** | Overall coordination, decision making, communication |
| **Technical Lead** | Leads technical investigation and remediation |
| **Communications Lead** | Internal/external communications, status updates |
| **Scribe** | Documents timeline, actions, and decisions |

**Step 3: Initial War Room Checklist**

- [ ] Incident channel created and relevant people added
- [ ] Video bridge started
- [ ] Incident Commander assigned
- [ ] Initial impact assessment completed
- [ ] Status page updated to "Investigating"
- [ ] Customer support team notified
- [ ] Timeline document started

### War Room Workflow

```
+----------------------------------------------------------+
|                    WAR ROOM WORKFLOW                      |
+----------------------------------------------------------+

1. GATHER (First 5 minutes)
   - IC confirms all key personnel present
   - Share current status and known information
   - Review available metrics and logs

2. ASSESS (5-10 minutes)
   - Determine scope of impact
   - Identify affected systems/services
   - Confirm severity classification

3. PLAN (10-15 minutes)
   - Identify potential causes
   - Determine investigation paths
   - Assign tasks to team members

4. EXECUTE
   - Work in parallel on investigation tasks
   - Report findings every 5-10 minutes
   - IC coordinates and makes decisions

5. COMMUNICATE (Ongoing)
   - Status updates per severity schedule
   - IC handles external communications
   - Scribe maintains timeline

6. RESOLVE
   - Implement fix
   - Verify resolution
   - Monitor for stability

7. CLOSE
   - Confirm service restored
   - Final status update
   - Schedule post-incident review
```

### War Room Commands Reference

```bash
# Quick health check all services
kubectl get pods -n rideflow -o wide | grep -v Running

# Check recent deployments
kubectl rollout history deployment -n rideflow

# View cluster-wide events
kubectl get events -n rideflow --sort-by=.lastTimestamp | head -50

# Check resource usage
kubectl top pods -n rideflow --sort-by=cpu
kubectl top nodes

# Tail logs for specific service
kubectl logs -n rideflow -l app=<service-name> --tail=500 -f

# Check database connections
az postgres flexible-server show \
  --resource-group rideflow-prod \
  --name rideflow-db-prod \
  --query "[connectionCount, cpuPercent, memoryPercent]"

# Check Redis cluster status
kubectl exec -n rideflow deploy/redis-cluster-0 -- redis-cli cluster info
```

---

## Post-Incident Review Process

### Timeline

| Event | Deadline |
|-------|----------|
| Incident resolved | Day 0 |
| PIR document started | +24 hours |
| Timeline reconstruction | +48 hours |
| PIR meeting scheduled | +3-5 business days |
| PIR document finalized | +7 business days |
| Action items assigned | +10 business days |

### Post-Incident Review Template

```markdown
# Post-Incident Review: [Incident Title]

## Incident Summary

| Field | Value |
|-------|-------|
| Date | YYYY-MM-DD |
| Duration | X hours Y minutes |
| Severity | P[1-4] |
| Services Affected | [List] |
| Incident Commander | [Name] |
| Author | [Name] |

## Impact

- **Users Affected**: [Number/percentage]
- **Transactions Impacted**: [Number/percentage]
- **Revenue Impact**: [Estimated amount, if applicable]
- **SLA Impact**: [Any SLA breaches]

## Timeline

| Time (UTC) | Event |
|------------|-------|
| HH:MM | Alert triggered for [description] |
| HH:MM | On-call engineer acknowledged |
| HH:MM | Incident declared at P[X] |
| HH:MM | [Investigation/mitigation action] |
| HH:MM | Root cause identified |
| HH:MM | Fix deployed |
| HH:MM | Service restored |
| HH:MM | Incident resolved |

## Root Cause Analysis

### What happened?
[Detailed technical explanation]

### Why did it happen?
[Contributing factors and underlying causes]

### 5 Whys Analysis
1. Why? [First level cause]
2. Why? [Second level cause]
3. Why? [Third level cause]
4. Why? [Fourth level cause]
5. Why? [Root cause]

## What Went Well

- [Positive observation 1]
- [Positive observation 2]
- [Positive observation 3]

## What Could Be Improved

- [Area for improvement 1]
- [Area for improvement 2]
- [Area for improvement 3]

## Action Items

| ID | Action | Owner | Priority | Due Date | Status |
|----|--------|-------|----------|----------|--------|
| 1 | [Action] | @name | P[1-3] | YYYY-MM-DD | Open |
| 2 | [Action] | @name | P[1-3] | YYYY-MM-DD | Open |
| 3 | [Action] | @name | P[1-3] | YYYY-MM-DD | Open |

## Lessons Learned

[Summary of key takeaways and organizational learnings]
```

### PIR Meeting Agenda

| Topic | Duration | Description |
|-------|----------|-------------|
| Introduction | 5 min | Set blameless tone, review meeting goals |
| Impact Summary | 5 min | Review user and business impact |
| Timeline Review | 15 min | Walk through events chronologically |
| Root Cause Discussion | 15 min | Analyze contributing factors |
| What Went Well | 10 min | Identify effective responses |
| Improvement Areas | 10 min | Discuss gaps and failures |
| Action Items | 10 min | Assign and prioritize follow-ups |
| Wrap-up | 5 min | Confirm next steps, close meeting |

### PIR Best Practices

1. **Blameless Culture**: Focus on systems and processes, not individuals
2. **Fact-Based**: Use data and logs to reconstruct events
3. **Action-Oriented**: Every finding should lead to actionable improvements
4. **Transparent**: Share findings broadly to enable organizational learning
5. **Timely**: Complete PIR within 7 business days while details are fresh

---

## Related Documentation

- [Disaster Recovery Runbook](./disaster-recovery.md)
- [Scaling Runbook](./scaling-runbook.md)
- [Troubleshooting Guide](./troubleshooting-guide.md)
- [On-Call Procedures](./ON_CALL.md)
- [SLA/SLO Definitions](./SLA_SLO.md)

---

## Document Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2024-12-28 | Platform Team | Initial version |
