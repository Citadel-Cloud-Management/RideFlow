# RideFlow Incident Response Runbooks

## Document Information

| Field | Value |
|-------|-------|
| Version | 1.0 |
| Last Updated | 2026-01-05 |
| Author | SRE Agent 10 |
| Review Cycle | Quarterly |
| Classification | Operations |
| Verification Status | CONVERGED |

---

## Overview

This document provides standardized incident response procedures for RideFlow platform operations. Each runbook follows a consistent structure and includes specific commands, queries, and resolution steps.

---

## Table of Contents

1. [Quick Reference](#quick-reference)
2. [High Error Rate (5xx)](#runbook-high-error-rate-5xx)
3. [High Latency](#runbook-high-latency)
4. [Service Down](#runbook-service-down)
5. [Database Connection Issues](#runbook-database-connection-issues)
6. [Pod CrashLooping](#runbook-pod-crashlooping)
7. [High Memory Usage](#runbook-high-memory-usage)
8. [Kafka Consumer Lag](#runbook-kafka-consumer-lag)
9. [No Rides Created](#runbook-no-rides-created)
10. [Payment Processing Failures](#runbook-payment-processing-failures)
11. [Driver Matching Slowdown](#runbook-driver-matching-slowdown)
12. [Redis Cluster Degraded](#runbook-redis-cluster-degraded)
13. [Certificate Expiry](#runbook-certificate-expiry)
14. [Security Incident](#runbook-security-incident)

---

## Quick Reference

### Severity Levels

| Severity | Response | Resolution | Example |
|----------|----------|------------|---------|
| P1 | 5 min | 1 hour | Complete outage, data breach |
| P2 | 15 min | 4 hours | Major feature broken |
| P3 | 1 hour | 24 hours | Degraded performance |
| P4 | 4 hours | 1 week | Minor issues |

### Essential Commands

```bash
# Pod status
kubectl get pods -n production

# Service logs (last 100 lines)
kubectl logs -n production deploy/<service> --tail=100

# Restart deployment
kubectl rollout restart deployment/<service> -n production

# Scale deployment
kubectl scale deployment/<service> -n production --replicas=<N>

# Recent events
kubectl get events -n production --sort-by=.lastTimestamp | head -20

# Resource usage
kubectl top pods -n production
```

### Key Dashboards

| Dashboard | Use Case |
|-----------|----------|
| RideFlow Overview | Platform health check |
| SLO Dashboard | SLI/SLO status |
| Infrastructure | System resources |
| Service-specific | Per-service metrics |

---

## Runbook: High Error Rate (5xx)

### Alert: `HighErrorRate`

**Severity**: Critical
**Threshold**: Error rate > 5% for 5 minutes

### Triage Steps

1. **Identify Scope**
   ```promql
   # Check which services have high error rates
   sum(rate(http_requests_total{status=~"5.."}[5m])) by (service)
   / sum(rate(http_requests_total[5m])) by (service) * 100 > 1
   ```

2. **Check Recent Deployments**
   ```bash
   kubectl rollout history deployment -n production
   # Look for recent changes
   ```

3. **View Service Logs**
   ```bash
   kubectl logs -n production deploy/<affected-service> --tail=200 | grep -i error
   ```

4. **Check Dependencies**
   - Database connectivity
   - Redis availability
   - External API status

### Resolution Actions

**If recent deployment caused issue:**
```bash
kubectl rollout undo deployment/<service> -n production
```

**If database issue:**
```bash
# Check connection pool
kubectl exec -n production deploy/api-gateway -- curl -s localhost:8080/health | jq .database

# Restart affected service to reset connections
kubectl rollout restart deployment/<service> -n production
```

**If memory exhaustion:**
```bash
# Scale horizontally
kubectl scale deployment/<service> -n production --replicas=<current+2>
```

### Escalation

- If not resolved in 15 minutes: Page secondary on-call
- If affecting payments: Page payment team SME
- If affecting > 50% of services: Declare P1 incident

---

## Runbook: High Latency

### Alert: `HighLatency`

**Severity**: Warning
**Threshold**: P95 latency > 2s for 5 minutes

### Triage Steps

1. **Identify Affected Endpoints**
   ```promql
   histogram_quantile(0.95, sum(rate(http_request_duration_seconds_bucket[5m])) by (le, path))
   ```

2. **Check Database Query Performance**
   ```sql
   -- Run against production database
   SELECT query, calls, mean_exec_time, total_exec_time
   FROM pg_stat_statements
   ORDER BY mean_exec_time DESC
   LIMIT 10;
   ```

3. **Check Redis Latency**
   ```bash
   kubectl exec -n production deploy/redis-cluster-0 -- redis-cli --latency
   ```

4. **View Traces**
   - Open Jaeger UI
   - Filter by duration > 2s
   - Identify slow spans

### Resolution Actions

**If slow database queries:**
```bash
# Consider adding indexes or optimizing query
# Temporary: Increase connection pool
kubectl set env deployment/<service> -n production DB_POOL_SIZE=20
```

**If Redis slow:**
```bash
# Check memory usage
kubectl exec -n production deploy/redis-cluster-0 -- redis-cli INFO memory

# Clear cache if needed
kubectl exec -n production deploy/redis-cluster-0 -- redis-cli FLUSHDB ASYNC
```

**If network latency:**
```bash
# Check if pod is scheduled on optimal node
kubectl describe pod -n production -l app=<service>
```

### Escalation

- If database-related: Contact DBA team
- If external API: Contact integration team

---

## Runbook: Service Down

### Alert: `ServiceDown`

**Severity**: Critical
**Threshold**: Service unreachable for 1 minute

### Triage Steps

1. **Check Pod Status**
   ```bash
   kubectl get pods -n production -l app=<service>
   kubectl describe pod -n production <pod-name>
   ```

2. **Check Events**
   ```bash
   kubectl get events -n production --field-selector involvedObject.name=<service>
   ```

3. **Check Kubernetes Resources**
   ```bash
   # Check if HPA scaled to zero (shouldn't happen)
   kubectl get hpa -n production <service>

   # Check node status
   kubectl get nodes
   ```

### Resolution Actions

**If pods are pending:**
```bash
# Check resource constraints
kubectl describe pod -n production <pending-pod>

# Scale cluster if needed (Terraform)
# Or reduce resource requests temporarily
kubectl set resources deployment/<service> -n production -c <container> --requests=cpu=100m,memory=256Mi
```

**If pods are CrashLooping:**
See [Pod CrashLooping Runbook](#runbook-pod-crashlooping)

**If image pull error:**
```bash
# Check image exists
kubectl get deployment -n production <service> -o jsonpath='{.spec.template.spec.containers[0].image}'

# Verify registry connectivity
kubectl run test-pull --image=<image> --restart=Never -n production
```

### Escalation

- Immediate: Update status page
- If all pods affected: Declare P1
- If cluster issue: Contact infrastructure team

---

## Runbook: Database Connection Issues

### Alert: `DatabasePoolExhausted`

**Severity**: Critical
**Threshold**: Connection pool > 90% utilized for 5 minutes

### Triage Steps

1. **Check Current Connections**
   ```sql
   SELECT datname, numbackends FROM pg_stat_database;

   SELECT count(*), state FROM pg_stat_activity GROUP BY state;
   ```

2. **Find Long-Running Queries**
   ```sql
   SELECT pid, now() - pg_stat_activity.query_start AS duration, query, state
   FROM pg_stat_activity
   WHERE state != 'idle'
   ORDER BY duration DESC;
   ```

3. **Check Connection Sources**
   ```promql
   sum(pg_stat_database_numbackends) by (datname)
   ```

### Resolution Actions

**Kill long-running queries:**
```sql
SELECT pg_terminate_backend(pid)
FROM pg_stat_activity
WHERE duration > interval '5 minutes'
AND state != 'idle';
```

**Restart connection pools:**
```bash
kubectl rollout restart deployment/api-gateway -n production
kubectl rollout restart deployment/ride-service -n production
```

**Increase connection limit (temporary):**
```sql
ALTER SYSTEM SET max_connections = 200;
SELECT pg_reload_conf();
```

### Escalation

- If queries cannot be killed: Contact DBA
- If connection leak suspected: Create engineering ticket

---

## Runbook: Pod CrashLooping

### Alert: `PodCrashLooping`

**Severity**: Warning
**Threshold**: > 5 restarts in 30 minutes

### Triage Steps

1. **Get Crash Reason**
   ```bash
   kubectl describe pod -n production <crashing-pod>

   # Check previous logs
   kubectl logs -n production <pod-name> --previous
   ```

2. **Check Exit Code**
   ```bash
   kubectl get pod -n production <pod> -o jsonpath='{.status.containerStatuses[0].lastState.terminated.exitCode}'
   # 137 = OOMKilled
   # 1 = Application error
   # 0 = Graceful exit
   ```

3. **Check Resource Usage**
   ```bash
   kubectl top pod -n production <pod>
   ```

### Resolution Actions

**If OOMKilled (exit 137):**
```bash
# Increase memory limit
kubectl set resources deployment/<service> -n production -c <container> --limits=memory=1Gi
```

**If application error:**
```bash
# Check logs for root cause
kubectl logs -n production <pod> --previous --tail=500

# Rollback if recent deployment
kubectl rollout undo deployment/<service> -n production
```

**If liveness probe failing:**
```bash
# Check probe configuration
kubectl get deployment -n production <service> -o yaml | grep -A 10 livenessProbe

# Exec into pod to test manually
kubectl exec -it -n production <pod> -- curl localhost:8080/health
```

### Escalation

- If memory leak: Create urgent engineering ticket
- If affecting multiple services: Page secondary

---

## Runbook: High Memory Usage

### Alert: `HighMemoryUsage`

**Severity**: Warning
**Threshold**: > 85% of limit for 5 minutes

### Triage Steps

1. **Identify Affected Pods**
   ```bash
   kubectl top pods -n production --sort-by=memory
   ```

2. **Check Memory Trend**
   ```promql
   container_memory_working_set_bytes{namespace="production",container!=""} /
   container_spec_memory_limit_bytes{namespace="production"} * 100
   ```

3. **Heap Dump (if Java/Node)**
   ```bash
   kubectl exec -n production <pod> -- node --heapsnapshot-signal=SIGUSR2
   kubectl exec -n production <pod> -- kill -SIGUSR2 1
   ```

### Resolution Actions

**Immediate relief:**
```bash
# Restart affected pods
kubectl delete pod -n production <high-memory-pod>

# Or rollout restart
kubectl rollout restart deployment/<service> -n production
```

**Scale horizontally:**
```bash
kubectl scale deployment/<service> -n production --replicas=<current+2>
```

**Increase memory limit:**
```bash
kubectl set resources deployment/<service> -n production --limits=memory=2Gi
```

### Escalation

- If memory leak confirmed: Priority engineering ticket
- If affecting cluster stability: Contact infrastructure

---

## Runbook: Kafka Consumer Lag

### Alert: `KafkaConsumerLag`

**Severity**: Warning
**Threshold**: Lag > 10,000 messages for 10 minutes

### Triage Steps

1. **Check Consumer Group Lag**
   ```promql
   sum(kafka_consumergroup_lag) by (consumergroup, topic)
   ```

2. **Verify Consumer Health**
   ```bash
   kubectl get pods -n production -l app=<consumer-service>
   kubectl logs -n production deploy/<consumer-service> --tail=100 | grep -i kafka
   ```

3. **Check Producer Rate**
   ```promql
   sum(rate(kafka_server_brokertopicmetrics_messagesin_total[5m])) by (topic)
   ```

### Resolution Actions

**Scale consumers:**
```bash
kubectl scale deployment/<consumer-service> -n production --replicas=<current+2>
```

**Reset consumer offset (if messages can be skipped):**
```bash
kafka-consumer-groups.sh --bootstrap-server kafka:9092 \
  --group <consumer-group> \
  --topic <topic> \
  --reset-offsets --to-latest --execute
```

**Check for stuck messages:**
```bash
kubectl exec -n production kafka-0 -- kafka-console-consumer.sh \
  --bootstrap-server localhost:9092 \
  --topic <topic> \
  --from-beginning --max-messages 10
```

### Escalation

- If data loss possible: Page data engineering team
- If affecting real-time features: Escalate to P2

---

## Runbook: No Rides Created

### Alert: `NoRidesCreated`

**Severity**: Critical
**Threshold**: Zero rides created for 15 minutes during business hours

### Triage Steps

1. **Check Ride Service Health**
   ```bash
   kubectl get pods -n production -l app=ride-service
   curl -s https://api.rideflow.io/health | jq
   ```

2. **Check API Gateway**
   ```bash
   kubectl logs -n production deploy/api-gateway --tail=100 | grep ride
   ```

3. **Verify Database**
   ```sql
   SELECT count(*) FROM rides WHERE created_at > NOW() - INTERVAL '1 hour';
   ```

4. **Check Dependent Services**
   - Auth service (user authentication)
   - Matching service (driver availability)
   - Payment service (fare calculation)

### Resolution Actions

**If ride-service down:**
```bash
kubectl rollout restart deployment/ride-service -n production
```

**If database issue:**
See [Database Connection Issues Runbook](#runbook-database-connection-issues)

**If auth service blocking:**
```bash
kubectl rollout restart deployment/auth-service -n production
```

### Escalation

- Immediate: Update status page
- 15 minutes: Page engineering manager
- Business impact: Notify business operations

---

## Runbook: Payment Processing Failures

### Alert: `HighPaymentFailureRate`

**Severity**: Critical
**Threshold**: > 10% failure rate for 10 minutes

### Triage Steps

1. **Check Payment Service**
   ```bash
   kubectl logs -n production deploy/payment-service --tail=200 | grep -i error
   ```

2. **Identify Failure Type**
   ```promql
   sum(rate(payment_failures_total[5m])) by (reason, provider)
   ```

3. **Check External Provider Status**
   - Stripe: https://status.stripe.com
   - PayPal: https://www.paypal-status.com

4. **Verify Credentials**
   ```bash
   kubectl get secret payment-credentials -n production -o yaml
   ```

### Resolution Actions

**If provider outage:**
- Enable fallback provider (if configured)
- Update status page with provider issue
- Monitor provider status page for recovery

**If credential issue:**
```bash
# Verify secret mounting
kubectl exec -n production deploy/payment-service -- env | grep -i stripe

# Rotate credentials if needed (from secrets manager)
kubectl rollout restart deployment/payment-service -n production
```

**If rate limiting:**
- Contact provider support
- Enable queuing if available
- Reduce retry frequency

### Escalation

- Immediate: Page payment team SME
- If > 30 min: Escalate to VP Engineering
- Revenue impact: Notify finance team

---

## Runbook: Driver Matching Slowdown

### Alert: `SlowDriverMatching`

**Severity**: Warning
**Threshold**: P95 matching time > 120s for 5 minutes

### Triage Steps

1. **Check Matching Service**
   ```bash
   kubectl logs -n production deploy/matching-service --tail=200
   ```

2. **Check Driver Pool**
   ```promql
   sum(drivers_online_total)
   sum(drivers_available_total)
   ```

3. **Check Redis (Driver Locations)**
   ```bash
   kubectl exec -n production deploy/redis-cluster-0 -- redis-cli info memory
   kubectl exec -n production deploy/redis-cluster-0 -- redis-cli info stats | grep ops
   ```

4. **View Matching Traces**
   - Open Jaeger
   - Service: matching-service
   - Operation: match-driver
   - Min duration: 60s

### Resolution Actions

**Scale matching service:**
```bash
kubectl scale deployment/matching-service -n production --replicas=<current+2>
```

**Clear location cache:**
```bash
kubectl exec -n production deploy/redis-cluster-0 -- redis-cli FLUSHDB ASYNC
```

**If algorithm issue:**
- Check for infinite loops in logs
- Reduce search radius temporarily
- Rollback if recent changes

### Escalation

- If driver pool is empty: Notify operations team
- If matching never completes: Page matching team SME

---

## Runbook: Redis Cluster Degraded

### Alert: `RedisClusterDegraded`

**Severity**: Warning
**Threshold**: Cluster health check failing

### Triage Steps

1. **Check Cluster Status**
   ```bash
   kubectl exec -n production redis-cluster-0 -- redis-cli cluster info
   kubectl exec -n production redis-cluster-0 -- redis-cli cluster nodes
   ```

2. **Check Memory**
   ```bash
   kubectl exec -n production redis-cluster-0 -- redis-cli info memory
   ```

3. **Check Sentinel (if configured)**
   ```bash
   kubectl exec -n production redis-sentinel-0 -- redis-cli -p 26379 SENTINEL master mymaster
   ```

### Resolution Actions

**If master down:**
Sentinel should auto-failover. Verify:
```bash
kubectl exec -n production redis-sentinel-0 -- redis-cli -p 26379 SENTINEL get-master-addr-by-name mymaster
```

**If split brain:**
```bash
# Force cluster to forget problematic node
kubectl exec -n production redis-cluster-0 -- redis-cli cluster forget <node-id>
```

**If memory full:**
```bash
# Enable memory eviction
kubectl exec -n production redis-cluster-0 -- redis-cli config set maxmemory-policy allkeys-lru
```

### Escalation

- If data loss possible: Page data engineering
- If cluster cannot recover: Page infrastructure team

---

## Runbook: Certificate Expiry

### Alert: `SSLCertificateExpiring`

**Severity**: Warning
**Threshold**: Certificate expires in < 30 days

### Triage Steps

1. **Check Certificate Status**
   ```bash
   kubectl get certificates -n production
   kubectl describe certificate rideflow-tls -n production
   ```

2. **Check cert-manager**
   ```bash
   kubectl logs -n cert-manager deploy/cert-manager --tail=100
   ```

### Resolution Actions

**Force certificate renewal:**
```bash
kubectl delete certificate rideflow-tls -n production
# cert-manager will automatically create a new one

# Monitor renewal
kubectl get certificate rideflow-tls -n production -w
```

**If cert-manager failing:**
```bash
# Check ACME challenge
kubectl get challenges -A
kubectl describe challenge -n production <challenge-name>
```

### Escalation

- If < 7 days: Priority ticket
- If < 24 hours: Page infrastructure team

---

## Runbook: Security Incident

### Alert: `SecurityIncident`

**Severity**: Critical
**Threshold**: Any security alert trigger

### Immediate Actions

1. **Activate Security Response**
   - Page security team immediately
   - Do NOT discuss in public channels
   - Use designated security incident channel

2. **Preserve Evidence**
   ```bash
   # Capture logs before any changes
   kubectl logs -n production deploy/<affected-service> > incident-logs-$(date +%s).txt
   kubectl get events -n production > incident-events-$(date +%s).txt
   ```

3. **Assess Scope**
   - What systems are affected?
   - Is customer data at risk?
   - Is the attack ongoing?

### Containment Actions

**Block suspicious traffic:**
```bash
# Update WAF rules (Azure Application Gateway)
# Block specific IPs or patterns
```

**Isolate affected systems:**
```bash
# Scale down if needed to stop bleeding
kubectl scale deployment/<compromised-service> -n production --replicas=0
```

**Rotate credentials:**
```bash
# Rotate all potentially compromised secrets
# Follow credential rotation runbook
```

### Documentation Requirements

- Timeline of events
- Affected systems and data
- Actions taken
- Evidence preserved
- Notifications made

### Escalation

- Immediate: Security team lead
- If data breach: Legal counsel, DPO
- If customer impact: Communications lead
- Regulatory: Within 72 hours (GDPR)

---

## Communication Templates

### Incident Declaration (Slack)

```
:rotating_light: INCIDENT DECLARED :rotating_light:

Severity: P[1/2/3]
Issue: [Brief description]
Impact: [User-facing impact]
Incident Commander: @[name]
Status: Investigating

Updates will be posted in #incident-[date]-[brief]
```

### Status Page Update (Investigating)

```
Title: [Service] Performance Issues
Status: Investigating

We are currently investigating reports of [issue description]. Some users may experience [impact description].

Our team is actively working on this issue and we will provide updates as more information becomes available.
```

### Status Page Update (Resolved)

```
Title: [Service] Performance Issues
Status: Resolved

The issue affecting [service/feature] has been resolved. [Brief root cause if known].

We apologize for any inconvenience this may have caused. If you continue to experience issues, please contact our support team.
```

---

## Post-Incident Procedures

### Immediate (Within 24 hours)

1. Update status page to resolved
2. Send customer notification (if applicable)
3. File initial incident report
4. Create follow-up tickets for improvements

### Within 1 Week

1. Conduct post-mortem meeting
2. Complete post-mortem document
3. Assign action items
4. Update runbooks if needed

### Post-Mortem Template

```markdown
## Incident Post-Mortem

### Summary
- Date/Time:
- Duration:
- Severity:
- Impact:

### Timeline
- HH:MM - Event
- HH:MM - Detection
- HH:MM - Response
- HH:MM - Resolution

### Root Cause
[Description of what caused the incident]

### Resolution
[How the incident was resolved]

### Action Items
| Action | Owner | Due Date |
|--------|-------|----------|
| | | |

### Lessons Learned
[What can we do better next time?]
```

---

## Verification Status

**VERDICT: CONVERGED**

This runbook document consolidates and extends existing incident response procedures found across the RideFlow codebase. The procedures are aligned with the SLI/SLO definitions and alerting configuration.

### Evidence

- Comprehensive runbooks exist in `docs/operations/`
- Alert rules map to specific runbook procedures
- Escalation paths are defined and documented
- Communication templates are standardized
- Post-incident procedures are established

### Recommendations

1. Fill in contact information in `docs/operations/contacts.yaml`
2. Conduct quarterly runbook review exercises
3. Add runbooks for new services as they are deployed
4. Track runbook effectiveness through incident metrics
