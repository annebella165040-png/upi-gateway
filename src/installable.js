// Lets people install the website like an app: name and icons for the phone or computer, and a page for when there is no internet.
import { page } from "./page.js";
import { site } from "./site.js";

const icon = (file, size, purpose = "any") => ({ src: `/img/app/${file}`, sizes: `${size}x${size}`, type: "image/png", purpose });
export function manifest() {
  const s = site(), go = (name, v, file) => ({ name, url: `/?v=${v}`, icons: [icon(file, 96)] });
  return {
    id: "/", name: s.fullName, short_name: s.name, description: s.tagline, lang: "en", start_url: "/?v=dashboard", scope: "/", display: "standalone", background_color: "#ffffff", theme_color: "#ffffff", categories: ["business", "finance"],
    icons: [icon("icon-192.png", 192), icon("icon-512.png", 512), icon("maskable-192.png", 192, "maskable"), icon("maskable-512.png", 512, "maskable")],
    shortcuts: [go("Transactions", "transactions", "cut-pay.png"), go("Payment links", "paypage", "cut-link.png"), go("Connect Apps", "apps", "cut-plug.png")],
    screenshots: [{ src: "/img/app/wide.webp", sizes: "1280x800", type: "image/webp", form_factor: "wide", label: "Home" }, { src: "/img/app/phone.webp", sizes: "780x1560", type: "image/webp", form_factor: "narrow", label: "Home on a phone" }],
  };
}
export function installable(server) {
  server.get("/manifest.webmanifest", (_req, res) => res.set("Cache-Control", "no-cache").type("application/manifest+json").send(JSON.stringify(manifest())));
  server.get("/offline", (req, res) => page(req, res, "offline", { TITLE: "No internet", ROBOTS: "noindex" }));
}
