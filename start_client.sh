#!/bin/bash
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR/client"
echo "==================================================="
echo "  INICIANDO CLIENTE KIOSK CIBER 2.0 (LINUX x MAC)  "
echo "==================================================="
npm start -- "$@"
