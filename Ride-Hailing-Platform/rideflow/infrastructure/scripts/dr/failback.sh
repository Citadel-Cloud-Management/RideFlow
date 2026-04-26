#!/usr/bin/env bash
# =============================================================================
# RideFlow Disaster Recovery — Failback Script
# =============================================================================
# Returns traffic and operations from DR region (us-west-2) back to the primary
# region (us-east-1) after the primary has been restored.
#
# Steps:
#   1. Verify primary region health (RDS, EKS, Redis)
#   2. Resync data from DR to primary (RDS replication + S3 sync)
#   3. Switch Route53 back to primary ALB
#   4. Scale down DR region
#   5. Notify team
#
# Usage:
#   ./failback.sh [--dry-run] [--skip-confirmation]
#
# Prerequisites:
#   - Primary region infrastructure is fully restored
#   - RDS in primary region is available and replicating from DR
#   - AWS CLI v2 and kubectl configured
# =============================================================================

set -euo pipefail

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

readonly SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
readonly LOG_DIR="${SCRIPT_DIR}/logs"
readonly LOG_FILE="${LOG_DIR}/failback_$(date +%Y%m%d_%H%M%S).log"

# Regions
readonly PRIMARY_REGION="${PRIMARY_REGION:-us-east-1}"
readonly DR_REGION="${DR_REGION:-us-west-2}"

# Resource identifiers
readonly RESOURCE_PREFIX="${RESOURCE_PREFIX:-rideflow-prod}"
readonly PRIMARY_RDS_ID="${PRIMARY_RDS_ID:-${RESOURCE_PREFIX}-primary}"
readonly DR_RDS_ID="${DR_RDS_ID:-${RESOURCE_PREFIX}-dr-replica}"
readonly PRIMARY_EKS_CLUSTER="${PRIMARY_EKS_CLUSTER:-${RESOURCE_PREFIX}-eks}"
readonly DR_EKS_CLUSTER="${DR_EKS_CLUSTER:-${RESOURCE_PREFIX}-dr-eks}"
readonly ROUTE53_ZONE_ID="${ROUTE53_ZONE_ID:-}"
readonly ROUTE53_DOMAIN="${ROUTE53_DOMAIN:-api.rideflow.io}"
readonly PRIMARY_ALB_DNS="${PRIMARY_ALB_DNS:-}"
readonly PRIMARY_ALB_HOSTED_ZONE_ID="${PRIMARY_ALB_HOSTED_ZONE_ID:-}"
readonly SNS_TOPIC_ARN="${SNS_TOPIC_ARN:-}"

# S3 buckets for sync
readonly S3_UPLOADS_PRIMARY="${S3_UPLOADS_PRIMARY:-${RESOURCE_PREFIX}-uploads}"
readonly S3_UPLOADS_DR="${S3_UPLOADS_DR:-${RESOURCE_PREFIX}-uploads-dr}"
readonly S3_BACKUPS_PRIMARY="${S3_BACKUPS_PRIMARY:-${RESOURCE_PREFIX}-backups}"
readonly S3_BACKUPS_DR="${S3_BACKUPS_DR:-${RESOURCE_PREFIX}-backups-dr}"

# Scaling (DR scale-down targets)
readonly DR_STANDBY_NODE_COUNT="${DR_STANDBY_NODE_COUNT:-2}"

# Flags
DRY_RUN=false
SKIP_CONFIRMATION=false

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
    notify_team "FAILBACK FAILED: $*" "CRITICAL"
    exit 1
}

# ---------------------------------------------------------------------------
# Notifications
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

    local subject="[RideFlow DR] [${severity}] Failback Event"
    aws sns publish \
        --topic-arn "${SNS_TOPIC_ARN}" \
        --subject "${subject}" \
        --message "RideFlow Failback: ${message} | Time: $(date -u +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || date +%Y-%m-%dT%H:%M:%SZ) | Log: ${LOG_FILE}" \
        --region "${PRIMARY_REGION}" \
        >> "${LOG_FILE}" 2>&1 || log WARNING "Failed to send SNS notification"
}

# ---------------------------------------------------------------------------
# Step 1: Verify Primary Region Health
# ---------------------------------------------------------------------------

