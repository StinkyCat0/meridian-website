#!/usr/bin/env bash
# Controlled, non-production test for API release staging and rollback.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$ROOT/scripts/lib/api-release.sh"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
install -d "$TMP/apps/api" "$TMP/node_modules" "$TMP/state"

echo "console.log('old-release')" > "$TMP/apps/api/server.js"
OLD_RELEASE="$(stage_api_release "$TMP" "$TMP/state" "release-old")"

echo "console.log('new-release')" > "$TMP/apps/api/server.js"
NEW_RELEASE="$(stage_api_release "$TMP" "$TMP/state" "release-new")"

activate_api_release "$TMP/state" "$OLD_RELEASE"
[ "$(readlink -f "$TMP/state/current-api")" = "$OLD_RELEASE" ]
[ "$(node "$TMP/state/current-api/server.js")" = "old-release" ]

activate_api_release "$TMP/state" "$NEW_RELEASE"
[ "$(readlink -f "$TMP/state/current-api")" = "$NEW_RELEASE" ]
[ "$(node "$TMP/state/current-api/server.js")" = "new-release" ]

activate_api_release "$TMP/state" "$OLD_RELEASE"
[ "$(readlink -f "$TMP/state/current-api")" = "$OLD_RELEASE" ]
[ "$(node "$TMP/state/current-api/server.js")" = "old-release" ]

echo "API release staging and rollback test passed."
