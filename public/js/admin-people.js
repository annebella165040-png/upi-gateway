// People and one person's page, requests, connected apps, the app list and webhooks.
import { $, $$, S, api, appImg, ago, ask, date, dateTime, esc, form, icon, keybox, modal, money, plural, statusPill, toast, work } from "./core.js";
import { act, download, facts, img, lister, none, orderRow, personUrl, pick, save } from "./admin-kit.js";
import { order } from "./admin-money.js";
import { logRow } from "./admin-system.js";

export function users(box, c) {
  const id = Number(c.params.get("id")); if (id) return person(box, c, id);
  return lister(box, c, {
    t: "users", find: "Name, email or phone", tools: `<button type="button" class="btn line sm" data-csv>${icon("receipt")}Excel file</button>`, empty: none("Nobody found", "Try another word or filter."),
    filters: [{ key: "f", name: "Show", items: [["", "Everyone"], ["paid", "Paid plan"], ["free", "Free plan"], ["ending", "Ends in 7 days"], ["new", "New this week"], ["blocked", "Blocked"]] }],
    top: (d) => `<p class="hint" style="margin:0 2px 10px">${d.count === 1 ? "1 person" : d.count.toLocaleString("en-IN") + " people"}</p>`,
    row: (u) => `<a class="lrow" href="${personUrl(u.id)}" data-v="admin">${icon("user")}<div><b>${esc(u.name)}${u.admin ? ' <span class="pill">Admin</span>' : ""}${u.blocked ? ' <span class="pill bad">Blocked</span>' : ""}</b><small>${esc(u.email)} · ${plural(u.apps, "app")} · ${money(u.paid)} received</small></div><span class="pill ${u.plan === "Free" ? "off" : "ok"}">${esc(u.plan)}</span>${icon("chev")}</a>`,
    click: (e) => { const x = e.target.closest("[data-csv]"); if (x) download(x, "/export/people.csv", `people-${new Date().toISOString().slice(0, 10)}.csv`); },
  });
}
async function person(box, c, id) {
  const d = await api("/admin/users/" + id), u = d.user; if (c.gone()) return; $("h1", box.parentElement).textContent = u.name; $(".ph1 p", box.parentElement).textContent = u.email;
  const again = () => c.open(), days = d.plan.until ? Math.max(1, Math.ceil((d.plan.until - Date.now()) / 86400_000)) : 30;
  box.innerHTML = `<div class="row" style="margin-bottom:14px"><a class="btn line sm" href="/?v=admin&t=users" data-v="admin">All people</a>${u.admin ? '<span class="pill">Admin</span>' : ""}${u.blocked ? '<span class="pill bad">Blocked</span>' : ""}</div>`
    + `<div class="stats">${[["Received in total", money(d.paid.s), plural(d.paid.n, "payment")], ["This month", money(d.month.s), plural(d.month.n, "payment")], ["Plan", esc(d.plan.name), d.plan.until ? "until " + date(d.plan.until) : "No end date"], ["Requests this month", d.used.toLocaleString("en-IN"), d.plan.requests ? `of ${d.plan.requests.toLocaleString("en-IN")}` : "No limit"]].map(([a, b, x]) => `<div class="stat"><small>${a}</small><strong>${b}</strong><span>${x}</span></div>`).join("")}</div>`
    + `<div class="two" style="margin-top:16px"><div class="stack" style="gap:16px"><section class="box"><div class="box-h"><h2>Connected apps</h2></div>${d.connections.map(connRow).join("") || none("No app connected yet")}</section>
      <section class="box"><div class="box-h"><h2>Latest orders</h2><a class="txt" href="/?v=admin&t=orders&q=${encodeURIComponent(u.email)}" data-v="admin">See all</a></div>${d.orders.map(orderRow).join("") || none("No orders yet")}</section>
      <section class="box"><div class="box-h"><h2>Wallet</h2><small>${money(d.credit)} added money, ${money(d.earning)} rewards</small></div>${d.ledger.map((l) => `<div class="tx"><div><b>${esc(l.note || l.kind)}</b><small>${dateTime(l.created_at)}</small></div><div class="amt ${l.amount > 0 ? "" : "dim"}"><b>${l.amount > 0 ? "+" : ""}${money(l.amount)}</b></div></div>`).join("") || none("No wallet lines yet")}</section>
      <section class="box"><div class="box-h"><h2>Activity</h2></div>${d.log.map((l) => logRow({ ...l, uid: null, name: "" })).join("") || none("Nothing yet")}</section></div>
    <div class="stack" style="gap:16px"><section class="box"><div class="box-h"><h2>Account</h2></div>${facts([["Phone", esc(u.phone)], ["Joined", date(u.created)], ["Last login", u.login ? ago(u.login) : "Never"], ["Logs in with", [u.password && "password", u.google && "Google"].filter(Boolean).join(" and ")], ["Devices logged in", d.devices], ["Invited by", u.by ? `<a class="txt" href="${personUrl(u.by.id)}" data-v="admin">${esc(u.by.name)}</a>` : ""], ["Invited", d.invited ? plural(d.invited, "person").replace("persons", "people") : ""], ["Payment links", d.links || ""], ["Webhook", d.webhook ? `${esc(d.webhook.host)}${d.webhook.on ? "" : " (off)"}` : ""], ["Orders not paid", d.ended || ""]]).replace('class="sum"', 'class="sum flat"')}</section>
      <form class="box" id="pf"><div class="box-h"><h2>Plan</h2></div><div class="box-b"><div class="g2">${pick("plan", "Plan", S.me.plans.map((p) => [p.id, p.name]), d.plan.id)}<label class="f"><span>Days from today</span><input class="in" name="days" inputmode="numeric" value="${days}"></label></div><p class="err" role="alert"></p><button class="btn line full">Set plan</button></div></form>
      <form class="box" id="cf"><div class="box-h"><h2>Change the wallet</h2></div><div class="box-b"><div class="g2"><label class="f"><span>Amount, ₹</span><input class="in" name="amount" placeholder="100 or -50" required></label><label class="f"><span>Reason</span><input class="in" name="note" maxlength="80" placeholder="The person sees this"></label></div><p class="err" role="alert"></p><button class="btn line full">Change wallet</button></div></form>
      <form class="box" id="nf"><div class="box-h"><h2>Your private note</h2></div><div class="box-b"><label class="f"><textarea class="in" name="note" maxlength="2000" aria-label="Private note" placeholder="Only admins see this" style="min-height:84px">${esc(d.note)}</textarea></label><p class="err" role="alert"></p><button class="btn line full">Save note</button></div></form>
      <section class="box"><div class="box-h"><h2>Help or stop this account</h2></div><button type="button" class="lrow" data-so>${icon("logout")}<div><b>Log out everywhere</b><small>Ends every open session. The password stays.</small></div></button>${u.admin ? "" : `<button type="button" class="lrow" data-rl>${icon("lock")}<div><b>Make a password link</b><small>For someone who forgot it. Works once, for 1 hour.</small></div></button><button type="button" class="lrow bad" data-bl>${icon("shield")}<div><b>${u.blocked ? "Unblock this account" : "Block this account"}</b><small>${u.blocked ? "They can log in again and their keys work." : "Logs them out and stops their API keys."}</small></div></button>`}</section></div></div>`;
  save($("#pf", box), `/users/${id}/plan`, () => form($("#pf", box)), "Plan saved", again); save($("#cf", box), `/users/${id}/credit`, () => form($("#cf", box)), "Wallet changed", again); save($("#nf", box), `/users/${id}/note`, () => form($("#nf", box)), "Note saved");
  box.onclick = async (e) => {
    const b = e.target.closest("button"); if (!b) return; if (b.dataset.o) return order(b.dataset.o); if (conn(b, again)) return;
    if (b.dataset.so !== undefined) act(b, `/users/${id}/signout`, {}, "Logged out everywhere", again);
    if (b.dataset.rl !== undefined && (await ask({ title: "Make a password link?", text: `Whoever opens the link can set a new password for ${u.email}. Send it only to this person, and only if you are sure it is them.`, yes: "Make the link" }))) work(b, async () => { const r = await api(`/admin/users/${id}/reset-link`, {}); modal({ title: "Password link", sub: "Works once, for 1 hour", body: keybox(r.link) + '<p class="hint" style="margin-top:12px">Copy it and send it yourself. It is not shown again.</p>' }); });
    if (b.dataset.bl !== undefined && (u.blocked || (await ask({ title: `Block ${u.name}?`, text: "They are logged out and their API keys stop working. You can unblock them later.", yes: "Block", danger: true })))) act(b, `/users/${id}/block`, {}, u.blocked ? "Unblocked" : "Blocked", again);
  };
}

