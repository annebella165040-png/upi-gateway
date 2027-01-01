// Paytm Payments: official Dynamic QR and Transaction Status APIs, with the merchant's own MID and key.
// Docs: paytmpayments.com/docs/api/create-qr-code-api and /docs/api/v3/transaction-status-api
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { PAYTM_BASE } from "../config.js";
import { rupees, toPaise, bad } from "../util.js";

const IV = "@@@@&&&&####$$$$";
const digest = (text, salt) => createHash("sha256").update(`${text}|${salt}`).digest("hex") + salt;
export function sign(text, key) {
  const salt = randomBytes(3).toString("base64");
  const c = createCipheriv("aes-128-cbc", key, IV);
  return c.update(digest(text, salt), "binary", "base64") + c.final("base64");
}
export function verifySign(text, key, signature) {
  try {
    const d = createDecipheriv("aes-128-cbc", key, IV);
    const plain = d.update(signature, "base64", "binary") + d.final("binary");
    return plain === digest(text, plain.slice(-4));
  } catch { return false; }
}

async function call(path, body, key) {
  const text = JSON.stringify(body);
  const res = await fetch(PAYTM_BASE + path, {
    method: "POST", headers: { "Content-Type": "application/json" }, redirect: "error", signal: AbortSignal.timeout(12_000),
    body: `{"head":${JSON.stringify({ version: "v1", channelId: "WEB", signature: sign(text, key) })},"body":${text}}`,
  });
  const json = await res.json().catch(() => null);
  if (!json?.body?.resultInfo) throw new Error(`Paytm did not answer properly (${res.status})`);
  return json.body;
}

export function checkCreds(c) {
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(c.mid || "")) throw bad("Enter the Merchant ID (MID) from your Paytm dashboard.");
  if (Buffer.byteLength(c.merchant_key || "") !== 16) throw bad("The Paytm Merchant Key has 16 characters. Copy it again.");
}
// Asks about an order that cannot exist. Right keys answer "no record"; wrong keys answer with an error.
export async function test(c) {
  const r = (await call("/v3/order/status", { mid: c.mid, orderId: "CHECK" + Date.now() }, c.merchant_key)).resultInfo;
  if (r.resultStatus === "NO_RECORD_FOUND" || ["331", "334"].includes(String(r.resultCode))) return { ok: true, note: "Paytm accepted your keys" };
  return { ok: false, note: `Paytm did not accept these details (${String(r.resultMsg || r.resultStatus).slice(0, 80).replace(/\.$/, "")}). Check the Merchant ID and Merchant Key, and that your account is a live one.` };
}
export async function createQr(c, order) {
  const b = await call("/paymentservices/qr/create", { mid: c.mid, orderId: order.order_id, amount: rupees(order.amount), businessType: "UPI_QR_CODE", posId: "WEB_01" }, c.merchant_key);
  if (b.resultInfo.resultStatus !== "SUCCESS" || !b.qrData) throw new Error(`Paytm could not make the QR: ${String(b.resultInfo.resultMsg || "").slice(0, 120)}`);
  return { uri: String(b.qrData), ref: String(b.qrCodeId || "") };
}
export async function status(c, order) {
  const b = await call("/v3/order/status", { mid: c.mid, orderId: order.order_id }, c.merchant_key);
  if (b.resultInfo.resultStatus !== "TXN_SUCCESS") return null;
  if (b.orderId !== order.order_id || (b.mid && b.mid !== c.mid)) return null;
  const at = Date.parse(String(b.txnDate || "").replace(" ", "T").replace(/\.\d+$/, "") + "+05:30");
  return { amount: toPaise(b.txnAmount), utr: String(b.bankTxnId || ""), id: String(b.txnId || ""), payer: "", at: Number.isFinite(at) ? at : Date.now() };
}
export async function close() {}
