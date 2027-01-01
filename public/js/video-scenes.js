// The scenes of the two how-to videos, drawn in HTML on a 1200 x 750 stage to look like the real pages.
// Every frame is worked out from one number (seconds into the scene), so it can jump anywhere.
// The names, keys and payments in here are examples. The narration is made by scripts/video-voice.py.
import { S } from "./core.js";
import { mountPlayer, ease, typed, held, esc, qrSvg } from "./video-player.js";
import { TRACKS } from "./video-tracks.js";

const ic = (n) => `<svg class="i"><use href="#i-${n}"/></svg>`;
const EX = { shop: "Asha Store", upi: "ashastore@okhdfcbank", gmail: "ashastore@gmail.com", key: "HDF_7c1e9a42••••••••••••3f0b", order: "CLB7KQ2MX9RTA4P", order1: "CLB4TR8WZ2NHC6Q", utr: "701512345678" };
const APP_WORDS = ["abcd", "efgh", "ijkl", "mnop"];

// ---------- the site, drawn at 1200 x 750 ----------
const brand = () => document.querySelector(".side .brand b")?.textContent || S.me.site?.fullName || "";
const NAV = [["home", "Home", "home"], ["dashboard", "Dashboard", "chart"], "Payments", ["transactions", "Transactions", "receipt"], ["wallet", "Wallet", "wallet"], ["paypage", "Payment Page", "card"], ["qrbrand", "QR Branding", "brush"], "Integration", ["apps", "Connect Apps", "plug"], ["webhook", "Webhook", "hook"], ["sandbox", "Sandbox", "flask"], ["docs", "API Docs", "book"], ["setup", "Setup Service", "wrench"], "Account", ["plan", "My Plan", "plan"], ["pricing", "Pricing", "tag"], ["account", "Account", "user"]];
const chrome = (on, body, over = "") => `<div class="vs-app"><aside class="vs-side"><div class="vs-brand"><img src="/img/logo.svg" alt="" width="36" height="36"><b>${esc(brand())}</b></div>${NAV.map((n) => (Array.isArray(n) ? `<span class="${n[0] === on ? "on" : ""}">${ic(n[2])}${n[1]}</span>` : `<em>${n}</em>`)).join("")}</aside><main class="vs-main">${body}</main>${over}</div>`;
const toast = '<div class="vs-toast" data-toast><b></b><span></span></div>';
const head = (h, p) => `<h1>${h}</h1><p class="vs-p">${p}</p>`;
const field = (name, label) => `<div class="vs-f" data-aim="${name}"><label>${label}</label><div class="vs-in" data-f="${name}"></div></div>`;
const dialog = (pane, title, sub, img, body) => `<section class="vs-dlg" data-pane="${pane}"><div class="dh"><img src="${img}" alt=""><div><b>${title}</b><small>${sub}</small></div>${ic("x")}</div><div class="vs-db">${body}</div></section>`;
const app = (id) => S.me.apps.find((a) => a.id === id), logo = (id) => `/img/apps/${id}.svg`;

// The customer's payment page, and a phone that scans and pays.
const sheet = (amount, order, pane = "") => `<section class="vs-pay" ${pane}><header><i></i><div><img src="/img/logo.svg" alt="" width="44" height="44"><span><b>${EX.shop}</b><small>${ic("shield")}Secure UPI payment</small></span></div><div class="vs-amt"><small>Amount to pay</small><strong>${amount}</strong></div></header>
  <div class="vs-pb" data-wait><p class="vs-exact">Pay exactly <b>${amount}</b>. The paise help us find your payment.</p><div class="vs-scan"><b>SCAN &amp; PAY</b><span>${ic("clock")}EXPIRES IN <u data-left>04:58</u></span></div><div class="vs-qbox"><div class="vs-qr" data-aim="qr">${qrSvg()}<i></i><i></i><i></i><i></i></div><p>Scan &amp; pay with any UPI app</p></div><p class="vs-wait"><i></i>Waiting for payment</p></div>
  <div class="vs-done" data-paid><span>${ic("check")}</span><h2>Payment received</h2><p>Thank you. You can close this page now.</p><strong>${amount}</strong><div><span>Order ID</span><b>${order}</b></div><div><span>UTR</span><b>${EX.utr}</b></div></div></section>`;
