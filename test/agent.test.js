// The agent review's token diet: shot choice, fingerprints, the incremental cache, the budget, the bare claude call.
// No Claude tokens spent: claude itself is never run here.

import { test, expect } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { selectShots, parseShot, splitCopy, hamming, changedScreens, findingsDigest, renderReview, fitBudget, imageTokens, pngSize, shrinkShots, estimateTokenCount, pickViewports, buildMessage, streamResult } from "../src/agent-prep.js";
import { claudeArgs, AGENT_DEFAULTS } from "../src/agent.js";
import { findChrome, launch } from "../src/chrome.js";

const files = ["home-phone-light.png", "home-phone-dark.png", "home-desktop-light.png", "home-desktop-dark.png",
  "rota-phone-light.png", "rota-phone-dark.png", "reports-phone-2x.png", "reports-phone-light.png", "notes.txt"];
const vp = ["phone", "desktop"], themes = ["light", "dark"];

test("first theme only, plus themes a finding names and text-scale shots", () => {
  const findings = [{ where: "contrast · rota · phone · dark", screens: ["rota"] }, { where: "home · phone · light+dark", screens: ["home"] }];
  const got = selectShots(files, { viewports: vp, themes, findings }).map(s => s.file).sort();
  expect(got).toEqual(["home-desktop-light.png", "home-phone-light.png", "reports-phone-2x.png", "reports-phone-light.png", "rota-phone-dark.png", "rota-phone-light.png"]);
  expect(selectShots(files, { viewports: vp, themes, all: true })).toHaveLength(8);
  expect(parseShot("my-screen-phone-light.png", vp)).toEqual({ file: "my-screen-phone-light.png", screen: "my-screen", viewport: "phone", variant: "light" });
});

test("mobile shots: screen-appearance-size, the first appearance at every text size", () => {
  const m = ["home-light-default.png", "home-dark-default.png", "home-light-largest-standard.png", "my-screen-dark-largest.png", "my-screen-light-largest.png"];
  expect(parseShot("home-light-largest-standard.png", ["default", "largest", "largest-standard"], themes)).toEqual({ file: "home-light-largest-standard.png", screen: "home", viewport: "largest-standard", variant: "light" });
  const got = selectShots(m, { viewports: ["default", "largest", "largest-standard"], themes, mobile: true, findings: [{ where: "my-screen · largest text · dark", screens: ["my-screen"] }] }).map(s => s.file).sort();
  expect(got).toEqual(["home-light-default.png", "home-light-largest-standard.png", "my-screen-dark-largest.png", "my-screen-light-largest.png"]);
  expect(splitCopy("=== home ===\nHi\n")).toEqual({ home: "Hi\n" });
});

test("copy splits per screen", () => {
  expect(splitCopy("=== home\nHi\nThere\n=== rota\nX\n")).toEqual({ home: "Hi\nThere\n", rota: "X\n" });
});

test("only changed screens are reviewed; noise under the tolerance isn't a change", () => {
  const a = "f".repeat(64), b = "e" + "f".repeat(63), c = "0".repeat(64);
  expect(hamming(a, b)).toBe(1);
  const now = { home: { img: { "home-phone-light.jpg": b }, copy: "1" }, rota: { img: { "rota-phone-light.jpg": c }, copy: "2" }, team: { img: { "t.jpg": a }, copy: "3" }, news: { img: { "n.jpg": a }, copy: "9" } };
  const cache = { key: "k", screens: { home: { img: { "home-phone-light.jpg": a }, copy: "1" }, rota: { img: { "rota-phone-light.jpg": a }, copy: "2" }, team: { img: { "t.jpg": a }, copy: "OLD" } } };
  expect(changedScreens(now, cache, "k").sort()).toEqual(["news", "rota", "team"]);
  expect(changedScreens(now, cache, "other")).toHaveLength(4);
  expect(changedScreens(now, null, "k")).toHaveLength(4);
});

test("the findings digest keeps the screens under review and the app-wide ones", () => {
  const report = { checks: [{ id: "probes", findings: [
    { sev: "fail", rule: "tap", where: "rota · phone", text: "20px", screens: ["rota"] },
    { sev: "warn", where: "home · phone", text: "x", screens: ["home"] },
    { sev: "info", where: "rota", text: "context", screens: ["rota"] }] },
    { id: "headers", findings: [{ sev: "fail", rule: "csp", where: "https://x/", text: "no CSP" }] },
    { id: "agent-review", findings: [{ sev: "warn", text: "old agent finding", screens: ["rota"] }] }] };
  const d = findingsDigest(report, ["rota"]);
  expect(d).toContain("probes/tap");
  expect(d).toContain("no CSP");
  expect(d).not.toContain("home · phone");
  expect(d).not.toContain("context");
  expect(d).not.toContain("old agent finding");
});

