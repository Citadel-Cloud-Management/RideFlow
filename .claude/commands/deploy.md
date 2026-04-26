---
name: deploy
description: Deploy services to EKS — build Docker images, push to ECR, update Helm values, apply, and verify health.
---

# Deploy Services to EKS

## Arguments
- `--env` (required): `staging` or `production`
- `--service` (optional): specific service name, or `all` (default: all)

## Steps

1. **Validate arguments**: Confirm `--env` is `staging` or `production`. If `--service` is provided, verify the service exists under `Ride-Hailing-Platform/backend/services/` or `Ride-Hailing-Platform/rideflow/backend/services/`.

2. **Run pre-deploy checks**:
   - Run `turbo run build --filter=<service>` (or all) to ensure the build passes.
   - Run `turbo run test --filter=<service>` to ensure tests pass.
   - Run `turbo run lint --filter=<service>` to catch lint errors.
   - Abort deployment if any check fails.

3. **Build Docker images**:
   - For each target service, locate its `Dockerfile`.
   - Run `docker build -t <ecr-repo>/<service>:<git-sha-short> -t <ecr-repo>/<service>:latest .` from the service directory.
   - Tag with both the short git SHA and `latest`.

4. **Authenticate and push to ECR**:
   - Run `aws ecr get-login-password --region <region> | docker login --username AWS --password-stdin <ecr-repo>`.
   - Run `docker push <ecr-repo>/<service>:<git-sha-short>` and `docker push <ecr-repo>/<service>:latest`.

5. **Update Helm values**:
   - Locate the Helm chart under `infrastructure/helm/` or `infra/helm/`.
   - Update `values-<env>.yaml` with the new image tag (`<git-sha-short>`).

6. **Apply via Helm/kubectl**:
   - Run `helm upgrade --install <service> ./chart -f values-<env>.yaml --namespace rideflow-<env>`.
   - If Helm charts are not present, fall back to `kubectl set image deployment/<service> <service>=<ecr-repo>/<service>:<git-sha-short> -n rideflow-<env>`.

7. **Verify health**:
   - Run `kubectl rollout status deployment/<service> -n rideflow-<env> --timeout=300s`.
   - Hit the service health endpoint: `kubectl exec` or port-forward and `curl http://localhost:<port>/health`.
   - Report deployment status (success/failure) for each service.

8. **Post-deploy summary**: Print a table of deployed services, image tags, and health status.
