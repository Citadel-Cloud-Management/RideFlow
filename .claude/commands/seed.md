---
name: seed
description: Seed the database for one or all services with test/development data.
---

# Database Seeding

## Arguments
- `--service` (optional): specific service name, or `all` (default: all)
- `--env` (optional): `development` (default), `staging`, `test`
- `--fresh` (optional): drop existing data and reseed from scratch

## Steps

1. **Validate**: If `--service` is specified, confirm it exists and has a seed script (`prisma/seed.ts` or `prisma/seed.js`).

2. **Safety check**: If `--env` is `staging`, warn and ask for confirmation. Refuse to seed `production` environment.

3. **Fresh mode** (if `--fresh`):
   - Run `npx prisma migrate reset --force` to drop all tables and reapply migrations.
   - This destroys all existing data — confirm with the user before proceeding.

4. **Run seed scripts**:
   - For each target service, navigate to its directory.
   - Set the appropriate `DATABASE_URL` for the target environment.
   - Run `npx prisma db seed` (uses the seed command defined in `package.json`).
   - If no Prisma seed is configured, look for and run `src/scripts/seed.ts` or `scripts/seed.ts`.

5. **Verify seeding**:
   - Run a count query on key tables to confirm data was inserted.
   - Report number of records inserted per table.

6. **Summary**: Print seeded services, environment, record counts, and any errors encountered.
