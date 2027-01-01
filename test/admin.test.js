// The owner's pages: who may use them, coupons, notices, the mailbox, Telegram alerts, files and the password link.
import http from "node:http";
import net from "node:net";
// A pretend Telegram and a pretend mail server, both only on this PC.
const sent = [], BOT = "123456789:" + "A".repeat(35);
const tg = http.createServer((q, r) => { let b = ""; q.on("data", (c) => (b += c)); q.on("end", () => { const [, key, m] = q.url.match(/^\/bot([^/]+)\/(\w+)$/) || [], ok = (result) => r.end(JSON.stringify({ ok: true, result })); if (key !== BOT) { r.statusCode = 401; return r.end('{"ok":false,"description":"Unauthorized"}'); } if (m === "getMe") return ok({ username: "test_alert_bot" }); if (m === "getUpdates") return ok([{ message: { chat: { id: -100777, title: "Team <b>", type: "group" } } }]); sent.push(JSON.parse(b)); ok({}); }); }).listen(0);
const mails = [], smtp = net.createServer((s) => { let data = false, buf = ""; s.write("220 test ESMTP\r\n"); s.on("error", () => {}); s.on("data", (d) => { buf += d; if (data) { if (buf.includes("\r\n.\r\n")) { mails.push(buf); buf = ""; data = false; s.write("250 ok\r\n"); } return; } let i; while ((i = buf.indexOf("\r\n")) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 2); if (/^EHLO/i.test(l)) s.write("250-test\r\n250 AUTH PLAIN LOGIN\r\n"); else if (/^AUTH PLAIN /i.test(l)) s.write(Buffer.from(l.slice(11), "base64").toString().endsWith("\0right-password") ? "235 ok\r\n" : "535 no\r\n"); else if (/^DATA/i.test(l)) { data = true; s.write("354 go\r\n"); } else if (/^QUIT/i.test(l)) s.end("221 bye\r\n"); else s.write("250 ok\r\n"); } }); }).listen(0);
await Promise.all([tg, smtp].map((x) => x.listening || new Promise((r) => x.once("listening", r))));
process.env.TEST_TELEGRAM_BASE = `http://127.0.0.1:${tg.address().port}`;

const { listen, clean, makeShop, until, wait } = await import("./helper.js");
const { default: test, after } = await import("node:test"), { default: assert } = await import("node:assert/strict");
const { readFileSync } = await import("node:fs"), { default: path } = await import("node:path");
const { s, base } = await listen(), { db, get, run, audit, readSetting, writeSetting } = await import("../src/db.js"), O = await import("../src/orders.js"), auth = await import("../src/auth.js"), { startAlerts, dailyAlert } = await import("../src/alerts.js");
startAlerts(); after(() => { tg.close(); tg.closeAllConnections(); smtp.close(); s.close(); s.closeAllConnections(); clean(db); });

function browser() { let cookie = ""; return async (p, body, h = {}) => { const r = await fetch(base + "/app" + p, { method: body ? "POST" : "GET", headers: { cookie, ...(body ? { "content-type": "application/json", "x-app": "colombus" } : {}), ...h }, body: body && JSON.stringify(body) }); for (const c of r.headers.getSetCookie()) cookie = c.split(";")[0]; const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* a file */ } return { status: r.status, j, t, h: r.headers }; }; }
const join = async (name) => { const b = browser(), email = `${name.toLowerCase()}@example.com`; assert.equal((await b("/signup", { name, email, password: "a-good-password" })).status, 200); return Object.assign(b, { email, id: get("SELECT id FROM users WHERE email=?", email).id }); };
const boss = await join("Boss"), asha = await join("Asha"), bina = await join("Bina"); run("UPDATE users SET is_admin=1 WHERE id=?", boss.id);
const shop = await makeShop(), rupee = (n) => n * 100;

