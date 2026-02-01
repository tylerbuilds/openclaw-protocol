#!/usr/bin/env bash
set -euo pipefail

# ─── VPS Notification Poller ─────────────────────────────────────────────────
# Polls Convex HTTP API for undelivered notifications targeted at a remote agent.
# Designed to run on a VPS either as a cron job (--once) or a long-running loop.
#
# Dependencies: curl, jq
#
# Configuration: ~/.moltbot-remote/.env
#   CONVEX_URL=https://your-project.convex.cloud   (required)
#   PROJECT_ID=your-project-id                      (required)
#   AGENT_SLUG=your-agent-slug                      (required)
#   NOTIFICATION_LOG=~/.moltbot-remote/notifications.log  (optional)
#
# Usage:
#   ./vps-notification-poller.sh --once              # Single poll (for cron)
#   ./vps-notification-poller.sh --loop              # Continuous loop (default)
#   ./vps-notification-poller.sh --loop --interval 60  # Custom interval
#
# Cron example (every minute):
#   * * * * * /path/to/vps-notification-poller.sh --once

# ─── Constants ───────────────────────────────────────────────────────────────

readonly SCRIPT_NAME="$(basename "$0")"
readonly CONFIG_DIR="$HOME/.moltbot-remote"
readonly ENV_FILE="$CONFIG_DIR/.env"
readonly LOCK_FILE="$CONFIG_DIR/poller.lock"
readonly DEFAULT_LOG="$CONFIG_DIR/notifications.log"
readonly DEFAULT_INTERVAL=30

# ─── Helpers ─────────────────────────────────────────────────────────────────

ts() { date '+%Y-%m-%d %H:%M:%S'; }
log()  { echo "[$(ts)] $*"; }
err()  { echo "[$(ts)] ERROR: $*" >&2; }
die()  { err "$*"; exit 1; }

usage() {
  cat <<EOF
Usage: $SCRIPT_NAME [OPTIONS]

Polls Convex HTTP API for undelivered notifications targeted at a remote agent.

Options:
  --once            Single poll, then exit (for cron usage)
  --loop            Continuous polling (default)
  --interval N      Polling interval in seconds (default: $DEFAULT_INTERVAL, with --loop)
  --help            Show this help message

Configuration:
  Reads from $ENV_FILE:
    CONVEX_URL        Convex deployment URL (required)
    PROJECT_ID        Project identifier (required)
    AGENT_SLUG        Agent ID / slug in Convex (required)
    NOTIFICATION_LOG  Log file path (default: $DEFAULT_LOG)

Examples:
  # Run once (for cron)
  $SCRIPT_NAME --once

  # Continuous polling every 30 seconds
  $SCRIPT_NAME --loop

  # Continuous polling every 60 seconds
  $SCRIPT_NAME --loop --interval 60

  # Cron entry: poll every minute
  * * * * * $CONFIG_DIR/$SCRIPT_NAME --once >> $DEFAULT_LOG 2>&1
EOF
  exit 0
}

# ─── Dependency Check ────────────────────────────────────────────────────────

