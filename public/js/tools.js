// Webhook and Sandbox.
import { $, $$, api, ago, ask, dateTime, esc, head, icon, keybox, money, openCheckout, toast, work } from "./core.js";

export async function webhook(el, { stale }) {
  let d; const ST = { ok: ["ok", "Delivered"], failed: ["bad", "Failed"], waiting: ["wait", "Trying"], cancelled: ["off", "Stopped"] };
  const load = async () => { d = await api("/webhook"); if (!stale()) draw(); };
  const draw = () => {
    el.innerHTML = head("Webhook", "We call your server when a payment is confirmed") + (d.allowed ? "" : `<div class="notice red" style="margin-bottom:18px">${icon("lock")}<span>Webhooks are part of the Starter and Pro plans. Until then, ask the verify API. <a href="/?v=pricing" data-v="pricing">See plans</a></span></div>`)
      + `<div class="dsteps" style="margin-top:0">${[["Add your address", "A page on your own server that accepts POST, with https."], ["Check the signature", "Every message is signed with your secret. Refuse it when the signature is wrong."], ["Deliver once", "Answer with 200. Use order_id so the same order is never delivered twice."]].map(([a, b], i) => `<div><span class="n">${i + 1}</span><b>${a}</b><p class="hint">${b}</p></div>`).join("")}</div>
      <div class="two"><div class="stack"><form class="box"><div class="box-h"><h2>Your address</h2><span class="pill ${d.enabled ? "ok" : "off"}">${d.enabled ? "On" : "Off"}</span></div><div class="box-b"><label class="f"><span>Webhook URL</span><input class="in" name="url" type="url" placeholder="https://yourshop.com/upi-webhook" value="${esc(d.url)}" autocapitalize="none"></label><label class="sw"><span>Send messages<small>payment.success and payment.expired</small></span><input type="checkbox" name="enabled"${d.enabled ? " checked" : ""}></label><p class="err" role="alert"></p><div class="row"><button class="btn red">Save</button><button type="button" class="btn line" data-test${d.url && d.allowed ? "" : " disabled"}>Send test</button></div></div></form>
      <section class="box"><div class="box-h"><h2>Signing secret</h2><button type="button" class="txt" data-new>New secret</button></div><div class="box-b">${keybox(d.secret, d.secret.slice(0, 8) + "••••••••••••")}<p class="hint" style="margin-top:10px">Keep it on your server only. <a class="txt" href="/?v=docs&s=webhooks" data-v="docs">How to check the signature</a></p></div></section></div>
      <section class="box"><div class="box-h"><h2>Recent deliveries</h2><button type="button" class="ic" data-re aria-label="Refresh">${icon("refresh")}</button></div>${d.deliveries.length ? d.deliveries.map((x) => `<div class="tx"><div><b>${esc(x.event)}</b><small>${esc(x.order_id || "test")} · ${ago(x.created_at)} · ${x.attempts} ${x.attempts === 1 ? "try" : "tries"}${x.code ? ` · HTTP ${x.code}` : ""}</small>${x.error && x.state !== "ok" ? `<small>${esc(x.error)}${x.state === "waiting" && x.next_at ? ", next " + dateTime(x.next_at) : ""}</small>` : ""}</div><span class="pill ${ST[x.state]?.[0] || "off"}">${ST[x.state]?.[1] || esc(x.state)}</span>${x.state === "failed" ? `<button type="button" class="btn soft sm" data-rs="${esc(x.id)}">Resend</button>` : ""}</div>`).join("") : '<div class="empty"><b>No messages yet</b>Save your address and press Send test.</div>'}</section></div>`;
    const f = $("form", el), save = () => api("/webhook", { url: f.url.value.trim(), enabled: f.enabled.checked });
    f.onsubmit = (e) => { e.preventDefault(); work($(".btn.red", f), async () => { await save(); toast("Saved"); setTimeout(load); }, $(".err", f)); };
    $("[data-test]", el).onclick = (e) => work(e.currentTarget, async () => { await api("/webhook/test", {}); toast("Test sent"); setTimeout(() => load().catch(() => {}), 1800); });
    $("[data-re]", el).onclick = (e) => work(e.currentTarget, () => load());
    $("[data-new]", el).onclick = async () => { if (await ask({ title: "Make a new secret?", text: "The old secret stops working at once. Change it on your server too.", yes: "Make new secret" })) api("/webhook/secret", {}).then(load, (e) => toast(e.message, true)); };
    $$("[data-rs]", el).forEach((b) => (b.onclick = () => work(b, async () => { await api("/webhook/resend", { id: b.dataset.rs }); toast("Sending again"); setTimeout(() => load().catch(() => {}), 1800); })));
  };
  await load();
}
export async function sandbox(el, { stale }) {
  let d, timer; const load = async () => { d = await api("/sandbox"); if (!stale()) list(); };
  d = await api("/sandbox"); if (stale()) return;
  el.innerHTML = head("Sandbox", "Try the full flow without real money") + `<div class="dsteps" style="margin-top:0">${[["Use the test key", "It works with the same API. Nothing real is charged."], ["Create a test payment", "Choose paid or expired, or decide yourself on the page."], ["Go live", "Replace the test key with the key of your connected app."]].map(([a, b], i) => `<div><span class="n">${i + 1}</span><b>${a}</b><p class="hint">${b}</p></div>`).join("")}</div><div class="two"><div class="stack"><section class="box"><div class="box-h"><h2>Your test key</h2><button type="button" class="txt" data-new>New key</button></div><div class="box-b" id="tk"></div></section><section class="box"><div class="box-h"><h2>Recent test orders</h2><small>Removed after ${d.keepDays} days</small></div><div id="to"></div></section></div><form class="box"><div class="box-h"><h2>Create a test payment</h2></div><div class="box-b"><label class="f"><span>Amount in rupees</span><input class="in" name="amount" inputmode="decimal" value="10" required></label><label class="f"><span>Result</span><select class="in" name="result"><option value="">I decide on the page</option><option value="paid">Paid after 5 seconds</option><option value="expired">Expired after 5 seconds</option></select></label><p class="err" role="alert"></p><button class="btn red full">Create test payment</button></div></form></div>`;
  const list = () => {
    $("#tk").innerHTML = keybox(d.key, d.key.slice(0, 9) + "••••••••••••");
    $("#to").innerHTML = d.orders.length ? d.orders.map((o) => `<div class="tx" style="flex-wrap:wrap"><div><b>${money(o.amount)}</b><small>${esc(o.id)} · ${ago(o.created)}</small></div>${o.status === "PENDING" ? `<div class="row" style="flex:none;gap:6px"><button type="button" class="btn soft sm" data-a="paid" data-id="${esc(o.id)}">Paid</button><button type="button" class="btn soft sm" data-a="expired" data-id="${esc(o.id)}">Expire</button><button type="button" class="btn ink sm" data-open="${esc(o.token)}">Open</button></div>` : `<span class="pill ${o.status === "PAID" ? "ok" : "off"}">${o.status}</span>`}</div>`).join("") : '<div class="empty"><b>No test orders</b>Create one to see how it works.</div>';
  };
  list(); const open = (token) => openCheckout({ payment_url: `${location.origin}/pay/${token}`, onClose: () => load().catch(() => {}) });
  const f = $("form", el); f.onsubmit = (e) => { e.preventDefault(); work($(".btn", f), async () => { const o = await api("/sandbox/create", { amount: f.amount.value, result: f.result.value }); open(o.token); load(); }, $(".err", f)); };
  el.onclick = async (e) => {
    const a = e.target.closest("[data-a]"), o = e.target.closest("[data-open]");
    if (a) work(a, async () => { await api("/sandbox/act", { id: a.dataset.id, result: a.dataset.a }); setTimeout(load); }); if (o) open(o.dataset.open);
    if (e.target.closest("[data-new]") && (await ask({ title: "Make a new test key?", text: "The old test key stops working at once.", yes: "Make new key" }))) { await api("/sandbox/key", {}); await load(); toast("New test key is ready"); }
  };
  timer = setInterval(() => d.orders.some((o) => o.status === "PENDING") && !document.hidden && load().catch(() => {}), 4000);
  return () => { clearInterval(timer); el.onclick = null; };
}
