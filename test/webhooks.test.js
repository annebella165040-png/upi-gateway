import { makeShop, clean, until } from "./helper.js";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createHmac } from "node:crypto";
const { db, get, all, run } = await import("../src/db.js");
const { createOrder, takePayment, setTest } = await import("../src/orders.js");
const W = await import("../src/webhooks.js");
const { isPrivateIp, ipAllowed, toPaise } = await import("../src/util.js");
after(() => clean(db));

const got = []; let answer = 200;
const sink = http.createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => { got.push({ h: q.headers, b }); r.statusCode = answer; r.end("ok"); }); });
await new Promise((r) => sink.listen(0, "127.0.0.1", r)); after(() => sink.close());
const url = `http://127.0.0.1:${sink.address().port}/hook`;
const hook = (u) => { const w = W.webhookOf(u.id); run("UPDATE webhooks SET url=?, enabled=1 WHERE user_id=?", url, u.id); return w.secret; };
const paidOrder = async (s) => { const o = await createOrder({ user: s.user, conn: s.conn, paise: 5000 }); takePayment({ conn: s.conn, amount: o.amount, utr: "", at: Date.now(), source: "email", msgKey: "k" + o.id }); return o; };
const one = (o, e = "payment.success") => get("SELECT * FROM deliveries WHERE order_id=? AND event=?", o.id, e);

test("a paid order sends one signed webhook", async () => {
  const s = await makeShop(), secret = hook(s.user), o = await paidOrder(s), d = one(o); got.length = 0; answer = 200;
  await Promise.all([W.deliver(d.id), W.deliver(d.id)]); await W.deliver(d.id);
  assert.equal(got.length, 1, "sent once"); const { h, b } = got[0], data = JSON.parse(b);
  assert.equal(h["x-colombus-signature"], "sha256=" + createHmac("sha256", secret).update(`${h["x-colombus-timestamp"]}.${b}`).digest("hex"));
  assert.equal(h["x-colombus-event"], "payment.success"); assert.equal(data.data.order_id, o.order_id); assert.equal(data.data.status, "PAID"); assert.equal(one(o).state, "ok");
});
test("duplicate alerts do not make a second webhook", async () => {
  const s = await makeShop(); hook(s.user); const o = await paidOrder(s);
  takePayment({ conn: s.conn, amount: o.amount, utr: "", at: Date.now(), source: "email", msgKey: "k" + o.id }); takePayment({ conn: s.conn, amount: o.amount, utr: "700000000077", at: Date.now(), source: "phone", msgKey: "zz" });
  assert.equal(all("SELECT * FROM deliveries WHERE order_id=?", o.id).length, 1);
});
test("a failed webhook is tried again, then works", async () => {
  const s = await makeShop(); hook(s.user); const o = await paidOrder(s), d = one(o); answer = 500; await W.deliver(d.id);
  let r = one(o); assert.equal(r.state, "waiting"); assert.equal(r.attempts, 1); assert.match(r.error, /500/); assert.ok(r.next_at > Date.now() + 8000);
  answer = 204; await W.deliver(d.id); r = one(o); assert.equal(r.state, "ok"); assert.equal(r.attempts, 2);
  const id = JSON.parse(got.at(-1).b).id, before = JSON.parse(got.at(-2).b).id; assert.equal(id, before, "a retry has the same id");
});
test("it gives up after the last try and can be sent again by hand", async () => {
  const s = await makeShop(); hook(s.user); const o = await paidOrder(s), d = one(o); answer = 302;
  for (let i = 0; i <= W.RETRY["payment.success"].length; i++) await W.deliver(d.id);
  assert.equal(one(o).state, "failed"); answer = 200; W.resend(s.user.id, d.id); await until(() => { W.tick(); return one(o).state === "ok"; });
  assert.throws(() => W.resend(s.user.id + 1, d.id), /not found/);
});
test("a late payment cancels the expired message that is still waiting", async () => {
  const s = await makeShop(); hook(s.user); const o = await createOrder({ user: s.user, conn: s.conn, paise: 6000 });
  const { sweep } = await import("../src/orders.js"); run("UPDATE orders SET created_at=created_at-400000, expires_at=expires_at-400000 WHERE id=?", o.id); await sweep();
  assert.equal(one(o, "payment.expired").state, "waiting"); takePayment({ conn: s.conn, amount: o.amount, utr: "", at: Date.now(), source: "email", msgKey: "late" });
  assert.equal(one(o, "payment.expired").state, "cancelled"); assert.equal(JSON.parse(one(o).body).data.late, true);
});
test("the Free plan has no webhooks; test orders are marked as test", async () => {
  const f = await makeShop({ plan: "free" }); hook(f.user); assert.equal(one(await paidOrder(f)), undefined);
  const s = await makeShop(); hook(s.user); const t = await createOrder({ user: s.user, conn: null, paise: 500, mode: "test" }); setTest(t, "paid"); assert.equal(JSON.parse(one(t).body).data.mode, "test");
});
test("private addresses are recognised", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.1.1", "172.20.0.1", "169.254.169.254", "0.0.0.0", "100.64.1.1", "::1", "fe80::1", "fd00::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "64:ff9b::7f00:1", "nonsense"]) assert.equal(isPrivateIp(ip), true, ip);
  for (const ip of ["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"]) assert.equal(isPrivateIp(ip), false, ip);
});
test("IP list and amounts", () => {
  assert.equal(ipAllowed("1.2.3.4", []), true); assert.equal(ipAllowed("1.2.3.4", ["1.2.3.4"]), true); assert.equal(ipAllowed("::ffff:1.2.3.9", ["1.2.3.0/24"]), true); assert.equal(ipAllowed("1.2.4.4", ["1.2.3.0/24"]), false); assert.equal(ipAllowed("2001:db8::5", ["2001:db8::/32"]), true);
  for (const [a, b] of [["499", 49900], ["499.5", 49950], ["1,499.05", 149905], ["0.07", 7]]) assert.equal(toPaise(a), b);
  for (const a of ["", "-1", "1e5", "4.999", "abc", "NaN", "٣", null]) assert.equal(toPaise(a), null, String(a));
});