test("review.md is rendered from the JSON, carried findings marked", () => {
  const md = renderReview({ summary: "Fine.", findings: [{ sev: "warn", kind: "ux", screen: "home", rule: "two-primaries", text: "Two primary buttons; demote one.", evidence: "home-phone-light.jpg" },
    { sev: "warn", kind: "copy", screen: "rota", rule: "zero-count", text: "\"0 messages\"; hide at zero.", evidence: "0 messages", carried: "2026-12-01T00-00-00" }],
    falsePositives: [{ check: "probes", text: "tap 20px", why: "label is the target" }], works: [{ screen: "home", text: "clear next step" }] }, { line: "1 screen" });
  expect(md).toContain("## Problems");
  expect(md).toContain("## Reading pass");
  expect(md).toContain("carried from 2026-12-01");
  expect(md).toContain("## False positives");
});

test("the budget drops other themes, then desktop, then the rest", () => {
  const s = (screen, viewport, variant, w, h) => ({ screen, viewport, variant, w, h });
  const shots = [s("a", "phone", "light", 393, 852), s("a", "desktop", "light", 1000, 703), s("a", "phone", "dark", 393, 852), s("b", "phone", "light", 393, 852)];
  expect(imageTokens(1280, 900)).toBe(1536);
  expect(imageTokens(1000, 703)).toBe(938);
  const all = fitBudget(shots, 1000, 1e6, "light");
  expect(all.dropped).toHaveLength(0);
  const tight = fitBudget(shots, 1000, 7000 + 1000 + 2 * 447 + 938, "light");
  expect(tight.dropped.map(x => x.variant)).toEqual(["dark"]);
  const tighter = fitBudget(shots, 1000, 7000 + 1000 + 2 * 447, "light");
  expect(tighter.keep.every(x => x.viewport === "phone" && x.variant === "light")).toBe(true);
});

test("tokenx is vendored and estimates", () => {
  const n = estimateTokenCount("The quick brown fox jumps over the lazy dog. ".repeat(100));
  expect(n).toBeGreaterThan(700);
  expect(n).toBeLessThan(1400);
});

test("claude runs bare, tool-less, structured, on the configured model, with the message on stdin", () => {
  const args = claudeArgs("claude", { ...AGENT_DEFAULTS, fallbackModel: "haiku" });
  const at = f => args[args.indexOf(f) + 1];
  expect(args[1]).toBe("-p");
  expect(args[2]).toBe("--input-format");   // no prompt argument: it comes on stdin
  expect(at("--input-format")).toBe("stream-json");
  expect(at("--output-format")).toBe("stream-json");
  expect(args).toContain("--verbose");      // stream-json output needs it
  expect(at("--model")).toBe("sonnet");
  expect(at("--effort")).toBe("medium");
  expect(at("--fallback-model")).toBe("haiku");
  expect(at("--tools")).toBe("");           // no tools: no Read round trips
  expect(args).not.toContain("--add-dir");
  expect(JSON.parse(at("--json-schema")).required).toContain("findings");
  expect(at("--json-schema")).not.toContain("maxItems");   // a schema miss costs a second call: caps are applied after
  expect(at("--mcp-config")).toBe('{"mcpServers":{}}');
  for (const f of ["--strict-mcp-config", "--disable-slash-commands", "--exclude-dynamic-system-prompt-sections", "--max-budget-usd"]) expect(args).toContain(f);
  expect(args).not.toContain("--bare");   // --bare needs an API key; the review runs on the user's Claude Code sign-in
});

test("the scorecard keeps a taste score, required when the owner's taste is configured", () => {
  const req = a => JSON.parse(claudeArgs("claude", a).at(claudeArgs("claude", a).indexOf("--json-schema") + 1)).properties.scores.items.required;
  expect(req(AGENT_DEFAULTS)).not.toContain("taste");
  expect(req({ ...AGENT_DEFAULTS, taste: ["calm"] })).toContain("taste");
  expect(req(AGENT_DEFAULTS)).not.toContain("taste");   // the shared schema isn't changed
});

test("one message: the text, then every shot as a JPEG block after its file name", () => {
  const shots = [{ out: "home-phone-light.jpg" }, { out: "home-desktop-light.jpg" }];
  const m = buildMessage("review this", shots, s => Buffer.from(s.out));
  expect(m.type).toBe("user");
  const c = m.message.content;
  expect(c).toHaveLength(5);
  expect(c[0]).toEqual({ type: "text", text: "review this" });
  expect(c[1].text).toBe("shot: home-phone-light.jpg");
  expect(c[2]).toEqual({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: Buffer.from("home-phone-light.jpg").toString("base64") } });
  expect(c[4].source.data).toBe(Buffer.from("home-desktop-light.jpg").toString("base64"));
});

