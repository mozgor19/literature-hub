#!/bin/sh
# Installs, starts and updates Literature Hub on this computer. Needs only Docker.
set -eu
cd "$(dirname "$0")"

if ! docker info >/dev/null 2>&1; then
  echo "Docker çalışmıyor. Docker Desktop'ı kurup açın, sonra yeniden deneyin: https://docs.docker.com/get-started/get-docker/"
  exit 1
fi
if [ ! -f .env ]; then
  docker run --rm -it --user "$(id -u):$(id -g)" -v "$PWD:/app" -w /app node:22-alpine node scripts/setup.mjs
fi
[ -f .env ] || exit 1

mkdir -p yedekler
echo "Uygulama hazırlanıyor. İlk seferde birkaç dakika sürer."
docker compose up -d --build --remove-orphans
echo
echo "Hazır: $(sed -n 's/^NEXTAUTH_URL=//p' .env)"
echo "İlk girişten sonra sağ üstteki menüden Kurulum durumu sayfasını açın ve ortak Drive'ı bağlayın."
