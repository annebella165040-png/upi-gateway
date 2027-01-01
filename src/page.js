// Puts the brand name, colours and page data into the HTML files in /views.
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { BASE_URL, ROOT } from "./config.js";
import { site } from "./site.js";
import { googleClientId } from "./google.js";

const files = new Map();
function file(rel) {
  const p = path.join(ROOT, "views", rel), m = statSync(p).mtimeMs, hit = files.get(rel);
  if (hit?.m === m) return hit.text;
  const text = readFileSync(p, "utf8"); files.set(rel, { m, text }); return text;
}
export const escapeHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// A new version number whenever a CSS or JS file changes, so phones never keep an old design.
const versions = new Map();
function version(rel) {
  try {
    const p = path.join(ROOT, "public", rel), m = statSync(p).mtimeMs, hit = versions.get(rel);
    if (hit?.m === m) return hit.v;
    const v = createHash("sha1").update(readFileSync(p)).digest("hex").slice(0, 8); versions.set(rel, { m, v }); return v;
  } catch { return "0"; }
}
function fill(text, vars) {
  return text
    .replace(/\{\{>\s*([\w./-]+)\s*\}\}/g, (_, f) => fill(file(f), vars))
    .replace(/\{\{=(\w+)\}\}/g, (_, k) => vars[k] ?? "")
    .replace(/\{\{(\w+)\}\}/g, (_, k) => escapeHtml(vars[k] ?? ""))
    .replace(/((?:src|href)=")(\/(?:css|js)\/[\w./-]+)(")/g, (_, a, f, c) => `${a}${f}?v=${version(f.slice(1))}${c}`);
}
export function render(name, vars = {}) {
  const s = site();
  return fill(file(name + ".html"), { NAME: s.name, FULLNAME: s.fullName, TAGLINE: s.tagline, ACCENT: /^#[0-9a-f]{6}$/i.test(s.accent) ? s.accent : "#1b49c9", BASE: BASE_URL, YEAR: new Date().getFullYear(), ROBOTS: "index,follow", ...vars });
}
// Privacy policy and terms. The contact line follows the support email saved in the admin page.
export function legal(req, res, name, title) {
  const s = site(), mail = escapeHtml(s.email), chat = [["Telegram", s.telegram], ["WhatsApp", s.whatsapp]].filter((c) => c[1]).map(([n, u]) => `<a href="${escapeHtml(u)}" target="_blank" rel="noopener">${n}</a>`).join(" or "), how = mail ? `write to <a href="mailto:${mail}">${mail}</a>` : chat ? `write to us on ${chat}` : 'write to us on the <a href="/?v=feedback">Feedback page</a>';
  page(req, res, "legal", { TITLE: `${title} · ${s.fullName}`, LEGAL: fill(file(`partials/${name}.html`), { FULLNAME: s.fullName, HELP: how, HELPCAP: how.replace("write", "Write") }) });
}
export function page(_req, res, name, vars = {}, status = 200) {
  const frame = res.locals.frame === "self" ? "frame-ancestors 'self'" : res.locals.frame ? "frame-ancestors *" : "frame-ancestors 'none'";
  if (!res.locals.frame) res.set("X-Frame-Options", "DENY");
  // Google's own button, only on the login page.
  const g = res.locals.google && googleClientId() ? " https://accounts.google.com/gsi/" : "";
  res.status(status).set({
    "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache",
    "Content-Security-Policy": `default-src 'self'; script-src 'self'${g && g + "client"}; style-src 'self' 'unsafe-inline'${g && g + "style"}; img-src 'self' data: blob: https://rzp.io https://*.razorpay.com https://i.ytimg.com; font-src 'self'; connect-src 'self'${g}; frame-src 'self' https://www.youtube-nocookie.com${g}; object-src 'none'; base-uri 'none'; form-action 'self'; ${frame}`,
  }).send(render(name, vars));
}