check_deps() {
  local missing=()
  for cmd in curl jq; do
    if ! command -v "$cmd" &>/dev/null; then
      missing+=("$cmd")
    fi
  done
  if [[ ${#missing[@]} -gt 0 ]]; then
    die "Missing required dependencies: ${missing[*]}. Install with: sudo apt install ${missing[*]}"
  fi
}

# ─── Lock File Management ───────────────────────────────────────────────────

acquire_lock() {
  if [[ -f "$LOCK_FILE" ]]; then
    local lock_pid
    lock_pid=$(<"$LOCK_FILE")
    # Check if the process holding the lock is still alive
    if kill -0 "$lock_pid" 2>/dev/null; then
      die "Another instance is already running (PID $lock_pid). Lock file: $LOCK_FILE"
    else
      log "Stale lock file found (PID $lock_pid no longer running). Removing."
      rm -f "$LOCK_FILE"
    fi
  fi
  echo $$ > "$LOCK_FILE"
}

release_lock() {
  rm -f "$LOCK_FILE"
}

# ─── Configuration ───────────────────────────────────────────────────────────

load_config() {
  if [[ ! -f "$ENV_FILE" ]]; then
    die "Config file not found: $ENV_FILE. Create it with CONVEX_URL, PROJECT_ID, and AGENT_SLUG."
  fi

  # Source env file safely: only export known variables
  while IFS= read -r line; do
    # Skip comments and empty lines
    local trimmed
    trimmed="$(echo "$line" | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')"
    [[ -z "$trimmed" || "$trimmed" == \#* ]] && continue

    # Extract key=value
    local key="${trimmed%%=*}"
    local value="${trimmed#*=}"
    # Strip surrounding quotes from value
    value="${value#\"}"
    value="${value%\"}"
    value="${value#\'}"
    value="${value%\'}"

    case "$key" in
      CONVEX_URL)        CONVEX_URL="$value" ;;
      PROJECT_ID)        PROJECT_ID="$value" ;;
      AGENT_SLUG)        AGENT_SLUG="$value" ;;
      NOTIFICATION_LOG)  NOTIFICATION_LOG="$value" ;;
      MC_API_KEY)        MC_API_KEY="$value" ;;
    esac
  done < "$ENV_FILE"

  # Validate required config
  [[ -z "${CONVEX_URL:-}" ]]  && die "CONVEX_URL is not set in $ENV_FILE"
  [[ -z "${PROJECT_ID:-}" ]]  && die "PROJECT_ID is not set in $ENV_FILE"
  [[ -z "${AGENT_SLUG:-}" ]]  && die "AGENT_SLUG is not set in $ENV_FILE"

  # Apply defaults
  NOTIFICATION_LOG="${NOTIFICATION_LOG:-$DEFAULT_LOG}"
  MC_API_KEY="${MC_API_KEY:-}"

  # Derive HTTP URL: .convex.cloud -> .convex.site
  HTTP_URL="${CONVEX_URL/.convex.cloud/.convex.site}"

  # Ensure log directory exists
  mkdir -p "$(dirname "$NOTIFICATION_LOG")"
}

# ─── Notification Logging ────────────────────────────────────────────────────

log_notification() {
  local source="$1"
  local type="$2"
  local message="$3"
  local notif_id="$4"
  echo "[$(ts)] id=$notif_id source=$source type=$type message=$message" >> "$NOTIFICATION_LOG"
}

# ─── Poll for Notifications ─────────────────────────────────────────────────

poll() {
  local url="${HTTP_URL}/api/notifications?projectId=$(urlencode "$PROJECT_ID")&agentId=$(urlencode "$AGENT_SLUG")"

  # Fetch undelivered notifications
  local auth_args=()
  [[ -n "${MC_API_KEY:-}" ]] && auth_args+=(-H "Authorization: Bearer $MC_API_KEY")

  local response http_code body
  response=$(curl -sf -w "\n%{http_code}" "${auth_args[@]}" "$url" 2>/dev/null) || {
    err "Failed to reach $url (curl error $?)"
    return 0  # Non-fatal, will retry next poll
  }

  # Split response into body and HTTP status code
  http_code=$(echo "$response" | tail -n1)
  body=$(echo "$response" | sed '$d')

  if [[ "$http_code" -lt 200 || "$http_code" -ge 300 ]]; then
    err "API returned HTTP $http_code: $body"
    return 0  # Non-fatal
  fi

  # Normalize response: may be array or { notifications: [...] } or { data: [...] }
  local notifications
  if echo "$body" | jq -e 'type == "array"' &>/dev/null; then
    notifications="$body"
  elif echo "$body" | jq -e '.notifications' &>/dev/null; then
    notifications=$(echo "$body" | jq '.notifications')
  elif echo "$body" | jq -e '.data' &>/dev/null; then
    notifications=$(echo "$body" | jq '.data')
  else
    notifications="[]"
  fi

  local count
  count=$(echo "$notifications" | jq 'length')

  if [[ "$count" -eq 0 ]]; then
    return 0
  fi

  log "Received $count undelivered notification(s)"

  # Process each notification
  local i=0
  while [[ $i -lt $count ]]; do
    local notification
    notification=$(echo "$notifications" | jq -c ".[$i]")

    local notif_id source_agent_id type message formatted_msg

    # Extract notification ID (_id or id)
    notif_id=$(echo "$notification" | jq -r '._id // .id // empty')
    source_agent_id=$(echo "$notification" | jq -r '.sourceAgentId // "system"')
    type=$(echo "$notification" | jq -r '.type // "info"')
    message=$(echo "$notification" | jq -r '.message // (.payload | tostring) // ""')

    if [[ -z "$notif_id" ]]; then
      err "  Notification at index $i has no ID, skipping"
      ((i++))
      continue
    fi

    # Format the notification message
    formatted_msg="[Notification] @${source_agent_id} (${type}): ${message}"

    # Log to file
    log_notification "$source_agent_id" "$type" "$message" "$notif_id"
    log "  $formatted_msg"

    # TODO: If the agent has a local Claude/moltbot session, pipe the message to it
    # For now, just log the notification

    # Mark as delivered
    local deliver_response deliver_code
    deliver_response=$(curl -sf -w "\n%{http_code}" -X POST \
      "${HTTP_URL}/api/notifications/delivered" \
      -H "Content-Type: application/json" \
      ${MC_API_KEY:+-H "Authorization: Bearer $MC_API_KEY"} \
      -d "{\"id\":\"$notif_id\"}" 2>/dev/null) || {
      err "  Failed to mark notification $notif_id as delivered (curl error $?)"
      ((i++))
      continue
    }

    deliver_code=$(echo "$deliver_response" | tail -n1)
    if [[ "$deliver_code" -ge 200 && "$deliver_code" -lt 300 ]]; then
      log "  Marked $notif_id as delivered"
    else
      err "  Failed to mark $notif_id as delivered (HTTP $deliver_code)"
    fi

    ((i++))
  done
}

