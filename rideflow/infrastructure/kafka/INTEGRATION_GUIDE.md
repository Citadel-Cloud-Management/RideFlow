# Kafka Integration Guide for Docker Compose

This guide explains how to integrate the Kafka topic initialization into your RideFlow Docker Compose setup.

## Quick Start

### 1. Add Services to docker-compose.yml

Add the following services to your `infrastructure/docker-compose/docker-compose.yml` file:

#### Add kafka-init Service

Insert after the `kafka` service definition (around line 690):

```yaml
  kafka-init:
    build:
      context: ../../
      dockerfile: infrastructure/docker/kafka-init/Dockerfile
    container_name: rideflow-kafka-init
    restart: "no"
    environment:
      - KAFKA_BROKER=kafka:9092
    depends_on:
      kafka:
        condition: service_healthy
    networks:
      - backend
    deploy:
      resources:
        limits:
          memory: 512M
        reservations:
          memory: 256M
```

#### Add Redis Service (if not present)

Add in the appropriate section (suggested after kafka-init):

```yaml
  redis:
    image: redis:7.2-alpine
    container_name: rideflow-redis
    restart: unless-stopped
    command: redis-server --appendonly yes --requirepass ${REDIS_PASSWORD}
    volumes:
      - redis_data:/data
    networks:
      - backend
    healthcheck:
      test: ["CMD", "redis-cli", "--pass", "${REDIS_PASSWORD}", "ping"]
      interval: 10s
      timeout: 5s
      retries: 5
    deploy:
      resources:
        limits:
          memory: 512M
        reservations:
          memory: 256M
```

### 2. Update Environment Variables

Add to your `.env` file:

```bash
# Redis Configuration
REDIS_PASSWORD=your_secure_redis_password_here

# Kafka Configuration (if not already present)
KAFKA_BROKER=kafka:9092
```

### 3. Build and Run

```bash
# Build the kafka-init image
docker-compose build kafka-init

# Start all services (kafka-init will run automatically)
docker-compose up -d

# Or start kafka-init separately
docker-compose up kafka-init
```

### 4. Verify Topics

```bash
# Check that all topics were created
docker-compose exec kafka kafka-topics --bootstrap-server kafka:9092 --list

# Describe a specific topic
docker-compose exec kafka kafka-topics --bootstrap-server kafka:9092 --describe --topic ride.requests
```

## Manual Topic Initialization

If you prefer to run the initialization script manually:

```bash
# Make script executable (Linux/Mac)
chmod +x infrastructure/kafka/init-topics.sh

# Run the script
docker-compose exec kafka /bin/bash -c "cd /tmp && $(cat infrastructure/kafka/init-topics.sh)"

# Or copy and run inside container
docker cp infrastructure/kafka/init-topics.sh rideflow-kafka:/tmp/
docker-compose exec kafka /tmp/init-topics.sh
```

## Kubernetes Deployment

For Kubernetes with Strimzi Operator:

```bash
# Apply all topic definitions
kubectl apply -f infrastructure/kafka/topics.yaml

# Verify topics
kubectl get kafkatopics -n rideflow

# Check specific topic status
kubectl describe kafkatopic ride-requests -n rideflow
```

## Troubleshooting

### kafka-init container exits immediately

This is expected behavior. The service has `restart: "no"` because it only needs to run once to create topics.

Check logs:
```bash
docker-compose logs kafka-init
```

### Topics not created

1. Ensure Kafka is healthy:
```bash
docker-compose ps kafka
```

2. Check kafka-init logs:
```bash
docker-compose logs kafka-init
```

3. Manually verify Kafka connectivity:
```bash
docker-compose exec kafka kafka-topics --bootstrap-server localhost:9092 --list
```

### Permission issues

Ensure the script is executable:
```bash
chmod +x infrastructure/kafka/init-topics.sh
```

## Customization

### Modify Topic Configuration

Edit `infrastructure/kafka/init-topics.sh` to change:

- Partition counts
- Replication factors
- Retention periods
- Additional topic configurations

### Development vs Production

For development, you might want to:

1. Reduce replication factor to 1
2. Decrease retention times
3. Use fewer partitions

Update the script variables:
```bash
RETENTION_7_DAYS=$((1 * 24 * 60 * 60 * 1000))  # 1 day instead of 7
```

## Next Steps

1. Review the [README.md](./README.md) for detailed topic documentation
2. Configure your services to use these topics
3. Implement producers and consumers following best practices
4. Set up monitoring for topic metrics

## Support

For issues or questions:
- Check the main [Kafka README](./README.md)
- Review Docker Compose logs
- Consult the RideFlow documentation
