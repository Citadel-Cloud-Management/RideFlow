#!/usr/bin/env bash
# =============================================================================
# RideFlow Disaster Recovery — Redis (ElastiCache) Restore
# =============================================================================
# Restores an ElastiCache Redis replication group from a snapshot, warms the
# cache with critical data, and verifies session integrity.
#
# Usage:
#   ./redis-restore.sh --snapshot-name <name> [OPTIONS]
#   ./redis-restore.sh --list-snapshots
#
# Prerequisites:
#   - AWS CLI v2 with ElastiCache permissions
#   - jq, redis-cli (optional, for verification)
# =============================================================================

set -euo pipefail

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

readonly SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
readonly LOG_DIR="${SCRIPT_DIR}/logs"
readonly LOG_FILE="${LOG_DIR}/redis_restore_$(date +%Y%m%d_%H%M%S).log"

readonly REGION="${AWS_REGION:-us-east-1}"
readonly RESOURCE_PREFIX="${RESOURCE_PREFIX:-rideflow-prod}"
readonly REPLICATION_GROUP_ID="${REPLICATION_GROUP_ID:-${RESOURCE_PREFIX}-redis}"
readonly RESTORED_GROUP_ID="${RESOURCE_PREFIX}-redis-restored-$(date +%Y%m%d%H%M%S)"

# Network
readonly CACHE_SUBNET_GROUP="${CACHE_SUBNET_GROUP:-${RESOURCE_PREFIX}-cache-subnet}"
readonly CACHE_SECURITY_GROUPS="${CACHE_SECURITY_GROUPS:-}"

# Redis config
readonly NODE_TYPE="${NODE_TYPE:-cache.r6g.large}"
readonly NUM_NODE_GROUPS="${NUM_NODE_GROUPS:-1}"
readonly REPLICAS_PER_NODE="${REPLICAS_PER_NODE:-2}"

# Secrets
readonly SECRETS_PREFIX="${SECRETS_PREFIX:-rideflow/production}"

# Flags
SNAPSHOT_NAME=""
LIST_SNAPSHOTS=false
DRY_RUN=false
SKIP_CONFIRMATION=false
WARM_CACHE=true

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
# List Snapshots
# ---------------------------------------------------------------------------

list_snapshots() {
    log INFO "Available ElastiCache snapshots for ${REPLICATION_GROUP_ID}:"
    echo ""

    # Automatic snapshots
    echo "--- Automatic Snapshots ---"
    aws elasticache describe-snapshots \
        --replication-group-id "${REPLICATION_GROUP_ID}" \
        --snapshot-source "automated" \
        --region "${REGION}" \
        --query 'Snapshots[*].[SnapshotName,SnapshotStatus,NodeSnapshots[0].SnapshotCreateTime]' \
        --output table 2>/dev/null || echo "(none)"

    echo ""

    # Manual snapshots
    echo "--- Manual Snapshots ---"
    aws elasticache describe-snapshots \
        --replication-group-id "${REPLICATION_GROUP_ID}" \
        --snapshot-source "manual" \
        --region "${REGION}" \
        --query 'Snapshots[*].[SnapshotName,SnapshotStatus,NodeSnapshots[0].SnapshotCreateTime]' \
        --output table 2>/dev/null || echo "(none)"
}

# ---------------------------------------------------------------------------
# Step 1: Restore from Snapshot
# ---------------------------------------------------------------------------

