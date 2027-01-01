// The owner's pages. This file has the menu and opens a page; each group of pages has its own file.
import { $, api, esc, head, icon } from "./core.js";

const money = "./admin-money.js", people = "./admin-people.js", site = "./admin-site.js", system = "./admin-system.js";
const PAGES = {
  overview: [money, "Overview", "What came in, and what waits for you", "chart"],
  orders: [money, "Payments", "Every payment of every shop", "receipt"], unmatched: [money, "Not matched", "Money that arrived, but no order had that exact amount", "alert"], sales: [money, "Plan sales", "Who bought a plan, and whose plan ends soon", "plan"],
  coupons: [money, "Coupons", "Discount codes for plans", "tag"], payouts: [money, "Payouts", "Referral rewards people want to withdraw", "bank"], referrals: [money, "Referrals", "Who brings new people", "users"],
  users: [people, "People", "Accounts, plans and wallets", "user"], requests: [people, "Requests", "Setup requests and feedback", "msg"],
  connections: [people, "Connected apps", "The apps of every shop, and if they work", "plug"], apps: [people, "App list", "Switch an app on or off for everyone", "grid"], hooks: [people, "Webhooks", "Messages sent to the shops' own servers", "hook"],
  notices: [site, "Notices", "Tell people something on the website", "spark"], videos: [site, "Videos", "The how-to videos people see", "play"], updates: [site, "Updates", "What the Changelog page shows", "clock"], plans: [site, "Plans", "Prices and limits", "card"], settings: [site, "Settings", "Name, contacts, money and login", "gear"],
  mail: [system, "Email", "The mailbox that sends codes and reminders", "mail"], alerts: [system, "Telegram alerts", "Get a message when something needs you", "plane"], server: [system, "Server", "Health, copies and problems", "bolt"], team: [system, "Admins", "Who can open these pages", "shield"], log: [system, "Activity log", "Who did what, and when", "book"],
};
const GROUPS = [["", ["overview"]], ["Money", ["orders", "unmatched", "sales", "coupons", "payouts", "referrals"]], ["People", ["users", "requests"]], ["Gateway", ["connections", "apps", "hooks"]], ["Website", ["notices", "videos", "updates", "plans", "settings"]], ["System", ["mail", "alerts", "server", "team", "log"]]];
const TABS = ["overview", "orders", "users", "requests"], WARN = { connections: 1, hooks: 1 };
const link = (t, name = PAGES[t][1]) => `<a href="/?v=admin&t=${t}" data-v="admin" data-t="${t}">${icon(PAGES[t][3])}${name}<span class="cnt" data-c="${t}" hidden></span></a>`;

function menu() {
  const nav = $("#adminNav"); if (nav.firstElementChild) return;
  nav.innerHTML = `<a href="/?v=dashboard" data-v="dashboard" class="back">${icon("arrow")}Back to website</a>` + GROUPS.map(([g, list]) => (g ? `<div class="ng">${g}</div>` : "") + list.map((t) => link(t)).join("")).join("");
  $("#adminTabs").innerHTML = TABS.map((t) => link(t)).join("") + `<button type="button" data-menu>${icon("menu")}All pages</button>`;
}
async function counts() {
  const d = await api("/admin/counts").catch(() => null); if (!d) return;
  for (const el of document.querySelectorAll("[data-c]")) { const n = d[el.dataset.c] || 0; el.hidden = !n; el.textContent = n > 99 ? "99+" : n; el.classList.toggle("bad", Boolean(WARN[el.dataset.c])); }
}

export async function admin(el, { stale, params, mark }) {
  const t = PAGES[params.get("t")] ? params.get("t") : "overview", [file, title, sub] = PAGES[t], ends = [];
  menu(); mark(); el.innerHTML = head(title, esc(sub)) + '<div data-b><div class="sk"></div></div>';
  const box = $("[data-b]", el), c = { params, gone: stale, onEnd: (f) => ends.push(f) };
  c.open = async () => {
    box.onclick = null;
    try { const m = await import(file); if (!stale()) await m[t](box, c); }
    catch (e) { if (stale()) return; console.error(e); box.innerHTML = `<div class="box empty"><b>This page could not be opened</b>${esc(e.message)}<br><button type="button" class="btn line" data-again>Try again</button></div>`; $("[data-again]", box).onclick = c.open; }
  };
  $("#adminNav .on")?.scrollIntoView({ block: "nearest" }); c.counts = counts; counts(); await c.open();
  return () => ends.forEach((f) => f());
}
