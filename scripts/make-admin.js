// Gives an account access to the admin page.
//   npm run make-admin -- you@example.com            the account must exist already (sign up on the website first)
//   npm run make-admin -- you@example.com --password  also sets its password, read from the keyboard or a pipe, and makes the account if needed
import { get, run, audit } from "../src/db.js";
import { hashPassword } from "../src/crypto.js";
import { makeUser, setWeakPass } from "../src/auth.js";
import { isEmail } from "../src/util.js";
const email = String(process.argv[2] || "").trim().toLowerCase(), find = () => email && get("SELECT id,name FROM users WHERE email=?", email), stop = (t) => { console.error(t); process.exit(1); };
if (process.argv.includes("--password")) {
  if (!isEmail(email)) stop("Give a valid email address.");
  let pw = ""; for await (const part of process.stdin) pw += part; pw = pw.replace(/\r?\n$/, "");
  if (pw.length < 4 || pw.length > 200) stop("Use 4 to 200 characters for the password.");
  const hash = await hashPassword(pw), old = find();
  const id = old ? old.id : makeUser({ name: email.split("@")[0].replace(/^./, (c) => c.toUpperCase()).slice(0, 60), email, passHash: hash }).id;
  if (old) { run("UPDATE users SET pass_hash=? WHERE id=?", hash, id); run("DELETE FROM sessions WHERE user_id=?", id); }
  setWeakPass(id, pw.length < 8); audit(id, "admin password set", "server");
}
const u = find(); if (!u) stop("No account has this email. Sign up on the website first.");
run("UPDATE users SET is_admin=1 WHERE id=?", u.id);
console.log("Done. This account can now open the admin page.");
process.exit(0);
