// Small helpers shared by the whole server.
import { BlockList, isIP } from "node:net";

export class HttpError extends Error {
  constructor(status, message, code = "") { super(message); this.status = status; this.code = code; }
}
export const bad = (message, code) => new HttpError(400, message, code);

export const rupees = (paise) => (Number(paise) / 100).toFixed(2);
// "499", "499.5", "1,499.00" -> paise. Anything else -> null.
export function toPaise(value) {
  const t = String(value ?? "").trim().replace(/,/g, "");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(t)) return null;
  const [r, p = ""] = t.split(".");
  return Number(r) * 100 + Number(p.padEnd(2, "0"));
}
export const clean = (value, max = 120) => String(value ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max);
export const cleanText = (value, max = 2000) => String(value ?? "").replace(/\r\n/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "").trim().slice(0, max);
export const isEmail = (v) => /^[^\s@<>"]{1,64}@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(v) && v.length <= 160;
export const isUpi = (v) => /^[a-z0-9][a-z0-9._-]{1,63}@[a-z][a-z0-9]{1,31}$/i.test(v);
export const isMobile = (v) => /^[6-9]\d{9}$/.test(v);

const IST = 5.5 * 3600_000;
export const istString = (ms) => new Date(ms + IST).toISOString().slice(0, 19).replace("T", " ");
export const istDay = (ms) => new Date(ms + IST).toISOString().slice(0, 10);
export const istMonth = (ms) => istDay(ms).slice(0, 7);
export const istDayStart = (ms) => Date.parse(istDay(ms) + "T00:00:00Z") - IST;

// Fixed-window rate limit kept in memory (one server process).
const buckets = new Map();
export function allow(key, limit, windowMs) {
  const t = Date.now(); let b = buckets.get(key);
  if (!b || b.until <= t) buckets.set(key, b = { n: 0, until: t + windowMs });
  return ++b.n <= limit;
}
setInterval(() => { const t = Date.now(); for (const [k, b] of buckets) if (b.until <= t) buckets.delete(k); }, 60_000).unref();

// "::ffff:1.2.3.4" and "::ffff:102:304" are both the plain address 1.2.3.4.
function normalIp(ip) {
  ip = String(ip || "").replace(/^::ffff:(?=\d+\.)/i, "");
  const m = ip.match(/^(?:::|0:0:0:0:0:)ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
  if (!m) return ip;
  const a = parseInt(m[1], 16), b = parseInt(m[2], 16);
  return `${a >> 8}.${a & 255}.${b >> 8}.${b & 255}`;
}
export function parseIpEntry(entry) {
  const [ip, bits] = String(entry).trim().split("/");
  const v = isIP(ip); if (!v) return null;
  if (bits === undefined) return { ip, v };
  const n = Number(bits);
  return /^\d{1,3}$/.test(bits) && n >= (v === 4 ? 8 : 16) && n <= (v === 4 ? 32 : 128) ? { ip, v, bits: n } : null;
}
export function ipAllowed(ip, list) {
  if (!list.length) return true;
  ip = normalIp(ip); const v = isIP(ip); if (!v) return false;
  const b = new BlockList();
  for (const e of list) { const p = parseIpEntry(e); if (!p) continue; p.bits === undefined ? b.addAddress(p.ip, `ipv${p.v}`) : b.addSubnet(p.ip, p.bits, `ipv${p.v}`); }
  return b.check(ip, `ipv${v}`);
}

// Addresses a webhook must never reach: this server, private networks, cloud metadata.
const PRIVATE = new BlockList();
for (const [n, b] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4]]) PRIVATE.addSubnet(n, b, "ipv4");
for (const [n, b] of [["::", 128], ["::1", 128], ["64:ff9b::", 96], ["100::", 64], ["2001::", 32], ["2001:db8::", 32], ["2002::", 16], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]]) PRIVATE.addSubnet(n, b, "ipv6");
export function isPrivateIp(ip) {
  ip = normalIp(ip); const v = isIP(ip);
  return !v || PRIVATE.check(ip, `ipv${v}`);
}
