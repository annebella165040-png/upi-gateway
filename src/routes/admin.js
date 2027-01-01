// The owner's own page: people, payments, plans, apps, requests and site settings.
import { houseConn } from "./app.js";
import { like, on, pageOf } from "./admin-kit.js";
import { orderWhere } from "./admin-more.js";
import { all, get, run, tx, now, audit, writeSetting, readSetting } from "../db.js";
import { googleOn, weakPass } from "../auth.js";
import { APPS, appById, METHOD_INFO } from "../connectors/index.js";
import { addLedger, balance, planOf, plans, PLANS_DEFAULT, savePlans, saveSite, site, usedThisMonth } from "../site.js";
import { bad, clean, cleanText, HttpError, istDayStart, toPaise } from "../util.js";
import { mailOn } from "../mailer.js";
import { googleClientId, saveGoogleClientId } from "../google.js";
import { BASE_URL } from "../config.js";

const row = (o) => ({ id: o.order_id, app: o.app, appName: appById[o.app]?.name || "Sandbox", owner: o.owner, email: o.email, amount: o.amount, status: o.status, at: o.paid_at || o.created_at, utr: o.utr, proof: o.proof, purpose: o.purpose.split(":")[0] });

on("get", "/overview", (req) => {
  const t = now(), today = istDayStart(t), paid = (from) => get("SELECT COUNT(*) n, COALESCE(SUM(amount),0) s FROM orders WHERE mode='live' AND status='PAID' AND paid_at>=?", from);
  return {
    users: get("SELECT COUNT(*) n FROM users").n, newUsers: get("SELECT COUNT(*) n FROM users WHERE created_at>=?", today).n, today: paid(today), all: paid(0),
    sales: get("SELECT COUNT(*) n, COALESCE(SUM(asked),0) s FROM orders WHERE purpose<>'' AND status='PAID'"), paidPlans: get("SELECT COUNT(*) n FROM users WHERE plan<>'free' AND plan_until>?", t).n,
    open: get("SELECT COUNT(*) n FROM requests WHERE status='new'").n, payouts: get("SELECT COUNT(*) n, COALESCE(SUM(amount),0) s FROM withdrawals WHERE status='pending'"),
    problems: all("SELECT c.app,c.status,c.status_note,u.email FROM connections c JOIN users u ON u.id=c.user_id WHERE c.status='error' LIMIT 20").map((c) => ({ ...c, name: appById[c.app]?.name })),
    yesterday: get("SELECT COUNT(*) n, COALESCE(SUM(amount),0) s FROM orders WHERE mode='live' AND status='PAID' AND paid_at>=? AND paid_at<?", today - 86400_000, today),
    rate: get("SELECT SUM(status='PAID') paid, SUM(status='EXPIRED') ended, SUM(status='PENDING') open FROM orders WHERE mode='live' AND created_at>=?", t - 30 * 86400_000),
    ending: get("SELECT COUNT(*) n FROM users WHERE plan<>'free' AND is_admin=0 AND plan_until BETWEEN ? AND ?", t, t + 3 * 86400_000).n,
    unmatched: get("SELECT COUNT(*) n FROM payments WHERE state='unmatched' AND created_at>?", t - 86400_000).n, maintenance: site().maintenance.on, signupsOpen: site().signupsOpen,
    log: all("SELECT a.action,a.detail,a.created_at,u.name,u.id uid FROM audit a LEFT JOIN users u ON u.id=a.user_id WHERE a.action<>'login' ORDER BY a.id DESC LIMIT 8"),
    failedHooks: get("SELECT COUNT(*) n FROM deliveries WHERE state='failed' AND created_at>?", t - 86400_000).n,
    checks: { pass: !weakPass(req.user.id), house: Boolean(houseConn()), mail: mailOn(), google: googleOn(), contact: Boolean(site().telegram || site().whatsapp || site().email) },
    recent: all("SELECT o.*, u.name owner, u.email FROM orders o JOIN users u ON u.id=o.user_id WHERE o.mode='live' ORDER BY o.created_at DESC, o.id DESC LIMIT 8").map(row),
  };
});
on("get", "/users", (req) => {
  const q = like(req.query.q), per = 25, page = pageOf(req), t = now();
  const f = { paid: `plan<>'free' AND plan_until>${t} AND is_admin=0`, free: `(plan='free' OR plan_until IS NULL OR plan_until<=${t}) AND is_admin=0`, ending: `plan<>'free' AND is_admin=0 AND plan_until BETWEEN ${t} AND ${t + 7 * 86400_000}`, blocked: "blocked=1", admin: "is_admin=1", new: `created_at>=${istDayStart(t) - 6 * 86400_000}` }[req.query.f] || "1=1", w = `${f} AND (email LIKE ? ESCAPE '\\' OR name LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\')`;
  const n = get(`SELECT COUNT(*) n FROM users WHERE ${w}`, q, q, q).n;
  return { page, pages: Math.max(1, Math.ceil(n / per)), count: n, rows: all(`SELECT * FROM users WHERE ${w} ORDER BY id DESC LIMIT ? OFFSET ?`, q, q, q, per, (page - 1) * per).map((u) => ({ id: u.id, name: u.name, email: u.email, plan: planOf(u).name, until: planOf(u).until, admin: !!u.is_admin, blocked: !!u.blocked, created: u.created_at, login: u.last_login, apps: get("SELECT COUNT(*) n FROM connections WHERE user_id=?", u.id).n, paid: get("SELECT COALESCE(SUM(amount),0) s FROM orders WHERE user_id=? AND mode='live' AND status='PAID'", u.id).s, used: usedThisMonth(u.id), wallet: balance(u.id, "credit") + balance(u.id, "earning") })) };
});
const person = (req) => { const u = get("SELECT * FROM users WHERE id=?", Number(req.params.id)); if (!u) throw new HttpError(404, "This person was not found."); return u; };
on("post", "/users/:id/block", (req) => { const u = person(req); if (u.is_admin) throw bad("An admin cannot be blocked."); run("UPDATE users SET blocked=1-blocked WHERE id=?", u.id); run("DELETE FROM sessions WHERE user_id=?", u.id); audit(req.user.id, u.blocked ? "unblock" : "block", u.email); });
on("post", "/users/:id/plan", (req) => { const u = person(req), p = plans()[req.body.plan], days = Math.round(Number(req.body.days) || 0); if (!p) throw bad("Choose a plan."); if (p.id !== "free" && (days < 1 || days > 730)) throw bad("Enter between 1 and 730 days."); run("UPDATE users SET plan=?, plan_until=?, plan_reminded=0 WHERE id=?", p.id, p.id === "free" ? null : now() + days * 86400_000, u.id); audit(req.user.id, "set plan", `${u.email} ${p.id} ${days}`); });
on("post", "/users/:id/credit", (req) => { const u = person(req), minus = String(req.body.amount).trim().startsWith("-"), v = toPaise(String(req.body.amount).trim().replace(/^-/, "")); if (!v || v > 1_00_000_00) throw bad("Enter an amount in rupees."); if (minus && balance(u.id, "credit") < v) throw bad("The wallet does not have that much added money."); addLedger(u.id, "credit", minus ? -v : v, "admin", clean(req.body.note, 80) || "Changed by support", `admin:${req.user.id}:${now()}:${u.id}`); audit(req.user.id, "credit", `${u.email} ${minus ? "-" : ""}${v}`); });

