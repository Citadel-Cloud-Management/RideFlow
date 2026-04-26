# Disaster Recovery Drill Checklist

## Document Information

| Field | Value |
|-------|-------|
| Version | 1.0 |
| Last Updated | 2025-01-05 |
| Owner | Platform Engineering Team |
| Review Cycle | Monthly |
| Classification | Internal - Operational |
| SRE Finding | SRE-002 - Increased DR drill frequency |

---

## Purpose

This checklist ensures consistent and thorough execution of DR drills. All drills must be documented and results reported to stakeholders within 24 hours of completion.

---

## Drill Schedule

### Monthly Drill Calendar

| Month | Week | Drill Type | Duration | Lead |
|-------|------|-----------|----------|------|
| January | Week 2 | Tabletop Exercise | 2 hours | DR Lead |
| February | Week 2 | Component Failover (Database) | 4 hours | DBA Lead |
| March | Week 2 | Tabletop Exercise | 2 hours | DR Lead |
| April | Week 2 | Component Failover (Cache) | 4 hours | Platform Lead |
| May | Week 2 | Tabletop Exercise | 2 hours | DR Lead |
| June | Week 2 | Full DR Test | 8 hours | DR Lead |
| July | Week 2 | Tabletop Exercise | 2 hours | DR Lead |
| August | Week 2 | Component Failover (Database) | 4 hours | DBA Lead |
| September | Week 2 | Tabletop Exercise | 2 hours | DR Lead |
| October | Week 2 | Component Failover (Queue) | 4 hours | Platform Lead |
| November | Week 2 | Tabletop Exercise | 2 hours | DR Lead |
| December | Week 2 | Full DR Test | 8 hours | DR Lead |

### Drill Types

1. **Tabletop Exercise** (Monthly)
   - Discussion-based walkthrough
   - No actual system changes
   - Focus on process and communication

2. **Component Failover** (Quarterly)
   - Database failover drill
   - Cache failover drill
   - Message queue failover drill

3. **Full DR Test** (Bi-annually)
   - Complete region failover
   - All services included
   - Real traffic handling

---

## Pre-Drill Checklist

### 1 Week Before Drill

- [ ] **Schedule confirmation**
  - [ ] Confirm date and time with all participants
  - [ ] Send calendar invites to all team members
  - [ ] Reserve war room (physical or virtual)
  - [ ] Notify NOC of planned drill

- [ ] **Communication preparation**
  - [ ] Draft stakeholder notification
  - [ ] Prepare status page update template
  - [ ] Review escalation procedures
  - [ ] Verify contact information is current

- [ ] **Technical preparation**
  - [ ] Review latest runbook version
  - [ ] Verify DR infrastructure is healthy
  - [ ] Check replication lag metrics
  - [ ] Validate backup status

### 1 Day Before Drill

- [ ] **Final checks**
  - [ ] Confirm all participants availability
  - [ ] Verify communication channels are working
  - [ ] Test monitoring dashboard access
  - [ ] Review any recent changes to infrastructure

- [ ] **Documentation ready**
  - [ ] Print/prepare runbook copies
  - [ ] Prepare drill log template
  - [ ] Set up shared document for notes
  - [ ] Prepare timeline tracking sheet

### Day of Drill (Pre-Start)

- [ ] **Environment verification**
  - [ ] Current production health status: GREEN/YELLOW/RED
  - [ ] Active incidents: YES/NO
  - [ ] Replication lag: ______ seconds
  - [ ] Last backup timestamp: ______________

- [ ] **Team readiness**
  - [ ] All participants present: YES/NO
  - [ ] Communication channel confirmed
  - [ ] Roles assigned and understood
  - [ ] Go/No-Go decision made

---

## Drill Execution Checklist

### Tabletop Exercise

#### Introduction (10 minutes)
- [ ] Welcome and introductions
- [ ] Review objectives
- [ ] Explain scenario
- [ ] Assign roles

#### Scenario Walkthrough (60-90 minutes)
- [ ] Present disaster scenario
- [ ] Walk through detection phase
- [ ] Discuss initial assessment
- [ ] Review failover decision criteria
- [ ] Walk through failover procedures
- [ ] Discuss validation steps
- [ ] Review communication plan
- [ ] Discuss failback considerations

#### Debrief (30 minutes)
- [ ] Identify gaps in procedures
- [ ] Document improvement opportunities
- [ ] Assign action items
- [ ] Schedule follow-up if needed

---

### Component Failover Drill

#### Phase 1: Preparation (30 minutes)
- [ ] Verify component health
- [ ] Check replication status
- [ ] Confirm rollback plan
- [ ] Start timeline recording
- [ ] Notify stakeholders: drill starting

#### Phase 2: Failover Execution

