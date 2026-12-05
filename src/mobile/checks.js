// checks.js — what the toolkit measures on a native screen, from the accessibility tree (what VoiceOver and TalkBack
// read) and the screenshot. Pure functions over normalized nodes, so they are tested without a device.
//
// Thresholds: WCAG 2.2 2.5.8 (24×24 minimum: fail), Apple HIG (44×44 pt) and Material 3 (48×48 dp) (warn);
// WCAG 1.4.3 contrast (4.5:1, 3:1 for large text); 1.4.4 / Dynamic Type and font scale (largest text).

import { boxContrast, hex } from "./png.js";

const ASSET_NAME = /^(ic|img|btn|icon|image|button|imageview|view|nav)[_-]?\w*$|^IMG_\d+|\.(png|jpe?g|svg|pdf)$|^[a-z]+(_[a-z0-9]+)+$|^button\d*$|^R\.id\./i;
const COPY_RULES = [
  ["server-error-text", "fail", /(Fatal error|Parse error|Uncaught \w*(Exception|Error)|Traceback \(most recent call last\)|Stack trace:|(^|\s)(Warning|Notice|Deprecated): .{0,200} on line \d+|Exception in thread|Internal Server Error|SQLSTATE\[|Whoops, looks like something went wrong|at [\w.$<>]+ \([^)]*:\d+:\d+\))/],
  ["leaked-value", "fail", /(^|[\s(:])(undefined|NaN|\[object Object\]|Invalid Date|null)([\s).,:]|$)/],
  ["template-leak", "fail", /\{\{[^}]*\}\}|\$\{[^}]*\}|%[sd@]\b|%\d\$[sd@]|__[A-Z_]+__/],
  ["placeholder-copy", "warn", /\b(lorem ipsum|dolor sit amet|TODO|FIXME|TBD|asdf|placeholder text|sample text)\b/i],
  ["doubled-word", "warn", /\b(\p{L}{2,})\s+\1\b/iu],
  ["plural-1", "warn", /\b1 (?!of\b)(\p{L}+[^s\s]s)\b(?! ago)/u],
];
const desc = n => `${n.role}${n.label ? ` "${n.label.slice(0, 40)}"` : ""}${n.id ? ` (${n.id.split("/").pop()})` : ""}`;
const onScreen = (n, S) => n.frame.w > 0 && n.frame.h > 0 && n.frame.y < S.h && n.frame.y + n.frame.h > 0 && n.frame.x < S.w && n.frame.x + n.frame.w > 0;
const inter = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const contains = (a, b) => b.x >= a.x - 1 && b.y >= a.y - 1 && b.x + b.w <= a.x + a.w + 1 && b.y + b.h <= a.y + a.h + 1;

/**
 * One screen state → findings. s: { screen, appearance, size, platform, unit, minTarget, tree: {nodes, screen},
 * img?: decoded PNG, px?: pixels per point/dp }. `base` is the same screen at default text size (for comparisons).
 * Returns [{ check, sev, rule, key, text, unit }].
 */
