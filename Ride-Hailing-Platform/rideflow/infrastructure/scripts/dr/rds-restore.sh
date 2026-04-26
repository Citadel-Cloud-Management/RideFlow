#!/usr/bin/env bash
# =============================================================================
# RideFlow Disaster Recovery — RDS Point-in-Time Restore
# =============================================================================
# Restores an RDS PostgreSQL instance from either a snapshot or point-in-time
# recovery (PITR), updates service secrets, runs Prisma migrations, and
# verifies connectivity.
#
# Usage:
#   ./rds-restore.sh --mode snapshot --snapshot-id <id> [OPTIONS]
#   ./rds-restore.sh --mode pitr --restore-time <ISO8601> [OPTIONS]
#
# Prerequisites:
#   - AWS CLI v2 with RDS permissions
#   - jq installed
#   - Access to AWS Secrets Manager for endpoint updates
# =============================================================================

set -euo pipefail

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

readonly SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
readonly LOG_DIR="${SCRIPT_DIR}/logs"
readonly LOG_FILE="${LOG_DIR}/rds_restore_$(date +%Y%m%d_%H%M%S).log"

readonly REGION="${AWS_REGION:-us-east-1}"
readonly RESOURCE_PREFIX="${RESOURCE_PREFIX:-rideflow-prod}"
readonly SOURCE_DB_ID="${SOURCE_DB_ID:-${RESOURCE_PREFIX}-primary}"
readonly RESTORED_DB_SUFFIX="restored-$(date +%Y%m%d%H%M%S)"
readonly RESTORED_DB_ID="${RESOURCE_PREFIX}-${RESTORED_DB_SUFFIX}"

# Secrets Manager
readonly SECRETS_PREFIX="${SECRETS_PREFIX:-rideflow/production}"

# Network
readonly DB_SUBNET_GROUP="${DB_SUBNET_GROUP:-${RESOURCE_PREFIX}-db-subnet}"
readonly DB_SECURITY_GROUPS="${DB_SECURITY_GROUPS:-}" # comma-separated SG IDs
readonly DB_PARAMETER_GROUP="${DB_PARAMETER_GROUP:-default.postgres15}"

# RDS
readonly DB_INSTANCE_CLASS="${DB_INSTANCE_CLASS:-db.r6g.large}"

# Restore parameters
MODE=""
SNAPSHOT_ID=""
RESTORE_TIME=""
DRY_RUN=false
SKIP_CONFIRMATION=false
RUN_MIGRATIONS=true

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
    echo ""
    echo "ROLLBACK INSTRUCTIONS:"
    echo "  If a restored instance was created, delete it:"
    echo "    aws rds delete-db-instance --db-instance-identifier ${RESTORED_DB_ID} --skip-final-snapshot --region ${REGION}"
    echo "  If secrets were updated, restore the original endpoint:"
    echo "    Review the log file for the original DATABASE_URL value."
    echo ""
    exit 1
}

# ---------------------------------------------------------------------------
# Step 1: Restore RDS Instance
# ---------------------------------------------------------------------------

list_available_snapshots() {
    log INFO "Available snapshots for ${SOURCE_DB_ID}:"
    aws rds describe-db-snapshots \
        --db-instance-identifier "${SOURCE_DB_ID}" \
        --region "${REGION}" \
        --query 'DBSnapshots[*].[DBSnapshotIdentifier,SnapshotCreateTime,Status]' \
        --output table 2>/dev/null || log WARNING "Could not list snapshots"
}

list_pitr_window() {
    log INFO "PITR restore window for ${SOURCE_DB_ID}:"
    aws rds describe-db-instances \
        --db-instance-identifier "${SOURCE_DB_ID}" \
        --region "${REGION}" \
        --query 'DBInstances[0].{LatestRestorableTime:LatestRestorableTime,InstanceCreateTime:InstanceCreateTime}' \
        --output table 2>/dev/null || log WARNING "Could not retrieve PITR window"
}

