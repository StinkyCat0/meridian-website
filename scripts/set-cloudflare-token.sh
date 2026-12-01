#!/usr/bin/env bash
# Store a Cloudflare DNS-edit token locally without echoing it or writing shell
# history. The token is only used by scripts/add-crm-dns.mjs.
set -euo pipefail

OUT="${CLOUDFLARE_TOKEN_FILE:-$HOME/.cloudflare-dns-token}"

printf 'Cloudflare API token (input hidden): '
IFS= read -r -s TOKEN
printf '\n'

if [ "${#TOKEN}" -lt 20 ]; then
  echo "error: token is too short" >&2
  unset TOKEN
  exit 1
fi

umask 077
TMP="$(mktemp "$OUT.XXXXXX")"
trap 'rm -f "$TMP"' EXIT
printf '%s\n' "$TOKEN" >"$TMP"
chmod 600 "$TMP"
mv "$TMP" "$OUT"
chmod 600 "$OUT"
trap - EXIT
unset TOKEN

echo "Cloudflare token stored in $OUT (mode 600)."