on("get", "/orders", (req) => { const per = 30, page = pageOf(req), [w, a] = orderWhere(req);
  const s = get(`SELECT COUNT(*) n, COALESCE(SUM(CASE WHEN o.status='PAID' THEN o.amount ELSE 0 END),0) s, SUM(o.status='PAID') paid, SUM(o.status='EXPIRED') ended FROM orders o JOIN users u ON u.id=o.user_id WHERE ${w}`, ...a), n = s.n;
  return { sum: s.s, paid: s.paid || 0, ended: s.ended || 0, page, pages: Math.max(1, Math.ceil(n / per)), count: n, rows: all(`SELECT o.*, u.name owner, u.email FROM orders o JOIN users u ON u.id=o.user_id WHERE ${w} ORDER BY o.created_at DESC, o.id DESC LIMIT ? OFFSET ?`, ...a, per, (page - 1) * per).map(row) }; });

on("get", "/apps", () => { const off = site().disabledApps; return APPS.map((a) => ({ id: a.id, name: a.name, on: !off.includes(a.id), methods: Object.entries(a.methods).map(([id, m]) => ({ id, name: METHOD_INFO[id].name, need: m.need, used: get("SELECT COUNT(*) n FROM connections WHERE app=? AND method=?", a.id, id).n, alerts: get("SELECT COUNT(*) n FROM payments WHERE app=? AND source=?", a.id, id).n, last: get("SELECT MAX(created_at) t FROM payments WHERE app=? AND source=?", a.id, id).t })) })); });
on("post", "/apps/:id/toggle", (req) => { if (!appById[req.params.id]) throw bad("Unknown app."); const off = new Set(site().disabledApps); off.has(req.params.id) ? off.delete(req.params.id) : off.add(req.params.id); saveSite({ disabledApps: [...off] }); audit(req.user.id, "app switch", req.params.id); });

