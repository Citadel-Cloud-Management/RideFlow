---
name: secrets
description: Manage secrets in AWS Secrets Manager — list, get, set, rotate, and sync to .env.example.
---

# Secrets Management

## Arguments
- `--action` (required): `list`, `get`, `set`, or `rotate`
- `--env` (required): `development`, `staging`, or `production`
- `--key` (optional, required for `get`/`set`/`rotate`): secret key name
- `--value` (optional, required for `set`): secret value

## Steps

### Action: `list`
1. Run `aws secretsmanager list-secrets --filters Key=name,Values=rideflow/<env>` to list all secrets for the environment.
2. Display secret names, last changed date, and description (never display values in list mode).

### Action: `get`
1. Run `aws secretsmanager get-secret-value --secret-id rideflow/<env>/<key>`.
2. Display the secret value. Warn that this value is sensitive and should not be logged or shared.

### Action: `set`
1. Check if the secret exists: `aws secretsmanager describe-secret --secret-id rideflow/<env>/<key>`.
2. If exists, update: `aws secretsmanager update-secret --secret-id rideflow/<env>/<key> --secret-string "<value>"`.
3. If new, create: `aws secretsmanager create-secret --name rideflow/<env>/<key> --secret-string "<value>"`.
4. Sync to `.env.example`: Add the key (without value) to `.env.example` files in relevant services if not already present.

### Action: `rotate`
1. Generate a new value (for supported secret types like API keys, DB passwords).
2. Store the new value: same as `set` action.
3. Trigger service restart to pick up the new secret:
   - EKS: `kubectl rollout restart deployment/<service> -n rideflow-<env>`.
   - Local: restart the relevant Docker container.
4. Verify the service starts successfully with the new secret.

### Post-action
- **Sync .env.example**: Scan all `.env` and secrets, then ensure `.env.example` files contain all required keys (without values) as documentation.
- Never commit actual secret values. Only commit key names in `.env.example`.
