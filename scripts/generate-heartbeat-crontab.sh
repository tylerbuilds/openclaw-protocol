#!/usr/bin/env bash
set -euo pipefail

# ─── Mission Control: Generate Heartbeat Crontab ──────────────────────────────
# Generates staggered cron entries for all LOCAL agents in squad-roster.json
#
# This script creates a crontab file that:
#   1. Sends heartbeat pings to Convex HTTP API every 15 minutes per agent
#   2. Staggers the heartbeats using offsets from heartbeatSchedule
#   3. Includes daily standup at 09:00 AM
#   4. References the notification daemon (run via pm2)
#   5. Skips remote agents (isRemote=true or port=null)
#
# Usage:
#   cd /mnt/data/projects/moltbot-agent-ui/scripts
#   ./generate-heartbeat-crontab.sh > /tmp/mc-crontab.txt
#   crontab /tmp/mc-crontab.txt
#
# Or directly:
#   ./generate-heartbeat-crontab.sh | crontab -
#
# Prerequisites:
#   - squad-roster.json in same directory
#   - CONVEX_URL set in environment or in ../.env.local
#   - jq installed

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
  echo "# ERROR: CONVEX_URL not set. Set it via env var or in .env.local" >&2
  echo "# Example: CONVEX_URL=https://your-project.convex.cloud $0" >&2
  exit 1
fi

# Load MC_API_KEY
MC_API_KEY="${MC_API_KEY:-}"
if [[ -z "$MC_API_KEY" && -f "$SCRIPT_DIR/../.env.local" ]]; then
  MC_API_KEY=$(grep -oP 'MC_API_KEY=\K.*' "$SCRIPT_DIR/../.env.local" || true)
fi

# Derive HTTP API URL from Convex URL
# Convex URLs: https://xxx.convex.cloud → HTTP: https://xxx.convex.site
HTTP_URL="${CONVEX_URL/.convex.cloud/.convex.site}"

# ─── Validate roster file ─────────────────────────────────────────────────────
if [[ ! -f "$ROSTER_FILE" ]]; then
  echo "# ERROR: squad-roster.json not found at $ROSTER_FILE" >&2
  exit 1
fi

if ! command -v jq &> /dev/null; then
  echo "# ERROR: jq is not installed. Please install jq to run this script." >&2
  exit 1
fi

# ─── Read config ──────────────────────────────────────────────────────────────
INTERVAL_MINUTES=$(jq -r '.heartbeatSchedule.intervalMinutes' "$ROSTER_FILE")
PROJECT_ID=$(jq -r '.projectId' "$ROSTER_FILE")

# ─── Generate crontab header ──────────────────────────────────────────────────
cat <<EOF
# === Mission Control Heartbeat Schedule ===
# Generated on: $(date '+%Y-%m-%d %H:%M:%S')
# Interval: every $INTERVAL_MINUTES minutes, staggered per agent
# Convex HTTP API: $HTTP_URL
# Project: $PROJECT_ID
#
# To install: ./generate-heartbeat-crontab.sh | crontab -
# To view: crontab -l
# To remove: crontab -r

# === System Daemons ===
# Notification daemon (pm2): pm2 start /mnt/data/projects/moltbot-agent-ui/scripts/notification-daemon.ecosystem.config.cjs

# === Daily Standup ===
# Runs daily at 09:00 AM
0 9 * * * /mnt/data/projects/moltbot/scripts/daily-standup.sh >> /tmp/mc-standup.log 2>&1

# === Agent Heartbeats ===
# Each agent sends heartbeat every $INTERVAL_MINUTES minutes at staggered offsets
EOF

# ─── Generate heartbeat entries ───────────────────────────────────────────────
jq -c '.agents[]' "$ROSTER_FILE" | while IFS= read -r agent; do
  slug=$(echo "$agent" | jq -r '.slug')
  name=$(echo "$agent" | jq -r '.name')
  is_remote=$(echo "$agent" | jq -r '.isRemote')
  port=$(echo "$agent" | jq -r '.port')

  # Skip remote agents or agents without a port
  if [[ "$is_remote" == "true" ]] || [[ "$port" == "null" ]]; then
    echo "# Skipping $name ($slug) — remote=$is_remote port=$port"
    continue
  fi

  # Get offset for this agent
  offset=$(jq -r ".heartbeatSchedule.offsets.\"$slug\" // 0" "$ROSTER_FILE")

  # Calculate cron minute values
  # For 15-minute interval with offset:
  # offset=0 → 0,15,30,45
  # offset=2 → 2,17,32,47
  # offset=4 → 4,19,34,49
  # etc.

  minute_values=""
  for base_minute in $(seq 0 $INTERVAL_MINUTES $((60 - INTERVAL_MINUTES))); do
    cron_minute=$((base_minute + offset))
    if [[ -z "$minute_values" ]]; then
      minute_values="$cron_minute"
    else
      minute_values="$minute_values,$cron_minute"
    fi
  done

  # Generate curl command for heartbeat
  auth_header=""
  if [[ -n "$MC_API_KEY" ]]; then
    auth_header=" -H 'Authorization: Bearer $MC_API_KEY'"
  fi
  curl_cmd="curl -sf -X POST '$HTTP_URL/api/agents/heartbeat' -H 'Content-Type: application/json'${auth_header} -d '{\"agentId\":\"$slug\",\"status\":\"idle\"}' > /dev/null 2>&1"

  # Output cron entry
  echo "$minute_values * * * * $curl_cmd # $name (offset +$offset)"
done

# ─── Footer ───────────────────────────────────────────────────────────────────
cat <<EOF

# === End of Mission Control Heartbeat Schedule ===
# To verify agents are receiving heartbeats, check Convex dashboard or:
# curl -s '$HTTP_URL/api/tasks?projectId=$PROJECT_ID'
EOF
