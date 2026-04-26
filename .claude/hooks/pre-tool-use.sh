#!/bin/bash
set -euo pipefail

echo "[hook] pre-tool-use: Validating tool parameters..."

TOOL_NAME="${TOOL_NAME:-}"
TOOL_PARAMS="${TOOL_PARAMS:-}"
TOOL_FILE="${TOOL_FILE:-}"

# --- Validate Tool Name ---
if [ -z "$TOOL_NAME" ]; then
  echo "[hook] pre-tool-use: WARNING - No tool name provided. Allowing execution."
  exit 0
fi

echo "[hook] pre-tool-use: Tool: $TOOL_NAME"

# --- Check for Dangerous Operations ---

# Dangerous file operations
DANGEROUS_PATHS=(
  "/etc/"
  "/usr/"
  "/var/"
  "/root/"
  "/sys/"
  "/proc/"
  ".env"
  ".env.local"
  ".env.production"
  "credentials.json"
  "serviceAccountKey.json"
  "id_rsa"
  "id_ed25519"
  ".pem"
  ".key"
)

if [ -n "$TOOL_FILE" ]; then
  for DANGEROUS in "${DANGEROUS_PATHS[@]}"; do
    if echo "$TOOL_FILE" | grep -qi "$DANGEROUS"; then
      echo "[hook] pre-tool-use: BLOCKED - Dangerous file path detected: $TOOL_FILE"
      echo "[hook] pre-tool-use: Path matches restricted pattern: $DANGEROUS"
      exit 1
    fi
  done
fi

# Dangerous bash commands
if [ "$TOOL_NAME" = "Bash" ] || [ "$TOOL_NAME" = "bash" ]; then
  COMMAND="${TOOL_PARAMS:-}"

  DANGEROUS_COMMANDS=(
    "rm -rf /"
    "rm -rf /*"
    "rm -rf ~"
    "mkfs"
    "dd if="
    ":(){:|:&};:"
    "chmod -R 777 /"
    "curl.*| sh"
    "curl.*| bash"
    "wget.*| sh"
    "wget.*| bash"
    "git push.*--force.*main"
    "git push.*--force.*master"
    "git reset --hard.*origin"
    "DROP DATABASE"
    "DROP TABLE"
    "TRUNCATE"
    "DELETE FROM.*WHERE 1"
    "kubectl delete namespace"
    "kubectl delete --all"
    "helm delete --purge"
  )

  for DANGEROUS in "${DANGEROUS_COMMANDS[@]}"; do
    if echo "$COMMAND" | grep -qi "$DANGEROUS"; then
      echo "[hook] pre-tool-use: BLOCKED - Dangerous command detected: $DANGEROUS"
      echo "[hook] pre-tool-use: Command: $COMMAND"
      echo "[hook] pre-tool-use: This operation requires explicit user approval."
      exit 1
    fi
  done
fi

# Validate Write operations don't target protected files
if [ "$TOOL_NAME" = "Write" ] || [ "$TOOL_NAME" = "write" ]; then
  PROTECTED_FILES=(
    "package-lock.json"
    "pnpm-lock.yaml"
    "yarn.lock"
    ".gitignore"
    "tsconfig.json"
    "prisma/schema.prisma"
  )

  for PROTECTED in "${PROTECTED_FILES[@]}"; do
    if echo "$TOOL_FILE" | grep -qi "$PROTECTED"; then
      echo "[hook] pre-tool-use: WARNING - Modifying protected file: $TOOL_FILE"
      echo "[hook] pre-tool-use: Ensure this change is intentional."
    fi
  done
fi

# Validate Edit operations have matching content
if [ "$TOOL_NAME" = "Edit" ] || [ "$TOOL_NAME" = "edit" ]; then
  if [ -n "$TOOL_FILE" ] && [ ! -f "$TOOL_FILE" ]; then
    echo "[hook] pre-tool-use: BLOCKED - Edit target file does not exist: $TOOL_FILE"
    exit 1
  fi
fi

echo "[hook] pre-tool-use: Tool validation passed for $TOOL_NAME."
