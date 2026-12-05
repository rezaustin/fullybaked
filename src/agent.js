// agent.js — the opt-in agent review (--deep): claude -p looks at the screenshots, reads the findings and every
// screen's words, against impeccable's audit/critique, Vercel's web interface guidelines (web) or the mobile
// checklist (iOS/Android), and ux-ui-audit's reading pass. Writes review.md and review.json; review.json's findings join the report as their own check.

import { existsSync, writeFileSync, readFileSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { Check, finish } from "./findings.js";
import { ROOT } from "./tools.js";

const VERCEL = "https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md";

export async function agentReview({ OUT, cfg, repo, log }) {
  const claude = Bun.which("claude");
  if (!claude) { log("! agent review skipped: no `claude` on PATH"); return null; }
  const mobile = cfg.platform === "ios" || cfg.platform === "android";
  // Phones are judged against the mobile checklist (Apple HIG, Material 3, WCAG on mobile); the web against Vercel's guidelines.
  const guide = mobile ? readFileSync(join(ROOT, "plugin/skills/rez-audit-mobile/CHECKLIST.md"), "utf8") : await fetch(VERCEL).then(r => (r.ok ? r.text() : ""), () => "");
  const guideFile = mobile ? "mobile-checklist.md" : "vercel-guidelines.md";
  if (guide) writeFileSync(join(OUT, guideFile), guide);
  copyFileSync(join(ROOT, "vendor/ux-ui-audit/READING-PASS.md"), join(OUT, "reading-pass.md"));
  const imp = join(homedir(), ".claude/skills/impeccable");
  const docs = (cfg.agent.docs || []).map(d => join(repo || cfg.dir, d)).filter(existsSync);
  const prompt = `You are auditing ${cfg.name}${mobile ? `, a${cfg.platform === "ios" ? "n iOS" : "n Android"} app` : ""}. ${cfg.agent.context || ""}
Everything is in ${OUT}: report.md (automated findings), shots/ (every screen × ${mobile ? "appearance × text size" : "viewport × theme"}), copy.txt (every screen's words),
reading-pass.md (how to read copy like a sceptical new user)${guide ? `, ${guideFile}` : ""}.
Also read, if present: ${join(imp, "reference/audit.md")}, ${join(imp, "reference/critique.md")}${docs.length ? ", and the app's own standards (they win over everything else): " + docs.join(", ") : ""}.
Look at the screenshots yourself and read copy.txt end to end.
Write ${OUT}/review.md: (1) the ten most important problems a real user would feel, each with screen, evidence (screenshot file or verbatim quote) and a concrete fix; (2) the reading pass: placeholder copy, contradictions, naming drift, dead-end empty states, with quotes; (3) automated findings that are false positives and why; (4) what works, with evidence.
Then write ${OUT}/review.json: {"summary": "<three sentences>", "findings": [{"sev": "fail|warn|info", "screen": "...", "rule": "short-kebab-id", "text": "claim + fix", "evidence": "quote or shot file"}], "falsePositives": [{"check": "...", "text": "...", "why": "..."}]}.
Every finding must carry evidence. Be specific and short. Do not edit any other file.`;
  log("… agent review (claude -p)");
  const add = ["--add-dir", OUT, ...(existsSync(imp) ? ["--add-dir", imp] : []), ...(repo ? ["--add-dir", repo] : [])];
  const r = Bun.spawnSync([claude, "-p", prompt, "--allowedTools", "Read,Glob,Grep,Write", ...add], { cwd: OUT, stdout: "pipe", stderr: "pipe" });
  if (!existsSync(join(OUT, "review.json"))) { log(`! agent review didn't write review.json: ${(r.stderr.toString() || r.stdout.toString()).trim().slice(0, 200)}`); return null; }
  let j; try { j = JSON.parse(readFileSync(join(OUT, "review.json"), "utf8")); } catch (e) { log(`! review.json unreadable: ${e.message}`); return null; }
  const c = new Check("agent-review", "Agent review (claude -p)", "guidelines");
  for (const f of j.findings || []) c.add({ sev: ["fail", "warn", "info"].includes(f.sev) ? f.sev : "warn", rule: f.rule, where: f.screen, text: f.text, evidence: f.evidence });
  for (const f of j.falsePositives || []) c.add({ sev: "info", rule: "false-positive", where: f.check, text: `${f.text} — ${f.why}` });
  c.note = "review.md";
  finish(c, cfg, log);
  return { summary: j.summary, check: c };
}
