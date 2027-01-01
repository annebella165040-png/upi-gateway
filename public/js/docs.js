// Docs: one topic at a time, search, code colours, a live test box and the "Set up with AI" popup.
import { $, $$, S, api, copy, esc, icon, modal, work } from "./core.js";

function paint(c) {
  if (c.dataset.done) return; c.dataset.done = 1; const lang = c.dataset.lang, t = c.textContent;
  const re = lang === "html" ? /(&lt;!--[\s\S]*?--&gt;)|(&quot;[^&\n]*?&quot;)|(&lt;\/?[a-z]+)/g : /((?:^|(?<=\s))(?:#|\/\/)[^\n]*)|(&quot;(?:(?!&quot;)[^\n])*&quot;|&#39;(?:(?!&#39;)[^\n])*&#39;)|\b(const|let|import|from|async|await|function|return|if|while|do|def|print|pass|echo|exit|curl|new|true|false|null)\b|\b(\d+(?:\.\d+)?)\b/g;
  c.innerHTML = esc(t).replace(re, (m, a, b, k, n) => (a ? `<span class="c">${a}</span>` : b ? `<span class="s">${b}</span>` : k ? `<span class="k">${k}</span>` : n ? `<span class="n">${n}</span>` : m));
}
let ready = false;
function open(id, push) {
  const s = $("#doc-" + CSS.escape(id)) || $(".ds"); id = s.id.slice(4);
  $$(".ds").forEach((x) => (x.hidden = x !== s)); $$("#docNav a").forEach((a) => a.classList.toggle("on", a.dataset.doc === id)); $("#docPick").value = id; $$("code[data-lang]", s).forEach(paint);
  if (push) { history.pushState({}, "", `/?v=docs&s=${id}`); const y = $(".dwrap").getBoundingClientRect().top + scrollY - (innerWidth <= 900 ? 68 : 20); if (scrollY > y) scrollTo(0, y); }
  if (id === "try-it") tryIt();
}
export function docs(_el, { params }) {
  if (!ready) {
    ready = true;
    $("#v-docs").addEventListener("click", (e) => {
      const a = e.target.closest("[data-doc]"); if (a && !e.ctrlKey && !e.metaKey) { e.preventDefault(); return open(a.dataset.doc, true); }
      const tab = e.target.closest("[role=tab]"); if (tab) { const box = tab.closest("[data-tabs]"), i = $$("[role=tab]", box).indexOf(tab); $$("[role=tab]", box).forEach((b, j) => b.setAttribute("aria-selected", i === j)); $$("[role=tabpanel]", box).forEach((p, j) => (p.hidden = i !== j)); }
    });
    $("#docPick").onchange = (e) => open(e.target.value, true);
    const texts = new Map($$(".ds").map((s) => [s.id.slice(4), s.textContent.toLowerCase()]));
    $("#docSearch").oninput = (e) => { const q = e.target.value.trim().toLowerCase(); $$("#docNav a").forEach((a) => (a.hidden = Boolean(q) && !a.textContent.toLowerCase().includes(q) && !texts.get(a.dataset.doc)?.includes(q))); $$("#docNav .dg").forEach((g) => { let n = g.nextElementSibling, any = false; while (n && !n.classList.contains("dg")) { any ||= !n.hidden; n = n.nextElementSibling; } g.hidden = !any; }); };
    $("#docSearch").onkeydown = (e) => { if (e.key === "Enter") $$("#docNav a").find((a) => !a.hidden)?.click(); };
  }
  open(params.get("s") || "quick-start", false);
}
async function tryIt() {
  const box = $("#tryit"); if (!S.me.user) { box.innerHTML = `<div class="gate"><span>${icon("lock")}</span><h3>Login to use your test key</h3><p>Your test key is made for you when you sign up.</p><a class="btn red" href="/?v=login">Login / Sign up</a></div>`; return; }
  const { key } = await api("/sandbox");
  box.innerHTML = `<form class="box"><div class="box-b"><div class="g2"><label class="f"><span>Amount in rupees</span><input class="in" name="amount" value="10" inputmode="decimal"></label><label class="f"><span>Result</span><select class="in" name="r"><option value="paid">Paid after 5 seconds</option><option value="expired">Expired after 5 seconds</option><option value="">Wait for me</option></select></label></div><div class="row"><button class="btn red">Create test QR</button><button type="button" class="btn line" data-check disabled>Verify it</button></div></div></form><div class="code"><div class="code-h"><span>Answer</span></div><pre><code>Press "Create test QR".</code></pre></div>`;
  const out = $("pre code", box), f = $("form", box), check = $("[data-check]", box); let id = "";
  const call = async (p, body) => { const r = await fetch("/api/v1/" + p, { method: body ? "POST" : "GET", headers: { "X-API-Key": key, "Content-Type": "application/json" }, body: body && JSON.stringify(body) }); const j = await r.json(); out.textContent = JSON.stringify(j, null, 2); out.dataset.lang = "json"; delete out.dataset.done; paint(out); return j; };
  f.onsubmit = (e) => { e.preventDefault(); work($(".btn.red", f), async () => { const j = await call("create-qr", { amount: f.amount.value, test_result: f.r.value }); id = j.data?.order_id || ""; check.disabled = !id; }); };
  check.onclick = () => work(check, () => call("verify?order_id=" + id));
}
export function aiHelp() {
  const stacks = ["PHP website", "WordPress / WooCommerce", "Node.js", "Python", "Telegram bot"]; let st = stacks[0];
  const prompt = () => `Read the API docs at ${location.origin}/docs.md and write a complete, ready-to-use UPI payment integration for: ${st}.\nRules: keep the API key in an environment variable, call the API only from the server, show the exact "amount" from create-qr to the customer, deliver only when the server sees status PAID with mode live, deliver once per order_id, and check the webhook signature. Ask me for my file structure if you need it.`;
  const m = modal({ title: "Set up with AI", sub: "Pick what you have. The AI gets our docs.", body: `<div class="chips" style="margin-bottom:16px">${stacks.map((s, i) => `<button type="button" class="chip" aria-pressed="${!i}">${s}</button>`).join("")}</div><div class="stack" style="gap:10px"><a class="btn ink full" data-o="https://chatgpt.com/?q=" target="_blank" rel="noopener">Open ChatGPT ${icon("arrow")}</a><a class="btn ink full" data-o="https://claude.ai/new?q=" target="_blank" rel="noopener">Open Claude ${icon("arrow")}</a><button type="button" class="btn line full" data-cp>${icon("copy")}Copy prompt</button></div><p class="hint" style="margin-top:14px">Never paste your real API key into an AI chat. Use your test key while you build.</p>` });
  const set = () => $$("[data-o]", m.el).forEach((a) => (a.href = a.dataset.o + encodeURIComponent(prompt()))); set();
  $$(".chip", m.el).forEach((b) => (b.onclick = () => { st = b.textContent; $$(".chip", m.el).forEach((x) => x.setAttribute("aria-pressed", x === b)); set(); }));
  $("[data-cp]", m.el).onclick = (e) => copy(prompt(), e.currentTarget);
}
