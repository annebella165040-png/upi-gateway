// Telegram messages to the owner when something needs a look. The bot key is stored encrypted and never shown again.
import { all, get, onAudit, readSetting, writeSetting, now } from "./db.js";
import { decrypt, encrypt } from "./crypto.js";
import { BASE_URL, TELEGRAM_BASE } from "./config.js";
import { site } from "./site.js";
import { bad, clean, istDay, istDayStart, rupees } from "./util.js";

export const EVENTS = {
  signup: "A new person joined", sale: "A plan was bought, or wallet money was added", payout: "Someone asked for a withdrawal", request: "A setup request or feedback came in",
  app: "A connected app stopped working", hook: "A webhook failed after every try", daily: "Yesterday's numbers, every morning at 9", start: "The website was started again",
};
const cfg = () => readSetting("telegram", {});
const esc = (s) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const last = { at: null, ok: null, note: "" };

/** What the admin page may see: never the key itself. */
export const alertView = () => { const c = cfg(); return { bot: c.bot || "", chat: c.chat || "", chatName: c.chatName || "", on: Object.fromEntries(Object.keys(EVENTS).map((k) => [k, c.events?.[k] !== false])), names: EVENTS, last }; };

async function call(token, method, body) {
  let r, j; try { r = await fetch(`${TELEGRAM_BASE}/bot${token}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}), signal: AbortSignal.timeout(10_000) }); j = await r.json(); }
  catch { throw bad("Telegram could not be reached. Try again in a minute."); }
  if (j?.ok) return j.result;
  const why = String(j?.description || "");
  throw Object.assign(bad(r.status === 401 || r.status === 404 ? "Telegram did not accept this bot key. Copy it again from @BotFather." : /chat not found/i.test(why) ? "Telegram does not know this chat. Open your bot, press Start, then press Find chats again." : /webhook/i.test(why) ? "This bot is already used by another program. Make a new bot for the alerts." : `Telegram answered: ${clean(why, 120) || r.status}`), { wait: j?.parameters?.retry_after });
}
const token = () => { const c = cfg(); if (!c.token_enc) throw bad("Save the bot key first."); return decrypt(c.token_enc, "telegram"); };

export async function saveBot(key) {
  key = clean(key, 100); if (!/^\d{6,12}:[\w-]{30,60}$/.test(key)) throw bad("A bot key looks like 123456789:AA… Copy the whole line from @BotFather.");
  const me = await call(key, "getMe"); writeSetting("telegram", { ...cfg(), token_enc: encrypt(key, "telegram"), bot: clean(me.username, 40), chat: "", chatName: "" });
}
/** People and groups that wrote to the bot lately, so nobody has to look up a chat number. */
export async function findChats() {
  const seen = new Map();
  for (const u of await call(token(), "getUpdates", { limit: 100, allowed_updates: ["message", "my_chat_member", "channel_post"] })) { const c = (u.message || u.my_chat_member || u.channel_post)?.chat; if (c) seen.set(c.id, { id: String(c.id), name: clean(c.title || [c.first_name, c.last_name].filter(Boolean).join(" ") || c.username || c.id, 60), type: c.type === "private" ? "Person" : "Group" }); }
  return [...seen.values()].slice(-20).reverse();
}
export async function saveChat(chat, name) {
  chat = clean(chat, 30); if (!/^-?\d{4,20}$/.test(chat)) throw bad("Choose a chat.");
  await call(token(), "sendMessage", { chat_id: chat, parse_mode: "HTML", text: `<b>${esc(site().fullName)}</b>\nAlerts are on. You will get them here.` });
  writeSetting("telegram", { ...cfg(), chat, chatName: clean(name, 60) }); Object.assign(last, { at: now(), ok: true, note: "" });
}
export const saveEvents = (on) => writeSetting("telegram", { ...cfg(), events: Object.fromEntries(Object.keys(EVENTS).map((k) => [k, on?.[k] === true])) });
export const removeBot = () => writeSetting("telegram", { events: cfg().events });
export async function testAlert() { const c = cfg(); if (!c.chat) throw bad("Choose a chat first."); await call(token(), "sendMessage", { chat_id: c.chat, parse_mode: "HTML", text: text("Test message", [["Result", "Your alerts work"]]) }); Object.assign(last, { at: now(), ok: true, note: "" }); }

const text = (title, rows, link = "") => `<b>${esc(title)}</b>\n${rows.filter((r) => r[1] !== "" && r[1] !== undefined && r[1] !== null).map(([a, b]) => `${esc(a)}: <b>${esc(b)}</b>`).join("\n")}${link ? `\n<a href="${esc(BASE_URL + link)}">Open in admin</a>` : ""}`;
// Messages wait in line, so a slow Telegram never holds up a payment.
const line = []; let busy = false;
export function alert(event, title, rows, link) {
  const c = cfg(); if (!c.token_enc || !c.chat || c.events?.[event] === false || line.length >= 200) return;
  line.push({ text: text(title, rows, link), tries: 0 }); setImmediate(drain);
}
async function drain() {
  if (busy) return; busy = true;
  try {
    while (line.length) {
      const m = line[0], c = cfg(); if (!c.token_enc || !c.chat) { line.length = 0; break; }
      try { await call(token(), "sendMessage", { chat_id: c.chat, parse_mode: "HTML", text: m.text, link_preview_options: { is_disabled: true } }); line.shift(); Object.assign(last, { at: now(), ok: true, note: "" }); }
      catch (e) { Object.assign(last, { at: now(), ok: false, note: e.message }); if (++m.tries >= 4) line.shift(); await new Promise((r) => setTimeout(r, Math.min(60, e.wait || 5 * m.tries) * 1000).unref()); }
    }
  } finally { busy = false; }
}

const who = (id) => (id && get("SELECT id,name,email FROM users WHERE id=?", id)) || { id: 0, name: "Someone", email: "" };
const WATCH = {
  signup: (u) => ["signup", "New person", [["Name", u.name], ["Email", u.email]], `/?v=admin&t=users&id=${u.id}`],
  plan: (u, d) => ["sale", "Plan started", [["Name", u.name], ["Email", u.email], ["Plan", d]], "/?v=admin&t=sales"],
  "wallet add": (u, d) => ["sale", "Wallet money added", [["Name", u.name], ["Email", u.email], ["Amount", d]], "/?v=admin&t=sales"],
  withdraw: (u, d) => ["payout", "Withdrawal asked", [["Name", u.name], ["Email", u.email], ["Amount and UPI", "₹" + d]], "/?v=admin&t=payouts"],
  "setup request": (u, d) => ["request", "Setup request", [["Name", u.name], ["Email", u.email], ["For", d]], "/?v=admin&t=requests"],
  feedback: (u, d) => ["request", "Feedback", [["Name", u.name], ["Email", u.email], ["Kind", d]], "/?v=admin&t=requests&s=feedback"],
  "app stopped": (u, d) => ["app", "A connected app stopped", [["Shop", u.name], ["Email", u.email], ["Reason", d]], "/?v=admin&t=connections&s=error"],
  "webhook failed": (u, d) => ["hook", "Webhook failed", [["Shop", u.name], ["Email", u.email], ["Reason", d]], "/?v=admin&t=hooks&s=failed"],
};
export function startAlerts() {
  onAudit((userId, action, detail) => { const w = WATCH[action]; if (w) alert(...w(who(userId), detail)); });
  alert("start", "The website was started", [["Address", BASE_URL]], "/?v=admin&t=server");
}
export function dailyAlert() {
  const t = now(), day = istDay(t); if (new Date(t + 5.5 * 3600_000).getUTCHours() < 9 || readSetting("telegram_day") === day) return;
  writeSetting("telegram_day", day); const end = istDayStart(t), start = end - 86400_000, c = (sql) => get(sql, start, end);
  const p = c("SELECT COUNT(*) n, COALESCE(SUM(amount),0) s FROM orders WHERE mode='live' AND status='PAID' AND paid_at>=? AND paid_at<?"), s = c("SELECT COUNT(*) n, COALESCE(SUM(asked),0) s FROM orders WHERE purpose<>'' AND status='PAID' AND paid_at>=? AND paid_at<?");
  alert("daily", `Yesterday, ${istDay(start)}`, [["Payments", `${p.n}, ₹${rupees(p.s)}`], ["Plan sales", `${s.n}, ₹${rupees(s.s)}`], ["New people", c("SELECT COUNT(*) n FROM users WHERE created_at>=? AND created_at<?").n], ["Requests waiting", get("SELECT COUNT(*) n FROM requests WHERE status='new'").n], ["Apps that need attention", all("SELECT id FROM connections WHERE status='error'").length]], "/?v=admin");
}
