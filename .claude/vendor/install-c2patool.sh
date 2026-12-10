#!/bin/bash
# Installs c2patool (official release from github.com/contentauth/c2pa-rs)
# to /usr/local/bin. Used by the remove-ai-marks service for C2PA metadata.
set -euo pipefail

if command -v c2patool >/dev/null 2>&1; then
  c2patool --version
  exit 0
fi

case "$(uname -s)-$(uname -m)" in
  Linux-x86_64) PATTERN='x86_64-unknown-linux' ;;
  Linux-aarch64) PATTERN='aarch64-unknown-linux' ;;
  *) echo "Unsupported platform: $(uname -s)-$(uname -m)" >&2; exit 1 ;;
esac

URL=$(curl -fsSL 'https://api.github.com/repos/contentauth/c2pa-rs/releases?per_page=30' \
  | python3 -c "
import json, sys
for r in json.load(sys.stdin):
    if r['tag_name'].startswith('c2patool'):
        for a in r['assets']:
            if '$PATTERN' in a['name'] and a['name'].endswith('.tar.gz'):
                print(a['browser_download_url']); sys.exit(0)
")
[ -n "$URL" ] || { echo "No c2patool release found for $PATTERN" >&2; exit 1; }

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
curl -fsSL "$URL" -o "$TMP/c2patool.tar.gz"
tar -xzf "$TMP/c2patool.tar.gz" -C "$TMP"
BIN=$(find "$TMP" -type f -name c2patool | head -1)
[ -n "$BIN" ] || { echo "c2patool binary not found in archive" >&2; exit 1; }
install -m 755 "$BIN" /usr/local/bin/c2patool
c2patool --version
