#!/bin/bash
# Starts the local HTTP service used by the remove-ai-marks skill
# (vendored from github.com/guillaumemeyer/watermarks-remover, MIT).
# Non-blocking and idempotent: never fails session startup.
set -u
V="$CLAUDE_PROJECT_DIR/.claude/vendor/watermarks-remover"
PORT="${WATERMARKS_PORT:-8765}"
LOG="${TMPDIR:-/tmp}/watermarks-service.log"

command -v python3 >/dev/null 2>&1 || exit 0

# Optional file-metadata tools, installed in the background on cloud sessions only.
if [ "${CLAUDE_CODE_REMOTE:-}" = "true" ] && command -v apt-get >/dev/null 2>&1; then
  if ! command -v exiftool >/dev/null || ! command -v qpdf >/dev/null || ! command -v gs >/dev/null; then
    (apt-get install -y -qq libimage-exiftool-perl qpdf ghostscript >/dev/null 2>&1 \
      || { apt-get update -qq >/dev/null 2>&1 && apt-get install -y -qq libimage-exiftool-perl qpdf ghostscript >/dev/null 2>&1; }) &
  fi
fi

if curl -s -o /dev/null --max-time 2 "http://127.0.0.1:$PORT/health"; then
  exit 0
fi
cd "$V" && nohup python3 service/scripts/server.py --host 127.0.0.1 --port "$PORT" >"$LOG" 2>&1 &
exit 0
