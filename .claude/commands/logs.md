---
name: logs
description: View service logs from kubectl or CloudWatch Insights.
---

# View Service Logs

## Arguments
- `--service` (required): service name
- `--env` (optional): `development` (default), `staging`, `production`
- `--since` (optional): time window, e.g., `15m`, `1h`, `24h` (default: `15m`)
- `--follow` (optional): stream logs in real-time

## Steps

1. **Determine log source**:
   - If `--env` is `development`: use `docker logs` for the local container.
   - If `--env` is `staging` or `production`: prefer `kubectl logs` if kubectl context is configured, otherwise use CloudWatch.

2. **kubectl logs** (EKS):
   - Find the pod: `kubectl get pods -n rideflow-<env> -l app=<service> -o name`.
   - Stream or fetch logs:
     - Follow mode: `kubectl logs <pod> -n rideflow-<env> --follow --since=<since>`.
     - One-shot: `kubectl logs <pod> -n rideflow-<env> --since=<since> --tail=200`.
   - If multiple replicas, use `--all-containers` or iterate over pods.

3. **CloudWatch Insights** (AWS):
   - Run a CloudWatch Insights query:
     ```
     aws logs start-query \
       --log-group-name /ecs/rideflow-<service> \
       --start-time <epoch-since> \
       --end-time <epoch-now> \
       --query-string 'fields @timestamp, @message | sort @timestamp desc | limit 200'
     ```
   - Poll for results: `aws logs get-query-results --query-id <id>`.

4. **Docker logs** (local development):
   - `docker logs <service-container> --since=<since> --tail=200`.
   - If `--follow`: `docker logs <service-container> --follow`.

5. **Format output**:
   - If logs are pino JSON, parse and pretty-print with timestamp, level, and message.
   - Highlight error and fatal level entries.
   - If `--follow` is set, use the Monitor tool to stream output.
