// chrome.js — headless Chrome over the DevTools protocol, with Bun's own WebSocket. No packages.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const sleep = ms => new Promise(r => setTimeout(r, ms));
const CHROMES = [
  process.env.CHROME,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser",
];

export const findChrome = () => CHROMES.find(p => p && existsSync(p)) || null;

/** Launches Chrome with a throwaway profile and opens one page. Returns a page handle. */
export async function launch({ profile, chrome = findChrome() }) {
  if (!chrome) throw new Error("no Chrome found (set CHROME=/path/to/chrome)");
  const proc = Bun.spawn([chrome, "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`,
    "--no-first-run", "--no-default-browser-check", "--disable-gpu", "--no-sandbox", "--hide-scrollbars",
    "--disable-features=Translate,MediaRouter", "about:blank"], { stdout: "ignore", stderr: "ignore" });
  let port;
  for (let i = 0; !port; i++) {
    try { port = readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]; } catch {}
    if (!port && i > 150) { proc.kill(); throw new Error("Chrome didn't start"); }
    if (!port) await sleep(100);
  }
  const target = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" }).then(r => r.json());
  const page = await connect(target.webSocketDebuggerUrl);
  page.port = port;
  page.proc = proc;
  page.close = () => { try { page.ws.close(); } catch {} try { proc.kill(); } catch {} };
  return page;
}

export async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error("CDP connect failed")); });
  let seq = 0;
  const waiting = new Map(), listeners = new Set();
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id) {
      const w = waiting.get(d.id); waiting.delete(d.id);
      if (w) d.error ? w.no(new Error(`${w.method}: ${d.error.message}`)) : w.ok(d.result);
    } else for (const l of listeners) l(d);
  };
  const send = (method, params = {}) => new Promise((ok, no) => {
    const id = ++seq; waiting.set(id, { ok, no, method }); ws.send(JSON.stringify({ id, method, params }));
  });
  const run = async expr => {
    const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description || r.exceptionDetails.text || "").split("\n")[0]);
    return r.result.value;
  };
  const page = {
    ws, send, run,
    on: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    async goto(url, wait = 1500) { await send("Page.navigate", { url }); await sleep(wait); },
    async viewport(v) { await send("Emulation.setDeviceMetricsOverride", { width: v.w, height: v.h, deviceScaleFactor: v.dpr || 1, mobile: !!v.mobile }); await send("Emulation.setTouchEmulationEnabled", { enabled: !!v.mobile }); },
    async theme(t) { await send("Emulation.setEmulatedMedia", { features: t ? [{ name: "prefers-color-scheme", value: t }] : [] }); },
    async shot(full = false) { return Buffer.from((await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: full })).data, "base64"); },
    async key(key, code = key, keyCode = 0) {
      for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode });
    },
    async cookies(url) { return (await send("Network.getCookies", { urls: [url] })).cookies; },
  };
  await send("Runtime.enable"); await send("Page.enable"); await send("Network.enable");
  await send("Page.setBypassCSP", { enabled: true });
  return page;
}
