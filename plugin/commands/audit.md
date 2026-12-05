---
description: Audit a web, iOS or Android app with fullybaked and summarise what to fix first
argument-hint: "[config.audit.js] [--quick|--deep|--only=axe,probes|--screens=a,b]"
allowed-tools: Bash, Read, Glob, Grep
---

Run fullybaked and report what matters. Follow the `fullybaked` skill.

1. Find the toolkit: `$FULLYBAKED_HOME`, else `~/Workspace/fullybaked` (or the old `$REZ_AUDIT_HOME` / `~/Workspace/rez-audit`), else `~/.cache/fullybaked/toolkit` (clone `https://github.com/rezaustin/fullybaked` there if missing).
2. Config: use `$ARGUMENTS` if it names a `*.audit.js`/`*.audit.json`; else a `*.audit.js` in the current folder; else write one with `fullybaked init <name> <url|ios|android>`: `ios` for an Xcode project (`*.xcodeproj`, `ios/`), `android` for a Gradle app (`android/`, `build.gradle`), web otherwise (a Capacitor/React Native project can be audited as the phone app). Fill in what you can infer (bundle id from the project, the dev server's URL and boot command from `package.json`) and ask only for the rest. For phone apps, follow the `fullybaked-mobile` skill too.
3. Run it in the background (a full run takes minutes): `bun <toolkit>/bin/fullybaked.js <config> $ARGUMENTS`.
4. Read `audit-out/<name>/latest/report.md` (and `report.json` for detail). Open the screenshots behind the top findings before you repeat them.
5. Reply in under 15 lines: the line of totals, what is new since the last run, the five fixes worth doing first (impact ÷ effort, with the finding and screen), and any check that skipped or errored and why.
