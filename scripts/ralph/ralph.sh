#!/bin/bash
# Ralph Wiggum - Long-running AI agent loop with streaming support
# Usage: ./ralph.sh [max_iterations] [--claude|--amp]
#
# Supports:
#   --claude  Use Claude Code CLI with stream-json (default if `claude` found)
#   --amp     Use Amp CLI (default if `amp` found but not `claude`)
#   --docker  Use Claude Code in Docker sandbox (safest for AFK)

set -e

# Parse arguments
MAX_ITERATIONS=10
CLI_MODE=""
USE_DOCKER=false

for arg in "$@"; do
  case $arg in
    --claude)
      CLI_MODE="claude"
      shift
      ;;
    --amp)
      CLI_MODE="amp"
      shift
      ;;
    --docker)
      USE_DOCKER=true
      CLI_MODE="claude"
      shift
      ;;
    [0-9]*)
      MAX_ITERATIONS=$arg
      shift
      ;;
  esac
done

# Auto-detect CLI if not specified
if [ -z "$CLI_MODE" ]; then
  if command -v claude &> /dev/null; then
    CLI_MODE="claude"
  elif command -v amp &> /dev/null; then
    CLI_MODE="amp"
  else
    echo "Error: Neither 'claude' nor 'amp' CLI found in PATH"
    echo "Install Claude Code: https://docs.anthropic.com/claude-code"
    echo "Install Amp: https://ampcode.com"
    exit 1
  fi
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PRD_FILE="$SCRIPT_DIR/prd.json"
PROGRESS_FILE="$SCRIPT_DIR/progress.txt"
ARCHIVE_DIR="$SCRIPT_DIR/archive"
LAST_BRANCH_FILE="$SCRIPT_DIR/.last-branch"

# jq filters for Claude Code stream-json output
# Extract streaming text from assistant messages
STREAM_TEXT_FILTER='select(.type == "assistant").message.content[]? | select(.type == "text").text // empty | gsub("\n"; "\r\n") | . + "\r\n\n"'
# Extract final result for completion check
FINAL_RESULT_FILTER='select(.type == "result").result // empty'

# Archive previous run if branch changed
if [ -f "$PRD_FILE" ] && [ -f "$LAST_BRANCH_FILE" ]; then
  CURRENT_BRANCH=$(jq -r '.branchName // empty' "$PRD_FILE" 2>/dev/null || echo "")
  LAST_BRANCH=$(cat "$LAST_BRANCH_FILE" 2>/dev/null || echo "")

  if [ -n "$CURRENT_BRANCH" ] && [ -n "$LAST_BRANCH" ] && [ "$CURRENT_BRANCH" != "$LAST_BRANCH" ]; then
    # Archive the previous run
    DATE=$(date +%Y-%m-%d)
    # Strip "ralph/" prefix from branch name for folder
    FOLDER_NAME=$(echo "$LAST_BRANCH" | sed 's|^ralph/||')
    ARCHIVE_FOLDER="$ARCHIVE_DIR/$DATE-$FOLDER_NAME"

    echo "Archiving previous run: $LAST_BRANCH"
    mkdir -p "$ARCHIVE_FOLDER"
    [ -f "$PRD_FILE" ] && cp "$PRD_FILE" "$ARCHIVE_FOLDER/"
    [ -f "$PROGRESS_FILE" ] && cp "$PROGRESS_FILE" "$ARCHIVE_FOLDER/"
    echo "   Archived to: $ARCHIVE_FOLDER"

    # Reset progress file for new run
    echo "# Ralph Progress Log" > "$PROGRESS_FILE"
    echo "Started: $(date)" >> "$PROGRESS_FILE"
    echo "---" >> "$PROGRESS_FILE"
  fi
fi

# Track current branch
if [ -f "$PRD_FILE" ]; then
  CURRENT_BRANCH=$(jq -r '.branchName // empty' "$PRD_FILE" 2>/dev/null || echo "")
  if [ -n "$CURRENT_BRANCH" ]; then
    echo "$CURRENT_BRANCH" > "$LAST_BRANCH_FILE"
  fi
fi

# Initialize progress file if it doesn't exist
if [ ! -f "$PROGRESS_FILE" ]; then
  echo "# Ralph Progress Log" > "$PROGRESS_FILE"
  echo "Started: $(date)" >> "$PROGRESS_FILE"
  echo "---" >> "$PROGRESS_FILE"
fi

echo "Starting Ralph - Max iterations: $MAX_ITERATIONS (using $CLI_MODE)"
if [ "$USE_DOCKER" = true ]; then
  echo "Running in Docker sandbox for safety"
fi

for i in $(seq 1 $MAX_ITERATIONS); do
  echo ""
  echo "═══════════════════════════════════════════════════════"
  echo "  Ralph Iteration $i of $MAX_ITERATIONS"
  echo "═══════════════════════════════════════════════════════"

  PROMPT=$(cat "$SCRIPT_DIR/prompt.md")

  if [ "$CLI_MODE" = "claude" ]; then
    # Claude Code with stream-json for real-time visibility
    tmpfile=$(mktemp)
    trap "rm -f $tmpfile" EXIT

    if [ "$USE_DOCKER" = true ]; then
      # Docker sandbox mode (safest for AFK)
      docker sandbox run --credentials host claude \
        --dangerously-skip-permissions \
        --verbose \
        --print \
        --output-format stream-json \
        "$PROMPT" \
      | grep --line-buffered '^{' \
      | tee "$tmpfile" \
      | jq --unbuffered -rj "$STREAM_TEXT_FILTER" || true
    else
      # Direct Claude Code execution
      claude \
        --dangerously-skip-permissions \
        --verbose \
        --print \
        --output-format stream-json \
        "$PROMPT" \
      | grep --line-buffered '^{' \
      | tee "$tmpfile" \
      | jq --unbuffered -rj "$STREAM_TEXT_FILTER" || true
    fi

    # Extract final result for completion check
    result=$(jq -r "$FINAL_RESULT_FILTER" "$tmpfile" 2>/dev/null || cat "$tmpfile")
    rm -f "$tmpfile"

  else
    # Amp CLI (original behavior with tee)
    result=$(echo "$PROMPT" | amp --dangerously-allow-all 2>&1 | tee /dev/stderr) || true
  fi

  # Check for completion signal
  if echo "$result" | grep -q "<promise>COMPLETE</promise>"; then
    echo ""
    echo "🎉 Ralph completed all tasks!"
    echo "Completed at iteration $i of $MAX_ITERATIONS"
    exit 0
  fi

  echo ""
  echo "Iteration $i complete. Continuing..."
  sleep 2
done

echo ""
echo "⚠️  Ralph reached max iterations ($MAX_ITERATIONS) without completing all tasks."
echo "Check $PROGRESS_FILE for status."
exit 1
