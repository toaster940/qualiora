#!/bin/sh
set -eu
export PATH="$PATH:$HOME/.docker/bin:/Applications/Docker.app/Contents/Resources/bin"
docker compose version
docker info >/dev/null
export COMPOSE_PROJECT_NAME="qa-$(date +%Y%m%d%H%M%S)-$$"
out="artifacts/$COMPOSE_PROJECT_NAME"
mkdir -p "$out"
echo "QA project: $COMPOSE_PROJECT_NAME | Reports: $out/report/index.html"
docker compose config --quiet
docker compose build tests
cleanup() {
  docker compose logs --no-color > "$out/services.log" 2>&1 || true
  docker compose down --volumes || true
  docker image rm "$COMPOSE_PROJECT_NAME-qa:local" >/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT TERM
docker compose up --no-build --exit-code-from tests
