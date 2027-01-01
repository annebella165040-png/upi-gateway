// Signed webhooks with retries. A delivery is saved in the same step as the payment, so none is lost on a restart.
import https from "node:https";
import http from "node:http";
import dns from "node:dns";
import { isIP } from "node:net";
import { all, audit, get, run, now } from "./db.js";
import { decrypt, encrypt, hmacHex, randomHex, randomToken } from "./crypto.js";
import { ALLOW_LOCAL_WEBHOOKS } from "./config.js";
import { planOf } from "./site.js";
import { bad, isPrivateIp, istString, rupees } from "./util.js";

const S = 1000;
// Wait before each next try. The first try is at once.
export const RETRY = { "payment.success": [10 * S, 20 * S, 30 * S, 60 * S, 90 * S, 90 * S, 600 * S, 3600 * S], "payment.expired": [10 * S, 30 * S, 60 * S], test: [] };
const TIMEOUT = 8 * S;

export function checkUrl(value) {
  let u; try { u = new URL(String(value || "").trim()); } catch { throw bad("Enter a full web address, for example https://yoursite.com/webhook"); }
  if (ALLOW_LOCAL_WEBHOOKS) return u.href;
  if (u.protocol !== "https:") throw bad("The webhook address must start with https://");
  if (u.username || u.password) throw bad("Remove the username and password from the address.");
  if (u.port && u.port !== "443" && u.port !== "8443") throw bad("Use the normal https port for the webhook.");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) ? isPrivateIp(host) : !host.includes(".") || /\.(local|localhost|internal|lan|home|arpa)$/i.test(host)) throw bad("This address is not reachable from the internet.");
  return u.href;
}

export function webhookOf(userId) {
  let w = get("SELECT * FROM webhooks WHERE user_id=?", userId);
  if (!w) {
    run("INSERT INTO webhooks(user_id,secret_enc,updated_at) VALUES(?,?,?)", userId, encrypt("whsec_" + randomToken(24), `hook:${userId}`), now());
    w = get("SELECT * FROM webhooks WHERE user_id=?", userId);
  }
  return { ...w, secret: decrypt(w.secret_enc, `hook:${userId}`) };
}
export function newSecret(userId) {
  webhookOf(userId);
  run("UPDATE webhooks SET secret_enc=?, updated_at=? WHERE user_id=?", encrypt("whsec_" + randomToken(24), `hook:${userId}`), now(), userId);
}

export const orderData = (o) => ({
  order_id: o.order_id, status: o.status, gateway: o.app, mode: o.mode, amount: rupees(o.amount), requested_amount: rupees(o.asked),
  utr: o.utr || null, payer: o.payer || null, customer_name: o.customer_name || null, customer_phone: o.customer_phone || null, note: o.note || null,
  created_at: istString(o.created_at), paid_at: o.paid_at ? istString(o.paid_at) : null, late: Boolean(o.late),
});

// Called inside the payment step. The database allows one delivery per order and event.
export function queue(order, event) {
  const user = get("SELECT * FROM users WHERE id=?", order.user_id);
  const w = get("SELECT * FROM webhooks WHERE user_id=?", order.user_id);
  if (!w?.enabled || !w.url || !user || !planOf(user).webhook) return null;
  const id = "evt_" + randomHex(12);
  const body = JSON.stringify({ id, event, created_at: istString(now()), data: orderData(order) });
  const r = run("INSERT INTO deliveries(id,user_id,order_id,event,body,next_at,created_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT DO NOTHING", id, order.user_id, order.id, event, body, now(), now());
  // A late payment cancels an "expired" message that has not gone out yet.
  if (event === "payment.success") run("UPDATE deliveries SET state='cancelled', error='The order was paid' WHERE order_id=? AND event='payment.expired' AND state='waiting'", order.id);
  return r.changes ? id : null;
}
export function queueTest(userId) {
  const w = webhookOf(userId);
  if (!w.url) throw bad("Save your webhook address first.");
  const id = "evt_" + randomHex(12);
  const body = JSON.stringify({ id, event: "test", created_at: istString(now()), data: { message: "This is a test message. Your webhook works." } });
  run("INSERT INTO deliveries(id,user_id,event,body,next_at,created_at) VALUES(?,?,?,?,?,?)", id, userId, "test", body, now(), now());
  return id;
}

