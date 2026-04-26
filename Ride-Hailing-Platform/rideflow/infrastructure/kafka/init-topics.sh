#!/bin/bash
# ===========================================
# RideFlow Kafka Topic Initialization Script
# ===========================================
# This script creates all required Kafka topics with proper configuration
# for the RideFlow ride-sharing platform.

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Configuration
KAFKA_BROKER="${KAFKA_BROKER:-kafka:9092}"
RETENTION_7_DAYS=$((7 * 24 * 60 * 60 * 1000))  # 7 days in milliseconds
RETENTION_30_DAYS=$((30 * 24 * 60 * 60 * 1000)) # 30 days in milliseconds

echo -e "${GREEN}===========================================
RideFlow Kafka Topic Initialization
===========================================${NC}"

# Function to wait for Kafka to be ready
wait_for_kafka() {
    echo -e "${YELLOW}Waiting for Kafka to be ready...${NC}"
    local max_attempts=30
    local attempt=0

    while [ $attempt -lt $max_attempts ]; do
        if kafka-topics --bootstrap-server "$KAFKA_BROKER" --list >/dev/null 2>&1; then
            echo -e "${GREEN}Kafka is ready!${NC}"
            return 0
        fi
        attempt=$((attempt + 1))
        echo "Attempt $attempt/$max_attempts - waiting..."
        sleep 2
    done

    echo -e "${RED}Kafka failed to become ready after $max_attempts attempts${NC}"
    return 1
}

# Function to create a topic
create_topic() {
    local topic_name=$1
    local partitions=$2
    local replication_factor=$3
    local retention_ms=$4
    local additional_configs=$5

    echo -e "${YELLOW}Creating topic: ${topic_name}${NC}"
    echo "  - Partitions: ${partitions}"
    echo "  - Replication Factor: ${replication_factor}"
    echo "  - Retention: ${retention_ms}ms ($((retention_ms / 86400000)) days)"

    # Check if topic already exists
    if kafka-topics --bootstrap-server "$KAFKA_BROKER" --list | grep -q "^${topic_name}$"; then
        echo -e "${YELLOW}Topic ${topic_name} already exists. Updating configuration...${NC}"

        # Update topic configuration
        kafka-configs --bootstrap-server "$KAFKA_BROKER" \
            --entity-type topics \
            --entity-name "$topic_name" \
            --alter \
            --add-config "retention.ms=${retention_ms}${additional_configs}" || true
    else
        # Create new topic
        kafka-topics --bootstrap-server "$KAFKA_BROKER" \
            --create \
            --topic "$topic_name" \
            --partitions "$partitions" \
            --replication-factor "$replication_factor" \
            --config "retention.ms=${retention_ms}${additional_configs}" \
            --if-not-exists
    fi

    echo -e "${GREEN}Topic ${topic_name} ready!${NC}\n"
}

# Wait for Kafka to be ready
wait_for_kafka || exit 1

echo -e "${GREEN}Starting topic creation...${NC}\n"

# ===========================================
# RIDE TOPICS
# ===========================================
echo -e "${GREEN}Creating Ride Topics...${NC}"

# Ride requests from riders
create_topic "ride.requests" 6 3 "$RETENTION_7_DAYS" ",min.insync.replicas=2,cleanup.policy=delete"

# Ride status updates (created, matched, started, completed, cancelled)
create_topic "ride.status" 6 3 "$RETENTION_7_DAYS" ",min.insync.replicas=2,cleanup.policy=delete"

# ===========================================
# DRIVER TOPICS
# ===========================================
echo -e "${GREEN}Creating Driver Topics...${NC}"

# Real-time driver location updates (high throughput)
create_topic "driver.location" 12 3 "$RETENTION_7_DAYS" ",min.insync.replicas=2,cleanup.policy=delete,compression.type=snappy"

# Driver status changes (available, busy, offline)
create_topic "driver.status" 6 3 "$RETENTION_7_DAYS" ",min.insync.replicas=2,cleanup.policy=delete"

# ===========================================
# MATCHING TOPICS
# ===========================================
echo -e "${GREEN}Creating Matching Topics...${NC}"

# Ride matching events (match found, match accepted, match rejected)
create_topic "matching.events" 6 3 "$RETENTION_7_DAYS" ",min.insync.replicas=2,cleanup.policy=delete"

# ===========================================
# PAYMENT TOPICS
# ===========================================
echo -e "${GREEN}Creating Payment Topics...${NC}"

# Payment events (initiated, authorized, captured, failed, refunded)
create_topic "payment.events" 3 3 "$RETENTION_30_DAYS" ",min.insync.replicas=2,cleanup.policy=delete"

# ===========================================
# NOTIFICATION TOPICS
# ===========================================
echo -e "${GREEN}Creating Notification Topics...${NC}"

# Notification events (push, sms, email)
create_topic "notification.events" 6 3 "$RETENTION_7_DAYS" ",min.insync.replicas=2,cleanup.policy=delete"

# ===========================================
# SAFETY TOPICS
# ===========================================
echo -e "${GREEN}Creating Safety Topics...${NC}"

# Safety alerts (emergency, suspicious activity, route deviation)
create_topic "safety.alerts" 3 3 "$RETENTION_30_DAYS" ",min.insync.replicas=2,cleanup.policy=delete"

# ===========================================
# POOLING TOPICS
# ===========================================
echo -e "${GREEN}Creating Pooling Topics...${NC}"

# Ride pooling events (pool created, rider added, rider dropped)
create_topic "pooling.events" 6 3 "$RETENTION_7_DAYS" ",min.insync.replicas=2,cleanup.policy=delete"

# ===========================================
# SUSTAINABILITY TOPICS
# ===========================================
echo -e "${GREEN}Creating Sustainability Topics...${NC}"

# Carbon footprint and sustainability metrics
create_topic "sustainability.events" 3 3 "$RETENTION_30_DAYS" ",min.insync.replicas=2,cleanup.policy=delete"

# ===========================================
# ANALYTICS TOPICS
# ===========================================
echo -e "${GREEN}Creating Analytics Topics...${NC}"

# Analytics events for data warehouse (longer retention)
create_topic "analytics.events" 6 3 "$RETENTION_30_DAYS" ",min.insync.replicas=2,cleanup.policy=delete,compression.type=snappy"

# ===========================================
# VERIFY TOPICS
# ===========================================
echo -e "\n${GREEN}===========================================
Topic Creation Complete!
===========================================${NC}\n"

echo -e "${YELLOW}Listing all topics:${NC}"
kafka-topics --bootstrap-server "$KAFKA_BROKER" --list

echo -e "\n${YELLOW}Topic details:${NC}"
kafka-topics --bootstrap-server "$KAFKA_BROKER" --describe

echo -e "\n${GREEN}All topics successfully initialized!${NC}"
