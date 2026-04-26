# On-Call Procedures Runbook

## Document Information

| Field | Value |
|-------|-------|
| Version | 1.0 |
| Last Updated | 2024-12-28 |
| Owner | Platform Engineering Team |
| Review Cycle | Quarterly |

---

## Table of Contents

1. [Overview](#overview)
2. [On-Call Rotation Setup](#on-call-rotation-setup)
3. [Alert Handling Procedures](#alert-handling-procedures)
4. [Handoff Procedures](#handoff-procedures)
5. [Tools and Access Requirements](#tools-and-access-requirements)
6. [Escalation Guidelines](#escalation-guidelines)
7. [Self-Care and Support](#self-care-and-support)

---

## Overview

This runbook provides comprehensive guidance for on-call engineers at RideFlow. Being on-call is a critical responsibility that ensures our platform remains operational 24/7.

### On-Call Philosophy

1. **You Are Not Alone**: Always escalate when needed - never feel isolated
2. **Mitigate First**: Focus on restoring service, then investigate root cause
3. **Document Everything**: Good notes help others and future you
4. **Take Care of Yourself**: Rest is important; use backup coverage when needed
5. **Learn Continuously**: Every incident is an opportunity to improve

### On-Call Expectations

| Expectation | Standard |
|-------------|----------|
| Acknowledgment Time | 5 minutes for P1, 15 minutes for P2 |
| Response Time | 15 minutes for P1, 30 minutes for P2 |
| Availability | Reachable via phone during on-call shift |
| Laptop Access | Within 30 minutes during shift |
| Location | Within cellular/internet coverage |

---

## On-Call Rotation Setup

### Rotation Structure

```
┌─────────────────────────────────────────────────────────────┐
│                    ON-CALL STRUCTURE                        │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  ┌─────────────────────────────────────────────────────┐   │
│  │               PRIMARY ON-CALL                        │   │
│  │         First responder for all alerts               │   │
│  │         Shift: 7 days, Monday-Monday                 │   │
│  └─────────────────────────────────────────────────────┘   │
│                           │                                 │
│                    Escalates to                             │
│                           │                                 │
│  ┌─────────────────────────────────────────────────────┐   │
│  │              SECONDARY ON-CALL                       │   │
│  │         Backup if primary unavailable                │   │
│  │         Subject matter expert support                │   │
│  │         Shift: 7 days, Monday-Monday                 │   │
│  └─────────────────────────────────────────────────────┘   │
│                           │                                 │
│                    Escalates to                             │
│                           │                                 │
│  ┌─────────────────────────────────────────────────────┐   │
│  │              ENGINEERING MANAGER                     │   │
│  │         Management escalation path                   │   │
│  │         On-call 24/7 by role                        │   │
│  └─────────────────────────────────────────────────────┘   │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

### Rotation Schedule

| Week | Primary | Secondary |
|------|---------|-----------|
| Week 1 | Engineer A | Engineer B |
| Week 2 | Engineer B | Engineer C |
| Week 3 | Engineer C | Engineer D |
| Week 4 | Engineer D | Engineer A |

**Shift Times**:
- Primary shift: Monday 9:00 AM to following Monday 9:00 AM (local time)
- Night coverage: 10:00 PM to 8:00 AM (reduced response expectations)

### PagerDuty Configuration

**Creating Your Schedule**:
```bash
# PagerDuty schedule is managed via web UI
# Navigate to: Services > RideFlow Production > On-Call Schedules

# Key escalation policies:
# Level 1: Primary On-Call (0 min delay)
# Level 2: Secondary On-Call (15 min delay)
# Level 3: Engineering Manager (30 min delay)
# Level 4: VP Engineering (60 min delay)
```

**Setting Up Personal Notifications**:
1. Log into PagerDuty
2. Go to My Profile > Contact Information
3. Add:
   - Primary phone (SMS and voice)
   - Secondary phone
   - Personal email
4. Go to Notification Rules
5. Configure:
   - High urgency: Push, SMS immediately, Phone after 2 min
   - Low urgency: Push, Email after 5 min

### Shift Swaps

**How to Request a Swap**:
```bash
# Via PagerDuty
1. Go to On-Call Schedules
2. Click on your shift
3. Select "Create Override"
4. Enter the covering engineer's name
5. Both parties receive confirmation

# Via Slack
1. Post in #oncall-scheduling
2. Tag @oncall-team
3. Specify date/time you need coverage
4. Wait for volunteer to confirm
5. Create override in PagerDuty once confirmed
```

**Coverage Requirements**:
- Request swaps at least 48 hours in advance
- Last-minute swaps require manager approval
- Document all swaps in #oncall-scheduling
- Both engineers must acknowledge in PagerDuty

---

## Alert Handling Procedures

### Alert Response Workflow

```
┌─────────────────────────────────────────────────────────────┐
│                     ALERT RECEIVED                          │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│              STEP 1: ACKNOWLEDGE (within 5 min)            │
│                                                             │
│  - Click "Acknowledge" in PagerDuty                        │
│  - This stops escalation temporarily                       │
│  - You now own the alert                                   │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│              STEP 2: ASSESS (5-10 min)                     │
│                                                             │
│  - Read alert details and runbook link                     │
│  - Check monitoring dashboards                             │
│  - Determine severity (P1-P4)                              │
│  - Check for related alerts                                │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
         ┌────────────────────┴────────────────────┐
         │                                          │
    Real Issue                              False Positive
         │                                          │
         ▼                                          ▼
┌─────────────────────┐              ┌─────────────────────┐
│ STEP 3a: MITIGATE   │              │ STEP 3b: RESOLVE    │
│                     │              │                     │
│ - Follow runbook    │              │ - Resolve alert     │
│ - Page backup if    │              │ - Note as false     │
│   needed            │              │   positive          │
│ - Communicate       │              │ - File ticket to    │
│   status            │              │   fix alerting      │
└─────────────────────┘              └─────────────────────┘
         │
         ▼
┌─────────────────────────────────────────────────────────────┐
│              STEP 4: RESOLVE                               │
│                                                             │
│  - Verify service restored                                 │
│  - Resolve alert in PagerDuty                             │
│  - Document actions taken                                  │
│  - Create follow-up tickets if needed                      │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│              STEP 5: POST-INCIDENT                         │
│                                                             │
│  - Write incident summary                                  │
│  - Update on-call notes                                    │
│  - File improvement tickets                                │
│  - Update runbooks if needed                               │
└─────────────────────────────────────────────────────────────┘
```

### Common Alerts and Initial Response

#### API Gateway High Error Rate

**Alert**: `api-gateway-5xx-error-rate`
**Threshold**: > 1% of requests returning 5xx for 5 minutes

**Initial Steps**:
```bash
# 1. Check if widespread or specific endpoint
kubectl exec -n production deploy/api-gateway -- \
  curl -s localhost:8080/metrics | grep http_requests_total

# 2. Check pod health
kubectl get pods -n production -l app=api-gateway

# 3. View recent logs
kubectl logs -n production -l app=api-gateway --tail=100 | grep -i error

# 4. Check upstream services
kubectl get pods -n production | grep -v Running

# 5. If specific service, check that service's logs
kubectl logs -n production deploy/<affected-service> --tail=100
```

**Likely Causes**:
- Upstream service failure
- Database connection issues
- Memory exhaustion
- Recent deployment

---

#### Database Connection Exhaustion

**Alert**: `database-connections-high`
**Threshold**: > 80% of max connections used

**Initial Steps**:
```bash
# 1. Check connection count
az postgres flexible-server show \
  --resource-group rideflow-prod \
  --name rideflow-db-prod \
  --query "network.publicNetworkAccess"

# 2. Identify connection sources
kubectl exec -n production deploy/api-gateway -- \
  curl -s localhost:8080/metrics | grep db_connections

# 3. Check for long-running transactions
# Connect to database and run:
# SELECT * FROM pg_stat_activity WHERE state != 'idle' ORDER BY duration DESC;

# 4. Consider restarting connection-heavy pods
kubectl rollout restart deployment/api-gateway -n production
```

---

#### High Memory Usage

**Alert**: `pod-memory-critical`
**Threshold**: > 90% of memory limit

**Initial Steps**:
```bash
# 1. Identify affected pod
kubectl top pods -n production --sort-by=memory

# 2. Check if multiple pods affected
kubectl get pods -n production -o json | \
  jq '.items[] | select(.status.containerStatuses[]?.lastState.terminated.reason == "OOMKilled")'

# 3. Check recent memory trend
# Open Grafana: container_memory_usage_bytes{pod="<pod-name>"}

# 4. If single pod, restart it
kubectl delete pod <pod-name> -n production

# 5. If widespread, consider scaling horizontally
kubectl scale deployment/<deployment> -n production --replicas=<current+2>
```

---

#### Redis Cluster Issues

**Alert**: `redis-cluster-degraded`

**Initial Steps**:
```bash
# 1. Check cluster health
kubectl exec -n production deploy/redis-cluster-0 -- redis-cli cluster info

# 2. Check node status
kubectl exec -n production deploy/redis-cluster-0 -- redis-cli cluster nodes

# 3. Check memory usage
kubectl exec -n production deploy/redis-cluster-0 -- redis-cli info memory

# 4. If master down, Sentinel should auto-failover
# Verify with:
kubectl exec -n production redis-sentinel-0 -- redis-cli -p 26379 SENTINEL master mymaster
```

---

#### Certificate Expiration

**Alert**: `ssl-certificate-expiring`

**Initial Steps**:
```bash
# 1. Check certificate status
kubectl get certificates -n production

# 2. View certificate details
kubectl describe certificate rideflow-tls -n production

# 3. Force renewal if needed
kubectl delete certificate rideflow-tls -n production
# cert-manager will automatically create a new one

# 4. Monitor renewal
kubectl get certificate rideflow-tls -n production -w
```

---

### Alert Priority Guidelines

| Priority | Response Time | Examples | Action |
|----------|---------------|----------|--------|
| P1 - Critical | 5 min | Complete outage, data loss, security breach | Drop everything, all hands |
| P2 - High | 15 min | Major feature broken, high error rate | Immediate attention |
| P3 - Medium | 1 hour | Degraded performance, single service issue | Address promptly |
| P4 - Low | Next business day | Minor issues, informational | Schedule fix |

### When to Escalate

**Escalate Immediately**:
- You cannot diagnose the issue within 15 minutes
- Multiple services are affected
- You need expertise outside your area
- Customer data may be compromised
- Issue is getting worse despite mitigation

**How to Escalate**:
```bash
# Via PagerDuty
1. From the incident, click "Escalate"
2. Select next escalation level
3. Add note explaining why you're escalating

# Via Slack
1. Post in #incident-<date>-<brief>
2. @mention the person/team you need
3. Briefly explain what help you need

# Via Phone
1. Call secondary on-call directly
2. For management escalation, use phone numbers in contacts
```

---

## Handoff Procedures

### Daily Handoff (Within Shift)

If handing off to someone else during your shift:

```markdown
## Handoff Notes Template

**Date/Time**: YYYY-MM-DD HH:MM
**From**: Your name
**To**: Covering engineer

### Active Incidents
- [ ] Incident #123: Database performance issue (being monitored)
  - Status: Mitigation applied, monitoring for 2 hours
  - Next steps: Check metrics at 14:00

### Recent Alerts (Last 24h)
- Alert 1: Resolved - false positive, filed ticket #456
- Alert 2: Resolved - pods restarted, root cause unknown

### Ongoing Work
- Maintenance window scheduled for tonight 02:00
- New deployment expected around 16:00

### Known Issues
- Service X is showing intermittent latency spikes (ticket #789)

### Notes
- Customer Y reported issues but cannot reproduce
- Contact secondary before escalating database issues (they're expert)
```

### Weekly Handoff (End of Rotation)

**Timing**: Monday 9:00 AM (or agreed handoff time)

**Format**: 15-minute video call + written notes

**Handoff Checklist**:
```markdown
## Weekly Handoff Checklist

### Before Handoff
- [ ] All active incidents resolved or documented
- [ ] PagerDuty schedule confirmed for next week
- [ ] Handoff notes prepared
- [ ] Improvement tickets filed for any issues

### During Handoff Call
- [ ] Walk through active/recent incidents
- [ ] Discuss any ongoing issues
- [ ] Review upcoming changes (deployments, maintenance)
- [ ] Transfer any open investigations
- [ ] Confirm contact information is current

### After Handoff
- [ ] Previous on-call becomes secondary for first 4 hours
- [ ] New on-call tests their alerting (send test page)
- [ ] Handoff notes posted to #oncall-handoff
```

**Weekly Summary Template**:
```markdown
## On-Call Weekly Summary

**Week**: [Start Date] - [End Date]
**Engineer**: [Name]

### Statistics
- Total alerts received: X
- P1/P2 incidents: X
- False positives: X
- Average response time: X minutes

### Notable Incidents
1. **[Date] [Time] - [Brief Description]**
   - Impact: [User impact description]
   - Duration: X minutes
   - Resolution: [Brief resolution]
   - Follow-up: [Ticket number or "none"]

### Improvements Made
- Added runbook for [issue type]
- Adjusted threshold for [alert name]
- Fixed [issue] to prevent recurrence

### Recommendations
- Consider adjusting [alert] threshold
- [Service] needs additional monitoring for [metric]
- Runbook for [scenario] should be created

### Upcoming Concerns
- [Change] scheduled for next week may cause alerts
- [Service] is approaching capacity limits
```

### Knowledge Transfer

**Oncall Wiki/Notes Location**: Confluence space "On-Call Knowledge Base"

**Update After Each Shift**:
1. New issues encountered
2. Solutions that worked
3. Things that should be automated
4. Runbook corrections

---

## Tools and Access Requirements

### Required Access

| Tool | Purpose | Access Request |
|------|---------|----------------|
| PagerDuty | Alert management | IT ticket + manager approval |
| Kubernetes (Production) | Service management | Security team approval |
| Azure Portal | Cloud resources | IT ticket + manager approval |
| Grafana | Monitoring dashboards | Auto-provisioned with team membership |
| Datadog/APM | Application traces | IT ticket |
| GitHub | Code access | Manager approval |
| Slack | Communication | Auto-provisioned |
| VPN | Remote access | Security team |
| Database (Read) | Query access | DBA approval |
| Azure CLI | Cloud management | Self-service with Azure access |

### Tool Setup Checklist

Before your first on-call shift:

```markdown
## Pre-On-Call Checklist

### PagerDuty
- [ ] Account created and active
- [ ] Contact information verified
- [ ] Notification preferences set
- [ ] Test alert received successfully
- [ ] Mobile app installed

### Communication
- [ ] Slack mobile app installed
- [ ] Added to channels: #oncall, #incidents, #platform-alerts
- [ ] Phone number shared with team
- [ ] Backup communication method identified (personal cell, etc.)

### Access
- [ ] VPN tested from home
- [ ] Kubernetes production access verified
- [ ] Azure CLI configured and logged in
- [ ] Grafana dashboards accessible
- [ ] GitHub access to main repositories

### Equipment
- [ ] Laptop fully charged
- [ ] Charger accessible
- [ ] Phone charger accessible
- [ ] Reliable internet connection at home
- [ ] Backup internet option (mobile hotspot)

### Knowledge
- [ ] Read all runbooks
- [ ] Completed shadow shift
- [ ] Know escalation procedures
- [ ] Emergency contacts saved
```

### Essential Bookmarks

```
# Monitoring
Grafana: https://grafana.rideflow.internal
Prometheus: https://prometheus.rideflow.internal
PagerDuty: https://rideflow.pagerduty.com

# Infrastructure
Azure Portal: https://portal.azure.com
ArgoCD: https://argocd.rideflow.internal
Kubernetes Dashboard: https://k8s-dashboard.rideflow.internal

# Documentation
Runbooks: https://wiki.rideflow.internal/runbooks
Architecture: https://wiki.rideflow.internal/architecture
On-Call Notes: https://wiki.rideflow.internal/oncall

# Status
Status Page Admin: https://admin.status.rideflow.com
Azure Status: https://status.azure.com
```

### Command Reference

```bash
# Check all production pods
kubectl get pods -n production

# View logs for a service
kubectl logs -n production deploy/<service-name> --tail=100 -f

# Restart a deployment
kubectl rollout restart deployment/<name> -n production

# Scale a deployment
kubectl scale deployment/<name> -n production --replicas=X

# Execute into a pod
kubectl exec -it -n production deploy/<name> -- /bin/sh

# Port forward for local access
kubectl port-forward -n production svc/<service> 8080:8080

# Check HPA status
kubectl get hpa -n production

# View recent events
kubectl get events -n production --sort-by=.lastTimestamp | head -20
```

---

## Escalation Guidelines

### Escalation Matrix

| Scenario | First Escalation | Second Escalation | Management |
|----------|------------------|-------------------|------------|
| Cannot diagnose | Secondary On-Call | Subject Matter Expert | Engineering Manager |
| Major incident | Secondary On-Call | Engineering Manager | VP Engineering |
| Security issue | Security On-Call | CISO | CTO |
| Data issue | Database On-Call | DBA Lead | VP Engineering |
| Customer complaint | Customer Success | Engineering Manager | VP Product |

### Contact Directory

```
┌─────────────────────────────────────────────────────────────┐
│                    ON-CALL CONTACTS                         │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  PRIMARY ON-CALL                                            │
│  └── Check PagerDuty schedule                               │
│                                                             │
│  SECONDARY ON-CALL                                          │
│  └── Check PagerDuty schedule                               │
│                                                             │
│  ENGINEERING MANAGER                                        │
│  └── [Name] - [Phone] - Slack: @name                       │
│                                                             │
│  VP ENGINEERING                                             │
│  └── [Name] - [Phone] - Slack: @name                       │
│                                                             │
│  SECURITY ON-CALL                                           │
│  └── PagerDuty: Security Escalation                        │
│                                                             │
│  DATABASE ON-CALL                                           │
│  └── PagerDuty: Database Escalation                        │
│                                                             │
│  CTO                                                        │
│  └── [Name] - [Phone] (critical only)                      │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

### Subject Matter Experts

| Area | Primary | Backup |
|------|---------|--------|
| API Gateway | [Name] | [Name] |
| Ride Service | [Name] | [Name] |
| Payment Service | [Name] | [Name] |
| Database | [Name] | [Name] |
| Kubernetes | [Name] | [Name] |
| Security | [Name] | [Name] |
| Mobile Apps | [Name] | [Name] |

---

## Self-Care and Support

### Managing On-Call Stress

**Before Your Shift**:
- Get good rest the night before
- Clear your schedule of intensive work
- Test your alerting setup
- Review recent incidents and changes

**During Your Shift**:
- Keep your phone charged and nearby
- Have a laptop accessible within 30 minutes
- Take breaks when not handling incidents
- Don't stay up late unnecessarily - sleep with alerts on

**After Incidents**:
- Take time to decompress after major incidents
- Document learnings while fresh
- Don't blame yourself for issues
- Reach out if feeling overwhelmed

### Support Resources

**If You Need Coverage**:
- Post in #oncall-scheduling
- Page secondary for immediate backup
- Contact your manager for extended coverage

**If You're Feeling Overwhelmed**:
- It's okay to escalate earlier
- Request backup at any time
- Talk to your manager
- Use company mental health resources

**After Difficult Incidents**:
- Optional debrief with manager
- Focus on systemic improvements, not blame
- Take time off if needed

### Compensation and Time Off

| Item | Policy |
|------|--------|
| On-Call Pay | [Per company policy] |
| Incident Response (after hours) | Time off in lieu |
| Extended Incident (>2 hours night) | Half day off next day |
| Weekend Major Incident | Full day off |

---

## Appendix: Quick Reference Card

```
┌─────────────────────────────────────────────────────────────┐
│                  ON-CALL QUICK REFERENCE                    │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  ALERT RECEIVED:                                            │
│  1. Acknowledge in PagerDuty (within 5 min)                │
│  2. Assess severity and impact                              │
│  3. Check runbook and dashboards                            │
│  4. Mitigate or escalate                                    │
│  5. Resolve and document                                    │
│                                                             │
│  RESPONSE TIMES:                                            │
│  P1: 5 min ack, 15 min response                            │
│  P2: 15 min ack, 30 min response                           │
│  P3: 1 hour                                                 │
│  P4: Next business day                                      │
│                                                             │
│  ESCALATION:                                                │
│  - Can't diagnose in 15 min → Escalate                     │
│  - Multiple services affected → Escalate                   │
│  - Getting worse → Escalate                                │
│  - Security issue → Security On-Call                       │
│                                                             │
│  KEY COMMANDS:                                              │
│  kubectl get pods -n production                            │
│  kubectl logs deploy/<svc> -n production --tail=100        │
│  kubectl rollout restart deploy/<svc> -n production        │
│                                                             │
│  CONTACTS:                                                  │
│  Secondary: PagerDuty schedule                              │
│  Manager: [Phone]                                           │
│  Security: PagerDuty Security policy                        │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

---

## Document Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2024-12-28 | Platform Team | Initial version |
