#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null; then echo "Сначала установите Node.js с https://nodejs.org и запустите этот файл снова."; read -r; exit 1; fi
[ -d node_modules ] || npm install --omit=dev --no-audit --no-fund || { read -r; exit 1; }
(sleep 5; open http://localhost:3000 2>/dev/null || xdg-open http://localhost:3000 2>/dev/null) &
node server/index.ts
