#!/usr/bin/env bash
# Stamp a release version into src-tauri/tauri.conf.json (bundle version, NSIS installer
# name) and src-tauri/Cargo.toml (the exe's FileVersion/ProductVersion resource).
# Run in CI only: the release version lives in the git tag and these files are not
# bumped by a commit (same as PDF Rider).
#
# Usage: scripts/release/set-version.sh 2.0.4
set -euo pipefail

VERSION="${1:?usage: set-version.sh X.Y.Z}"
if ! [[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "Version '$VERSION' is not X.Y.Z (the Store needs a numeric version)" >&2
  exit 1
fi
TAURI_DIR="$(cd "$(dirname "$0")/../.." && pwd)/src-tauri"
CONF="$TAURI_DIR/tauri.conf.json"
CARGO="$TAURI_DIR/Cargo.toml"

sed -i "0,/^  \"version\": \"[^\"]*\"/s//  \"version\": \"${VERSION}\"/" "$CONF"
grep -q "^  \"version\": \"${VERSION}\"" "$CONF" || { echo "Failed to set version in $CONF" >&2; exit 1; }

# First `version = ` line is the [package] one
sed -i "0,/^version = \"[^\"]*\"/s//version = \"${VERSION}\"/" "$CARGO"
grep -q "^version = \"${VERSION}\"" "$CARGO" || { echo "Failed to set version in $CARGO" >&2; exit 1; }

echo "Version set to ${VERSION} in tauri.conf.json and Cargo.toml"
