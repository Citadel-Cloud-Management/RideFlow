#!/bin/bash

###############################################################################
# RideFlow K6 Load Testing Suite Runner
# Executes all load tests and generates comprehensive reports
###############################################################################

set -e  # Exit on any error

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
RESULTS_DIR="./results"
REPORTS_DIR="./reports"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
RUN_DIR="${RESULTS_DIR}/run_${TIMESTAMP}"

# Environment variables with defaults
export API_URL="${API_URL:-http://localhost:4000}"
export WS_URL="${WS_URL:-ws://localhost:3017}"
export ENVIRONMENT="${ENVIRONMENT:-development}"

###############################################################################
# Helper Functions
###############################################################################

print_header() {
    echo -e "${BLUE}============================================================${NC}"
    echo -e "${BLUE}$1${NC}"
    echo -e "${BLUE}============================================================${NC}"
}

print_success() {
    echo -e "${GREEN}✓ $1${NC}"
}

print_error() {
    echo -e "${RED}✗ $1${NC}"
}

print_warning() {
    echo -e "${YELLOW}⚠ $1${NC}"
}

print_info() {
    echo -e "${BLUE}ℹ $1${NC}"
}

check_k6_installed() {
    if ! command -v k6 &> /dev/null; then
        print_error "k6 is not installed"
        echo "Please install k6: https://k6.io/docs/getting-started/installation/"
        exit 1
    fi
    print_success "k6 is installed ($(k6 version))"
}

check_api_health() {
    print_info "Checking API health at ${API_URL}"

    if curl -sf "${API_URL}/health" > /dev/null 2>&1; then
        print_success "API is healthy"
        return 0
    else
        print_warning "API health check failed - tests may fail"
        return 1
    fi
}

create_directories() {
    mkdir -p "${RUN_DIR}"
    mkdir -p "${REPORTS_DIR}"
    print_success "Created output directories"
}

###############################################################################
# Test Execution Functions
###############################################################################

run_test() {
    local test_name=$1
    local test_file=$2
    local output_file="${RUN_DIR}/${test_name}_${TIMESTAMP}.json"

    print_header "Running: ${test_name}"
    print_info "Test file: ${test_file}"
    print_info "Output: ${output_file}"

    local start_time=$(date +%s)

    if k6 run \
        --out json="${output_file}" \
        --summary-export="${RUN_DIR}/${test_name}_summary.json" \
        "${test_file}"; then

        local end_time=$(date +%s)
        local duration=$((end_time - start_time))

        print_success "${test_name} completed in ${duration}s"
        return 0
    else
        print_error "${test_name} failed"
        return 1
    fi
}

###############################################################################
# Report Generation Functions
###############################################################################

