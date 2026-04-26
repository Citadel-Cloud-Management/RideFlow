---
name: scale
description: Scale services on EKS — adjust replica counts or HPA configuration.
---

# Scale Services

## Arguments
- `--service` (required): service name
- `--replicas` (optional): set exact replica count
- `--min` (optional): set HPA minimum replicas
- `--max` (optional): set HPA maximum replicas
- `--env` (optional): `staging` or `production` (default: `staging`)

## Steps

1. **Check current state**:
   - Run `kubectl get deployment/<service> -n rideflow-<env> -o jsonpath='{.spec.replicas}'` to see current replica count.
   - Run `kubectl get hpa <service> -n rideflow-<env>` to check if HPA is configured.
   - Display current replicas, HPA min/max, current CPU/memory utilization.

2. **Validate scaling request**:
   - If `--replicas` is set, ensure it is a positive integer.
   - If `--min` or `--max` is set, ensure `min <= max`.
   - For production, warn if scaling below 2 replicas (no redundancy).
   - For production, warn if scaling above 10 replicas (cost implications).

3. **Apply scaling**:
   - If `--replicas` (no HPA): `kubectl scale deployment/<service> -n rideflow-<env> --replicas=<replicas>`.
   - If `--min` and/or `--max` (HPA adjustment):
     ```
     kubectl patch hpa <service> -n rideflow-<env> --patch '{"spec":{"minReplicas":<min>,"maxReplicas":<max>}}'
     ```
   - If HPA does not exist and `--min`/`--max` are provided, create one:
     ```
     kubectl autoscale deployment/<service> -n rideflow-<env> --min=<min> --max=<max> --cpu-percent=70
     ```

4. **Verify**:
   - Run `kubectl rollout status deployment/<service> -n rideflow-<env> --timeout=120s`.
   - Run `kubectl get pods -n rideflow-<env> -l app=<service>` to confirm the desired number of pods are running.
   - Check that all new pods pass readiness probes.

5. **Summary**: Print previous replica count, new replica count, HPA configuration, and pod status.
