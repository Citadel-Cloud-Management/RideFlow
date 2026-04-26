---
name: migrate
description: Run Prisma database migrations — generate, apply, and verify schema changes.
---

# Prisma Database Migration

## Arguments
- `--env` (required): `development`, `staging`, or `production`
- `--service` (required): service name (must have a `prisma/` directory)
- `--name` (optional): migration name (e.g., `add_user_phone_field`)

## Steps

1. **Validate**: Confirm the service exists and has a `prisma/schema.prisma` file under `Ride-Hailing-Platform/rideflow/backend/services/<service>/prisma/` or `Ride-Hailing-Platform/backend/services/<service>/prisma/`.

2. **Set DATABASE_URL**: Load the appropriate database URL for the target environment from `.env`, `.env.<env>`, or AWS Secrets Manager.

3. **Generate migration** (if schema has changes):
   - Run `npx prisma migrate dev --name <name> --create-only` to generate the migration SQL without applying it.
   - Display the generated SQL for review.
   - Ask for confirmation before applying (unless `--env` is `development`).

4. **Apply migration**:
   - For `development`: Run `npx prisma migrate dev`.
   - For `staging`/`production`: Run `npx prisma migrate deploy` (applies pending migrations without interactive prompts).

5. **Verify schema**:
   - Run `npx prisma db pull --print` and compare with `schema.prisma` to verify the database schema matches.
   - Run `npx prisma generate` to regenerate the Prisma Client.

6. **Update seed if needed**: If new required fields were added, check `prisma/seed.ts` and update seed data to include the new fields.

7. **Post-migration checks**:
   - Run a quick smoke test: `npx prisma db execute --stdin <<< "SELECT 1"` to verify connectivity.
   - Report migration status, applied migration name, and any warnings.