// The address is checked at the moment of connecting, so a domain cannot point to a private server later.
function safeLookup(host, opts, cb) {
  dns.lookup(host, { all: true }, (err, list) => {
    if (err) return cb(err);
    if (!ALLOW_LOCAL_WEBHOOKS && list.some((a) => isPrivateIp(a.address))) return cb(Object.assign(new Error("This address is private"), { code: "EPRIVATE" }));
    opts.all ? cb(null, list) : cb(null, list[0].address, list[0].family);
  });
}
function post(url, headers, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(url), mod = u.protocol === "https:" ? https : http;
    const host = u.hostname.replace(/^\[|\]$/g, "");
    if (!ALLOW_LOCAL_WEBHOOKS && (u.protocol !== "https:" || (isIP(host) && isPrivateIp(host)))) return reject(new Error("This address is not allowed"));
    const req = mod.request(u, { method: "POST", headers: { ...headers, "Content-Length": Buffer.byteLength(body) }, lookup: safeLookup, agent: false }, (res) => {
      res.resume(); clearTimeout(timer); resolve(res.statusCode); setTimeout(() => res.destroy(), 500).unref();
    });
    const timer = setTimeout(() => req.destroy(new Error("No answer in 8 seconds")), TIMEOUT);
    req.on("error", (e) => { clearTimeout(timer); reject(e); });
    req.end(body);
  });
}

const busy = new Set();
export async function deliver(id) {
  if (busy.has(id)) return; busy.add(id);
  try {
    const d = get("SELECT * FROM deliveries WHERE id=?", id);
    if (!d || d.state !== "waiting") return;
    const w = webhookOf(d.user_id), ts = Math.floor(now() / 1000);
    let code = null, error = "";
    if (!w.url) error = "No webhook address is saved";
    else try {
      code = await post(w.url, {
        "Content-Type": "application/json", "User-Agent": "Colombus-Webhook/1", "X-Colombus-Event": d.event, "X-Colombus-Delivery": d.id,
        "X-Colombus-Timestamp": String(ts), "X-Colombus-Signature": "sha256=" + hmacHex(w.secret, `${ts}.${d.body}`),
      }, d.body);
      if (code < 200 || code > 299) error = `Your server answered ${code}`;
    } catch (e) { error = String(e.message || e).slice(0, 160); }
    const tries = d.attempts + 1, wait = RETRY[d.event]?.[d.attempts];
    if (!error) run("UPDATE deliveries SET state='ok', attempts=?, code=?, error='', done_at=? WHERE id=? AND state='waiting'", tries, code, now(), id);
    else if (wait === undefined) { const r = run("UPDATE deliveries SET state='failed', attempts=?, code=?, error=?, done_at=? WHERE id=? AND state='waiting'", tries, code, error, now(), id); if (r.changes && d.event !== "test") audit(d.user_id, "webhook failed", `${d.event}: ${error}`); }
    else run("UPDATE deliveries SET attempts=?, code=?, error=?, next_at=? WHERE id=? AND state='waiting'", tries, code, error, now() + wait, id);
  } finally { busy.delete(id); }
}
export function resend(userId, id) {
  const d = get("SELECT * FROM deliveries WHERE id=? AND user_id=?", id, userId);
  if (!d) throw bad("This delivery was not found.");
  if (d.state === "waiting") throw bad("This delivery is already on its way.");
  run("UPDATE deliveries SET state='waiting', attempts=0, next_at=?, error='' WHERE id=?", now(), id);
}
let perUser;
export function tick() {
  perUser = new Map();
  for (const d of all("SELECT id,user_id FROM deliveries WHERE state='waiting' AND next_at<=? ORDER BY next_at LIMIT 200", now())) {
    const n = perUser.get(d.user_id) || 0;
    if (busy.size >= 40 || n >= 8 || busy.has(d.id)) continue; // one slow shop must not hold up the others
    perUser.set(d.user_id, n + 1); deliver(d.id).catch((e) => console.error("webhook", e.message));
  }
}
export const startWebhooks = () => setInterval(tick, 1000);
