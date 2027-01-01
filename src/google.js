// "Continue with Google": the sign-in page gets a signed ID token from Google and sends it here. We check Google's
// signature ourselves, so only the public client ID (Admin, Settings) is needed: there is no secret to keep.
import crypto from "node:crypto";
import { GOOGLE_CERTS } from "./config.js";
import { get, run, tx, readSetting, writeSetting } from "./db.js";
import { checkPassword } from "./crypto.js";
import { dropAll } from "./connections.js";
import { bad, clean, HttpError, isEmail } from "./util.js";

const CLIENT = /^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/;
/** The client ID, or "" while Google login is off. */
export const googleClientId = () => { const v = String(readSetting("googleClientId", "") || ""); return CLIENT.test(v) ? v : ""; };
/** An empty value switches Google login off. */
export function saveGoogleClientId(raw) {
  const v = clean(raw, 200);
  if (v && !CLIENT.test(v)) throw bad("The Google client ID ends in .apps.googleusercontent.com. Copy it again from Google Cloud.");
  writeSetting("googleClientId", v);
}

const FAILED = () => new HttpError(401, "Google login did not work. Please try again.");
let certs = { keys: new Map(), until: 0, asked: 0 };
async function keyFor(kid) {
  const t = Date.now();
  // A new key ID means Google changed its keys: ask again, at most once a minute.
  if (t > certs.until || (!certs.keys.has(kid) && t - certs.asked > 60_000)) {
    try {
      const r = await fetch(GOOGLE_CERTS, { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error(`answered ${r.status}`);
      const age = Number(/max-age=(\d+)/.exec(r.headers.get("cache-control") || "")?.[1]) || 3600;
      certs = { keys: new Map((await r.json()).keys.map((k) => [k.kid, k])), until: t + age * 1000, asked: t };
    } catch (e) {
      console.error("google keys:", e.message);
      if (!certs.keys.has(kid)) throw new HttpError(503, "Google could not be reached. Please try again in a minute.");
    }
  }
  return certs.keys.get(kid);
}

/** The person in a Google ID token: { sub, email, name, owns }. Throws when anything about it is not right. */
export async function readToken(token) {
  const aud = googleClientId(); if (!aud) throw new HttpError(404, "Google login is not switched on.");
  const parts = String(token || "").split("."); if (parts.length !== 3 || String(token).length > 5000) throw FAILED();
  let head, p; try { [head, p] = parts.slice(0, 2).map((s) => JSON.parse(Buffer.from(s, "base64url"))); } catch { throw FAILED(); }
  if (head?.alg !== "RS256" || !p) throw FAILED();
  const jwk = await keyFor(String(head.kid)); if (!jwk) throw FAILED();
  const signed = crypto.verify("RSA-SHA256", Buffer.from(`${parts[0]}.${parts[1]}`), crypto.createPublicKey({ key: jwk, format: "jwk" }), Buffer.from(parts[2], "base64url"));
  const t = Date.now() / 1000;
  if (!signed || p.aud !== aud || !["accounts.google.com", "https://accounts.google.com"].includes(p.iss) || !(p.exp > t - 60) || !(p.iat < t + 300)) throw FAILED();
  const email = String(p.email || "").trim().toLowerCase();
  if (!p.sub || !isEmail(email) || p.email_verified !== true) throw new HttpError(401, "This Google account has no confirmed email address.");
  // Google runs the mailbox itself for Gmail and Workspace. For any other address it only checked it once.
  return { sub: String(p.sub), email, name: clean(p.name, 60) || email.split("@")[0], owns: email.endsWith("@gmail.com") || Boolean(p.hd) };
}

/**
 * The account of a checked Google person, or null when there is none yet.
 * Someone else may have made an account with this email before without proving it. So an account with an unproven email
 * is joined only with its password, or taken over fresh: old password, sessions, connected apps and keys stop working.
 */
export async function googleAccount(g, { password = "", fresh = false } = {}) {
  const known = get("SELECT * FROM users WHERE google_id=?", g.sub); if (known) return known;
  const same = get("SELECT * FROM users WHERE email=?", g.email); if (!same) return null;
  if (same.blocked) return same;
  if (same.google_id) throw new HttpError(409, "This email is connected to another Google account. Log in with your password.");
  const join = () => { run("UPDATE users SET google_id=?, email_verified=CASE WHEN ? THEN 1 ELSE email_verified END WHERE id=?", g.sub, g.owns ? 1 : 0, same.id); return get("SELECT * FROM users WHERE id=?", same.id); };
  if (g.owns && same.email_verified && !same.is_admin) return join();
  const canFresh = g.owns && !same.is_admin;
  if (password) { if (await checkPassword(String(password).slice(0, 200), same.pass_hash)) return join(); throw new HttpError(401, "That password is not right.", canFresh ? "LINK_FRESH" : "LINK"); }
  if (fresh && canFresh) return tx(() => {
    dropAll(same.id);
    run("UPDATE users SET pass_hash='' WHERE id=?", same.id); run("DELETE FROM sessions WHERE user_id=?", same.id);
    return Object.assign(join(), { renewed: true });
  });
  throw new HttpError(409, "You already have an account with this email.", canFresh ? "LINK_FRESH" : "LINK");
}
