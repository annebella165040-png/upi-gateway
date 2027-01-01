// How a merchant's payment page and QR look, limited by the plan.
import sharp from "sharp";
import { get, run } from "./db.js";
import { planOf, site } from "./site.js";
import { bad, clean, isEmail } from "./util.js";

export const THEMES = { blue: "#1b49c9", ink: "#141e31", green: "#15803d", teal: "#0f766e", purple: "#6d28d9", red: "#c81e2e" };
const BASE = { name: "", logo: "default", theme: "blue", phone: "", email: "", telegram: "", website: "", success: "", footer: "default", footerText: "", qr: "default" };

export function brandOf(user) {
  const row = get("SELECT * FROM branding WHERE user_id=?", user.id);
  return { ...BASE, ...(row ? JSON.parse(row.data) : {}), hasLogo: Boolean(row?.logo), hasQrLogo: Boolean(row?.qr_logo) };
}
// What customers see. Settings above the current plan are kept but not shown.
export function shownBrand(user) {
  const b = brandOf(user), p = planOf(user), s = site();
  return {
    name: (p.brand && b.name) || user.name, logo: p.brand && b.logo === "own" && b.hasLogo ? "own" : p.brand && b.logo === "none" ? "none" : "default",
    color: p.theme ? THEMES[b.theme] || THEMES.blue : s.accent, success: p.brand ? b.success : "",
    contacts: p.contacts ? { phone: b.phone, email: b.email, telegram: b.telegram, website: b.website } : {},
    footer: p.ownFooter && b.footer === "none" ? "" : p.ownFooter && b.footer === "own" && b.footerText ? b.footerText : `Secured by ${s.name}`,
    qr: p.qrLogo ? (b.qr === "own" && b.hasQrLogo ? "own" : b.qr === "none" ? "none" : "default") : "default",
  };
}
export function saveBrand(user, patch) {
  const b = brandOf(user), next = {};
  for (const k of Object.keys(BASE)) next[k] = patch[k] === undefined ? b[k] : clean(patch[k], k === "success" ? 160 : 60);
  if (!["default", "own", "none"].includes(next.logo)) next.logo = "default";
  if (!["default", "own", "none"].includes(next.qr)) next.qr = "default";
  if (!["default", "own", "none"].includes(next.footer)) next.footer = "default";
  if (!THEMES[next.theme]) next.theme = "blue";
  if (next.email && !isEmail(next.email)) throw bad("Enter a valid support email.");
  if (next.phone && !/^\+?[0-9 ]{10,16}$/.test(next.phone)) throw bad("Enter a valid support phone number.");
  next.telegram = next.telegram.replace(/^https?:\/\/t\.me\//i, "").replace(/^@/, "");
  if (next.telegram && !/^[A-Za-z0-9_]{4,32}$/.test(next.telegram)) throw bad("Enter your Telegram username, for example @yourshop.");
  if (next.website) { try { const u = new URL(/^https?:\/\//i.test(next.website) ? next.website : "https://" + next.website); if (!u.hostname.includes(".")) throw 0; next.website = u.href; } catch { throw bad("Enter a valid website address."); } }
  run("INSERT INTO branding(user_id,data) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data", user.id, JSON.stringify(next));
}
// Every uploaded picture is drawn again as a clean small PNG, so nothing hidden in the file is kept.
export async function cleanImage(dataUrl, max = 320) {
  const m = String(dataUrl || "").match(/^data:image\/(?:png|jpe?g|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) throw bad("Use a PNG, JPG or WEBP picture.");
  const buf = Buffer.from(m[1], "base64");
  if (buf.length > 2 * 1024 * 1024) throw bad("The picture must be 2 MB or smaller.");
  try { return await sharp(buf, { limitInputPixels: 40_000_000 }).rotate().resize(max, max, { fit: "inside", withoutEnlargement: true }).png().toBuffer(); }
  catch { throw bad("This picture could not be read. Try another one."); }
}
export async function saveLogo(user, which, dataUrl) {
  const col = which === "qr" ? "qr_logo" : "logo", png = dataUrl ? await cleanImage(dataUrl) : null;
  run("INSERT INTO branding(user_id) VALUES(?) ON CONFLICT(user_id) DO NOTHING", user.id);
  run(`UPDATE branding SET ${col}=? WHERE user_id=?`, png, user.id);
}
export const logoOf = (userId, which) => get(`SELECT ${which === "qr" ? "qr_logo" : "logo"} img FROM branding WHERE user_id=?`, userId)?.img || null;
