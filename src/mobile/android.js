// android.js — drives an app on an Android device or emulator through adb: install, launch, deep links, screenshots,
// dark theme and font scale; uiautomator's dump is the accessibility tree TalkBack reads. Sizes are in dp.

import { existsSync } from "node:fs";
import { join } from "node:path";

const run = (cmd, opts = {}) => { const r = Bun.spawnSync(cmd, { stdout: "pipe", stderr: "pipe", ...opts }); return { code: r.exitCode, out: r.stdout.toString(), err: r.stderr.toString(), bytes: r.stdout }; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

export function sdkTool(name) {
  const w = Bun.which(name); if (w) return w;
  const sub = name === "adb" ? "platform-tools" : name === "emulator" ? "emulator" : "";
  for (const root of [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, join(process.env.HOME || "", "Library/Android/sdk"), join(process.env.HOME || "", "Android/Sdk")]) {
    if (root && existsSync(join(root, sub, name))) return join(root, sub, name);
  }
  return null;
}
export const androidReady = () => !!sdkTool("adb");

export const ANDROID_SCALES = { default: "1.0", largest: "2.0", "largest-standard": "1.3" };

const attr = (s, k) => { const m = s.match(new RegExp(` ${k}="([^"]*)"`)); return m ? m[1].replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#10;/g, "\n").replace(/&amp;/g, "&") : ""; };
const ACTION_CLASSES = /(Button|EditText|Switch|CheckBox|RadioButton|SeekBar|Spinner|ToggleButton|Chip|Tab)$/;

/** uiautomator XML → the same node shape as iOS. `density` is dots per inch / 160 (px per dp). */
export function normalizeAndroid(xml, density = 1, pkg = "") {
  const out = [], stack = [];
  for (const m of xml.matchAll(/<node\b([^>]*?)(\/?)>|<\/node>/g)) {
    if (m[0] === "</node>") { stack.pop(); continue; }
    const s = m[1];
    const b = attr(s, "bounds").match(/\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/);
    const [x1, y1, x2, y2] = b ? b.slice(1).map(Number) : [0, 0, 0, 0];
    const cls = attr(s, "class"), parent = stack[stack.length - 1];
    const clickable = attr(s, "clickable") === "true" || attr(s, "long-clickable") === "true" || attr(s, "checkable") === "true";
    const node = {
      role: cls.split(".").pop(), label: attr(s, "content-desc").trim() || attr(s, "text").trim(), value: attr(s, "content-desc") ? attr(s, "text").trim() : "",
      hint: attr(s, "hint").trim(), id: attr(s, "resource-id"), pkg: attr(s, "package"),
      frame: { x: x1 / density, y: y1 / density, w: (x2 - x1) / density, h: (y2 - y1) / density },
      interactive: clickable || ACTION_CLASSES.test(cls),
      enabled: attr(s, "enabled") !== "false",
      text: /TextView$/.test(cls) && !!attr(s, "text"),
      image: /Image(View)?$/.test(cls) && !/ImageButton$/.test(cls),
      field: /EditText$|AutoCompleteTextView$/.test(cls),
      heading: attr(s, "heading") === "true",
      password: attr(s, "password") === "true",
      scrollable: attr(s, "scrollable") === "true",
      inScroller: !!parent && (parent.scrollable || parent.inScroller),
      inControl: !!parent && (parent.interactive || parent.inControl),
      depth: stack.length, children: [],
    };
    if (parent) parent.children.push(node);
    out.push(node);
    if (m[2] !== "/") stack.push(node);
  }
  // TalkBack reads a clickable container with its children's words when it has no label of its own.
  for (const n of out) if (n.interactive && !n.label) {
    const words = []; const walk = c => { for (const k of c.children) { if (k.interactive) continue; if (k.label) words.push(k.label); walk(k); } }; walk(n);
    if (words.length) { n.label = words.join(" "); n.labelFromChildren = true; }
  }
  const nodes = out.filter(n => (!pkg || !n.pkg || n.pkg === pkg) && (n.label || n.interactive || n.image || n.field)).map(({ children, ...n }) => n);
  const root = out[0];
  return { nodes, screen: root ? { w: root.frame.w, h: root.frame.h } : null, app: pkg };
}

export async function androidDriver(cfg, log) {
  const a = cfg.app?.android || {};
  const adb = sdkTool("adb");
  if (!adb) throw new Error("adb not found: install Android platform-tools or set ANDROID_HOME");
  let serial = a.serial || run([adb, "devices"]).out.split("\n").slice(1).map(l => l.split("\t")).find(p => p[1] === "device")?.[0];
  let emu = null;
  if (!serial) {
    const emulator = sdkTool("emulator");
    const avd = a.avd || (emulator ? run([emulator, "-list-avds"]).out.trim().split("\n")[0] : "");
    if (!emulator || !avd) throw new Error("no Android device connected and no emulator image (set app.android.avd)");
    log(`booting emulator ${avd} (headless)`);
    emu = Bun.spawn([emulator, "-avd", avd, "-no-window", "-no-audio", "-no-boot-anim", "-no-snapshot-save"], { stdout: "ignore", stderr: "ignore" });
    for (let i = 0; i < 180 && !serial; i++) { await sleep(1000); serial = run([adb, "devices"]).out.split("\n").slice(1).map(l => l.split("\t")).find(p => p[1] === "device" && p[0].startsWith("emulator-"))?.[0]; }
    if (!serial) throw new Error("emulator didn't come up in 3 minutes");
  }
  const A = (...args) => run([adb, "-s", serial, ...args]);
  for (let i = 0; i < 180 && A("shell", "getprop", "sys.boot_completed").out.trim() !== "1"; i++) await sleep(1000);
  if (a.apk) { const r = A("install", "-r", "-g", a.apk); if (r.code || /Failure/.test(r.out)) throw new Error(`install failed: ${(r.out + r.err).trim().slice(0, 200)}`); }
  const pkg = a.package;
  if (!pkg) throw new Error("config.app.android needs package");
  const density = (Number((A("shell", "wm", "density").out.match(/(\d+)\s*$/) || [])[1]) || 160) / 160;
  const sz = (A("shell", "wm", "size").out.match(/(\d+)x(\d+)\s*$/) || []).slice(1).map(Number);
  const screen = sz.length ? { w: sz[0] / density, h: sz[1] / density } : null;
  const was = { night: A("shell", "cmd", "uimode", "night").out.match(/(yes|no|auto)/)?.[1] || "", scale: A("shell", "settings", "get", "system", "font_scale").out.trim() };
  A("logcat", "-b", "crash", "-c");
  const d = {
    platform: "android", unit: "dp", device: A("shell", "getprop", "ro.product.model").out.trim() || serial, id: serial, bundle: pkg, minTarget: 48, density,
    async launch() {
      A("shell", "am", "force-stop", pkg);
      const t0 = Date.now();
      const act = a.activity ? `${pkg}/${a.activity}` : A("shell", "cmd", "package", "resolve-activity", "--brief", pkg).out.trim().split("\n").pop();
      const r = A("shell", "am", "start", "-W", "-n", act);
      if (r.code || /Error/.test(r.out)) throw new Error(`launch failed: ${(r.err || r.out).trim().slice(0, 200)}`);
      const total = Number((r.out.match(/TotalTime:\s*(\d+)/) || [])[1]);   // the system's own launch time (to first frame)
      for (let i = 0; i < 15; i++) { await sleep(300); if (d.tree().nodes.length > 2) break; }
      await sleep(cfg.waitMs);
      return total || Date.now() - t0;
    },
    async open(url) { A("shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", url, pkg); await sleep(1000 + cfg.waitMs); },
    tree() {
      A("shell", "uiautomator", "dump", "/sdcard/fullybaked-ui.xml");
      const xml = A("exec-out", "cat", "/sdcard/fullybaked-ui.xml").out;
      // Another app's "isn't responding" dialog (common on a cold emulator) covers ours: wait it out and look again.
      const anr = xml.match(/text="([^"]*) isn(?:'|&apos;)t responding"/);
      if (anr && !anr[1].includes(pkg) && !d._anrTries) { d._anrTries = 1; const w = xml.match(/resource-id="android:id\/aerr_wait"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/); if (w) { A("shell", "input", "tap", String((+w[1] + +w[3]) >> 1), String((+w[2] + +w[4]) >> 1)); Bun.sleepSync(800); d._anrTries = 0; return d.tree(); } }
      const t = normalizeAndroid(xml, density, pkg);
      t.screen = screen;
      if (anr) t.blockedBy = `${anr[1]} isn't responding`;
      return t;
    },
    async tap(x, y) { A("shell", "input", "tap", String(Math.round(x * density)), String(Math.round(y * density))); await sleep(600 + cfg.waitMs); },
    async type(text) { A("shell", "input", "text", text.replace(/ /g, "%s")); await sleep(300); },
    async back() { A("shell", "input", "keyevent", "KEYCODE_BACK"); await sleep(600 + cfg.waitMs); },
    async scroll() { const W = screen.w * density, H = screen.h * density; A("shell", "input", "swipe", String(W >> 1), String(Math.round(H * 0.75)), String(W >> 1), String(Math.round(H * 0.3)), "300"); await sleep(700); },
    shot(file) { const r = A("exec-out", "screencap", "-p"); if (r.code || !r.bytes.length) return false; Bun.write(file, r.bytes); return true; },
    appearance(mode) { A("shell", "cmd", "uimode", "night", mode === "dark" ? "yes" : "no"); },
    textSize(size) { A("shell", "settings", "put", "system", "font_scale", ANDROID_SCALES[size] || String(size)); },
    running() { return !!A("shell", "pidof", pkg).out.trim(); },
    crashes() {
      const t = A("logcat", "-b", "crash", "-d").out;
      return t.split(/\n(?=.*FATAL EXCEPTION)/).filter(b => b.includes(pkg) && /FATAL|ANR/.test(b)).map(b => ({ text: (b.match(/(\w+(\.\w+)+(Exception|Error)[^\n]*)/) || [b.slice(0, 200)])[0].slice(0, 200) }));
    },
    restore() {
      if (was.night) A("shell", "cmd", "uimode", "night", was.night);
      if (was.scale && was.scale !== "null") A("shell", "settings", "put", "system", "font_scale", was.scale);
      if (emu) { A("emu", "kill"); emu.kill?.(); }
    },
  };
  return d;
}
