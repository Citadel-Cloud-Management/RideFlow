#!/usr/bin/env bash
# =============================================================================
# RideFlow Disaster Recovery — MSK (Kafka) Restore
# =============================================================================
# Restores Amazon MSK cluster operations after a disaster. Handles topic
# verification, consumer offset management, and replay from S3 archive.
#
# Usage:
#   ./kafka-restore.sh --action verify [OPTIONS]
#   ./kafka-restore.sh --action reset-offsets --topic <topic> --group <group> [OPTIONS]
#   ./kafka-restore.sh --action replay --topic <topic> --s3-path <path> [OPTIONS]
#
# Prerequisites:
#   - AWS CLI v2 with MSK and S3 permissions
#   - kafka CLI tools (kafka-topics.sh, kafka-consumer-groups.sh)
#   - jq installed
# =============================================================================

set -euo pipefail

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

readonly SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
readonly LOG_DIR="${SCRIPT_DIR}/logs"
readonly LOG_FILE="${LOG_DIR}/kafka_restore_$(date +%Y%m%d_%H%M%S).log"

readonly REGION="${AWS_REGION:-us-east-1}"
readonly RESOURCE_PREFIX="${RESOURCE_PREFIX:-rideflow-prod}"
readonly MSK_CLUSTER_ARN="${MSK_CLUSTER_ARN:-}"
readonly MSK_CLUSTER_NAME="${MSK_CLUSTER_NAME:-${RESOURCE_PREFIX}-msk}"

# S3 archive
readonly S3_ARCHIVE_BUCKET="${S3_ARCHIVE_BUCKET:-${RESOURCE_PREFIX}-kafka-archive}"

# Kafka CLI
readonly KAFKA_BIN="${KAFKA_BIN:-/opt/kafka/bin}"

# Expected topics (RideFlow domain events)
readonly EXPECTED_TOPICS=(
    "ride.trip.requested"
    "ride.trip.accepted"
    "ride.trip.started"
    "ride.trip.completed"
    "ride.trip.cancelled"
    "payment.charge.initiated"
    "payment.charge.succeeded"
    "payment.charge.failed"
    "payment.refund.initiated"
    "payment.refund.completed"
    "driver.location.updated"
    "driver.status.changed"
    "user.profile.created"
    "user.profile.updated"
    "notification.send.requested"
    "notification.send.completed"
    "matching.driver.assigned"
    "matching.driver.rejected"
    "pricing.surge.updated"
    "fraud.alert.triggered"
    "analytics.event.collected"
)

# Expected consumer groups
readonly EXPECTED_GROUPS=(
    "ride-service.payment.charge.succeeded"
    "ride-service.payment.charge.failed"
    "payment-service.ride.trip.completed"
    "notification-service.ride.trip.accepted"
    "notification-service.ride.trip.completed"
    "notification-service.payment.charge.succeeded"
    "analytics-service.ride.trip.completed"
    "analytics-service.payment.charge.succeeded"
    "fraud-service.payment.charge.initiated"
    "matching-service.ride.trip.requested"
    "pricing-service.driver.location.updated"
)

# Flags
ACTION=""
TOPIC=""
GROUP=""
S3_PATH=""
RESET_TO="latest"
DRY_RUN=false
SKIP_CONFIRMATION=false

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------

readonly RED='\033[0;31m'
readonly GREEN='\033[0;32m'
readonly YELLOW='\033[1;33m'
readonly BLUE='\033[0;34m'
readonly CYAN='\033[0;36m'
readonly NC='\033[0m'

mkdir -p "${LOG_DIR}"

log() {
    local level="$1"; shift
    local message="$*"
    local timestamp
    timestamp="$(date '+%Y-%m-%d %H:%M:%S UTC' -u 2>/dev/null || date '+%Y-%m-%d %H:%M:%S')"

    case "$level" in
        INFO)    echo -e "${BLUE}[INFO]${NC}    ${timestamp} - ${message}" ;;
        SUCCESS) echo -e "${GREEN}[SUCCESS]${NC} ${timestamp} - ${message}" ;;
        WARNING) echo -e "${YELLOW}[WARNING]${NC} ${timestamp} - ${message}" ;;
        ERROR)   echo -e "${RED}[ERROR]${NC}   ${timestamp} - ${message}" ;;
        STEP)    echo -e "${CYAN}[STEP]${NC}    ${timestamp} - ${message}" ;;
    esac
    echo "[${level}] ${timestamp} - ${message}" >> "${LOG_FILE}"
}

