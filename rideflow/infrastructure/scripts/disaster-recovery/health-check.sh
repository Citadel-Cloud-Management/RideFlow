#!/bin/bash
# ===========================================
# RideFlow Multi-Region Health Check Script
# Monitors all regions and reports health status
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
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
REPORT_FILE="${SCRIPT_DIR}/health_report_${TIMESTAMP}.txt"
JSON_REPORT="${SCRIPT_DIR}/health_report_${TIMESTAMP}.json"

# Regions configuration
declare -A REGIONS=(
    [primary]="eastus"
    [secondary]="westus2"
    [tertiary]="westeurope"
)

declare -A RESOURCE_GROUPS=(
    [primary]="rideflow-prod-primary-rg"
    [secondary]="rideflow-prod-secondary-rg"
    [tertiary]="rideflow-prod-tertiary-rg"
)

# Health check thresholds
RESPONSE_TIME_THRESHOLD=5000  # milliseconds
ERROR_RATE_THRESHOLD=5        # percentage

# ===========================================
# UTILITY FUNCTIONS
# ===========================================
log_info() {
    echo -e "${BLUE}[INFO]${NC} $1" | tee -a "$REPORT_FILE"
}

log_success() {
    echo -e "${GREEN}[✓]${NC} $1" | tee -a "$REPORT_FILE"
}

log_warning() {
    echo -e "${YELLOW}[⚠]${NC} $1" | tee -a "$REPORT_FILE"
}

log_error() {
    echo -e "${RED}[✗]${NC} $1" | tee -a "$REPORT_FILE"
}

separator() {
    echo "==========================================" | tee -a "$REPORT_FILE"
}

# ===========================================
# HEALTH CHECK FUNCTIONS
# ===========================================
check_aks_health() {
    local region_key=$1
    local region=${REGIONS[$region_key]}
    local rg=${RESOURCE_GROUPS[$region_key]}
    local aks_name="rideflow-prod-${region_key}-aks"

    log_info "Checking AKS cluster: $aks_name"

    # Check cluster status
    local status=$(az aks show --name "$aks_name" --resource-group "$rg" --query "powerState.code" -o tsv 2>/dev/null || echo "Unknown")

    if [[ "$status" == "Running" ]]; then
        log_success "AKS cluster is running"

        # Check node health
        local nodes=$(az aks show --name "$aks_name" --resource-group "$rg" --query "agentPoolProfiles[0].count" -o tsv)
        local max_nodes=$(az aks show --name "$aks_name" --resource-group "$rg" --query "agentPoolProfiles[0].maxCount" -o tsv)
        log_info "  Node count: $nodes / $max_nodes (current/max)"

        # Get kubeconfig and check pod health
        az aks get-credentials --name "$aks_name" --resource-group "$rg" --overwrite-existing > /dev/null 2>&1

        local unhealthy_pods=$(kubectl get pods -n rideflow --field-selector=status.phase!=Running --no-headers 2>/dev/null | wc -l)
        if [[ $unhealthy_pods -eq 0 ]]; then
            log_success "All pods are healthy"
        else
            log_warning "$unhealthy_pods pods are not in Running state"
        fi

        return 0
    else
        log_error "AKS cluster is not running: $status"
        return 1
    fi
}

check_postgres_health() {
    local region_key=$1
    local rg=${RESOURCE_GROUPS[$region_key]}
    local pg_name="rideflow-prod-${region_key}-postgres"

    log_info "Checking PostgreSQL: $pg_name"

    local status=$(az postgres flexible-server show --name "$pg_name" --resource-group "$rg" --query "state" -o tsv 2>/dev/null || echo "Unknown")

    if [[ "$status" == "Ready" ]]; then
        log_success "PostgreSQL is ready"

        # Check replication lag (if replica)
        if [[ "$region_key" != "primary" ]]; then
            log_info "  Replication role: Replica"
            # In production, check replication lag here
        else
            log_info "  Replication role: Primary"
        fi

        # Check storage utilization
        local storage_mb=$(az postgres flexible-server show --name "$pg_name" --resource-group "$rg" --query "storage.storageSizeGb" -o tsv)
        log_info "  Storage size: ${storage_mb}GB"

        return 0
    else
        log_error "PostgreSQL is not ready: $status"
        return 1
    fi
}

check_redis_health() {
    local region_key=$1
    local rg=${RESOURCE_GROUPS[$region_key]}
    local redis_name="rideflowprod${region_key}redis"

    log_info "Checking Redis cache: $redis_name"

    local status=$(az redis show --name "$redis_name" --resource-group "$rg" --query "provisioningState" -o tsv 2>/dev/null || echo "Unknown")

    if [[ "$status" == "Succeeded" ]]; then
        log_success "Redis cache is healthy"

        # Check SSL enabled
        local ssl_enabled=$(az redis show --name "$redis_name" --resource-group "$rg" --query "enableNonSslPort" -o tsv)
        if [[ "$ssl_enabled" == "false" ]]; then
            log_success "  SSL-only mode: Enabled"
        else
            log_warning "  SSL-only mode: Disabled (security risk)"
        fi

        return 0
    else
        log_error "Redis cache is not healthy: $status"
        return 1
    fi
}