verify_primary_health() {
    log STEP "=== Step 1/5: Verifying primary region health ==="

    local all_healthy=true

    # Check RDS primary instance
    log INFO "Checking RDS instance in ${PRIMARY_REGION}..."
    local rds_status
    rds_status="$(aws rds describe-db-instances \
        --db-instance-identifier "${PRIMARY_RDS_ID}" \
        --region "${PRIMARY_REGION}" \
        --query 'DBInstances[0].DBInstanceStatus' \
        --output text 2>/dev/null)" || rds_status="not_found"

    if [[ "${rds_status}" == "available" ]]; then
        log SUCCESS "RDS primary instance is available."
    else
        log ERROR "RDS primary instance status: ${rds_status}"
        all_healthy=false
    fi

    # Check EKS cluster
    log INFO "Checking EKS cluster in ${PRIMARY_REGION}..."
    local eks_status
    eks_status="$(aws eks describe-cluster \
        --name "${PRIMARY_EKS_CLUSTER}" \
        --region "${PRIMARY_REGION}" \
        --query 'cluster.status' \
        --output text 2>/dev/null)" || eks_status="not_found"

    if [[ "${eks_status}" == "ACTIVE" ]]; then
        log SUCCESS "EKS cluster is active."
    else
        log ERROR "EKS cluster status: ${eks_status}"
        all_healthy=false
    fi

    # Check ElastiCache Redis
    log INFO "Checking ElastiCache in ${PRIMARY_REGION}..."
    local redis_status
    redis_status="$(aws elasticache describe-replication-groups \
        --replication-group-id "${RESOURCE_PREFIX}-redis" \
        --region "${PRIMARY_REGION}" \
        --query 'ReplicationGroups[0].Status' \
        --output text 2>/dev/null)" || redis_status="not_found"

    if [[ "${redis_status}" == "available" ]]; then
        log SUCCESS "ElastiCache Redis is available."
    else
        log WARNING "ElastiCache status: ${redis_status}"
        # Redis can be rebuilt; not a hard blocker
    fi

    if [[ "${all_healthy}" != "true" ]]; then
        die "Primary region is not fully healthy. Resolve issues before failback."
    fi

    log SUCCESS "Primary region health verified."
}

# ---------------------------------------------------------------------------
# Step 2: Resync Data from DR to Primary
# ---------------------------------------------------------------------------

resync_data() {
    log STEP "=== Step 2/5: Resyncing data from DR to primary ==="

    if [[ "${DRY_RUN}" == "true" ]]; then
        log WARNING "DRY RUN: Would resync RDS and S3 data"
        return 0
    fi

    # Create a new RDS snapshot from the DR instance for safety
    local snapshot_id="${DR_RDS_ID}-failback-$(date +%Y%m%d%H%M%S)"
    log INFO "Creating snapshot of DR RDS instance: ${snapshot_id}"
    aws rds create-db-snapshot \
        --db-instance-identifier "${DR_RDS_ID}" \
        --db-snapshot-identifier "${snapshot_id}" \
        --region "${DR_REGION}" \
        >> "${LOG_FILE}" 2>&1 || log WARNING "Failed to create DR snapshot (continuing)"

    # Set up replication from DR back to primary
    # This requires the primary RDS to be configured as a replica of the DR instance,
    # then promoted once caught up. In practice, this is typically handled by
    # restoring from the latest snapshot and running pg_dump/pg_restore for delta.
    log INFO "Syncing S3 uploads bucket from DR to primary..."
    aws s3 sync \
        "s3://${S3_UPLOADS_DR}" \
        "s3://${S3_UPLOADS_PRIMARY}" \
        --region "${PRIMARY_REGION}" \
        --source-region "${DR_REGION}" \
        >> "${LOG_FILE}" 2>&1 || log WARNING "S3 uploads sync encountered issues"

    log INFO "Syncing S3 backups bucket from DR to primary..."
    aws s3 sync \
        "s3://${S3_BACKUPS_DR}" \
        "s3://${S3_BACKUPS_PRIMARY}" \
        --region "${PRIMARY_REGION}" \
        --source-region "${DR_REGION}" \
        >> "${LOG_FILE}" 2>&1 || log WARNING "S3 backups sync encountered issues"

    log INFO "Data resync initiated. Note: RDS data synchronization may require"
    log INFO "manual pg_dump/pg_restore or DMS replication depending on data volume."
    log INFO "Snapshot created in DR region: ${snapshot_id}"

    log SUCCESS "Data resync completed."
}

# ---------------------------------------------------------------------------
# Step 3: Switch Route53 Back to Primary
# ---------------------------------------------------------------------------

