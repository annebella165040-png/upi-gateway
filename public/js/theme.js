// Runs before the page is drawn, so a dark page never flashes white.
try { if (localStorage.getItem("theme") === "dark") document.documentElement.classList.add("dk"); } catch { /* private mode */ }
// The browser says early when the site can be installed; install.js uses it later.
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); window.installEvent = e; dispatchEvent(new Event("can-install")); });
