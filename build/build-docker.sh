#!/bin/sh
# Même chose que build.ps1, depuis Linux / macOS / WSL.   CHROME=1 ./build/build-docker.sh
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
docker volume create chablais-build-cache >/dev/null
exec docker run --rm --privileged -v "$ROOT:/src" -v chablais-build-cache:/tmp/chablais-build/cache \
  -e CHROME="${CHROME:-0}" debian:bookworm bash /src/build/build.sh
