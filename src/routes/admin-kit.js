// Small things every admin page on the server shares.
import { app } from "./app.js";
import { get } from "../db.js";
import { needAdmin, weakPass } from "../auth.js";
import { clean, HttpError } from "../util.js";

const answer = (fn) => (req, res, next) => Promise.resolve().then(() => fn(req, res)).then((o) => { if (!res.headersSent) res.json(o ?? { ok: true }); }).catch(next);
export const on = (method, path, fn) => app[method]("/admin" + path, needAdmin, answer(fn));
/** Pages that could hand the whole site to a stranger open only for an admin with a good password. */
export const strong = (fn) => (req, res) => { if (weakPass(req.user.id)) throw new HttpError(403, "This needs a better admin password first. Set one in Account, with at least 8 characters.", "WEAK"); return fn(req, res); };
export const like = (v, max = 60) => `%${clean(v, max).replace(/[\\%_]/g, "\\$&")}%`;
export const pageOf = (req) => Math.max(1, Math.floor(Number(req.query.page)) || 1);
export const person = (id) => { const u = get("SELECT * FROM users WHERE id=?", Number(id)); if (!u) throw new HttpError(404, "This person was not found."); return u; };
/** A file that opens in Excel. Cells that look like a formula are made harmless. */
export function csv(res, name, head, rows) {
  const cell = (v) => { let t = String(v ?? ""); if (/^[=+\-@\t\r]/.test(t) && !/^-?\d+(\.\d+)?$/.test(t)) t = "'" + t; return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  res.set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"` }).send("\ufeff" + [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n"));
}
