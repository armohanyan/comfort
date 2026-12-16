#!/usr/bin/env bash
set -euo pipefail

# Redeploy Comfort on the VPS after pushing new code.
# Usage (on the server):
#   chmod +x redeploy.sh start-web.sh
#   ./redeploy.sh                      # SKIP_PULL=1 / SKIP_MIGRATE=1 to skip those steps
#
# The live site keeps running until everything is built. The frontend alternates
# between two build folders (.next-blue / .next-green); .next-active names the live
# one and start-web.sh serves it. Next.js records its build folder inside the build,
# so folders are switched by name, never renamed. The API builds into
# server/dist-build and replaces server/dist only after both builds succeed. If the
# site does not answer after the restart, the previous build is put back.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

WEB_PORT=3847
API_PORT=4871

echo "==> Redeploying Comfort from $ROOT_DIR (web port ${WEB_PORT})"

# Next.js 16 needs Node >= 20.9. nvm's default on this VPS is Node 18, which is also
# what PM2 runs under, so build with the newest installed Node 22 and keep the
# original PATH for PM2.
PM2_PATH="$PATH"
NODE22_BIN="$(ls -d "${NVM_DIR:-$HOME/.nvm}"/versions/node/v22.*/bin 2>/dev/null | sort -V | tail -1 || true)"
if [[ -n "${NODE22_BIN}" ]]; then
  export PATH="${NODE22_BIN}:${PATH}"
fi
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if (( NODE_MAJOR < 20 )); then
  echo "!! Node $(node -v) is too old to build Next.js 16: install Node 22 with nvm." >&2
  exit 1
fi
echo "==> Building with Node $(node -v)"

if [[ "${SKIP_PULL:-0}" != "1" ]]; then
  echo "==> Pulling latest code..."
  git pull --ff-only
fi

chmod +x redeploy.sh start-web.sh

echo "==> Installing dependencies..."
install_deps() {
  local dir="${1:-.}"
  local prefix_args=()
  if [[ "$dir" != "." ]]; then
    prefix_args=(--prefix "$dir")
  fi

  if ! npm ci "${prefix_args[@]}"; then
    echo "==> npm ci failed in ${dir}, falling back to npm install..."
    npm install "${prefix_args[@]}"
  fi
}

install_deps .
install_deps server

# npm sometimes skips the platform-specific optional packages that hold native
# binaries (https://github.com/npm/cli/issues/4828); the CSS build fails without them.
# Install any that do not load, at the version in package-lock.json.
ensure_native() {
  local module="$1" platform_pkg="$2"
  if node -e "require('${module}')" 2>/dev/null; then
    return
  fi
  local version
  version="$(node -p "require('./package-lock.json').packages['node_modules/${platform_pkg}']?.version ?? ''")"
  if [[ -z "$version" ]]; then
    echo "!! ${module} has no native binary and package-lock.json has no ${platform_pkg}" >&2
    exit 1
  fi
  echo "==> Installing missing native package ${platform_pkg}@${version}"
  npm install --no-save "${platform_pkg}@${version}"
  node -e "require('${module}')"
}
ensure_native @tailwindcss/oxide @tailwindcss/oxide-linux-x64-gnu
ensure_native lightningcss lightningcss-linux-x64-gnu

ACTIVE_DIR="$(cat .next-active 2>/dev/null || echo .next)"
if [[ "$ACTIVE_DIR" == ".next-blue" ]]; then NEW_DIR=".next-green"; else NEW_DIR=".next-blue"; fi

echo "==> Building frontend (into ${NEW_DIR}; live site stays on ${ACTIVE_DIR})..."
rm -rf "$NEW_DIR"
# next.config.ts bakes the /uploads rewrite target at build time; without these
# it falls back to port 4000, where nothing listens on this VPS.
NEXT_DIST_DIR="$NEW_DIR" API_PORT="${API_PORT}" API_URL="http://127.0.0.1:${API_PORT}/api" npm run build

echo "==> Building API (into server/dist-build)..."
rm -rf server/dist-build
(cd server && npx tsc --outDir dist-build)

if [[ "${SKIP_MIGRATE:-0}" != "1" ]]; then
  echo "==> Running database migrations..."
  npm run db:migrate --prefix server
fi

echo "==> Switching to the new build..."
echo "$NEW_DIR" > .next-active
rm -rf server/dist-prev
if [[ -d server/dist ]]; then mv server/dist server/dist-prev; fi
mv server/dist-build server/dist

restart_apps() {
  for app in comfort comfort-web comfort-api; do
    pm2 delete "$app" 2>/dev/null || true
  done
  # Port 3000 belongs to the old comfort.am site on this VPS: never kill it here.
  fuser -k "${WEB_PORT}/tcp" 2>/dev/null || true
  fuser -k "${API_PORT}/tcp" 2>/dev/null || true
  pm2 start ecosystem.config.cjs
  pm2 save
}

site_is_up() {
  local i
  for i in $(seq 1 30); do
    if curl -fsS -o /dev/null "http://127.0.0.1:${WEB_PORT}/am" \
      && curl -fsS -o /dev/null "http://127.0.0.1:${API_PORT}/api/categories"; then
      return 0
    fi
    sleep 3
  done
  return 1
}

echo "==> Restarting PM2 processes..."
export PATH="${PM2_PATH}"
restart_apps

if ! site_is_up; then
  echo "!! The site did not answer after the restart: putting the previous build back." >&2
  if [[ -d "$ACTIVE_DIR" && -d server/dist-prev ]]; then
    echo "$ACTIVE_DIR" > .next-active
    rm -rf server/dist-failed
    mv server/dist server/dist-failed && mv server/dist-prev server/dist
    restart_apps
    if site_is_up; then
      echo "!! Previous build restored (${ACTIVE_DIR}); the failed one is in ${NEW_DIR} and server/dist-failed." >&2
    fi
  fi
  pm2 logs comfort-web --lines 20 --nostream || true
  exit 1
fi

# The pre-blue/green .next folder is no longer needed once a later deploy has succeeded.
if [[ "$ACTIVE_DIR" != ".next" && -d .next ]]; then rm -rf .next; fi

echo "==> Redeploy complete (serving ${NEW_DIR})."
pm2 status
pm2 logs comfort-web --lines 5 --nostream
