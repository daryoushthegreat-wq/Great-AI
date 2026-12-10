#!/bin/bash
# Installs c2patool (github.com/contentauth/c2pa-rs) to /usr/local/bin.
# Used by the remove-ai-marks service for C2PA metadata.
# Builds from crates.io with cargo (about 5 minutes): cloud sessions can reach
# crates.io but not GitHub release downloads of other repositories.
set -euo pipefail

if command -v c2patool >/dev/null 2>&1; then
  c2patool --version
  exit 0
fi

command -v cargo >/dev/null 2>&1 || { echo "cargo not found: install Rust (https://rustup.rs) first" >&2; exit 1; }
cargo install c2patool --locked --root /usr/local
c2patool --version
