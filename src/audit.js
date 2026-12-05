// audit.js — runs every layer against one target app (web, iOS or Android) and writes one report.
//
//   deterministic  tests · layout · axe-core · probes (ux-ui-audit) · focus · copy · impeccable · routes · headers
//                  · secrets · lighthouse
//   reading pass   copy.txt (every screen's words) + copy findings; the agent reads it with --deep
//   agent          --deep: claude -p over screenshots, findings and copy against written guidelines
//   scout          --scout (or weekly with `scout.weekly`): re-ranks the toolset
// Output: <out>/<stamp>/report.md, report.json, shots/, copy.txt (+ review.md with --deep); exit 1 on any fail.

import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, symlinkSync, unlinkSync, mkdtempSync, rmSync } from "node:fs";
import { join, resolve, relative } from "node:path";
import { tmpdir } from "node:os";
import { fill } from "./config.js";
import { resolveSource, startTarget } from "./target.js";
import { launch } from "./chrome.js";
import { Check, finish, skip, errored, diff, identicalScreens } from "./findings.js";
export { identicalScreens };
import { readRegistry, tool, ensureNpmTools, ensureGitleaks, npmPath, binPath, ROOT } from "./tools.js";
import { LAYOUT, COPY, HREFS, EXTERNAL, TEXT_SCALE } from "./page-scripts.js";
import { writeReport } from "./report.js";
import { agentReview } from "./agent.js";
import { scout } from "./scout.js";
import { probeFindings } from "./probe-map.js";
import { mobileRun } from "./mobile/run.js";
import { runFlows } from "./flows.js";
import { hoistShared } from "./noise.js";
import { CRAFT, VIEWPORT_META, zoomBlocked, PHONE_AGENTS } from "./craft.js";
import { scanSource, defaultSourceDirs } from "./source-scan.js";

