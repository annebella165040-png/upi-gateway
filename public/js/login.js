// Login, sign up (with an email code when mail is set up) and forgot password.
const $ = (s) => document.querySelector(s), box = $("#panel"), ic = (n) => `<svg class="i"><use href="#i-${n}"/></svg>`;
const q = new URLSearchParams(location.search); let me = { mail: false, google: "", site: { name: "" } };
async function api(path, body) {
  let r; try { r = await fetch("/app" + path, body ? { method: "POST", headers: { "Content-Type": "application/json", "X-App": "colombus" }, body: JSON.stringify(body) } : {}); } catch { throw new Error("No internet connection. Check it and try again."); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || "Something went wrong. Please try again."), { code: j.code }); return j;
}
const refCode = () => { const r = q.get("ref"); if (r) return r; try { return localStorage.getItem("ref") || ""; } catch { return ""; } };
const next = () => { const n = q.get("next"); location.href = n && /^[a-z]{3,14}$/.test(n) ? "/?v=" + n : "/?v=dashboard"; };
const input = (icon, name, type, ph, auto, more = "") => `<label class="f">${ic(icon)}<input name="${name}" type="${type}" placeholder="${ph}" aria-label="${ph}" autocomplete="${auto}" required ${more}>${type === "password" ? `<button type="button" data-eye aria-label="Show or hide the password">${ic("eye")}</button>` : ""}</label>`;
const logo = (h, p) => `<img class="pl" src="/img/logo.svg" alt="" width="78" height="78"><h3>${h}</h3><p>${p}</p>`;
const tabs = (v) => `<div class="tabs" role="tablist"><button type="button" role="tab" aria-selected="${v === "login"}" data-go="login">Log in</button><button type="button" role="tab" aria-selected="${v === "signup"}" data-go="signup">Sign up</button></div>`;
const google = () => (me.google ? '<div class="or">or</div><div class="gbtn" id="gbtn"></div>' : "");
// Google draws its own button and gives a signed token, which our server checks.
let token = "", gsi;
function googleButton() {
  if (!me.google || !$("#gbtn")) return;
  gsi ||= new Promise((ok, no) => { const s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.async = true; s.onload = ok; s.onerror = no; document.head.append(s); })
    .then(() => window.google.accounts.id.initialize({ client_id: me.google, callback: (r) => { token = r.credential; withGoogle().catch((e) => ($(".err").textContent = e.message)); }, ux_mode: "popup" }));
  gsi.then(() => { const b = $("#gbtn"); if (b && !b.firstChild) window.google.accounts.id.renderButton(b, { theme: "outline", size: "large", shape: "pill", text: document.body.dataset.view === "signup" ? "signup_with" : "signin_with", logo_alignment: "center", width: Math.min(400, Math.floor(b.clientWidth)) }); })
    .catch(() => { gsi = null; const b = $("#gbtn"); if (b) { b.previousElementSibling.remove(); b.remove(); } });
}
async function withGoogle(extra = {}) {
  try { await api("/login/google", { credential: token, ref: refCode(), ...extra }); next(); }
  catch (e) { if (/^LINK/.test(e.code) && !extra.password) return linkGoogle(e.code === "LINK_FRESH"); throw e; }
}
// The email already has an account here: its password joins the two once.
function linkGoogle(canFresh) {
  box.innerHTML = logo("Connect Google", "You already have an account with this email. Enter its password once. After that, Google logs you in.") + `<form novalidate style="margin-top:22px">${input("lock", "password", "password", "Password", "current-password")}<p class="err" role="alert"></p><button class="go">Connect and log in ${ic("arrow")}</button></form>${canFresh ? '<p class="ft">Forgot it? <button type="button" id="fresh">Use Google only</button></p>' : ""}<p class="ft"><button type="button" data-go="login">Back to log in</button></p>`;
  wire((d) => withGoogle({ password: d.password || " " }));
  if (canFresh) $("#fresh").onclick = () => {
    box.innerHTML = logo("Use Google only?", "Your plan, wallet and old transactions stay. The old password, connected apps, API keys, webhook and payment links are removed, and other devices are logged out.") + `<form novalidate style="margin-top:22px"><p class="err" role="alert"></p><button class="go">Yes, use Google ${ic("arrow")}</button></form><p class="ft"><button type="button" data-go="login">Back to log in</button></p>`;
    wire(() => withGoogle({ fresh: true }));
  };
}
function wire(run) {
  const f = $("form"), er = $(".err"), b = $(".go");
  f.onsubmit = async (e) => { e.preventDefault(); if (b.disabled) return; er.textContent = ""; b.disabled = true; try { await run(Object.fromEntries(new FormData(f))); } catch (x) { er.textContent = x.message; } finally { b.disabled = false; } };
  setTimeout(() => innerWidth > 860 && f.querySelector("input")?.focus(), 50);
}
function login() {
  history.replaceState({}, "", "/?v=login"); box.innerHTML = logo("Hello again", "Log in to your account") + tabs("login") + `<form novalidate>${input("mail", "email", "email", "Email", "email")}${input("lock", "password", "password", "Password", "current-password")}<button type="button" class="lk" data-go="forgot">Forgot password?</button><p class="err" role="alert"></p><button class="go">Log in ${ic("arrow")}</button></form>${google()}<p class="ft">New here? <button type="button" data-go="signup">Create an account</button></p>`;
  wire(async (d) => { await api("/login", d); next(); });
}
function score(p) { let s = 0; if (p.length >= 8) s++; if (p.length >= 12) s++; if (/\d/.test(p) && /[a-z]/i.test(p)) s++; if (/[^A-Za-z0-9]/.test(p) || (/[a-z]/.test(p) && /[A-Z]/.test(p))) s++; return p ? Math.max(1, p.length < 8 ? 1 : s) : 0; }
function signup() {
  if (me.site?.signupsOpen === false) { history.replaceState({}, "", "/?v=signup"); box.innerHTML = logo("Sign-ups are closed", "New accounts cannot be made right now. Please try again later.") + tabs("signup"); return; }
  history.replaceState({}, "", "/?v=signup"); box.innerHTML = logo("Create account", "Free to start, no card needed") + tabs("signup") + (me.mail ? '<p class="step">Step 1 of 2 · Your details</p><div class="pr"><i style="width:50%"></i></div>' : "") + `<form novalidate>${input("user", "name", "text", "Your name", "name", 'maxlength="60"')}${input("mail", "email", "email", "Email", "email")}${input("lock", "password", "password", "Password (8+ characters)", "new-password")}<div class="meter" data-s="0" aria-hidden="true"><i></i><i></i><i></i><i></i></div><p class="err" role="alert"></p><button class="go">${me.mail ? "Send code" : "Create account"} ${ic("arrow")}</button></form>${google()}<p class="ag">By signing up you accept the <a href="/terms">Terms</a> and <a href="/privacy">Privacy Policy</a>.</p><p class="ft">Have an account? <button type="button" data-go="login">Log in</button></p>`;
  $("[name=password]").oninput = (e) => ($(".meter").dataset.s = score(e.target.value)); let sent;
  wire(async (d) => { sent = d; const r = await api("/signup", { ...d, ref: refCode() }); if (r.step === "done") return next(); code(r, sent); });
}
function code(r, d) {
  box.innerHTML = logo("Check your email", "") + `<p class="step" style="margin-top:20px">Step 2 of 2 · Email code</p><div class="pr"><i style="width:100%"></i></div><form novalidate><label class="f code"><input name="code" inputmode="numeric" maxlength="6" autocomplete="one-time-code" aria-label="6-digit code" placeholder="000000" required></label><p class="err" role="alert"></p><button class="go">Create account ${ic("check")}</button></form><p class="ft">No email? Look in spam, or <button type="button" id="re">send again</button></p>`;
  box.querySelector("h3 + p").textContent = `We sent 6 digits to ${r.email}`; wire(async (x) => { await api("/signup/verify", { id: r.id, code: x.code }); next(); });
  $("#re").onclick = async () => { try { r = { ...r, ...(await api("/signup", { ...d, ref: refCode() })) }; $(".err").textContent = "A new code is on its way."; } catch (e) { $(".err").textContent = e.message; } };
}
function forgot() {
  box.innerHTML = logo("Forgot password", "We send a code to your email") + `<form novalidate style="margin-top:22px">${input("mail", "email", "email", "Email", "email")}<p class="err" role="alert"></p><button class="go">Send code ${ic("arrow")}</button></form><p class="ft"><button type="button" data-go="login">Back to log in</button></p>`;
  wire(async (d) => { const r = await api("/forgot", d); box.innerHTML = logo("New password", "If the email has an account, a code is on its way") + `<form novalidate style="margin-top:22px"><label class="f code"><input name="code" inputmode="numeric" maxlength="6" autocomplete="one-time-code" aria-label="6-digit code" placeholder="000000" required></label>${input("lock", "password", "password", "New password", "new-password")}<p class="err" role="alert"></p><button class="go">Save and log in ${ic("check")}</button></form><p class="ft"><button type="button" data-go="login">Back to log in</button></p>`; wire(async (x) => { await api("/reset", { id: r.id, ...x }); next(); }); });
}
// A link an admin made for someone who forgot the password. The code is after the #, so it never reaches the server's log.
function fromLink(id, c) {
  history.replaceState({}, "", "/?v=login"); box.innerHTML = logo("New password", "Choose a new password for your account") + `<form novalidate style="margin-top:22px">${input("lock", "password", "password", "New password (8+ characters)", "new-password")}<p class="err" role="alert"></p><button class="go">Save and log in ${ic("check")}</button></form><p class="ft"><button type="button" data-go="login">Back to log in</button></p>`;
  wire(async (d) => { await api("/reset", { id, code: c, password: d.password }); next(); });
}
const views = { login, signup, forgot };
box.addEventListener("click", (e) => { const g = e.target.closest("[data-go]"), eye = e.target.closest("[data-eye]"); if (g) { document.body.dataset.view = g.dataset.go; views[g.dataset.go](); googleButton(); } if (eye) { const i = eye.parentElement.querySelector("input"); i.type = i.type === "password" ? "text" : "password"; } });
try { me = await api("/me"); } catch { /* the form still shows, and says what is wrong when it is sent */ }
const made = location.hash.match(/^#new-password=([\w-]{10,40})\.([\w-]{20,60})$/);
made ? fromLink(made[1], made[2]) : document.body.dataset.view === "signup" ? signup() : login();
googleButton();
