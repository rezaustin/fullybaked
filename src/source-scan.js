// source-scan.js — a static read of the app's own front-end source for patterns a browser run can't see as a pattern:
// native dialogs, hover-only tooltips, fake buttons, zoom blocks, layout-thrashing transitions, giant files. Each rule
// becomes one finding with a count and the first few file:line places, so a habit shows as a habit, not 80 findings.

import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, relative, extname } from "node:path";

const EXT = new Set([".html", ".htm", ".js", ".mjs", ".jsx", ".ts", ".tsx", ".vue", ".svelte", ".css", ".scss", ".astro", ".erb", ".php", ".hbs", ".njk", ".liquid"]);
const SKIP_DIR = /^(node_modules|vendor|dist|build|out|coverage|\.git|\.next|\.nuxt|\.svelte-kit|ios|android|Pods|test|tests|__tests__|fixtures?)$/;
const SKIP_FILE = /(\.min\.|\.bundle\.|\.map$|\.d\.ts$|\.test\.|\.spec\.)/;

// [rule, sev, regex, text]. Regexes run per line; markup rules look inside one tag.
export const RULES = [
  ["native-dialog", "warn", /(^|[^\w.$])(window\.)?(confirm|alert|prompt)\s*\(/, "native confirm()/alert()/prompt(): unstyled, blocks the page, and on phones looks like a system warning; use an in-app dialog or an undo"],
  ["hover-tooltip", "info", /<(?!abbr\b|iframe\b|svg\b|link\b|style\b|meta\b|input\b)[a-z][\w-]*\b[^>]*\stitle=["'{]/i, "title= tooltips: invisible on touch and to most keyboard users; if the words matter, show them or use a real tooltip"],
  ["fake-button", "warn", /<(span|div|li|a)(?![^>]*\btabindex)[^>]*\brole=["']button["']/i, "role=\"button\" on a span/div with no tabindex: keyboard users can't reach it; use <button>"],
  ["click-on-div", "warn", /<(div|span|li|td|tr|img)(?![^>]*\b(role|tabindex)=)[^>]*\son(click|Click)=/, "click handler on a plain div/span with no role or tabindex: not reachable or announced; use <button> or <a>"],
  ["zoom-blocked", "fail", /(user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b)/i, "viewport meta blocks pinch-zoom (WCAG 1.4.4): drop maximum-scale/user-scalable; fix iOS input zoom with 16px inputs instead"],
  ["layout-transition", "info", /transition(-property)?\s*:[^;]*\b(width|height|top|left|right|bottom|margin|padding)\b/i, "transition on a layout property (width/height/top/left/margin): janky on phones; animate transform/opacity instead"],
  ["outline-none", "info", /outline\s*:\s*(none|0)\b(?![^}]*focus-visible)/i, "outline: none — check a :focus-visible style replaces it"],
];

/** Files under the given dirs (relative to repo), skipping vendored, built and test code. */
export function sourceFiles(repo, dirs) {
  const out = [];
  const walk = d => {
    let ents = []; try { ents = readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (e.name.startsWith(".") && e.name !== ".") continue;
      const p = join(d, e.name);
      if (e.isDirectory()) { if (!SKIP_DIR.test(e.name)) walk(p); }
      else if (EXT.has(extname(e.name)) && !SKIP_FILE.test(e.name)) out.push(p);
    }
  };
  for (const d of dirs) { const p = join(repo, d); if (existsSync(p)) (statSync(p).isDirectory() ? walk(p) : out.push(p)); }
  return [...new Set(out)];
}

/** Scan; returns findings ready for Check.add. `bigFileKb` flags a single front-end file over that size. */
export function scanSource(repo, dirs, { bigFileKb = 750, rules = RULES } = {}) {
  const hits = new Map(), big = [];
  for (const f of sourceFiles(repo, dirs)) {
    const size = statSync(f).size;
    if (size > bigFileKb * 1024 && /\.(html?|js|mjs|css)$/.test(f)) big.push(`${relative(repo, f)} (${(size / 1048576).toFixed(2)} MB)`);
    if (size > 8 * 1048576) continue;
    const lines = readFileSync(f, "utf8").split("\n");
    const css = /\.(s?css)$/.test(f);
    lines.forEach((l, i) => {
      if (l.length > 4000) return;   // minified or data
      const t = l.trim();
      if (/^(\/\/|\*|\/\*|#)/.test(t)) return;   // comments
      for (const [rule, , re] of rules) {
        if (css && !/transition|outline/.test(rule)) continue;
        if (re.test(l)) { if (!hits.has(rule)) hits.set(rule, []); hits.get(rule).push(`${relative(repo, f)}:${i + 1}`); }
      }
    });
  }
  const out = [];
  for (const [rule, sev, , text] of rules) {
    const at = hits.get(rule); if (!at) continue;
    out.push({ sev, rule, key: `source|${rule}`, where: at[0], text: `${at.length}× ${text}`, evidence: at.slice(0, 6).join(", ") + (at.length > 6 ? `, +${at.length - 6} more` : ""), count: at.length });
  }
  if (big.length) out.push({ sev: "info", rule: "big-file", key: "source|big-file", where: big[0].split(" ")[0], text: `front-end file over ${bigFileKb} KB: ${big.join(", ")} — every visit parses all of it; split by screen` });
  return out;
}

/** Default dirs when the config names none: the usual front-end folders that exist. */
export const defaultSourceDirs = repo => ["public", "src", "app", "web", "client", "pages", "components", "static", "templates", "views", "index.html"].filter(d => existsSync(join(repo, d)));
