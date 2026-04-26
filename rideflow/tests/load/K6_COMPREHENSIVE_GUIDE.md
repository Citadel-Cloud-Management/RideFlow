# RideFlow K6 Load Testing - Comprehensive Guide

Complete guide for the new k6 load testing suite with detailed scenarios, configuration, and analysis.

## 📋 Table of Contents

- [Overview](#overview)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Test Scenarios](#test-scenarios)
- [Running Tests](#running-tests)
- [Configuration](#configuration)
- [Interpreting Results](#interpreting-results)
- [SLO Definitions](#slo-definitions)
- [Troubleshooting](#troubleshooting)
- [Best Practices](#best-practices)

## 🎯 Overview

This comprehensive k6 load testing suite validates RideFlow's performance under various load conditions, ensuring the platform can handle:

- **High concurrent user traffic** (100-500 VUs)
- **Real-time location updates** (3-second intervals)
- **WebSocket connections** (500+ concurrent)
- **Complex transaction flows** (ride booking, payments)

### Test Coverage

| Scenario | VUs | Duration | Focus Area |
|----------|-----|----------|------------|
| Auth Flow | 100 | 5 min | Registration, login, token refresh |
| Ride Booking | 50 | 10 min | Complete ride lifecycle |
| Driver Ops | 200 | 15 min | Location updates, ride acceptance |
| WebSocket | 500 | 10 min | Real-time communication |

## 📦 Prerequisites

### Required Software

1. **k6** - Load testing tool
   ```bash
   # macOS
   brew install k6

   # Windows (using Chocolatey)
   choco install k6

   # Linux
   sudo gpg -k
   sudo gpg --no-default-keyring --keyring /usr/share/keyrings/k6-archive-keyring.gpg --keyserver hkp://keyserver.ubuntu.com:80 --recv-keys C5AD17C747E3415A3642D57D77C6C491D6AC1D69
   echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] https://dl.k6.io/deb stable main" | sudo tee /etc/apt/sources.list.d/k6.list
   sudo apt-get update
   sudo apt-get install k6

   # Docker
   docker pull grafana/k6
   ```

2. **Node.js** (v18+) - For running helper scripts
3. **jq** - For JSON processing (optional, for enhanced reporting)

### Running Services

Ensure the following RideFlow services are running:

- API Gateway (port 4000)
- Auth Service (port 3001)
- Ride Service (port 3003)
- Location Service (port 3007)
- WebSocket Service (port 3017)
- Database (PostgreSQL, MongoDB)
- Redis Cache
- Message Queue (RabbitMQ/Kafka)

## 🚀 Installation

1. **Navigate to load tests directory**:
   ```bash
   cd tests/load
   ```

2. **Verify k6 installation**:
   ```bash
   k6 version
   ```

3. **Set environment variables** (optional):
   ```bash
   export API_URL=http://localhost:4000
   export WS_URL=ws://localhost:3017
   export ENVIRONMENT=development
   ```

## 🧪 Test Scenarios

### 1. Authentication Flow (`scenarios/auth-flow.js`)

Tests user authentication lifecycle:

- New user registration
- Login with email/password
- Token refresh mechanism
- Logout
- Invalid login attempts
- Concurrent session handling

**Target Load**: 100 VUs over 5 minutes

**Key Metrics**:
- Registration success rate > 99%
- Login response time P95 < 300ms
- Token refresh time P95 < 200ms

**Run individually**:
```bash
k6 run scenarios/auth-flow.js
```

### 2. Ride Booking Flow (`scenarios/ride-booking.js`)

Tests complete ride lifecycle:

- Fare estimation
- Ride request creation
- Driver matching (with timeout)
- Ride acceptance
- Ride start and completion
- Payment processing
- Rating submission

**Target Load**: 50 VUs over 10 minutes

**Key Metrics**:
- Fare estimate P95 < 300ms
- Driver match time P95 < 5s
- Ride completion rate > 95%
- Payment success rate > 99%

**Run individually**:
```bash
k6 run scenarios/ride-booking.js
```

### 3. Driver Operations (`scenarios/driver-operations.js`)

Tests driver-specific workflows:

- Driver registration and profile completion
- Going online/offline
- Location updates (every 3 seconds)
- Ride request handling
- Navigation simulation
- Earnings tracking

**Target Load**: 200 VUs over 15 minutes

**Key Metrics**:
- Location update P95 < 100ms
- Status change P95 < 200ms
- Update frequency: 3-second intervals
- Connection stability > 99%

**Run individually**:
```bash
k6 run scenarios/driver-operations.js
```

### 4. WebSocket Load (`scenarios/websocket-load.js`)

Tests real-time communication:

- WebSocket connection establishment
- Channel subscriptions (driver/rider)
- Location streaming
- Event notifications
- Connection stability
- Reconnection handling

**Target Load**: 500 concurrent connections

**Key Metrics**:
- Connection time P95 < 1s
- Message latency P95 < 500ms
- Session duration > 30s
- Connection success rate > 98%

**Run individually**:
```bash
k6 run scenarios/websocket-load.js
```

## 🏃 Running Tests

### Run All Tests (Recommended)

Execute the complete test suite:

```bash
./run-tests.sh all
```

Or simply:
```bash
./run-tests.sh
```

### Run Specific Tests

Run individual test scenarios:

```bash
# Authentication tests only
./run-tests.sh auth

# Ride booking tests only
./run-tests.sh ride

# Driver operations only
./run-tests.sh driver

# WebSocket tests only
./run-tests.sh websocket
```

### Run with Custom Configuration

Override default settings:

```bash
# Use staging environment
API_URL=https://staging-api.rideflow.com \
WS_URL=wss://staging-ws.rideflow.com \
ENVIRONMENT=staging \
./run-tests.sh all

# Increase test pool size
USER_POOL_SIZE=2000 \
DRIVER_POOL_SIZE=1000 \
./run-tests.sh all

# Disable rate limiting
RATE_LIMIT_ENABLED=false \
./run-tests.sh all
```

### Run with Docker

```bash
# Run single test
docker run --rm -i -v $(pwd):/tests grafana/k6 run /tests/scenarios/auth-flow.js

# Run all tests with environment
docker run --rm -i \
  -e API_URL=http://host.docker.internal:4000 \
  -e WS_URL=ws://host.docker.internal:3017 \
  -v $(pwd):/tests \
  grafana/k6 run /tests/scenarios/auth-flow.js
```

### Manual Execution with k6

```bash
# Basic run
k6 run scenarios/auth-flow.js

# With JSON output
k6 run --out json=results.json scenarios/auth-flow.js

# With summary export
k6 run --summary-export=summary.json scenarios/auth-flow.js

# Override VUs and duration
k6 run --vus 50 --duration 2m scenarios/auth-flow.js

# With tags for filtering
k6 run --tag environment=production scenarios/auth-flow.js
```

## ⚙️ Configuration

### Environment Variables

Configure tests via environment variables:

| Variable | Default | Description |
|----------|---------|-------------|
| `API_URL` | `http://localhost:4000` | Base API URL |
| `WS_URL` | `ws://localhost:3017` | WebSocket URL |
| `ENVIRONMENT` | `development` | Environment name |
| `USER_POOL_SIZE` | `1000` | Test user pool size |
| `DRIVER_POOL_SIZE` | `500` | Test driver pool size |
| `RIDE_REQUESTS_PER_MIN` | `100` | Target ride requests/min |
| `RATE_LIMIT_ENABLED` | `true` | Enable rate limiting |
| `RATE_LIMIT_RPS` | `1000` | Requests per second limit |

### k6.config.js

Central configuration file containing:

- Base URLs
- Test thresholds
- Scenario definitions
- Custom metrics
- Error handling rules

**Modify thresholds**:
```javascript
thresholds: {
  http_req_duration: ['p(95)<500'],  // Adjust as needed
  http_req_failed: ['rate<0.01'],    // 1% error rate
}
```

**Modify scenario stages**:
```javascript
scenarios: {
  authFlow: {
    stages: [
      { duration: '1m', target: 20 },   // Ramp up
      { duration: '3m', target: 100 },  // Peak load
      { duration: '1m', target: 0 },    // Ramp down
    ],
  },
}
```

## 📊 Interpreting Results

### Output Files

After running tests, results are saved in:

```
tests/load/
├── results/
│   └── run_YYYYMMDD_HHMMSS/
│       ├── auth-flow_TIMESTAMP.json
│       ├── auth-flow_summary.json
│       ├── ride-booking_TIMESTAMP.json
│       ├── aggregated_summary.txt
│       └── ...
└── reports/
    └── report_YYYYMMDD_HHMMSS.html
```

### Key Metrics Explained

#### HTTP Metrics

- **http_req_duration**: Time from request start to response end
  - `p(95)`: 95th percentile - 95% of requests faster than this
  - `p(99)`: 99th percentile - 99% of requests faster than this
  - `avg`: Average response time

- **http_req_failed**: Percentage of failed HTTP requests
  - Target: < 1% (< 0.01 rate)

- **http_reqs**: Total number of HTTP requests made
  - Higher indicates more throughput

#### WebSocket Metrics

- **ws_connecting**: Time to establish WebSocket connection
  - Target: P95 < 1000ms

- **ws_session_duration**: How long WebSocket stays connected
  - Target: avg > 30000ms (30 seconds)

#### Custom Metrics

- **ride_completion_rate**: Percentage of successfully completed rides
  - Target: > 95%

- **driver_match_time**: Time to match driver with rider
  - Target: P95 < 5000ms (5 seconds)

- **payment_success_rate**: Percentage of successful payments
  - Target: > 99%

- **websocket_message_latency**: Message round-trip time
  - Target: P95 < 500ms

### Success Criteria

A test passes if:

1. ✅ All thresholds are met
2. ✅ Error rate < 1%
3. ✅ No critical failures
4. ✅ P95 response times within SLO

A test is concerning if:

1. ⚠️ Error rate 1-5%
2. ⚠️ P95 response times 10-20% above SLO
3. ⚠️ Some thresholds failed but service operational

A test fails if:

1. ❌ Error rate > 5%
2. ❌ Multiple threshold failures
3. ❌ Service unavailable
4. ❌ Critical metrics significantly degraded

### Reading the HTML Report

The generated HTML report (`reports/report_*.html`) includes:

1. **Executive Summary**: High-level test results
2. **Performance Metrics**: Detailed metrics with thresholds
3. **Test Results**: Per-scenario outcomes
4. **Recommendations**: Suggested improvements based on results

**Open in browser**:
```bash
# The script outputs the file path
open reports/report_20250101_120000.html
```

### Example Output Interpretation

```
✓ auth-flow completed in 300s
  - Total Requests: 45,234
  - Request Duration (p95): 287ms ✓ (threshold: <300ms)
  - Failed Requests: 0.3% ✓ (threshold: <1%)
  - VUs Max: 100

✗ ride-booking completed in 600s
  - Total Requests: 12,456
  - Request Duration (p95): 823ms ✗ (threshold: <500ms)
  - Failed Requests: 2.1% ✗ (threshold: <1%)
  - VUs Max: 50

Action Required: Ride booking performance degraded
- Investigate slow database queries
- Check payment gateway response times
- Review driver matching algorithm performance
```

## 📏 SLO Definitions

### Service Level Objectives (SLOs)

RideFlow's performance targets:

#### API Response Times

| Endpoint | P95 Threshold | P99 Threshold |
|----------|--------------|---------------|
| Authentication | < 300ms | < 600ms |
| Ride Operations | < 500ms | < 1000ms |
| Payment Processing | < 800ms | < 1500ms |
| Location Updates | < 200ms | < 400ms |

#### Availability

- **Overall Availability**: 99.9% (43 minutes downtime/month)
- **Critical Path Availability**: 99.95% (ride booking + payment)
- **Peak Hours Availability**: 99.99% (8am-8pm local time)

#### Error Rates

- **Overall Error Rate**: < 1%
- **Critical Operations**: < 0.1% (auth, payment)
- **Non-critical Operations**: < 5% (analytics, notifications)

#### Throughput

- **Concurrent Users**: 10,000+
- **Requests per Second**: 1,000+
- **WebSocket Connections**: 5,000+
- **Location Updates**: 1 update/3 seconds per driver

#### User Experience

- **Time to First Byte (TTFB)**: < 100ms
- **Driver Match Time**: < 5s (P95)
- **Ride Completion Rate**: > 95%
- **Payment Success Rate**: > 99%

### SLO Monitoring

**Green (Healthy)**:
- All metrics within SLO
- Error rate < 0.5%
- P95 < threshold

**Yellow (Warning)**:
- Metrics approaching SLO (80-100%)
- Error rate 0.5-1%
- P95 approaching threshold

**Red (Critical)**:
- Metrics exceed SLO
- Error rate > 1%
- P95 exceeds threshold

## 🔧 Troubleshooting

### Common Issues

#### 1. k6 Not Found

```bash
# Install k6
brew install k6  # macOS
choco install k6  # Windows
```

#### 2. Connection Refused

```bash
# Check if services are running
curl http://localhost:4000/health

# Start services
cd ../../
docker-compose up -d
```

#### 3. High Error Rates

**Possible causes**:
- Database connection pool exhausted
- Rate limiting triggered
- Service overloaded
- Network issues

**Solutions**:
```bash
# Reduce load
k6 run --vus 10 scenarios/auth-flow.js

# Increase timeouts
# Edit k6.config.js and increase threshold values

# Check service logs
docker-compose logs -f api-gateway
```

#### 4. WebSocket Connection Failures

```bash
# Check WebSocket service
curl -i -N \
  -H "Connection: Upgrade" \
  -H "Upgrade: websocket" \
  http://localhost:3017/ws

# Verify port is open
netstat -an | grep 3017
```

#### 5. Memory Issues

```bash
# Reduce virtual users
export USER_POOL_SIZE=500
export DRIVER_POOL_SIZE=250

# Run tests individually
./run-tests.sh auth
./run-tests.sh ride
```

### Debug Mode

Run with verbose logging:

```bash
# k6 verbose output
k6 run --http-debug="full" scenarios/auth-flow.js

# Enable script logging
k6 run --log-output=stdout scenarios/auth-flow.js
```

### Performance Profiling

Identify bottlenecks:

```bash
# Export detailed metrics
k6 run --out json=metrics.json scenarios/ride-booking.js

# Analyze with jq
cat metrics.json | jq 'select(.type=="Point" and .metric=="http_req_duration")' | jq '.data.tags.endpoint' | sort | uniq -c
```

## 🎯 Best Practices

### 1. Test Preparation

- ✅ Start with clean database
- ✅ Verify all services healthy
- ✅ Run during off-peak hours
- ✅ Monitor system resources
- ✅ Have rollback plan ready

### 2. Test Execution

- ✅ Start with smaller loads
- ✅ Gradually increase VUs
- ✅ Monitor application logs
- ✅ Watch for error spikes
- ✅ Note unusual patterns

### 3. Result Analysis

- ✅ Compare with baseline
- ✅ Identify regressions
- ✅ Document findings
- ✅ Create action items
- ✅ Share with team

### 4. Continuous Testing

```bash
# Add to CI/CD pipeline
npm run test:load:smoke  # Quick smoke test
npm run test:load:full   # Full suite (nightly)
```

### 5. Load Test Patterns

**Smoke Test** (5 VUs, 1 min):
```bash
k6 run --vus 5 --duration 1m scenarios/auth-flow.js
```

**Load Test** (Target load, sustained):
```bash
./run-tests.sh all
```

**Stress Test** (Above target, identify breaking point):
```bash
k6 run --vus 500 --duration 5m scenarios/ride-booking.js
```

**Spike Test** (Sudden load increase):
```bash
k6 run --stage 10s:10,1m:100,10s:10 scenarios/auth-flow.js
```

**Soak Test** (Extended duration):
```bash
k6 run --vus 50 --duration 2h scenarios/driver-operations.js
```

## 📚 Additional Resources

- [k6 Documentation](https://k6.io/docs/)
- [k6 Examples](https://k6.io/docs/examples/)
- [Performance Testing Best Practices](https://k6.io/docs/test-types/introduction/)
- [RideFlow Architecture](../../docs/architecture.md)
- [RideFlow API Documentation](../../docs/api.md)

## 🤝 Contributing

To add new test scenarios:

1. Create new scenario file in `scenarios/`
2. Follow existing patterns
3. Update `run-tests.sh`
4. Document in this guide
5. Add thresholds to `k6.config.js`

---

**Need Help?** Contact the DevOps team or create an issue in the project repository.