const GETS = ["overview", "counts", "trend", "users", `users/${asha.id}`, "orders", "orders/none", "export/orders.csv", "export/people.csv", "unmatched", "sales", "coupons", "referrals", "connections", "hooks", "notices", "videos", "mail", "alerts", "alerts/chats", "server", "server/reach", "team", "log", "settings", "payouts", "requests", "apps"];
const POSTS = ["coupons", "coupons/1/toggle", "coupons/1/remove", "users/1/signout", "users/1/note", "users/1/reset-link", "connections/1/check", "connections/1/toggle", "hooks/x/resend", "notices", "notices/1/toggle", "notices/1/remove", "videos", "mail", "mail/remove", "mail/test", "alerts/key", "alerts/chat", "alerts/events", "alerts/test", "alerts/remove", "server/copy", "team", "team/1/remove", "settings", "plans", "house", "google"];
test("every admin address is closed for visitors and normal accounts", async () => {
  const out = browser(); for (const p of GETS) for (const b of [out, asha]) assert.ok([401, 404].includes((await b("/admin/" + p)).status), p);
  for (const p of POSTS) for (const b of [out, asha]) assert.ok([401, 404].includes((await b("/admin/" + p, {})).status), p);
  assert.equal(get("SELECT is_admin a FROM users WHERE id=?", asha.id).a, 0);
});
test("an admin with an easy password cannot use the pages that hand over the site", async () => {
  auth.setWeakPass(boss.id, true);
  for (const p of ["export/orders.csv", "export/people.csv", "alerts/chats"]) assert.equal((await boss("/admin/" + p)).j.code, "WEAK", p);
  for (const p of [`users/${asha.id}/reset-link`, "mail", "mail/test", "mail/remove", "alerts/key", "alerts/chat", "alerts/test", "alerts/remove", "team", `team/${asha.id}/remove`]) assert.equal((await boss("/admin/" + p, { email: asha.email })).j.code, "WEAK", p);
  assert.equal((await boss("/admin/overview")).status, 200); auth.setWeakPass(boss.id, false);
  for (const p of GETS.filter((x) => !["orders/none", "alerts/chats", "server/reach"].includes(x))) assert.equal((await boss("/admin/" + p)).status, 200, p);
});

test("coupons: price, limits, one use for each person", async () => {
  const make = (b) => boss("/admin/coupons", { kind: "percent", plan: "", cycle: "", ...b });
  for (const b of [{ code: "A", value: 10 }, { code: "TOO MUCH", value: 10 }, { code: "BIG", value: 91 }, { code: "HALF", value: 1.5 }, { code: "LOW", kind: "flat", value: "0.5" }, { code: "OLD", value: 10, day: "2020-01-01" }]) assert.equal((await make(b)).status, 400, b.code);
  assert.equal((await make({ code: "diwali20", value: 20, max: 1 })).status, 200); assert.equal((await make({ code: "DIWALI20", value: 5 })).status, 400);
  assert.equal((await make({ code: "PROYEAR", value: 10, plan: "pro", cycle: "year" })).status, 200); assert.equal((await make({ code: "ALMOST", kind: "flat", value: "99999" })).status, 200);
  const price = (await asha("/me")).j.plans.find((p) => p.id === "starter").month, look = (code, plan = "starter", cycle = "month") => asha("/plan/coupon", { code, plan, cycle });
  const r = await look(" diwali20 "); assert.deepEqual([r.j.code, r.j.off, r.j.price], ["DIWALI20", Math.floor(price / 5), price - Math.floor(price / 5)]);
  assert.match((await look("PROYEAR")).j.error, /only for the Pro/); assert.match((await look("PROYEAR", "pro")).j.error, /yearly/); assert.match((await look("NOPE")).j.error, /does not exist/); assert.match((await look("%")).j.error, /does not exist/);
  assert.equal((await look("ALMOST")).j.price, 100, "one rupee always stays");
  // Wallet: the lower price is taken once.
  run("INSERT INTO ledger(user_id,bucket,amount,kind,ref,created_at) VALUES(?,'credit',?,'add','seed',1)", asha.id, price * 3);
  assert.equal((await asha("/plan/buy", { plan: "starter", cycle: "month", pay: "wallet", coupon: "DIWALI20" })).status, 200);
  assert.equal((await asha("/wallet")).j.credit, price * 3 - r.j.price); assert.match((await look("DIWALI20")).j.error, /used this coupon/);
  assert.match((await bina("/plan/coupon", { code: "DIWALI20", plan: "starter", cycle: "month" })).j.error, /used up/);
  const sold = (await boss("/admin/sales")).j; assert.deepEqual([sold.wallet[0].what, sold.wallet[0].coupon, sold.wallet[0].amount, sold.wallet[0].person.id], ["Starter, 1 month", "DIWALI20", r.j.price, asha.id]); assert.equal(sold.total.s, 0, "wallet money is not counted twice");
  const row = (await boss("/admin/coupons")).j.rows.find((c) => c.code === "DIWALI20"); assert.deepEqual([row.used, row.saved, row.paid], [1, r.j.off, r.j.price]);
  assert.equal((await boss(`/admin/coupons/${row.id}/remove`, {})).status, 400, "a used code stays in the history"); await boss(`/admin/coupons/${row.id}/toggle`, {}); assert.match((await look("DIWALI20")).j.error, /does not exist/);
});
test("coupon and UPI: the order has the lower price, and counts only when it is paid", async () => {
  run("UPDATE users SET is_admin=1 WHERE id=?", shop.user.id); writeSetting("house", shop.conn.id);
  await boss("/admin/coupons", { code: "ONCE", kind: "percent", value: 50, max: 1 }); const price = (await bina("/me")).j.plans.find((p) => p.id === "starter").month;
  const r = await bina("/plan/buy", { plan: "starter", cycle: "month", pay: "upi", coupon: "once" }); assert.equal(r.status, 200, r.t); const o = get("SELECT * FROM orders WHERE token=?", r.j.token);
  assert.equal(o.asked, price / 2); assert.equal(o.purpose, `plan:${bina.id}:starter:month:ONCE`); assert.match((await asha("/plan/coupon", { code: "ONCE", plan: "starter", cycle: "month" })).j.error, /used up/, "an open order holds the last place");
  O.takePayment({ conn: shop.conn, amount: o.amount, utr: "912345678901", at: Date.now(), source: "email", msgKey: "c1" });
  assert.equal((await bina("/me")).j.user.plan, "starter"); assert.equal(get("SELECT COUNT(*) n FROM coupon_uses WHERE user_id=?", bina.id).n, 1);
  const sale = (await boss("/admin/sales")).j; assert.equal(sale.rows[0].coupon, "ONCE"); assert.equal(sale.month.s, price / 2); run("UPDATE users SET is_admin=0 WHERE id=?", shop.user.id);
});