die() {
    log ERROR "$@"
    exit 1
}

# ---------------------------------------------------------------------------
# Get Bootstrap Servers
# ---------------------------------------------------------------------------

get_bootstrap_servers() {
    local cluster_arn="${1}"

    if [[ -n "${KAFKA_BOOTSTRAP_SERVERS:-}" ]]; then
        echo "${KAFKA_BOOTSTRAP_SERVERS}"
        return
    fi

    if [[ -z "${cluster_arn}" ]]; then
        # Try to find by name
        cluster_arn="$(aws kafka list-clusters \
            --cluster-name-filter "${MSK_CLUSTER_NAME}" \
            --region "${REGION}" \
            --query 'ClusterInfoList[0].ClusterArn' \
            --output text 2>/dev/null)" || die "Cannot find MSK cluster: ${MSK_CLUSTER_NAME}"
    fi

    aws kafka get-bootstrap-brokers \
        --cluster-arn "${cluster_arn}" \
        --region "${REGION}" \
        --query 'BootstrapBrokerStringTls' \
        --output text 2>/dev/null || die "Cannot retrieve bootstrap brokers"
}

# ---------------------------------------------------------------------------
# Action: Verify Topic Configurations
# ---------------------------------------------------------------------------

verify_topics() {
    log STEP "=== Verifying MSK Topic Configurations ==="

    local bootstrap
    bootstrap="$(get_bootstrap_servers "${MSK_CLUSTER_ARN}")"
    log INFO "Bootstrap servers: ${bootstrap}"

    # List all topics
    log INFO "Listing current topics..."
    local current_topics
    current_topics="$(${KAFKA_BIN}/kafka-topics.sh \
        --bootstrap-server "${bootstrap}" \
        --command-config "${SCRIPT_DIR}/kafka-client.properties" \
        --list 2>/dev/null)" || die "Failed to list topics. Check Kafka connectivity."

    log INFO "Current topics:"
    echo "${current_topics}" >> "${LOG_FILE}"

    # Check for expected topics
    local missing_topics=()
    for topic in "${EXPECTED_TOPICS[@]}"; do
        if echo "${current_topics}" | grep -q "^${topic}$"; then
            log INFO "  [OK] ${topic}"
        else
            log WARNING "  [MISSING] ${topic}"
            missing_topics+=("${topic}")
        fi
    done

    # Report
    if [[ ${#missing_topics[@]} -eq 0 ]]; then
        log SUCCESS "All ${#EXPECTED_TOPICS[@]} expected topics are present."
    else
        log WARNING "${#missing_topics[@]} topics are missing."

        if [[ "${DRY_RUN}" != "true" ]]; then
            echo ""
            read -p "Create missing topics? (yes/no): " create_confirm
            if [[ "${create_confirm}" == "yes" ]]; then
                for topic in "${missing_topics[@]}"; do
                    log INFO "Creating topic: ${topic}"
                    ${KAFKA_BIN}/kafka-topics.sh \
                        --bootstrap-server "${bootstrap}" \
                        --command-config "${SCRIPT_DIR}/kafka-client.properties" \
                        --create \
                        --topic "${topic}" \
                        --partitions 6 \
                        --replication-factor 3 \
                        --config retention.ms=604800000 \
                        --config cleanup.policy=delete \
                        >> "${LOG_FILE}" 2>&1 || log WARNING "Failed to create topic: ${topic}"
                done
                log SUCCESS "Missing topics created."
            fi
        fi
    fi

    # Check consumer group lag
    log INFO ""
    log INFO "Checking consumer group health..."
    for group in "${EXPECTED_GROUPS[@]}"; do
        local lag_info
        lag_info="$(${KAFKA_BIN}/kafka-consumer-groups.sh \
            --bootstrap-server "${bootstrap}" \
            --command-config "${SCRIPT_DIR}/kafka-client.properties" \
            --group "${group}" \
            --describe 2>/dev/null)" || lag_info="GROUP_NOT_FOUND"

        if [[ "${lag_info}" == "GROUP_NOT_FOUND" || -z "${lag_info}" ]]; then
            log WARNING "  [NOT FOUND] Consumer group: ${group}"
        else
            local total_lag
            total_lag="$(echo "${lag_info}" | awk 'NR>1 {sum+=$6} END {print sum+0}')" || total_lag="unknown"
            if [[ "${total_lag}" -gt 10000 ]]; then
                log WARNING "  [HIGH LAG: ${total_lag}] ${group}"
            else
                log INFO "  [OK, lag: ${total_lag}] ${group}"
            fi
        fi
    done

    log SUCCESS "Topic verification completed."
}

# ---------------------------------------------------------------------------
# Action: Reset Consumer Offsets
# ---------------------------------------------------------------------------

reset_consumer_offsets() {
    log STEP "=== Resetting Consumer Offsets ==="

    if [[ -z "${TOPIC}" || -z "${GROUP}" ]]; then
        die "--topic and --group are required for reset-offsets action"
    fi

    local bootstrap
    bootstrap="$(get_bootstrap_servers "${MSK_CLUSTER_ARN}")"

    log INFO "Resetting offsets for group '${GROUP}' on topic '${TOPIC}' to '${RESET_TO}'"

    # Show current offsets
    log INFO "Current offsets:"
    ${KAFKA_BIN}/kafka-consumer-groups.sh \
        --bootstrap-server "${bootstrap}" \
        --command-config "${SCRIPT_DIR}/kafka-client.properties" \
        --group "${GROUP}" \
        --describe 2>/dev/null | tee -a "${LOG_FILE}" || log WARNING "Could not describe group"

    if [[ "${DRY_RUN}" == "true" ]]; then
        log WARNING "DRY RUN: Would reset offsets to ${RESET_TO}"

        # Dry run shows what would happen
        ${KAFKA_BIN}/kafka-consumer-groups.sh \
            --bootstrap-server "${bootstrap}" \
            --command-config "${SCRIPT_DIR}/kafka-client.properties" \
            --group "${GROUP}" \
            --topic "${TOPIC}" \
            --reset-offsets \
            "--to-${RESET_TO}" \
            --dry-run 2>/dev/null | tee -a "${LOG_FILE}" || log WARNING "Dry run failed"

        return 0
    fi

    # Confirmation
    if [[ "${SKIP_CONFIRMATION}" != "true" ]]; then
        echo ""
        echo -e "${YELLOW}WARNING: This will reset consumer offsets for group '${GROUP}' on topic '${TOPIC}'.${NC}"
        echo "  Reset to: ${RESET_TO}"
        echo "  This may cause message replay or data loss."
        echo ""
        read -p "Type 'RESET' to confirm: " confirmation
        if [[ "${confirmation}" != "RESET" ]]; then
            log INFO "Offset reset cancelled."
            exit 0
        fi
    fi

    # Ensure consumer group is inactive
    local group_state
    group_state="$(${KAFKA_BIN}/kafka-consumer-groups.sh \
        --bootstrap-server "${bootstrap}" \
        --command-config "${SCRIPT_DIR}/kafka-client.properties" \
        --group "${GROUP}" \
        --describe --state 2>/dev/null | tail -1 | awk '{print $NF}')" || group_state="unknown"

    if [[ "${group_state}" != "Empty" && "${group_state}" != "Dead" ]]; then
        log WARNING "Consumer group state is '${group_state}'. Consumers must be stopped first."
        log INFO "Scale down the consuming service before resetting offsets:"
        log INFO "  kubectl scale deployment <service> --replicas=0 -n rideflow"
        die "Consumer group is still active. Stop consumers first."
    fi

    # Execute reset
    ${KAFKA_BIN}/kafka-consumer-groups.sh \
        --bootstrap-server "${bootstrap}" \
        --command-config "${SCRIPT_DIR}/kafka-client.properties" \
        --group "${GROUP}" \
        --topic "${TOPIC}" \
        --reset-offsets \
        "--to-${RESET_TO}" \
        --execute 2>&1 | tee -a "${LOG_FILE}" || die "Failed to reset offsets"

    log SUCCESS "Consumer offsets reset to ${RESET_TO}."
    log INFO "Restart the consuming service to resume processing."
}

# ---------------------------------------------------------------------------
# Action: Replay from S3 Archive
# ---------------------------------------------------------------------------

replay_from_s3() {
    log STEP "=== Replaying Events from S3 Archive ==="

    if [[ -z "${TOPIC}" ]]; then
        die "--topic is required for replay action"
    fi

    local bootstrap
    bootstrap="$(get_bootstrap_servers "${MSK_CLUSTER_ARN}")"

    local s3_path="${S3_PATH:-s3://${S3_ARCHIVE_BUCKET}/${TOPIC}/}"

    log INFO "Replaying events from: ${s3_path}"
    log INFO "Target topic: ${TOPIC}"

    # List available archive files
    log INFO "Listing archived files..."
    local archive_files
    archive_files="$(aws s3 ls "${s3_path}" --region "${REGION}" 2>/dev/null)" || {
        die "No archive files found at ${s3_path}"
    }

    local file_count
    file_count="$(echo "${archive_files}" | wc -l)" || file_count=0
    log INFO "Found ${file_count} archive files."

    if [[ "${DRY_RUN}" == "true" ]]; then
        log WARNING "DRY RUN: Would replay ${file_count} archive files to topic ${TOPIC}"
        echo "${archive_files}" | head -10 | while read -r line; do
            log INFO "  ${line}"
        done
        if [[ ${file_count} -gt 10 ]]; then
            log INFO "  ... and $((file_count - 10)) more"
        fi
        return 0
    fi

    # Confirmation
    if [[ "${SKIP_CONFIRMATION}" != "true" ]]; then
        echo ""
        echo -e "${YELLOW}WARNING: This will replay ${file_count} archive files to topic '${TOPIC}'.${NC}"
        echo "  Source: ${s3_path}"
        echo "  This may produce duplicate events if consumers are not idempotent."
        echo ""
        read -p "Type 'REPLAY' to confirm: " confirmation
        if [[ "${confirmation}" != "REPLAY" ]]; then
            log INFO "Replay cancelled."
            exit 0
        fi
    fi

    # Download and produce events
    local temp_dir
    temp_dir="$(mktemp -d)"
    trap "rm -rf '${temp_dir}'" EXIT

    local replayed=0
    local failed=0

    aws s3 sync "${s3_path}" "${temp_dir}/" \
        --region "${REGION}" \
        >> "${LOG_FILE}" 2>&1 || die "Failed to download archive files"

    for archive_file in "${temp_dir}"/*; do
        if [[ ! -f "${archive_file}" ]]; then
            continue
        fi

        local filename
        filename="$(basename "${archive_file}")"
        log INFO "Replaying: ${filename}"

        # Handle gzipped files
        local input_file="${archive_file}"
        if [[ "${filename}" == *.gz ]]; then
            gunzip "${archive_file}" 2>/dev/null || {
                log WARNING "Failed to decompress: ${filename}"
                failed=$((failed + 1))
                continue
            }
            input_file="${archive_file%.gz}"
        fi

        # Produce to Kafka
        ${KAFKA_BIN}/kafka-console-producer.sh \
            --bootstrap-server "${bootstrap}" \
            --producer.config "${SCRIPT_DIR}/kafka-client.properties" \
            --topic "${TOPIC}" \
            < "${input_file}" \
            >> "${LOG_FILE}" 2>&1 && {
            replayed=$((replayed + 1))
        } || {
            log WARNING "Failed to replay: ${filename}"
            failed=$((failed + 1))
        }
    done

    log INFO "Replay complete: ${replayed} files replayed, ${failed} failures."

    if [[ ${failed} -gt 0 ]]; then
        log WARNING "Some files failed to replay. Check the log for details."
    else
        log SUCCESS "All archive files replayed successfully."
    fi
}

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

usage() {
    cat <<EOF
Usage: $(basename "$0") --action <verify|reset-offsets|replay> [OPTIONS]

Manage MSK (Kafka) recovery after a disaster.

Actions:
  verify          Verify topic configurations and consumer group health
  reset-offsets   Reset consumer group offsets for a topic
  replay          Replay events from S3 archive to a topic

Options:
  --action <action>       Action to perform (required)
  --topic <topic>         Kafka topic name (required for reset-offsets, replay)
  --group <group>         Consumer group ID (required for reset-offsets)
  --s3-path <path>        S3 path to archive files (optional for replay)
  --reset-to <target>     Offset reset target: latest, earliest, datetime (default: latest)
  --dry-run               Simulate without changes
  --skip-confirmation     Skip interactive confirmation
  -h, --help              Show this help

Environment Variables:
  AWS_REGION              Region (default: us-east-1)
  MSK_CLUSTER_ARN         MSK cluster ARN
  MSK_CLUSTER_NAME        MSK cluster name (used to find ARN)
  KAFKA_BOOTSTRAP_SERVERS Override bootstrap servers
  KAFKA_BIN               Path to Kafka CLI tools (default: /opt/kafka/bin)
  S3_ARCHIVE_BUCKET       S3 bucket for Kafka archives

Examples:
  # Verify all topics and consumer groups
  $(basename "$0") --action verify

  # Reset offsets to latest for a consumer group
  $(basename "$0") --action reset-offsets --topic ride.trip.completed --group analytics-service.ride.trip.completed --reset-to latest

  # Replay archived events
  $(basename "$0") --action replay --topic payment.charge.succeeded --s3-path s3://archive-bucket/payment.charge.succeeded/2026/04/

  # Dry run
  $(basename "$0") --action verify --dry-run

Note: A kafka-client.properties file should exist in the same directory as this script
      with TLS and authentication settings for your MSK cluster.
EOF
}

parse_args() {
    while [[ $# -gt 0 ]]; do
        case "$1" in
            --action)            ACTION="$2"; shift 2 ;;
            --topic)             TOPIC="$2"; shift 2 ;;
            --group)             GROUP="$2"; shift 2 ;;
            --s3-path)           S3_PATH="$2"; shift 2 ;;
            --reset-to)          RESET_TO="$2"; shift 2 ;;
            --dry-run)           DRY_RUN=true; shift ;;
            --skip-confirmation) SKIP_CONFIRMATION=true; shift ;;
            -h|--help)           usage; exit 0 ;;
            *)                   echo "Unknown option: $1"; usage; exit 1 ;;
        esac
    done

    if [[ -z "${ACTION}" ]]; then
        echo "Error: --action is required"
        usage
        exit 1
    fi

    if [[ ! "${ACTION}" =~ ^(verify|reset-offsets|replay)$ ]]; then
        echo "Error: --action must be verify, reset-offsets, or replay"
        exit 1
    fi
}

main() {
    parse_args "$@"

    echo ""
    echo "=============================================="
    echo "  RideFlow — MSK (Kafka) Recovery"
    echo "=============================================="
    echo "  Action:    ${ACTION}"
    echo "  Region:    ${REGION}"
    echo "  Cluster:   ${MSK_CLUSTER_NAME}"
    echo "  Dry Run:   ${DRY_RUN}"
    echo "  Log File:  ${LOG_FILE}"
    echo "=============================================="
    echo ""

    # Prerequisites
    for tool in aws jq; do
        command -v "${tool}" >/dev/null 2>&1 || die "Required tool not found: ${tool}"
    done

    # Create default kafka-client.properties if not exists
    if [[ ! -f "${SCRIPT_DIR}/kafka-client.properties" ]]; then
        log WARNING "kafka-client.properties not found. Creating default TLS config."
        cat > "${SCRIPT_DIR}/kafka-client.properties" <<'PROPS'
security.protocol=SSL
ssl.truststore.location=/tmp/kafka.client.truststore.jks
ssl.truststore.password=changeit
PROPS
    fi

    local start_time
    start_time="$(date +%s)"

    case "${ACTION}" in
        verify)        verify_topics ;;
        reset-offsets) reset_consumer_offsets ;;
        replay)        replay_from_s3 ;;
    esac

    local end_time
    end_time="$(date +%s)"
    local duration=$((end_time - start_time))

    echo ""
    echo -e "${GREEN}=============================================="
    echo "  KAFKA RECOVERY — ${ACTION} — COMPLETED"
    echo "  Duration: ${duration} seconds"
    echo "  Log File: ${LOG_FILE}"
    echo -e "==============================================${NC}"
    echo ""
}

main "$@"
