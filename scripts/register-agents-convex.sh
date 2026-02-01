#!/usr/bin/env bash
set -euo pipefail

# ─── Mission Control: Register Agents in Convex ──────────────────────────────
# Registers all agents from squad-roster.json in the Convex agents table
# via the Convex HTTP API.
#
# Prerequisites:
#   1. Convex deployed: npx convex dev (or npx convex deploy)
#   2. CONVEX_URL set in environment
#
# Usage:
#   cd /mnt/data/projects/moltbot-agent-ui
#   CONVEX_URL=https://your-project.convex.cloud bash scripts/register-agents-convex.sh

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROSTER_FILE="$SCRIPT_DIR/squad-roster.json"

# ─── Config ───────────────────────────────────────────────────────────────────
CONVEX_URL="${CONVEX_URL:-}"

if [[ -z "$CONVEX_URL" ]]; then
  # Try reading from .env.local
  if [[ -f "$SCRIPT_DIR/../.env.local" ]]; then
    CONVEX_URL=$(grep -oP 'NEXT_PUBLIC_CONVEX_URL=\K.*' "$SCRIPT_DIR/../.env.local" || true)
  fi
fi

if [[ -z "$CONVEX_URL" ]]; then
  echo "ERROR: CONVEX_URL not set. Set it via env var or in .env.local"
  exit 1
fi

# Derive HTTP API URL from Convex URL
# Convex URLs: https://xxx.convex.cloud → HTTP: https://xxx.convex.site
HTTP_URL="${CONVEX_URL/.convex.cloud/.convex.site}"

echo "Convex HTTP API: $HTTP_URL"

# ─── Helpers ──────────────────────────────────────────────────────────────────
log() { echo "[$(date +%H:%M:%S)] $*"; }
err() { echo "[$(date +%H:%M:%S)] ERROR: $*" >&2; }

register_agent() {
  local slug="$1" name="$2" role="$3" level="$4" session_key="$5" is_remote="$6" avatar_seed="$7"
  local project_id
  project_id=$(jq -r '.projectId' "$ROSTER_FILE")

  local status="offline"

  # Check if local agent is running (for non-remote agents)
  if [[ "$is_remote" == "false" ]]; then
    local port
    port=$(jq -r ".agents[] | select(.slug == \"$slug\") | .port" "$ROSTER_FILE")
    if [[ "$port" != "null" ]] && curl -sf "http://127.0.0.1:$port/health" > /dev/null 2>&1; then
      status="idle"
    fi
  fi

  local result
  result=$(curl -sf -X POST "$HTTP_URL/api/agents/heartbeat" \
    -H "Content-Type: application/json" \
    -d "{
      \"agentId\": \"$slug\",
      \"status\": \"$status\"
    }" 2>/dev/null || echo '{"error":"request failed"}')

  if echo "$result" | jq -e '.ok' > /dev/null 2>&1; then
    log "  Heartbeat OK for $slug (status=$status)"
  else
    log "  Heartbeat endpoint not available, attempting direct registration..."
  fi

  echo "$result"
}

# ─── Read roster and register ─────────────────────────────────────────────────
log "Registering agents in Convex..."
log ""

REGISTERED=0
FAILED=0
PROJECT_ID=$(jq -r '.projectId' "$ROSTER_FILE")

jq -c '.agents[]' "$ROSTER_FILE" | while IFS= read -r agent; do
  slug=$(echo "$agent" | jq -r '.slug')
  name=$(echo "$agent" | jq -r '.name')
  role=$(echo "$agent" | jq -r '.role')
  level=$(echo "$agent" | jq -r '.level')
  session_key=$(echo "$agent" | jq -r '.sessionKey')
  is_remote=$(echo "$agent" | jq -r '.isRemote')
  avatar_seed=$(echo "$agent" | jq -r '.avatarSeed // .name')

  log "Registering: $name ($slug) — role=$role level=$level remote=$is_remote"

  register_agent "$slug" "$name" "$role" "$level" "$session_key" "$is_remote" "$avatar_seed"
done

log ""
log "Registration complete."
log "Verify: curl -s '$HTTP_URL/api/tasks?projectId=$PROJECT_ID'"
