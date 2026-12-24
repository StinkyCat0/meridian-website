#!/usr/bin/env bash
# Build the web app, publish it to the nginx document root, and reload the API.
#
# Usage:
#   WEB_ROOT=/usr/share/nginx/meridianstudios.org npm run deploy
#
# Environment:
#   WEB_ROOT               nginx document root
#                          (default: /usr/share/nginx/meridianstudios.org)
#   PM2_NAME               PM2 process name (default: meridian-backend)
#   PORT                   API port used by the health check (default: 2000)
#   NGINX_CHECK_URL        local nginx check URL (default: http://[::1]/)
#   WEB_HOST               Host header served by nginx (default: meridianstudios.org)
#   MERIDIAN_WEBSITE_STATE_DIR  deploy state directory (default: /home/ssourin/meridian-website-data)
#   ALLOW_CUSTOM_WEB_ROOT  set to 1 to allow a WEB_ROOT without "meridianstudios"
#   ALLOW_NON_MAIN         set to 1 to deploy a non-main branch intentionally
#   DEPLOY_LOCK            deploy lock path
#                          (default: /home/ssourin/.meridian-website-deploy.lock)
#   MERIDIAN_CI_DEPLOY     set by the SSH gateway when it already holds the lock
#
# The API is managed by deploy/pm2/ecosystem.config.cjs. If the live PM2
# process still points at the pre-monorepo script, this script recreates it from
# that config after the syntax checks pass.
#
# Invoked by the restricted GitHub Actions SSH gateway and usable manually as
# a fallback. nginx is the only public listener; this script never edits nginx
# config and never invokes sudo.
set -euo pipefail
# Some automation shells export a lowercase `uid`; PM2 forwards it to
# child_process.spawn, whose options.uid must be numeric.
unset uid
# Vite/npm inherit the caller's umask; never publish unreadable files.
umask 022

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
source "$ROOT/scripts/lib/api-release.sh"

BRANCH="$(git symbolic-ref --short -q HEAD || true)"
if [ "${ALLOW_NON_MAIN:-0}" != "1" ] && [ "$BRANCH" != "main" ]; then
  echo "error: refusing to deploy branch '${BRANCH:-detached}'; switch to main first" >&2
  exit 1
fi
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "error: tracked working tree changes are present; commit or stash before deploying" >&2
  exit 1
fi

if [ "${WEB_ROOT+x}" = "x" ] && [ -z "$WEB_ROOT" ]; then
  echo "error: WEB_ROOT is set but empty" >&2
  exit 1
fi
WEB_ROOT="${WEB_ROOT:-/usr/share/nginx/meridianstudios.org}"
WEB_ROOT="${WEB_ROOT%/}"

if [ -z "$WEB_ROOT" ] || [ "$WEB_ROOT" = "/" ]; then
  echo "error: refusing to deploy to the filesystem root" >&2
  exit 1
fi
if [ "${ALLOW_CUSTOM_WEB_ROOT:-0}" != "1" ] && [[ "$WEB_ROOT" != *meridianstudios* ]]; then
  echo "error: WEB_ROOT ($WEB_ROOT) does not look like the Meridian web root." >&2
  echo "       Set ALLOW_CUSTOM_WEB_ROOT=1 if this is intentional." >&2
  exit 1
fi

PM2_NAME="${PM2_NAME:-meridian-backend}"
API_PORT="${PORT:-2000}"
NGINX_CHECK_URL="${NGINX_CHECK_URL:-http://[::1]/}"
WEB_HOST="${WEB_HOST:-meridianstudios.org}"
STATE_DIR="${MERIDIAN_WEBSITE_STATE_DIR:-/home/ssourin/meridian-website-data}"
DEPLOY_LOCK="${DEPLOY_LOCK:-/home/ssourin/.meridian-website-deploy.lock}"
CURRENT_API="$STATE_DIR/current-api"
DIST="$ROOT/apps/web/dist"
STAGE=""
BACKUP=""
BACKUP_CREATED=0
METHOD="rsync"
SERVED_ASSET_TMP=""

