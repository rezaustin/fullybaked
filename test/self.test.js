// The toolkit's own test: boot the fixture app (test/fixture/server.js, defects planted on purpose) the way any
// target is booted, run every offline layer, and check each planted defect is caught — and the clean page stays clean.

import { test, expect, beforeAll, afterAll } from "bun:test";
import { mkdtempSync, rmSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { loadConfig, fill } from "../src/config.js";
import { audit } from "../src/audit.js";
import { Check, finish, diff } from "../src/findings.js";
import { freePort } from "../src/target.js";
import { findChrome } from "../src/chrome.js";

const out = mkdtempSync(join(tmpdir(), "rez-audit-test-"));
let r, byCheck, all;
const has = (check, rule, screen) => (byCheck[check] || []).some(f => (!rule || f.rule === rule) && (!screen || (f.screens || []).includes(screen) || f.where.includes(screen)));

beforeAll(async () => {
  if (!findChrome()) throw new Error("self-test needs Chrome (set CHROME)");
  const cfg = await loadConfig(join(import.meta.dir, "fixture/fixture.audit.js"));
  r = await audit(cfg, { out, log: () => {}, skip: ["lighthouse", "impeccable", "tests", "secrets"] });
  byCheck = Object.fromEntries(r.checks.map(c => [c.id, c.findings]));
  all = r.checks.flatMap(c => c.findings.map(f => ({ ...f, check: c.id })));
}, 180000);
afterAll(() => rmSync(out, { recursive: true, force: true }));

test("writes report.md, report.json, screenshots and copy.txt", () => {
  for (const f of ["report.md", "report.json", "copy.txt"]) expect(existsSync(join(r.OUT, f))).toBe(true);
  expect(readdirSync(join(r.OUT, "shots")).length).toBeGreaterThanOrEqual(8); // 2 screens × 2 viewports × 2 themes
  const j = JSON.parse(readFileSync(join(r.OUT, "report.json"), "utf8"));
  expect(j.summary.fail).toBe(r.fails);
  expect(r.fails).toBeGreaterThan(0);
});

test("layout: sideways scroll, past-right-edge and the console error", () => {
  expect(has("layout", "sideways-scroll", "home")).toBe(true);
  expect(has("layout", "past-right-edge", "home")).toBe(true);
  expect(has("layout", "console-error")).toBe(true);
  expect(has("layout", "sideways-scroll", "good")).toBe(false);
});

test("axe: contrast, button name, image alt, target size", () => {
  for (const rule of ["color-contrast", "button-name", "image-alt", "target-size"]) expect([rule, has("axe", rule, "home")]).toEqual([rule, true]);
  expect(has("axe", null, "good")).toBe(false);
});

test("probes: measured contrast, unnamed controls, placeholder-only label", () => {
  // The probe's contrast measurement agrees with axe on the same element, so it folds into axe's finding.
  const cc = byCheck.axe.find(f => f.rule === "color-contrast");
  expect(cc.evidence).toMatch(/confirmed by ux-ui-audit probe: text contrast 1\.9\d?:1/);
  expect(cc.units.some(u => u.startsWith("core:contrast.failures"))).toBe(true);
  expect(has("probes", "contrast-1.4.3", "home")).toBe(false);
  expect(has("probes", "name-4.1.2", "home")).toBe(true);
  expect(has("probes", "placeholder-as-label", "home")).toBe(true);
});

test("focus: real Tab finds the controls with outline:none, not the clean page", () => {
  expect(has("focus", "focus-visible-2.4.7", "home")).toBe(true);
  expect(byCheck.focus.filter(f => f.sev === "fail" && (f.screens || []).includes("good")).map(f => f.text)).toEqual([]);
});

test("copy: leaked undefined, plural, lorem ipsum, doubled word; '1 items' reported once", () => {
  for (const rule of ["leaked-value", "placeholder-copy", "doubled-word"]) expect(has("copy", rule, "home")).toBe(true);
  expect(byCheck.copy.filter(f => /^plural/.test(f.rule) && /1 items/.test(f.text)).length).toBe(1);
  expect(readFileSync(join(r.OUT, "copy.txt"), "utf8")).toContain("Two items are due today.");
  expect(byCheck.copy.some(f => (f.screens || []).includes("good") && f.sev !== "info")).toBe(false);
});

test("routes: 500 fails, 404 warns, a .pdf served as HTML warns", () => {
  expect(byCheck.routes.find(f => f.where === "/boom").sev).toBe("fail");
  expect(byCheck.routes.find(f => f.where === "/missing").sev).toBe("warn");
  expect(byCheck.routes.find(f => f.where === "/print/report.pdf").text).toMatch(/text\/html/);
});

test("a small checkbox inside a big label isn't a tap-target failure; links in hidden rows aren't checked", () => {
  expect((byCheck.probes || []).some(f => /^target-size/.test(f.rule) && f.sev !== "info" && (f.screens || []).includes("good"))).toBe(false);
  expect((byCheck.routes || []).some(f => (f.where || "").includes("/hidden-404"))).toBe(false);
});

test("headers: missing CSP fails", () => {
  expect(byCheck.headers.some(f => f.rule === "csp" && f.sev === "fail")).toBe(true);
});

test("no two findings in different checks describe the same thing", () => {
  expect(has("probes", "sideways-scroll")).toBe(false);   // folded into layout's
  expect(has("probes", "img-alt-1.1.1")).toBe(false);     // folded into axe's image-alt
  const ptr = byCheck.probes.filter(f => f.rule === "no-pointer-cursor").map(f => f.text);
  expect(new Set(ptr).size).toBe(ptr.length);
});

test("findings are de-duplicated across viewports and themes", () => {
  const keys = all.map(f => f.key);
  expect(new Set(keys).size).toBe(keys.length);
  const img = byCheck.axe.filter(f => f.rule === "image-alt");
  expect(img.length).toBe(2); // one per viewport, both themes merged
  expect(img[0].where).toMatch(/light\+dark/);
});

// Units.
test("fill replaces {vars} deep", () => {
  expect(fill({ a: ["{repo}/x", { b: "{port}" }], c: 3 }, { repo: "/r", port: 9 })).toEqual({ a: ["/r/x", { b: "9" }], c: 3 });
});

test("ignore and severity overrides; diff marks new and fixed", () => {
  const mkc = texts => { const c = new Check("x", "X"); for (const t of texts) c.add({ sev: "fail", rule: t, text: t }); return c; };
  const a = finish(mkc(["one", "two"]), { ignore: [{ check: "x", rule: "^two$" }], severity: { "x:one": "warn" } });
  expect(a.findings.find(f => f.rule === "one").sev).toBe("warn");
  expect(a.findings.find(f => f.rule === "two")).toMatchObject({ sev: "info", ignored: true });
  const prev = { stamp: "then", checks: [finish(mkc(["one", "gone"]), {})] };
  const now = [finish(mkc(["one", "fresh"]), {})];
  const d = diff(now, prev);
  expect(d.added).toBe(1);
  expect(d.fixed.map(f => f.rule)).toEqual(["gone"]);
  expect(now[0].findings.find(f => f.rule === "fresh").new).toBe(true);
});

test("freePort avoids listed ports", async () => {
  const p = await freePort();
  expect(await freePort([p])).not.toBe(p);
});