// ── Requests ──
export async function requests(box, c) {
  const type = c.params.get("s") === "feedback" ? "feedback" : "setup", d = await api("/admin/requests?type=" + type); if (c.gone()) return; const ST = [["new", "Received"], ["working", "Working on it"], ["done", "Done"], ["closed", "Closed"]];
  box.innerHTML = `<div class="chips" style="margin-bottom:14px">${[["setup", "Setup requests"], ["feedback", "Feedback"]].map(([k, t]) => `<button type="button" class="chip" data-s="${k}" aria-pressed="${k === type}">${t}</button>`).join("")}</div><div class="stack" style="gap:12px">${d.map((r) => `<form class="box" data-r="${r.id}"><div class="box-h"><div><h3><a href="${personUrl(r.user_id)}" data-v="admin">${esc(r.name)}</a> <span class="pill off">${esc(r.kind)}</span></h3><small>${esc(r.email)} · ${dateTime(r.created_at)}</small></div><span class="pill ${{ new: "wait", working: "", done: "ok", closed: "off" }[r.status]}">${ST.find((x) => x[0] === r.status)?.[1]}</span></div><div class="box-b"><p class="said">${esc(r.body)}</p>${r.contact ? facts([["Contact", esc(r.contact)], ["App", esc(r.app)], ["Link", esc(r.link)]]) : ""}${r.image ? `<a class="btn line sm" style="margin:12px 0" href="/app/admin/requests/${r.id}/image" target="_blank">${icon("img")}See screenshot</a>` : ""}<div class="g2" style="margin-top:12px">${pick("status", "Status", ST, r.status)}<label class="f"><span>Your answer, the person sees it</span><input class="in" name="reply" maxlength="1000" value="${esc(r.reply)}"></label></div><p class="err" role="alert"></p><button class="btn red sm">Save</button></div></form>`).join("") || `<div class="box">${none("Nothing here yet")}</div>`}</div>`;
  box.onclick = (e) => { const s = e.target.closest("[data-s]"); if (s) S.go("admin", { params: { t: "requests", s: s.dataset.s } }); };
  $$("form", box).forEach((f) => save(f, `/requests/${f.dataset.r}`, () => form(f), "Saved", () => { c.counts(); c.open(); }));
}

