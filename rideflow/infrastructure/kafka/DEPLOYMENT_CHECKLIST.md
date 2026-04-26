# Kafka Deployment Checklist

Use this checklist to ensure proper Kafka topic initialization and deployment for RideFlow.

## Pre-Deployment

### Environment Setup
- [ ] Kafka cluster is running and accessible
- [ ] Zookeeper is healthy
- [ ] Network connectivity verified between services and Kafka
- [ ] Required environment variables configured in `.env`
  - [ ] `KAFKA_BROKER` (default: kafka:9092)
  - [ ] `REDIS_PASSWORD` (if using Redis)

### File Verification
- [ ] `init-topics.sh` is executable (`chmod +x`)
- [ ] `validate-topics.sh` is executable (`chmod +x`)
- [ ] Dockerfile exists at `docker/kafka-init/Dockerfile`
- [ ] All documentation files present

## Docker Compose Deployment

### Integration Steps
- [ ] Review `docker-compose-kafka-init.yml` service definitions
- [ ] Add `kafka-init` service to `docker-compose.yml`
- [ ] Add `redis` service to `docker-compose.yml` (if not present)
- [ ] Update volume definitions in docker-compose.yml:
  ```yaml
  volumes:
    redis_data:
      name: rideflow-redis-data
  ```

### Build & Deploy
- [ ] Build kafka-init image:
  ```bash
  docker-compose build kafka-init
  ```
- [ ] Start Kafka and dependencies:
  ```bash
  docker-compose up -d zookeeper kafka
  ```
- [ ] Wait for Kafka to be healthy:
  ```bash
  docker-compose ps kafka
  ```
- [ ] Run kafka-init:
  ```bash
  docker-compose up kafka-init
  ```
- [ ] Check kafka-init logs:
  ```bash
  docker-compose logs kafka-init
  ```

### Verification
- [ ] All 11 topics created successfully
- [ ] No errors in kafka-init logs
- [ ] Topics visible in Kafka:
  ```bash
  docker-compose exec kafka kafka-topics --bootstrap-server kafka:9092 --list
  ```
- [ ] Run validation script:
  ```bash
  docker-compose exec kafka /bin/bash -c "cd /tmp && cat infrastructure/kafka/validate-topics.sh | bash"
  ```

## Kubernetes Deployment

### Pre-requisites
- [ ] Strimzi Kafka Operator installed
- [ ] Kafka cluster created via Strimzi
- [ ] Namespace `rideflow` exists
- [ ] kubectl configured and authenticated

### Deployment Steps
- [ ] Apply topic ConfigMap:
  ```bash
  kubectl apply -f infrastructure/kafka/topics.yaml
  ```
- [ ] Wait for topics to be created:
  ```bash
  kubectl get kafkatopics -n rideflow -w
  ```
- [ ] Verify all topics are in Ready state:
  ```bash
  kubectl get kafkatopics -n rideflow
  ```

### Verification
- [ ] All 11 KafkaTopic resources created
- [ ] All topics show status: Ready
- [ ] No errors in Strimzi operator logs:
  ```bash
  kubectl logs -n kafka -l name=strimzi-topic-operator
  ```

## Topic Validation

### Automated Validation
- [ ] Run validation script successfully
- [ ] All topics pass partition count check
- [ ] All topics pass replication factor check
- [ ] All topics pass retention policy check
- [ ] No unexpected topics detected

### Manual Verification
For each topic, verify:

#### ride.requests
- [ ] Partitions: 6
- [ ] Replication: 3
- [ ] Retention: 604800000ms (7 days)
- [ ] min.insync.replicas: 2

#### ride.status
- [ ] Partitions: 6
- [ ] Replication: 3
- [ ] Retention: 604800000ms (7 days)
- [ ] min.insync.replicas: 2

#### driver.location
- [ ] Partitions: 12
- [ ] Replication: 3
- [ ] Retention: 604800000ms (7 days)
- [ ] Compression: snappy
- [ ] min.insync.replicas: 2

#### driver.status
- [ ] Partitions: 6
- [ ] Replication: 3
- [ ] Retention: 604800000ms (7 days)
- [ ] min.insync.replicas: 2

#### matching.events
- [ ] Partitions: 6
- [ ] Replication: 3
- [ ] Retention: 604800000ms (7 days)
- [ ] min.insync.replicas: 2

#### payment.events
- [ ] Partitions: 3
- [ ] Replication: 3
- [ ] Retention: 2592000000ms (30 days)
- [ ] min.insync.replicas: 2

#### notification.events
- [ ] Partitions: 6
- [ ] Replication: 3
- [ ] Retention: 604800000ms (7 days)
- [ ] min.insync.replicas: 2

#### safety.alerts
- [ ] Partitions: 3
- [ ] Replication: 3
- [ ] Retention: 2592000000ms (30 days)
- [ ] min.insync.replicas: 2

#### pooling.events
- [ ] Partitions: 6
- [ ] Replication: 3
- [ ] Retention: 604800000ms (7 days)
- [ ] min.insync.replicas: 2

