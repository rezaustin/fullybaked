---
name: fullybaked
description: Audit a web, iOS or Android app end to end with fullybaked — for the web, WCAG 2.2 (axe-core), measured UX probes (contrast, tap targets, focus rings after real Tab presses, competing primaries, placeholder-only labels), layout at phone/desktop × light/dark × larger text, impeccable design anti-patterns, routes, security headers and cookies, Lighthouse; for phones, what VoiceOver/TalkBack read, tap targets, contrast from screenshots, layout at the largest text size, crashes and launch time; for both, a copy reading pass, an optional claude -p review and a scout that keeps the toolset current. Use when asked to audit, QA, review the UI/UX or accessibility of, or "check everything" on an app or site, or before shipping UI changes. For phone apps, also follow the fullybaked-mobile skill.
---

# fullybaked

One command, one report: `bun <toolkit>/bin/fullybaked.js <app>.audit.js`. The toolkit lives at `$FULLYBAKED_HOME`
or `~/Workspace/fullybaked` (repo `rezaustin/fullybaked`). It needs Bun, plus Chrome for web apps, Xcode + idb for
iOS, or adb for Android; optional tools install themselves into `~/.cache/fullybaked`. `fullybaked tools` shows what's
ready. For iOS and Android apps, the `fullybaked-mobile` skill has setup, how to read the mobile checks, and the
manual pass.

## Run it

- Full: `fullybaked <config>` (minutes; run in the background). Fast loop: `--quick` (one theme, no larger text, no
  Lighthouse) or `--only=axe,probes --screens=home,tasks`.
- `--deep` adds the agent review (spends tokens): only when asked, or before a release.
- `--repo=/path/to/worktree` audits a branch instead of the config's source. The source is only read.
- `fullybaked scout [config] [--apply]` re-ranks the toolset; `fullybaked init <name> <url|ios|android>` writes a starter config.
- Exit 0 clean, 1 when anything is `fail` (or `warn` with `--fail-on=warn`), 2 when the run itself broke.

## Safety

Booted apps run from an empty temp folder with a clean environment on a free port (config `avoidPorts` keeps live
ports out). Never point `url` at production with a signed-in account you don't own; never kill processes by name —
fullybaked stops what it started.

## Read the report

`audit-out/<name>/latest/`: `report.md` (totals, new/fixed since last run, every finding with screen · viewport ·
theme and a screenshot link), `report.json`, `shots/`, `copy.txt` (every screen's words), `review.md` with `--deep`.

- Look at the screenshot before you repeat a finding. Probe findings carry measurements; quote them.
- axe and the probes overlap on contrast and target size on purpose (two engines agreeing is strong evidence; one
  alone is a lead). impeccable's findings are design judgment: weigh them against the app's own design docs.
- `copy` findings are candidates; read the line in `copy.txt` before calling it a bug.
- Fix order: fails a user feels (errors, unreachable controls, unreadable text) → new since last run → cheap wins.
- To silence a false positive, add `ignore: [{ check, rule, where, text }]` to the config with a comment saying why.
