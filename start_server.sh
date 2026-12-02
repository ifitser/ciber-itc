#!/usr/bin/env sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
exec "${PHP_BINARY:-php}" -S "${CIBER_HOST:-127.0.0.1}:${CIBER_PORT:-3000}" -t "$ROOT/server-php/public" "$ROOT/server-php/router.php"