test("the stream-json result line is found among the others", () => {
  const out = ['{"type":"system","subtype":"init"}', '{"type":"assistant","message":{}}', "not json",
    '{"type":"result","num_turns":1,"structured_output":{"summary":"ok"}}', ""].join("\n");
  expect(streamResult(out)).toMatchObject({ num_turns: 1, structured_output: { summary: "ok" } });
  expect(streamResult("garbage")).toBeNull();
});

test("desktop only where it adds something: a desktop-only fail, a changed or new desktop shot, or when due", () => {
  const h = c => c.repeat(64);
  const s = (screen, viewport, hash) => ({ screen, viewport, variant: "light", out: `${screen}-${viewport}-light.jpg`, hash });
  const shots = [s("home", "phone", h("a")), s("home", "desktop", h("a")), s("rota", "phone", h("a")), s("rota", "desktop", h("a")),
    s("team", "desktop", h("0")), s("news", "desktop", h("a")), { screen: "reports", viewport: "phone", variant: "2x", out: "reports-phone-2x.jpg", hash: h("a") }];
  const sent = { "home-desktop-light.jpg": h("a"), "rota-desktop-light.jpg": h("a"), "team-desktop-light.jpg": h("a") };
  const findings = [{ sev: "fail", where: "rota · desktop · light", screens: ["rota"] }, { sev: "fail", where: "home · phone · desktop", screens: ["home"] },
    { sev: "warn", where: "home · desktop", screens: ["home"] }, { sev: "fail", where: "4 screens · desktop", screens: ["home", "a", "b", "c"] }];
  const got = pickViewports(shots, { viewports: ["phone", "desktop"], findings, sent }).map(x => x.out);
  // home's desktop: unchanged, and its findings name the phone too, only warn, or span 4 screens; rota's: a fail named alone; team's: changed; news: never sent
  expect(got).toEqual(["home-phone-light.jpg", "rota-phone-light.jpg", "rota-desktop-light.jpg", "team-desktop-light.jpg", "news-desktop-light.jpg", "reports-phone-2x.jpg"]);
  expect(pickViewports(shots, { viewports: ["phone", "desktop"], findings, sent, due: true })).toHaveLength(shots.length);
  expect(pickViewports(shots, { viewports: ["phone", "desktop"], findings, sent: null })).toHaveLength(shots.length);
});

test("shots shrink to JPEG under the long-edge cap, with stable fingerprints", async () => {
  if (!findChrome()) return;
  const dir = mkdtempSync(join(tmpdir(), "fb-agent-")), to = mkdtempSync(join(tmpdir(), "fb-agent-out-"));
  const page = await launch({ profile: mkdtempSync(join(tmpdir(), "fb-agent-p-")) });
  try {
    await page.viewport({ w: 1280, h: 900 });
    await page.goto("data:text/html,<body style='margin:0;font:40px sans-serif'><h1>Hello</h1><button>Save</button>", 300);
    await Bun.write(join(dir, "home-desktop-light.png"), await page.shot());
    await Bun.write(join(dir, "copy-desktop-light.png"), await page.shot());
  } finally { page.close(); }
  expect(pngSize(readFileSync(join(dir, "home-desktop-light.png")))).toEqual({ w: 1280, h: 900 });
  const out = await shrinkShots([parseShot("home-desktop-light.png", vp), parseShot("copy-desktop-light.png", vp)], { from: dir, to, maxEdge: 1000 });
  expect(out[0]).toMatchObject({ out: "home-desktop-light.jpg", w: 1000, h: 703 });
  expect(out[0].hash).toHaveLength(64);
  expect(hamming(out[0].hash, out[1].hash)).toBe(0);
  expect(readdirSync(to).sort()).toEqual(["copy-desktop-light.jpg", "home-desktop-light.jpg"]);
}, 30000);

test("docRules pulls the rule lines out of the app's docs, deduped", async () => {
  const { docRules } = await import("../src/agent.js");
  const md = "# Design\nWe like calm screens.\n- **Never** use view tabs inside a panel.\n- One primary button per screen; everything else is quiet.\n| table | never |\n- never use view tabs inside a panel\n1. Don't use `confirm()`: offer Undo instead.\nNever ok.\n";
  expect(docRules([md])).toEqual(["Never use view tabs inside a panel.", "One primary button per screen; everything else is quiet.", "Don't use confirm(): offer Undo instead."]);
  expect(docRules([md], 1).length).toBe(1);
});

test("--thorough lifts the review to full-critique depth", async () => {
  const { THOROUGH, AGENT_DEFAULTS } = await import("../src/agent.js");
  expect(AGENT_DEFAULTS.maxFindings).toBeGreaterThanOrEqual(40);
  expect(THOROUGH).toMatchObject({ model: "opus", guides: "full", incremental: false });
  expect(THOROUGH.maxFindings).toBeGreaterThan(AGENT_DEFAULTS.maxFindings);
});
