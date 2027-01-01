#!/usr/bin/env bash
# Runs on the server (sent by push.sh). Only touches /opt/colombus-gateway, its own container, its own nginx file and its own backup.
set -euo pipefail
HOST=$1; DIR=/opt/colombus-gateway; NAME=colombus-gateway; PORT=3600; IMG=node:22-alpine; BK=/var/backups/$NAME; ACME=/var/www/colombus-acme
CONF=/etc/nginx/sites-available/$NAME; cd "$DIR"
[ "$(df --output=avail -m / | tail -1)" -gt 1000 ] || { echo "Not enough free disk"; exit 1; }
mkdir -p data "$BK" "$ACME"; umask 077
if [ ! -f .env ]; then
  printf 'SECRET_KEY=%s\nBASE_URL=https://%s\nPORT=%s\nDATA_DIR=/data\nTRUST_PROXY=1\nSMTP_HOST=\nSMTP_PORT=465\nSMTP_USER=\nSMTP_PASS=\nMAIL_FROM=\n' "$(openssl rand -hex 32)" "$HOST" "$PORT" > .env
else sed -i "s#^BASE_URL=.*#BASE_URL=https://$HOST#" .env; fi
umask 022
# 1. unpack beside the running version, install, and test on this very server before switching
rm -rf app.new; mkdir app.new; tar xzf new.tar.gz -C app.new --no-same-owner; chown -R 1000:1000 app.new data "$BK" .env; chmod 700 data "$BK"; chmod 400 .env
docker run --rm --user 1000 -e HOME=/tmp --memory 700m -v "$DIR/app.new:/app" -w /app $IMG npm ci --omit=dev --no-audit --no-fund --loglevel=error
docker run --rm --user 1000 --memory 700m -v "$DIR/app.new:/app:ro" -w /app $IMG npm test > test.log 2>&1 || { tail -40 test.log; echo "Tests failed on the server. The old version keeps running."; rm -rf app.new; exit 1; }
grep -E '^(ℹ|#) (tests|pass|fail)' test.log | tr '\n' ' '; echo
# 2. switch
run() { docker rm -f $NAME >/dev/null 2>&1 || true
  docker run -d --name $NAME --restart unless-stopped --user 1000 --memory 512m --pids-limit 200 --cap-drop ALL --security-opt no-new-privileges --read-only --tmpfs /tmp \
    --log-opt max-size=10m --log-opt max-file=3 -p 127.0.0.1:$PORT:$PORT -v "$DIR/app:/app:ro" -v "$DIR/.env:/app/.env:ro" -v "$DIR/data:/data" -v "$BK:/backup" -w /app $IMG node --disable-warning=ExperimentalWarning --env-file=.env server.js >/dev/null; }
ok() { for _ in $(seq 20); do curl -fsS -m 3 http://127.0.0.1:$PORT/health >/dev/null 2>&1 && return 0; sleep 1; done; return 1; }
touch app.new/.env; rm -rf app.old; [ -d app ] && mv app app.old; mv app.new app; run
if ! ok; then docker logs --tail 30 $NAME; [ -d app.old ] && { rm -rf app; mv app.old app; run; echo "The new version did not start. The old one is back."; }; exit 1; fi
# 3. nginx and the certificate
write() { { echo "# Colombus UPI Gateway, written by deploy/server.sh"
  echo "server { listen 80; listen [::]:80; server_name $HOST; location ^~ /.well-known/acme-challenge/ { root $ACME; } location / { return 301 https://\$host\$request_uri; } }"
  [ "$1" = https ] && cat <<NGX
server { listen 443 ssl http2; listen [::]:443 ssl http2; server_name $HOST; server_tokens off; client_max_body_size 5m;
  ssl_certificate /etc/letsencrypt/live/$HOST/fullchain.pem; ssl_certificate_key /etc/letsencrypt/live/$HOST/privkey.pem; ssl_protocols TLSv1.2 TLSv1.3; ssl_session_cache shared:colombus:5m;
  gzip on; gzip_vary on; gzip_proxied any; gzip_min_length 600; gzip_types text/css text/javascript application/javascript application/json image/svg+xml text/markdown text/plain;
$(case $HOST in *.sslip.io) echo '  add_header X-Robots-Tag "noindex" always;   # a temporary address: search engines wait for the real domain';; esac)
  proxy_http_version 1.1; proxy_set_header Host \$host; proxy_set_header X-Forwarded-For \$remote_addr; proxy_set_header X-Forwarded-Proto https; proxy_read_timeout 60s;
  location / { proxy_pass http://127.0.0.1:$PORT; }
}
NGX
  true; } > "$CONF.new"; [ -f "$CONF" ] && cp "$CONF" "$CONF.before"; mv "$CONF.new" "$CONF"; ln -sfn "$CONF" /etc/nginx/sites-enabled/$NAME
  if ! nginx -t 2>"$DIR/nginx.log"; then cat "$DIR/nginx.log"; if [ -f "$CONF.before" ]; then mv "$CONF.before" "$CONF"; else rm -f "/etc/nginx/sites-enabled/$NAME"; fi; echo "nginx refused the settings; the ones before are back"; exit 1; fi
  systemctl reload nginx; }
if [ ! -s "/etc/letsencrypt/live/$HOST/fullchain.pem" ]; then write http; certbot certonly --webroot -w "$ACME" -d "$HOST" --non-interactive --agree-tos --register-unsafely-without-email --deploy-hook "systemctl reload nginx" 2>&1 | tail -3; fi
write https
# 4. a copy every night, 14 days (the .env too, because the saved keys cannot be read without it)
cat > /etc/cron.d/$NAME <<CRON
20 21 * * * root docker exec $NAME node --env-file=.env scripts/backup.js /backup >> $DIR/backup.log 2>&1; install -m 600 $DIR/.env $BK/env.copy
CRON
rm -f new.tar.gz; echo "live: https://$HOST/"
