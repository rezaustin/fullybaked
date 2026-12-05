#!/usr/bin/env bun
// fullybaked — point it at a web, iOS or Android app, get one report. See README.md.

import { existsSync, readdirSync, writeFileSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadConfig } from "../src/config.js";
import { audit, latestReport, ALL } from "../src/audit.js";
import { scout } from "../src/scout.js";
import { readRegistry, ensureNpmTools, ensureGitleaks, ensureIdb, binPath, ROOT } from "../src/tools.js";
import { findChrome } from "../src/chrome.js";
import { iosReady, findIdb } from "../src/mobile/ios.js";
import { sdkTool } from "../src/mobile/android.js";

const argv = process.argv.slice(2);
const flags = Object.fromEntries(argv.filter(a => a.startsWith("--")).map(a => { const [k, ...v] = a.slice(2).split("="); return [k, v.length ? v.join("=") : true]; }));
const pos = argv.filter(a => !a.startsWith("--"));
const CMDS = ["run", "scout", "init", "tools", "install", "self-test", "help"];
const cmd = CMDS.includes(pos[0]) ? pos.shift() : "run";
const list = v => (typeof v === "string" ? v.split(",").filter(Boolean) : []);

const HELP = `fullybaked — one audit for web, iOS and Android apps

  fullybaked [run] <config>      run every layer, write audit-out/<name>/<time>/report.md (+ .json, shots/, copy.txt)
      --quick                   first theme only, no larger text, no Lighthouse
      --deep                    plus the agent review (claude -p; spends tokens)
      --thorough                the agent review at full-critique depth: Opus, full guides, whole docs, every
                                screen, up to 100 findings (~$3–8; run monthly)
      --only=axe,probes,...     just these checks (${ALL.join(", ")})
      --skip=lighthouse,...     all but these
      --screens=home,tasks      just these screens
      --changed                 only screens the change since the last run touched (web; shared files → all)
      --repo=/path              use this source folder instead of the config's (read only)
      --out=dir                 report folder (default ./audit-out/<name>)
      --scout                   also re-rank the toolset (and --apply to act on it)
      --fail-on=fail|warn|never exit 1 threshold (default fail)
  fullybaked scout [config] [--apply]   re-check the toolset against GitHub/npm and the app's needs
  fullybaked init <name> [url|ios|android]  write <name>.audit.js, a starter config for a web, iOS or Android app
  fullybaked tools                      the registry and what's installed
  fullybaked install [--ios]            install every pinned tool into the cache (axe, Lighthouse, gitleaks, idb on a Mac)
  fullybaked self-test                  run the toolkit's own tests (a fixture web app and planted mobile trees)`;

const log = (...a) => console.log(...a);

try {
  if (cmd === "help" || flags.help) { log(HELP); process.exit(0); }

  if (cmd === "self-test") {
    const r = Bun.spawnSync([process.execPath, "test"], { cwd: ROOT, stdout: "inherit", stderr: "inherit" });
    process.exit(r.exitCode);
  }

  if (cmd === "install") {
    // Everything an audit can use, pinned, into ~/.cache/fullybaked. idb only where iOS audits can run (a Mac with
    // Xcode), or with --ios to insist; a step that can't run says why and the rest still installs.
    const reg = readRegistry(), notes = [];
    ensureNpmTools(reg, log);
    log(`gitleaks: ${await ensureGitleaks(reg, log)}`);
    if (iosReady() || flags.ios) try { log(await ensureIdb(reg, log)); } catch (e) { notes.push(e.message); }
    else log("idb: skipped (no Xcode; iOS audits need a Mac with Xcode)");
    for (const n of notes) log(`⚠ ${n}`);
    log(notes.length ? "✓ tools installed, except the above" : "✓ tools installed");
    process.exit(0);
  }

  if (cmd === "tools") {
    const reg = readRegistry();
    log(`Chrome: ${findChrome() || "not found (set CHROME)"}`);
    log(`iOS Simulator: ${iosReady() ? "xcrun simctl" : "not available (needs Xcode on a Mac)"} · idb: ${findIdb() || "not found (fullybaked install)"}`);
    log(`Android: adb ${sdkTool("adb") || "not found (Android SDK platform-tools; set ANDROID_HOME)"} · emulator ${sdkTool("emulator") || "not found"}`);
    for (const t of reg.tools) log(`${t.status.padEnd(9)} ${t.id.padEnd(20)} ${t.kind.padEnd(8)} ${t.need.padEnd(10)} ${t.version || ""}${t.kind === "bin" ? (binPath(t) ? "  installed" : "  not installed") : ""}`);
    process.exit(0);
  }

  if (cmd === "init") {
    const name = pos[0] || "app", kind = /^(ios|android)$/.test(pos[1] || "") ? pos[1] : "web", url = kind === "web" ? pos[1] || "http://localhost:3000" : "";
    const file = resolve(`${name}.audit.js`);
    if (existsSync(file)) throw new Error(`${file} exists`);
    writeFileSync(file, readFileSync(join(ROOT, `examples/${kind}-app.audit.js`), "utf8").replace(/__NAME__/g, name).replace(/__URL__/g, url));
    log(`wrote ${file}\nedit it, then: fullybaked ${name}.audit.js`);
    process.exit(0);
  }

  const cfgFile = pos[0] || readdirSync(".").find(f => /\.audit\.(js|json)$/.test(f));
  if (!cfgFile) throw new Error("no config: fullybaked <app>.audit.js (or fullybaked init <name>)");
  const cfg = await loadConfig(cfgFile);
  const outRoot = resolve(flags.out || join(process.cwd(), "audit-out", cfg.name.replace(/[^\w.-]+/g, "-").toLowerCase()));

  if (cmd === "scout") {
    await scout({ apply: !!flags.apply, outRoot, report: latestReport(outRoot), cfg, log });
    process.exit(0);
  }

  const lastScout = existsSync(outRoot) ? readdirSync(outRoot).filter(f => /^scout-.*\.json$/.test(f)).sort().pop() : null;
  const weekly = cfg.scoutWeekly && (!lastScout || (Date.now() - Date.parse(lastScout.slice(6, 16))) / 864e5 >= 7);
  const r = await audit(cfg, {
    log, quick: !!flags.quick, deep: !!flags.deep, thorough: !!flags.thorough, only: list(flags.only), skip: list(flags.skip), screens: list(flags.screens), changed: !!flags.changed,
    repo: typeof flags.repo === "string" ? flags.repo : null, out: outRoot, scout: !!flags.scout || weekly, apply: !!flags.apply,
  });
  const failOn = flags["fail-on"] || "fail";
  process.exit(failOn === "never" ? 0 : r.fails || (failOn === "warn" && r.warns) ? 1 : 0);
} catch (e) {
  console.error(`fullybaked: ${e.message}`);
  process.exit(2);
}