check_endpoint_response() {
    local endpoint=$1
    local path=${2:-/health}

    log_info "Checking endpoint: https://${endpoint}${path}"

    local start_time=$(date +%s%N)
    local http_code=$(curl -s -o /dev/null -w "%{http_code}" --max-time 10 "https://${endpoint}${path}" 2>/dev/null || echo "000")
    local end_time=$(date +%s%N)
    local response_time=$(( (end_time - start_time) / 1000000 ))  # Convert to milliseconds

    if [[ "$http_code" == "200" ]]; then
        if [[ $response_time -lt $RESPONSE_TIME_THRESHOLD ]]; then
            log_success "Endpoint healthy (${response_time}ms)"
        else
            log_warning "Endpoint slow (${response_time}ms > ${RESPONSE_TIME_THRESHOLD}ms)"
        fi
        return 0
    else
        log_error "Endpoint unhealthy (HTTP $http_code)"
        return 1
    fi
}

check_traffic_manager() {
    log_info "Checking Traffic Manager configuration"

    local tm_profile="rideflow-prod-tm-profile"
    local tm_rg="rideflow-prod-global-rg"

    local status=$(az network traffic-manager profile show --name "$tm_profile" --resource-group "$tm_rg" --query "profileStatus" -o tsv 2>/dev/null || echo "Unknown")

    if [[ "$status" == "Enabled" ]]; then
        log_success "Traffic Manager is enabled"

        # Check endpoint status
        local endpoints=$(az network traffic-manager endpoint list --profile-name "$tm_profile" --resource-group "$tm_rg" --query "[].{name:name,status:endpointStatus,priority:priority}" -o table)
        echo "$endpoints" | tee -a "$REPORT_FILE"

        return 0
    else
        log_error "Traffic Manager is not enabled: $status"
        return 1
    fi
}

check_cosmos_db() {
    log_info "Checking Cosmos DB global database"

    local cosmos_account="rideflow-prod-cosmos-global"
    local cosmos_rg="rideflow-prod-global-rg"

    local status=$(az cosmosdb show --name "$cosmos_account" --resource-group "$cosmos_rg" --query "provisioningState" -o tsv 2>/dev/null || echo "Unknown")

    if [[ "$status" == "Succeeded" ]]; then
        log_success "Cosmos DB is healthy"

        # Check replication locations
        local locations=$(az cosmosdb show --name "$cosmos_account" --resource-group "$cosmos_rg" --query "writeLocations[].{location:locationName,failover:failoverPriority}" -o table)
        echo "  Replication locations:" | tee -a "$REPORT_FILE"
        echo "$locations" | tee -a "$REPORT_FILE"

        return 0
    else
        log_error "Cosmos DB is not healthy: $status"
        return 1
    fi
}

# ===========================================
# REGION HEALTH CHECK
# ===========================================
check_region_health() {
    local region_key=$1
    local region=${REGIONS[$region_key]}

    separator
    log_info "REGION: ${region_key^^} ($region)"
    separator

    local health_score=0
    local total_checks=4

    # AKS health
    if check_aks_health "$region_key"; then
        ((health_score++))
    fi
    echo ""

    # PostgreSQL health
    if check_postgres_health "$region_key"; then
        ((health_score++))
    fi
    echo ""

    # Redis health
    if check_redis_health "$region_key"; then
        ((health_score++))
    fi
    echo ""

    # Endpoint health
    local endpoint="rideflow-prod-${region_key}.azurewebsites.net"
    if check_endpoint_response "$endpoint"; then
        ((health_score++))
    fi
    echo ""

    # Calculate health percentage
    local health_percentage=$(( health_score * 100 / total_checks ))

    if [[ $health_percentage -eq 100 ]]; then
        log_success "Region health: ${health_percentage}% (${health_score}/${total_checks} checks passed)"
    elif [[ $health_percentage -ge 75 ]]; then
        log_warning "Region health: ${health_percentage}% (${health_score}/${total_checks} checks passed)"
    else
        log_error "Region health: ${health_percentage}% (${health_score}/${total_checks} checks passed)"
    fi

    return $((total_checks - health_score))
}

# ===========================================
# MAIN HEALTH CHECK
# ===========================================
main() {
    echo "RideFlow Multi-Region Health Check" | tee "$REPORT_FILE"
    echo "Timestamp: $(date)" | tee -a "$REPORT_FILE"
    separator

    # Check global services
    log_info "GLOBAL SERVICES"
    separator
    check_traffic_manager
    echo ""
    check_cosmos_db
    echo ""

    # Check each region
    local total_failures=0
    for region_key in primary secondary tertiary; do
        if ! check_region_health "$region_key"; then
            ((total_failures++)) || true
        fi
        echo ""
    done

    # Summary
    separator
    log_info "HEALTH CHECK SUMMARY"
    separator

    if [[ $total_failures -eq 0 ]]; then
        log_success "All regions are healthy!"
        log_info "Report saved to: $REPORT_FILE"
        exit 0
    elif [[ $total_failures -eq 1 ]]; then
        log_warning "1 region has health issues - review required"
        log_info "Report saved to: $REPORT_FILE"
        exit 1
    else
        log_error "$total_failures regions have health issues - immediate attention required!"
        log_info "Report saved to: $REPORT_FILE"
        exit 2
    fi
}

# Run main function
main "$@"
