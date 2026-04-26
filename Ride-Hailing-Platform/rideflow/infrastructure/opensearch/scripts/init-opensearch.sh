#!/usr/bin/env bash
#
# init-opensearch.sh — Apply index templates, create initial indices, and set up ILM policies
#
# Usage:
#   OPENSEARCH_URL=https://your-opensearch-domain:443 ./init-opensearch.sh
#   ./init-opensearch.sh  # defaults to http://localhost:9200
#
# Prerequisites:
#   - curl
#   - OpenSearch cluster accessible at OPENSEARCH_URL
#   - If using AWS OpenSearch, set AWS_PROFILE or pass auth via OPENSEARCH_AUTH

set -euo pipefail

OPENSEARCH_URL="${OPENSEARCH_URL:-http://localhost:9200}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TEMPLATE_DIR="${SCRIPT_DIR}/../index-templates"

# Optional basic auth: user:password
CURL_AUTH=""
if [ -n "${OPENSEARCH_AUTH:-}" ]; then
  CURL_AUTH="-u ${OPENSEARCH_AUTH}"
fi

CURL_OPTS="-s -w \n%{http_code} -H Content-Type:application/json ${CURL_AUTH}"

log() {
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*"
}

check_response() {
  local body="$1"
  local http_code="$2"
  local context="$3"

  if [ "$http_code" -ge 200 ] && [ "$http_code" -lt 300 ]; then
    log "  OK ($http_code)"
  else
    log "  FAILED ($http_code): $body"
    log "  Context: $context"
    return 1
  fi
}

