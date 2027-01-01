// Reads payment alert emails from the merchant's own Gmail (IMAP, read only).
// An email counts only when Google itself confirmed that the bank sent it, and that it was sent to this same mailbox.
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { all, audit, get, run, now } from "../db.js";
import { sha256 } from "../crypto.js";
import { LATE_WINDOW_MS } from "../config.js";
import { credsOf, methodOf, takePayment } from "../orders.js";
import { bad, isEmail, rupees } from "../util.js";
import { readCredit, toPlainText } from "./parse.js";

const inDomain = (host, list) => { host = String(host || "").toLowerCase().replace(/\.$/, ""); return list.some((d) => host === d || host.endsWith("." + d)); };
const gmailKey = (a) => { const [u, d] = String(a || "").toLowerCase().trim().split("@"); return d === "gmail.com" || d === "googlemail.com" ? u.split("+")[0].replace(/\./g, "") + "@gmail.com" : `${u}@${d}`; };
export const domainsOf = (conn, creds) => (conn.app === "anyupi" ? [creds.sender_domain] : methodOf(conn).domains).filter(Boolean);

// Decides if a raw email is a real alert from the bank for this mailbox. Returns "" when genuine, or the reason it is not.
export function whyNotGenuine(mail, domains, mailbox) {
  const from = mail.from?.value || [];
  if (from.length !== 1 || !inDomain(from[0].address?.split("@")[1], domains)) return "The sender is not the bank";
  // Google writes its own result at the top. Lines below it can be forged by the sender, so only the first one counts.
  const line = mail.headerLines.find((h) => h.key === "authentication-results")?.line || "";
  const value = line.replace(/^[^:]*:/, "").replace(/\s+/g, " ").replace(/\((?:[^()]|\([^()]*\))*\)/g, " ");
  const parts = value.split(";").map((x) => x.trim());
  if (!/^mx\.google\.com$/i.test(parts[0])) return "Google did not check this email";
  const signedBy = parts.slice(1).filter((p) => /^dkim=pass\b/i.test(p)).map((p) => p.match(/header\.(?:i|d)=(?:[^\s@]*@)?([a-z0-9.-]+)/i)?.[1]?.toLowerCase()).filter((d) => inDomain(d, domains));
  if (!signedBy.length) return "The bank's signature is missing";
  // Somebody can resend a real bank email that was written to them. The signed "To" address shows who it was for.
  const to = [].concat(mail.to || []).flatMap((x) => x.value || []);
  if (to.length !== 1 || gmailKey(to[0].address) !== gmailKey(mailbox)) return "The email was written to another address";
  const covered = mail.headerLines.filter((h) => h.key === "dkim-signature").some(({ line: l }) => {
    const s = l.replace(/^[^:]*:/, "").replace(/\s+/g, ""), d = s.match(/(?:^|;)d=([^;]+)/i)?.[1], h = s.match(/(?:^|;)h=([^;]+)/i)?.[1]?.toLowerCase().split(":") || [];
    return signedBy.some((x) => x === d?.toLowerCase() || x.endsWith("." + d?.toLowerCase())) && h.includes("to") && h.includes("from");
  });
  const spf = parts.slice(1).some((p) => /^spf=pass\b/i.test(p) && inDomain(p.match(/smtp\.mailfrom=(?:[^\s@]*@)?([a-z0-9.-]+)/i)?.[1], domains));
  return covered || spf ? "" : "The address on this email is not signed";
}

export async function readMail(raw, domains, mailbox) {
  const mail = await simpleParser(raw, { skipImageLinks: true, skipTextToHtml: true });
  const why = whyNotGenuine(mail, domains, mailbox);
  const body = mail.html ? toPlainText(mail.html) : mail.text || "";
  const credit = readCredit(body) || readCredit(`${mail.subject || ""}. ${body}`);
  return { why, credit, at: mail.date?.getTime() || 0, key: "mail:" + sha256(mail.messageId || raw).slice(0, 40), from: mail.from?.value?.[0]?.address || "" };
}