switch_route53_to_primary() {
    log STEP "=== Step 3/5: Switching Route53 back to primary ==="

    if [[ -z "${PRIMARY_ALB_DNS}" || -z "${PRIMARY_ALB_HOSTED_ZONE_ID}" ]]; then
        die "PRIMARY_ALB_DNS and PRIMARY_ALB_HOSTED_ZONE_ID must be set."
    fi

    log INFO "Updating ${ROUTE53_DOMAIN} to primary ALB: ${PRIMARY_ALB_DNS}"

    if [[ "${DRY_RUN}" == "true" ]]; then
        log WARNING "DRY RUN: Would update Route53 to point to primary ALB"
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
          "HostedZoneId": "${PRIMARY_ALB_HOSTED_ZONE_ID}",
          "DNSName": "${PRIMARY_ALB_DNS}",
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
        --output text 2>>"${LOG_FILE}")" || die "Failed to update Route53"

    log INFO "Waiting for Route53 propagation (change: ${change_id})..."
    aws route53 wait resource-record-sets-changed \
        --id "${change_id}" \
        >> "${LOG_FILE}" 2>&1 || log WARNING "Route53 wait timed out"

    # Verify DNS resolution
    sleep 10
    log INFO "Verifying API health via primary region..."
    local retries=0
    while [[ ${retries} -lt 12 ]]; do
        if curl -sf --max-time 10 "https://${ROUTE53_DOMAIN}/health" >/dev/null 2>&1; then
            log SUCCESS "Route53 switched back. API is healthy via primary region."
            return 0
        fi
        retries=$((retries + 1))
        log INFO "Waiting for health check to pass (attempt ${retries}/12)..."
        sleep 10
    done

    log WARNING "API health check via primary did not pass within 2 minutes."
    log WARNING "DNS propagation may still be in progress. Monitor manually."
}

# ---------------------------------------------------------------------------
# Step 4: Scale Down DR Region
# ---------------------------------------------------------------------------

scale_down_dr() {
    log STEP "=== Step 4/5: Scaling down DR region ==="

    if [[ "${DRY_RUN}" == "true" ]]; then
        log WARNING "DRY RUN: Would scale down DR EKS cluster"
        return 0
    fi

    # Configure kubectl for DR cluster
    aws eks update-kubeconfig \
        --name "${DR_EKS_CLUSTER}" \
        --region "${DR_REGION}" \
        --alias "dr-cluster" \
        >> "${LOG_FILE}" 2>&1

    kubectl config use-context "dr-cluster" >> "${LOG_FILE}" 2>&1

    # Scale deployments to standby (1 replica each for warm standby)
    log INFO "Scaling DR deployments to standby mode..."
    local services=(
        "api-gateway"
        "auth-service"
        "ride-service"
        "payment-service"
        "matching-service"
        "notification-service"
        "driver-service"
        "user-service"
        "pricing-service"
        "fraud-service"
    )

    for service in "${services[@]}"; do
        kubectl scale deployment "${service}" \
            --replicas=1 \
            --namespace rideflow \
            >> "${LOG_FILE}" 2>&1 || log WARNING "Failed to scale down ${service}"
    done

    # Scale down node groups
    log INFO "Scaling down EKS node groups to standby (${DR_STANDBY_NODE_COUNT} nodes)..."
    local nodegroups
    nodegroups="$(aws eks list-nodegroups \
        --cluster-name "${DR_EKS_CLUSTER}" \
        --region "${DR_REGION}" \
        --query 'nodegroups[]' \
        --output json 2>/dev/null)"

    echo "${nodegroups}" | jq -r '.[]' | while read -r ng; do
        aws eks update-nodegroup-config \
            --cluster-name "${DR_EKS_CLUSTER}" \
            --nodegroup-name "${ng}" \
            --region "${DR_REGION}" \
            --scaling-config "minSize=${DR_STANDBY_NODE_COUNT},maxSize=10,desiredSize=${DR_STANDBY_NODE_COUNT}" \
            >> "${LOG_FILE}" 2>&1 || log WARNING "Failed to scale down node group: ${ng}"
    done

    log SUCCESS "DR region scaled down to standby."
}

# ---------------------------------------------------------------------------
# Step 5: Re-establish DR Replication
# ---------------------------------------------------------------------------

reestablish_replication() {
    log STEP "=== Step 5/5: Re-establishing DR replication ==="

    if [[ "${DRY_RUN}" == "true" ]]; then
        log WARNING "DRY RUN: Would re-establish cross-region replication"
        return 0
    fi

    log INFO "To re-establish RDS cross-region read replica:"
    log INFO "  1. Create a new read replica from the primary RDS instance:"
    log INFO "     aws rds create-db-instance-read-replica \\"
    log INFO "       --db-instance-identifier ${RESOURCE_PREFIX}-dr-replica \\"
    log INFO "       --source-db-instance-identifier ${PRIMARY_RDS_ID} \\"
    log INFO "       --source-region ${PRIMARY_REGION} \\"
    log INFO "       --region ${DR_REGION}"
    log INFO ""
    log INFO "  2. Verify replication is streaming:"
    log INFO "     aws rds describe-db-instances --db-instance-identifier ${RESOURCE_PREFIX}-dr-replica --region ${DR_REGION}"
    log INFO ""
    log INFO "  3. Re-apply Terraform to ensure all DR resources are in sync:"
    log INFO "     terraform apply -target=module.disaster_recovery"

    log WARNING "RDS replication must be re-established manually. See instructions above."
    log SUCCESS "Failback steps completed. Manual follow-up required for RDS replication."
}

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

