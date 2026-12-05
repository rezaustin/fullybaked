// ios.js — drives an app on the iOS Simulator: xcrun simctl for install, launch, links, screenshots, appearance and
// text size; idb (fb-idb + idb_companion, MIT) for the accessibility tree VoiceOver reads. Sizes are in points.

import { existsSync, readdirSync, statSync, readFileSync } from "node:fs";
import { join } from "node:path";

const run = (cmd, opts = {}) => { const r = Bun.spawnSync(cmd, { stdout: "pipe", stderr: "pipe", ...opts }); return { code: r.exitCode, out: r.stdout.toString(), err: r.stderr.toString() }; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

export function findIdb() {
  const w = Bun.which("idb"); if (w) return w;
  const base = join(process.env.HOME || "", "Library/Python");
  if (existsSync(base)) for (const v of readdirSync(base).sort().reverse()) { const p = join(base, v, "bin/idb"); if (existsSync(p)) return p; }
  return null;
}
/** The Python that idb was installed into (its own shebang), for the in-process scanner. */
export function idbPython(idb) { try { const l = readFileSync(idb, "utf8").split("\n")[0]; if (l.startsWith("#!")) { const p = l.slice(2).trim().split(" "); return p[0].endsWith("env") ? p[1] : p[0]; } } catch {} return "python3"; }
export const iosReady = () => process.platform === "darwin" && run(["xcrun", "simctl", "help"]).code === 0;

// The Dynamic Type sizes, smallest to largest (simctl ui content_size).
export const IOS_SIZES = { default: "large", largest: "accessibility-extra-extra-extra-large", "largest-standard": "extra-extra-extra-large" };

/** VoiceOver's element types that people act on. */
const ACTIONABLE = new Set(["Button", "Link", "Switch", "Toggle", "Slider", "TextField", "SecureTextField", "SearchField", "TextView", "Stepper", "SegmentedControl", "PopUpButton", "Picker", "PickerWheel", "Tab", "MenuItem", "Cell", "CheckBox", "RadioButton", "Incrementor"]);
export function normalizeIos(tree) {
  const out = [];
  const walk = (n, depth, parentText) => {
    const traits = n.traits || [], type = n.type || "";
    const f = n.frame || {};
    const label = (n.AXLabel || n.title || "").trim(), value = n.AXValue == null ? "" : String(n.AXValue).trim();
    const node = {
      role: type, label, value, hint: (n.help || "").trim(), id: n.AXUniqueId || "",
      frame: { x: f.x || 0, y: f.y || 0, w: f.width || 0, h: f.height || 0 },
      interactive: (ACTIONABLE.has(type) || traits.includes("Button") || traits.includes("Link") || traits.includes("Adjustable")) && type !== "Application",
      enabled: n.enabled !== false && !traits.includes("NotEnabled"),
      text: type === "StaticText" || type === "Heading" || traits.includes("StaticText") || traits.includes("Header"),
      image: type === "Image" || traits.includes("Image"),
      field: /TextField|SearchField|TextView/.test(type) || traits.includes("TextEntry") || traits.includes("SearchField"),
      heading: type === "Heading" || traits.includes("Header"),
      inlineLink: (type === "Link" || traits.includes("Link")) && parentText,
      depth,
    };
    if (type !== "Application" && !traits.includes("StatusBarElement") && (label || value || node.interactive || node.image)) out.push(node);
    for (const c of n.children || []) walk(c, depth + 1, node.text);
  };
  for (const r of tree) walk(r, 0, false);
  const app = tree.find(n => n.type === "Application");
  return { nodes: out, screen: app ? { w: app.frame.width, h: app.frame.height } : null, app: app?.AXLabel || "" };
}

export async function iosDriver(cfg, log) {
  const a = cfg.app?.ios || {};
  const idb = findIdb();
  if (!idb) throw new Error("idb not found: brew install facebook/fb/idb-companion && pip3 install fb-idb");
  // Device: the configured one, or the booted one, or boot the first available iPhone.
  const list = JSON.parse(run(["xcrun", "simctl", "list", "devices", "available", "-j"]).out || "{}").devices || {};
  const all = Object.values(list).flat();
  let dev = a.device ? all.find(d => d.udid === a.device || d.name === a.device) : all.find(d => d.state === "Booted");
  let booted = false;
  if (!dev) dev = all.find(d => /iPhone/.test(d.name));
  if (!dev) throw new Error("no iOS Simulator device available (install one in Xcode › Settings › Platforms)");
  const U = dev.udid;
  if (dev.state !== "Booted") { log(`booting ${dev.name}`); run(["xcrun", "simctl", "boot", U]); run(["xcrun", "simctl", "bootstatus", U, "-b"]); booted = true; }
  if (a.app) { const r = run(["xcrun", "simctl", "install", U, a.app]); if (r.code) throw new Error(`install failed: ${r.err.trim()}`); }
  const bundle = a.bundleId || (a.app ? run(["/usr/libexec/PlistBuddy", "-c", "Print :CFBundleIdentifier", join(a.app, "Info.plist")]).out.trim() : "");
  if (!bundle) throw new Error("config.app.ios needs bundleId (or app: path to a built .app)");
  const was = { appearance: run(["xcrun", "simctl", "ui", U, "appearance"]).out.trim(), size: run(["xcrun", "simctl", "ui", U, "content_size"]).out.trim() };
  const started = Date.now();
  const d = {
    platform: "ios", unit: "pt", device: dev.name, id: U, bundle, minTarget: 44,
    async launch() {
      run(["xcrun", "simctl", "terminate", U, bundle]);
      const t0 = Date.now(); const r = run(["xcrun", "simctl", "launch", U, bundle]); if (r.code) throw new Error(`launch failed: ${r.err.trim()}`);
      // Ready when VoiceOver sees more than the window: the first real screen.
      for (let i = 0; i < 60; i++) { await sleep(250); const t = d.tree({ fast: true }); if (t.app && (t.nodes.length > 2 || t.webView)) break; }
      await sleep(cfg.waitMs);
      return Date.now() - t0;
    },
    async open(url) { run(["xcrun", "simctl", "openurl", U, url]); await sleep(1000 + cfg.waitMs); },
    tree({ fast = false } = {}) {
      const r = run([idb, "ui", "describe-all", "--udid", U, "--json", "--nested"]);
      let t; try { t = normalizeIos(JSON.parse(r.out)); } catch { return { nodes: [], screen: null, app: "" }; }
      if (fast) { if (t.app && t.app !== "Home screen") { const p = run([idb, "ui", "describe-point", String(Math.round(t.screen.w / 2)), String(Math.round(t.screen.h / 2)), "--udid", U]).out; t.webView = /WebContent/.test(p); } return t; }
      // A web view (WKWebView, Capacitor, Cordova…) hides its content from describe-all: hit-test the screen instead.
      if (t.screen && t.nodes.filter(n => n.role !== "WebView").length < 3) {
        const py = idbPython(idb);
        const sc = run([py, join(import.meta.dir, "idb-scan.py"), U, String(t.screen.w), String(t.screen.h), String(cfg.app?.ios?.scanStep || 20)]);
        try { const flat = JSON.parse(sc.out); if (flat.length) { const w = normalizeIos(flat); t = { ...t, nodes: w.nodes, web: true }; } } catch {}
      }
      return t;
    },
    async tap(x, y) { run([idb, "ui", "tap", String(Math.round(x)), String(Math.round(y)), "--udid", U]); await sleep(600 + cfg.waitMs); },
    async type(text) { run([idb, "ui", "text", text, "--udid", U]); await sleep(300); },
    async scroll() { const t = d.tree({ fast: true }), W = t.screen?.w || 400, H = t.screen?.h || 800; run([idb, "ui", "swipe", String(W >> 1), String(Math.round(H * 0.75)), String(W >> 1), String(Math.round(H * 0.3)), "--duration", "0.3", "--udid", U]); await sleep(700); },
    async back() { run([idb, "ui", "swipe", "5", "400", "300", "400", "--udid", U]); await sleep(600 + cfg.waitMs); },
    shot(file) { return run(["xcrun", "simctl", "io", U, "screenshot", file]).code === 0; },
    appearance(mode) { run(["xcrun", "simctl", "ui", U, "appearance", mode]); },
    textSize(size) { run(["xcrun", "simctl", "ui", U, "content_size", IOS_SIZES[size] || size]); },
    running() { return run(["xcrun", "simctl", "spawn", U, "launchctl", "list"]).out.includes(bundle); },
    crashes() {
      const dir = join(process.env.HOME || "", "Library/Logs/DiagnosticReports"), name = bundle.split(".").pop().toLowerCase();
      if (!existsSync(dir)) return [];
      return readdirSync(dir).filter(f => /\.(ips|crash)$/.test(f) && statSync(join(dir, f)).mtimeMs > started)
        .map(f => ({ f, t: readFileSync(join(dir, f), "utf8").slice(0, 4000) })).filter(x => x.t.includes(bundle) || x.f.toLowerCase().startsWith(name))
        .map(x => ({ file: join(dir, x.f), text: (x.t.match(/"exception"\s*:\s*\{[^}]*\}/) || x.t.match(/Exception Type:.*/) || [x.f])[0].slice(0, 200) }));
    },
    restore() {
      if (/^(light|dark)$/.test(was.appearance)) run(["xcrun", "simctl", "ui", U, "appearance", was.appearance]);
      if (was.size && !/unknown|unsupported/.test(was.size)) run(["xcrun", "simctl", "ui", U, "content_size", was.size]);
      if (booted && cfg.app?.ios?.shutdown !== false) run(["xcrun", "simctl", "shutdown", U]);
    },
  };
  return d;
}
