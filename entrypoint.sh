#!/bin/sh
set -eu
if [ ! -e /app/dist/config/config.json ]; then
  cp -n /app/public/config/config.json /app/dist/config/config.json
fi
exec node /app/server.mjs