cleanup() {
  if [ -n "$STAGE" ]; then
    rm -rf "$STAGE"
  fi
  if [ -n "$SERVED_ASSET_TMP" ]; then
    rm -f "$SERVED_ASSET_TMP"
  fi
}
trap cleanup EXIT

for cmd in node npm git curl flock ss sha256sum cmp readlink; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "error: $cmd is not installed" >&2
    exit 1
  fi
done
install -d -m 700 "$STATE_DIR"
if [ "${MERIDIAN_CI_DEPLOY:-0}" != "1" ]; then
  exec 9>"$DEPLOY_LOCK"
  flock -n 9 || {
    echo "error: another deployment is already running" >&2
    exit 1
  }
fi

# Dependency and build steps must not inherit production runtime secrets.
unset NODE_ENV PORT HOST TRUST_PROXY JWT_SECRET JWT_EXPIRES_IN BCRYPT_ROUNDS \
  MAX_LOGIN_ATTEMPTS LOCKOUT_DURATION_MS REQUIRE_EMAIL_VERIFICATION MONGO_URI \
  FRONTEND_URL PUBLIC_API_URL CHAT_UPLOAD_QUOTA_BYTES CHAT_UPLOAD_RETENTION_MS \
  CHAT_UPLOAD_CLEANUP_INTERVAL_MS EMAIL_ENABLED EMAIL_PROVIDER EMAIL_HOST \
  EMAIL_PORT EMAIL_SECURE EMAIL_USER EMAIL_APP_PASSWORD EMAIL_FROM EMAIL_FROM_NAME \
  CRM_INTAKE_URL CRM_INTAKE_SECRET CRM_TIMEOUT_MS CRM_URL STUDIO_API_TOKEN
LOCK_HASH="$(sha256sum package-lock.json | awk '{print $1}')"
LOCK_STATE="$STATE_DIR/.deploy-package-lock-sha256"
if [ ! -d node_modules ] || [ ! -f "$LOCK_STATE" ] || [ "$(cat "$LOCK_STATE" 2>/dev/null || true)" != "$LOCK_HASH" ]; then
  echo "==> Installing dependencies for package-lock.json"
  if ! npm ci --no-audit --no-fund; then
    echo "error: dependency installation failed; live services were not touched" >&2
    exit 1
  fi
  printf '%s\n' "$LOCK_HASH" > "$LOCK_STATE"
fi

echo "==> Linting web app"
if ! npm run lint; then
  echo "error: web lint failed; live services were not touched" >&2
  exit 1
fi

echo "==> Building web app"
if ! npm run build; then
  echo "error: web build failed; live services were not touched" >&2
  exit 1
fi

if [ ! -f "$DIST/index.html" ]; then
  echo "error: build did not produce $DIST/index.html" >&2
  exit 1
fi

STAGE="$(mktemp -d)"
cp -a "$DIST/." "$STAGE/"
chmod -R a+rX "$STAGE"
if [ ! -f "$STAGE/index.html" ]; then
  echo "error: staged build is missing index.html" >&2
  exit 1
fi
EXPECTED_ASSET="$(grep -oE 'assets/index-[^"]+\.js' "$STAGE/index.html" | head -1 || true)"
if [ -z "$EXPECTED_ASSET" ]; then
  echo "error: could not identify the built web entry asset" >&2
  exit 1
fi
if [ ! -f "$STAGE/$EXPECTED_ASSET" ]; then
  echo "error: staged entry asset $EXPECTED_ASSET is missing" >&2
  exit 1
fi

if ! command -v pm2 >/dev/null 2>&1; then
  echo "error: pm2 is not installed; refusing to skip API reload and health verification" >&2
  exit 1
fi
PM2_AVAILABLE=1
ECOSYSTEM="$ROOT/deploy/pm2/ecosystem.config.cjs"

