# RideFlow Load Testing Suite

Comprehensive load testing infrastructure for production readiness validation using k6 and Artillery.

## Table of Contents

- [Overview](#overview)
- [Test Suite Structure](#test-suite-structure)
- [Getting Started](#getting-started)
- [Running Tests Locally](#running-tests-locally)
- [Running Tests in CI/CD](#running-tests-in-cicd)
- [Test Scenarios](#test-scenarios)
- [Performance Baselines](#performance-baselines)
- [Interpreting Results](#interpreting-results)
- [Performance Tuning](#performance-tuning)
- [Capacity Planning](#capacity-planning)
- [Best Practices](#best-practices)

## Overview

The RideFlow load testing suite provides comprehensive performance testing capabilities to ensure the platform can handle production traffic loads. It includes:

- **k6 Tests**: Protocol-level load testing for HTTP and WebSocket endpoints
- **Artillery Tests**: Scenario-based load testing with realistic user journeys
- **CI/CD Integration**: Automated testing on schedule and performance regression detection
- **Performance Baselines**: Target metrics and historical tracking
- **Real-time Monitoring**: Grafana dashboards for live test visualization

### Key Features

- Realistic user behavior simulation
- Multi-scenario testing (smoke, load, stress, spike, soak)
- WebSocket connection testing
- Performance regression detection
- Capacity planning insights
- Detailed HTML reports

## Test Suite Structure

```
tests/load/
├── k6/                           # k6 test suite
│   ├── scenarios/                # Individual test scenarios
│   │   ├── auth-flow.js          # Authentication testing
│   │   ├── ride-booking.js       # Ride lifecycle testing
│   │   ├── driver-operations.js  # Driver workflow testing
│   │   ├── payment-flow.js       # Payment processing testing
│   │   ├── surge-pricing.js      # Dynamic pricing under load
│   │   └── real-time-updates.js  # WebSocket testing
│   ├── lib/                      # Shared utilities
│   │   ├── helpers.js            # Common functions
│   │   └── data-generator.js     # Test data generation
│   ├── config.js                 # Environment configurations
│   └── thresholds.js             # Performance SLOs
├── artillery/                    # Artillery test suite
│   ├── scenarios/                # Test scenarios
│   │   ├── api-stress.yml        # API stress testing
│   │   ├── websocket-load.yml    # WebSocket load testing
│   │   ├── spike-test.yml        # Traffic spike simulation
│   │   └── soak-test.yml         # Extended duration testing
│   ├── processors/               # Custom JavaScript processors
│   │   ├── auth-processor.js     # Authentication helpers
│   │   └── websocket-processor.js # WebSocket helpers
│   └── payloads/                 # Test data files
├── data/                         # Test data generation
│   ├── generators.ts             # Data generator scripts
│   ├── seeds/                    # Pre-generated datasets
│   └── geo-data.json             # Geographic test data
└── baselines/                    # Performance baselines
    ├── performance-targets.json  # Target metrics
    └── compare-results.js        # Results comparison script
```

## Getting Started

### Prerequisites

1. **Node.js** (v18+)
2. **k6** - Install from [k6.io](https://k6.io/docs/getting-started/installation/)
3. **Artillery** - Install via npm
4. **Running RideFlow services** (or access to staging environment)

### Installation

```bash
# Install k6
# macOS
brew install k6

# Linux
sudo gpg -k
sudo gpg --no-default-keyring --keyring /usr/share/keyrings/k6-archive-keyring.gpg \
  --keyserver hkp://keyserver.ubuntu.com:80 --recv-keys C5AD17C747E3415A3642D57D77C6C491D6AC1D69
echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] https://dl.k6.io/deb stable main" | \
  sudo tee /etc/apt/sources.list.d/k6.list
sudo apt-get update
sudo apt-get install k6

# Windows
choco install k6

# Install Artillery
npm install -g artillery@latest

# Install project dependencies
npm install
```

### Generate Test Data

```bash
# Generate test datasets
npx ts-node tests/load/data/generators.ts

# This creates:
# - tests/load/data/seeds/users.json (1000 test users)
# - tests/load/data/seeds/drivers.json (500 test drivers)
# - tests/load/data/seeds/geo-data.json (geographic data)
```

## Running Tests Locally

### k6 Tests

#### Run Individual Scenarios

```bash
# Authentication flow test
k6 run tests/load/k6/scenarios/auth-flow.js

# Ride booking test
k6 run tests/load/k6/scenarios/ride-booking.js

# Driver operations test
k6 run tests/load/k6/scenarios/driver-operations.js

# Payment flow test
k6 run tests/load/k6/scenarios/payment-flow.js

# Surge pricing test
k6 run tests/load/k6/scenarios/surge-pricing.js

# Real-time updates test
k6 run tests/load/k6/scenarios/real-time-updates.js
```

#### Run with Different Profiles

```bash
# Smoke test (minimal load)
TEST_ENV=local LOAD_PROFILE=smoke k6 run tests/load/k6/scenarios/auth-flow.js

# Load test (normal traffic)
TEST_ENV=local LOAD_PROFILE=load k6 run tests/load/k6/scenarios/auth-flow.js

# Stress test (find breaking point)
TEST_ENV=local LOAD_PROFILE=stress k6 run tests/load/k6/scenarios/auth-flow.js

# Spike test (sudden traffic surge)
TEST_ENV=local LOAD_PROFILE=spike k6 run tests/load/k6/scenarios/auth-flow.js

# Peak hour simulation
TEST_ENV=local LOAD_PROFILE=peakHour k6 run tests/load/k6/scenarios/ride-booking.js

# Event surge simulation
TEST_ENV=local LOAD_PROFILE=eventSurge k6 run tests/load/k6/scenarios/ride-booking.js
```

#### Output Results

```bash
# Save results to JSON
k6 run --out json=results.json tests/load/k6/scenarios/auth-flow.js

# Generate summary
k6 run --summary-export=summary.json tests/load/k6/scenarios/auth-flow.js

# Send metrics to InfluxDB
k6 run --out influxdb=http://localhost:8086/k6 tests/load/k6/scenarios/auth-flow.js
```

### Artillery Tests

```bash
# API stress test
artillery run tests/load/artillery/scenarios/api-stress.yml

# WebSocket load test
artillery run tests/load/artillery/scenarios/websocket-load.yml

# Spike test
artillery run tests/load/artillery/scenarios/spike-test.yml

# Soak test (3 hours - use with caution)
artillery run tests/load/artillery/scenarios/soak-test.yml
```

#### Generate HTML Reports

```bash
# Run test and save results
artillery run --output results.json tests/load/artillery/scenarios/api-stress.yml

# Generate HTML report
artillery report results.json --output report.html

# Open report in browser
open report.html  # macOS
xdg-open report.html  # Linux
start report.html  # Windows
```

## Running Tests in CI/CD

### Azure DevOps Pipeline

The load tests are configured to run automatically:

1. **Nightly** - Every night at 2 AM (if changes detected)
2. **Weekly** - Every Saturday at 3 AM (full stress test)
3. **Manual** - On-demand via Azure DevOps UI

#### Trigger Manual Run

```bash
# Via Azure CLI
az pipelines run --name "Load Tests" --branch main

# Or use the Azure DevOps web UI
# Pipelines > Load Tests > Run Pipeline
```

#### Pipeline Stages

1. **Setup** - Install tools and validate environment
2. **k6 Tests** - Run all k6 scenarios in parallel
3. **Artillery Tests** - Run Artillery scenarios
4. **Analyze Results** - Compare against baselines
5. **Notify** - Send Slack/Teams notifications

### Environment Variables

Configure these in Azure DevOps variable groups:

```bash
# Test environment
TEST_ENV=staging  # local, staging, production

# Service endpoints
STAGING_API_GATEWAY=https://staging-api.rideflow.com
STAGING_WS_ENDPOINT=wss://staging-ws.rideflow.com
STAGING_AUTH_SERVICE=https://staging-auth.rideflow.com
STAGING_RIDE_SERVICE=https://staging-ride.rideflow.com
STAGING_PRICING_SERVICE=https://staging-pricing.rideflow.com

# Notifications
SLACK_WEBHOOK_URL=https://hooks.slack.com/services/...
```

## Test Scenarios

### 1. Authentication Flow (`auth-flow.js`)

**Purpose**: Tests user registration, login, token refresh, and logout flows.

**Metrics**:
- Login duration (P95 < 800ms)
- Token refresh duration (P95 < 300ms)
- Auth success rate (> 99%)

**Load Pattern**:
- Ramps to 50 VUs
- Sustains for 2 minutes
- Tests token lifecycle

### 2. Ride Booking (`ride-booking.js`)

**Purpose**: Tests complete ride lifecycle from request to completion.

**Steps**:
1. Get price estimate
2. Request ride
3. Wait for driver match
4. Track ride progress
5. Complete ride
6. Process payment
7. Submit rating

**Metrics**:
- Ride request duration (P95 < 1000ms)
- Match duration (P95 < 5000ms)
- Booking success rate (> 95%)

### 3. Driver Operations (`driver-operations.js`)

**Purpose**: Tests driver workflows including location updates and ride acceptance.

**Metrics**:
- Location update duration (P95 < 300ms)
- Location update rate (> 1/sec aggregate)
- Availability toggle duration (P95 < 500ms)

### 4. Payment Flow (`payment-flow.js`)

**Purpose**: Tests payment processing, refunds, and payment method management.

**Metrics**:
- Payment processing duration (P95 < 2000ms)
- Payment success rate (> 98%)
- Refund processing duration (P95 < 3000ms)

### 5. Surge Pricing (`surge-pricing.js`)

**Purpose**: Tests dynamic pricing calculations under high demand.

**Metrics**:
- Price calculation duration (P95 < 500ms)
- Surge calculation duration (P95 < 800ms)

**Load Pattern**:
- Simulates peak hour demand
- Tests pricing algorithm performance

### 6. Real-Time Updates (`real-time-updates.js`)

**Purpose**: Tests WebSocket connections and message throughput.

**Metrics**:
- WebSocket connection time (P95 < 200ms)
- Message latency (P95 < 200ms)
- Notification delivery (P95 < 500ms)

**Features**:
- Maintains long-lived connections
- Sends periodic location updates
- Tests message ordering and delivery

## Performance Baselines

Performance targets are defined in `tests/load/baselines/performance-targets.json`:

### Service Level Objectives (SLOs)

| Metric | P50 | P95 | P99 |
|--------|-----|-----|-----|
| API Response Time | 200ms | 500ms | 1000ms |
| WebSocket Connection | - | 200ms | - |
| Error Rate | < 1% | - | - |
| Success Rate | > 99% | - | - |

### Capacity Targets

| Resource | Normal | Peak | Max |
|----------|--------|------|-----|
| Concurrent Users | 1,000 | 5,000 | 10,000 |
| Concurrent Rides | 500 | 2,500 | 5,000 |
| Active Drivers | 300 | 1,500 | 3,000 |
| WebSocket Connections | 2,000 | 10,000 | 20,000 |

### Infrastructure Limits

- **CPU Usage**: < 70% (warning), < 85% (critical)
- **Memory Usage**: < 75% (warning), < 90% (critical)
- **Database Connections**: < 800 (max 1000)
- **Cache Hit Rate**: > 80% (target 90%)

## Interpreting Results

### k6 Results

#### Console Output

```
     execution: local
        script: auth-flow.js
        output: -

     scenarios: (100.00%) 1 scenario, 50 max VUs, 3m30s max duration
              * authFlow: 50.00 iterations/s for 2m0s (maxVUs: 50)

     ✓ registration status is 201 or 409
     ✓ login successful
     ✓ has access token
     ✓ profile retrieved

     checks.........................: 99.50% ✓ 9950  ✗ 50
     http_req_duration..............: avg=245.2ms  p(95)=456.3ms p(99)=892.1ms
     http_reqs......................: 10000  83.33/s
     iterations.....................: 2500   20.83/s
```

#### Key Metrics

- **checks**: Percentage of successful assertions
- **http_req_duration**: Request duration percentiles
- **http_reqs**: Total requests and rate
- **iterations**: Virtual user iterations

### Artillery Results

```
Summary report @ 14:30:25(+0000)
  Scenarios launched: 5000
  Scenarios completed: 4985
  Requests completed: 24925
  Mean response/sec: 83.08
  Response time (msec):
    min: 45
    max: 2341
    median: 234
    p95: 567
    p99: 892
  Codes:
    200: 24500
    500: 425
```

### Baseline Comparison

Run the comparison script:

```bash
node tests/load/baselines/compare-results.js
```

Output:
```
=== Comparing auth-flow against baseline ===

✓ Response Time P95: 456.30ms (target: 800ms)
✓ Response Time P99: 892.10ms (target: 1500ms)
✓ Error Rate: 0.50% (target: <1%)
✓ Login Duration P95: 678.20ms (target: 800ms)

✅ All metrics within baseline targets

Overall Status: ✅ PASSED
```

## Performance Tuning

### Common Issues and Solutions

#### High Response Times

**Symptoms**: P95/P99 response times exceed targets

**Investigation**:
1. Check CPU/memory usage during test
2. Review database query performance
3. Analyze slow endpoints
4. Check external API calls

**Solutions**:
- Add database indexes
- Implement caching
- Optimize database queries
- Add connection pooling
- Scale horizontally

#### High Error Rates

**Symptoms**: Error rate > 1%

**Investigation**:
1. Check error logs
2. Review database connection limits
3. Analyze timeout settings
4. Check rate limiting

**Solutions**:
- Increase connection pool size
- Adjust timeout values
- Implement retry logic
- Add circuit breakers

#### WebSocket Connection Issues

**Symptoms**: WS connections failing or timing out

**Investigation**:
1. Check WebSocket server capacity
2. Review load balancer configuration
3. Analyze connection lifecycle

**Solutions**:
- Increase WebSocket server capacity
- Configure sticky sessions
- Optimize heartbeat intervals
- Implement reconnection logic

### Optimization Checklist

- [ ] Enable HTTP/2
- [ ] Implement CDN for static assets
- [ ] Use connection pooling
- [ ] Add Redis caching
- [ ] Optimize database queries
- [ ] Enable compression
- [ ] Implement rate limiting
- [ ] Add circuit breakers
- [ ] Use async processing for heavy tasks
- [ ] Optimize serialization

## Capacity Planning

### Calculating Required Capacity

Based on load test results, calculate infrastructure needs:

#### Example Calculation

**Business Requirements**:
- 10,000 concurrent users during peak
- 5,000 concurrent rides
- 3,000 active drivers

**From Load Tests**:
- Each VU generates ~10 req/sec
- Average response time: 250ms
- Peak RPS: 100,000

**Infrastructure Needs**:

```
# Application Servers
Required RPS: 100,000
RPS per instance: 500
Instances needed: 100,000 / 500 = 200
With 50% headroom: 200 * 1.5 = 300 instances

# Database
Connections per instance: 10
Total connections: 300 * 10 = 3,000
Database instances: 3,000 / 1,000 = 3 (with connection pooling)

# WebSocket Servers
WS connections: 13,000 (users + drivers)
Connections per instance: 10,000
WS instances: 13,000 / 10,000 = 2
With HA: 4 instances
```

### Scaling Recommendations

| Load Level | App Instances | DB Instances | WS Servers | Cache Nodes |
|-----------|---------------|--------------|------------|-------------|
| Normal (1K users) | 20 | 1 | 2 | 2 |
| Peak (5K users) | 100 | 2 | 4 | 4 |
| Max (10K users) | 300 | 3 | 6 | 6 |

## Best Practices

### Writing Load Tests

1. **Use Realistic Data**: Generate data that mimics production patterns
2. **Think Time**: Add realistic delays between requests
3. **Ramp Up Gradually**: Don't start with full load
4. **Clean Up**: Remove test data after runs
5. **Monitor Infrastructure**: Watch CPU, memory, database during tests

### Running Tests

1. **Isolate Environment**: Don't run against production
2. **Warm Up**: Run smoke tests before full load tests
3. **Monitor in Real-Time**: Use Grafana dashboards
4. **Save Results**: Keep historical data for comparison
5. **Test Regularly**: Schedule automated runs

### Analyzing Results

1. **Focus on Percentiles**: P95/P99 more important than average
2. **Correlation**: Look for patterns between load and errors
3. **Bottleneck Identification**: Find the slowest component
4. **Trend Analysis**: Track performance over time
5. **Regression Detection**: Compare against baselines

### Safety Guidelines

- Never run full load tests against production
- Start with smoke tests to verify scripts
- Monitor infrastructure during tests
- Have rollback plan ready
- Communicate with team before large tests
- Set test duration limits
- Use rate limiting in test environment

## Troubleshooting

### Common Errors

#### Connection Refused

```
Error: Connection refused
```

**Solution**: Ensure services are running and accessible

#### Timeout Errors

```
Error: Request timeout
```

**Solution**: Increase timeout values or investigate slow endpoints

#### Out of Memory

```
Error: JavaScript heap out of memory
```

**Solution**: Increase Node.js memory limit:
```bash
NODE_OPTIONS="--max-old-space-size=4096" k6 run test.js
```

## Additional Resources

- [k6 Documentation](https://k6.io/docs/)
- [Artillery Documentation](https://www.artillery.io/docs)
- [Grafana Dashboards](http://localhost:3000/dashboards)
- [Performance Baseline Targets](./tests/load/baselines/performance-targets.json)

## Support

For questions or issues:
- Slack: #load-testing
- Email: performance-team@rideflow.com
- Wiki: [RideFlow Performance Testing](https://wiki.rideflow.com/performance)
