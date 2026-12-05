// page-scripts.js — expressions evaluated in the page. Each returns plain JSON.

// Layout: sideways scroll, elements past the right edge, and text squeezed into a
// column a letter or two wide (the large-text bug). `root` is a CSS selector for the visible screen, or body.
export const LAYOUT = root => `(() => {
  const out = [], de = document.documentElement, W = de.clientWidth;
  if (de.scrollWidth > W + 1) out.push({ rule: "sideways-scroll", text: "the page scrolls sideways (" + de.scrollWidth + "px wide at " + W + ")" });
  const vis = el => { const r = el.getBoundingClientRect(); if (!r.width || !r.height) return false; const cs = getComputedStyle(el); return cs.visibility !== "hidden" && cs.display !== "none"; };
  const scope = ${JSON.stringify(root || "")} ? ([...document.querySelectorAll(${JSON.stringify(root || "body")})].find(vis) || document.body) : document.body;
  const path = el => { const p = []; for (let n = el; n && n.nodeType === 1 && p.length < 3; n = n.parentElement) { let s = n.tagName.toLowerCase(); if (n.id) { p.unshift(s + "#" + n.id); break; } const c = (n.className || "").toString().trim().split(/\\s+/)[0]; if (c) s += "." + c; p.unshift(s); } return p.join(" > "); };
  // Elements poking past the right edge, outermost only, ignoring ones inside a scroller.
  const wide = [];
  for (const el of scope.querySelectorAll("*")) {
    if (wide.length >= 4 || !vis(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.right <= W + 2 || r.left >= W) continue;
    let clipped = false;
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p); if (/(auto|scroll|hidden|clip)/.test(o.overflowX)) { clipped = true; break; } }
    if (clipped || wide.some(w => w.contains(el))) continue;
    if (getComputedStyle(el).position === "fixed" && r.left > W - 4) continue;
    wide.push(el);
    out.push({ rule: "past-right-edge", key: path(el), text: "<" + path(el) + "> runs " + Math.round(r.right - W) + "px past the right edge" });
  }
  const walk = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT), seen = new Set();
  for (let n; (n = walk.nextNode()) && out.length < 10;) {
    const t = n.textContent.trim(), el = n.parentElement;
    if (t.length < 4 || !/\\p{L}{4}/u.test(t) || seen.has(el) || !el.offsetParent) continue;
    seen.add(el);
    const cs = getComputedStyle(el); if (cs.visibility === "hidden" || cs.writingMode !== "horizontal-tb") continue;
    const r = document.createRange(); r.selectNodeContents(n);
    const box = r.getBoundingClientRect(), fs = parseFloat(cs.fontSize);
    if (!box.width || !box.height || el.closest(".sr-only, .visually-hidden, [aria-hidden=true], svg")) continue;
    if (cs.overflow !== "visible" || cs.textOverflow === "ellipsis" || cs.whiteSpace === "nowrap") continue;
    if (box.width < fs * 1.6 && box.height > fs * 3) out.push({ rule: "squeezed-text", key: path(el), text: "text squeezed into a column " + Math.round(box.width) + "px wide: \\"" + t.slice(0, 40) + "\\" in <" + path(el) + ">" });
  }
  return out;
})()`;

// Copy (reading pass, deterministic half): visible text of the screen, plus leaks and placeholder copy.
export const COPY = root => `(() => {
  const vis = el => { const r = el.getBoundingClientRect(); if (!r.width || !r.height) return false; const cs = getComputedStyle(el); return cs.visibility !== "hidden" && cs.display !== "none" && cs.opacity !== "0"; };
  const scope = ${JSON.stringify(root || "")} ? ([...document.querySelectorAll(${JSON.stringify(root || "body")})].find(vis) || document.body) : document.body;
  const text = (scope.innerText || "").replace(/[ \\t]+/g, " ").replace(/\\n{3,}/g, "\\n\\n").trim();
  const attrs = [...scope.querySelectorAll("[placeholder],[aria-label],[title],img[alt]")].filter(vis).map(e => e.getAttribute("placeholder") || e.getAttribute("aria-label") || e.getAttribute("title") || e.getAttribute("alt")).filter(Boolean);
  const out = [];
  const lines = text.split("\\n").concat(attrs);
  const RULES = [
    ["server-error-text", "fail", /(Fatal error|Parse error|Uncaught \\w*(Exception|Error)|Traceback \\(most recent call last\\)|Stack trace:|(^|\\s)(Warning|Notice|Deprecated): .{0,200} on line \\d+|Exception in thread|Internal Server Error|SQLSTATE\\[|Whoops, looks like something went wrong|at [\\w.$<>]+ \\([^)]*:\\d+:\\d+\\))/],
    ["leaked-value", "fail", /(^|[\\s(:])(undefined|NaN|\\[object Object\\]|Invalid Date|null)([\\s).,:]|$)/],
    ["template-leak", "fail", /\\{\\{[^}]*\\}\\}|\\$\\{[^}]*\\}|%[sd]\\b|__[A-Z_]+__/],
    ["placeholder-copy", "warn", /\\b(lorem ipsum|dolor sit amet|TODO|FIXME|TBD|XXX|asdf|placeholder text|sample text|test test)\\b/i],
    ["doubled-word", "warn", /\\b(\\p{L}{2,})\\s+\\1\\b/iu],
    ["plural-1", "warn", /\\b1 (?!of\\b)(\\p{L}+[^s\\s]s)\\b(?! ago)/u],
    ["plural-0-singular", "info", /\\b(0|[2-9]|\\d{2,}) (item|task|day|person|file|comment|message|note|result|event|hour|minute|week|month|year)\\b(?!s)/i],
  ];
  for (const l of lines) for (const [rule, sev, re] of RULES) { const m = l.match(re); if (m) out.push({ rule, sev, text: l.trim().slice(0, 120), match: m[0].trim() }); }
  // Empty states with no way forward: "no X yet", "nothing here" with no button or link nearby.
  for (const el of scope.querySelectorAll("p, div, span, li, td")) {
    if (el.children.length > 2 || !vis(el)) continue;
    const t = (el.innerText || "").trim();
    if (t.length > 120 || !/^(no |nothing|empty|you have no|there are no|there's nothing)/i.test(t)) continue;
    const box = el.closest("section, article, li, .card, main") || el.parentElement;
    if (box && !box.querySelector("button, a[href], [role=button]")) out.push({ rule: "dead-end-empty", sev: "info", text: t.slice(0, 100) });
  }
  return { text, out };
})()`;

// Visible same-origin links on the page (a link in a hidden row isn't one anybody can follow).
export const HREFS = `[...document.querySelectorAll("a[href]")].filter(a => !a.checkVisibility || a.checkVisibility()).map(a => a.getAttribute("href")).filter(h => h && h.startsWith("/") && !h.startsWith("//"))`;

// Visible links to other sites.
export const EXTERNAL = `[...document.querySelectorAll("a[href^='http']")].filter(a => !a.checkVisibility || a.checkVisibility()).map(a => a.href).filter(h => !h.startsWith(location.origin))`;

// Default text scale: root font-size times scale, which is what browser text-size settings do to rem-based CSS.
export const TEXT_SCALE = s => `(() => { const h = document.documentElement; h.style.fontSize = (parseFloat(getComputedStyle(h).fontSize) * ${s}) + "px"; return true; })()`;