##### Database Failover
- [ ] Record current primary endpoint
- [ ] Record current replica lag
- [ ] Initiate failover command
- [ ] Monitor failover progress
- [ ] Record time to failover complete
- [ ] Verify new primary accepting writes
- [ ] Update connection strings (if required)
- [ ] Verify application connectivity

##### Cache Failover
- [ ] Record current cache endpoint
- [ ] Verify cache cluster health
- [ ] Initiate failover
- [ ] Monitor cache availability
- [ ] Verify application reconnection
- [ ] Check session handling
- [ ] Validate cache hit rates

##### Queue Failover
- [ ] Record current queue endpoint
- [ ] Check message backlog
- [ ] Initiate geo-failover
- [ ] Monitor queue availability
- [ ] Verify message processing
- [ ] Check for message loss
- [ ] Validate producer/consumer connections

#### Phase 3: Validation (30 minutes)
- [ ] Run health checks on all services
- [ ] Verify data integrity
- [ ] Check error rates
- [ ] Validate monitoring alerts
- [ ] Confirm external integrations

#### Phase 4: Failback (30 minutes)
- [ ] Plan failback timing
- [ ] Execute failback procedure
- [ ] Verify original configuration
- [ ] Confirm service stability
- [ ] Clear any test data

#### Phase 5: Documentation (30 minutes)
- [ ] Complete drill report
- [ ] Document any issues
- [ ] Record metrics
- [ ] Create action items

---

### Full DR Drill

#### Pre-Drill (1 hour before)

- [ ] **Final Go/No-Go Decision**
  - [ ] Production health confirmed
  - [ ] All team members available
  - [ ] Rollback plan verified
  - [ ] Stakeholders notified

- [ ] **Recording Setup**
  - [ ] Start timeline recording
  - [ ] Begin screen recording (optional)
  - [ ] Assign note-taker
  - [ ] Open monitoring dashboards

#### Phase 1: Declaration (0-5 minutes)

- [ ] Announce drill start
- [ ] Record start timestamp: ______________
- [ ] Simulate primary region failure
- [ ] Verify failure detection
- [ ] Record detection time: ______________

#### Phase 2: Assessment (5-10 minutes)

- [ ] Check primary region status
- [ ] Verify DR region health
- [ ] Check replication status
- [ ] Record replication lag: ______ seconds
- [ ] Make failover decision
- [ ] Record decision time: ______________

#### Phase 3: Database Failover (10-25 minutes)

- [ ] Promote DR database replica
  - [ ] Command executed: ______________
  - [ ] Start time: ______________
- [ ] Wait for promotion complete
- [ ] Record completion time: ______________
- [ ] Verify database is writable
- [ ] Test write operation: SUCCESS/FAIL
- [ ] Update application secrets
- [ ] Document any data loss

#### Phase 4: Cache & Queue Failover (25-40 minutes)

- [ ] Verify DR Redis cluster
  - [ ] Ping test: SUCCESS/FAIL
  - [ ] Cluster state: ______________
- [ ] Execute Service Bus failover (if applicable)
  - [ ] Failover command: ______________
  - [ ] Completion time: ______________
- [ ] Update connection configurations
- [ ] Verify queue message flow

#### Phase 5: Application Failover (40-70 minutes)

- [ ] Scale up DR cluster
  - [ ] Node count before: ______
  - [ ] Node count after: ______
- [ ] Deploy production configuration
- [ ] Scale critical services
  - [ ] api-gateway replicas: ______
  - [ ] auth-service replicas: ______
  - [ ] ride-service replicas: ______
  - [ ] payment-service replicas: ______
  - [ ] matching-service replicas: ______
- [ ] Wait for pods ready
  - [ ] Start time: ______________
  - [ ] Ready time: ______________
- [ ] Run health checks
  - [ ] api-gateway: PASS/FAIL
  - [ ] auth-service: PASS/FAIL
  - [ ] ride-service: PASS/FAIL
  - [ ] payment-service: PASS/FAIL
  - [ ] matching-service: PASS/FAIL

#### Phase 6: Traffic Switchover (70-85 minutes)

- [ ] Update Azure Front Door / DNS
  - [ ] Disable primary origin
  - [ ] Enable DR origin with priority 1
  - [ ] Command executed: ______________
- [ ] Purge CDN cache
- [ ] Verify external endpoint access
- [ ] Test: curl https://api.rideflow.io/health
  - [ ] Response: ______________
  - [ ] Latency: ______ ms

#### Phase 7: Validation (85-120 minutes)

- [ ] **Synthetic Tests**
  - [ ] User login: PASS/FAIL
  - [ ] Request ride: PASS/FAIL
  - [ ] Driver accept: PASS/FAIL
  - [ ] Payment processing: PASS/FAIL

- [ ] **External Integrations**
  - [ ] Payment gateway: CONNECTED/FAILED
  - [ ] Maps service: CONNECTED/FAILED
  - [ ] Push notifications: CONNECTED/FAILED
  - [ ] SMS gateway: CONNECTED/FAILED

