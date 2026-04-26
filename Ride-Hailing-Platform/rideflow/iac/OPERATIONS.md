# RideFlow Operations Manual

> **Document Version:** 1.0
> **Last Updated:** January 2026
> **Infrastructure Provider:** AWS
> **Primary Region:** us-east-1
> **Secondary Region:** us-west-2 (DR)

---

## Table of Contents

1. [On-Call Procedures](#1-on-call-procedures)
2. [Incident Management](#2-incident-management)
3. [SLIs/SLOs](#3-slisslos)
4. [Runbooks](#4-runbooks)
5. [Monitoring](#5-monitoring)
6. [Alerting](#6-alerting)
7. [Deployment](#7-deployment)
8. [Database Operations](#8-database-operations)
9. [Scaling](#9-scaling)
10. [Maintenance Windows](#10-maintenance-windows)

---

## 1. On-Call Procedures

### 1.1 On-Call Rotation

| Week | Primary On-Call | Secondary On-Call | Escalation Manager |
|------|-----------------|-------------------|-------------------|
| Odd Weeks | Platform Team Lead | Senior SRE | Engineering Director |
| Even Weeks | Senior SRE | Platform Engineer | Engineering Director |

**Rotation Schedule:**
- Primary rotation: Weekly, starting Monday 09:00 UTC
- Handoff meetings: Fridays at 15:00 UTC
- Shadow period: 2 weeks before first primary shift

### 1.2 Escalation Paths

```
Level 1 (L1) - First Responder (0-15 min)
    |
    | (15 min no response or SEV1/SEV2)
    v
Level 2 (L2) - Senior Engineer (15-30 min)
    |
    | (30 min no resolution or SEV1)
    v
Level 3 (L3) - Engineering Manager (30-60 min)
    |
    | (60 min no resolution or major outage)
    v
Level 4 (L4) - VP Engineering / Executive Team
```

### 1.3 Contact Information

| Role | Primary Contact | Backup Contact | PagerDuty Escalation |
|------|-----------------|----------------|---------------------|
| On-Call Engineer | PagerDuty | Slack #oncall | Automatic after 5 min |
| SRE Team | sre@rideflow.com | Slack #sre-alerts | L2 escalation |
| Engineering Manager | em@rideflow.com | Personal cell | L3 escalation |
| Security Team | security@rideflow.com | Slack #security | All security incidents |
| Database Team | dba@rideflow.com | Slack #database | DB-related issues |

### 1.4 On-Call Responsibilities

**During Shift:**
- Monitor Slack channel: `#production-alerts`
- Acknowledge PagerDuty alerts within 5 minutes
- Triage and respond to incidents
- Document all actions in incident timeline
- Escalate when necessary per severity guidelines

**Handoff Checklist:**
- [ ] Review open incidents and their status
- [ ] Brief incoming on-call about ongoing issues
- [ ] Verify PagerDuty rotation is updated
- [ ] Update on-call calendar
- [ ] Document any known issues or maintenance windows

---

## 2. Incident Management

### 2.1 Severity Levels

| Severity | Definition | Response Time | Resolution Target | Examples |
|----------|------------|---------------|-------------------|----------|
| **SEV1** | Complete service outage affecting all users | 5 minutes | 1 hour | API Gateway down, Database unreachable |
| **SEV2** | Major degradation affecting >50% of users | 15 minutes | 4 hours | Payment failures, Matching service down |
| **SEV3** | Partial degradation affecting <50% of users | 30 minutes | 24 hours | Slow response times, Feature degraded |
| **SEV4** | Minor issue with workaround available | 2 hours | 72 hours | UI glitch, Non-critical feature issue |
| **SEV5** | Cosmetic or low-impact issues | Next business day | 1 week | Documentation errors, Minor UX issues |

### 2.2 Incident Response Procedure

#### Phase 1: Detection and Triage (0-15 minutes)

1. **Acknowledge the Alert**
   ```bash
   # Acknowledge in PagerDuty
   pd incident:ack -i <incident_id>
   ```

2. **Initial Assessment**
   - Check CloudWatch Dashboard: `rideflow-{env}-dashboard`
   - Verify service health endpoints
   - Review recent deployments
   - Check AWS Health Dashboard

3. **Classify Severity**
   - Determine user impact
   - Assess blast radius
   - Assign severity level

4. **Open Incident Channel**
   ```
   /incident open "Brief description" --severity SEV[1-5]
   ```

#### Phase 2: Investigation (15-60 minutes)

1. **Form Incident Team**
   - Incident Commander (IC)
   - Technical Lead
   - Communications Lead

2. **Gather Data**
   ```bash
   # Check EKS cluster status
   kubectl get nodes
   kubectl get pods -n production --field-selector=status.phase!=Running

   # Check recent deployments
   kubectl rollout history deployment -n production

   # Check CloudWatch logs
   aws logs tail /aws/eks/rideflow-prod/app --since 30m
   ```

3. **Document Timeline**
   - All observations in incident channel
   - Include timestamps (UTC)
   - Screenshot dashboards and errors

#### Phase 3: Mitigation (Ongoing)

1. **Apply Quick Fixes**
   - Scale up resources if capacity issue
   - Rollback if deployment-related
   - Enable circuit breakers
   - Failover to secondary region if necessary

2. **Communicate Status**
   - Update status page every 15 minutes for SEV1/SEV2
   - Notify stakeholders via defined channels

#### Phase 4: Resolution and Recovery

1. **Verify Fix**
   - Monitor metrics for 15+ minutes
   - Confirm user-facing functionality restored

2. **Close Incident**
   ```
   /incident close --summary "Resolution summary"
   ```

#### Phase 5: Post-Incident

1. **Schedule Post-Mortem** (within 48 hours for SEV1/SEV2)
2. **Complete Incident Report**
3. **Track Action Items**

### 2.3 Communication Templates

**Internal Status Update:**
```
[INCIDENT UPDATE - SEV{X}]
Time: {UTC timestamp}
Status: {Investigating|Identified|Monitoring|Resolved}
Impact: {Description of user impact}
Current Action: {What we're doing}
Next Update: {Time of next update}
```

**External Status Page Update:**
```
We are currently experiencing {issue description}.
{X}% of users may be affected.
Our team is actively working on a resolution.
We will provide an update in {X} minutes.
```

### 2.4 Post-Mortem Template

```markdown
# Post-Mortem: [Incident Title]

**Date:** YYYY-MM-DD
**Duration:** HH:MM
**Severity:** SEV[X]
**Authors:** [Names]

## Summary
Brief description of what happened.

## Impact
- Users affected: X
- Duration: X hours Y minutes
- Revenue impact: $X

## Timeline (all times UTC)
- HH:MM - Event occurred
- HH:MM - Alert triggered
- HH:MM - Investigation started
- HH:MM - Root cause identified
- HH:MM - Fix deployed
- HH:MM - Service restored

## Root Cause
Detailed technical explanation.

## Resolution
What was done to fix the issue.

## Action Items
| Action | Owner | Due Date | Status |
|--------|-------|----------|--------|
| Item 1 | Name  | Date     | Open   |

## Lessons Learned
What went well, what could be improved.
```

---

## 3. SLIs/SLOs

### 3.1 Service Level Indicators (SLIs)

| Service | SLI | Measurement Method |
|---------|-----|-------------------|
| **API Gateway** | Request success rate | (2xx + 3xx responses) / total requests |
| **API Gateway** | P50/P95/P99 latency | CloudWatch percentile metrics |
| **User Service** | Authentication success rate | Successful logins / total login attempts |
| **Ride Service** | Ride creation success rate | Successful ride requests / total requests |
| **Driver Service** | Location update freshness | % of drivers with updates < 10s old |
| **Payment Service** | Transaction success rate | Successful payments / total payment attempts |
| **Matching Service** | Match success rate | Successful matches / total match requests |
| **Notification Service** | Delivery success rate | Delivered notifications / total sent |

### 3.2 Service Level Objectives (SLOs)

#### Tier 1 Services (Critical)

| Service | SLO | Error Budget (Monthly) | Measurement Window |
|---------|-----|----------------------|-------------------|
| **API Gateway** | 99.95% availability | 21.9 minutes downtime | 30 days rolling |
| **API Gateway** | P99 latency < 500ms | 0.05% requests exceed | 30 days rolling |
| **Payment Service** | 99.99% transaction success | 4.3 minutes failures | 30 days rolling |
| **Ride Service** | 99.9% ride creation success | 43.8 minutes failures | 30 days rolling |

#### Tier 2 Services (Important)

| Service | SLO | Error Budget (Monthly) | Measurement Window |
|---------|-----|----------------------|-------------------|
| **User Service** | 99.9% availability | 43.8 minutes downtime | 30 days rolling |
| **Driver Service** | 99.9% availability | 43.8 minutes downtime | 30 days rolling |
| **Matching Service** | 99.9% match success | 43.8 minutes failures | 30 days rolling |
| **Matching Service** | P95 match time < 30s | 5% requests exceed | 30 days rolling |

#### Tier 3 Services (Standard)

| Service | SLO | Error Budget (Monthly) | Measurement Window |
|---------|-----|----------------------|-------------------|
| **Notification Service** | 99.5% delivery success | 3.6 hours failures | 30 days rolling |
| **AI Service** | 99.0% availability | 7.3 hours downtime | 30 days rolling |

### 3.3 Error Budget Policy

**Budget Status:**
- **GREEN (>50% remaining):** Normal operations, feature work continues
- **YELLOW (25-50% remaining):** Reduced feature velocity, focus on reliability
- **RED (<25% remaining):** Feature freeze, all hands on reliability
- **EXHAUSTED (0% remaining):** Complete feature freeze, incident postmortem required

**Budget Actions:**

```
IF error_budget < 50%:
    - Alert SRE team
    - Review recent deployments for issues
    - Increase monitoring frequency

IF error_budget < 25%:
    - Halt non-critical deployments
    - Daily error budget review meetings
    - Prioritize reliability fixes

IF error_budget = 0%:
    - All deployments frozen
    - Emergency reliability sprint
    - Executive escalation required for any deploys
```

### 3.4 SLO Dashboard Queries

**Availability SLI (CloudWatch Metrics Insights):**
```sql
SELECT SUM(HTTPCode_Target_2XX_Count + HTTPCode_Target_3XX_Count) /
       SUM(RequestCount) * 100 AS availability
FROM SCHEMA("AWS/ApplicationELB", LoadBalancer)
WHERE LoadBalancer = 'rideflow-prod-alb'
GROUP BY bin(1h)
```

**Latency SLI:**
```sql
SELECT percentile(TargetResponseTime, 99) AS p99_latency
FROM SCHEMA("AWS/ApplicationELB", LoadBalancer)
WHERE LoadBalancer = 'rideflow-prod-alb'
GROUP BY bin(5m)
```

---

## 4. Runbooks

### 4.1 High CPU Utilization on EKS Cluster

**Alarm:** `rideflow-{env}-cpu-high`
**Threshold:** CPU > 80% for 2 consecutive 5-minute periods

**Diagnosis:**
```bash
# Check which pods are consuming CPU
kubectl top pods -n production --sort-by=cpu

# Check node resource utilization
kubectl top nodes

# Get pod details for high CPU consumers
kubectl describe pod <pod-name> -n production

# Check for recent HPA events
kubectl get hpa -n production
kubectl describe hpa <hpa-name> -n production
```

**Remediation:**

1. **Short-term:** Scale up the deployment
   ```bash
   kubectl scale deployment <deployment-name> -n production --replicas=<new-count>
   ```

2. **Check for runaway processes:**
   ```bash
   kubectl exec -it <pod-name> -n production -- top
   ```

3. **Check application logs for errors:**
   ```bash
   kubectl logs <pod-name> -n production --tail=500
   ```

4. **If capacity issue, scale node group:**
   ```bash
   aws eks update-nodegroup-config \
     --cluster-name rideflow-eks-prod \
     --nodegroup-name rideflow-nodes-prod \
     --scaling-config minSize=3,maxSize=20,desiredSize=5
   ```

### 4.2 RDS High CPU Utilization

**Alarm:** `rideflow-{env}-rds-cpu-high`
**Threshold:** CPU > 80% for 2 consecutive 5-minute periods

**Diagnosis:**
```bash
# Check current connections
aws rds describe-db-instances \
  --db-instance-identifier rideflow-prod-postgres \
  --query 'DBInstances[0].DBInstanceStatus'

# Connect and check active queries
psql -h <rds-endpoint> -U rideflow -d rideflow_prod
```

```sql
-- Check active connections
SELECT count(*) FROM pg_stat_activity WHERE state = 'active';

-- Find long-running queries
SELECT pid, now() - pg_stat_activity.query_start AS duration, query, state
FROM pg_stat_activity
WHERE (now() - pg_stat_activity.query_start) > interval '5 minutes'
ORDER BY duration DESC;

-- Kill problematic query if needed
SELECT pg_terminate_backend(<pid>);
```

**Remediation:**

1. **Kill long-running queries** (if safe):
   ```sql
   SELECT pg_terminate_backend(pid)
   FROM pg_stat_activity
   WHERE duration > interval '30 minutes'
   AND state = 'active'
   AND query NOT LIKE '%pg_stat_activity%';
   ```

2. **Add read replicas** for read-heavy workloads

3. **Scale vertically** if sustained high load:
   ```bash
   aws rds modify-db-instance \
     --db-instance-identifier rideflow-prod-postgres \
     --db-instance-class db.r6g.xlarge \
     --apply-immediately
   ```

### 4.3 ElastiCache High CPU Utilization

**Alarm:** `rideflow-{env}-elasticache-cpu-high`
**Threshold:** CPU > 75% for 2 consecutive 5-minute periods

**Diagnosis:**
```bash
# Check cluster metrics
aws elasticache describe-cache-clusters \
  --cache-cluster-id rideflow-prod-redis \
  --show-cache-node-info
```

**Connect and analyze:**
```bash
redis-cli -h <elasticache-endpoint> -p 6379

# Check slow log
SLOWLOG GET 10

# Check memory usage
INFO memory

# Check hot keys
redis-cli --hotkeys
```

**Remediation:**

1. **Identify and optimize hot keys**
2. **Scale cluster:**
   ```bash
   aws elasticache modify-replication-group \
     --replication-group-id rideflow-prod-redis \
     --cache-node-type cache.r6g.xlarge \
     --apply-immediately
   ```

### 4.4 Pod CrashLoopBackOff

**Symptoms:** Pods repeatedly restarting

**Diagnosis:**
```bash
# Get pod status
kubectl get pods -n production | grep CrashLoopBackOff

# Check pod events
kubectl describe pod <pod-name> -n production

# Check previous container logs
kubectl logs <pod-name> -n production --previous

# Check resource limits
kubectl get pod <pod-name> -n production -o yaml | grep -A 10 resources
```

**Common Causes and Fixes:**

1. **OOMKilled:** Increase memory limits
   ```bash
   kubectl patch deployment <deployment> -n production \
     -p '{"spec":{"template":{"spec":{"containers":[{"name":"<container>","resources":{"limits":{"memory":"1Gi"}}}]}}}}'
   ```

2. **Readiness probe failure:** Check probe configuration and service health

3. **Missing ConfigMap/Secret:**
   ```bash
   kubectl get configmap -n production
   kubectl get secret -n production
   ```

4. **Image pull failure:**
   ```bash
   kubectl describe pod <pod-name> | grep -A 5 "Events"
   ```

### 4.5 Pipeline Failure Recovery

**Alarm:** `rideflow-{env}-nightly-build-failure`

**Diagnosis:**
```bash
# Check pipeline status
aws codepipeline get-pipeline-state \
  --name rideflow-pipeline-prod

# Get failed execution details
aws codepipeline list-pipeline-executions \
  --pipeline-name rideflow-pipeline-prod \
  --query 'pipelineExecutionSummaries[?status==`Failed`].pipelineExecutionId'
```

**Check CodeBuild logs:**
- Build logs: `/aws/codebuild/rideflow-build`
- Test logs: `/aws/codebuild/rideflow-test`
- Deploy logs: `/aws/codebuild/rideflow-deploy`

**Remediation:**

1. **Retry failed stage:**
   ```bash
   aws codepipeline retry-stage-execution \
     --pipeline-name rideflow-pipeline-prod \
     --stage-name <failed-stage> \
     --pipeline-execution-id <execution-id> \
     --retry-mode FAILED_ACTIONS
   ```

2. **Manual rollback if deployment failed:**
   ```bash
   kubectl rollout undo deployment/<deployment-name> -n production
   ```

### 4.6 Certificate Expiration

**Check certificate expiration:**
```bash
# Check ALB certificates
aws acm list-certificates --query 'CertificateSummaryList[*].[DomainName,Status]'

# Get certificate details
aws acm describe-certificate \
  --certificate-arn <arn> \
  --query 'Certificate.NotAfter'
```

**Remediation:**
1. For ACM-managed certificates: Automatic renewal should occur
2. If renewal fails, check DNS validation records
3. Request new certificate if needed:
   ```bash
   aws acm request-certificate \
     --domain-name rideflow.com \
     --subject-alternative-names "*.rideflow.com" \
     --validation-method DNS
   ```

---

## 5. Monitoring

### 5.1 CloudWatch Dashboards

The monitoring module provisions the following dashboards:

| Dashboard Name | Purpose | Key Widgets |
|----------------|---------|-------------|
| `rideflow-{env}-dashboard` | Main operations dashboard | EKS nodes, RDS performance |
| `rideflow-{env}-pipeline` | CI/CD monitoring | Pipeline success/failure rates, build duration |

**Dashboard Access:**
```
https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#dashboards:name=rideflow-{env}-dashboard
```

### 5.2 CloudWatch Log Groups

| Log Group | Retention (Dev) | Retention (Prod) | Content |
|-----------|-----------------|------------------|---------|
| `/aws/eks/rideflow-{env}/app` | 30 days | 90 days | Application logs |
| `/aws/eks/rideflow-{env}/cluster` | 30 days | 90 days | EKS cluster logs |
| `/aws/codebuild/rideflow-build` | 30 days | 30 days | Docker build logs |
| `/aws/codebuild/rideflow-test` | 30 days | 30 days | Test execution logs |
| `/aws/codebuild/rideflow-deploy` | 30 days | 30 days | Deployment logs |

### 5.3 Key Metrics to Monitor

#### EKS Cluster Metrics

| Metric | Namespace | Dimensions | Alert Threshold |
|--------|-----------|------------|-----------------|
| `cluster_failed_node_count` | AWS/EKS | ClusterName | > 0 |
| `cluster_node_count` | AWS/EKS | ClusterName | < min_nodes |
| `pod_cpu_utilization` | ContainerInsights | ClusterName, Namespace | > 80% |
| `pod_memory_utilization` | ContainerInsights | ClusterName, Namespace | > 85% |

#### RDS Metrics

| Metric | Namespace | Alert Threshold |
|--------|-----------|-----------------|
| `CPUUtilization` | AWS/RDS | > 80% |
| `FreeableMemory` | AWS/RDS | < 1GB |
| `DatabaseConnections` | AWS/RDS | > 80% of max |
| `ReadLatency` | AWS/RDS | > 20ms |
| `WriteLatency` | AWS/RDS | > 20ms |
| `FreeStorageSpace` | AWS/RDS | < 10GB |

#### ElastiCache Metrics

| Metric | Namespace | Alert Threshold |
|--------|-----------|-----------------|
| `CPUUtilization` | AWS/ElastiCache | > 75% |
| `EngineCPUUtilization` | AWS/ElastiCache | > 80% |
| `DatabaseMemoryUsagePercentage` | AWS/ElastiCache | > 80% |
| `CurrConnections` | AWS/ElastiCache | > 5000 |
| `CacheHitRate` | AWS/ElastiCache | < 80% |

#### Application Metrics (Custom)

| Metric | Namespace | Dimensions | Alert Threshold |
|--------|-----------|------------|-----------------|
| `ride_request_count` | RideFlow/Application | ServiceName | Anomaly detection |
| `ride_completion_rate` | RideFlow/Application | ServiceName | < 95% |
| `payment_success_rate` | RideFlow/Application | ServiceName | < 99.9% |
| `matching_latency_p99` | RideFlow/Application | ServiceName | > 30s |

### 5.4 Log Insights Queries

**Find errors in application logs:**
```sql
fields @timestamp, @message
| filter @message like /ERROR|Exception|error/
| sort @timestamp desc
| limit 100
```

**Request latency analysis:**
```sql
fields @timestamp, @message
| filter @message like /latency/
| parse @message /latency=(?<latency>\d+)/
| stats avg(latency) as avg_latency, max(latency) as max_latency,
        percentile(latency, 99) as p99_latency by bin(5m)
```

**Failed authentication attempts:**
```sql
fields @timestamp, @message
| filter @message like /authentication failed|login failed|401/
| stats count() by bin(1h)
```

**Deployment tracking:**
```sql
fields @timestamp, @message
| filter @message like /deployed|rollout|release/
| sort @timestamp desc
| limit 50
```

---

## 6. Alerting

### 6.1 CloudWatch Alarms

The monitoring module creates the following alarms:

| Alarm Name | Metric | Threshold | Period | Actions |
|------------|--------|-----------|--------|---------|
| `rideflow-{env}-cpu-high` | EKS CPUUtilization | > 80% | 2 x 5min | SNS: rideflow-{env}-alerts |
| `rideflow-{env}-rds-cpu-high` | RDS CPUUtilization | > 80% | 2 x 5min | SNS: rideflow-{env}-alerts |
| `rideflow-{env}-elasticache-cpu-high` | ElastiCache CPUUtilization | > 75% | 2 x 5min | SNS: rideflow-{env}-alerts |
| `rideflow-{env}-nightly-build-failure` | Pipeline FailedExecutionCount | > 0 | 24 hours | SNS: pipeline-notifications |

### 6.2 SNS Topics

| Topic Name | Purpose | Subscribers |
|------------|---------|-------------|
| `rideflow-{env}-alerts` | Infrastructure alerts | CloudWatch Alarms |
| `rideflow-{env}-pipeline-notifications` | CI/CD notifications | Email (configurable) |
| `rideflow-{env}-pipeline-approval` | Manual approval requests | Approval email list |

### 6.3 PagerDuty Integration

**Setup:**
1. Create PagerDuty service for RideFlow
2. Get integration key from PagerDuty
3. Subscribe PagerDuty endpoint to SNS topic:

```bash
aws sns subscribe \
  --topic-arn arn:aws:sns:us-east-1:ACCOUNT:rideflow-prod-alerts \
  --protocol https \
  --notification-endpoint https://events.pagerduty.com/integration/<key>/enqueue
```

**Escalation Policies:**

| Priority | Initial Responder | Escalation 1 (15 min) | Escalation 2 (30 min) |
|----------|-------------------|----------------------|----------------------|
| P1 (Critical) | Primary On-Call | Secondary On-Call | Engineering Manager |
| P2 (High) | Primary On-Call | Secondary On-Call | - |
| P3 (Medium) | Primary On-Call | - | - |
| P4 (Low) | Ticket Queue | - | - |

### 6.4 Alert Routing Rules

```yaml
# PagerDuty Event Rules Example
rules:
  - condition:
      expression: "event.custom_details.severity == 'SEV1'"
    actions:
      - route:
          service_id: P_CRITICAL
          priority: P1
      - notify:
          targets: [oncall_primary, oncall_secondary, manager]

  - condition:
      expression: "event.custom_details.alarm_name =~ /rds.*cpu.*high/"
    actions:
      - route:
          service_id: P_DATABASE
      - annotate:
          content: "Database CPU issue - check runbook section 4.2"

  - condition:
      expression: "event.custom_details.alarm_name =~ /pipeline.*failure/"
    actions:
      - route:
          service_id: P_CICD
          priority: P3
```

### 6.5 Notification Preferences

| Alert Type | Slack | Email | PagerDuty | SMS |
|------------|-------|-------|-----------|-----|
| SEV1 | Yes | Yes | Yes (P1) | Yes |
| SEV2 | Yes | Yes | Yes (P2) | No |
| SEV3 | Yes | Yes | Yes (P3) | No |
| SEV4/5 | Yes | No | No | No |
| Pipeline Success | No | Yes | No | No |
| Pipeline Failure | Yes | Yes | Yes (P3) | No |

---

## 7. Deployment

### 7.1 Deployment Architecture

The CI/CD module implements a multi-stage deployment pipeline:

```
GitHub Push
     |
     v
+--------------------+
|  Source Stage      |  CodeStar Connection
+--------------------+
     |
     v
+--------------------+
|  Build Stage       |  CodeBuild: rideflow-build-{env}
|  - Build images    |
|  - Run unit tests  |  CodeBuild: rideflow-build-test
+--------------------+
     |
     v
+--------------------+
|  Deploy Staging    |  CodeBuild: rideflow-build-deploy-staging
+--------------------+
     |
     v
+--------------------+
|  Manual Approval   |  SNS: rideflow-{env}-pipeline-approval
+--------------------+
     |
     v
+--------------------+
|  Deploy Production |  CodeBuild: rideflow-build-deploy-prod
+--------------------+
```

### 7.2 Blue-Green Deployment

**Implementation using Kubernetes:**

```yaml
# Blue deployment (current)
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api-gateway-blue
  labels:
    app: api-gateway
    version: blue
spec:
  replicas: 3
  selector:
    matchLabels:
      app: api-gateway
      version: blue
---
# Green deployment (new version)
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api-gateway-green
  labels:
    app: api-gateway
    version: green
```

**Traffic Switch:**
```bash
# Update service selector to point to green
kubectl patch service api-gateway -n production \
  -p '{"spec":{"selector":{"version":"green"}}}'

# Verify traffic is flowing to green
kubectl get endpoints api-gateway -n production

# If successful, scale down blue
kubectl scale deployment api-gateway-blue -n production --replicas=0

# If rollback needed
kubectl patch service api-gateway -n production \
  -p '{"spec":{"selector":{"version":"blue"}}}'
```

### 7.3 Canary Deployment

**Using Kubernetes and custom traffic splitting:**

```yaml
# Canary deployment with limited replicas
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api-gateway-canary
spec:
  replicas: 1  # 10% of total replicas
  selector:
    matchLabels:
      app: api-gateway
      track: canary
```

**Canary Rollout Process:**

1. **Deploy canary (10% traffic):**
   ```bash
   kubectl apply -f k8s/canary/
   ```

2. **Monitor canary metrics (15-30 minutes):**
   - Error rate comparison
   - Latency comparison
   - Custom business metrics

3. **Progressive rollout:**
   ```bash
   # Increase to 25%
   kubectl scale deployment api-gateway-canary -n production --replicas=3

   # Increase to 50%
   kubectl scale deployment api-gateway-canary -n production --replicas=5

   # Full rollout - update stable deployment
   kubectl set image deployment/api-gateway-stable \
     api-gateway=<new-image> -n production
   ```

4. **Cleanup:**
   ```bash
   kubectl delete deployment api-gateway-canary -n production
   ```

### 7.4 Rollback Procedures

**Kubernetes Rollback:**
```bash
# View rollout history
kubectl rollout history deployment/<deployment-name> -n production

# Rollback to previous version
kubectl rollout undo deployment/<deployment-name> -n production

# Rollback to specific revision
kubectl rollout undo deployment/<deployment-name> -n production --to-revision=2

# Verify rollback status
kubectl rollout status deployment/<deployment-name> -n production
```

**CodePipeline Manual Rollback:**
```bash
# Get previous successful execution
aws codepipeline list-pipeline-executions \
  --pipeline-name rideflow-pipeline-prod \
  --query 'pipelineExecutionSummaries[?status==`Succeeded`].pipelineExecutionId' \
  --max-items 5

# Retry with previous artifact version
aws codepipeline start-pipeline-execution \
  --name rideflow-pipeline-prod
```

**ECR Image Rollback:**
```bash
# List available image tags
aws ecr describe-images \
  --repository-name rideflow-prod \
  --query 'imageDetails[*].[imageTags,imagePushedAt]' \
  --output table

# Update deployment with previous image
kubectl set image deployment/<deployment-name> \
  <container-name>=<ecr-url>:<previous-tag> -n production
```

### 7.5 Deployment Checklist

**Pre-Deployment:**
- [ ] All tests passing in CI
- [ ] Code review approved
- [ ] Database migrations tested
- [ ] Rollback plan documented
- [ ] Stakeholders notified
- [ ] Maintenance window scheduled (if needed)

**During Deployment:**
- [ ] Monitor pipeline stages
- [ ] Verify staging deployment healthy
- [ ] Run smoke tests on staging
- [ ] Approve production deployment
- [ ] Monitor production metrics
- [ ] Verify health checks passing

**Post-Deployment:**
- [ ] Verify all pods are running
- [ ] Check error rates are normal
- [ ] Verify key user journeys working
- [ ] Update deployment log
- [ ] Notify stakeholders of completion

---

## 8. Database Operations

### 8.1 Database Migration Procedures

**Pre-Migration Checklist:**
- [ ] Migration script reviewed and approved
- [ ] Backup completed and verified
- [ ] Rollback script prepared
- [ ] Maintenance window scheduled
- [ ] Team notified

**Running Migrations:**

```bash
# 1. Create pre-migration snapshot
aws rds create-db-snapshot \
  --db-instance-identifier rideflow-prod-postgres \
  --db-snapshot-identifier pre-migration-$(date +%Y%m%d-%H%M%S)

# 2. Connect to database
psql -h <rds-endpoint> -U rideflow -d rideflow_prod

# 3. Run migration in transaction
BEGIN;
\i migration_script.sql
-- Verify changes
SELECT * FROM schema_migrations;
COMMIT;

# 4. If rollback needed
ROLLBACK;
```

**Migration Best Practices:**
- Always use transactions
- Add indexes CONCURRENTLY to avoid locks
- Split large data migrations into batches
- Test on staging first
- Monitor replication lag for read replicas

### 8.2 Backup Procedures

**RDS Automated Backups:**
| Environment | Retention | Backup Window | Multi-AZ |
|-------------|-----------|---------------|----------|
| Production | 30 days | 03:00-04:00 UTC | Yes |
| Staging | 7 days | 03:00-04:00 UTC | No |
| Development | 7 days | 03:00-04:00 UTC | No |

**Manual Backup:**
```bash
# Create manual snapshot
aws rds create-db-snapshot \
  --db-instance-identifier rideflow-prod-postgres \
  --db-snapshot-identifier manual-backup-$(date +%Y%m%d-%H%M%S) \
  --tags Key=Purpose,Value=ManualBackup

# Verify snapshot created
aws rds describe-db-snapshots \
  --db-snapshot-identifier <snapshot-id>
```

**DocumentDB Backup:**
```bash
aws docdb create-db-cluster-snapshot \
  --db-cluster-identifier rideflow-prod-docdb \
  --db-cluster-snapshot-identifier docdb-backup-$(date +%Y%m%d-%H%M%S)
```

**Export to S3 (for compliance/archival):**
```bash
aws rds start-export-task \
  --export-task-identifier export-$(date +%Y%m%d) \
  --source-arn arn:aws:rds:us-east-1:ACCOUNT:snapshot:<snapshot-id> \
  --s3-bucket-name rideflow-db-exports \
  --iam-role-arn arn:aws:iam::ACCOUNT:role/rds-export-role \
  --kms-key-id <kms-key-id>
```

### 8.3 Restore Procedures

**Point-in-Time Recovery:**
```bash
# Restore to specific time
aws rds restore-db-instance-to-point-in-time \
  --source-db-instance-identifier rideflow-prod-postgres \
  --target-db-instance-identifier rideflow-prod-postgres-restored \
  --restore-time "2026-01-04T10:00:00Z" \
  --db-instance-class db.r6g.large \
  --db-subnet-group-name rideflow-prod-db-subnet \
  --vpc-security-group-ids sg-xxxxx
```

**Restore from Snapshot:**
```bash
aws rds restore-db-instance-from-db-snapshot \
  --db-instance-identifier rideflow-prod-postgres-restored \
  --db-snapshot-identifier <snapshot-id> \
  --db-instance-class db.r6g.large \
  --db-subnet-group-name rideflow-prod-db-subnet \
  --vpc-security-group-ids sg-xxxxx
```

**Post-Restore Steps:**
1. Verify data integrity
2. Update application connection strings if needed
3. Rename instances:
   ```bash
   # Rename current to old
   aws rds modify-db-instance \
     --db-instance-identifier rideflow-prod-postgres \
     --new-db-instance-identifier rideflow-prod-postgres-old \
     --apply-immediately

   # Rename restored to production
   aws rds modify-db-instance \
     --db-instance-identifier rideflow-prod-postgres-restored \
     --new-db-instance-identifier rideflow-prod-postgres \
     --apply-immediately
   ```
4. Update DNS/secrets if using custom endpoints
5. Verify application connectivity

### 8.4 Read Replica Operations

**Create Read Replica:**
```bash
aws rds create-db-instance-read-replica \
  --db-instance-identifier rideflow-prod-postgres-read1 \
  --source-db-instance-identifier rideflow-prod-postgres \
  --db-instance-class db.r6g.large \
  --availability-zone us-east-1b
```

**Promote Read Replica (for failover):**
```bash
aws rds promote-read-replica \
  --db-instance-identifier rideflow-prod-postgres-read1
```

**Monitor Replication Lag:**
```bash
aws cloudwatch get-metric-statistics \
  --namespace AWS/RDS \
  --metric-name ReplicaLag \
  --dimensions Name=DBInstanceIdentifier,Value=rideflow-prod-postgres-read1 \
  --start-time $(date -u -d '1 hour ago' +%Y-%m-%dT%H:%M:%SZ) \
  --end-time $(date -u +%Y-%m-%dT%H:%M:%SZ) \
  --period 300 \
  --statistics Average
```

---

## 9. Scaling

### 9.1 EKS Auto-Scaling Policies

**Horizontal Pod Autoscaler (HPA):**
```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: api-gateway-hpa
  namespace: production
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: api-gateway
  minReplicas: 3
  maxReplicas: 20
  metrics:
  - type: Resource
    resource:
      name: cpu
      target:
        type: Utilization
        averageUtilization: 70
  - type: Resource
    resource:
      name: memory
      target:
        type: Utilization
        averageUtilization: 80
  behavior:
    scaleUp:
      stabilizationWindowSeconds: 60
      policies:
      - type: Percent
        value: 100
        periodSeconds: 60
    scaleDown:
      stabilizationWindowSeconds: 300
      policies:
      - type: Percent
        value: 10
        periodSeconds: 60
```

**Node Group Scaling:**
```bash
# Update node group scaling configuration
aws eks update-nodegroup-config \
  --cluster-name rideflow-eks-prod \
  --nodegroup-name rideflow-nodes-prod \
  --scaling-config minSize=3,maxSize=20,desiredSize=5
```

### 9.2 RDS Scaling

**Vertical Scaling:**
```bash
# Scale up instance class
aws rds modify-db-instance \
  --db-instance-identifier rideflow-prod-postgres \
  --db-instance-class db.r6g.xlarge \
  --apply-immediately

# Note: This causes downtime for single-AZ, minimal for Multi-AZ
```

**Storage Scaling:**
```bash
# Increase storage (no downtime)
aws rds modify-db-instance \
  --db-instance-identifier rideflow-prod-postgres \
  --allocated-storage 200 \
  --apply-immediately
```

### 9.3 ElastiCache Scaling

**Vertical Scaling:**
```bash
aws elasticache modify-replication-group \
  --replication-group-id rideflow-prod-redis \
  --cache-node-type cache.r6g.xlarge \
  --apply-immediately
```

**Horizontal Scaling (Add Shards):**
```bash
aws elasticache modify-replication-group-shard-configuration \
  --replication-group-id rideflow-prod-redis \
  --node-group-count 3 \
  --apply-immediately
```

### 9.4 Manual Scaling Procedures

**When to Manually Scale:**
- Anticipated traffic spikes (marketing campaigns, events)
- Auto-scaling is insufficient for sudden load
- Preparing for maintenance on subset of nodes

**Pre-Scaling Checklist:**
- [ ] Review current capacity and utilization
- [ ] Calculate required capacity
- [ ] Verify budget approval for cost increase
- [ ] Update monitoring thresholds if needed

**Scaling Commands:**

```bash
# Scale EKS deployment
kubectl scale deployment/<name> -n production --replicas=10

# Scale EKS node group
aws eks update-nodegroup-config \
  --cluster-name rideflow-eks-prod \
  --nodegroup-name rideflow-nodes-prod \
  --scaling-config desiredSize=10

# Verify scaling
kubectl get pods -n production -w
kubectl get nodes -w
```

### 9.5 Cost-Aware Scaling

**Spot Instance Configuration:**
```bash
# Configure mixed instance types for cost optimization
aws eks update-nodegroup-config \
  --cluster-name rideflow-eks-prod \
  --nodegroup-name rideflow-spot-nodes-prod \
  --scaling-config minSize=0,maxSize=10,desiredSize=2
```

**Scheduled Scaling:**
```bash
# Scale up before expected peak hours
aws autoscaling put-scheduled-action \
  --auto-scaling-group-name rideflow-eks-asg \
  --scheduled-action-name scale-up-morning \
  --recurrence "0 8 * * 1-5" \
  --desired-capacity 10

# Scale down after peak hours
aws autoscaling put-scheduled-action \
  --auto-scaling-group-name rideflow-eks-asg \
  --scheduled-action-name scale-down-evening \
  --recurrence "0 22 * * 1-5" \
  --desired-capacity 5
```

---

## 10. Maintenance Windows

### 10.1 Scheduled Maintenance Windows

| Maintenance Type | Window (UTC) | Frequency | Notification Lead Time |
|------------------|--------------|-----------|----------------------|
| RDS Patching | Sunday 03:00-05:00 | Monthly | 72 hours |
| EKS Upgrades | Saturday 02:00-06:00 | Quarterly | 2 weeks |
| Security Patches | As needed | Critical: Immediate | ASAP |
| ElastiCache | Sunday 04:00-05:00 | Monthly | 72 hours |
| Infrastructure Updates | Saturday 00:00-04:00 | Bi-weekly | 1 week |

### 10.2 Maintenance Communication Plan

**Notification Timeline:**
- **2 weeks before:** Major upgrades (EKS, RDS major version)
- **1 week before:** Standard maintenance
- **72 hours before:** Minor patches
- **24 hours before:** Reminder
- **Start of window:** Maintenance beginning
- **End of window:** Maintenance complete or extended

**Communication Channels:**
| Audience | Channel | Template |
|----------|---------|----------|
| Internal Teams | Slack #maintenance | Technical details |
| Stakeholders | Email | Business impact summary |
| Customers | Status Page | Service impact and timing |

### 10.3 Maintenance Notification Templates

**Pre-Maintenance (1 week):**
```
Subject: [SCHEDULED MAINTENANCE] RideFlow Infrastructure - {Date}

Dear Team,

Scheduled maintenance is planned for our production infrastructure.

Date: {Date}
Time: {Start Time} - {End Time} UTC
Duration: {X} hours
Impact: {Description of impact}

Affected Services:
- {Service 1}
- {Service 2}

Actions Required:
- {Any actions needed from teams}

Maintenance Plan:
1. {Step 1}
2. {Step 2}
3. {Step 3}

Rollback Plan:
- {Rollback procedure summary}

Contact:
- Primary: {Name} - {Contact}
- Secondary: {Name} - {Contact}

Please acknowledge receipt of this notification.
```

**Start of Maintenance:**
```
Subject: [MAINTENANCE STARTED] RideFlow Infrastructure

Maintenance has begun as scheduled.

Start Time: {Actual Start Time} UTC
Expected End: {Expected End Time} UTC

Current Status: {In Progress / Phase X of Y}

Updates will be provided every {X} minutes.

Next Update: {Time}
```

**Completion:**
```
Subject: [MAINTENANCE COMPLETE] RideFlow Infrastructure

Maintenance has been completed successfully.

Start Time: {Start Time} UTC
End Time: {End Time} UTC
Total Duration: {Duration}

Summary of Changes:
- {Change 1}
- {Change 2}

Verification:
- All services are operational
- Health checks passing
- No errors in monitoring

Post-Maintenance Contact:
If you observe any issues, please contact {On-Call Team}.
```

### 10.4 Emergency Maintenance Procedures

**Criteria for Emergency Maintenance:**
- Critical security vulnerability
- Data integrity issues
- Complete service outage
- Regulatory compliance requirement

**Emergency Maintenance Process:**
1. **Approval:** VP Engineering or Security Director
2. **Notification:** Immediate to all stakeholders
3. **Execution:** Follow runbook with senior engineer oversight
4. **Communication:** Updates every 15 minutes
5. **Post-Mortem:** Required within 48 hours

### 10.5 Maintenance Runbook

**Pre-Maintenance:**
```bash
# 1. Verify backup status
aws rds describe-db-snapshots \
  --db-instance-identifier rideflow-prod-postgres \
  --query 'DBSnapshots[-1].[DBSnapshotIdentifier,SnapshotCreateTime,Status]'

# 2. Create fresh backup
aws rds create-db-snapshot \
  --db-instance-identifier rideflow-prod-postgres \
  --db-snapshot-identifier pre-maintenance-$(date +%Y%m%d-%H%M%S)

# 3. Document current state
kubectl get pods -n production -o wide > pre-maintenance-pods.txt
kubectl get nodes -o wide > pre-maintenance-nodes.txt

# 4. Enable maintenance mode (if applicable)
kubectl apply -f k8s/maintenance-mode.yaml
```

**During Maintenance:**
```bash
# Monitor progress
watch -n 10 'kubectl get pods -n production | head -20'

# Check CloudWatch for anomalies
aws cloudwatch get-metric-statistics \
  --namespace AWS/RDS \
  --metric-name CPUUtilization \
  --start-time $(date -u -d '30 minutes ago' +%Y-%m-%dT%H:%M:%SZ) \
  --end-time $(date -u +%Y-%m-%dT%H:%M:%SZ) \
  --period 60 \
  --statistics Average \
  --dimensions Name=DBInstanceIdentifier,Value=rideflow-prod-postgres
```

**Post-Maintenance:**
```bash
# 1. Verify services
kubectl get pods -n production
kubectl get nodes

# 2. Run health checks
curl -s https://api.rideflow.com/health | jq

# 3. Verify database connectivity
psql -h <rds-endpoint> -U rideflow -d rideflow_prod -c "SELECT 1"

# 4. Check application logs for errors
kubectl logs -l app=api-gateway -n production --since=5m | grep -i error

# 5. Disable maintenance mode
kubectl delete -f k8s/maintenance-mode.yaml

# 6. Verify traffic flowing normally
watch -n 5 'kubectl top pods -n production | head -10'
```

---

## Appendix A: Quick Reference Commands

### AWS CLI Commands

```bash
# EKS
aws eks describe-cluster --name rideflow-eks-prod
aws eks list-nodegroups --cluster-name rideflow-eks-prod

# RDS
aws rds describe-db-instances --db-instance-identifier rideflow-prod-postgres
aws rds describe-db-snapshots --db-instance-identifier rideflow-prod-postgres

# ElastiCache
aws elasticache describe-cache-clusters --cache-cluster-id rideflow-prod-redis

# CloudWatch
aws cloudwatch describe-alarms --alarm-names "rideflow-prod-cpu-high"

# CodePipeline
aws codepipeline get-pipeline-state --name rideflow-pipeline-prod
```

### Kubectl Commands

```bash
# Cluster info
kubectl cluster-info
kubectl get nodes -o wide

# Pods
kubectl get pods -n production
kubectl describe pod <pod-name> -n production
kubectl logs <pod-name> -n production

# Deployments
kubectl get deployments -n production
kubectl rollout status deployment/<name> -n production
kubectl rollout history deployment/<name> -n production

# Services
kubectl get svc -n production
kubectl get endpoints -n production
```

---

## Appendix B: Contact Directory

| Team | Slack Channel | Email | On-Call |
|------|---------------|-------|---------|
| SRE | #sre-team | sre@rideflow.com | PagerDuty |
| Platform | #platform | platform@rideflow.com | PagerDuty |
| Database | #database | dba@rideflow.com | PagerDuty |
| Security | #security | security@rideflow.com | PagerDuty |
| DevOps | #devops | devops@rideflow.com | PagerDuty |

---

## Document History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | January 2026 | Operations Team | Initial operations documentation |
