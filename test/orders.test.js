import "./helper.js";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { makeShop, clean } from "./helper.js";
const { db, get, all, run } = await import("../src/db.js");
const O = await import("../src/orders.js");
const { balance, planOf } = await import("../src/site.js");
after(() => clean(db));
const pay = (conn, amount, x = {}) => O.takePayment({ conn, amount, utr: "", at: Date.now(), source: "email", msgKey: "m" + Math.random(), ...x });
const fresh = (o) => get("SELECT * FROM orders WHERE id=?", o.id);

test("99 open orders for the same price all get a different exact amount, the 100th is refused", async () => {
  const { user, conn } = await makeShop(), seen = new Set();
  for (let i = 0; i < 99; i++) { const o = await O.createOrder({ user, conn, paise: 50000 }); assert.ok(o.amount > 50000 && o.amount <= 50099); seen.add(o.amount); }
  assert.equal(seen.size, 99);
  await assert.rejects(O.createOrder({ user, conn, paise: 50000 }), /Too many open orders/);
  const near = await O.createOrder({ user, conn, paise: 50050 }); assert.ok(!seen.has(near.amount), "a nearby price must not reuse an amount");
});
test("a payment confirms only its own order, and only with the exact amount", async () => {
  const { user, conn } = await makeShop(), a = await O.createOrder({ user, conn, paise: 10000 }), b = await O.createOrder({ user, conn, paise: 10000 });
  assert.equal(pay(conn, 10000).state, "unmatched");
  assert.equal(pay(conn, a.amount, { utr: "700000000001" }).state, "matched");
  assert.equal(fresh(a).status, "PAID"); assert.equal(fresh(a).utr, "700000000001"); assert.equal(fresh(b).status, "PENDING");
});
test("one UTR works once, also from another email, phone or by hand", async () => {
  const { user, conn } = await makeShop(), a = await O.createOrder({ user, conn, paise: 20000 }), b = await O.createOrder({ user, conn, paise: 20000 });
  assert.equal(pay(conn, a.amount, { utr: "700000000002", msgKey: "x1" }).state, "matched");
  assert.equal(pay(conn, a.amount, { utr: "700000000002", msgKey: "x2" }).state, "duplicate");
  assert.equal(pay(conn, b.amount, { utr: "700000000002", msgKey: "x3" }).state, "duplicate");
  assert.equal(fresh(b).status, "PENDING");
  assert.throws(() => O.approveByHand({ userId: user.id, orderId: b.order_id, utr: "700000000002", actorId: user.id }), /already confirmed/);
  assert.throws(() => O.approveByHand({ userId: user.id, orderId: b.order_id, utr: "123", actorId: user.id }), /12-digit/);
  assert.equal(O.approveByHand({ userId: user.id, orderId: b.order_id, utr: "700000000003", actorId: user.id }).status, "PAID");
  assert.equal(pay(conn, b.amount, { utr: "700000000003" }).state, "duplicate");
});
test("the same message twice, or email and phone for one payment, count once", async () => {
  const { user, conn } = await makeShop(), a = await O.createOrder({ user, conn, paise: 30000 });
  assert.equal(pay(conn, a.amount, { msgKey: "same" }).state, "matched");
  assert.equal(pay(conn, a.amount, { msgKey: "same" }).state, "duplicate");
  assert.equal(pay(conn, a.amount, { msgKey: "other", source: "phone", utr: "700000000004" }).state, "duplicate");
  assert.equal(fresh(a).utr, "700000000004", "the UTR from the second alert is added");
  assert.equal(all("SELECT * FROM payments WHERE order_id=?", a.id).length, 1);
});
test("another shop's payment never confirms my order", async () => {
  const one = await makeShop(), two = await makeShop(), a = await O.createOrder({ user: one.user, conn: one.conn, paise: 40000 });
  assert.equal(pay(two.conn, a.amount).state, "unmatched"); assert.equal(fresh(a).status, "PENDING");
  assert.throws(() => O.approveByHand({ userId: two.user.id, orderId: a.order_id, utr: "700000000009", actorId: two.user.id }), /not found/);
});
test("an order expires after 5 minutes and a last check", async () => {
  const { user, conn } = await makeShop(), a = await O.createOrder({ user, conn, paise: 11000 }); let checks = 0;
  run("UPDATE orders SET created_at=created_at-310000, expires_at=expires_at-310000 WHERE id=?", a.id);
  await O.sweep(async () => { checks++; }); assert.equal(fresh(a).status, "PENDING"); assert.equal(checks, 1);
  run("UPDATE orders SET expires_at=expires_at-60000 WHERE id=?", a.id);
  await O.sweep(); assert.equal(fresh(a).status, "EXPIRED");
});
test("money that arrives late confirms its own expired order, but not after 30 minutes", async () => {
  const { user, conn } = await makeShop(), a = await O.createOrder({ user, conn, paise: 12000 }), b = await O.createOrder({ user, conn, paise: 12000 });
  for (const o of [a, b]) run("UPDATE orders SET status='EXPIRED', created_at=created_at-600000, expires_at=expires_at-600000 WHERE id=?", o.id);
  const c = await O.createOrder({ user, conn, paise: 12000 }); assert.ok(![a.amount, b.amount].includes(c.amount), "a late amount is still reserved");
  assert.equal(pay(conn, a.amount).state, "matched"); assert.equal(fresh(a).late, 1);
  run("UPDATE orders SET created_at=created_at-3600000, expires_at=expires_at-3600000 WHERE id=?", b.id);
  assert.equal(pay(conn, b.amount).state, "unmatched"); assert.equal(fresh(b).status, "EXPIRED");
});
test("a payment made before the order does not count", async () => {
  const { user, conn } = await makeShop(), a = await O.createOrder({ user, conn, paise: 13000 });
  assert.equal(pay(conn, a.amount, { at: Date.now() - 120_000 }).state, "unmatched"); assert.equal(fresh(a).status, "PENDING");
});
test("a paid amount is not given to a new order straight away", async () => {
  const { user, conn } = await makeShop(), a = await O.createOrder({ user, conn, paise: 14000 }); pay(conn, a.amount);
  for (let i = 0; i < 98; i++) assert.notEqual((await O.createOrder({ user, conn, paise: 14000 })).amount, a.amount);
});
test("test orders never become live money", async () => {
  const { user, conn } = await makeShop(), t = await O.createOrder({ user, conn: null, paise: 1000, mode: "test", testResult: "paid" });
  assert.equal(pay(conn, 1000).state, "unmatched"); assert.equal(fresh(t).status, "PENDING");
  run("UPDATE orders SET created_at=created_at-6000 WHERE id=?", t.id); await O.sweep(); assert.equal(fresh(t).status, "PAID");
  const live = await O.createOrder({ user, conn, paise: 1000 }); assert.throws(() => O.setTest(live, "paid"), /Only test orders/);
});
test("amount limits and a switched-off app", async () => {
  const { user, conn } = await makeShop();
  for (const p of [0, 99, -100, 1.5, 1_00_000_01, NaN]) await assert.rejects(O.createOrder({ user, conn, paise: p }), /between/);
  await assert.rejects(O.createOrder({ user, conn: { ...conn, status: "off" }, paise: 1000 }), /switched off/);
});
test("a plan is added once, keeps the days that are left, and pays the referral once", async () => {
  const house = await makeShop(), friend = await makeShop({ plan: "free" }), buyer = await makeShop({ plan: "free" });
  run("UPDATE users SET plan_until=NULL, referred_by=? WHERE id=?", friend.user.id, buyer.user.id);
  const o = await O.createOrder({ user: house.user, conn: house.conn, paise: 4900, purpose: `plan:${buyer.user.id}:starter:month` });
  pay(house.conn, o.amount, { msgKey: "p1" }); pay(house.conn, o.amount, { msgKey: "p1" });
  const u = () => get("SELECT * FROM users WHERE id=?", buyer.user.id), first = u().plan_until;
  assert.equal(planOf(u()).id, "starter"); assert.ok(Math.abs(first - Date.now() - 30 * 86400_000) < 5000);
  assert.equal(balance(friend.user.id, "earning"), 980);
  const o2 = await O.createOrder({ user: house.user, conn: house.conn, paise: 4900, purpose: `plan:${buyer.user.id}:starter:month` });
  pay(house.conn, o2.amount, { msgKey: "p2", at: Date.now() }); assert.equal(u().plan_until, first + 30 * 86400_000);
});
