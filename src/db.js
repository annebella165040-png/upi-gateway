// SQLite database. Money is always kept in paise (whole numbers), time in milliseconds.
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./config.js";

mkdirSync(DATA_DIR, { recursive: true });
export const db = new DatabaseSync(path.join(DATA_DIR, "gateway.db"));
db.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL;");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, phone TEXT NOT NULL DEFAULT '',
  pass_hash TEXT NOT NULL DEFAULT '', google_id TEXT UNIQUE, email_verified INTEGER NOT NULL DEFAULT 0,
  is_admin INTEGER NOT NULL DEFAULT 0, blocked INTEGER NOT NULL DEFAULT 0,
  plan TEXT NOT NULL DEFAULT 'free', plan_until INTEGER, plan_reminded INTEGER NOT NULL DEFAULT 0,
  ref_code TEXT NOT NULL UNIQUE, referred_by INTEGER REFERENCES users(id),
  test_key_hash TEXT UNIQUE, test_key_enc TEXT NOT NULL DEFAULT '',
  ip_list TEXT NOT NULL DEFAULT '[]', prefs TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL, last_login INTEGER
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ua TEXT NOT NULL DEFAULT '', ip TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, last_seen INTEGER NOT NULL, expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS otps (
  id TEXT PRIMARY KEY, email TEXT NOT NULL, purpose TEXT NOT NULL, code_hash TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}',
  attempts INTEGER NOT NULL DEFAULT 0, expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS connections (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  app TEXT NOT NULL, method TEXT NOT NULL, upi_id TEXT NOT NULL DEFAULT '', payee_name TEXT NOT NULL DEFAULT '', mobile TEXT NOT NULL DEFAULT '',
  creds_enc TEXT NOT NULL DEFAULT '', key_hash TEXT NOT NULL UNIQUE, key_enc TEXT NOT NULL, phone_hash TEXT UNIQUE, phone_enc TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'waiting', status_note TEXT NOT NULL DEFAULT '', last_check INTEGER, last_alert INTEGER,
  created_at INTEGER NOT NULL, UNIQUE(user_id, app)
);
CREATE TABLE IF NOT EXISTS links (
  id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  connection_id INTEGER REFERENCES connections(id) ON DELETE SET NULL, title TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
  amount INTEGER, min_amount INTEGER NOT NULL DEFAULT 100, ask_name INTEGER NOT NULL DEFAULT 0, ask_phone INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY, order_id TEXT NOT NULL UNIQUE, token TEXT NOT NULL UNIQUE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  connection_id INTEGER REFERENCES connections(id) ON DELETE SET NULL, app TEXT NOT NULL, mode TEXT NOT NULL DEFAULT 'live',
  asked INTEGER NOT NULL, amount INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'PENDING',
  upi_id TEXT NOT NULL DEFAULT '', upi_uri TEXT NOT NULL DEFAULT '', provider_ref TEXT NOT NULL DEFAULT '', provider_image TEXT NOT NULL DEFAULT '',
  customer_name TEXT NOT NULL DEFAULT '', customer_phone TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
  link_id INTEGER REFERENCES links(id) ON DELETE SET NULL, purpose TEXT NOT NULL DEFAULT '', test_result TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, paid_at INTEGER, closed_at INTEGER,
  utr TEXT NOT NULL DEFAULT '', payer TEXT NOT NULL DEFAULT '', proof TEXT NOT NULL DEFAULT '', late INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS orders_user ON orders(user_id, mode, created_at);
CREATE INDEX IF NOT EXISTS orders_open ON orders(status, expires_at);
-- One exact amount belongs to one order at a time on each connected app.
CREATE TABLE IF NOT EXISTS amount_locks (
  connection_id INTEGER NOT NULL REFERENCES connections(id) ON DELETE CASCADE, amount INTEGER NOT NULL,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE, until INTEGER NOT NULL, PRIMARY KEY (connection_id, amount)
);
-- Every payment that was really seen. One payment can confirm one order only.
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, connection_id INTEGER REFERENCES connections(id) ON DELETE SET NULL,
  app TEXT NOT NULL, order_id INTEGER UNIQUE REFERENCES orders(id) ON DELETE SET NULL, amount INTEGER NOT NULL, utr TEXT NOT NULL DEFAULT '', payer TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL, msg_key TEXT NOT NULL, state TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', paid_at INTEGER NOT NULL, created_at INTEGER NOT NULL,
  UNIQUE(user_id, msg_key)
);
CREATE UNIQUE INDEX IF NOT EXISTS payments_utr ON payments(user_id, utr) WHERE utr <> '';
CREATE TABLE IF NOT EXISTS webhooks (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, url TEXT NOT NULL DEFAULT '', secret_enc TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS deliveries (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
  event TEXT NOT NULL, body TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'waiting', attempts INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL,
  code INTEGER, error TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, done_at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS deliveries_once ON deliveries(order_id, event) WHERE order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS deliveries_due ON deliveries(state, next_at);
CREATE TABLE IF NOT EXISTS branding (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, data TEXT NOT NULL DEFAULT '{}', logo BLOB, qr_logo BLOB
);
CREATE TABLE IF NOT EXISTS usage (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, month TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user_id, month));
CREATE TABLE IF NOT EXISTS ledger (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, bucket TEXT NOT NULL, amount INTEGER NOT NULL,
  kind TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', ref TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS withdrawals (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, amount INTEGER NOT NULL, upi_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', utr TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, done_at INTEGER
);
CREATE TABLE IF NOT EXISTS requests (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, type TEXT NOT NULL, kind TEXT NOT NULL DEFAULT '',
  app TEXT NOT NULL DEFAULT '', link TEXT NOT NULL DEFAULT '', contact TEXT NOT NULL DEFAULT '', body TEXT NOT NULL, image BLOB,
  status TEXT NOT NULL DEFAULT 'new', reply TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS changelog (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, day TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, user_id INTEGER, action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', ip TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS audit_time ON audit(created_at);
CREATE INDEX IF NOT EXISTS audit_user ON audit(user_id, id);
CREATE INDEX IF NOT EXISTS orders_paid ON orders(mode, status, paid_at);
-- Discount codes for plans. The value is percent, or paise when the code takes a fixed amount off.
CREATE TABLE IF NOT EXISTS coupons (
  id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, value INTEGER NOT NULL, plan TEXT NOT NULL DEFAULT '', cycle TEXT NOT NULL DEFAULT '',
  max_uses INTEGER NOT NULL DEFAULT 0, until INTEGER, active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS coupon_uses (
  id INTEGER PRIMARY KEY, coupon_id INTEGER NOT NULL REFERENCES coupons(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  saved INTEGER NOT NULL, paid INTEGER NOT NULL, ref TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL
);
-- Messages from the owner that people see on the website.
CREATE TABLE IF NOT EXISTS notices (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', button TEXT NOT NULL DEFAULT '', link TEXT NOT NULL DEFAULT '',
  audience TEXT NOT NULL DEFAULT 'all', popup INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, until INTEGER, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS person_notes (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, note TEXT NOT NULL, updated_at INTEGER NOT NULL);
`);

const cache = new Map();
const prep = (sql) => { let s = cache.get(sql); if (!s) cache.set(sql, s = db.prepare(sql)); return s; };
export const get = (sql, ...args) => prep(sql).get(...args);
export const all = (sql, ...args) => prep(sql).all(...args);
export const run = (sql, ...args) => prep(sql).run(...args);

let depth = 0;
export function tx(fn) {
  if (depth) return fn();
  db.exec("BEGIN IMMEDIATE"); depth++;
  try { const out = fn(); db.exec("COMMIT"); return out; }
  catch (e) { db.exec("ROLLBACK"); throw e; }
  finally { depth--; }
}

export const now = () => Date.now();
// The activity log. The Telegram alerts listen to it too.
const listeners = [];
export const onAudit = (fn) => listeners.push(fn);
export function audit(userId, action, detail = "", ip = "") {
  run("INSERT INTO audit(user_id,action,detail,ip,created_at) VALUES(?,?,?,?,?)", userId ?? null, action, String(detail).slice(0, 300), ip, now());
  for (const fn of listeners) try { fn(userId ?? null, action, String(detail)); } catch (e) { console.error("alert", e.message); }
}

export function readSetting(key, fallback = null) {
  const row = get("SELECT value FROM settings WHERE key=?", key);
  if (!row) return fallback;
  try { return JSON.parse(row.value); } catch { return fallback; }
}
export const writeSetting = (key, value) => run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", key, JSON.stringify(value));

// First entries of the Changelog page. The owner can edit or delete them in Admin, Updates.
if (!readSetting("seeded")) {
  const day = new Date(Date.now() + 19800_000).toISOString().slice(0, 10);
  for (const [kind, title, body] of [
    ["new", "Payment links", "Make one link for a product or an open bill and share it anywhere. No code needed."],
    ["new", "Sandbox with a test key", "Try create-qr, verify and the payment page without real money. You choose if the test is paid or expired."],
    ["new", "Signed webhooks", "Your server gets a signed message when an order is paid or expired, with automatic retries."],
    ["new", "12 apps and banks", "Connect FamPay, Paytm, BharatPe, Kotak, Slice, HDFC, PhonePe, Google Pay, SBI, ICICI, Axis or Razorpay. Any other UPI ID works too."],
  ]) run("INSERT INTO changelog(kind,title,body,day) VALUES(?,?,?,?)", kind, title, body, day);
  writeSetting("seeded", true);
}
