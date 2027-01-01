// The whole flow over HTTP, the way a browser, a developer's server and a merchant's phone use it.
import { listen, clean } from "./helper.js";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
const { s, base } = await listen(), { db, get, run } = await import("../src/db.js");
const { sweep } = await import("../src/orders.js");
after(() => { s.close(); s.closeAllConnections(); clean(db); });

function browser() {
  let cookie = "";
  return async (p, body, h = {}) => {
    const r = await fetch(base + p, { method: body ? "POST" : "GET", redirect: "manual", headers: { cookie, ...(body ? { "content-type": "application/json", "x-app": "colombus" } : {}), ...h }, body: body && JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) cookie = c.split(";")[0];
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* html */ } return { status: r.status, j, t, h: r.headers };
  };
}
const join = async (name) => { const b = browser(), r = await b("/app/signup", { name, email: `${name.toLowerCase()}@example.com`, password: "a-good-password" }); assert.equal(r.status, 200, r.t); return b; };
const api = async (p, key, body) => { const r = await fetch(base + "/api/v1/" + p, { method: body ? "POST" : "GET", headers: { "x-api-key": key, "content-type": "application/json" }, body: body && JSON.stringify(body) }); return { status: r.status, j: await r.json() }; };

const shop = await join("Asha"), other = await join("Bina");
test("sign-up, log-in, and wrong passwords", async () => {
  const b = browser(); assert.equal((await b("/app/login", { email: "asha@example.com", password: "nope-nope" })).status, 401);
  assert.equal((await b("/app/login", { email: "nobody@example.com", password: "nope-nope" })).status, 401);
  assert.equal((await b("/app/signup", { name: "Asha", email: "ASHA@example.com", password: "a-good-password" })).j.code, "EXISTS");
  assert.equal((await b("/app/signup", { name: "Cara", email: "cara@example.com", password: "12345678" })).status, 400);
  const r = await b("/app/login", { email: "Asha@Example.com", password: "a-good-password" }); assert.equal(r.status, 200); assert.match(r.h.getSetCookie()[0], /HttpOnly; SameSite=Lax/);
  assert.equal((await b("/app/me")).j.user.name, "Asha"); await b("/app/logout", {}); assert.equal((await b("/app/me")).j.user, null);
  assert.ok(!get("SELECT pass_hash h FROM users WHERE email='asha@example.com'").h.includes("a-good-password"));
});
test("requests from another website are refused", async () => {
  assert.equal((await shop("/app/account/profile", { name: "X X" }, { origin: "https://evil.example" })).status, 403);
  assert.equal((await shop("/app/account/profile", { name: "X X" }, { "x-app": "" })).status, 403);
});
test("private pages need a login, admin pages stay hidden", async () => {
  const b = browser(); for (const p of ["/app/dashboard", "/app/transactions", "/app/webhook", "/app/account", "/app/sandbox"]) assert.equal((await b(p)).status, 401, p);
  for (const p of ["/app/admin/overview", "/app/admin/users", "/app/admin/settings"]) assert.equal((await shop(p)).status, 404, p);
  assert.equal((await shop("/app/admin/house", { id: 1 })).status, 404);
});

