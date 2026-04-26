---
name: lint
description: Run ESLint and Prettier checks across the monorepo with optional auto-fix.
---

# Lint Codebase

## Arguments
- `--fix` (optional): auto-fix fixable issues
- `--service` (optional): specific service name, or all services

## Steps

1. **Determine scope**:
   - If `--service` is provided, scope to that service directory.
   - Otherwise, run across the entire monorepo.

2. **Run ESLint**:
   - With fix: `npx turbo run lint -- --fix` or `npx eslint . --fix --ext .ts,.tsx`.
   - Without fix: `npx turbo run lint` or `npx eslint . --ext .ts,.tsx`.
   - If scoped: `npx eslint Ride-Hailing-Platform/rideflow/backend/services/<service>/src --ext .ts,.tsx`.

3. **Run Prettier check**:
   - With fix: `npx prettier --write "Ride-Hailing-Platform/**/*.{ts,tsx,json,yml,yaml}"`.
   - Without fix: `npx prettier --check "Ride-Hailing-Platform/**/*.{ts,tsx,json,yml,yaml}"`.
   - If scoped to a service, narrow the glob pattern.

4. **Collect results**:
   - Parse ESLint output for error and warning counts.
   - Parse Prettier output for files that differ from expected formatting.

5. **Report**:
   - Print summary: total errors, total warnings, files with formatting issues.
   - Group errors by rule for easy identification of systemic issues.
   - If `--fix` was used, report how many issues were auto-fixed vs remaining.
   - List files that still have issues with line numbers.
