// Accounts and sign-in: email + password, email codes (when SMTP is set) and Google (when its client ID is saved in Admin).
import { all, get, run, tx, now, audit, readSetting, writeSetting } from "./db.js";
import { checkPassword, encrypt, decrypt, hashPassword, lookupHash, randomCode, randomDigits, randomHex, randomToken, safeEqual } from "./crypto.js";
import { BASE_URL, SECURE_COOKIES } from "./config.js";
import { googleAccount, googleClientId, readToken } from "./google.js";
import { mailOn, sendMail } from "./mailer.js";
import { planOf, site } from "./site.js";
import { allow, bad, clean, HttpError, isEmail } from "./util.js";

const COOKIE = SECURE_COOKIES ? "__Host-cgw" : "cgw", DAYS = 30;
export const googleOn = () => Boolean(googleClientId());
const cookies = (req) => Object.fromEntries(String(req.headers.cookie || "").split(/;\s*/).filter(Boolean).map((c) => { const i = c.indexOf("="); return [c.slice(0, i), c.slice(i + 1)]; }));
const setCookie = (res, name, value, maxAge) => res.append("Set-Cookie", `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${SECURE_COOKIES ? "; Secure" : ""}`);

export function startSession(req, res, user) {
  const token = randomToken(32), t = now();
  run("INSERT INTO sessions(id,user_id,ua,ip,created_at,last_seen,expires_at) VALUES(?,?,?,?,?,?,?)", lookupHash(token), user.id, clean(req.headers["user-agent"], 200), req.ip, t, t, t + DAYS * 86400_000);
  run("UPDATE users SET last_login=? WHERE id=?", t, user.id);
  setCookie(res, COOKIE, token, DAYS * 86400);
}
export function loadUser(req, _res, next) {
  const token = cookies(req)[COOKIE];
  if (token) {
    const s = get("SELECT * FROM sessions WHERE id=? AND expires_at>?", lookupHash(token), now());
    const u = s && get("SELECT * FROM users WHERE id=?", s.user_id);
    if (u && !u.blocked) { req.user = u; req.sessionId = s.id; if (now() - s.last_seen > 300_000) run("UPDATE sessions SET last_seen=?, ip=? WHERE id=?", now(), req.ip, s.id); }
  }
  next();
}
export function logout(req, res) {
  if (req.sessionId) run("DELETE FROM sessions WHERE id=?", req.sessionId);
  setCookie(res, COOKIE, "", 0);
}
export const needUser = (req, _res, next) => next(req.user ? undefined : new HttpError(401, "Please log in first.", "LOGIN"));
export const needAdmin = (req, _res, next) => next(req.user?.is_admin ? undefined : new HttpError(404, "Not found."));

export function publicUser(u) {
  const p = planOf(u);
  return { name: u.name, email: u.email, phone: u.phone, admin: Boolean(u.is_admin), plan: p.id, planName: p.name, planUntil: p.until, created: u.created_at, hasPassword: Boolean(u.pass_hash) };
}
export function makeUser({ name, email, passHash = "", googleId = null, verified = 0, ref = "" }) {
  const t = now(), from = ref && get("SELECT id FROM users WHERE ref_code=?", String(ref).toUpperCase().slice(0, 12));
  const id = Number(run("INSERT INTO users(name,email,pass_hash,google_id,email_verified,ref_code,referred_by,created_at) VALUES(?,?,?,?,?,?,?,?)", name, email, passHash, googleId, verified, randomCode(8), from?.id ?? null, t).lastInsertRowid);
  newTestKey(id);
  return get("SELECT * FROM users WHERE id=?", id);
}
export function newTestKey(userId) {
  const key = "test_" + randomHex(16);
  run("UPDATE users SET test_key_hash=?, test_key_enc=? WHERE id=?", lookupHash(key), encrypt(key, `test:${userId}`), userId);
  return key;
}
/** An admin whose password was set by hand on the server and is too short. The admin page then asks for a better one. */
export const weakPass = (userId) => readSetting("weakPass", []).includes(userId);
export const setWeakPass = (userId, weak) => writeSetting("weakPass", [...readSetting("weakPass", []).filter((x) => x !== userId), ...(weak ? [userId] : [])]);
export const testKeyOf = (u) => decrypt(u.test_key_enc, `test:${u.id}`);