// ── Connected apps of every shop ──
const connRow = (x) => `<div class="tx wrapx">${img(x.app)}<div><b>${esc(x.name)}${x.owner ? ` <a class="txt" href="${personUrl(x.ownerId)}" data-v="admin">${esc(x.owner)}</a>` : ""}</b><small>${esc(x.upi)} · ${esc(x.methodName)}</small><small>${x.status === "error" ? `<span class="badtext">${esc(x.note)}</span>` : esc(x.note)}${x.lastAlert ? ` · last payment alert ${ago(x.lastAlert)}` : ""}${x.lastCheck ? ` · checked ${ago(x.lastCheck)}` : ""}</small></div><div class="acts">${statusPill(x)}${["email", "api"].includes(x.method) && x.status !== "off" ? `<button type="button" class="btn soft sm" data-ck="${x.id}">Check now</button>` : ""}<button type="button" class="btn soft sm" data-tg="${x.id}" data-n="${esc(x.name)}" data-on="${x.status === "off" ? "" : 1}">${x.status === "off" ? "Switch on" : "Switch off"}</button></div></div>`;
function conn(b, again) {
  if (b.dataset.ck) { work(b, async () => { const r = await api(`/admin/connections/${b.dataset.ck}/check`, {}); toast(r.note || "Checked", r.status === "error"); setTimeout(again); }); return true; }
  if (b.dataset.tg) { (b.dataset.on ? ask({ title: `Switch off ${b.dataset.n}?`, text: "The shop cannot make new payments with this app until it is switched on again.", yes: "Switch off", danger: true }) : Promise.resolve(true)).then((yes) => yes && act(b, `/connections/${b.dataset.tg}/toggle`, {}, "Saved", again)); return true; }
  return false;
}
export const connections = (box, c) => lister(box, c, {
  t: "connections", find: "Shop, email or UPI ID", empty: none("No connected apps here"),
  filters: [{ key: "s", name: "Status", items: [["", "All"], ["live", "Working"], ["waiting", "Waiting for first alert"], ["error", "Needs attention"], ["off", "Switched off"]] }, { key: "app", name: "App", list: 1, items: [["", "All apps"], ...S.me.apps.map((a) => [a.id, a.name])] }],
  top: (d) => `<p class="hint" style="margin:0 2px 10px">${d.totals.live || 0} working, ${d.totals.waiting || 0} waiting, ${d.totals.error || 0} with a problem, ${d.totals.off || 0} switched off. ${d.readers.open ? `${plural(d.readers.open, "mailbox").replace("mailboxs", "mailboxes")} open right now.` : ""}</p>`,
  row: connRow, click: (e, d, run) => { const b = e.target.closest("button"); if (b) conn(b, run); },
});

