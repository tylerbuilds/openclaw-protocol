#!/usr/bin/env bash
set -euo pipefail

# ─── Mission Control: Squad Deployment Script ─────────────────────────────────
# Deploys all local agents from squad-roster.json via ClawBuilder API (port 3778)
# and PersonaBuilder API (port 3779).
#
# Prerequisites:
#   1. ClawBuilder running:   node /mnt/data/projects/clawbuilder/clawbuilder.js
#   2. PersonaBuilder running: node /mnt/data/projects/clawbuilder/personabuilder.js
#   3. Bot tokens configured:  source scripts/squad-tokens.env
#
# Usage:
#   cd /mnt/data/projects/moltbot-agent-ui
#   source scripts/squad-tokens.env
#   bash scripts/deploy-squad.sh [--dry-run] [--agent SLUG]

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
ROSTER_FILE="$SCRIPT_DIR/squad-roster.json"

CLAWBUILDER_API="http://localhost:3778"
PERSONABUILDER_API="http://localhost:3779"

DRY_RUN=false
TARGET_AGENT=""

# ─── Parse args ───────────────────────────────────────────────────────────────
while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run) DRY_RUN=true; shift ;;
    --agent) TARGET_AGENT="$2"; shift 2 ;;
    *) echo "Unknown arg: $1"; exit 1 ;;
  esac
done

# ─── Helpers ──────────────────────────────────────────────────────────────────
log() { echo "[$(date +%H:%M:%S)] $*"; }
err() { echo "[$(date +%H:%M:%S)] ERROR: $*" >&2; }

check_api() {
  local url="$1" name="$2"
  if ! curl -sf "$url" > /dev/null 2>&1; then
    err "$name is not running at $url"
    return 1
  fi
}

get_token_var() {
  local slug="$1"
  local var_name
  var_name="$(echo "$slug" | tr '[:lower:]-' '[:upper:]_')_BOT_TOKEN"
  echo "${!var_name:-}"
}

# ─── Preflight checks ────────────────────────────────────────────────────────
log "Preflight checks..."

if ! command -v jq &> /dev/null; then
  err "jq is required. Install: sudo apt install jq"
  exit 1
fi

if [[ ! -f "$ROSTER_FILE" ]]; then
  err "Roster file not found: $ROSTER_FILE"
  exit 1
fi

check_api "$CLAWBUILDER_API/api/detect" "ClawBuilder" || exit 1
log "ClawBuilder API: OK"

# Detect base environment
DETECT=$(curl -s "$CLAWBUILDER_API/api/detect")
DEFAULT_MODEL=$(echo "$DETECT" | jq -r '.defaultModel')
OPERATOR_NAME=$(echo "$DETECT" | jq -r '.operatorName')
TELEGRAM_ID=$(echo "$DETECT" | jq -r '.telegramId')
log "Environment: model=$DEFAULT_MODEL operator=$OPERATOR_NAME"

# ─── Read roster ──────────────────────────────────────────────────────────────
AGENTS=$(jq -c '.agents[]' "$ROSTER_FILE")
DEPLOYED=0
SKIPPED=0
FAILED=0

