#!/usr/bin/env bash
# Compute the next release version from a bump kind (patch | minor | major).
#
# The base is the highest of the latest vX.Y.Z git tag and the version in
# src-tauri/tauri.conf.json, so the first automated release continues from the
# version already shipped to the Store (2.0.3) instead of restarting at 0.0.1.
#
# Usage: scripts/release/next-version.sh patch
# Prints "version=X.Y.Z" and "tag=vX.Y.Z"; appends them to $GITHUB_OUTPUT when set.
set -euo pipefail

BUMP="${1:-patch}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

LATEST_TAG=$(git -C "$ROOT" tag --list 'v*.*.*' --sort=-version:refname | head -1)
TAG_VERSION="${LATEST_TAG#v}"
CONF_VERSION=$(sed -n 's/^  "version": "\([^"]*\)".*/\1/p' "$ROOT/src-tauri/tauri.conf.json" | head -1)

BASE=$(printf '%s\n' "${TAG_VERSION:-0.0.0}" "${CONF_VERSION:-0.0.0}" | sort -V | tail -1)
if ! [[ "$BASE" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "Base version '$BASE' is not X.Y.Z" >&2
  exit 1
fi

IFS=. read -r MAJOR MINOR PATCH <<<"$BASE"
case "$BUMP" in
  major) MAJOR=$((MAJOR+1)); MINOR=0; PATCH=0 ;;
  minor) MINOR=$((MINOR+1)); PATCH=0 ;;
  patch) PATCH=$((PATCH+1)) ;;
  *) echo "Unknown bump '$BUMP' (expected patch, minor or major)" >&2; exit 1 ;;
esac
NEXT="${MAJOR}.${MINOR}.${PATCH}"

echo "Base: ${BASE} (latest tag: ${LATEST_TAG:-none}, tauri.conf.json: ${CONF_VERSION:-none})" >&2
echo "version=${NEXT}"
echo "tag=v${NEXT}"
if [ -n "${GITHUB_OUTPUT:-}" ]; then
  echo "version=${NEXT}" >> "$GITHUB_OUTPUT"
  echo "tag=v${NEXT}" >> "$GITHUB_OUTPUT"
fi
