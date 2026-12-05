// scout.js — the toolkit re-evaluates its own toolset (ported from Rez Hub's audit-scout.js and generalised).
//
//   1. Weights each need in registry/tools.json: 1, plus the target config's `needs` boosts, plus log10 of how many
//      findings the last report had in that need (a need that keeps finding things gets searched harder).
//   2. Re-checks every listed tool: GitHub stars, last push, archived, licence, npm weekly downloads, latest version.
//   3. Searches GitHub per need (heaviest first), keeps maintained projects with 500+ stars not already listed,
//      ranks them by stars, npm downloads, freshness and need weight, and notes each one's licence (whether its code
//      could be borrowed or only called).
//   4. Writes scout-<date>.md/.json beside the reports. --apply bumps pinned npm versions and adds the top five as
//      `candidate` in the registry, for a person or the --deep agent to wire in.
// Needs the gh CLI signed in. Reads only public data.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { REGISTRY, readRegistry } from "./tools.js";

const MIN_STARS = 500, STALE_DAYS = 365, FRESH_DAYS = 180, PER_NEED = 3;
const PERMISSIVE = /^(MIT|Apache-2\.0|BSD-[23]-Clause|ISC|0BSD|Unlicense|CC0-1\.0)$/;

const gh = args => {
  const r = Bun.spawnSync(["gh", ...args], { stdout: "pipe", stderr: "pipe" });
  if (r.exitCode) throw new Error(`gh ${args.slice(0, 3).join(" ")}: ${r.stderr.toString().trim().slice(0, 200)}`);
  return JSON.parse(r.stdout.toString());
};
const npm = async name => {
  try {
    const [dl, meta] = await Promise.all([
      fetch(`https://api.npmjs.org/downloads/point/last-week/${name}`).then(r => (r.ok ? r.json() : null)),
      fetch(`https://registry.npmjs.org/${name}/latest`).then(r => (r.ok ? r.json() : null))]);
    return { downloads: dl?.downloads ?? null, latest: meta?.version ?? null, repoUrl: String(meta?.repository?.url || meta?.repository || "") };
  } catch { return { downloads: null, latest: null, repoUrl: "" }; }
};
const days = iso => Math.round((Date.now() - Date.parse(iso)) / 864e5);
export const fmt = n => (n == null ? "—" : n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(1) + "k" : String(n));