generate_html_report() {
    local report_file="${REPORTS_DIR}/report_${TIMESTAMP}.html"

    print_header "Generating HTML Report"

    cat > "${report_file}" << 'EOF'
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>RideFlow Load Test Report</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 20px; background: #f5f5f5; }
        .container { max-width: 1200px; margin: 0 auto; background: white; padding: 30px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
        h1 { color: #333; margin-bottom: 10px; }
        h2 { color: #555; margin-top: 30px; margin-bottom: 15px; border-bottom: 2px solid #007bff; padding-bottom: 10px; }
        .meta { color: #777; margin-bottom: 30px; }
        .test-section { background: #f9f9f9; padding: 20px; margin-bottom: 20px; border-radius: 4px; }
        .metric { display: flex; justify-content: space-between; padding: 10px; border-bottom: 1px solid #eee; }
        .metric:last-child { border-bottom: none; }
        .metric-name { font-weight: 600; color: #555; }
        .metric-value { color: #333; }
        .success { color: #28a745; font-weight: bold; }
        .warning { color: #ffc107; font-weight: bold; }
        .error { color: #dc3545; font-weight: bold; }
        .summary-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 20px; margin-top: 20px; }
        .summary-card { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 20px; border-radius: 8px; }
        .summary-card h3 { font-size: 14px; text-transform: uppercase; opacity: 0.9; margin-bottom: 10px; }
        .summary-card .value { font-size: 32px; font-weight: bold; }
        table { width: 100%; border-collapse: collapse; margin-top: 20px; }
        th, td { padding: 12px; text-align: left; border-bottom: 1px solid #ddd; }
        th { background: #f8f9fa; font-weight: 600; }
        .chart { height: 300px; margin: 20px 0; }
    </style>
</head>
<body>
    <div class="container">
        <h1>RideFlow Load Test Report</h1>
        <div class="meta">
            <p>Generated: TIMESTAMP_PLACEHOLDER</p>
            <p>Environment: ENVIRONMENT_PLACEHOLDER</p>
            <p>API URL: API_URL_PLACEHOLDER</p>
        </div>

        <div class="summary-grid">
            <div class="summary-card">
                <h3>Total Tests</h3>
                <div class="value">TOTAL_TESTS</div>
            </div>
            <div class="summary-card">
                <h3>Duration</h3>
                <div class="value">TOTAL_DURATION</div>
            </div>
            <div class="summary-card">
                <h3>Total Requests</h3>
                <div class="value">TOTAL_REQUESTS</div>
            </div>
            <div class="summary-card">
                <h3>Error Rate</h3>
                <div class="value">ERROR_RATE</div>
            </div>
        </div>

        <h2>Test Results</h2>
        TEST_RESULTS_PLACEHOLDER

        <h2>Performance Metrics</h2>
        <table>
            <thead>
                <tr>
                    <th>Metric</th>
                    <th>Value</th>
                    <th>Threshold</th>
                    <th>Status</th>
                </tr>
            </thead>
            <tbody>
                METRICS_TABLE_PLACEHOLDER
            </tbody>
        </table>

        <h2>Recommendations</h2>
        RECOMMENDATIONS_PLACEHOLDER
    </div>
</body>
</html>
EOF

    # Replace placeholders with actual values
    sed -i "s/TIMESTAMP_PLACEHOLDER/$(date)/" "${report_file}"
    sed -i "s/ENVIRONMENT_PLACEHOLDER/${ENVIRONMENT}/" "${report_file}"
    sed -i "s|API_URL_PLACEHOLDER|${API_URL}|" "${report_file}"

    print_success "HTML report generated: ${report_file}"
    echo "Open in browser: file://${report_file}"
}

aggregate_results() {
    print_header "Aggregating Test Results"

    local summary_file="${RUN_DIR}/aggregated_summary.txt"

    {
        echo "======================================"
        echo "RideFlow Load Test Aggregated Results"
        echo "======================================"
        echo "Timestamp: $(date)"
        echo "Environment: ${ENVIRONMENT}"
        echo "API URL: ${API_URL}"
        echo "======================================"
        echo ""

        for summary in "${RUN_DIR}"/*_summary.json; do
            if [ -f "$summary" ]; then
                echo "Test: $(basename "$summary" _summary.json)"
                echo "--------------------------------------"
                cat "$summary" | jq -r '
                    "Total Requests: \(.metrics.http_reqs.values.count)",
                    "Request Duration (p95): \(.metrics.http_req_duration.values.p95)ms",
                    "Failed Requests: \(.metrics.http_req_failed.values.rate * 100)%",
                    "VUs Max: \(.metrics.vus_max.values.max)"
                '
                echo ""
            fi
        done
    } > "$summary_file"

    cat "$summary_file"
    print_success "Results aggregated to: ${summary_file}"
}

###############################################################################
# Main Execution
###############################################################################

main() {
    print_header "RideFlow K6 Load Testing Suite"

    # Pre-flight checks
    check_k6_installed
    check_api_health || print_warning "Proceeding despite health check failure"
    create_directories

    # Track test results
    declare -a test_results
    total_tests=0
    passed_tests=0

    # Run individual test scenarios
    if [ "${1:-all}" == "all" ] || [ "${1}" == "auth" ]; then
        total_tests=$((total_tests + 1))
        if run_test "auth-flow" "./scenarios/auth-flow.js"; then
            passed_tests=$((passed_tests + 1))
            test_results+=("auth-flow: PASSED")
        else
            test_results+=("auth-flow: FAILED")
        fi
        sleep 5
    fi

    if [ "${1:-all}" == "all" ] || [ "${1}" == "ride" ]; then
        total_tests=$((total_tests + 1))
        if run_test "ride-booking" "./scenarios/ride-booking.js"; then
            passed_tests=$((passed_tests + 1))
            test_results+=("ride-booking: PASSED")
        else
            test_results+=("ride-booking: FAILED")
        fi
        sleep 5
    fi

    if [ "${1:-all}" == "all" ] || [ "${1}" == "driver" ]; then
        total_tests=$((total_tests + 1))
        if run_test "driver-operations" "./scenarios/driver-operations.js"; then
            passed_tests=$((passed_tests + 1))
            test_results+=("driver-operations: PASSED")
        else
            test_results+=("driver-operations: FAILED")
        fi
        sleep 5
    fi

    if [ "${1:-all}" == "all" ] || [ "${1}" == "websocket" ]; then
        total_tests=$((total_tests + 1))
        if run_test "websocket-load" "./scenarios/websocket-load.js"; then
            passed_tests=$((passed_tests + 1))
            test_results+=("websocket-load: PASSED")
        else
            test_results+=("websocket-load: FAILED")
        fi
    fi

    # Generate reports
    echo ""
    aggregate_results
    generate_html_report

    # Print summary
    print_header "Test Summary"
    echo "Total Tests: ${total_tests}"
    echo "Passed: ${passed_tests}"
    echo "Failed: $((total_tests - passed_tests))"
    echo ""

    for result in "${test_results[@]}"; do
        if [[ $result == *"PASSED"* ]]; then
            print_success "$result"
        else
            print_error "$result"
        fi
    done

    echo ""
    print_info "Results saved to: ${RUN_DIR}"
    print_info "Reports saved to: ${REPORTS_DIR}"

    # Exit with appropriate code
    if [ ${passed_tests} -eq ${total_tests} ]; then
        print_success "All tests passed!"
        exit 0
    else
        print_error "Some tests failed"
        exit 1
    fi
}

# Show usage if requested
if [ "${1}" == "--help" ] || [ "${1}" == "-h" ]; then
    echo "Usage: $0 [test-name]"
    echo ""
    echo "Available tests:"
    echo "  all         - Run all tests (default)"
    echo "  auth        - Run authentication flow tests"
    echo "  ride        - Run ride booking tests"
    echo "  driver      - Run driver operations tests"
    echo "  websocket   - Run WebSocket load tests"
    echo ""
    echo "Environment variables:"
    echo "  API_URL     - Base API URL (default: http://localhost:4000)"
    echo "  WS_URL      - WebSocket URL (default: ws://localhost:3017)"
    echo "  ENVIRONMENT - Environment name (default: development)"
    echo ""
    echo "Example:"
    echo "  API_URL=http://staging.rideflow.com ./run-tests.sh all"
    exit 0
fi

# Run main function
main "$@"
