#!/bin/bash

#############################################################################
# RideFlow Load Test Runner
# Runs all load tests and generates comprehensive reports
#############################################################################

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
TEST_ENV=${TEST_ENV:-"local"}
LOAD_PROFILE=${LOAD_PROFILE:-"load"}
RESULTS_DIR="results/$(date +%Y%m%d_%H%M%S)"
REPORT_DIR="reports/$(date +%Y%m%d_%H%M%S)"

# Create directories
mkdir -p "$RESULTS_DIR"
mkdir -p "$REPORT_DIR"

echo -e "${BLUE}========================================${NC}"
echo -e "${BLUE}RideFlow Load Testing Suite${NC}"
echo -e "${BLUE}========================================${NC}"
echo ""
echo -e "Environment: ${GREEN}$TEST_ENV${NC}"
echo -e "Profile: ${GREEN}$LOAD_PROFILE${NC}"
echo -e "Results: ${GREEN}$RESULTS_DIR${NC}"
echo ""

#############################################################################
# Pre-flight checks
#############################################################################

echo -e "${BLUE}Running pre-flight checks...${NC}"

# Check k6 installation
if ! command -v k6 &> /dev/null; then
    echo -e "${RED}Error: k6 is not installed${NC}"
    echo "Install from: https://k6.io/docs/getting-started/installation/"
    exit 1
fi

# Check Artillery installation
if ! command -v artillery &> /dev/null; then
    echo -e "${RED}Error: Artillery is not installed${NC}"
    echo "Install with: npm install -g artillery@latest"
    exit 1
fi

# Check Node.js installation
if ! command -v node &> /dev/null; then
    echo -e "${RED}Error: Node.js is not installed${NC}"
    exit 1
fi

echo -e "${GREEN}✓ All dependencies installed${NC}"
echo ""

#############################################################################
# Generate test data if needed
#############################################################################

if [ ! -f "data/seeds/users.json" ]; then
    echo -e "${YELLOW}Generating test data...${NC}"
    npx ts-node data/generators.ts
    echo -e "${GREEN}✓ Test data generated${NC}"
    echo ""
fi

#############################################################################
# Run k6 Tests
#############################################################################

echo -e "${BLUE}========================================${NC}"
echo -e "${BLUE}Running k6 Load Tests${NC}"
echo -e "${BLUE}========================================${NC}"
echo ""

K6_TESTS=(
    "auth-flow"
    "ride-booking"
    "driver-operations"
    "payment-flow"
    "surge-pricing"
    "real-time-updates"
)

K6_PASSED=0
K6_FAILED=0

for test in "${K6_TESTS[@]}"; do
    echo -e "${YELLOW}Running: $test${NC}"

    if TEST_ENV=$TEST_ENV LOAD_PROFILE=$LOAD_PROFILE k6 run \
        --out json="$RESULTS_DIR/k6-$test-results.json" \
        --summary-export="$RESULTS_DIR/k6-$test-summary.json" \
        "k6/scenarios/$test.js"; then

        echo -e "${GREEN}✓ $test PASSED${NC}"
        ((K6_PASSED++))
    else
        echo -e "${RED}✗ $test FAILED${NC}"
        ((K6_FAILED++))
    fi
    echo ""
done

#############################################################################
# Run Artillery Tests
#############################################################################

echo -e "${BLUE}========================================${NC}"
echo -e "${BLUE}Running Artillery Load Tests${NC}"
echo -e "${BLUE}========================================${NC}"
echo ""

ARTILLERY_TESTS=(
    "api-stress"
    "websocket-load"
    "spike-test"
)

ARTILLERY_PASSED=0
ARTILLERY_FAILED=0

for test in "${ARTILLERY_TESTS[@]}"; do
    echo -e "${YELLOW}Running: $test${NC}"

    if artillery run \
        --output "$RESULTS_DIR/artillery-$test-results.json" \
        "artillery/scenarios/$test.yml"; then

        echo -e "${GREEN}✓ $test PASSED${NC}"
        ((ARTILLERY_PASSED++))

        # Generate HTML report
        artillery report \
            "$RESULTS_DIR/artillery-$test-results.json" \
            --output "$REPORT_DIR/artillery-$test-report.html"
    else
        echo -e "${RED}✗ $test FAILED${NC}"
        ((ARTILLERY_FAILED++))
    fi
    echo ""
done

#############################################################################
# Compare against baselines
#############################################################################

echo -e "${BLUE}========================================${NC}"
echo -e "${BLUE}Comparing Against Baselines${NC}"
echo -e "${BLUE}========================================${NC}"
echo ""

if RESULTS_DIR=$RESULTS_DIR node baselines/compare-results.js; then
    echo -e "${GREEN}✓ All metrics within baseline targets${NC}"
    BASELINE_PASSED=true
else
    echo -e "${RED}✗ Some metrics exceeded baseline targets${NC}"
    BASELINE_PASSED=false
fi
echo ""

#############################################################################
# Generate Summary Report
#############################################################################

echo -e "${BLUE}========================================${NC}"
echo -e "${BLUE}Test Summary${NC}"
echo -e "${BLUE}========================================${NC}"
echo ""

