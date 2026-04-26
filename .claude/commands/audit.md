---
name: audit
description: Run security and quality audit across the monorepo — npm audit, lint, type-check, secret scan, license check, Dockerfile lint, Terraform validate.
---

# Security and Quality Audit

## Steps

1. **npm audit**: Run `npm audit --all-workspaces` (or `pnpm audit` if using pnpm) to check for known vulnerabilities. Report critical and high severity findings.

2. **ESLint**: Run `npx turbo run lint` across all services. Collect and summarize errors and warnings by service.

3. **TypeScript type-check**: Run `npx turbo run type-check` (or `npx tsc --noEmit` per service). Report any type errors with file paths and line numbers.

4. **Secret scan (trufflehog)**: Run `trufflehog filesystem --directory=. --only-verified` to detect committed secrets. If trufflehog is not installed, fall back to `git log -p | grep -iE '(api_key|secret|password|token|aws_access)'` as a basic scan. Flag any findings as CRITICAL.

5. **Dependency license check**: Run `npx license-checker --summary` (or `npx license-checker --failOn 'GPL-3.0'`) to identify copyleft or problematic licenses. Report any flagged licenses.

6. **Dockerfile lint (hadolint)**: For each `Dockerfile` in the repo, run `hadolint <Dockerfile>`. Report warnings and errors. If hadolint is not installed, perform a manual check for common issues (running as root, using `latest` tag, missing `HEALTHCHECK`).

7. **Terraform validate**: If `infrastructure/terraform/` or `infra/` contains `.tf` files, run `terraform init -backend=false && terraform validate` in each Terraform directory. Report any configuration errors.

8. **Generate audit report**: Print a structured summary with sections for each check:
   - Vulnerabilities (critical/high/medium/low counts)
   - Lint errors and warnings
   - Type errors
   - Secrets detected (CRITICAL if any)
   - License issues
   - Dockerfile issues
   - Terraform validation results
   - Overall pass/fail status with recommended actions
