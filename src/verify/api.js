// Asks Paytm or Razorpay about open orders, with the merchant's own keys.
import { all, get, run, now } from "../db.js";
import { LATE_WINDOW_MS } from "../config.js";
import { credsOf, methodOf, takeProvider } from "../orders.js";

const last = new Map(), busy = new Set();
async function ask(conn, order) {
  if (busy.has(order.id) || now() - (last.get(order.id) || 0) < 3000) return;
  busy.add(order.id); last.set(order.id, now());
  try {
    const p = await methodOf(conn).provider.status(credsOf(conn), order);
    run("UPDATE connections SET last_check=? WHERE id=?", now(), conn.id);
    if (!p) return;
    const r = takeProvider(order, conn, p);
    if (r.state === "matched") run("UPDATE connections SET status=CASE WHEN status='off' THEN 'off' ELSE 'live' END, status_note='Payments are being confirmed', last_alert=? WHERE id=?", now(), conn.id);
  } catch (e) { run("UPDATE connections SET last_check=?, status_note=? WHERE id=?", now(), String(e.message).slice(0, 160), conn.id); }
  finally { busy.delete(order.id); }
}
export const pokeApi = (conn, order) => (conn?.method === "api" && order?.status !== "PAID" ? ask(conn, order) : Promise.resolve());
export function apiTick() {
  const t = now();
  for (const o of all("SELECT o.* FROM orders o JOIN connections c ON c.id=o.connection_id WHERE c.method='api' AND o.mode='live' AND (o.status='PENDING' OR (o.status='EXPIRED' AND o.expires_at>?))", t - LATE_WINDOW_MS)) {
    if (t - (last.get(o.id) || 0) < (o.status === "PENDING" ? 5000 : 60_000)) continue;
    ask(get("SELECT * FROM connections WHERE id=?", o.connection_id), o);
  }
  if (last.size > 5000) for (const [id, at] of last) if (t - at > LATE_WINDOW_MS * 2) last.delete(id);
}
