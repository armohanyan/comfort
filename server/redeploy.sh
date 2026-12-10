#!/usr/bin/env bash
set -euo pipefail

# Production redeploy for comfort-api.
# Run on the VPS:
#   bash server/redeploy.sh
# Or from your machine (SSH key/agent required):
#   DEPLOY_HOST=your.server.ip bash server/redeploy.sh

DEPLOY_USER="${DEPLOY_USER:-root}"
DEPLOY_PATH="${DEPLOY_PATH:-/var/www/comfort.am}"
PM2_APP="${PM2_APP:-comfort-api}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:4000/api/health}"

run_on_server() {
  echo "== repo status =="
  git status --short || true

  echo "== pull latest =="
  git pull --ff-only

  echo "== api install/build =="
  # Build tools (tsc, sequelize-cli) live in devDependencies; include them
  # even when NODE_ENV=production.
  npm --prefix server ci --include=dev
  npm --prefix server run build

  echo "== migrate =="
  npm --prefix server run db:migrate

  echo "== restart pm2 =="
  pm2 restart "${PM2_APP}" --update-env

  echo "== pm2 list =="
  pm2 list

  echo "== health check =="
  curl -sS -o /dev/null -w "api:%{http_code}\n" "${HEALTH_URL}" || true
}

if [[ -n "${DEPLOY_HOST:-}" ]]; then
  echo "Starting redeploy on ${DEPLOY_USER}@${DEPLOY_HOST}:${DEPLOY_PATH}"
  echo "Note: SSH auth must be configured (key/agent)."
  ssh "${DEPLOY_USER}@${DEPLOY_HOST}" "bash -lc '
set -euo pipefail
cd \"${DEPLOY_PATH}\"
export PM2_APP=\"${PM2_APP}\"
export HEALTH_URL=\"${HEALTH_URL}\"
bash server/redeploy.sh
'"
  echo "Redeploy completed."
  exit 0
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${ROOT_DIR}"

echo "Starting redeploy in ${ROOT_DIR}"
run_on_server
echo "Redeploy completed."
