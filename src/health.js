// Facts about the running server for the admin page: background jobs, problems, disk, copies and outside connections.
import { execFile } from "node:child_process";
import { existsSync, readdirSync, statfsSync, statSync } from "node:fs";
import path from "node:path";
import tls from "node:tls";
import { BACKUP_DIR, DATA_DIR, ROOT } from "./config.js";
import { get } from "./db.js";
import { bad } from "./util.js";

const beats = new Map(), problems = [], started = Date.now();
export const beat = (name, every, error) => beats.set(name, { at: Date.now(), every, error: error ? String(error.message || error).slice(0, 200) : "" });
let watching = false;
/** Keeps the last 50 errors in memory. They are still printed to the server's own log. */
export function watchErrors() {
  if (watching) return; watching = true; const print = console.error;
  console.error = (...a) => { problems.unshift({ at: Date.now(), text: a.map((x) => (x instanceof Error ? x.message : String(x))).join(" ").slice(0, 300) }); problems.length = Math.min(problems.length, 50); print(...a); };
}
const size = (f) => { try { return statSync(f).size; } catch { return 0; } };
export const copies = () => { try { return readdirSync(BACKUP_DIR).filter((f) => /^gateway-\d{4}-\d\d-\d\d\.db$/.test(f)).map((f) => { const s = statSync(path.join(BACKUP_DIR, f)); return { name: f, size: s.size, at: s.mtimeMs }; }).sort((a, b) => b.at - a.at).slice(0, 20); } catch { return []; } };
export function facts() {
  let disk = null; try { const d = statfsSync(DATA_DIR); disk = { free: d.bavail * d.bsize, total: d.blocks * d.bsize }; } catch { /* not on every system */ }
  const db = path.join(DATA_DIR, "gateway.db"), n = (t) => get(`SELECT COUNT(*) n FROM ${t}`).n;
  return {
    started, node: process.version, memory: process.memoryUsage().rss, disk, db: size(db) + size(db + "-wal"), jobs: [...beats].map(([name, b]) => ({ name, ...b })), problems: problems.slice(0, 20),
    rows: { people: n("users"), orders: n("orders"), payments: n("payments"), deliveries: n("deliveries") }, copies: copies(),
  };
}
let copying = null;
export const copyNow = () => (copying ||= new Promise((ok, no) => {
  const script = path.join(ROOT, "scripts", "backup.js"); if (!existsSync(script)) return no(bad("The backup script is missing."));
  execFile(process.execPath, ["--disable-warning=ExperimentalWarning", script, BACKUP_DIR], { cwd: ROOT, timeout: 120_000 }, (e, _out, err) => (e ? (console.error("backup", err || e.message), no(bad("The copy could not be made. See Problems below."))) : ok(copies()[0])));
}).finally(() => { copying = null; }));

const OUTSIDE = [["Gmail, reading alerts", "imap.gmail.com", 993], ["Gmail, sending email", "smtp.gmail.com", 465], ["Paytm", "securegw.paytmpayments.in", 443], ["Razorpay", "api.razorpay.com", 443], ["Google login", "www.googleapis.com", 443], ["Telegram", "api.telegram.org", 443]];
export const reach = () => Promise.all(OUTSIDE.map(([name, host, port]) => new Promise((done) => {
  const t = Date.now(), s = tls.connect({ host, port, servername: host }), end = (ok) => { clearTimeout(timer); s.destroy(); done({ name, host, ok, ms: Date.now() - t }); }, timer = setTimeout(() => end(false), 6000);
  s.once("secureConnect", () => end(true)); s.once("error", () => end(false));
})));
