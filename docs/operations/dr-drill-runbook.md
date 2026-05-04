# RideFlow — Disaster Recovery Drill Runbook

> Version 1.0 | Last updated: 2026-05-04
> Execute quarterly. Document results in docs/operations/dr-drill-results/

## Recovery Targets

| Metric | Target | Maximum |
|--------|--------|---------|
| RTO (Recovery Time Objective) | 15 minutes | 30 minutes |
| RPO (Recovery Point Objective) | 5 minutes | 15 minutes |
| MTTR (Mean Time to Recovery) | 10 minutes | 20 minutes |

## Pre-Drill Checklist

- [ ] Notify all on-call engineers of drill schedule
- [ ] Verify DR region (us-west-2) infrastructure is provisioned
- [ ] Confirm Aurora read replica is in sync (replication lag <1s)
- [ ] Verify S3 cross-region replication is current
- [ ] Prepare rollback procedure documentation
- [ ] Assign drill commander and scribe

## Drill Scenarios

### Scenario 1: Database Failover

**Simulated failure**: Primary Aurora PostgreSQL cluster becomes unavailable

**Steps**:
1. **T+0** — Verify current primary endpoint and connection count
   ```bash
   aws rds describe-db-clusters --db-cluster-identifier rideflow-production \
     --query 'DBClusters[0].Endpoint'
   ```

2. **T+1** — Initiate failover
   ```bash
   aws rds failover-db-cluster --db-cluster-identifier rideflow-production
   ```

3. **T+2** — Monitor failover progress
   ```bash
   aws rds describe-events --source-type db-cluster \
     --source-identifier rideflow-production --duration 10
   ```

4. **T+5** — Verify new primary endpoint is serving
   ```bash
   psql $DATABASE_URL -c "SELECT pg_is_in_recovery();"
   # Expected: f (false = primary)
   ```

5. **T+7** — Verify application connectivity
   ```bash
   curl -s https://api.rideflow.io/health | jq .status
   # Expected: "ok"
   ```

6. **T+10** �� Run data integrity check
   ```bash
   # Verify recent ride count matches pre-failover
   psql $DATABASE_URL -c "SELECT COUNT(*) FROM rides WHERE created_at > NOW() - INTERVAL '1 hour';"
   ```

**Success criteria**: All services reconnect within 5 minutes. Zero data loss.

---

### Scenario 2: Service Recovery (EKS Pod Failure)

**Simulated failure**: ride-service pods terminate unexpectedly

**Steps**:
1. **T+0** — Record current pod count and active rides
   ```bash
   kubectl get pods -n rideflow -l app=ride-service
   kubectl exec -it deploy/ride-service -n rideflow -- curl localhost:3004/health
   ```

2. **T+1** — Simulate failure (delete all ride-service pods)
   ```bash
   kubectl delete pods -n rideflow -l app=ride-service
   ```

3. **T+2** — Monitor recovery via HPA
   ```bash
   kubectl get pods -n rideflow -l app=ride-service -w
   ```

4. **T+3** — Verify readiness probe passes
   ```bash
   kubectl get pods -n rideflow -l app=ride-service -o jsonpath='{.items[*].status.conditions[?(@.type=="Ready")].status}'
   # Expected: True True (for 2 replicas)
   ```

5. **T+5** — Verify API Gateway routes to new pods
   ```bash
   curl -s https://api.rideflow.io/api/v1/rides/health
   ```

6. **T+7** — Verify in-flight rides recovered (check Kafka consumer lag)
   ```bash
   kubectl exec -it deploy/ride-service -n rideflow -- \
     curl localhost:3004/ready | jq .checks.kafka
   ```

**Success criteria**: New pods ready within 60s. No ride data lost. Consumer lag cleared within 2 minutes.

---

### Scenario 3: Redis Cache Failure

**Simulated failure**: ElastiCache Redis becomes unavailable

**Steps**:
1. **T+0** — Verify cache hit rate baseline
2. **T+1** — Simulate Redis unavailability (modify security group to block port 6379)
3. **T+3** — Verify services degrade gracefully (DB fallback, increased latency)
4. **T+5** — Monitor error rates (should stay under SLO threshold)
5. **T+7** — Restore Redis access (revert security group)
6. **T+10** ��� Verify cache warming and hit rates recovering

**Success criteria**: Services continue serving requests (degraded, not failed). Error rate stays below 5%. Recovery automatic once Redis returns.

---

### Scenario 4: Full Region Failover

**Simulated failure**: us-east-1 completely unavailable

**Steps**:
1. **T+0** — Verify us-west-2 DR infrastructure status
2. **T+2** — Update Route 53 health check to fail us-east-1
3. **T+5** — Promote Aurora read replica to primary in us-west-2
   ```bash
   aws rds promote-read-replica-db-cluster \
     --db-cluster-identifier rideflow-dr-west
   ```
4. **T+7** — Deploy services to us-west-2 EKS cluster
5. **T+10** — Update DNS to point to us-west-2 ALB
6. **T+15** — Verify all services operational in DR region
7. **T+20** — Run smoke tests against DR endpoint

**Success criteria**: Full service restoration in DR region within 30 minutes. Data loss within RPO target (15 minutes).

---

## Post-Drill Actions

1. **Document results**: Record actual RTO/RPO achieved for each scenario
2. **Log issues**: File tickets for any problems encountered
3. **Update runbook**: Revise procedures based on lessons learned
4. **Update contacts**: Verify escalation contacts are current
5. **Schedule next drill**: Quarterly cadence

## Results Template

```markdown
## DR Drill Results — [DATE]

**Drill Commander**: [Name]
**Participants**: [Names]

### Scenario 1: Database Failover
- **RTO Achieved**: X minutes (target: 15)
- **RPO Achieved**: X minutes (target: 5)
- **Data Loss**: None / X records
- **Issues**: [List any issues]
- **Status**: PASS / FAIL

### Scenario 2: Service Recovery
- **Recovery Time**: X seconds (target: 60s)
- **In-flight Rides Lost**: X (target: 0)
- **Status**: PASS / FAIL

### Scenario 3: Redis Failure
- **Graceful Degradation**: YES / NO
- **Error Rate During Outage**: X% (threshold: 5%)
- **Status**: PASS / FAIL

### Scenario 4: Region Failover
- **RTO Achieved**: X minutes (target: 30)
- **RPO Achieved**: X minutes (target: 15)
- **Status**: PASS / FAIL

### Action Items
1. [Action] — Owner: [Name] — Due: [Date]
```