// One email for one connected app. Used by the mailbox reader and by the tests.
export async function takeMail(conn, creds, raw, received = now()) {
  const m = await readMail(raw, domainsOf(conn, creds), creds.gmail);
  if (m.why) return { state: "ignored", why: m.why };
  if (!m.credit) return { state: "ignored", why: "Not a payment received message" };
  // The bank's time may be a little off, but never by hours.
  const at = m.at && Math.abs(received - m.at) < 6 * 3600_000 ? Math.min(m.at, now()) : received;
  const r = takePayment({ conn, amount: m.credit.amount, utr: m.credit.utr, payer: m.credit.payer, at, source: "email", msgKey: m.key });
  if (r.state !== "duplicate") goLive(conn, `Last alert ₹${rupees(m.credit.amount)}`);
  return r;
}
export function goLive(conn, note) {
  run("UPDATE connections SET status=CASE WHEN status='off' THEN 'off' ELSE 'live' END, status_note=?, last_alert=? WHERE id=?", note, now(), conn.id);
}

export function checkCreds(c, app) {
  c.gmail = String(c.gmail || "").trim().toLowerCase();
  c.app_password = String(c.app_password || "").replace(/\s+/g, "");
  if (!isEmail(c.gmail)) throw bad("Enter the full Gmail address.");
  if (!/^[a-z]{16}$/i.test(c.app_password)) throw bad("The Google app password has 16 letters. It is not your normal Gmail password.");
  if (app === "anyupi") {
    c.sender_domain = String(c.sender_domain || "").trim().toLowerCase().replace(/^.*@/, "");
    if (!/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(c.sender_domain)) throw bad("Enter the part after @ in your bank's alert email.");
    if (/^(?:gmail|googlemail|yahoo|ymail|outlook|hotmail|live|icloud|me|proton|protonmail|zoho|rediffmail|aol|mail)\.[a-z.]+$/.test(c.sender_domain)) throw bad("That is a free mail service that anyone can send from. Enter your bank's own domain.");
  }
}

function clientFor(creds) {
  const c = new ImapFlow({ host: "imap.gmail.com", port: 993, secure: true, auth: { user: creds.gmail, pass: creds.app_password }, logger: false, connectionTimeout: 15_000, greetingTimeout: 10_000, socketTimeout: 90_000 });
  c.on("error", () => {});
  return c;
}
async function openBox(client) {
  const boxes = await client.list();
  const allMail = boxes.find((b) => b.specialUse === "\\All");
  await client.mailboxOpen(allMail?.path || "INBOX", { readOnly: true });
}
const friendly = (e) => (e.authenticationFailed || /auth|credentials/i.test(e.responseText || e.message || "") ? "Gmail did not accept this address and app password" : `Gmail could not be reached (${String(e.code || e.message || "error").slice(0, 60)})`);

// Used when an app is connected: signs in, then looks for a real old alert from the same bank.
export async function testMailbox(creds, domains) {
  const client = clientFor(creds);
  try {
    await client.connect(); await openBox(client);
    const since = new Date(now() - 90 * 86400_000); let uids = [];
    for (const d of domains) uids = uids.concat((await client.search({ since, from: d }, { uid: true })) || []);
    uids = [...new Set(uids)].sort((a, b) => b - a).slice(0, 25);
    for (const uid of uids) {
      const msg = await client.fetchOne(String(uid), { source: { maxLength: 400_000 } }, { uid: true });
      if (!msg?.source) continue;
      const m = await readMail(msg.source, domains, creds.gmail);
      if (!m.why && m.credit) return { ok: true, proven: true, note: `Found a real alert of ₹${rupees(m.credit.amount)}` };
    }
    return { ok: true, proven: false, note: uids.length ? "Gmail works, but no payment alert could be read yet" : "Gmail works. Waiting for the first payment alert" };
  } catch (e) { return { ok: false, note: friendly(e) }; }
  finally { client.logout().catch(() => client.close()); }
}

