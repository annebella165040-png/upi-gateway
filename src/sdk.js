// Downloads for developers. The gateway address is filled in, so a file works as soon as it is saved.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { crc32 } from "node:zlib";
import { BASE_URL, ROOT } from "./config.js";

const DIR = path.join(ROOT, "sdk-src"), PLUGIN = "colombus-woocommerce";
const TYPES = { "colombus.php": "text/plain", "colombus.mjs": "text/javascript", "colombus.py": "text/x-python", "telegram_bot.py": "text/x-python" };
const text = (f) => Buffer.from(readFileSync(path.join(DIR, f), "utf8").replaceAll("__BASE__", BASE_URL));

// A plain zip without compression: header, file, then the list of files at the end.
function zip(files) {
  const parts = [], list = []; let at = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name), h = Buffer.alloc(30), c = Buffer.alloc(46), sum = crc32(data);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x21, 12); h.writeUInt32LE(sum, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x21, 14); c.writeUInt32LE(sum, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    parts.push(h, n, data); list.push(c, n); at += 30 + n.length + data.length;
  }
  const dir = Buffer.concat(list), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(dir.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, e]);
}
export function sdk(req, res, next) {
  const f = req.params.file;
  if (f === PLUGIN + ".zip") return res.attachment(f).type("application/zip").send(zip(readdirSync(path.join(DIR, PLUGIN)).map((x) => [`${PLUGIN}/${x}`, text(`${PLUGIN}/${x}`)])));
  if (!Object.hasOwn(TYPES, f)) return next();
  res.attachment(f).type(TYPES[f]).send(text(f));
}
