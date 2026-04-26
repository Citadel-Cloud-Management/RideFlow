---
name: rollback
description: Emergency rollback — revert a service to a previous known-good deployment.
---

# Emergency Rollback

## Arguments
- `--service` (required): the service to roll back
- `--tag` (optional): specific image tag or Helm revision to roll back to (default: previous revision)

## Steps

1. **Identify current state**:
   - Run `kubectl get deployment/<service> -n rideflow-<env> -o jsonpath='{.spec.template.spec.containers[0].image}'` to capture the current image.
   - Run `helm history <service> -n rideflow-<env>` to list recent revisions.
   - Log the current state for audit purposes.

2. **Identify rollback target**:
   - If `--tag` is provided, verify the tag exists in ECR: `aws ecr describe-images --repository-name <service> --image-ids imageTag=<tag>`.
   - If `--tag` is not provided, use the last successful revision from Helm history or the previous ReplicaSet via `kubectl rollout history`.

3. **Snapshot current state**:
   - Save current deployment YAML: `kubectl get deployment/<service> -n rideflow-<env> -o yaml > /tmp/<service>-pre-rollback.yaml`.
   - Record timestamp and operator context.

4. **Execute rollback**:
   - If using Helm: `helm rollback <service> <revision> -n rideflow-<env>`.
   - If using kubectl: `kubectl rollout undo deployment/<service> -n rideflow-<env>` (or `--to-revision=<N>` if a specific revision is targeted).

5. **Verify health**:
   - Run `kubectl rollout status deployment/<service> -n rideflow-<env> --timeout=300s`.
   - Hit health endpoint to confirm the service is responding.
   - Check logs for errors: `kubectl logs deployment/<service> -n rideflow-<env> --tail=50`.

6. **Notify**:
   - Print a summary: service name, rolled-back-from tag, rolled-back-to tag, health status.
   - Recommend follow-up actions (investigate root cause, create incident ticket).
