// The public API for developers: make a QR, then check it with the order ID.
import { Router, urlencoded, json } from "express";
import { get, now } from "../db.js";
import { lookupHash } from "../crypto.js";
import { BASE_URL, ORDER_SECONDS } from "../config.js";
import { createOrder, secondsLeft } from "../orders.js";
import { countUse, planOf, usedThisMonth } from "../site.js";
import { allow, clean, HttpError, ipAllowed, istString, rupees, toPaise } from "../util.js";
import { pokeMail } from "../verify/email.js";
import { pokeApi } from "../verify/api.js";
import { takePhone } from "../verify/phone.js";

export const api = Router();
api.use(json({ limit: "20kb" }), urlencoded({ extended: false, limit: "20kb" }));

const input = (req) => ({ ...req.query, ...(req.body && typeof req.body === "object" ? req.body : {}) });
export function caller(req) {
  const key = clean(req.get("x-api-key") || String(req.get("authorization") || "").replace(/^Bearer\s+/i, "") || input(req).api_key, 80);
  if (!allow(`api:${req.ip}`, 1200, 60_000)) throw new HttpError(429, "Too many requests. Slow down.", "RATE_LIMIT");
  if (!key) throw new HttpError(401, "api_key is missing", "INVALID_KEY");
  const test = key.startsWith("test_"), hash = lookupHash(key);
  const conn = test ? null : get("SELECT * FROM connections WHERE key_hash=?", hash);
  const user = test ? get("SELECT * FROM users WHERE test_key_hash=?", hash) : conn && get("SELECT * FROM users WHERE id=?", conn.user_id);
  if (!user) { if (!allow(`badkey:${req.ip}`, 60, 600_000)) throw new HttpError(429, "Too many wrong keys. Try again later.", "RATE_LIMIT"); throw new HttpError(401, "Invalid api_key", "INVALID_KEY"); }
  if (user.blocked) throw new HttpError(403, "This account is blocked", "BLOCKED");
  if (!ipAllowed(req.ip, JSON.parse(user.ip_list))) throw new HttpError(403, `The IP address ${String(req.ip).replace(/^::ffff:/, "")} is not on your allowed list`, "IP_NOT_ALLOWED");
  return { user, conn, test };
}
const intents = (o) => (o.upi_uri ? { upi: o.upi_uri, phonepe: o.upi_uri.replace(/^upi:\/\/pay/, "phonepe://pay"), paytm: o.upi_uri.replace(/^upi:\/\/pay/, "paytmmp://pay"), gpay: o.upi_uri.replace(/^upi:\/\/pay/, "tez://upi/pay") } : null);

const createQr = async (req, res) => {
  const { user, conn, test } = caller(req), q = input(req), plan = planOf(user);
  if (!allow(`qr:${user.id}`, plan.perMinute, 60_000)) throw new HttpError(429, `Your ${plan.name} plan allows ${plan.perMinute} new QR per minute`, "RATE_LIMIT");
  if (!test && plan.requests && usedThisMonth(user.id) >= plan.requests) throw new HttpError(402, `You used all ${plan.requests} requests of this month. Payments already started still verify. Upgrade your plan to continue.`, "LIMIT_REACHED");
  const paise = toPaise(q.amount);
  if (paise === null) throw new HttpError(400, "amount must be a number, for example 499 or 499.50", "INVALID_AMOUNT");
  const want = clean(q.test_result, 10).toLowerCase();
  const o = await createOrder({ user, conn, paise, mode: test ? "test" : "live", testResult: test && ["paid", "expired"].includes(want) ? want : "", name: clean(q.customer_name, 60), phone: clean(q.customer_phone, 20), note: clean(q.note, 120) });
  if (!test) countUse(user.id);
  res.json({
    status: "success", mode: o.mode,
    data: {
      order_id: o.order_id, amount: rupees(o.amount), requested_amount: rupees(o.asked), gateway: o.app, upi_id: o.upi_id || null, status: o.status,
      qr_url: `${BASE_URL}/qr/${o.token}.png`, payment_url: `${BASE_URL}/pay/${o.token}`, intent: intents(o),
      created_at: istString(o.created_at), expires_at: istString(o.expires_at), valid_seconds: ORDER_SECONDS,
    },
  });
};
const verify = async (req, res) => {
  const { user, conn, test } = caller(req), q = input(req), id = clean(q.order_id, 40);
  if (!id) throw new HttpError(400, "order_id is missing", "INVALID_ORDER");
  if (!allow(`verify:${user.id}`, 600, 60_000)) throw new HttpError(429, "Too many requests. Ask once every 2 to 3 seconds.", "RATE_LIMIT");
  const find = () => get("SELECT * FROM orders WHERE order_id=? AND user_id=? AND mode=?", id, user.id, test ? "test" : "live");
  let o = find();
  if (!o || (!test && o.connection_id !== conn.id)) throw new HttpError(404, "Order not found", "ORDER_NOT_FOUND");
  if (!test) countUse(user.id);
  if (o.status === "PENDING" && conn) { await Promise.race([Promise.all([pokeMail(conn), pokeApi(conn, o)]), new Promise((r) => setTimeout(r, 2500))]).catch(() => {}); o = find(); }
  res.json({
    status: o.status === "PAID", mode: o.mode, message: { PAID: "Payment received", PENDING: "Waiting for the payment", EXPIRED: "No payment arrived in time" }[o.status],
    data: {
      order_id: o.order_id, status: o.status, amount: rupees(o.amount), requested_amount: rupees(o.asked), gateway: o.app, created_at: istString(o.created_at), expires_at: istString(o.expires_at),
      ...(o.status === "PAID" ? { utr: o.utr || null, payer: o.payer || null, payment_time: istString(o.paid_at), late: Boolean(o.late) } : {}),
      ...(o.status === "PENDING" ? { seconds_left: secondsLeft(o) } : {}),
    },
  });
};
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
api.route("/create-qr").get(wrap(createQr)).post(wrap(createQr));
api.route("/verify").get(wrap(verify)).post(wrap(verify));
api.use((_req, _res, next) => next(new HttpError(404, "This API address does not exist. See the docs.", "NOT_FOUND")));
api.use((err, _req, res, _next) => {
  const status = err.status || err.statusCode || 500;
  if (status >= 500 && !(err instanceof HttpError)) console.error("api", err);
  res.status(status).json({ status: "error", code: err.code && typeof err.code === "string" ? err.code : status === 400 ? "BAD_REQUEST" : "SERVER_ERROR", message: err instanceof HttpError ? err.message : status < 500 ? "The request could not be read" : "Something went wrong on our side" });
});

// The merchant's phone sends its payment alerts here.
export const phoneHook = Router();
phoneHook.use(json({ limit: "20kb", type: ["application/json", "text/plain"] }), urlencoded({ extended: false, limit: "20kb" }));
phoneHook.all("/hook/phone/:token", (req, res) => {
  if (!allow(`phone:${req.ip}`, 240, 60_000)) return res.status(429).json({ ok: false, message: "Too many requests" });
  const conn = get("SELECT * FROM connections WHERE phone_hash=?", lookupHash(req.params.token));
  if (!conn || conn.method !== "phone" || conn.status === "off") return res.status(404).json({ ok: false, message: "This link is not active" });
  const r = takePhone(conn, input(req));
  res.json({ ok: true, result: r.state, ...(r.why ? { reason: r.why } : {}), at: now() });
});
phoneHook.use("/hook", (err, _req, res, _next) => res.status(400).json({ ok: false, message: "The alert could not be read" }));
