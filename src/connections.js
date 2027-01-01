// Connecting, changing and removing a merchant's apps.
import { all, get, run, tx, now, audit } from "./db.js";
import { decrypt, encrypt, lookupHash, randomHex, randomToken } from "./crypto.js";
import { BASE_URL } from "./config.js";
import { appById, METHOD_INFO } from "./connectors/index.js";
import { credsOf, methodOf } from "./orders.js";
import { planOf, site } from "./site.js";
import { bad, clean, HttpError, isMobile, isUpi } from "./util.js";
import * as mail from "./verify/email.js";

export const keyOf = (c) => decrypt(c.key_enc, `key:${c.user_id}:${c.app}`);
const phoneToken = (c) => (c.phone_enc ? decrypt(c.phone_enc, `phone:${c.user_id}:${c.app}`) : "");
const makeKey = (app) => appById[app].prefix + randomHex(16);
const hide = (v) => (String(v).length > 6 ? `${String(v).slice(0, 2)}••••${String(v).slice(-3)}` : "••••");

export const mine = (userId, id) => {
  const c = get("SELECT * FROM connections WHERE id=? AND user_id=?", Number(id), userId);
  if (!c) throw new HttpError(404, "This app is not connected.");
  return c;
};
export function view(c) {
  const app = appById[c.app], m = methodOf(c), creds = credsOf(c), key = keyOf(c);
  return {
    id: c.id, app: c.app, name: app.name, method: c.method, methodName: METHOD_INFO[c.method].name, upi: c.upi_id, payee: c.payee_name, mobile: c.mobile,
    status: c.status, note: c.status_note, lastCheck: c.last_check, lastAlert: c.last_alert, created: c.created_at, keyHint: `${key.slice(0, 8)}••••${key.slice(-4)}`,
    creds: Object.fromEntries((m?.fields || []).map((f) => [f.id, f.secret ? (creds[f.id] ? "saved" : "") : f.id === "gmail" ? creds[f.id] || "" : f.id === "mid" || f.id === "key_id" ? hide(creds[f.id] || "") : creds[f.id] || ""])),
    phoneLink: c.method === "phone" ? `${BASE_URL}/hook/phone/${phoneToken(c)}` : "",
  };
}
export const listOf = (userId) => all("SELECT * FROM connections WHERE user_id=? ORDER BY created_at", userId).map(view);

function readInput(app, method, body, old = {}) {
  const m = app.methods[method]; if (!m) throw bad("Choose how payments are checked.");
  const upi = clean(body.upi_id, 100).toLowerCase(), mobile = clean(body.mobile, 20).replace(/[\s-]/g, "").replace(/^(\+?91|0)(?=\d{10}$)/, "");
  if (!m.noUpi && !isUpi(upi)) throw bad(`Enter a valid UPI ID, for example ${app.upiHint || "yourname@bank"}.`);
  if (mobile && !isMobile(mobile)) throw bad("Enter a 10-digit mobile number.");
  const creds = {};
  for (const f of m.fields || []) {
    const v = clean(body.creds?.[f.id], 200);
    creds[f.id] = v || (f.secret ? old[f.id] || "" : "");
    if (!creds[f.id] && !f.optional) throw bad(`Fill in: ${f.label}.`);
  }
  return { upi: m.noUpi ? "" : upi, mobile, payee: clean(body.payee_name, 50), creds };
}
// Signs in to the merchant's own Gmail or provider account before anything is saved.
async function prove(app, method, creds) {
  const m = app.methods[method];
  if (method === "api") {
    m.provider.checkCreds(creds);
    let r; try { r = await m.provider.test(creds); } catch (e) { r = { ok: false, note: `${app.name} could not be reached (${String(e.message).slice(0, 80)})` }; }
    if (!r.ok) throw bad(r.note);
    return { status: "live", note: r.note };
  }
  if (method === "email") {
    mail.checkCreds(creds, app.id);
    const r = await mail.testMailbox(creds, app.id === "anyupi" ? [creds.sender_domain] : m.domains);
    if (!r.ok) throw bad(r.note);
    return { status: r.proven ? "live" : "waiting", note: r.note };
  }
  if (method === "phone") return { status: "waiting", note: "Waiting for the first alert from your phone" };
  return { status: "live", note: "You approve every payment by hand" };
}

