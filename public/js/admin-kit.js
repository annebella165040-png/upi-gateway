// Shared by the owner's pages: rows, a searchable list, downloads and small forms.
import { $, $$, api, appImg, ago, esc, icon, money, plural, toast, work } from "./core.js";

export const KIND = { PAID: "ok", PENDING: "wait", EXPIRED: "off" }, WORD = { PAID: "Paid", PENDING: "Waiting", EXPIRED: "Expired" };
export const pill = (s) => `<span class="pill ${KIND[s] || "off"}">${WORD[s] || esc(s)}</span>`;
export const img = (app) => appImg(app === "sandbox" ? "anyupi" : app);
export const personUrl = (id) => `/?v=admin&t=users&id=${id}`;
export const to = (t, text, more = "", cls = "txt") => `<a class="${cls}" href="/?v=admin&t=${t}${more}" data-v="admin">${text}</a>`;
export const orderRow = (o) => `<button type="button" class="tx" data-o="${esc(o.id)}">${img(o.app)}<div><b>${esc(o.owner || o.appName)}${o.purpose ? ` <span class="pill">${o.purpose === "plan" ? "Plan sale" : "Wallet"}</span>` : ""}</b><small>${esc(o.id)}${o.email ? " · " + esc(o.email) : ""}${o.utr ? " · UTR " + esc(o.utr) : ""}</small></div><div class="amt ${o.status === "PAID" ? "" : "dim"}"><b>${money(o.amount)}</b><small>${ago(o.at)}</small></div>${pill(o.status)}</button>`;
export const pager = (d) => (d.pages > 1 ? `<div class="pager2"><button type="button" class="btn line sm" data-pg="-1"${d.page <= 1 ? " disabled" : ""}>Previous</button>Page ${d.page} of ${d.pages}<button type="button" class="btn line sm" data-pg="1"${d.page >= d.pages ? " disabled" : ""}>Next</button></div>` : "");
export const facts = (rows) => `<div class="sum">${rows.filter((r) => r && r[1] !== "" && r[1] !== null && r[1] !== undefined).map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join("")}</div>`;
export const figures = (rows) => `<div class="summary" style="grid-template-columns:repeat(${rows.length},1fr)">${rows.map(([a, b, c]) => `<div><small>${a}</small><b>${b}</b>${c ? `<span>${c}</span>` : ""}</div>`).join("")}</div>`;
export const none = (title, text = "") => `<div class="empty"><b>${title}</b>${text}</div>`;
export const sw = (name, text, on, small = "") => `<label class="sw"><span>${text}${small ? `<small>${small}</small>` : ""}</span><input type="checkbox" name="${name}"${on ? " checked" : ""}></label>`;
export const field = (name, label, value = "", more = "", small = "") => `<label class="f"><span>${label}</span><input class="in" name="${name}" value="${esc(value)}" ${more}>${small ? `<small>${small}</small>` : ""}</label>`;
export const pick = (name, label, items, value) => `<label class="f"><span>${label}</span><select class="in" name="${name}">${items.map(([k, t]) => `<option value="${esc(k)}"${String(k) === String(value ?? "") ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>`;
export const weakNote = () => `<div class="notice warn" style="margin-bottom:16px">${icon("lock")}<span><b>Set a better admin password first.</b> This page can hand over the whole website, so it opens only with a password of 8 or more characters that is hard to guess. <a href="/?v=account" data-v="account">Open Account</a></span></div>`;
export const size = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

/** Sends a small change, says so, and draws the page again. */
export const act = (btn, path, data, msg, then) => work(btn, async () => { await api("/admin" + path, data); toast(msg); setTimeout(then); });
/** A form that saves to the server. */
export const save = (f, path, read, msg, then) => { f.onsubmit = (e) => { e.preventDefault(); work($("button:not([type=button])", f), async () => { const r = await api("/admin" + path, read()); toast(msg); if (then) setTimeout(() => then(r)); }, $(".err", f)); }; };
export const download = (btn, path, name) => work(btn, async () => {
  const r = await fetch("/app/admin" + path); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "The file could not be made.");
  const a = document.createElement("a"); a.href = URL.createObjectURL(await r.blob()); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
});

/** A searchable list with filters and pages. Filters are kept in the address, so the Back button works. */
export async function lister(box, c, { t, path = "/" + t, find, filters = [], tools = "", top, row, empty = none("Nothing found", "Try another word or filter."), click }) {
  const at = { q: c.params.get("q") || "" }; let d, page = 1, timer, turn = 0;
  for (const f of filters) { const v = c.params.get(f.key) ?? ""; at[f.key] = f.items.some((i) => i[0] === v) ? v : f.items[0][0]; }
  const chips = (f) => `<div class="chips" role="group" aria-label="${f.name}">${f.items.map(([k, x]) => `<button type="button" class="chip" data-f="${f.key}" data-k="${k}" aria-pressed="${k === at[f.key]}">${x}</button>`).join("")}</div>`;
  const list = (f) => `<select class="in" data-f="${f.key}" aria-label="${f.name}">${f.items.map(([k, x]) => `<option value="${k}"${k === at[f.key] ? " selected" : ""}>${esc(x)}</option>`).join("")}</select>`;
  box.innerHTML = `${filters.filter((f) => !f.list).map(chips).join("")}<div class="tools"><label class="dsearch">${icon("search")}<input type="search" placeholder="${find}" aria-label="${find}" value="${esc(at.q)}"></label>${filters.filter((f) => f.list).map(list).join("")}${tools}</div><div data-top></div><div class="box" data-l><div class="sk"></div></div>`;
  const query = () => new URLSearchParams(Object.entries(at).filter(([, v]) => v));
  const load = async () => {
    const my = ++turn, q = query(); if (!c.gone()) history.replaceState({}, "", `/?v=admin&t=${t}${q.size ? "&" + q : ""}`); q.set("page", page);
    d = await api(`/admin${path}?${q}`); if (c.gone() || my !== turn) return;
    if (top) $("[data-top]", box).innerHTML = top(d); $("[data-l]", box).innerHTML = (d.rows.map(row).join("") || empty) + pager(d);
  };
  const run = () => load().catch((e) => toast(e.message, true));
  $("input[type=search]", box).oninput = (e) => { clearTimeout(timer); timer = setTimeout(() => { at.q = e.target.value.trim(); page = 1; run(); }, 300); }; c.onEnd(() => clearTimeout(timer));
  $$("select[data-f]", box).forEach((s) => (s.onchange = () => { at[s.dataset.f] = s.value; page = 1; run(); }));
  box.onclick = (e) => {
    const f = e.target.closest("button[data-f]"), g = e.target.closest("[data-pg]");
    if (f) { at[f.dataset.f] = f.dataset.k; page = 1; $$(`button[data-f="${f.dataset.f}"]`, box).forEach((x) => x.setAttribute("aria-pressed", x === f)); return run(); }
    if (g) { page += Number(g.dataset.pg); return run().then(() => $("[data-l]", box).scrollIntoView({ block: "nearest" })); }
    click?.(e, d, run, query);
  };
  await load();
}
export { plural };
