import { makeShop, clean } from "./helper.js";
import test, { after } from "node:test";
import assert from "node:assert/strict";
const { db, get, run } = await import("../src/db.js");
const { createOrder, credsOf } = await import("../src/orders.js");
const { takeMail, checkCreds } = await import("../src/verify/email.js");
after(() => clean(db));
let id = 0;
function mail({ amount = "1.00", from = "HDFC Bank <alerts@hdfcbank.net>", to = "shop@gmail.com", auth, dkim, body, top = "", date = new Date() }) {
  auth ??= "mx.google.com; dkim=pass header.i=@hdfcbank.net header.s=s1 header.b=abc; spf=pass (google.com: domain of bounce@hdfcbank.net designates 1.2.3.4 as permitted sender) smtp.mailfrom=bounce@hdfcbank.net; dmarc=pass (p=REJECT sp=REJECT dis=NONE) header.from=hdfcbank.net";
  dkim ??= "v=1; a=rsa-sha256; c=relaxed/relaxed; d=hdfcbank.net; s=s1; h=from:to:subject:date; bh=x; b=abc";
  body ??= `<p>Dear Customer, Rs.${amount} is successfully credited to your account **1234 by VPA rahul@okaxis RAHUL on 01-01-27. Your UPI transaction reference number is 7015${String(10000000 + ++id)}.</p>`;
  return [top, auth && `Authentication-Results: ${auth}`, dkim && `DKIM-Signature: ${dkim}`, `From: ${from}`, `To: ${to}`, "Subject: You have done a UPI txn", `Date: ${date.toUTCString()}`, `Message-ID: <m${++id}@hdfcbank.net>`, "MIME-Version: 1.0", "Content-Type: text/html; charset=utf-8", "", body].filter((x, i) => x || i > 2).join("\r\n");
}
const setup = async () => { const s = await makeShop(), o = await createOrder({ user: s.user, conn: s.conn, paise: 49900 }); return { ...s, o, amount: (o.amount / 100).toFixed(2), creds: credsOf(s.conn), status: () => get("SELECT status FROM orders WHERE id=?", o.id).status }; };

test("a real bank email confirms the order and marks the app as working", async () => {
  const s = await setup(); run("UPDATE connections SET status='waiting' WHERE id=?", s.conn.id);
  const raw = mail({ amount: s.amount });
  assert.equal((await takeMail(s.conn, s.creds, raw)).state, "matched"); assert.equal(s.status(), "PAID");
  assert.equal(get("SELECT status FROM connections WHERE id=?", s.conn.id).status, "live");
  assert.equal((await takeMail(s.conn, s.creds, raw)).state, "duplicate");
});
const fakes = {
  "no check by Google": { auth: "" },
  "a check line written by the sender": { auth: "evil.example; dkim=pass header.i=@hdfcbank.net" },
  "the real Google line on top says fail, a forged one is below": { auth: "mx.google.com; dkim=fail header.i=@hdfcbank.net; spf=fail smtp.mailfrom=x@evil.example", top: "", extra: true },
  "signed by another company": { auth: "mx.google.com; dkim=pass header.i=@evil.example; spf=pass smtp.mailfrom=a@evil.example" },
  "a look-alike domain": { from: "HDFC Bank <alerts@myhdfcbank.net>", auth: "mx.google.com; dkim=pass header.i=@myhdfcbank.net; spf=pass smtp.mailfrom=a@myhdfcbank.net" },
  "the bank's name inside another domain": { from: "alerts@hdfcbank.net.evil.example", auth: "mx.google.com; dkim=pass header.i=@hdfcbank.net.evil.example" },
  "a pass hidden in a comment": { auth: "mx.google.com; dkim=fail (x; dkim=pass header.i=@hdfcbank.net) header.i=@hdfcbank.net" },
  "a real email that was written to somebody else": { to: "thief@gmail.com" },
  "a resent email whose To line was not signed": { dkim: "v=1; d=hdfcbank.net; s=s1; h=from:subject:date; b=abc", auth: "mx.google.com; dkim=pass header.i=@hdfcbank.net; spf=fail smtp.mailfrom=x@evil.example" },
  "two people in the To line": { to: "shop@gmail.com, thief@gmail.com" },
};
for (const [name, x] of Object.entries(fakes)) test("refuses a fake: " + name, async () => {
  const s = await setup(); let raw = mail({ amount: s.amount, ...x });
  if (x.extra) raw = raw.replace("DKIM-Signature:", "Authentication-Results: mx.google.com; dkim=pass header.i=@hdfcbank.net\r\nDKIM-Signature:");
  const r = await takeMail(s.conn, s.creds, raw); assert.equal(r.state, "ignored", JSON.stringify(r)); assert.equal(s.status(), "PENDING");
});
test("a real debit email is ignored", async () => { const s = await setup(); assert.equal((await takeMail(s.conn, s.creds, mail({ body: `<p>Rs.${s.amount} has been debited from account 1234 to VPA a@b</p>` }))).state, "ignored"); });
test("an old email does not confirm a new order", async () => { const s = await setup(), old = new Date(Date.now() - 20 * 60_000); assert.equal((await takeMail(s.conn, s.creds, mail({ amount: s.amount, date: old }), old.getTime())).state, "unmatched"); assert.equal(s.status(), "PENDING"); });
test("Gmail dots and plus signs are the same mailbox", async () => { const s = await setup(); assert.equal((await takeMail(s.conn, s.creds, mail({ amount: s.amount, to: "s.h.op+bank@gmail.com" }))).state, "matched"); });
test("credentials are checked before use", () => {
  assert.throws(() => checkCreds({ gmail: "x", app_password: "abcdabcdabcdabcd" }, "hdfc"), /Gmail/);
  assert.throws(() => checkCreds({ gmail: "a@gmail.com", app_password: "my password" }, "hdfc"), /16 letters/);
  assert.throws(() => checkCreds({ gmail: "a@gmail.com", app_password: "abcd abcd abcd abcd", sender_domain: "gmail.com" }, "anyupi"), /free mail/);
  const c = { gmail: "A@Gmail.com", app_password: "abcd abcd abcd abcd", sender_domain: "alerts@mybank.com" }; checkCreds(c, "anyupi"); assert.deepEqual(c, { gmail: "a@gmail.com", app_password: "abcdabcdabcdabcd", sender_domain: "mybank.com" });
});
