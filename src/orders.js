// Orders and payment matching: the part that decides that an order is PAID.
// Rules: every order on a UPI ID gets its own exact amount, one payment confirms one order only,
// and an order becomes PAID only from a real alert, an official API answer, or the merchant's own approval.
import { all, get, run, tx, now, audit } from "./db.js";
import { decrypt, randomCode, randomInt, randomToken } from "./crypto.js";
import { EXPIRY_GRACE_MS, LATE_WINDOW_MS, ORDER_SECONDS, PAID_HOLD_MS, TEST_KEEP_MS } from "./config.js";
import { appById } from "./connectors/index.js";
import { addLedger, addPlan, site } from "./site.js";
import { recordUse } from "./coupons.js";
import { bad, HttpError, rupees } from "./util.js";
import { queue } from "./webhooks.js";

export const MIN = 100, MAX = 1_00_000_00;
// Not a real UPI handle (a dash is not allowed there), so nobody can pay a test QR by mistake.
export const TEST_UPI = "test-mode@no-real-money";
const SKEW = 60_000; // small clock differences between servers

export const methodOf = (conn) => appById[conn.app]?.methods[conn.method];
export const credsOf = (conn) => (conn.creds_enc ? JSON.parse(decrypt(conn.creds_enc, `conn:${conn.user_id}:${conn.app}`)) : {});
export const upiUri = (conn, amount, orderId) =>
  `upi://pay?pa=${encodeURIComponent(conn.upi_id).replace(/%40/g, "@")}&pn=${encodeURIComponent(conn.payee_name || "Merchant")}&am=${rupees(amount)}&cu=INR&tn=${encodeURIComponent(orderId)}`;

// Finds a free exact amount: the asked amount plus 1 to 99 paise.
function reserve(connId, base, orderRow, until) {
  const t = now();
  run("DELETE FROM amount_locks WHERE connection_id=? AND until<=?", connId, t);
  const taken = new Set(all("SELECT amount FROM amount_locks WHERE connection_id=? AND amount BETWEEN ? AND ?", connId, base + 1, base + 99).map((r) => r.amount));
  const free = []; for (let a = base + 1; a <= base + 99; a++) if (!taken.has(a)) free.push(a);
  let amount = free.length ? free[randomInt(free.length)] : null;
  if (amount === null) {
    // All 99 are in use: take back the amount of the oldest order that ended more than 10 minutes ago.
    const old = get(`SELECT l.amount FROM amount_locks l JOIN orders o ON o.id=l.order_id WHERE l.connection_id=? AND l.amount BETWEEN ? AND ? AND o.status='EXPIRED' AND o.expires_at<? ORDER BY o.expires_at LIMIT 1`, connId, base + 1, base + 99, t - 10 * 60_000);
    if (!old) throw new HttpError(429, "Too many open orders for this amount. Try again in a minute, or use a slightly different amount.", "AMOUNT_BUSY");
    run("DELETE FROM amount_locks WHERE connection_id=? AND amount=?", connId, old.amount); amount = old.amount;
  }
  run("INSERT INTO amount_locks(connection_id,amount,order_id,until) VALUES(?,?,?,?)", connId, amount, orderRow, until);
  return amount;
}