restore_from_snapshot() {
    log STEP "=== Step 1/3: Restoring ElastiCache from snapshot ==="

    if [[ -z "${SNAPSHOT_NAME}" ]]; then
        list_snapshots
        die "No --snapshot-name provided."
    fi

    # Verify snapshot exists
    local snap_status
    snap_status="$(aws elasticache describe-snapshots \
        --snapshot-name "${SNAPSHOT_NAME}" \
        --region "${REGION}" \
        --query 'Snapshots[0].SnapshotStatus' \
        --output text 2>/dev/null)" || die "Snapshot not found: ${SNAPSHOT_NAME}"

    if [[ "${snap_status}" != "available" ]]; then
        die "Snapshot is not available (status: ${snap_status})"
    fi

    log INFO "Restoring from snapshot: ${SNAPSHOT_NAME}"
    log INFO "New replication group: ${RESTORED_GROUP_ID}"

    if [[ "${DRY_RUN}" == "true" ]]; then
        log WARNING "DRY RUN: Would create replication group ${RESTORED_GROUP_ID}"
        return 0
    fi

    local sg_args=""
    if [[ -n "${CACHE_SECURITY_GROUPS}" ]]; then
        sg_args="--security-group-ids ${CACHE_SECURITY_GROUPS//,/ }"
    fi

    aws elasticache create-replication-group \
        --replication-group-id "${RESTORED_GROUP_ID}" \
        --replication-group-description "Restored from ${SNAPSHOT_NAME}" \
        --snapshot-name "${SNAPSHOT_NAME}" \
        --cache-node-type "${NODE_TYPE}" \
        --cache-subnet-group-name "${CACHE_SUBNET_GROUP}" \
        ${sg_args} \
        --automatic-failover-enabled \
        --multi-az-enabled \
        --at-rest-encryption-enabled \
        --transit-encryption-enabled \
        --num-node-groups "${NUM_NODE_GROUPS}" \
        --replicas-per-node-group "${REPLICAS_PER_NODE}" \
        --region "${REGION}" \
        >> "${LOG_FILE}" 2>&1 || die "Failed to create replication group from snapshot"

    # Wait for the replication group to become available
    log INFO "Waiting for replication group to become available (5-15 minutes)..."
    local timeout=1200 # 20 minutes
    local elapsed=0

    while [[ ${elapsed} -lt ${timeout} ]]; do
        local status
        status="$(aws elasticache describe-replication-groups \
            --replication-group-id "${RESTORED_GROUP_ID}" \
            --region "${REGION}" \
            --query 'ReplicationGroups[0].Status' \
            --output text 2>/dev/null)" || status="unknown"

        if [[ "${status}" == "available" ]]; then
            log SUCCESS "Replication group ${RESTORED_GROUP_ID} is available."
            return 0
        fi

        log INFO "Status: ${status} (${elapsed}s elapsed)..."
        sleep 30
        elapsed=$((elapsed + 30))
    done

    die "Timed out waiting for replication group to become available."
}

# ---------------------------------------------------------------------------
# Step 2: Warm Cache with Critical Data
# ---------------------------------------------------------------------------

warm_cache() {
    log STEP "=== Step 2/3: Warming cache with critical data ==="

    if [[ "${WARM_CACHE}" != "true" ]]; then
        log INFO "Cache warming skipped (--no-warm flag)"
        return 0
    fi

    if [[ "${DRY_RUN}" == "true" ]]; then
        log WARNING "DRY RUN: Would warm cache"
        return 0
    fi

    # Get new endpoint
    local new_endpoint
    new_endpoint="$(aws elasticache describe-replication-groups \
        --replication-group-id "${RESTORED_GROUP_ID}" \
        --region "${REGION}" \
        --query 'ReplicationGroups[0].ConfigurationEndpoint.Address // ReplicationGroups[0].NodeGroups[0].PrimaryEndpoint.Address' \
        --output text 2>/dev/null)" || die "Cannot retrieve new Redis endpoint"

    local new_port
    new_port="$(aws elasticache describe-replication-groups \
        --replication-group-id "${RESTORED_GROUP_ID}" \
        --region "${REGION}" \
        --query 'ReplicationGroups[0].ConfigurationEndpoint.Port // ReplicationGroups[0].NodeGroups[0].PrimaryEndpoint.Port' \
        --output text 2>/dev/null)" || new_port="6379"

    log INFO "New Redis endpoint: ${new_endpoint}:${new_port}"

    # Warm cache via Kubernetes job if available
    if command -v kubectl >/dev/null 2>&1; then
        log INFO "Creating cache warm-up job in Kubernetes..."

        kubectl create job "redis-warmup-$(date +%s)" \
            --namespace rideflow \
            --image="redis:7-alpine" \
            -- sh -c "
                echo 'Warming cache with critical configuration data...'
                redis-cli -h ${new_endpoint} -p ${new_port} --tls SET rideflow:config:version '$(date +%s)' EX 86400
                redis-cli -h ${new_endpoint} -p ${new_port} --tls SET rideflow:health:redis 'ok' EX 300
                echo 'Cache warm-up keys set.'
            " >> "${LOG_FILE}" 2>&1 || log WARNING "Failed to create warm-up job"

        log INFO "For full cache warming, trigger the cache-warmup CronJob:"
        log INFO "  kubectl create job --from=cronjob/cache-warmup cache-warmup-dr -n rideflow"
    else
        log INFO "kubectl not available. Warm cache manually:"
        log INFO "  redis-cli -h ${new_endpoint} -p ${new_port} --tls PING"
    fi

    # Update service secrets with new Redis endpoint
    log INFO "Updating REDIS_URL in service secrets..."
    local services=(
        "auth-service"
        "ride-service"
        "api-gateway"
        "matching-service"
        "pricing-service"
        "fraud-service"
        "admin-service"
    )

    for service in "${services[@]}"; do
        local secret_name="${SECRETS_PREFIX}/${service}"
        local current_secret
        current_secret="$(aws secretsmanager get-secret-value \
            --secret-id "${secret_name}" \
            --region "${REGION}" \
            --query 'SecretString' \
            --output text 2>/dev/null)" || {
            log WARNING "Secret not found: ${secret_name}"
            continue
        }

        # Log original for rollback
        local original_url
        original_url="$(echo "${current_secret}" | jq -r '.REDIS_URL // empty' 2>/dev/null)"
        if [[ -n "${original_url}" ]]; then
            echo "ORIGINAL ${service} REDIS_URL=${original_url}" >> "${LOG_FILE}"
        fi

        local updated_secret
        updated_secret="$(echo "${current_secret}" | jq \
            --arg url "rediss://${new_endpoint}:${new_port}" \
            '.REDIS_URL = $url' 2>/dev/null)" || {
            log WARNING "Failed to update secret for ${service}"
            continue
        }

        aws secretsmanager update-secret \
            --secret-id "${secret_name}" \
            --secret-string "${updated_secret}" \
            --region "${REGION}" \
            >> "${LOG_FILE}" 2>&1 || log WARNING "Failed to write secret: ${secret_name}"

        log INFO "Updated REDIS_URL for ${service}"
    done

    log SUCCESS "Cache warming and secret updates completed."
}