read_pm2_state() {
  pm2 jlist 2>/dev/null | node -e '
    let raw = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => { raw += chunk; });
    process.stdin.on("end", () => {
      try {
        const proc = JSON.parse(raw).find((entry) => entry.name === process.argv[1]);
        if (!proc || !proc.pm2_env) return;
        process.stdout.write([
          proc.pm2_env.status || "",
          proc.pm2_env.pm_exec_path || "",
          proc.pm2_env.pm_cwd || "",
        ].join("\t"));
      } catch {
        // Leave output empty; the caller fails closed on missing PM2 state.
      }
    });
  ' "$1" || true
}

start_api_at() {
  local app_dir="$1"
  if pm2 describe "$PM2_NAME" >/dev/null 2>&1; then
    pm2 delete "$PM2_NAME" >/dev/null 2>&1 || true
  fi
  API_APP_DIR="$app_dir" DOTENV_CONFIG_PATH="$ROOT/apps/api/.env" \
    NODE_ENV=production HOST=127.0.0.1 PORT="$API_PORT" TRUST_PROXY=1 \
    pm2 start "$ECOSYSTEM" --only "$PM2_NAME" --env production
}

wait_for_health() {
  local healthy=0
  local body=""
  for _ in $(seq 1 20); do
    body="$(curl -sS --noproxy '*' -fsS --max-time 2 \
      "http://127.0.0.1:${API_PORT}/api/health" 2>/dev/null || true)"
    if printf '%s' "$body" | grep -q '"status":"ok"' &&
      printf '%s' "$body" | grep -q '"database":"up"'; then
      healthy=1
      break
    fi
    sleep 1
  done
  [ "$healthy" = "1" ]
}

rollback_api() {
  if [ -n "$PREVIOUS_APP_DIR" ] && [ -d "$PREVIOUS_APP_DIR" ]; then
    if [ -n "$PREVIOUS_API_RELEASE" ] && [ -d "$PREVIOUS_API_RELEASE" ]; then
      activate_api_release "$STATE_DIR" "$PREVIOUS_API_RELEASE"
    else
      rm -f "$CURRENT_API"
    fi
    echo "==> Restoring previous API artifact $PREVIOUS_APP_DIR" >&2
    if start_api_at "$PREVIOUS_APP_DIR" >/dev/null 2>&1 && wait_for_health; then
      echo "previous API artifact restored" >&2
    else
      echo "error: previous API artifact could not be restored; inspect pm2 logs" >&2
    fi
  else
    echo "error: no previous API artifact is available for rollback" >&2
  fi
}

echo "==> Checking API and PM2 config syntax"
if [ ! -f "$ECOSYSTEM" ]; then
  echo "error: PM2 ecosystem config not found at $ECOSYSTEM" >&2
  exit 1
fi
node --check "$ECOSYSTEM"

 TIMESTAMP="$(date +%Y%m%d-%H%M%S)"
TIMESTAMP_RELEASE="$(git rev-parse --short HEAD)"
PM2_STATE_BEFORE="$(read_pm2_state "$PM2_NAME")"
PREV_SCRIPT="$(printf '%s' "$PM2_STATE_BEFORE" | awk -F '\t' '{print $2}')"
PREV_CWD="$(printf '%s' "$PM2_STATE_BEFORE" | awk -F '\t' '{print $3}')"
PREVIOUS_API_RELEASE="$(current_api_release "$STATE_DIR")"
PREVIOUS_APP_DIR=""
if [ -n "$PREV_SCRIPT" ] && [ "$PREV_SCRIPT" = "$PREV_CWD/server.js" ]; then
  PREVIOUS_APP_DIR="$PREV_CWD"
fi
if [ -n "$PREVIOUS_API_RELEASE" ] && [ -d "$PREVIOUS_API_RELEASE" ]; then
  PREVIOUS_APP_DIR="$PREVIOUS_API_RELEASE"
fi