const phone = (amount) => `<div class="vs-phone" data-phone><div data-ps="scan"><small>Scan any QR</small><div class="vs-cam"><div>${qrSvg()}</div><i data-laser></i></div><p>PhonePe, GPay, Paytm or any UPI app</p></div><div data-ps="pay"><small>Paying</small><b>${EX.shop}</b><strong>${amount}</strong><u data-aim="paynow">Pay</u></div><div data-ps="ok"><span class="vs-tick">${ic("check")}</span><strong>${amount}</strong><b>Paid</b></div></div>`;
const showPhone = ($, t, from, scan, pay, ok, to = 1e9) => {
  const v = ease(t, from, from + 0.6) * (1 - ease(t, to, to + 0.5)), p = $("[data-phone]");
  p.style.opacity = String(v); p.style.transform = `translateY(${((1 - v) * 90).toFixed(1)}px) rotate(${(-3 + 3 * v).toFixed(2)}deg)`;
  const now = t > ok ? "ok" : t > pay ? "pay" : "scan"; $.stage.querySelectorAll("[data-ps]").forEach((e) => e.classList.toggle("on", e.dataset.ps === now));
  $("[data-laser]").style.transform = `translateY(${(Math.abs(((t - scan) * 0.9) % 2 - 1) * 168).toFixed(1)}px)`;
};
const paidSheet = ($, paid) => { $.cls("[data-wait]", "off", paid); $.cls("[data-paid]", "on", paid); $.cls(".vs-amt", "off", paid); };

