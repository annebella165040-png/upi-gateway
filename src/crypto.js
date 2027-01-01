// Encryption for stored credentials, password hashing and random keys.
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { SECRET_KEY } from "./config.js";

const scryptAsync = promisify(scrypt);
const derive = (label) => Buffer.from(hkdfSync("sha256", SECRET_KEY, "colombus-gateway", label, 32));
const ENC_KEY = derive("credentials-v1");
const LOOKUP_KEY = derive("lookup-v1");

// AES-256-GCM. `context` ties a value to its row, so a stored value cannot be moved to another account.
export function encrypt(plain, context) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", ENC_KEY, iv);
  c.setAAD(Buffer.from(String(context)));
  const data = Buffer.concat([c.update(String(plain), "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}
export function decrypt(payload, context) {
  const [v, iv, tag, data] = String(payload || "").split(".");
  if (v !== "v1") throw new Error("Unknown encrypted value");
  const d = createDecipheriv("aes-256-gcm", ENC_KEY, Buffer.from(iv, "base64url"));
  d.setAAD(Buffer.from(String(context)));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
}

// Keyed hash for values that are looked up (API keys, session tokens, codes).
export const lookupHash = (value) => createHmac("sha256", LOOKUP_KEY).update(String(value)).digest("hex");
export const sha256 = (value) => createHash("sha256").update(value).digest("hex");
export const hmacHex = (key, value) => createHmac("sha256", key).update(value).digest("hex");

export function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(String(password), salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `s1$${salt.toString("base64url")}$${key.toString("base64url")}`;
}
export async function checkPassword(password, stored) {
  const [v, salt, key] = String(stored || "").split("$");
  // The same work is done when there is no such account, so timing does not reveal it.
  const known = v === "s1";
  const want = known ? Buffer.from(key, "base64url") : Buffer.alloc(64);
  const got = await scryptAsync(String(password), known ? Buffer.from(salt, "base64url") : Buffer.alloc(16), 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return timingSafeEqual(want, got) && known;
}

const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const randomCode = (n) => Array.from({ length: n }, () => ALPHA[randomInt(ALPHA.length)]).join("");
export const randomDigits = (n) => Array.from({ length: n }, () => randomInt(10)).join("");
export const randomToken = (bytes = 24) => randomBytes(bytes).toString("base64url");
export const randomHex = (bytes = 16) => randomBytes(bytes).toString("hex");
export { randomInt };
