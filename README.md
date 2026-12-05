# rez-audit

One audit for any web app. Point it at an app (a URL, or a repo it boots for you on sample data), get one report:
markdown for people, JSON for tools, screenshots of every screen, and an exit code for CI.

It combines the best parts of the tools we tried for Rez Hub into one Bun CLI with **no required dependencies** —
Chrome is driven over the raw DevTools protocol, optional tools install themselves at pinned versions into
`~/.cache/rez-audit`, and nothing is added to the app being audited.

```
bun bin/rez-audit.js examples/rez-hub.audit.js          # the whole thing
bun bin/rez-audit.js examples/rez-hub.audit.js --quick  # one theme, no larger text, no Lighthouse
bun bin/rez-audit.js examples/rez-hub.audit.js --deep   # plus an agent review (spends Claude tokens)
```

Latest Rez Hub report: see [Releases](../../releases) (`rez-hub-report-*.zip` holds report.md, report.json, copy.txt and every screenshot) and [`docs/rez-hub-sample-report.md`](docs/rez-hub-sample-report.md).

## What it checks

| Layer | Check | What it finds | From |
|---|---|---|---|
| deterministic | `tests` | the app's own test suite, in a clean environment | config |
| | `layout` | script errors, console errors, 5xx responses, sideways scroll, elements past the edge, text squeezed into a sliver — at every viewport × theme × text scale | Rez Hub screen-check |
| | `axe` | WCAG 2.0–2.2 A/AA violations on every screen × viewport × theme | axe-core |
| | `probes` | measured contrast (oklch-safe canvas parse), tap targets under 24px, controls with no accessible name, polluted names, competing primary buttons, placeholder-only labels, disabled submits, small text, emphasis inflation | ux-ui-audit |
| | `focus` | real Tab key presses, then the focused element's ring: missing indicator (2.4.7), ring contrast under 3:1 (1.4.11), focusable `div`s with no role | ux-ui-audit |
| | `impeccable` | design anti-patterns on the rendered page (over the same CDP session) and in the source | impeccable |
| | `routes` | every same-origin link seen plus routes found in source: 5xx, 404, slow, PDFs served as HTML | built in |
| | `headers` | CSP (and unsafe-inline without nonces), nosniff, referrer, framing, HSTS, Permissions-Policy, cookie HttpOnly/SameSite/Secure | built in |
| | `secrets` | gitleaks over the source, when installed | gitleaks |
| | `lighthouse` | performance, accessibility, best practices, SEO, attached to the same signed-in Chrome | Lighthouse |
| reading pass | `copy` | leaked `undefined`/`NaN`/`[object Object]`, template leaks, lorem ipsum/TODO, doubled words, "1 items", ambiguous dates, clipped text, case drift, near-duplicate names across screens, dead-end empty states; every screen's words saved to `copy.txt` | ux-ui-audit LTR probe + built in |
| agent | `agent-review` (`--deep`) | `claude -p` looks at the screenshots and reads `copy.txt` against impeccable's audit/critique, Vercel's interface guidelines, ux-ui-audit's reading pass and the app's own design docs; its findings join the report with evidence, plus a list of false positives | Claude Code |
| self-improving | `scout` (`--scout`, or weekly) | re-checks every tool's stars, last push, licence, npm downloads and latest version; searches GitHub per need, weighted by what the last report found; `--apply` bumps pins and lists candidates | Rez Hub audit-scout |

Every finding is de-duplicated across screens, viewports and themes (`home, tasks · phone · light+dark`), carries a
severity (**fail** · **warn** · **info**), a rule id, a screenshot link where it has one, and is marked 🆕 when it
wasn't in the previous run; the report lists what was fixed since.

## Setup

