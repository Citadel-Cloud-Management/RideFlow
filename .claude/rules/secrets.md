# Secret Management

## Environment-Based Strategy

| Environment | Source | Access |
|-------------|--------|--------|
| Local dev | `.env` file | Loaded via `dotenv` at startup |
| CI/CD | GitHub Secrets | Injected as env vars in workflows |
| Staging | AWS Secrets Manager | Fetched at container startup |
| Production | AWS Secrets Manager | Fetched at container startup |

## Local Development (.env)

- `.env` is in `.gitignore` — never committed
- `.env.example` is committed with all keys and placeholder values (no real secrets)
- Every new secret added to the app must be added to `.env.example` immediately

```bash
# .env.example
DATABASE_URL=postgresql://user:password@localhost:5432/rideflow_dev
REDIS_URL=redis://localhost:6379
KAFKA_BROKERS=localhost:9092
JWT_SECRET=replace-with-256-bit-minimum-secret
SENTRY_DSN=https://your-dsn@sentry.io/project
AWS_REGION=us-east-1
```

## Startup Validation

Validate all required secrets at boot — fail fast with clear error:

```typescript
import { z } from 'zod';

const envSchema = z.object({
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  KAFKA_BROKERS: z.string().min(1),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 256 bits (32 chars)'),
  NODE_ENV: z.enum(['development', 'staging', 'production']),
  PORT: z.coerce.number().default(3000),
});

export const config = envSchema.parse(process.env);
```

- Parse environment at startup — crash immediately if invalid
- Use Zod for typed, validated configuration
- Default values only for non-sensitive, non-critical settings

## AWS Secrets Manager (Production)

```typescript
import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';

async function loadSecrets(secretName: string): Promise<Record<string, string>> {
  const client = new SecretsManagerClient({ region: process.env.AWS_REGION });
  const response = await client.send(new GetSecretValueCommand({ SecretId: secretName }));
  return JSON.parse(response.SecretString ?? '{}');
}
```

- Secret naming: `rideflow/<environment>/<service>` (e.g., `rideflow/production/ride-service`)
- Load secrets before server starts — not lazily on first request
- Cache loaded secrets in memory — do not re-fetch per request
- Use IAM roles (IRSA) for EKS pods — no access key credentials

## Secret Rotation Schedule

| Secret | Rotation Frequency |
|--------|-------------------|
| JWT signing key | 90 days |
| Database passwords | 90 days |
| API keys (third-party) | Per vendor recommendation |
| Service-to-service tokens | 30 days |
| Encryption keys | Annually |

- Automate rotation via AWS Secrets Manager rotation lambdas
- Support dual-key validation during rotation window
- Test rotation in staging before applying to production

## JWT Secret Requirements

- Minimum 256-bit (32 bytes) for HMAC-SHA256
- Use RS256 (RSA) for multi-service validation — public key shared, private key restricted
- Store signing key in Secrets Manager, not environment variables in production
- Never log or expose JWT secrets in error messages

## Prohibited Practices

- Never hardcode secrets in source code
- Never commit `.env` files to git
- Never log secret values — even at debug level
- Never include secrets in URL query parameters
- Never store secrets in frontend code or client-side storage
- Never share secrets via chat, email, or tickets — use Secrets Manager or a vault
- Never use the same secret across environments

## GitHub Secrets for CI

- Store deployment credentials as GitHub repository secrets
- Use OIDC federation for AWS (`aws-actions/configure-aws-credentials`)
- Scope secrets to specific environments when possible
- Audit secret access in GitHub audit log quarterly
