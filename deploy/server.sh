#!/usr/bin/env bash
# Runs on the server (sent by push.sh). Only touches /opt/colombus-gateway, its own container, its own nginx file and its own backup.
set -euo pipefail
DIR=/opt/colombus-gateway; NAME=colombus-gateway; PORT=3600; IMG=node:22-alpine; BK=/var/backups/$NAME; ACME=/var/www/colombus-acme
CONF=/etc/nginx/sites-available/$NAME; cd "$DIR"
# the address: the one asked for, else the one it has now, else the address for a first install
NOW=$(sed -n 's#^BASE_URL=https\{0,1\}://\([^/:]*\).*#\1#p' .env 2>/dev/null || true); HOST=${1:-${NOW:-$2}}; IP=$3
[ "$(df --output=avail -m / | tail -1)" -gt 1000 ] || { echo "Not enough free disk"; exit 1; }
mkdir -p data "$BK" "$ACME"; umask 077
# 0. a new address: it must point here and get its certificate before anything else changes
here() { { getent ahostsv4 "$1." | awk '{print $1}'; for r in 9.9.9.9 208.67.222.222 1.1.1.1; do dig +short +time=3 +tries=1 A "$1." "@$r" 2>/dev/null; done; true; } | grep -xF "$IP" >/dev/null; }   # more than one, because one may still remember an old answer
cert() { [ -s "/etc/letsencrypt/live/$1/fullchain.pem" ]; }
getcert() { cert "$1" && return 0
  printf 'server { listen 80; listen [::]:80; server_name %s; location ^~ /.well-known/acme-challenge/ { root %s; } location / { return 404; } }\n' "$1" "$ACME" > "/etc/nginx/sites-enabled/$NAME-new"; chmod 644 "/etc/nginx/sites-enabled/$NAME-new"
  nginx -t 2>"$DIR/nginx.log" && systemctl reload nginx && sleep 1 && certbot certonly --webroot -w "$ACME" -d "$1" --non-interactive --agree-tos --register-unsafely-without-email --deploy-hook "systemctl reload nginx" 2>&1 | tail -3
  rm -f "/etc/nginx/sites-enabled/$NAME-new"; systemctl reload nginx; cert "$1"; }
chmod 755 "$ACME"
if [ "$HOST" != "$NOW" ]; then
  here "$HOST" || { echo "$HOST does not point to $IP yet. Nothing was changed."; exit 1; }
  getcert "$HOST" || { echo "No certificate for $HOST. Nothing was changed."; exit 1; }
fi
case $HOST in *.sslip.io|www.*) WWW=;; *) WWW=www.$HOST; { here "$WWW" && getcert "$WWW"; } || { echo "$WWW is left out: it does not point here."; WWW=; };; esac
if [ ! -f .env ]; then
  printf 'SECRET_KEY=%s\nBASE_URL=https://%s\nPORT=%s\nDATA_DIR=/data\nTRUST_PROXY=1\nSMTP_HOST=\nSMTP_PORT=465\nSMTP_USER=\nSMTP_PASS=\nMAIL_FROM=\n' "$(openssl rand -hex 32)" "$HOST" "$PORT" > .env
elif [ "$HOST" != "$NOW" ]; then cp -p .env .env.before; sed -i "s#^BASE_URL=.*#BASE_URL=https://$HOST#" .env; fi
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
# 3. nginx. Earlier addresses keep answering the API and the alert links; their pages move to the new address.
touch hosts.before; { cat hosts.before; echo "$NOW"; } | grep -v '^$' | grep -vxF "$HOST" | sort -u > hosts.tmp || true; mv hosts.tmp hosts.before
tls() { cat <<NGX
server { listen 443 ssl http2; listen [::]:443 ssl http2; server_name $1; server_tokens off; client_max_body_size 5m;
  ssl_certificate /etc/letsencrypt/live/$1/fullchain.pem; ssl_certificate_key /etc/letsencrypt/live/$1/privkey.pem; ssl_protocols TLSv1.2 TLSv1.3; ssl_session_cache shared:colombus:5m;
  proxy_http_version 1.1; proxy_set_header Host \$host; proxy_set_header X-Forwarded-For \$remote_addr; proxy_set_header X-Forwarded-Proto https; proxy_read_timeout 60s;
NGX
}
write() { { echo "# Colombus UPI Gateway, written by deploy/server.sh"
  echo "server { listen 80; listen [::]:80; server_name $HOST $WWW $(tr '\n' ' ' < hosts.before); location ^~ /.well-known/acme-challenge/ { root $ACME; } location / { return 301 https://\$host\$request_uri; } }"
  tls "$HOST"
  echo '  gzip on; gzip_vary on; gzip_proxied any; gzip_min_length 600; gzip_types text/css text/javascript application/javascript application/json image/svg+xml text/markdown text/plain;'
  case $HOST in *.sslip.io) echo '  add_header X-Robots-Tag "noindex" always;   # a temporary address: search engines wait for the real domain';; esac
  echo "  location / { proxy_pass http://127.0.0.1:$PORT; }"; echo "}"
  if [ -n "$WWW" ]; then tls "$WWW"; echo "  location / { return 301 https://$HOST\$request_uri; }"; echo "}"; fi
  while read -r h; do if cert "$h"; then tls "$h"; echo "  location ~ ^/(api|hook)/ { proxy_pass http://127.0.0.1:$PORT; }"; echo "  location / { return 301 https://$HOST\$request_uri; }"; echo "}"; fi; done < hosts.before
  } > "$CONF.new"; [ -f "$CONF" ] && cp "$CONF" "$CONF.before"; mv "$CONF.new" "$CONF"; ln -sfn "$CONF" /etc/nginx/sites-enabled/$NAME
  if ! nginx -t 2>"$DIR/nginx.log"; then cat "$DIR/nginx.log"; if [ -f "$CONF.before" ]; then mv "$CONF.before" "$CONF"; else rm -f "/etc/nginx/sites-enabled/$NAME"; fi; echo "nginx refused the settings; the ones before are back"; exit 1; fi
  systemctl reload nginx; }
getcert "$HOST" || { echo "No certificate for $HOST"; exit 1; }
write
# 4. a copy every night, 14 days (the .env too, because the saved keys cannot be read without it)
cat > /etc/cron.d/$NAME <<CRON
20 21 * * * root docker exec $NAME node --env-file=.env scripts/backup.js /backup >> $DIR/backup.log 2>&1; install -m 600 $DIR/.env $BK/env.copy
CRON
rm -f new.tar.gz; echo "live: https://$HOST/"
