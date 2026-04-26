---
name: perf
description: Performance analysis — run k6 load tests, analyze response times, identify bottlenecks, check resource utilization.
---

# Performance Analysis

## Arguments
- `--service` (optional): specific service to test (default: API gateway)
- `--scenario` (required): `smoke`, `load`, `stress`, or `spike`

## Steps

1. **Determine test target**:
   - If `--service` is provided, resolve its endpoint URL (local, staging, or production).
   - Default to the API gateway endpoint.

2. **Select k6 scenario configuration**:
   - **smoke**: 1-2 VUs, 1 minute duration — verify basic functionality.
   - **load**: 50 VUs ramping up over 5 minutes, sustained for 10 minutes, ramp down 2 minutes.
   - **stress**: 100-200 VUs ramping up over 5 minutes, sustained for 15 minutes — find breaking point.
   - **spike**: sudden jump to 200 VUs for 1 minute, then back to 10 VUs — test recovery.

3. **Generate or locate k6 script**:
   - Look for existing k6 scripts in `tests/performance/`, `tests/load/`, or `k6/`.
   - If none exist, generate a k6 script targeting key endpoints:
     - `GET /health` (baseline)
     - `POST /api/v1/rides` (ride creation)
     - `GET /api/v1/rides/:id` (ride lookup)
     - `POST /api/v1/auth/login` (authentication)
   - Include thresholds: p95 < 500ms, error rate < 1%.

4. **Run k6 test**:
   - Execute: `k6 run --out json=/tmp/k6-results.json <script.js>`.
   - If k6 is not installed, provide installation instructions and abort.

5. **Analyze results**:
   - Parse k6 output for: avg/p50/p90/p95/p99 response times, request rate, error rate, data transferred.
   - Identify endpoints with p95 > 500ms as potential bottlenecks.
   - Check if thresholds passed or failed.

6. **Check resource utilization during test** (if EKS):
   - `kubectl top pods -n rideflow-<env>` to capture CPU/memory during the test.
   - Identify pods approaching resource limits.

7. **Report**:
   - Print a performance summary table: endpoint, avg/p50/p90/p95/p99, error rate, throughput.
   - Highlight bottlenecks and threshold failures.
   - Provide recommendations: scaling, caching, query optimization, connection pooling.