// ---------- video 1: connect an app ----------
function connect() {
  const list = S.me.apps.filter((a) => a.id !== "anyupi"), at = Math.max(0, list.findIndex((a) => a.id === "hdfc")), from = Math.min(Math.floor(at / 3) * 3, Math.max(0, list.length - 6)), hd = app("hdfc") || list[0], ME = hd.id;
  const tiles = list.slice(from, from + 6).map((a) => `<article class="vs-tile" ${a.id === ME ? 'data-tile data-aim="tile"' : ""}>${a.id === ME ? '<span class="pill" data-pill></span>' : ""}<img src="${logo(a.id)}" alt="" width="64" height="64"><b>${esc(a.name)}</b><small>${esc(a.tagline)}</small><span class="vs-btn ink" ${a.id === ME ? 'data-aim="con" data-con' : ""}>${ic("plus")}<u>Connect Now</u></span></article>`).join("");
  const option = (on, name, how) => `<div class="vs-opt ${on ? "on" : ""}"><i></i><div><b>${name}</b><small>${how}</small></div></div>`;
  const page = chrome("apps", head("Connect Apps", "Connect an app to get its API key and start receiving UPI payments") + `<div class="vs-tiles">${tiles}</div>`, '<div class="vs-veil" data-veil></div>'
    + dialog("form", esc(hd.name), esc(hd.tagline), logo(ME), `<span class="vs-lab">How should payments be checked?</span>${option(1, "Gmail alerts", "Reads the payment emails your bank sends to your own Gmail.")}${option(0, "Phone alerts", "Your own Android phone forwards the bank SMS.")}${field("upi", "UPI ID where you get the money")}${field("shop", "Name customers see")}${field("gmail", "Gmail that gets the payment emails")}${field("pass", "Google app password")}<div class="vs-two"><span class="vs-btn line">Cancel</span><span class="vs-btn red" data-aim="save">Connect</span></div>`)
    + dialog("key", esc(hd.name), "Saved", logo(ME), `<div class="vs-big wait">${ic("clock")}</div><h3>${esc(hd.name)} is saved, one step left</h3><p class="vs-c">It turns to Connected after the first payment alert.</p><span class="vs-lab">Your API key</span><div class="vs-key"><code>${EX.key}</code><span data-aim="copy">Copy</span></div><p class="vs-h">Keep it on your server only. You can see it again in Manage.</p><div class="vs-two"><span class="vs-btn line">Open API Docs</span><span class="vs-btn red" data-aim="done">Done</span></div>`)
    + dialog("manage", esc(hd.name), "Gmail alerts", logo(ME), `<span class="pill wait">Waiting for first alert</span><div class="vs-sum"><div><span>UPI ID</span><b>${EX.upi}</b></div><div><span>Gmail</span><b>${EX.gmail}</b></div><div><span>Last payment alert</span><b>None yet</b></div></div><div class="vs-two"><span class="vs-btn red" data-aim="test">Test with ₹1</span><span class="vs-btn line">Edit details</span></div><div class="vs-two"><span class="vs-btn line">New API key</span><span class="vs-btn line">Switch off</span></div>`)
    + sheet("₹1.37", EX.order1, 'data-pane="pay"') + phone("₹1.37") + toast);

  const google = `<div class="vs-desk"><div class="vs-ph2"><header><img src="${logo(ME)}" alt="" width="34" height="34"><b>Your bank app</b></header><h3>Alerts</h3><div class="vs-row"><div><b>Money received</b><small>SMS</small></div><i class="vs-sw on"></i></div><div class="vs-row" data-aim="t1"><div><b>Money received</b><small>Email</small></div><i class="vs-sw" data-t1></i></div><p class="vs-okay" data-ok1>${ic("check")}${EX.gmail}</p></div>
    <div class="vs-goog"><header>${ic("user")}<div><b>Google account</b><small>${EX.gmail}</small></div></header><div class="vs-row" data-aim="t2"><div><b>2-Step Verification</b><small data-t2s></small></div><i class="vs-sw" data-t2></i></div><div class="vs-row col" data-gp><div><b>App passwords</b><small>A separate password, only for reading payment emails here</small></div><div class="vs-mk"><div class="vs-in" data-f="apn" data-aim="apn"></div><span class="vs-btn red" data-aim="mk">Create</span></div><div class="vs-pass" data-pass><span>Your app password</span><strong>${APP_WORDS.map((w) => `<u>${w}</u>`).join("")}</strong><span class="vs-btn line" data-aim="cp">${ic("copy")}<u data-cpt>Copy</u></span></div></div></div></div>`;

  const tile = ($, state) => {
    const p = $("[data-pill]"); p.textContent = state === "live" ? "Connected" : "Waiting for first alert"; p.className = "pill " + (state === "live" ? "ok" : "wait"); p.style.opacity = state ? "1" : "0";
    $.text("[data-con] u", state ? "Manage" : "Connect Now"); $.cls("[data-con]", "line", !!state); $.cls("[data-con]", "ink", !state); $.cls("[data-tile]", "live", state === "live");
  };
  const pane = ($, name) => { $.pane(name); $.cls("[data-veil]", "on", !!name); };
  const quiet = ($) => { const p = $("[data-phone]"); p.style.opacity = "0"; paidSheet($, false); };
  const P1 = { GO: 3.9 }, P2 = { BANK: 2.0, STEP: 4.9, NAME: 6.7, MAKE: 7.9, COPY: 9.2 }, P3 = { UPI: 1.0, SHOP: 2.4, MAIL: 3.8, PASS: 5.0, SAVE: 6.1 }, P4 = { COPY: 1.5, DONE: 3.3 }, P5 = { MAN: 0.9, TEST: 2.3, SCAN: 3.5, PAY: 4.6, OK: 5.3, MAIL: 6.3, PAID: 7.1, LIVE: 8.6 };
  return [
    { name: "Pick your app", url: location.host + "/?v=apps", html: page, note: "Choose your bank or UPI app.",
      cam: [[0, 600, 375, 1], [1.8, 800, 330, 1.45]],
      draw(t, $, A) { quiet($); tile($, ""); pane($, t > P1.GO + 0.2 ? "form" : ""); drawForm($, 0); $.toast(t, [], false); $.cls("[data-con]", "press", held(t, P1.GO)); return A.go(t, [[0, 0, [420, 640]], [0.5, 1.5, [700, 480]], [2.4, 3.5, "con"]], [P1.GO], t > P1.GO + 0.9); } },
    { name: "Allow email alerts", url: (t) => (t < 3 ? "Your bank app" : "myaccount.google.com/apppasswords"), html: google, note: "Bank emails on, then a Google app password.",
      cam: [[0, 300, 330, 1.35], [3.0, 790, 260, 1.45], [5.9, 790, 430, 1.45]],
      draw(t, $, A) {
        $.cls("[data-t1]", "on", t > P2.BANK); $.cls("[data-ok1]", "on", t > P2.BANK + 0.2); $.cls("[data-t2]", "on", t > P2.STEP); $.text("[data-t2s]", t > P2.STEP ? "On" : "Off"); $.cls("[data-gp]", "on", t > P2.STEP + 0.3);
        $.f("apn", t > P2.NAME ? typed("Payments", t, P2.NAME + 0.1, P2.NAME + 0.7) : "", t > P2.NAME && t < P2.MAKE); $.cls('[data-aim="mk"]', "press", held(t, P2.MAKE)); $.cls("[data-pass]", "on", t > P2.MAKE + 0.2); $.cls('[data-aim="cp"]', "press", held(t, P2.COPY)); $.text("[data-cpt]", t > P2.COPY + 0.1 ? "Copied" : "Copy");
        return A.go(t, [[0, 0, [300, 640]], [1.1, 1.8, "t1"], [3.3, 4.6, "t2"], [5.9, 6.5, "apn"], [7.3, 7.8, "mk"], [8.5, 9.0, "cp"]], [P2.BANK, P2.STEP, P2.NAME, P2.MAKE, P2.COPY], false);
      } },
    { name: "Fill the form", url: location.host + "/?v=apps", html: page, note: "UPI ID, shop name, Gmail and app password.",
      cam: [[0, 600, 375, 1.05], [0.5, 600, 400, 1.55], [3.4, 600, 560, 1.55]],
      draw(t, $, A) { quiet($); tile($, t > P3.SAVE + 0.5 ? "wait" : ""); drawForm($, t, P3); pane($, t > P3.SAVE + 0.7 ? "key" : "form"); $.toast(t, [], false); $.cls('[data-aim="save"]', "press", held(t, P3.SAVE)); $.cls('[data-aim="save"]', "busy", t > P3.SAVE + 0.1); return A.go(t, [[0, 0, [860, 520]], [0.4, 0.9, "upi"], [1.9, 2.3, "shop"], [3.3, 3.7, "gmail"], [4.5, 4.9, "pass"], [5.6, 6.0, "save"]], [P3.UPI, P3.SHOP, P3.MAIL, P3.PASS, P3.SAVE], t > P3.SAVE + 0.8); } },
    { name: "Copy your API key", url: location.host + "/?v=apps", html: page, note: "Keep the key on your server only.",
      cam: [[0, 600, 400, 1.4], [3.5, 800, 300, 1.45]],
      draw(t, $, A) { quiet($); tile($, "wait"); pane($, t > P4.DONE + 0.15 ? "" : "key"); $.cls('[data-aim="copy"]', "press", held(t, P4.COPY)); $.text('[data-aim="copy"]', t > P4.COPY + 0.1 && t < P4.COPY + 1.6 ? "Copied" : "Copy"); $.cls('[data-aim="done"]', "press", held(t, P4.DONE)); $.toast(t, [], false); return A.go(t, [[0, 0, [700, 640]], [0.6, 1.3, "copy"], [2.5, 3.1, "done"], [3.9, 4.8, "tile"]], [P4.COPY, P4.DONE], false); } },
    { name: "Test with ₹1", url: (t) => location.host + (t > P5.TEST + 0.3 && t < P5.LIVE - 0.4 ? "/pay" : "/?v=apps"), html: page, note: "The bank's email turns it to Connected.",
      cam: [[0, 800, 320, 1.4], [1.2, 600, 400, 1.4], [2.7, 630, 375, 1.05], [8.3, 800, 330, 1.35]],
      draw(t, $, A) {
        tile($, t > P5.LIVE ? "live" : "wait"); $.cls("[data-con]", "press", held(t, P5.MAN)); $.cls('[data-aim="test"]', "press", held(t, P5.TEST));
        pane($, t > P5.LIVE - 0.3 ? "" : t > P5.TEST + 0.2 ? "pay" : t > P5.MAN + 0.15 ? "manage" : ""); paidSheet($, t > P5.PAID); showPhone($, t, 2.8, P5.SCAN, P5.PAY, P5.OK, 7.9); $.text("[data-left]", `04:${String(Math.max(40, 58 - Math.floor(t))).padStart(2, "0")}`); $.cls('[data-aim="paynow"]', "press", held(t, P5.OK - 0.2));
        $.toast(t, [[P5.MAIL, P5.PAID + 0.7, "New email from your bank", `₹1.37 received, UTR ${EX.utr}`], [P5.LIVE, 99, `${hd.name} is connected`, "Payments are now checked by themselves."]], false);
        return A.go(t, [[0, 0, [900, 560]], [0.2, 0.7, "con"], [1.5, 2.1, "test"], [2.5, 2.9, [560, 700]]], [P5.MAN, P5.TEST], t > 2.8);
      } },
  ];
  function drawForm($, t, P) {
    const w = (k, text, d) => $.f(k, P ? typed(text, t, P[d] + 0.1, P[d] + 0.8) : "", P && t > P[d] && t < P[d] + 1);
    w("upi", EX.upi, "UPI"); w("shop", EX.shop, "SHOP"); w("gmail", EX.gmail, "MAIL"); $.f("pass", P && t > P.PASS + 0.15 ? "•••• •••• •••• ••••" : "", P && t > P.PASS && t < P.SAVE);
  }
}

