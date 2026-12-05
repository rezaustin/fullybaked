// compare.js — is rez-audit better than all the upstream tools put together? Measure it.
//
// Boots ONE sample instance of the target and runs, each on its own and the way its docs say to use it:
//   axe-core        injected into every screen × viewport × theme (all WCAG A/AA + 2.2 tags, plus best-practice)
//   ux-ui-audit     probe-core on every state; heuristics, perception, LTR on the first theme; focus after real Tabs
//   impeccable      `impeccable detect --cdp` on every screen × viewport (first theme)
//   Lighthouse      the CLI against /, mobile and desktop, signed in
//   screen-check    the app's own scripts/screen-check.js (it boots its own copy: same commit, same seed)
//   make audit      the app's own report.json from scripts/audit.js (--make-audit=path), same commit
// then rez-audit itself against a fresh instance of the same commit and seed. Every upstream signal becomes a unit (rule × element/thing ×
// viewport); coverage = how many units rez-audit reports. False positives are judged the same way for everyone
// (WCAG exemptions on the element — disabled, inert, aria-hidden, not rendered, off-screen; inline links for
// target size; a name from placeholder/title; Lighthouse audits of the local server's transport). Duplicates are
// items a person reads twice: the same unit again, or the same defect family on the same screen from two checks.
//
//   bun scripts/compare.js examples/rez-hub.audit.js --app-clone=/path/to/clone [--make-audit=report.json]
// Writes compare-out/<time>/comparison.md + .json.

