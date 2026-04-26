# RideFlow Load Testing Suite

Comprehensive load testing suite for the RideFlow ride-hailing platform using [k6](https://k6.io/).

## Prerequisites

### Install k6

**Windows (Chocolatey):**
```bash
choco install k6
```

**Windows (MSI):**
Download from https://dl.k6.io/msi/k6-latest-amd64.msi

**macOS:**
```bash
brew install k6
```

**Linux (Debian/Ubuntu):**
```bash
sudo gpg -k
sudo gpg --no-default-keyring --keyring /usr/share/keyrings/k6-archive-keyring.gpg --keyserver hkp://keyserver.ubuntu.com:80 --recv-keys C5AD17C747E3415A3642D57D77C6C491D6AC1D69
echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] https://dl.k6.io/deb stable main" | sudo tee /etc/apt/sources.list.d/k6.list
sudo apt-get update
sudo apt-get install k6
```

## Directory Structure

```
tests/load/
├── config.js                    # Central configuration and thresholds
├── utils/
│   ├── auth.js                  # Authentication helpers
│   └── data.js                  # Test data generators
├── auth-load.js                 # Authentication stress test
├── ride-booking.js              # Ride booking flow test
├── driver-matching.js           # Driver matching test
├── payment-processing.js        # Payment flow test
├── api-gateway.js               # API gateway throughput test
├── realtime-location.js         # WebSocket location updates test
└── scenarios/
    ├── smoke.js                 # Quick sanity check (10 VUs, 1 min)
    ├── load.js                  # Normal load (100 VUs, 13 min)
    ├── stress.js                # High load (500 VUs, 15 min)
    ├── spike.js                 # Traffic spike (50-500-50 VUs, 6 min)
    └── soak.js                  # Extended duration (100 VUs, 60 min)
```

## Quick Start

### 1. Set Environment Variables

```bash
# Required
export BASE_URL=http://localhost:3000
export API_GATEWAY_URL=http://localhost:8080

# Optional
export AUTH_SERVICE_URL=http://localhost:3001
export RIDE_SERVICE_URL=http://localhost:3002
export MATCHING_SERVICE_URL=http://localhost:3003
export PAYMENT_SERVICE_URL=http://localhost:3004
export LOCATION_SERVICE_URL=http://localhost:3005
export WS_URL=ws://localhost:8080/ws
```

### 2. Run Tests

**Using npm scripts:**
```bash
# Quick smoke test
npm run test:load:smoke

# Normal load test
npm run test:load

# Stress test
npm run test:load:stress

# Spike test
npm run test:load:spike

# Soak test (60 min)
npm run test:load:soak
```

**Using k6 directly:**
```bash
# Run smoke test
k6 run tests/load/scenarios/smoke.js

# Run with environment variables
k6 run -e BASE_URL=http://api.example.com tests/load/scenarios/load.js

# Run with custom VUs and duration
k6 run --vus 50 --duration 5m tests/load/auth-load.js
```

## Test Scenarios

### Smoke Test (scenarios/smoke.js)
- **Purpose:** Quick sanity check before heavier tests
- **VUs:** 10
- **Duration:** 1 minute
- **Use case:** CI/CD pipeline, deployment verification

```bash
npm run test:load:smoke
```

### Load Test (scenarios/load.js)
- **Purpose:** Verify system handles typical production load
- **VUs:** Ramps to 100
- **Duration:** ~13 minutes
- **Use case:** Regular performance validation

```bash
npm run test:load
```

### Stress Test (scenarios/stress.js)
- **Purpose:** Find system breaking points
- **VUs:** Ramps to 500
- **Duration:** ~15 minutes
- **Use case:** Capacity planning, identifying bottlenecks

```bash
npm run test:load:stress
```

### Spike Test (scenarios/spike.js)
- **Purpose:** Test sudden traffic surges
- **VUs:** 50 -> 500 -> 50
- **Duration:** ~6 minutes
- **Use case:** Event simulation (concerts, bad weather)

```bash
npm run test:load:spike
```

### Soak Test (scenarios/soak.js)
- **Purpose:** Detect memory leaks and stability issues
- **VUs:** 100 (sustained)
- **Duration:** 60 minutes
- **Use case:** Pre-release stability testing

```bash
npm run test:load:soak
```

## Critical Flow Tests

### Authentication (auth-load.js)
Tests login, registration, token refresh, and logout flows.

```bash
k6 run tests/load/auth-load.js
```

### Ride Booking (ride-booking.js)
Tests complete ride booking flow from estimation to completion.

```bash
k6 run tests/load/ride-booking.js
```

### Driver Matching (driver-matching.js)
Tests driver availability and ride matching system.

```bash
k6 run tests/load/driver-matching.js
```

### Payment Processing (payment-processing.js)
Tests payment processing, methods management, and refunds.

```bash
k6 run tests/load/payment-processing.js
```

### API Gateway (api-gateway.js)
Tests API gateway throughput and rate limiting.

```bash
k6 run tests/load/api-gateway.js
```

### Real-time Location (realtime-location.js)
Tests WebSocket connections and location update streaming.

```bash
k6 run tests/load/realtime-location.js
```

## Interpreting Results

### Key Metrics

| Metric | Description | Target |
|--------|-------------|--------|
| `http_req_duration` | Response time | p95 < 500ms |
| `http_req_failed` | Failed requests | < 1% |
| `http_reqs` | Requests per second | > 100 RPS |
| `checks` | Passed checks | > 99% |
| `vus` | Active virtual users | As configured |

### Response Time Percentiles

- **p50 (median):** Typical user experience
- **p95:** 95% of requests faster than this
- **p99:** 99% of requests faster than this
- **max:** Worst case scenario

### Thresholds

Default thresholds are defined in `config.js`:

```javascript
// Normal operation
http_req_duration: p(95) < 500ms, p(99) < 1000ms
http_req_failed: rate < 1%

// Stress testing (relaxed)
http_req_duration: p(95) < 2000ms, p(99) < 5000ms
http_req_failed: rate < 5%
```

### Understanding Results

**Successful Test:**
```
✓ checks.........................: 99.50% ✓ 9950  ✗ 50
✓ http_req_duration...............: avg=145ms min=12ms med=98ms max=2.1s p(90)=320ms p(95)=450ms
✓ http_req_failed.................: 0.50%  ✓ 50    ✗ 9950
```

**Failed Test:**
```
✗ checks.........................: 85.00% ✓ 8500  ✗ 1500
✗ http_req_duration...............: avg=2.1s  min=45ms med=1.8s max=15s  p(90)=4.2s  p(95)=5.8s
✗ http_req_failed.................: 15.00% ✓ 1500  ✗ 8500
```

## Performance Thresholds

### Service-Specific Targets

| Service | Endpoint | Target p95 |
|---------|----------|------------|
| Auth | Login | < 400ms |
| Auth | Register | < 600ms |
| Auth | Token Refresh | < 200ms |
| Ride | Create Ride | < 800ms |
| Ride | Get Status | < 200ms |
| Matching | Find Driver | < 1000ms |
| Payment | Process | < 1500ms |
| Location | Update | < 200ms |

### Throughput Targets

| Scenario | Target RPS | Max Latency p95 |
|----------|------------|-----------------|
| Smoke | 50+ | 500ms |
| Load | 200+ | 500ms |
| Stress | 500+ | 2000ms |
| Spike | 300+ | 3000ms |
| Soak | 200+ | 1000ms |

## Advanced Usage

### Custom Scenarios

Create custom scenarios by combining test functions:

```javascript
import { rideBookingFlow } from './ride-booking.js';
import { paymentProcessingFlow } from './payment-processing.js';

export const options = {
  scenarios: {
    custom: {
      executor: 'ramping-vus',
      stages: [
        { duration: '2m', target: 50 },
        { duration: '5m', target: 100 },
      ],
    },
  },
};

export default function() {
  rideBookingFlow();
  paymentProcessingFlow();
}
```

### Output to File

```bash
# JSON output
k6 run --out json=results.json tests/load/scenarios/load.js

# CSV output
k6 run --out csv=results.csv tests/load/scenarios/load.js
```

### Cloud Execution (k6 Cloud)

```bash
k6 cloud tests/load/scenarios/load.js
```

### InfluxDB + Grafana

```bash
k6 run --out influxdb=http://localhost:8086/k6 tests/load/scenarios/load.js
```

## Troubleshooting

### Common Issues

**1. Connection Refused**
```
error: request failed: dial tcp 127.0.0.1:8080: connect: connection refused
```
Solution: Ensure the target services are running.

**2. High Error Rate**
```
http_req_failed: 25.00%
```
Solution: Check service logs, verify endpoints, reduce load.

**3. Timeout Errors**
```
error: request timeout
```
Solution: Increase timeout in config, check service health.

**4. Memory Issues (k6)**
```
WARN[0000] Memory usage high
```
Solution: Reduce VUs, use `--no-thresholds` for debugging.

### Debug Mode

Run with verbose output:
```bash
k6 run --verbose tests/load/scenarios/smoke.js
```

Run single iteration:
```bash
k6 run --iterations 1 --vus 1 tests/load/auth-load.js
```

## CI/CD Integration

### GitHub Actions Example

```yaml
jobs:
  load-test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Install k6
        run: |
          sudo gpg -k
          sudo gpg --no-default-keyring --keyring /usr/share/keyrings/k6-archive-keyring.gpg --keyserver hkp://keyserver.ubuntu.com:80 --recv-keys C5AD17C747E3415A3642D57D77C6C491D6AC1D69
          echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] https://dl.k6.io/deb stable main" | sudo tee /etc/apt/sources.list.d/k6.list
          sudo apt-get update && sudo apt-get install k6
      - name: Run Smoke Test
        run: k6 run -e API_GATEWAY_URL=${{ secrets.API_URL }} tests/load/scenarios/smoke.js
```

### Azure Pipelines Example

```yaml
stages:
  - stage: LoadTest
    jobs:
      - job: SmokeTest
        pool:
          vmImage: 'ubuntu-latest'
        steps:
          - script: |
              sudo apt-get install k6
              k6 run tests/load/scenarios/smoke.js
            displayName: 'Run Smoke Test'
```

## Contributing

When adding new tests:

1. Follow existing file structure
2. Use shared utilities from `utils/`
3. Define thresholds in test options
4. Add documentation to this README
5. Test locally before committing

## License

Internal use only - RideFlow Team
