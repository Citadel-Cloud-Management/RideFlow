---
name: release
description: Create a release — bump version, generate changelog, tag, push, and trigger CI/CD.
---

# Create Release

## Arguments
- `--type` (required): `patch`, `minor`, or `major`

## Steps

1. **Pre-release checks**:
   - Ensure working directory is clean: `git status --porcelain` should be empty.
   - Ensure on `main` branch: `git branch --show-current`.
   - Ensure up to date with remote: `git pull origin main`.
   - Run `npx turbo run build` to verify all services build.
   - Run `npx turbo run test` to verify all tests pass.

2. **Determine new version**:
   - Read current version from root `package.json` or the latest git tag.
   - Bump according to `--type` (semver): `major.minor.patch`.
   - Display: `Current: vX.Y.Z -> New: vA.B.C`.

3. **Generate changelog**:
   - Collect commits since last tag: `git log <last-tag>..HEAD --oneline`.
   - Group by conventional commit type (feat, fix, refactor, docs, etc.).
   - Write or update `CHANGELOG.md` with the new version section.

4. **Bump version**:
   - Update version in root `package.json`.
   - If individual services have version fields, update those too.
   - Run `npm install` (or `pnpm install`) to update lock file if needed.

5. **Commit and tag**:
   - `git add -A && git commit -m "chore: release v<new-version>"`.
   - `git tag -a v<new-version> -m "Release v<new-version>"`.

6. **Push**:
   - `git push origin main`.
   - `git push origin v<new-version>`.

7. **Create GitHub release** (if `gh` CLI is available):
   - `gh release create v<new-version> --title "v<new-version>" --notes-file CHANGELOG.md`.

8. **Summary**: Print new version, changelog highlights, and CI/CD pipeline URL if available.
