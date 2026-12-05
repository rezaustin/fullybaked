// run.js — the mobile half of an audit: every screen × appearance (light/dark) × text size (default/largest), on the
// iOS Simulator or an Android device/emulator. Screens are reached by launching, deep links and taps by label.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { iosDriver } from "./ios.js";
import { androidDriver } from "./android.js";
import { decodePng } from "./png.js";
import { screenFindings, screenText } from "./checks.js";
import { identicalScreens } from "../findings.js";

const sleep = ms => new Promise(r => setTimeout(r, ms));
const slug = s => String(s).replace(/[^\w.-]+/g, "_");

/** Finds a node by label (string: exact or contained, case-insensitive; or RegExp) and taps its centre. */
async function tapLabel(d, want) {
  for (let i = 0; i < 8; i++) {
    const t = d.tree();
    const m = t.nodes.filter(n => n.frame.w > 0 && (want instanceof RegExp ? want.test(n.label) : n.label.toLowerCase() === String(want).toLowerCase()))
      .concat(want instanceof RegExp ? [] : t.nodes.filter(n => n.frame.w > 0 && n.label.toLowerCase().includes(String(want).toLowerCase())));
    const n = m.find(n => n.interactive) || m[0];
    if (n && n.frame.y + n.frame.h / 2 < (t.screen?.h || 1e9)) return d.tap(n.frame.x + n.frame.w / 2, n.frame.y + n.frame.h / 2);
    if (i < 5) await d.scroll(); else await sleep(400);   // below the fold (often, at the largest text size)
  }
  throw new Error(`nothing labelled "${want}" to tap`);
}

export async function mobileRun(cfg, { want, mk, done, SHOTS, OUT, log, quick }) {
  const checks = {
    a11y: want("mobile-a11y") ? mk("mobile-a11y", "Accessibility (what VoiceOver/TalkBack read)", "a11y") : null,
    layout: want("mobile-layout") ? mk("mobile-layout", "Layout at the largest text size", "layout") : null,
    contrast: want("mobile-contrast") ? mk("mobile-contrast", "Contrast (measured from screenshots)", "a11y") : null,
    copy: want("mobile-copy") ? mk("mobile-copy", "Copy & reading pass", "copy") : null,
    stability: want("mobile-stability") ? mk("mobile-stability", "Launch & stability", "perf") : null,
  };
  const d = cfg.platform === "ios" ? await iosDriver(cfg, log) : await androidDriver(cfg, log);
  log(`${d.platform}: ${d.bundle} on ${d.device}`);
  const appearances = quick ? cfg.themes.slice(0, 1) : cfg.themes;
  const sizes = quick ? ["default"] : (cfg.textSizes || ["default", "largest"]);
  let screens = (cfg.screens?.list || []).map(s => typeof s === "string" ? (/^[a-z][\w+.-]*:/.test(s) ? { name: s.replace(/^[a-z][\w+.-]*:\/*/, "") || "home", open: s } : { name: s }) : s);
  if (!screens.length) screens = [{ name: "launch" }];
  if (cfg.only?.length) screens = screens.filter(s => cfg.only.includes(s.name));
  const states = new Map(), corpus = [], launches = [], words = new Map();
  try {
    for (const appearance of appearances) {
      d.appearance(appearance);
      for (const size of sizes) {
        d.textSize(size);
        for (const s of screens) {
          const at = { screen: s.name, viewport: `${size} text`, theme: appearance };
          try {
            const ms = await d.launch();   // fresh each screen, so steps always start from the same place
            launches.push(ms);
            if (s.open) await d.open(s.open);
            for (const step of s.steps || []) {
              if (step.tap) await tapLabel(d, step.tap);
              else if (step.type) await d.type(step.type);
              else if (step.back) await d.back();
              else if (step.wait) await sleep(step.wait);
              else if (step.at) await d.tap(step.at[0], step.at[1]);
            }
            const tree = d.tree();
            if (tree.blockedBy) throw new Error(`a system dialog covers the app: ${tree.blockedBy}`);
            if (!tree.nodes.length) throw new Error("the accessibility tree is empty (app not in front?)");
            const shotName = `${slug(s.name)}-${appearance}-${size}.png`, file = join(SHOTS, shotName);
            let img = null, px = null;
            if (d.shot(file)) try { img = decodePng(readFileSync(file)); px = tree.screen?.w ? img.w / tree.screen.w : null; } catch (e) { log(`screenshot: ${e.message}`); }
            const state = { screen: s.name, appearance, size, platform: d.platform, unit: d.unit, minTarget: cfg.minTarget || d.minTarget, tree, img, px };
            states.set(`${s.name}|${appearance}|${size}`, state);
            if (size === sizes[0] && appearance === appearances[0]) { corpus.push(`=== ${s.name} ===\n${screenText(tree)}`); words.set(s.name, screenText(tree)); }
            const base = states.get(`${s.name}|${appearance}|default`);
            for (const f of screenFindings(state, size === "default" ? null : base)) {
              const c = checks[f.check.replace("mobile-", "")]; if (!c) continue;
              c.add({ sev: f.sev, rule: f.rule, key: f.key, text: f.text, units: [f.unit], shot: f.sev === "info" ? undefined : shotName, ...at });
            }
          } catch (e) {
            (checks.stability || checks.a11y)?.add({ sev: "fail", rule: "screen-unreachable", key: `unreach|${s.name}|${e.message}`, text: `couldn't reach the screen: ${e.message}`, ...at });
          }
        }
      }
    }
    if (checks.stability) {
      const c = checks.stability;
      for (const x of d.crashes()) c.add({ sev: "fail", rule: "crash", text: `the app crashed: ${x.text}${x.file ? ` (${x.file})` : ""}` });
      if (!d.running()) c.add({ sev: "fail", rule: "not-running", text: "the app wasn't running at the end of the audit" });
      if (launches.length) {
        const sorted = [...launches].sort((a, b) => a - b), med = sorted[Math.floor(sorted.length / 2)];
        c.add({ sev: med > 5000 ? "warn" : "info", rule: "launch-time", text: `launch to first screen: median ${(med / 1000).toFixed(1)} s over ${launches.length} launches (slowest ${(sorted.at(-1) / 1000).toFixed(1)} s)${med > 5000 ? (d.platform === "android" ? "; Android vitals call a 5 s cold start excessive" : "; Apple asks for the first frame within 400 ms and the app usable soon after") : ""}` });
      }
    }
  } finally { d.restore(); }
  writeFileSync(join(OUT, "copy.txt"), corpus.join("\n\n") + "\n");
  if (checks.copy && words.size > 1) identicalScreens(words, checks.copy);   // steps that never left the first screen
  for (const c of Object.values(checks)) if (c) { c.note = `${screens.length} screen${screens.length === 1 ? "" : "s"} × ${appearances.length} appearance${appearances.length === 1 ? "" : "s"} × ${sizes.length} text size${sizes.length === 1 ? "" : "s"} on ${d.device}`; done(c); }
  return { screens: screens.map(s => s.name), device: d.device, platform: d.platform, appearances, sizes };
}
