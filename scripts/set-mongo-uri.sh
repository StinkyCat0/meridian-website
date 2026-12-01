#!/usr/bin/env bash
# Securely set MONGO_URI in apps/api/.env without echoing it or writing it to
# shell history. Usage: scripts/set-mongo-uri.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${ENV_FILE:-$ROOT/apps/api/.env}"

if [ ! -f "$ENV_FILE" ]; then
  echo "error: $ENV_FILE does not exist" >&2
  exit 1
fi

printf 'MongoDB URI (input hidden): '
IFS= read -r -s MONGO_URI
printf '\n'

case "$MONGO_URI" in
  mongodb://* | mongodb+srv://*) ;;
  *)
    echo "error: URI must start with mongodb:// or mongodb+srv://" >&2
    exit 1
    ;;
esac

TMP="$(mktemp "$ENV_FILE.XXXXXX")"
trap 'rm -f "$TMP"' EXIT

# Preserve every other line; replace only the MONGO_URI assignment.
grep -v '^[[:space:]]*MONGO_URI=' "$ENV_FILE" >"$TMP" || true
printf 'MONGO_URI=%s\n' "$MONGO_URI" >>"$TMP"
chmod 600 "$TMP"
mv "$TMP" "$ENV_FILE"
chmod 600 "$ENV_FILE"
trap - EXIT
unset MONGO_URI

echo "MONGO_URI updated in $ENV_FILE (mode 600)."
