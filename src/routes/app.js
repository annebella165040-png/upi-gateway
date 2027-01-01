// Everything the logged-in website needs. Every change must come from our own pages (checked by header and origin).
import { Router, json } from "express";
import { all, get, run, tx, now, audit, readSetting } from "../db.js";
import { BASE_URL, TEST_KEEP_MS } from "../config.js";
import * as auth from "../auth.js";
import * as conns from "../connections.js";
import { APPS, appById, publicApp } from "../connectors/index.js";
import { activatePlan, approveByHand, createOrder, secondsLeft, setTest } from "../orders.js";
import { brandOf, cleanImage, logoOf, saveBrand, saveLogo, THEMES } from "../brand.js";
import { addLedger, balance, noticesFor, planOf, plans, site, usedThisMonth, youtubeId } from "../site.js";
import { recordUse, withCoupon } from "../coupons.js";
import { allow, bad, clean, cleanText, HttpError, istDay, istDayStart, istMonth, isUpi, isMobile, parseIpEntry, rupees, toPaise } from "../util.js";
import { checkUrl, newSecret, queueTest, resend, webhookOf } from "../webhooks.js";
import { mailOn } from "../mailer.js";
import { googleClientId } from "../google.js";
import { randomToken } from "../crypto.js";
import { qrPng } from "../qr.js";

export const app = Router();
app.use(json({ limit: "3mb" }));
app.use((req, _res, next) => {
  if (req.method === "GET") return next();
  const origin = req.get("origin");
  if (req.get("x-app") !== "colombus" || (origin && origin !== BASE_URL && origin !== `${req.protocol}://${req.get("host")}`)) return next(new HttpError(403, "This request did not come from our website."));
  next();
});
app.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
const on = (method, path, ...fns) => { const last = fns.pop(); app[method](path, ...fns, (req, res, next) => Promise.resolve().then(() => last(req, res)).then((out) => { if (!res.headersSent) res.json(out ?? { ok: true }); }).catch(next)); };
const user = auth.needUser;
const limit = (name, n, ms) => (req, _res, next) => next(allow(`${name}:${req.user?.id || req.ip}`, n, ms) ? undefined : new HttpError(429, "Too many tries. Please wait a little."));

// ── Public ──
export function houseConn() {
  const id = readSetting("house", 0), c = id && get("SELECT c.* FROM connections c JOIN users u ON u.id=c.user_id WHERE c.id=? AND u.is_admin=1", id);
  return c && ["live", "waiting"].includes(c.status) ? c : null;
}
function stats() {
  const r = get("SELECT COUNT(*) n, COALESCE(SUM(amount),0) s, COUNT(DISTINCT user_id) u FROM orders WHERE status='PAID' AND mode='live'");
  return { paid: r.s, count: r.n, shops: r.u };
}
const log = () => all("SELECT id,kind,title,body,day FROM changelog ORDER BY day DESC, id DESC");
on("get", "/me", (req) => {
  const s = site(), off = new Set(s.disabledApps);
  return {
    user: req.user ? auth.publicUser(req.user) : null, mail: mailOn(), google: googleClientId(), stats: stats(), plans: Object.values(plans()), themes: THEMES,
    apps: APPS.filter((a) => !off.has(a.id)).map(publicApp), connections: req.user ? conns.listOf(req.user.id) : [],
    notices: noticesFor(req.user), videos: { ...Object.fromEntries(["apps", "dashboard", "home"].map((k) => [k, { mode: s.videos[k].mode, yt: youtubeId(s.videos[k].url) }])), per: Object.fromEntries(Object.entries(s.videos.per).map(([k, u]) => [k, youtubeId(u)])) },
    site: { name: s.name, fullName: s.fullName, telegram: s.telegram, youtube: s.youtube, instagram: s.instagram, whatsapp: s.whatsapp, email: s.email, setupOpen: s.setupOpen, signupsOpen: s.signupsOpen, maintenance: s.maintenance.on ? s.maintenance.text || "New payments are paused for a short time. Please try again later." : "", referralPercent: s.referralPercent, minWithdraw: s.minWithdraw, selling: Boolean(houseConn()) },
  };
});
on("get", "/changelog", log);
on("post", "/signup", auth.signup); on("post", "/signup/verify", auth.signupVerify); on("post", "/login", auth.login); on("post", "/login/google", auth.googleLogin);
on("post", "/forgot", auth.forgot); on("post", "/reset", auth.reset); on("post", "/logout", (q, r) => auth.logout(q, r));

