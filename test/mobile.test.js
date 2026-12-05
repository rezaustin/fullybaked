// mobile.test.js — the native-app checks on planted defects, without a device: a uiautomator dump, an idb tree and a
// synthetic screenshot.
import { test, expect } from "bun:test";
import { deflateSync } from "node:zlib";
import { normalizeAndroid } from "../src/mobile/android.js";
import { normalizeIos } from "../src/mobile/ios.js";
import { screenFindings } from "../src/mobile/checks.js";
import { decodePng, boxContrast } from "../src/mobile/png.js";

const node = (a, kids = "") => `<node ${Object.entries({ text: "", "resource-id": "", class: "android.view.View", package: "com.example", "content-desc": "", clickable: "false", enabled: "true", scrollable: "false", ...a }).map(([k, v]) => `${k}="${v}"`).join(" ")}${kids ? `>${kids}</node>` : " />"}`;
const XML = (extra = "") => `<?xml version='1.0' ?><hierarchy rotation="0">${node({ class: "android.widget.FrameLayout", bounds: "[0,0][1080,2400]" }, [
  node({ class: "android.widget.ImageButton", clickable: "true", bounds: "[0,0][84,84]", "resource-id": "com.example:id/menu" }),                // 32dp, no name
  node({ class: "android.widget.Button", clickable: "true", text: "OK", bounds: "[100,100][152,152]" }),                                        // 20dp
  node({ class: "android.widget.EditText", clickable: "true", hint: "Email", bounds: "[0,200][1080,340]" }),                                    // hint only
  node({ class: "android.widget.ImageButton", clickable: "true", "content-desc": "ic_back_arrow", bounds: "[0,400][147,547]" }),               // asset name
  node({ class: "android.widget.TextView", text: "Hello undefined", bounds: "[0,600][800,660]" }),                                              // leaked value
  node({ class: "android.widget.LinearLayout", clickable: "true", bounds: "[0,700][1080,860]" }, node({ class: "android.widget.TextView", text: "Wi-Fi", bounds: "[40,720][400,780]" }) + node({ class: "android.widget.ImageView", bounds: "[900,720][1000,820]" })),
  extra,
].join(""))}</hierarchy>`;
const state = (tree, over = {}) => ({ screen: "home", appearance: "light", size: "default", platform: "android", unit: "dp", minTarget: 48, tree, ...over });

test("Android: uiautomator dump → nodes in dp, with TalkBack's merged row labels", () => {
  const t = normalizeAndroid(XML(), 2.625, "com.example");
  const row = t.nodes.find(n => n.role === "LinearLayout");
  expect(row.label).toBe("Wi-Fi");
  expect(row.labelFromChildren).toBe(true);
  expect(Math.round(t.nodes.find(n => n.role === "Button").frame.w)).toBe(20);
  expect(t.nodes.find(n => n.role === "ImageView").inControl).toBe(true);
});

test("Android: planted defects are found, and the icon inside a labelled row is not", () => {
  const t = normalizeAndroid(XML(), 2.625, "com.example"); t.screen = { w: 1080 / 2.625, h: 2400 / 2.625 };
  const f = screenFindings(state(t));
  const rules = f.map(x => x.rule);
  expect(rules).toContain("no-name-4.1.2");          // the menu button
  expect(rules).toContain("target-size-2.5.8");      // OK at 20dp
  expect(rules).toContain("target-size-platform");   // menu at 32dp
  expect(rules).toContain("field-hint-only");
  expect(rules).toContain("asset-name-label");
  expect(rules).toContain("leaked-value");
  expect(rules).not.toContain("image-unnamed");
});

test("Android: at the largest text size, text pushed off the screen is a fail", () => {
  const big = normalizeAndroid(XML(node({ class: "android.widget.TextView", text: "A very long title", bounds: "[0,900][1300,1000]" })), 2.625, "com.example");
  big.screen = { w: 1080 / 2.625, h: 2400 / 2.625 };
  const base = normalizeAndroid(XML(), 2.625, "com.example"); base.screen = big.screen;
  const f = screenFindings(state(big, { size: "largest" }), state(base));
  expect(f.find(x => x.rule === "off-screen-large-text")?.sev).toBe("fail");
  expect(f.some(x => x.rule.startsWith("target-size"))).toBe(false);   // sizes are judged at the default text size
});

const ios = (children) => [{ type: "Application", AXLabel: "Example", frame: { x: 0, y: 0, width: 402, height: 874 }, traits: ["None"], children }];
const el = (type, label, [x, y, width, height], traits = []) => ({ type, AXLabel: label, frame: { x, y, width, height }, traits, enabled: true, children: [] });

