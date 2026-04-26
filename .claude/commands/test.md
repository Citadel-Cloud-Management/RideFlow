---
name: test
description: Run test suites across the monorepo — unit, integration, e2e, with coverage support.
---

# Run Tests

## Arguments
- `--type` (optional): `unit`, `integration`, `e2e`, or `all` (default: `all`)
- `--service` (optional): specific service name, or all services
- `--coverage` (optional): generate coverage report
- `--watch` (optional): run in watch mode

## Steps

1. **Determine scope**:
   - If `--service` is provided, filter to that service: `--filter=<service>`.
   - If `--type` is provided, map to the appropriate test script:
     - `unit` -> `test:unit` or `jest --testPathPattern=unit`
     - `integration` -> `test:integration` or `jest --testPathPattern=integration`
     - `e2e` -> `test:e2e` or `jest --testPathPattern=e2e`
     - `all` -> `test`

2. **Run tests**:
   - Use Turbo for parallel execution: `npx turbo run test:<type> --filter=<service>`.
   - If Turbo task is not defined, fall back to running `npx jest` directly in the service directory.
   - If `--watch` is set, run `npx jest --watch` (note: watch mode only works for a single service).
   - If `--coverage` is set, append `--coverage --coverageReporters=text --coverageReporters=lcov`.

3. **Collect results**:
   - Parse test output for pass/fail counts per service.
   - If coverage was requested, read coverage summary from `coverage/coverage-summary.json`.

4. **Report**:
   - Print a table: service name, tests passed, tests failed, test suites, duration.
   - If coverage: print line, branch, function, and statement coverage per service.
   - Highlight any services below 80% coverage threshold.
   - List any failing test names with file paths for quick navigation.
