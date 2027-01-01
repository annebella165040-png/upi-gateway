// Connect Apps: pick an app, choose how payments are checked, connect, then get the key.
import { $, $$, S, api, appImg, ask, dateTime, esc, form, head, icon, keybox, modal, openCheckout, statusPill, toast, work } from "./core.js";
import { video, ytFrame } from "./videos.js";

export function apps(el) {
  const u = S.me.user, mine = new Map(S.me.connections.map((c) => [c.app, c])), any = mine.get("anyupi");
  const ways = (a) => a.methods.map((m) => m.name).join(" or ");
  el.innerHTML = head("Connect Apps", "Connect an app to get its API key and start receiving UPI payments")
    + (u ? "" : `<div class="gstrip">${icon("lock", "red")}<span>Login to connect an app and get your API key.</span><a class="btn red" href="/?v=login">Login / Sign up</a></div>`)
    + '<div data-video hidden></div>'
    + `<div><button type="button" class="wrow" data-app="anyupi">${any ? `<span>${appImg("anyupi")}</span>` : `<span>${icon("wallet")}</span>`}<div><b>${any ? "Any UPI ID is connected" : "Your bank is not here?"}</b><small>${any ? esc(any.upi) : "Use any UPI ID from any bank or app"}</small></div>${any ? statusPill(any) : ""}${icon("chev")}</button></div>`
    + `<div><div class="cap"><span>Apps</span><b>Pick one to start</b></div><div class="tiles">${S.me.apps.filter((a) => a.id !== "anyupi").map((a) => { const c = mine.get(a.id); return `<article class="tile" style="--c:${esc(a.color)}">${c ? statusPill(c) : ""}<img src="/img/apps/${a.id}.svg" alt="" width="64" height="64"><b>${esc(a.name)}</b><small>${esc(a.tagline)}</small><span class="how-m">${esc(ways(a))}</span><button type="button" class="btn ${c ? "line" : "ink"}" data-app="${a.id}">${!u ? icon("login") + "Login to Connect" : c ? "Manage" : icon("plus") + "Connect Now"}</button></article>`; }).join("")}</div><div class="soon"><i><u></u></i>More apps coming soon</div></div>`;
  video($("[data-video]", el), "apps");
  el.onclick = (e) => { const b = e.target.closest("[data-app]"); if (!b) return; if (!u) { location.href = "/?v=login"; return; } const a = S.me.apps.find((x) => x.id === b.dataset.app), c = mine.get(a.id); c ? manage(a, c, el) : connect(a, el); };
  const want = new URLSearchParams(location.search).get("app"); if (want && u) { history.replaceState({}, "", "/?v=apps"); const a = S.me.apps.find((x) => x.id === want); if (a) mine.get(a.id) ? manage(a, mine.get(a.id), el) : connect(a, el); }
}
const again = async (el) => { await S.refresh(); if (document.body.dataset.view === "apps") apps(el); };

