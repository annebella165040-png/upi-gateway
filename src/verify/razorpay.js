// Razorpay: official UPI QR codes API with the merchant's own keys.
// Docs: razorpay.com/docs/api/qr-codes
import { RAZORPAY_BASE } from "../config.js";
import { bad } from "../util.js";

async function call(c, method, path, body) {
  const res = await fetch(RAZORPAY_BASE + path, {
    method, redirect: "error", signal: AbortSignal.timeout(12_000), body: body && JSON.stringify(body),
    headers: { "Content-Type": "application/json", Authorization: "Basic " + Buffer.from(`${c.key_id}:${c.key_secret}`).toString("base64") },
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(String(json?.error?.description || `Razorpay error ${res.status}`).slice(0, 160)), { status: res.status });
  return json;
}
export function checkCreds(c) {
  if (/^rzp_test_/.test(c.key_id || "")) throw bad("This is a Razorpay test key. Test payments are not real money, so use a live key.");
  if (!/^rzp_live_[A-Za-z0-9]{8,40}$/.test(c.key_id || "")) throw bad("The Key ID starts with rzp_live_. Copy it from Razorpay.");
  if (!/^[A-Za-z0-9]{10,60}$/.test(c.key_secret || "")) throw bad("Enter the Razorpay key secret.");
}
export async function test(c) {
  try { await call(c, "GET", "/v1/payments/qr_codes?count=1"); return { ok: true, note: "Razorpay accepted your keys" }; }
  catch (e) { return { ok: false, note: e.status === 401 ? "Razorpay did not accept these keys" : `Razorpay said: ${e.message}` }; }
}
export async function createQr(c, order) {
  const q = await call(c, "POST", "/v1/payments/qr_codes", {
    type: "upi_qr", name: order.order_id, usage: "single_use", fixed_amount: true, payment_amount: order.amount,
    description: order.order_id, close_by: Math.ceil(order.expires_at / 1000) + 5, notes: { order_id: order.order_id },
  });
  const uri = /^upi:\/\//i.test(q.image_content || "") ? q.image_content : "";
  const image = /^https:\/\/(?:rzp\.io|[a-z0-9.-]+\.razorpay\.com)\//.test(q.image_url || "") ? q.image_url : "";
  if (!q.id || (!uri && !image)) throw new Error("Razorpay did not return a QR");
  return { uri, image, ref: q.id };
}
export async function status(c, order) {
  const list = await call(c, "GET", `/v1/payments/qr_codes/${encodeURIComponent(order.provider_ref)}/payments?count=10`);
  const p = (list.items || []).find((x) => x.status === "captured" && x.amount === order.amount && x.currency === "INR");
  return p ? { amount: p.amount, utr: String(p.acquirer_data?.rrn || ""), id: p.id, payer: p.vpa || "", at: (p.created_at || Date.now() / 1000) * 1000 } : null;
}
export async function close(c, order) { if (order.provider_ref) await call(c, "POST", `/v1/payments/qr_codes/${encodeURIComponent(order.provider_ref)}/close`).catch(() => {}); }
