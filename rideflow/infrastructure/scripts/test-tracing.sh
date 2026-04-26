#!/bin/bash

# ============================================================================
# RideFlow Distributed Tracing Test Script
# ============================================================================
# This script helps verify that distributed tracing is working correctly
# ============================================================================

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Configuration
JAEGER_UI_URL="http://localhost:16686"
JAEGER_HEALTH_URL="http://localhost:16686"
JAEGER_COLLECTOR_URL="http://localhost:4318/v1/traces"

echo "============================================================================"
echo "RideFlow Distributed Tracing Test"
echo "============================================================================"
echo ""

# Function to print colored output
print_status() {
    if [ $1 -eq 0 ]; then
        echo -e "${GREEN}✓${NC} $2"
    else
        echo -e "${RED}✗${NC} $2"
    fi
}

print_info() {
    echo -e "${YELLOW}ℹ${NC} $1"
}

# Test 1: Check if Jaeger is running
echo "Test 1: Checking if Jaeger is running..."
if docker ps | grep -q "rideflow-jaeger"; then
    print_status 0 "Jaeger container is running"
else
    print_status 1 "Jaeger container is NOT running"
    echo ""
    print_info "Start Jaeger with: docker-compose up -d jaeger"
    exit 1
fi

# Test 2: Check Jaeger health
echo ""
echo "Test 2: Checking Jaeger health endpoint..."
if curl -f -s "$JAEGER_HEALTH_URL" > /dev/null 2>&1; then
    print_status 0 "Jaeger UI is accessible"
else
    print_status 1 "Jaeger UI is NOT accessible"
fi

# Test 3: Check Jaeger collector endpoint
echo ""
echo "Test 3: Checking Jaeger collector endpoint..."
if curl -f -s -X POST "$JAEGER_COLLECTOR_URL" > /dev/null 2>&1; then
    print_status 0 "Jaeger collector endpoint is accessible"
else
    print_status 1 "Jaeger collector endpoint is NOT accessible"
fi

# Test 4: Check if services have tracing enabled
echo ""
echo "Test 4: Checking services for tracing initialization..."

SERVICES=("ride-service" "auth-service" "user-service" "payment-service")
for service in "${SERVICES[@]}"; do
    if docker ps | grep -q "rideflow-$service"; then
        if docker logs "rideflow-$service" 2>&1 | grep -q "Tracing initialized"; then
            print_status 0 "$service has tracing initialized"
        else
            print_status 1 "$service tracing NOT initialized (check TRACING_ENABLED env var)"
        fi
    else
        print_info "$service container not running (skipped)"
    fi
done

# Test 5: Check for recent traces
echo ""
echo "Test 5: Checking for recent traces in Jaeger..."
print_info "Please generate some traffic to your services, then press Enter to check for traces"
read -p ""

# Open Jaeger UI
if command -v xdg-open > /dev/null; then
    xdg-open "$JAEGER_UI_URL" > /dev/null 2>&1 &
elif command -v open > /dev/null; then
    open "$JAEGER_UI_URL" > /dev/null 2>&1 &
else
    print_info "Please open $JAEGER_UI_URL in your browser"
fi

echo ""
echo "============================================================================"
echo "Manual Verification Steps"
echo "============================================================================"
echo ""
echo "1. Open Jaeger UI at: $JAEGER_UI_URL"
echo ""
echo "2. In the Jaeger UI:"
echo "   - Select a service from the dropdown (e.g., ride-service)"
echo "   - Click 'Find Traces' button"
echo "   - You should see traces listed"
echo ""
echo "3. Click on a trace to view details:"
echo "   - Verify span names are meaningful (e.g., 'ride.create')"
echo "   - Check span attributes include business data"
echo "   - Look for any errors or warnings"
echo "   - Verify cross-service traces (spans from multiple services)"
echo ""
echo "4. Performance checks:"
echo "   - Check service logs for high memory usage"
echo "   - Monitor response times before/after tracing"
echo "   - CPU usage should be < 5% overhead"
echo ""
echo "============================================================================"
echo "Common Issues & Solutions"
echo "============================================================================"
echo ""
echo "No traces appearing:"
echo "  - Ensure TRACING_ENABLED=true in service environment"
echo "  - Check service logs: docker logs rideflow-[service-name]"
echo "  - Verify Jaeger endpoint: echo \$JAEGER_ENDPOINT"
echo ""
echo "Incomplete traces:"
echo "  - Ensure all services are instrumented"
echo "  - Check async operations are awaited"
echo "  - Verify network connectivity between services"
echo ""
echo "High memory usage:"
echo "  - Reduce sampling rate in tracer configuration"
echo "  - Limit span attributes"
echo "  - Review batch export settings"
echo ""
echo "============================================================================"
echo "Next Steps"
echo "============================================================================"
echo ""
echo "1. Generate test traffic:"
echo "   curl http://localhost:4000/api/rides"
echo "   curl http://localhost:4000/api/users"
echo ""
echo "2. Review traces in Jaeger UI"
echo ""
echo "3. Integrate tracing into remaining services"
echo "   See: docs/TRACING_IMPLEMENTATION_CHECKLIST.md"
echo ""
echo "4. Set up monitoring and alerts"
echo ""
echo "============================================================================"