on("get", "/requests", (req) => all("SELECT r.*, u.name, u.email FROM requests r JOIN users u ON u.id=r.user_id WHERE r.type=? ORDER BY r.status='new' DESC, r.id DESC LIMIT 100", req.query.type === "feedback" ? "feedback" : "setup").map(({ image, ...r }) => ({ ...r, image: Boolean(image) })));
on("get", "/requests/:id/image", (req, res) => { const r = get("SELECT image FROM requests WHERE id=?", Number(req.params.id)); if (!r?.image) throw new HttpError(404, "No picture."); res.set("Content-Type", "image/png").send(Buffer.from(r.image)); });
on("post", "/requests/:id", (req) => { const st = ["new", "working", "done", "closed"].includes(req.body.status) ? req.body.status : "new"; run("UPDATE requests SET status=?, reply=?, updated_at=? WHERE id=?", st, cleanText(req.body.reply, 1000), now(), Number(req.params.id)); });

on("get", "/payouts", () => all("SELECT w.*, u.name, u.email FROM withdrawals w JOIN users u ON u.id=w.user_id ORDER BY w.status='pending' DESC, w.id DESC LIMIT 100"));
on("post", "/payouts/:id", (req) => tx(() => {
  const w = get("SELECT * FROM withdrawals WHERE id=? AND status='pending'", Number(req.params.id)); if (!w) throw bad("This payout is already finished.");
  if (req.body.action === "paid") { const utr = clean(req.body.utr, 20); if (!/^\d{12}$/.test(utr)) throw bad("Enter the 12-digit UTR of the payment you made."); run("UPDATE withdrawals SET status='paid', utr=?, done_at=? WHERE id=?", utr, now(), w.id); }
  else { run("UPDATE withdrawals SET status='returned', done_at=? WHERE id=?", now(), w.id); addLedger(w.user_id, "earning", w.amount, "returned", "Withdrawal returned", `wdr:${w.id}`); }
  audit(req.user.id, "payout " + (req.body.action === "paid" ? "paid" : "returned"), String(w.id));
}));

on("post", "/changelog", (req) => { const t = clean(req.body.title, 100), b = cleanText(req.body.body, 1500), day = /^\d{4}-\d\d-\d\d$/.test(req.body.day) ? req.body.day : new Date().toISOString().slice(0, 10); if (!t || !b) throw bad("Write a title and a text."); const kind = req.body.kind === "improved" ? "improved" : "new"; if (req.body.id) run("UPDATE changelog SET kind=?,title=?,body=?,day=? WHERE id=?", kind, t, b, day, Number(req.body.id)); else run("INSERT INTO changelog(kind,title,body,day) VALUES(?,?,?,?)", kind, t, b, day); });
on("post", "/changelog/:id/remove", (req) => { run("DELETE FROM changelog WHERE id=?", Number(req.params.id)); });

