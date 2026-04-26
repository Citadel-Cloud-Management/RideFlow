#!/bin/bash
# ===========================================
# RideFlow Multi-Region Failover Script
# Automates failover from failed region to healthy region
# ===========================================

set -euo pipefail

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG_FILE="${SCRIPT_DIR}/failover_$(date +%Y%m%d_%H%M%S).log"
DRY_RUN=${DRY_RUN:-false}

# Regions
PRIMARY_REGION="eastus"
SECONDARY_REGION="westus2"
TERTIARY_REGION="westeurope"

# Resource groups
PRIMARY_RG="rideflow-prod-primary-rg"
SECONDARY_RG="rideflow-prod-secondary-rg"
TERTIARY_RG="rideflow-prod-tertiary-rg"

# Traffic Manager
TM_PROFILE="rideflow-prod-tm-profile"
TM_RG="rideflow-prod-global-rg"

# ===========================================
# LOGGING FUNCTIONS
# ===========================================
log_info() {
    echo -e "${BLUE}[INFO]${NC} $(date '+%Y-%m-%d %H:%M:%S') - $1" | tee -a "$LOG_FILE"
}

log_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $(date '+%Y-%m-%d %H:%M:%S') - $1" | tee -a "$LOG_FILE"
}

log_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $(date '+%Y-%m-%d %H:%M:%S') - $1" | tee -a "$LOG_FILE"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $(date '+%Y-%m-%d %H:%M:%S') - $1" | tee -a "$LOG_FILE"
}

# ===========================================
# HEALTH CHECK FUNCTIONS
# ===========================================
check_region_health() {
    local region=$1
    local rg=$2

    log_info "Checking health of region: $region"

    # Check AKS cluster health
    local aks_name="rideflow-prod-${region}-aks"
    local aks_status=$(az aks show --name "$aks_name" --resource-group "$rg" --query "powerState.code" -o tsv 2>/dev/null || echo "Unknown")

    if [[ "$aks_status" != "Running" ]]; then
        log_error "AKS cluster $aks_name is not running: $aks_status"
        return 1
    fi

    # Check PostgreSQL health
    local pg_name="rideflow-prod-${region}-postgres"
    local pg_status=$(az postgres flexible-server show --name "$pg_name" --resource-group "$rg" --query "state" -o tsv 2>/dev/null || echo "Unknown")

    if [[ "$pg_status" != "Ready" ]]; then
        log_error "PostgreSQL server $pg_name is not ready: $pg_status"
        return 1
    fi

    # Check Redis cache health
    local redis_name="rideflowprod${region}redis"
    local redis_status=$(az redis show --name "$redis_name" --resource-group "$rg" --query "provisioningState" -o tsv 2>/dev/null || echo "Unknown")

    if [[ "$redis_status" != "Succeeded" ]]; then
        log_error "Redis cache $redis_name is not healthy: $redis_status"
        return 1
    fi

    log_success "Region $region is healthy"
    return 0
}

check_endpoint_health() {
    local endpoint=$1
    local max_retries=3
    local retry=0

    while [[ $retry -lt $max_retries ]]; do
        if curl -sf --max-time 10 "https://${endpoint}/health" > /dev/null 2>&1; then
            log_success "Endpoint $endpoint is healthy"
            return 0
        fi
        retry=$((retry + 1))
        sleep 5
    done

    log_error "Endpoint $endpoint is unhealthy after $max_retries retries"
    return 1
}

# ===========================================
# FAILOVER FUNCTIONS
# ===========================================
update_traffic_manager() {
    local from_region=$1
    local to_region=$2

    log_info "Updating Traffic Manager to route traffic from $from_region to $to_region"

    if [[ "$DRY_RUN" == "true" ]]; then
        log_warning "DRY RUN: Would disable endpoint for $from_region"
        log_warning "DRY RUN: Would enable endpoint for $to_region with priority 1"
        return 0
    fi

    # Disable failed region endpoint
    local from_endpoint="${from_region}-endpoint"
    az network traffic-manager endpoint update \
        --name "$from_endpoint" \
        --profile-name "$TM_PROFILE" \
        --resource-group "$TM_RG" \
        --type azureEndpoints \
        --endpoint-status Disabled \
        >> "$LOG_FILE" 2>&1

    log_success "Disabled Traffic Manager endpoint: $from_endpoint"

    # Enable target region endpoint with highest priority
    local to_endpoint="${to_region}-endpoint"
    az network traffic-manager endpoint update \
        --name "$to_endpoint" \
        --profile-name "$TM_PROFILE" \
        --resource-group "$TM_RG" \
        --type azureEndpoints \
        --endpoint-status Enabled \
        --priority 1 \
        >> "$LOG_FILE" 2>&1

    log_success "Enabled Traffic Manager endpoint: $to_endpoint with priority 1"
}

promote_database_replica() {
    local region=$1
    local rg=$2

    log_info "Promoting database replica in $region to primary"

    if [[ "$DRY_RUN" == "true" ]]; then
        log_warning "DRY RUN: Would promote PostgreSQL in $region to primary"
        return 0
    fi

    local pg_name="rideflow-prod-${region}-postgres"

    # Promote replica to primary
    az postgres flexible-server replica promote \
        --name "$pg_name" \
        --resource-group "$rg" \
        --yes \
        >> "$LOG_FILE" 2>&1

    log_success "Promoted PostgreSQL server $pg_name to primary"
}