test("maintenance stops new payments, sign-ups can be closed", async () => {
  const site = (await boss("/admin/settings")).j.site, save = (x) => boss("/admin/settings", { ...site, minWithdraw: site.minWithdraw / 100, ...x });
  assert.equal((await save({ maintenance: { on: true, text: "Back at 5." } })).status, 200);
  await assert.rejects(O.createOrder({ user: get("SELECT * FROM users WHERE id=?", shop.user.id), conn: shop.conn, paise: rupee(5) }), /Back at 5/);
  const r = await fetch(base + "/api/v1/create-qr", { method: "POST", headers: { "x-api-key": shop.key, "content-type": "application/json" }, body: '{"amount":5}' }); assert.equal(r.status, 503); assert.match(JSON.stringify(await r.json()), /MAINTENANCE/);
  assert.equal((await browser()("/me")).j.site.maintenance, "Back at 5."); await save({ maintenance: { on: false }, signupsOpen: false });
  assert.equal((await browser()("/signup", { name: "Late", email: "late@example.com", password: "a-good-password" })).status, 403); await save({ signupsOpen: true });
  assert.ok((await O.createOrder({ user: get("SELECT * FROM users WHERE id=?", shop.user.id), conn: shop.conn, paise: rupee(5) })).order_id);
});
test("notices reach the right people", async () => {
  const add = (b) => boss("/admin/notices", { body: "", ...b }); for (const [title, audience] of [["All", "all"], ["Members", "members"], ["Paid", "paid"], ["Free", "free"], ["Ended", "ended"]]) assert.equal((await add({ title, audience })).status, 200);
  for (const link of ["javascript:alert(1)", "http://x.example", "/pay/x"]) assert.equal((await add({ title: "Bad", link })).status, 400, link);
  const see = async (b) => (await b("/me")).j.notices.map((n) => n.title).sort(); const cara = await join("Cara");
  assert.deepEqual(await see(browser()), ["All"]); assert.deepEqual(await see(cara), ["All", "Free", "Members"]); assert.deepEqual(await see(asha), ["All", "Members", "Paid"]);
  run("UPDATE users SET plan='starter', plan_until=1 WHERE id=?", cara.id); assert.deepEqual(await see(cara), ["All", "Ended", "Free", "Members"]);
  const all = (await boss("/admin/notices")).j.find((n) => n.title === "All"); await boss(`/admin/notices/${all.id}/toggle`, {}); assert.deepEqual(await see(browser()), []);
});
test("videos: only YouTube links are kept", async () => {
  const v = (x) => boss("/admin/videos", { apps: { mode: "built" }, dashboard: { mode: "off" }, home: { mode: "built" }, per: {}, ...x });
  assert.equal((await v({ apps: { mode: "youtube", url: "https://evil.example/watch?v=x" } })).status, 400); assert.equal((await v({ apps: { mode: "youtube", url: "" } })).status, 400);
  assert.equal((await v({ apps: { mode: "youtube", url: "https://youtu.be/abcdefghijk?si=1" }, per: { hdfc: "https://www.youtube.com/shorts/ABCDEFGHIJK" } })).status, 200);
  const m = (await browser()("/me")).j.videos; assert.deepEqual([m.apps, m.dashboard.mode, m.per.hdfc], [{ mode: "youtube", yt: "abcdefghijk" }, "off", "ABCDEFGHIJK"]); await v({});
});

