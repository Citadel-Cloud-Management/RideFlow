# Load Testing Quick Start Guide

Get up and running with RideFlow load tests in 5 minutes.

## Prerequisites

```bash
# Install k6
brew install k6  # macOS
# OR: https://k6.io/docs/getting-started/installation/

# Install Artillery
npm install -g artillery@latest

# Install dependencies
cd tests/load
npm install
```

## Run Your First Test

```bash
# 1. Generate test data
npm run generate:data

# 2. Start RideFlow services (or use staging environment)
docker-compose up -d  # If running locally

# 3. Run smoke test (1 minute)
npm run test:smoke

# 4. View results in console
```

## Common Commands

```bash
# Quick Tests
npm run test:smoke              # 1 min - validate scripts
npm run test:k6:auth            # Auth flow test
npm run test:k6:ride            # Ride booking test

# Full Test Suites
npm run test:k6:all             # All k6 tests
npm run test:artillery:all      # All Artillery tests

# Load Profiles
npm run test:load               # Normal traffic
npm run test:stress             # Find breaking point
npm run test:spike              # Traffic surge

# Run everything
./run-all-tests.sh
```

## Understanding Results

### k6 Output
```
✓ login successful          # Test passed
http_req_duration: avg=245ms p(95)=456ms  # Response times
http_reqs: 10000 (83.33/s)  # Total requests and rate
```

### What to Look For
- **✓ checks**: Should be > 99%
- **http_req_duration p(95)**: Should be < 500ms
- **http_req_failed**: Should be < 1%

## Test Scenarios

| Test | Duration | VUs | Purpose |
|------|----------|-----|---------|
| Smoke | 1 min | 1 | Validate scripts |
| Load | 9 min | 100 | Normal traffic |
| Stress | 24 min | 400 | Breaking point |
| Spike | 6 min | 2000 | Traffic surge |

## Troubleshooting

### Tests Fail to Connect
```bash
# Check if services are running
docker-compose ps

# Check service URLs
export API_GATEWAY=http://localhost:3000
npm run test:smoke
```

### Out of Memory
```bash
# Increase Node.js memory
export NODE_OPTIONS="--max-old-space-size=4096"
npm run test:load
```

### Slow Performance
```bash
# Run against staging instead of local
export TEST_ENV=staging
npm run test:load
```

## Next Steps

1. Review full documentation: `../../docs/LOAD_TESTING.md`
2. Configure CI/CD pipeline: `.azure-pipelines/load-tests.yml`
3. Set up Grafana dashboards for monitoring
4. Establish performance baselines
5. Schedule regular test runs

## Support

- Documentation: `docs/LOAD_TESTING.md`
- Slack: #load-testing
- Email: performance-team@rideflow.com

## Quick Reference Card

```
┌─────────────────────────────────────────────────────────────┐
│ RideFlow Load Testing Cheat Sheet                          │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│ INSTALLATION                                                │
│   brew install k6                                           │
│   npm install -g artillery@latest                           │
│   npm install                                               │
│                                                             │
│ QUICK TESTS                                                 │
│   npm run test:smoke          # 1 min validation           │
│   npm run test:k6:auth        # Auth flow                  │
│   npm run test:k6:ride        # Ride booking               │
│                                                             │
│ FULL SUITES                                                 │
│   npm run test:k6:all         # All k6 tests               │
│   npm run test:artillery:all  # All Artillery tests        │
│   ./run-all-tests.sh          # Everything + reports       │
│                                                             │
│ LOAD PROFILES                                               │
│   LOAD_PROFILE=smoke          # 1 VU, 1 min                │
│   LOAD_PROFILE=load           # 100 VUs, 9 min             │
│   LOAD_PROFILE=stress         # 400 VUs, 24 min            │
│   LOAD_PROFILE=spike          # 2000 VUs, 6 min            │
│   LOAD_PROFILE=peakHour       # 1500 VUs, 45 min           │
│                                                             │
│ ENVIRONMENTS                                                │
│   TEST_ENV=local              # Local development          │
│   TEST_ENV=staging            # Staging environment        │
│   TEST_ENV=production         # Production (careful!)      │
│                                                             │
│ TARGETS                                                     │
│   API Response P95: < 500ms                                │
│   Error Rate: < 1%                                         │
│   Success Rate: > 99%                                      │
│   WS Connection: < 200ms                                   │
│                                                             │
│ MONITORING                                                  │
│   Grafana: http://localhost:3000/dashboards               │
│   Results: tests/load/results/                            │
│   Reports: tests/load/reports/                            │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```
