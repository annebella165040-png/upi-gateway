// Draws the payment QR, with a logo in the middle when one is set.
import QRCode from "qrcode";
import sharp from "sharp";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ROOT } from "./config.js";
import { logoOf } from "./brand.js";

const MARK = readFileSync(path.join(ROOT, "public/img/logo.svg"));
const cache = new Map();

export async function qrPng(text, { logo = "default", userId = 0, size = 600, version = "" } = {}) {
  const key = `${text}|${logo}|${userId}|${size}|${version}`;
  if (cache.has(key)) return cache.get(key);
  const qr = QRCode.create(text, { errorCorrectionLevel: logo === "none" ? "M" : "H" }), n = qr.modules.size, pad = 3, total = n + pad * 2;
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.modules.get(y, x)) d += `M${x + pad} ${y + pad}h1v1h-1z`;
  // The logo covers about 4% of the code; level H can repair up to 30%.
  const box = total * 0.2, at = (total - box) / 2;
  const white = logo === "none" ? "" : `<rect x="${at}" y="${at}" width="${box}" height="${box}" fill="#fff"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${size}" height="${size}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#0a0a0a"/>${white}</svg>`;
  let img = sharp(Buffer.from(svg));
  if (logo !== "none") {
    const px = Math.round((size * box * 0.84) / total), src = (logo === "own" && logoOf(userId, "qr")) || MARK;
    const small = await sharp(Buffer.from(src), { density: 300 }).resize(px, px, { fit: "contain", background: "#ffffff" }).png().toBuffer();
    img = img.composite([{ input: small, gravity: "centre" }]);
  }
  const out = await img.png({ palette: true }).toBuffer();
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  cache.set(key, out);
  return out;
}