# ─── URL Encoding ────────────────────────────────────────────────────────────

urlencode() {
  local string="$1"
  local strlen=${#string}
  local encoded=""
  local pos c o

  for ((pos = 0; pos < strlen; pos++)); do
    c=${string:$pos:1}
    case "$c" in
      [-_.~a-zA-Z0-9]) o="$c" ;;
      *) printf -v o '%%%02X' "'$c" ;;
    esac
    encoded+="$o"
  done
  echo "$encoded"
}

# ─── Graceful Shutdown ───────────────────────────────────────────────────────

RUNNING=true

shutdown_handler() {
  local signal="$1"
  log "Received $signal, shutting down gracefully..."
  RUNNING=false
}

trap 'shutdown_handler SIGTERM' SIGTERM
trap 'shutdown_handler SIGINT' SIGINT
trap 'release_lock' EXIT

# ─── Parse Arguments ────────────────────────────────────────────────────────

MODE="loop"
INTERVAL="$DEFAULT_INTERVAL"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --once)
      MODE="once"
      shift
      ;;
    --loop)
      MODE="loop"
      shift
      ;;
    --interval)
      [[ $# -lt 2 ]] && die "--interval requires a numeric argument"
      INTERVAL="$2"
      if ! [[ "$INTERVAL" =~ ^[0-9]+$ ]] || [[ "$INTERVAL" -lt 1 ]]; then
        die "--interval must be a positive integer (got: $INTERVAL)"
      fi
      shift 2
      ;;
    --help|-h)
      usage
      ;;
    *)
      die "Unknown argument: $1. Use --help for usage."
      ;;
  esac
done

# ─── Main ────────────────────────────────────────────────────────────────────

main() {
  check_deps

  # Ensure config directory exists
  mkdir -p "$CONFIG_DIR"

  load_config
  acquire_lock

  # Mask URL for logs (show protocol + first 8 chars of host)
  local masked_url
  masked_url=$(echo "$HTTP_URL" | sed 's|\(https\?://.\{8\}\)[^/]*|\1***|')

  log "=== VPS Notification Poller Starting ==="
  log "  Agent      : $AGENT_SLUG"
  log "  Project    : $PROJECT_ID"
  log "  HTTP URL   : ${masked_url}"
  log "  Auth       : ${MC_API_KEY:+API key configured}${MC_API_KEY:-not set (dev mode)}"
  log "  Mode       : $MODE"
  [[ "$MODE" == "loop" ]] && log "  Interval   : ${INTERVAL}s"
  log "  Log file   : $NOTIFICATION_LOG"
  log "  Lock file  : $LOCK_FILE"
  log "========================================="

  if [[ "$MODE" == "once" ]]; then
    poll
    log "Single poll complete. Exiting."
    exit 0
  fi

  # Loop mode
  while $RUNNING; do
    poll

    # Sleep in small increments so we can respond to signals promptly
    local remaining=$INTERVAL
    while [[ $remaining -gt 0 ]] && $RUNNING; do
      local sleep_chunk=$((remaining < 5 ? remaining : 5))
      sleep "$sleep_chunk"
      remaining=$((remaining - sleep_chunk))
    done
  done

  log "VPS Notification Poller stopped."
}

main
