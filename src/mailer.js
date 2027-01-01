// Sends codes, password resets and reminders. The mailbox comes from the admin page, or from .env.
import dns from "node:dns/promises";
import nodemailer from "nodemailer";
import { IS_LOCAL, SMTP } from "./config.js";
import { decrypt, encrypt } from "./crypto.js";
import { readSetting, writeSetting } from "./db.js";
import { site } from "./site.js";
import { bad, clean, isEmail, isPrivateIp } from "./util.js";

const saved = () => readSetting("smtp", null), fromEnv = Boolean(SMTP.host && SMTP.user && SMTP.pass);
export const mailOn = () => Boolean(saved()) || fromEnv;
/** What the admin page may see: never the password. */
export const mailView = () => { const s = saved(); return s ? { on: true, by: "admin", host: s.host, port: s.port, user: s.user, from: s.from } : fromEnv ? { on: true, by: "env", host: SMTP.host, port: SMTP.port, user: SMTP.user, from: SMTP.from } : { on: false }; };
const open = (c) => nodemailer.createTransport({ host: c.host, port: c.port, secure: c.port === 465, requireTLS: c.port !== 465 && !IS_LOCAL, auth: { user: c.user, pass: c.pass }, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 });
let made = null, madeFor = "";
function current() {
  const s = saved(); if (!s && !fromEnv) return null;
  const key = s ? s.pass_enc + s.host + s.port + s.user : "env";
  if (madeFor !== key) { made?.close(); made = open(s ? { ...s, pass: decrypt(s.pass_enc, "smtp") } : SMTP); madeFor = key; }
  return { transport: made, from: s ? s.from : SMTP.from };
}

/** Signs in to the mailbox first. Nothing is saved when that fails. */
export async function saveMail(b) {
  const old = saved(), host = clean(b.host, 120).toLowerCase(), port = Number(b.port), user = clean(b.user, 160), from = clean(b.from, 160).toLowerCase() || user.toLowerCase();
  if (!IS_LOCAL && !/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(host)) throw bad("Enter the mail server, for example smtp.gmail.com.");
  if (!IS_LOCAL && ![465, 587, 2525].includes(port)) throw bad("The port is 465 or 587.");
  if (!user) throw bad("Enter the login of the mailbox."); if (!isEmail(from)) throw bad("Enter the email address the messages come from.");
  let pass = String(b.pass || "").slice(0, 200); if (host === "smtp.gmail.com") pass = pass.replace(/\s+/g, "");
  if (!pass && old && old.host === host && old.user === user) pass = decrypt(old.pass_enc, "smtp"); if (!pass) throw bad("Enter the password of the mailbox.");
  if (!IS_LOCAL) { const ips = await dns.lookup(host, { all: true }).catch(() => []); if (!ips.length || ips.some((i) => isPrivateIp(i.address))) throw bad("This mail server was not found."); }
  const t = open({ host, port, user, pass });
  try { await t.verify(); } catch (e) { throw bad(e.code === "EAUTH" ? `The mail server did not accept this login.${host === "smtp.gmail.com" ? " For Gmail, use a 16-letter app password." : ""}` : `The mail server could not be reached (${clean(e.code || e.message, 60)}).`); } finally { t.close(); }
  writeSetting("smtp", { host, port, user, from, pass_enc: encrypt(pass, "smtp") });
}
export const removeMail = () => { made?.close(); made = null; madeFor = ""; writeSetting("smtp", null); };

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export async function sendMail(to, subject, lines, big = "") {
  const m = current(); if (!m) return false;
  const s = site(), text = [...lines, big].filter(Boolean).join("\n\n");
  const html = `<div style="font-family:Menlo,Consolas,monospace;max-width:520px;margin:0 auto;border:1px solid #c3cbd9"><div style="background:#0a2672;color:#fff;padding:18px 22px;font-weight:700">${esc(s.fullName)}</div><div style="padding:22px;color:#141e31;font-size:14px;line-height:1.6">${lines.map((l) => `<p style="margin:0 0 14px">${esc(l)}</p>`).join("")}${big ? `<div style="font-size:30px;font-weight:700;letter-spacing:8px;border:1px solid #c3cbd9;padding:14px;text-align:center">${esc(big)}</div>` : ""}</div></div>`;
  await m.transport.sendMail({ from: `"${s.fullName.replace(/"/g, "")}" <${m.from}>`, to, subject, text, html });
  return true;
}
