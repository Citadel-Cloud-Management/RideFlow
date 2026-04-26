---
name: format
description: Format code with Prettier across the monorepo or a specific service.
---

# Format Code

## Arguments
- `--service` (optional): specific service name, or all (default: all)
- `--check` (optional): dry-run mode — report unformatted files without modifying them

## Steps

1. **Determine scope**:
   - If `--service` is provided, scope the glob to that service directory:
     `Ride-Hailing-Platform/rideflow/backend/services/<service>/src/**/*.{ts,tsx,json}` or
     `Ride-Hailing-Platform/backend/services/<service>/src/**/*.{ts,tsx,json}`.
   - Otherwise, target the entire monorepo: `Ride-Hailing-Platform/**/*.{ts,tsx,js,jsx,json,yml,yaml,css,md}`.

2. **Run Prettier**:
   - Check mode (dry run): `npx prettier --check "<glob>"`.
   - Write mode (format): `npx prettier --write "<glob>"`.

3. **Collect results**:
   - In check mode: list all files that would be changed.
   - In write mode: list all files that were modified.
   - Count total files checked and total files changed.

4. **Report**:
   - Print summary: total files scanned, files changed (or would be changed in check mode).
   - If in check mode and files need formatting, exit with a non-zero suggestion and recommend running without `--check` to apply fixes.
   - List the changed/unformatted files grouped by service for easy review.