scale_up_region() {
    local region=$1
    local rg=$2

    log_info "Scaling up region: $region"

    if [[ "$DRY_RUN" == "true" ]]; then
        log_warning "DRY RUN: Would scale up AKS cluster in $region"
        return 0
    fi

    local aks_name="rideflow-prod-${region}-aks"

    # Scale up AKS cluster
    az aks scale \
        --name "$aks_name" \
        --resource-group "$rg" \
        --node-count 10 \
        --nodepool-name system \
        >> "$LOG_FILE" 2>&1

    log_success "Scaled up AKS cluster $aks_name to 10 nodes"

    # Update application deployments
    local context="rideflow-prod-${region}"
    kubectl config use-context "$context" >> "$LOG_FILE" 2>&1

    kubectl scale deployment/api-gateway --replicas=5 -n rideflow >> "$LOG_FILE" 2>&1
    kubectl scale deployment/auth-service --replicas=3 -n rideflow >> "$LOG_FILE" 2>&1
    kubectl scale deployment/ride-service --replicas=5 -n rideflow >> "$LOG_FILE" 2>&1

    log_success "Scaled up application deployments in $region"
}

send_alert() {
    local message=$1
    local severity=$2

    log_info "Sending alert: $message (Severity: $severity)"

    # Log to Azure Monitor
    # In production, this would send to monitoring system
    echo "$message" >> "${SCRIPT_DIR}/alerts.log"

    # Could integrate with:
    # - Azure Monitor Action Groups
    # - PagerDuty
    # - Slack
    # - Email
}

# ===========================================
# MAIN FAILOVER LOGIC
# ===========================================
perform_failover() {
    local failed_region=$1
    local target_region=$2

    log_info "=========================================="
    log_info "INITIATING FAILOVER"
    log_info "Failed Region: $failed_region"
    log_info "Target Region: $target_region"
    log_info "Dry Run: $DRY_RUN"
    log_info "=========================================="

    # Determine resource groups
    local failed_rg target_rg
    case $failed_region in
        primary)
            failed_rg=$PRIMARY_RG
            ;;
        secondary)
            failed_rg=$SECONDARY_RG
            ;;
        tertiary)
            failed_rg=$TERTIARY_RG
            ;;
    esac

    case $target_region in
        primary)
            target_rg=$PRIMARY_RG
            ;;
        secondary)
            target_rg=$SECONDARY_RG
            ;;
        tertiary)
            target_rg=$TERTIARY_RG
            ;;
    esac

    # Step 1: Verify target region health
    log_info "Step 1: Verifying target region health"
    if ! check_region_health "$target_region" "$target_rg"; then
        log_error "Target region $target_region is not healthy. Failover aborted."
        send_alert "Failover FAILED: Target region $target_region is unhealthy" "critical"
        exit 1
    fi

    # Step 2: Update Traffic Manager
    log_info "Step 2: Updating Traffic Manager routing"
    update_traffic_manager "$failed_region" "$target_region"

    # Step 3: Promote database replica
    log_info "Step 3: Promoting database replica to primary"
    promote_database_replica "$target_region" "$target_rg"

    # Step 4: Scale up target region
    log_info "Step 4: Scaling up target region"
    scale_up_region "$target_region" "$target_rg"

    # Step 5: Wait for stabilization
    log_info "Step 5: Waiting for services to stabilize (60 seconds)"
    if [[ "$DRY_RUN" != "true" ]]; then
        sleep 60
    fi

    # Step 6: Verify failover success
    log_info "Step 6: Verifying failover success"
    local tm_endpoint="${target_region}-endpoint.trafficmanager.net"
    if check_endpoint_health "$tm_endpoint"; then
        log_success "=========================================="
        log_success "FAILOVER COMPLETED SUCCESSFULLY"
        log_success "Traffic now routing to: $target_region"
        log_success "=========================================="
        send_alert "Failover SUCCESSFUL: Traffic now routing to $target_region" "warning"
        return 0
    else
        log_error "=========================================="
        log_error "FAILOVER VERIFICATION FAILED"
        log_error "Manual intervention required"
        log_error "=========================================="
        send_alert "Failover verification FAILED: Manual intervention required" "critical"
        return 1
    fi
}

# ===========================================
# MAIN SCRIPT
# ===========================================
main() {
    log_info "RideFlow Multi-Region Failover Script"
    log_info "Log file: $LOG_FILE"

    # Parse arguments
    if [[ $# -lt 2 ]]; then
        echo "Usage: $0 <failed_region> <target_region> [--dry-run]"
        echo "Regions: primary, secondary, tertiary"
        echo "Example: $0 primary secondary"
        echo "Example: $0 primary secondary --dry-run"
        exit 1
    fi

    local failed_region=$1
    local target_region=$2

    if [[ "${3:-}" == "--dry-run" ]]; then
        DRY_RUN=true
        log_warning "Running in DRY RUN mode - no changes will be made"
    fi

    # Validate regions
    if [[ ! "$failed_region" =~ ^(primary|secondary|tertiary)$ ]]; then
        log_error "Invalid failed region: $failed_region"
        exit 1
    fi

    if [[ ! "$target_region" =~ ^(primary|secondary|tertiary)$ ]]; then
        log_error "Invalid target region: $target_region"
        exit 1
    fi

    if [[ "$failed_region" == "$target_region" ]]; then
        log_error "Failed region and target region cannot be the same"
        exit 1
    fi

    # Confirm failover
    if [[ "$DRY_RUN" != "true" ]]; then
        echo -e "${YELLOW}WARNING: This will initiate a failover from $failed_region to $target_region${NC}"
        read -p "Are you sure you want to continue? (yes/no): " confirm
        if [[ "$confirm" != "yes" ]]; then
            log_info "Failover cancelled by user"
            exit 0
        fi
    fi

    # Perform failover
    perform_failover "$failed_region" "$target_region"

    log_info "Failover script completed. Check log file: $LOG_FILE"
}

# Run main function
main "$@"