import { mkdirSync, writeFileSync, readFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { loadConfig } from "../src/config.js";
import { resolveSource, startTarget, freePort } from "../src/target.js";
import { launch } from "../src/chrome.js";
import { readRegistry, tool, ensureNpmTools, npmPath, binPath, ROOT } from "../src/tools.js";
import { signals, unitOf } from "../src/probe-map.js";
import { audit, normSel, lhFailing } from "../src/audit.js";

const args = Object.fromEntries(process.argv.slice(2).filter(a => a.startsWith("--")).map(a => { const [k, ...v] = a.slice(2).split("="); return [k, v.join("=") || true]; }));
const cfgFile = process.argv.slice(2).find(a => !a.startsWith("--"));
const cfg = await loadConfig(cfgFile);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sh = (cmd, opts = {}) => { const r = Bun.spawnSync(cmd, { stdout: "pipe", stderr: "pipe", ...opts }); return { code: r.exitCode, out: r.stdout.toString(), err: r.stderr.toString() }; };
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const OUT = resolve(args.out || join(ROOT, "compare-out", stamp));
mkdirSync(OUT, { recursive: true });
const log = (...a) => console.log(...a);
const screenName = s => s.replace(/^[#/]+/, "").replace(/[^\w.-]+/g, "_") || "home";
const PROBE = n => readFileSync(join(ROOT, "vendor/ux-ui-audit", `probe-${n}.js`), "utf8");

// tool → { items: [{ units: [...], family, screen, viewport, fp? }], ran: bool, note }
const T = {};
const tool_ = (id, note = "") => (T[id] = { items: [], note, fp: new Map() });
const LH_LOCAL_ONLY = new Set(["is-on-https", "redirects-http", "uses-http2", "uses-text-compression"]);
const FAMILY = [[/contrast/, "contrast"], [/target-size|tap/, "target"], [/heading-order|heading-skip|skipped-heading/, "heading"], [/image-alt|img-alt/, "alt"], [/(^|-)name($|-4)|^label$/, "name"], [/sideways|past-right-edge|horizontalOverflow/, "overflow"], [/focus-visible|focus-contrast/, "focus"], [/small-text|tiny-text/, "small-text"]];
const family = rule => (FAMILY.find(([re]) => re.test(rule || "")) || [])[1] || null;

const reg = readRegistry();
ensureNpmTools(reg, log);
const repo = resolveSource(cfg);
const target = await startTarget(cfg, { repo, log });
const base = target.base;
const scratch = mkdtempSync(join(tmpdir(), "rez-compare-"));
let page;
try {
  page = await launch({ profile: join(scratch, "p") });
  if (cfg.signIn?.url) await page.goto(base + cfg.signIn.url, cfg.signIn.wait || 1500);
  if (cfg.signIn?.check && !(await page.run(cfg.signIn.check))) throw new Error("sign-in failed");
  const startUrl = await page.run("location.href");
  let screens = cfg.screens.list || ["/"];
  if (cfg.screens.discover) screens = await page.run(cfg.screens.discover);
  if (args.screens) screens = screens.filter(s => args.screens.split(",").includes(screenName(s)));
  const show = async s => { if (s.startsWith("#")) { await page.run(`location.hash = ${JSON.stringify(s)}`); await sleep(cfg.waitMs); } else await page.goto(base + s, 1000 + cfg.waitMs); };
  const AXE = readFileSync(npmPath("axe-core/axe.min.js"), "utf8");
  const P = { core: PROBE("core"), heur: PROBE("heuristics"), perc: PROBE("perception"), ltr: PROBE("ltr"), focus: PROBE("focus") };
  const STATE = `window.__st = sel => { let el; try { el = document.querySelector(sel); } catch (e) {} if (!el) return ""; if (el.closest("[inert]")) return "inert"; if (el.closest("[aria-hidden=true]")) return "aria-hidden"; if (el.matches(":disabled") || el.closest("[aria-disabled=true], fieldset:disabled")) return "disabled"; const r = el.getBoundingClientRect(); if (!r.width || !r.height) return "not rendered"; const cs = getComputedStyle(el); if (cs.visibility === "hidden" || cs.display === "none" || cs.opacity === "0") return "invisible"; if (r.right <= 0 || r.left >= innerWidth) return "off-screen"; return ""; }; window.__weak = sel => { let el; try { el = document.querySelector(sel); } catch (e) {} return !!(el && (el.getAttribute("placeholder") || el.getAttribute("title"))); }; true`;
  const J = async src => { try { const v = await page.run(src); return typeof v === "string" ? JSON.parse(v) : v; } catch (e) { return {}; } };
  const axeT = tool_("axe-core", "every screen × viewport × theme"), probeT = tool_("ux-ui-audit probes", "core every state; heuristics/perception/LTR first theme; focus after 4 Tabs"), impT = tool_("impeccable detector", "--cdp, every screen × viewport");
  const impBin = binPath(tool(reg, "impeccable"));
  const t0 = Date.now();
  for (const v of cfg.viewports) {
    await page.viewport(v);
    for (const [ti, theme] of cfg.themes.entries()) {
      await page.theme(theme);
      await page.goto(startUrl.split("#")[0], 1500);
      await page.run(AXE + ";true");
      for (const s of screens) {
        const name = screenName(s);
        await show(s);
        await page.run(STATE);
        if (!(await page.run("!!window.axe").catch(() => false))) await page.run(AXE + ";true");
        const at = { screen: name, viewport: v.name, theme };
        // axe: one item per (state, rule), as a person reading per-screen output would see it.
        const res = await page.run(`axe.run(document, { runOnly: { type: "tag", values: ["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa","best-practice"] }, resultTypes: ["violations"] }).then(r => r.violations.map(v => ({ id: v.id, nodes: v.nodes.slice(0, 60).map(n => n.target.join(" ")) })))`).catch(() => []);
        for (const x of res) {
          const units = x.nodes.map(t => `axe:${x.id}|${normSel(t)}|${v.name}`);
          axeT.items.push({ units, family: family(x.id), ...at });
          for (const t of x.nodes) { const st = await page.run(`__st(${JSON.stringify(t)})`); if (st) axeT.fp.set(`axe:${x.id}|${normSel(t)}|${v.name}`, st); }
        }
        // probes
        const runProbe = async (kind, raw) => {
          for (const sg of signals(kind, raw)) {
            const unit = unitOf(kind, sg.path, sg.item, v.name, theme);
            const rule = sg.path;
            probeT.items.push({ units: [unit], family: family(kind === "core" && /contrast\.failures/.test(rule) ? "contrast" : /tapTargets/.test(rule) ? "target-size" : /naming\.unnamed/.test(rule) ? "name" : /imagesMissingAlt/.test(rule) ? "img-alt" : /skippedLevels/.test(rule) ? "heading-skip" : /horizontalOverflow|overflowingElements/.test(rule) ? "sideways" : /verdict\.(visibleIndicator|note_1_4_11)/.test(rule) ? "focus-visible" : ""), ...at });
            const sel = sg.item?.selector;
            if (sg.item?.exemptInlineLink) probeT.fp.set(unit, "inline link (2.5.8 exception)");
            if (sel && /contrast|tapTargets|naming/.test(rule)) { const st = await page.run(`__st(${JSON.stringify(sel)})`); if (st) probeT.fp.set(unit, st); }
            if (sel && /naming\.unnamed/.test(rule) && await page.run(`__weak(${JSON.stringify(sel)})`)) probeT.fp.set(unit, "named by placeholder/title");
          }
        };
        await runProbe("core", await J(P.core));
        if (ti === 0) { await runProbe("heur", await J(P.heur)); await runProbe("perc", await J(P.perc)); await runProbe("ltr", await J(P.ltr)); }
        await page.run("document.activeElement && document.activeElement.blur && document.activeElement.blur()").catch(() => {});
        for (let k = 0; k < (cfg.focusTabs || 4); k++) { await page.key("Tab", "Tab", 9); await sleep(60); const f = await J(P.focus); if (f.focusedElement) await runProbe("focus", f); }
        // impeccable
        if (impBin && ti === 0) {
          const url = await page.run("location.href");
          const r = sh([impBin, "detect", "--cdp", page.port, "--target", url, "--json", "--no-advisory"], { cwd: scratch });
          let j = null; try { j = JSON.parse(r.out); } catch {}
          for (const x of (Array.isArray(j) ? j : j?.findings || [])) { const rule = x.antipattern || x.rule || x.id; impT.items.push({ units: [`imp:${rule}|${String(x.snippet || x.selector || x.description || "").slice(0, 60)}`], family: family(rule), ...at }); }
        }
      }
    }
  }
  log(`upstream browser pass: ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  // Lighthouse CLI, signed in.
  const lhT = tool_("Lighthouse", "CLI on /, mobile + desktop");
  await page.send("Emulation.clearDeviceMetricsOverride"); await page.theme(null);
  const cookie = (await page.cookies(base)).map(c => `${c.name}=${c.value}`).join("; ");
  for (const ff of ["mobile", "desktop"]) {
    const out = join(OUT, `lh-${ff}.json`);
    sh([process.execPath, npmPath("lighthouse/cli/index.js"), base + "/", `--port=${page.port}`, "--output=json", `--output-path=${out}`, "--quiet", "--only-categories=performance,accessibility,best-practices,seo", ...(ff === "desktop" ? ["--preset=desktop"] : ["--form-factor=mobile"]), `--extra-headers=${JSON.stringify({ Cookie: cookie })}`], { cwd: scratch });
    if (!existsSync(out)) continue;
    const lh = JSON.parse(readFileSync(out, "utf8"));
    for (const [k, c] of Object.entries(lh.categories)) if (Math.round(c.score * 100) < 90) lhT.items.push({ units: [`lhcat:${k}|${ff}`], viewport: ff });
    for (const a of lhFailing(lh)) { const u = `lh:${a.title}|${ff}`; lhT.items.push({ units: [u], viewport: ff }); if (LH_LOCAL_ONLY.has(a.id)) lhT.fp.set(u, "measures the local server's transport"); }
  }
} finally { try { page?.close(); } catch {} }

// screen-check, the app's own script, from a clean clone (it boots its own copy on a free port).
const clone = args["app-clone"] && resolve(args["app-clone"]);
if (clone && existsSync(join(clone, "scripts/screen-check.js"))) {
  const scT = tool_("screen-check", "the app's own scripts/screen-check.js (own copy, same commit)");
  const r = sh([process.execPath, join(clone, "scripts/screen-check.js")], { cwd: clone, env: { ...process.env, SCREEN_PORT: String(await freePort(cfg.avoidPorts)) } });
  for (const l of r.out.split("\n").filter(l => l.includes("✗"))) {
    const t = l.replace(/^\s*✗\s*/, ""), i = t.indexOf(": "), where = t.slice(0, i), msg = t.slice(i + 2);
    const [screen, size, scaleTxt] = where.split(" · ");
    const scale = parseFloat(scaleTxt) || 1;
    const kind = /^script error/.test(msg) ? "script-error" : /^console error/.test(msg) ? "console-error" : /^server error/.test(msg) ? "server-error" : /sideways/.test(msg) ? "sideways-scroll" : /squeezed/.test(msg) ? "squeezed-text" : "other";
    const unit = /error/.test(kind) ? `sc:${kind}|${msg.replace(/^(script|console) error: /, "").replace(/^server error /, "").slice(0, 60)}` : kind === "squeezed-text" ? `sc:squeezed-text|${screen}|${size}|${scale}|${(msg.match(/"([^"]*)"/) || [])[1] || ""}` : `sc:${kind}|${screen}|${size}|${scale}`;
    scT.items.push({ units: [unit], family: family(kind), screen, viewport: size });
  }
  scT.note += r.code === 0 ? " — clean" : ` — ${scT.items.length} problems`;
}

// make audit's own report.
if (args["make-audit"] && existsSync(args["make-audit"])) {
  const mT = tool_("make audit (Rez Hub)", "scripts/audit.js report.json, same commit");
  const j = JSON.parse(readFileSync(args["make-audit"], "utf8"));
  const HDR = [[/Content-Security-Policy/, "csp"], [/unsafe-inline/, "csp-unsafe"], [/frame-ancestors/, "framing"], [/nosniff/, "nosniff"], [/Referrer-Policy/, "referrer"], [/Strict-Transport/, "hsts"]];
  for (const c of j.checks) for (const f of c.findings) {
    const screens = (f.where || "").split(" · ")[0];
    const size = /desktop/.test(f.where) ? "desktop" : "phone";
    let units = [];
    if (c.id === "axe-core") units = [`axe:${f.rule}|${normSel((f.text.match(/e\.g\. (.*)\)$/) || [])[1] || "")}|${size}`];
    else if (c.id === "impeccable") units = [`impfuzzy:${f.rule}|${f.text}`];
    else if (c.id === "routes") units = [`route:${f.where}`];
    else if (c.id === "headers") units = [`hdr:${(HDR.find(([re]) => re.test(f.text)) || [])[1]}|${/^https?:/.test(f.where) ? f.where : "app"}`];
    else if (c.id === "lighthouse") units = [`lhcat:${f.rule}|${f.where}`];
    else if (c.id === "bun-test") units = [`test:${f.text.slice(0, 80)}`];
    else units = [`${c.id}:${f.text}`];
    mT.items.push({ units, family: family(f.rule), screen: screens, viewport: size, sev: f.sev, check: c.id });
  }
}

// rez-audit on a fresh instance with the same seed: the upstream pass changes server state (a dismissed tour, say),
// so sharing one instance would hand whichever runs second a different app.
target.stop(); rmSync(scratch, { recursive: true, force: true });
log("rez-audit on a fresh, identically seeded instance…");
const rr = await audit(cfg, { out: join(OUT, "rez-audit"), log: () => {}, repo, screens: args.screens ? args.screens.split(",") : null });
const rez = rr.checks.flatMap(c => c.findings.map(f => ({ ...f, check: c.id })));
const rezUnits = new Set(rez.flatMap(f => f.units || []));
const rezImp = [...rezUnits].filter(u => u.startsWith("imp:"));
// Seeded sample data shows today's date; a report made yesterday says yesterday. Same element, same finding.
const undate = t => String(t).replace(/\b(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day,? (January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}\b/g, "<date>");
const covered = u => u.startsWith("impfuzzy:") ? (() => { const [rule, ...t] = u.slice(9).split("|"); const text = t.join("|"); return rezImp.some(x => { const [r2, ...s2] = x.slice(4).split("|"); return r2 === rule && undate(text).includes(undate(s2.join("|")).slice(0, 40)); }); })() : rezUnits.has(u);

// Score.
const rows = [];
const allFp = new Map([...Object.values(T).flatMap(t => [...t.fp])]);
for (const [id, t] of Object.entries(T)) {
  const units = new Set(t.items.flatMap(i => i.units));
  const realUnits = [...units].filter(u => !allFp.has(u));
  const fpItems = t.items.filter(i => i.units.length && i.units.every(u => allFp.has(u))).length;
  const missed = realUnits.filter(u => !covered(u));
  rows.push({ tool: id, note: t.note, reported: t.items.length, distinct: units.size, duplicates: t.items.length - new Set(t.items.map(i => i.units.join(","))).size, falsePositives: fpItems, real: realUnits.length, coveredByRez: realUnits.length - missed.length, missed });
}
// rez-audit's own row: what it reports, duplicates across checks (same family, same screen/viewport, different check), and FPs it still presents as warn/fail.
const loud = rez.filter(f => f.sev !== "info");
const famSeen = new Map(); let rezCross = 0; const crossPairs = [];
for (const f of loud) {
  const fm = family(f.rule); if (!fm) continue;
  const vp = f.where.includes("desktop") && !f.where.includes("phone") ? "desktop" : f.where.includes("phone") && !f.where.includes("desktop") ? "phone" : "both";
  const prev = loud.find(g => g !== f && g.check !== f.check && family(g.rule) === fm && loud.indexOf(g) < loud.indexOf(f) && (g.screens || []).some(s => (f.screens || []).includes(s))
    && (vp === "both" || !(g.where.includes(vp === "phone" ? "desktop" : "phone") && !g.where.includes(vp)))
    && ((f.els && g.els) ? f.els.some(e => g.els.includes(e)) : true));
  if (prev) { rezCross++; crossPairs.push(`${prev.check}:${prev.rule} ↔ ${f.check}:${f.rule} (${(f.screens || []).slice(0, 3).join(",")})`); }
}
const rezFp = loud.filter(f => (f.units || []).length && f.units.every(u => allFp.has(u))).length;
const union = new Set(Object.values(T).flatMap(t => t.items.flatMap(i => i.units)).filter(u => !allFp.has(u)));
const unionMissed = [...union].filter(u => !covered(u));
const rezOnly = rez.filter(f => !(f.units || []).length || f.units.every(u => !union.has(u) && !allFp.has(u)));

const md = [`# rez-audit vs the upstream tools · ${cfg.name} · ${stamp.replace("T", " ")}`, "",
  `One sample instance, ${rr.checks.length} rez-audit checks. A *unit* is one rule on one element (or one thing) at one viewport. *Real* excludes units judged false positives (WCAG exemptions on the element, inline-link exception, a name from placeholder/title, Lighthouse audits of the local server's transport).`, "",
  "| Tool | Items reported | Distinct units | Repeats | False positives | Real units | Covered by rez-audit | Missed |", "|---|--:|--:|--:|--:|--:|--:|--:|",
  ...rows.map(r => `| ${r.tool} | ${r.reported} | ${r.distinct} | ${r.duplicates} | ${r.falsePositives} | ${r.real} | ${r.coveredByRez} | ${r.missed.length} |`),
  `| **All upstream together** | ${rows.reduce((a, r) => a + r.reported, 0)} | ${new Set(Object.values(T).flatMap(t => t.items.flatMap(i => i.units))).size} | ${rows.reduce((a, r) => a + r.duplicates, 0)} | ${rows.reduce((a, r) => a + r.falsePositives, 0)} | ${union.size} | ${union.size - unionMissed.length} | ${unionMissed.length} |`,
  `| **rez-audit** | ${rez.length} (${loud.length} fail/warn) | ${rezUnits.size} | ${rezCross} cross-check | ${rezFp} shown as fail/warn | — | **${union.size - unionMissed.length}/${union.size}** | **${unionMissed.length}** |`, "",
  `rez-audit also reports ${rezOnly.length} findings no upstream tool produced (copy/reading pass, cookies, routes from source, near-duplicate names, layout past-edge, …).`, "",
  ...(unionMissed.length ? ["## Missed units", "", ...unionMissed.slice(0, 80).map(u => `- \`${u}\``), ""] : ["No upstream unit missed.", ""]),
  ...(crossPairs.length ? ["## rez-audit findings that share a defect family across checks", "", ...crossPairs.map(p => `- ${p}`), ""] : []),
  "## rez-audit summary", "", rr.line, ""];
writeFileSync(join(OUT, "comparison.md"), md.join("\n"));
writeFileSync(join(OUT, "upstream-units.json"), JSON.stringify(Object.fromEntries(Object.entries(T).map(([k, t]) => [k, t.items])), null, 1));
writeFileSync(join(OUT, "comparison.json"), JSON.stringify({ rows, rez: { reported: rez.length, loud: loud.length, crossDuplicates: rezCross, falsePositivesShown: rezFp, union: union.size, missed: unionMissed, rezOnly: rezOnly.length }, fp: Object.fromEntries(allFp) }, null, 2));
log(md.join("\n"));
process.exit(0);
