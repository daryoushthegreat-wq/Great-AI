#!/bin/bash
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

claude plugin marketplace add typesafe-ai/skills
claude plugin install typesafe@typesafe-ai

# Install the project's plugins in cloud sessions. .claude/settings.json is the
# single source of truth: every marketplace there is added at its pinned ref
# ("owner/repo#sha"), then every enabled plugin is installed. A failure here is
# reported but does not stop the session from starting.
SETTINGS="${CLAUDE_PROJECT_DIR:-$(pwd)}/.claude/settings.json"
[ -f "$SETTINGS" ] || exit 0

node -e '
  const s = require(process.argv[1]);
  for (const m of Object.values(s.extraKnownMarketplaces || {})) {
    const src = m.source || {};
    if (src.source === "github") console.log("M " + src.repo + (src.ref ? "#" + src.ref : ""));
  }
  for (const [p, on] of Object.entries(s.enabledPlugins || {})) if (on) console.log("P " + p);
' "$SETTINGS" | while read -r kind target; do
  if [ "$kind" = M ]; then
    claude plugin marketplace add "$target" >/dev/null 2>&1 \
      || echo "session-start: could not add marketplace $target" >&2
  else
    claude plugin install "$target" >/dev/null 2>&1 \
      || echo "session-start: could not install plugin $target" >&2
  fi
done
