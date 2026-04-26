#!/bin/bash
set -euo pipefail

echo "[hook] post-tool-use: Running post-tool-use tasks..."

TOOL_NAME="${TOOL_NAME:-}"
MODIFIED_FILES="${MODIFIED_FILES:-}"

# --- Auto-Format Modified Files with Prettier ---
echo "[hook] post-tool-use: Checking for files to format..."

if [ -n "$MODIFIED_FILES" ]; then
  FORMATTABLE=$(echo "$MODIFIED_FILES" | tr ',' '\n' | grep -E '\.(ts|tsx|js|jsx|json|css|scss|md|yaml|yml)$' || true)

  if [ -n "$FORMATTABLE" ]; then
    if command -v npx &>/dev/null; then
      echo "[hook] post-tool-use: Running prettier --write on modified files..."

      for FILE in $FORMATTABLE; do
        if [ -f "$FILE" ]; then
          npx prettier --write --ignore-unknown "$FILE" 2>/dev/null || {
            echo "[hook] post-tool-use: WARNING - Prettier failed on $FILE"
          }
        fi
      done

      echo "[hook] post-tool-use: Prettier formatting complete."
    else
      echo "[hook] post-tool-use: WARNING - npx not available. Skipping prettier."
    fi
  else
    echo "[hook] post-tool-use: No formattable files modified."
  fi
else
  echo "[hook] post-tool-use: No modified files reported. Skipping formatting."
fi

# --- Run ESLint --fix on Modified TypeScript Files ---
echo "[hook] post-tool-use: Checking for TypeScript files to lint..."

if [ -n "$MODIFIED_FILES" ]; then
  TS_FILES=$(echo "$MODIFIED_FILES" | tr ',' '\n' | grep -E '\.(ts|tsx)$' || true)

  if [ -n "$TS_FILES" ]; then
    if command -v npx &>/dev/null; then
      echo "[hook] post-tool-use: Running eslint --fix on modified TypeScript files..."

      for FILE in $TS_FILES; do
        if [ -f "$FILE" ]; then
          npx eslint --fix --no-error-on-unmatched-pattern "$FILE" 2>/dev/null || {
            echo "[hook] post-tool-use: WARNING - ESLint could not auto-fix $FILE"
          }
        fi
      done

      echo "[hook] post-tool-use: ESLint auto-fix complete."
    else
      echo "[hook] post-tool-use: WARNING - npx not available. Skipping eslint."
    fi
  else
    echo "[hook] post-tool-use: No TypeScript files modified. Skipping ESLint."
  fi
fi

# --- Log Tool Usage ---
LOG_FILE=".claude/memory/run.log"
if [ -n "$TOOL_NAME" ]; then
  mkdir -p "$(dirname "$LOG_FILE")"
  TIMESTAMP=$(date -u +"%Y-%m-%dT%H:%M:%SZ")

  cat >> "$LOG_FILE" <<EOF
---
event: tool_use
timestamp: $TIMESTAMP
tool: $TOOL_NAME
files_modified: $MODIFIED_FILES
EOF

  echo "[hook] post-tool-use: Tool usage logged."
fi

echo "[hook] post-tool-use: Post-tool-use tasks complete."
