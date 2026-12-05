// config.js — one config file per target app (web, iOS or Android). JS (export default {...}, may hold functions) or JSON.
//
// The full shape, with defaults, is documented in README.md#config. Everything is optional except a way to reach
// the app: `url` (an app that is already running) or `boot` (a command the toolkit starts on a free port) for the web,
// or `platform` + `app` for a native app.

import { existsSync, readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";

export const DEFAULTS = {
  name: "app",
  platform: "web",           // "web" | "ios" (Simulator) | "android" (device or emulator)
  app: null,                 // ios: { bundleId, app?: "path/to/App.app", device?: "iPhone 17" | udid }
                             // android: { package, activity?, apk?: "app.apk", serial?, avd? }
  textSizes: ["default", "largest"],  // mobile: Dynamic Type / font scale; "largest-standard" stops short of the accessibility sizes
  minTarget: null,           // mobile: smallest comfortable tap target; default 44 pt (iOS) / 48 dp (Android)
  url: null,                 // reach a running app instead of booting one
  source: null,              // { git, ref } cloned into the cache, or { path } — becomes {repo}
  boot: null,                // { seed: [[...cmd]], cmd: [...], env: {}, cleanEnv: true, health: "/", portEnv: "PORT", timeoutMs: 15000 }
  avoidPorts: [],            // ports never to pick for a booted app (a live app on this machine, say)
  signIn: null,              // { url: "/signin?as=x", check: "js expr → truthy", wait: 1500 } or { steps: async page => {} }
  screens: { list: ["/"] },  // { list: [...] } | { discover: "js expr → array of paths or #hashes" } | { crawl: 20 }
                             // mobile: { list: [{ name, open?: "myapp://deep/link", steps?: [{ tap: "Label" }, { type: "text" }, { back: true }, { wait: ms }] }] }
  waitMs: 500,               // after showing each screen
  viewports: [
    { name: "phone", w: 393, h: 852, mobile: true },
    { name: "desktop", w: 1280, h: 900, mobile: false },
  ],
  themes: ["light", "dark"],
  textScales: [1, 2],
  textScaleScript: null,     // (scale) => "js applied after load"; default: root font-size × scale
  ignoreConsole: [],         // regex strings for console errors to ignore
  routes: { extra: [], fromSource: [], skip: "^/(signout|logout|signin|auth|api/)", infoStatus: [], userAgent: "link-check" },
  headers: { urls: [] },     // extra live URLs to check headers on (the booted/target app is always checked)
  tests: null,               // { cmd: ["bun", "test"], cwd: "{repo}", env: {} }
  impeccable: { source: [] },
  sourceScan: { scan: true }, // { dirs, bigFileKb } static scan of front-end source; dirs default to impeccable.source or public/src/app…// source dirs (relative to {repo}) for impeccable's static scan
  secrets: { scan: true },   // gitleaks over {repo} when gitleaks is installed
  lighthouse: { paths: ["/"], formFactors: ["mobile", "desktop"] },
  agent: { context: "", docs: [] },
  ignore: [],                // [{ check, rule, where, text }] — regex strings; matching findings become `info`
  severity: {},              // { "<check>:<rule>": "fail"|"warn"|"info" }
};

export async function loadConfig(file) {
  const path = resolve(file);
  if (!existsSync(path)) throw new Error(`no config at ${path}`);
  const raw = path.endsWith(".json") ? JSON.parse(readFileSync(path, "utf8")) : (await import(path)).default;
  const cfg = { ...DEFAULTS, ...raw };
  for (const k of ["routes", "headers", "lighthouse", "agent", "impeccable", "secrets", "sourceScan"]) cfg[k] = { ...DEFAULTS[k], ...(raw[k] || {}) };
  if (cfg.platform !== "web" && !raw.screens) cfg.screens = { list: [] };   // mobile: just the launch screen
  cfg.file = path;
  cfg.dir = dirname(path);
  if (cfg.platform === "ios" && !cfg.app?.ios) throw new Error("platform ios needs app.ios: { bundleId } (or { app: path })");
  if (cfg.platform === "android" && !cfg.app?.android?.package) throw new Error("platform android needs app.android: { package }");
  if (cfg.platform === "web" && !cfg.url && !cfg.boot) throw new Error("config needs `url` or `boot`");
  return cfg;
}

/** Fills {repo} {work} {port} {bun} {home} in strings, arrays and objects. */
export function fill(v, vars) {
  if (typeof v === "string") return v.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  if (Array.isArray(v)) return v.map(x => fill(x, vars));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x, vars)]));
  return v;
}
