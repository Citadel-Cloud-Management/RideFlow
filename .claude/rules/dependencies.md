# Dependency Management

## Package Manager

- **pnpm** is the only package manager — never use npm or yarn
- `pnpm-lock.yaml` must be committed — never `.gitignore` it
- Use `pnpm install --frozen-lockfile` in CI — fail if lockfile is outdated
- Use `corepack enable` in Dockerfiles to ensure correct pnpm version

## Monorepo Structure (Turbo)

```
RideFlow/
├── package.json          # Root workspace config
├── pnpm-workspace.yaml   # Workspace definitions
├── turbo.json            # Turbo pipeline config
├── packages/             # Shared libraries
│   ├── shared-types/
│   ├── shared-utils/
│   └── shared-middleware/
├── apps/                 # Frontend apps
│   └── web-app/
└── backend/
    └── services/         # Microservices
```

- Shared packages use `workspace:*` protocol — never publish to npm
- Turbo caches build, lint, typecheck, test tasks
- Each package has its own `package.json` with explicit dependencies

## No Duplicate Dependencies

- A dependency must appear in only one place in the monorepo
- Shared dependencies go in root `package.json` or a shared package
- Run `pnpm dedupe` after adding new dependencies
- CI check: fail build if duplicate versions exist for the same package

## Version Pinning

- Pin major versions: `"express": "^4.18.0"` (caret for minor/patch updates)
- Pin exact versions for critical runtime deps: `"prisma": "5.14.0"`
- DevDependencies can use caret ranges
- Never use `*` or `latest` as version specifier

## Automated Updates

- Enable Renovate or Dependabot for automated dependency PRs
- Group minor/patch updates into weekly PRs
- Major version updates as individual PRs with changelog review
- Auto-merge patch updates for devDependencies if CI passes
- Security updates merged within 24 hours

## Security Auditing

```yaml
# GitHub Actions CI step
- name: Audit dependencies
  run: pnpm audit --audit-level=high
```

- `pnpm audit` runs on every CI build
- Fail build on `high` or `critical` vulnerabilities
- Review and resolve `moderate` vulnerabilities within sprint
- Document accepted risks for vulnerabilities without fixes (in `.pnpm-audit-ignore`)

## License Compliance

- Project license: MIT
- Forbidden licenses: GPL, AGPL, SSPL (copyleft in MIT project)
- Allowed: MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, 0BSD
- Run license audit quarterly: `pnpm licenses list`
- New dependencies require license check before adding

## Adding Dependencies

Before adding a new dependency:

1. Check if the functionality already exists in the monorepo
2. Check if an existing dependency already provides it
3. Evaluate: bundle size impact, maintenance activity, license, security history
4. Prefer well-maintained packages with >1000 weekly downloads
5. Avoid packages with no updates in 12+ months
6. Add to the most specific package.json (service > shared > root)

## Prohibited Patterns

- Never install globally — all tools in devDependencies
- Never use `--force` or `--legacy-peer-deps` without documenting why
- Never import from another service's `node_modules` — use shared packages
- Never bundle devDependencies in production Docker images