export async function scout({ apply = false, outRoot, report = null, cfg = null, log = console.log } = {}) {
  const reg = readRegistry();
  mkdirSync(outRoot, { recursive: true });

  // 1. Needs, weighted.
  const weight = Object.fromEntries(reg.needs.map(n => [n.id, 1]));
  for (const [k, v] of Object.entries(cfg?.needs || {})) weight[k] = (weight[k] || 1) + v;
  for (const c of report?.checks || []) {
    const n = (c.findings || []).filter(f => f.sev !== "info").length;
    if (c.need && n) weight[c.need] = (weight[c.need] || 1) + Math.min(2, Math.log10(1 + n));
  }

  // 2. Health of what we have.
  const health = [];
  for (const t of reg.tools.filter(t => t.repo)) {
    let r = null;
    try { r = gh(["api", `repos/${t.repo}`, "--jq", "{stars: .stargazers_count, pushed: .pushed_at, archived: .archived, licence: .license.spdx_id}"]); } catch (e) { log(`scout: ${t.repo}: ${e.message}`); }
    const n = t.npm ? await npm(t.npm) : {};
    const h = { id: t.id, status: t.status, repo: t.repo, stars: r?.stars ?? null, pushedDays: r ? days(r.pushed) : null, archived: !!r?.archived, licence: r?.licence || t.licence || null, downloads: n.downloads ?? null, pinned: t.version || null, latest: n.latest || null, flags: [] };
    if (h.archived) h.flags.push("archived: replace it");
    else if (h.pushedDays > STALE_DAYS) h.flags.push(`no push in ${h.pushedDays} days`);
    if (h.pinned && h.latest && h.pinned !== h.latest) h.flags.push(`update ${h.pinned} → ${h.latest}`);
    if (t.kind === "vendored" && h.licence && !PERMISSIVE.test(h.licence)) h.flags.push(`vendored but licence is ${h.licence}: call it instead`);
    health.push(h);
  }

  // 3. Search, need by need.
  const known = new Set(reg.tools.filter(t => t.repo).map(t => t.repo.toLowerCase()));
  const found = [];
  for (const need of [...reg.needs].sort((a, b) => weight[b.id] - weight[a.id])) {
    const seen = new Map();
    for (const q of need.queries) {
      let hits = [];
      try { hits = gh(["search", "repos", q, "--sort", "stars", "--limit", "12", "--json", "fullName,stargazersCount,pushedAt,description,isArchived,license"]); } catch (e) { log(`scout: search "${q}": ${e.message}`); }
      for (const h of hits) {
        const key = h.fullName.toLowerCase();
        if (known.has(key) || seen.has(key) || h.isArchived || h.stargazersCount < MIN_STARS || days(h.pushedAt) > FRESH_DAYS) continue;
        seen.set(key, h);
      }
    }
    const ranked = [];
    for (const h of seen.values()) {
      const name = h.fullName.split("/")[1].toLowerCase();
      const n = await npm(name);
      const onNpm = n.downloads != null && n.repoUrl.toLowerCase().includes(h.fullName.toLowerCase());
      const score = Math.log10(h.stargazersCount) + (onNpm ? Math.log10(1 + n.downloads) / 2 : 0) - days(h.pushedAt) / 365;
      const licence = h.license?.key ? (h.license.name || h.license.key) : null;
      ranked.push({ need: need.id, repo: h.fullName, stars: h.stargazersCount, pushedDays: days(h.pushedAt), npm: onNpm ? name : null, downloads: onNpm ? n.downloads : null, latest: onNpm ? n.latest : null, licence, description: (h.description || "").slice(0, 120), score: +(score * weight[need.id]).toFixed(2) });
    }
    found.push(...ranked.sort((a, b) => b.score - a.score).slice(0, PER_NEED));
  }
  found.sort((a, b) => b.score - a.score);

  // 4. Apply, report.
  const applied = [];
  if (apply) {
    for (const h of health) {
      const t = reg.tools.find(x => x.id === h.id);
      if (t.status === "active" && t.version && h.latest && t.version !== h.latest) { applied.push(`${t.id} ${t.version} → ${h.latest}`); t.version = h.latest; }
    }
    for (const f of found.slice(0, 5)) {
      reg.tools.push({ id: f.repo.split("/")[1].toLowerCase(), need: f.need, status: "candidate", kind: f.npm ? "npm" : "repo", repo: f.repo, ...(f.npm ? { npm: f.npm } : {}), ...(f.licence ? { licence: f.licence } : {}), why: `Scout ${new Date().toISOString().slice(0, 10)}: ${f.stars} stars; ${f.description}` });
      applied.push(`candidate ${f.repo}`);
    }
    if (applied.length) writeFileSync(REGISTRY, JSON.stringify(reg, null, 2) + "\n");
  }
  const date = new Date().toISOString().slice(0, 10);
  const result = { date, weights: weight, health, found, applied };
  writeFileSync(join(outRoot, `scout-${date}.json`), JSON.stringify(result, null, 2));
  const md = [
    `# Toolset scout · ${date}`, "",
    "## Needs (heavier = searched first)", "",
    ...Object.entries(weight).sort((a, b) => b[1] - a[1]).map(([k, v]) => `- **${k}** ${v.toFixed(1)} — ${reg.needs.find(n => n.id === k)?.what || ""}`), "",
    "## Tools in the set", "", "| Tool | Status | Stars | Last push | npm/week | Licence | Flags |", "|---|---|--:|--:|--:|---|---|",
    ...health.map(h => `| ${h.id} | ${h.status} | ${fmt(h.stars)} | ${h.pushedDays ?? "—"} d | ${fmt(h.downloads)} | ${h.licence || "—"} | ${h.flags.join("; ") || "ok"} |`), "",
    "## New projects worth a look", "", "| Need | Project | Stars | npm/week | Licence | Score | What it is |", "|---|---|--:|--:|---|--:|---|",
    ...found.map(f => `| ${f.need} | [${f.repo}](https://github.com/${f.repo}) | ${fmt(f.stars)} | ${fmt(f.downloads)} | ${f.licence || "—"} | ${f.score} | ${f.description.replace(/\|/g, "/")} |`), "",
    applied.length ? "## Applied\n\n" + applied.map(a => "- " + a).join("\n") : "_Nothing applied (run with --apply to bump pins and list the top five as candidates)._", ""];
  const file = join(outRoot, `scout-${date}.md`);
  writeFileSync(file, md.join("\n"));
  log(`scout: ${health.filter(h => h.flags.length).length} tools flagged, ${found.length} new projects → ${file}`);
  return { ...result, file };
}
