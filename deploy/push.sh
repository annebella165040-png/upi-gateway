#!/usr/bin/env bash
# Puts the gateway live, next to the other projects on the server. Run in Git Bash from anywhere:  bash deploy/push.sh
#   GW_HOST=pay.example.com bash deploy/push.sh    a new address (point its DNS to the server first); it is remembered
# The server keeps its own .env and data; this script never sends or overwrites them.
set -euo pipefail
IP=${GW_IP:-64.247.190.40}; SSH="ssh -o BatchMode=yes -o ConnectTimeout=15 root@$IP"
cd "$(dirname "$0")/.."
npm test >/tmp/gw-test.log 2>&1 || { tail -40 /tmp/gw-test.log; echo "Tests failed. Nothing was sent."; exit 1; }
tar czf - package.json package-lock.json server.js src public views scripts sdk-src test | $SSH 'mkdir -p /opt/colombus-gateway && cat > /opt/colombus-gateway/new.tar.gz'
$SSH 'cat > /opt/colombus-gateway/server.sh' < deploy/server.sh
$SSH "bash /opt/colombus-gateway/server.sh '${GW_HOST:-}' colombus.$IP.sslip.io $IP"