test("the mailbox is checked first, kept secret, and used", async () => {
  const b = { host: "127.0.0.1", port: smtp.address().port, user: "site@example.com", pass: "wrong" }; const no = await boss("/admin/mail", b); assert.equal(no.status, 400); assert.match(no.j.error, /did not accept/); assert.equal(readSetting("smtp", null), null);
  const yes = await boss("/admin/mail", { ...b, pass: "right-password" }); assert.equal(yes.status, 200, yes.t); assert.equal(yes.j.on, true); assert.ok(!yes.t.includes("right-password"));
  assert.ok(!(await boss("/admin/mail")).t.includes("pass_enc")); assert.ok(!(await boss("/admin/settings")).t.includes("pass_enc")); assert.ok(!JSON.stringify(readSetting("smtp")).includes("right-password"));
  assert.equal((await boss("/admin/mail/test", {})).j.to, boss.email); await until(() => mails.length === 1); assert.match(mails[0], /To: boss@example\.com/);
  assert.equal((await boss("/admin/mail", { ...b, pass: "" })).status, 200, "an empty password keeps the saved one"); assert.equal((await browser()("/me")).j.mail, true); await boss("/admin/mail/remove", {}); assert.equal((await browser()("/me")).j.mail, false);
});
test("Telegram alerts: key checked, kept secret, events reach the chat", async () => {
  assert.equal((await boss("/admin/alerts/key", { key: "123456789:" + "B".repeat(35) })).status, 400); assert.equal((await boss("/admin/alerts/key", { key: "hello" })).status, 400);
  const r = await boss("/admin/alerts/key", { key: BOT }); assert.equal(r.j.bot, "test_alert_bot"); assert.ok(!r.t.includes(BOT)); assert.ok(!JSON.stringify(readSetting("telegram")).includes(BOT)); assert.ok(!(await boss("/admin/alerts")).t.includes("token"));
  const [chat] = (await boss("/admin/alerts/chats")).j; assert.equal(chat.id, "-100777"); assert.equal((await boss("/admin/alerts/chat", { chat: chat.id, name: chat.name })).status, 200); assert.equal(sent.length, 1);
  assert.equal((await browser()("/signup", { name: "Dora <i>", email: "dora@example.com", password: "a-good-password" })).status, 200); await until(() => sent.length === 2); assert.match(sent[1].text, /New person/); assert.match(sent[1].text, /Dora&lt;i&gt;|Dora/); assert.ok(!sent[1].text.includes("<i>"));
  await boss("/admin/alerts/events", { on: { payout: true } }); audit(asha.id, "signup"); await wait(60); assert.equal(sent.length, 2, "switched off"); audit(asha.id, "withdraw", "250.00 asha@ybl"); await until(() => sent.length === 3); assert.match(sent[2].text, /₹250\.00 asha@ybl/);
  await boss("/admin/alerts/events", { on: { daily: true } }); const before = sent.length; writeSetting("telegram_day", "2000-01-01"); dailyAlert(); dailyAlert(); const late = new Date(Date.now() + 5.5 * 3600_000).getUTCHours() >= 9; if (late) await until(() => sent.length === before + 1); await wait(60); assert.equal(sent.length, before + (late ? 1 : 0), "once a day");
  await boss("/admin/alerts/remove", {}); assert.equal((await boss("/admin/alerts")).j.bot, "");
});

