// Paytm and Razorpay are played by small local servers that check signatures and keys like the real ones.
import http from "node:http";
import { createDecipheriv, createHash } from "node:crypto";
const KEY = "abcdefgh12345678", paytm = new Map(), rzp = new Map(); let rzpPaid = null;
const body = (q) => new Promise((r) => { let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => r(b)); });
// Written separately from src/verify/paytm.js, from Paytm's published library.
const okSign = (text, sig) => { try { const d = createDecipheriv("aes-128-cbc", KEY, "@@@@&&&&####$$$$"); const p = d.update(sig, "base64", "utf8") + d.final("utf8"), salt = p.slice(-4); return p === createHash("sha256").update(text + "|" + salt).digest("hex") + salt; } catch { return false; } };
const fake = http.createServer(async (q, r) => {
  const raw = await body(q), send = (o, c = 200) => { r.statusCode = c; r.setHeader("content-type", "application/json"); r.end(JSON.stringify(o)); };
  if (q.url.startsWith("/v3/order/status") || q.url.startsWith("/paymentservices")) {
    const m = raw.match(/^\{"head":(\{.*?\}),"body":(.*)\}$/s), head = JSON.parse(m[1]), b = JSON.parse(m[2]);
    if (!okSign(m[2], head.signature)) return send({ head: {}, body: { resultInfo: { resultStatus: "TXN_FAILURE", resultCode: "330", resultMsg: "Checksum mismatch" } } });
    if (q.url.includes("qr/create")) { paytm.set(b.orderId, { amount: b.amount, paid: false }); return send({ head: {}, body: { resultInfo: { resultStatus: "SUCCESS", resultCode: "QR_0001" }, qrCodeId: "Q1", qrData: "upi://pay?pa=paytm-1@paytm&am=" + b.amount } }); }
    const o = paytm.get(b.orderId); if (!o) return send({ head: {}, body: { resultInfo: { resultStatus: "NO_RECORD_FOUND", resultCode: "331" } } });
    return send({ head: {}, body: { resultInfo: { resultStatus: o.paid ? "TXN_SUCCESS" : "PENDING", resultCode: o.paid ? "01" : "400" }, mid: b.mid, orderId: o.wrongOrder || b.orderId, txnId: "T" + b.orderId, bankTxnId: o.utr || "700000001111", txnAmount: o.pay || o.amount, txnDate: new Date(Date.now() + 5.5 * 3600_000).toISOString().replace("T", " ").slice(0, 21) } });
  }
  if (q.headers.authorization !== "Basic " + Buffer.from("rzp_live_ABCDEFGH12:secretsecret").toString("base64")) return send({ error: { description: "Authentication failed" } }, 401);
  if (q.method === "POST" && q.url === "/v1/payments/qr_codes") { const b = JSON.parse(raw); rzp.set("qr_1", b); return send({ id: "qr_1", image_url: "https://rzp.io/i/abc", status: "active" }); }
  if (q.url.includes("/qr_1/payments")) return send({ items: rzpPaid ? [rzpPaid] : [] });
  send({ items: [] });
});
await new Promise((r) => fake.listen(0, "127.0.0.1", r));
process.env.TEST_PAYTM_BASE = process.env.TEST_RAZORPAY_BASE = `http://127.0.0.1:${fake.address().port}`;
const { makeShop, clean, until } = await import("./helper.js");
import test, { after } from "node:test";
import assert from "node:assert/strict";
const { db, get } = await import("../src/db.js"), { createOrder } = await import("../src/orders.js"), { pokeApi } = await import("../src/verify/api.js");
const P = await import("../src/verify/paytm.js"), R = await import("../src/verify/razorpay.js");
after(() => { fake.close(); clean(db); });
const now = (o) => get("SELECT * FROM orders WHERE id=?", o.id);

test("Paytm signature can be made and checked", () => { const s = P.sign("hello", KEY); assert.ok(P.verifySign("hello", KEY, s)); assert.ok(!P.verifySign("hellO", KEY, s)); assert.ok(okSign("hello", s)); });
test("Paytm: wrong keys are refused, right keys are accepted", async () => {
  assert.equal((await P.test({ mid: "SHOP123456", merchant_key: KEY })).ok, true);
  const bad = await P.test({ mid: "SHOP123456", merchant_key: "zzzzzzzz12345678" }); assert.equal(bad.ok, false); assert.match(bad.note, /Checksum/);
  assert.throws(() => P.checkCreds({ mid: "SHOP123456", merchant_key: "short" }), /16 characters/);
});
test("Paytm: only Paytm's own answer confirms the order", async () => {
  const s = await makeShop({ app: "paytm", method: "api", upi: "", creds: { mid: "SHOP123456", merchant_key: KEY } });
  const make = () => createOrder({ user: s.user, conn: s.conn, paise: 9900 });
  const a = await make(); assert.equal(a.amount, 9900, "no extra paise with an official API"); assert.match(a.upi_uri, /^upi:/);
  await pokeApi(s.conn, a); assert.equal(now(a).status, "PENDING");
  const b = await make(); Object.assign(paytm.get(b.order_id), { paid: true, pay: "1.00" }); await pokeApi(s.conn, b); assert.equal(now(b).status, "PENDING", "a wrong amount must not count");
  const c = await make(); Object.assign(paytm.get(c.order_id), { paid: true, wrongOrder: "OTHER" }); await pokeApi(s.conn, c); assert.equal(now(c).status, "PENDING");
  const d = await make(); Object.assign(paytm.get(d.order_id), { paid: true }); await Promise.all([pokeApi(s.conn, d), pokeApi(s.conn, d)]); assert.equal(now(d).status, "PAID"); assert.equal(now(d).utr, "700000001111");
  const e = await make(); Object.assign(paytm.get(e.order_id), { paid: true }); await pokeApi(s.conn, e); assert.equal(now(e).status, "PENDING", "the same bank reference cannot pay two orders");
});
test("Razorpay: keys, QR and captured payments", async () => {
  const creds = { key_id: "rzp_live_ABCDEFGH12", key_secret: "secretsecret" }; R.checkCreds(creds); assert.throws(() => R.checkCreds({ ...creds, key_id: "rzp_test_ABCDEFGH12" }), /test key/);
  assert.equal((await R.test(creds)).ok, true); assert.match((await R.test({ ...creds, key_secret: "wrongwrong1" })).note, /did not accept/);
  const s = await makeShop({ app: "razorpay", method: "api", upi: "", creds }), o = await createOrder({ user: s.user, conn: s.conn, paise: 25000 });
  assert.equal(rzp.get("qr_1").payment_amount, 25000); assert.equal(o.provider_image, "https://rzp.io/i/abc");
  rzpPaid = { id: "pay_1", status: "authorized", amount: 25000, currency: "INR" }; await pokeApi(s.conn, o); assert.equal(now(o).status, "PENDING");
  rzpPaid = { id: "pay_1", status: "captured", amount: 25000, currency: "INR", vpa: "a@ybl", acquirer_data: { rrn: "700000002222" }, created_at: Date.now() / 1000 };
  await until(async () => { await pokeApi(s.conn, o); return now(o).status === "PAID"; }, 6000); assert.equal(now(o).payer, "a@ybl");
});
