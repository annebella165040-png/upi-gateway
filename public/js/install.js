// "Install app": the browser's own install window where there is one, short steps on iPhone and iPad.
import { $, icon, modal, toast } from "./core.js";

const inApp = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1), touch = matchMedia("(pointer: coarse)").matches;
const btn = $("#installBtn"), bar = $("#installBar"), KEY = "install-later", DAY = 86400_000;
const later = () => { try { return Date.now() - Number(localStorage.getItem(KEY) || 0) < 30 * DAY; } catch { return false; } };
const steps = () => modal({ title: "Install the app", sub: "On iPhone and iPad", body: `<ol class="steps"><li><span>Open this website in Safari.</span></li><li><span>Press the Share button at the bottom or top of the screen.</span></li><li><span>Choose <b>Add to Home Screen</b>, then Add.</span></li></ol><div class="df"><button type="button" class="btn red" data-close>Done</button></div>` });

async function install() {
  const e = window.installEvent; if (!e) return steps();
  window.installEvent = null; e.prompt(); const { outcome } = await e.userChoice; if (outcome !== "accepted") hideBar(); paint();
}
function hideBar() { try { localStorage.setItem(KEY, Date.now()); } catch { /* private mode */ } bar.hidden = true; }
function paint() {
  const can = !inApp() && (!!window.installEvent || apple); btn.hidden = !can; bar.hidden = !(can && touch && !later());
  if (!bar.hidden && !bar.firstChild) bar.innerHTML = `<img src="/img/app/icon-192.png" alt="" width="40" height="40"><div><b>Install the app</b><small>Opens from your home screen</small></div><button type="button" class="btn red sm" data-in>Install</button><button type="button" class="ic" data-no aria-label="Not now">${icon("x")}</button>`;
}
btn.onclick = install; bar.onclick = (e) => { if (e.target.closest("[data-in]")) install(); else if (e.target.closest("[data-no]")) hideBar(); };
addEventListener("can-install", paint); addEventListener("appinstalled", () => { window.installEvent = null; paint(); bar.hidden = true; btn.hidden = true; toast("Installed. Find it with your other apps."); });
paint();
if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}), { once: true });
if ("serviceWorker" in navigator && document.readyState === "complete") navigator.serviceWorker.register("/sw.js").catch(() => {});