test("a password link works once and only for that person", async () => {
  const r = await boss(`/admin/users/${asha.id}/reset-link`, {}), [, id, code] = r.j.link.match(/#new-password=([\w-]+)\.([\w-]+)$/); assert.equal((await boss(`/admin/users/${boss.id}/reset-link`, {})).status, 400, "not for admins");
  assert.equal((await browser()("/reset", { id, code: code.slice(1), password: "another-good-one" })).status, 400); const b = browser(), ok = await b("/reset", { id, code, password: "another-good-one" }); assert.equal(ok.status, 200, ok.t);
  assert.equal((await b("/me")).j.user.email, asha.email); assert.equal((await asha("/wallet")).status, 401, "old sessions end"); assert.equal((await browser()("/reset", { id, code, password: "third-good-one" })).status, 400);
  assert.ok(!(await boss("/admin/log")).t.includes(code));
});
test("files for Excel are safe and filtered", async () => {
  run("UPDATE users SET name='=cmd|calc' WHERE id=?", bina.id); const f = await boss("/admin/export/people.csv"); assert.match(f.h.get("content-type"), /text\/csv/); assert.match(f.t, /'=cmd\|calc/); assert.ok(!/pass_hash|scrypt/.test(f.t));
  const one = await boss("/admin/export/orders.csv?s=PAID"); assert.equal(one.t.trim().split("\r\n").length, 1 + get("SELECT COUNT(*) n FROM orders WHERE mode='live' AND status='PAID'").n);
});
test("one person's page, the team, and the wrong-amount helper", async () => {
  const p = await boss(`/admin/users/${shop.user.id}`); assert.equal(p.j.connections.length, 1); assert.ok(!/creds_enc|key_enc|key_hash|pass_hash|abcdabcd/.test(p.t)); assert.ok(!/creds_enc|key_enc|key_hash/.test((await boss("/admin/connections")).t));
  await boss(`/admin/users/${bina.id}/note`, { note: "Calls in the evening" }); assert.equal((await boss(`/admin/users/${bina.id}`)).j.note, "Calls in the evening");
  const o = await O.createOrder({ user: get("SELECT * FROM users WHERE id=?", shop.user.id), conn: shop.conn, paise: rupee(40) }); O.takePayment({ conn: shop.conn, amount: o.amount - 7, utr: "912345678999", payer: "kiran@ybl", at: Date.now(), source: "email", msgKey: "u1" });
  const u = (await boss("/admin/unmatched?q=kiran")).j; assert.equal(u.count, 1); assert.equal(u.rows[0].near.order_id, o.order_id); assert.equal((await boss("/admin/orders/" + o.order_id)).j.status, "PENDING", "an admin page never marks it as paid");
  assert.equal((await boss("/admin/team", { email: "nobody@example.com" })).status, 400); assert.equal((await boss("/admin/team", { email: bina.email })).status, 200); assert.equal((await bina("/admin/team")).j.rows.length, 2);
  assert.equal((await boss(`/admin/team/${boss.id}/remove`, {})).status, 400); await boss(`/admin/team/${bina.id}/remove`, {}); assert.equal((await bina("/admin/team")).status, 404); assert.equal((await bina("/wallet")).status, 401);
  assert.ok((await boss("/admin/log?f=admin")).j.rows.some((l) => l.action === "admin: added"));
});
test("switching a shop's app off and on, and a copy of the data", async () => {
  const off = await boss(`/admin/connections/${shop.conn.id}/toggle`, {}); assert.equal(off.j.status, "off"); assert.equal((await boss(`/admin/connections/${shop.conn.id}/toggle`, {})).j.status !== "off", true);
  const r = await boss("/admin/server/copy", {}); assert.equal(r.status, 200, r.t); assert.equal(readFileSync(path.join(process.env.DATA_DIR, "backups", r.j.name)).subarray(0, 15).toString(), "SQLite format 3"); assert.ok((await boss("/admin/server")).j.copies.length);
  assert.equal((await boss("/admin/trend?days=7")).j.series.length, 7); assert.equal((await boss("/admin/trend?days=7")).j.series.at(-1).sales > 0, true);
});
