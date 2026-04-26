# On-Call Runbook

## Document Information

| Field | Value |
|-------|-------|
| Version | 2.0 |
| Last Updated | 2024-12-29 |
| Owner | Platform Engineering Team |
| Review Cycle | Quarterly |
| Classification | Internal |

---

## Table of Contents

1. [On-Call Rotation Setup](#on-call-rotation-setup)
2. [Alert Triage Procedures](#alert-triage-procedures)
3. [Common Issues and Fixes](#common-issues-and-fixes)
4. [Escalation Contacts](#escalation-contacts)
5. [On-Call Tools and Access](#on-call-tools-and-access)
6. [Handoff Procedures](#handoff-procedures)

---

## On-Call Rotation Setup

### Rotation Structure

```
+------------------------------------------------------------------+
|                     ON-CALL STRUCTURE                             |
+------------------------------------------------------------------+
|                                                                    |
|  PRIMARY ON-CALL (24/7)                                           |
|  +------------------------------------------------------------+  |
|  | Responsibility: First responder for all production alerts   |  |
|  | Rotation: Weekly (Monday 9 AM UTC to Monday 9 AM UTC)       |  |
|  | Response Time: 5 minutes for P1, 15 minutes for P2          |  |
|  +------------------------------------------------------------+  |
|                                                                    |
|  SECONDARY ON-CALL (24/7)                                         |
|  +------------------------------------------------------------+  |
|  | Responsibility: Backup if primary unavailable                |  |
|  | Rotation: Weekly (offset by 1 week from primary)             |  |
|  | Auto-escalation: 10 minutes after primary page               |  |
|  +------------------------------------------------------------+  |
|                                                                    |
|  SUBJECT MATTER EXPERTS (Business Hours + On-Call for Escalation) |
|  +------------------------------------------------------------+  |
|  | Database Team: Database-specific issues                      |  |
|  | Security Team: Security incidents                            |  |
|  | Platform Team: Infrastructure issues                         |  |
|  | Mobile Team: App-specific issues                             |  |
|  +------------------------------------------------------------+  |
|                                                                    |
+------------------------------------------------------------------+
```

### PagerDuty Configuration

**Schedule Setup**:
- Primary Schedule: `RideFlow Production - Primary`
- Secondary Schedule: `RideFlow Production - Secondary`
- Escalation Policy: `RideFlow Production Escalation`

**Escalation Timeline**:
```
0 min    -> Primary On-Call
10 min   -> Secondary On-Call (if not acknowledged)
20 min   -> Engineering Manager
30 min   -> VP Engineering (P1/P2 only)
60 min   -> CTO (P1 only)
```

### Setting Up Your On-Call Week

**Before Your Rotation Starts**:
```bash
# 1. Verify PagerDuty mobile app is installed and configured
# 2. Test push notifications
# 3. Verify phone number is correct in PagerDuty profile

# 4. Verify VPN access
./vpn-connect.sh --test

# 5. Verify kubectl access to all clusters
kubectl config get-contexts
kubectl --context rideflow-aks-prod get nodes
kubectl --context rideflow-aks-dr get nodes

# 6. Verify Azure CLI access
az account show
az aks list --output table

# 7. Review open incidents and recent changes
gh pr list --state merged --limit 10
kubectl rollout history deployment -n rideflow | tail -20
```

**Handoff Checklist**:
- [ ] Review any active incidents
- [ ] Check for pending deployments
- [ ] Note any known issues or degradations
- [ ] Review recent changes (last 24-48 hours)
- [ ] Confirm contact details are up to date
- [ ] Test paging (optional)

---

## Alert Triage Procedures

### Alert Classification

| Alert Source | Examples | Initial Response |
|--------------|----------|------------------|
| PagerDuty - Critical | Service down, error rate > 5% | Acknowledge within 5 min |
| PagerDuty - High | Elevated latency, partial degradation | Acknowledge within 15 min |
| Slack - #platform-alerts | Warning thresholds | Review within 1 hour |
| Grafana Alert | Resource utilization warnings | Review during business hours |

### Alert Triage Flowchart

```
                    +-------------------+
                    |  Alert Received   |
                    +-------------------+
                            |
                            v
                    +-------------------+
                    |   Acknowledge     |
                    |   in PagerDuty    |
                    +-------------------+
                            |
                            v
                    +-------------------+
                    | Is this a real    |
                    | issue or false    |
                    | positive?         |
                    +-------------------+
                      /            \
                     /              \
                    v                v
          +-------------+    +---------------+
          | Real Issue  |    | False Positive|
          +-------------+    +---------------+
                |                    |
                v                    v
        +---------------+    +---------------+
        | Assess Impact |    | Document and  |
        | and Severity  |    | Create ticket |
        +---------------+    | to fix alert  |
                |            +---------------+
                v
        +---------------+
        | Is this P1/P2?|
        +---------------+
          /          \
         /            \
        v              v
  +-----------+   +------------+
  | Yes: Page |   | No: Log    |
  | team and  |   | incident   |
  | create    |   | and work   |
  | war room  |   | to resolve |
  +-----------+   +------------+
```

### Initial Triage Commands

```bash
# Quick health check
kubectl get pods -n rideflow --field-selector=status.phase!=Running

# Recent events
kubectl get events -n rideflow --sort-by=.lastTimestamp | head -20

# Service health
for svc in api-gateway auth-service ride-service payment-service; do
  echo "=== $svc ==="
  kubectl exec -n rideflow deploy/$svc -- curl -sf localhost:8080/health 2>/dev/null || echo "UNHEALTHY"
done

# Error rate (last 5 min)
kubectl logs -n rideflow -l tier=critical --since=5m 2>/dev/null | grep -c -i error

# Resource usage
kubectl top pods -n rideflow --sort-by=cpu | head -10

# Recent deployments
kubectl rollout history deployment -n rideflow | tail -10
```

### Alert-Specific Runbooks

#### High Error Rate Alert

**Alert**: `error_rate_high` - Error rate > 1%

**Triage Steps**:
```bash
# 1. Identify which service has errors
kubectl logs -n rideflow -l tier=critical --since=10m | grep -i error | sort | uniq -c | sort -rn | head -10

# 2. Check specific service
SERVICE="api-gateway"  # Replace with affected service
kubectl logs -n rideflow deploy/$SERVICE --tail=200 | grep -i error

# 3. Check if recent deployment
kubectl rollout history deployment/$SERVICE -n rideflow

# 4. Check dependencies
kubectl exec -n rideflow deploy/$SERVICE -- curl -s localhost:8080/health/dependencies

# 5. Common fixes:
# - Rollback recent deployment
kubectl rollout undo deployment/$SERVICE -n rideflow

# - Restart pods
kubectl rollout restart deployment/$SERVICE -n rideflow

# - Scale up if overwhelmed
kubectl scale deployment/$SERVICE -n rideflow --replicas=10
```

#### High Latency Alert

**Alert**: `latency_p95_high` - P95 latency > 500ms

**Triage Steps**:
```bash
# 1. Check which endpoint is slow
kubectl logs -n rideflow deploy/api-gateway --tail=500 | grep -E "duration|latency|slow"

# 2. Check database latency
kubectl exec -n rideflow deploy/api-gateway -- curl -s localhost:8080/metrics | grep db_query_duration

# 3. Check Redis latency
kubectl exec -n rideflow deploy/api-gateway -- curl -s localhost:8080/metrics | grep redis_command_duration

# 4. Check CPU/Memory
kubectl top pods -n rideflow -l app=api-gateway

# 5. Check for slow queries in database
kubectl exec -n rideflow deploy/postgres-proxy -- psql -c "
  SELECT pid, now() - query_start AS duration, query
  FROM pg_stat_activity
  WHERE state = 'active' AND now() - query_start > interval '5 seconds'
  ORDER BY duration DESC LIMIT 5;
"

# 6. Common fixes:
# - Scale up if resource constrained
kubectl scale deployment/api-gateway -n rideflow --replicas=15

# - Kill long-running queries
kubectl exec -n rideflow deploy/postgres-proxy -- psql -c "SELECT pg_terminate_backend(<pid>);"
```

#### Pod CrashLooping Alert

**Alert**: `pod_crashlooping` - Pod restarted > 3 times in 5 min

**Triage Steps**:
```bash
# 1. Identify crashing pods
kubectl get pods -n rideflow | grep -E "CrashLoopBackOff|Error"

# 2. Get pod details
POD_NAME="<pod-name>"
kubectl describe pod $POD_NAME -n rideflow | tail -30

# 3. Check previous logs
kubectl logs $POD_NAME -n rideflow --previous

# 4. Check current logs
kubectl logs $POD_NAME -n rideflow

# 5. Common causes and fixes:

# OOMKilled - increase memory
kubectl patch deployment <deploy-name> -n rideflow --type=json -p='[
  {"op": "replace", "path": "/spec/template/spec/containers/0/resources/limits/memory", "value": "2Gi"}
]'

# Bad config - check configmap/secrets
kubectl get configmap -n rideflow
kubectl get secret -n rideflow

# Bad deployment - rollback
kubectl rollout undo deployment/<deploy-name> -n rideflow
```

#### Database Connection Alert

**Alert**: `db_connections_high` - Connection pool > 80%

**Triage Steps**:
```bash
# 1. Check current connections
az postgres flexible-server show \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod \
  --query "{connections:currentConnections, max:maxConnections}"

# 2. Check connections by application
kubectl exec -n rideflow deploy/postgres-proxy -- psql -c "
  SELECT application_name, count(*)
  FROM pg_stat_activity
  WHERE backend_type = 'client backend'
  GROUP BY application_name
  ORDER BY count DESC;
"

# 3. Kill idle connections
kubectl exec -n rideflow deploy/postgres-proxy -- psql -c "
  SELECT pg_terminate_backend(pid)
  FROM pg_stat_activity
  WHERE state = 'idle'
  AND now() - state_change > interval '10 minutes';
"

# 4. Scale PgBouncer
kubectl scale deployment pgbouncer -n rideflow --replicas=5

# 5. If persistent, consider scaling database tier
```

---

## Common Issues and Fixes

### Quick Reference Table

| Issue | Symptoms | Quick Fix | Full Runbook |
|-------|----------|-----------|--------------|
| High Error Rate | 5xx errors > 1% | Rollback or restart | See above |
| High Latency | P95 > 500ms | Scale up, check DB | See above |
| Pod CrashLoop | Restart count high | Check logs, rollback | See above |
| DB Connections | Pool exhausted | Kill idle, scale pool | See above |
| Memory Pressure | OOMKilled | Increase limits, restart | Below |
| Disk Full | Storage alerts | Clean logs, expand disk | Below |
| Certificate Expiry | TLS errors | Renew certificate | Below |
| External API Down | Dependency failures | Enable circuit breaker | Below |

### Memory Pressure / OOMKilled

```bash
# Identify affected pods
kubectl get pods -n rideflow -o json | \
  jq -r '.items[] | select(.status.containerStatuses[]?.lastState.terminated.reason=="OOMKilled") | .metadata.name'

# Check memory usage
kubectl top pods -n rideflow --sort-by=memory

# Increase memory limits
kubectl patch deployment <name> -n rideflow --type=json -p='[
  {"op": "replace", "path": "/spec/template/spec/containers/0/resources/requests/memory", "value": "1Gi"},
  {"op": "replace", "path": "/spec/template/spec/containers/0/resources/limits/memory", "value": "2Gi"}
]'

# Restart to apply
kubectl rollout restart deployment/<name> -n rideflow
```

### Disk Full / Storage Issues

```bash
# Check PVC usage
kubectl exec -n rideflow deploy/<name> -- df -h

# Clean old logs (if log volume)
kubectl exec -n rideflow deploy/<name> -- find /var/log -type f -mtime +7 -delete

# Expand PVC (if supported)
kubectl patch pvc <pvc-name> -n rideflow --type=json -p='[
  {"op": "replace", "path": "/spec/resources/requests/storage", "value": "100Gi"}
]'
```

### Certificate Expiry

```bash
# Check certificate expiry
kubectl get secret -n rideflow -o json | jq -r '
  .items[] |
  select(.type=="kubernetes.io/tls") |
  .metadata.name + ": " + (.data."tls.crt" | @base64d | split("-----")[2] | @base64d | .notAfter)
'

# Force cert-manager renewal
kubectl delete secret <tls-secret-name> -n rideflow
kubectl annotate certificate <cert-name> -n rideflow cert-manager.io/issuer-name-
kubectl annotate certificate <cert-name> -n rideflow cert-manager.io/issuer-name=letsencrypt-prod

# Or manually update Azure Front Door certificate
az afd secret update \
  --resource-group rideflow-global-rg \
  --profile-name rideflow-frontdoor \
  --secret-name api-certificate \
  --secret-source <key-vault-url>
```

### External API Down (Payment Gateway, Maps, etc.)

```bash
# Check external dependency health
kubectl exec -n rideflow deploy/payment-service -- \
  curl -s localhost:8080/health/dependencies | jq .

# Enable circuit breaker via feature flag
kubectl exec -n rideflow deploy/api-gateway -- \
  curl -X POST localhost:8080/admin/feature-flags \
  -d '{"flag": "payment_circuit_breaker", "enabled": true}'

# Or update config
kubectl edit configmap payment-config -n rideflow
# Set: circuit_breaker.enabled=true, fallback.enabled=true

kubectl rollout restart deployment/payment-service -n rideflow
```

### Kubernetes Node Issues

```bash
# Check node status
kubectl get nodes
kubectl describe node <node-name>

# Drain problematic node
kubectl drain <node-name> --ignore-daemonsets --delete-emptydir-data

# Cordon to prevent new pods
kubectl cordon <node-name>

# Request new node (AKS)
az aks scale \
  --resource-group rideflow-prod-rg \
  --name rideflow-prod-aks \
  --node-count $(($(kubectl get nodes | wc -l) + 1)) \
  --nodepool-name default
```

---

## Escalation Contacts

### Escalation Directory

```
+------------------------------------------------------------------+
|                    ESCALATION CONTACTS                            |
+------------------------------------------------------------------+
|                                                                    |
| LEVEL 1: On-Call Engineers                                        |
| +----------------------------------------------------------------+|
| | Primary On-Call   | oncall@rideflow.io                         ||
| |                   | +1-888-743-3356 | PagerDuty Production     ||
| | Secondary On-Call | PagerDuty "RideFlow Production Backup"     ||
| +----------------------------------------------------------------+|
|                                                                    |
| LEVEL 2: Team Leads / SMEs                                        |
| +----------------------------------------------------------------+|
| | Platform Team          | platform@rideflow.io | #platform-alerts||
| | Database Team          | dba@rideflow.io      | #platform-alerts||
| | Security Team          | security@rideflow.io | #security-alerts||
| | DevOps Team            | devops@rideflow.io   | #platform-alerts||
| +----------------------------------------------------------------+|
|                                                                    |
| LEVEL 3: Engineering Management                                   |
| +----------------------------------------------------------------+|
| | Engineering Leads      | engineering-leads@rideflow.io          ||
| |                        | Slack: #oncall                         ||
| +----------------------------------------------------------------+|
|                                                                    |
| LEVEL 4: Executive Leadership                                     |
| +----------------------------------------------------------------+|
| | VP Engineering         | vp-engineering@rideflow.io             ||
| |                        | Via PagerDuty escalation               ||
| +----------------------------------------------------------------+|
|                                                                    |
| SUPPORT FUNCTIONS                                                  |
| +----------------------------------------------------------------+|
| | Customer Support       | support@rideflow.io | Slack: #oncall   ||
| | NOC                    | noc@rideflow.io | +1-888-743-3357      ||
| | Legal (for breaches)   | legal@rideflow.io                      ||
| +----------------------------------------------------------------+|
|                                                                    |
+------------------------------------------------------------------+
```

### When to Escalate

**Escalate to Secondary On-Call**:
- You need a second pair of eyes
- Issue requires multiple people to investigate
- You're overwhelmed with multiple issues

**Escalate to Team Lead/SME**:
- Issue is outside your expertise
- Database-specific issues -> DBA
- Security concerns -> Security team
- Infrastructure issues -> Platform team

**Escalate to Engineering Manager**:
- P1/P2 not resolved within 30 minutes
- Customer communication needed
- Cross-team coordination required

**Escalate to VP/CTO**:
- P1 lasting > 1 hour
- Data breach or security incident
- Major customer impact
- Media attention expected

### How to Escalate

**Via PagerDuty**:
```bash
# Escalate to next level
pd incident escalate --incident-id <INC_ID> --escalation-level 2

# Add responders
pd incident responders add --incident-id <INC_ID> --user @username
```

**Via Slack**:
```
@<person> - Escalating incident INC-XXXX
Summary: [Brief description]
Impact: [User impact]
Duration: [How long]
Actions Taken: [What you've tried]
Help Needed: [Specific request]
```

---

## On-Call Tools and Access

### Required Access

| System | Purpose | How to Get Access |
|--------|---------|-------------------|
| PagerDuty | Alert management | IT ticket, manager approval |
| Slack | Team communication | Automatic with onboarding |
| Azure Portal | Cloud resources | IT ticket, team lead approval |
| kubectl | Kubernetes access | Platform team, Azure RBAC |
| Grafana | Monitoring dashboards | Automatic with Azure AD |
| Azure Log Analytics | Log analysis | Automatic with Azure AD |
| GitHub | Code and deployments | Automatic with onboarding |
| VPN | Remote access | IT ticket |

### Access Verification

```bash
# Verify kubectl access
kubectl auth can-i get pods -n rideflow
kubectl auth can-i create deployments -n rideflow
kubectl auth can-i delete pods -n rideflow

# Verify Azure access
az account show
az aks list --output table

# Verify Grafana access
curl -I https://grafana.rideflow.internal/api/health

# Test VPN connection
./vpn-connect.sh --test
```

### Useful Bookmarks

| Tool | URL |
|------|-----|
| PagerDuty | https://rideflow.pagerduty.com |
| Grafana Dashboards | https://grafana.rideflow.internal |
| Azure Portal | https://portal.azure.com |
| Status Page (Internal) | https://status-internal.rideflow.io |
| Status Page (Public) | https://status.rideflow.io |
| Runbooks | https://github.com/rideflow/platform/docs/operations |
| Slack #platform-alerts | https://rideflow.slack.com/channels/platform-alerts |
| Slack #incident-response | https://rideflow.slack.com/channels/incident-response |

### Mobile Apps to Install

- [ ] PagerDuty - Alert management
- [ ] Slack - Team communication
- [ ] Azure Mobile - Basic Azure monitoring
- [ ] Authenticator app - MFA

---

## Handoff Procedures

### End of Shift Handoff

**Handoff Meeting (15 minutes)**:
1. Review any active incidents
2. Discuss ongoing investigations
3. Note any scheduled changes
4. Share context on recent issues
5. Confirm next on-call has access

**Handoff Template (Slack)**:
```
**On-Call Handoff: [Your Name] -> [Next Person]**
Date: [Date]

**Active Incidents**:
- [INC-XXX] [Brief description] - Status: [Investigating/Monitoring]

**Ongoing Investigations**:
- [Issue] - [Status and next steps]

**Recent Notable Events**:
- [Deployment/change/incident summary]

**Scheduled Changes**:
- [Date/Time] - [Description]

**Things to Watch**:
- [Any degradations or concerning trends]

**Notes**:
- [Any other context]

cc: @next-oncall @secondary-oncall
```

### Weekly On-Call Summary

At the end of your on-call week, post a summary:

```
**Weekly On-Call Summary**
Week: [Start Date] - [End Date]
Primary: [Your Name]
Secondary: (From PagerDuty Backup Schedule)

**Incidents**:
| ID | Severity | Description | Duration | Resolution |
|----|----------|-------------|----------|------------|
| INC-XXX | P2 | [Description] | 45 min | [Fix] |

**Pages**: [Total count]
- P1: [count]
- P2: [count]
- P3/P4: [count]
- False Positives: [count]

**Key Observations**:
- [Trends or patterns noticed]
- [Areas needing improvement]
- [Positive observations]

**Action Items**:
- [ ] [Item] - [Owner]
- [ ] [Item] - [Owner]

**Recommendations**:
- [Any process or system improvements suggested]
```

---

## On-Call Best Practices

### Do's

- Keep your laptop charged and nearby
- Test your setup before your shift starts
- Acknowledge alerts promptly (even if investigating)
- Document everything during incidents
- Ask for help early rather than late
- Communicate proactively with stakeholders
- Take breaks during extended incidents (swap with secondary)
- Write blameless post-mortems

### Don'ts

- Don't ignore "low priority" alerts during business hours
- Don't make changes without documentation
- Don't forget to update the status page
- Don't be afraid to escalate
- Don't work alone on P1/P2 incidents
- Don't skip handoffs
- Don't push changes Friday night (unless critical)

### Self-Care During On-Call

- Set up quiet hours for non-urgent alerts (11 PM - 7 AM)
- Use the secondary on-call if you need a break
- Take time off after intense incident periods
- Report excessive on-call burden to your manager

---

## Quick Reference Card

```
+------------------------------------------------------------------+
|                  ON-CALL QUICK REFERENCE                          |
+------------------------------------------------------------------+
|                                                                    |
| ALERT RESPONSE TIMES:                                              |
| P1: 5 min | P2: 15 min | P3: 1 hour | P4: 4 hours                 |
|                                                                    |
| QUICK COMMANDS:                                                    |
| Health check:   kubectl get pods -n rideflow | grep -v Running    |
| Recent events:  kubectl get events -n rideflow --sort-by=.lastTimestamp |
| Logs:           kubectl logs -n rideflow deploy/<svc> --tail=100  |
| Rollback:       kubectl rollout undo deployment/<svc> -n rideflow |
| Scale:          kubectl scale deployment/<svc> -n rideflow --replicas=10 |
|                                                                    |
| ESCALATION:                                                        |
| 10 min  -> Secondary On-Call (auto)                               |
| 20 min  -> Engineering Manager                                    |
| 30 min  -> VP Engineering (P1/P2)                                 |
| 60 min  -> CTO (P1)                                               |
|                                                                    |
| KEY CONTACTS:                                                      |
| Platform Team: platform@rideflow.io | #platform-alerts             |
| Database Team: dba@rideflow.io | #platform-alerts                  |
| Security Team: security@rideflow.io | #security-alerts             |
| Engineering Leads: engineering-leads@rideflow.io | #oncall         |
| NOC: noc@rideflow.io | +1-888-743-3357                             |
|                                                                    |
+------------------------------------------------------------------+
```

---

## Document Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2024-12-28 | Platform Team | Initial version |
| 2.0 | 2024-12-29 | Platform Team | Comprehensive update with procedures |