const sleep = ms => new Promise(r => setTimeout(r, ms));
const sh = (cmd, opts = {}) => { const r = Bun.spawnSync(cmd, { stdout: "pipe", stderr: "pipe", ...opts }); return { code: r.exitCode, out: r.stdout.toString(), err: r.stderr.toString() }; };
const first = t => String(t || "").split(/(?<=[.!?])\s/)[0].slice(0, 180);
const PROBE = name => readFileSync(join(ROOT, "vendor/ux-ui-audit", `probe-${name}.js`), "utf8");
const screenName = s => s.replace(/^[#/]+/, "").replace(/[^\w.-]+/g, "_") || "home";
export const normSel = s => String(s || "").replace(/:nth-(child|of-type)\(\d+\)/g, "").replace(/\[aria-current="[^"]*"\]/g, "");

// Rules that name the same defect: an axe violation and a probe finding on the same element are one finding.
const AXE_FAMILY = { "color-contrast": "contrast", "target-size": "target", "button-name": "name", "link-name": "name", "label": "name", "input-button-name": "name", "aria-command-name": "name", "select-name": "name", "aria-input-field-name": "name", "aria-toggle-field-name": "name", "image-alt": "alt" };
// impeccable rules that restate another engine's finding: folded into it when that one fired on the same screen.
const IMP_TWIN = { "low-contrast": ["color-contrast", "contrast-1.4.3", "contrast-unverifiable"], "tiny-text": ["small-text"], "skipped-heading": ["heading-order", "heading-skip"] };
// impeccable rules about a CSS declaration, not an element: one finding for the whole app (with file:line when the
// source scan finds it), not one per screen.
// impeccable's overused-font description names six example fonts, not the one it found: lead with what it measured.
const impText = (rule, x) => rule === "overused-font" && x.snippet ? `${String(x.snippet).replace(/^Primary font: /i, "primary font ")} — on impeccable's list of overused fonts` : first(x.description || x.message || x.name || rule);
const IMP_SITEWIDE = new Set(["overused-font", "single-font", "generic-font", "font-pairing", "flat-type-hierarchy", "pure-black-white", "gradient-text", "dark-glow"]);
const GROUPED = new Set(["small-text", "fitts-hard-target", "contrast-unverifiable", "no-helper-text", "no-pointer-cursor", "input-constraints", "gestalt-proximity", "clipped", "no-headroom", "ungrouped-number", "concatenated-sentence"]);
const LAYOUT_TWIN = { "sideways-scroll": "sideways-scroll", "past-right-edge": "past-right-edge" };
const PROBE_FAMILY = { "contrast-1.4.3": "contrast", "target-size-2.5.8": "target", "name-4.1.2": "name", "img-alt-1.1.1": "alt" };
const ELID = `window.__rzEl = el => { if (!el || el.nodeType !== 1) return null; const p = []; for (let n = el; n && n.nodeType === 1 && n !== document.documentElement; n = n.parentElement) { let s = n.tagName.toLowerCase(); if (n.id) { p.unshift(s + "#" + n.id); break; } const sib = n.parentElement ? [...n.parentElement.children].filter(c => c.tagName === n.tagName) : []; if (sib.length > 1) s += ":" + (sib.indexOf(n) + 1); p.unshift(s); } return p.join(">"); };
window.__rzQ = sel => { try { return document.querySelector(sel); } catch (e) { return null; } };
window.__rzNamedWeakly = el => !!(el && (el.getAttribute("placeholder") || el.getAttribute("title")));
window.__rzHit = (el, rule) => { if (!el) return ""; const lab = el.closest("label") || (el.id && document.querySelector('label[for="' + CSS.escape(el.id) + '"]'));
  if (/^name/.test(rule)) return lab && lab.textContent.trim() ? "named by its label: " + lab.textContent.trim().slice(0, 30) : "";
  if (lab) { const r = lab.getBoundingClientRect(); if (r.width >= 24 && r.height >= 24) return "its label is the tap target (" + Math.round(r.width) + "×" + Math.round(r.height) + "px)"; }
  for (const ps of ["::after", "::before"]) { const c = getComputedStyle(el, ps); if (c.content && c.content !== "none" && c.position === "absolute" && c.pointerEvents !== "none") { const w = parseFloat(c.width), h = parseFloat(c.height); if (w >= 24 && h >= 24) return "hit area extended by " + ps + " (" + Math.round(w) + "×" + Math.round(h) + "px)"; } }
  return ""; };
window.__rzState = el => { if (!el) return "missing"; if (el.closest("[inert]")) return "inert"; if (el.closest("[aria-hidden=true]")) return "aria-hidden"; if (el.matches(":disabled") || el.closest("[aria-disabled=true], fieldset:disabled")) return "disabled"; const r = el.getBoundingClientRect(); if (!r.width || !r.height) return "not rendered"; if (el.checkVisibility && !el.checkVisibility({ contentVisibilityAuto: true })) return "not rendered (collapsed or skipped)"; const cs = getComputedStyle(el); if (cs.visibility === "hidden" || cs.display === "none" || cs.opacity === "0") return "invisible"; if (r.right <= 0 || r.left >= innerWidth) return "off-screen"; return ""; }; true`;

export const ALL = ["tests", "layout", "axe", "probes", "craft", "focus", "copy", "impeccable", "flows", "routes", "headers", "source", "secrets", "lighthouse"];

export async function audit(cfg, opts = {}) {
  const log = opts.log || console.log;
  const want = id => (!opts.only?.length || opts.only.includes(id)) && !opts.skip?.includes(id);
  const reg = readRegistry();
  const quick = !!opts.quick;
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const outRoot = resolve(opts.out || join(process.cwd(), "audit-out", cfg.name.replace(/[^\w.-]+/g, "-").toLowerCase()));
  const OUT = join(outRoot, stamp), SHOTS = join(OUT, "shots");
  mkdirSync(SHOTS, { recursive: true });
  const prev = latestReport(outRoot, stamp);
  const checks = [];
  const mk = (id, title, need) => { const c = new Check(id, title, need); checks.push(c); return c; };
  const done = c => finish(c, cfg, log);
  log(`fullybaked: ${cfg.name} → ${relative(process.cwd(), OUT) || OUT}`);

  let repo = null;
  try { repo = resolveSource(cfg, opts.repo); } catch (e) { log(`source: ${e.message}`); }
  const commit = repo && existsSync(join(repo, ".git")) ? sh(["git", "-C", repo, "rev-parse", "--short", "HEAD"]).out.trim() : "";
  const vars = { repo, home: process.env.HOME, bun: process.execPath };

  // Tests: the app's own suite, in a clean environment.
  if (want("tests")) {
    const c = mk("tests", "Test suite", "code");
    if (!cfg.tests) skip(c, "no `tests` in config", cfg, log);
    else if (!repo) skip(c, "no source", cfg, log);
    else {
      const t = fill(cfg.tests, vars);
      const r = sh(t.cmd, { cwd: t.cwd || repo, env: { PATH: process.env.PATH, HOME: process.env.HOME, ...(t.env || {}) } });
      const txt = r.out + r.err;
      const lines = txt.replace(/\x1b\[[0-9;]*m/g, "").split("\n").map(l => l.trim());
      for (const l of lines.filter(l => /^\(fail\)|^✗|^not ok /.test(l))) c.add({ sev: "fail", where: "test", text: l.replace(/^\(fail\)\s*/, "").slice(0, 200) });
      for (const l of [...new Set(lines.filter(l => /^error: /.test(l)))].slice(0, 10)) c.add({ sev: "fail", where: "test", rule: "error", text: l.slice(0, 200) });
      const sum = txt.match(/(\d+) pass[\s\S]*?(\d+) fail/); c.note = sum ? `${sum[1]} pass, ${sum[2]} fail` : `exit ${r.code}`;
      if (r.code && !c.findings.length) c.add({ sev: "fail", where: "test", text: txt.trim().split("\n").slice(-3).join(" ").slice(0, 300) });
      for (const f of c.findings) f._units.add(`test:${f.text.slice(0, 80)}`);
      done(c);
    }
  }

  // Secrets: gitleaks over the source (fetched into the cache on first use).
  if (want("secrets") && cfg.secrets?.scan !== false) {
    const c = mk("secrets", "Secrets in source (gitleaks)", "security");
    let bin = null, why = "";
    if (repo) try { bin = await ensureGitleaks(reg, log); } catch (e) { why = e.message; }
    if (repo && !bin) skip(c, `gitleaks unavailable: ${why}`, cfg, log);
    else if (!repo) skip(c, "no source", cfg, log);
    else {
      const rep = join(OUT, "gitleaks.json");
      sh([bin, "detect", "--no-banner", "--no-git", "--source", repo, "--report-format", "json", "--report-path", rep, "--redact"]);
      const j = existsSync(rep) ? JSON.parse(readFileSync(rep, "utf8") || "[]") : [];
      // A secret in a file git ignores (.env and its backups) is where secrets belong: one note, not a fail each. One in
      // a test file is usually a made-up fixture: a warning to look at.
      const git = existsSync(join(repo, ".git"));
      const rels = [...new Set(j.map(x => relative(repo, x.File)))];
      const ignored = new Set(git && rels.length ? sh(["git", "-C", repo, "check-ignore", "--stdin"], { stdin: Buffer.from(rels.join("\n")) }).out.split("\n").filter(Boolean) : []);
      const quiet = j.filter(x => ignored.has(relative(repo, x.File)));
      for (const x of j.filter(x => !ignored.has(relative(repo, x.File)))) {
        const rel = relative(repo, x.File), test = /(^|\/)(tests?|__tests__|spec|fixtures?)\/|\.(test|spec)\.[jt]sx?$/.test(rel);
        c.add({ sev: test ? "warn" : "fail", rule: x.RuleID, where: `${rel}:${x.StartLine}`, text: `${x.Description}${test ? " — in a test file: a made-up fixture? If so, add it to .gitleaksignore" : ""} (redacted)`, key: `${x.RuleID}|${x.File}:${x.StartLine}` });
      }
      if (quiet.length) c.add({ sev: "info", rule: "ignored-secrets", key: "ignored-secrets", where: [...new Set(quiet.map(x => relative(repo, x.File)))].slice(0, 4).join(", "), text: `${quiet.length} secrets in ${new Set(quiet.map(x => x.File)).size} files git ignores (.env and backups): not committed; check old backups still need to exist` });
      done(c);
    }
  }

  // Source patterns: native dialogs, hover-only tooltips, fake buttons, zoom blocks, layout transitions, giant files.
  if (want("source") && cfg.sourceScan?.scan !== false) {
    const c = mk("source", "Front-end source patterns (static)", "code");
    if (!repo) skip(c, "no source", cfg, log);
    else {
      const dirs = cfg.sourceScan?.dirs || (cfg.impeccable.source?.length ? cfg.impeccable.source : defaultSourceDirs(repo));
      for (const f of scanSource(repo, dirs, cfg.sourceScan || {})) c.add({ ...f, units: [`src:${f.rule}`] });
      c.note = dirs.join(", ") || "no front-end folders found";
      done(c);
    }
  }

  // Native apps: the iOS Simulator or an Android device/emulator instead of a browser.
  const MOBILE = cfg.platform === "ios" || cfg.platform === "android";
  let mobileMeta = null;
  if (MOBILE) {
    const ids = ["mobile-a11y", "mobile-layout", "mobile-contrast", "mobile-copy", "mobile-stability"];
    if (ids.some(want)) {
      try { mobileMeta = await mobileRun({ ...cfg, only: opts.screens }, { want, mk, done, SHOTS, OUT, log, quick }); }
      catch (e) { const c = mk("mobile", `${cfg.platform === "ios" ? "iOS Simulator" : "Android"} run`, "mobile"); c.add({ sev: "fail", text: e.message.split("\n")[0] }); errored(c, e, cfg, log); }
    }
  }

  // The browser layers.
  const BROWSER = ["layout", "axe", "probes", "craft", "focus", "copy", "impeccable", "flows", "routes", "headers", "lighthouse"];
  let target = null, page = null, scratch = null;
  const cleanup = () => { try { page?.close(); } catch {} try { target?.stop(); } catch {} if (scratch) try { rmSync(scratch, { recursive: true, force: true }); } catch {} };
  process.once("SIGINT", () => { cleanup(); process.exit(130); });
  let screensSeen = [];
  if (!MOBILE && BROWSER.some(want)) {
    try {
      ensureNpmTools(reg, log);
      target = await startTarget(cfg, { repo, log });
      scratch = mkdtempSync(join(tmpdir(), "fullybaked-chrome-"));
      page = await launch({ profile: join(scratch, "profile") });
      const base = target.base;
      let ctx = { screen: "sign-in", viewport: "", theme: "" };
      const layoutC = want("layout") ? mk("layout", "Layout & errors (every viewport × text scale)", "layout") : null;
      const ignoreConsole = (cfg.ignoreConsole || []).map(r => new RegExp(r, "i"));
      page.on(d => {
        if (!layoutC || !layoutC.seen) return;   // finished: later reloads (the zoom pass) report nothing
        const at = { screen: ctx.screen, viewport: ctx.viewport, theme: ctx.theme };
        if (d.method === "Runtime.exceptionThrown") { const m = (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text || "").split("\n")[0]; layoutC.add({ sev: "fail", rule: "script-error", text: `script error: ${m.slice(0, 200)}`, units: [`sc:script-error|${m.slice(0, 60)}`], ...at }); }
        if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") { const m = d.params.args.map(a => a.value ?? a.description ?? "").join(" ").slice(0, 200); if (!ignoreConsole.some(r => r.test(m))) layoutC.add({ sev: "fail", rule: "console-error", text: `console error: ${m}`, units: [`sc:console-error|${m.slice(0, 60)}`], ...at }); }
        if (d.method === "Network.responseReceived" && d.params.response.status >= 500 && d.params.response.url.startsWith(base)) { const u = d.params.response.url.slice(base.length); layoutC.add({ sev: d.params.response.status === 503 ? "warn" : "fail", rule: "server-error", text: `server error ${d.params.response.status} on ${u.split("?")[0]}`, units: [`sc:server-error|${d.params.response.status} ${u.split("?")[0]}`], ...at }); }
      });

      // Sign in.
      const si = cfg.signIn;
      if (si?.steps) await si.steps(page, base);
      else if (si?.url) await page.goto(base + si.url, si.wait || 1500);
      else await page.goto(base + "/");
      if (si?.check && !(await page.run(si.check))) throw new Error("sign-in didn't take (signIn.check is false)");
      if (si?.after) await page.run(si.after).catch(() => {});
      const startUrl = await page.run("location.href");

      // Screens.
      let screens = cfg.screens.list || ["/"];
      if (cfg.screens.discover) screens = (await page.run(cfg.screens.discover)) || [];
      if (cfg.screens.crawl) screens = await crawl(page, base, cfg.screens.crawl);
      if (opts.screens?.length) screens = screens.filter(s => opts.screens.includes(screenName(s)));
      if (opts.changed) screens = changedScreens(screens, { repo, prev, cfg, log });
      if (!screens.length) throw new Error(opts.changed ? "--changed: nothing to audit" : "no screens found");
      screensSeen = screens;
      const root = cfg.screenRoot || "";
      const show = async s => {
        if (s.startsWith("#")) { await page.run(`location.hash = ${JSON.stringify(s)}`); await sleep(cfg.waitMs); }
        else await page.goto(base + s, 1000 + cfg.waitMs);
      };
      const reload = async () => { await page.goto(startUrl.split("#")[0], 1500); };

      const viewports = cfg.viewports;
      const themes = quick ? cfg.themes.slice(0, 1) : cfg.themes;
      const scales = quick ? [] : cfg.textScales.filter(s => s !== 1);
      const axeC = want("axe") ? mk("axe", "Accessibility (axe-core, WCAG 2.2 AA)", "a11y") : null;
      const probeC = want("probes") ? mk("probes", "Measured UX probes (ux-ui-audit)", "ux") : null;
      const craftC = want("craft") ? mk("craft", "Visual craft (shape contrast, colour-only status, cut-off text, zoom)", "a11y") : null;
      const focusC = want("focus") ? mk("focus", "Keyboard focus (real Tab presses)", "a11y") : null;
      const copyC = want("copy") ? mk("copy", "Copy & reading pass", "copy") : null;
      const impC = want("impeccable") ? mk("impeccable", "Design anti-patterns (impeccable)", "design") : null;
      const impBin = binPath(tool(reg, "impeccable"));
      const AXE = axeC ? readFileSync(npmPath("axe-core/axe.min.js"), "utf8") : "";
      const P = probeC ? { core: PROBE("core"), heur: PROBE("heuristics"), perc: PROBE("perception"), ltr: PROBE("ltr") } : {};
      const FOCUS = focusC ? PROBE("focus") : "";
      const hrefs = new Set(), external = new Map();
      const corpus = new Map();
      const evalJSON = async src => { try { const v = await page.run(src); return typeof v === "string" ? JSON.parse(v) : v; } catch (e) { return { error: e.message }; } };

      for (const v of viewports) {
        await page.viewport(v);
        for (const [ti, theme] of themes.entries()) {
          await page.theme(theme);
          await reload();
          for (const s of screens) {
            const name = screenName(s);
            ctx = { screen: name, viewport: v.name, theme };
            const at = { ...ctx };
            await show(s);
            const shotFile = `${name}-${v.name}-${theme}.png`;
            writeFileSync(join(SHOTS, shotFile), await page.shot());
            for (const h of (await page.run(HREFS).catch(() => [])) || []) hrefs.add(h.split("#")[0]);
            if (cfg.routes.external !== false) for (const h of (await page.run(EXTERNAL).catch(() => [])) || []) { if (!external.has(h)) external.set(h, name); }
            if (layoutC) for (const p of (await page.run(LAYOUT(root)).catch(() => [])) || []) layoutC.add({ sev: "fail", rule: p.rule, text: p.text, key: `${p.rule}|${p.key || p.text}|${v.name}`, shot: shotFile, units: [layoutUnit(p, name, v.name, 1)], ...at });
            // Element identity and WCAG-exempt state, shared by axe, the probes and the cross-check.
            await page.run(ELID).catch(() => {});
            const axeEls = new Map(); // `${family}|${elId}` → axe finding
            if (axeC) {
              if (!(await page.run("!!window.axe").catch(() => false))) await page.run(AXE + ";true");
              const res = await page.run(`axe.run(document, { runOnly: { type: "tag", values: ["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa","best-practice"] }, resultTypes: ["violations"] }).then(r => r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, wcag: v.tags.some(t => /^wcag\\d/.test(t)), nodes: v.nodes.slice(0, 60).map(n => ({ t: n.target.join(" "), el: __rzEl(__rzQ(n.target.join(" "))), s: (n.failureSummary || "").split("\\n").slice(1, 2).join("").trim() })), count: v.nodes.length })))`).catch(e => { axeC.note = e.message; return []; });
              for (const x of res || []) {
                const n0 = x.nodes[0] || {};
                const sev = x.wcag ? (["critical", "serious"].includes(x.impact) ? "fail" : "warn") : (["critical", "serious"].includes(x.impact) ? "warn" : "info");
                const f = axeC.add({ sev, rule: x.id, key: `${x.id}|${normSel(n0.t)}|${v.name}`, text: `${x.wcag ? "" : "[best practice] "}${x.help} (${x.impact}; ${x.count} element${x.count === 1 ? "" : "s"}, e.g. \`${n0.t || "?"}\`)`, evidence: n0.s, shot: shotFile, units: x.nodes.map(n => `axe:${x.id}|${normSel(n.t)}|${v.name}`), els: x.nodes.map(n => n.el), ...at });
                const fam = AXE_FAMILY[x.id];
                if (fam) for (const n of x.nodes) if (n.el) axeEls.set(`${fam}|${n.el}`, f);
              }
            }
            // Probe findings: exempt elements become info with the reason; ones axe already flagged merge into axe's finding.
            const addProbe = async (check, list) => {
              for (const p of list) {
                const fam = PROBE_FAMILY[p.rule];
                let exempt = "", el = null;
                if (p.selector && (fam || /^(target-size|contrast|name)/.test(p.rule))) {
                  const st = await page.run(`(() => { const e = __rzQ(${JSON.stringify(p.selector)}); return { el: __rzEl(e), state: __rzState(e) || (/^(target-size|name)/.test(${JSON.stringify(p.rule)}) ? __rzHit(e, ${JSON.stringify(p.rule)}) : ""), weak: __rzNamedWeakly(e) }; })()`).catch(() => ({}));
                  el = st.el; exempt = st.state || "";
                  if (!exempt && p.rule === "name-4.1.2" && st.weak) exempt = "has a name from placeholder/title (weak, but a name)";
                }
                if (exempt && exempt !== "missing") { check.add({ sev: "info", rule: p.rule, key: p.key.replace(/@.*/, ""), text: `${p.text} — exempt: ${exempt}`, units: [p.unit], ...at }); continue; }
                // Same defect already reported by another engine on this screen: fold the probe's evidence into it.
                let twin = fam && el && axeEls.get(`${fam}|${el}`);
                if (!twin && fam && !p.selector) twin = axeC?.findings.find(a => AXE_FAMILY[a.rule] === fam && a._at?.screen.has(name) && a._at?.viewport.has(v.name));
                if (!twin && LAYOUT_TWIN[p.rule]) twin = layoutC?.findings.find(a => a.rule === LAYOUT_TWIN[p.rule] && a._at?.screen.has(name) && a._at?.viewport.has(v.name));
                if (twin) { twin._units.add(p.unit); if (!twin.corroborated) { twin.corroborated = true; twin.evidence = [twin.evidence, `confirmed by ux-ui-audit probe: ${p.text}`].filter(Boolean).join(" · "); } continue; }
                // Lead lists (many elements, same kind) become one finding per screen with examples.
                const grouped = GROUPED.has(p.rule);
                check.add({ sev: p.sev, rule: p.rule, key: grouped ? `${p.rule}|${name}|${p.sev === "info" ? "" : v.name}` : p.key, text: p.text, example: grouped ? p.text.replace(/^[^"]*/, "").slice(0, 60) : undefined, units: [p.unit], els: [el], shot: p.sev === "info" ? undefined : shotFile, ...at });
              }
            };
            const pctx = { viewport: v.name, theme, mobile: !!v.mobile };
            if (probeC) {
              await addProbe(probeC, probeFindings("core", await evalJSON(P.core), pctx));
              if (ti === 0) {
                await addProbe(probeC, probeFindings("heur", await evalJSON(P.heur), pctx));
                await addProbe(probeC, probeFindings("perc", await evalJSON(P.perc), pctx));
                if (copyC) await addProbe(copyC, probeFindings("ltr", await evalJSON(P.ltr), pctx));
              }
            }
            if (craftC) for (const p of (await page.run(CRAFT(root)).catch(() => [])) || []) {
              if (ti > 0 && p.rule !== "shape-contrast-1.4.11") continue;   // only contrast depends on the theme
              craftC.add({ sev: p.sev, rule: p.rule, key: `${p.rule}|${name}`, text: p.text, example: p.example, shot: p.sev === "info" ? undefined : shotFile, units: [`craft:${p.rule}|${p.key}@${v.name}${p.rule.startsWith("shape") ? "/" + theme : ""}`], ...at });
            }
            if (copyC && ti === 0) {
              const r = await page.run(COPY(root)).catch(() => null);
              if (r) {
                if (!corpus.has(name) || v === viewports[0]) corpus.set(name, r.text);
                for (const f of r.out) copyC.add({ sev: f.sev, rule: f.rule, key: f.rule === "plural-1" ? `plural|${f.match}` : `${f.rule}|${f.match || f.text}`, text: `${f.rule === "dead-end-empty" ? "empty state with no action" : `"${f.match || ""}"`}: ${f.text}`, ...at });
              }
            }
            if (focusC) {
              await page.run("document.activeElement && document.activeElement.blur && document.activeElement.blur()").catch(() => {});
              for (let k = 0; k < (cfg.focusTabs || 4); k++) {
                await page.key("Tab", "Tab", 9); await sleep(60);
                const f = await evalJSON(FOCUS);
                if (f.error || !f.focusedElement) continue;
                await addProbe(focusC, probeFindings("focus", f, pctx));
              }
            }
            if (impC && impBin && ti === 0) {
              const url = await page.run("location.href");
              const r = sh([impBin, "detect", "--cdp", page.port, "--target", url, "--json", "--no-advisory"], { cwd: repo || scratch });
              let j = null; try { j = JSON.parse(r.out); } catch {}
              for (const x of (Array.isArray(j) ? j : j?.findings || [])) {
                const rule = x.antipattern || x.rule || x.id || "finding";
                const unit = `imp:${rule}|${String(x.snippet || x.selector || x.description || "").slice(0, 60)}`;
                // impeccable's low-contrast is axe's color-contrast in other words: merge it when axe saw contrast here.
                const here = (c, rules) => c?.findings.find(a => rules.includes(a.rule) && a._at?.screen.has(name) && a._at?.viewport.has(v.name));
                const tw = IMP_TWIN[rule] || [];
                const twin = here(axeC, tw) || here(probeC, tw);
                if (twin) { twin._units.add(unit); continue; }
                if (IMP_SITEWIDE.has(rule)) { impC.add({ sev: "warn", rule, key: `sitewide|${rule}`, text: impText(rule, x), units: [unit], ...at }); continue; }
                impC.add({ sev: x.severity === "error" ? "fail" : "warn", rule, key: unit, text: first(x.description || x.message || x.name || rule) + (x.snippet ? ` — \`${String(x.snippet).slice(0, 80)}\`` : x.selector ? ` — \`${x.selector}\`` : ""), shot: shotFile, units: [unit], ...at });
              }
              if (r.code > 1 && !j) impC.note = "detector error: " + (r.err || r.out).trim().slice(0, 120);
            }
          }
        }
        // Larger text: layout only, first theme.
        if (layoutC && scales.length) {
          await page.theme(themes[0]);
          for (const sc of scales) {
            await reload();
            const apply = cfg.textScaleScript ? cfg.textScaleScript(sc) : TEXT_SCALE(sc);
            await page.run(apply).catch(() => {});
            for (const s of screens) {
              const name = screenName(s);
              ctx = { screen: name, viewport: `${v.name} ${sc}× text`, theme: themes[0] };
              await show(s);
              if (!s.startsWith("#")) await page.run(apply).catch(() => {});
              const found = (await page.run(LAYOUT(root)).catch(() => [])) || [];
              let shot = null;
              if (found.length) { shot = `${name}-${v.name}-${sc}x.png`; writeFileSync(join(SHOTS, shot), await page.shot()); }
              for (const p of found) layoutC.add({ sev: "fail", rule: p.rule, key: `${p.rule}|${p.key || p.text}|${v.name}|${sc}`, text: p.text, shot, units: [layoutUnit(p, name, v.name, sc)], ...ctx });
            }
          }
        }
      }
      // Task walkthroughs: everyday jobs, tapped like a person would, on a fresh page each. Flows change data, so they
      // run only on an app this run booted (sample data), unless flowsOnUrl.
      if (want("flows")) {
        const c = mk("flows", "Task walkthroughs (taps, feedback, reach)", "ux");
        if (!cfg.flows?.length) skip(c, "no `flows` in config", cfg, log);
        else if (cfg.url && !cfg.flowsOnUrl) skip(c, "flows change data: they run on a booted sample app (set flowsOnUrl: true to allow)", cfg, log);
        else {
          await page.theme(themes[0]);
          const vps = viewports.filter(v => !cfg.flowViewports || cfg.flowViewports.includes(v.name));
          const results = [];
          for (const v of vps) {
            await page.viewport(v);
            ctx = { screen: "flows", viewport: v.name, theme: themes[0] };
            results.push(...await runFlows({ page, cfg, check: c, viewport: v, show, reload: async () => { await reload(); if (si?.after) await page.run(si.after).catch(() => {}); }, shot: async f => { writeFileSync(join(SHOTS, f), await page.shot()); return f; }, log }));
          }
          writeFileSync(join(OUT, "flows.json"), JSON.stringify(results, null, 2));
          c.note = `${cfg.flows.length} flows × ${vps.map(v => v.name).join("/")} · ${results.filter(r => r.ok).length}/${results.length} done`;
          done(c);
        }
      }
      const matrix = `${screens.length} screens × ${viewports.length} viewports × ${themes.length} themes`;
      if (layoutC) { layoutC.note = `${matrix}, text ${[1, ...scales].join("/")}×`; done(layoutC); }
      if (axeC) { axeC.note ||= matrix; done(axeC); }
      if (probeC) { hoistShared(probeC, screens.length); probeC.note = matrix; done(probeC); }
      if (craftC) {
        // Zoom: the viewport meta as desktop, iPhone and Android see it (apps add the block for one platform only).
        const ua = await page.run("navigator.userAgent").catch(() => "");
        const phone = viewports.find(v => v.mobile) || { name: "phone", w: 393, h: 852, dpr: 3, mobile: true };
        const seen = [];
        for (const [who, agent] of [["desktop", null], ...Object.entries(PHONE_AGENTS)]) {
          try {
            if (agent) { await page.send("Emulation.setUserAgentOverride", { userAgent: agent, platform: who === "iPhone" ? "iPhone" : "Linux armv8l" }); await page.viewport(phone); }
            await reload(); await show(screens[0]);
            const meta = await page.run(VIEWPORT_META).catch(() => null), bad = zoomBlocked(meta);
            seen.push(`${who}: ${meta ?? "no viewport meta"}`);
            if (bad) craftC.add({ sev: "fail", rule: "zoom-blocked-1.4.4", key: `zoom|${bad}`, where: "all screens", text: `pinch-zoom is blocked (${bad}) as ${who}`, evidence: `viewport meta: ${meta}`, units: [`craft:zoom|${who}`] });
          } catch (e) { seen.push(`${who}: ${e.message}`); }
        }
        // Fold the per-agent duplicates into one finding that names every platform it hits.
        const z = craftC.findings.filter(f => f.rule === "zoom-blocked-1.4.4");
        for (const f of z) { const whos = seen.filter(s => s.includes(f.evidence.replace("viewport meta: ", ""))).map(s => s.split(":")[0]); f.text = f.text.replace(/as \w+$/, `as ${whos.join(", ")} see${whos.length === 1 ? "s" : ""} it`) + (whos.includes("desktop") ? "" : ": a desktop browser never shows it, so axe misses it"); }
        await page.send("Emulation.setUserAgentOverride", { userAgent: ua }).catch(() => {});
        await page.viewport(viewports[0]).catch(() => {}); await reload().catch(() => {});
        hoistShared(craftC, screens.length);
        craftC.note = `${matrix} · viewport ${seen.length} agents`; done(craftC);
      }
      if (focusC) { focusC.note = `${cfg.focusTabs || 4} Tab presses per screen`; done(focusC); }
      if (copyC) {
        nearDuplicateNames(corpus, copyC);
        hoistShared(copyC, screens.length);
        identicalScreens(corpus, copyC);
        writeFileSync(join(OUT, "copy.txt"), [...corpus].map(([k, t]) => `=== ${k}\n${t}\n`).join("\n"));
        copyC.note = `${corpus.size} screens read → copy.txt`; done(copyC);
      }
      if (impC) {
        if (!impBin) skip(impC, `impeccable not installed at ${tool(reg, "impeccable").bin}`, cfg, log);
        else {
          for (const dir of cfg.impeccable.source || []) {
            const r = sh([impBin, "detect", join(repo, dir), "--json", "--no-advisory"], { cwd: repo });
            let j = null; try { j = JSON.parse(r.out); } catch {}
            for (const x of (Array.isArray(j) ? j : j?.findings || [])) { const rule = x.antipattern || x.rule || x.id; impC.add({ sev: "warn", rule, key: IMP_SITEWIDE.has(rule) ? `sitewide|${rule}` : `${rule}|${x.file}:${x.line}`, units: [`imp:${rule}|${String(x.description || x.snippet || "").slice(0, 60)}`], where: `${relative(repo, x.file || "")}${x.line ? ":" + x.line : ""}`, text: impText(rule, x) }); }
          }
          done(impC);
        }
      }

      const cookie = (await page.cookies(base)).map(c => `${c.name}=${c.value}`).join("; ");

      // Routes.
      if (want("routes")) {
        const c = mk("routes", "Links, routes and files", "links");
        for (const h of cfg.routes.extra || []) hrefs.add(h);
        for (const src of cfg.routes.fromSource || []) {
          const f = join(repo || "", src.file);
          if (repo && existsSync(f)) for (const m of readFileSync(f, "utf8").match(new RegExp(src.pattern, "g")) || []) hrefs.add(m);
        }
        const skipRe = new RegExp(cfg.routes.skip);
        const infoRe = (cfg.routes.infoStatus || []).map(x => ({ status: x.status, re: new RegExp(x.path || ".") }));
        const list = [...hrefs].filter(h => !skipRe.test(h)).sort();
        for (const h of list) {
          const t0 = Date.now();
          const r = await fetch(base + h, { headers: { cookie }, redirect: "manual" }).catch(e => ({ status: 0, statusText: e.message, headers: new Headers() }));
          const ms = Date.now() - t0;
          const known = infoRe.find(x => x.status === r.status && x.re.test(h));
          if (known) c.add({ sev: "info", where: h, text: `${r.status} (expected on sample data)` });
          else if (r.status >= 500 || r.status === 0) c.add({ sev: "fail", where: h, text: `${r.status} ${r.statusText || ""}`.trim() });
          else if (r.status === 404) c.add({ sev: "warn", where: h, text: "404" });
          else if (/\.pdf$/.test(h) && r.status === 200 && !/pdf/.test(r.headers.get("content-type") || "")) c.add({ sev: "warn", where: h, text: `.pdf served as ${r.headers.get("content-type")}` });
          if (r.status === 200 && ms > 3000) c.add({ sev: "warn", rule: "slow-route", where: h, text: `took ${ms} ms` });
          try { await r.body?.cancel?.(); } catch {}
        }
        // Links to other sites (linkinator's job): HEAD, then GET if HEAD isn't allowed. Sign-in walls are fine.
        const ext = [...external].filter(([u]) => !/^https?:\/\/(localhost|127\.)/.test(u)).slice(0, cfg.routes.externalMax || 60);
        await Promise.all(ext.map(async ([u, screen]) => {
          const get = m => fetch(u, { method: m, redirect: "follow", signal: AbortSignal.timeout(10000), headers: { "user-agent": cfg.routes.userAgent || "link-check" } });
          let r = await get("HEAD").catch(e => ({ status: 0, statusText: e.name }));
          if ([0, 403, 404, 405, 410, 501].includes(r.status)) {
            const head = r.status; try { await r.body?.cancel?.(); } catch {}
            r = await get("GET").catch(e => ({ status: 0, statusText: e.name }));
            if ((head === 404 || head === 410) && r.status < 400 && r.status > 0) c.add({ sev: "info", rule: "head-mismatch", where: u, text: `HEAD says ${head} but GET works (${r.status}); link checkers and previews may call it broken (linked from ${screen})` });
          }
          try { await r.body?.cancel?.(); } catch {}
          if (r.status === 404 || r.status === 410) c.add({ sev: "warn", rule: "external-404", where: u, text: `${r.status} (linked from ${screen})` });
          else if (r.status >= 500 || r.status === 0) c.add({ sev: "info", rule: "external-error", where: u, text: `${r.status || r.statusText} (linked from ${screen}; may be temporary)` });
        }));
        for (const f of c.findings) f._units.add(`route:${f.where}`);
        c.note = `${list.length} routes, ${ext.length} external links`; done(c);
      }

      // Headers and cookies.
      if (want("headers")) {
        const c = mk("headers", "Security headers & cookies", "security");
        const need = (h, where, https) => {
          const csp = h.get("content-security-policy") || "";
          if (!csp) c.add({ sev: "fail", rule: "csp", where, text: "no Content-Security-Policy" });
          else {
            const ss = csp.match(/script-src[^;]*/)?.[0] || csp.match(/default-src[^;]*/)?.[0] || "";
            if (/unsafe-inline|unsafe-eval/.test(ss) && !/nonce-|sha256-/.test(ss)) c.add({ sev: "warn", rule: "csp-unsafe", where, text: "script-src allows unsafe-inline/eval" });
            if (!/frame-ancestors/.test(csp) && !h.get("x-frame-options")) c.add({ sev: "warn", rule: "framing", where, text: "no frame-ancestors or X-Frame-Options" });
            if (!/object-src\s+'none'/.test(csp) && !/default-src\s+'none'/.test(csp)) c.add({ sev: "info", rule: "object-src", where, text: "CSP doesn't set object-src 'none'" });
          }
          if (h.get("x-content-type-options") !== "nosniff") c.add({ sev: "warn", rule: "nosniff", where, text: "no X-Content-Type-Options: nosniff" });
          if (!h.get("referrer-policy")) c.add({ sev: "warn", rule: "referrer", where, text: "no Referrer-Policy" });
          if (https && !h.get("strict-transport-security")) c.add({ sev: "warn", rule: "hsts", where, text: "no Strict-Transport-Security" });
          if (!h.get("permissions-policy")) c.add({ sev: "info", rule: "permissions-policy", where, text: "no Permissions-Policy" });
          if (h.get("x-powered-by")) c.add({ sev: "info", rule: "x-powered-by", where, text: `X-Powered-By leaks "${h.get("x-powered-by")}"` });
        };
        need((await fetch(base + "/", { headers: { cookie } })).headers, `${cfg.url ? base : "booted app"} /`, base.startsWith("https"));
        // A booted dev server often isn't what serves production (php -S ignores .htaccess, a CDN adds headers). When
        // production URLs are listed, they are the truth and the dev server's header findings are only hints.
        if (!cfg.url) for (const f of c.findings) {
          if (cfg.headers.urls?.length) { f.sev = "info"; f.text += " (dev server: may differ from production, checked separately)"; }
          else f.text += " (on the booted dev server; add headers.urls to check production)";
        }
        for (const u of cfg.headers.urls || []) { const r = await fetch(u, { redirect: "follow" }).catch(() => null); if (r) need(r.headers, u, u.startsWith("https")); else c.add({ sev: "info", where: u, text: "unreachable" }); }
        for (const k of await page.cookies(base)) {
          const where = `cookie ${k.name}`;
          if (/sess|sid|auth|token/i.test(k.name) && !k.httpOnly) c.add({ sev: "fail", rule: "cookie-httponly", where, text: "session-like cookie without HttpOnly" });
          if (!k.sameSite || k.sameSite === "None") c.add({ sev: "warn", rule: "cookie-samesite", where, text: `SameSite ${k.sameSite || "not set"}` });
          if (base.startsWith("https") && !k.secure) c.add({ sev: "warn", rule: "cookie-secure", where, text: "no Secure flag on https" });
        }
        for (const f of c.findings) f._units.add(`hdr:${f.rule}|${f.where.startsWith(base) || f.where.startsWith("booted") ? "app" : f.where}`);
        done(c);
      }

      // Lighthouse on the same signed-in Chrome.
      if (want("lighthouse")) {
        const c = mk("lighthouse", "Lighthouse (performance, a11y, best practices)", "perf");
        if (quick) skip(c, "--quick", cfg, log);
        else {
          await page.send("Emulation.clearDeviceMetricsOverride"); await page.theme(null);
          const scores = [];
          for (const p of cfg.lighthouse.paths) for (const ff of cfg.lighthouse.formFactors) {
            const out = join(OUT, `lighthouse-${screenName(p)}-${ff}.json`);
            const r = sh([process.execPath, npmPath("lighthouse/cli/index.js"), base + p, `--port=${page.port}`, "--output=json", `--output-path=${out}`, "--quiet", "--only-categories=performance,accessibility,best-practices,seo", ...(ff === "desktop" ? ["--preset=desktop"] : ["--form-factor=mobile"]), `--extra-headers=${JSON.stringify({ Cookie: cookie })}`], { cwd: scratch });
            if (!existsSync(out)) { c.add({ sev: "warn", where: `${p} ${ff}`, text: "Lighthouse didn't run: " + (r.err || r.out).trim().split("\n").pop().slice(0, 160) }); continue; }
            const lh = JSON.parse(readFileSync(out, "utf8"));
            for (const [k, cat] of Object.entries(lh.categories)) {
              const sc = Math.round((cat.score ?? 0) * 100); scores.push(`${ff} ${k} ${sc}`);
              if (sc < 50) c.add({ sev: "fail", rule: k, where: `${p} ${ff}`, key: `cat|${k}|${p}|${ff}`, text: `${cat.title} ${sc}/100`, units: [`lhcat:${k}|${ff}`] });
              else if (sc < 90) c.add({ sev: "warn", rule: k, where: `${p} ${ff}`, key: `cat|${k}|${p}|${ff}`, text: `${cat.title} ${sc}/100`, units: [`lhcat:${k}|${ff}`] });
            }
            // Every failing audit, once per audit (both form factors merged), with the measured value.
            for (const a of lhFailing(lh)) {
              const known = LH_LOCAL_ONLY.has(a.id) && /^http:\/\/(127\.0\.0\.1|localhost)/.test(base);
              c.add({ sev: known ? "info" : a.cat === "seo" ? "info" : "warn", rule: a.id, where: p, key: `audit|${a.id}|${p}`, text: `${a.title}${a.value ? ` (${a.value})` : ""}${known ? " — local sample server only" : ""}`, units: [`lh:${a.title}|${ff}`], viewport: ff });
            }
          }
          c.note = scores.join(", "); done(c);
        }
      }
    } catch (e) {
      if (/^--changed: nothing/.test(e.message)) { for (const c of checks.filter(c => c.t0 && BROWSER.includes(c.id))) skip(c, "nothing changed since the last run", cfg, log); }
      else {
      const c = mk("browser", "Browser run", "layout"); c.add({ sev: "fail", text: e.message.split("\n").slice(0, 3).join(" ") }); errored(c, e, cfg, log);
      if (target?.logs?.()) log(target.logs().slice(-500));
      }
    } finally { cleanup(); }
  }

  // Scout.
  if (opts.scout) {
    const c = mk("scout", "Toolset scout (GitHub + npm vs needs)", "guidelines");
    try {
      const s = await scout({ apply: opts.apply, outRoot, report: { checks }, cfg, log: () => {} });
      for (const h of s.health.filter(h => h.flags.length)) c.add({ sev: "info", where: h.id, text: h.flags.join("; ") });
      for (const f of s.found.slice(0, 5)) c.add({ sev: "info", where: f.need, text: `${f.repo} (${f.stars}★${f.downloads ? `, ${f.downloads}/wk npm` : ""}): ${f.description}` });
      c.note = relative(OUT, s.file);
    } catch (e) { c.add({ sev: "info", where: "scout", text: e.message }); }
    done(c);
  }

  const delta = diff(checks, prev, opts.screens?.length || opts.changed ? new Set(screensSeen.map(s => (mobileMeta ? s : screenName(s)))) : null);
  if (mobileMeta) screensSeen = mobileMeta.screens;
  const meta = { name: cfg.name, stamp, commit, platform: cfg.platform || "web", ...(mobileMeta ? { device: mobileMeta.device } : {}), screens: mobileMeta ? mobileMeta.screens : screensSeen.map(screenName), config: cfg.file, tool: `fullybaked ${JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version}`, viewports: mobileMeta ? [mobileMeta.device] : cfg.viewports.map(v => v.name), themes: quick ? cfg.themes.slice(0, 1) : cfg.themes, textScales: mobileMeta ? mobileMeta.sizes : quick ? [1] : cfg.textScales };
  let review = null;
  // The agent review runs with --deep, or weekly when the config says `agent.weekly` (full runs only).
  const deep = opts.deep || opts.thorough || (cfg.agent?.weekly && !quick && !opts.only?.length && !opts.screens?.length && daysSinceReview(outRoot, stamp) >= 7);
  if (deep && !opts.deep && !opts.thorough) log("… weekly agent review is due (agent.weekly)");
  if (deep) { writeReport(OUT, meta, checks, delta); review = await agentReview({ OUT, cfg, repo, log, thorough: !!opts.thorough }); if (review?.check) { checks.push(review.check); } }
  const result = writeReport(OUT, meta, checks, delta, review);
  const latest = join(outRoot, "latest");
  try { unlinkSync(latest); } catch {} try { symlinkSync(stamp, latest); } catch {}
  log(`\n${result.line}\nreport: ${relative(process.cwd(), join(OUT, "report.md"))}`);
  return { OUT, checks, ...result };
}

// Failing Lighthouse audits: scored, under 0.9, and weighted in at least one category.
export function lhFailing(lh) {
  const cat = {};
  for (const [k, c] of Object.entries(lh.categories)) for (const r of c.auditRefs) if (r.weight > 0) cat[r.id] ||= k;
  return Object.entries(lh.audits).filter(([id, a]) => cat[id] && a.score !== null && a.score < 0.9 && !["manual", "notApplicable", "informative"].includes(a.scoreDisplayMode)).map(([id, a]) => ({ id, title: a.title, value: a.displayValue, cat: cat[id] }));
}
// Audits that measure the local sample server rather than the app (http/1.1, no TLS on 127.0.0.1).
const LH_LOCAL_ONLY = new Set(["is-on-https", "redirects-http", "uses-http2", "uses-text-compression"]);

function layoutUnit(p, screen, viewport, scale) {
  if (p.rule === "squeezed-text") return `sc:squeezed-text|${screen}|${viewport}|${scale}|${(p.text.match(/"([^"]*)"/) || [])[1] || ""}`;
  if (p.rule === "sideways-scroll") return `sc:sideways-scroll|${screen}|${viewport}|${scale}`;
  return `layout:${p.rule}|${p.key || p.text}|${screen}|${viewport}|${scale}`;
}

async function crawl(page, base, max) {
  const seen = new Set(["/"]), queue = ["/"];
  while (queue.length && seen.size < max) {
    const p = queue.shift();
    await page.goto(base + p, 1200);
    for (const h of (await page.run(HREFS).catch(() => [])) || []) {
      const u = h.split("#")[0].split("?")[0];
      if (u && !seen.has(u) && !/\.(pdf|png|jpe?g|svg|zip|ics|csv)$/i.test(u) && !/^\/(signout|logout|api\/)/.test(u) && seen.size < max) { seen.add(u); queue.push(u); }
    }
  }
  return [...seen];
}

// --changed: only the screens the change since the last run's commit can have touched. A screen is in when its name
// appears in a changed file's path or in the diff; a change to shared files (styles, layouts, the app shell — config
// `changed.global`) or a change that names no screen means every screen, so the shortcut never hides a regression.
export function changedScreens(screens, { repo, prev, cfg, log }) {
  const base = prev?.commit;
  if (!repo || !base || !existsSync(join(repo, ".git"))) { log("--changed: no earlier run with a commit to compare with; auditing every screen"); return screens; }
  const files = [...new Set([...sh(["git", "-C", repo, "diff", "--name-only", base]).out.split("\n"), ...sh(["git", "-C", repo, "ls-files", "--others", "--exclude-standard"]).out.split("\n")].filter(Boolean))];
  if (!files.length) { log(`--changed: nothing changed since ${base}; nothing to audit`); return []; }
  const global = new RegExp(cfg.changed?.global || "\\.(css|scss|sass|less)$|(^|/)(layout|app|main|index|base|theme|styles?|shell|_app|root)\\.[a-z]+$|package\\.json$|lock", "i");
  const shared = files.filter(f => global.test(f));
  if (shared.length) { log(`--changed: shared files changed (${shared.slice(0, 3).join(", ")}); auditing every screen`); return screens; }
  const diffText = sh(["git", "-C", repo, "diff", base, "--", ...files.slice(0, 200)]).out.slice(0, 2_000_000).toLowerCase() + "\n" + files.join("\n").toLowerCase();
  const hit = screens.filter(s => { const n = screenName(s).toLowerCase().replace(/[_-]+/g, "[_-]?"); return n.length >= 3 && new RegExp(`(^|[^a-z0-9])${n}([^a-z0-9]|$)`).test(diffText); });
  if (!hit.length) { log(`--changed: ${files.length} file${files.length === 1 ? "" : "s"} changed but none names a screen; auditing every screen`); return screens; }
  log(`--changed: ${hit.length} of ${screens.length} screens (${hit.map(screenName).slice(0, 8).join(", ")}) from ${files.length} changed file${files.length === 1 ? "" : "s"} since ${base}`);
  return hit;
}

// Names that differ by one letter across screens (Limo/Lemo): the drift ux-ui-audit's parity pass looks for.
function nearDuplicateNames(corpus, c) {
  const count = new Map();
  for (const [screen, t] of corpus) for (const w of t.match(/\b[A-Z][a-z]{3,}\b/g) || []) { const e = count.get(w) || { n: 0, screens: new Set() }; e.n++; e.screens.add(screen); count.set(w, e); }
  const words = [...count.keys()];
  const d1 = (a, b) => { if (Math.abs(a.length - b.length) > 1 || a === b) return false; let i = 0; while (i < a.length && a[i] === b[i]) i++; return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i); };
  const plural = (a, b) => a + "s" === b || b + "s" === a || a + "es" === b || b + "es" === a || a.replace(/y$/, "ies") === b || b.replace(/y$/, "ies") === a;
  for (let i = 0; i < words.length; i++) for (let j = i + 1; j < words.length; j++) {
    const [a, b] = [words[i], words[j]];
    if (!d1(a, b) || plural(a, b)) continue;
    const [ea, eb] = [count.get(a), count.get(b)];
    if (Math.min(ea.n, eb.n) > 3) continue; // both common: probably two real words (Note/Nope)
    c.add({ sev: "info", rule: "near-duplicate-name", key: `near|${[a, b].sort().join("/")}`, text: `"${a}" (${ea.n}×) vs "${b}" (${eb.n}×) — one name or a typo?`, where: [...new Set([...ea.screens, ...eb.screens])].slice(0, 4).join(", ") });
  }
}

/** Days since the last run that has an agent review (Infinity if none). */
export function daysSinceReview(outRoot, except) {
  if (!existsSync(outRoot)) return Infinity;
  const d = readdirSync(outRoot).filter(d => /^\d{4}-\d{2}-\d{2}T/.test(d) && d !== except && existsSync(join(outRoot, d, "review.json"))).sort().pop();
  return d ? (Date.now() - Date.parse(d.slice(0, 10) + "T" + d.slice(11).replace(/-/g, ":") + "Z")) / 864e5 : Infinity;
}

export function latestReport(outRoot, except) {
  if (!existsSync(outRoot)) return null;
  for (const d of readdirSync(outRoot).filter(d => /^\d{4}-\d{2}-\d{2}T/.test(d) && d !== except).sort().reverse()) {
    const f = join(outRoot, d, "report.json");
    if (existsSync(f)) try { return JSON.parse(readFileSync(f, "utf8")); } catch {}
  }
  return null;
}
