// Small Node client for the UPI gateway. Node 18+, no packages.
//   const upi = new Colombus(process.env.COLOMBUS_KEY);
//   const qr = await upi.createQr(499, { note: "INV-204" });      // send the customer to qr.payment_url
//   const r = await upi.waitForPayment(qr.order_id);              // then check r.status and deliver once
import { createHmac, timingSafeEqual } from "node:crypto";

export class Colombus {
  #key; #base;
  constructor(key, base = "__BASE__") { if (!key) throw new Error("API key is empty"); this.#key = key; this.#base = base.replace(/\/$/, ""); }
  async #call(path, body) {
    const r = await fetch(this.#base + path, { method: body ? "POST" : "GET", headers: { "X-API-Key": this.#key, "Content-Type": "application/json" }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
    const j = await r.json(); if (j.status === "error") throw Object.assign(new Error(j.message), { code: j.code }); return j;
  }
  async createQr(amount, more = {}) { return (await this.#call("/api/v1/create-qr", { amount, ...more })).data; }
  verify(orderId) { return this.#call("/api/v1/verify?order_id=" + encodeURIComponent(orderId)); }
  // True only for a real (live) payment of the price you expect.
  async isPaid(orderId, price) { const r = await this.verify(orderId); return r.mode === "live" && r.data.status === "PAID" && r.data.requested_amount === Number(price).toFixed(2); }
  // Asks every 3 seconds until the order is PAID or EXPIRED. A short network problem does not stop it.
  async waitForPayment(orderId, ms = 400_000) {
    for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 3000))) {
      try { const r = await this.verify(orderId); if (r.data.status !== "PENDING") return { ...r.data, mode: r.mode }; } catch (e) { if (e.code && e.code !== "RATE_LIMIT") throw e; }
    }
    throw new Error("No answer in time");
  }
  // body must be the raw text of the request. Returns the event, or null when the signature is wrong or too old.
  static webhook(secret, body, headers) {
    const time = headers["x-colombus-timestamp"] || "", got = Buffer.from(headers["x-colombus-signature"] || ""), good = Buffer.from("sha256=" + createHmac("sha256", secret).update(`${time}.${body}`).digest("hex"));
    return got.length === good.length && timingSafeEqual(got, good) && Math.abs(Date.now() / 1000 - Number(time)) <= 300 ? JSON.parse(body) : null;
  }
}
