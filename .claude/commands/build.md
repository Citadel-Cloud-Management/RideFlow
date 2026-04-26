---
name: build
description: Build all or specific services using Turbo with type-checking and error reporting.
---

# Build Services

## Arguments
- `--service` (optional): specific service name, or all services (default: all)

## Steps

1. **Determine scope**:
   - If `--service` is provided, use `--filter=<service>`.
   - Otherwise, build the entire monorepo.

2. **Type-check first**:
   - Run `npx turbo run type-check --filter=<service>` or `npx tsc --noEmit` per service.
   - If type errors are found, report them with file paths and line numbers.
   - Ask whether to proceed with build despite type errors.

3. **Run build**:
   - Execute `npx turbo run build --filter=<service>`.
   - Capture stdout and stderr for error reporting.

4. **Verify build output**:
   - Check that `dist/` directory exists and contains compiled files for each service.
   - Verify that `dist/index.js` (or the main entry point) exists.

5. **Report**:
   - Print a table: service name, build status (success/fail), duration, output size.
   - If any builds failed, show the first error message for each failed service.
   - Report total build time.
