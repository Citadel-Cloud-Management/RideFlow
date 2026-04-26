#!/bin/bash
# ===========================================
# RideFlow Kafka Topic Validation Script
# ===========================================
# This script validates that all topics are correctly configured

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
KAFKA_BROKER="${KAFKA_BROKER:-kafka:9092}"

echo -e "${BLUE}===========================================
RideFlow Kafka Topic Validation
===========================================${NC}\n"

# Expected topics
declare -a EXPECTED_TOPICS=(
    "ride.requests"
    "ride.status"
    "driver.location"
    "driver.status"
    "matching.events"
    "payment.events"
    "notification.events"
    "safety.alerts"
    "pooling.events"
    "sustainability.events"
    "analytics.events"
)

# Expected configurations
declare -A EXPECTED_PARTITIONS=(
    ["ride.requests"]=6
    ["ride.status"]=6
    ["driver.location"]=12
    ["driver.status"]=6
    ["matching.events"]=6
    ["payment.events"]=3
    ["notification.events"]=6
    ["safety.alerts"]=3
    ["pooling.events"]=6
    ["sustainability.events"]=3
    ["analytics.events"]=6
)

declare -A EXPECTED_RETENTION=(
    ["ride.requests"]=604800000
    ["ride.status"]=604800000
    ["driver.location"]=604800000
    ["driver.status"]=604800000
    ["matching.events"]=604800000
    ["payment.events"]=2592000000
    ["notification.events"]=604800000
    ["safety.alerts"]=2592000000
    ["pooling.events"]=604800000
    ["sustainability.events"]=2592000000
    ["analytics.events"]=2592000000
)

# Check if Kafka is available
echo -e "${YELLOW}Checking Kafka connectivity...${NC}"
if ! kafka-topics --bootstrap-server "$KAFKA_BROKER" --list >/dev/null 2>&1; then
    echo -e "${RED}ERROR: Cannot connect to Kafka at $KAFKA_BROKER${NC}"
    exit 1
fi
echo -e "${GREEN}✓ Kafka is accessible${NC}\n"

# Get list of existing topics
EXISTING_TOPICS=$(kafka-topics --bootstrap-server "$KAFKA_BROKER" --list)

# Validation counters
PASSED=0
FAILED=0
WARNINGS=0

# Validate each expected topic
echo -e "${BLUE}Validating topics...${NC}\n"

for topic in "${EXPECTED_TOPICS[@]}"; do
    echo -e "${YELLOW}Checking topic: ${topic}${NC}"

    # Check if topic exists
    if ! echo "$EXISTING_TOPICS" | grep -q "^${topic}$"; then
        echo -e "${RED}  ✗ Topic does not exist${NC}\n"
        ((FAILED++))
        continue
    fi
    echo -e "${GREEN}  ✓ Topic exists${NC}"

    # Get topic description
    TOPIC_DESC=$(kafka-topics --bootstrap-server "$KAFKA_BROKER" --describe --topic "$topic")

    # Check partition count
    ACTUAL_PARTITIONS=$(echo "$TOPIC_DESC" | grep -c "Partition:")
    EXPECTED_PART=${EXPECTED_PARTITIONS[$topic]}

    if [ "$ACTUAL_PARTITIONS" -eq "$EXPECTED_PART" ]; then
        echo -e "${GREEN}  ✓ Partitions: $ACTUAL_PARTITIONS (expected: $EXPECTED_PART)${NC}"
    else
        echo -e "${RED}  ✗ Partitions: $ACTUAL_PARTITIONS (expected: $EXPECTED_PART)${NC}"
        ((FAILED++))
    fi

    # Check replication factor
    ACTUAL_RF=$(echo "$TOPIC_DESC" | grep "ReplicationFactor:" | head -1 | awk '{print $4}')
    if [ "$ACTUAL_RF" -ge 1 ]; then
        echo -e "${GREEN}  ✓ Replication Factor: $ACTUAL_RF${NC}"
    else
        echo -e "${RED}  ✗ Replication Factor: $ACTUAL_RF${NC}"
        ((FAILED++))
    fi

    # Check configurations
    TOPIC_CONFIG=$(kafka-configs --bootstrap-server "$KAFKA_BROKER" \
        --entity-type topics \
        --entity-name "$topic" \
        --describe 2>/dev/null || echo "")

    # Check retention
    if echo "$TOPIC_CONFIG" | grep -q "retention.ms"; then
        ACTUAL_RETENTION=$(echo "$TOPIC_CONFIG" | grep "retention.ms" | sed 's/.*retention.ms=\([0-9]*\).*/\1/')
        EXPECTED_RET=${EXPECTED_RETENTION[$topic]}

        if [ "$ACTUAL_RETENTION" -eq "$EXPECTED_RET" ]; then
            echo -e "${GREEN}  ✓ Retention: $ACTUAL_RETENTION ms (expected: $EXPECTED_RET ms)${NC}"
        else
            echo -e "${YELLOW}  ! Retention: $ACTUAL_RETENTION ms (expected: $EXPECTED_RET ms)${NC}"
            ((WARNINGS++))
        fi
    else
        echo -e "${YELLOW}  ! Retention not configured${NC}"
        ((WARNINGS++))
    fi

    # Check min.insync.replicas
    if echo "$TOPIC_CONFIG" | grep -q "min.insync.replicas"; then
        MIN_ISR=$(echo "$TOPIC_CONFIG" | grep "min.insync.replicas" | sed 's/.*min.insync.replicas=\([0-9]*\).*/\1/')
        echo -e "${GREEN}  ✓ min.insync.replicas: $MIN_ISR${NC}"
    else
        echo -e "${YELLOW}  ! min.insync.replicas not configured${NC}"
        ((WARNINGS++))
    fi

    echo ""
    ((PASSED++))
done

# Summary
echo -e "${BLUE}===========================================
Validation Summary
===========================================${NC}"
echo -e "Topics validated: ${#EXPECTED_TOPICS[@]}"
echo -e "${GREEN}Passed: $PASSED${NC}"
echo -e "${RED}Failed: $FAILED${NC}"
echo -e "${YELLOW}Warnings: $WARNINGS${NC}"

# Check for unexpected topics
echo -e "\n${BLUE}Checking for unexpected topics...${NC}"
UNEXPECTED=0
while IFS= read -r topic; do
    if [[ ! " ${EXPECTED_TOPICS[@]} " =~ " ${topic} " ]] && [[ ! "$topic" =~ ^__ ]]; then
        echo -e "${YELLOW}Unexpected topic found: $topic${NC}"
        ((UNEXPECTED++))
    fi
done <<< "$EXISTING_TOPICS"

if [ $UNEXPECTED -eq 0 ]; then
    echo -e "${GREEN}No unexpected topics found${NC}"
else
    echo -e "${YELLOW}Found $UNEXPECTED unexpected topic(s)${NC}"
fi

echo ""

# Exit code
if [ $FAILED -eq 0 ]; then
    echo -e "${GREEN}All validations passed!${NC}"
    exit 0
else
    echo -e "${RED}Some validations failed. Please review the output above.${NC}"
    exit 1
fi
