#!/bin/bash
set -euo pipefail

echo "[hook] pre-commit: Starting pre-commit checks..."

# Get staged files
STAGED_FILES=$(git diff --cached --name-only --diff-filter=ACM)

if [ -z "$STAGED_FILES" ]; then
  echo "[hook] pre-commit: No staged files found. Skipping checks."
  exit 0
fi

# --- Secret Scanning with TruffleHog ---
echo "[hook] pre-commit: Running secret scan with trufflehog..."

if command -v trufflehog &>/dev/null; then
  SECRETS_FOUND=0

  for FILE in $STAGED_FILES; do
    if [ -f "$FILE" ]; then
      RESULT=$(trufflehog filesystem --no-update --json "$FILE" 2>/dev/null || true)
      if [ -n "$RESULT" ]; then
        echo "[hook] pre-commit: SECRET DETECTED in $FILE"
        echo "$RESULT"
        SECRETS_FOUND=1
      fi
    fi
  done

  if [ "$SECRETS_FOUND" -eq 1 ]; then
    echo "[hook] pre-commit: BLOCKED - Secrets found in staged files. Remove secrets before committing."
    exit 1
  fi

  echo "[hook] pre-commit: No secrets detected."
else
  echo "[hook] pre-commit: WARNING - trufflehog not installed. Falling back to pattern-based scan..."

  SECRET_PATTERNS=(
    'AKIA[0-9A-Z]{16}'
    '(?i)(api[_-]?key|secret[_-]?key|password|token)\s*[:=]\s*["\x27][^\s"'\'']{8,}'
    '-----BEGIN (RSA |EC |DSA )?PRIVATE KEY-----'
    'ghp_[0-9a-zA-Z]{36}'
    'sk-[0-9a-zA-Z]{48}'
    'eyJ[0-9a-zA-Z_-]*\.eyJ[0-9a-zA-Z_-]*'
  )

  for FILE in $STAGED_FILES; do
    if [ -f "$FILE" ]; then
      for PATTERN in "${SECRET_PATTERNS[@]}"; do
        if grep -qP "$PATTERN" "$FILE" 2>/dev/null; then
          echo "[hook] pre-commit: POTENTIAL SECRET in $FILE matching pattern: $PATTERN"
          echo "[hook] pre-commit: BLOCKED - Potential secrets found. Review and remove before committing."
          exit 1
        fi
      done
    fi
  done

  echo "[hook] pre-commit: Pattern-based scan passed."
fi

# --- TypeScript Linting with ESLint (staged files only) ---
echo "[hook] pre-commit: Running ESLint on staged TypeScript files..."

TS_FILES=$(echo "$STAGED_FILES" | grep -E '\.(ts|tsx)$' || true)

if [ -n "$TS_FILES" ]; then
  if command -v npx &>/dev/null; then
    echo "$TS_FILES" | xargs npx eslint --no-error-on-unmatched-pattern 2>/dev/null || {
      echo "[hook] pre-commit: ESLint found errors in staged files."
      exit 1
    }
    echo "[hook] pre-commit: ESLint passed."
  else
    echo "[hook] pre-commit: WARNING - npx not available. Skipping ESLint."
  fi
else
  echo "[hook] pre-commit: No TypeScript files staged. Skipping ESLint."
fi

# --- Formatting Check with Prettier (staged files only) ---
echo "[hook] pre-commit: Running Prettier formatting check on staged files..."

FORMATTABLE_FILES=$(echo "$STAGED_FILES" | grep -E '\.(ts|tsx|js|jsx|json|css|scss|md|yaml|yml)$' || true)

if [ -n "$FORMATTABLE_FILES" ]; then
  if command -v npx &>/dev/null; then
    echo "$FORMATTABLE_FILES" | xargs npx prettier --check --ignore-unknown 2>/dev/null || {
      echo "[hook] pre-commit: Prettier found unformatted files. Run 'npx prettier --write' to fix."
      exit 1
    }
    echo "[hook] pre-commit: Prettier check passed."
  else
    echo "[hook] pre-commit: WARNING - npx not available. Skipping Prettier."
  fi
else
  echo "[hook] pre-commit: No formattable files staged. Skipping Prettier."
fi

echo "[hook] pre-commit: All pre-commit checks passed."