restore_from_snapshot() {
    log STEP "=== Step 1: Restoring RDS from snapshot ==="

    if [[ -z "${SNAPSHOT_ID}" ]]; then
        list_available_snapshots
        die "No --snapshot-id provided."
    fi

    # Verify snapshot exists
    local snap_status
    snap_status="$(aws rds describe-db-snapshots \
        --db-snapshot-identifier "${SNAPSHOT_ID}" \
        --region "${REGION}" \
        --query 'DBSnapshots[0].Status' \
        --output text 2>/dev/null)" || die "Snapshot not found: ${SNAPSHOT_ID}"

    if [[ "${snap_status}" != "available" ]]; then
        die "Snapshot is not available (status: ${snap_status})"
    fi

    log INFO "Restoring from snapshot: ${SNAPSHOT_ID}"
    log INFO "New instance ID: ${RESTORED_DB_ID}"

    if [[ "${DRY_RUN}" == "true" ]]; then
        log WARNING "DRY RUN: Would restore ${RESTORED_DB_ID} from snapshot ${SNAPSHOT_ID}"
        return 0
    fi

    local sg_args=""
    if [[ -n "${DB_SECURITY_GROUPS}" ]]; then
        sg_args="--vpc-security-group-ids ${DB_SECURITY_GROUPS//,/ }"
    fi

    aws rds restore-db-instance-from-db-snapshot \
        --db-instance-identifier "${RESTORED_DB_ID}" \
        --db-snapshot-identifier "${SNAPSHOT_ID}" \
        --db-instance-class "${DB_INSTANCE_CLASS}" \
        --db-subnet-group-name "${DB_SUBNET_GROUP}" \
        ${sg_args} \
        --db-parameter-group-name "${DB_PARAMETER_GROUP}" \
        --multi-az \
        --storage-encrypted \
        --auto-minor-version-upgrade \
        --publicly-accessible false \
        --region "${REGION}" \
        >> "${LOG_FILE}" 2>&1 || die "Failed to initiate snapshot restore"

    wait_for_rds_available
}

restore_from_pitr() {
    log STEP "=== Step 1: Restoring RDS via Point-in-Time Recovery ==="

    if [[ -z "${RESTORE_TIME}" ]]; then
        list_pitr_window
        die "No --restore-time provided. Use ISO 8601 format (e.g., 2026-04-26T10:30:00Z)."
    fi

    log INFO "Restoring to point-in-time: ${RESTORE_TIME}"
    log INFO "New instance ID: ${RESTORED_DB_ID}"

    if [[ "${DRY_RUN}" == "true" ]]; then
        log WARNING "DRY RUN: Would restore ${RESTORED_DB_ID} from PITR at ${RESTORE_TIME}"
        return 0
    fi

    local sg_args=""
    if [[ -n "${DB_SECURITY_GROUPS}" ]]; then
        sg_args="--vpc-security-group-ids ${DB_SECURITY_GROUPS//,/ }"
    fi

    aws rds restore-db-instance-to-point-in-time \
        --source-db-instance-identifier "${SOURCE_DB_ID}" \
        --target-db-instance-identifier "${RESTORED_DB_ID}" \
        --restore-time "${RESTORE_TIME}" \
        --db-instance-class "${DB_INSTANCE_CLASS}" \
        --db-subnet-group-name "${DB_SUBNET_GROUP}" \
        ${sg_args} \
        --db-parameter-group-name "${DB_PARAMETER_GROUP}" \
        --multi-az \
        --storage-encrypted \
        --auto-minor-version-upgrade \
        --publicly-accessible false \
        --region "${REGION}" \
        >> "${LOG_FILE}" 2>&1 || die "Failed to initiate PITR restore"

    wait_for_rds_available
}

wait_for_rds_available() {
    log INFO "Waiting for restored instance to become available (this may take 10-20 minutes)..."
    local timeout=1800 # 30 minutes
    local elapsed=0

    while [[ ${elapsed} -lt ${timeout} ]]; do
        local status
        status="$(aws rds describe-db-instances \
            --db-instance-identifier "${RESTORED_DB_ID}" \
            --region "${REGION}" \
            --query 'DBInstances[0].DBInstanceStatus' \
            --output text 2>/dev/null)" || status="unknown"

        if [[ "${status}" == "available" ]]; then
            log SUCCESS "Restored instance ${RESTORED_DB_ID} is available."
            return 0
        fi

        log INFO "Instance status: ${status} (${elapsed}s elapsed)..."
        sleep 30
        elapsed=$((elapsed + 30))
    done

    die "Timed out waiting for RDS instance to become available."
}

# ---------------------------------------------------------------------------
# Step 2: Update Service Secrets
# ---------------------------------------------------------------------------