# ---------------------------------------------------------------------------
# Step 3: Verify Session Integrity
# ---------------------------------------------------------------------------

verify_sessions() {
    log STEP "=== Step 3/3: Verifying session and cache integrity ==="

    if [[ "${DRY_RUN}" == "true" ]]; then
        log WARNING "DRY RUN: Would verify session integrity"
        return 0
    fi

    local new_endpoint
    new_endpoint="$(aws elasticache describe-replication-groups \
        --replication-group-id "${RESTORED_GROUP_ID}" \
        --region "${REGION}" \
        --query 'ReplicationGroups[0].ConfigurationEndpoint.Address // ReplicationGroups[0].NodeGroups[0].PrimaryEndpoint.Address' \
        --output text 2>/dev/null)"

    # Check replication group health
    local members
    members="$(aws elasticache describe-replication-groups \
        --replication-group-id "${RESTORED_GROUP_ID}" \
        --region "${REGION}" \
        --query 'ReplicationGroups[0].MemberClusters' \
        --output json 2>/dev/null)"

    local member_count
    member_count="$(echo "${members}" | jq length 2>/dev/null)" || member_count=0
    log INFO "Replication group has ${member_count} member nodes."

    # Verify via redis-cli if available
    if command -v redis-cli >/dev/null 2>&1; then
        log INFO "Running redis-cli health checks..."

        # PING test
        local ping_result
        ping_result="$(redis-cli -h "${new_endpoint}" -p 6379 --tls PING 2>/dev/null)" || ping_result="FAILED"
        if [[ "${ping_result}" == "PONG" ]]; then
            log SUCCESS "Redis PING: PONG"
        else
            log WARNING "Redis PING failed: ${ping_result}"
        fi

        # Check DBSIZE (approximate key count)
        local db_size
        db_size="$(redis-cli -h "${new_endpoint}" -p 6379 --tls DBSIZE 2>/dev/null)" || db_size="unknown"
        log INFO "Redis DBSIZE: ${db_size}"

        # Check session keys pattern
        local session_count
        session_count="$(redis-cli -h "${new_endpoint}" -p 6379 --tls --scan --pattern 'sess:*' 2>/dev/null | wc -l)" || session_count="unknown"
        log INFO "Active sessions found: ${session_count}"

        # Check rate limit keys
        local ratelimit_count
        ratelimit_count="$(redis-cli -h "${new_endpoint}" -p 6379 --tls --scan --pattern 'rl:*' 2>/dev/null | wc -l)" || ratelimit_count="unknown"
        log INFO "Rate limit entries: ${ratelimit_count}"
    else
        log INFO "redis-cli not available. Verify manually with:"
        log INFO "  redis-cli -h ${new_endpoint} -p 6379 --tls PING"
        log INFO "  redis-cli -h ${new_endpoint} -p 6379 --tls DBSIZE"
    fi

    # Restart pods to connect to new Redis
    if command -v kubectl >/dev/null 2>&1; then
        log INFO "Restarting service pods to pick up new Redis endpoint..."
        kubectl rollout restart deployment --namespace rideflow >> "${LOG_FILE}" 2>&1 || \
            log WARNING "Failed to restart deployments"
    fi

    log SUCCESS "Session and cache integrity verification completed."
    log WARNING "Note: Users with active sessions from before the snapshot may need to re-authenticate."
}

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

