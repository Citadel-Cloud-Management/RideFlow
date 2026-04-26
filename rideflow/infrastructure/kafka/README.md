# RideFlow Kafka Topics Documentation

This directory contains Kafka topic configurations and initialization scripts for the RideFlow ride-sharing platform.

## Table of Contents

- [Overview](#overview)
- [Topic Architecture](#topic-architecture)
- [Topic Definitions](#topic-definitions)
- [Partition Strategy](#partition-strategy)
- [Consumer Groups](#consumer-groups)
- [Deployment](#deployment)
- [Monitoring](#monitoring)
- [Best Practices](#best-practices)

## Overview

RideFlow uses Apache Kafka as the primary event streaming platform for real-time data processing and inter-service communication. The platform leverages Kafka's distributed architecture to handle high-throughput event streams across multiple domains.

### Key Features

- **High Availability**: 3x replication factor for all topics
- **Data Durability**: Minimum in-sync replicas (min.insync.replicas=2)
- **Optimized Throughput**: Partitioning strategy based on traffic patterns
- **Data Retention**: Topic-specific retention policies (7-30 days)
- **Compression**: Snappy compression for high-volume topics

## Topic Architecture

### Domain-Driven Design

Topics are organized by business domain to support microservices architecture:

1. **Ride Domain** - Core ride lifecycle events
2. **Driver Domain** - Driver availability and location tracking
3. **Matching Domain** - Ride-driver matching algorithms
4. **Payment Domain** - Financial transactions
5. **Notification Domain** - Multi-channel notifications
6. **Safety Domain** - Security and emergency events
7. **Pooling Domain** - Shared ride coordination
8. **Sustainability Domain** - Environmental metrics
9. **Analytics Domain** - Data warehouse events

## Topic Definitions

### Ride Topics

#### `ride.requests`
- **Partitions**: 6
- **Replication**: 3
- **Retention**: 7 days
- **Purpose**: Ride requests initiated by riders
- **Key**: `rider_id`
- **Schema**:
  ```json
  {
    "ride_id": "string",
    "rider_id": "string",
    "pickup_location": {"lat": "float", "lng": "float"},
    "dropoff_location": {"lat": "float", "lng": "float"},
    "ride_type": "string",
    "requested_at": "timestamp",
    "estimated_fare": "decimal"
  }
  ```

#### `ride.status`
- **Partitions**: 6
- **Replication**: 3
- **Retention**: 7 days
- **Purpose**: Ride status updates throughout lifecycle
- **Key**: `ride_id`
- **Statuses**: REQUESTED, MATCHED, ACCEPTED, STARTED, COMPLETED, CANCELLED
- **Schema**:
  ```json
  {
    "ride_id": "string",
    "status": "string",
    "previous_status": "string",
    "rider_id": "string",
    "driver_id": "string",
    "timestamp": "timestamp",
    "metadata": "object"
  }
  ```

### Driver Topics

#### `driver.location`
- **Partitions**: 12 (highest throughput)
- **Replication**: 3
- **Retention**: 7 days
- **Compression**: Snappy
- **Purpose**: Real-time GPS location updates from active drivers
- **Key**: `driver_id`
- **Update Frequency**: Every 5-10 seconds
- **Schema**:
  ```json
  {
    "driver_id": "string",
    "location": {"lat": "float", "lng": "float"},
    "heading": "float",
    "speed": "float",
    "accuracy": "float",
    "timestamp": "timestamp",
    "ride_id": "string|null"
  }
  ```

#### `driver.status`
- **Partitions**: 6
- **Replication**: 3
- **Retention**: 7 days
- **Purpose**: Driver availability status changes
- **Key**: `driver_id`
- **Statuses**: AVAILABLE, BUSY, OFFLINE, ON_BREAK
- **Schema**:
  ```json
  {
    "driver_id": "string",
    "status": "string",
    "previous_status": "string",
    "location": {"lat": "float", "lng": "float"},
    "timestamp": "timestamp",
    "reason": "string|null"
  }
  ```

### Matching Topics

#### `matching.events`
- **Partitions**: 6
- **Replication**: 3
- **Retention**: 7 days
- **Purpose**: Ride-driver matching algorithm events
- **Key**: `ride_id`
- **Event Types**: MATCH_FOUND, MATCH_ACCEPTED, MATCH_REJECTED, MATCH_TIMEOUT
- **Schema**:
  ```json
  {
    "ride_id": "string",
    "driver_id": "string",
    "event_type": "string",
    "match_score": "float",
    "eta_seconds": "integer",
    "distance_meters": "float",
    "timestamp": "timestamp",
    "algorithm_version": "string"
  }
  ```

### Payment Topics

#### `payment.events`
- **Partitions**: 3
- **Replication**: 3
- **Retention**: 30 days (compliance requirement)
- **Purpose**: Payment transaction lifecycle events
- **Key**: `payment_id`
- **Event Types**: INITIATED, AUTHORIZED, CAPTURED, FAILED, REFUNDED, DISPUTED
- **Schema**:
  ```json
  {
    "payment_id": "string",
    "ride_id": "string",
    "rider_id": "string",
    "driver_id": "string",
    "amount": "decimal",
    "currency": "string",
    "payment_method": "string",
    "event_type": "string",
    "timestamp": "timestamp",
    "provider": "string",
    "provider_transaction_id": "string"
  }
  ```

### Notification Topics

#### `notification.events`
- **Partitions**: 6
- **Replication**: 3
- **Retention**: 7 days
- **Purpose**: Multi-channel notification events (push, SMS, email)
- **Key**: `user_id`
- **Channels**: PUSH, SMS, EMAIL, IN_APP
- **Schema**:
  ```json
  {
    "notification_id": "string",
    "user_id": "string",
    "channel": "string",
    "template": "string",
    "priority": "string",
    "data": "object",
    "scheduled_at": "timestamp|null",
    "sent_at": "timestamp|null",
    "status": "string"
  }
  ```

### Safety Topics

#### `safety.alerts`
- **Partitions**: 3
- **Replication**: 3
- **Retention**: 30 days (compliance requirement)
- **Purpose**: Safety and security alert events
- **Key**: `ride_id`
- **Alert Types**: EMERGENCY, SOS, ROUTE_DEVIATION, SPEEDING, UNSAFE_BEHAVIOR
- **Priority**: CRITICAL, HIGH, MEDIUM, LOW
- **Schema**:
  ```json
  {
    "alert_id": "string",
    "ride_id": "string",
    "driver_id": "string",
    "rider_id": "string",
    "alert_type": "string",
    "priority": "string",
    "location": {"lat": "float", "lng": "float"},
    "description": "string",
    "timestamp": "timestamp",
    "resolved": "boolean",
    "resolved_at": "timestamp|null"
  }
  ```

### Pooling Topics

#### `pooling.events`
- **Partitions**: 6
- **Replication**: 3
- **Retention**: 7 days
- **Purpose**: Ride pooling and shared ride coordination
- **Key**: `pool_id`
- **Event Types**: POOL_CREATED, RIDER_ADDED, RIDER_DROPPED, ROUTE_OPTIMIZED, POOL_COMPLETED
- **Schema**:
  ```json
  {
    "pool_id": "string",
    "event_type": "string",
    "driver_id": "string",
    "rider_ids": ["string"],
    "route": ["object"],
    "total_distance": "float",
    "estimated_duration": "integer",
    "timestamp": "timestamp"
  }
  ```

### Sustainability Topics

#### `sustainability.events`
- **Partitions**: 3
- **Replication**: 3
- **Retention**: 30 days
- **Purpose**: Carbon footprint and environmental impact metrics
- **Key**: `ride_id`
- **Schema**:
  ```json
  {
    "ride_id": "string",
    "driver_id": "string",
    "rider_id": "string",
    "vehicle_type": "string",
    "distance_km": "float",
    "carbon_saved_kg": "float",
    "is_ev": "boolean",
    "is_pooled": "boolean",
    "timestamp": "timestamp"
  }
  ```

### Analytics Topics

#### `analytics.events`
- **Partitions**: 6
- **Replication**: 3
- **Retention**: 30 days
- **Compression**: Snappy
- **Purpose**: Data warehouse and analytics pipeline events
- **Key**: `entity_type` (ride, driver, payment, etc.)
- **Schema**:
  ```json
  {
    "event_id": "string",
    "event_type": "string",
    "entity_type": "string",
    "entity_id": "string",
    "data": "object",
    "timestamp": "timestamp",
    "region": "string",
    "version": "string"
  }
  ```

## Partition Strategy

### Partitioning Rationale

Partitions are allocated based on expected throughput and parallelization requirements:

- **12 Partitions**: `driver.location` - Highest throughput (location updates every 5-10s)
- **6 Partitions**: Standard topics with moderate to high throughput
- **3 Partitions**: Lower throughput topics (payments, safety, sustainability)

### Partition Key Selection

| Topic | Key | Rationale |
|-------|-----|-----------|
| `ride.requests` | `rider_id` | Ensures all requests from a rider are ordered |
| `ride.status` | `ride_id` | Maintains ride lifecycle ordering |
| `driver.location` | `driver_id` | Groups all locations per driver |
| `driver.status` | `driver_id` | Maintains driver state consistency |
| `matching.events` | `ride_id` | Tracks matching attempts per ride |
| `payment.events` | `payment_id` | Ensures payment event ordering |
| `notification.events` | `user_id` | Groups notifications per user |
| `safety.alerts` | `ride_id` | Associates alerts with rides |
| `pooling.events` | `pool_id` | Maintains pool state consistency |
| `sustainability.events` | `ride_id` | Links metrics to rides |
| `analytics.events` | `entity_type` | Distributes load by entity type |

### Scaling Considerations

- **Current Setup**: Optimized for single broker development/testing
- **Production**: Increase replication factor to 3 across multiple brokers
- **High Traffic**: Consider increasing partitions for `driver.location` to 24 or 48
- **Regional**: Partition by region for geo-distributed deployments

## Consumer Groups

### Naming Conventions

Consumer groups follow this pattern:
```
{service-name}-{topic-domain}-{consumer-purpose}
```

Examples:
- `matching-service-ride-requests-processor`
- `notification-service-ride-status-notifier`
- `analytics-service-all-events-collector`

### Consumer Group Configuration

#### Ride Service Consumers

```yaml
ride-service-ride-status-updater:
  topics: [ride.status]
  group.id: ride-service-ride-status-updater
  auto.offset.reset: earliest
  enable.auto.commit: false
  max.poll.records: 100

ride-service-payment-processor:
  topics: [payment.events]
  group.id: ride-service-payment-processor
  auto.offset.reset: earliest
  enable.auto.commit: false
```

#### Matching Service Consumers

```yaml
matching-service-ride-requests-matcher:
  topics: [ride.requests]
  group.id: matching-service-ride-requests-matcher
  auto.offset.reset: latest
  enable.auto.commit: false
  max.poll.records: 50

matching-service-driver-location-tracker:
  topics: [driver.location]
  group.id: matching-service-driver-location-tracker
  auto.offset.reset: latest
  enable.auto.commit: true
  max.poll.records: 500
```

#### Notification Service Consumers

```yaml
notification-service-multi-topic-consumer:
  topics: [ride.status, payment.events, safety.alerts]
  group.id: notification-service-multi-topic-consumer
  auto.offset.reset: earliest
  enable.auto.commit: false
```

#### Analytics Service Consumers

```yaml
analytics-service-all-events-warehouse:
  topics: [analytics.events]
  group.id: analytics-service-all-events-warehouse
  auto.offset.reset: earliest
  enable.auto.commit: false
  max.poll.records: 1000
```

### Consumer Best Practices

1. **Idempotency**: Always implement idempotent consumers
2. **Manual Commits**: Use manual offset commits for critical data
3. **Error Handling**: Implement dead letter queues for failed messages
4. **Rebalancing**: Configure `session.timeout.ms` and `max.poll.interval.ms` appropriately
5. **Monitoring**: Track consumer lag for all groups

## Deployment

### Docker Compose

The `init-topics.sh` script automatically creates all topics when the `kafka-init` service starts:

```bash
docker-compose up kafka-init
```

### Manual Topic Creation

```bash
# Source the initialization script
./infrastructure/kafka/init-topics.sh
```

### Kubernetes with Strimzi Operator

Apply the Strimzi KafkaTopic resources:

```bash
kubectl apply -f infrastructure/kafka/topics.yaml
```

### Topic Validation

Verify topics were created successfully:

```bash
# List all topics
kafka-topics --bootstrap-server kafka:9092 --list

# Describe specific topic
kafka-topics --bootstrap-server kafka:9092 --describe --topic ride.requests

# Check topic configurations
kafka-configs --bootstrap-server kafka:9092 \
  --entity-type topics \
  --entity-name ride.requests \
  --describe
```

## Monitoring

### Key Metrics

Monitor these metrics for each topic:

1. **Throughput Metrics**
   - Messages per second (in/out)
   - Bytes per second (in/out)
   - Request rate

2. **Performance Metrics**
   - Producer request latency
   - Consumer lag
   - Fetch latency

3. **Health Metrics**
   - Under-replicated partitions
   - Offline partitions
   - ISR (In-Sync Replicas) count

4. **Consumer Group Metrics**
   - Consumer lag per partition
   - Commit rate
   - Rebalance rate

### Monitoring Tools

- **Prometheus**: Scrape Kafka JMX metrics
- **Grafana**: Visualize topic and consumer metrics
- **Kafka Manager**: Web UI for cluster management
- **Confluent Control Center**: Enterprise monitoring solution

### Alert Thresholds

```yaml
alerts:
  consumer_lag:
    warning: 10000 messages
    critical: 50000 messages

  under_replicated_partitions:
    warning: > 0
    critical: > 5

  producer_request_latency:
    warning: > 100ms
    critical: > 500ms
```

## Best Practices

### Producer Best Practices

1. **Acknowledge Settings**
   ```javascript
   acks: 'all', // Wait for all in-sync replicas
   retries: 3,
   timeout: 30000
   ```

2. **Batching**
   ```javascript
   batch.size: 16384,
   linger.ms: 10,
   compression.type: 'snappy'
   ```

3. **Idempotence**
   ```javascript
   enable.idempotence: true,
   max.in.flight.requests.per.connection: 5
   ```

4. **Error Handling**
   - Implement retry logic with exponential backoff
   - Use dead letter topics for poison messages
   - Log all production failures

### Consumer Best Practices

1. **Offset Management**
   ```javascript
   enable.auto.commit: false,
   auto.offset.reset: 'earliest'
   ```

2. **Processing**
   - Process messages idempotently
   - Commit offsets only after successful processing
   - Use batch processing where appropriate

3. **Error Handling**
   - Implement circuit breakers
   - Use dead letter queues
   - Monitor and alert on errors

4. **Performance**
   ```javascript
   fetch.min.bytes: 1,
   fetch.max.wait.ms: 500,
   max.poll.records: 500
   ```

### Data Retention Strategy

| Data Type | Retention | Rationale |
|-----------|-----------|-----------|
| Operational Events | 7 days | Short-term processing needs |
| Financial Events | 30 days | Compliance and dispute resolution |
| Analytics Events | 30 days | Data warehouse ingestion window |
| Safety Events | 30 days | Investigation and compliance |

### Schema Evolution

1. Use **Avro** or **Protobuf** for schema management
2. Implement schema registry (Confluent Schema Registry)
3. Follow backward/forward compatibility rules
4. Version all schemas
5. Document breaking changes

### Security

1. **Authentication**: SASL/SCRAM or mTLS
2. **Authorization**: Kafka ACLs per service
3. **Encryption**: TLS for data in transit
4. **Audit**: Enable audit logging for topic access

### Disaster Recovery

1. **Backups**: Configure MirrorMaker 2.0 for cross-cluster replication
2. **Snapshots**: Regular topic configuration backups
3. **Testing**: Periodic disaster recovery drills
4. **Documentation**: Maintain runbooks for recovery procedures

## Troubleshooting

### Common Issues

1. **High Consumer Lag**
   - Scale consumer instances
   - Increase `max.poll.records`
   - Optimize processing logic

2. **Under-Replicated Partitions**
   - Check broker health
   - Verify network connectivity
   - Review replication factor settings

3. **Message Loss**
   - Verify producer `acks=all`
   - Check `min.insync.replicas`
   - Review broker logs

4. **Slow Producers**
   - Increase batch size
   - Enable compression
   - Check network latency

## References

- [Apache Kafka Documentation](https://kafka.apache.org/documentation/)
- [Confluent Best Practices](https://docs.confluent.io/platform/current/kafka/design.html)
- [Strimzi Kafka Operator](https://strimzi.io/docs/operators/latest/overview.html)
- [RideFlow Architecture Documentation](../../docs/architecture.md)

## Support

For issues or questions about Kafka topics:
1. Check the troubleshooting section above
2. Review Kafka broker logs
3. Consult the RideFlow architecture team
4. File an issue in the project repository
