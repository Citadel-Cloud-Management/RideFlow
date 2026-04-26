# Git Workflow

## Conventional Commits

Every commit message follows this format:

```
<type>(<scope>): <description>

<optional body>

<optional footer>
```

### Types

| Type | When |
|------|------|
| `feat` | New feature or capability |
| `fix` | Bug fix |
| `refactor` | Code restructuring without behavior change |
| `docs` | Documentation only |
| `test` | Adding or updating tests |
| `chore` | Build, tooling, dependency updates |
| `perf` | Performance improvement |
| `ci` | CI/CD pipeline changes |

### Scope

Use the service or package name: `feat(ride-service)`, `fix(payment-service)`, `chore(shared-types)`

### Examples

```
feat(ride-service): add surge pricing calculation

Implements dynamic fare multiplier based on demand in the pickup zone.
Surge factor is computed from active ride requests vs available drivers.

Closes #142
```

```
fix(auth-service): prevent token reuse after refresh

Refresh tokens are now invalidated immediately after use.
Previously, a race condition allowed parallel reuse.
```

## Branch Naming

- `feature/<ticket>-<short-description>` — new features
- `fix/<ticket>-<short-description>` — bug fixes
- `release/<version>` — release preparation
- `hotfix/<ticket>-<short-description>` — production emergency fixes

Examples: `feature/RF-142-surge-pricing`, `fix/RF-200-token-reuse`, `release/1.3.0`

## Pull Request Workflow

1. Create feature branch from `main`
2. Commit early and often with conventional commits
3. Push branch and open PR when ready for review
4. PR title follows conventional commit format
5. PR description includes: summary, test plan, screenshots (if UI)
6. Address all review comments before merging
7. Squash merge feature branches into `main`
8. Delete branch after merge

## Branch Protection (main)

- No direct pushes to `main`
- No force pushes to `main` — ever
- Require at least 1 approval
- Require CI to pass (lint, typecheck, tests)
- Require branch to be up-to-date before merge
- Require signed commits in production

## Merge Strategy

- **Features**: Squash merge — one clean commit per feature
- **Hotfixes**: Merge commit — preserve the fix history
- **Release branches**: Merge commit into main, tag with version

## Commit Hygiene

- Each commit should compile and pass tests independently
- No WIP commits in PR — squash or amend before review
- No merge commits in feature branches — rebase on main
- Keep commits focused — one logical change per commit
- Max 400 lines changed per PR (split larger changes)
