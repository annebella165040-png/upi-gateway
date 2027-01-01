// The docs live in one file, views/docs.md. It becomes the docs page, the .md download and llms.txt.
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { BASE_URL, ROOT } from "./config.js";
import { escapeHtml as esc } from "./page.js";
import { site } from "./site.js";

const FILE = path.join(ROOT, "views/docs.md");
let cache = { m: 0 };
function sections() {
  const m = statSync(FILE).mtimeMs;
  if (cache.m !== m) {
    const list = readFileSync(FILE, "utf8").replace(/\r/g, "").replaceAll("{{BASE}}", BASE_URL).split(/^@@ /m).slice(1).map((part) => {
      const i = part.indexOf("\n"), [id, group, title, verb = ""] = part.slice(0, i).split("|").map((x) => x.trim());
      return { id, group, title, verb, body: part.slice(i + 1).trim() };
    });
    cache = { m, list };
  }
  return cache.list;
}
const inline = (t) => esc(t)
  .replace(/`([^`]+)`/g, (_, c) => `<code>${c}</code>`).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\*\(([^)]+)\)\*/g, "<i>($1)</i>")
  .replace(/\[([^\]]+)\]\(#([\w-]+)\)/g, '<a href="/?v=docs&amp;s=$2" data-doc="$2">$1</a>');
const LANG = { bash: "cURL", curl: "cURL", php: "PHP", node: "Node.js", python: "Python", json: "JSON", html: "HTML" };
const code = (lang, text) => `<div class="code"><div class="code-h"><span>${LANG[lang] || lang}</span><button type="button" data-copy>Copy</button></div><pre><code data-lang="${lang}">${esc(text)}</code></pre></div>`;

function toHtml(src) {
  const out = [], lines = src.split("\n"); let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (l.startsWith("```")) {
      const group = [];
      while (i < lines.length && lines[i].startsWith("```")) {
        const lang = lines[i].slice(3).trim(), from = ++i; while (i < lines.length && lines[i] !== "```") i++;
        group.push([lang, lines.slice(from, i).join("\n")]); i++;
        let j = i; while (j < lines.length && !lines[j].trim()) j++; if (lines[j]?.startsWith("```")) i = j; else break;
      }
      const tabs = group.length > 1 && new Set(group.map((g) => g[0])).size === group.length;
      out.push(tabs ? `<div class="tabs" data-tabs><div class="tabs-h" role="tablist">${group.map((g, n) => `<button type="button" role="tab" aria-selected="${!n}">${LANG[g[0]] || g[0]}</button>`).join("")}</div>${group.map((g, n) => `<div role="tabpanel"${n ? " hidden" : ""}>${code(...g)}</div>`).join("")}</div>` : group.map((g) => code(...g)).join(""));
      continue;
    }
    if (l.startsWith("### ")) { out.push(`<h3>${inline(l.slice(4))}</h3>`); i++; continue; }
    if (l.startsWith("!! ")) { out.push(`<div class="note"><svg class="i"><use href="#i-alert"/></svg><p>${inline(l.slice(3))}</p></div>`); i++; continue; }
    if (l.startsWith("|")) {
      const rows = []; while (lines[i]?.startsWith("|")) rows.push(lines[i++].split("|").slice(1, -1).map((c) => c.trim()));
      out.push(`<div class="tw"><table><thead><tr>${rows[0].map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows.slice(2).map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`); continue;
    }
    if (/^- /.test(l)) { const it = []; while (/^- /.test(lines[i] || "")) it.push(lines[i++].slice(2)); out.push(`<ul>${it.map((x) => `<li>${inline(x)}</li>`).join("")}</ul>`); continue; }
    if (/^\d+\. /.test(l)) { const it = []; while (/^\d+\. /.test(lines[i] || "")) it.push(lines[i++].replace(/^\d+\. /, "")); out.push(`<ol>${it.map((x) => `<li>${inline(x)}</li>`).join("")}</ol>`); continue; }
    if (l.startsWith("::endpoint ")) { const [, v, p] = l.split(" "); out.push(`<div class="ep"><span class="verb ${v.toLowerCase()}">${v}</span><code>${BASE_URL}${p}</code><button type="button" data-copy="${BASE_URL}${p}">Copy</button></div>`); i++; continue; }
    if (l === "::ai::") { out.push('<button type="button" class="ai-banner" data-ai><span class="sq"><svg class="i"><use href="#i-spark"/></svg></span><span><b>Let AI write the integration</b><small>Pick your stack and open ChatGPT or Claude with our docs. Works for websites and Telegram bots.</small></span><svg class="i go"><use href="#i-arrow"/></svg></button>'); i++; continue; }
    if (l === "::tryit::") { out.push('<div id="tryit"></div>'); i++; continue; }
    if (/^::\w+$/.test(l)) {
      const kind = l.slice(2), rows = []; i++; while (lines[i] !== "::") rows.push(lines[i++].split("|").map((x) => x.trim())); i++;
      if (kind === "steps") out.push(`<div class="dsteps">${rows.map((r, n) => `<div><span class="n">${n + 1}</span><b>${inline(r[0])}</b><p>${inline(r[1])}</p></div>`).join("")}</div>`);
      if (kind === "explore") out.push(`<h4 class="sq-h">Explore</h4><div class="explore">${rows.map((r) => `<a href="/?v=docs&amp;s=${r[0]}" data-doc="${r[0]}"><b>${esc(r[1])}</b><svg class="i"><use href="#i-arrow"/></svg><small>${esc(r[2])}</small></a>`).join("")}</div>`);
      if (kind === "downloads") out.push(`<div class="explore">${rows.map((r) => `<a href="${r[2]}" download><b>${esc(r[0])}</b><svg class="i"><use href="#i-down"/></svg><small>${esc(r[1])}</small></a>`).join("")}</div>`);
      continue;
    }
    const para = []; while (i < lines.length && lines[i].trim() && !/^(?:```|### |!! |\||- |\d+\. |::)/.test(lines[i])) para.push(lines[i++]);
    out.push(`<p>${inline(para.join(" "))}</p>`);
  }
  return out.join("\n");
}
export function docsHtml(active) {
  const list = sections(), at = Math.max(0, list.findIndex((s) => s.id === active)), groups = [...new Set(list.map((s) => s.group))];
  const nav = groups.map((g) => `<div class="dg">${esc(g)}</div>${list.filter((s) => s.group === g).map((s) => `<a href="/?v=docs&amp;s=${s.id}" data-doc="${s.id}"${s === list[at] ? ' class="on"' : ""}>${s.verb ? `<span class="verb ${s.verb.toLowerCase()}">${s.verb}</span>` : ""}${esc(s.title)}</a>`).join("")}`).join("");
  const pick = list.map((s, i) => `<option value="${s.id}"${i === at ? " selected" : ""}>${esc(s.title)}</option>`).join("");
  const body = list.map((s, i) => {
    const prev = list[i - 1], next = list[i + 1];
    return `<section class="ds" id="doc-${s.id}"${i === at ? "" : " hidden"}><div class="crumb">${esc(s.group)}</div><h2>${esc(s.title)}</h2>${toHtml(s.body).replace(/^<p>/, '<p class="lead">')}<div class="pager">${prev ? `<a href="/?v=docs&amp;s=${prev.id}" data-doc="${prev.id}"><small>Previous</small><b>${esc(prev.title)}</b></a>` : "<span></span>"}${next ? `<a class="nx" href="/?v=docs&amp;s=${next.id}" data-doc="${next.id}"><small>Next</small><b>${esc(next.title)}</b></a>` : ""}</div></section>`;
  }).join("");
  return { nav, pick, body };
}
export function docsMarkdown() {
  const plain = (b) => b.replace(/^::endpoint (\w+) (.*)$/gm, `\`$1 ${BASE_URL}$2\``).replace(/^::(?:ai|tryit)::\n?/gm, "").replace(/^::(\w+)\n([\s\S]*?)\n::$/gm, (_, k, rows) => (k === "explore" ? "" : rows.split("\n").map((r, i) => { const c = r.split("|").map((x) => x.trim()); return k === "steps" ? `${i + 1}. **${c[0]}**: ${c[1]}` : `- ${c[0]}: ${c[1]} (${BASE_URL}${c[2]})`; }).join("\n"))).replace(/^!! /gm, "> **Important:** ");
  return `# ${site().fullName}: API docs\n\nBase URL: ${BASE_URL}\n\n` + sections().map((s) => `## ${s.title}\n\n${plain(s.body).replace(/\n{3,}/g, "\n\n").trim()}\n`).join("\n");
}
export const llms = () => `# ${site().fullName}\n\n> ${site().tagline} Money goes straight to the merchant's own UPI account.\n\n- Full API docs (Markdown): ${BASE_URL}/docs.md\n- Docs page: ${BASE_URL}/?v=docs\n- Pricing: ${BASE_URL}/?v=pricing\n\n## In short\n\n1. POST ${BASE_URL}/api/v1/create-qr with header X-API-Key and amount. It returns order_id, the exact amount, qr_url and payment_url.\n2. GET ${BASE_URL}/api/v1/verify?order_id=... until data.status is PAID or EXPIRED, or use signed webhooks.\n3. Deliver only when the server sees PAID and mode is live.\n`;
