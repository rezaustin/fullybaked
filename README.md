# rez-audit

One audit for any web app. Point it at an app (a URL, or a repo it boots for you on sample data), get one report:
markdown for people, JSON for tools, screenshots of every screen, and an exit code for CI.

It combines the best parts of the tools we tried for Rez Hub into one Bun CLI with **no required dependencies** —
Chrome is driven over the raw DevTools protocol, optional tools install themselves at pinned versions into
`~/.cache/rez-audit`, and nothing is added to the app being audited.

## Audit your own app in 3 commands

You need [Bun](https://bun.sh) and Google Chrome.

```
git clone https://github.com/rezaustin/rez-audit && cd rez-audit
bun bin/rez-audit.js init myapp https://your-app.example     # writes myapp.audit.js
bun bin/rez-audit.js myapp.audit.js --quick                   # about a minute for a small site
```

The report is `audit-out/myapp/latest/report.md`. It also writes `report.json` and a screenshot of every screen.
Drop `--quick` for every theme, larger text sizes and Lighthouse. To have rez-audit boot your app from its repo,
sign in, or list screens, edit `myapp.audit.js` (see [Config](#config)). Exit code 1 means a `fail` finding, so the
same command works as a CI gate.

The config Rez Hub uses, as a fuller example:

```
bun bin/rez-audit.js examples/rez-hub.audit.js          # the whole thing
bun bin/rez-audit.js examples/rez-hub.audit.js --quick  # one theme, no larger text, no Lighthouse
bun bin/rez-audit.js examples/rez-hub.audit.js --deep   # plus an agent review (spends Claude tokens)
```

Latest Rez Hub report: [`docs/rez-hub-sample-report.md`](docs/rez-hub-sample-report.md); screenshots, `report.json` and `copy.txt` in the [latest release](../../releases/latest). How it measures up against every upstream tool run on its own: [Compared with the upstream tools](#compared-with-the-upstream-tools).

## What it checks

| Layer | Check | What it finds | From |
|---|---|---|---|
| deterministic | `tests` | the app's own test suite, in a clean environment | config |
| | `layout` | script errors, console errors, 5xx responses, sideways scroll, elements past the edge, text squeezed into a sliver — at every viewport × theme × text scale | Rez Hub screen-check |
| | `axe` | WCAG 2.0–2.2 A/AA violations on every screen × viewport × theme | axe-core |
| | `probes` | measured contrast (oklch-safe canvas parse), tap targets under 24px, controls with no accessible name, polluted names, competing primary buttons, placeholder-only labels, disabled submits, small text, emphasis inflation | ux-ui-audit |
| | `focus` | real Tab key presses, then the focused element's ring: missing indicator (2.4.7), ring contrast under 3:1 (1.4.11), focusable `div`s with no role | ux-ui-audit |
| | `impeccable` | design anti-patterns on the rendered page (over the same CDP session) and in the source | impeccable |
| | `routes` | every same-origin link seen plus routes found in source: 5xx, 404, slow, PDFs served as HTML; links to other sites that 404 | built in (linkinator's job) |
| | `headers` | CSP (and unsafe-inline without nonces), nosniff, referrer, framing, HSTS, Permissions-Policy, cookie HttpOnly/SameSite/Secure | built in |
| | `secrets` | gitleaks over the source, when installed | gitleaks |
| | `lighthouse` | performance, accessibility, best practices, SEO, attached to the same signed-in Chrome | Lighthouse |
| reading pass | `copy` | leaked `undefined`/`NaN`/`[object Object]`, template leaks, lorem ipsum/TODO, doubled words, "1 items", ambiguous dates, clipped text, case drift, near-duplicate names across screens, dead-end empty states; every screen's words saved to `copy.txt` | ux-ui-audit LTR probe + built in |
| agent | `agent-review` (`--deep`) | `claude -p` looks at shrunken screenshots and reads the screens' words against a condensed review guide (from impeccable, Vercel's interface guidelines and ux-ui-audit's reading pass) and the app's own design docs; only screens that changed since the last review; its findings join the report with evidence, plus a list of false positives ([cost](#agent-review-cost)) | Claude Code |
| self-improving | `scout` (`--scout`, or weekly) | re-checks every tool's stars, last push, licence, npm downloads and latest version; searches GitHub per need, weighted by what the last report found; `--apply` bumps pins and lists candidates | Rez Hub audit-scout |

Every finding is de-duplicated across screens, viewports and themes (`home, tasks · phone · light+dark`), carries a
severity (**fail** · **warn** · **info**), a rule id, a screenshot link where it has one, and is marked 🆕 when it
wasn't in the previous run; the report lists what was fixed since.

## Compared with the upstream tools

Measured with [`scripts/compare.js`](scripts/compare.js) on a Rez Hub sample (commit `3dab874`, 26 screens × phone/desktop × light/dark, Dec 5 2026). Each upstream tool ran on its own, the way its docs say to use it: axe-core on every screen × viewport × theme, the five ux-ui-audit probes, impeccable's detector over CDP, the Lighthouse CLI signed in, Rez Hub's own `screen-check.js`, and `make audit`'s report from the same commit. rez-audit then ran on a fresh instance with the same commit and seed. A **unit** is one rule on one element (or one thing) at one viewport. **False positives** are judged the same way for every tool: the element is WCAG-exempt (disabled, inert, `aria-hidden`, not rendered, off-screen), an inline link (target-size exception), named by placeholder/title, or a Lighthouse audit of the local server's transport.

| Tool | Items reported | Distinct units | Repeats | False positives | Real units | Covered by rez-audit |
|---|--:|--:|--:|--:|--:|--:|
| axe-core | 9 | 3 | 6 | 0 | 3 | 3 (100%) |
| ux-ui-audit probes | 2,706 | 713 | 1,993 | 116 | 703 | 702 (99.9%) |
| impeccable detector | 75 | 12 | 63 | 0 | 12 | 12 (100%) |
| Lighthouse | 10 | 10 | 0 | 0 | 10 | 10 (100%) |
| screen-check | 0 | 0 | 0 | 0 | 0 | — (clean) |
| `make audit` | 28 | 27 | 1 | 0 | 27 | 27 (100%) |
| **All upstream together** | **2,828** | 764 | 2,063 | 116 | **754** | — |
| **rez-audit** | **481** (160 fail/warn) | 756 | **0** across checks | **1**¹ | — | **753 / 754** |

- **Superset:** 753 of 754 real upstream units. The one left is a row inside a collapsible group that the Hub remembers per browser: it was open in the upstream browser and shut in rez-audit's.²
- **One sixth of the reading:** 481 items instead of 2,828, because repeats across screens, viewports and themes merge into one finding (`home, tasks · phone+desktop · light+dark`), lead lists group per screen, and the same defect from two engines becomes one finding (axe + probe on the same element → axe's finding with the probe's measurement as evidence; impeccable's low-contrast/tiny-text/skipped-heading fold into the matching axe or probe finding; probe overflow into layout's).
- **False positives:** the 116 upstream ones are shown as `info` with the reason (`exempt: disabled`, `inline link: exempt`…), never as fail/warn. ¹ The one left was rendered in rez-audit's run and not in the upstream run (UI state), so it may be real.
- **23 findings no upstream tool produced:** an external link that 404s (`nativity.rezaustin.com`, linked from home), layout past the right edge at 2× text on Reports, copy findings (plural templates, near-duplicate names, clipped text), cookie flags, and routes declared in source.

Full output: [`docs/comparison-rez-hub.md`](docs/comparison-rez-hub.md). The Rez Hub report: [`docs/rez-hub-sample-report.md`](docs/rez-hub-sample-report.md), with screenshots, `report.json` and `copy.txt` in the [latest release](../../releases/latest). Re-run it: `bun scripts/compare.js examples/rez-hub.audit.js --app-clone=<clean clone> --make-audit=<its audit-out/…/report.json>`.

² The measurement's own limits: tools that boot their own copy (`screen-check`, `make audit`) see the same commit and seed but not the same process, and seeded data shows the day's date, so the matcher treats "Friday, December 4" and "Saturday, December 5" as the same text.

### What rez-audit does that `make audit` doesn't

Any app from a config file (boot from git or a path, or a URL; sign-in; discovered, listed or crawled screens). Every ux-ui-audit probe signal, with focus rings measured after real Tab presses. A copy reading pass plus `copy.txt` for the agent. axe best-practice rules. Per-audit Lighthouse findings. Cookie flags, CSP `object-src`, Permissions-Policy. External link checking. gitleaks when installed. Layout at every theme too, with past-edge detection. Cross-engine merging and WCAG-exemption handling, so findings aren't counted twice or raised on disabled/hidden elements. New/fixed since the last run. Severity overrides and ignores per app. A scout that checks licences. A Claude Code plugin with `/audit`. A self-test against planted defects, and the comparison harness above.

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
| `routes` | | `{ extra: [], fromSource: [{ file, pattern }], skip: "regex", infoStatus: [{ status, path }], external: true, externalMax: 60 }` — `external: false` stops the HEAD/GET check of links to other sites |
| `headers` | | `{ urls: [] }` extra live URLs |
| `impeccable` | | `{ source: ["public"] }` dirs for the static scan |
| `lighthouse` | | `{ paths: ["/"], formFactors: ["mobile", "desktop"] }` |
| `agent` | | `{ context: "who uses it", docs: ["docs/design.md"] }`, plus `model` (`"sonnet"`), `effort` (`"medium"`), `fallbackModel`, `budgetUsd` (3), `maxInputTokens` (120000), `maxEdge` (1000), `themes` (`"first"` or `"all"`), `guides` (`"digest"` or `"full"`), `incremental` (true), `maxAgeDays` (30), `docMaxTokens` (6000) — see [Agent review cost](#agent-review-cost) |
| `ignore` | `[]` | `[{ check, rule, where, text }]` regexes; matches become `info` (ignored) |
| `severity` | `{}` | `{ "axe:region": "info" }` |
| `ignoreConsole` | `[]` | regexes for console errors to ignore |
| `needs` | `{}` | scout weight boosts, e.g. `{ mobile: 1 }` |
| `scoutWeekly` | `false` | run the scout when the last one is a week old |

Placeholders in `boot`, `tests` and `source`: `{repo}` `{work}` `{port}` `{bun}` `{home}`.

## Agent review cost

`--deep` runs one `claude -p` on your Claude Code sign-in (no API key). It is kept cheap on purpose:

- **Bare run.** Only the Read and Grep tools; no MCP servers, plugins, skills or user settings
  (`--tools`, `--strict-mcp-config`, `--disable-slash-commands`, `--setting-sources project`,
  `--exclude-dynamic-system-prompt-sections`). On a machine with many connectors that is ~6.6k tokens of
  overhead per turn instead of ~53k. (`--bare` would be leaner still but needs an API key.)
- **Sonnet at medium effort**, a `--max-budget-usd` cap, an optional `--fallback-model`.
- **Fewer, smaller pictures.** The first theme of every screen and viewport; another theme only where a finding
  names it; text-scale shots that show a problem. Shrunk to JPEG with the long edge at most 1000 px in the same
  headless Chrome (desktop 1280×900 is ~1,536 tokens, 1000×703 is ~938).
- **Only what changed.** Each shot gets a 256-bit fingerprint and each screen's words a hash
  (`audit-out/<name>/agent-cache.json`). The next run reviews only new or changed screens and carries the other
  findings forward, marked "carried from". Nothing changed: no call at all. A full review at least every 30 days,
  when the guide, docs, model or prompt change, or with `FULLYBAKED_AGENT_FULL=1`.
- **Less to read.** A condensed guide (`vendor/agent-guide.md`) instead of ~25k tokens of source guides
  (`guides: "full"` brings them back); only the findings and copy of the screens under review; each app doc cut to
  6k tokens; the docs copied in, so the agent gets no access to the repo.
- **Estimated first.** [tokenx](https://github.com/johannschopplich/tokenx) (vendored) and the image formula estimate
  the input; over `maxInputTokens`, shots are left out (other themes, then desktop, then screens) and picked up next run.
- **Answers once.** `--json-schema` returns the review as JSON (at most 12 findings, terse); `review.md` is rendered
  from it. Each run appends tokens, cost and turns to `audit-out/<name>/agent-usage.jsonl` and the report's note.

Measured on Rez Hub's Dec 5 run (26 screens × phone/desktop × light/dark, same inputs, measured with
[ccusage](https://github.com/ccusage/ccusage)):

| | before | after | repeat run, nothing changed |
|---|--:|--:|--:|
| model | Opus (default) | Sonnet, medium | — |
| tokens (input + cache + output) | 1,943,383 | 108,414 | 0 |
| cost at API prices | $1.64 | $0.21 | $0 |
| time | 3 min 59 s | 48 s | 2 s |
| findings | 31 + 15 info | 11 + 5 info (capped at 12) | carried |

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
| [vercel-labs/web-interface-guidelines](https://github.com/vercel-labs/web-interface-guidelines) | 1.3k | MIT | paraphrased in `vendor/agent-guide.md`; fetched in full with `guides: "full"` |
| [johannschopplich/tokenx](https://github.com/johannschopplich/tokenx) | 191 (2.3M npm/wk) | MIT | **vendored** (`vendor/tokenx`, 9 kB) for the agent review's token estimate |
| [JustinBeckwith/linkinator](https://github.com/JustinBeckwith/linkinator) | 1.3k | MIT | retired: its external-link job is built into `routes` |
| [uxbyissa/ux-ui-audit](https://github.com/uxbyissa/ux-ui-audit) | 7 | MIT | **five probe scripts vendored** + reading-pass guide ([NOTICE](NOTICE)) |
| [rezaustin/rez-hub](https://github.com/rezaustin/rez-hub) `make audit` | — | — | screen-check, audit and scout ported and generalised |

Code is copied only from permissive licences, with attribution in [NOTICE](NOTICE); everything else is called as an
external tool.
