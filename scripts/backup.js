// A safe copy of the database while the site is running: node scripts/backup.js <folder>
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { DATA_DIR } from "../src/config.js";
const to = process.argv[2] || path.join(DATA_DIR, "backups"), KEEP = 14; mkdirSync(to, { recursive: true });
const file = path.join(to, `gateway-${new Date().toISOString().slice(0, 10)}.db`); rmSync(file, { force: true });
const db = new DatabaseSync(path.join(DATA_DIR, "gateway.db"), { readOnly: true }); db.prepare("VACUUM INTO ?").run(file); db.close();
const copy = new DatabaseSync(file, { readOnly: true }), ok = copy.prepare("PRAGMA integrity_check").get().integrity_check; copy.close();
if (ok !== "ok") { console.error("The copy is damaged:", ok); process.exit(1); }
for (const f of readdirSync(to).filter((f) => /^gateway-\d{4}-\d\d-\d\d\.db$/.test(f)).sort().slice(0, -KEEP)) rmSync(path.join(to, f));
console.log("Saved", path.basename(file));
