# Kafka Topics Quick Reference

## Topic Summary

| Topic | Partitions | Retention | Purpose |
|-------|------------|-----------|---------|
| `ride.requests` | 6 | 7 days | Ride requests from riders |
| `ride.status` | 6 | 7 days | Ride lifecycle status updates |
| `driver.location` | 12 | 7 days | Real-time GPS updates (high throughput) |
| `driver.status` | 6 | 7 days | Driver availability changes |
| `matching.events` | 6 | 7 days | Ride-driver matching events |
| `payment.events` | 3 | 30 days | Payment transactions |
| `notification.events` | 6 | 7 days | Multi-channel notifications |
| `safety.alerts` | 3 | 30 days | Safety and emergency events |
| `pooling.events` | 6 | 7 days | Shared ride coordination |
| `sustainability.events` | 3 | 30 days | Environmental metrics |
| `analytics.events` | 6 | 30 days | Data warehouse events |

## Common Commands

### List All Topics
```bash
docker-compose exec kafka kafka-topics --bootstrap-server kafka:9092 --list
```

### Describe Topic
```bash
docker-compose exec kafka kafka-topics --bootstrap-server kafka:9092 --describe --topic ride.requests
```

### Produce Test Message
```bash
docker-compose exec kafka kafka-console-producer \
  --bootstrap-server kafka:9092 \
  --topic ride.requests
```

### Consume Messages
```bash
docker-compose exec kafka kafka-console-consumer \
  --bootstrap-server kafka:9092 \
  --topic ride.requests \
  --from-beginning
```

### Check Consumer Group Lag
```bash
docker-compose exec kafka kafka-consumer-groups \
  --bootstrap-server kafka:9092 \
  --describe \
  --group matching-service-ride-requests-matcher
```

### List Consumer Groups
```bash
docker-compose exec kafka kafka-consumer-groups \
  --bootstrap-server kafka:9092 \
  --list
```

## Producer Configuration (Node.js)

```javascript
const { Kafka } = require('kafkajs');

const kafka = new Kafka({
  clientId: 'ride-service',
  brokers: ['kafka:9092'],
});

const producer = kafka.producer({
  allowAutoTopicCreation: false,
  transactionTimeout: 30000,
  idempotent: true,
  maxInFlightRequests: 5,
});

await producer.send({
  topic: 'ride.requests',
  messages: [
    {
      key: riderId,
      value: JSON.stringify(rideRequest),
      headers: {
        'correlation-id': requestId,
        'timestamp': Date.now().toString(),
      },
    },
  ],
  acks: -1, // Wait for all in-sync replicas
  timeout: 30000,
  compression: 'snappy',
});
```

## Consumer Configuration (Node.js)

```javascript
const consumer = kafka.consumer({
  groupId: 'matching-service-ride-requests-matcher',
  sessionTimeout: 30000,
  heartbeatInterval: 3000,
  maxWaitTimeInMs: 1000,
  maxBytesPerPartition: 1048576,
  retry: {
    retries: 5,
    initialRetryTime: 100,
    multiplier: 2,
  },
});

await consumer.subscribe({
  topic: 'ride.requests',
  fromBeginning: false,
});

await consumer.run({
  autoCommit: false,
  eachMessage: async ({ topic, partition, message }) => {
    try {
      const rideRequest = JSON.parse(message.value.toString());
      await processRideRequest(rideRequest);
      await consumer.commitOffsets([
        {
          topic,
          partition,
          offset: (parseInt(message.offset) + 1).toString(),
        },
      ]);
    } catch (error) {
      console.error('Processing error:', error);
      // Send to DLQ or retry queue
    }
  },
});
```

## Message Formats

### Ride Request
```json
{
  "ride_id": "ride_abc123",
  "rider_id": "rider_xyz789",
  "pickup_location": { "lat": 40.7128, "lng": -74.0060 },
  "dropoff_location": { "lat": 40.7589, "lng": -73.9851 },
  "ride_type": "standard",
  "requested_at": "2025-12-03T10:30:00Z",
  "estimated_fare": 25.50
}
```

### Driver Location
```json
{
  "driver_id": "driver_123",
  "location": { "lat": 40.7128, "lng": -74.0060 },
  "heading": 90.5,
  "speed": 45.2,
  "accuracy": 5.0,
  "timestamp": "2025-12-03T10:30:15Z",
  "ride_id": null
}
```

### Matching Event
```json
{
  "ride_id": "ride_abc123",
  "driver_id": "driver_123",
  "event_type": "MATCH_FOUND",
  "match_score": 0.92,
  "eta_seconds": 180,
  "distance_meters": 1200.5,
  "timestamp": "2025-12-03T10:30:20Z",
  "algorithm_version": "v2.1"
}
```

## Consumer Groups

### Service to Consumer Group Mapping

| Service | Consumer Groups |
|---------|----------------|
| **Matching Service** | `matching-service-ride-requests-matcher`<br>`matching-service-driver-location-tracker` |
| **Ride Service** | `ride-service-ride-status-updater`<br>`ride-service-payment-processor` |
| **Notification Service** | `notification-service-multi-topic-consumer` |
| **Analytics Service** | `analytics-service-all-events-warehouse` |
| **Payment Service** | `payment-service-ride-completion-processor` |
| **Driver Service** | `driver-service-matching-events-processor` |

## Monitoring Queries

### Prometheus Queries

```promql
# Messages per second
rate(kafka_server_brokertopicmetrics_messagesin_total[5m])

# Consumer lag
kafka_consumergroup_lag{topic="ride.requests"}

# Under-replicated partitions
kafka_cluster_partition_underreplicated{topic="ride.requests"}
```

## Troubleshooting

### High Consumer Lag
1. Scale consumer instances
2. Check processing time
3. Increase `max.poll.records`
4. Optimize business logic

### Message Not Consumed
1. Check consumer is running
2. Verify consumer group subscription
3. Check topic has messages
4. Review consumer logs

### Topic Not Found
1. Run init-topics.sh script
2. Check Kafka is running
3. Verify topic name spelling

## Environment Variables

```bash
# Kafka
KAFKA_BROKERS=kafka:9092

# Topic Configuration
KAFKA_RIDE_REQUESTS_TOPIC=ride.requests
KAFKA_RIDE_STATUS_TOPIC=ride.status
KAFKA_DRIVER_LOCATION_TOPIC=driver.location
KAFKA_MATCHING_EVENTS_TOPIC=matching.events

# Consumer Configuration
KAFKA_CONSUMER_GROUP_ID=matching-service-ride-requests-matcher
KAFKA_CONSUMER_AUTO_COMMIT=false
KAFKA_CONSUMER_MAX_POLL_RECORDS=100

# Producer Configuration
KAFKA_PRODUCER_ACKS=all
KAFKA_PRODUCER_RETRIES=3
KAFKA_PRODUCER_COMPRESSION=snappy
```

## Best Practices Checklist

- [ ] Use meaningful partition keys
- [ ] Implement idempotent consumers
- [ ] Enable producer idempotence
- [ ] Use manual offset commits for critical data
- [ ] Implement dead letter queues
- [ ] Monitor consumer lag
- [ ] Set appropriate timeouts
- [ ] Use compression for high-volume topics
- [ ] Implement circuit breakers
- [ ] Log correlation IDs in messages

## Resources

- [Full Documentation](./README.md)
- [Integration Guide](./INTEGRATION_GUIDE.md)
- [Kafka Documentation](https://kafka.apache.org/documentation/)
- [KafkaJS Documentation](https://kafka.js.org/)