function fields(a, m, c) {
  const same = c?.method === m.id, upi = !(m.id === "api");
  return `<ol class="steps">${m.steps.map((s) => `<li><span>${esc(s)}</span></li>`).join("")}</ol>
  ${upi ? `<label class="f"><span>UPI ID where you get the money</span><input class="in" name="upi_id" required autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="${esc(a.upiHint)}" value="${esc(c?.upi || "")}"></label>` : ""}
  <div class="g2"><label class="f"><span>Name customers see</span><input class="in" name="payee_name" maxlength="50" placeholder="Your shop name" value="${esc(c?.payee || "")}"></label><label class="f"><span>Mobile (optional)</span><input class="in" name="mobile" inputmode="tel" maxlength="14" placeholder="10 digits" value="${esc(c?.mobile || "")}"></label></div>
  ${m.fields.map((f) => `<label class="f"><span>${esc(f.label)}${f.optional ? " (optional)" : ""}</span><input class="in" data-cred="${f.id}" type="${f.type}" autocapitalize="none" autocomplete="${f.secret ? "new-password" : "off"}" spellcheck="false" ${f.optional || (same && f.secret) ? "" : "required"} placeholder="${esc(same && f.secret && c.creds[f.id] ? "Saved. Leave empty to keep it" : f.placeholder)}" value="${esc(same && !f.secret && !/•/.test(c.creds[f.id] || "") ? c.creds[f.id] || "" : "")}"></label>`).join("")}`;
}
function formFor(a, c, done) {
  let m = a.methods.find((x) => x.id === c?.method) || a.methods[0];
  const box = modal({ title: a.name, sub: c ? "Change your details" : a.tagline, img: `/img/apps/${a.id}.svg`, body: `<form novalidate>${S.me.videos?.per?.[a.id] ? `<details class="howv"><summary>${icon("play")}Watch setup video</summary><div></div></details>` : ""}${a.methods.length > 1 ? `<span class="flab">How should payments be checked?</span><div class="meth">${a.methods.map((x) => `<label><input type="radio" name="method" value="${x.id}"${x === m ? " checked" : ""}><span><b>${esc(x.name)}</b><small>${esc(x.how)}</small></span></label>`).join("")}</div>` : `<div class="notice" style="margin-bottom:14px">${icon("alert")}<span><b>${esc(m.name)}.</b> ${esc(m.how)}</span></div>`}<div data-f>${fields(a, m, c)}</div><p class="err" role="alert"></p><div class="df"><button type="button" class="btn line" data-close>Cancel</button><button class="btn red">${c ? "Save" : "Connect"}</button></div></form>` });
  const f = $("form", box.el);
  const hv = $("details", f); if (hv) hv.ontoggle = () => { $("div", hv).innerHTML = hv.open ? ytFrame(S.me.videos.per[a.id], `${a.name} setup video`) : ""; };
  f.addEventListener("change", (e) => { if (e.target.name !== "method") return; const keep = form(f); m = a.methods.find((x) => x.id === e.target.value); $("[data-f]", f).innerHTML = fields(a, m, c); for (const k of ["upi_id", "payee_name", "mobile"]) if (f.elements[k] && keep[k]) f.elements[k].value = keep[k]; });
  f.onsubmit = (e) => { e.preventDefault(); const err = $(".err", f), miss = $$("[required]", f).find((i) => !i.value.trim()); $$("[aria-invalid]", f).forEach((i) => i.removeAttribute("aria-invalid")); if (miss) { miss.setAttribute("aria-invalid", "true"); miss.focus(); err.textContent = `Fill in: ${miss.closest(".f").querySelector("span").textContent}.`; return; }
    work($(".btn.red", f), async () => { const d = form(f); await done({ app: a.id, method: m.id, upi_id: d.upi_id, payee_name: d.payee_name, mobile: d.mobile, creds: Object.fromEntries($$("[data-cred]", f).map((i) => [i.dataset.cred, i.value.trim()])) }); box.close(); }, err); };
}
function connect(a, el) { formFor(a, null, async (b) => { const r = await api("/connect", b); again(el); setTimeout(() => keyReady(a, r.connection, r.key), 60); }); }