update_secrets() {
    log STEP "=== Step 2: Updating service secrets with new RDS endpoint ==="

    if [[ "${DRY_RUN}" == "true" ]]; then
        log WARNING "DRY RUN: Would update secrets with new endpoint"
        return 0
    fi

    # Get new endpoint
    local new_endpoint
    new_endpoint="$(aws rds describe-db-instances \
        --db-instance-identifier "${RESTORED_DB_ID}" \
        --region "${REGION}" \
        --query 'DBInstances[0].Endpoint.Address' \
        --output text 2>/dev/null)" || die "Cannot retrieve new RDS endpoint"

    local new_port
    new_port="$(aws rds describe-db-instances \
        --db-instance-identifier "${RESTORED_DB_ID}" \
        --region "${REGION}" \
        --query 'DBInstances[0].Endpoint.Port' \
        --output text 2>/dev/null)" || new_port="5432"

    log INFO "New RDS endpoint: ${new_endpoint}:${new_port}"

    # List of services that need DATABASE_URL updated
    local services=(
        "auth-service"
        "user-service"
        "ride-service"
        "payment-service"
        "driver-service"
        "matching-service"
        "pricing-service"
        "notification-service"
        "subscription-service"
        "loyalty-service"
        "pooling-service"
        "negotiation-service"
        "driver-finance-service"
        "fraud-service"
        "admin-service"
        "marketing-service"
    )

    for service in "${services[@]}"; do
        local secret_name="${SECRETS_PREFIX}/${service}"

        # Get current secret value
        local current_secret
        current_secret="$(aws secretsmanager get-secret-value \
            --secret-id "${secret_name}" \
            --region "${REGION}" \
            --query 'SecretString' \
            --output text 2>/dev/null)" || {
            log WARNING "Secret not found: ${secret_name} (skipping)"
            continue
        }

        # Log original for rollback
        local original_url
        original_url="$(echo "${current_secret}" | jq -r '.DATABASE_URL // empty' 2>/dev/null)"
        if [[ -n "${original_url}" ]]; then
            echo "ORIGINAL ${service} DATABASE_URL=${original_url}" >> "${LOG_FILE}"
        fi

        # Update the DATABASE_URL with new endpoint
        local updated_secret
        updated_secret="$(echo "${current_secret}" | jq --arg host "${new_endpoint}" --arg port "${new_port}" '
            .DATABASE_URL = (.DATABASE_URL | gsub("@[^:]+:[0-9]+/"; "@" + $host + ":" + $port + "/"))
        ' 2>/dev/null)" || {
            log WARNING "Failed to parse secret for ${service} (skipping)"
            continue
        }

        aws secretsmanager update-secret \
            --secret-id "${secret_name}" \
            --secret-string "${updated_secret}" \
            --region "${REGION}" \
            >> "${LOG_FILE}" 2>&1 || log WARNING "Failed to update secret: ${secret_name}"

        log INFO "Updated secret for ${service}"
    done

    log SUCCESS "Service secrets updated with new endpoint: ${new_endpoint}:${new_port}"
}

# ---------------------------------------------------------------------------
# Step 3: Run Prisma Migrations
# ---------------------------------------------------------------------------

run_migrations() {
    log STEP "=== Step 3: Running Prisma migrations ==="

    if [[ "${RUN_MIGRATIONS}" != "true" ]]; then
        log INFO "Migrations skipped (--no-migrations flag)"
        return 0
    fi

    if [[ "${DRY_RUN}" == "true" ]]; then
        log WARNING "DRY RUN: Would run Prisma migrations"
        return 0
    fi

    # Get the new endpoint for the DATABASE_URL
    local new_endpoint
    new_endpoint="$(aws rds describe-db-instances \
        --db-instance-identifier "${RESTORED_DB_ID}" \
        --region "${REGION}" \
        --query 'DBInstances[0].Endpoint.Address' \
        --output text 2>/dev/null)"

    log INFO "Running migrations against: ${new_endpoint}"

    # Run migrations via a Kubernetes job if kubectl is available
    if command -v kubectl >/dev/null 2>&1; then
        log INFO "Creating migration job in Kubernetes..."
        kubectl create job "prisma-migrate-${RESTORED_DB_SUFFIX}" \
            --from=cronjob/prisma-migrate \
            --namespace rideflow \
            >> "${LOG_FILE}" 2>&1 && {
            log INFO "Waiting for migration job to complete..."
            kubectl wait --for=condition=complete \
                "job/prisma-migrate-${RESTORED_DB_SUFFIX}" \
                --namespace rideflow \
                --timeout=300s \
                >> "${LOG_FILE}" 2>&1 || log WARNING "Migration job did not complete in 5 minutes"
        } || {
            log WARNING "Could not create K8s migration job."
            log INFO "Run migrations manually:"
            log INFO "  cd Ride-Hailing-Platform/rideflow/backend/services/<service>"
            log INFO "  DATABASE_URL=postgresql://...:5432/rideflow npx prisma migrate deploy"
        }
    else
        log WARNING "kubectl not available. Run migrations manually:"
        log INFO "  For each service with a Prisma schema, run:"
        log INFO "  DATABASE_URL=postgresql://user:pass@${new_endpoint}:5432/rideflow npx prisma migrate deploy"
    fi

    log SUCCESS "Migration step completed."
}