echo "==> Staging API release artifact"
RELEASE_API="$(stage_api_release "$ROOT" "$STATE_DIR" "${TIMESTAMP}-${TIMESTAMP_RELEASE}")"
EXPECTED_CWD="$RELEASE_API"
EXPECTED_SCRIPT="$RELEASE_API/server.js"
node --check "$EXPECTED_SCRIPT"

BACKUP="$WEB_ROOT.backup-$TIMESTAMP"
restore_web() {
  if [ "$BACKUP_CREATED" = "1" ] && [ -d "$BACKUP" ]; then
    if command -v rsync >/dev/null 2>&1; then
      rsync -a --delete "$BACKUP/" "$WEB_ROOT/" || true
    else
      rm -rf "$WEB_ROOT"
      mv "$BACKUP" "$WEB_ROOT" || true
    fi
    echo "restored previous web build from $BACKUP" >&2
  fi
}

echo "==> Publishing build to $WEB_ROOT"
install -d "$(dirname "$WEB_ROOT")"
if command -v rsync >/dev/null 2>&1; then
  if [ -d "$WEB_ROOT" ] && [ -n "$(ls -A "$WEB_ROOT" 2>/dev/null)" ]; then
    cp -a "$WEB_ROOT" "$BACKUP"
    BACKUP_CREATED=1
  fi
  install -d "$WEB_ROOT"
  # Never delete old hashed assets immediately: a browser or edge cache may
  # still hold the previous index.html. Copy new assets without deleting old.
  if ! rsync -a --delete --delay-updates --chmod=F644,D755 \
    --exclude='assets/***' "$STAGE/" "$WEB_ROOT/"; then
    echo "error: rsync failed; restoring previous web build" >&2
    restore_web
    exit 1
  fi
  if ! rsync -a --chmod=F644,D755 "$STAGE/assets/" "$WEB_ROOT/assets/"; then
    echo "error: asset sync failed; restoring previous web build" >&2
    restore_web
    exit 1
  fi
else
  echo "rsync not found; swapping directories instead"
  METHOD="swap"
  NEW_ROOT="$WEB_ROOT.new-$TIMESTAMP"
  rm -rf "$NEW_ROOT"
  install -d "$NEW_ROOT"
  cp -a "$STAGE/." "$NEW_ROOT/"
  if [ -d "$WEB_ROOT/assets" ]; then
    cp -a "$WEB_ROOT/assets/." "$NEW_ROOT/assets/"
  fi
  chmod -R a+rX "$NEW_ROOT"
  if [ -e "$WEB_ROOT" ]; then
    mv "$WEB_ROOT" "$BACKUP"
    BACKUP_CREATED=1
  fi
  if ! mv "$NEW_ROOT" "$WEB_ROOT"; then
    echo "error: directory swap failed; restoring the previous root" >&2
    if [ "$BACKUP_CREATED" = "1" ]; then
      mv "$BACKUP" "$WEB_ROOT"
    fi
    exit 1
  fi
fi

