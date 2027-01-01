// Opens the right view, keeps the menu in step, and loads each view's code only when it is needed.
import { $, $$, S, api, copy, esc, icon, modal, toast, openCheckout } from "./core.js";
import "./install.js";

const VIEWS = {
  home: ["./home.js", "Home"], dashboard: ["./dash.js", "Dashboard", 1], transactions: ["./dash.js", "Transactions", 1], wallet: ["./money.js", "Wallet", 1], paypage: ["./design.js", "Payment Page", 1], qrbrand: ["./design.js", "QR Branding", 1],
  apps: ["./apps.js", "Connect Apps"], webhook: ["./tools.js", "Webhook", 1], sandbox: ["./tools.js", "Sandbox", 1], docs: ["./docs.js", "API Docs"], setup: ["./help.js", "Setup Service"], plan: ["./money.js", "My Plan", 1], pricing: ["./money.js", "Pricing"],
  referral: ["./money.js", "Referral Program", 1], account: ["./account.js", "Account", 1], feedback: ["./help.js", "Feedback"], changelog: ["./help.js", "Changelog"], admin: ["./admin.js", "Admin", 1],
};
const GATE = { dashboard: "Your payments, charts and limits", transactions: "Every payment, with its order ID", wallet: "Plan money and referral rewards", paypage: "Your own checkout design and payment links", qrbrand: "Your logo in the middle of every QR", webhook: "Get a message on your server for every payment", sandbox: "Try the full flow without real money", plan: "Your plan and this month's use", referral: "Invite people and earn", account: "Your profile, keys and security", admin: "Owner's page" };
let leave = null, current = "", turn = 0;
const siteName = $(".side .brand b").textContent;