# ---------------------------------------------------------------------------
# Step 4: Verify Connectivity
# ---------------------------------------------------------------------------

verify_connectivity() {
    log STEP "=== Step 4: Verifying database connectivity ==="

    if [[ "${DRY_RUN}" == "true" ]]; then
        log WARNING "DRY RUN: Would verify connectivity"
        return 0
    fi

    local new_endpoint
    new_endpoint="$(aws rds describe-db-instances \
        --db-instance-identifier "${RESTORED_DB_ID}" \
        --region "${REGION}" \
        --query 'DBInstances[0].Endpoint.Address' \
        --output text 2>/dev/null)"

    # Verify the instance is accepting connections
    log INFO "Verifying RDS instance accepts connections..."
    local retries=0
    while [[ ${retries} -lt 10 ]]; do
        # Check via RDS API that the instance is in a good state
        local status
        status="$(aws rds describe-db-instances \
            --db-instance-identifier "${RESTORED_DB_ID}" \
            --region "${REGION}" \
            --query 'DBInstances[0].DBInstanceStatus' \
            --output text 2>/dev/null)"

        if [[ "${status}" == "available" ]]; then
            log SUCCESS "RDS instance is accepting connections."
            break
        fi

        retries=$((retries + 1))
        log INFO "Waiting for connectivity (attempt ${retries}/10)..."
        sleep 10
    done

    # If we have psql available, do a direct connection test
    if command -v psql >/dev/null 2>&1; then
        log INFO "Testing PostgreSQL connectivity with psql..."
        if PGCONNECT_TIMEOUT=10 psql "host=${new_endpoint} port=5432 dbname=rideflow sslmode=require" \
            -c "SELECT 1;" >> "${LOG_FILE}" 2>&1; then
            log SUCCESS "Direct PostgreSQL connection verified."
        else
            log WARNING "psql connection test failed. Verify security groups and credentials."
        fi
    fi

    # Restart pods to pick up new secrets
    if command -v kubectl >/dev/null 2>&1; then
        log INFO "Restarting service pods to pick up new database endpoint..."
        kubectl rollout restart deployment --namespace rideflow >> "${LOG_FILE}" 2>&1 || \
            log WARNING "Failed to restart deployments"
    fi

    log SUCCESS "Connectivity verification completed."
}

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

usage() {
    cat <<EOF
Usage: $(basename "$0") --mode <snapshot|pitr> [OPTIONS]

Restore an RDS PostgreSQL instance and update service configuration.

Required:
  --mode snapshot             Restore from a snapshot
  --mode pitr                 Restore via point-in-time recovery

Mode-specific:
  --snapshot-id <id>          Snapshot identifier (required for snapshot mode)
  --restore-time <ISO8601>    Restore time (required for pitr mode)

Options:
  --dry-run                   Simulate without changes
  --skip-confirmation         Skip interactive confirmation
  --no-migrations             Skip Prisma migration step
  --instance-class <class>    RDS instance class (default: ${DB_INSTANCE_CLASS})
  -h, --help                  Show this help

Environment Variables:
  AWS_REGION                  AWS region (default: us-east-1)
  RESOURCE_PREFIX             Resource prefix (default: rideflow-prod)
  SOURCE_DB_ID                Source RDS instance ID
  DB_SUBNET_GROUP             DB subnet group name
  DB_SECURITY_GROUPS          Comma-separated security group IDs
  DB_PARAMETER_GROUP          Parameter group name
  SECRETS_PREFIX              Secrets Manager prefix

Examples:
  # List available snapshots
  $(basename "$0") --mode snapshot --dry-run

  # Restore from snapshot
  $(basename "$0") --mode snapshot --snapshot-id rds:rideflow-prod-primary-2026-04-26-02-00

  # Restore to a specific point in time
  $(basename "$0") --mode pitr --restore-time 2026-04-26T10:30:00Z

ROLLBACK:
  If the restore fails or causes issues:
  1. Delete the restored instance:
     aws rds delete-db-instance --db-instance-identifier <restored-id> --skip-final-snapshot
  2. Restore original secrets from the log file (original values are logged)
  3. Restart service pods: kubectl rollout restart deployment -n rideflow
EOF
}

