#!/bin/bash
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

# Plugins come only from this repo's own marketplace (.claude-plugin/marketplace.json),
# where each one is pinned to a reviewed commit sha. Do not add marketplaces that
# track an author's default branch here: that installs whatever they last pushed.
claude plugin marketplace add "$CLAUDE_PROJECT_DIR"
claude plugin install typesafe@great-ai
claude plugin install automation-recommender@great-ai
