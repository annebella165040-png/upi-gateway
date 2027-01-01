// The website can be installed like an app, and every how-to video has its voice and its timing.
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
const { listen, clean } = await import("./helper.js");
const { default: test, after } = await import("node:test"), { default: assert } = await import("node:assert/strict");
const { s, base } = await listen(), { db, run } = await import("../src/db.js"), { ROOT } = await import("../src/config.js");
after(() => { s.close(); s.closeAllConnections(); clean(db); });
const file = (p) => path.join(ROOT, "public", p.split("?")[0]);

test("the app description is complete and all its pictures exist in the size it says", async () => {
  const r = await fetch(base + "/manifest.webmanifest"), m = await r.json(); assert.match(r.headers.get("content-type"), /application\/manifest\+json/);
  assert.ok(m.name && m.short_name && m.start_url === "/?v=dashboard" && m.scope === "/" && m.display === "standalone");
  for (const need of ["192x192 any", "512x512 any", "192x192 maskable", "512x512 maskable"]) assert.ok(m.icons.some((i) => `${i.sizes} ${i.purpose}` === need), need);
  const { default: sharp } = await import("sharp");
  for (const i of [...m.icons, ...m.screenshots, ...m.shortcuts.flatMap((x) => x.icons)]) { const d = await sharp(file(i.src)).metadata(); assert.equal(`${d.width}x${d.height}`, i.sizes, i.src); }
  for (const x of m.shortcuts) assert.equal((await fetch(base + x.url)).status, 200);
});
test("the offline helper is fresh, and customer payment pages do not use it", async () => {
  const sw = await fetch(base + "/sw.js"), t = await sw.text(); assert.equal(sw.headers.get("cache-control"), "no-cache"); assert.match(t, /\(pay\|l\|qr\|app\|api\)/);
  const o = await fetch(base + "/offline"), h = await o.text(); assert.equal(o.status, 200); assert.match(h, /No internet/); assert.ok(!/<script/.test(h));
  const home = await (await fetch(base + "/")).text(), login = await (await fetch(base + "/?v=login")).text(); for (const x of [home, login]) assert.match(x, /rel="manifest"/);
  assert.ok(!readFileSync(path.join(ROOT, "views/pay.html"), "utf8").includes("partials/app.html"), "a customer is never asked to install the shop's gateway");
});
test("every video has both voices, and no line runs past its step", async () => {
  const { TRACKS } = await import("../public/js/video-tracks.js"), words = JSON.parse(readFileSync(path.join(ROOT, "scripts/video-voice.json"), "utf8"));
  assert.deepEqual(Object.keys(TRACKS), ["connect", "first"]);
  for (const [name, langs] of Object.entries(TRACKS)) for (const lang of ["hi", "en"]) {
    const t = langs[lang]; assert.ok(existsSync(file(t.src)) && statSync(file(t.src)).size > 200_000, t.src); assert.equal(t.steps.length, words.videos[name].length);
    t.steps.forEach((x, i) => { assert.equal(x.lines.length, words.videos[name][i].lines.length); let at = 0; for (const [a, b, text] of x.lines) { assert.ok(a >= at && b > a && b < x.dur && text, `${name} ${lang} ${i}`); at = b; } assert.equal(x.warp.at(-1)[1], words.videos[name][i].end); });
  }
});
