// Shared by all tests: a fresh database in a temporary folder and a running server on a free port.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "gw-test-"));
Object.assign(process.env, { SECRET_KEY: "test-only-secret-key-0123456789-abcdef", DATA_DIR: dir, BASE_URL: "http://localhost:3999", ALLOW_LOCAL_WEBHOOKS: process.env.ALLOW_LOCAL_WEBHOOKS ?? "1", SMTP_HOST: "", TEST_GOOGLE_CERTS: process.env.TEST_GOOGLE_CERTS ?? "" });
export const clean = (db) => { try { db.close(); rmSync(dir, { recursive: true, force: true }); } catch { /* Windows keeps the file for a moment */ } };

let n = 0;
export async function makeShop(over = {}) {
  const { run, get } = await import("../src/db.js"), { encrypt, lookupHash, randomHex, randomCode } = await import("../src/crypto.js"), { newTestKey } = await import("../src/auth.js");
  n++;
  const uid = Number(run("INSERT INTO users(name,email,ref_code,created_at,plan,plan_until) VALUES(?,?,?,?,?,?)", "Shop " + n, `shop${n}-${randomHex(3)}@example.com`, randomCode(8), Date.now(), over.plan || "pro", Date.now() + 86400_000).lastInsertRowid);
  const app = over.app || "hdfc", key = "KEY_" + randomHex(12);
  const cid = Number(run("INSERT INTO connections(user_id,app,method,upi_id,payee_name,creds_enc,key_hash,key_enc,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)", uid, app, over.method || "email", over.upi || "shop@okhdfcbank", "Test Shop", encrypt(JSON.stringify(over.creds || { gmail: "shop@gmail.com", app_password: "abcdabcdabcdabcd" }), `conn:${uid}:${app}`), lookupHash(key), encrypt(key, `key:${uid}:${app}`), "live", Date.now()).lastInsertRowid);
  return { user: get("SELECT * FROM users WHERE id=?", uid), conn: get("SELECT * FROM connections WHERE id=?", cid), key, testKey: newTestKey(uid) };
}
export async function listen() {
  const { server } = await import("../server.js");
  const s = server.listen(0); await new Promise((r) => s.once("listening", r));
  return { s, base: `http://localhost:${s.address().port}` };
}
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(fn, ms = 5000) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error("Waited too long"); await wait(25); } }