on("get", "/settings", (req) => ({ site: site(), plans: plans(), house: readSetting("house", 0), houseOptions: all("SELECT id,app,method,upi_id,status FROM connections WHERE user_id=?", req.user.id).map((c) => ({ ...c, name: appById[c.app]?.name, methodName: METHOD_INFO[c.method]?.name })), mail: mailOn(), google: googleClientId(), origin: BASE_URL }));
on("post", "/google", (req) => { saveGoogleClientId(req.body.clientId); audit(req.user.id, "google login", googleClientId() ? "on" : "off"); });
on("post", "/settings", (req) => {
  const b = req.body, url = (v, what) => { const t = clean(v, 200); if (!t) return ""; try { const u = new URL(t); if (u.protocol !== "https:") throw 0; return u.href; } catch { throw bad(`${what}: enter a full address that starts with https://`); } };
  if (!/^#[0-9a-f]{6}$/i.test(b.accent || "")) throw bad("Choose a valid colour.");
  const name = clean(b.name, 30), fullName = clean(b.fullName, 50); if (!name || !fullName) throw bad("The site needs a name.");
  const pct = Number(b.referralPercent), min = toPaise(b.minWithdraw); if (!(pct >= 0 && pct <= 50)) throw bad("Referral reward: 0 to 50 percent."); if (min === null || min < 100) throw bad("Smallest withdrawal: at least ₹1.");
  const m = b.maintenance || {};
  saveSite({ name, fullName, tagline: clean(b.tagline, 160), accent: b.accent, telegram: url(b.telegram, "Telegram"), youtube: url(b.youtube, "YouTube"), instagram: url(b.instagram, "Instagram"), whatsapp: url(b.whatsapp, "WhatsApp"), email: clean(b.email, 120), setupOpen: !!b.setupOpen, signupsOpen: !!b.signupsOpen, referralPercent: pct, minWithdraw: min, maintenance: { on: !!m.on, text: cleanText(m.text, 300) } });
  audit(req.user.id, "settings");
});
on("post", "/house", (req) => { const id = Number(req.body.id) || 0; if (id && !get("SELECT 1 x FROM connections WHERE id=? AND user_id=?", id, req.user.id)) throw bad("Choose one of your own connected apps."); writeSetting("house", id); audit(req.user.id, "house app", String(id)); });
on("post", "/plans", (req) => {
  const out = {};
  for (const id of Object.keys(PLANS_DEFAULT)) {
    const p = req.body[id] || {}, num = (v, min, max, what) => { const n = Number(v); if (!Number.isInteger(n) || n < min || n > max) throw bad(`${PLANS_DEFAULT[id].name}: ${what} is not valid.`); return n; };
    const month = id === "free" ? 0 : toPaise(p.month), year = id === "free" ? 0 : toPaise(p.year); if (month === null || year === null) throw bad(`${PLANS_DEFAULT[id].name}: enter the price in rupees.`);
    if (id !== "free" && ((month && month < 100) || (year && year < 100))) throw bad("A paid plan costs at least ₹1.");
    out[id] = { month, year, line: clean(p.line, 120), requests: num(p.requests, 0, 1e9, "requests per month"), perMinute: num(p.perMinute, 1, 5000, "QR per minute"), apps: num(p.apps, 0, 50, "connected apps"), links: num(p.links, 0, 10000, "payment links"), ...Object.fromEntries(["webhook", "brand", "theme", "qrLogo", "contacts", "ownFooter"].map((k) => [k, !!p[k]])) };
  }
  savePlans(out); audit(req.user.id, "plans");
});
