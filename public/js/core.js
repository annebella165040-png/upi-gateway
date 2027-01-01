// Shared helpers: data calls, popups, messages, copying, formatting.
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const icon = (n, c = "") => `<svg class="i ${c}"><use href="#i-${n}"/></svg>`;
export const S = { me: null };

export async function api(path, body) {
  let r;
  try { r = await fetch("/app" + path, body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json", "X-App": "colombus" }, body: JSON.stringify(body) }); }
  catch { throw new Error("No internet connection. Check it and try again."); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || "Something went wrong. Please try again."), { code: j.code, status: r.status });
  return j;
}

const inr = (paise, d) => "₹" + (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d });
export const money = (paise) => inr(paise, 2);
export const moneyShort = (paise) => inr(paise, paise % 100 ? 2 : 0);
export const plural = (n, w) => `${n.toLocaleString("en-IN")} ${w}${n === 1 ? "" : "s"}`;
export function ago(ms) {
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return "just now"; if (s < 3600) return `${Math.floor(s / 60)} min ago`; if (s < 86400) return `${Math.floor(s / 3600)} h ago`; if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return date(ms);
}
export const date = (ms) => new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
export const dateTime = (ms) => new Date(ms).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });

const toasts = $("#toasts");
export function toast(text, bad = false) {
  const t = document.createElement("div"); t.className = "toast" + (bad ? " bad" : ""); t.innerHTML = icon(bad ? "alert" : "check") + `<span>${esc(text)}</span>`;
  // Shown above an open popup too.
  if (toasts.showPopover) { toasts.popover = "manual"; try { toasts.hidePopover(); } catch { /* not open */ } toasts.showPopover(); }
  toasts.append(t);
  setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 350); }, bad ? 5200 : 2800);
}
export async function copy(text, btn) {
  try { await navigator.clipboard.writeText(text); }
  catch { const a = document.createElement("textarea"); a.value = text; (document.querySelector("dialog[open]") || document.body).append(a); a.select(); document.execCommand("copy"); a.remove(); }
  if (btn && !btn.dataset.was) { btn.dataset.was = btn.innerHTML; btn.innerHTML = btn.textContent.trim() ? "Copied" : icon("check"); setTimeout(() => { btn.innerHTML = btn.dataset.was; delete btn.dataset.was; }, 1400); } else toast("Copied");
}

// Popup. Returns { el, close }. `onClose` runs once.
export function modal({ title, sub = "", img = "/img/logo.svg", body, wide = false, onClose }) {
  const d = document.createElement("dialog"); if (wide) d.className = "wide"; d.setAttribute("aria-label", title);
  d.innerHTML = `<div class="dh">${img ? `<img src="${esc(img)}" alt="">` : ""}<div><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</div><button type="button" class="ic" data-close aria-label="Close">${icon("x")}</button></div><div class="db">${body}</div>`;
  document.body.append(d); d.showModal();
  const close = () => d.open && d.close();
  d.addEventListener("close", () => { d.remove(); onClose?.(); }, { once: true });
  let down = null; d.addEventListener("pointerdown", (e) => { down = e.target; });
  d.addEventListener("click", (e) => { if ((e.target === d && down === d) || e.target.closest("[data-close]")) close(); });
  return { el: d, close };
}
export function ask({ title, text, yes = "Yes", danger = false }) {
  return new Promise((done) => {
    let v = false; const m = modal({ title, body: `<p class="hint" style="font-size:13px;margin-bottom:18px">${esc(text)}</p><div class="df"><button type="button" class="btn line" data-close>Cancel</button><button type="button" class="btn ${danger ? "bad" : "red"}" data-yes>${esc(yes)}</button></div>`, onClose: () => done(v) });
    $("[data-yes]", m.el).onclick = () => { v = true; m.close(); };
  });
}
// Runs a button's work: shows a spinner, stops double clicks, shows the error.
export async function work(btn, fn, errBox) {
  if (btn.disabled) return; const html = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<i class="spin"></i>' + (btn.textContent.trim() ? "Please wait" : ""); if (errBox) errBox.textContent = "";
  try { return await fn(); }
  catch (e) { if (errBox) { errBox.textContent = e.message; errBox.scrollIntoView({ block: "nearest" }); } else toast(e.message, true); }
  finally { if (btn.isConnected) { btn.disabled = false; btn.innerHTML = html; } }
}
export const form = (f) => { const o = {}; for (const el of f.elements) if (el.name) o[el.name] = el.type === "checkbox" ? el.checked : el.type === "radio" ? (el.checked ? el.value : o[el.name]) : el.value; return o; };
export const head = (h, p) => `<div class="ph1"><h1>${h}</h1><p>${p}</p></div>`;
export const keybox = (text, hidden = "") => `<div class="keybox"><code${hidden ? ` data-real="${esc(text)}"` : ""}>${esc(hidden || text)}</code>${hidden ? `<button type="button" data-show aria-label="Show or hide">${icon("eye")}</button>` : ""}<button type="button" data-copy="${esc(text)}" aria-label="Copy">Copy</button></div>`;
export const appImg = (id) => `<img src="/img/apps/${esc(id)}.svg" alt="" width="36" height="36">`;
export const STATUS = { live: ["ok", "Connected"], waiting: ["wait", "Waiting for first alert"], error: ["bad", "Needs attention"], off: ["off", "Switched off"] };
export const statusPill = (c) => { const [k, t] = c.method === "manual" && c.status === "live" ? ["off", "Manual approval"] : STATUS[c.status]; return `<span class="pill ${k}">${t}</span>`; };
export const readFile = (f) => new Promise((ok, no) => { if (f.size > 2 * 1024 * 1024) return no(new Error("The picture must be 2 MB or smaller.")); const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error("This picture could not be read.")); r.readAsDataURL(f); });

let sdk;
export async function openCheckout(opt) {
  if (!window.ColombusPay) await (sdk ||= new Promise((ok, no) => { const s = document.createElement("script"); s.src = "/checkout.js"; s.onload = ok; s.onerror = no; document.head.append(s); }));
  window.ColombusPay.open(opt);
}