let key, link, conn;
test("connect an app with phone alerts: it says waiting, never connected", async () => {
  const r = await shop("/app/connect", { app: "bharatpe", method: "phone", upi_id: "asha@bharatpe", payee_name: "Asha Store", creds: {} }); assert.equal(r.status, 200, r.t);
  ({ key, connection: conn } = r.j); link = conn.phoneLink; assert.match(key, /^BHP_[0-9a-f]{32}$/); assert.equal(conn.status, "waiting");
  assert.equal((await shop("/app/connect", { app: "bharatpe", method: "phone", upi_id: "asha@bharatpe", creds: {} })).status, 400);
  assert.equal((await shop("/app/connect", { app: "hdfc", method: "phone", upi_id: "asha@okhdfcbank", creds: {} })).j.code, "PLAN", "Free plan: one app");
  const row = get("SELECT * FROM connections WHERE id=?", conn.id); assert.ok(!JSON.stringify(row).includes(key)); assert.ok(!JSON.stringify(row).includes(link.split("/").pop()));
});
let order;
test("create a QR, pay, verify", async () => {
  const c = await api("create-qr", key, { amount: "499", note: "INV-1" }); assert.equal(c.status, 200, JSON.stringify(c.j)); order = c.j.data;
  assert.equal(order.requested_amount, "499.00"); assert.notEqual(order.amount, "499.00"); assert.equal(order.valid_seconds, 300); assert.match(order.intent.upi, new RegExp(`am=${order.amount}&`));
  const v = await api("verify?order_id=" + order.order_id, key); assert.equal(v.j.status, false); assert.equal(v.j.data.status, "PENDING");
  const hook = (b) => fetch(link.replace(/^https?:\/\/[^/]+/, base), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then((r) => r.json());
  assert.equal((await hook({ app: "com.whatsapp", text: `Received ₹${order.amount} from Ravi` })).result, "ignored", "another app");
  assert.equal((await hook({ from: "9876543210", text: `Received ₹${order.amount} from Ravi` })).result, "ignored", "a normal phone number");
  assert.equal((await hook({ app: "com.bharatpe.app", text: `You paid ₹${order.amount} to Ravi` })).result, "ignored", "money going out");
  assert.equal((await api("verify?order_id=" + order.order_id, key)).j.data.status, "PENDING");
  assert.equal((await hook({ app: "com.bharatpe.app", title: "BharatPe", text: `Received ₹${order.amount} from Ravi` })).result, "matched");
  const p = await api("verify?order_id=" + order.order_id, key); assert.equal(p.j.status, true); assert.equal(p.j.data.status, "PAID"); assert.equal(p.j.data.payer, "Ravi");
  assert.equal((await shop("/app/connections")).j[0].status, "live");
});
test("other people's keys and orders do not work", async () => {
  assert.equal((await api("verify?order_id=" + order.order_id, "BHP_wrong")).status, 401);
  const t = (await other("/app/sandbox")).j.key; assert.equal((await api("verify?order_id=" + order.order_id, t)).j.code, "ORDER_NOT_FOUND");
  for (const p of [`/app/connections/${conn.id}/key`, `/app/connections/${conn.id}/remove`, `/app/connections/${conn.id}/toggle`]) assert.equal((await other(p, {})).status, 404, p);
  assert.equal((await other(`/app/transactions/${order.order_id}/approve`, { utr: "700000000001" })).status, 404);
  assert.equal((await api("create-qr", key, { amount: "abc" })).j.code, "INVALID_AMOUNT"); assert.equal((await api("create-qr", key, { amount: "0.5" })).status, 400);
});
test("the payment page and QR work, a live order cannot be faked from it", async () => {
  const o = (await api("create-qr", key, { amount: 10 })).j.data, token = o.payment_url.split("/").pop();
  const pg = await fetch(base + "/pay/" + token); assert.equal(pg.status, 200); assert.match(pg.headers.get("content-security-policy"), /frame-ancestors \*/);
  const d = await (await fetch(`${base}/pay/${token}/data`)).json(); assert.equal(d.status, "PENDING"); assert.equal(d.amount, o.amount); assert.ok(d.left > 290);
  const q = await fetch(`${base}/qr/${token}.png`), b = Buffer.from(await q.arrayBuffer()); assert.equal(q.headers.get("content-type"), "image/png"); assert.equal(b.toString("latin1", 1, 4), "PNG");
  const f = await fetch(`${base}/pay/${token}/test`, { method: "POST", headers: { "content-type": "application/json" }, body: '{"result":"paid"}' }); assert.equal(f.status, 400);
  assert.equal((await fetch(base + "/pay/nope/data")).status, 404);
});
test("sandbox: auto paid, separate from live", async () => {
  const t = (await shop("/app/sandbox")).j.key, o = (await api("create-qr", t, { amount: 5, test_result: "paid" })).j; assert.equal(o.mode, "test"); assert.equal(o.data.amount, "5.00");
  run("UPDATE orders SET created_at=created_at-6000 WHERE order_id=?", o.data.order_id); await sweep();
  const v = (await api("verify?order_id=" + o.data.order_id, t)).j; assert.equal(v.status, true); assert.equal(v.mode, "test");
  assert.equal((await api("verify?order_id=" + o.data.order_id, key)).status, 404); assert.equal((await shop("/app/dashboard")).j.total.n, 1);
});
test("allowed IPs, new key, monthly limit", async () => {
  await shop("/app/account/ips", { ips: ["8.8.8.8"] }); assert.equal((await api("create-qr", key, { amount: 5 })).j.code, "IP_NOT_ALLOWED");
  assert.equal((await shop("/app/account/ips", { ips: ["not-an-ip"] })).status, 400); await shop("/app/account/ips", { ips: [] });
  const k2 = (await shop(`/app/connections/${conn.id}/new-key`, {})).j.key; assert.equal((await api("create-qr", key, { amount: 5 })).status, 401); key = k2;
  run("UPDATE usage SET n=1000"); assert.equal((await api("create-qr", key, { amount: 5 })).j.code, "LIMIT_REACHED"); assert.equal((await api("verify?order_id=" + order.order_id, key)).j.status, true, "open orders still verify"); run("UPDATE usage SET n=1");
});
test("payment links make a new order for every visitor", async () => {
  const l = (await shop("/app/links", { title: "Course", open: true, min: "50", askName: true })).j, slug = l.url.split("/").pop();
  const go = (b) => fetch(`${base}/l/${slug}/start`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then(async (r) => ({ status: r.status, j: await r.json() }));
  assert.equal((await go({ amount: "49", name: "Ravi" })).status, 400); assert.equal((await go({ amount: "60" })).status, 400);
  const a = await go({ amount: "60", name: "Ravi" }), b = await go({ amount: "60", name: "Ravi" }); assert.equal(a.status, 200, JSON.stringify(a.j)); assert.notEqual(a.j.token, b.j.token);
  await shop(`/app/links/${l.id}/toggle`, {}); assert.equal((await go({ amount: "60", name: "Ravi" })).status, 400);
});
test("wallet money cannot be made up or withdrawn", async () => {
  assert.equal((await shop("/app/plan/buy", { plan: "pro", cycle: "month", pay: "wallet" })).status, 400); assert.equal((await shop("/app/plan/buy", { plan: "pro", cycle: "month" })).status, 503);
  run("INSERT INTO ledger(user_id,bucket,amount,kind,ref,created_at) SELECT id,'credit',50000,'add','t1',1 FROM users WHERE email='asha@example.com'");
  assert.equal((await shop("/app/wallet/withdraw", { amount: "200", upi_id: "asha@ybl" })).status, 400, "added money cannot be withdrawn");
  const r = await Promise.all([1, 2, 3, 4].map(() => shop("/app/plan/buy", { plan: "pro", cycle: "month", pay: "wallet" }))); assert.equal(r.filter((x) => x.status === 200).length, 3, "500 pays for three months of 129");
  assert.equal((await shop("/app/wallet")).j.credit, 50000 - 3 * 12900);
});
test("the database file has no readable secrets", async () => {
  await shop("/app/connect", { app: "anyupi", method: "phone", upi_id: "asha@sbi", creds: { extra_sender: "VM-FINDME-S" } });
  db.exec("PRAGMA wal_checkpoint(TRUNCATE)"); const raw = readFileSync(path.join(process.env.DATA_DIR, "gateway.db"), "latin1");
  assert.ok(!raw.includes("FINDME")); assert.ok(!raw.includes(key)); assert.ok(!raw.includes("a-good-password"));
});
test("public files", async () => {
  for (const p of ["/", "/?v=docs&s=verify", "/?v=login", "/docs.md", "/llms.txt", "/robots.txt", "/sitemap.xml", "/health", "/privacy", "/terms"]) assert.equal((await fetch(base + p)).status, 200, p);
  const md = await (await fetch(base + "/docs.md")).text(); assert.match(md, /create-qr/); assert.ok(!/\{\{|^::/m.test(md)); assert.equal((await fetch(base + "/nope")).status, 404);
  assert.equal((await fetch(base + "/?v=__proto__")).status, 200);
});

test("the server script makes an admin with a password, and the admin page asks for a better one when it is short", async () => {
  const { execFileSync } = await import("node:child_process"), email = "chief@example.com";
  const make = (pw) => execFileSync(process.execPath, ["--disable-warning=ExperimentalWarning", "scripts/make-admin.js", email, "--password"], { input: pw + "\n", env: process.env, encoding: "utf8" });
  assert.match(make("abcde"), /Done/);
  const c = browser(), r = await c("/app/login", { email, password: "abcde" }); assert.equal(r.status, 200);
  assert.equal((await c("/app/admin/overview")).j.checks.pass, false);
  assert.equal((await c("/app/account/password", { current: "abcde", password: "a-much-longer-one" })).status, 200);
  assert.equal((await c("/app/admin/overview")).j.checks.pass, true);
  assert.throws(() => make("abc"));
});