usage() {
    cat <<EOF
Usage: $(basename "$0") [OPTIONS]

Restore ElastiCache Redis from a snapshot and warm the cache.

Options:
  --snapshot-name <name>    Snapshot to restore from
  --list-snapshots          List available snapshots and exit
  --dry-run                 Simulate without changes
  --skip-confirmation       Skip interactive confirmation
  --no-warm                 Skip cache warming step
  --node-type <type>        Node type (default: ${NODE_TYPE})
  -h, --help                Show this help

Environment Variables:
  AWS_REGION                Region (default: us-east-1)
  RESOURCE_PREFIX           Resource prefix (default: rideflow-prod)
  REPLICATION_GROUP_ID      Source replication group ID
  CACHE_SUBNET_GROUP        Cache subnet group name
  CACHE_SECURITY_GROUPS     Comma-separated security group IDs

Examples:
  # List available snapshots
  $(basename "$0") --list-snapshots

  # Restore from snapshot
  $(basename "$0") --snapshot-name daily-rideflow-prod-redis-2026-04-26

  # Dry run
  $(basename "$0") --snapshot-name my-snapshot --dry-run
EOF
}

parse_args() {
    while [[ $# -gt 0 ]]; do
        case "$1" in
            --snapshot-name)     SNAPSHOT_NAME="$2"; shift 2 ;;
            --list-snapshots)    LIST_SNAPSHOTS=true; shift ;;
            --dry-run)           DRY_RUN=true; shift ;;
            --skip-confirmation) SKIP_CONFIRMATION=true; shift ;;
            --no-warm)           WARM_CACHE=false; shift ;;
            --node-type)         NODE_TYPE="$2"; shift 2 ;;
            -h|--help)           usage; exit 0 ;;
            *)                   echo "Unknown option: $1"; usage; exit 1 ;;
        esac
    done
}

main() {
    parse_args "$@"

    # Prerequisites
    for tool in aws jq; do
        command -v "${tool}" >/dev/null 2>&1 || die "Required tool not found: ${tool}"
    done

    if [[ "${LIST_SNAPSHOTS}" == "true" ]]; then
        list_snapshots
        exit 0
    fi

    echo ""
    echo "=============================================="
    echo "  RideFlow — Redis (ElastiCache) Restore"
    echo "=============================================="
    echo "  Snapshot:       ${SNAPSHOT_NAME:-<not specified>}"
    echo "  Region:         ${REGION}"
    echo "  Source Group:   ${REPLICATION_GROUP_ID}"
    echo "  Restored Group: ${RESTORED_GROUP_ID}"
    echo "  Node Type:      ${NODE_TYPE}"
    echo "  Dry Run:        ${DRY_RUN}"
    echo "  Log File:       ${LOG_FILE}"
    echo "=============================================="
    echo ""

    # Confirmation
    if [[ "${DRY_RUN}" != "true" && "${SKIP_CONFIRMATION}" != "true" ]]; then
        echo -e "${YELLOW}WARNING: This will create a new ElastiCache replication group and update service secrets.${NC}"
        read -p "Type 'RESTORE' to confirm: " confirmation
        if [[ "${confirmation}" != "RESTORE" ]]; then
            log INFO "Restore cancelled by user."
            exit 0
        fi
    fi

    local start_time
    start_time="$(date +%s)"

    restore_from_snapshot
    warm_cache
    verify_sessions

    local end_time
    end_time="$(date +%s)"
    local duration=$((end_time - start_time))

    echo ""
    echo -e "${GREEN}=============================================="
    echo "  REDIS RESTORE COMPLETED"
    echo "=============================================="
    echo "  Duration:       ${duration} seconds"
    echo "  Restored Group: ${RESTORED_GROUP_ID}"
    echo "  Log File:       ${LOG_FILE}"
    echo -e "==============================================${NC}"
    echo ""
    echo "NEXT STEPS:"
    echo "  1. Verify application connectivity in all services"
    echo "  2. Monitor cache hit rates in CloudWatch"
    echo "  3. Delete old replication group when ready"
    echo "  4. Update Terraform state to reflect new replication group"
    echo ""
}

main "$@"
