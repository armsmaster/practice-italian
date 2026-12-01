#!/usr/bin/env sh
# Run on the server, in the folder with docker-compose.prod.yml (and optional .env):
# pulls the latest published image and restarts the container.
set -eu
cd "$(dirname "$0")/.." 2>/dev/null || true
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
docker image prune -f >/dev/null
docker compose -f docker-compose.prod.yml ps
