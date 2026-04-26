# Incident Response Runbook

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
2. [Severity Levels](#severity-levels)
3. [Incident Response Process](#incident-response-process)
4. [Escalation Procedures](#escalation-procedures)
5. [Communication Templates](#communication-templates)
6. [Post-Incident Review](#post-incident-review)
7. [Common Incidents and Resolutions](#common-incidents-and-resolutions)

---

## Overview

This runbook provides standardized procedures for responding to incidents affecting the RideFlow platform. All team members should be familiar with these procedures and follow them during any incident.

### Key Principles

1. **Customer Impact First**: Always prioritize restoring service to customers
2. **Communicate Early and Often**: Keep stakeholders informed throughout the incident
3. **Document Everything**: Maintain detailed logs for post-incident analysis
4. **No Blame Culture**: Focus on fixing issues, not assigning blame
5. **Escalate When Needed**: Don't hesitate to bring in additional help

---

## Severity Levels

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

**Required Actions**:
1. Immediately page on-call engineer
2. Create incident Slack channel: `#incident-YYYY-MM-DD-brief-description`
3. Notify executive stakeholders within 15 minutes
4. Post public status page update within 20 minutes
5. All hands on deck until resolution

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

**Required Actions**:
1. Page on-call engineer
2. Create incident Slack channel
3. Notify product and customer support teams
4. Update internal status dashboard
5. Consider public communication if impact > 30 minutes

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
- Push notifications delayed
- Analytics dashboard showing stale data
- Non-critical API endpoint errors
- Slow performance (2x normal response times)
- Individual driver/rider app features broken

**Required Actions**:
1. Notify on-call engineer via Slack
2. Log incident in tracking system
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
1. Log in issue tracking system
2. Prioritize in next sprint planning
3. No immediate action required

---

## Incident Response Process

### Phase 1: Detection and Triage (0-10 minutes)

```
┌─────────────────────────────────────────────────────────────┐
│                    INCIDENT DETECTED                         │
│                                                              │
│  Sources: Monitoring Alert │ Customer Report │ Internal     │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                   1. ACKNOWLEDGE ALERT                       │
│                                                              │
│  - Respond to PagerDuty/alert within SLA                    │
│  - Initial assessment of impact                              │
│  - Assign severity level (P1-P4)                            │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                 2. CREATE INCIDENT CHANNEL                   │
│                                                              │
│  Slack: #incident-YYYY-MM-DD-brief-description              │
│  Bridge: [Video conference link]                             │
│  Tracking: Create JIRA incident ticket                       │
└─────────────────────────────────────────────────────────────┘
```

**Triage Checklist**:
- [ ] Alert acknowledged in PagerDuty
- [ ] Severity level assigned
- [ ] Incident Slack channel created
- [ ] Initial impact assessment completed
- [ ] Incident Commander role assigned

---

### Phase 2: Investigation (10-30 minutes)

**Immediate Actions**:

1. **Gather Context**
   ```bash
   # Check service health
   kubectl get pods -n production --all-namespaces | grep -v Running

   # Review recent deployments
   kubectl rollout history deployment -n production

   # Check application logs
   kubectl logs -n production -l app=<service-name> --tail=100

   # View metrics dashboard
   # Open: https://grafana.rideflow.internal/d/production-overview
   ```

2. **Identify Affected Components**
   - Which services are impacted?
   - What is the user-facing impact?
   - When did the issue start?
   - Were there any recent changes?

3. **Determine Root Cause Hypothesis**
   - Recent deployment?
   - Infrastructure change?
   - External dependency failure?
   - Traffic spike?
   - Database issue?

**Investigation Commands**:

```bash
# Check recent deployments
kubectl get events -n production --sort-by=.lastTimestamp | head -20

# Database connection status
kubectl exec -n production deploy/api-gateway -- \
  curl -s http://localhost:8080/health/dependencies

# Check error rates
# Prometheus query: sum(rate(http_requests_total{status=~"5.."}[5m]))

# Review Redis cluster status
kubectl exec -n production deploy/redis-cluster-0 -- redis-cli cluster info
```

---

### Phase 3: Mitigation (30-60 minutes)

**Quick Mitigation Options**:

| Issue Type | Mitigation Action |
|------------|-------------------|
| Bad deployment | Rollback to previous version |
| Traffic spike | Scale up services, enable rate limiting |
| Database overload | Enable read replicas, add connection pooling |
| Memory leak | Restart affected pods |
| External API failure | Enable circuit breaker, use cached data |

**Rollback Procedure**:
```bash
# Identify previous deployment
kubectl rollout history deployment/<service-name> -n production

# Rollback to previous version
kubectl rollout undo deployment/<service-name> -n production

# Verify rollback
kubectl rollout status deployment/<service-name> -n production
```

**Feature Flag Disable**:
```bash
# Disable feature flag via CLI
curl -X PUT https://flags.rideflow.internal/api/v1/flags/<flag-name> \
  -H "Authorization: Bearer $API_TOKEN" \
  -d '{"enabled": false}'
```

---

### Phase 4: Resolution

**Resolution Checklist**:
- [ ] Service restored to normal operation
- [ ] All error rates returned to baseline
- [ ] User impact verified resolved
- [ ] Monitoring confirms stability
- [ ] Root cause identified and documented
- [ ] Temporary mitigations documented

**Verification Steps**:
```bash
# Verify service health
for svc in api-gateway ride-service payment-service auth-service; do
  echo "Checking $svc..."
  kubectl exec -n production deploy/$svc -- curl -s localhost:8080/health
done

# Check error rates are normal
# Prometheus: rate(http_requests_total{status=~"5.."}[5m]) < 0.01

# Verify user flows
# Run synthetic monitoring checks manually
```

---

### Phase 5: Communication and Closure

**Status Page Updates**:
1. Investigating -> Update when investigation starts
2. Identified -> Update when root cause found
3. Monitoring -> Update when fix deployed
4. Resolved -> Final update with summary

**Internal Communication**:
1. Close incident Slack channel (archive after 7 days)
2. Send summary to engineering team
3. Schedule post-incident review
4. Update on-call notes

---

## Escalation Procedures

### Escalation Matrix

| Time in Incident | P1 Escalation | P2 Escalation |
|------------------|---------------|---------------|
| 0-15 minutes | On-call Engineer | On-call Engineer |
| 15-30 minutes | Engineering Manager + Subject Matter Expert | Team Lead |
| 30-60 minutes | VP Engineering | Engineering Manager |
| 1-2 hours | CTO | VP Engineering |
| 2+ hours | CEO Notification | CTO |

### Contact Information

```
┌─────────────────────────────────────────────────────────────┐
│                    ESCALATION CONTACTS                       │
│                                                              │
│  Primary On-Call        : [PagerDuty Schedule]              │
│  Secondary On-Call      : [PagerDuty Schedule]              │
│  Engineering Manager    : [Contact via Slack/Phone]         │
│  VP Engineering         : [Contact via Slack/Phone]         │
│  CTO                    : [Contact via Phone/SMS]           │
│  Customer Support Lead  : [Contact via Slack]               │
│  Communications Lead    : [Contact via Slack]               │
└─────────────────────────────────────────────────────────────┘
```

### When to Escalate

**Escalate Immediately When**:
- Impact is broader than initially assessed
- No progress on mitigation after 15 minutes
- Additional expertise is needed
- External communication is required
- Legal/compliance implications exist

**How to Escalate**:
1. Page via PagerDuty escalation policy
2. Add escalation target to incident Slack channel
3. Provide brief summary of situation
4. Clearly state what help is needed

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

## Post-Incident Review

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
| HH:MM | [Event description] |
| HH:MM | [Event description] |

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

## What Could Be Improved

- [Area for improvement 1]
- [Area for improvement 2]

## Action Items

| ID | Action | Owner | Priority | Due Date | Status |
|----|--------|-------|----------|----------|--------|
| 1 | [Action] | @name | P[1-3] | YYYY-MM-DD | Open |
| 2 | [Action] | @name | P[1-3] | YYYY-MM-DD | Open |

## Lessons Learned

[Summary of key takeaways and organizational learnings]
```

### PIR Meeting Agenda

1. **Introduction** (5 min) - Set blameless tone
2. **Impact Summary** (5 min) - Review user and business impact
3. **Timeline Review** (15 min) - Walk through events
4. **Root Cause Discussion** (15 min) - Analyze contributing factors
5. **What Went Well** (10 min) - Identify effective responses
6. **Improvement Areas** (10 min) - Discuss gaps and failures
7. **Action Items** (10 min) - Assign and prioritize follow-ups
8. **Wrap-up** (5 min) - Confirm next steps

---

## Common Incidents and Resolutions

### 1. API Gateway 5xx Errors Spike

**Symptoms**:
- Increased 500/502/503 errors in API Gateway
- User-facing errors on web/mobile apps
- Alerts from synthetic monitoring

**Investigation**:
```bash
# Check API Gateway pods
kubectl get pods -n production -l app=api-gateway

# View recent logs
kubectl logs -n production -l app=api-gateway --tail=500 | grep -i error

# Check upstream services
kubectl get endpoints -n production
```

**Common Causes and Resolutions**:

| Cause | Resolution |
|-------|------------|
| Upstream service unhealthy | Restart unhealthy pods or rollback deployment |
| Memory exhaustion | Increase memory limits or scale horizontally |
| Connection pool exhaustion | Increase pool size or reduce timeout |
| Rate limit exceeded | Adjust rate limits or scale services |

---

### 2. Database Connection Failures

**Symptoms**:
- Services reporting database connection errors
- Increased latency across multiple services
- "Connection refused" or "Too many connections" errors

**Investigation**:
```bash
# Check database metrics
az postgres flexible-server show \
  --resource-group rideflow-prod \
  --name rideflow-db-prod \
  --query "[connectionCount, cpuPercent, memoryPercent]"

# View connection count
kubectl exec -n production deploy/api-gateway -- \
  curl -s localhost:8080/metrics | grep db_connections

# Check for long-running queries
kubectl exec -n production deploy/postgres-proxy -- \
  psql -c "SELECT pid, now() - pg_stat_activity.query_start AS duration, query
           FROM pg_stat_activity
           WHERE state != 'idle'
           ORDER BY duration DESC LIMIT 10;"
```

**Common Causes and Resolutions**:

| Cause | Resolution |
|-------|------------|
| Connection limit reached | Kill idle connections, increase max_connections |
| Long-running queries | Terminate queries, add missing indexes |
| Database CPU saturation | Scale up database tier |
| Network issues | Check VNet connectivity, restart connection proxy |

---

### 3. Ride Matching Delays

**Symptoms**:
- Increased time to match riders with drivers
- Customer complaints about wait times
- Queue depth increasing in matching service

**Investigation**:
```bash
# Check matching service metrics
kubectl exec -n production deploy/matching-service -- \
  curl -s localhost:8080/metrics | grep -E "(queue_depth|match_latency)"

# Review matching service logs
kubectl logs -n production -l app=matching-service --tail=200

# Check Redis cluster status
kubectl exec -n production deploy/redis-cluster-0 -- \
  redis-cli -c info replication
```

**Common Causes and Resolutions**:

| Cause | Resolution |
|-------|------------|
| High demand (surge) | Scale matching service, enable surge pricing |
| Geospatial query slow | Rebuild geo indexes, increase Redis memory |
| Algorithm inefficiency | Roll back to previous algorithm version |
| Redis connectivity | Restart Redis cluster, check network policies |

---

### 4. Payment Processing Failures

**Symptoms**:
- Payment transactions failing
- Increased error rates from payment processor
- Users unable to complete rides

**Investigation**:
```bash
# Check payment service health
kubectl logs -n production -l app=payment-service --tail=200

# Check payment processor status
curl -s https://status.stripe.com/api/v2/status.json | jq '.status'

# Review error breakdown
kubectl exec -n production deploy/payment-service -- \
  curl -s localhost:8080/metrics | grep payment_errors
```

**Common Causes and Resolutions**:

| Cause | Resolution |
|-------|------------|
| Payment processor outage | Enable fallback processor |
| Invalid API credentials | Rotate credentials, check secret management |
| Rate limiting | Implement request queuing |
| Card network issues | Retry with exponential backoff |

---

### 5. High Memory Usage / OOMKilled Pods

**Symptoms**:
- Pods being OOMKilled
- Service restarts
- Memory alerts firing

**Investigation**:
```bash
# Find OOMKilled pods
kubectl get pods -n production -o json | \
  jq '.items[] | select(.status.containerStatuses[]?.lastState.terminated.reason == "OOMKilled")'

# Check memory usage
kubectl top pods -n production --sort-by=memory

# View memory metrics over time
# Grafana: container_memory_usage_bytes{namespace="production"}
```

**Common Causes and Resolutions**:

| Cause | Resolution |
|-------|------------|
| Memory leak | Restart pods, investigate code for leaks |
| Insufficient limits | Increase memory limits in deployment |
| Cache growth | Implement cache eviction, reduce TTL |
| Traffic spike | Scale horizontally |

---

### 6. SSL/TLS Certificate Expiration

**Symptoms**:
- SSL handshake failures
- Browser security warnings
- API calls failing with certificate errors

**Investigation**:
```bash
# Check certificate expiration
echo | openssl s_client -servername api.rideflow.com -connect api.rideflow.com:443 2>/dev/null | \
  openssl x509 -noout -dates

# Check cert-manager certificates
kubectl get certificates -A
kubectl describe certificate -n production rideflow-tls
```

**Resolution**:
```bash
# Force certificate renewal
kubectl delete certificate -n production rideflow-tls
# cert-manager will automatically request a new certificate

# Verify new certificate
kubectl get certificate -n production rideflow-tls -w
```

---

### 7. Kubernetes Node Issues

**Symptoms**:
- Node NotReady status
- Pod evictions
- Scheduling failures

**Investigation**:
```bash
# Check node status
kubectl get nodes
kubectl describe node <node-name>

# View node conditions
kubectl get nodes -o json | jq '.items[] | {name: .metadata.name, conditions: .status.conditions}'

# Check node resource pressure
kubectl top nodes
```

**Common Causes and Resolutions**:

| Cause | Resolution |
|-------|------------|
| Disk pressure | Clean up logs, increase disk size |
| Memory pressure | Evict non-critical pods, add node |
| Network unavailable | Check CNI plugin, node network config |
| Kubelet crash | Restart kubelet, check system logs |

---

## Appendix: Quick Reference Commands

### Service Health Checks
```bash
# All services health status
for ns in production; do
  kubectl get pods -n $ns -o wide
done

# Specific service logs
kubectl logs -n production deploy/<service> --tail=100 -f

# Service metrics
kubectl port-forward -n production svc/prometheus 9090:9090
```

### Database Commands
```bash
# Connect to database (via proxy)
kubectl exec -it -n production deploy/postgres-proxy -- psql

# Check replication status
kubectl exec -n production deploy/postgres-proxy -- \
  psql -c "SELECT * FROM pg_stat_replication;"
```

### Cache Commands
```bash
# Redis CLI access
kubectl exec -it -n production deploy/redis-cluster-0 -- redis-cli

# Check Redis memory
kubectl exec -n production deploy/redis-cluster-0 -- redis-cli info memory
```

### Network Debugging
```bash
# DNS resolution test
kubectl run -it --rm debug --image=busybox --restart=Never -- nslookup api-gateway.production.svc.cluster.local

# Network connectivity test
kubectl run -it --rm debug --image=curlimages/curl --restart=Never -- curl -v http://api-gateway.production.svc.cluster.local:8080/health
```

---

## Document Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2024-12-28 | Platform Team | Initial version |
