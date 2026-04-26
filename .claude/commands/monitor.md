---
name: monitor
description: Check observability — tail logs, review error rates, Sentry issues, Grafana dashboards, and report anomalies.
---

# Observability Check

## Steps

1. **Tail recent logs**:
   - If running locally: `docker logs --tail=100 <container>` for each service.
   - If on EKS: `kubectl logs deployment/<service> -n rideflow-<env> --tail=100` for each service.
   - If CloudWatch is configured: `aws logs filter-log-events --log-group-name /ecs/rideflow-<service> --start-time <15-min-ago> --limit 100`.
   - Parse pino JSON logs and highlight entries with `level >= 50` (error/fatal).

2. **Error rate analysis**:
   - Count error-level log entries from the last 15 minutes.
   - Calculate error rate as a percentage of total log entries.
   - Flag services with error rate > 1% as WARNING, > 5% as CRITICAL.

3. **Sentry issues** (if Sentry CLI is available):
   - Run `sentry-cli issues list --project=rideflow --status=unresolved --sort=date` to get recent unresolved issues.
   - Report top 10 most recent issues with title, count, and first/last seen.

4. **Resource utilization** (if on EKS):
   - Run `kubectl top pods -n rideflow-<env>` to check CPU and memory usage.
   - Flag pods using > 80% of their resource limits.
   - Run `kubectl top nodes` for cluster-level resource overview.

5. **Health endpoint check**:
   - Hit `/health` or `/readiness` endpoints for each service.
   - Report response times and status codes.
   - Flag any response time > 500ms or non-200 status.

6. **Grafana dashboards** (if Grafana API is accessible):
   - Query key metrics: request rate, p95 latency, error rate, active connections.
   - Compare with baseline values if available.

7. **Summary**: Print an observability dashboard with:
   - Service health matrix (UP/DOWN/DEGRADED)
   - Error rate per service
   - Top errors/issues
   - Resource utilization warnings
   - Recommended actions for any anomalies detected