export async function connect(user, body) {
  const app = appById[body.app];
  if (!app || site().disabledApps.includes(app.id)) throw bad("This app is not available right now.");
  if (get("SELECT 1 x FROM connections WHERE user_id=? AND app=?", user.id, app.id)) throw bad(`${app.name} is already connected. Open Manage to change it.`);
  const plan = planOf(user), n = get("SELECT COUNT(*) n FROM connections WHERE user_id=?", user.id).n;
  if (plan.apps && n >= plan.apps) throw new HttpError(402, `Your ${plan.name} plan allows ${plan.apps} connected app${plan.apps > 1 ? "s" : ""}. Upgrade to add more.`, "PLAN");
  const input = readInput(app, body.method, body), proof = await prove(app, body.method, input.creds);
  const key = makeKey(app.id), token = body.method === "phone" ? randomToken(24) : "";
  const id = tx(() => {
    if (get("SELECT 1 x FROM connections WHERE user_id=? AND app=?", user.id, app.id)) throw bad(`${app.name} is already connected.`);
    return Number(run(`INSERT INTO connections(user_id,app,method,upi_id,payee_name,mobile,creds_enc,key_hash,key_enc,phone_hash,phone_enc,status,status_note,last_check,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      user.id, app.id, body.method, input.upi, input.payee || user.name, input.mobile, encrypt(JSON.stringify(input.creds), `conn:${user.id}:${app.id}`), lookupHash(key), encrypt(key, `key:${user.id}:${app.id}`),
      token ? lookupHash(token) : null, token ? encrypt(token, `phone:${user.id}:${app.id}`) : "", proof.status, proof.note, now(), now()).lastInsertRowid);
  });
  audit(user.id, "connect", `${app.id} ${body.method}`);
  return { connection: view(get("SELECT * FROM connections WHERE id=?", id)), key };
}
export async function update(user, id, body) {
  const c = mine(user.id, id), app = appById[c.app], method = body.method && app.methods[body.method] ? body.method : c.method;
  const old = method === c.method ? credsOf(c) : {}, input = readInput(app, method, body, old);
  if (input.upi !== c.upi_id && get("SELECT 1 x FROM orders WHERE connection_id=? AND status='PENDING'", c.id)) throw bad("A payment is open on this UPI ID. Try again in 5 minutes.");
  const same = method === c.method && JSON.stringify(input.creds) === JSON.stringify(old) && input.upi === c.upi_id;
  const proof = same ? { status: c.status, note: c.status_note } : await prove(app, method, input.creds);
  const token = method === "phone" && !c.phone_enc ? randomToken(24) : "";
  mail.dropMailbox(c.id);
  run("UPDATE connections SET method=?, upi_id=?, payee_name=?, mobile=?, creds_enc=?, status=?, status_note=?, last_check=? WHERE id=?", method, input.upi, input.payee || user.name, input.mobile, encrypt(JSON.stringify(input.creds), `conn:${user.id}:${app.id}`), proof.status, proof.note, now(), c.id);
  if (token) run("UPDATE connections SET phone_hash=?, phone_enc=? WHERE id=?", lookupHash(token), encrypt(token, `phone:${user.id}:${app.id}`), c.id);
  audit(user.id, "connection updated", app.id);
  return view(mine(user.id, id));
}
export async function recheck(user, id) {
  const c = mine(user.id, id);
  if (c.method === "phone" || c.method === "manual") return view(c);
  try { const p = await prove(appById[c.app], c.method, credsOf(c)); run("UPDATE connections SET status=CASE WHEN ?='waiting' AND last_alert IS NOT NULL THEN 'live' ELSE ? END, status_note=?, last_check=? WHERE id=?", p.status, p.status, p.note, now(), c.id); }
  catch (e) { run("UPDATE connections SET status='error', status_note=?, last_check=? WHERE id=?", String(e.message).slice(0, 200), now(), c.id); }
  return view(mine(user.id, id));
}
export function toggle(user, id) {
  const c = mine(user.id, id);
  run("UPDATE connections SET status=? WHERE id=?", c.status === "off" ? (c.last_alert || c.method === "manual" || c.method === "api" ? "live" : "waiting") : "off", c.id);
  mail.dropMailbox(c.id);
  return view(mine(user.id, id));
}
export function newKey(user, id) {
  const c = mine(user.id, id), key = makeKey(c.app);
  run("UPDATE connections SET key_hash=?, key_enc=? WHERE id=?", lookupHash(key), encrypt(key, `key:${c.user_id}:${c.app}`), c.id);
  audit(user.id, "new API key", c.app);
  return key;
}
export function newPhoneLink(user, id) {
  const c = mine(user.id, id); if (c.method !== "phone") throw bad("This app does not use phone alerts.");
  const t = randomToken(24);
  run("UPDATE connections SET phone_hash=?, phone_enc=?, status=CASE WHEN status='off' THEN 'off' ELSE 'waiting' END, status_note='Waiting for the first alert from your phone' WHERE id=?", lookupHash(t), encrypt(t, `phone:${c.user_id}:${c.app}`), c.id);
  return view(mine(user.id, id));
}
/** Removes the connected apps, webhook, payment links and page design of a person. Used when the real owner of an email takes an account over. */
export function dropAll(userId) {
  for (const c of all("SELECT id FROM connections WHERE user_id=?", userId)) mail.dropMailbox(c.id);
  run("DELETE FROM connections WHERE user_id=?", userId);
  for (const t of ["webhooks", "links", "branding"]) run(`DELETE FROM ${t} WHERE user_id=?`, userId);
}
export function disconnect(user, id) {
  const c = mine(user.id, id);
  if (get("SELECT 1 x FROM orders WHERE connection_id=? AND status='PENDING'", c.id)) throw bad("A payment is open on this app. Try again in 5 minutes.");
  mail.dropMailbox(c.id);
  run("DELETE FROM connections WHERE id=?", c.id);
  audit(user.id, "disconnect", c.app);
}
