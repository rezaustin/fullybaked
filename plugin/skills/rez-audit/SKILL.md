---
name: rez-audit
description: Audit a web app end to end with rez-audit — WCAG 2.2 (axe-core), measured UX probes (contrast, tap targets, focus rings after real Tab presses, Fitts/competing primaries, placeholder-only labels), layout at phone/desktop × light/dark × larger text, a copy reading pass, impeccable design anti-patterns, routes/PDFs, security headers and cookies, Lighthouse, an optional claude -p review, and a scout that keeps the toolset current. Use when asked to audit, QA, review the UI/UX or accessibility of, or "check everything" on a web app, or before shipping UI changes; also for Rez Hub's `make audit`.
---

# rez-audit

One command, one report: `bun <toolkit>/bin/rez-audit.js <app>.audit.js`. The toolkit lives at `$REZ_AUDIT_HOME`
or `~/Workspace/rez-audit` (repo `rezaustin/rez-audit`). It needs Bun and Chrome; optional tools install themselves
into `~/.cache/rez-audit`.

## Run it

- Full: `rez-audit <config>` (minutes; run in the background). Fast loop: `--quick` (one theme, no larger text, no
  Lighthouse) or `--only=axe,probes --screens=home,tasks`.
- `--deep` adds the agent review (spends tokens): only when asked, or before a release.
- `--repo=/path/to/worktree` audits a branch instead of the config's source. The source is only read.
- `rez-audit scout [config] [--apply]` re-ranks the toolset; `rez-audit init <name> <url>` writes a starter config.
- Exit 0 clean, 1 when anything is `fail` (or `warn` with `--fail-on=warn`), 2 when the run itself broke.

## Safety

Booted apps run from an empty temp folder with a clean environment on a free port (config `avoidPorts` keeps live
ports out). Never point `url` at production with a signed-in account you don't own; never kill processes by name —
rez-audit stops what it started.

## Read the report

`audit-out/<name>/latest/`: `report.md` (totals, new/fixed since last run, every finding with screen · viewport ·
theme and a screenshot link), `report.json`, `shots/`, `copy.txt` (every screen's words), `review.md` with `--deep`.

- Look at the screenshot before you repeat a finding. Probe findings carry measurements; quote them.
- axe and the probes overlap on contrast and target size on purpose (two engines agreeing is strong evidence; one
  alone is a lead). impeccable's findings are design judgment: weigh them against the app's own design docs.
- `copy` findings are candidates; read the line in `copy.txt` before calling it a bug.
- Fix order: fails a user feels (errors, unreachable controls, unreadable text) → new since last run → cheap wins.
- To silence a false positive, add `ignore: [{ check, rule, where, text }]` to the config with a comment saying why.