- [ ] **Metrics Validation**
  - [ ] Error rate: ______ %
  - [ ] Latency p99: ______ ms
  - [ ] Requests/second: ______

#### Phase 8: Failback (After validation)

- [ ] Confirm DR stability (minimum 30 minutes)
- [ ] Plan failback window
- [ ] Execute failback procedure
- [ ] Re-establish replication
- [ ] Restore normal configuration
- [ ] Verify primary region operational

#### Phase 9: Completion

- [ ] Record drill end time: ______________
- [ ] Calculate total duration: ______ minutes
- [ ] Announce drill complete
- [ ] Notify stakeholders

---

## Post-Drill Checklist

### Immediate (Within 1 hour)

- [ ] Verify all systems returned to normal
- [ ] Confirm monitoring alerts resolved
- [ ] Check for any lingering issues
- [ ] Send completion notification to stakeholders

### Same Day

- [ ] Complete drill metrics
- [ ] Draft preliminary findings
- [ ] Schedule debrief meeting
- [ ] Archive drill recordings/logs

### Within 24 Hours

- [ ] Complete drill report
- [ ] Submit metrics to SRE dashboard
- [ ] Create tickets for action items
- [ ] Send report to stakeholders

### Within 1 Week

- [ ] Conduct debrief meeting
- [ ] Update runbooks based on findings
- [ ] Assign owners to action items
- [ ] Schedule follow-up for action items
- [ ] Update drill calendar if needed

---

## Drill Metrics Template

### RTO/RPO Metrics

| Metric | Target | Achieved | Pass/Fail |
|--------|--------|----------|-----------|
| Time to detect failure | 5 min | ______ min | |
| Time to decision | 5 min | ______ min | |
| Database failover | 15 min | ______ min | |
| Application failover | 15 min | ______ min | |
| Traffic switchover | 5 min | ______ min | |
| Total RTO | 45 min | ______ min | |
| Data loss (RPO) | 5 min | ______ min | |

### Service Availability During Drill

| Service | Downtime | Acceptable | Pass/Fail |
|---------|----------|------------|-----------|
| API Gateway | ______ min | 15 min | |
| Auth Service | ______ min | 15 min | |
| Ride Service | ______ min | 15 min | |
| Payment Service | ______ min | 15 min | |
| Matching Service | ______ min | 30 min | |
| Notification Service | ______ min | 30 min | |

### Issues Encountered

| # | Issue Description | Severity | Resolution | Action Required |
|---|-------------------|----------|------------|-----------------|
| 1 | | | | |
| 2 | | | | |
| 3 | | | | |

---

## Drill Report Template

```markdown
# DR Drill Report

## Summary
- **Date**: YYYY-MM-DD
- **Type**: [Tabletop/Component/Full]
- **Duration**: X hours
- **Result**: PASS/FAIL
- **Lead**: [Name]

## Participants
- [Name] - [Role]
- [Name] - [Role]

## Executive Summary
[2-3 sentence summary of drill outcome]

## Metrics

### RTO Achievement
- Target: 45 minutes
- Achieved: XX minutes
- Status: PASS/FAIL

### RPO Achievement
- Target: 5 minutes
- Achieved: XX minutes
- Status: PASS/FAIL

## Timeline
| Time | Event |
|------|-------|
| HH:MM | Drill started |
| HH:MM | ... |
| HH:MM | Drill completed |

## Issues Encountered
1. [Issue description]
   - Impact: [Description]
   - Resolution: [How it was resolved]
   - Action Item: [Required follow-up]

## Lessons Learned
1. [Key learning]
2. [Key learning]

## Action Items
| Item | Owner | Due Date | Priority |
|------|-------|----------|----------|
| | | | |

## Recommendations
1. [Recommendation]
2. [Recommendation]

## Next Steps
- Schedule next drill: [Date]
- Follow-up meeting: [Date]
```

---

## Escalation During Drill

### If Drill Causes Production Impact

1. **Immediately pause drill**
2. **Announce**: "Drill paused - production impact detected"
3. **Focus**: Fix production issue first
4. **Record**: Document what happened
5. **Decide**: Continue drill or abort
6. **Resume/Abort**: Based on production stability

### If Real Incident Occurs During Drill

1. **Stop drill immediately**
2. **Announce**: "Drill aborted - real incident"
3. **Transition**: Switch to incident response
4. **Record**: Note drill was interrupted
5. **Reschedule**: Plan new drill date

---

## Contacts

| Role | Name | Email | Phone |
|------|------|-------|-------|
| DR Lead | | @rideflow.io | |
| DBA Lead | | @rideflow.io | |
| Platform Lead | | @rideflow.io | |
| NOC | | noc@rideflow.io | +1-888-743-3357 |
| VP Engineering | | @rideflow.io | |

---

## Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2025-01-05 | Platform Team | Initial version - SRE-002 implementation |