#### sustainability.events
- [ ] Partitions: 3
- [ ] Replication: 3
- [ ] Retention: 2592000000ms (30 days)
- [ ] min.insync.replicas: 2

#### analytics.events
- [ ] Partitions: 6
- [ ] Replication: 3
- [ ] Retention: 2592000000ms (30 days)
- [ ] Compression: snappy
- [ ] min.insync.replicas: 2

## Service Integration

### Producer Configuration
For each service that produces to Kafka:
- [ ] Kafka client library installed (e.g., kafkajs)
- [ ] Connection configuration set:
  - [ ] brokers: ['kafka:9092']
  - [ ] clientId configured
- [ ] Producer options configured:
  - [ ] idempotent: true
  - [ ] acks: 'all'
  - [ ] retries: 3
  - [ ] compression: 'snappy' (for high-volume)
- [ ] Error handling implemented
- [ ] Logging configured

### Consumer Configuration
For each service that consumes from Kafka:
- [ ] Consumer group ID configured
- [ ] Topics subscribed correctly
- [ ] Consumer options configured:
  - [ ] autoCommit: false (for critical data)
  - [ ] sessionTimeout: 30000
  - [ ] heartbeatInterval: 3000
- [ ] Offset management strategy defined
- [ ] Error handling implemented
- [ ] Dead letter queue configured
- [ ] Idempotent processing implemented

## Monitoring Setup

### Metrics Collection
- [ ] Prometheus configured to scrape Kafka JMX metrics
- [ ] Kafka exporter deployed (if using)
- [ ] Consumer lag monitoring enabled
- [ ] Topic metrics being collected:
  - [ ] Messages per second
  - [ ] Bytes per second
  - [ ] Request latency
  - [ ] Under-replicated partitions

### Dashboards
- [ ] Grafana dashboards imported for:
  - [ ] Kafka cluster overview
  - [ ] Topic metrics
  - [ ] Consumer group lag
  - [ ] Producer performance

### Alerts
- [ ] Consumer lag alerts configured
- [ ] Under-replicated partition alerts
- [ ] Offline partition alerts
- [ ] High producer latency alerts
- [ ] Disk space alerts

## Testing

### Smoke Tests
- [ ] Produce test message to each topic:
  ```bash
  docker-compose exec kafka kafka-console-producer \
    --bootstrap-server kafka:9092 \
    --topic ride.requests
  ```
- [ ] Consume test message from each topic:
  ```bash
  docker-compose exec kafka kafka-console-consumer \
    --bootstrap-server kafka:9092 \
    --topic ride.requests \
    --from-beginning
  ```
- [ ] Verify message delivery and consumption

### Integration Tests
- [ ] End-to-end message flow tested
- [ ] Producer-consumer integration verified
- [ ] Error handling tested
- [ ] Idempotency verified
- [ ] Consumer group rebalancing tested

## Documentation

### Team Communication
- [ ] Deployment announcement sent to team
- [ ] Documentation links shared:
  - [ ] README.md
  - [ ] INTEGRATION_GUIDE.md
  - [ ] QUICK_REFERENCE.md
- [ ] Training session scheduled (if needed)
- [ ] Q&A session held

### Documentation Updates
- [ ] Service documentation updated with Kafka topics used
- [ ] Architecture diagrams updated
- [ ] Runbooks updated with Kafka operations
- [ ] Incident response procedures documented

## Post-Deployment

### Monitoring
- [ ] Monitor consumer lag for 24 hours
- [ ] Monitor topic throughput
- [ ] Monitor error rates
- [ ] Check disk usage trends
- [ ] Verify no under-replicated partitions

### Performance Tuning
- [ ] Review producer latency metrics
- [ ] Review consumer processing times
- [ ] Adjust batch sizes if needed
- [ ] Tune compression settings if needed
- [ ] Scale consumers if lag is high

### Backup & Recovery
- [ ] Topic configurations backed up
- [ ] MirrorMaker configured (if multi-datacenter)
- [ ] Disaster recovery plan documented
- [ ] Recovery procedures tested

## Sign-Off

### Deployment Sign-Off
- [ ] Topics validated successfully
- [ ] Services integrated and tested
- [ ] Monitoring operational
- [ ] Documentation complete
- [ ] Team trained

**Deployed by**: _______________
**Date**: _______________
**Approved by**: _______________
**Date**: _______________

## Rollback Plan

If issues are detected:

1. [ ] Document the issue
2. [ ] Stop affected services
3. [ ] Review kafka-init logs
4. [ ] Check topic configurations
5. [ ] If needed, delete topics:
   ```bash
   kafka-topics --bootstrap-server kafka:9092 --delete --topic <topic-name>
   ```
6. [ ] Re-run initialization with fixes
7. [ ] Restart services
8. [ ] Verify fix

## Notes

Use this section to document any deviations from the standard deployment, issues encountered, or specific configurations for your environment.

---