// ── App list ──
export async function apps(box, c) {
  const d = await api("/admin/apps"); if (c.gone()) return;
  box.innerHTML = `<div class="notice" style="margin-bottom:14px">${icon("alert")}<span><b>Proven</b> means a real payment was read at least once on this site. Until then, test the app with a real ₹1 before you promise it to customers.</span></div><div class="stack" style="gap:12px">${d.map((a) => `<section class="box"><div class="box-h"><div class="row">${appImg(a.id)}<h2>${esc(a.name)}</h2></div><label class="sw" style="padding:0"><span>${a.on ? "On" : "Off"}</span><input type="checkbox" data-a="${a.id}"${a.on ? " checked" : ""} aria-label="${esc(a.name)}"></label></div>${a.methods.map((m) => `<div class="tx"><div><b>${esc(m.name)}</b><small style="white-space:normal">${esc(m.need || "")}</small></div><div class="amt dim"><small>${plural(m.used, "user")}</small></div><span class="pill ${m.id === "manual" ? "off" : m.alerts ? "ok" : "wait"}">${m.id === "manual" ? "By hand" : m.alerts ? `Proven, ${ago(m.last)}` : "Not proven yet"}</span></div>`).join("")}</section>`).join("")}</div>`;
  $$("[data-a]", box).forEach((x) => (x.onchange = () => api(`/admin/apps/${x.dataset.a}/toggle`, {}).then(() => { toast("Saved"); S.refresh(); c.open(); }, (e) => { x.checked = !x.checked; toast(e.message, true); })));
}

// ── Webhooks ──
export const hooks = (box, c) => lister(box, c, {
  t: "hooks", find: "Shop, email or order ID", empty: none("No messages here", "Messages to the shops' servers show up here."),
  filters: [{ key: "s", name: "Status", items: [["", "All"], ["failed", "Failed"], ["waiting", "Waiting"], ["ok", "Delivered"]] }],
  top: (d) => `<p class="hint" style="margin:0 2px 10px">Last 7 days: ${d.week.ok} delivered, ${d.week.failed} failed, ${d.week.waiting} waiting. A failed message is usually a problem on the shop's own server.</p>`,
  row: (h) => `<div class="tx wrapx"><div><b>${esc(h.event)}${h.order ? ` <button type="button" class="txt" data-o="${esc(h.order)}">${esc(h.order)}</button>` : ""}</b><small><a class="txt" href="${personUrl(h.ownerId)}" data-v="admin">${esc(h.owner)}</a> · ${esc(h.host || "no address")} · ${ago(h.at)}</small><small>${h.error ? `<span class="badtext">${esc(h.error)}</span>` : h.code ? "Answer " + h.code : ""}${h.tries > 1 ? ` after ${h.tries} tries` : ""}</small></div><div class="acts"><span class="pill ${{ ok: "ok", failed: "bad", waiting: "wait" }[h.state]}">${{ ok: "Delivered", failed: "Failed", waiting: "Waiting" }[h.state]}</span><button type="button" class="btn soft sm" data-rs="${esc(h.id)}">Send again</button></div></div>`,
  click: (e, d, run) => { const o = e.target.closest("[data-o]"), r = e.target.closest("[data-rs]"); if (o) order(o.dataset.o); if (r) act(r, `/hooks/${encodeURIComponent(r.dataset.rs)}/resend`, {}, "It is being sent again", () => setTimeout(run, 1500)); },
});