export async function createOrder({ user, conn, paise, name = "", phone = "", note = "", linkId = null, purpose = "", mode = "live", testResult = "" }) {
  if (!Number.isInteger(paise) || paise < MIN || paise > MAX) throw bad("The amount must be between ₹1 and ₹1,00,000.");
  const t = now(), expires = t + ORDER_SECONDS * 1000, orderId = (mode === "test" ? "TEST" : "CLB") + randomCode(12), token = randomToken(18);
  const method = conn && methodOf(conn);
  if (mode === "live") {
    const pause = site().maintenance;
    if (pause?.on && (purpose || !user.is_admin)) throw new HttpError(503, pause.text || "New payments are paused for a short time. Please try again later.", "MAINTENANCE");
    if (!conn || !method) throw bad("Connect an app first.");
    if (conn.status === "off") throw new HttpError(409, "This app is switched off. Turn it on in Connect Apps.", "APP_OFF");
    if (conn.status === "error") throw new HttpError(409, "This app needs attention in Connect Apps, so new payments are paused.", "APP_ERROR");
  }
  const order = tx(() => {
    const id = Number(run(`INSERT INTO orders(order_id,token,user_id,connection_id,app,mode,asked,amount,upi_id,customer_name,customer_phone,note,link_id,purpose,test_result,created_at,expires_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, orderId, token, user.id, conn?.id ?? null, conn?.app || "sandbox", mode, paise, paise, conn?.upi_id || TEST_UPI, name, phone, note, linkId, purpose, testResult, t, expires).lastInsertRowid);
    if (mode === "live" && !method.provider) {
      const amount = reserve(conn.id, paise, id, expires + LATE_WINDOW_MS);
      run("UPDATE orders SET amount=?, upi_uri=? WHERE id=?", amount, upiUri(conn, amount, orderId), id);
    } else if (mode === "test") run("UPDATE orders SET upi_uri=? WHERE id=?", `upi://pay?pa=${TEST_UPI}&pn=Test%20mode&am=${rupees(paise)}&cu=INR&tn=${orderId}`, id);
    return get("SELECT * FROM orders WHERE id=?", id);
  });
  if (mode === "live" && method.provider) {
    try {
      const q = await method.provider.createQr(credsOf(conn), order);
      run("UPDATE orders SET upi_uri=?, provider_ref=?, provider_image=? WHERE id=?", q.uri || "", q.ref || "", q.image || "", order.id);
    } catch (e) {
      run("DELETE FROM orders WHERE id=?", order.id);
      run("UPDATE connections SET status_note=?, last_check=? WHERE id=?", String(e.message).slice(0, 200), now(), conn.id);
      throw new HttpError(502, e.message, "PROVIDER_ERROR");
    }
    return get("SELECT * FROM orders WHERE id=?", order.id);
  }
  return order;
}

// Marks an order as paid. Runs inside a transaction and only from the functions below.
function settle(order, p) {
  const t = now(), late = order.status === "EXPIRED" ? 1 : 0;
  const r = run("UPDATE orders SET status='PAID', paid_at=?, closed_at=?, utr=?, payer=?, proof=?, late=? WHERE id=? AND status IN ('PENDING','EXPIRED')", p.at, t, p.utr || "", p.payer || "", p.source, late, order.id);
  if (r.changes !== 1) return null;
  run("UPDATE amount_locks SET until=? WHERE order_id=?", t + PAID_HOLD_MS, order.id);
  const paid = get("SELECT * FROM orders WHERE id=?", order.id);
  if (paid.purpose) fulfil(paid);
  queue(paid, "payment.success");
  return paid;
}

// What the platform itself sold: a plan or wallet money. `ref` is unique, so it can happen once.
function fulfil(order) {
  const [kind, uid, a, b, code] = order.purpose.split(":");
  if (order.mode !== "live") return;
  const buyer = get("SELECT * FROM users WHERE id=?", Number(uid));
  if (!buyer) return;
  if (kind === "credit" && addLedger(buyer.id, "credit", order.asked, "add", "Money added", `order:${order.order_id}`)) audit(buyer.id, "wallet add", `₹${rupees(order.asked)}`);
  if (kind === "plan") { activatePlan(buyer, a, b, order.asked, `order:${order.order_id}`); if (code) recordUse(code, buyer.id, a, b, order.asked, `order:${order.order_id}`); }
}
export function activatePlan(buyer, planId, cycle, paid, ref) {
  // A zero line marks this purchase as used, so the same payment can never add time twice.
  if (!addLedger(buyer.id, "log", 0, "plan", `${planId} plan, 1 ${cycle}`, ref + ":plan")) return;
  addPlan(buyer, planId, cycle);
  audit(buyer.id, "plan", `${planId} ${cycle}${paid ? `, ₹${rupees(paid)}` : ""}`);
  const pct = site().referralPercent;
  if (buyer.referred_by && pct > 0 && paid > 0) addLedger(buyer.referred_by, "earning", Math.floor((paid * pct) / 100), "referral", "Referral reward", ref + ":ref");
}

// A payment that was really seen in an alert. Returns what happened to it.
export function takePayment({ conn, amount, utr = "", payer = "", at, source, msgKey, note = "" }) {
  return tx(() => {
    const t = now(), uid = conn.user_id;
    const seen = get("SELECT * FROM payments WHERE user_id=? AND (msg_key=? OR (utr<>'' AND utr=?))", uid, msgKey, utr);
    if (seen) return { state: "duplicate", payment: seen };
    // The same payment can arrive twice (email and phone). Without a UTR on both, amount and time decide.
    const twin = get("SELECT * FROM payments WHERE user_id=? AND connection_id=? AND amount=? AND (utr='' OR ?='') AND abs(paid_at-?)<600000", uid, conn.id, amount, utr, at);
    if (twin) {
      if (utr && !twin.utr) { run("UPDATE payments SET utr=? WHERE id=?", utr, twin.id); if (twin.order_id) run("UPDATE orders SET utr=? WHERE id=? AND utr=''", utr, twin.order_id); }
      return { state: "duplicate", payment: twin };
    }
    const add = (state, orderId, why) => Number(run(`INSERT INTO payments(user_id,connection_id,app,order_id,amount,utr,payer,source,msg_key,state,note,paid_at,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      uid, conn.id, conn.app, orderId, amount, utr, payer, source, msgKey, state, why, at, t).lastInsertRowid);
    const order = get("SELECT o.* FROM amount_locks l JOIN orders o ON o.id=l.order_id WHERE l.connection_id=? AND l.amount=? AND l.until>?", conn.id, amount, t);
    const inTime = order && at >= order.created_at - SKEW && at <= order.expires_at + LATE_WINDOW_MS;
    if (order && inTime && order.status !== "PAID" && order.mode === "live") {
      const paid = settle(order, { at, utr, payer, source });
      if (paid) { add("matched", order.id, note); return { state: "matched", order: paid }; }
    }
    add("unmatched", null, order?.status === "PAID" ? "This amount was paid a second time" : "No open order has this exact amount");
    return { state: "unmatched" };
  });
}

// An official API said that this exact order is paid.
export function takeProvider(order, conn, p) {
  if (!Number.isInteger(p.amount) || p.amount !== order.amount) return { state: "wrong_amount" };
  return tx(() => {
    const fresh = get("SELECT * FROM orders WHERE id=?", order.id), key = `api:${conn.app}:${p.id || order.order_id}`;
    if (!fresh || fresh.status === "PAID") return { state: "duplicate" };
    if (get("SELECT 1 x FROM payments WHERE user_id=? AND (msg_key=? OR (utr<>'' AND utr=?))", order.user_id, key, p.utr)) return { state: "duplicate" };
    const paid = settle(fresh, { at: p.at, utr: p.utr, payer: p.payer, source: "api" });
    if (!paid) return { state: "duplicate" };
    run(`INSERT INTO payments(user_id,connection_id,app,order_id,amount,utr,payer,source,msg_key,state,paid_at,created_at) VALUES(?,?,?,?,?,?,?,'api',?,'matched',?,?)`, order.user_id, conn.id, conn.app, order.id, p.amount, p.utr, p.payer, key, p.at, now());
    return { state: "matched", order: paid };
  });
}

// The merchant checked their bank and approves by hand. The UTR is needed and works once.
export function approveByHand({ userId, orderId, utr, actorId }) {
  if (!/^\d{12}$/.test(utr)) throw bad("Enter the 12-digit UTR from your bank app.");
  return tx(() => {
    const order = get("SELECT * FROM orders WHERE order_id=? AND user_id=? AND mode='live'", orderId, userId);
    if (!order) throw new HttpError(404, "This order was not found.");
    if (order.status === "PAID") throw bad("This order is already paid.");
    const used = get("SELECT p.*, o.order_id oid FROM payments p LEFT JOIN orders o ON o.id=p.order_id WHERE p.user_id=? AND p.utr=?", userId, utr);
    if (used?.order_id) throw bad(`This UTR already confirmed order ${used.oid}.`);
    if (used && used.amount !== order.amount && used.amount !== order.asked) throw bad(`The payment with this UTR was ₹${rupees(used.amount)}, not ₹${rupees(order.amount)}.`);
    const t = now(), at = used?.paid_at || t;
    const paid = settle(order, { at, utr, payer: used?.payer || "", source: "manual" });
    if (!paid) throw bad("This order cannot be approved now.");
    if (used) run("UPDATE payments SET state='matched', order_id=?, note='Linked by hand' WHERE id=?", order.id, used.id);
    else run(`INSERT INTO payments(user_id,connection_id,app,order_id,amount,utr,source,msg_key,state,note,paid_at,created_at) VALUES(?,?,?,?,?,?,'manual',?,'matched','Approved by hand',?,?)`, userId, order.connection_id, order.app, order.id, order.amount, utr, `manual:${utr}`, at, t);
    audit(actorId, "approve", `${order.order_id} ${utr}`);
    return paid;
  });
}

export function setTest(order, result) {
  return tx(() => {
    if (order.mode !== "test") throw bad("Only test orders can be changed like this.");
    if (order.status !== "PENDING") return get("SELECT * FROM orders WHERE id=?", order.id);
    if (result === "paid") return settle(order, { at: now(), utr: "TEST" + randomCode(8), payer: "test-customer@upi", source: "sandbox" });
    return expireOne(order);
  });
}

function expireOne(order) {
  const r = run("UPDATE orders SET status='EXPIRED', closed_at=? WHERE id=? AND status='PENDING'", now(), order.id);
  const fresh = get("SELECT * FROM orders WHERE id=?", order.id);
  if (r.changes) queue(fresh, "payment.expired");
  return fresh;
}

// Runs every 2 seconds. `lastCheck` lets the alert readers look one final time before an order expires.
export async function sweep(lastCheck = async () => {}) {
  const t = now();
  for (const o of all("SELECT * FROM orders WHERE mode='test' AND status='PENDING' AND test_result<>'' AND created_at<=?", t - 5000)) setTest(o, o.test_result);
  for (const o of all("SELECT * FROM orders WHERE status='PENDING' AND expires_at<=? LIMIT 200", t)) {
    const conn = o.connection_id && get("SELECT * FROM connections WHERE id=?", o.connection_id);
    if (o.mode === "live" && conn && t < o.expires_at + EXPIRY_GRACE_MS) { lastCheck(conn, o).catch(() => {}); continue; }
    tx(() => expireOne(o));
    if (conn && methodOf(conn)?.provider) methodOf(conn).provider.close(credsOf(conn), o).catch(() => {});
  }
}
export const purgeTests = () => run("DELETE FROM orders WHERE mode='test' AND created_at<?", now() - TEST_KEEP_MS);

// The status a customer or an API caller sees. In the last-check moment it is still PENDING.
export const secondsLeft = (o) => Math.max(0, Math.ceil((o.expires_at - now()) / 1000));
