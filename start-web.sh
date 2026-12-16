#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

# Production web port — nginx proxies here. Do not use 3000.
WEB_PORT=3847
API_PORT=4871

export NODE_ENV=production
export PORT="${WEB_PORT}"
export WEB_PORT="${WEB_PORT}"
export API_PORT="${API_PORT}"
export API_URL="http://127.0.0.1:${API_PORT}/api"
export NEXT_PUBLIC_API_URL="/api"

# redeploy.sh alternates build folders and records the live one here (default .next).
NEXT_DIST_DIR="$(cat .next-active 2>/dev/null || echo .next)"
export NEXT_DIST_DIR

# PM2 on the VPS runs under an older nvm Node; Next.js 16 needs Node 22.
NODE_BIN="$(ls -d /root/.nvm/versions/node/v22.*/bin/node 2>/dev/null | sort -V | tail -1 || true)"
if [[ -z "${NODE_BIN}" ]]; then
  NODE_BIN="node"
fi

exec "${NODE_BIN}" node_modules/next/dist/bin/next start --port "${WEB_PORT}" --hostname 127.0.0.1