while IFS= read -r agent; do
  slug=$(echo "$agent" | jq -r '.slug')
  name=$(echo "$agent" | jq -r '.name')
  emoji=$(echo "$agent" | jq -r '.emoji')
  role=$(echo "$agent" | jq -r '.role')
  port=$(echo "$agent" | jq -r '.port')
  existing=$(echo "$agent" | jq -r '.existing')
  isRemote=$(echo "$agent" | jq -r '.isRemote')
  purpose=$(echo "$agent" | jq -r '.purpose')
  preset=$(echo "$agent" | jq -r '.preset // empty')
  personaPreset=$(echo "$agent" | jq -r '.personaPreset // empty')

  # Filter by target agent if specified
  if [[ -n "$TARGET_AGENT" && "$slug" != "$TARGET_AGENT" ]]; then
    continue
  fi

  log "────────────────────────────────────────"
  log "Agent: $name ($slug) — $role"

  # Skip existing agents
  if [[ "$existing" == "true" ]]; then
    log "  SKIP: Already deployed (existing agent)"
    ((SKIPPED++))
    continue
  fi

  # Skip remote agents (deployed separately on VPS)
  if [[ "$isRemote" == "true" ]]; then
    log "  SKIP: Remote agent (deploy via VPS setup script)"
    ((SKIPPED++))
    continue
  fi

  # Check if already deployed
  if [[ -d "$HOME/.clawdbot-$slug" ]]; then
    log "  SKIP: State dir already exists at ~/.clawdbot-$slug"
    ((SKIPPED++))
    continue
  fi

  # Get bot token
  bot_token=$(get_token_var "$slug")
  if [[ -z "$bot_token" ]]; then
    err "  No bot token found for $slug. Set ${slug^^}_BOT_TOKEN env var."
    ((FAILED++))
    continue
  fi

  # Validate bot token
  log "  Validating bot token..."
  VALIDATE=$(curl -sf -X POST "$CLAWBUILDER_API/api/validate/token" \
    -H "Content-Type: application/json" \
    -d "{\"token\":\"$bot_token\"}" 2>/dev/null || echo '{"ok":false}')

  if [[ "$(echo "$VALIDATE" | jq -r '.ok')" != "true" ]]; then
    err "  Invalid bot token for $slug"
    ((FAILED++))
    continue
  fi
  bot_username=$(echo "$VALIDATE" | jq -r '.bot.username')
  log "  Bot validated: @$bot_username"

  # Determine personality source
  personality_content=""
  preset_id=""

  if [[ -n "$personaPreset" ]]; then
    # Use PersonaBuilder for advanced personas
    log "  Using PersonaBuilder preset: $personaPreset"

    # Check if PersonaBuilder is running
    if check_api "$PERSONABUILDER_API/api/detect" "PersonaBuilder" 2>/dev/null; then
      # Get the preset and generate persona files
      log "  Generating persona via PersonaBuilder..."

      if [[ "$DRY_RUN" == "true" ]]; then
        log "  [DRY-RUN] Would call PersonaBuilder /api/deploy with preset=$personaPreset"
      else
        PERSONA_RESULT=$(curl -sf -X POST "$PERSONABUILDER_API/api/deploy" \
          -H "Content-Type: application/json" \
          -d "{
            \"presetId\": \"$personaPreset\",
            \"name\": \"$name\",
            \"id\": \"$slug\",
            \"outputDir\": \"$HOME/.clawdbot-$slug/workspace/skills/soul-engine\"
          }" 2>/dev/null || echo '{"ok":false}')

        if [[ "$(echo "$PERSONA_RESULT" | jq -r '.ok')" != "true" ]]; then
          log "  PersonaBuilder failed, falling back to ClawBuilder preset"
        fi
      fi
    else
      log "  PersonaBuilder not running, using soul file fallback"
    fi

    # Use assistant-bot as base preset for ClawBuilder
    preset_id="assistant-bot"
  elif [[ -n "$preset" ]]; then
    preset_id="$preset"
    log "  Using ClawBuilder preset: $preset_id"
  else
    preset_id="assistant-bot"
    log "  Using default preset: assistant-bot"
  fi

  # Deploy via ClawBuilder
  log "  Deploying via ClawBuilder on port $port..."

  if [[ "$DRY_RUN" == "true" ]]; then
    log "  [DRY-RUN] Would POST to $CLAWBUILDER_API/api/deploy"
    log "    profileName=$slug, port=$port, preset=$preset_id"
    ((DEPLOYED++))
    continue
  fi

  DEPLOY_RESULT=$(curl -sf -X POST "$CLAWBUILDER_API/api/deploy" \
    -H "Content-Type: application/json" \
    -d "{
      \"profileName\": \"$slug\",
      \"agentName\": \"$name\",
      \"emoji\": \"$emoji\",
      \"purpose\": \"$purpose\",
      \"personality\": \"$preset_id\",
      \"presetId\": \"$preset_id\",
      \"botToken\": \"$bot_token\",
      \"dmPolicy\": \"allowlist\",
      \"groupPolicy\": \"mention-only\",
      \"modelId\": \"$DEFAULT_MODEL\",
      \"gatewayPort\": $port,
      \"moltbrainEnabled\": true,
      \"brainProject\": \"$slug\",
      \"createService\": true,
      \"autoStart\": true,
      \"startNow\": true,
      \"operatorName\": \"$OPERATOR_NAME\",
      \"telegramId\": \"$TELEGRAM_ID\"
    }" 2>/dev/null || echo '{"ok":false}')

  if [[ "$(echo "$DEPLOY_RESULT" | jq -r '.ok')" == "true" ]]; then
    service_name=$(echo "$DEPLOY_RESULT" | jq -r '.result.serviceName')
    healthy=$(echo "$DEPLOY_RESULT" | jq -r '.result.healthy')
    log "  Deployed: service=$service_name healthy=$healthy"
    ((DEPLOYED++))
  else
    err "  Deployment failed for $slug"
    echo "$DEPLOY_RESULT" | jq -r '.log[]? | .msg' 2>/dev/null | while read -r line; do
      err "    $line"
    done
    ((FAILED++))
  fi

done <<< "$AGENTS"

# ─── Summary ──────────────────────────────────────────────────────────────────
log "════════════════════════════════════════"
log "Squad Deployment Summary"
log "  Deployed: $DEPLOYED"
log "  Skipped:  $SKIPPED"
log "  Failed:   $FAILED"
log "════════════════════════════════════════"

if [[ $FAILED -gt 0 ]]; then
  exit 1
fi