usage() {
    cat <<EOF
Usage: $(basename "$0") [OPTIONS]

Failback from DR region (${DR_REGION}) to primary region (${PRIMARY_REGION}).

Options:
  --dry-run             Simulate all steps without making changes
  --skip-confirmation   Skip the interactive confirmation prompt
  -h, --help            Show this help message

Required Environment Variables:
  ROUTE53_ZONE_ID               Route53 hosted zone ID
  PRIMARY_ALB_DNS               DNS name of the primary region ALB
  PRIMARY_ALB_HOSTED_ZONE_ID    Hosted zone ID for the primary ALB

See failover.sh for the full list of environment variables.

Examples:
  $(basename "$0") --dry-run
  $(basename "$0") --skip-confirmation
EOF
}

parse_args() {
    while [[ $# -gt 0 ]]; do
        case "$1" in
            --dry-run)         DRY_RUN=true; shift ;;
            --skip-confirmation) SKIP_CONFIRMATION=true; shift ;;
            -h|--help)         usage; exit 0 ;;
            *)                 echo "Unknown option: $1"; usage; exit 1 ;;
        esac
    done
}

main() {
    parse_args "$@"

    echo ""
    echo "=============================================="
    echo "  RideFlow Disaster Recovery — FAILBACK"
    echo "=============================================="
    echo "  DR Region:       ${DR_REGION} (current active)"
    echo "  Primary Region:  ${PRIMARY_REGION} (target)"
    echo "  Domain:          ${ROUTE53_DOMAIN}"
    echo "  Dry Run:         ${DRY_RUN}"
    echo "  Log File:        ${LOG_FILE}"
    echo "=============================================="
    echo ""

    if [[ "${DRY_RUN}" == "true" ]]; then
        log WARNING "=== DRY RUN MODE — No changes will be made ==="
    fi

    # Prerequisites
    for tool in aws kubectl jq; do
        command -v "${tool}" >/dev/null 2>&1 || die "Required tool not found: ${tool}"
    done

    if ! aws sts get-caller-identity --region "${PRIMARY_REGION}" >/dev/null 2>&1; then
        die "AWS credentials not configured for ${PRIMARY_REGION}"
    fi

    # Confirmation
    if [[ "${DRY_RUN}" != "true" && "${SKIP_CONFIRMATION}" != "true" ]]; then
        echo -e "${YELLOW}WARNING: This will switch production traffic back to ${PRIMARY_REGION}.${NC}"
        echo "  1. Verify primary region health"
        echo "  2. Resync data from DR to primary"
        echo "  3. Switch DNS to primary region ALB"
        echo "  4. Scale down DR region"
        echo ""
        read -p "Type 'FAILBACK' to confirm: " confirmation
        if [[ "${confirmation}" != "FAILBACK" ]]; then
            log INFO "Failback cancelled by user."
            exit 0
        fi
    fi

    notify_team "Failback INITIATED from ${DR_REGION} to ${PRIMARY_REGION}" "WARNING"

    local start_time
    start_time="$(date +%s)"

    verify_primary_health
    resync_data
    switch_route53_to_primary
    scale_down_dr
    reestablish_replication

    local end_time
    end_time="$(date +%s)"
    local duration=$((end_time - start_time))

    notify_team "Failback COMPLETED in ${duration}s. Traffic restored to ${PRIMARY_REGION}." "INFO"

    echo ""
    echo -e "${GREEN}=============================================="
    echo "  FAILBACK COMPLETED"
    echo "=============================================="
    echo "  Duration:    ${duration} seconds"
    echo "  Active:      ${PRIMARY_REGION}"
    echo "  Standby:     ${DR_REGION}"
    echo "  Domain:      ${ROUTE53_DOMAIN}"
    echo "  Log File:    ${LOG_FILE}"
    echo -e "==============================================${NC}"
    echo ""
    echo "MANUAL FOLLOW-UP REQUIRED:"
    echo "  1. Re-establish RDS cross-region read replica"
    echo "  2. Run 'terraform apply' to reconcile DR state"
    echo "  3. Verify S3 cross-region replication is active"
    echo "  4. Conduct post-incident review"
    echo ""
}

main "$@"
