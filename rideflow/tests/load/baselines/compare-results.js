/**
 * Performance Baseline Comparison Script
 * Compares load test results against baseline targets
 */

const fs = require('fs');
const path = require('path');

// Load baseline targets
const baselinePath = path.join(__dirname, 'performance-targets.json');
const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));

/**
 * Compare k6 test results against baseline
 */
function compareK6Results(testName, resultsPath) {
  console.log(`\n=== Comparing ${testName} against baseline ===\n`);

  if (!fs.existsSync(resultsPath)) {
    console.error(`Results file not found: ${resultsPath}`);
    return false;
  }

  const results = JSON.parse(fs.readFileSync(resultsPath, 'utf8'));
  const scenarioBaseline = baseline.scenarios[testName];

  if (!scenarioBaseline) {
    console.warn(`No baseline found for ${testName}`);
    return true;
  }

  let passed = true;
  const violations = [];

  // Extract metrics from k6 results
  const metrics = results.metrics || {};

  // Check response time thresholds
  if (metrics.http_req_duration) {
    const p95 = metrics.http_req_duration.values['p(95)'];
    const p99 = metrics.http_req_duration.values['p(99)'];

    const p95Target = baseline.slos.api_response_time.p95;
    const p99Target = baseline.slos.api_response_time.p99;

    if (p95 > p95Target) {
      violations.push({
        metric: 'http_req_duration p95',
        actual: p95,
        target: p95Target,
        status: 'FAILED',
      });
      passed = false;
    }

    if (p99 > p99Target) {
      violations.push({
        metric: 'http_req_duration p99',
        actual: p99,
        target: p99Target,
        status: 'FAILED',
      });
      passed = false;
    }

    console.log(`✓ Response Time P95: ${p95.toFixed(2)}ms (target: ${p95Target}ms)`);
    console.log(`✓ Response Time P99: ${p99.toFixed(2)}ms (target: ${p99Target}ms)`);
  }

  // Check error rate
  if (metrics.http_req_failed) {
    const errorRate = metrics.http_req_failed.values.rate;
    const errorRateTarget = baseline.slos.error_rate.max;

    if (errorRate > errorRateTarget) {
      violations.push({
        metric: 'error_rate',
        actual: errorRate,
        target: errorRateTarget,
        status: 'FAILED',
      });
      passed = false;
    }

    console.log(`✓ Error Rate: ${(errorRate * 100).toFixed(2)}% (target: <${errorRateTarget * 100}%)`);
  }

  // Check custom metrics
  Object.keys(scenarioBaseline).forEach((metricKey) => {
    const metricConfig = scenarioBaseline[metricKey];

    if (typeof metricConfig === 'object' && metricConfig.p95) {
      const metricName = metricKey;
      const actualMetric = metrics[metricName];

      if (actualMetric && actualMetric.values) {
        const p95 = actualMetric.values['p(95)'];

        if (p95 > metricConfig.p95) {
          violations.push({
            metric: `${metricName} p95`,
            actual: p95,
            target: metricConfig.p95,
            status: 'FAILED',
          });
          passed = false;
        }

        console.log(`✓ ${metricName} P95: ${p95.toFixed(2)}ms (target: ${metricConfig.p95}ms)`);
      }
    }
  });

  // Print violations
  if (violations.length > 0) {
    console.log('\n❌ VIOLATIONS FOUND:\n');
    violations.forEach((v) => {
      console.log(`  ${v.metric}: ${v.actual.toFixed(2)} > ${v.target} (${v.status})`);
    });
  } else {
    console.log('\n✅ All metrics within baseline targets');
  }

  return passed;
}

/**
 * Compare Artillery test results
 */
function compareArtilleryResults(testName, resultsPath) {
  console.log(`\n=== Comparing Artillery ${testName} against baseline ===\n`);

  if (!fs.existsSync(resultsPath)) {
    console.error(`Results file not found: ${resultsPath}`);
    return false;
  }

  const results = JSON.parse(fs.readFileSync(resultsPath, 'utf8'));
  let passed = true;

  // Extract summary stats
  const summary = results.aggregate || {};

  // Check response times
  if (summary.latency) {
    const p95 = summary.latency.p95;
    const p99 = summary.latency.p99;

    const p95Target = baseline.slos.api_response_time.p95;
    const p99Target = baseline.slos.api_response_time.p99;

    console.log(`Response Time P95: ${p95}ms (target: ${p95Target}ms) ${p95 <= p95Target ? '✅' : '❌'}`);
    console.log(`Response Time P99: ${p99}ms (target: ${p99Target}ms) ${p99 <= p99Target ? '✅' : '❌'}`);

    if (p95 > p95Target || p99 > p99Target) {
      passed = false;
    }
  }

  // Check error rate
  if (summary.codes) {
    const totalRequests = Object.values(summary.codes).reduce((a, b) => a + b, 0);
    const errors = Object.entries(summary.codes)
      .filter(([code]) => parseInt(code) >= 400)
      .reduce((sum, [, count]) => sum + count, 0);

    const errorRate = errors / totalRequests;
    const errorRateTarget = baseline.slos.error_rate.max;

    console.log(`Error Rate: ${(errorRate * 100).toFixed(2)}% (target: <${errorRateTarget * 100}%) ${errorRate <= errorRateTarget ? '✅' : '❌'}`);

    if (errorRate > errorRateTarget) {
      passed = false;
    }
  }

  return passed;
}

/**
 * Generate comparison report
 */
function generateReport(results) {
  const reportPath = path.join(__dirname, 'comparison-report.json');

  const report = {
    timestamp: new Date().toISOString(),
    baseline_version: baseline.version,
    results: results,
    overall_status: results.every((r) => r.passed) ? 'PASSED' : 'FAILED',
  };

  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(`\nReport saved to: ${reportPath}`);

  return report.overall_status === 'PASSED';
}

/**
 * Main execution
 */
function main() {
  const resultsDir = process.env.RESULTS_DIR || path.join(__dirname, '../../../build/load-test-results');

  console.log('RideFlow Load Test Results Comparison');
  console.log('=====================================\n');

  const results = [];

  // Compare k6 results
  const k6Tests = [
    'auth-flow',
    'ride-booking',
    'driver-operations',
    'payment-flow',
    'surge-pricing',
    'real-time-updates',
  ];

  k6Tests.forEach((testName) => {
    const resultsPath = path.join(resultsDir, `${testName}-summary.json`);

    if (fs.existsSync(resultsPath)) {
      const passed = compareK6Results(testName, resultsPath);
      results.push({ test: testName, type: 'k6', passed });
    } else {
      console.log(`⚠️  Results not found for ${testName}`);
    }
  });

  // Compare Artillery results
  const artilleryTests = ['api-stress', 'websocket-load', 'spike-test'];

  artilleryTests.forEach((testName) => {
    const resultsPath = path.join(resultsDir, `${testName}-results.json`);

    if (fs.existsSync(resultsPath)) {
      const passed = compareArtilleryResults(testName, resultsPath);
      results.push({ test: testName, type: 'artillery', passed });
    } else {
      console.log(`⚠️  Results not found for ${testName}`);
    }
  });

  // Generate final report
  const overallPassed = generateReport(results);

  console.log('\n=====================================');
  console.log(`Overall Status: ${overallPassed ? '✅ PASSED' : '❌ FAILED'}`);
  console.log('=====================================\n');

  process.exit(overallPassed ? 0 : 1);
}

// Run if called directly
if (require.main === module) {
  main();
}

module.exports = {
  compareK6Results,
  compareArtilleryResults,
  generateReport,
};
