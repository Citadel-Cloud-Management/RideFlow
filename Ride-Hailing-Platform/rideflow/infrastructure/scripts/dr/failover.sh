#!/usr/bin/env bash
# =============================================================================
# RideFlow Disaster Recovery — Failover Script
# =============================================================================
# Automates failover from primary region (us-east-1) to DR region (us-west-2).
#
# Steps:
#   1. Promote RDS read replica in DR region
#   2. Update Route53 to point to DR region ALB
#   3. Scale up EKS in DR region
#   4. Verify service health
#   5. Notify team via SNS
#
# Usage:
#   ./failover.sh [--dry-run] [--skip-confirmation] [--force]
#
# Prerequisites:
#   - AWS CLI v2 configured with appropriate IAM permissions
#   - kubectl configured with DR cluster context
#   - jq installed
# =============================================================================

set -euo pipefail

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

readonly SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
readonly LOG_DIR="${SCRIPT_DIR}/logs"
readonly LOG_FILE="${LOG_DIR}/failover_$(date +%Y%m%d_%H%M%S).log"
readonly STATE_FILE="${SCRIPT_DIR}/.failover_state"

# Regions
readonly PRIMARY_REGION="${PRIMARY_REGION:-us-east-1}"
readonly DR_REGION="${DR_REGION:-us-west-2}"

# Resource identifiers
readonly RESOURCE_PREFIX="${RESOURCE_PREFIX:-rideflow-prod}"
readonly RDS_REPLICA_ID="${RDS_REPLICA_ID:-${RESOURCE_PREFIX}-dr-replica}"
readonly EKS_CLUSTER_NAME="${EKS_CLUSTER_NAME:-${RESOURCE_PREFIX}-eks}"
readonly DR_EKS_CLUSTER_NAME="${DR_EKS_CLUSTER_NAME:-${RESOURCE_PREFIX}-dr-eks}"
readonly ROUTE53_ZONE_ID="${ROUTE53_ZONE_ID:-}"
readonly ROUTE53_DOMAIN="${ROUTE53_DOMAIN:-api.rideflow.io}"
readonly DR_ALB_DNS="${DR_ALB_DNS:-}"
readonly DR_ALB_HOSTED_ZONE_ID="${DR_ALB_HOSTED_ZONE_ID:-}"
readonly SNS_TOPIC_ARN="${SNS_TOPIC_ARN:-}"

# Scaling targets
readonly DR_MIN_NODE_COUNT="${DR_MIN_NODE_COUNT:-6}"
readonly DR_MAX_NODE_COUNT="${DR_MAX_NODE_COUNT:-20}"
readonly DR_DESIRED_NODE_COUNT="${DR_DESIRED_NODE_COUNT:-10}"

# Timeouts
readonly HEALTH_CHECK_TIMEOUT=300   # 5 minutes
readonly HEALTH_CHECK_INTERVAL=10
readonly RDS_PROMOTION_TIMEOUT=900  # 15 minutes

# Flags
DRY_RUN=false
SKIP_CONFIRMATION=false
FORCE=false

# ---------------------------------------------------------------------------
# Colors and Logging
# ---------------------------------------------------------------------------

readonly RED='\033[0;31m'
readonly GREEN='\033[0;32m'
readonly YELLOW='\033[1;33m'
readonly BLUE='\033[0;34m'
readonly CYAN='\033[0;36m'
readonly NC='\033[0m'

mkdir -p "${LOG_DIR}"

log() {
    local level="$1"
    shift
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
    notify_team "FAILOVER FAILED: $*" "CRITICAL"
    exit 1
}

# ---------------------------------------------------------------------------
# Prerequisite Checks
# ---------------------------------------------------------------------------