# -------------------------------------------------------------------
# 1. Health check
# -------------------------------------------------------------------
log "Checking OpenSearch cluster at ${OPENSEARCH_URL}..."
RESPONSE=$(curl ${CURL_OPTS} "${OPENSEARCH_URL}/_cluster/health")
HTTP_CODE=$(echo "$RESPONSE" | tail -1)
BODY=$(echo "$RESPONSE" | sed '$d')
log "Cluster health: $(echo "$BODY" | grep -o '"status":"[^"]*"' || echo "$BODY")"

# -------------------------------------------------------------------
# 2. Create ISM (Index State Management) policies
# -------------------------------------------------------------------
log ""
log "=== Setting up ISM policies ==="

# Hot-warm-cold lifecycle for rides and analytics
log "Creating ISM policy: rideflow-lifecycle..."
RESPONSE=$(curl ${CURL_OPTS} -X PUT "${OPENSEARCH_URL}/_plugins/_ism/policies/rideflow-lifecycle" -d '{
  "policy": {
    "description": "RideFlow index lifecycle: hot -> warm (7d) -> cold (30d) -> delete (90d)",
    "default_state": "hot",
    "states": [
      {
        "name": "hot",
        "actions": [
          {
            "rollover": {
              "min_index_age": "1d",
              "min_primary_shard_size": "25gb"
            }
          }
        ],
        "transitions": [
          {
            "state_name": "warm",
            "conditions": {
              "min_index_age": "7d"
            }
          }
        ]
      },
      {
        "name": "warm",
        "actions": [
          {
            "replica_count": {
              "number_of_replicas": 0
            }
          },
          {
            "force_merge": {
              "max_num_segments": 1
            }
          }
        ],
        "transitions": [
          {
            "state_name": "cold",
            "conditions": {
              "min_index_age": "30d"
            }
          }
        ]
      },
      {
        "name": "cold",
        "actions": [
          {
            "read_only": {}
          }
        ],
        "transitions": [
          {
            "state_name": "delete",
            "conditions": {
              "min_index_age": "90d"
            }
          }
        ]
      },
      {
        "name": "delete",
        "actions": [
          {
            "delete": {}
          }
        ],
        "transitions": []
      }
    ],
    "ism_template": [
      {
        "index_patterns": ["rides-*", "analytics-*"],
        "priority": 100
      }
    ]
  }
}')
HTTP_CODE=$(echo "$RESPONSE" | tail -1)
BODY=$(echo "$RESPONSE" | sed '$d')
check_response "$BODY" "$HTTP_CODE" "rideflow-lifecycle policy"

# Longer retention for AI memory
log "Creating ISM policy: ai-memory-lifecycle..."
RESPONSE=$(curl ${CURL_OPTS} -X PUT "${OPENSEARCH_URL}/_plugins/_ism/policies/ai-memory-lifecycle" -d '{
  "policy": {
    "description": "AI memory lifecycle: hot -> warm (30d) -> cold (180d) -> delete (365d)",
    "default_state": "hot",
    "states": [
      {
        "name": "hot",
        "actions": [],
        "transitions": [
          {
            "state_name": "warm",
            "conditions": {
              "min_index_age": "30d"
            }
          }
        ]
      },
      {
        "name": "warm",
        "actions": [
          {
            "replica_count": {
              "number_of_replicas": 0
            }
          }
        ],
        "transitions": [
          {
            "state_name": "cold",
            "conditions": {
              "min_index_age": "180d"
            }
          }
        ]
      },
      {
        "name": "cold",
        "actions": [
          {
            "read_only": {}
          }
        ],
        "transitions": [
          {
            "state_name": "delete",
            "conditions": {
              "min_index_age": "365d"
            }
          }
        ]
      },
      {
        "name": "delete",
        "actions": [
          {
            "delete": {}
          }
        ],
        "transitions": []
      }
    ],
    "ism_template": [
      {
        "index_patterns": ["ai-memory-*"],
        "priority": 100
      }
    ]
  }
}')
HTTP_CODE=$(echo "$RESPONSE" | tail -1)
BODY=$(echo "$RESPONSE" | sed '$d')
check_response "$BODY" "$HTTP_CODE" "ai-memory-lifecycle policy"

# Driver indices: shorter lifecycle (mostly current state)
log "Creating ISM policy: drivers-lifecycle..."
RESPONSE=$(curl ${CURL_OPTS} -X PUT "${OPENSEARCH_URL}/_plugins/_ism/policies/drivers-lifecycle" -d '{
  "policy": {
    "description": "Driver index lifecycle: hot -> warm (14d) -> delete (60d)",
    "default_state": "hot",
    "states": [
      {
        "name": "hot",
        "actions": [],
        "transitions": [
          {
            "state_name": "warm",
            "conditions": {
              "min_index_age": "14d"
            }
          }
        ]
      },
      {
        "name": "warm",
        "actions": [
          {
            "replica_count": {
              "number_of_replicas": 0
            }
          },
          {
            "force_merge": {
              "max_num_segments": 1
            }
          }
        ],
        "transitions": [
          {
            "state_name": "delete",
            "conditions": {
              "min_index_age": "60d"
            }
          }
        ]
      },
      {
        "name": "delete",
        "actions": [
          {
            "delete": {}
          }
        ],
        "transitions": []
      }
    ],
    "ism_template": [
      {
        "index_patterns": ["drivers-*"],
        "priority": 100
      }
    ]
  }
}')
HTTP_CODE=$(echo "$RESPONSE" | tail -1)
BODY=$(echo "$RESPONSE" | sed '$d')
check_response "$BODY" "$HTTP_CODE" "drivers-lifecycle policy"

# -------------------------------------------------------------------
# 3. Apply index templates
# -------------------------------------------------------------------
log ""
log "=== Applying index templates ==="

for TEMPLATE_FILE in "${TEMPLATE_DIR}"/*.json; do
  TEMPLATE_NAME=$(basename "$TEMPLATE_FILE" .json)
  log "Applying template: ${TEMPLATE_NAME}..."

  RESPONSE=$(curl ${CURL_OPTS} -X PUT "${OPENSEARCH_URL}/_index_template/rideflow-${TEMPLATE_NAME}" -d @"${TEMPLATE_FILE}")
  HTTP_CODE=$(echo "$RESPONSE" | tail -1)
  BODY=$(echo "$RESPONSE" | sed '$d')
  check_response "$BODY" "$HTTP_CODE" "template ${TEMPLATE_NAME}"
done

# -------------------------------------------------------------------
# 4. Create initial indices
# -------------------------------------------------------------------
log ""
log "=== Creating initial indices ==="

INDICES=("rides-2026.04" "drivers-current" "analytics-2026.04" "ai-memory-default")

for INDEX in "${INDICES[@]}"; do
  log "Creating index: ${INDEX}..."
  RESPONSE=$(curl ${CURL_OPTS} -X PUT "${OPENSEARCH_URL}/${INDEX}")
  HTTP_CODE=$(echo "$RESPONSE" | tail -1)
  BODY=$(echo "$RESPONSE" | sed '$d')

  if [ "$HTTP_CODE" -eq 400 ]; then
    # Index already exists — not an error
    if echo "$BODY" | grep -q "resource_already_exists_exception"; then
      log "  Already exists (skipping)"
    else
      check_response "$BODY" "$HTTP_CODE" "index ${INDEX}"
    fi
  else
    check_response "$BODY" "$HTTP_CODE" "index ${INDEX}"
  fi
done

# -------------------------------------------------------------------
# 5. Create aliases for convenience
# -------------------------------------------------------------------
log ""
log "=== Creating aliases ==="

RESPONSE=$(curl ${CURL_OPTS} -X POST "${OPENSEARCH_URL}/_aliases" -d '{
  "actions": [
    { "add": { "index": "rides-2026.04",     "alias": "rides-latest" } },
    { "add": { "index": "drivers-current",    "alias": "drivers-active" } },
    { "add": { "index": "analytics-2026.04",  "alias": "analytics-latest" } },
    { "add": { "index": "ai-memory-default",  "alias": "ai-memory-active" } }
  ]
}')
HTTP_CODE=$(echo "$RESPONSE" | tail -1)
BODY=$(echo "$RESPONSE" | sed '$d')
check_response "$BODY" "$HTTP_CODE" "aliases"

# -------------------------------------------------------------------
# 6. Summary
# -------------------------------------------------------------------
log ""
log "=== Initialization complete ==="
log ""
log "Templates applied:"
log "  - rideflow-rides       (rides-*)"
log "  - rideflow-drivers     (drivers-*)"
log "  - rideflow-analytics   (analytics-*)"
log "  - rideflow-ai-memory   (ai-memory-*)"
log ""
log "ISM policies:"
log "  - rideflow-lifecycle       (rides-*, analytics-*) hot->warm(7d)->cold(30d)->delete(90d)"
log "  - ai-memory-lifecycle      (ai-memory-*)          hot->warm(30d)->cold(180d)->delete(365d)"
log "  - drivers-lifecycle        (drivers-*)             hot->warm(14d)->delete(60d)"
log ""
log "Initial indices: ${INDICES[*]}"
log "Aliases: rides-latest, drivers-active, analytics-latest, ai-memory-active"