export function checkNewPassword(p) {
  p = String(p || "");
  if (p.length < 8) throw bad("Use at least 8 characters for the password.");
  if (p.length > 200) throw bad("This password is too long.");
  if (/^(.)\1+$/.test(p) || /^(?:12345678\d*|password\d*|qwerty\w*|abcd1234)$/i.test(p)) throw bad("This password is too easy to guess.");
  return p;
}

async function sendCode(email, purpose, data) {
  if (!allow(`code:${email}`, 5, 3600_000)) throw new HttpError(429, "Too many codes were sent. Try again in an hour.");
  const code = randomDigits(6), id = randomToken(18);
  run("DELETE FROM otps WHERE (email=? AND purpose=?) OR expires_at<?", email, purpose, now());
  run("INSERT INTO otps(id,email,purpose,code_hash,data,expires_at) VALUES(?,?,?,?,?,?)", id, email, purpose, lookupHash(`${id}:${code}`), JSON.stringify(data), now() + 600_000);
  const text = purpose === "signup" ? "Use this code to finish creating your account." : "Use this code to set a new password. If you did not ask for it, ignore this email.";
  return { id, send: () => sendMail(email, `${code} is your ${site().name} code`, [text, "It works for 10 minutes. Never share it with anyone."], code) };
}
function takeCode(id, code, purpose) {
  const row = get("SELECT * FROM otps WHERE id=? AND purpose=? AND expires_at>?", String(id || ""), purpose, now());
  if (!row) throw bad("This code has ended. Ask for a new one.");
  if (row.attempts >= 5) { run("DELETE FROM otps WHERE id=?", row.id); throw bad("Too many wrong codes. Ask for a new one."); }
  run("UPDATE otps SET attempts=attempts+1 WHERE id=?", row.id);
  if (!safeEqual(row.code_hash, lookupHash(`${row.id}:${String(code || "").trim()}`))) throw bad("This code is not right. Check the email again.");
  run("DELETE FROM otps WHERE id=?", row.id);
  return { email: row.email, data: JSON.parse(row.data) };
}

