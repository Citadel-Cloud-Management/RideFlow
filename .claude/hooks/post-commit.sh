#!/bin/bash
set -euo pipefail

echo "[hook] post-commit: Starting post-commit tasks..."

COMMIT_MSG=$(git log -1 --pretty=%B 2>/dev/null || echo "")
COMMIT_HASH=$(git rev-parse --short HEAD 2>/dev/null || echo "unknown")
COMMIT_DATE=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
CHANGELOG_FILE="CHANGELOG.md"

# --- Update Coverage Report ---
echo "[hook] post-commit: Updating coverage report..."

if command -v npx &>/dev/null; then
  npx vitest run --coverage --reporter=json --outputFile=coverage/coverage-summary.json 2>/dev/null || {
    echo "[hook] post-commit: WARNING - Could not generate coverage report. Continuing."
  }

  if [ -f "coverage/coverage-summary.json" ]; then
    COVERAGE_LINES=$(node -e "
      try {
        const c = require('./coverage/coverage-summary.json');
        const t = c.total;
        console.log(JSON.stringify({
          lines: t.lines?.pct || 0,
          branches: t.branches?.pct || 0,
          functions: t.functions?.pct || 0,
          statements: t.statements?.pct || 0
        }));
      } catch(e) { console.log('{}'); }
    " 2>/dev/null || echo "{}")

    echo "[hook] post-commit: Coverage summary: $COVERAGE_LINES"

    # Store coverage in .claude/memory for tracking
    mkdir -p .claude/memory
    cat >> .claude/memory/run.log <<EOF
---
event: coverage_update
timestamp: $COMMIT_DATE
commit: $COMMIT_HASH
coverage: $COVERAGE_LINES
EOF

    echo "[hook] post-commit: Coverage data recorded in .claude/memory/run.log"
  else
    echo "[hook] post-commit: No coverage summary file generated."
  fi
else
  echo "[hook] post-commit: WARNING - npx not available. Skipping coverage update."
fi

# --- Append to Changelog if Conventional Commit ---
echo "[hook] post-commit: Checking for conventional commit format..."

CONVENTIONAL_PATTERN="^(feat|fix|refactor|docs|test|chore|perf|ci|build|style|revert)(\(.+\))?!?:"

if echo "$COMMIT_MSG" | head -1 | grep -qE "$CONVENTIONAL_PATTERN"; then
  echo "[hook] post-commit: Conventional commit detected. Updating changelog..."

  COMMIT_TYPE=$(echo "$COMMIT_MSG" | head -1 | sed -E "s/^(feat|fix|refactor|docs|test|chore|perf|ci|build|style|revert).*/\1/")
  COMMIT_SCOPE=$(echo "$COMMIT_MSG" | head -1 | sed -E "s/^[a-z]+\(([^)]+)\).*/\1/" | grep -v "^$(echo "$COMMIT_MSG" | head -1)$" || echo "")
  COMMIT_DESC=$(echo "$COMMIT_MSG" | head -1 | sed -E "s/^[a-z]+(\([^)]+\))?!?:\s*//" )
  IS_BREAKING=$(echo "$COMMIT_MSG" | head -1 | grep -q '!:' && echo "true" || echo "false")

  # Map commit type to changelog section
  case "$COMMIT_TYPE" in
    feat)     SECTION="Added" ;;
    fix)      SECTION="Fixed" ;;
    refactor) SECTION="Changed" ;;
    perf)     SECTION="Performance" ;;
    docs)     SECTION="Documentation" ;;
    revert)   SECTION="Reverted" ;;
    *)        SECTION="Other" ;;
  esac

  SCOPE_TEXT=""
  if [ -n "$COMMIT_SCOPE" ]; then
    SCOPE_TEXT="**${COMMIT_SCOPE}**: "
  fi

  BREAKING_TEXT=""
  if [ "$IS_BREAKING" = "true" ]; then
    BREAKING_TEXT=" **BREAKING CHANGE**"
  fi

  ENTRY="- ${SCOPE_TEXT}${COMMIT_DESC} (\`${COMMIT_HASH}\`)${BREAKING_TEXT}"

  if [ -f "$CHANGELOG_FILE" ]; then
    # Insert after the first ## heading (Unreleased section)
    if grep -q "## \[Unreleased\]" "$CHANGELOG_FILE"; then
      # Find the section or create it
      if grep -q "### ${SECTION}" "$CHANGELOG_FILE"; then
        # Append under existing section
        sed -i "/### ${SECTION}/a\\${ENTRY}" "$CHANGELOG_FILE"
      else
        # Add new section under Unreleased
        sed -i "/## \[Unreleased\]/a\\\n### ${SECTION}\n${ENTRY}" "$CHANGELOG_FILE"
      fi
    else
      # No Unreleased section, add one at the top after title
      sed -i "1a\\\n## [Unreleased]\n\n### ${SECTION}\n${ENTRY}" "$CHANGELOG_FILE"
    fi
  else
    # Create new changelog
    cat > "$CHANGELOG_FILE" <<EOF
# Changelog

All notable changes to the RideFlow platform will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### ${SECTION}
${ENTRY}
EOF
  fi

  echo "[hook] post-commit: Changelog updated with $COMMIT_TYPE entry under $SECTION."
else
  echo "[hook] post-commit: Not a conventional commit. Skipping changelog update."
fi

echo "[hook] post-commit: Post-commit tasks complete."
