// Colombus UPI Gateway: one Node server, one SQLite file.
import express from "express";
import path from "node:path";
import { BASE_URL, PORT, ROOT, SECURE_COOKIES, TRUST_PROXY } from "./src/config.js";
import { get, run, now } from "./src/db.js";
import { loadUser } from "./src/auth.js";
import { api, phoneHook } from "./src/routes/api.js";
import { app as appRoutes } from "./src/routes/app.js";
import "./src/routes/admin.js";
import "./src/routes/admin-more.js";
import { pay } from "./src/routes/pay.js";
import { legal, page } from "./src/page.js";
import { installable } from "./src/installable.js";
import { docsHtml, docsMarkdown, llms } from "./src/docs.js";
import { purgeTests, sweep } from "./src/orders.js";
import { mailHeal, mailTick, pokeMail } from "./src/verify/email.js";
import { apiTick, pokeApi } from "./src/verify/api.js";
import { startWebhooks } from "./src/webhooks.js";
import { sendReminders } from "./src/reminders.js";
import { startAlerts } from "./src/alerts.js";
import { beat, watchErrors } from "./src/health.js";
import { HttpError } from "./src/util.js";
import { site } from "./src/site.js";
import { sdk } from "./src/sdk.js";

export const server = express();
server.disable("x-powered-by");
server.set("trust proxy", TRUST_PROXY ? 1 : false);
server.use((_req, res, next) => {
  res.set({ "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin", "Permissions-Policy": "camera=(), microphone=(), geolocation=()" });
  if (SECURE_COOKIES) res.set("Strict-Transport-Security", "max-age=31536000");
  next();
});
server.use("/fonts", express.static(path.join(ROOT, "public/fonts"), { maxAge: "365d", immutable: true }));
server.use(express.static(path.join(ROOT, "public"), { index: false, setHeaders: (res, p) => { res.set("Cache-Control", /\.(?:js|css)$/.test(p) ? "no-cache" : "public, max-age=86400"); if (/checkout\.js$/.test(p)) res.set("Cross-Origin-Resource-Policy", "cross-origin"); } }));

server.get("/health", (_req, res) => { get("SELECT 1 x"); res.json({ ok: true, time: now() }); });
server.use("/api/v1", api);
server.use(phoneHook);
server.use(pay);

server.use(loadUser);
server.use("/app", appRoutes);
server.get("/sdk/:file", sdk);
server.get("/docs.md", (_req, res) => res.type("text/markdown; charset=utf-8").set("Content-Disposition", 'attachment; filename="upi-gateway-docs.md"').send(docsMarkdown()));
server.get("/llms.txt", (_req, res) => res.type("text/plain; charset=utf-8").send(llms()));
server.get("/robots.txt", (_req, res) => res.type("text/plain").send(`User-agent: *\nDisallow: /app/\nDisallow: /pay/\nDisallow: /hook/\nDisallow: /l/\nDisallow: /qr/\nSitemap: ${BASE_URL}/sitemap.xml\n`));
server.get("/sitemap.xml", (_req, res) => res.type("application/xml").send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${["", "?v=apps", "?v=docs", "?v=pricing", "?v=setup", "?v=changelog", "privacy", "terms"].map((p) => `<url><loc>${BASE_URL}/${p}</loc></url>`).join("")}</urlset>`));

const TITLES = { home: "", dashboard: "Dashboard", transactions: "Transactions", wallet: "Wallet", paypage: "Payment Page", qrbrand: "QR Branding", apps: "Connect Apps", webhook: "Webhook", sandbox: "Sandbox", docs: "API Docs", setup: "Setup Service", plan: "My Plan", pricing: "Pricing", referral: "Referral Program", account: "Account", feedback: "Feedback", changelog: "Changelog", login: "Log in", signup: "Sign up", admin: "Admin" };
server.get("/", (req, res) => {
  const v = Object.hasOwn(TITLES, req.query.v) ? req.query.v : "home", s = site();
  if (v === "login" || v === "signup") res.locals.google = true;
  if (v === "login" || v === "signup") return req.user ? res.redirect("/?v=dashboard") : page(req, res, "login", { TITLE: `${TITLES[v]} · ${s.fullName}`, VIEW: v, ROBOTS: "noindex" });
  const d = docsHtml(String(req.query.s || "quick-start"));
  page(req, res, "index", { DOCNAV: d.nav, DOCPICK: d.pick, DOCBODY: d.body, TITLE: v === "home" ? `${s.fullName}: accept UPI, verified in seconds` : `${TITLES[v]} · ${s.fullName}`, VIEW: v, IN: req.user ? "in" : "out", ADMIN: req.user?.is_admin ? "yes" : "", ROBOTS: ["home", "apps", "docs", "pricing", "setup", "changelog", "feedback"].includes(v) ? "index,follow" : "noindex" });
});
installable(server);
server.get("/privacy", (req, res) => legal(req, res, "privacy", "Privacy Policy"));
server.get("/terms", (req, res) => legal(req, res, "terms", "Terms of Service"));
server.get("/admin", (_req, res) => res.redirect("/?v=admin"));

server.use((_req, _res, next) => next(new HttpError(404, "This page does not exist.")));
server.use((err, req, res, _next) => {
  const status = err.status || err.statusCode || 500, known = err instanceof HttpError;
  if (status >= 500 && !known) console.error(req.method, req.path, err);
  const message = known ? err.message : status === 413 ? "This file is too big." : status < 500 ? "The request could not be read." : "Something went wrong on our side. Please try again.";
  if (req.path.startsWith("/app/") || req.method !== "GET" || /\/data$/.test(req.path)) return res.status(status).json({ error: message, code: known ? err.code : "" });
  page(req, res, "error", { TITLE: "Not found", CODE: status, MESSAGE: message, ROBOTS: "noindex" }, status);
});

const loop = (name, ms, fn) => { let busy = false; setInterval(async () => { if (busy) return; busy = true; try { await fn(); beat(name, ms); } catch (e) { beat(name, ms, e); console.error(name, e); } finally { busy = false; } }, ms); };
export function start(port = PORT) {
  watchErrors(); startAlerts();
  loop("sweep", 2000, () => sweep((conn, order) => Promise.all([pokeMail(conn), pokeApi(conn, order)])));
  loop("mail", 2000, async () => mailTick());
  loop("mail-heal", 60_000, async () => mailHeal());
  loop("api", 2500, async () => apiTick());
  loop("clean", 3600_000, async () => { purgeTests(); run("DELETE FROM sessions WHERE expires_at<?", now()); run("DELETE FROM otps WHERE expires_at<?", now()); run("DELETE FROM deliveries WHERE state IN ('ok','failed','cancelled') AND created_at<?", now() - 60 * 86400_000); run("DELETE FROM audit WHERE created_at<?", now() - 365 * 86400_000); });
  loop("reminders", 900_000, sendReminders);
  startWebhooks();
  return server.listen(port, () => console.log(`Gateway is running: ${BASE_URL}`));
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.join(ROOT, "server.js")) start();