// ---------- video 2: the first payment ----------
function first() {
  const TITLE = "Monthly membership", URL_ = `${location.host}/l/asha-member`;
  const list = chrome("paypage", head("Payment Page", "Payment links without code, and how your checkout looks") + `<div class="vs-tabs"><span class="on">Payment links</span><span>Design</span></div><div class="vs-bar"><p>Send a link by WhatsApp, Telegram or Instagram.</p><span class="vs-btn red" data-aim="new">${ic("plus")}New link</span></div><div class="vs-list"><p data-none>No links yet. Make your first one.</p><div class="vs-tx" data-link><div><b>${TITLE}</b><small>₹499.00 · 0 payments</small></div><span class="pill ok">On</span><span class="vs-btn ink" data-aim="cl" data-cl>Copy link</span><span class="vs-btn line">Open</span><span class="vs-btn line">Manage</span></div></div>`,
    '<div class="vs-veil" data-veil></div>' + dialog("new", "New payment link", "Share it anywhere. No code needed.", "/img/logo.svg", field("title", "What is it for?") + field("amount", "Amount in rupees") + field("note", "Short note (optional)") + `<div class="vs-two"><span class="vs-btn line">Cancel</span><span class="vs-btn red" data-aim="create">Create link</span></div>`)
    + `<div class="vs-phone chat" data-chat><div class="on"><header><i>R</i><b>Rohit</b></header><p class="them">Hi, how do I pay for the membership?</p><p class="mine" data-msg>Pay here: <u>${URL_}</u></p><p class="them" data-ans>Opening it now</p></div></div>` + toast);
  const rows = [[EX.order, "Rohit Kumar", "₹499.37", EX.utr, "just now"], ["CLB9MXW4T7KRE2H", "Neha Singh", "₹999.40", "970365026053", "3 h ago"], ["CLB2HQ6YV8DPA5N", "Asha Verma", "₹49.48", "993958017539", "7 h ago"], ["CLB6ZK3NR9TWF8C", "Imran Khan", "₹999.72", "927339312177", "1 d ago"]];
  const pay = `<div class="vs-desk plain">${sheet("₹499.37", EX.order)}${phone("₹499.37")}<div class="vs-over" data-tx>${chrome("transactions", head("Transactions", "Every payment, with its order ID") + `<div class="vs-chips"><span class="on">Paid</span><span>Waiting</span><span>Expired</span><span>Not matched</span></div><div class="vs-list">${rows.map((r, i) => `<div class="vs-tx" ${i ? "" : 'data-row data-aim="row"'}><img src="${logo("hdfc")}" alt="" width="40" height="40"><div><b>${r[1]}</b><small>${r[0]} · UTR ${r[3]}</small></div><div class="vs-r"><b>${r[2]}</b><small>${r[4]}</small></div></div>`).join("")}</div>`)}</div></div>`;
  const line = (i, html) => `<div data-l="${i}">${html || "&nbsp;"}</div>`, k = (s) => `<i>${s}</i>`, v = (s) => `<em>${s}</em>`;
  const code = `<div class="vs-desk plain"><section class="vs-code" style="left:60px"><header><span class="vs-dots"><i></i><i></i><i></i></span><b>POST</b>/api/v1/create-qr</header><pre>${[`X-API-Key: ${v("HDF_7c1e9a42…")}`, `amount: ${v("499")}`, "", "{", `  ${k('"order_id"')}: ${v(`"${EX.order}"`)},`, `  ${k('"amount"')}: ${v('"499.37"')},`, `  ${k('"qr_url"')}: ${v('"…/qr/a91f.png"')},`, `  ${k('"payment_url"')}: ${v('"…/pay/a91f"')}`, "}"].map((x, i) => line(i, x)).join("")}</pre></section>
    <section class="vs-code" style="left:620px"><header><span class="vs-dots"><i></i><i></i><i></i></span><b>GET</b>/api/v1/verify</header><pre>${[`X-API-Key: ${v("HDF_7c1e9a42…")}`, `order_id: ${v(EX.order)}`, "", "{", `  ${k('"order_id"')}: ${v(`"${EX.order}"`)},`, `  ${k('"status"')}: <strong data-st>"PENDING"</strong>,`, `  ${k('"utr"')}: <span data-utr></span>`, "}"].map((x, i) => line(i + 10, x)).join("")}</pre></section>
    <div class="vs-deliver" data-del><span>${ic("check")}</span><div><b>Order delivered</b><small>Your website or bot does this by itself</small></div></div></div>`;
  const P1 = { NEW: 1.5, T: 2.7, AM: 4.0, GO: 5.4 }, P2 = { COPY: 1.2, CHAT: 1.9, MSG: 2.6 }, P3 = { SCAN: 1.1, PAY: 2.6, OK: 4.2 }, P4 = { PAID: 0.7, TX: 3.5, ROW: 4.3 }, P5 = { PAID: 6.9, DEL: 7.7 };
  const row = ($, on) => { $.cls("[data-link]", "on", on); $.cls("[data-none]", "off", on); };
  const noChat = ($) => { $("[data-chat]").style.opacity = "0"; };
  return [
    { name: "Make a payment link", url: location.host + "/?v=paypage", html: list, note: "Write what it is for, and the amount.",
      cam: [[0, 600, 375, 1], [0.7, 800, 260, 1.28], [1.9, 600, 390, 1.45], [5.8, 800, 320, 1.28]],
      draw(t, $, A) {
        noChat($); row($, t > P1.GO + 0.4); const open = t > P1.NEW + 0.15 && t < P1.GO + 0.3; $.pane(open ? "new" : ""); $.cls("[data-veil]", "on", open); $.cls('[data-aim="new"]', "press", held(t, P1.NEW)); $.cls('[data-aim="create"]', "press", held(t, P1.GO)); $.text("[data-cl]", "Copy link");
        $.f("title", typed(TITLE, t, P1.T + 0.1, P1.T + 0.9), t > P1.T && t < P1.AM); $.f("amount", typed("499", t, P1.AM + 0.1, P1.AM + 0.5), t > P1.AM && t < P1.GO); $.f("note", "");
        $.toast(t, [[P1.GO + 0.5, 99, "Link created", "It is ready to share."]], false);
        return A.go(t, [[0, 0, [500, 600]], [0.5, 1.3, "new"], [2.1, 2.5, "title"], [3.5, 3.9, "amount"], [4.7, 5.2, "create"]], [P1.NEW, P1.T, P1.AM, P1.GO], t > P1.GO + 0.7);
      } },
    { name: "Send it", url: location.host + "/?v=paypage", html: list, note: "WhatsApp, Telegram, Instagram: anywhere.",
      cam: [[0, 800, 330, 1.28], [1.9, 800, 385, 1.2]],
      draw(t, $, A) {
        row($, true); $.pane(""); $.cls("[data-veil]", "on", false); $.cls("[data-cl]", "press", held(t, P2.COPY)); $.text("[data-cl]", t > P2.COPY + 0.1 ? "Copied" : "Copy link"); $.toast(t, [], false);
        const c = $("[data-chat]"), x = ease(t, P2.CHAT - 0.3, P2.CHAT + 0.4); c.style.opacity = String(x); c.style.transform = `translateY(${((1 - x) * 90).toFixed(1)}px)`; $.cls("[data-msg]", "on", t > P2.MSG); $.cls("[data-ans]", "on", t > P2.MSG + 1.2);
        return A.go(t, [[0, 0, [700, 560]], [0.3, 1.0, "cl"]], [P2.COPY], t > P2.CHAT);
      } },
    { name: "The customer pays", url: location.host + "/pay", html: pay, note: "Scan, pay, done. Any UPI app works.",
      cam: [[0, 600, 375, 1.12]],
      draw(t, $) { $("[data-tx]").style.opacity = "0"; paidSheet($, false); showPhone($, t, 0.4, P3.SCAN, P3.PAY, P3.OK); $.cls('[data-aim="paynow"]', "press", held(t, P3.OK - 0.2)); $.text("[data-left]", `04:${58 - Math.floor(t)}`); return { x: 600, y: 700, away: true }; } },
    { name: "It confirms itself", url: (t) => location.host + (t > P4.TX ? "/?v=transactions" : "/pay"), html: pay, note: "No screenshot and no UTR to type.",
      cam: [[0, 470, 375, 1.25], [P4.TX, 600, 375, 1], [P4.ROW, 800, 330, 1.28]],
      draw(t, $, A) { paidSheet($, t > P4.PAID); showPhone($, 9, 0, 0, 0, 0, t > P4.TX - 0.6 ? 8 + (P4.TX - t) : 1e9); const x = ease(t, P4.TX, P4.TX + 0.4); $("[data-tx]").style.opacity = String(x); $.cls("[data-row]", "on", t > P4.ROW); return A.go(t, [[0, 0, [1000, 690]], [4.6, 5.4, "row"]], [], t < 4.4); } },
    { name: "With a website or bot", url: location.host + "/?v=docs", html: code, note: "create-qr to start, verify to confirm.",
      cam: [[0, 340, 300, 1.45], [4.4, 880, 300, 1.45], [7.5, 860, 420, 1.3]],
      draw(t, $) {
        for (let i = 0; i < 9; i++) $.cls(`[data-l="${i}"]`, "on", t > (i < 3 ? 0.3 + i * 0.5 : 2.2 + (i - 3) * 0.12)); for (let i = 0; i < 8; i++) $.cls(`[data-l="${i + 10}"]`, "on", t > (i < 3 ? 4.5 + i * 0.35 : 5.5 + (i - 3) * 0.1));
        const paid = t > P5.PAID; $.text("[data-st]", paid ? '"PAID"' : '"PENDING"'); $.cls("[data-st]", "ok", paid); $.text("[data-utr]", paid ? `"${EX.utr}"` : '""'); $.cls("[data-del]", "on", t > P5.DEL); return { x: 600, y: 700, away: true };
      } },
  ];
}

export function mountVideo(el, id) {
  return mountPlayer(el, { steps: id === "connect" ? connect() : first(), track: TRACKS[id], label: id === "connect" ? "How to connect your app" : "How to take your first payment" });
}
