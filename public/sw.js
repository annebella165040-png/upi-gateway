// Works behind the installed app. It keeps one thing: a page that says there is no internet.
// Everything else always comes from the server, so payments and balances are never old.
const CACHE = "offline-1", KEEP = ["/offline", "/img/logo.svg"];
addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(KEEP.map((u) => new Request(u, { cache: "reload" })))).then(() => skipWaiting())));
addEventListener("activate", (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => clients.claim())));
addEventListener("fetch", (e) => {
  const r = e.request, p = new URL(r.url); if (r.method !== "GET" || p.origin !== location.origin) return;
  if (p.pathname === "/img/logo.svg") return e.respondWith(fetch(r).catch(() => caches.match(p.pathname)));
  // Customer payment pages keep the browser's own message.
  if (r.mode === "navigate" && !/^\/(pay|l|qr|app|api)\//.test(p.pathname)) e.respondWith(fetch(r).catch(() => caches.match("/offline")));
});
