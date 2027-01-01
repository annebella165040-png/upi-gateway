// The player for the how-to videos: a window with a play bar under it. Nothing here is a recording.
// Each step draws itself from one number (seconds into its scene) on a 1200 x 750 stage, and a camera
// frames that stage, so it stays sharp at every zoom and on every screen. The narrator is one audio
// file per language; video-tracks.js says when each line starts and maps the voice onto the scene, so
// the pointer clicks when the line is spoken. The scenes are in video-scenes.js.
const W = 1200, H = 750, MAX = 5;
export const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const ease = (t, a, b) => { const x = clamp01((t - a) / (b - a)); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
export const typed = (s, t, a, b) => s.slice(0, Math.round(s.length * clamp01((t - a) / (b - a))));
export const held = (t, at, len = 0.17) => t >= at && t < at + len;
export const esc = (s) => String(s ?? '').replace(/&amp;/g, '&').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };

// A QR-like pattern for the picture only; it encodes nothing.
export function qrSvg() {
  let seed = 7, cells = '';
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const N = 25, finder = (x, y) => (x < 8 && y < 8) || (x > N - 9 && y < 8) || (x < 8 && y > N - 9);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!finder(x, y) && rnd() > 0.52) cells += `M${x} ${y}h1v1h-1z`;
  const eye = (x, y) => `M${x} ${y}h7v7h-7zM${x + 1} ${y + 1}v5h5v-5zM${x + 2} ${y + 2}h3v3h-3z`;
  return `<svg viewBox="-1 -1 27 27" aria-hidden="true"><path fill-rule="evenodd" d="${cells}${eye(0, 0)}${eye(N - 7, 0)}${eye(0, N - 7)}"/></svg>`;
}

const ARROW = 'M5.17 5.18Q5 5 5 5.25L5 15.9Q5 16.4 5.5 16.46L8.6 16.86Q8.9 16.9 9.01 17.18L9.64 18.76Q9.95 19.55 10.76 19.29L10.84 19.26Q11.65 19 11.38 18.19L10.05 14.23Q9.95 13.95 10.25 13.91L12.8 13.57Q13.3 13.5 12.95 13.14Z';
const fill = (d) => `<svg viewBox="0 0 24 24" class="f" aria-hidden="true"><path d="${d}"/></svg>`;
const IC = {
  play: fill('M8 5.2v13.6a.9.9 0 0 0 1.4.75l10-6.8a.9.9 0 0 0 0-1.5l-10-6.8A.9.9 0 0 0 8 5.2z'),
  pause: fill('M7 5h3.6v14H7zM13.4 5H17v14h-3.6z'),
  replay: svg('M4.5 12a7.5 7.5 0 1 0 2.4-5.5M7 3v4h4'),
  sound: svg('M4 9.5h3l4.5-3.8v12.6L7 14.5H4zM15.5 9a4 4 0 0 1 0 6M18.2 6.5a7.5 7.5 0 0 1 0 11'),
  mute: svg('M4 9.5h3l4.5-3.8v12.6L7 14.5H4zM16 9.5l5 5M21 9.5l-5 5'),
  zoom: svg('M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.3 15.3L20.5 20.5M10.5 7.7v5.6M7.7 10.5h5.6'),
  full: svg('M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5'),
  exit: svg('M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5'),
  cc: svg('M3.5 5.5h17v13h-17zM10.5 10.3a2.2 2.2 0 1 0 0 3.4M17 10.3a2.2 2.2 0 1 0 0 3.4'),
  lock: svg('M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3'),
};

/**
 * steps: [{ name, note, url (text, or a function of the scene second), html, cam: [[from second, x, y, zoom], …], draw(t, $, A) → { x, y, press, away } }]
 * The camera list says where to look from which scene second on; x and y are the middle of the picture.
 */
