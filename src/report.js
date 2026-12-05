// report.js — one report: report.md for people, report.json for tools and the next run's diff.

import { writeFileSync } from "node:fs";
import { join } from "node:path";

const esc = s => String(s ?? "").replace(/\|/g, "/").replace(/\n/g, " ");
const MAX = 80;

export function writeReport(OUT, meta, checks, delta, review) {
  const count = sev => checks.reduce((n, c) => n + c.findings.filter(f => f.sev === sev).length, 0);
  const st = s => checks.filter(c => c.status === s).length;
  const fails = count("fail"), warns = count("warn"), infos = count("info");
  const line = `${fails} fail · ${warns} warn · ${infos} info across ${checks.length} checks (${st("pass")} pass, ${st("warn")} warn, ${st("fail")} fail, ${st("skip")} skipped${st("error") ? `, ${st("error")} errored` : ""})`;
  const md = [
    `# ${meta.name} audit · ${meta.stamp.replace("T", " ")}`, "",
    `${meta.commit ? `Commit \`${meta.commit}\` · ` : ""}${meta.tool} · ${meta.screens.length} screens × ${meta.viewports.join("/")} × ${meta.themes.join("/")} · text ${meta.textScales.join("/")}×`, "",
    `**${line}**`, "",
  ];
  if (delta) {
    md.push(`Since ${delta.since.replace("T", " ")}: **${delta.added} new**, **${delta.fixed.length} fixed**.`, "");
    if (delta.fixed.length) md.push("<details><summary>Fixed since last run</summary>", "", ...delta.fixed.slice(0, 40).map(f => `- ~~${f.check}: ${esc(f.text)}~~`), "", "</details>", "");
  }
  md.push("| Check | Result | Fail | Warn | Info | Note |", "|---|---|--:|--:|--:|---|",
    ...checks.map(c => `| ${c.title} | ${c.status} | ${c.findings.filter(f => f.sev === "fail").length} | ${c.findings.filter(f => f.sev === "warn").length} | ${c.findings.filter(f => f.sev === "info").length} | ${esc(c.note)} |`), "");
  if (review?.summary) md.push("## Agent review", "", review.summary.trim(), "", "Full review: `review.md`.", "");
  for (const c of checks.filter(c => c.findings.length)) {
    md.push(`## ${c.title}`, "");
    for (const f of c.findings.slice(0, MAX)) {
      md.push(`- **${f.sev}**${f.new ? " 🆕" : ""}${f.ignored ? " (ignored)" : ""}${f.where ? ` · ${esc(f.where)}` : ""}${f.rule ? ` · \`${f.rule}\`` : ""} — ${esc(f.text)}${f.shot ? ` · [shot](shots/${f.shot})` : ""}`);
      if (f.evidence) md.push(`  - ${esc(f.evidence)}`);
    }
    if (c.findings.length > MAX) md.push(`- …and ${c.findings.length - MAX} more in report.json`);
    md.push("");
  }
  md.push("---", "", "Screenshots in `shots/` (every screen × viewport × theme); every screen's words in `copy.txt`.", "Severity: **fail** blocks (WCAG A/AA failures, errors, missing CSP, scores under 50) · **warn** worth fixing · **info** context.", "");
  const json = { ...meta, summary: { fail: fails, warn: warns, info: infos }, delta: delta && { since: delta.since, added: delta.added, fixed: delta.fixed.map(f => f.key) }, checks };
  writeFileSync(join(OUT, "report.json"), JSON.stringify(json, null, 2));
  writeFileSync(join(OUT, "report.md"), md.join("\n"));
  return { line, fails, warns, infos };
}
