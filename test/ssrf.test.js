process.env.ALLOW_LOCAL_WEBHOOKS = "0";
const { makeShop, clean } = await import("./helper.js");
import test, { after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
const { db, get, run } = await import("../src/db.js"), W = await import("../src/webhooks.js");
after(() => clean(db));
test("webhook addresses that point inside the server are refused", () => {
  for (const u of ["http://example.com/x", "https://127.0.0.1/x", "https://localhost/x", "https://[::1]/x", "https://10.0.0.5/x", "https://169.254.169.254/latest", "https://2130706433/x", "https://0x7f.1/x", "https://printer.local/x", "https://user:pw@example.com/", "https://example.com:22/", "ftp://example.com", "nonsense"]) assert.throws(() => W.checkUrl(u), undefined, u);
  assert.equal(W.checkUrl("https://example.com/hook?a=1"), "https://example.com/hook?a=1");
});
test("a saved address that later points inside is still blocked when sending", async () => {
  let hits = 0; const s = http.createServer((_q, r) => { hits++; r.end(); }); await new Promise((r) => s.listen(0, "127.0.0.1", r));
  const shop = await makeShop(); W.webhookOf(shop.user.id);
  for (const url of [`http://127.0.0.1:${s.address().port}/`, `https://localhost:${s.address().port}/`, `https://127.0.0.1:${s.address().port}/`]) {
    run("UPDATE webhooks SET url=?, enabled=1 WHERE user_id=?", url, shop.user.id); const id = W.queueTest(shop.user.id); await W.deliver(id);
    const d = get("SELECT * FROM deliveries WHERE id=?", id); assert.equal(d.state, "failed"); assert.match(d.error, /not allowed|private/);
  }
  assert.equal(hits, 0); s.close();
});
