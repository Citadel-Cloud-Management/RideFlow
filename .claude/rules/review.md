# Code Review Rules

## PR Size

- Maximum 400 lines changed per PR (excluding generated files, lockfiles)
- Split larger changes into stacked PRs with clear dependency chain
- If a refactor exceeds 400 lines, separate it from feature work

## Self-Review Before Requesting

Before requesting review, verify:

- [ ] Code compiles with no TypeScript errors
- [ ] All tests pass locally
- [ ] No `console.log` or debug statements left
- [ ] No commented-out code
- [ ] PR description explains the change and includes test plan
- [ ] Screenshots/recordings included for UI changes
- [ ] Breaking changes documented

## PR Checklist

Reviewers check every PR against:

### Tests
- [ ] New code has tests (unit at minimum)
- [ ] Edge cases covered (empty inputs, errors, boundaries)
- [ ] No tests skipped or disabled without ticket reference

### Types
- [ ] No `any` types introduced
- [ ] New interfaces/types are well-named and documented
- [ ] Shared types updated in `shared-types` package if cross-service

### Security
- [ ] No hardcoded secrets or credentials
- [ ] User input validated at boundaries (Zod)
- [ ] Authorization checked on new endpoints
- [ ] No sensitive data in logs or error responses

### Performance
- [ ] Database queries use `select` (no SELECT *)
- [ ] No N+1 query patterns
- [ ] Pagination on list endpoints
- [ ] Cache invalidation handled for modified data

### Architecture
- [ ] Layer boundaries respected (controller/service/repository)
- [ ] No circular dependencies introduced
- [ ] New shared code goes in appropriate package
- [ ] Event schemas documented if new Kafka events added

## CODEOWNERS

Maintain `.github/CODEOWNERS` at the monorepo root:

```
# Backend services
/backend/services/ride-service/    @rideflow/ride-team
/backend/services/payment-service/ @rideflow/payment-team
/backend/services/auth-service/    @rideflow/platform-team

# Frontend apps
/apps/web-app/                     @rideflow/frontend-team

# Shared packages
/packages/                         @rideflow/platform-team

# Infrastructure
/terraform/                        @rideflow/devops-team
/helm/                             @rideflow/devops-team
/.github/                          @rideflow/devops-team

# Security-sensitive files
**/middleware/auth*                 @rideflow/security-team
**/config/                         @rideflow/platform-team
```

## Approval Requirements

- Minimum 1 approval required before merge
- CODEOWNERS approval required for owned paths
- Security-sensitive changes require security team review
- Infrastructure changes require DevOps team review
- CI must pass before merge is allowed

## Review Etiquette

- Review within 24 hours of request (business days)
- Use conventional comment prefixes:
  - `nit:` — style/preference, non-blocking
  - `suggestion:` — alternative approach, non-blocking
  - `question:` — need clarification before approving
  - `issue:` — must fix before merge (blocking)
- Approve with comments if only nits remain
- Request changes only for blocking issues
- PR author addresses all comments (fix or explain)

## CI Requirements

All must pass before merge:

1. `pnpm lint` — ESLint with no warnings
2. `pnpm typecheck` — TypeScript strict mode
3. `pnpm test` — All tests pass with 80%+ coverage
4. `pnpm audit` — No high/critical vulnerabilities
5. Docker build succeeds for affected services
