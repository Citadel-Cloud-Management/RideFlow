#!/bin/bash
set -euo pipefail

echo "[hook] pre-push: Starting pre-push checks..."

# --- Unit Tests with Vitest ---
echo "[hook] pre-push: Running unit tests with vitest..."

if command -v npx &>/dev/null; then
  npx vitest run --reporter=verbose 2>&1 || {
    echo "[hook] pre-push: BLOCKED - Unit tests failed. Fix failing tests before pushing."
    exit 1
  }
  echo "[hook] pre-push: Unit tests passed."
else
  echo "[hook] pre-push: WARNING - npx not available. Skipping vitest."
fi

# --- TypeScript Type Checking ---
echo "[hook] pre-push: Running TypeScript type-check..."

if command -v npx &>/dev/null; then
  npx tsc --noEmit 2>&1 || {
    echo "[hook] pre-push: BLOCKED - TypeScript type-check failed. Fix type errors before pushing."
    exit 1
  }
  echo "[hook] pre-push: TypeScript type-check passed."
else
  echo "[hook] pre-push: WARNING - npx not available. Skipping tsc."
fi

# --- Security Scan with Semgrep ---
echo "[hook] pre-push: Running security scan with semgrep..."

if command -v semgrep &>/dev/null; then
  semgrep scan --config=auto --severity ERROR --error 2>&1 || {
    echo "[hook] pre-push: BLOCKED - Semgrep found ERROR-level security issues. Fix before pushing."
    exit 1
  }
  echo "[hook] pre-push: Semgrep security scan passed."
else
  echo "[hook] pre-push: WARNING - semgrep not installed. Skipping security scan."
  echo "[hook] pre-push: Install with: pip install semgrep"
fi

echo "[hook] pre-push: All pre-push checks passed."