// ₹1 demo on the home page. It is real money only when the owner has connected an app for the site itself.
on("post", "/demo", limit("demo", 6, 60_000), async () => {
  const conn = houseConn(), owner = conn ? get("SELECT * FROM users WHERE id=?", conn.user_id) : get("SELECT * FROM users WHERE is_admin=1 ORDER BY id LIMIT 1");
  if (!owner) throw new HttpError(503, "The demo is not ready yet. Create the admin account first.");
  const o = await createOrder({ user: owner, conn, paise: 100, note: "Live demo", mode: conn ? "live" : "test", testResult: "" });
  return { token: o.token, mode: o.mode };
});

// ── Dashboard ──
const PAID = "user_id=? AND mode='live' AND status='PAID'";
const sum = (uid, from, to = Number.MAX_SAFE_INTEGER) => get(`SELECT COALESCE(SUM(amount),0) s, COUNT(*) n FROM orders WHERE ${PAID} AND paid_at>=? AND paid_at<?`, uid, from, to);
const row = (o) => ({ id: o.order_id, app: o.app, appName: appById[o.app]?.name || "Sandbox", name: o.customer_name || o.payer || "", amount: o.amount, asked: o.asked, status: o.status, at: o.paid_at || o.created_at, created: o.created_at, utr: o.utr, payer: o.payer, phone: o.customer_phone, note: o.note, proof: o.proof, late: !!o.late, left: secondsLeft(o) });
on("get", "/dashboard", user, (req) => {
  const u = req.user, t = now(), today = istDayStart(t), month = istDayStart(Date.parse(istMonth(t) + "-01T06:00:00Z")), p = planOf(u);
  const has = (sql, ...a) => Boolean(get(sql, ...a));
  return {
    today: sum(u.id, today), month: sum(u.id, month), total: sum(u.id, 0), wallet: balance(u.id, "credit") + balance(u.id, "earning"),
    plan: { ...p, used: usedThisMonth(u.id), apps: p.apps, usedApps: get("SELECT COUNT(*) n FROM connections WHERE user_id=?", u.id).n, usedLinks: get("SELECT COUNT(*) n FROM links WHERE user_id=? AND active=1", u.id).n },
    steps: { app: has("SELECT 1 x FROM connections WHERE user_id=?", u.id), qr: has("SELECT 1 x FROM orders WHERE user_id=?", u.id), paid: has(`SELECT 1 x FROM orders WHERE ${PAID}`, u.id), plan: p.id !== "free", alert: has("SELECT 1 x FROM connections WHERE user_id=? AND status='live'", u.id) },
    recent: all("SELECT * FROM orders WHERE user_id=? AND mode='live' AND status='PAID' ORDER BY paid_at DESC LIMIT 6", u.id).map(row),
    unmatched: get("SELECT COUNT(*) n FROM payments WHERE user_id=? AND state='unmatched' AND created_at>?", u.id, t - 7 * 86400_000).n,
  };
});
on("get", "/analytics", user, (req) => {
  const days = [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30, end = istDayStart(now()) + 86400_000, start = end - days * 86400_000;
  const series = Array.from({ length: days }, (_, i) => ({ day: istDay(start + i * 86400_000 + 3600_000), amount: 0, count: 0 })), at = new Map(series.map((s) => [s.day, s])), apps = {};
  for (const o of all(`SELECT app, amount, paid_at FROM orders WHERE ${PAID} AND paid_at>=? AND paid_at<?`, req.user.id, start, end)) {
    const s = at.get(istDay(o.paid_at)); if (s) { s.amount += o.amount; s.count++; }
    (apps[o.app] ||= { app: o.app, name: appById[o.app]?.name || o.app, color: appById[o.app]?.color, amount: 0, count: 0 }); apps[o.app].amount += o.amount; apps[o.app].count++;
  }
  return { days, series, before: sum(req.user.id, start - days * 86400_000, start), apps: Object.values(apps).sort((a, b) => b.amount - a.amount) };
});
on("get", "/transactions", user, (req) => {
  const u = req.user.id, t = now(), per = 20, page = Math.max(1, Number(req.query.page) || 1), f = String(req.query.f || "all"), q = clean(req.query.q, 40), st = String(req.query.s || "PAID");
  const from = { today: istDayStart(t), week: istDayStart(t) - 6 * 86400_000, month: istDayStart(Date.parse(istMonth(t) + "-01T06:00:00Z")) }[f] || 0;
  const status = ["PAID", "PENDING", "EXPIRED"].includes(st) ? st : "PAID", when = status === "PAID" ? "paid_at" : "created_at";
  let where = `user_id=? AND mode='live' AND status=? AND ${when}>=?`; const args = [u, status, from];
  if (q) { where += " AND (order_id LIKE ? ESCAPE '\\' OR utr LIKE ? ESCAPE '\\' OR customer_name LIKE ? ESCAPE '\\' OR payer LIKE ? ESCAPE '\\')"; const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`; args.push(like, like, like, like); }
  const s = get(`SELECT COUNT(*) n, COALESCE(SUM(amount),0) s FROM orders WHERE ${where}`, ...args);
  return { total: s.s, count: s.n, page, pages: Math.max(1, Math.ceil(s.n / per)), rows: all(`SELECT * FROM orders WHERE ${where} ORDER BY ${when} DESC LIMIT ? OFFSET ?`, ...args, per, (page - 1) * per).map(row) };
});
on("get", "/unmatched", user, (req) => all("SELECT id,app,amount,utr,payer,source,note,paid_at FROM payments WHERE user_id=? AND state='unmatched' ORDER BY paid_at DESC LIMIT 30", req.user.id).map((p) => ({ ...p, appName: appById[p.app]?.name || p.app })));
on("post", "/transactions/:id/approve", user, limit("approve", 60, 3600_000), (req) => row(approveByHand({ userId: req.user.id, orderId: req.params.id, utr: clean(req.body.utr, 20), actorId: req.user.id })));

// ── Connected apps ──
on("get", "/connections", user, (req) => conns.listOf(req.user.id));
on("post", "/connect", user, limit("connect", 15, 600_000), (req) => conns.connect(req.user, req.body));
on("post", "/connections/:id/update", user, limit("connect", 15, 600_000), (req) => conns.update(req.user, req.params.id, req.body));
on("post", "/connections/:id/check", user, limit("check", 12, 300_000), (req) => conns.recheck(req.user, req.params.id));
on("post", "/connections/:id/toggle", user, (req) => conns.toggle(req.user, req.params.id));
on("post", "/connections/:id/key", user, (req) => ({ key: conns.keyOf(conns.mine(req.user.id, req.params.id)) }));
on("post", "/connections/:id/new-key", user, (req) => ({ key: conns.newKey(req.user, req.params.id) }));
on("post", "/connections/:id/new-link", user, (req) => conns.newPhoneLink(req.user, req.params.id));
on("post", "/connections/:id/remove", user, (req) => conns.disconnect(req.user, req.params.id));
// A first real QR from the website itself, so a merchant can try their own app.
on("post", "/connections/:id/try", user, limit("try", 10, 300_000), async (req) => {
  const c = conns.mine(req.user.id, req.params.id), paise = toPaise(req.body.amount || "1");
  const o = await createOrder({ user: req.user, conn: c, paise, note: "Test from the dashboard" });
  return { token: o.token, order_id: o.order_id };
});

// ── Webhook ──
on("get", "/webhook", user, (req) => {
  const w = webhookOf(req.user.id);
  return { url: w.url, enabled: !!w.enabled, secret: w.secret, allowed: planOf(req.user).webhook, deliveries: all("SELECT d.id,d.event,d.state,d.attempts,d.code,d.error,d.next_at,d.created_at,d.done_at,o.order_id FROM deliveries d LEFT JOIN orders o ON o.id=d.order_id WHERE d.user_id=? ORDER BY d.created_at DESC LIMIT 25", req.user.id) };
});
on("post", "/webhook", user, (req) => {
  const on = Boolean(req.body.enabled), raw = clean(req.body.url, 500);
  if (on && !planOf(req.user).webhook) throw new HttpError(402, "Webhooks are part of the Starter and Pro plans.", "PLAN");
  const url = raw ? checkUrl(raw) : ""; if (on && !url) throw bad("Enter your webhook address first.");
  webhookOf(req.user.id);
  run("UPDATE webhooks SET url=?, enabled=?, updated_at=? WHERE user_id=?", url, on ? 1 : 0, now(), req.user.id);
});
on("post", "/webhook/secret", user, (req) => { newSecret(req.user.id); return { secret: webhookOf(req.user.id).secret }; });
on("post", "/webhook/test", user, limit("hooktest", 10, 300_000), (req) => { if (!planOf(req.user).webhook) throw new HttpError(402, "Webhooks are part of the Starter and Pro plans.", "PLAN"); return { id: queueTest(req.user.id) }; });
on("post", "/webhook/resend", user, limit("resend", 30, 300_000), (req) => resend(req.user.id, clean(req.body.id, 40)));

// ── Sandbox ──
on("get", "/sandbox", user, (req) => ({ key: auth.testKeyOf(req.user), keepDays: TEST_KEEP_MS / 86400_000, orders: all("SELECT * FROM orders WHERE user_id=? AND mode='test' ORDER BY id DESC LIMIT 15", req.user.id).map((o) => ({ ...row(o), token: o.token })) }));
on("post", "/sandbox/create", user, limit("sb", 30, 60_000), async (req) => {
  const o = await createOrder({ user: req.user, conn: null, paise: toPaise(req.body.amount), mode: "test", testResult: ["paid", "expired"].includes(req.body.result) ? req.body.result : "", name: "Test customer" });
  return { ...row(o), token: o.token };
});
on("post", "/sandbox/act", user, (req) => { const o = get("SELECT * FROM orders WHERE order_id=? AND user_id=? AND mode='test'", clean(req.body.id, 40), req.user.id); if (!o) throw new HttpError(404, "This test order was not found."); return row(setTest(o, req.body.result === "paid" ? "paid" : "expired")); });
on("post", "/sandbox/key", user, (req) => ({ key: auth.newTestKey(req.user.id) }));

// ── Payment page, links, QR branding ──
const linkView = (l) => ({ id: l.id, url: `${BASE_URL}/l/${l.slug}`, title: l.title, note: l.note, amount: l.amount, min: l.min_amount, askName: !!l.ask_name, askPhone: !!l.ask_phone, active: !!l.active, conn: l.connection_id, paid: get("SELECT COUNT(*) n, COALESCE(SUM(amount),0) s FROM orders WHERE link_id=? AND status='PAID'", l.id) });
const myLink = (req) => { const l = get("SELECT * FROM links WHERE id=? AND user_id=?", Number(req.params.id), req.user.id); if (!l) throw new HttpError(404, "This link was not found."); return l; };
const linkRoom = (u) => { const p = planOf(u), n = get("SELECT COUNT(*) n FROM links WHERE user_id=? AND active=1", u.id).n; if (p.links && n >= p.links) throw new HttpError(402, `Your ${p.name} plan allows ${p.links} active links. Switch one off or upgrade.`, "PLAN"); };
function linkInput(req) {
  const b = req.body, title = clean(b.title, 60), open = b.open === true, amount = open ? null : toPaise(b.amount), min = open ? toPaise(b.min || "1") : 100;
  if (title.length < 2) throw bad("Give the link a title.");
  if (!open && (amount === null || amount < 100 || amount > 1_00_000_00)) throw bad("Enter an amount between ₹1 and ₹1,00,000.");
  if (open && (min === null || min < 100)) throw bad("The smallest amount is ₹1.");
  const conn = b.conn ? conns.mine(req.user.id, b.conn).id : null;
  return [title, clean(b.note, 160), amount, min, b.askName ? 1 : 0, b.askPhone ? 1 : 0, conn];
}
on("get", "/paypage", user, (req) => ({ brand: brandOf(req.user), plan: planOf(req.user), code: req.user.ref_code, links: all("SELECT * FROM links WHERE user_id=? ORDER BY id DESC", req.user.id).map(linkView) }));
on("post", "/brand", user, (req) => { saveBrand(req.user, req.body); return brandOf(req.user); });
on("post", "/brand/logo", user, limit("logo", 20, 600_000), async (req) => { await saveLogo(req.user, req.body.which === "qr" ? "qr" : "logo", req.body.image); return brandOf(req.user); });
on("get", "/brand/:which.png", user, (req, res) => { const img = logoOf(req.user.id, req.params.which === "qr" ? "qr" : "logo"); if (!img) throw new HttpError(404, "No logo."); res.set("Content-Type", "image/png").send(Buffer.from(img)); });
on("get", "/brand-sample.png", user, async (req, res) => { const logo = ["own", "none"].includes(req.query.logo) ? req.query.logo : "default"; res.set("Content-Type", "image/png").send(await qrPng("Sample QR from your dashboard. Not for payment.", { logo, userId: req.user.id, version: get("SELECT length(qr_logo) n FROM branding WHERE user_id=?", req.user.id)?.n || 0 })); });
on("post", "/links", user, limit("links", 40, 600_000), (req) => { linkRoom(req.user); const v = linkInput(req); const id = run("INSERT INTO links(slug,user_id,title,note,amount,min_amount,ask_name,ask_phone,connection_id,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)", randomToken(6), req.user.id, ...v, now()).lastInsertRowid; return linkView(get("SELECT * FROM links WHERE id=?", Number(id))); });
on("post", "/links/:id", user, (req) => { const l = myLink(req); run("UPDATE links SET title=?,note=?,amount=?,min_amount=?,ask_name=?,ask_phone=?,connection_id=? WHERE id=?", ...linkInput(req), l.id); return linkView(myLink(req)); });
on("post", "/links/:id/toggle", user, (req) => { const l = myLink(req); if (!l.active) linkRoom(req.user); run("UPDATE links SET active=1-active WHERE id=?", l.id); return linkView(myLink(req)); });
on("post", "/links/:id/remove", user, (req) => { run("DELETE FROM links WHERE id=?", myLink(req).id); });
on("get", "/links/:id/orders", user, (req) => all("SELECT * FROM orders WHERE link_id=? ORDER BY id DESC LIMIT 50", myLink(req).id).map(row));

// ── Plan and wallet ──
on("get", "/plan", user, (req) => { const p = planOf(req.user); return { plan: p, used: usedThisMonth(req.user.id), credit: balance(req.user.id, "credit") + balance(req.user.id, "earning"), history: all("SELECT note,created_at FROM ledger WHERE user_id=? AND kind='plan' ORDER BY id DESC LIMIT 12", req.user.id) }; });
on("post", "/plan/buy", user, limit("buy", 10, 300_000), async (req) => {
  const p = plans()[req.body.plan], cycle = req.body.cycle === "year" ? "year" : "month"; let price = p?.[cycle];
  if (!p || p.id === "free") throw bad("Choose a paid plan.");
  const now_ = planOf(req.user); if (now_.id === "pro" && p.id === "starter") throw bad("Your Pro plan is still running. You can change after it ends.");
  if (!price) { activatePlan(req.user, p.id, cycle, 0, `free:${req.user.id}:${istMonth(now())}:${p.id}:${cycle}`); return { done: true }; }
  const c = req.body.coupon ? withCoupon(req.body.coupon, req.user.id, p.id, cycle, price) : null; if (c) price = c.price;
  if (req.body.pay === "wallet") {
    return tx(() => {
      const earn = balance(req.user.id, "earning"), credit = balance(req.user.id, "credit"), ref = `wallet:${req.user.id}:${randomToken(9)}`;
      if (earn + credit < price) throw bad(`Your wallet has ₹${rupees(earn + credit)}. This plan costs ₹${rupees(price)}.`);
      const fromCredit = Math.min(credit, price);
      if (fromCredit) addLedger(req.user.id, "credit", -fromCredit, "spend", `${p.name} plan`, ref + ":c");
      if (price - fromCredit) addLedger(req.user.id, "earning", -(price - fromCredit), "spend", `${p.name} plan`, ref + ":e");
      activatePlan(req.user, p.id, cycle, fromCredit, ref); if (c) recordUse(c.code, req.user.id, p.id, cycle, price, ref);
      return { done: true };
    });
  }
  const conn = houseConn(); if (!conn) throw new HttpError(503, "Plan payments are not open yet. Please contact support.");
  const o = await createOrder({ user: get("SELECT * FROM users WHERE id=?", conn.user_id), conn, paise: price, name: req.user.name, note: `${p.name} plan, 1 ${cycle}`, purpose: `plan:${req.user.id}:${p.id}:${cycle}${c ? ":" + c.code : ""}` });
  return { token: o.token };
});
on("post", "/plan/coupon", user, limit("coupon", 20, 600_000), (req) => { const p = plans()[req.body.plan], cycle = req.body.cycle === "year" ? "year" : "month"; if (!p?.[cycle]) throw bad("Choose a paid plan."); return withCoupon(req.body.code, req.user.id, p.id, cycle, p[cycle]); });
on("get", "/wallet", user, (req) => ({ credit: balance(req.user.id, "credit"), earning: balance(req.user.id, "earning"), rows: all("SELECT bucket,amount,kind,note,created_at FROM ledger WHERE user_id=? AND amount<>0 ORDER BY id DESC LIMIT 40", req.user.id), payouts: all("SELECT id,amount,upi_id,status,utr,created_at FROM withdrawals WHERE user_id=? ORDER BY id DESC LIMIT 20", req.user.id) }));
on("post", "/wallet/add", user, limit("buy", 10, 300_000), async (req) => {
  const paise = toPaise(req.body.amount); if (!paise || paise < 1000 || paise > 10_000_00) throw bad("Add between ₹10 and ₹10,000.");
  const conn = houseConn(); if (!conn) throw new HttpError(503, "Adding money is not open yet. Please contact support.");
  const o = await createOrder({ user: get("SELECT * FROM users WHERE id=?", conn.user_id), conn, paise, name: req.user.name, note: "Wallet top-up", purpose: `credit:${req.user.id}` });
  return { token: o.token };
});
on("post", "/wallet/withdraw", user, limit("wd", 6, 3600_000), (req) => tx(() => {
  const paise = toPaise(req.body.amount), upi = clean(req.body.upi_id, 100).toLowerCase(), min = site().minWithdraw;
  if (!paise || paise < min) throw bad(`The smallest withdrawal is ₹${rupees(min)}.`);
  if (!isUpi(upi)) throw bad("Enter a valid UPI ID.");
  if (balance(req.user.id, "earning") < paise) throw bad("Only referral earnings can be withdrawn, and you do not have that much yet.");
  const id = Number(run("INSERT INTO withdrawals(user_id,amount,upi_id,created_at) VALUES(?,?,?,?)", req.user.id, paise, upi, now()).lastInsertRowid);
  addLedger(req.user.id, "earning", -paise, "withdraw", `To ${upi}`, `wd:${id}`); audit(req.user.id, "withdraw", `${rupees(paise)} ${upi}`, req.ip);
  return { id };
}));
on("get", "/referral", user, (req) => ({
  link: `${BASE_URL}/?ref=${req.user.ref_code}`, code: req.user.ref_code, percent: site().referralPercent, min: site().minWithdraw, earning: balance(req.user.id, "earning"),
  earned: get("SELECT COALESCE(SUM(amount),0) s FROM ledger WHERE user_id=? AND kind='referral'", req.user.id).s, paid: get("SELECT COUNT(DISTINCT user_id) n FROM ledger WHERE kind='plan' AND user_id IN (SELECT id FROM users WHERE referred_by=?)", req.user.id).n,
  people: all("SELECT name,created_at,plan FROM users WHERE referred_by=? ORDER BY id DESC LIMIT 50", req.user.id).map((p) => ({ name: p.name.split(" ")[0].slice(0, 12), at: p.created_at, plan: p.plan })),
}));

// ── Account ──
on("get", "/account", user, (req) => ({ user: auth.publicUser(req.user), ips: JSON.parse(req.user.ip_list), ip: String(req.ip).replace(/^::ffff:/, ""), prefs: { daily: false, plan: true, ...JSON.parse(req.user.prefs) }, sessions: auth.sessionsOf(req), plan: planOf(req.user), connections: conns.listOf(req.user.id), mail: mailOn() }));
on("post", "/account/profile", user, (req) => { const name = clean(req.body.name, 60), phone = clean(req.body.phone, 20).replace(/[\s-]/g, "").replace(/^(\+?91|0)(?=\d{10}$)/, ""); if (name.length < 2) throw bad("Enter your name."); if (phone && !isMobile(phone)) throw bad("Enter a 10-digit mobile number."); run("UPDATE users SET name=?, phone=? WHERE id=?", name, phone, req.user.id); });
on("post", "/account/password", user, auth.changePassword);
on("post", "/account/logout-others", user, (req) => { run("DELETE FROM sessions WHERE user_id=? AND id<>?", req.user.id, req.sessionId); });
on("post", "/account/ips", user, (req) => {
  const list = [...new Set([].concat(req.body.ips || []).map((x) => clean(x, 60)).filter(Boolean))];
  if (list.length > 20) throw bad("You can add up to 20 addresses.");
  const wrong = list.find((x) => !parseIpEntry(x)); if (wrong) throw bad(`${wrong} is not a valid IP address.`);
  run("UPDATE users SET ip_list=? WHERE id=?", JSON.stringify(list), req.user.id); audit(req.user.id, "ip list", list.join(" "), req.ip);
});
on("post", "/account/prefs", user, (req) => { run("UPDATE users SET prefs=? WHERE id=?", JSON.stringify({ daily: !!req.body.daily, plan: !!req.body.plan }), req.user.id); });

// ── Setup help and feedback ──
const reqRow = (r) => ({ id: r.id, kind: r.kind, app: r.app, link: r.link, body: r.body, status: r.status, reply: r.reply, image: Boolean(r.image), at: r.created_at });
on("get", "/requests/:type", user, (req) => all("SELECT * FROM requests WHERE user_id=? AND type=? ORDER BY id DESC LIMIT 30", req.user.id, req.params.type === "setup" ? "setup" : "feedback").map(reqRow));
on("post", "/requests/setup", user, limit("rq", 6, 3600_000), (req) => {
  if (!site().setupOpen) throw bad("Setup requests are closed right now.");
  const b = req.body, body = cleanText(b.body, 2000), contact = clean(b.contact, 60); if (contact.length < 4) throw bad("Enter your Telegram or WhatsApp."); if (body.length < 10) throw bad("Tell us a little more about what you need.");
  const kind = ["Website", "Telegram bot", "App", "Other"].includes(b.kind) ? b.kind : "Other";
  run("INSERT INTO requests(user_id,type,kind,app,link,contact,body,created_at,updated_at) VALUES(?,'setup',?,?,?,?,?,?,?)", req.user.id, kind, clean(b.app, 40), clean(b.link, 200), contact, body, now(), now()); audit(req.user.id, "setup request", kind);
});
on("post", "/requests/feedback", user, limit("rq", 6, 3600_000), async (req) => {
  const body = cleanText(req.body.body, 2000); if (body.length < 5) throw bad("Write a little more.");
  const image = req.body.image ? await cleanImage(req.body.image, 1400) : null, kind = ["Idea", "Problem", "Other"].includes(req.body.kind) ? req.body.kind : "Other";
  run("INSERT INTO requests(user_id,type,kind,body,image,created_at,updated_at) VALUES(?,'feedback',?,?,?,?,?)", req.user.id, kind, body, image, now(), now()); audit(req.user.id, "feedback", kind);
});
