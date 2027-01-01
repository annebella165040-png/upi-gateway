// The rest of the admin page: sales, coupons, connected apps, webhooks, notices, videos, email, alerts, server, team and log.
import { all, get, run, tx, now, audit } from "../db.js";
import { resetLink, weakPass } from "../auth.js";
import { appById, APPS, METHOD_INFO } from "../connectors/index.js";
import * as conns from "../connections.js";
import { balance, planOf, plans, saveSite, site, usedThisMonth, youtubeId } from "../site.js";
import { bad, clean, cleanText, HttpError, isEmail, istDay, istDayStart, istMonth, istString, rupees, toPaise } from "../util.js";
import { cleanCode, CODE, offText } from "../coupons.js";
import { mailView, removeMail, saveMail, sendMail } from "../mailer.js";
import * as alerts from "../alerts.js";
import { copyNow, facts, reach } from "../health.js";
import { mailboxes } from "../verify/email.js";
import { resend } from "../webhooks.js";
import { csv, like, on, pageOf, person, strong } from "./admin-kit.js";

const DAY = 86400_000, appName = (id) => appById[id]?.name || (id === "sandbox" ? "Sandbox" : id);
const monthStart = (t) => istDayStart(Date.parse(istMonth(t) + "-01T06:00:00Z"));
const dayEnd = (v) => (/^\d{4}-\d\d-\d\d$/.test(v || "") ? istDayStart(Date.parse(v + "T06:00:00Z")) + DAY - 1 : null);
const paged = (req, per, count, rows) => { const page = pageOf(req); return { page, pages: Math.max(1, Math.ceil(count / per)), count, rows: rows(per, (page - 1) * per) }; };

// ── Counts beside the menu ──
on("get", "/counts", () => ({
  requests: get("SELECT COUNT(*) n FROM requests WHERE status='new'").n, payouts: get("SELECT COUNT(*) n FROM withdrawals WHERE status='pending'").n,
  connections: get("SELECT COUNT(*) n FROM connections WHERE status='error'").n, hooks: get("SELECT COUNT(*) n FROM deliveries WHERE state='failed' AND created_at>?", now() - DAY).n,
  unmatched: get("SELECT COUNT(*) n FROM payments WHERE state='unmatched' AND created_at>?", now() - DAY).n,
}));

