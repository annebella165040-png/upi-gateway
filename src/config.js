// All settings that come from the environment. Values live only in .env.
import { fileURLToPath } from "node:url";
import path from "node:path";
import { existsSync } from "node:fs";

const env = (name, fallback = "") => String(process.env[name] ?? "").trim() || fallback;

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const PORT = Number(env("PORT", "3600"));
export const BASE_URL = env("BASE_URL", `http://localhost:${PORT}`).replace(/\/+$/, "");
export const DATA_DIR = path.resolve(ROOT, env("DATA_DIR", "data"));
// Where the nightly copies are. On the server this folder is mounted at /backup.
export const BACKUP_DIR = env("BACKUP_DIR") || (process.platform === "linux" && existsSync("/backup") ? "/backup" : path.join(DATA_DIR, "backups"));
export const SECRET_KEY = env("SECRET_KEY");
export const TRUST_PROXY = env("TRUST_PROXY") === "1";
export const IS_LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(BASE_URL);
export const SECURE_COOKIES = BASE_URL.startsWith("https://");

export const SMTP = {
  host: env("SMTP_HOST"), port: Number(env("SMTP_PORT", "465")),
  user: env("SMTP_USER"), pass: env("SMTP_PASS"), from: env("MAIL_FROM") || env("SMTP_USER"),
};

// Provider addresses. They can be changed only for the automatic tests, and only on a local address.
const provider = (name, real) => (IS_LOCAL && env(name)) || real;
export const PAYTM_BASE = provider("TEST_PAYTM_BASE", "https://securegw.paytmpayments.in");
export const GOOGLE_CERTS = provider("TEST_GOOGLE_CERTS", "https://www.googleapis.com/oauth2/v3/certs");
export const RAZORPAY_BASE = provider("TEST_RAZORPAY_BASE", "https://api.razorpay.com");
export const TELEGRAM_BASE = provider("TEST_TELEGRAM_BASE", "https://api.telegram.org");
export const ALLOW_LOCAL_WEBHOOKS = IS_LOCAL && env("ALLOW_LOCAL_WEBHOOKS") === "1";

// Order timing
export const ORDER_SECONDS = 300;              // a QR is valid for 5 minutes
export const EXPIRY_GRACE_MS = 45_000;         // one last check before an order is marked EXPIRED
export const LATE_WINDOW_MS = 30 * 60_000;     // money that lands late still confirms its own order
export const PAID_HOLD_MS = 10 * 60_000;       // a paid amount is not reused straight away
export const TEST_KEEP_MS = 7 * 86400_000;

if (SECRET_KEY.length < 32) {
  console.error("SECRET_KEY is missing or too short. Run: npm run new-secret, then put it in .env");
  process.exit(1);
}
