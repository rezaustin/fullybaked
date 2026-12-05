// agent-prep.js — keeps the agent review small. Picks the screenshots worth showing, shrinks them, fingerprints them
// so the next run reviews only what changed, cuts copy.txt and the findings down to those screens, and estimates the
// tokens before anything is spent. Pure functions plus one headless-Chrome pass (no packages).

import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { launch, findChrome } from "./chrome.js";
import { estimateTokenCount, sliceByTokens } from "../vendor/tokenx/index.js";

export { estimateTokenCount, sliceByTokens };

/** Image tokens as Claude counts them: about w×h/750, after scaling the long edge to 1568 at most. */
export function imageTokens(w, h) {
  const s = Math.min(1, 1568 / Math.max(w, h));
  return Math.ceil((w * s) * (h * s) / 750);
}

/** PNG width and height from the IHDR chunk. */
export function pngSize(buf) {
  if (buf.length < 24 || buf.readUInt32BE(12) !== 0x49484452) return null;
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

/**
 * Web: "home-phone-light.png" → { screen: "home", viewport: "phone", variant: "light" } (variant: a theme or "2x").
 * Mobile (pass themes): "home-dark-largest.png" → { screen: "home", viewport: "largest", variant: "dark" }.
 */
export function parseShot(file, viewports, themes = null) {
  if (themes) {
    for (const t of themes) for (const v of [...viewports].sort((a, b) => b.length - a.length)) {
      const suf = `-${t}-${v}.png`;
      if (file.endsWith(suf) && file.length > suf.length) return { file, screen: file.slice(0, -suf.length), viewport: v, variant: t };
    }
    return null;
  }
  const m = file.match(/^(.+)-([^-]+)-([^-]+)\.png$/);
  if (!m || !viewports.includes(m[2])) return null;
  return { file, screen: m[1], viewport: m[2], variant: m[3] };
}

/**
 * Which shots the agent sees. Per screen and viewport: the first theme always; another theme only when a finding
 * for that screen names that theme alone (e.g. a dark-only contrast fail); text-scale shots (the toolkit keeps
 * those only when they show a problem) always. themes: "all" keeps every theme.
 */
export function selectShots(files, { viewports, themes, findings = [], all = false, mobile = false }) {
  const shots = files.map(f => parseShot(f, viewports, mobile ? themes : null)).filter(Boolean);
  const first = themes[0];
  const themeOnly = new Set();
  for (const f of findings) {
    const parts = String(f.where || "").split(" · ").map(s => s.trim());
    for (const t of themes.slice(1)) if (parts.includes(t)) for (const s of f.screens || []) themeOnly.add(`${s}|${t}`);
  }
  return shots.filter(s => all || !themes.includes(s.variant) || s.variant === first || themeOnly.has(`${s.screen}|${s.variant}`));
}

/** copy.txt → { screen: text } (sections start with "=== name"). */
export function splitCopy(text) {
  const out = {};
  let cur = null;
  for (const line of String(text || "").split("\n")) {
    const m = line.match(/^=== (.+?)(?: ===)?\s*$/);
    if (m) { cur = m[1]; out[cur] = ""; } else if (cur) out[cur] += line + "\n";
  }
  for (const k in out) out[k] = out[k].replace(/\n+$/, "\n");
  return out;
}

export const hashText = s => Bun.hash(String(s ?? "")).toString(16);

/** Bits that differ between two hex fingerprints (Infinity when lengths differ). */
export function hamming(a, b) {
  if (!a || !b || a.length !== b.length) return Infinity;
  let n = 0;
  for (let i = 0; i < a.length; i++) { let x = parseInt(a[i], 16) ^ parseInt(b[i], 16); while (x) { n += x & 1; x >>= 1; } }
  return n;
}

/**
 * Screens to review this run: new screens, screens whose words changed, and screens whose fingerprints moved more
 * than `tolerance` bits (anti-aliasing noise moves a few). Everything when the cache key changed or is missing.
 */
export function changedScreens(now, cache, key, tolerance = 6) {
  const all = Object.keys(now);
  if (!cache || cache.key !== key) return all;
  return all.filter(s => {
    const was = cache.screens?.[s], is = now[s];
    if (!was || was.copy !== is.copy) return true;
    return Object.entries(is.img).some(([f, h]) => hamming(h, was.img?.[f]) > tolerance);
  });
}

/** The automated findings for the screens under review, one line each, plus the app-wide ones. */
export function findingsDigest(report, screens, { maxLines = 120, maxGlobal = 30 } = {}) {
  const want = new Set(screens);
  const per = [], global = [];
  for (const c of report.checks || []) {
    if (c.id === "agent-review" || c.id === "scout") continue;
    for (const f of c.findings || []) {
      if (f.sev === "info") continue;
      const line = `- ${f.sev} · ${c.id}${f.rule ? `/${f.rule}` : ""} · ${f.where || "app"} — ${String(f.text).replace(/\s+/g, " ").slice(0, 220)}`;
      if (f.screens?.length) { if (f.screens.some(s => want.has(s))) per.push(line); } else global.push(line);
    }
  }
  const lines = [...per.slice(0, maxLines), ...(per.length > maxLines ? [`- …${per.length - maxLines} more in report.json`] : []),
    "", "App-wide:", ...global.slice(0, maxGlobal)];
  return lines.join("\n");
}

/** review.json → review.md, so the agent writes its review once. */
export function renderReview(j, meta = {}) {
  const md = [`# Agent review`, "", meta.line ? `_${meta.line}_` : "", "", String(j.summary || "").trim(), ""];
  const sec = (title, items, fmt) => { if (items?.length) md.push(`## ${title}`, "", ...items.map(fmt), ""); };
  const ev = f => (f.evidence ? ` — _${f.evidence}_` : "") + (f.carried ? ` (carried from ${f.carried})` : "");
  sec("Problems", (j.findings || []).filter(f => f.kind !== "copy"), f => `- **${f.sev}** · ${f.screen} · \`${f.rule}\` — ${f.text}${ev(f)}`);
  sec("Reading pass", (j.findings || []).filter(f => f.kind === "copy"), f => `- **${f.sev}** · ${f.screen} · \`${f.rule}\` — ${f.text}${ev(f)}`);
  sec("False positives in the automated findings", j.falsePositives, f => `- ${f.check}: ${f.text} — ${f.why}`);
  sec("What works", j.works, f => `- ${f.screen}: ${f.text}${f.evidence ? ` — _${f.evidence}_` : ""}`);
  return md.filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n");
}

/**
 * Shrinks the chosen shots to JPEG with the long edge ≤ maxEdge and fingerprints each (a 17×16 difference hash,
 * 256 bits) in one headless Chrome. Returns [{ file, out, w, h, hash }].
 */
export async function shrinkShots(shots, { from, to, maxEdge = 1000, quality = 0.8 }) {
  if (!findChrome()) throw new Error("no Chrome to shrink screenshots (set CHROME=/path/to/chrome)");
  const profile = mkdtempSync(join(tmpdir(), "fb-shrink-"));
  const page = await launch({ profile });
  try {
    await page.run(`window.__fbShrink = async (src, maxEdge, q) => {
      const img = new Image(); img.src = src; await img.decode();
      const s = Math.min(1, maxEdge / Math.max(img.width, img.height));
      const w = Math.round(img.width * s), h = Math.round(img.height * s);
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(img, 0, 0, w, h);
      const d = document.createElement("canvas"); d.width = 17; d.height = 16;
      const y = d.getContext("2d", { willReadFrequently: true }); y.drawImage(img, 0, 0, 17, 16);
      const px = y.getImageData(0, 0, 17, 16).data, g = i => px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114;
      let bits = "";
      for (let r = 0; r < 16; r++) for (let col = 0; col < 16; col++) bits += g(r * 17 + col) > g(r * 17 + col + 1) ? "1" : "0";
      let hash = ""; for (let i = 0; i < 256; i += 4) hash += parseInt(bits.slice(i, i + 4), 2).toString(16);
      return { data: c.toDataURL("image/jpeg", q).split(",")[1], w, h, hash };
    }; true`);
    const out = [];
    for (const s of shots) {
      const src = "data:image/png;base64," + readFileSync(join(from, s.file)).toString("base64");
      const r = await page.run(`__fbShrink(${JSON.stringify(src)}, ${maxEdge}, ${quality})`);
      const name = s.file.replace(/\.png$/, ".jpg");
      writeFileSync(join(to, name), Buffer.from(r.data, "base64"));
      out.push({ ...s, out: name, w: r.w, h: r.h, hash: r.hash });
    }
    return out;
  } finally { page.close(); try { rmSync(profile, { recursive: true, force: true }); } catch {} }
}

/** Drops shots until the estimate fits: other themes and text scales first, then desktop, then whole screens. */
export function fitBudget(shots, textTokens, maxTokens, firstTheme, overhead = 7000) {
  const cost = list => overhead + textTokens + list.reduce((n, s) => n + imageTokens(s.w, s.h), 0);
  let keep = [...shots];
  const dropped = [];
  const drop = pred => { while (cost(keep) > maxTokens) { const i = keep.findLastIndex(pred); if (i < 0) return; dropped.push(keep.splice(i, 1)[0]); } };
  drop(s => s.variant !== firstTheme);
  drop(s => s.viewport !== keep[0]?.viewport);
  drop(() => true);
  return { keep, dropped, tokens: cost(keep) };
}

/**
 * Which viewports after the first the agent sees (web only; phone apps' "viewports" are text sizes). The first
 * viewport always; another (e.g. desktop) for a screen only when a failing finding names that viewport and not the
 * first, on at most `maxScreens` screens (warnings and app-wide patterns are on nearly every screen: the periodic full
 * look covers them), or when its shot is new or moved more than `tolerance` bits since the agent last saw it (`sent`:
 * file → fingerprint from the cache). Everything when `due` (every few full reviews) or when there is no usable cache.
 */
export function pickViewports(shots, { viewports, findings = [], sent = null, due = false, tolerance = 6, maxScreens = 3 }) {
  const first = viewports[0];
  if (due || !sent) return shots;
  const named = new Set();
  for (const f of findings) {
    const parts = String(f.where || "").split(" · ").map(s => s.trim());
    if (f.sev !== "fail" || parts.includes(first) || (f.screens || []).length > maxScreens) continue;
    for (const v of viewports.slice(1)) if (parts.includes(v)) for (const s of f.screens || []) named.add(`${s}|${v}`);
  }
  return shots.filter(s => s.viewport === first || !viewports.includes(s.viewport) || named.has(`${s.screen}|${s.viewport}`)
    || hamming(s.hash, sent[s.out]) > tolerance);
}

/**
 * The whole review as one stream-json user message: the text, then every shot as a JPEG image block after a line
 * naming its file (so findings can cite it). The agent needs no tools and answers in one turn.
 */
export function buildMessage(text, shots, readJpeg) {
  const content = [{ type: "text", text }];
  for (const s of shots) {
    content.push({ type: "text", text: `shot: ${s.out}` });
    content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: readJpeg(s).toString("base64") } });
  }
  return { type: "user", message: { role: "user", content } };
}

/** The result line of a stream-json run (null when there is none). */
export function streamResult(stdout) {
  let res = null;
  for (const line of String(stdout).split("\n")) {
    if (!line.startsWith("{")) continue;
    try { const o = JSON.parse(line); if (o.type === "result") res = o; } catch {}
  }
  return res;
}
