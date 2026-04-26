---
name: status
description: Check overall system status — git, containers, health endpoints, tests, coverage, builds, EKS pods, recent deploys.
---

# System Status Check

## Steps

1. **Git status**: Run `git status` and `git log --oneline -10` to show current branch, uncommitted changes, and recent commits.

2. **Running containers**: Run `docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'` to list running containers and their health.

3. **Service health endpoints**: For each known service, attempt to curl its health endpoint:
   - Check `docker-compose.yml` or `docker-compose.dev.yml` for service ports.
   - Run `curl -sf http://localhost:<port>/health` for each service.
   - Report UP/DOWN status per service.

4. **Test results**: Run `npx turbo run test --dry-run` to show which test tasks would execute. If recent test results exist (e.g., in `coverage/` directories), summarize pass/fail counts.

5. **Coverage**: Look for coverage reports in `coverage/lcov-report/index.html` or `coverage/coverage-summary.json` across services. Report line/branch coverage percentages.

6. **Build status**: Run `npx turbo run build --dry-run` to check build graph. Report last build success/failure if CI artifacts are available.

7. **EKS pod status** (if kubectl is configured):
   - Run `kubectl get pods -n rideflow-staging -o wide` and `kubectl get pods -n rideflow-production -o wide`.
   - Report pod status (Running, CrashLoopBackOff, Pending, etc.).
   - Flag any pods not in Running state.

8. **Recent deploys**: Check Helm history or kubectl rollout history for recent deployments:
   - `helm list -n rideflow-staging` and `helm list -n rideflow-production`.
   - Report last deploy time and revision for each service.

9. **Summary**: Print a dashboard-style overview with traffic-light indicators (PASS/WARN/FAIL) for each category.