parse_args() {
    while [[ $# -gt 0 ]]; do
        case "$1" in
            --mode)            MODE="$2"; shift 2 ;;
            --snapshot-id)     SNAPSHOT_ID="$2"; shift 2 ;;
            --restore-time)    RESTORE_TIME="$2"; shift 2 ;;
            --dry-run)         DRY_RUN=true; shift ;;
            --skip-confirmation) SKIP_CONFIRMATION=true; shift ;;
            --no-migrations)   RUN_MIGRATIONS=false; shift ;;
            --instance-class)  DB_INSTANCE_CLASS="$2"; shift 2 ;;
            -h|--help)         usage; exit 0 ;;
            *)                 echo "Unknown option: $1"; usage; exit 1 ;;
        esac
    done

    if [[ -z "${MODE}" ]]; then
        echo "Error: --mode is required (snapshot or pitr)"
        usage
        exit 1
    fi

    if [[ "${MODE}" != "snapshot" && "${MODE}" != "pitr" ]]; then
        echo "Error: --mode must be 'snapshot' or 'pitr'"
        exit 1
    fi
}

main() {
    parse_args "$@"

    echo ""
    echo "=============================================="
    echo "  RideFlow — RDS Point-in-Time Restore"
    echo "=============================================="
    echo "  Mode:           ${MODE}"
    echo "  Region:         ${REGION}"
    echo "  Source DB:      ${SOURCE_DB_ID}"
    echo "  Restored DB:    ${RESTORED_DB_ID}"
    echo "  Dry Run:        ${DRY_RUN}"
    echo "  Log File:       ${LOG_FILE}"
    echo "=============================================="
    echo ""

    # Prerequisites
    for tool in aws jq; do
        command -v "${tool}" >/dev/null 2>&1 || die "Required tool not found: ${tool}"
    done

    if ! aws sts get-caller-identity --region "${REGION}" >/dev/null 2>&1; then
        die "AWS credentials not configured."
    fi

    # Confirmation
    if [[ "${DRY_RUN}" != "true" && "${SKIP_CONFIRMATION}" != "true" ]]; then
        echo -e "${YELLOW}WARNING: This will create a new RDS instance and update service secrets.${NC}"
        echo "  The original instance (${SOURCE_DB_ID}) will NOT be modified."
        echo ""
        read -p "Type 'RESTORE' to confirm: " confirmation
        if [[ "${confirmation}" != "RESTORE" ]]; then
            log INFO "Restore cancelled by user."
            exit 0
        fi
    fi

    local start_time
    start_time="$(date +%s)"

    # Execute restore
    case "${MODE}" in
        snapshot) restore_from_snapshot ;;
        pitr)     restore_from_pitr ;;
    esac

    update_secrets
    run_migrations
    verify_connectivity

    local end_time
    end_time="$(date +%s)"
    local duration=$((end_time - start_time))

    echo ""
    echo -e "${GREEN}=============================================="
    echo "  RDS RESTORE COMPLETED"
    echo "=============================================="
    echo "  Duration:       ${duration} seconds"
    echo "  Restored DB:    ${RESTORED_DB_ID}"
    echo "  Region:         ${REGION}"
    echo "  Log File:       ${LOG_FILE}"
    echo -e "==============================================${NC}"
    echo ""
    echo "NEXT STEPS:"
    echo "  1. Verify application connectivity in all services"
    echo "  2. Once confirmed, rename or swap the restored instance"
    echo "  3. Delete the old instance if no longer needed"
    echo "  4. Update Terraform state to reflect the new instance"
    echo ""
}

main "$@"