export async function signup(req, res) {
  const name = clean(req.body.name, 60), email = clean(req.body.email, 160).toLowerCase(), ref = clean(req.body.ref, 12);
  if (!site().signupsOpen) throw new HttpError(403, "New sign-ups are closed right now.");
  if (!allow(`signup:${req.ip}`, 10, 3600_000)) throw new HttpError(429, "Too many tries. Please wait an hour.");
  if (name.length < 2) throw bad("Enter your name.");
  if (!isEmail(email)) throw bad("Enter a valid email address.");
  const password = checkNewPassword(req.body.password);
  if (get("SELECT 1 x FROM users WHERE email=?", email)) throw bad("This email already has an account. Log in instead.", "EXISTS");
  const passHash = await hashPassword(password);
  if (mailOn()) {
    const c = await sendCode(email, "signup", { name, passHash, ref });
    try { await c.send(); } catch { throw new HttpError(502, "The code email could not be sent. Please try again."); }
    return { step: "code", id: c.id, email };
  }
  const user = makeUser({ name, email, passHash, ref });
  startSession(req, res, user); audit(user.id, "signup", "", req.ip);
  return { step: "done", user: publicUser(user) };
}
export function signupVerify(req, res) {
  const { email, data } = takeCode(req.body.id, req.body.code, "signup");
  if (get("SELECT 1 x FROM users WHERE email=?", email)) throw bad("This email already has an account. Log in instead.", "EXISTS");
  const user = makeUser({ name: data.name, email, passHash: data.passHash, verified: 1, ref: data.ref });
  startSession(req, res, user); audit(user.id, "signup", "email code", req.ip);
  return { step: "done", user: publicUser(user) };
}
export async function login(req, res) {
  const email = clean(req.body.email, 160).toLowerCase();
  if (!allow(`login:${req.ip}`, 30, 900_000) || !allow(`login:${email}`, 10, 900_000)) throw new HttpError(429, "Too many tries. Wait 15 minutes and try again.");
  const user = get("SELECT * FROM users WHERE email=?", email);
  if (!(await checkPassword(String(req.body.password || "").slice(0, 200), user?.pass_hash))) throw new HttpError(401, "Email or password is not right.");
  if (user.blocked) throw new HttpError(403, "This account is blocked. Contact support.");
  startSession(req, res, user); audit(user.id, "login", "", req.ip);
  return { user: publicUser(user) };
}
export async function forgot(req) {
  const email = clean(req.body.email, 160).toLowerCase();
  if (!mailOn()) throw new HttpError(503, "Password reset by email is not switched on yet. Contact support.");
  if (!isEmail(email)) throw bad("Enter a valid email address.");
  if (!allow(`forgot:${req.ip}`, 10, 3600_000)) throw new HttpError(429, "Too many tries. Please wait an hour.");
  // The same answer for every email, so nobody can find out who has an account.
  const c = await sendCode(email, "reset", {});
  if (get("SELECT 1 x FROM users WHERE email=? AND blocked=0", email)) c.send().catch((e) => console.error("mail", e.message));
  else run("UPDATE otps SET code_hash='none' WHERE id=?", c.id);
  return { id: c.id };
}
/** A link that lets one person set a new password. An admin makes it and sends it by hand, for example when the site has no mailbox. */
export function resetLink(user) {
  const id = randomToken(18), code = randomToken(24);
  run("DELETE FROM otps WHERE (email=? AND purpose='reset') OR expires_at<?", user.email, now());
  run("INSERT INTO otps(id,email,purpose,code_hash,data,expires_at) VALUES(?,?,'reset',?,'{}',?)", id, user.email, lookupHash(`${id}:${code}`), now() + 3600_000);
  return `${BASE_URL}/?v=login#new-password=${id}.${code}`;
}
export async function reset(req, res) {
  const password = checkNewPassword(req.body.password), { email } = takeCode(req.body.id, req.body.code, "reset");
  const user = get("SELECT * FROM users WHERE email=? AND blocked=0", email); if (!user) throw bad("This code has ended. Ask for a new one.");
  const hash = await hashPassword(password);
  tx(() => { run("UPDATE users SET pass_hash=?, email_verified=1 WHERE id=?", hash, user.id); if (weakPass(user.id)) setWeakPass(user.id, false); run("DELETE FROM sessions WHERE user_id=?", user.id); });
  startSession(req, res, user); audit(user.id, "password reset", "", req.ip);
  return { user: publicUser(user) };
}
export async function changePassword(req) {
  if (!allow(`pw:${req.user.id}`, 10, 3600_000)) throw new HttpError(429, "Too many tries. Please wait an hour.");
  if (req.user.pass_hash && !(await checkPassword(String(req.body.current || "").slice(0, 200), req.user.pass_hash))) throw bad("Your current password is not right.");
  const hash = await hashPassword(checkNewPassword(req.body.password));
  tx(() => { run("UPDATE users SET pass_hash=? WHERE id=?", hash, req.user.id); if (weakPass(req.user.id)) setWeakPass(req.user.id, false); run("DELETE FROM sessions WHERE user_id=? AND id<>?", req.user.id, req.sessionId); });
  audit(req.user.id, "password changed", "", req.ip);
}

/** Log in or sign up with a Google ID token. */
export async function googleLogin(req, res) {
  if (!allow(`google:${req.ip}`, 30, 900_000)) throw new HttpError(429, "Too many tries. Wait 15 minutes and try again.");
  const g = await readToken(req.body.credential);
  if (req.body.password && !allow(`login:${g.email}`, 10, 900_000)) throw new HttpError(429, "Too many tries. Wait 15 minutes and try again.");
  let user = await googleAccount(g, { password: req.body.password, fresh: req.body.fresh === true }), first = false;
  if (!user && !site().signupsOpen) throw new HttpError(403, "New sign-ups are closed right now.");
  if (!user) { first = true; user = makeUser({ name: g.name, email: g.email, googleId: g.sub, verified: g.owns ? 1 : 0, ref: clean(req.body.ref, 12) }); }
  if (user.blocked) throw new HttpError(403, "This account is blocked. Contact support.");
  if (user.renewed) newTestKey(user.id);
  startSession(req, res, user); audit(user.id, first ? "signup" : "login", user.renewed ? "google, old access removed" : "google", req.ip);
  return { user: publicUser(user) };
}
export const sessionsOf = (req) => all("SELECT id,ua,ip,created_at,last_seen FROM sessions WHERE user_id=? AND expires_at>? ORDER BY last_seen DESC LIMIT 20", req.user.id, now()).map((s) => ({ ua: s.ua, ip: s.ip, last: s.last_seen, me: s.id === req.sessionId }));
