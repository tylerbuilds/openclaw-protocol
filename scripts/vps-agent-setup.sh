#!/usr/bin/env bash
set -euo pipefail

# ─── Mission Control: VPS Agent (Outpost) Setup ─────────────────────────────
# Provisions and registers a remote VPS agent with the Mission Control system.
#
# This script:
#   1. Validates connectivity to the Convex HTTP API
#   2. Attempts agent heartbeat (verifies agent is registered)
#   3. Generates a random session key
#   4. Creates the config directory ~/.moltbot-remote/
#   5. Writes connection details to ~/.moltbot-remote/.env
#   6. Installs a heartbeat cron job (every 2 minutes)
#   7. Installs the notification poller companion script reference
#
# Prerequisites:
#   - curl and jq installed on the VPS
#   - Agent registered in Convex (via Studio UI or squad-roster registration)
#
# Usage:
#   ./vps-agent-setup.sh --help
#   CONVEX_URL=https://your-project.convex.cloud ./vps-agent-setup.sh
#   ./vps-agent-setup.sh https://your-project.convex.cloud
#
# Environment variables (all overridable via flags):
#   CONVEX_URL    - Convex deployment URL (required)
#   PROJECT_ID    - Project identifier (default: moltbot-mission-control)
#   AGENT_SLUG    - Agent slug/id (default: outpost)
#   AGENT_NAME    - Human-readable name (default: Outpost)
#   AGENT_ROLE    - Agent role (default: coding)
#   AGENT_LEVEL   - Agent level (default: specialist)
#   STUDIO_URL    - Optional REST fallback proxy URL

# ─── Constants ───────────────────────────────────────────────────────────────

readonly CONFIG_DIR="$HOME/.moltbot-remote"
readonly CONFIG_FILE="$CONFIG_DIR/.env"
readonly HEARTBEAT_INTERVAL_MINUTES=2
readonly SCRIPT_NAME="$(basename "$0")"
readonly CRON_TAG="# moltbot-outpost-heartbeat"

# ─── Defaults ────────────────────────────────────────────────────────────────

CONVEX_URL="${CONVEX_URL:-}"
PROJECT_ID="${PROJECT_ID:-moltbot-mission-control}"
AGENT_SLUG="${AGENT_SLUG:-outpost}"
AGENT_NAME="${AGENT_NAME:-Outpost}"
AGENT_ROLE="${AGENT_ROLE:-coding}"
AGENT_LEVEL="${AGENT_LEVEL:-specialist}"
STUDIO_URL="${STUDIO_URL:-}"

# ─── Helpers ─────────────────────────────────────────────────────────────────

log()  { printf '[%s] %s\n' "$(date '+%H:%M:%S')" "$*"; }
err()  { printf '[%s] ERROR: %s\n' "$(date '+%H:%M:%S')" "$*" >&2; }
warn() { printf '[%s] WARN:  %s\n' "$(date '+%H:%M:%S')" "$*" >&2; }

die() {
  err "$@"
  exit 1
}

