// Home: moving phone, app strip, real numbers and the three steps.
import { $, $$, S, esc, moneyShort } from "./core.js";
import { video } from "./videos.js";

// A QR-looking pattern for pictures only. It is random, so nobody can scan it by mistake.
function fakeQr(n = 29, seed = 7) {
  const g = Array.from({ length: n }, () => Array(n).fill(0)); let r = seed; const rnd = () => ((r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) g[y][x] = rnd() > 0.52 ? 1 : 0;
  for (const [ox, oy] of [[0, 0], [n - 7, 0], [0, n - 7]]) for (let y = -1; y < 8; y++) for (let x = -1; x < 8; x++) if (g[oy + y]?.[ox + x] !== undefined) g[oy + y][ox + x] = x < 0 || y < 0 || x > 6 || y > 6 ? 0 : x === 0 || y === 0 || x === 6 || y === 6 || (x > 1 && x < 5 && y > 1 && y < 5) ? 1 : 0;
  let d = ""; g.forEach((row, y) => row.forEach((v, x) => { if (v) d += `M${x} ${y}h1v1h-1z`; })); return d;
}
let built = false;
export function home() {
  video($("#homeVideo"), "home");
  const still = matchMedia("(prefers-reduced-motion:reduce)").matches, grid = S.me.apps.filter((a) => a.id !== "anyupi");
  if (!built) {
    built = true;
    $("#heroQr").innerHTML = `<path d="${fakeQr()}" fill="#141e31"/>`; $("#howQr").innerHTML = `<path d="${fakeQr(29, 21)}"/>`;
    const row = grid.map((a) => `<span><img src="/img/apps/${a.id}.svg" alt="">${esc(a.name)}</span>`).join(""); $(".marq-t").innerHTML = row + `<div aria-hidden="true" style="display:contents">${row}</div>`;
    const s = S.me.stats, free = S.me.plans.find((p) => p.id === "free");
    // Real totals once there is something to show. Before that, plain facts about the product.
    const cells = s.count >= 100 ? [[moneyShort(Math.floor(s.paid / 100) * 100), "", "Verified so far", 1], [s.count.toLocaleString("en-IN"), "", "Payments"], [s.shops.toLocaleString("en-IN"), "", "Businesses"]] : [[grid.length, "", "Apps & banks", 1], ["5", "min", "QR validity"], ["0", "%", "Fee on payments"]];
    $("#strip").innerHTML = cells.map(([a, b, c, d]) => `<div><strong>${a}<em>${b}</em></strong><span>${d ? '<i class="dot"></i>' : ""}${c}</span></div>`).join("");
    $("#demoNote").textContent = S.me.site.selling ? "The ₹1 is a real payment and is not refunded." : "This demo runs in test mode. No money is needed.";
    if (!S.me.site.selling) $(".hero-b [data-demo]").textContent = "Try the live demo";
    $("#priceLine").textContent = free?.requests ? `Free plan: ${free.requests.toLocaleString("en-IN")} requests a month. No fee on payments.` : "Start on the Free plan. No fee on payments.";
  }
  const hero = $("#heroPhone"), fl = $$(".fl", hero); let t1, t2, n = 0;
  const beat = () => { const k = n++ % 4; hero.classList.toggle("paid", k >= 2); fl[2].classList.toggle("on", k < 2); fl[1].classList.toggle("on", k === 1 || k === 2); fl[0].classList.toggle("on", k >= 2); };
  const how = $("#how"), tabs = $$(".how-t button", how), slides = $$(".how-s", how); let at = 0;
  const pick = (i) => { at = i; tabs.forEach((b, j) => b.setAttribute("aria-selected", j === i)); slides.forEach((s, j) => s.classList.toggle("on", j === i)); };
  const auto = () => { clearInterval(t2); if (!still) t2 = setInterval(() => pick((at + 1) % 3), 6000); };
  tabs.forEach((b, i) => (b.onclick = () => { pick(i); auto(); }));
  if (still) { how.classList.add("still"); hero.classList.add("paid"); fl.slice(0, 2).forEach((f) => f.classList.add("on")); fl[2].hidden = true; } else { n = 0; beat(); t1 = setInterval(beat, 1900); pick(0); auto(); }
  return () => { clearInterval(t1); clearInterval(t2); };
}
