# Server, domain and copies

## Update the live site

In Git Bash, in this folder:

```bash
bash deploy/push.sh
```

1. The tests run on your PC. If one fails, nothing is sent.
2. The code is packed and sent to the server by SSH. `.env` and `data/` are never sent.
3. The server installs the packages and runs the tests again, beside the running version.
4. It switches. If the new version does not answer, the old one comes back.
5. nginx, the certificate and the nightly copy are checked.

Your PC needs an SSH key that may log in to the server as root. Set `GW_IP` for another server.

## On the server

| What | Where |
| --- | --- |
| Everything of this project | `/opt/colombus-gateway` |
| Code | `app`, and the version before it in `app.old` |
| Settings | `.env` |
| Database | `data/gateway.db` |
| Program | Docker container `colombus-gateway`, port 3600, open only inside the server |
| Copies | `/var/backups/colombus-gateway` |

```bash
docker logs --tail 100 colombus-gateway     # what it says
docker restart colombus-gateway             # restart
```

Other projects may run on the same server. Touch only `colombus-gateway`.

## Your own domain

The live address is **colombusapi.online**. To move to another one:

1. Point the A record of the domain, and of `www`, to the server.
2. `GW_HOST=pay.example.com bash deploy/push.sh`. The address is checked and gets its certificate first; if that fails, nothing changes. Later updates remember it.
3. In Google Cloud, add the new address to the web client (authorised JavaScript origin) and change the links on the Branding page.
4. Tell the shops: the address in their code, their payment links and their phone alert links change with the domain.

`www` opens the same site. Earlier addresses keep answering the API and the phone alerts, and their pages move to the new address.
Addresses ending in `sslip.io` are hidden from search engines. With a real domain the site can be found.

## Copies

Every night the server makes a checked copy of the database and keeps the last 14. It also keeps a copy of `.env`, because saved keys cannot be read without `SECRET_KEY`.
**Admin > Server** shows them and has a button to make one now.

The copies are on the same server. Keep one somewhere else too.

### Bring a copy back

```bash
docker stop colombus-gateway
cd /opt/colombus-gateway/data
mkdir -p ../before-restore && mv gateway.db* ../before-restore/
cp /var/backups/colombus-gateway/gateway-YYYY-MM-DD.db gateway.db
chown 1000:1000 gateway.db
docker start colombus-gateway
```

Orders and sign-ups made after that copy are then missing. They are still in `before-restore`.

## Make an admin

The person signs up on the website first. Then, on the server:

```bash
docker exec colombus-gateway node --env-file=.env scripts/make-admin.js person@example.com
```

With a password, which the script asks for and nobody else sees:

```bash
docker exec -i colombus-gateway node --env-file=.env scripts/make-admin.js person@example.com --password
```

Later admins can be added in **Admin > Admins**.
