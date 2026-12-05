// craft.js — measured checks for what axe and the probes don't see, found by comparing against a full design critique:
//   - shape contrast (WCAG 1.4.11): dots, pips, bars, rings and control edges that carry meaning but sit under 3:1
//   - colour-only status: a "late"/"error"/"warn" item that differs from its neighbours only in colour (WCAG 1.4.1)
//   - cut-off text: an ellipsis or clip that actually hides words, worst in titles, buttons and tabs
//   - zoom blocked: a viewport meta with maximum-scale < 2 or user-scalable=no, also as an iPhone and an Android phone
//     see it (apps often add it only for one platform, so a desktop run never sees it)
// Each returns plain JSON from the page.

// Shared in-page helpers: computed colour → [r,g,b,a], composited background behind an element, contrast ratio.
const HELPERS = `
  // rgb()/rgba() directly; anything else (color(srgb …) from color-mix, oklch, lab…) by painting one canvas pixel.
  const cx = (window.__fbCx ||= Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true })), memo = (window.__fbMemo ||= new Map());
  const rgba = s => { s = String(s); const m = s.match(/^rgba?\\(([^)]+)\\)$/); if (m) { const p = m[1].split(/[ ,\\/]+/).filter(Boolean).map(parseFloat); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; }
    if (!s || s === "transparent" || s === "none") return null; if (memo.has(s)) return memo.get(s);
    cx.clearRect(0, 0, 1, 1); cx.fillStyle = "rgba(0,0,0,0)"; cx.fillStyle = s; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; const v = d[3] ? [d[0], d[1], d[2], d[3] / 255] : [0, 0, 0, 0]; memo.set(s, v); return v; };
  const over = (top, under) => { const a = top[3] + under[3] * (1 - top[3]); if (!a) return [255, 255, 255, 1]; return [0, 1, 2].map(i => (top[i] * top[3] + under[i] * under[3] * (1 - top[3])) / a).concat(a); };
  const bgBehind = el => { const layers = []; for (let n = el; n && n.nodeType === 1; n = n.parentElement) { const c = rgba(getComputedStyle(n).backgroundColor); if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; } } let out = [255, 255, 255, 1]; for (const c of layers.reverse()) out = over(c, out); return out; };
  const lum = c => { const [r, g, b] = c.slice(0, 3).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const vis = el => { if (!el.getClientRects().length) return false; if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight * 3 && r.right > 0 && r.left < innerWidth; };
  const path = el => { const p = []; for (let n = el; n && n.nodeType === 1 && p.length < 3; n = n.parentElement) { let s = n.tagName.toLowerCase(); if (n.id) { p.unshift(s + "#" + n.id); break; } const c = (n.className && n.className.baseVal === undefined ? n.className : "").toString().trim().split(/\\s+/)[0]; if (c) s += "." + c; p.unshift(s); } return p.join(" > "); };
  const ownText = el => [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
`;