// ── Overview: one line per day ──
on("get", "/trend", (req) => {
  const days = [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30, end = istDayStart(now()) + DAY, start = end - days * DAY;
  const series = Array.from({ length: days }, (_, i) => ({ day: istDay(start + i * DAY + 3600_000), amount: 0, count: 0, people: 0, sales: 0 })), at = new Map(series.map((s) => [s.day, s])), apps = {};
  const app = (id) => (apps[id] ||= { app: id, name: appName(id), amount: 0, count: 0, ended: 0 });
  for (const o of all("SELECT app,amount,asked,purpose,paid_at FROM orders WHERE mode='live' AND status='PAID' AND paid_at>=? AND paid_at<?", start, end)) { const s = at.get(istDay(o.paid_at)); s.amount += o.amount; s.count++; if (o.purpose) s.sales += o.asked; const a = app(o.app); a.amount += o.amount; a.count++; }
  for (const u of all("SELECT created_at FROM users WHERE created_at>=? AND created_at<?", start, end)) at.get(istDay(u.created_at)).people++;
  for (const o of all("SELECT app, COUNT(*) n FROM orders WHERE mode='live' AND status='EXPIRED' AND created_at>=? AND created_at<? GROUP BY app", start, end)) app(o.app).ended = o.n;
  const from = start - days * DAY, b = get("SELECT COUNT(*) n, COALESCE(SUM(amount),0) s, COALESCE(SUM(CASE WHEN purpose<>'' THEN asked ELSE 0 END),0) p FROM orders WHERE mode='live' AND status='PAID' AND paid_at>=? AND paid_at<?", from, start);
  return { days, series, before: { amount: b.s, count: b.n, sales: b.p, people: get("SELECT COUNT(*) n FROM users WHERE created_at>=? AND created_at<?", from, start).n }, apps: Object.values(apps).sort((x, y) => y.amount - x.amount) };
});

// ── One person ──
const orderRow = (o) => ({ id: o.order_id, app: o.app, appName: appName(o.app), amount: o.amount, status: o.status, at: o.paid_at || o.created_at, utr: o.utr, purpose: o.purpose.split(":")[0] });
on("get", "/users/:id", (req) => {
  const u = person(req.params.id), p = planOf(u), one = (sql, ...a) => get(sql, u.id, ...a), by = u.referred_by && get("SELECT id,name FROM users WHERE id=?", u.referred_by), w = one("SELECT url,enabled FROM webhooks WHERE user_id=?");
  return {
    user: { id: u.id, name: u.name, email: u.email, phone: u.phone, admin: !!u.is_admin, blocked: !!u.blocked, created: u.created_at, login: u.last_login, google: Boolean(u.google_id), password: Boolean(u.pass_hash), code: u.ref_code, by: by || null },
    plan: p, used: usedThisMonth(u.id), credit: balance(u.id, "credit"), earning: balance(u.id, "earning"), note: one("SELECT note FROM person_notes WHERE user_id=?")?.note || "",
    paid: one("SELECT COUNT(*) n, COALESCE(SUM(amount),0) s FROM orders WHERE user_id=? AND mode='live' AND status='PAID'"), month: one("SELECT COUNT(*) n, COALESCE(SUM(amount),0) s FROM orders WHERE user_id=? AND mode='live' AND status='PAID' AND paid_at>=?", monthStart(now())), ended: one("SELECT COUNT(*) n FROM orders WHERE user_id=? AND mode='live' AND status='EXPIRED'").n,
    invited: one("SELECT COUNT(*) n FROM users WHERE referred_by=?").n, devices: one("SELECT COUNT(*) n FROM sessions WHERE user_id=? AND expires_at>?", now()).n, links: one("SELECT COUNT(*) n FROM links WHERE user_id=? AND active=1").n, webhook: w?.url ? { host: new URL(w.url).host, on: !!w.enabled } : null,
    connections: all("SELECT * FROM connections WHERE user_id=? ORDER BY id", u.id).map(connRow), orders: all("SELECT * FROM orders WHERE user_id=? AND mode='live' ORDER BY id DESC LIMIT 8", u.id).map(orderRow),
    ledger: all("SELECT bucket,amount,kind,note,created_at FROM ledger WHERE user_id=? ORDER BY id DESC LIMIT 8", u.id), requests: all("SELECT id,type,kind,body,status,created_at FROM requests WHERE user_id=? ORDER BY id DESC LIMIT 5", u.id).map((r) => ({ ...r, body: r.body.slice(0, 140) })),
    log: all("SELECT action,detail,ip,created_at FROM audit WHERE user_id=? ORDER BY id DESC LIMIT 12", u.id),
  };
});
on("post", "/users/:id/signout", (req) => { const u = person(req.params.id); run("DELETE FROM sessions WHERE user_id=? AND id<>?", u.id, req.sessionId); audit(req.user.id, "admin: log out", u.email, req.ip); });
on("post", "/users/:id/note", (req) => { const u = person(req.params.id), note = cleanText(req.body.note, 2000); note ? run("INSERT INTO person_notes(user_id,note,updated_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET note=excluded.note, updated_at=excluded.updated_at", u.id, note, now()) : run("DELETE FROM person_notes WHERE user_id=?", u.id); });
on("post", "/users/:id/reset-link", strong((req) => { const u = person(req.params.id); if (u.is_admin) throw bad("An admin changes their own password in Account."); if (u.blocked) throw bad("This account is blocked. Unblock it first."); audit(req.user.id, "admin: password link", u.email, req.ip); return { link: resetLink(u) }; }));

// ── One payment, and the files for Excel ──
on("get", "/orders/:id", (req) => {
  const o = get("SELECT o.*, u.name owner, u.email, c.method FROM orders o JOIN users u ON u.id=o.user_id LEFT JOIN connections c ON c.id=o.connection_id WHERE o.order_id=?", clean(req.params.id, 40)); if (!o) throw new HttpError(404, "This payment was not found.");
  return { ...orderRow(o), ownerId: o.user_id, owner: o.owner, email: o.email, mode: o.mode, asked: o.asked, payer: o.payer, customer: o.customer_name, phone: o.customer_phone, note: o.note, upi: o.upi_id, proof: o.proof, method: METHOD_INFO[o.method]?.name || "", late: !!o.late, created: o.created_at, expires: o.expires_at, paid: o.paid_at, hooks: all("SELECT id,event,state,attempts,code,error,created_at FROM deliveries WHERE order_id=? ORDER BY created_at", o.id) };
});
on("get", "/export/orders.csv", strong((req, res) => {
  const [w, a] = orderWhere(req); audit(req.user.id, "admin: payments file", "", req.ip);
  csv(res, `payments-${istDay(now())}.csv`, ["Order ID", "Status", "Amount", "Price asked", "App", "Shop", "Shop email", "UTR", "Paid by", "Customer", "Created", "Paid"], all(`SELECT o.*, u.name owner, u.email FROM orders o JOIN users u ON u.id=o.user_id WHERE ${w} ORDER BY o.id DESC LIMIT 50000`, ...a).map((o) => [o.order_id, o.status, rupees(o.amount), rupees(o.asked), appName(o.app), o.owner, o.email, o.utr && " " + o.utr, o.payer, o.customer_name, istString(o.created_at), o.paid_at ? istString(o.paid_at) : ""]));
}));
on("get", "/export/people.csv", strong((req, res) => {
  audit(req.user.id, "admin: people file", "", req.ip);
  csv(res, `people-${istDay(now())}.csv`, ["Name", "Email", "Phone", "Plan", "Plan ends", "Joined", "Last login", "Payments", "Received", "Blocked"], all("SELECT u.*, (SELECT COUNT(*) FROM orders o WHERE o.user_id=u.id AND o.mode='live' AND o.status='PAID') n, (SELECT COALESCE(SUM(amount),0) FROM orders o WHERE o.user_id=u.id AND o.mode='live' AND o.status='PAID') s FROM users u ORDER BY u.id DESC LIMIT 50000").map((u) => { const p = planOf(u); return [u.name, u.email, u.phone, p.name, p.until ? istDay(p.until) : "", istDay(u.created_at), u.last_login ? istString(u.last_login) : "", u.n, rupees(u.s), u.blocked ? "Yes" : ""]; }));
}));
/** The filters of the Payments page, shared by the list and the file. */
export function orderWhere(req) {
  const q = req.query, st = ["PAID", "PENDING", "EXPIRED"].includes(q.s) ? q.s : "", app = appById[q.app] ? q.app : "", days = { 1: 1, 7: 7, 30: 30 }[q.d], from = days ? istDayStart(now()) - (days - 1) * DAY : 0, l = like(q.q, 40);
  return [`o.mode='live' AND (?='' OR o.status=?) AND (?='' OR o.app=?) AND o.created_at>=? AND (?='' OR o.purpose<>'') AND (o.order_id LIKE ? ESCAPE '\\' OR o.utr LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\' OR o.payer LIKE ? ESCAPE '\\')`, [st, st, app, app, from, q.k === "sales" ? "y" : "", l, l, l, l]];
}

// ── Money that matched no order ──
on("get", "/unmatched", (req) => {
  const l = like(req.query.q), w = "p.state='unmatched' AND (p.utr LIKE ? ESCAPE '\\' OR p.payer LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\' OR u.name LIKE ? ESCAPE '\\')", a = [l, l, l, l];
  return paged(req, 25, get(`SELECT COUNT(*) n FROM payments p JOIN users u ON u.id=p.user_id WHERE ${w}`, ...a).n, (n, skip) => all(`SELECT p.*, u.name owner, u.email FROM payments p JOIN users u ON u.id=p.user_id WHERE ${w} ORDER BY p.id DESC LIMIT ? OFFSET ?`, ...a, n, skip).map((p) => {
    // An open or ended order of the same shop, close in time and price, is the likely reason.
    const near = get("SELECT order_id,amount,status FROM orders WHERE user_id=? AND mode='live' AND status<>'PAID' AND abs(amount-?)<=100 AND created_at BETWEEN ? AND ? ORDER BY abs(amount-?) LIMIT 1", p.user_id, p.amount, p.paid_at - 2 * 3600_000, p.paid_at + 600_000, p.amount);
    return { id: p.id, ownerId: p.user_id, owner: p.owner, email: p.email, app: p.app, appName: appName(p.app), amount: p.amount, utr: p.utr, payer: p.payer, source: p.source, note: p.note, at: p.paid_at, near: near || null };
  }));
});

// ── Plan sales ──
on("get", "/sales", (req) => {
  const t = now(), m = monthStart(t), before = monthStart(m - DAY), sum = (from, to = Number.MAX_SAFE_INTEGER) => get("SELECT COUNT(*) n, COALESCE(SUM(asked),0) s FROM orders WHERE purpose<>'' AND mode='live' AND status='PAID' AND paid_at>=? AND paid_at<?", from, to);
  const n = get("SELECT COUNT(*) n FROM orders WHERE purpose<>'' AND mode='live' AND status='PAID'").n;
  return {
    month: sum(m), last: sum(before, m), total: sum(0), plans: Object.values(plans()).filter((p) => p.id !== "free").map((p) => ({ id: p.id, name: p.name, n: get("SELECT COUNT(*) n FROM users WHERE plan=? AND plan_until>? AND is_admin=0", p.id, t).n })),
    ending: all("SELECT id,name,email,plan,plan_until FROM users WHERE plan<>'free' AND is_admin=0 AND plan_until BETWEEN ? AND ? ORDER BY plan_until LIMIT 30", t, t + 14 * DAY).map((u) => ({ id: u.id, name: u.name, email: u.email, plan: plans()[u.plan]?.name, until: u.plan_until })),
    // Plans paid from a wallet. They stay out of the totals: a top-up is counted on the day the money arrives.
    wallet: all("SELECT l.note, l.ref, l.created_at, u.id uid, u.name, u.email FROM ledger l JOIN users u ON u.id=l.user_id WHERE l.kind='plan' AND l.ref LIKE 'wallet:%' ORDER BY l.id DESC LIMIT 20").map((l) => { const ref = l.ref.replace(/:plan$/, ""), [plan, cycle] = l.note.split(" plan, 1 "); return { what: `${plans()[plan]?.name || plan}, 1 ${cycle}`, at: l.created_at, person: { id: l.uid, name: l.name, email: l.email }, amount: -get("SELECT COALESCE(SUM(amount),0) s FROM ledger WHERE kind='spend' AND ref IN (?,?)", ref + ":c", ref + ":e").s, coupon: get("SELECT c.code FROM coupon_uses x JOIN coupons c ON c.id=x.coupon_id WHERE x.ref=?", ref)?.code || "" }; }),
    ...paged(req, 20, n, (per, skip) => all("SELECT * FROM orders WHERE purpose<>'' AND mode='live' AND status='PAID' ORDER BY paid_at DESC LIMIT ? OFFSET ?", per, skip).map((o) => { const [kind, uid, plan, cycle, code] = o.purpose.split(":"), u = get("SELECT id,name,email FROM users WHERE id=?", Number(uid)); return { id: o.order_id, what: kind === "plan" ? `${plans()[plan]?.name || plan}, 1 ${cycle}` : "Wallet money", coupon: code || "", amount: o.asked, at: o.paid_at, person: u || null, app: o.app }; })),
  };
});

// ── Coupons ──
on("get", "/coupons", () => ({ plans: Object.values(plans()).filter((p) => p.id !== "free").map((p) => ({ id: p.id, name: p.name })), rows: all("SELECT c.*, (SELECT COUNT(*) FROM coupon_uses x WHERE x.coupon_id=c.id) used, (SELECT COALESCE(SUM(saved),0) FROM coupon_uses x WHERE x.coupon_id=c.id) saved, (SELECT COALESCE(SUM(paid),0) FROM coupon_uses x WHERE x.coupon_id=c.id) paid FROM coupons c ORDER BY c.id DESC").map((c) => ({ id: c.id, code: c.code, kind: c.kind, value: c.value, text: offText(c), plan: c.plan, cycle: c.cycle, max: c.max_uses, until: c.until, day: c.until ? istDay(c.until) : "", on: !!c.active, ended: Boolean(c.until && c.until < now()), used: c.used, saved: c.saved, paid: c.paid })) }));
on("post", "/coupons", (req) => {
  const b = req.body, code = cleanCode(b.code), kind = b.kind === "flat" ? "flat" : "percent", value = kind === "flat" ? toPaise(b.value) : Number(b.value), max = Number(b.max || 0), until = b.day ? dayEnd(b.day) : null, id = Number(b.id) || 0;
  if (!CODE.test(code)) throw bad("A code has 3 to 20 letters and numbers, for example DIWALI20.");
  if (kind === "percent" ? !(Number.isInteger(value) && value >= 1 && value <= 90) : !value || value < 100) throw bad(kind === "percent" ? "The discount is a whole number from 1 to 90 percent." : "The discount is at least ₹1.");
  if (!Number.isInteger(max) || max < 0 || max > 1e6) throw bad("The number of uses is not valid."); if (b.day && (!until || until < now())) throw bad("Choose a last day that is not over yet.");
  const plan = plans()[b.plan] && b.plan !== "free" ? b.plan : "", cycle = ["month", "year"].includes(b.cycle) ? b.cycle : "";
  if (get("SELECT 1 x FROM coupons WHERE code=? AND id<>?", code, id)) throw bad("This code exists already.");
  if (id) run("UPDATE coupons SET code=?,kind=?,value=?,plan=?,cycle=?,max_uses=?,until=? WHERE id=?", code, kind, value, plan, cycle, max, until, id);
  else run("INSERT INTO coupons(code,kind,value,plan,cycle,max_uses,until,created_at) VALUES(?,?,?,?,?,?,?,?)", code, kind, value, plan, cycle, max, until, now());
  audit(req.user.id, "admin: coupon", code, req.ip);
});
on("post", "/coupons/:id/toggle", (req) => { run("UPDATE coupons SET active=1-active WHERE id=?", Number(req.params.id)); });
on("post", "/coupons/:id/remove", (req) => { const id = Number(req.params.id); if (get("SELECT 1 x FROM coupon_uses WHERE coupon_id=?", id)) throw bad("People have used this coupon. Switch it off instead, so the history stays."); run("DELETE FROM coupons WHERE id=?", id); });

// ── Referrals ──
on("get", "/referrals", () => ({
  percent: site().referralPercent, min: site().minWithdraw, invited: get("SELECT COUNT(*) n FROM users WHERE referred_by IS NOT NULL").n, earned: get("SELECT COALESCE(SUM(amount),0) s FROM ledger WHERE kind='referral'").s, waiting: get("SELECT COALESCE(SUM(amount),0) s FROM ledger WHERE bucket='earning'").s,
  rows: all("SELECT u.id,u.name,u.email,COUNT(x.id) invited,(SELECT COUNT(DISTINCT l.user_id) FROM ledger l JOIN users y ON y.id=l.user_id WHERE l.kind='plan' AND y.referred_by=u.id) bought,(SELECT COALESCE(SUM(amount),0) FROM ledger l WHERE l.user_id=u.id AND l.kind='referral') earned,(SELECT COALESCE(SUM(amount),0) FROM ledger l WHERE l.user_id=u.id AND l.bucket='earning') balance FROM users u JOIN users x ON x.referred_by=u.id GROUP BY u.id ORDER BY earned DESC, invited DESC LIMIT 50"),
}));

// ── Connected apps of every shop ──
const connRow = (c) => ({ id: c.id, app: c.app, name: appName(c.app), method: c.method, methodName: METHOD_INFO[c.method]?.name || c.method, upi: c.upi_id, status: c.status, note: c.status_note, lastCheck: c.last_check, lastAlert: c.last_alert, created: c.created_at, ...(c.owner ? { owner: c.owner, email: c.email, ownerId: c.user_id } : {}) });
on("get", "/connections", (req) => {
  const st = ["live", "waiting", "error", "off"].includes(req.query.s) ? req.query.s : "", app = appById[req.query.app] ? req.query.app : "", l = like(req.query.q), w = "(?='' OR c.status=?) AND (?='' OR c.app=?) AND (u.name LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\' OR c.upi_id LIKE ? ESCAPE '\\')", a = [st, st, app, app, l, l, l];
  return { totals: Object.fromEntries(all("SELECT status, COUNT(*) n FROM connections GROUP BY status").map((r) => [r.status, r.n])), readers: mailboxes(), ...paged(req, 25, get(`SELECT COUNT(*) n FROM connections c JOIN users u ON u.id=c.user_id WHERE ${w}`, ...a).n, (n, skip) => all(`SELECT c.*, u.name owner, u.email FROM connections c JOIN users u ON u.id=c.user_id WHERE ${w} ORDER BY c.status='error' DESC, c.id DESC LIMIT ? OFFSET ?`, ...a, n, skip).map(connRow)) };
});
const owner = (req) => { const c = get("SELECT user_id FROM connections WHERE id=?", Number(req.params.id)); if (!c) throw new HttpError(404, "This app is not connected any more."); return { id: c.user_id }; };
const fresh = (id) => connRow(get("SELECT c.*, u.name owner, u.email FROM connections c JOIN users u ON u.id=c.user_id WHERE c.id=?", Number(id)));
on("post", "/connections/:id/check", async (req) => { await conns.recheck(owner(req), req.params.id); return fresh(req.params.id); });
on("post", "/connections/:id/toggle", (req) => { conns.toggle(owner(req), req.params.id); const c = fresh(req.params.id); audit(req.user.id, `admin: app ${c.status === "off" ? "off" : "on"}`, `${c.email} ${c.app}`, req.ip); return c; });

// ── Webhook messages of every shop ──
on("get", "/hooks", (req) => {
  const st = ["ok", "waiting", "failed"].includes(req.query.s) ? req.query.s : "", l = like(req.query.q), w = "(?='' OR d.state=?) AND (u.email LIKE ? ESCAPE '\\' OR u.name LIKE ? ESCAPE '\\' OR COALESCE(o.order_id,'') LIKE ? ESCAPE '\\')", a = [st, st, l, l, l], from = "FROM deliveries d JOIN users u ON u.id=d.user_id LEFT JOIN orders o ON o.id=d.order_id LEFT JOIN webhooks h ON h.user_id=d.user_id";
  const week = now() - 7 * DAY, c = (s) => get("SELECT COUNT(*) n FROM deliveries WHERE state=? AND created_at>?", s, week).n;
  return { week: { ok: c("ok"), failed: c("failed"), waiting: c("waiting") }, ...paged(req, 25, get(`SELECT COUNT(*) n ${from} WHERE ${w}`, ...a).n, (n, skip) => all(`SELECT d.*, u.name owner, u.email, o.order_id oid, h.url ${from} WHERE ${w} ORDER BY d.created_at DESC LIMIT ? OFFSET ?`, ...a, n, skip).map((d) => { let host = ""; try { host = new URL(d.url).host; } catch { /* no address */ } return { id: d.id, event: d.event, state: d.state, tries: d.attempts, code: d.code, error: d.error, next: d.next_at, at: d.created_at, order: d.oid || "", owner: d.owner, email: d.email, ownerId: d.user_id, host }; })) };
});
on("post", "/hooks/:id/resend", (req) => { const d = get("SELECT user_id,id FROM deliveries WHERE id=?", clean(req.params.id, 40)); if (!d) throw new HttpError(404, "This message was not found."); resend(d.user_id, d.id); });

// ── Notices ──
const GROUPS = ["all", "members", "free", "paid", "starter", "pro", "ended"];
on("get", "/notices", () => all("SELECT * FROM notices ORDER BY id DESC LIMIT 100").map((n) => ({ ...n, popup: !!n.popup, active: !!n.active, day: n.until ? istDay(n.until) : "", ended: Boolean(n.until && n.until < now()) })));
on("post", "/notices", (req) => {
  const b = req.body, title = clean(b.title, 80), body = cleanText(b.body, 600), button = clean(b.button, 30); let link = clean(b.link, 300), until = b.day ? dayEnd(b.day) : null;
  if (title.length < 2) throw bad("Give the notice a title."); if (b.day && !until) throw bad("Choose a valid last day.");
  if (link && !/^\/\?v=[a-z]+$/.test(link)) { try { const u = new URL(link); if (u.protocol !== "https:") throw 0; link = u.href; } catch { throw bad("The button link starts with https://"); } }
  const v = [title, body, button, link, GROUPS.includes(b.audience) ? b.audience : "all", b.popup ? 1 : 0, until];
  if (Number(b.id)) run("UPDATE notices SET title=?,body=?,button=?,link=?,audience=?,popup=?,until=? WHERE id=?", ...v, Number(b.id)); else run("INSERT INTO notices(title,body,button,link,audience,popup,until,created_at) VALUES(?,?,?,?,?,?,?,?)", ...v, now());
  audit(req.user.id, "admin: notice", title, req.ip);
});
on("post", "/notices/:id/toggle", (req) => { run("UPDATE notices SET active=1-active WHERE id=?", Number(req.params.id)); });
on("post", "/notices/:id/remove", (req) => { run("DELETE FROM notices WHERE id=?", Number(req.params.id)); });

// ── Videos ──
on("get", "/videos", () => ({ videos: site().videos, apps: APPS.map((a) => ({ id: a.id, name: a.name })) }));
on("post", "/videos", (req) => {
  const out = { per: {} }, yt = (v, what) => { const t = clean(v, 200); if (t && !youtubeId(t)) throw bad(`${what}: this is not a YouTube video link.`); return t; };
  for (const [k, what] of [["apps", "Connect Apps"], ["dashboard", "Dashboard"], ["home", "Home"]]) { const v = req.body[k] || {}, mode = ["built", "youtube", "off"].includes(v.mode) ? v.mode : "built", url = yt(v.url, what); if (mode === "youtube" && !url) throw bad(`${what}: paste the YouTube link first.`); out[k] = { mode, url }; }
  for (const a of APPS) { const u = yt(req.body.per?.[a.id], a.name); if (u) out.per[a.id] = u; }
  saveSite({ videos: out }); audit(req.user.id, "admin: videos", "", req.ip);
});

// ── Email of the site ──
on("get", "/mail", (req) => ({ ...mailView(), me: req.user.email, weak: weakPass(req.user.id) }));
on("post", "/mail", strong(async (req) => { await saveMail(req.body); audit(req.user.id, "admin: mailbox saved", "", req.ip); return mailView(); }));
on("post", "/mail/remove", strong((req) => { removeMail(); audit(req.user.id, "admin: mailbox removed", "", req.ip); return mailView(); }));
on("post", "/mail/test", strong(async (req) => { try { if (!(await sendMail(req.user.email, `Test from ${site().name}`, ["This is a test message. The mailbox of your website works."]))) throw bad("Save the mailbox first."); } catch (e) { throw e.status ? e : bad(`The message could not be sent (${clean(e.code || e.message, 80)}).`); } return { to: req.user.email }; }));

// ── Telegram alerts ──
on("get", "/alerts", (req) => ({ ...alerts.alertView(), weak: weakPass(req.user.id) }));
on("post", "/alerts/key", strong(async (req) => { await alerts.saveBot(req.body.key); audit(req.user.id, "admin: alert bot saved", "", req.ip); return alerts.alertView(); }));
on("get", "/alerts/chats", strong(() => alerts.findChats()));
on("post", "/alerts/chat", strong(async (req) => { await alerts.saveChat(req.body.chat, req.body.name); return alerts.alertView(); }));
on("post", "/alerts/events", (req) => { alerts.saveEvents(req.body.on); });
on("post", "/alerts/test", strong(() => alerts.testAlert()));
on("post", "/alerts/remove", strong((req) => { alerts.removeBot(); audit(req.user.id, "admin: alert bot removed", "", req.ip); return alerts.alertView(); }));

// ── Server and copies ──
on("get", "/server", () => ({ ...facts(), readers: mailboxes() }));
on("get", "/server/reach", () => reach());
on("post", "/server/copy", async (req) => { const c = await copyNow(); audit(req.user.id, "admin: copy made", "", req.ip); return c; });

// ── Admins and the log ──
on("get", "/team", (req) => ({ weak: weakPass(req.user.id), rows: all("SELECT id,name,email,last_login,google_id FROM users WHERE is_admin=1 ORDER BY id").map((u) => ({ id: u.id, name: u.name, email: u.email, login: u.last_login, me: u.id === req.user.id, weak: weakPass(u.id) })) }));
on("post", "/team", strong((req) => { const email = clean(req.body.email, 160).toLowerCase(), u = isEmail(email) && get("SELECT * FROM users WHERE email=?", email); if (!u) throw bad("There is no account with this email. Ask the person to sign up first."); if (u.is_admin) throw bad("This person is an admin already."); if (u.blocked) throw bad("This account is blocked."); run("UPDATE users SET is_admin=1 WHERE id=?", u.id); audit(req.user.id, "admin: added", u.email, req.ip); }));
on("post", "/team/:id/remove", strong((req) => tx(() => { const u = person(req.params.id); if (u.id === req.user.id) throw bad("You cannot remove yourself."); if (!u.is_admin) throw bad("This person is not an admin."); run("UPDATE users SET is_admin=0 WHERE id=?", u.id); run("DELETE FROM sessions WHERE user_id=?", u.id); audit(req.user.id, "admin: removed", u.email, req.ip); })));
on("get", "/log", (req) => {
  const f = { login: "a.action IN ('login','signup','password changed','password reset')", admin: "(a.action LIKE 'admin:%' OR a.action IN ('block','unblock','set plan','credit','settings','plans','house app','app switch','google login','payout paid','payout returned'))", problem: "a.action IN ('app stopped','webhook failed')" }[req.query.f] || "1=1", l = like(req.query.q), w = `${f} AND (a.detail LIKE ? ESCAPE '\\' OR a.action LIKE ? ESCAPE '\\' OR COALESCE(u.email,'') LIKE ? ESCAPE '\\' OR a.ip LIKE ? ESCAPE '\\')`, a = [l, l, l, l];
  return paged(req, 40, get(`SELECT COUNT(*) n FROM audit a LEFT JOIN users u ON u.id=a.user_id WHERE ${w}`, ...a).n, (n, skip) => all(`SELECT a.id,a.action,a.detail,a.ip,a.created_at,u.name,u.email,u.id uid FROM audit a LEFT JOIN users u ON u.id=a.user_id WHERE ${w} ORDER BY a.id DESC LIMIT ? OFFSET ?`, ...a, n, skip));
});
