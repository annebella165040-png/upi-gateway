// Puts the right video in its place: our own one, a YouTube video, or none. The owner chooses in Admin > Videos.
import { S, esc } from "./core.js";

const kept = {}, CAP = { apps: ["Setup video", "How to connect"], dashboard: ["Getting started", "Your first payment"], home: ["Watch how it works", "1 minute"] };
export const ytFrame = (id, title) => `<div class="vid"><iframe src="https://www.youtube-nocookie.com/embed/${esc(id)}" title="${esc(title)}" allow="fullscreen; encrypted-media; picture-in-picture" loading="lazy"></iframe></div>`;

export async function video(box, place) {
  const v = S.me.videos?.[place]; if (!box) return;
  if (!v || v.mode === "off" || (v.mode === "youtube" && !v.yt)) { box.hidden = true; return; }
  box.hidden = false; const [a, b] = CAP[place], cap = place === "home" ? `<div class="sec">${a}</div>` : `<div class="cap"><span>${a}</span><b>${b}</b></div>`;
  if (v.mode === "youtube") { box.innerHTML = cap + ytFrame(v.yt, a); return; }
  // The page is drawn again after every change, but a playing video carries on where it was.
  const old = kept[place]; if (old?.vp && !old.vp.dead) { box.innerHTML = cap; box.append(old); return; }
  const host = (kept[place] = document.createElement("div")); box.innerHTML = cap; box.append(host);
  const { mountVideo } = await import("./video-scenes.js"); if (host.isConnected) mountVideo(host, place === "apps" ? "connect" : "first");
}