export const CRAFT = root => `(() => {
  ${HELPERS}
  const scope = ${JSON.stringify(root || "")} ? ([...document.querySelectorAll(${JSON.stringify(root || "body")})].find(vis) || document.body) : document.body;
  const out = [], all = [...scope.querySelectorAll("*")].filter(el => !el.closest("svg, [hidden], template, script, style, .sr-only, .visually-hidden") || el.tagName === "svg");
  const inert = el => el.matches(":disabled") || el.closest("[aria-disabled=true], [inert], fieldset:disabled");

  // 1. Shape contrast. A shape: small, no text of its own, painted with a fill or border that differs from what's
  //    behind it (so it's meant to be seen). A control edge: an input/checkbox/switch whose fill matches its background,
  //    so its border is all that shows where it is.
  const shapes = new Map();
  for (const el of all) {
    if (inert(el) || !vis(el)) continue;
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el), small = Math.max(r.width, r.height) <= 48 && Math.min(r.width, r.height) >= 3;
    const behind = bgBehind(el.parentElement || el), fill = rgba(cs.backgroundColor), bw = parseFloat(cs.borderTopWidth) || 0, border = bw >= 1 && cs.borderTopStyle !== "none" ? rgba(cs.borderTopColor) : null;
    const control = el.matches("input:not([type=hidden]):not([type=range]):not([type=color]), select, textarea, [role=checkbox], [role=switch], [role=radio]");
    let paint = null, what = "";
    if (control) {
      const own = fill && fill[3] > 0 ? over(fill, behind) : behind;
      if (border && ratio(own, behind) < 3) { paint = over(border, behind); what = "control edge"; }
      else if (fill && fill[3] > 0) { paint = own; what = "control"; }
    } else if (small && !el.matches("img, svg, video, canvas, picture, iframe, object, embed") && !ownText(el) && !el.textContent.trim() && !el.querySelector("img, svg, video, canvas, input")) {
      if (fill && fill[3] > 0.05) { paint = over(fill, behind); what = r.width <= 16 && r.height <= 16 ? "dot" : "shape"; }
      else if (border && border[3] > 0.05 && bw >= 2) { paint = over(border, behind); what = "ring"; }
    }
    if (!paint) continue;
    const k = ratio(paint, behind);
    // ~1:1 is a spacer or a hidden-on-purpose shape, not a faint one; 3:1 passes.
    if (k >= 3 || k < 1.1) continue;
    const name = path(el), key = name + "|" + what;
    if (shapes.has(key)) { shapes.get(key).n++; continue; }
    shapes.set(key, { n: 1 });
    out.push({ rule: "shape-contrast-1.4.11", sev: control || what === "dot" || what === "ring" ? "warn" : "info", key, example: "<" + name + "> " + k.toFixed(2) + ":1",
      text: what + " <" + name + "> is " + k.toFixed(2) + ":1 against what's behind it (" + Math.round(r.width) + "×" + Math.round(r.height) + "px); a shape that carries meaning needs 3:1" });
    if (out.length > 60) break;
  }

  // 2. Colour-only status. An element whose class or data attribute names a status, next to a sibling of the same
  //    kind without it, that adds no word, icon or label — only colour.
  const STATUS = /(^|[-_ ])(late|overdue|past-?due|error|danger|warn(ing)?|urgent|fail(ed)?|missed|critical|alert|invalid|behind|at-?risk|stale|blocked)([-_ ]|$)/i;
  const WORD = /\\b(late|overdue|past due|due|error|warning|urgent|failed|missed|critical|invalid|behind|at risk|blocked|stale)\\b/i;
  const tokens = el => [...el.classList].concat(Object.entries(el.dataset || {}).map(([k, v]) => k + "-" + v));
  const markers = el => el.querySelectorAll("svg, img, [class*=icon], [class*=badge], [class*=chip], [class*=tag], [role=img]").length;
  const named = el => WORD.test([el.innerText, el.getAttribute("aria-label"), el.getAttribute("title"), el.getAttribute("aria-description"), ...[...el.querySelectorAll("[aria-label], [title]")].map(n => n.getAttribute("aria-label") || n.getAttribute("title"))].join(" "));
  const looks = el => { const c = getComputedStyle(el); return [c.color, c.backgroundColor, c.borderTopColor, c.borderLeftColor, c.boxShadow, c.outlineColor].join("|"); };
  const seenStatus = new Set();
  for (const el of all) {
    const st = tokens(el).find(t => STATUS.test(t));
    if (!st || !vis(el) || !el.parentElement) continue;
    const base = [...el.classList].filter(c => !STATUS.test(c));
    const peer = [...el.parentElement.children].find(s => s !== el && s.tagName === el.tagName && !tokens(s).some(t => STATUS.test(t)) && base.some(c => s.classList.contains(c)) && vis(s));
    if (!peer || looks(peer) === looks(el)) continue;
    // ...and look one level in: the colour may be on a child (a ring on the checkbox inside the row).
    if (markers(el) > markers(peer) || named(el)) continue;
    const key = base[0] + "|" + st;
    if (seenStatus.has(key)) continue;
    seenStatus.add(key);
    out.push({ rule: "colour-only-status-1.4.1", sev: "warn", key, example: "." + base[0] + " ." + st,
      text: "\\"" + st + "\\" <" + path(el) + "> looks different from its neighbours only by colour: add a word, an icon or a label (\\"" + (el.innerText || "").trim().slice(0, 40) + "\\")" });
  }

  // 3. Cut-off text: an ellipsis, a line clamp or a clip that hides words right now.
  const cut = new Set();
  for (const el of all) {
    if (!vis(el) || !ownText(el) && !el.matches("h1,h2,h3,h4,h5,h6,button,a,label,th,[role=tab],[role=heading]")) continue;
    const cs = getComputedStyle(el);
    const ell = cs.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1;
    const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3;
    const clamp = (cs.webkitLineClamp && cs.webkitLineClamp !== "none") && el.scrollHeight - el.clientHeight >= lh * 0.6;
    const clip = !ell && cs.whiteSpace === "nowrap" && /(hidden|clip)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 4;
    if (!ell && !clamp && !clip) continue;
    const full = (el.textContent || "").replace(/\\s+/g, " ").trim();
    if (full.length < 4) continue;
    const key = path(el);
    if (cut.has(key)) continue;
    cut.add(key);
    const prominent = el.matches("h1,h2,h3,h4,h5,h6,button,[role=tab],[role=heading],th,label,nav a,header *") || parseFloat(cs.fontSize) >= 18;
    const shown = Math.max(1, Math.round(full.length * (clamp ? el.clientHeight / Math.max(el.scrollHeight, 1) : el.clientWidth / Math.max(el.scrollWidth, 1))));
    out.push({ rule: "cut-off-text", sev: prominent ? "warn" : "info", key, example: "\\"" + full.slice(0, Math.min(shown, 24)) + "…\\"",
      text: (clamp ? "clamped" : ell ? "ellipsised" : "clipped") + " text in <" + key + ">: shows about \\"" + full.slice(0, shown).trim() + "…\\" of \\"" + full.slice(0, 60) + (full.length > 60 ? "…" : "") + "\\"" + (el.getAttribute("title") ? " (the rest is only in a hover tooltip)" : "") });
    if (cut.size > 40) break;
  }
  return out;
})()`;

/** The viewport meta as the page leaves it, and what it does to zoom. */
export const VIEWPORT_META = `(() => { const m = document.querySelector('meta[name=viewport]'); return m ? m.getAttribute("content") : null; })()`;

export function zoomBlocked(content) {
  if (!content) return "";
  const kv = Object.fromEntries(content.split(/[,;]/).map(p => p.trim().toLowerCase().split("=").map(s => s && s.trim())).filter(p => p[0]));
  if (kv["user-scalable"] === "no" || kv["user-scalable"] === "0") return "user-scalable=no";
  const max = parseFloat(kv["maximum-scale"]);
  if (!Number.isNaN(max) && max < 2) return `maximum-scale=${kv["maximum-scale"]}`;
  return "";
}

// Phones as the app sees them: some apps add the zoom block only when the user agent says iPhone.
export const PHONE_AGENTS = {
  iPhone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  Android: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
};
