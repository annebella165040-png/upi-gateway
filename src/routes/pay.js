// What a customer sees: the checkout page, its QR picture and payment links.
import { Router, json } from "express";
import { get } from "../db.js";
import { shownBrand, logoOf } from "../brand.js";
import { createOrder, secondsLeft, setTest } from "../orders.js";
import { appById } from "../connectors/index.js";
import { qrPng } from "../qr.js";
import { planOf, usedThisMonth, countUse } from "../site.js";
import { BASE_URL, ORDER_SECONDS } from "../config.js";
import { allow, bad, clean, HttpError, istString, rupees, toPaise } from "../util.js";
import { page } from "../page.js";
import { pokeMail } from "../verify/email.js";
import { pokeApi } from "../verify/api.js";

export const pay = Router();
const orderBy = (token) => { const o = get("SELECT * FROM orders WHERE token=?", String(token)); if (!o) throw new HttpError(404, "This payment was not found."); return o; };
const ownerOf = (row) => get("SELECT * FROM users WHERE id=?", row.user_id);
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function brandView(user) {
  const b = shownBrand(user);
  return { name: b.name, color: b.color, logo: b.logo === "own" ? `/brand/${user.ref_code}/logo.png` : b.logo === "none" ? "" : "/img/logo.svg", contacts: b.contacts, footer: b.footer, success: b.success };
}
function orderView(o, user) {
  return {
    order_id: o.order_id, status: o.status, mode: o.mode, amount: rupees(o.amount), asked: rupees(o.asked), customer: o.customer_name, app: appById[o.app]?.name || "", upi: o.upi_id,
    left: secondsLeft(o), total: ORDER_SECONDS, checking: o.status === "PENDING" && secondsLeft(o) === 0, uri: o.status === "PENDING" ? o.upi_uri : "", qr: `/qr/${o.token}.png`,
    utr: o.utr, paidAt: o.paid_at ? istString(o.paid_at) : "", manual: get("SELECT method FROM connections WHERE id=?", o.connection_id)?.method === "manual", brand: brandView(user),
  };
}
const openFrame = (_req, res, next) => { res.locals.frame = "*"; next(); };

pay.get("/pay/:token", openFrame, wrap((req, res) => { const o = orderBy(req.params.token), u = ownerOf(o); page(req, res, "pay", { TITLE: `Pay ${shownBrand(u).name}`, ROBOTS: "noindex", KIND: "order", REF: o.token, COLOR: shownBrand(u).color }); }));
pay.get("/pay/:token/data", wrap(async (req, res) => {
  if (!allow(`pd:${req.ip}`, 300, 60_000)) throw new HttpError(429, "Too many requests.");
  let o = orderBy(req.params.token);
  if (o.status === "PENDING" && o.mode === "live") { const c = get("SELECT * FROM connections WHERE id=?", o.connection_id); if (c) { pokeMail(c)?.catch(() => {}); pokeApi(c, o)?.catch(() => {}); } }
  res.set("Cache-Control", "no-store").json(orderView(o, ownerOf(o)));
}));
pay.post("/pay/:token/test", json({ limit: "2kb" }), wrap((req, res) => { const o = orderBy(req.params.token); res.json(orderView(setTest(o, req.body?.result === "paid" ? "paid" : "expired"), ownerOf(o))); }));
pay.get("/qr/:token.png", wrap(async (req, res) => {
  if (!allow(`qrpng:${req.ip}`, 120, 60_000)) throw new HttpError(429, "Too many requests.");
  const o = orderBy(req.params.token), u = ownerOf(o);
  if (!o.upi_uri && o.provider_image) return res.redirect(o.provider_image);
  res.set({ "Cache-Control": "private, max-age=300", "Content-Type": "image/png", "Cross-Origin-Resource-Policy": "cross-origin" });
  if (req.query.download) res.set("Content-Disposition", `attachment; filename="${o.order_id}.png"`);
  res.send(await qrPng(o.upi_uri, { logo: shownBrand(u).qr, userId: u.id, version: get("SELECT length(qr_logo) n FROM branding WHERE user_id=?", u.id)?.n || 0 }));
}));
pay.get("/brand/:code/logo.png", wrap((req, res) => {
  const u = get("SELECT * FROM users WHERE ref_code=?", req.params.code), img = u && logoOf(u.id, "logo");
  if (!img) throw new HttpError(404, "No logo.");
  res.set({ "Content-Type": "image/png", "Cache-Control": "public, max-age=300", "Cross-Origin-Resource-Policy": "cross-origin" }).send(Buffer.from(img));
}));

// Empty checkout for the live preview in the dashboard. It takes sample data from our own page only.
pay.get("/pay-preview", (req, res) => { res.locals.frame = "self"; page(req, res, "pay", { TITLE: "Preview", ROBOTS: "noindex", KIND: "preview", REF: "", COLOR: "" }); });

// Payment links
const linkBy = (slug) => { const l = get("SELECT * FROM links WHERE slug=?", String(slug)); if (!l) throw new HttpError(404, "This payment link was not found."); return l; };
pay.get("/l/:slug", openFrame, wrap((req, res) => { const l = linkBy(req.params.slug), b = shownBrand(ownerOf(l)); page(req, res, "pay", { TITLE: `${l.title} · ${b.name}`, ROBOTS: "noindex", KIND: "link", REF: l.slug, COLOR: b.color }); }));
pay.get("/l/:slug/data", wrap((req, res) => {
  const l = linkBy(req.params.slug), u = ownerOf(l);
  res.set("Cache-Control", "no-store").json({ title: l.title, note: l.note, amount: l.amount ? rupees(l.amount) : "", min: rupees(l.min_amount), askName: !!l.ask_name, askPhone: !!l.ask_phone, active: !!l.active && !u.blocked, brand: brandView(u) });
}));
pay.post("/l/:slug/start", json({ limit: "4kb" }), wrap(async (req, res) => {
  const l = linkBy(req.params.slug), u = ownerOf(l), b = req.body || {}, plan = planOf(u);
  if (!allow(`ls:${req.ip}`, 10, 60_000)) throw new HttpError(429, "Too many tries. Wait a minute.");
  if (!l.active || u.blocked) throw bad("This payment link is switched off.");
  if (!allow(`qr:${u.id}`, plan.perMinute, 60_000) || (plan.requests && usedThisMonth(u.id) >= plan.requests)) throw new HttpError(429, "This shop cannot take new payments right now. Please try later.");
  const paise = l.amount || toPaise(b.amount);
  if (!paise || paise < l.min_amount) throw bad(`Enter an amount of ₹${rupees(l.min_amount)} or more.`);
  const name = clean(b.name, 60), phone = clean(b.phone, 20).replace(/[\s-]/g, "");
  if (l.ask_name && name.length < 2) throw bad("Enter your name.");
  if (l.ask_phone && !/^\+?\d{10,14}$/.test(phone)) throw bad("Enter a valid phone number.");
  const conn = (l.connection_id && get("SELECT * FROM connections WHERE id=?", l.connection_id)) || get("SELECT * FROM connections WHERE user_id=? AND status IN ('live','waiting') ORDER BY status='live' DESC, created_at LIMIT 1", u.id);
  if (!conn) throw new HttpError(409, "This shop cannot take payments right now.");
  const o = await createOrder({ user: u, conn, paise, name, phone, note: l.title, linkId: l.id });
  countUse(u.id);
  res.json({ token: o.token, url: `${BASE_URL}/pay/${o.token}` });
}));
