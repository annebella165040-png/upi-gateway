// The checkout a customer sees. It only shows what the server says: nothing here can mark an order as paid.
const $ = (s) => document.querySelector(s), B = document.body, body = $("#body");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const icon = (n) => `<svg class="i"><use href="#i-${n}"/></svg>`, rs = (v) => "₹" + Number(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const embed = window.parent !== window && new URLSearchParams(location.search).has("embed"), touch = navigator.maxTouchPoints > 0 && /Android|iPhone|iPad/i.test(navigator.userAgent);
let kind = B.dataset.kind, ref = B.dataset.ref, o = null, view = "", endAt = 0, poll, tick, told = "";
if (embed) { B.classList.add("embed"); $("#close").hidden = false; } if (touch) B.classList.add("touch");
const tell = (type) => { if (embed) parent.postMessage({ colombus: type, order_id: o?.order_id || "", status: o?.status || "", amount: o?.amount || "" }, "*"); };
$("#close").onclick = () => tell("close"); addEventListener("keydown", (e) => e.key === "Escape" && embed && tell("close"));

async function call(path, data) {
  const r = await fetch(path, data ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) } : {}), j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || "Something went wrong. Please try again."), { status: r.status }); return j;
}
const LINK = { phone: ["call", (v) => "tel:" + v.replace(/\s/g, ""), "Call the shop"], email: ["mail", (v) => "mailto:" + v, "Email the shop"], telegram: ["plane", (v) => "https://t.me/" + v, "Telegram"], website: ["globe", (v) => v, "Website"] };
function brand(b) {
  $("#shop").textContent = b.name; const l = $("#logo"); l.hidden = !b.logo; if (b.logo && l.getAttribute("src") !== b.logo) l.src = b.logo; if (/^#[0-9a-f]{6}$/i.test(b.color)) document.documentElement.style.setProperty("--c", b.color);
  const c = Object.entries(LINK).filter(([k]) => b.contacts?.[k]).map(([k, [i, h, t]]) => `<a href="${esc(h(b.contacts[k]))}" target="_blank" rel="noopener" aria-label="${t}">${icon(i)}</a>`).join("");
  $("#foot").innerHTML = (c ? `<span class="ct">${c}</span>` : "") + (b.footer ? `<span>${esc(b.footer).replace(/^Secured by (.+)$/, "Secured by <b>$1</b>")}</span>` : "");
}
const amount = (v) => { $("#amtBox").hidden = !v; $("#amt").textContent = v ? rs(v) : ""; };
function first() {
  view = "first"; body.innerHTML = `<div class="rows">${o.customer ? `<div><span>Name</span><b>${esc(o.customer)}</b></div>` : ""}<div><span>Order ID</span><b class="m">${esc(o.order_id)}</b></div></div><button type="button" class="go" id="go">Pay ${rs(o.amount)} ${icon("arrow")}</button><p class="wait">${icon("lock")}You pay from your own UPI app</p>`; $("#go").onclick = qr;
}
const time = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
function qr() {
  view = "qr"; const test = o.mode === "test", off = Number(o.amount) !== Number(o.asked), u = o.uri;
  const go = (scheme) => esc(u.replace(/^upi:\/\/pay/, scheme));
  body.innerHTML = `${off ? `<div class="exact">Pay exactly <b>${rs(o.amount)}</b>. The paise help us find your payment.</div>` : ""}${u && !test ? `<div class="apps"><a href="${go("phonepe://pay")}"><img src="/img/apps/phonepe.svg" alt="">PhonePe</a><a href="${go("paytmmp://pay")}"><img src="/img/apps/paytm.svg" alt="">Paytm</a><a href="${esc(u)}"><img src="/img/apps/anyupi.svg" alt="">Any UPI app</a></div>` : ""}<div class="top"><b>SCAN &amp; PAY</b><span class="time"><svg viewBox="0 0 24 24"><circle class="a" cx="12" cy="12" r="9"/><circle class="b" cx="12" cy="12" r="9" stroke-dasharray="56.5"/></svg><span id="tm"></span></span></div><div class="qbox"><div class="frame"><img src="${esc(o.qr)}" alt="Payment QR for ${rs(o.amount)}" width="176" height="176"><i></i><i></i><i></i><i></i><span class="ln"></span></div><p class="any">${test ? "Test QR, do not pay" : "Scan &amp; pay with any UPI app"}</p><div class="logos">${["phonepe", "gpay", "paytm", "bharatpe", "anyupi"].map((a) => `<img src="/img/apps/${a}.svg" alt="">`).join("")}</div></div>${test ? `<div class="tbtn"><button type="button" class="go" data-t="paid">Mark paid</button><button type="button" class="go l" data-t="expired">Mark expired</button></div>` : `<a class="dl" href="${esc(o.qr)}?download=1" download="${esc(o.order_id)}.png"><span>${icon("down")}</span><div><b>Download QR</b><small>Open it from your gallery in a UPI app</small></div></a>`}<p class="wait"><i></i><span id="st">${o.manual ? "After you pay, the shop checks it and confirms here" : "Waiting for payment · updates automatically"}</span></p>`;
  body.querySelectorAll("[data-t]").forEach((b) => (b.onclick = async () => { try { take(await call(`/pay/${ref}/test`, { result: b.dataset.t })); } catch (e) { $("#st").textContent = e.message; } })); clock();
}
function clock() {
  clearInterval(tick); const f = () => { const el = $("#tm"); if (!el) return clearInterval(tick); const s = Math.max(0, Math.round((endAt - Date.now()) / 1000)); el.textContent = s ? `EXPIRES IN ${time(s)}` : "CHECKING"; el.parentElement.classList.toggle("low", s < 60); el.parentElement.querySelector(".b").style.strokeDashoffset = 56.5 * (1 - s / (o.total || 300)); if (!s && $("#st")) $("#st").textContent = "Time is over. Checking one last time."; }; f(); tick = setInterval(f, 1000);
}
function done() {
  view = "paid"; body.innerHTML = `<div class="end"><div class="ic">${icon("check")}</div><h2>Payment received</h2><p>${esc(o.brand.success || "Thank you. You can close this page now.")}</p><strong>${rs(o.amount)}</strong><div class="rows"><div><span>Order ID</span><b class="m">${esc(o.order_id)}</b></div>${o.utr ? `<div><span>UTR</span><b class="m">${esc(o.utr)}</b></div>` : ""}${o.paidAt ? `<div><span>Time</span><b>${esc(o.paidAt)}</b></div>` : ""}</div>${embed ? '<button type="button" class="go k" id="ok">Done</button>' : ""}</div>`; if (embed) $("#ok").onclick = () => tell("close");
}
function over() {
  view = "over"; body.innerHTML = `<div class="end no"><div class="ic">${icon("clock")}</div><h2>Time is over</h2><p>No payment was seen in 5 minutes. Do not pay this QR now. If you have already paid, keep this page open: a late payment can still be matched for 30 minutes.</p><div class="rows"><div><span>Order ID</span><b class="m">${esc(o.order_id)}</b></div></div>${kind === "link" ? '<button type="button" class="go" id="again">Try again</button>' : embed ? '<button type="button" class="go k" id="ok">Close</button>' : ""}</div>`; if ($("#again")) $("#again").onclick = () => location.reload(); if ($("#ok")) $("#ok").onclick = () => tell("close");
}
function take(n) {
  o = n; endAt = Date.now() + n.left * 1000; brand(n.brand); $("#testbar").hidden = n.mode !== "test"; amount(n.status === "PAID" ? "" : n.amount);
  if (n.status === "PAID") { if (view !== "paid") done(); } else if (n.status === "EXPIRED") { if (view !== "over") over(); } else if (!view) start(n);
  if (n.status !== "PENDING" && told !== n.status) { told = n.status; tell(n.status === "PAID" ? "success" : "expired"); }
  clearTimeout(poll); const late = n.status === "EXPIRED" && n.mode === "live"; if (n.status === "PENDING" || late) poll = setTimeout(load, late ? 10_000 : 2500);
}
let start = () => first();
async function load() { try { take(await call(`/pay/${ref}/data`)); } catch (e) { clearTimeout(poll); if (!o && e.status === 404) return stop(e.message); if ($("#st")) $("#st").textContent = "No connection. Trying again."; poll = setTimeout(load, 4000); } }
const stop = (t) => { amount(""); body.innerHTML = `<div class="end no"><div class="ic">${icon("x")}</div><h2>${esc(t)}</h2><p>Ask the shop for a new payment link.</p></div>`; };
document.addEventListener("visibilitychange", () => { if (!document.hidden && o && o.status !== "PAID") { clearTimeout(poll); load(); } });

function linkPage(l) {
  brand(l.brand); amount(l.amount); document.title = l.title; if (!l.active) return stop("This payment link is switched off");
  body.innerHTML = `<form novalidate><h2 class="lt">${esc(l.title)}</h2><p class="ln0">${esc(l.note)}</p>${l.amount ? "" : `<label class="f big"><span>Amount in rupees</span><input name="amount" inputmode="decimal" autocomplete="off" placeholder="${esc(l.min)}"></label>`}${l.askName ? '<label class="f"><span>Your name</span><input name="name" maxlength="60" autocomplete="name"></label>' : ""}${l.askPhone ? '<label class="f"><span>Your phone number</span><input name="phone" inputmode="tel" maxlength="16" autocomplete="tel"></label>' : ""}<p class="err" role="alert"></p><button class="go">Continue to pay ${icon("arrow")}</button></form>`;
  const f = $("form"); f.onsubmit = async (e) => { e.preventDefault(); const b = f.querySelector(".go"), er = f.querySelector(".err"); if (b.disabled) return; b.disabled = true; er.textContent = ""; try { const r = await call(`/l/${ref}/start`, { amount: f.elements.amount?.value, name: f.elements.name?.value ?? "", phone: f.elements.phone?.value ?? "" }); ref = r.token; start = qr; await load(); } catch (x) { er.textContent = x.message; b.disabled = false; } };
}
if (kind === "order") load();
else if (kind === "link") call(`/l/${ref}/data`).then(linkPage, (e) => stop(e.message));
else {
  // Preview in the dashboard: sample data, and only from our own page.
  addEventListener("message", (e) => {
    if (e.origin !== location.origin || !e.data?.preview) return; clearInterval(tick); const b = e.data.brand; if (b.logo && !/^\/(?:img|app)\//.test(b.logo)) b.logo = "";
    o = { order_id: "CLB7KQ2MX9RTA4P", status: "PENDING", mode: "test", amount: "499.37", asked: "499.00", customer: "Asha Verma", uri: "", qr: "/img/sample-qr.png", total: 300, brand: b, utr: "701512345678", paidAt: "" }; brand(b); endAt = Date.now() + 286_000;
    if (e.data.preview === "done") { amount(""); done(); } else if (e.data.preview === "link") { amount("499"); linkPage({ title: "Monthly membership", note: "Access for 30 days", amount: "499", brand: b, active: true, askName: true }); } else { amount(o.amount); qr(); }
    body.querySelectorAll("button,input,a").forEach((x) => { x.tabIndex = -1; x.style.pointerEvents = "none"; });
  });
}