check_prerequisites() {
    log STEP "Checking prerequisites..."

    local missing=()

    command -v aws >/dev/null 2>&1 || missing+=("aws")
    command -v kubectl >/dev/null 2>&1 || missing+=("kubectl")
    command -v jq >/dev/null 2>&1 || missing+=("jq")

    if [[ ${#missing[@]} -gt 0 ]]; then
        die "Missing required tools: ${missing[*]}"
    fi

    # Verify AWS credentials
    if ! aws sts get-caller-identity --region "${DR_REGION}" >/dev/null 2>&1; then
        die "AWS credentials are not configured or lack permissions for ${DR_REGION}"
    fi

    local caller_id
    caller_id="$(aws sts get-caller-identity --region "${DR_REGION}" --output json 2>/dev/null)"
    log INFO "Running as: $(echo "${caller_id}" | jq -r '.Arn')"

    # Verify required configuration
    if [[ -z "${ROUTE53_ZONE_ID}" ]]; then
        die "ROUTE53_ZONE_ID is not set. Export it before running."
    fi
    if [[ -z "${DR_ALB_DNS}" ]]; then
        die "DR_ALB_DNS is not set. Export it before running."
    fi
    if [[ -z "${DR_ALB_HOSTED_ZONE_ID}" ]]; then
        die "DR_ALB_HOSTED_ZONE_ID is not set. Export it before running."
    fi

    log SUCCESS "All prerequisites satisfied."
}

# ---------------------------------------------------------------------------
# State Management
# ---------------------------------------------------------------------------

save_state() {
    local step="$1"
    local status="$2"
    cat > "${STATE_FILE}" <<EOF
FAILOVER_START=$(date -u +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || date +%Y-%m-%dT%H:%M:%SZ)
LAST_STEP=${step}
LAST_STATUS=${status}
PRIMARY_REGION=${PRIMARY_REGION}
DR_REGION=${DR_REGION}
RDS_REPLICA_ID=${RDS_REPLICA_ID}
LOG_FILE=${LOG_FILE}
EOF
    log INFO "State saved: step=${step}, status=${status}"
}

# ---------------------------------------------------------------------------
# Step 1: Promote RDS Read Replica
# ---------------------------------------------------------------------------

promote_rds_replica() {
    log STEP "=== Step 1/5: Promoting RDS read replica ==="

    # Verify the replica exists and is available
    local replica_status
    replica_status="$(aws rds describe-db-instances \
        --db-instance-identifier "${RDS_REPLICA_ID}" \
        --region "${DR_REGION}" \
        --query 'DBInstances[0].DBInstanceStatus' \
        --output text 2>/dev/null)" || die "Cannot find RDS replica: ${RDS_REPLICA_ID} in ${DR_REGION}"

    log INFO "Current replica status: ${replica_status}"

    if [[ "${replica_status}" != "available" ]]; then
        die "RDS replica is not in 'available' state (current: ${replica_status}). Cannot promote."
    fi

    # Check replication lag before promoting
    local replica_lag
    replica_lag="$(aws cloudwatch get-metric-statistics \
        --namespace AWS/RDS \
        --metric-name ReplicaLag \
        --dimensions Name=DBInstanceIdentifier,Value="${RDS_REPLICA_ID}" \
        --start-time "$(date -u -d '5 minutes ago' +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || date -u -v-5M +%Y-%m-%dT%H:%M:%SZ)" \
        --end-time "$(date -u +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || date -u +%Y-%m-%dT%H:%M:%SZ)" \
        --period 60 \
        --statistics Average \
        --region "${DR_REGION}" \
        --query 'Datapoints[0].Average' \
        --output text 2>/dev/null)" || replica_lag="unknown"

    log INFO "Current replication lag: ${replica_lag} seconds"

    if [[ "${DRY_RUN}" == "true" ]]; then
        log WARNING "DRY RUN: Would promote ${RDS_REPLICA_ID} to standalone instance"
        save_state "promote_rds" "dry_run"
        return 0
    fi

    # Promote the replica
    log INFO "Promoting ${RDS_REPLICA_ID} to standalone primary..."
    aws rds promote-read-replica \
        --db-instance-identifier "${RDS_REPLICA_ID}" \
        --region "${DR_REGION}" \
        >> "${LOG_FILE}" 2>&1 || die "Failed to initiate RDS replica promotion"

    # Wait for promotion to complete
    log INFO "Waiting for RDS promotion to complete (timeout: ${RDS_PROMOTION_TIMEOUT}s)..."
    local elapsed=0
    while [[ ${elapsed} -lt ${RDS_PROMOTION_TIMEOUT} ]]; do
        local status
        status="$(aws rds describe-db-instances \
            --db-instance-identifier "${RDS_REPLICA_ID}" \
            --region "${DR_REGION}" \
            --query 'DBInstances[0].DBInstanceStatus' \
            --output text 2>/dev/null)"

        if [[ "${status}" == "available" ]]; then
            # Verify it is no longer a replica
            local source_id
            source_id="$(aws rds describe-db-instances \
                --db-instance-identifier "${RDS_REPLICA_ID}" \
                --region "${DR_REGION}" \
                --query 'DBInstances[0].ReadReplicaSourceDBInstanceIdentifier' \
                --output text 2>/dev/null)"

            if [[ "${source_id}" == "None" || -z "${source_id}" ]]; then
                log SUCCESS "RDS replica promoted to standalone primary."
                save_state "promote_rds" "completed"
                return 0
            fi
        fi

        log INFO "RDS status: ${status} (${elapsed}s elapsed)..."
        sleep 15
        elapsed=$((elapsed + 15))
    done

    die "RDS promotion timed out after ${RDS_PROMOTION_TIMEOUT}s"
}

# ---------------------------------------------------------------------------
# Step 2: Update Route53 to DR Region ALB
# ---------------------------------------------------------------------------

update_route53() {
    log STEP "=== Step 2/5: Updating Route53 DNS ==="

    log INFO "Switching ${ROUTE53_DOMAIN} to DR ALB: ${DR_ALB_DNS}"

    if [[ "${DRY_RUN}" == "true" ]]; then
        log WARNING "DRY RUN: Would update Route53 record for ${ROUTE53_DOMAIN}"
        save_state "update_route53" "dry_run"
        return 0
    fi

    local change_batch
    change_batch=$(cat <<ENDJSON
{
  "Changes": [
    {
      "Action": "UPSERT",
      "ResourceRecordSet": {
        "Name": "${ROUTE53_DOMAIN}",
        "Type": "A",
        "AliasTarget": {
          "HostedZoneId": "${DR_ALB_HOSTED_ZONE_ID}",
          "DNSName": "${DR_ALB_DNS}",
          "EvaluateTargetHealth": true
        }
      }
    }
  ]
}
ENDJSON
)

    local change_id
    change_id="$(aws route53 change-resource-record-sets \
        --hosted-zone-id "${ROUTE53_ZONE_ID}" \
        --change-batch "${change_batch}" \
        --query 'ChangeInfo.Id' \
        --output text 2>>"${LOG_FILE}")" || die "Failed to update Route53 record"

    log INFO "Route53 change submitted: ${change_id}"

    # Wait for DNS propagation
    log INFO "Waiting for Route53 change to propagate..."
    aws route53 wait resource-record-sets-changed \
        --id "${change_id}" \
        >> "${LOG_FILE}" 2>&1 || log WARNING "Route53 wait timed out; change may still be propagating"

    log SUCCESS "Route53 updated: ${ROUTE53_DOMAIN} -> ${DR_ALB_DNS}"
    save_state "update_route53" "completed"
}

# ---------------------------------------------------------------------------
# Step 3: Scale Up EKS in DR Region
# ---------------------------------------------------------------------------

scale_up_eks() {
    log STEP "=== Step 3/5: Scaling up EKS in DR region ==="

    if [[ "${DRY_RUN}" == "true" ]]; then
        log WARNING "DRY RUN: Would scale EKS cluster ${DR_EKS_CLUSTER_NAME} in ${DR_REGION}"
        save_state "scale_eks" "dry_run"
        return 0
    fi

    # Update kubeconfig for DR cluster
    log INFO "Configuring kubectl for DR cluster..."
    aws eks update-kubeconfig \
        --name "${DR_EKS_CLUSTER_NAME}" \
        --region "${DR_REGION}" \
        --alias "dr-cluster" \
        >> "${LOG_FILE}" 2>&1 || die "Failed to configure kubectl for DR cluster"

    kubectl config use-context "dr-cluster" >> "${LOG_FILE}" 2>&1

    # Scale node groups
    log INFO "Scaling EKS node groups..."
    local nodegroups
    nodegroups="$(aws eks list-nodegroups \
        --cluster-name "${DR_EKS_CLUSTER_NAME}" \
        --region "${DR_REGION}" \
        --query 'nodegroups[]' \
        --output json 2>/dev/null)" || die "Failed to list EKS node groups"

    echo "${nodegroups}" | jq -r '.[]' | while read -r ng; do
        log INFO "Scaling node group: ${ng} to desired=${DR_DESIRED_NODE_COUNT}, min=${DR_MIN_NODE_COUNT}, max=${DR_MAX_NODE_COUNT}"
        aws eks update-nodegroup-config \
            --cluster-name "${DR_EKS_CLUSTER_NAME}" \
            --nodegroup-name "${ng}" \
            --region "${DR_REGION}" \
            --scaling-config "minSize=${DR_MIN_NODE_COUNT},maxSize=${DR_MAX_NODE_COUNT},desiredSize=${DR_DESIRED_NODE_COUNT}" \
            >> "${LOG_FILE}" 2>&1 || log WARNING "Failed to scale node group: ${ng}"
    done

    # Scale critical deployments
    log INFO "Scaling critical service deployments..."
    local -A service_replicas=(
        ["api-gateway"]=5
        ["auth-service"]=3
        ["ride-service"]=5
        ["payment-service"]=3
        ["matching-service"]=3
        ["notification-service"]=3
        ["driver-service"]=3
        ["user-service"]=3
        ["pricing-service"]=2
        ["fraud-service"]=2
    )

    for service in "${!service_replicas[@]}"; do
        local replicas="${service_replicas[$service]}"
        log INFO "Scaling ${service} to ${replicas} replicas..."
        kubectl scale deployment "${service}" \
            --replicas="${replicas}" \
            --namespace rideflow \
            >> "${LOG_FILE}" 2>&1 || log WARNING "Failed to scale ${service}"
    done

    # Wait for deployments to be ready
    log INFO "Waiting for deployments to become ready..."
    local ready_timeout=300
    for service in "${!service_replicas[@]}"; do
        kubectl rollout status deployment/"${service}" \
            --namespace rideflow \
            --timeout="${ready_timeout}s" \
            >> "${LOG_FILE}" 2>&1 || log WARNING "Deployment ${service} did not become ready within timeout"
    done

    log SUCCESS "EKS DR cluster scaled up successfully."
    save_state "scale_eks" "completed"
}

# ---------------------------------------------------------------------------
# Step 4: Verify Service Health
# ---------------------------------------------------------------------------

verify_health() {
    log STEP "=== Step 4/5: Verifying service health ==="

    if [[ "${DRY_RUN}" == "true" ]]; then
        log WARNING "DRY RUN: Would verify service health"
        save_state "verify_health" "dry_run"
        return 0
    fi

    local all_healthy=true
    local elapsed=0

    while [[ ${elapsed} -lt ${HEALTH_CHECK_TIMEOUT} ]]; do
        all_healthy=true

        # Check API gateway health endpoint
        local api_health
        api_health="$(curl -sf --max-time 10 "https://${ROUTE53_DOMAIN}/health" 2>/dev/null)" || api_health=""

        if [[ -n "${api_health}" ]]; then
            local status
            status="$(echo "${api_health}" | jq -r '.status' 2>/dev/null)" || status=""
            if [[ "${status}" == "ok" ]]; then
                log INFO "API gateway health: OK"
            else
                log WARNING "API gateway health: ${status}"
                all_healthy=false
            fi
        else
            log WARNING "API gateway not responding (${elapsed}s elapsed)..."
            all_healthy=false
        fi

        # Check RDS connectivity via API
        local ready_check
        ready_check="$(curl -sf --max-time 10 "https://${ROUTE53_DOMAIN}/ready" 2>/dev/null)" || ready_check=""

        if [[ -n "${ready_check}" ]]; then
            local db_status
            db_status="$(echo "${ready_check}" | jq -r '.checks.database' 2>/dev/null)" || db_status="false"
            if [[ "${db_status}" == "true" ]]; then
                log INFO "Database connectivity: OK"
            else
                log WARNING "Database connectivity: DEGRADED"
                all_healthy=false
            fi
        fi

        # Check Kubernetes pod health
        local not_ready
        not_ready="$(kubectl get pods --namespace rideflow \
            --field-selector 'status.phase!=Running' \
            --no-headers 2>/dev/null | wc -l)" || not_ready=0

        if [[ ${not_ready} -gt 0 ]]; then
            log WARNING "${not_ready} pods not in Running state"
            all_healthy=false
        else
            log INFO "All pods in Running state"
        fi

        if [[ "${all_healthy}" == "true" ]]; then
            log SUCCESS "All health checks passed."
            save_state "verify_health" "completed"
            return 0
        fi

        sleep "${HEALTH_CHECK_INTERVAL}"
        elapsed=$((elapsed + HEALTH_CHECK_INTERVAL))
    done

    if [[ "${FORCE}" == "true" ]]; then
        log WARNING "Health checks did not fully pass, but --force flag is set. Continuing."
        save_state "verify_health" "forced"
        return 0
    fi

    die "Health checks did not pass within ${HEALTH_CHECK_TIMEOUT}s. Use --force to override."
}

# ---------------------------------------------------------------------------
# Step 5: Notify Team via SNS
# ---------------------------------------------------------------------------

notify_team() {
    local message="${1}"
    local severity="${2:-INFO}"

    if [[ -z "${SNS_TOPIC_ARN}" ]]; then
        log WARNING "SNS_TOPIC_ARN not set; skipping notification."
        return 0
    fi

    if [[ "${DRY_RUN}" == "true" ]]; then
        log WARNING "DRY RUN: Would send SNS notification: ${message}"
        return 0
    fi

    local subject="[RideFlow DR] [${severity}] Failover Event"
    local full_message
    full_message=$(cat <<EOF
RideFlow Disaster Recovery Notification
========================================
Severity:  ${severity}
Time:      $(date -u +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || date +%Y-%m-%dT%H:%M:%SZ)
Primary:   ${PRIMARY_REGION}
DR Region: ${DR_REGION}

Message:
${message}

Log file: ${LOG_FILE}
EOF
)

    aws sns publish \
        --topic-arn "${SNS_TOPIC_ARN}" \
        --subject "${subject}" \
        --message "${full_message}" \
        --region "${PRIMARY_REGION}" \
        >> "${LOG_FILE}" 2>&1 || log WARNING "Failed to send SNS notification"

    log INFO "SNS notification sent: ${severity} - ${message}"
}

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

usage() {
    cat <<EOF
Usage: $(basename "$0") [OPTIONS]

Failover from primary region (${PRIMARY_REGION}) to DR region (${DR_REGION}).

Options:
  --dry-run             Simulate all steps without making changes
  --skip-confirmation   Skip the interactive confirmation prompt
  --force               Continue even if health checks fail
  -h, --help            Show this help message

Required Environment Variables:
  ROUTE53_ZONE_ID           Route53 hosted zone ID
  DR_ALB_DNS                DNS name of the DR ALB
  DR_ALB_HOSTED_ZONE_ID     Hosted zone ID for the DR ALB

Optional Environment Variables:
  PRIMARY_REGION            Primary AWS region (default: us-east-1)
  DR_REGION                 DR AWS region (default: us-west-2)
  RESOURCE_PREFIX           Resource naming prefix (default: rideflow-prod)
  RDS_REPLICA_ID            RDS replica instance ID
  EKS_CLUSTER_NAME          Primary EKS cluster name
  DR_EKS_CLUSTER_NAME       DR EKS cluster name
  SNS_TOPIC_ARN             SNS topic for notifications
  DR_MIN_NODE_COUNT         Minimum EKS nodes (default: 6)
  DR_MAX_NODE_COUNT         Maximum EKS nodes (default: 20)
  DR_DESIRED_NODE_COUNT     Desired EKS nodes (default: 10)

Examples:
  # Dry run
  $(basename "$0") --dry-run

  # Full failover
  $(basename "$0")

  # Non-interactive failover (for automation)
  $(basename "$0") --skip-confirmation --force
EOF
}

parse_args() {
    while [[ $# -gt 0 ]]; do
        case "$1" in
            --dry-run)
                DRY_RUN=true
                shift
                ;;
            --skip-confirmation)
                SKIP_CONFIRMATION=true
                shift
                ;;
            --force)
                FORCE=true
                shift
                ;;
            -h|--help)
                usage
                exit 0
                ;;
            *)
                echo "Unknown option: $1"
                usage
                exit 1
                ;;
        esac
    done
}