1. [Bun](https://bun.sh) ≥ 1.1 and Google Chrome (or set `CHROME=/path/to/chrome`).
2. `git clone https://github.com/rezaustin/rez-audit && cd rez-audit && bun bin/rez-audit.js install`
   (installs axe-core and Lighthouse at the pinned versions into `~/.cache/rez-audit/npm`).
3. Optional: the [impeccable](https://github.com/pbakaus/impeccable) skill at `~/.claude/skills/impeccable`
   (design check; skipped if absent), `brew install gitleaks` (secrets check), `gh auth login` (scout),
   Claude Code signed in (`--deep`).
4. `bun test` — the self-test boots a fixture app with planted defects and checks each one is caught.

No Node needed; everything runs under Bun.

## Usage

```
rez-audit [run] <config>        run every layer
    --quick                     first theme only, no larger text, no Lighthouse
    --deep                      plus the agent review
    --only=axe,probes           just these checks   (tests layout axe probes focus copy impeccable routes headers secrets lighthouse)
    --skip=lighthouse           all but these
    --screens=home,tasks        just these screens
    --repo=/path                audit this source folder (a worktree, say) instead of the config's — read only
    --out=dir                   report folder (default ./audit-out/<name>)
    --scout [--apply]           also re-rank the toolset
    --fail-on=fail|warn|never   exit-code threshold (default fail)
rez-audit scout [config] [--apply]
rez-audit init <name> [url]     write a starter <name>.audit.js
rez-audit tools                 the registry and what's installed
rez-audit install               install the pinned tools
rez-audit self-test
```

Output: `audit-out/<name>/<time>/` with `report.md`, `report.json`, `shots/`, `copy.txt`, Lighthouse JSON, and
`review.md` with `--deep`; `audit-out/<name>/latest` points at the newest. Exit 0 clean, 1 on any `fail`, 2 when the
run itself broke.

## Config

One file per app, `<name>.audit.js` (JS, so it can hold functions) or `.json`. Only `url` or `boot` is required.
[`examples/rez-hub.audit.js`](examples/rez-hub.audit.js) is a full real one; `rez-audit init` writes a starter.

| Key | Default | Meaning |
|---|---|---|
| `name` | `"app"` | report title and output folder |
| `url` | — | audit an app that's already running |
| `source` | config folder | `{ git, ref }` (shallow clone kept fresh in the cache) or `{ path }`; becomes `{repo}` |
| `boot` | — | `{ seed: [[cmd…]], cmd: […], env: {}, health: "/", cleanEnv: true, portEnv: "PORT", timeoutMs }` — runs in an empty temp folder (`{work}`) with only `PATH`/`HOME` unless `cleanEnv: false`, on a free port (`{port}`) |
| `avoidPorts` | `[]` | ports never picked for a booted app (live services on this machine) |
| `signIn` | — | `{ url, check, wait }` or `{ steps: async (page, base) => {} }` |
| `screens` | `{ list: ["/"] }` | `{ list }`, `{ discover: "js → paths or #hashes" }` or `{ crawl: N }` |
| `screenRoot` | body | selector for the visible screen (layout and copy look only inside it) |
| `viewports` | phone 393×852, desktop 1280×900 | `{ name, w, h, mobile, dpr }` |
| `themes` | `["light", "dark"]` | `prefers-color-scheme` values |
| `textScales` | `[1, 2]` | layout re-checked at each; `textScaleScript: s => "js"` for apps with their own text-size setting |
| `focusTabs` | `4` | Tab presses per screen for the focus check |
| `tests` | — | `{ cmd, cwd, env }` |
| `routes` | | `{ extra: [], fromSource: [{ file, pattern }], skip: "regex", infoStatus: [{ status, path }] }` |
| `headers` | | `{ urls: [] }` extra live URLs |
| `impeccable` | | `{ source: ["public"] }` dirs for the static scan |
| `lighthouse` | | `{ paths: ["/"], formFactors: ["mobile", "desktop"] }` |
| `agent` | | `{ context: "who uses it", docs: ["docs/design.md"] }` |
| `ignore` | `[]` | `[{ check, rule, where, text }]` regexes; matches become `info` (ignored) |
| `severity` | `{}` | `{ "axe:region": "info" }` |
| `ignoreConsole` | `[]` | regexes for console errors to ignore |
| `needs` | `{}` | scout weight boosts, e.g. `{ mobile: 1 }` |
| `scoutWeekly` | `false` | run the scout when the last one is a week old |

Placeholders in `boot`, `tests` and `source`: `{repo}` `{work}` `{port}` `{bun}` `{home}`.

## For agents (Claude Code)

`plugin/` is a Claude Code plugin with a `rez-audit` skill and an `/audit` slash command. This repo is also a
plugin marketplace:

```
claude plugin marketplace add rezaustin/rez-audit
claude plugin install rez-audit@rez-audit
```

Then `/audit` (or `/audit examples/rez-hub.audit.js --quick`) runs it in the background and replies with the
totals, what's new, and the five fixes to do first.

## The toolset re-evaluates itself

[`registry/tools.json`](registry/tools.json) lists the needs (a11y, design, ux, copy, layout, perf, links, security,
code, mobile, guidelines) and every tool as `active`, `optional`, `candidate` or `retired`, with its licence. The
scout weights each need by the config's `needs` and by how many findings the last report had in it, re-checks each
tool's health, searches GitHub per need (500+ stars, pushed in the last 180 days), and notes each candidate's licence
— permissive ones can be borrowed with attribution (add them to NOTICE), others only called. Wiring a candidate in
is a normal change: a check in `src/audit.js`, status `active`.

## Credits

| Tool | Stars (Dec 4 2026) | Licence | How rez-audit uses it |
|---|--:|---|---|
| [pbakaus/impeccable](https://github.com/pbakaus/impeccable) | 122k | Apache-2.0 | called (its detector binary) |
| [microsoft/playwright](https://github.com/microsoft/playwright) | 102k | Apache-2.0 | candidate (not used; raw CDP instead) |
| [ChromeDevTools/chrome-devtools-mcp](https://github.com/ChromeDevTools/chrome-devtools-mcp) | 61k | Apache-2.0 | candidate |
| [gitleaks/gitleaks](https://github.com/gitleaks/gitleaks) | 32k | MIT | called when installed |
| [GoogleChrome/lighthouse](https://github.com/GoogleChrome/lighthouse) | 31k | Apache-2.0 | called (pinned 13.7.0) |
| [mobile-dev-inc/Maestro](https://github.com/mobile-dev-inc/Maestro) | 17k | Apache-2.0 | candidate |
| [webpro-nl/knip](https://github.com/webpro-nl/knip) | 13k | ISC | candidate |
| [dequelabs/axe-core](https://github.com/dequelabs/axe-core) | 8k (119M npm/wk) | MPL-2.0 | injected unmodified (pinned 4.14.1) |
| [harlan-zw/unlighthouse](https://github.com/harlan-zw/unlighthouse) | 5k | MIT | candidate |
| [pa11y/pa11y](https://github.com/pa11y/pa11y) | 5k | LGPL-3.0 | retired (axe-core direct is lighter) |
| [vercel-labs/web-interface-guidelines](https://github.com/vercel-labs/web-interface-guidelines) | 1.3k | MIT | fetched at run time for the agent review |
| [JustinBeckwith/linkinator](https://github.com/JustinBeckwith/linkinator) | 1.3k | MIT | candidate |
| [uxbyissa/ux-ui-audit](https://github.com/uxbyissa/ux-ui-audit) | 7 | MIT | **five probe scripts vendored** + reading-pass guide ([NOTICE](NOTICE)) |
| [rezaustin/rez-hub](https://github.com/rezaustin/rez-hub) `make audit` | — | — | screen-check, audit and scout ported and generalised |

Code is copied only from permissive licences, with attribution in [NOTICE](NOTICE); everything else is called as an
external tool.
