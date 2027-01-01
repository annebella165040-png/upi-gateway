// Payment alerts sent by the merchant's own Android phone (app notification or bank SMS).
import { sha256 } from "../crypto.js";
import { now, run } from "../db.js";
import { credsOf, methodOf, takePayment } from "../orders.js";
import { clean, rupees } from "../util.js";
import { goLive } from "./email.js";
import { readCredit } from "./parse.js";

// Bank SMS come from a registered name such as VM-HDFCBK-S. A normal phone number can be anyone, so it never counts.
const smsName = (s) => String(s || "").toUpperCase().match(/^(?:[A-Z]{2}-)?([A-Z0-9]{3,11})(?:-[STGP])?$/)?.[1] || "";

export function senderAllowed(conn, from) {
  const m = methodOf(conn), extra = String(credsOf(conn).extra_sender || "").trim();
  if (!from) return false;
  if (m.packages.includes(from)) return true;
  if (extra && extra.includes(".") && extra === from) return true;
  const name = smsName(from);
  return Boolean(name && !/^\d+$/.test(name) && (m.senders.includes(name) || (extra && !extra.includes(".") && smsName(extra) === name)));
}

export function takePhone(conn, body) {
  const from = clean(body.app || body.from || body.sender || body.package, 120), text = clean([body.title, body.text || body.message || body.body].filter(Boolean).join(". "), 2000);
  run("UPDATE connections SET last_check=? WHERE id=?", now(), conn.id);
  if (body.type === "ping" || (!from && !text)) return { state: "ping" };
  if (!senderAllowed(conn, from)) return { state: "ignored", why: "This sender is not on the list for this app" };
  const credit = readCredit(text);
  if (!credit) return { state: "ignored", why: "Not a payment received message" };
  const sent = Number(body.time) || 0, ms = sent > 0 && sent < 1e11 ? sent * 1000 : sent;
  const at = ms && Math.abs(now() - ms) < 3600_000 ? Math.min(ms, now()) : now();
  const msgKey = "phone:" + sha256(`${conn.id}|${from}|${text}|${credit.utr ? "" : Math.floor(at / 600_000)}`).slice(0, 40);
  const r = takePayment({ conn, amount: credit.amount, utr: credit.utr, payer: credit.payer, at, source: "phone", msgKey });
  if (r.state !== "duplicate") goLive(conn, `Last alert ₹${rupees(credit.amount)}`);
  return r;
}
