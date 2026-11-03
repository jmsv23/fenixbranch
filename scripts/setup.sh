#!/usr/bin/env bash
# One-command setup for the local Neon-style branching environment.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "==> Checking Docker"
command -v docker >/dev/null 2>&1 || { echo "docker not found on PATH"; exit 1; }
docker info >/dev/null 2>&1 || { echo "Docker daemon not reachable — is Docker running?"; exit 1; }

echo "==> Preparing .env"
if [[ ! -f .env ]]; then
  cp .env.example .env
  echo "    created .env from .env.example"
fi
# shellcheck disable=SC1091
set -a; source .env; set +a
: "${NEON_IMAGE_TAG:?NEON_IMAGE_TAG must be set in .env}"
NEON_API_PORT="${NEON_API_PORT:-4000}"
NEON_PROXY_PORT="${NEON_PROXY_PORT:-5432}"

echo "==> Pulling pinned images (tag ${NEON_IMAGE_TAG})"
docker pull "neondatabase/neon:${NEON_IMAGE_TAG}"
docker pull "neondatabase/compute-node-v16:${NEON_IMAGE_TAG}"
docker pull traefik:v3.1
docker pull postgres:16   # used for seeding + a client

echo "==> Generating TLS cert"
bash scripts/gen-cert.sh

echo "==> Installing control-plane deps"
bun install

echo "==> Bringing the stack up"
docker compose up -d --build

echo "==> Waiting for the control-plane API on 127.0.0.1:${NEON_API_PORT}"
for i in $(seq 1 60); do
  if curl -fsS "http://127.0.0.1:${NEON_API_PORT}/health" >/dev/null 2>&1; then
    echo "    API healthy"
    break
  fi
  [[ $i -eq 60 ]] && { echo "API did not come up in time — see: docker compose logs controlplane"; exit 1; }
  sleep 2
done

cat <<EOF

✅ Local Neon branching environment is up.

Add this alias to your shell to use the CLI:

    alias fenixbranch="bun run $(pwd)/cli/src/fenixbranch.ts"

Next steps:
    fenixbranch init myapp                 # create a project (provisions main)
    fenixbranch branch myapp feature-x     # cut an isolated branch off main
    fenixbranch ls myapp                   # list branches + connection strings
    fenixbranch doctor                     # diagnose environment issues

Proxy (SNI) port: ${NEON_PROXY_PORT}   API: http://127.0.0.1:${NEON_API_PORT}
Full docs: docs-site/ (run: cd docs-site && bun run dev)
EOF
