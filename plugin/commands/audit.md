---
description: Audit a web, iOS or Android app with rez-audit and summarise what to fix first
argument-hint: "[config.audit.js] [--quick|--deep|--only=axe,probes|--screens=a,b]"
allowed-tools: Bash, Read, Glob, Grep
---

Run rez-audit and report what matters. Follow the `rez-audit` skill.

1. Find the toolkit: `$REZ_AUDIT_HOME`, else `~/Workspace/rez-audit`, else `~/.cache/rez-audit/toolkit` (clone `https://github.com/rezaustin/rez-audit` there if missing).
2. Config: use `$ARGUMENTS` if it names a `*.audit.js`/`*.audit.json`; else a `*.audit.js` in the current folder; else write one with `rez-audit init <name> <url|ios|android>`: `ios` for an Xcode project (`*.xcodeproj`, `ios/`), `android` for a Gradle app (`android/`, `build.gradle`), web otherwise (a Capacitor/React Native project can be audited as the phone app). Fill in what you can infer (bundle id from the project, the dev server's URL and boot command from `package.json`) and ask only for the rest. For phone apps, follow the `rez-audit-mobile` skill too.
3. Run it in the background (a full run takes minutes): `bun <toolkit>/bin/rez-audit.js <config> $ARGUMENTS`.
4. Read `audit-out/<name>/latest/report.md` (and `report.json` for detail). Open the screenshots behind the top findings before you repeat them.
5. Reply in under 15 lines: the line of totals, what is new since the last run, the five fixes worth doing first (impact ÷ effort, with the finding and screen), and any check that skipped or errored and why.
