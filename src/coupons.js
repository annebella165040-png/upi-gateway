// Discount codes for plans. A code works once per person, and only a finished purchase counts as used.
import { get, run, now } from "./db.js";
import { plans } from "./site.js";
import { bad, rupees } from "./util.js";

export const CODE = /^[A-Z0-9]{3,20}$/;
export const cleanCode = (v) => String(v ?? "").trim().toUpperCase().slice(0, 30);
export const offText = (c) => (c.kind === "percent" ? `${c.value}% off` : `₹${rupees(c.value).replace(/\.00$/, "")} off`);

/** The price of a plan with this code. Throws a message for the buyer when the code does not fit. */
export function withCoupon(raw, userId, planId, cycle, price) {
  const code = cleanCode(raw), t = now(), c = CODE.test(code) && get("SELECT * FROM coupons WHERE code=? AND active=1 AND (until IS NULL OR until>?)", code, t);
  if (!c) throw bad("This coupon does not exist, or it has ended.");
  if (c.plan && c.plan !== planId) throw bad(`This coupon is only for the ${plans()[c.plan]?.name || c.plan} plan.`);
  if (c.cycle && c.cycle !== cycle) throw bad(`This coupon is only for ${c.cycle === "year" ? "yearly" : "monthly"} plans.`);
  if (get("SELECT 1 x FROM coupon_uses WHERE coupon_id=? AND user_id=?", c.id, userId)) throw bad("You have used this coupon already.");
  if (c.max_uses) {
    const used = get("SELECT COUNT(*) n FROM coupon_uses WHERE coupon_id=?", c.id).n, open = get("SELECT COUNT(*) n FROM orders WHERE status='PENDING' AND purpose LIKE ?", `plan:%:${code}`).n;
    if (used + open >= c.max_uses) throw bad("This coupon has been used up.");
  }
  // At least ₹1 stays, so the payment can still be matched to its order.
  const off = Math.min(price - 100, c.kind === "percent" ? Math.floor((price * c.value) / 100) : c.value);
  return { code, off, price: price - off, was: price, text: offText(c) };
}
export function recordUse(code, userId, planId, cycle, paid, ref) {
  const c = get("SELECT id FROM coupons WHERE code=?", cleanCode(code)); if (!c) return;
  const full = plans()[planId]?.[cycle] || paid;
  run("INSERT INTO coupon_uses(coupon_id,user_id,saved,paid,ref,created_at) VALUES(?,?,?,?,?,?) ON CONFLICT(ref) DO NOTHING", c.id, userId, Math.max(0, full - paid), paid, ref, now());
}