usage() {
  cat <<EOF
Usage: $SCRIPT_NAME [OPTIONS] [CONVEX_URL]

Provision and register a remote VPS agent (Outpost) with Mission Control.

Arguments:
  CONVEX_URL              Convex deployment URL (positional, or use --convex-url / env var)

Options:
  --convex-url URL        Convex deployment URL (e.g. https://xxx.convex.cloud)
  --project-id ID         Project identifier (default: $PROJECT_ID)
  --agent-slug SLUG       Agent slug/ID used in Convex (default: $AGENT_SLUG)
  --agent-name NAME       Human-readable agent name (default: $AGENT_NAME)
  --agent-role ROLE       Agent role (default: $AGENT_ROLE)
  --agent-level LEVEL     Agent level (default: $AGENT_LEVEL)
  --studio-url URL        Optional Studio REST fallback proxy URL
  --help, -h              Show this help message

Environment Variables:
  CONVEX_URL              Convex deployment URL (required if not passed as arg)
  PROJECT_ID              Project identifier
  AGENT_SLUG              Agent slug
  AGENT_NAME              Agent display name
  AGENT_ROLE              Agent role
  AGENT_LEVEL             Agent level
  STUDIO_URL              Studio REST fallback proxy URL

Examples:
  # Using positional argument
  $SCRIPT_NAME https://happy-animal-123.convex.cloud

  # Using environment variable
  CONVEX_URL=https://happy-animal-123.convex.cloud $SCRIPT_NAME

  # Full customization
  $SCRIPT_NAME \\
    --convex-url https://happy-animal-123.convex.cloud \\
    --project-id my-project \\
    --agent-slug my-agent \\
    --agent-name "My Agent" \\
    --agent-role research \\
    --agent-level lead

  # Re-run safely (idempotent)
  $SCRIPT_NAME https://happy-animal-123.convex.cloud

EOF
  exit 0
}

# ─── Parse Arguments ─────────────────────────────────────────────────────────

while [[ $# -gt 0 ]]; do
  case "$1" in
    --help|-h)
      usage
      ;;
    --convex-url)
      [[ $# -ge 2 ]] || die "--convex-url requires a value"
      CONVEX_URL="$2"; shift 2
      ;;
    --project-id)
      [[ $# -ge 2 ]] || die "--project-id requires a value"
      PROJECT_ID="$2"; shift 2
      ;;
    --agent-slug)
      [[ $# -ge 2 ]] || die "--agent-slug requires a value"
      AGENT_SLUG="$2"; shift 2
      ;;
    --agent-name)
      [[ $# -ge 2 ]] || die "--agent-name requires a value"
      AGENT_NAME="$2"; shift 2
      ;;
    --agent-role)
      [[ $# -ge 2 ]] || die "--agent-role requires a value"
      AGENT_ROLE="$2"; shift 2
      ;;
    --agent-level)
      [[ $# -ge 2 ]] || die "--agent-level requires a value"
      AGENT_LEVEL="$2"; shift 2
      ;;
    --studio-url)
      [[ $# -ge 2 ]] || die "--studio-url requires a value"
      STUDIO_URL="$2"; shift 2
      ;;
    -*)
      die "Unknown option: $1 (use --help for usage)"
      ;;
    *)
      # Positional argument: treat as CONVEX_URL if not already set
      if [[ -z "$CONVEX_URL" ]]; then
        CONVEX_URL="$1"
      else
        die "Unexpected argument: $1 (CONVEX_URL already set to $CONVEX_URL)"
      fi
      shift
      ;;
  esac
done

# ─── Validate Prerequisites ─────────────────────────────────────────────────

for cmd in curl jq; do
  if ! command -v "$cmd" &>/dev/null; then
    die "$cmd is required but not installed. Install it first (e.g. sudo apt install $cmd)."
  fi
done

if [[ -z "$CONVEX_URL" ]]; then
  die "CONVEX_URL is required. Pass it as an argument, flag, or environment variable. Use --help for details."
fi

# Validate URL format
if [[ ! "$CONVEX_URL" =~ ^https://.*\.convex\.cloud/?$ ]]; then
  warn "CONVEX_URL does not match expected pattern (https://xxx.convex.cloud)."
  warn "Proceeding anyway, but heartbeat may fail if the URL is incorrect."
fi

# ─── Derive HTTP URL ─────────────────────────────────────────────────────────

# Convex deployment URLs use .convex.cloud for the real-time API.
# HTTP actions are served from .convex.site on the same subdomain.
HTTP_URL="${CONVEX_URL%.convex.cloud*}.convex.site"

log "========================================"
log "Mission Control: VPS Agent Setup"
log "========================================"
log "  Convex URL  : $CONVEX_URL"
log "  HTTP URL    : $HTTP_URL"
log "  Project ID  : $PROJECT_ID"
log "  Agent Slug  : $AGENT_SLUG"
log "  Agent Name  : $AGENT_NAME"
log "  Agent Role  : $AGENT_ROLE"
log "  Agent Level : $AGENT_LEVEL"
if [[ -n "$STUDIO_URL" ]]; then
  log "  Studio URL  : $STUDIO_URL"
fi
log "========================================"
log ""

# ─── Step 1: Generate Session Key ───────────────────────────────────────────

generate_session_key() {
  # Generate a UUID-like key from /dev/urandom
  # Format: agent:<slug>:<hex8-hex4-hex4-hex4-hex12>
  local hex
  hex="$(od -An -tx1 -N16 /dev/urandom | tr -d ' \n')"
  printf 'agent:%s:%s-%s-%s-%s-%s' \
    "$AGENT_SLUG" \
    "${hex:0:8}" \
    "${hex:8:4}" \
    "${hex:12:4}" \
    "${hex:16:4}" \
    "${hex:20:12}"
}

# Only generate a new session key if one does not already exist in the config
if [[ -f "$CONFIG_FILE" ]] && grep -q '^SESSION_KEY=' "$CONFIG_FILE" 2>/dev/null; then
  SESSION_KEY="$(grep '^SESSION_KEY=' "$CONFIG_FILE" | cut -d= -f2-)"
  log "Reusing existing session key from $CONFIG_FILE"
else
  SESSION_KEY="$(generate_session_key)"
  log "Generated new session key: ${SESSION_KEY:0:20}..."
fi

# ─── Step 2: Register Agent & Test Connectivity ─────────────────────────────

log "Registering agent with Convex HTTP API..."

REGISTER_RESULT="$(curl -sf -w '\n%{http_code}' -X POST "$HTTP_URL/api/agents/register" \
  -H 'Content-Type: application/json' \
  -d "{
    \"projectId\":\"$PROJECT_ID\",
    \"agentId\":\"$AGENT_SLUG\",
    \"name\":\"$AGENT_NAME\",
    \"role\":\"$AGENT_ROLE\",
    \"level\":\"$AGENT_LEVEL\",
    \"sessionKey\":\"$SESSION_KEY\",
    \"isRemote\":true
  }" 2>/dev/null || echo -e '\n000')"

REGISTER_BODY="$(echo "$REGISTER_RESULT" | head -n -1)"
REGISTER_HTTP="$(echo "$REGISTER_RESULT" | tail -n 1)"
HEARTBEAT_HTTP="$REGISTER_HTTP"  # For summary section compatibility

if [[ "$REGISTER_HTTP" -ge 200 && "$REGISTER_HTTP" -lt 300 ]]; then
  if echo "$REGISTER_BODY" | jq -e '.ok' &>/dev/null; then
    log "Agent '$AGENT_SLUG' registered successfully (isRemote: true)."
  else
    log "Registration returned HTTP $REGISTER_HTTP. Agent may already exist."
  fi
elif [[ "$REGISTER_HTTP" == "000" ]]; then
  warn "Could not connect to Convex HTTP API at $HTTP_URL"
  warn "Possible causes:"
  warn "  - CONVEX_URL is incorrect"
  warn "  - Convex backend is not deployed"
  warn "  - Network/firewall is blocking the request"
  warn ""
  warn "Setup will continue to create local config. Fix connectivity and re-run."
elif [[ "$REGISTER_HTTP" -ge 400 ]]; then
  warn "Registration returned HTTP $REGISTER_HTTP: $REGISTER_BODY"
  warn "Falling back to heartbeat test..."

  HEARTBEAT_RESULT="$(curl -sf -w '\n%{http_code}' -X POST "$HTTP_URL/api/agents/heartbeat" \
    -H 'Content-Type: application/json' \
    -d "{\"agentId\":\"$AGENT_SLUG\",\"status\":\"idle\"}" 2>/dev/null || echo -e '\n000')"
  HEARTBEAT_BODY="$(echo "$HEARTBEAT_RESULT" | head -n -1)"
  HEARTBEAT_HTTP="$(echo "$HEARTBEAT_RESULT" | tail -n 1)"

  if [[ "$HEARTBEAT_HTTP" -ge 200 && "$HEARTBEAT_HTTP" -lt 300 ]]; then
    log "Heartbeat OK -- agent '$AGENT_SLUG' was already registered."
  else
    warn "Heartbeat also failed (HTTP $HEARTBEAT_HTTP). Agent may not be registered."
    warn "Register manually via Studio UI or Convex Dashboard, then re-run this script."
  fi
fi

log ""

# ─── Step 3: Create Config Directory ────────────────────────────────────────

if [[ -d "$CONFIG_DIR" ]]; then
  log "Config directory already exists: $CONFIG_DIR"
else
  mkdir -p "$CONFIG_DIR"
  log "Created config directory: $CONFIG_DIR"
fi

# ─── Step 4: Write Config File ──────────────────────────────────────────────

# Build the config content
CONFIG_CONTENT="$(cat <<ENVEOF
# ─── Moltbot Remote Agent Configuration ─────────────────────────────────────
# Generated by $SCRIPT_NAME on $(date '+%Y-%m-%d %H:%M:%S')
# Re-run $SCRIPT_NAME to update (idempotent).

# Convex connection
CONVEX_URL=$CONVEX_URL
HTTP_URL=$HTTP_URL

# Agent identity
PROJECT_ID=$PROJECT_ID
AGENT_SLUG=$AGENT_SLUG
AGENT_NAME=$AGENT_NAME
AGENT_ROLE=$AGENT_ROLE
AGENT_LEVEL=$AGENT_LEVEL
SESSION_KEY=$SESSION_KEY

# Heartbeat
HEARTBEAT_INTERVAL_MINUTES=$HEARTBEAT_INTERVAL_MINUTES

# Studio REST fallback proxy (optional)
STUDIO_URL=${STUDIO_URL}
ENVEOF
)"

# Write atomically via temp file
TMPFILE="$(mktemp "$CONFIG_DIR/.env.XXXXXX")"
printf '%s\n' "$CONFIG_CONTENT" > "$TMPFILE"
mv -f "$TMPFILE" "$CONFIG_FILE"
chmod 600 "$CONFIG_FILE"

log "Wrote config to $CONFIG_FILE (mode 600)"

# ─── Step 5: Install Convex Bridge Script Reference ─────────────────────────

BRIDGE_SCRIPT="$CONFIG_DIR/convex-bridge.sh"

if [[ -f "$BRIDGE_SCRIPT" ]]; then
  log "Convex bridge script already exists: $BRIDGE_SCRIPT"
else
  # Create a minimal bridge script that sources config and sends heartbeats
  cat > "$BRIDGE_SCRIPT" <<'BRIDGEOF'
#!/usr/bin/env bash
set -euo pipefail

# ─── Convex Bridge: Heartbeat & Status Helper ───────────────────────────────
# Sends heartbeat or status updates to the Mission Control Convex HTTP API.
#
# Usage:
#   ./convex-bridge.sh heartbeat [status]
#   ./convex-bridge.sh status <status>
#   ./convex-bridge.sh notify <message>

CONFIG_DIR="$HOME/.moltbot-remote"
CONFIG_FILE="$CONFIG_DIR/.env"

if [[ ! -f "$CONFIG_FILE" ]]; then
  echo "ERROR: Config not found at $CONFIG_FILE. Run vps-agent-setup.sh first." >&2
  exit 1
fi

# Source config
set -a
# shellcheck source=/dev/null
source "$CONFIG_FILE"
set +a

COMMAND="${1:-heartbeat}"
shift || true

AUTH_HEADER=""
if [[ -n "${MC_API_KEY:-}" ]]; then
  AUTH_HEADER="-H \"Authorization: Bearer $MC_API_KEY\""
fi

case "$COMMAND" in
  heartbeat)
    STATUS="${1:-idle}"
    PAYLOAD=$(jq -n --arg aid "$AGENT_SLUG" --arg st "$STATUS" \
      '{agentId: $aid, status: $st}')
    eval curl -sf -X POST '"$HTTP_URL/api/agents/heartbeat"' \
      -H "'Content-Type: application/json'" $AUTH_HEADER \
      -d "'$PAYLOAD'" \
      > /dev/null 2>&1 && echo "OK: heartbeat ($STATUS)" || echo "FAIL: heartbeat"
    ;;
  status)
    STATUS="${1:?status value required}"
    PAYLOAD=$(jq -n --arg aid "$AGENT_SLUG" --arg st "$STATUS" \
      '{agentId: $aid, status: $st}')
    eval curl -sf -X POST '"$HTTP_URL/api/agents/status"' \
      -H "'Content-Type: application/json'" $AUTH_HEADER \
      -d "'$PAYLOAD'" \
      > /dev/null 2>&1 && echo "OK: status ($STATUS)" || echo "FAIL: status"
    ;;
  notify)
    MESSAGE="${1:?message required}"
    PAYLOAD=$(jq -n \
      --arg pid "$PROJECT_ID" \
      --arg fid "$AGENT_SLUG" \
      --arg fname "$AGENT_NAME" \
      --arg msg "$MESSAGE" \
      '{projectId: $pid, fromAgentId: $fid, fromAgentName: $fname, authorType: "agent", content: $msg}')
    eval curl -sf -X POST '"$HTTP_URL/api/messages"' \
      -H "'Content-Type: application/json'" $AUTH_HEADER \
      -d "'$PAYLOAD'" \
      > /dev/null 2>&1 && echo "OK: message sent" || echo "FAIL: message"
    ;;
  *)
    echo "Unknown command: $COMMAND" >&2
    echo "Usage: $0 {heartbeat|status|notify} [args]" >&2
    exit 1
    ;;
esac
BRIDGEOF

  chmod +x "$BRIDGE_SCRIPT"
  log "Installed convex bridge script: $BRIDGE_SCRIPT"
fi

# ─── Step 6: Install Heartbeat Cron ─────────────────────────────────────────

install_heartbeat_cron() {
  local cron_line="*/$HEARTBEAT_INTERVAL_MINUTES * * * * $BRIDGE_SCRIPT heartbeat idle > /dev/null 2>&1 $CRON_TAG"
  local current_crontab

  # Get current crontab (may be empty)
  current_crontab="$(crontab -l 2>/dev/null || true)"

  # Check if our cron entry already exists
  if echo "$current_crontab" | grep -qF "$CRON_TAG"; then
    # Replace existing entry
    local updated_crontab
    updated_crontab="$(echo "$current_crontab" | grep -vF "$CRON_TAG")"
    printf '%s\n%s\n' "$updated_crontab" "$cron_line" | crontab -
    log "Updated existing heartbeat cron entry (every $HEARTBEAT_INTERVAL_MINUTES minutes)"
  else
    # Append new entry
    if [[ -n "$current_crontab" ]]; then
      printf '%s\n%s\n' "$current_crontab" "$cron_line" | crontab -
    else
      printf '%s\n' "$cron_line" | crontab -
    fi
    log "Installed heartbeat cron entry (every $HEARTBEAT_INTERVAL_MINUTES minutes)"
  fi
}

install_heartbeat_cron

# ─── Step 7: Notification Poller Reference ───────────────────────────────────

POLLER_SCRIPT="$CONFIG_DIR/vps-notification-poller.sh"

if [[ -f "$POLLER_SCRIPT" ]]; then
  log "Notification poller script already exists: $POLLER_SCRIPT"
else
  cat > "$POLLER_SCRIPT" <<'POLLEROF'
#!/usr/bin/env bash
set -euo pipefail

# ─── VPS Notification Poller ─────────────────────────────────────────────────
# Polls Mission Control for notifications targeted at this remote agent.
# Designed to run as a long-lived daemon (via systemd, tmux, or pm2).
#
# Usage:
#   ./vps-notification-poller.sh
#
# Reads config from ~/.moltbot-remote/.env

CONFIG_DIR="$HOME/.moltbot-remote"
CONFIG_FILE="$CONFIG_DIR/.env"

if [[ ! -f "$CONFIG_FILE" ]]; then
  echo "ERROR: Config not found at $CONFIG_FILE. Run vps-agent-setup.sh first." >&2
  exit 1
fi

# Source config
set -a
# shellcheck source=/dev/null
source "$CONFIG_FILE"
set +a

POLL_INTERVAL_SECONDS=5
LOG_PREFIX="[notification-poller]"

log()  { printf '%s [%s] %s\n' "$LOG_PREFIX" "$(date '+%H:%M:%S')" "$*"; }
err()  { printf '%s [%s] ERROR: %s\n' "$LOG_PREFIX" "$(date '+%H:%M:%S')" "$*" >&2; }

log "Starting notification poller for agent '$AGENT_SLUG' on project '$PROJECT_ID'"
log "  HTTP URL         : $HTTP_URL"
log "  Poll interval    : ${POLL_INTERVAL_SECONDS}s"

while true; do
  RESPONSE="$(curl -sf \
    "$HTTP_URL/api/notifications?projectId=$(printf '%s' "$PROJECT_ID" | jq -sRr @uri)&agentId=$(printf '%s' "$AGENT_SLUG" | jq -sRr @uri)" \
    2>/dev/null || echo '[]')"

  # Parse notification count
  COUNT="$(echo "$RESPONSE" | jq 'if type == "array" then length elif .notifications then (.notifications | length) else 0 end' 2>/dev/null || echo 0)"

  if [[ "$COUNT" -gt 0 ]]; then
    log "Received $COUNT notification(s)"

    echo "$RESPONSE" | jq -c 'if type == "array" then .[] elif .notifications then .notifications[] else empty end' 2>/dev/null | \
    while IFS= read -r notification; do
      NOTIF_ID="$(echo "$notification" | jq -r '._id // .id // empty')"
      SOURCE="$(echo "$notification" | jq -r '.sourceAgentId // "system"')"
      TYPE="$(echo "$notification" | jq -r '.type // "info"')"
      MSG="$(echo "$notification" | jq -r '.message // (.payload | tostring) // "no content"')"

      log "  [$TYPE] from @$SOURCE: $MSG"

      # Mark as delivered
      if [[ -n "$NOTIF_ID" ]]; then
        curl -sf -X POST "$HTTP_URL/api/notifications/delivered" \
          -H 'Content-Type: application/json' \
          -d "{\"id\":\"$NOTIF_ID\"}" > /dev/null 2>&1 \
          && log "  Marked $NOTIF_ID as delivered" \
          || err "  Failed to mark $NOTIF_ID as delivered"
      fi
    done
  fi

  sleep "$POLL_INTERVAL_SECONDS"
done
POLLEROF

  chmod +x "$POLLER_SCRIPT"
  log "Installed notification poller script: $POLLER_SCRIPT"
fi

# ─── Summary ─────────────────────────────────────────────────────────────────

log ""
log "========================================"
log "Setup Complete"
log "========================================"
log ""
log "Config file    : $CONFIG_FILE"
log "Bridge script  : $BRIDGE_SCRIPT"
log "Poller script  : $POLLER_SCRIPT"
log "Heartbeat cron : every $HEARTBEAT_INTERVAL_MINUTES minutes"
log ""
log "Quick commands:"
log "  # Send manual heartbeat"
log "  $BRIDGE_SCRIPT heartbeat idle"
log ""
log "  # Update agent status"
log "  $BRIDGE_SCRIPT status working"
log ""
log "  # Start notification poller (foreground)"
log "  $POLLER_SCRIPT"
log ""
log "  # Start notification poller (background via nohup)"
log "  nohup $POLLER_SCRIPT >> /tmp/moltbot-poller.log 2>&1 &"
log ""
log "  # View config"
log "  cat $CONFIG_FILE"
log ""
log "  # Re-run setup (safe, idempotent)"
log "  $0 $CONVEX_URL"
log ""
if [[ "$HEARTBEAT_HTTP" -ge 400 ]] || [[ "$HEARTBEAT_HTTP" == "000" ]]; then
  log "IMPORTANT: The heartbeat test did not succeed."
  log "Make sure the agent '$AGENT_SLUG' is registered in Convex before use."
  log "See warnings above for registration instructions."
  log ""
fi
log "Done."
