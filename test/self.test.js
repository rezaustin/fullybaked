// The toolkit's own test: boot the fixture app (test/fixture/server.js, defects planted on purpose) the way any
// target is booted, run every offline layer, and check each planted defect is caught — and the clean page stays clean.

import { test, expect, beforeAll, afterAll } from "bun:test";
import { mkdtempSync, mkdirSync, rmSync, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { loadConfig, fill } from "../src/config.js";
import { audit, identicalScreens, changedScreens } from "../src/audit.js";
import { startTarget } from "../src/target.js";
import { Check, finish, diff } from "../src/findings.js";
import { freePort } from "../src/target.js";
import { hoistShared } from "../src/noise.js";
import { probeFindings } from "../src/probe-map.js";
import { flowFindings } from "../src/flows.js";
import { findChrome } from "../src/chrome.js";

const out = mkdtempSync(join(tmpdir(), "fullybaked-test-"));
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
  // Visual craft: a faint dot, a colour-only "late" row, a cut-off heading, and pinch-zoom blocked only on iPhone.
  for (const rule of ["shape-contrast-1.4.11", "colour-only-status-1.4.1", "cut-off-text"]) expect([rule, has("craft", rule, "home")]).toEqual([rule, true]);
  expect(byCheck.craft.some(f => f.sev !== "info" && (f.screens || []).includes("good"))).toBe(false);
  const zoom = byCheck.craft.find(f => f.rule === "zoom-blocked-1.4.4");
  expect(zoom.sev).toBe("fail"); expect(zoom.text).toMatch(/iPhone/); expect(zoom.text).not.toMatch(/desktop,|Android/);
  // Source patterns: the confirm() and the role=button span, each one finding with file:line.
  expect(byCheck.source.find(f => f.rule === "native-dialog").evidence).toMatch(/server\.js:\d+/);
  expect(byCheck.source.some(f => f.rule === "fake-button")).toBe(true);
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

test("flows: the working one passes with fast feedback; the planted dead button breaks with no feedback", () => {
  const f = byCheck.flows;
  expect(f.find(x => x.rule === "flow-summary" && /^Continue: done in 1 tap/.test(x.text))).toBeTruthy();
  expect(f.find(x => x.rule === "flow-broken" && /Save the dashboard: step 2: "Saved" never appeared/.test(x.text))?.sev).toBe("fail");
  expect(f.find(x => x.rule === "flow-no-feedback" && /Save the dashboard/.test(x.text))?.sev).toBe("warn");
  expect(f.some(x => /^Continue/.test(x.text) && x.sev !== "info")).toBe(false);
  expect(existsSync(join(r.OUT, "flows.json"))).toBe(true);
});

// Units.
test("shared chrome is reported once; repeated info leads collapse; units are kept", () => {
  const c = new Check("probes", "P");
  const screens = ["a", "b", "c", "d", "e"];
  for (const s of screens) for (const ex of ['"My work"', `"only on ${s}"`]) c.add({ sev: "warn", rule: "small-text", key: `small-text|${s}`, text: `text under 12px (11px): ${ex}`, example: ex, screen: s, viewport: "phone", units: [`u:${s}:${ex}`] });
  for (const s of screens) c.add({ sev: "info", rule: "case-drift", key: `case|${s}`, text: `mixed label case on ${s}`, screen: s, units: [`c:${s}`] });
  hoistShared(c, screens.length);
  finish(c, {});
  const st = c.findings.filter(f => f.rule === "small-text");
  expect(st.length).toBe(6); // one shared + one per screen for its own example
  const shared = st.find(f => /My work/.test(f.text));
  expect(shared.text).toMatch(/on 5 screens/);
  expect(shared.where).toMatch(/all screens/);
  expect(st.filter(f => /My work/.test(f.text)).length).toBe(1);
  expect(c.findings.filter(f => f.rule === "case-drift").length).toBe(1);
  const units = c.findings.flatMap(f => f.units || []);
  expect(units.length).toBe(15);
});

test("probe noise: '0 messages' is a lead, a collapsed box isn't 'clipped', clipped text still warns", () => {
  const ctx = { viewport: "phone", theme: "light", mobile: true };
  const pl = probeFindings("ltr", { pluralCandidates: [{ rendered: "0 messages", issue: "zero rendered as a count", suggested: "No messages yet" }, { rendered: "1 items", issue: "singular count with a plural noun" }] }, ctx);
  expect(pl.map(f => f.sev)).toEqual(["info", "warn"]);
  const hr = probeFindings("ltr", { expansionHeadroom: { tightControls: [{ text: "Hours a week", fill: "17600%", boxWidth: 1, contentWidth: 176, alreadyClipped: true }, { text: "Edit", fill: "119%", boxWidth: 40, contentWidth: 48, alreadyClipped: true }] } }, ctx);
  expect(hr.map(f => f.sev)).toEqual(["info", "warn"]);
  expect(hr[0].text).toMatch(/1px box/);
});

test("flow findings: budget, covered tap, small target, slow first response", () => {
  const r = { name: "Job", ok: true, taps: 3, fields: 0, ms: 2000, steps: [
    { i: 1, kind: "tap", label: "Open", w: 30, h: 30, feedbackMs: 20, ms: 300, reach: "easy" },
    { i: 2, kind: "tap", label: "Next", w: 100, h: 48, feedbackMs: 900, ms: 900, reach: "easy" },
    { i: 3, kind: "tap", label: "Done", w: 100, h: 48, feedbackMs: 10, ms: 200, covered: "Cookie banner", reach: "regrip" },
  ] };
  const rules = flowFindings(r, { maxTaps: 2 }).map(f => `${f.sev}:${f.rule}`);
  for (const x of ["info:flow-summary", "warn:flow-too-many-taps", "warn:flow-small-target", "warn:flow-slow-feedback", "fail:flow-covered", "info:flow-reach"]) expect(rules).toContain(x);
});

test("house style: an ignore with a reason says why", () => {
  const c = new Check("impeccable", "I"); c.add({ sev: "warn", rule: "overused-font", text: "primary font montserrat" });
  finish(c, { ignore: [{ check: "impeccable", rule: "overused-font", why: "brand font" }] });
  expect(c.findings[0]).toMatchObject({ sev: "info", ignored: true });
  expect(c.findings[0].text).toMatch(/house style: brand font/);
});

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

test("an error page served with 200 fails the copy check; a labelled field in a closed <details> has a name", () => {
  expect((byCheck.copy || []).some(f => f.rule === "server-error-text" && f.sev === "fail" && (f.screens || []).includes("home"))).toBe(true);
  expect((byCheck.probes || []).some(f => f.rule === "name-4.1.2" && f.sev !== "info" && (f.screens || []).includes("good"))).toBe(false);
});

test("two addresses showing one screen warn as a silent fallback", () => {
  const c = new Check("copy", "Copy"); identicalScreens(new Map([["calendar", "Dec 7 Service"], ["event_42", "Dec 7 Service"], ["tasks", "Tasks"]]), c);
  expect(finish(c, {}).findings[0].text).toMatch(/event_42 shows exactly what calendar shows.*falls back/);
});

test("zoomBlocked reads maximum-scale and user-scalable", async () => {
  const { zoomBlocked } = await import("../src/craft.js");
  expect(zoomBlocked("width=device-width,initial-scale=1")).toBe("");
  expect(zoomBlocked("width=device-width, maximum-scale=1")).toBe("maximum-scale=1");
  expect(zoomBlocked("width=device-width, user-scalable=no")).toBe("user-scalable=no");
  expect(zoomBlocked("width=device-width, maximum-scale=5")).toBe("");
});

test("the source scan counts a habit once, with places", async () => {
  const { scanSource } = await import("../src/source-scan.js");
  const d = mkdtempSync(join(tmpdir(), "fullybaked-src-"));
  mkdirSync(join(d, "public")); mkdirSync(join(d, "public/vendor"));
  writeFileSync(join(d, "public/app.js"), 'if (confirm("Sure?")) x();\n// confirm("in a comment")\nel.innerHTML = `<span title="Late">!</span><div onclick="go()">Go</div>`;\nalert("hi");\n');
  writeFileSync(join(d, "public/vendor/lib.js"), 'confirm("vendored")');
  const f = Object.fromEntries(scanSource(d, ["public"]).map(x => [x.rule, x]));
  expect(f["native-dialog"].count).toBe(2);
  expect(f["native-dialog"].evidence).toBe("public/app.js:1, public/app.js:4");
  expect(f["hover-tooltip"].count).toBe(1);
  expect(f["click-on-div"].count).toBe(1);
});

test("screens that all show the same words warn (a redirect, sign-in wall or error page)", () => {
  const c = new Check("copy", "Copy"); identicalScreens(new Map([["a", "Sign in"], ["b", "Sign in"], ["c", "Sign in"]]), c);
  expect(finish(c, {}).findings[0]).toMatchObject({ sev: "warn", rule: "identical-screens" });
  const d = new Check("copy", "Copy"); identicalScreens(new Map([["a", "Home"], ["b", "Tasks"], ["c", "Tasks-2"]]), d);
  expect(finish(d, {}).findings.length).toBe(0);
});

test("--changed picks the screens a change names; shared files mean every screen", () => {
  const repo = mkdtempSync(join(tmpdir(), "fullybaked-git-"));
  const git = (...a) => Bun.spawnSync(["git", "-C", repo, ...a], { env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" } });
  git("init", "-q"); Bun.write(join(repo, "tasks.js"), "a"); Bun.spawnSync(["sleep", "0.1"]);
  writeFileSync(join(repo, "tasks.js"), "a"); writeFileSync(join(repo, "app.css"), "a"); git("add", "-A"); git("commit", "-qm", "x");
  const commit = new TextDecoder().decode(git("rev-parse", "--short", "HEAD").stdout).trim();
  const log = () => {}, screens = ["/", "/tasks", "/settings"];
  expect(changedScreens(screens, { repo, prev: { commit }, cfg: {}, log })).toEqual([]);
  writeFileSync(join(repo, "tasks.js"), "b");
  expect(changedScreens(screens, { repo, prev: { commit }, cfg: {}, log })).toEqual(["/tasks"]);
  writeFileSync(join(repo, "app.css"), "b");
  expect(changedScreens(screens, { repo, prev: { commit }, cfg: {}, log })).toEqual(screens);
  rmSync(repo, { recursive: true, force: true });
});

test("a partial run doesn't call the other screens' findings fixed", () => {
  const mk = list => { const c = new Check("x", "X"); for (const [t, s] of list) c.add({ sev: "fail", rule: t, text: t, screen: s, viewport: "phone" }); return finish(c, {}); };
  const prev = { stamp: "then", checks: [mk([["a", "home"], ["b", "tasks"]])] };
  expect(diff([mk([["a", "home"]])], prev, new Set(["home"])).fixed.length).toBe(0);
  expect(diff([mk([["a", "home"]])], prev).fixed.map(f => f.rule)).toEqual(["b"]);
});

test("a failing seed says its exit code and output", async () => {
  const e = await startTarget({ boot: { seed: [["sh", "-c", "echo seeding; echo 'PHP Fatal error: boom' >&2; exit 3"]], cmd: ["true"] }, avoidPorts: [] }, { repo: tmpdir(), log: () => {} }).then(() => null, e => e);
  expect(e.message).toMatch(/exit 3/); expect(e.message).toMatch(/stdout\nseeding/); expect(e.message).toMatch(/stderr\nPHP Fatal error: boom/);
});

test("freePort avoids listed ports", async () => {
  const p = await freePort();
  expect(await freePort([p])).not.toBe(p);
});
