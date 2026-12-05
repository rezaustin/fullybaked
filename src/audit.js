// audit.js — runs every layer against one target app and writes one report.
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
import { Check, finish, skip, errored, diff } from "./findings.js";
import { readRegistry, tool, ensureNpmTools, npmPath, binPath, ROOT } from "./tools.js";
import { LAYOUT, COPY, HREFS, TEXT_SCALE } from "./page-scripts.js";
import { writeReport } from "./report.js";
import { agentReview } from "./agent.js";
import { scout } from "./scout.js";

const sleep = ms => new Promise(r => setTimeout(r, ms));
const sh = (cmd, opts = {}) => { const r = Bun.spawnSync(cmd, { stdout: "pipe", stderr: "pipe", ...opts }); return { code: r.exitCode, out: r.stdout.toString(), err: r.stderr.toString() }; };
const first = t => String(t || "").split(/(?<=[.!?])\s/)[0].slice(0, 180);
const PROBE = name => readFileSync(join(ROOT, "vendor/ux-ui-audit", `probe-${name}.js`), "utf8");
const screenName = s => s.replace(/^[#/]+/, "").replace(/[^\w.-]+/g, "_") || "home";
const normSel = s => String(s || "").replace(/:nth-(child|of-type)\(\d+\)/g, "").replace(/\[aria-current="[^"]*"\]/g, "");

export const ALL = ["tests", "layout", "axe", "probes", "focus", "copy", "impeccable", "routes", "headers", "secrets", "lighthouse"];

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
  log(`rez-audit: ${cfg.name} → ${relative(process.cwd(), OUT) || OUT}`);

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
      done(c);
    }
  }

  // Secrets: gitleaks over the source, when installed.
  if (want("secrets") && cfg.secrets?.scan !== false) {
    const c = mk("secrets", "Secrets in source (gitleaks)", "security");
    const bin = binPath(tool(reg, "gitleaks"));
    if (!bin) skip(c, "gitleaks not installed (brew install gitleaks)", cfg, log);
    else if (!repo) skip(c, "no source", cfg, log);
    else {
      const rep = join(OUT, "gitleaks.json");
      sh([bin, "detect", "--no-banner", "--no-git", "--source", repo, "--report-format", "json", "--report-path", rep, "--redact"]);
      const j = existsSync(rep) ? JSON.parse(readFileSync(rep, "utf8") || "[]") : [];
      for (const x of j) c.add({ sev: "fail", rule: x.RuleID, where: `${relative(repo, x.File)}:${x.StartLine}`, text: `${x.Description} (redacted)`, key: `${x.RuleID}|${x.File}:${x.StartLine}` });
      done(c);
    }
  }

  // The browser layers.
  const BROWSER = ["layout", "axe", "probes", "focus", "copy", "impeccable", "routes", "headers", "lighthouse"];
  let target = null, page = null, scratch = null;
  const cleanup = () => { try { page?.close(); } catch {} try { target?.stop(); } catch {} if (scratch) try { rmSync(scratch, { recursive: true, force: true }); } catch {} };
  process.once("SIGINT", () => { cleanup(); process.exit(130); });
  let screensSeen = [];
  if (BROWSER.some(want)) {
    try {
      ensureNpmTools(reg, log);
      target = await startTarget(cfg, { repo, log });
      scratch = mkdtempSync(join(tmpdir(), "rez-audit-chrome-"));
      page = await launch({ profile: join(scratch, "profile") });
      const base = target.base;
      let ctx = { screen: "sign-in", viewport: "", theme: "" };
      const layoutC = want("layout") ? mk("layout", "Layout & errors (every viewport × text scale)", "layout") : null;
      const ignoreConsole = (cfg.ignoreConsole || []).map(r => new RegExp(r, "i"));
      page.on(d => {
        if (!layoutC) return;
        const at = { screen: ctx.screen, viewport: ctx.viewport, theme: ctx.theme };
        if (d.method === "Runtime.exceptionThrown") { const m = (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text || "").split("\n")[0]; layoutC.add({ sev: "fail", rule: "script-error", text: `script error: ${m.slice(0, 200)}`, ...at }); }
        if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") { const m = d.params.args.map(a => a.value ?? a.description ?? "").join(" ").slice(0, 200); if (!ignoreConsole.some(r => r.test(m))) layoutC.add({ sev: "fail", rule: "console-error", text: `console error: ${m}`, ...at }); }
        if (d.method === "Network.responseReceived" && d.params.response.status >= 500 && d.params.response.url.startsWith(base)) { const u = d.params.response.url.slice(base.length); layoutC.add({ sev: d.params.response.status === 503 ? "warn" : "fail", rule: "server-error", text: `server error ${d.params.response.status} on ${u.split("?")[0]}`, ...at }); }
      });

      // Sign in.
      const si = cfg.signIn;
      if (si?.steps) await si.steps(page, base);
      else if (si?.url) await page.goto(base + si.url, si.wait || 1500);
      else await page.goto(base + "/");
      if (si?.check && !(await page.run(si.check))) throw new Error("sign-in didn't take (signIn.check is false)");
      const startUrl = await page.run("location.href");

      // Screens.
      let screens = cfg.screens.list || ["/"];
      if (cfg.screens.discover) screens = (await page.run(cfg.screens.discover)) || [];
      if (cfg.screens.crawl) screens = await crawl(page, base, cfg.screens.crawl);
      if (opts.screens?.length) screens = screens.filter(s => opts.screens.includes(screenName(s)));
      if (!screens.length) throw new Error("no screens found");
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
      const focusC = want("focus") ? mk("focus", "Keyboard focus (real Tab presses)", "a11y") : null;
      const copyC = want("copy") ? mk("copy", "Copy & reading pass", "copy") : null;
      const impC = want("impeccable") ? mk("impeccable", "Design anti-patterns (impeccable)", "design") : null;
      const impBin = binPath(tool(reg, "impeccable"));
      const AXE = axeC ? readFileSync(npmPath("axe-core/axe.min.js"), "utf8") : "";
      const P = probeC ? { core: PROBE("core"), heur: PROBE("heuristics"), perc: PROBE("perception"), ltr: PROBE("ltr") } : {};
      const FOCUS = focusC ? PROBE("focus") : "";
      const hrefs = new Set();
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
            if (layoutC) for (const p of (await page.run(LAYOUT(root)).catch(() => [])) || []) layoutC.add({ sev: "fail", rule: p.rule, text: p.text, key: `${p.rule}|${p.key || p.text}|${v.name}`, shot: shotFile, ...at });
            if (axeC) {
              if (!(await page.run("!!window.axe").catch(() => false))) await page.run(AXE + ";true");
              const res = await page.run(`axe.run(document, { runOnly: { type: "tag", values: ["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"] }, resultTypes: ["violations"] }).then(r => r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, url: v.helpUrl, tags: v.tags.filter(t => /^wcag\\d/.test(t)), nodes: v.nodes.slice(0, 3).map(n => ({ t: n.target.join(" "), s: (n.failureSummary || "").split("\\n").slice(1, 2).join("").trim() })), count: v.nodes.length })))`).catch(e => { axeC.note = e.message; return []; });
              for (const x of res || []) {
                const n0 = x.nodes[0] || {};
                axeC.add({ sev: ["critical", "serious"].includes(x.impact) ? "fail" : "warn", rule: x.id, key: `${x.id}|${normSel(n0.t)}|${v.name}`, text: `${x.help} (${x.impact}; ${x.count} element${x.count === 1 ? "" : "s"}, e.g. \`${n0.t || "?"}\`)`, evidence: n0.s, shot: shotFile, ...at });
              }
            }
            if (probeC) {
              const core = await evalJSON(P.core);
              for (const f of (core.contrast?.failures || [])) probeC.add({ sev: "fail", rule: "contrast-1.4.3", key: `contrast|${normSel(f.selector)}|${theme}`, text: `text contrast ${f.ratio}:1, needs ${f.required}:1 — "${f.text}" (${f.color} on ${f.background}, ${f.fontSize})`, shot: shotFile, ...at });
              for (const f of (core.tapTargets?.tooSmall || []).filter(f => !f.exemptInlineLink)) probeC.add({ sev: v.mobile ? "fail" : "warn", rule: "target-size-2.5.8", key: `tap|${normSel(f.selector)}|${v.name}`, text: `tap target ${f.size}px, under 24×24 — ${f.tag} "${f.text}" (\`${f.selector}\`)`, ...at });
              for (const f of (core.naming?.unnamed || [])) probeC.add({ sev: "fail", rule: "name-4.1.2", key: `unnamed|${normSel(f.selector)}`, text: `${f.tag}${f.type ? `[${f.type}]` : ""} has no accessible name (\`${f.selector}\`)`, ...at });
              for (const f of (core.naming?.pollutedNames || [])) probeC.add({ sev: "warn", rule: "polluted-name", key: `polluted|${normSel(f.selector)}`, text: `accessible name swallows its options: "${f.accessibleName}"`, ...at });
              for (const f of (core.naming?.duplicateNames || [])) probeC.add({ sev: "warn", rule: "same-name-different-place", key: `dupname|${f.name}`, text: `${f.count} controls named "${f.name}" go to different places (${f.destinations.slice(0, 3).join(", ")})`, ...at });
              for (const f of (core.structure?.skippedLevels || [])) probeC.add({ sev: "info", rule: "heading-skip", key: `hskip|${JSON.stringify(f)}`, text: `heading level skipped: ${typeof f === "string" ? f : JSON.stringify(f)}`, ...at });
              if (core.head && !core.head.lang) probeC.add({ sev: "fail", rule: "html-lang", text: "<html> has no lang", ...at });
              if (theme === themes[0]) {
                const h = await evalJSON(P.heur);
                if (h.fitts?.competingPrimaries) probeC.add({ sev: "warn", rule: "competing-primaries", key: `prim|${name}|${v.name}`, text: `${h.fitts.competingPrimaries.count} controls styled as primary: ${h.fitts.competingPrimaries.labels.slice(0, 4).map(l => `"${l}"`).join(", ")}`, shot: shotFile, ...at });
                for (const f of (h.microcopy?.placeholderAsOnlyLabel || [])) probeC.add({ sev: "warn", rule: "placeholder-as-label", key: `ph|${normSel(f.selector)}`, text: `field labelled only by its placeholder "${f.placeholder}" (\`${f.selector}\`)`, ...at });
                for (const f of (h.microcopy?.submitBlockedWithoutExplanation || [])) probeC.add({ sev: "warn", rule: "disabled-submit", key: `ds|${f.text}`, text: `submit "${f.text}" disabled before the user acted`, ...at });
                for (const f of (h.visualHierarchy?.smallTextUnder12px || [])) probeC.add({ sev: v.mobile ? "warn" : "info", rule: "small-text", key: `small|${f.text}|${v.name}`, text: `text under 12px (${f.size}): "${f.text}"`, ...at });
                const miss = h.interactionStates?.missing || [];
                if (miss.includes("focus") && miss.includes("focusVisible")) probeC.add({ sev: "info", rule: "no-focus-styles", key: "nofocus", text: "no :focus or :focus-visible rules in readable stylesheets", ...at });
                const perc = await evalJSON(P.perc);
                const pb = parseInt(perc.emphasis?.proportionBold);
                if (pb > 40 && perc.emphasis?.textElementsOnScreen > 8) probeC.add({ sev: "info", rule: "emphasis-inflation", key: `bold|${name}|${v.name}`, text: `${perc.emphasis.proportionBold} of on-screen text is semibold or heavier — weight has stopped carrying hierarchy`, ...at });
                for (const f of (perc.constraints || []).slice(0, 3)) if (f?.issue || f?.note) probeC.add({ sev: "info", rule: "input-constraints", key: `cons|${f.selector}`, text: `${f.selector || "input"}: ${f.issue || f.note}`, ...at });
                if (ti === 0 && copyC) {
                  const ltr = await evalJSON(P.ltr);
                  for (const f of (ltr.pluralCandidates || [])) copyC.add({ sev: "warn", rule: "plural", key: `plural|${f.rendered}`, text: `"${f.rendered}" — ${f.issue || "plural template"}`, ...at });
                  for (const f of (ltr.formatting?.ambiguousDates || [])) copyC.add({ sev: "warn", rule: "ambiguous-date", key: `date|${f.rendered}`, text: `ambiguous date "${f.rendered}"`, ...at });
                  for (const f of (ltr.truncation?.clipped || []).filter(f => !f.looksLikeFilename)) copyC.add({ sev: "info", rule: "clipped", key: `clip|${f.full}`, text: `text clipped by ${f.shortfall}: "${f.full}"`, ...at });
                  if (ltr.capitalisation?.mixed) copyC.add({ sev: "info", rule: "case-drift", key: `case|${name}`, text: `mixed label case: ${ltr.capitalisation.stylesFound.join(", ")}`, ...at });
                  for (const f of (ltr.foreignRuns?.runs || []).filter(f => !f.hasLangAttribute)) copyC.add({ sev: "info", rule: "foreign-run-no-lang", key: `lang|${f.text}`, text: `${f.script} text without lang: "${f.text}"`, ...at });
                }
              }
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
                const el = f.focusedElement, id = `${el.tag}${el.role ? `[role=${el.role}]` : ""} "${el.text || el.ariaLabel || ""}"`;
                const vd = f.verdict || {};
                if (/^FAIL/.test(vd.visibleIndicator || "")) focusC.add({ sev: "fail", rule: "focus-visible-2.4.7", key: `nofocus|${el.tag}|${el.text}`, text: `${id}: no visible focus indicator`, ...at });
                if (vd.contrastPasses === false) focusC.add({ sev: "fail", rule: "focus-contrast-1.4.11", key: `ringc|${el.tag}|${el.text}|${theme}`, text: `${id}: focus ring ${vd.contrastRatio}:1 (${f.indicator.outlineColor} on ${f.indicator.backgroundBehind}), needs 3:1`, ...at });
                if (/^FAIL/.test(vd.semantics || "")) focusC.add({ sev: "warn", rule: "focusable-no-role", key: `norole|${el.tag}|${el.text}`, text: `${id}: focusable with no role — announced as text, no Space/Enter for free`, ...at });
                if (/thin/.test(vd.note_thickness || "")) focusC.add({ sev: "info", rule: "thin-ring", key: `thin|${f.indicator.outlineWidth}`, text: `focus ring ${f.indicator.outlineWidth} wide (2px recommended, SC 2.4.13 AAA)`, ...at });
              }
            }
            if (impC && impBin && ti === 0) {
              const url = await page.run("location.href");
              const r = sh([impBin, "detect", "--cdp", page.port, "--target", url, "--json", "--no-advisory"], { cwd: repo || scratch });
              let j = null; try { j = JSON.parse(r.out); } catch {}
              for (const x of (Array.isArray(j) ? j : j?.findings || [])) {
                const rule = x.antipattern || x.rule || x.id || "finding";
                impC.add({ sev: x.severity === "error" ? "fail" : "warn", rule, key: `${rule}|${x.snippet || x.selector || x.description || ""}`, text: first(x.description || x.message || x.name || rule) + (x.snippet ? ` — \`${String(x.snippet).slice(0, 80)}\`` : x.selector ? ` — \`${x.selector}\`` : ""), shot: shotFile, ...at });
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
              for (const p of found) layoutC.add({ sev: "fail", rule: p.rule, key: `${p.rule}|${p.key || p.text}|${v.name}|${sc}`, text: p.text, shot, ...ctx });
            }
          }
        }
      }
      const matrix = `${screens.length} screens × ${viewports.length} viewports × ${themes.length} themes`;
      if (layoutC) { layoutC.note = `${matrix}, text ${[1, ...scales].join("/")}×`; done(layoutC); }
      if (axeC) { axeC.note ||= matrix; done(axeC); }
      if (probeC) { probeC.note = matrix; done(probeC); }
      if (focusC) { focusC.note = `${cfg.focusTabs || 4} Tab presses per screen`; done(focusC); }
      if (copyC) {
        nearDuplicateNames(corpus, copyC);
        writeFileSync(join(OUT, "copy.txt"), [...corpus].map(([k, t]) => `=== ${k}\n${t}\n`).join("\n"));
        copyC.note = `${corpus.size} screens read → copy.txt`; done(copyC);
      }
      if (impC) {
        if (!impBin) skip(impC, `impeccable not installed at ${tool(reg, "impeccable").bin}`, cfg, log);
        else {
          for (const dir of cfg.impeccable.source || []) {
            const r = sh([impBin, "detect", join(repo, dir), "--json", "--no-advisory"], { cwd: repo });
            let j = null; try { j = JSON.parse(r.out); } catch {}
            for (const x of (Array.isArray(j) ? j : j?.findings || [])) { const rule = x.antipattern || x.rule || x.id; impC.add({ sev: "warn", rule, key: `${rule}|${x.file}:${x.line}`, where: `${relative(repo, x.file || "")}${x.line ? ":" + x.line : ""}`, text: first(x.description || x.message || x.name || rule) }); }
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
        c.note = `${list.length} routes`; done(c);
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
        for (const u of cfg.headers.urls || []) { const r = await fetch(u, { redirect: "follow" }).catch(() => null); if (r) need(r.headers, u, u.startsWith("https")); else c.add({ sev: "info", where: u, text: "unreachable" }); }
        for (const k of await page.cookies(base)) {
          const where = `cookie ${k.name}`;
          if (/sess|sid|auth|token/i.test(k.name) && !k.httpOnly) c.add({ sev: "fail", rule: "cookie-httponly", where, text: "session-like cookie without HttpOnly" });
          if (!k.sameSite || k.sameSite === "None") c.add({ sev: "warn", rule: "cookie-samesite", where, text: `SameSite ${k.sameSite || "not set"}` });
          if (base.startsWith("https") && !k.secure) c.add({ sev: "warn", rule: "cookie-secure", where, text: "no Secure flag on https" });
        }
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
              const s = Math.round((cat.score ?? 0) * 100); scores.push(`${ff} ${k} ${s}`);
              const bad = cat.auditRefs.filter(a => a.weight > 0 && lh.audits[a.id].score !== null && lh.audits[a.id].score < 0.9);
              if (s < 90) c.add({ sev: s < 50 ? "fail" : "warn", rule: k, where: `${p} ${ff}`, key: `${k}|${p}|${ff}`, text: `${cat.title} ${s}/100: ` + bad.slice(0, 4).map(a => lh.audits[a.id].title + (lh.audits[a.id].displayValue ? ` (${lh.audits[a.id].displayValue})` : "")).join("; ") });
            }
          }
          c.note = scores.join(", "); done(c);
        }
      }
    } catch (e) {
      const c = mk("browser", "Browser run", "layout"); c.add({ sev: "fail", text: e.message.split("\n").slice(0, 3).join(" ") }); errored(c, e, cfg, log);
      if (target?.logs?.()) log(target.logs().slice(-500));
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

  const delta = diff(checks, prev);
  const meta = { name: cfg.name, stamp, commit, screens: screensSeen.map(screenName), config: cfg.file, tool: `rez-audit ${JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version}`, viewports: cfg.viewports.map(v => v.name), themes: quick ? cfg.themes.slice(0, 1) : cfg.themes, textScales: quick ? [1] : cfg.textScales };
  let review = null;
  if (opts.deep) { writeReport(OUT, meta, checks, delta); review = await agentReview({ OUT, cfg, repo, log }); if (review?.check) { checks.push(review.check); } }
  const result = writeReport(OUT, meta, checks, delta, review);
  const latest = join(outRoot, "latest");
  try { unlinkSync(latest); } catch {} try { symlinkSync(stamp, latest); } catch {}
  log(`\n${result.line}\nreport: ${relative(process.cwd(), join(OUT, "report.md"))}`);
  return { OUT, checks, ...result };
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

export function latestReport(outRoot, except) {
  if (!existsSync(outRoot)) return null;
  for (const d of readdirSync(outRoot).filter(d => /^\d{4}-\d{2}-\d{2}T/.test(d) && d !== except).sort().reverse()) {
    const f = join(outRoot, d, "report.json");
    if (existsSync(f)) try { return JSON.parse(readFileSync(f, "utf8")); } catch {}
  }
  return null;
}
