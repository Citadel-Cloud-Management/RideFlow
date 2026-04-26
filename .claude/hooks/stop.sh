#!/bin/bash
set -euo pipefail

echo "[hook] stop: Running final verification checks..."

ISSUES_FOUND=0

# --- Check for Uncommitted Changes ---
echo "[hook] stop: Checking for uncommitted changes..."

UNSTAGED=$(git diff --name-only 2>/dev/null || true)
STAGED=$(git diff --cached --name-only 2>/dev/null || true)
UNTRACKED=$(git ls-files --others --exclude-standard 2>/dev/null || true)

if [ -n "$UNSTAGED" ]; then
  echo "[hook] stop: WARNING - Unstaged changes detected:"
  echo "$UNSTAGED" | while read -r FILE; do echo "  - $FILE"; done
  ISSUES_FOUND=$((ISSUES_FOUND + 1))
fi

if [ -n "$STAGED" ]; then
  echo "[hook] stop: WARNING - Staged but uncommitted changes detected:"
  echo "$STAGED" | while read -r FILE; do echo "  - $FILE"; done
  ISSUES_FOUND=$((ISSUES_FOUND + 1))
fi

if [ -n "$UNTRACKED" ]; then
  UNTRACKED_COUNT=$(echo "$UNTRACKED" | wc -l | tr -d ' ')
  echo "[hook] stop: WARNING - $UNTRACKED_COUNT untracked file(s) detected:"
  echo "$UNTRACKED" | head -20 | while read -r FILE; do echo "  - $FILE"; done
  if [ "$UNTRACKED_COUNT" -gt 20 ]; then
    echo "  ... and $((UNTRACKED_COUNT - 20)) more"
  fi
  ISSUES_FOUND=$((ISSUES_FOUND + 1))
fi

if [ -z "$UNSTAGED" ] && [ -z "$STAGED" ] && [ -z "$UNTRACKED" ]; then
  echo "[hook] stop: Working tree is clean."
fi

# --- Check for Pending Migrations ---
echo "[hook] stop: Checking for pending Prisma migrations..."

if command -v npx &>/dev/null; then
  PRISMA_SCHEMA=$(find . -name "schema.prisma" -not -path "*/node_modules/*" -type f 2>/dev/null | head -1 || true)

  if [ -n "$PRISMA_SCHEMA" ]; then
    SCHEMA_DIR=$(dirname "$PRISMA_SCHEMA")
    MIGRATIONS_DIR="${SCHEMA_DIR}/migrations"

    if [ -d "$MIGRATIONS_DIR" ]; then
      # Check for migration files without corresponding SQL
      PENDING=$(find "$MIGRATIONS_DIR" -name "migration_lock.toml" -newer "$PRISMA_SCHEMA" 2>/dev/null || true)

      npx prisma migrate status 2>/dev/null | grep -i "pending\|not yet applied" && {
        echo "[hook] stop: WARNING - Pending database migrations detected."
        echo "[hook] stop: Run 'npx prisma migrate deploy' to apply pending migrations."
        ISSUES_FOUND=$((ISSUES_FOUND + 1))
      } || echo "[hook] stop: No pending migrations."
    else
      echo "[hook] stop: No migrations directory found. Skipping migration check."
    fi
  else
    echo "[hook] stop: No Prisma schema found. Skipping migration check."
  fi
else
  echo "[hook] stop: WARNING - npx not available. Skipping migration check."
fi

# --- Check for Open TODOs in Recently Modified Files ---
echo "[hook] stop: Scanning for open TODOs in recently modified files..."

RECENT_FILES=$(git diff --name-only HEAD~5 HEAD 2>/dev/null || git diff --name-only HEAD 2>/dev/null || true)

TODO_COUNT=0
if [ -n "$RECENT_FILES" ]; then
  for FILE in $RECENT_FILES; do
    if [ -f "$FILE" ]; then
      TODOS=$(grep -n "TODO\|FIXME\|HACK\|XXX\|WORKAROUND" "$FILE" 2>/dev/null || true)
      if [ -n "$TODOS" ]; then
        echo "[hook] stop: TODOs found in $FILE:"
        echo "$TODOS" | while read -r LINE; do echo "  $LINE"; done
        TODO_COUNT=$((TODO_COUNT + $(echo "$TODOS" | wc -l | tr -d ' ')))
      fi
    fi
  done
fi

if [ "$TODO_COUNT" -gt 0 ]; then
  echo "[hook] stop: WARNING - $TODO_COUNT TODO/FIXME item(s) found in recently modified files."
  ISSUES_FOUND=$((ISSUES_FOUND + 1))
else
  echo "[hook] stop: No open TODOs in recently modified files."
fi

# --- Check for Debug/Console Statements ---
echo "[hook] stop: Checking for debug statements in recent changes..."

if [ -n "$RECENT_FILES" ]; then
  DEBUG_FOUND=0
  for FILE in $RECENT_FILES; do
    if [ -f "$FILE" ] && echo "$FILE" | grep -qE '\.(ts|tsx|js|jsx)$'; then
      DEBUG_LINES=$(grep -n "console\.log\|console\.debug\|debugger" "$FILE" 2>/dev/null || true)
      if [ -n "$DEBUG_LINES" ]; then
        echo "[hook] stop: Debug statements in $FILE:"
        echo "$DEBUG_LINES" | while read -r LINE; do echo "  $LINE"; done
        DEBUG_FOUND=$((DEBUG_FOUND + $(echo "$DEBUG_LINES" | wc -l | tr -d ' ')))
      fi
    fi
  done

  if [ "$DEBUG_FOUND" -gt 0 ]; then
    echo "[hook] stop: WARNING - $DEBUG_FOUND debug statement(s) found. Consider removing before production."
    ISSUES_FOUND=$((ISSUES_FOUND + 1))
  else
    echo "[hook] stop: No debug statements found."
  fi
fi

# --- Summary ---
echo ""
echo "[hook] stop: =================================="
if [ "$ISSUES_FOUND" -gt 0 ]; then
  echo "[hook] stop: SUMMARY: $ISSUES_FOUND issue(s) found during final verification."
  echo "[hook] stop: Review warnings above before ending your session."
else
  echo "[hook] stop: SUMMARY: All final verification checks passed. Clean state."
fi
echo "[hook] stop: =================================="