main() {
    parse_args "$@"

    echo ""
    echo "=============================================="
    echo "  RideFlow Disaster Recovery — FAILOVER"
    echo "=============================================="
    echo "  Primary Region:  ${PRIMARY_REGION}"
    echo "  DR Region:       ${DR_REGION}"
    echo "  RDS Replica:     ${RDS_REPLICA_ID}"
    echo "  Domain:          ${ROUTE53_DOMAIN}"
    echo "  Dry Run:         ${DRY_RUN}"
    echo "  Log File:        ${LOG_FILE}"
    echo "=============================================="
    echo ""

    if [[ "${DRY_RUN}" == "true" ]]; then
        log WARNING "=== DRY RUN MODE — No changes will be made ==="
    fi

    check_prerequisites

    # Confirmation prompt
    if [[ "${DRY_RUN}" != "true" && "${SKIP_CONFIRMATION}" != "true" ]]; then
        echo ""
        echo -e "${RED}WARNING: This will perform a PRODUCTION FAILOVER.${NC}"
        echo -e "${RED}This action will:${NC}"
        echo "  1. Promote the RDS read replica to a standalone primary"
        echo "  2. Redirect all DNS traffic to the DR region"
        echo "  3. Scale up the DR EKS cluster to handle production traffic"
        echo ""
        read -p "Type 'FAILOVER' to confirm: " confirmation
        if [[ "${confirmation}" != "FAILOVER" ]]; then
            log INFO "Failover cancelled by user."
            exit 0
        fi
    fi

    notify_team "Failover INITIATED from ${PRIMARY_REGION} to ${DR_REGION}" "WARNING"

    local start_time
    start_time="$(date +%s)"

    # Execute failover steps
    promote_rds_replica
    update_route53
    scale_up_eks
    verify_health

    local end_time
    end_time="$(date +%s)"
    local duration=$((end_time - start_time))

    # Final notification
    log STEP "=== Step 5/5: Sending completion notification ==="
    notify_team "Failover COMPLETED successfully in ${duration}s. Traffic now routed to ${DR_REGION}." "INFO"

    echo ""
    echo -e "${GREEN}=============================================="
    echo "  FAILOVER COMPLETED SUCCESSFULLY"
    echo "=============================================="
    echo "  Duration:    ${duration} seconds"
    echo "  DR Region:   ${DR_REGION}"
    echo "  Domain:      ${ROUTE53_DOMAIN}"
    echo "  Log File:    ${LOG_FILE}"
    echo -e "==============================================${NC}"
    echo ""

    save_state "completed" "success"
}

main "$@"
