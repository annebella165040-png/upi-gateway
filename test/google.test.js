// "Continue with Google", with our own pretend Google that signs tokens. No real Google is asked.
import http from "node:http";
import crypto from "node:crypto";
const make = (kid) => { const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 }); return { kid, privateKey, jwk: { ...publicKey.export({ format: "jwk" }), kid, alg: "RS256", use: "sig" } }; };
const real = make("k1"), thief = make("k1"), CID = "123456-abcdef.apps.googleusercontent.com";
const fake = http.createServer((_q, r) => r.setHeader("cache-control", "max-age=600").end(JSON.stringify({ keys: [real.jwk] }))); await new Promise((r) => fake.listen(0, r));
process.env.TEST_GOOGLE_CERTS = `http://localhost:${fake.address().port}`;
const { listen, clean, makeShop } = await import("./helper.js");
const { default: test, after } = await import("node:test"), { default: assert } = await import("node:assert/strict");
const { s, base } = await listen(), { db, get, run } = await import("../src/db.js"), { hashPassword } = await import("../src/crypto.js"), { saveGoogleClientId } = await import("../src/google.js");
after(() => { s.close(); s.closeAllConnections(); fake.close(); clean(db); });

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url"), t = () => Math.floor(Date.now() / 1000);
function token(p, { key = real, head = {} } = {}) {
  const body = `${b64({ alg: "RS256", kid: key.kid, ...head })}.${b64({ iss: "https://accounts.google.com", aud: CID, sub: "g-" + p.email, email_verified: true, iat: t(), exp: t() + 3600, name: "Google Person", ...p })}`;
  return `${body}.${crypto.sign("RSA-SHA256", Buffer.from(body), key.privateKey).toString("base64url")}`;
}
const post = async (body, headers = { "x-app": "colombus" }) => { const r = await fetch(base + "/app/login/google", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) }); return { status: r.status, j: await r.json(), cookie: r.headers.getSetCookie()[0] || "" }; };

test("off until the client ID is saved, and only a real client ID is accepted", async () => {
  assert.equal((await post({ credential: token({ email: "a@gmail.com" }) })).status, 404);
  assert.throws(() => saveGoogleClientId("something else")); saveGoogleClientId(CID);
  assert.equal((await (await fetch(base + "/app/me")).json()).google, CID);
  const csp = async (v) => (await fetch(base + "/?v=" + v)).headers.get("content-security-policy");
  assert.match(await csp("login"), /script-src 'self' https:\/\/accounts\.google\.com\/gsi\/client;/); assert.doesNotMatch(await csp("home"), /accounts\.google/);
});
test("first time makes an account, next time logs in to the same one", async () => {
  const a = await post({ credential: token({ email: "New.Person@gmail.com" }) }); assert.equal(a.status, 200, JSON.stringify(a.j)); assert.match(a.cookie, /HttpOnly/);
  assert.equal(a.j.user.email, "new.person@gmail.com"); assert.equal(a.j.user.hasPassword, false);
  assert.equal((await post({ credential: token({ email: "New.Person@gmail.com" }) })).status, 200);
  assert.equal(get("SELECT COUNT(*) n FROM users WHERE email='new.person@gmail.com'").n, 1);
  assert.equal(get("SELECT is_admin a FROM users WHERE email='new.person@gmail.com'").a, 0);
});
test("forged and wrong tokens are refused", async () => {
  const e = { email: "x@gmail.com" };
  const bad = { "signed by someone else": token(e, { key: thief }), "for another website": token({ ...e, aud: "999-zzz.apps.googleusercontent.com" }), "too old": token({ ...e, exp: t() - 600 }), "not from Google": token({ ...e, iss: "https://evil.example" }), "email not confirmed": token({ ...e, email_verified: false }), "no signature": token(e, { head: { alg: "none" } }), "changed after signing": token(e).replace(/\.[^.]+\./, `.${b64({ iss: "https://accounts.google.com", aud: CID, sub: "1", email: "admin@gmail.com", email_verified: true, iat: t(), exp: t() + 99 })}.`), empty: "", junk: "a.b.c" };
  for (const [k, v] of Object.entries(bad)) assert.equal((await post({ credential: v })).status, 401, k);
  assert.equal((await post({ credential: token(e) }, {})).status, 403, "from another website");
  assert.equal(get("SELECT COUNT(*) n FROM users WHERE email IN ('x@gmail.com','admin@gmail.com')").n, 0);
});
test("an account with an unproven email is joined only with its password", async () => {
  const { user } = await makeShop(), email = "asha.shop@gmail.com"; run("UPDATE users SET email=?, pass_hash=? WHERE id=?", email, await hashPassword("a-good-password"), user.id);
  const c = token({ email }); let r = await post({ credential: c }); assert.equal(r.status, 409); assert.equal(r.j.code, "LINK_FRESH"); assert.equal(r.cookie, "");
  r = await post({ credential: c, password: "wrong-one" }); assert.equal(r.status, 401); assert.equal(get("SELECT google_id g FROM users WHERE id=?", user.id).g, null);
  r = await post({ credential: c, password: "a-good-password" }); assert.equal(r.status, 200);
  assert.equal(get("SELECT COUNT(*) n FROM connections WHERE user_id=?", user.id).n, 1, "the connected app stays");
  assert.equal((await post({ credential: token({ email, sub: "someone-else" }) })).status, 409, "another Google account");
});
test("taking an account over removes everything the other person could still use", async () => {
  const { user, testKey, key } = await makeShop(), email = "real.owner@gmail.com"; run("UPDATE users SET email=?, pass_hash=? WHERE id=?", email, await hashPassword("thief-password"), user.id);
  const old = await fetch(base + "/app/login", { method: "POST", headers: { "x-app": "colombus", "content-type": "application/json" }, body: JSON.stringify({ email, password: "thief-password" }) }), cookie = old.headers.getSetCookie()[0].split(";")[0];
  const r = await post({ credential: token({ email }), fresh: true }); assert.equal(r.status, 200, JSON.stringify(r.j)); assert.equal(r.j.user.plan, "pro", "the plan stays");
  assert.equal((await (await fetch(base + "/app/me", { headers: { cookie } })).json()).user, null, "the old login is closed");
  for (const k of [key, testKey]) assert.equal((await fetch(base + "/api/v1/verify?order_id=X", { headers: { "x-api-key": k } })).status, 401, "old key");
  assert.equal(get("SELECT COUNT(*) n FROM connections WHERE user_id=?", user.id).n, 0); assert.equal(get("SELECT pass_hash p FROM users WHERE id=?", user.id).p, "");
});
test("an admin account, or an address Google does not run, always needs the password", async () => {
  const a = (await makeShop()).user, b = (await makeShop()).user; run("UPDATE users SET email='boss@gmail.com', is_admin=1, email_verified=1 WHERE id=?", a.id); run("UPDATE users SET email='me@shop.example', email_verified=1 WHERE id=?", b.id);
  for (const email of ["boss@gmail.com", "me@shop.example"]) for (const fresh of [false, true]) { const r = await post({ credential: token({ email }), fresh }); assert.equal(r.status, 409, email); assert.equal(r.j.code, "LINK"); }
});
test("a blocked person stays out", async () => {
  run("UPDATE users SET blocked=1 WHERE email='new.person@gmail.com'"); assert.equal((await post({ credential: token({ email: "new.person@gmail.com" }) })).status, 403);
});