export function screenFindings(s, base = null) {
  const out = [], S = s.tree.screen || { w: 400, h: 900 }, nodes = s.tree.nodes.filter(n => onScreen(n, S));
  const tag = `${s.screen}`;
  const add = (check, sev, rule, key, text) => out.push({ check, sev, rule, key: `${rule}|${tag}|${key}`, text, unit: `m:${rule}|${tag}|${key}` });
  const big = s.size !== "default";

  // Tap targets and names (VoiceOver/TalkBack).
  for (const n of nodes.filter(n => n.interactive && n.enabled)) {
    // `hit` is the area hit-testing proved reaches this control (web views report only its text's box).
    const { w, h } = n.hit || n.frame, short = Math.min(w, h);
    // A link inside a run of text is exempt from the size rule (WCAG 2.5.8 inline exception).
    if (short < s.minTarget && !n.inlineLink && !big) {
      const sev = short < 24 ? "fail" : "warn";
      add("mobile-a11y", sev, sev === "fail" ? "target-size-2.5.8" : "target-size-platform", desc(n), `tap target ${Math.round(w)}×${Math.round(h)}${s.unit}, under ${sev === "fail" ? "24×24 (WCAG 2.5.8)" : `${s.minTarget}×${s.minTarget}${s.unit} (${s.platform === "ios" ? "Apple HIG" : "Material 3"})`} — ${desc(n)}`);
    }
    if (!n.label && !n.value) {
      if (n.field && n.hint) add("mobile-a11y", "warn", "field-hint-only", desc(n), `text field named only by its hint "${n.hint.slice(0, 40)}": the hint goes away once they type — ${desc(n)}`);
      else add("mobile-a11y", "fail", "no-name-4.1.2", `${n.role}@${Math.round(n.frame.x)},${Math.round(n.frame.y)}`, `${n.role} with no accessible name: ${s.platform === "ios" ? "VoiceOver" : "TalkBack"} says only "${n.role.toLowerCase()}" (at ${Math.round(n.frame.x)},${Math.round(n.frame.y)}${n.id ? `, ${n.id.split("/").pop()}` : ""})`);
    } else if (n.label && ASSET_NAME.test(n.label.trim())) add("mobile-a11y", "warn", "asset-name-label", desc(n), `label reads like a file or id, not words: "${n.label.slice(0, 40)}" — ${desc(n)}`);
  }
  // Images: a meaningful image needs a name; a decorative one should be hidden from the screen reader.
  // (An icon inside a labelled control is read with the control, so it needs nothing of its own.)
  const bare = nodes.filter(n => n.image && !n.interactive && !n.inControl && !n.label && n.frame.w >= 24 && n.frame.h >= 24);
  if (bare.length) add("mobile-a11y", "info", "image-unnamed", "", `${bare.length} image${bare.length === 1 ? "" : "s"} with no description (e.g. ${Math.round(bare[0].frame.w)}×${Math.round(bare[0].frame.h)}${s.unit} at ${Math.round(bare[0].frame.x)},${Math.round(bare[0].frame.y)}): name each, or hide it from the screen reader if it's decoration`);
  // Two controls a screen reader can't tell apart.
  const byLabel = new Map();
  for (const n of nodes.filter(n => n.interactive && n.label)) byLabel.set(n.label.toLowerCase(), [...(byLabel.get(n.label.toLowerCase()) || []), n]);
  for (const [l, list] of byLabel) if (list.length > 1 && new Set(list.map(n => n.role)).size === 1 && list.length <= 4 && !/^(more|edit|delete|remove|open|show|view|next|close)$/.test(l))
    add("mobile-a11y", "info", "same-name-controls", l, `${list.length} ${list[0].role.toLowerCase()}s are all called "${list[0].label.slice(0, 40)}": add what each one is for`);
  if (!big && nodes.length > 6 && !nodes.some(n => n.heading)) add("mobile-a11y", "info", "no-headings", "", "no headings on this screen: screen-reader users can't jump between sections");

  // Layout at the largest text size: off the screen, cut off, overlapping — compared with the default size.
  if (big) {
    for (const n of s.tree.nodes.filter(n => n.label && !n.inScroller && n.frame.w > 0 && n.frame.y < S.h)) {
      if (n.frame.x + n.frame.w > S.w + 2 || n.frame.x < -2) {
        const row = s.tree.nodes.filter(o => o.role === n.role && Math.abs(o.frame.y - n.frame.y) < 3 && Math.abs(o.frame.h - n.frame.h) < 3);
        const by = Math.round(Math.max(n.frame.x + n.frame.w - S.w, -n.frame.x));
        if (row.length >= 3) add("mobile-layout", "info", "row-past-edge", `${n.role}@${Math.round(n.frame.y)}`, `a row of ${row.length} ${n.role.toLowerCase()}s runs past the edge at the largest text size (${desc(n)}, ${by}${s.unit}): fine if it scrolls sideways and shows that it does`);
        else add("mobile-layout", "fail", "off-screen-large-text", desc(n), `at the largest text size ${desc(n)} runs ${by}${s.unit} off the screen`);
      }
      if (/(…|\.\.\.)$/.test(n.label) && !(base?.tree.nodes || []).some(b => b.label === n.label)) add("mobile-layout", "warn", "truncated-large-text", desc(n), `cut off at the largest text size: "${n.label.slice(-40)}"`);
    }
    const texts = nodes.filter(n => n.text && n.label);
    for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
      const [a, b] = [texts[i].frame, texts[j].frame];
      if (contains(a, b) || contains(b, a)) continue;
      const o = inter(a, b);
      if (o > 0.25 * Math.min(a.w * a.h, b.w * b.h)) add("mobile-layout", "warn", "overlapping-text", `${texts[i].label.slice(0, 20)}/${texts[j].label.slice(0, 20)}`, `text overlaps at the largest text size: "${texts[i].label.slice(0, 30)}" and "${texts[j].label.slice(0, 30)}"`);
    }
    if (base) {
      const lost = (base.tree.nodes || []).filter(b => b.interactive && b.label && onScreen(b, S) && !s.tree.nodes.some(n => n.label === b.label));
      if (lost.length && lost.length <= 6) add("mobile-layout", "info", "gone-at-large-text", lost.map(b => b.label).join("|").slice(0, 60), `at the largest text size these controls are no longer reachable without scrolling or are gone: ${lost.map(b => `"${b.label.slice(0, 24)}"`).join(", ")}`);
    }
  }

  // Contrast, measured from the screenshot under each piece of text.
  // Text elements only: a control's box also holds its icon and chevron, which would be measured instead of the words.
  const covered = n => nodes.some(o => o !== n && o.interactive && inter(o.frame, n.frame) > 0.15 * n.frame.w * n.frame.h && !contains(o.frame, n.frame) && !contains(n.frame, o.frame));
  if (s.img && s.px) for (const n of nodes.filter(n => n.text && n.label && n.frame.h >= 8 && n.frame.w >= 8 && !covered(n))) {
    const r = boxContrast(s.img, { x: n.frame.x * s.px, y: n.frame.y * s.px, w: n.frame.w * s.px, h: n.frame.h * s.px });
    if (!r || r.ratio == null) continue;
    const large = n.heading || (n.frame.h >= 28 && n.frame.h < 48 && !n.label.includes("\n"));   // one line of ~18pt+ text, roughly
    const need = large ? 3 : 4.5;
    if (r.ratio < need) add("mobile-contrast", r.ratio < need - 0.5 ? "fail" : "warn", "contrast-1.4.3", `${desc(n)}|${s.appearance}`, `contrast ${r.ratio}:1 (needs ${need}:1${large ? ", large text" : ""}) — ${desc(n)}, ${hex(r.fg)} on ${hex(r.bg)}, measured from the screenshot`);
  }

  // Copy: the words on the screen.
  for (const n of nodes.filter(n => n.label)) for (const [rule, sev, re] of COPY_RULES) {
    const m = n.label.match(re); if (m) add("mobile-copy", sev, rule, m[0].trim(), `${rule.replace(/-/g, " ")}: "${n.label.slice(0, 80)}"`);
  }
  return out;
}

/** The screen's words, top to bottom, for the reading pass. */
export const screenText = tree => tree.nodes.filter(n => n.label).sort((a, b) => a.frame.y - b.frame.y || a.frame.x - b.frame.x).map(n => `${n.interactive ? `[${n.role}] ` : n.heading ? "# " : ""}${n.label}${n.value ? ` = ${n.value}` : ""}`).join("\n");