test("iOS: idb tree → nodes; an unnamed button, a 17pt button and a heading-less screen are found", () => {
  const t = normalizeIos(ios([el("Button", null, [10, 60, 44, 44], ["Button"]), el("Button", "Dictate", [340, 811, 17, 22], ["Button"]), el("Button", "Save", [100, 200, 200, 50], ["Button"]),
    el("StaticText", "Title", [10, 120, 200, 22]), el("StaticText", "Body", [10, 150, 200, 22]), el("StaticText", "More", [10, 180, 200, 22]), el("StaticText", "Even more", [10, 400, 200, 22])]));
  expect(t.screen).toEqual({ w: 402, h: 874 });
  const f = screenFindings(state(t, { platform: "ios", unit: "pt", minTarget: 44 }));
  expect(f.find(x => x.rule === "no-name-4.1.2")).toBeTruthy();
  expect(f.find(x => x.rule === "target-size-2.5.8")?.text).toContain("17×22pt");
  expect(f.find(x => x.rule === "no-headings")).toBeTruthy();
});

test("iOS: status bar elements are not the app's", () => {
  const t = normalizeIos(ios([el("StaticText", "7:42", [55, 22, 38, 22], ["StaticText", "StatusBarElement"]), el("Button", "Go", [0, 100, 100, 50], ["Button"])]));
  expect(t.nodes.map(n => n.label)).toEqual(["Go"]);
});

// A tiny PNG encoder for the test: grey text-like bars on white.
function png(w, h, paint) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const c = paint(x, y), o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2]; } }
  const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, "latin1"); data.copy(b, 8); b.writeUInt32BE(0, 8 + data.length); return b; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

test("contrast is measured from the screenshot: light grey text fails, dark text passes", () => {
  const strokes = (x, y) => (x % 6 < 2 && y > 4 && y < 16);
  const img = decodePng(png(120, 60, (x, y) => (y < 20 ? (strokes(x, y) ? [170, 170, 170] : [255, 255, 255]) : y > 30 && y < 50 && strokes(x, y - 30) ? [40, 40, 40] : [255, 255, 255])));
  const grey = boxContrast(img, { x: 0, y: 0, w: 120, h: 20 }), dark = boxContrast(img, { x: 0, y: 30, w: 120, h: 20 });
  expect(grey.ratio).toBeLessThan(3);
  expect(dark.ratio).toBeGreaterThan(10);
  const t = { nodes: [{ role: "StaticText", label: "Faint", text: true, frame: { x: 0, y: 0, w: 120, h: 20 } }], screen: { w: 120, h: 60 } };
  const f = screenFindings({ ...state(t), img, px: 1 });
  expect(f.find(x => x.rule === "contrast-1.4.3")?.sev).toBe("fail");
});

test("iOS web views: the area hit-testing reaches counts as the target; text under a fixed bar isn't measured; a row past the edge is a scroller", () => {
  const link = { ...el("Link", "Print my week", [300, 380, 28, 15], ["Link"]), hitFrame: { x: 288, y: 344, width: 52, height: 51 } };
  const t = normalizeIos(ios([link, el("Heading", "Calendar", [20, 100, 200, 40], ["Header"])]));
  expect(screenFindings(state(t, { platform: "ios", unit: "pt", minTarget: 44 })).some(x => x.rule.startsWith("target-size"))).toBe(false);
  const strokes = (x, y) => x % 6 < 2 && y > 4 && y < 16;
  const img = decodePng(png(120, 60, (x, y) => (y < 20 && strokes(x, y) ? [170, 170, 170] : [255, 255, 255])));
  const under = { nodes: [{ role: "StaticText", label: "Faint", text: true, frame: { x: 0, y: 0, w: 120, h: 20 } }, { role: "Button", label: "Tab", interactive: true, enabled: true, frame: { x: 0, y: 10, w: 60, h: 40 } }], screen: { w: 120, h: 60 } };
  expect(screenFindings({ ...state(under), img, px: 1 }).some(x => x.rule === "contrast-1.4.3")).toBe(false);
  const day = (x, l) => ({ role: "Button", label: l, interactive: true, enabled: true, frame: { x, y: 500, w: 70, h: 110 } });
  const big = { nodes: [day(20, "Sat 5"), day(100, "Sun 6"), day(180, "Mon 7"), day(260, "Tue 8"), day(340, "Wed 9")], screen: { w: 402, h: 874 } };
  const f = screenFindings(state(big, { platform: "ios", unit: "pt", size: "largest" }), state({ nodes: [], screen: big.screen }));
  expect(f.find(x => x.rule === "row-past-edge")?.sev).toBe("info");
  expect(f.some(x => x.rule === "off-screen-large-text")).toBe(false);
});