export function mountPlayer(el, { steps, track: TRACKS, label, tools }) {
  const N = steps.length, lessMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const indian = /Kolkata|Calcutta/.test(Intl.DateTimeFormat().resolvedOptions().timeZone || '') || navigator.languages?.some((l) => /^hi/i.test(l));
  let lang = TRACKS[store.get('video_lang')] ? store.get('video_lang') : indian ? 'hi' : 'en';
  let track, starts, total;
  // one sentence at a time under the picture, so a subtitle never needs two rows on a phone for long
  const split = ([a, b, text]) => { const parts = text.split(/(?<=[.!?]) +/); let at = a; return parts.map((p) => { const from = at; at += (b - a) * p.length / parts.join('').length; return [from, at, p]; }); };
  const useTrack = () => { track = TRACKS[lang].steps.map((s) => ({ ...s, lines: s.lines.flatMap(split) })); starts = track.reduce((a, s) => (a.push(a[a.length - 1] + s.dur), a), [0]); total = starts[N]; };
  useTrack();

  el.classList.add('vp-host');
  el.innerHTML = `<figure class="vp" data-fig>
      <div class="vp-bar" aria-hidden="true"><span class="vp-dots"><i></i><i></i><i></i></span><span class="vp-url">${IC.lock}<span data-url></span></span></div>
      <div class="vp-view" data-view>
        <div class="vp-frame" data-frame role="img" aria-label="${esc(label)}: ${esc(steps.map((s) => s.name).join(', '))}"></div>
        <p class="vp-sub" data-sub hidden><span></span></p>
        <span class="vp-badge" data-badge aria-live="polite"></span>
        <button type="button" class="vp-unmute" data-unmute>${IC.mute}<span>Tap for sound</span></button>
        <button type="button" class="vp-big" data-big aria-label="Play"></button>
        <i class="vp-wait" aria-hidden="true"></i>
        <div class="vp-ctl">
          <div class="vp-seek" data-seek role="slider" tabindex="0" aria-label="Seek" aria-valuemin="0">
            <span class="vp-segs">${steps.map(() => '<span><i></i></span>').join('')}</span><b class="vp-knob"></b><em class="vp-tip" data-tip aria-hidden="true"></em>
          </div>
          <div class="vp-row">
            <button type="button" class="vp-play" data-play></button>
            <button type="button" data-sound></button>
            <span class="vp-time"><span data-now>0:00</span> / <span data-total></span></span>
            <span class="vp-chap" data-chap></span>
            <button type="button" class="vp-lang" data-lang></button>
            <button type="button" class="vp-cc" data-cc aria-label="Subtitles">${IC.cc}</button>
            <button type="button" data-zoom aria-label="Zoom in">${IC.zoom}</button>
            <button type="button" data-full></button>
          </div>
        </div>
      </div>
    </figure>
    <ol class="vp-chaps">${steps.map((s, i) => `<li><button type="button" data-i="${i}"><b>${esc(s.name)}</b><time></time><span>${esc(s.note)}</span></button></li>`).join('')}</ol>`;
  const q = (s) => el.querySelector(s);
  const fig = q('[data-fig]'), view = q('[data-view]'), frame = q('[data-frame]'), sub = q('[data-sub]'), badge = q('[data-badge]'), seekEl = q('[data-seek]'), tip = q('[data-tip]');
  const bigBtn = q('[data-big]'), playBtn = q('[data-play]'), soundBtn = q('[data-sound]'), langBtn = q('[data-lang]'), ccBtn = q('[data-cc]'), zoomBtn = q('[data-zoom]'), fullBtn = q('[data-full]'), unmute = q('[data-unmute]');
  const urlEl = q('[data-url]'), nowEl = q('[data-now]'), totalEl = q('[data-total]'), chapEl = q('[data-chap]'), knob = q('.vp-knob');
  const segs = [...el.querySelectorAll('.vp-segs > span')], chaps = [...el.querySelectorAll('.vp-chaps button')];

  // ---------- state ----------
  let T = 0, playing = !lessMotion, sound = false, ended = false, shown = false, scrub = false, waiting = 0;
  let cc = store.get('video_cc') !== 'off', full = false, rot = false, real = false;
  let built = -1, stage, cursor, aims = null;
  const running = () => playing && !ended && !scrub && shown && !document.hidden;

  // ---------- the camera ----------
  let vw = 1, vh = 1, k = 1;                 // the view in CSS pixels, and the scale that fits the stage to it
  const cam = { x: W / 2, y: H / 2, z: 0, vx: 0, vy: 0, vz: 0 };   // z and vz are logarithms, so zooming feels even
  const user = { z: null, x: null, y: null };                      // what the person set; null follows the lesson
  let still = true;
  const inside = (x, y, z) => {
    const w = vw / (k * z) / 2, h = vh / (k * z) / 2;
    return [w * 2 >= W ? W / 2 : clamp(x, w, W - w), h * 2 >= H ? H / 2 : clamp(y, h, H - h)];
  };
  const target = (i, s) => {
    let c = steps[i].cam[0];
    for (const x of steps[i].cam) if (s >= x[0]) c = x;
    const z = user.z ?? Math.min(c[3], Math.max(1, 0.8 / k));      // the lesson zooms only as far as small text needs
    const [x, y] = inside(user.x ?? c[1], user.y ?? c[2] + (z > 1.01 ? (vw < 480 ? 0.11 : 0.07) * vh / (k * z) : 0), z);
    return [x, y, Math.log(z)];
  };
  const place = () => {
    const z = Math.exp(cam.z), [x, y] = inside(cam.x, cam.y, z), s = k * z;
    stage.style.transform = `translate(${(vw / 2 - x * s).toFixed(2)}px, ${(vh / 2 - y * s).toFixed(2)}px) scale(${s.toFixed(5)})`;
  };
  const moveCam = (to, dt, snap) => {
    if (snap || lessMotion) { [cam.x, cam.y, cam.z] = to; cam.vx = cam.vy = cam.vz = 0; still = true; return place(); }
    const w = 4.6;
    for (let left = dt; left > 0; left -= 0.016) {
      const h = Math.min(0.016, left);
      [['x', 'vx', 0], ['y', 'vy', 1], ['z', 'vz', 2]].forEach(([p, v, n]) => { cam[v] += (w * w * (to[n] - cam[p]) - 2 * w * cam[v]) * h; cam[p] += cam[v] * h; });
    }
    still = Math.abs(to[0] - cam.x) + Math.abs(to[1] - cam.y) < 0.4 && Math.abs(to[2] - cam.z) < 0.002;
    place();
  };
  const fit = () => {
    vw = view.clientWidth || 1; vh = view.clientHeight || 1;
    k = (full ? Math.min : Math.max)(vw / W, vh / H) * 1.002;   // a hair over, so no edge shows
    aims = null;
    el.classList.toggle('wide', el.parentElement.clientWidth >= 840);
    if (stage) { render(true); }
  };

  // ---------- the scene ----------
  const $ = (sel) => stage.querySelector(sel);
  $.text = (sel, v) => { const e = $(sel); if (e && e.textContent !== v) e.textContent = v; };
  $.cls = (sel, c, on) => $(sel)?.classList.toggle(c, !!on);
  $.all = (sel, c, on) => stage.querySelectorAll(sel).forEach((e) => e.classList.toggle(c, !!on));
  $.f = (name, v, focus) => { const e = $(`[data-f="${name}"]`); if (!e) return; const html = esc(v) + (focus ? '<i class="vp-caret"></i>' : ''); if (e.innerHTML !== html) e.innerHTML = html; e.classList.toggle('focus', !!focus); };
  $.pane = (name) => stage.querySelectorAll('[data-pane]').forEach((e) => e.classList.toggle('on', e.dataset.pane === name));
  $.toast = (t, list, dot) => {
    const box = $('[data-toast]'), cur = list.find(([a, b]) => t >= a && t < b);
    $.cls('[data-dot]', 'on', dot);
    if (!cur) { box.style.opacity = '0'; return; }
    const [a, b, title, body] = cur, v = ease(t, a, a + 0.3) * (1 - ease(t, b - 0.25, b));
    $.text('[data-toast] b', title); $.text('[data-toast] span', body);
    box.style.opacity = String(v); box.style.transform = `translateY(${(1 - v) * -14}px)`;
  };
  tools?.($);
  // The pointer aims at real elements, measured on the stage whatever the zoom or the rotation.
  const aim = (name) => {
    aims ||= {};
    if (!aims[name]) {
      const e = stage.querySelector(`[data-aim="${name}"]`), s = stage.getBoundingClientRect(), u = (rot ? s.height : s.width) / W;
      if (!e || !u) return [W / 2, H / 2];
      const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      aims[name] = rot ? [(y - s.top) / u, (s.right - x) / u] : [(x - s.left) / u, (y - s.top) / u];
    }
    return aims[name];
  };
  const A = {
    go(t, path, clicks, away) {
      const P = (g) => (Array.isArray(g) ? g : g[0] === '~' ? (delete aims?.[g.slice(1)], aim(g.slice(1))) : aim(g));
      let [x, y] = P(path[0][2]);
      for (let j = 1; j < path.length; j++) { const [a, b, g] = path[j]; if (t <= a) break; const e = ease(t, a, b), [nx, ny] = P(g); x += (nx - x) * e; y += (ny - y) * e; }
      return { x, y, press: clicks.some((c) => held(t, c)), away };
    },
  };
  const stepAt = (time) => { let i = 0; while (i < N - 1 && time >= starts[i + 1]) i++; return i; };
  const sceneAt = (i, t) => {
    const w = track[i].warp;
    for (let j = 1; j < w.length; j++) if (t <= w[j][0]) { const [a, sa] = w[j - 1], [b, sb] = w[j]; return b > a ? sa + (sb - sa) * (t - a) / (b - a) : sb; }
    return w[w.length - 1][1];
  };

  function render(snap, dt = 0) {
    const i = stepAt(T), t = T - starts[i], s = sceneAt(i, t), step = steps[i];
    if (built !== i) {
      // steps that share a screen keep it, so a form carries on instead of fading in again
      if (built < 0 || steps[built].html !== step.html) {
        aims = null; snap = true;
        stage = document.createElement('div');
        stage.className = 'vp-stage';
        stage.innerHTML = step.html;
        cursor = document.createElement('span');
        cursor.className = 'vp-cursor';
        cursor.innerHTML = `<svg width="34" height="34" viewBox="0 0 32 32" overflow="visible"><path d="${ARROW}" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><path d="${ARROW}" fill="#141e31"/></svg>`;
        stage.append(cursor);
        $.stage = stage;
        frame.replaceChildren(stage);
        place();
      }
      built = i;
      
      chapEl.textContent = step.name;
      chaps.forEach((b, j) => { if (j === i) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    }
    const url = typeof step.url === 'function' ? step.url(s) : step.url;
    if (urlEl.textContent !== url) urlEl.textContent = url;
    const c = step.draw(s, $, A);
    cursor.style.transform = `translate(${c.x - 5}px, ${c.y - 5}px) scale(${c.press ? 0.86 : 1})`;
    cursor.style.opacity = c.away ? '0' : '1';
    moveCam(target(i, s), dt, snap);

    const line = cc && [...track[i].lines].reverse().find(([a, b]) => t >= a - 0.05 && t < b + 0.3);
    if (sub.hidden !== !line) sub.hidden = !line;
    if (line && sub.firstChild.textContent !== line[2]) sub.firstChild.textContent = line[2];
    segs.forEach((g, j) => g.firstChild.style.transform = `scaleX(${clamp01((T - starts[j]) / track[j].dur).toFixed(4)})`);
    knob.style.left = `${(T / total * 100).toFixed(3)}%`;
    const now = mmss(T);
    if (nowEl.textContent !== now) {
      nowEl.textContent = now;
      seekEl.setAttribute('aria-valuenow', Math.round(T)); seekEl.setAttribute('aria-valuetext', `${now} of ${mmss(total)}, ${step.name}`);
    }
  }

  // ---------- the voice ----------
  const audio = new Audio();
  audio.preload = 'none';
  audio.src = TRACKS[lang].src;
  const cue = () => { try { if (Math.abs(audio.currentTime - T) > 0.12) audio.currentTime = T; } catch { /* not loaded yet */ } };
  audio.addEventListener('loadedmetadata', cue);
  const voice = () => {
    if (!(sound && running())) { waiting = 0; if (!audio.paused) audio.pause(); return; }
    if (!audio.paused) return;
    cue();
    audio.play().catch((e) => { if (e.name === 'NotAllowedError' || e.name === 'NotSupportedError') setSound(false); });
  };

  // ---------- the clock: runs only on screen and in a shown tab ----------
  let raf = 0, last = 0;
  const wake = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } };
  function tick(now) {
    raf = 0;
    if (!el.isConnected) return destroy();
    const dt = clamp((now - last) / 1000, 0, 0.25);
    last = now;
    if (running()) {
      if (sound) {
        if (!audio.paused && audio.readyState >= 3) { waiting = 0; const d = audio.currentTime - T; T = Math.abs(d) > 0.25 ? audio.currentTime : T + dt + d * 0.12; }
        else if ((waiting += dt) > 6) setSound(false);     // no voice on this connection: carry on with subtitles
      } else T += dt;
      fig.classList.toggle('waiting', waiting > 0.4);
      if (T >= total - 0.03 || (sound && audio.ended)) {
        if (sound) { T = total - 0.01; ended = true; voice(); paint(); show(); }
        else { T = 0; }
      }
    }
    render(false, dt);
    if (shown && (running() || !still)) wake();
  }

  // ---------- what the buttons do ----------
  const paint = () => {
    const on = playing && !ended;
    bigBtn.innerHTML = playBtn.innerHTML = ended ? IC.replay : on ? IC.pause : IC.play;
    [bigBtn, playBtn].forEach((b) => b.setAttribute('aria-label', ended ? 'Play again' : on ? 'Pause' : 'Play'));
    soundBtn.innerHTML = sound ? IC.sound : IC.mute; soundBtn.setAttribute('aria-label', sound ? 'Turn the voice off' : 'Turn the voice on');
    langBtn.textContent = lang === 'hi' ? 'हिंदी' : 'EN'; langBtn.setAttribute('aria-label', lang === 'hi' ? 'Voice in Hindi. Switch to English' : 'Voice in English. Switch to Hindi');
    ccBtn.setAttribute('aria-pressed', String(cc)); fullBtn.innerHTML = full ? IC.exit : IC.full; fullBtn.setAttribute('aria-label', full ? 'Exit full screen' : 'Full screen');
    totalEl.textContent = mmss(total); seekEl.setAttribute('aria-valuemax', Math.round(total));
    segs.forEach((g, j) => { g.style.flexGrow = track[j].dur; });
    chaps.forEach((b, j) => { b.querySelector('time').textContent = mmss(starts[j]); });
    fig.classList.toggle('paused', !on); fig.classList.toggle('voiced', sound);
  };
  let quiet = 0;
  const show = (ms = 2600) => { fig.classList.add('ui'); clearTimeout(quiet); quiet = setTimeout(() => { if (running() && !seekEl.matches(':active')) fig.classList.remove('ui'); else if (playing && !ended) show(); }, ms); };
  const hide = () => { clearTimeout(quiet); if (playing && !ended) fig.classList.remove('ui'); };
  function go(time) { T = clamp(time, 0, total - 0.01); ended = false; if (sound) cue(); render(true); voice(); paint(); wake(); }
  function toggle(on = ended || !playing) { if (ended) T = 0; ended = false; playing = on; voice(); paint(); show(); wake(); }
  function setSound(on) { sound = on; waiting = 0; fig.classList.remove('waiting'); if (on) audio.preload = 'auto'; voice(); paint(); }
  function setLang(next) {
    const i = stepAt(T), part = (T - starts[i]) / track[i].dur;
    lang = next; store.set('video_lang', lang); useTrack();
    audio.pause(); audio.src = TRACKS[lang].src;
    T = starts[i] + part * track[i].dur;
    // with the voice on, start the line again so nothing is cut in half
    if (sound) T = starts[i];
    say(lang === 'hi' ? 'Hindi' : 'English'); render(true); paint(); voice(); wake();
  }
  let sayT = 0;
  const say = (text) => { badge.textContent = text; badge.classList.add('on'); clearTimeout(sayT); sayT = setTimeout(() => badge.classList.remove('on'), 900); };
  const zoomed = () => { fig.classList.toggle('zoomed', user.z !== null && user.z > 1.01); };
  const zoomTo = (z, x = null, y = null) => { user.z = z; user.x = x; user.y = y; zoomed(); say(z === null ? 'Auto zoom' : `${Number(z.toFixed(1))}×`); wake(); };
  const zoomStep = (dir) => {
    const z = user.z ?? Math.exp(cam.z), next = dir > 0 ? [1.5, 2, 3, 4].find((x) => x > z + 0.2) : [3, 2, 1.5, 1].find((x) => x < z - 0.2);
    if (next) zoomTo(next, user.x, user.y); else zoomTo(null);
  };
  playBtn.onclick = bigBtn.onclick = () => toggle();
  soundBtn.onclick = () => { setSound(!sound); if (sound && !playing) toggle(true); show(); };
  unmute.onclick = () => { setSound(true); playing = true; go(0); show(); };
  langBtn.onclick = () => { setLang(lang === 'hi' ? 'en' : 'hi'); show(); };
  ccBtn.onclick = () => { cc = !cc; store.set('video_cc', cc ? 'on' : 'off'); say(cc ? 'Subtitles on' : 'Subtitles off'); paint(); render(); show(); };
  zoomBtn.onclick = () => { zoomStep(1); show(); };
  chaps.forEach((b, i) => { b.onclick = () => { playing = true; go(starts[i]); show(); }; });

  // ---------- full screen (a rotated page on phones that cannot turn the screen, such as the iPhone) ----------
  const mark = document.createComment('vp');
  const orient = () => { rot = full && !real && innerHeight > innerWidth && matchMedia('(pointer: coarse)').matches; fig.classList.toggle('rot', rot); fit(); wake(); };
  const setFull = (on) => {
    full = on;
    if (on && !real) { fig.before(mark); document.body.append(fig); document.documentElement.classList.add('vp-lock'); }
    if (!on && mark.isConnected) { mark.replaceWith(fig); document.documentElement.classList.remove('vp-lock'); }
    fig.classList.toggle('is-full', on); orient(); paint();
  };
  async function toggleFull() {
    if (full) { if (real) return void document.exitFullscreen(); return setFull(false); }
    const phone = matchMedia('(pointer: coarse)').matches, turn = screen.orientation?.lock;
    if (fig.requestFullscreen && (!phone || turn)) {
      try {
        real = true; await fig.requestFullscreen();
        if (phone) await screen.orientation.lock('landscape').catch(async () => { real = false; await document.exitFullscreen(); setFull(true); });
        return;
      } catch { real = false; }
    }
    setFull(true);
  }
  const onFull = () => { if (document.fullscreenElement === fig) setFull(true); else if (real) { setFull(false); real = false; } };
  fullBtn.onclick = () => { toggleFull(); show(); };

  // ---------- the seek bar ----------
  const at = (e, box) => { const r = box.getBoundingClientRect(); return rot ? [e.clientY - r.top, r.right - e.clientX, r.height, r.width] : [e.clientX - r.left, e.clientY - r.top, r.width, r.height]; };
  const point = (e) => { const [x, , w] = at(e, seekEl), f = clamp01(x / w); tip.textContent = `${steps[stepAt(f * total)].name}  ${mmss(f * total)}`; tip.style.left = `${clamp(x, tip.offsetWidth / 2, w - tip.offsetWidth / 2)}px`; return f * total; };
  seekEl.addEventListener('pointerdown', (e) => { seekEl.setPointerCapture(e.pointerId); scrub = true; fig.classList.add('scrub'); voice(); go(point(e)); show(); });
  seekEl.addEventListener('pointermove', (e) => { const t = point(e); if (scrub) go(t); });
  const drop = () => { if (!scrub) return; scrub = false; fig.classList.remove('scrub'); voice(); show(); wake(); };
  seekEl.addEventListener('pointerup', drop); seekEl.addEventListener('pointercancel', drop);

  // ---------- zoom and pan on the picture ----------
  const grab = (x, y, z) => { const [cx, cy] = inside(cam.x, cam.y, z); return { x: cx + (x - vw / 2) / (k * z), y: cy + (y - vh / 2) / (k * z) }; };
  const holdAt = (p, x, y, z) => {
    // put stage point p back under (x, y) at zoom z
    user.z = z; [user.x, user.y] = inside(p.x - (x - vw / 2) / (k * z), p.y - (y - vh / 2) / (k * z), z);
    [cam.x, cam.y, cam.z] = [user.x, user.y, Math.log(z)]; cam.vx = cam.vy = cam.vz = 0; place(); zoomed();
  };
  let mouse = null;
  frame.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' || e.button) return;
    const [x, y] = at(e, frame); mouse = { x, y, far: false, p: grab(x, y, Math.exp(cam.z)) }; frame.setPointerCapture(e.pointerId);
  });
  frame.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    show(1600);
    if (!mouse) return;
    const [x, y] = at(e, frame), z = Math.exp(cam.z);
    if (Math.hypot(x - mouse.x, y - mouse.y) > 5) mouse.far = true;
    if (mouse.far && z > 1.01) holdAt(mouse.p, x, y, z);
  });
  let click = 0;
  frame.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'touch' || !mouse) return;
    const far = mouse.far; mouse = null;
    if (far) return;
    if (click) { clearTimeout(click); click = 0; return void toggleFull(); }
    click = setTimeout(() => { click = 0; toggle(); }, 230);
  });
  fig.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') hide(); });
  view.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey) return;          // a plain wheel scrolls the page; a trackpad pinch arrives as ctrl + wheel
    e.preventDefault();
    const [x, y] = at(e, frame), z = Math.exp(cam.z), next = clamp(z * Math.exp(-clamp(e.deltaY, -40, 40) * 0.012), 1, MAX);
    holdAt(grab(x, y, z), x, y, next); say(`${next.toFixed(1)}×`);
  }, { passive: false });

  let touch = null, tap = 0;
  const mid = (ts) => { const a = at(ts[0], frame), b = ts[1] ? at(ts[1], frame) : a; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(a[0] - b[0], a[1] - b[1])]; };
  const begin = (e) => { const [x, y, d] = mid(e.touches), z = Math.exp(cam.z); touch = { n: e.touches.length, x, y, d, z, p: grab(x, y, z), far: touch?.far || e.touches.length > 1, at: performance.now() }; };
  frame.addEventListener('touchstart', (e) => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); begin(e); }, { passive: false });
  frame.addEventListener('touchmove', (e) => {
    if (!touch) return;
    const [x, y, d] = mid(e.touches);
    if (Math.hypot(x - touch.x, y - touch.y) > 8) touch.far = true;
    if (e.touches.length > 1) { if (e.cancelable) e.preventDefault(); const z = clamp(touch.z * d / (touch.d || 1), 1, MAX); holdAt(touch.p, x, y, z); say(`${z.toFixed(1)}×`); }
    else if (user.z > 1.01 && touch.far) { if (e.cancelable) e.preventDefault(); holdAt(touch.p, x, y, user.z); }
  }, { passive: false });
  frame.addEventListener('touchend', (e) => {
    if (e.touches.length) return begin(e);
    const t = touch; touch = null;
    if (!t || t.far || performance.now() - t.at > 350) return;
    if (e.cancelable) e.preventDefault();          // no made-up mouse click after a tap
    const now = performance.now(), twice = now - tap < 300;
    tap = twice ? 0 : now;
    if (twice) { if (user.z !== null) zoomTo(null); else { const z = clamp(t.z * 1.8, 2, MAX); holdAt(t.p, t.x, t.y, z); say(`${z.toFixed(1)}×`); } return; }
    if (fig.classList.contains('ui')) hide(); else show();
  }, { passive: false });
  frame.addEventListener('touchcancel', () => { touch = null; });
  view.addEventListener('gesturestart', (e) => e.preventDefault());   // Safari would zoom the whole page

  const keys = (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const onBtn = e.target.closest?.('button');
    const act = { ' ': !onBtn && toggle, k: toggle, ArrowLeft: () => go(T - 5), ArrowRight: () => go(T + 5), m: () => setSound(!sound), c: () => ccBtn.click(), f: toggleFull, '+': () => zoomStep(1), '=': () => zoomStep(1), '-': () => zoomStep(-1), 0: () => zoomTo(null) }[e.key];
    if (!act) return;
    e.preventDefault(); act(); show();
  };
  fig.addEventListener('keydown', keys);
  const onEsc = (e) => { if (e.key === 'Escape' && full && !real) setFull(false); };

  // ---------- life ----------
  const onTab = () => { voice(); wake(); };
  document.addEventListener('visibilitychange', onTab);
  document.addEventListener('fullscreenchange', onFull);
  document.addEventListener('keydown', onEsc);
  addEventListener('resize', orient);
  const ro = new ResizeObserver(fit); ro.observe(view); ro.observe(el.parentElement);
  const io = new IntersectionObserver(([e]) => { if (!el.isConnected) return destroy(); shown = e.isIntersecting; voice(); if (shown) wake(); }, { threshold: 0.3 });
  io.observe(fig);
  function destroy() {
    if (el.vp) el.vp.dead = true;
    cancelAnimationFrame(raf); raf = 0; io.disconnect(); ro.disconnect(); audio.pause(); audio.removeAttribute('src');
    clearTimeout(quiet); clearTimeout(sayT); clearTimeout(click); clearTimeout(calm);
    document.removeEventListener('visibilitychange', onTab); document.removeEventListener('fullscreenchange', onFull); document.removeEventListener('keydown', onEsc); removeEventListener('resize', orient);
    if (mark.isConnected) mark.replaceWith(fig); else if (fig.parentNode === document.body) fig.remove();
    document.documentElement.classList.remove('vp-lock');
  }
  // the sound pill says what it does, then shrinks to its icon so the picture stays clear
  const calm = setTimeout(() => fig.classList.add('calm'), 6000);
  fit(); render(true); paint(); show(3200);
  el.vp = { destroy, go, toggle, starts: () => starts, state: () => ({ T, total, playing, sound, ended, full, rot, z: Math.exp(cam.z), user: { ...user }, lang, audio: audio.currentTime }) };
  return el.vp;
}
