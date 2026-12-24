# Helpers for staging and atomically selecting website API release artifacts.
# Sourced by scripts/deploy.sh and the rollback test.

stage_api_release() {
  local root="$1"
  local state_dir="$2"
  local release_id="$3"
  local release_root="$state_dir/releases/$release_id"
  local release_api="$release_root/apps/api"

  rm -rf "$release_root"
  install -d -m 755 "$release_api"
  if command -v rsync >/dev/null 2>&1; then
    rsync -a \
      --exclude='.env' \
      --exclude='node_modules' \
      --exclude='logs' \
      --exclude='uploads' \
      "$root/apps/api/" "$release_api/"
  else
    cp -a "$root/apps/api/." "$release_api/"
    rm -rf "$release_api/.env" "$release_api/node_modules" "$release_api/logs" "$release_api/uploads"
  fi

  install -d -m 755 "$root/apps/api/uploads"
  ln -sfn "$root/node_modules" "$release_root/node_modules"
  ln -sfn "$root/apps/api/uploads" "$release_api/uploads"
  printf '%s\n' "$release_api"
}

activate_api_release() {
  local state_dir="$1"
  local release_api="$2"
  local link="$state_dir/current-api"
  local next="$state_dir/.current-api.$$"

  ln -sfn "$release_api" "$next"
  mv -Tf "$next" "$link"
}

current_api_release() {
  local state_dir="$1"
  local link="$state_dir/current-api"
  if [ -L "$link" ]; then
    readlink -f "$link" 2>/dev/null || true
  fi
}
