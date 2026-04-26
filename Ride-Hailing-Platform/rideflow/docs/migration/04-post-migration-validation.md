# Post-Migration Validation & Monitoring

## Continuous Optimization Checklist

---

## 1. Immediate Validation (Day 1-3)

### 1.1 Infrastructure Health

```bash
# EKS Cluster Health
kubectl get nodes
kubectl get pods -A | grep -v Running

# RDS Health
aws rds describe-db-instances \
  --query 'DBInstances[*].[DBInstanceIdentifier,DBInstanceStatus]'

# ElastiCache Health
aws elasticache describe-cache-clusters \
  --query 'CacheClusters[*].[CacheClusterId,CacheClusterStatus]'
```

### 1.2 Application Health

| Check | Command | Expected |
|-------|---------|----------|
| API Gateway | `curl https://api.rideflow.io/health` | 200 OK |
| Auth Service | `curl https://api.rideflow.io/auth/health` | 200 OK |
| WebSocket | `wscat -c wss://api.rideflow.io/ws` | Connected |

### 1.3 Data Validation

```sql
-- Compare row counts
SELECT 'users', count(*) FROM users
UNION ALL
SELECT 'rides', count(*) FROM rides
UNION ALL
SELECT 'payments', count(*) FROM payments;
```

---

## 2. First Week Monitoring

### 2.1 CloudWatch Dashboards

Create dashboard with:

- **Compute Metrics**
  - EKS node count
  - Pod CPU/Memory utilization
  - Spot interruption rate

- **Database Metrics**
  - RDS connections
  - Query latency
  - IOPS consumption

- **Application Metrics**
  - Request rate
  - Error rate (5xx)
  - Latency (p50, p95, p99)

- **Cost Metrics**
  - Daily spend
  - Cost by service
  - Budget status

### 2.2 Alerting Configuration

| Alert | Threshold | Action |
|-------|-----------|--------|
| 5xx Error Rate | > 1% | Page on-call |
| p95 Latency | > 500ms | Slack notification |
| Pod Restarts | > 5/hour | Investigate |
| RDS CPU | > 80% | Consider scaling |
| Budget | > 80% | Finance notification |

### 2.3 Log Analysis

```bash
# Check for errors
aws logs filter-log-events \
  --log-group-name /rideflow/prod/application \
  --filter-pattern "ERROR" \
  --start-time $(date -d '1 hour ago' +%s000)
```

---

## 3. Cost Optimization (Week 2-4)

### 3.1 Right-Sizing Analysis

```bash
# Get rightsizing recommendations
aws ce get-rightsizing-recommendation \
  --service "Amazon Elastic Compute Cloud - Compute" \
  --configuration '{
    "RecommendationTarget": "SAME_INSTANCE_FAMILY",
    "BenefitsConsidered": true
  }'
```

### 3.2 Savings Plans Evaluation

After 2 weeks of stable usage:

```bash
# Get Compute Savings Plans recommendation
aws ce get-savings-plans-purchase-recommendation \
  --savings-plans-type COMPUTE_SP \
  --term-in-years ONE_YEAR \
  --payment-option NO_UPFRONT \
  --lookback-period-in-days FOURTEEN_DAYS
```

**Decision Matrix:**

| Utilization | Recommendation |
|-------------|----------------|
| < 50% baseline | Wait for more data |
| 50-70% baseline | Purchase 50% coverage |
| > 70% baseline | Purchase 70% coverage |

### 3.3 Reserved Instance Planning

For stable database workloads:

```bash
# Check RI recommendations
aws ce get-reservation-purchase-recommendation \
  --service "Amazon Relational Database Service" \
  --term-in-years ONE_YEAR \
  --payment-option NO_UPFRONT
```

### 3.4 Spot Instance Optimization

Review Karpenter provisioner performance:

```bash
kubectl get nodeclaims -o wide
kubectl get pods -o wide | grep spot
```

---

## 4. Monthly Reviews

### 4.1 Cost Review Template