TOTAL_TESTS=$((${#K6_TESTS[@]} + ${#ARTILLERY_TESTS[@]}))
TOTAL_PASSED=$((K6_PASSED + ARTILLERY_PASSED))
TOTAL_FAILED=$((K6_FAILED + ARTILLERY_FAILED))

echo -e "k6 Tests:"
echo -e "  Passed: ${GREEN}$K6_PASSED${NC}"
echo -e "  Failed: ${RED}$K6_FAILED${NC}"
echo ""

echo -e "Artillery Tests:"
echo -e "  Passed: ${GREEN}$ARTILLERY_PASSED${NC}"
echo -e "  Failed: ${RED}$ARTILLERY_FAILED${NC}"
echo ""

echo -e "Total:"
echo -e "  Passed: ${GREEN}$TOTAL_PASSED/$TOTAL_TESTS${NC}"
echo -e "  Failed: ${RED}$TOTAL_FAILED/$TOTAL_TESTS${NC}"
echo ""

if [ "$BASELINE_PASSED" = true ]; then
    echo -e "Baseline Comparison: ${GREEN}PASSED${NC}"
else
    echo -e "Baseline Comparison: ${RED}FAILED${NC}"
fi
echo ""

echo -e "Results saved to: ${GREEN}$RESULTS_DIR${NC}"
echo -e "Reports saved to: ${GREEN}$REPORT_DIR${NC}"
echo ""

#############################################################################
# Generate HTML Summary
#############################################################################

cat > "$REPORT_DIR/summary.html" << EOF
<!DOCTYPE html>
<html>
<head>
    <title>RideFlow Load Test Summary</title>
    <style>
        body { font-family: Arial, sans-serif; margin: 40px; }
        h1 { color: #333; }
        .passed { color: green; font-weight: bold; }
        .failed { color: red; font-weight: bold; }
        table { border-collapse: collapse; width: 100%; margin: 20px 0; }
        th, td { border: 1px solid #ddd; padding: 12px; text-align: left; }
        th { background-color: #4CAF50; color: white; }
        tr:nth-child(even) { background-color: #f2f2f2; }
        .stats { display: flex; gap: 20px; margin: 20px 0; }
        .stat-box { padding: 20px; border-radius: 8px; flex: 1; text-align: center; }
        .stat-box.passed { background-color: #d4edda; border: 2px solid #28a745; }
        .stat-box.failed { background-color: #f8d7da; border: 2px solid #dc3545; }
        .stat-number { font-size: 48px; font-weight: bold; }
    </style>
</head>
<body>
    <h1>RideFlow Load Test Summary</h1>
    <p>Generated: $(date)</p>
    <p>Environment: <strong>$TEST_ENV</strong></p>
    <p>Profile: <strong>$LOAD_PROFILE</strong></p>

    <div class="stats">
        <div class="stat-box passed">
            <div class="stat-number">$TOTAL_PASSED</div>
            <div>Tests Passed</div>
        </div>
        <div class="stat-box failed">
            <div class="stat-number">$TOTAL_FAILED</div>
            <div>Tests Failed</div>
        </div>
    </div>

    <h2>k6 Test Results</h2>
    <table>
        <tr>
            <th>Test</th>
            <th>Status</th>
            <th>Results</th>
        </tr>
EOF

for test in "${K6_TESTS[@]}"; do
    if [ -f "$RESULTS_DIR/k6-$test-summary.json" ]; then
        STATUS='<span class="passed">PASSED</span>'
    else
        STATUS='<span class="failed">FAILED</span>'
    fi

    cat >> "$REPORT_DIR/summary.html" << EOF
        <tr>
            <td>$test</td>
            <td>$STATUS</td>
            <td><a href="../$RESULTS_DIR/k6-$test-summary.json">View Results</a></td>
        </tr>
EOF
done

cat >> "$REPORT_DIR/summary.html" << EOF
    </table>

    <h2>Artillery Test Results</h2>
    <table>
        <tr>
            <th>Test</th>
            <th>Status</th>
            <th>Results</th>
            <th>Report</th>
        </tr>
EOF

for test in "${ARTILLERY_TESTS[@]}"; do
    if [ -f "$RESULTS_DIR/artillery-$test-results.json" ]; then
        STATUS='<span class="passed">PASSED</span>'
    else
        STATUS='<span class="failed">FAILED</span>'
    fi

    cat >> "$REPORT_DIR/summary.html" << EOF
        <tr>
            <td>$test</td>
            <td>$STATUS</td>
            <td><a href="../$RESULTS_DIR/artillery-$test-results.json">View Results</a></td>
            <td><a href="artillery-$test-report.html">View Report</a></td>
        </tr>
EOF
done

cat >> "$REPORT_DIR/summary.html" << EOF
    </table>
</body>
</html>
EOF

echo -e "${GREEN}HTML summary generated: $REPORT_DIR/summary.html${NC}"
echo ""

#############################################################################
# Exit with appropriate code
#############################################################################

if [ $TOTAL_FAILED -eq 0 ] && [ "$BASELINE_PASSED" = true ]; then
    echo -e "${GREEN}========================================${NC}"
    echo -e "${GREEN}All tests PASSED!${NC}"
    echo -e "${GREEN}========================================${NC}"
    exit 0
else
    echo -e "${RED}========================================${NC}"
    echo -e "${RED}Some tests FAILED!${NC}"
    echo -e "${RED}========================================${NC}"
    exit 1
fi
