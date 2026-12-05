// agent.js — the opt-in agent review (--deep): claude -p looks at the screenshots, reads the findings and every
// screen's words against a short review guide and the app's own docs. Writes review.json and review.md; review.json's
// findings join the report as their own check.
//
// Kept cheap on purpose (measured, see README › Agent review cost):
//   - one message, one turn: every shot as an image block plus the guide, findings and copy as text, sent on stdin
//     (stream-json); no tools, so no file reads and no context re-sent turn after turn
//   - a bare headless run: no MCP servers, skills or user settings (~6k tokens of overhead, not ~53k), Sonnet at
//     medium effort by default, a dollar cap
//   - shrunken JPEG shots of the first theme only (other themes when a finding names them) and the first viewport
//     only (desktop when a finding names it alone, its shot changed, or every few full reviews), fingerprinted, so the
//     next run reviews only screens that changed and carries the rest of the findings forward
//   - only the findings and copy for those screens; a condensed guide instead of ~25k tokens of source guides
//   - structured output: the agent answers once, in JSON; review.md is rendered here

import { existsSync, writeFileSync, readFileSync, copyFileSync, mkdirSync, readdirSync, appendFileSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { homedir } from "node:os";
import { Check, finish } from "./findings.js";
import { ROOT } from "./tools.js";
import { selectShots, pickViewports, buildMessage, streamResult, shrinkShots, splitCopy, hashText, changedScreens, findingsDigest, renderReview, fitBudget, estimateTokenCount, sliceByTokens } from "./agent-prep.js";

const VERCEL = "https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md";
const slug = s => String(s).replace(/[^\w.-]+/g, "_");   // as src/mobile/run.js names shots
const PROMPT_VERSION = 5;   // bump when the prompt or schema changes: invalidates the review cache

export const AGENT_DEFAULTS = {
  model: "sonnet",          // any `claude --model` value; "opus" for the most thorough review
  effort: "medium",         // low | medium | high | xhigh | max
  fallbackModel: null,      // e.g. "haiku": used when the main model is overloaded
  budgetUsd: 3,             // claude --max-budget-usd: the run stops there
  maxInputTokens: 120000,   // estimate before spending; drops shots to fit
  maxEdge: 800,             // shots are shrunk so the long edge is at most this (desktop 1280×900 → 800×563, phone 393×852 → 369×800)
  desktopEvery: 4,          // web: viewports after the first (desktop) in every 4th full review, else only where needed
  themes: "first",          // "first" (other themes only where a finding names them) | "all"
  guides: "digest",         // "digest" (vendor/agent-guide.md) | "full" (impeccable + Vercel + reading pass)
  incremental: true,        // review only screens that changed since the cached review; FULLYBAKED_AGENT_FULL=1 forces all
  maxAgeDays: 30,           // and a full review at least this often
  docMaxTokens: 6000,       // each of the app's docs is cut to this (its rules checklist is always whole)
  maxFindings: 40,          // findings per review; a full critique of a real app finds 50–80, so 12 hid most of them
  maxRules: 80,             // lines of the app's docs that state a rule, checked one by one against every screen
};

// --thorough: a periodic deep pass at full-critique depth (Opus, full guides, whole docs, every screen, no small cap).
// Its own cache, so the cheap weekly review keeps its incremental state.
export const THOROUGH = {
  model: "opus", effort: "high", guides: "full", incremental: false, maxFindings: 100, budgetUsd: 15,
  docMaxTokens: 40000, maxInputTokens: 250000, maxEdge: 1000, desktopEvery: 1,
};

const SCHEMA = {
  type: "object", additionalProperties: false, required: ["summary", "findings", "falsePositives", "works"],
  properties: {
    summary: { type: "string", description: "three sentences" },
    findings: { type: "array", items: { type: "object", additionalProperties: false, required: ["sev", "kind", "screen", "rule", "text", "evidence"], properties: {
      sev: { enum: ["fail", "warn", "info"] }, kind: { enum: ["ux", "copy", "rule"] },
      screen: { type: "string", description: "screen name, or \"app\" for app-wide" },
      rule: { type: "string", description: "short-kebab-id" }, text: { type: "string", description: "claim, then fix; ≤ 35 words" },
      evidence: { type: "string", description: "a shot file name or a verbatim quote" } } } },
    falsePositives: { type: "array", items: { type: "object", additionalProperties: false, required: ["check", "text", "why"], properties: { check: { type: "string" }, text: { type: "string" }, why: { type: "string" } } } },
    scores: { type: "array", description: "one per reviewed screen, 1-5 each, judged from the shot", items: { type: "object", additionalProperties: false, required: ["screen", "load", "action", "feedback", "consistency", "beauty"], properties: {
      screen: { type: "string" }, load: { type: "integer" }, action: { type: "integer" }, feedback: { type: "integer" }, consistency: { type: "integer" }, beauty: { type: "integer" }, taste: { type: "integer" } } } },
    works: { type: "array", items: { type: "object", additionalProperties: false, required: ["screen", "text"], properties: { screen: { type: "string" }, text: { type: "string" }, evidence: { type: "string" } } } },
  },
};

/** Lines of the app's own docs that state a rule ("never…", "one primary…", "don't…"), deduped and numbered: the
 *  agent checks each against every screen, so a doc's rules count even where the doc itself was cut to fit. */
export function docRules(texts, max = 80) {
  const RULE = /\b(never|don'?t|do not|avoid|always|must|should not|shouldn'?t|only one|one primary|no more than|at most|at least|instead of|not allowed|forbidden|banned|use .{1,40} not)\b/i;
  const seen = new Set(), out = [];
  for (const t of texts) for (let l of String(t).split("\n")) {
    l = l.replace(/^\s*([-*+]|\d+[.)]|>)\s*/, "").replace(/\*\*|__|`/g, "").trim();
    if (l.length < 12 || l.length > 240 || /^#|^\||^<!--/.test(l) || !RULE.test(l)) continue;
    const k = l.toLowerCase().replace(/\W+/g, " ").trim();
    if (seen.has(k)) continue;
    seen.add(k); out.push(l);
    if (out.length >= max) return out;
  }
  return out;
}

/** The schema; with the owner's taste configured, every screen's score must include it. */
export function schemaFor(taste = []) {
  if (!taste.length) return SCHEMA;
  const s = structuredClone(SCHEMA);
  s.properties.scores.items.required.push("taste");
  return s;
}

/** The claude -p arguments: a bare, tool-less, structured run; the message (text and shots) comes on stdin. */
export function claudeArgs(claude, a) {
  return [claude, "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose",
    "--json-schema", JSON.stringify(schemaFor(a.taste || [])),
    "--model", a.model, "--effort", a.effort, ...(a.fallbackModel && a.fallbackModel !== a.model ? ["--fallback-model", a.fallbackModel] : []),
    "--max-budget-usd", String(a.budgetUsd),
    "--tools", "",
    "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}', "--disable-slash-commands", "--setting-sources", "project",
    "--exclude-dynamic-system-prompt-sections"];
}

export async function agentReview({ OUT, cfg, repo, log, thorough = false }) {
  const claude = Bun.which("claude");
  if (!claude) { log("! agent review skipped: no `claude` on PATH"); return null; }
  const a = { ...AGENT_DEFAULTS, ...cfg.agent, ...(thorough ? { ...THOROUGH, ...(cfg.agent?.thorough || {}) } : {}) };
  const AG = join(OUT, "agent"), SH = join(AG, "shots");
  mkdirSync(SH, { recursive: true });
  const report = JSON.parse(readFileSync(join(OUT, "report.json"), "utf8"));
  const allFindings = (report.checks || []).flatMap(c => c.findings || []);

  // Guides and the app's own docs, sent as text in the one message (copies kept in agent/ for reference).
  const imp = join(homedir(), ".claude/skills/impeccable");
  const mobile = cfg.platform === "ios" || cfg.platform === "android";
  const guideFiles = [];
  // Phones are judged against the mobile checklist (Apple HIG, Material 3, WCAG on mobile) in both modes.
  if (mobile) { copyFileSync(join(ROOT, "plugin/skills/fullybaked-mobile/CHECKLIST.md"), join(AG, "mobile-checklist.md")); guideFiles.push("mobile-checklist.md"); }
  if (a.guides === "full") {
    const guide = mobile ? "" : await fetch(VERCEL).then(r => (r.ok ? r.text() : ""), () => "");
    if (guide && !mobile) { writeFileSync(join(AG, "vercel-guidelines.md"), guide); guideFiles.push("vercel-guidelines.md"); }
    copyFileSync(join(ROOT, "vendor/ux-ui-audit/READING-PASS.md"), join(AG, "reading-pass.md")); guideFiles.push("reading-pass.md");
    for (const f of ["audit.md", "critique.md"]) if (existsSync(join(imp, "reference", f))) { copyFileSync(join(imp, "reference", f), join(AG, `impeccable-${f}`)); guideFiles.push(`impeccable-${f}`); }
  } else { copyFileSync(join(ROOT, "vendor/agent-guide.md"), join(AG, "guide.md")); guideFiles.push("guide.md"); }
  const docs = [], whole = [];
  for (const d of a.docs || []) {
    const p = join(repo || cfg.dir, d);
    if (!existsSync(p)) continue;
    let t = readFileSync(p, "utf8"); whole.push(t);
    if (estimateTokenCount(t) > a.docMaxTokens) t = sliceByTokens(t, 0, a.docMaxTokens) + "\n\n…(cut to fit the review budget)\n";
    const name = `doc-${basename(d)}`; writeFileSync(join(AG, name), t); docs.push(name);
  }
  const rules = docRules(whole, a.maxRules);
  if (rules.length) writeFileSync(join(AG, "rules.md"), rules.map((r, i) => `R${i + 1}. ${r}`).join("\n") + "\n");
  const guideText = [...guideFiles, ...docs, ...(rules.length ? ["rules.md"] : [])].map(f => readFileSync(join(AG, f), "utf8")).join("\n");

  // Shots: pick, shrink, fingerprint.
  const files = existsSync(join(OUT, "shots")) ? readdirSync(join(OUT, "shots")).filter(f => f.endsWith(".png")) : [];
  const vps = mobile ? (cfg.textSizes || ["default", "largest"]) : (cfg.viewports || []).map(v => v.name), themes = cfg.themes || ["light"];
  const picked = selectShots(files, { viewports: vps, themes, findings: allFindings, all: a.themes === "all", mobile });
  let shots;
  try { shots = await shrinkShots(picked, { from: join(OUT, "shots"), to: SH, maxEdge: a.maxEdge }); }
  catch (e) { log(`! agent review skipped: ${e.message}`); return null; }
  if (!shots.length) { log("! agent review skipped: no screenshots"); return null; }

  // What changed since the cached review.
  const copy = splitCopy(existsSync(join(OUT, "copy.txt")) ? readFileSync(join(OUT, "copy.txt"), "utf8") : "");
  for (const k of Object.keys(copy)) copy[slug(k)] ??= copy[k];   // mobile shot names are slugged
  const now = {};
  for (const s of shots) (now[s.screen] ||= { img: {}, copy: hashText(copy[s.screen]) }).img[s.out] = s.hash;
  const cacheFile = join(dirname(OUT), thorough ? "agent-cache-thorough.json" : "agent-cache.json");
  let cache = null; try { cache = JSON.parse(readFileSync(cacheFile, "utf8")); } catch {}
  const taste = a.taste || [];
  const key = hashText(JSON.stringify([PROMPT_VERSION, a.model, a.guides, a.maxEdge, a.themes, cfg.agent?.context || "", taste, guideText]));
  const stale = !cache?.full || Date.now() - Date.parse(cache.full) > a.maxAgeDays * 864e5;
  const full = !a.incremental || process.env.FULLYBAKED_AGENT_FULL === "1" || stale;
  let review = full ? Object.keys(now) : changedScreens(now, cache, key);
  const carriedFrom = cache?.stamp || "";
  const carry = (cache?.key === key && !full ? cache.findings || [] : []).filter(f => (now[f.screen] && !review.includes(f.screen)) || (!review.length && f.screen === "app"))
    .map(f => ({ ...f, carried: f.carried || carriedFrom }));

  if (!review.length) {
    log(`… agent review: no screens changed since ${carriedFrom}; ${carry.length} findings carried`);
    return finishReview({ OUT, cfg, log, j: { summary: cache?.summary || "", findings: carry, scores: cache?.scores || [], falsePositives: cache?.falsePositives || [], works: cache?.works || [] }, line: `no screens changed since ${carriedFrom}; ${carry.length} findings carried, no tokens spent`, usage: null });
  }

  // Desktop (web viewports after the first) only where it adds something, and in full every few full reviews.
  const valid = cache?.key === key;
  const desktopDue = mobile || !valid || !cache.sent || (full && (cache.fullsSinceDesktop ?? Infinity) + 1 >= a.desktopEvery);
  let sel = pickViewports(shots.filter(s => review.includes(s.screen)), { viewports: vps, findings: allFindings, sent: valid ? cache.sent : null, due: desktopDue });
  const skipped = shots.filter(s => review.includes(s.screen)).length - sel.length;

  // Inputs for the screens under review, cut to the token budget.
  const write = (f, t) => { writeFileSync(join(AG, f), t); return t; };
  const textFor = list => findingsDigest(report, list) + "\n" + list.map(s => `=== ${s}\n${copy[s] || ""}`).join("");
  const fit = fitBudget(sel, estimateTokenCount(guideText + textFor(review)) + 1500, a.maxInputTokens, themes[0]);
  if (fit.dropped.length) log(`… agent review: ${fit.dropped.length} shots left out to stay under ${a.maxInputTokens} tokens (the next run picks them up)`);
  sel = fit.keep;
  review = review.filter(s => sel.some(x => x.screen === s));
  const findingsMd = write("findings.md", findingsDigest(report, review));
  const copyTxt = write("copy.txt", review.map(s => `=== ${s}\n${copy[s] || ""}`).join(""));
  const section = (name, t) => `\n<${name}>\n${t.trim()}\n</${name}>\n`;

  const prompt = `You are auditing ${cfg.name}${mobile ? `, a${cfg.platform === "ios" ? "n iOS" : "n Android"} app` : ""}. ${cfg.agent?.context || ""}
Everything is in this message: no files to read.
- ${sel.length} screenshots, each after a "shot: <file>" line: ${sel.map(s => s.out).join(", ")}
- <copy>: every word on those screens
- <findings>: what the automated checks already found there
- <guide>: how to review${rules.length ? "\n- <rules>: the app's own rules, numbered: check every screen against each one" : ""}${docs.length ? `\n- <docs>: the app's own standards; they win over the guide` : ""}
${taste.length ? `The owner's taste, which every screen is judged against:\n${taste.map(t => "- " + t).join("\n")}\n` : ""}Review only these screens: ${review.join(", ")}. Look at every shot and read <copy> end to end. <findings> includes timed task walkthroughs (flows) if the app has them: where a job takes too many taps, say the shorter path.
Return the JSON only:
- findings: the problems a real user would feel, most important first, at most ${a.maxFindings}; report every real one up to that, not just the top few. kind "copy" for the reading pass (placeholder copy, contradictions, naming drift, dead-end empty states). Each: claim then concrete fix in ≤ 35 words; evidence = a shot file name or a verbatim quote of ≤ 12 words. Skip anything <findings> already lists.${rules.length ? `\n- kind "rule": every place a screen breaks one of <rules> (the app's own standards); rule = the R-number, text = what breaks it and the fix, evidence = the shot.` : ""}
- falsePositives: <findings> lines that are wrong, and why.
- scores: per screen, 1–5 for cognitive load (5 = calm), clarity of the main action, feedback, consistency, beauty${taste.length ? " and fit with the owner's taste (taste)" : ""}; score what the shot shows.
- works: up to 5 things that work, with evidence.
- summary: three sentences.
No preamble, no restating, no hedging. Every finding needs evidence.`;
  const text = prompt + section("guide", guideFiles.map(f => readFileSync(join(AG, f), "utf8")).join("\n\n"))
    + (rules.length ? section("rules", readFileSync(join(AG, "rules.md"), "utf8")) : "")
    + (docs.length ? section("docs", docs.map(f => `# ${f}\n` + readFileSync(join(AG, f), "utf8")).join("\n\n")) : "")
    + section("findings", findingsMd) + section("copy", copyTxt);
  const message = JSON.stringify(buildMessage(text, sel, s => readFileSync(join(SH, s.out)))) + "\n";

  log(`… agent review (claude -p, ${a.model}): ${review.length} screens, ${sel.length} shots${skipped ? ` (${skipped} desktop shots not needed)` : ""}${carry.length ? `, ${carry.length} findings carried` : ""}, ~${Math.round(fit.tokens / 1000)}k tokens in`);
  const r = Bun.spawnSync(claudeArgs(claude, a), { cwd: AG, stdin: Buffer.from(message), stdout: "pipe", stderr: "pipe",
    // One call, nothing re-read and runs a week apart: a cache write would only add 25% to the input price.
    env: { ...process.env, DISABLE_PROMPT_CACHING: "1" } });
  const res = streamResult(r.stdout.toString());
  if (!res) { log(`! agent review failed: ${(r.stderr.toString() || r.stdout.toString()).trim().slice(0, 200)}`); return null; }
  const j = res.structured_output;
  if (res.is_error || !j) { log(`! agent review failed: ${res.subtype || "no structured output"} ${String(res.result || "").slice(0, 160)}`); return null; }

  const stamp = basename(OUT);
  const usage = { model: a.model, screens: review.length, shots: sel.length, carried: carry.length, turns: res.num_turns, ms: res.duration_ms, costUsd: res.total_cost_usd,
    input: (res.usage?.input_tokens || 0) + (res.usage?.cache_creation_input_tokens || 0) + (res.usage?.cache_read_input_tokens || 0), output: res.usage?.output_tokens || 0, estimate: fit.tokens };
  try { appendFileSync(join(dirname(OUT), "agent-usage.jsonl"), JSON.stringify({ stamp, ...usage }) + "\n"); } catch {}

  // The caps live here, not in the schema: a schema miss (13 findings) costs a whole second call to fix.
  const fresh = (j.findings || []).slice(0, a.maxFindings).map(f => ({ ...f, screen: f.screen || "app" }));
  j.falsePositives = (j.falsePositives || []).slice(0, 8); j.works = (j.works || []).slice(0, 5);
  const keptScores = (cache?.key === key ? cache.scores || [] : []).filter(x => now[x.screen] && !review.includes(x.screen));
  const merged = { summary: j.summary, findings: [...fresh, ...carry], scores: [...(j.scores || []), ...keptScores], falsePositives: j.falsePositives || [], works: j.works || [] };
  const screens = { ...(valid ? cache.screens : {}) }, sent = { ...(valid ? cache.sent : {}) };
  for (const s of review) screens[s] = now[s];
  for (const s of sel) sent[s.out] = s.hash;
  const fullsSinceDesktop = desktopDue ? 0 : (cache?.fullsSinceDesktop ?? 0) + (full ? 1 : 0);
  writeFileSync(cacheFile, JSON.stringify({ key, stamp, full: full ? new Date().toISOString() : cache?.full, fullsSinceDesktop, screens, sent, ...merged }, null, 1));
  const line = `${review.length} screens, ${sel.length} shots reviewed${carry.length ? `, ${carry.length} findings carried` : ""} · ${Math.round(usage.input / 1000)}k in / ${(usage.output / 1000).toFixed(1)}k out tokens · $${(usage.costUsd || 0).toFixed(2)} · ${a.model}`;
  log(`… agent review: ${line}`);
  return finishReview({ OUT, cfg, log, j: merged, line, usage });
}

function finishReview({ OUT, cfg, log, j, line, usage }) {
  writeFileSync(join(OUT, "review.json"), JSON.stringify({ ...j, usage }, null, 2));
  writeFileSync(join(OUT, "review.md"), renderReview(j, { line }));
  const c = new Check("agent-review", "Agent review (claude -p)", "guidelines");
  for (const f of j.findings || []) c.add({ sev: ["fail", "warn", "info"].includes(f.sev) ? f.sev : "warn", rule: f.rule, where: f.screen, text: f.text, evidence: [f.evidence, f.carried && `carried from ${f.carried}`].filter(Boolean).join(" · ") });
  for (const f of j.falsePositives || []) c.add({ sev: "info", rule: "false-positive", where: f.check, text: `${f.text} — ${f.why}` });
  // Scorecard: a 2 or less on any dimension is a warning; the table joins the summary.
  const DIMS = ["load", "action", "feedback", "consistency", "beauty", "taste"].filter(d => (j.scores || []).some(x => typeof x[d] === "number"));
  for (const sc of j.scores || []) for (const d of DIMS) if (sc[d] <= 2) c.add({ sev: "warn", rule: `low-score-${d}`, where: sc.screen, text: `${d} scored ${sc[d]}/5 in the design review` });
  const table = DIMS.length ? ["| Screen | " + DIMS.join(" | ") + " |", "|---|" + DIMS.map(() => "--:").join("|") + "|", ...j.scores.map(x => `| ${x.screen} | ${DIMS.map(d => x[d] ?? "").join(" | ")} |`)].join("\n") : "";
  c.note = `review.md · ${line}`;
  finish(c, cfg, log);
  return { summary: (j.summary || "") + (table ? "\n\n" + table : ""), check: c, usage };
}