const phoneHelp = (c) => `<div style="margin:16px 0"><span class="flab">Private link for your phone</span>${keybox(c.phoneLink, c.phoneLink.slice(0, -26) + "••••••••")}<p class="hint" style="margin-top:8px">In your notification forwarder, send a POST request to this link as JSON with <b>app</b> (the app's package name) or <b>from</b> (the SMS sender), <b>title</b> and <b>text</b>. Keep the link secret.</p></div>`;
function keyReady(a, c, key) {
  const live = c.status === "live";
  modal({ title: a.name, sub: live ? "Connected" : "Saved", img: `/img/apps/${a.id}.svg`, body: `<div class="bigtick ${live ? "" : "wait"}">${icon(live ? "check" : "clock")}</div><h3 style="text-align:center;font-size:17px;margin-bottom:5px">${esc(a.name)} ${live ? "is connected" : "is saved, one step left"}</h3><p class="hint" style="text-align:center;margin-bottom:16px">${esc(c.note)}</p>${c.method === "phone" ? phoneHelp(c) : ""}<span class="flab">Your API key</span>${keybox(key)}<p class="hint" style="margin:10px 0 16px">Use this key in <b>create-qr</b> and <b>verify</b>. Keep it on your server only. You can see it again in Manage.</p><div class="df"><a class="btn line" href="/?v=docs" data-v="docs">Open API Docs</a><button type="button" class="btn red" data-close>Done</button></div>` });
}
function manage(a, c, el) {
  const m = modal({ title: a.name, sub: c.methodName, img: `/img/apps/${a.id}.svg`, body: "" }), box = $(".db", m.el);
  const draw = () => {
    box.innerHTML = `<div class="row sp" style="margin-bottom:12px">${statusPill(c)}<button type="button" class="txt" data-do="check">${["email", "api"].includes(c.method) ? "Check now" : ""}</button></div>
    <div class="notice ${c.status === "error" ? "bad" : c.status === "waiting" ? "warn" : ""}" style="margin-bottom:14px">${icon(c.status === "live" ? "check" : "alert")}<span>${esc(c.note || "No problems found.")}${c.status === "waiting" ? " You can already make orders. It turns to Connected after the first real alert is read." : ""}</span></div>
    <div class="sum">${c.upi ? `<div><span>UPI ID</span><b>${esc(c.upi)}</b></div>` : ""}${Object.entries(c.creds).filter(([, v]) => v && v !== "saved").map(([k, v]) => `<div><span>${esc({ gmail: "Gmail", mid: "Merchant ID", key_id: "Key ID", extra_sender: "Extra sender", sender_domain: "Bank email domain" }[k] || k)}</span><b>${esc(v)}</b></div>`).join("")}<div><span>Last payment alert</span><b>${c.lastAlert ? dateTime(c.lastAlert) : "None yet"}</b></div><div><span>Last check</span><b>${c.lastCheck ? dateTime(c.lastCheck) : "Not yet"}</b></div></div>
    <span class="flab">API key</span><div class="keybox"><code id="ck">${esc(c.keyHint)}</code><button type="button" data-do="see" aria-label="Show key">${icon("eye")}</button><button type="button" data-do="cp">Copy</button></div>${c.method === "phone" ? phoneHelp(c) : '<div style="height:14px"></div>'}
    <div class="g2" style="gap:8px"><button type="button" class="btn red" data-do="try">Test with ₹1</button><button type="button" class="btn line" data-do="edit">Edit details</button><button type="button" class="btn soft" data-do="key">New API key</button><button type="button" class="btn soft" data-do="off">${c.status === "off" ? "Switch on" : "Switch off"}</button>${c.method === "phone" ? '<button type="button" class="btn soft" data-do="link">New phone link</button>' : ""}<button type="button" class="btn danger" data-do="bye">Disconnect</button></div>`;
  };
  draw(); const p = `/connections/${c.id}`; let key = "";
  box.onclick = (e) => {
    const b = e.target.closest("[data-do]"); if (!b) return; const d = b.dataset.do;
    const sure = (o, fn) => ask(o).then((y) => y && fn().catch((x) => toast(x.message, true)));
    if (d === "see" || d === "cp") return work(b, async () => { key ||= (await api(p + "/key", {})).key; if (d === "see") $("#ck").textContent = $("#ck").textContent === key ? c.keyHint : key; else { await navigator.clipboard.writeText(key); toast("API key copied"); } });
    if (d === "check") return work(b, async () => { c = await api(p + "/check", {}); setTimeout(draw); again(el); });
    if (d === "off") return work(b, async () => { c = await api(p + "/toggle", {}); setTimeout(draw); again(el); });
    if (d === "try") return work(b, async () => { const o = await api(p + "/try", { amount: "1" }); m.close(); openCheckout({ payment_url: `${location.origin}/pay/${o.token}`, onSuccess: () => { again(el); } }); });
    if (d === "edit") { m.close(); return formFor(a, c, async (x) => { await api(p + "/update", x); toast("Saved"); again(el); }); }
    if (d === "key") return sure({ title: "Make a new API key?", text: "The old key stops working at once. Change it in your website or bot too.", yes: "Make new key" }, async () => { key = (await api(p + "/new-key", {})).key; c.keyHint = key; draw(); toast("New key is ready"); again(el); });
    if (d === "link") return sure({ title: "Make a new phone link?", text: "The old link stops working at once. Paste the new one on your phone.", yes: "Make new link" }, async () => { c = await api(p + "/new-link", {}); draw(); again(el); });
    if (d === "bye") return sure({ title: `Disconnect ${a.name}?`, text: "Its API key stops working and the saved login details are deleted. Your old transactions stay.", yes: "Disconnect", danger: true }, async () => { await api(p + "/remove", {}); m.close(); toast(`${a.name} is disconnected`); again(el); });
  };
}