```markdown
## Monthly Cost Review - [Month]

### Summary
- Total Spend: $X,XXX
- vs Budget: X%
- vs Last Month: +/-X%

### Top 5 Cost Drivers
1. EKS: $X,XXX (X%)
2. RDS: $X,XXX (X%)
3. NAT Gateway: $X,XXX (X%)
4. ElastiCache: $X,XXX (X%)
5. CloudWatch: $X,XXX (X%)

### Optimization Actions
- [ ] Action 1
- [ ] Action 2

### Recommendations for Next Month
- Consider purchasing X reserved capacity
- Right-size Y instances
```

### 4.2 Security Review

```bash
# Check Security Hub findings
aws securityhub get-findings \
  --filters '{"SeverityLabel":[{"Value":"CRITICAL","Comparison":"EQUALS"}]}'

# Review GuardDuty findings
aws guardduty list-findings \
  --detector-id <detector-id>
```

### 4.3 Compliance Check

- [ ] All resources have required tags
- [ ] No unencrypted resources
- [ ] IAM roles follow least privilege
- [ ] No public S3 buckets
- [ ] No overly permissive security groups

---

## 5. Quarterly Optimization

### 5.1 Architecture Review

- Review traffic patterns
- Evaluate serverless opportunities
- Consider multi-region requirements
- Assess caching effectiveness

### 5.2 Reserved Capacity Review

- Evaluate existing RI/SP coverage
- Check utilization reports
- Modify or exchange underutilized RIs
- Purchase additional capacity if needed

### 5.3 EOL/Deprecation Audit

```bash
# Run EOL scan
gh workflow run eol-scan.yml

# Review findings
gh run list --workflow=eol-scan.yml
```

---

## 6. Key Performance Indicators

### 6.1 Reliability KPIs

| KPI | Target | Current |
|-----|--------|---------|
| Availability | 99.9% | TBD |
| Error Rate | < 0.1% | TBD |
| p99 Latency | < 1s | TBD |
| MTTR | < 30 min | TBD |

### 6.2 Cost KPIs

| KPI | Target | Current |
|-----|--------|---------|
| Monthly Spend | < $3,000 | TBD |
| Cost per Request | < $0.0001 | TBD |
| RI/SP Coverage | > 70% | TBD |
| Waste Ratio | < 5% | TBD |

### 6.3 Performance KPIs

| KPI | Target | Current |
|-----|--------|---------|
| Deployment Frequency | Daily | TBD |
| Lead Time | < 1 hour | TBD |
| Change Failure Rate | < 5% | TBD |
| MTTR | < 1 hour | TBD |

---

## 7. Runbook Quick Reference

### Common Issues

| Issue | Diagnosis | Resolution |
|-------|-----------|------------|
| High latency | Check RDS CPU, ElastiCache | Scale up or add read replicas |
| Pod crashes | `kubectl describe pod` | Check logs, increase resources |
| Database connection errors | Check connection count | Increase max connections |
| Spot interruptions | Karpenter logs | Add more instance types |

### Emergency Procedures

1. **High Error Rate**
   ```bash
   # Check recent deployments
   kubectl rollout history deployment/api-gateway -n rideflow

   # Rollback if needed
   kubectl rollout undo deployment/api-gateway -n rideflow
   ```

2. **Database Issues**
   ```bash
   # Check RDS status
   aws rds describe-db-instances

   # Failover if needed
   aws rds reboot-db-instance \
     --db-instance-identifier rideflow-prod-postgres \
     --force-failover
   ```

3. **Karpenter Issues**
   ```bash
   # Check provisioner status
   kubectl describe provisioner default

   # Force node refresh
   kubectl delete nodes -l karpenter.sh/provisioner-name=default
   ```

---

## 8. Continuous Improvement

### Weekly Tasks

- [ ] Review CloudWatch alarms
- [ ] Check cost anomalies
- [ ] Verify backup completion
- [ ] Review security findings

### Monthly Tasks

- [ ] Generate cost report
- [ ] Review rightsizing recommendations
- [ ] Update documentation
- [ ] Conduct architecture review

### Quarterly Tasks

- [ ] Evaluate reserved capacity
- [ ] Run EOL audit
- [ ] Review security posture
- [ ] Update disaster recovery plan
