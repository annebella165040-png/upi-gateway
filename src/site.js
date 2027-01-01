// Brand, contact and plan settings. The admin page edits them; these are the starting values.
import { all, readSetting, writeSetting, get, run, now } from "./db.js";
import { istMonth } from "./util.js";

const SITE_DEFAULT = {
  name: "Colombus", fullName: "Colombus UPI Gateway", tagline: "UPI QR and automatic payment verification for developers and businesses.",
  accent: "#1b49c9", telegram: "", youtube: "", instagram: "", whatsapp: "", email: "",
  // Each place shows our own video, a YouTube video, or nothing. `per` has one YouTube link for an app.
  videos: { apps: { mode: "built", url: "" }, dashboard: { mode: "built", url: "" }, home: { mode: "built", url: "" }, per: {} },
  maintenance: { on: false, text: "" }, signupsOpen: true,
  setupOpen: true, referralPercent: 20, minWithdraw: 10000, disabledApps: [],
};
export const site = () => ({ ...SITE_DEFAULT, ...readSetting("site", {}) });
export const saveSite = (patch) => writeSetting("site", { ...readSetting("site", {}), ...patch });

export const PLANS_DEFAULT = {
  free: { id: "free", name: "Free", month: 0, year: 0, line: "Test your integration and start taking small payments.", requests: 1000, perMinute: 30, apps: 1, links: 3, webhook: false, brand: false, theme: false, qrLogo: false, contacts: false, ownFooter: false },
  starter: { id: "starter", name: "Starter", month: 4900, year: 49000, line: "For growing sellers, bots and small websites.", requests: 10000, perMinute: 120, apps: 3, links: 20, webhook: true, brand: true, theme: false, qrLogo: true, contacts: true, ownFooter: false },
  pro: { id: "pro", name: "Pro", month: 12900, year: 129000, line: "Everything unlocked, your brand everywhere.", requests: 0, perMinute: 300, apps: 0, links: 0, webhook: true, brand: true, theme: true, qrLogo: true, contacts: true, ownFooter: true },
};
export function plans() {
  const saved = readSetting("plans", {});
  return Object.fromEntries(Object.entries(PLANS_DEFAULT).map(([id, p]) => [id, { ...p, ...(saved[id] || {}), id }]));
}
export const savePlans = (v) => writeSetting("plans", v);

// The messages this person should see now. Visitors without an account only see the ones for everyone.
export function noticesFor(user) {
  const t = now(), plan = user ? planOf(user).id : "", ended = Boolean(user && user.plan !== "free" && user.plan_until && user.plan_until <= t);
  const groups = ["all", ...(user ? ["members", plan, plan === "free" ? "" : "paid", ended ? "ended" : ""] : [])];
  return all("SELECT id,title,body,button,link,popup,audience FROM notices WHERE active=1 AND (until IS NULL OR until>?) ORDER BY id DESC LIMIT 30", t).filter((n) => groups.includes(n.audience)).slice(0, 5).map(({ audience, popup, ...n }) => ({ ...n, popup: Boolean(popup) }));
}
export const youtubeId = (v) => String(v || "").match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([\w-]{11})(?![\w-])/)?.[1] || "";

// The plan a user really has right now. An ended plan works as Free. The platform owner has everything.
export function planOf(user) {
  const all = plans();
  if (user.is_admin) return { ...all.pro, until: null, admin: true };
  const live = user.plan !== "free" && user.plan_until && user.plan_until > now();
  return { ...(live ? all[user.plan] || all.free : all.free), until: live ? user.plan_until : null };
}

export function countUse(userId) {
  run("INSERT INTO usage(user_id,month,n) VALUES(?,?,1) ON CONFLICT(user_id,month) DO UPDATE SET n=n+1", userId, istMonth(now()));
}
export const usedThisMonth = (userId) => get("SELECT n FROM usage WHERE user_id=? AND month=?", userId, istMonth(now()))?.n || 0;

// Adds time to a plan. Days that are left are kept, also when moving to another plan.
export function addPlan(user, planId, cycle) {
  const t = now(), from = Math.max(t, user.plan !== "free" && user.plan_until ? user.plan_until : 0);
  const until = from + (cycle === "year" ? 365 : 30) * 86400_000;
  run("UPDATE users SET plan=?, plan_until=?, plan_reminded=0 WHERE id=?", planId, until, user.id);
  return until;
}

export const balance = (userId, bucket) => get("SELECT COALESCE(SUM(amount),0) s FROM ledger WHERE user_id=? AND bucket=?", userId, bucket).s;
export function addLedger(userId, bucket, amount, kind, note, ref) {
  return run("INSERT INTO ledger(user_id,bucket,amount,kind,note,ref,created_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(ref) DO NOTHING", userId, bucket, amount, kind, note, ref, now()).changes === 1;
}