if [ "$PM2_AVAILABLE" = "1" ]; then
  activate_api_release "$STATE_DIR" "$RELEASE_API"
  echo "==> Starting PM2 process $PM2_NAME from API release $RELEASE_API"
  if ! start_api_at "$RELEASE_API"; then
    echo "error: PM2 start failed for API release $RELEASE_API" >&2
    restore_web
    rollback_api
    exit 1
  fi

  echo "==> Waiting for http://127.0.0.1:${API_PORT}/api/health"
  if ! wait_for_health; then
    echo "error: API health check did not return status ok/database up within 20s." >&2
    restore_web
    rollback_api
    echo "       Inspect with: pm2 logs '$PM2_NAME'" >&2
    exit 1
  fi

  echo "==> Verifying PM2 process state"
  PM2_STATE="$(read_pm2_state "$PM2_NAME")"
  AFTER_STATUS="$(printf '%s' "$PM2_STATE" | awk -F '\t' '{print $1}')"
  AFTER_SCRIPT="$(printf '%s' "$PM2_STATE" | awk -F '\t' '{print $2}')"
  AFTER_CWD="$(printf '%s' "$PM2_STATE" | awk -F '\t' '{print $3}')"
  if [ "$AFTER_STATUS" != "online" ] ||
    [ "$AFTER_SCRIPT" != "$EXPECTED_SCRIPT" ] ||
    [ "$AFTER_CWD" != "$EXPECTED_CWD" ]; then
    echo "error: PM2 process $PM2_NAME did not verify (status=${AFTER_STATUS:-missing}, script=${AFTER_SCRIPT:-missing}, cwd=${AFTER_CWD:-missing})" >&2
    restore_web
    rollback_api
    exit 1
  fi

  echo "==> Verifying API port ${API_PORT} is loopback-only"
  LISTENERS="$(ss -ltnH "( sport = :${API_PORT} )" 2>/dev/null || true)"
  if [ -z "$LISTENERS" ]; then
    echo "error: no listener found on API port ${API_PORT}" >&2
    restore_web
    rollback_api
    exit 1
  fi
  if printf '%s\n' "$LISTENERS" | awk '{print $4}' |
    grep -Ev '^(127\.0\.0\.1|\[::1\]):' >/dev/null; then
    echo "error: API port ${API_PORT} is not loopback-only:" >&2
    printf '%s\n' "$LISTENERS" >&2
    restore_web
    rollback_api
    exit 1
  fi

  if ! pm2 save >/dev/null 2>&1; then
    echo "warning: pm2 save failed; the process may not be restored after reboot" >&2
  fi
else
  echo "error: pm2 was not available; API reload and health verification did not run" >&2
  exit 1
fi

echo "==> Verifying nginx serves the built entry asset"
SERVED_HTML="$(curl --noproxy '*' -g -fsS --max-time 3 \
  -H "Host: ${WEB_HOST}" "$NGINX_CHECK_URL" 2>/dev/null || true)"
if ! printf '%s' "$SERVED_HTML" | grep -Fq "$EXPECTED_ASSET"; then
  echo "error: nginx did not serve the new entry asset $EXPECTED_ASSET" >&2
  restore_web
  exit 1
fi

echo "==> Verifying nginx serves the matching built asset"
SERVED_ASSET_TMP="$(mktemp)"
if ! curl --noproxy '*' -g -fsS --max-time 5 \
  -H "Host: ${WEB_HOST}" "${NGINX_CHECK_URL%/}/${EXPECTED_ASSET}" \
  -o "$SERVED_ASSET_TMP"; then
  echo "error: nginx did not return the new entry asset $EXPECTED_ASSET" >&2
  restore_web
  exit 1
fi
if ! cmp -s "$STAGE/$EXPECTED_ASSET" "$SERVED_ASSET_TMP"; then
  echo "error: served entry asset $EXPECTED_ASSET does not match the staged build" >&2
  restore_web
  exit 1
fi

echo
echo "Deployed web build to $WEB_ROOT"
if [ "$BACKUP_CREATED" = "1" ]; then
  echo "Backup retained at: $BACKUP"
  echo "Rollback:"
  if [ "$METHOD" = "swap" ]; then
    echo "  rm -rf '$WEB_ROOT' && mv '$BACKUP' '$WEB_ROOT'"
  else
    echo "  rsync -a --delete '$BACKUP/' '$WEB_ROOT/'"
  fi
  if [ -n "$PREVIOUS_API_RELEASE" ]; then
    echo "  API release pointer: ln -sfn '$PREVIOUS_API_RELEASE' '$CURRENT_API'"
    echo "  API rollback: API_APP_DIR='$PREVIOUS_API_RELEASE' DOTENV_CONFIG_PATH='$ROOT/apps/api/.env' \\"
    echo "    pm2 start '$ECOSYSTEM' --only '$PM2_NAME' --env production"
  fi
  echo "  # once the deploy is confirmed good: rm -rf '$BACKUP'"
else
  echo "No previous web root existed, so there is no web build to roll back to."
  echo "API release artifact: $RELEASE_API"
fi