// One open Gmail session per connected app, only while there is something to look for.
const boxes = new Map();
async function look(conn) {
  let b = boxes.get(conn.id);
  if (!b) boxes.set(conn.id, b = { busy: null, client: null, seen: new Set(), last: 0, used: now(), fails: 0 });
  b.used = now();
  if (b.busy) return b.busy;
  if (now() - b.last < (b.fails ? Math.min(300_000, 15_000 * b.fails) : 3000)) return;
  b.busy = (async () => {
    const creds = credsOf(conn), domains = domainsOf(conn, creds);
    try {
      if (!b.client?.usable) { b.client = clientFor(creds); await b.client.connect(); await openBox(b.client); }
      await b.client.noop();
      const since = new Date(now() - LATE_WINDOW_MS - 86400_000); let uids = [];
      for (const d of domains) uids = uids.concat((await b.client.search({ since, from: d }, { uid: true })) || []);
      for (const uid of [...new Set(uids)].filter((u) => !b.seen.has(u)).sort((x, y) => x - y).slice(-60)) {
        const msg = await b.client.fetchOne(String(uid), { source: { maxLength: 400_000 }, internalDate: true }, { uid: true });
        const got = msg?.internalDate ? new Date(msg.internalDate).getTime() : 0;
        if (msg?.source && got > now() - LATE_WINDOW_MS * 2) await takeMail(conn, creds, msg.source, got);
        b.seen.add(uid);
      }
      b.fails = 0; b.told = false;
      run("UPDATE connections SET last_check=?, status=CASE WHEN status='error' THEN CASE WHEN last_alert IS NULL THEN 'waiting' ELSE 'live' END ELSE status END WHERE id=?", now(), conn.id);
    } catch (e) {
      b.fails++; b.client?.close(); b.client = null;
      const note = friendly(e), wrong = /did not accept/.test(note);
      const broke = wrong || b.fails >= 6;
      run("UPDATE connections SET last_check=?, status_note=?, status=CASE WHEN ? THEN 'error' ELSE status END WHERE id=?", now(), note, broke ? 1 : 0, conn.id);
      if (broke && conn.status !== "error" && get("SELECT 1 x FROM connections WHERE id=? AND status='error'", conn.id) && !b.told) { b.told = true; audit(conn.user_id, "app stopped", `${conn.app}: ${note}`); }
    } finally { b.last = now(); b.busy = null; }
  })();
  return b.busy;
}
export const pokeMail = (conn) => (conn?.method === "email" && conn.status !== "off" ? look(conn) : Promise.resolve());
export const mailboxes = () => ({ open: [...boxes.values()].filter((b) => b.client?.usable).length, failing: [...boxes.values()].filter((b) => b.fails).length });
export function dropMailbox(connId) { const b = boxes.get(connId); b?.client?.close(); boxes.delete(connId); }

// Open orders are checked every 8 seconds, late ones every minute. Idle mailboxes are closed.
export function mailTick() {
  const t = now();
  for (const conn of all("SELECT c.*, MAX(o.status='PENDING') open FROM connections c JOIN orders o ON o.connection_id=c.id WHERE c.method='email' AND c.status<>'off' AND o.mode='live' AND (o.status='PENDING' OR (o.status='EXPIRED' AND o.expires_at>?)) GROUP BY c.id", t - LATE_WINDOW_MS)) {
    const b = boxes.get(conn.id);
    if (!b || t - b.last >= (conn.open ? 8000 : 60_000)) look(conn).catch((e) => console.error("mail", e.message));
  }
  for (const [id, b] of boxes) if (t - b.used > 180_000) dropMailbox(id);
}
// A connection in "error" is tried again every 10 minutes, so it heals by itself when Gmail is back.
export function mailHeal() {
  for (const conn of all("SELECT * FROM connections WHERE method='email' AND status='error' AND COALESCE(last_check,0)<?", now() - 600_000)) look(conn).catch(() => {});
}