export async function go(view, { push = true, params = {} } = {}) {
  if (!VIEWS[view]) view = "home";
  const my = ++turn, [file, title, priv] = VIEWS[view], el = $("#v-" + view);
  leave?.(); leave = null; closeMenu();
  if (push) { const q = new URLSearchParams({ v: view, ...params }); history.pushState({}, "", view === "home" ? "/" : "/?" + q); }
  document.title = view === "home" ? siteName : `${title} · ${siteName}`;
  const sub = view === "admin" ? new URLSearchParams(location.search).get("t") || "overview" : "";
  const mark = () => $$(".nav a,.tabbar a").forEach((a) => { const on = a.dataset.v === view && (!a.dataset.t || a.dataset.t === sub); a.classList.toggle("on", on); on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"); }); mark();
  const here = view + sub + (sub && new URLSearchParams(location.search).get("id") || ""), same = current === here; current = here; document.body.dataset.view = view;
  if (priv && !S.me.user) {
    el.innerHTML = `<div class="ph1"><h1>${view === "wallet" ? esc(S.me.site.name) + " Wallet" : title}</h1><p>${GATE[view]}</p></div><div class="gate"><span>${icon("lock")}</span><h3>Login to see this page</h3><p>You can read the API docs and see all apps without an account.</p><div class="row"><a class="btn red" href="/?v=login">Login / Sign up</a><a class="btn line" href="/?v=docs" data-v="docs">View API Docs</a></div></div>`;
    return show(el, same, push);
  }
  if (view === "admin" && !S.me.user.admin) return go("dashboard", { push: false });
  if (!el.firstElementChild) el.innerHTML = '<div class="sk"></div>';
  show(el, same, push);
  try { const m = await import(file); if (my !== turn) return; leave = (await m[view](el, { params: new URLSearchParams(location.search), stale: () => my !== turn, mark })) || null; if (my !== turn) { leave?.(); } }
  catch (e) { if (my !== turn) return; console.error(e); if (e.status === 401) { S.me.user = null; document.body.dataset.in = "out"; return go(view, { push: false }); } el.innerHTML = `<div class="box empty"><b>This page could not be opened</b>${esc(e.message)}<br><button type="button" class="btn line" data-again>Try again</button></div>`; $("[data-again]", el).onclick = () => go(view, { push: false }); }
}
function show(el, same, push) { $$(".view").forEach((v) => v.classList.toggle("on", v === el)); document.body.classList.add("ready"); if (!same && push) { scrollTo(0, 0); $("#main").focus({ preventScroll: true }); } }
S.go = go;
S.refresh = async () => { S.me = await api("/me"); paintSite(); };

// Menu
const menuBtn = $("#menuBtn");
const closeMenu = () => { document.body.classList.remove("menu"); menuBtn.setAttribute("aria-expanded", "false"); };
menuBtn.onclick = () => { const on = document.body.classList.toggle("menu"); menuBtn.setAttribute("aria-expanded", on); if (on) $$(".nav a").find((a) => a.offsetParent)?.focus({ preventScroll: true }); };
$("#adminTabs").onclick = (e) => { if (e.target.closest("[data-menu]")) menuBtn.onclick(); };
$("#veil").onclick = closeMenu;
addEventListener("keydown", (e) => e.key === "Escape" && closeMenu());

// One click handler for links and small buttons everywhere.
document.addEventListener("click", (e) => {
  const t = e.target.closest("a,button"); if (!t) return;
  if (t.dataset.copy !== undefined) { e.preventDefault(); return copy(t.dataset.copy || t.closest(".code")?.querySelector("code").textContent || "", t); }
  if (t.dataset.show !== undefined) { const c = t.parentElement.querySelector("code"), on = c.dataset.open === "1"; if (!c.dataset.mask) c.dataset.mask = c.textContent; c.textContent = on ? c.dataset.mask : c.dataset.real; c.dataset.open = on ? "" : "1"; return; }
  if (t.dataset.themeBtn !== undefined) return theme(!document.documentElement.classList.contains("dk"));
  if (t.dataset.demo !== undefined) return demo(t);
  if (t.dataset.start !== undefined && S.me?.user) { e.preventDefault(); return go("apps"); }
  if (t.dataset.ai !== undefined) return import("./docs.js").then((m) => m.aiHelp());
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  if (t.dataset.v && t.tagName === "A" && S.me) { e.preventDefault(); document.querySelector("dialog[open]")?.close(); go(t.dataset.v, { params: Object.fromEntries([...new URL(t.href).searchParams].filter(([k]) => k !== "v")) }); }
});
addEventListener("popstate", () => go(new URLSearchParams(location.search).get("v") || "home", { push: false }));

function theme(dark) {
  document.documentElement.classList.toggle("dk", dark); try { localStorage.setItem("theme", dark ? "dark" : "light"); } catch { /* private mode */ }
  $$("[data-theme-btn] use").forEach((u) => u.setAttribute("href", dark ? "#i-sun" : "#i-moon")); $("meta[name=theme-color]").content = dark ? "#0c1019" : "#ffffff";
}
async function demo(btn) {
  if (btn.disabled) return; btn.disabled = true;
  try { const r = await api("/demo", {}); openCheckout({ payment_url: `${location.origin}/pay/${r.token}` }); }
  catch (e) { toast(e.message, true); } finally { btn.disabled = false; }
}
const handle = (u) => { try { const p = new URL(u).pathname.split("/").filter(Boolean)[0] || ""; return /^\d{8,15}$/.test(p) ? "+" + p : p && "@" + p.replace(/^@/, ""); } catch { return ""; } };
function contacts() { const s = S.me.site; return [["telegram", "Telegram", s.telegram, handle(s.telegram)], ["whatsapp", "WhatsApp", s.whatsapp, handle(s.whatsapp)], ["instagram", "Instagram", s.instagram, handle(s.instagram)], ["mail", "Email", s.email && "mailto:" + s.email, s.email]].filter((c) => c[2]); }
function paintSite() {
  const s = S.me.site, u = S.me.user; document.body.dataset.in = u ? "in" : "out"; document.body.dataset.admin = u?.admin ? "yes" : "";
  $("#soc").innerHTML = ["telegram", "youtube", "instagram", "whatsapp"].filter((k) => s[k]).map((k) => `<a href="${esc(s[k])}" target="_blank" rel="noopener" aria-label="${k}"><svg class="i"><use href="#s-${k}"/></svg></a>`).join("");
  $("#footHelp").innerHTML = contacts().map(([, n, h]) => `<a href="${esc(h)}" target="_blank" rel="noopener">${n}</a>`).join("");
  paintNotices(); $("#fab").hidden = !contacts().length; $$("[data-appcount]").forEach((x) => (x.textContent = S.me.apps.filter((a) => a.id !== "anyupi").length));
}
$("#fab").onclick = () => modal({ title: "Need help?", sub: "Choose how you want to talk to us", body: `<div class="box soft">${contacts().map(([k, n, h, who]) => `<a class="lrow" href="${esc(h)}" target="_blank" rel="noopener"><svg class="i"><use href="#${k === "mail" ? "i-mail" : "s-" + k}"/></svg><div><b>${n}</b><small>${esc(who)}</small></div>${icon("chev")}</a>`).join("")}<a class="lrow" href="/?v=feedback" data-v="feedback">${icon("msg")}<div><b>Write to us here</b></div>${icon("chev")}</a></div>` });
$("#logoutBtn").onclick = async () => { await api("/logout", {}).catch(() => {}); location.href = "/"; };

// Notices from the owner: lines on top of every page, and popups that are shown once.
const seen = () => { try { return JSON.parse(localStorage.getItem("seen-notices") || "[]"); } catch { return []; } };
const see = (n) => { try { localStorage.setItem("seen-notices", JSON.stringify([...new Set([...seen(), n.id])].slice(-60))); } catch { /* private mode */ } };
const more = (n, cls) => (n.link ? `<a${cls ? ` class="${cls}"` : ""} href="${esc(n.link)}"${n.link.startsWith("/?v=") ? ` data-v="${esc(n.link.slice(4))}"` : ' target="_blank" rel="noopener"'}>${esc(n.button || "Open")}</a>` : "");
function paintNotices() {
  const old = seen(), m = S.me.site.maintenance;
  $("#bar").innerHTML = (m ? `<div class="notice warn">${icon("alert")}<span>${esc(m)}</span></div>` : "") + (S.me.notices || []).filter((n) => !n.popup && !old.includes(n.id)).map((n) => `<div class="notice red">${icon("spark")}<span><b>${esc(n.title)}</b> ${esc(n.body)} ${more(n)}</span><button type="button" class="ic" data-seen="${n.id}" aria-label="Hide this notice">${icon("x")}</button></div>`).join("");
}
$("#bar").onclick = (e) => { const b = e.target.closest("[data-seen]"); if (b) { see({ id: Number(b.dataset.seen) }); paintNotices(); } };
function announce() {
  const old = seen(), n = (S.me.notices || []).find((x) => x.popup && !old.includes(x.id)); if (!n || current.startsWith("admin")) return; see(n);
  modal({ title: n.title, body: `<p style="font-size:13px;line-height:1.7;white-space:pre-line">${esc(n.body)}</p><div class="df" style="margin-top:18px"><button type="button" class="btn line" data-close>Close</button>${more(n, "btn red")}</div>` });
}

theme(document.documentElement.classList.contains("dk"));
try {
  const q = new URLSearchParams(location.search), ref = q.get("ref"); if (ref && /^[A-Za-z0-9]{4,12}$/.test(ref)) try { localStorage.setItem("ref", ref); } catch { /* private mode */ }
  await S.refresh(); await go(q.get("v") || "home", { push: false }); announce();
} catch (e) { document.body.classList.add("ready"); $("#v-home").classList.add("on"); toast(e.message, true); }
