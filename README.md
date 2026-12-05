# fullybaked

*Formerly rez-audit.* One audit for web and mobile apps. Point it at a web app (a URL, or a repo it boots for you on sample data), an iOS
app on the Simulator, or an Android app on a device or emulator, and get one report: markdown for people, JSON for
tools, screenshots of every screen, and an exit code for CI.

It combines the best open-source checkers into one Bun CLI with **no required dependencies**. Chrome is driven over
the raw DevTools protocol; phones through Xcode's `simctl`, [idb](https://github.com/meta/idb) and `adb`; the other
tools install themselves at pinned versions into `~/.cache/fullybaked`; nothing is added to the app being audited.

## Audit your own app in 3 commands

You need [Bun](https://bun.sh), plus Google Chrome for a web app, Xcode for an iOS app, or `adb` for an
Android app ([Setup](#setup)).

```
git clone https://github.com/rezaustin/fullybaked && cd fullybaked
bun bin/fullybaked.js init myapp https://your-app.example     # or: init myapp ios / init myapp android
bun bin/fullybaked.js myapp.audit.js --quick                   # about a minute for a small site
```

The report is `audit-out/myapp/latest/report.md`. It also writes `report.json` and a screenshot of every screen.
Drop `--quick` for every theme, larger text sizes and Lighthouse. To have fullybaked boot your app from its repo,
sign in, list screens, or (on a phone) reach screens by deep link and taps, edit `myapp.audit.js` (see
[Config](#config)). Exit code 1 means a `fail` finding, so the same command works as a CI gate.

More ways to run it:

```
bun bin/fullybaked.js my-web-app.audit.js            # the whole thing
bun bin/fullybaked.js my-ios-app.audit.js --quick    # one appearance, default text size only
bun bin/fullybaked.js my-app.audit.js --deep         # plus an agent review (spends Claude tokens)
```

## What it checks

### Web apps

| Layer | Check | What it finds | From |
|---|---|---|---|
| deterministic | `tests` | the app's own test suite, in a clean environment | config |
| | `layout` | script errors, console errors, 5xx responses, sideways scroll, elements past the edge, text squeezed into a sliver — at every viewport × theme × text scale | built in |
| | `axe` | WCAG 2.0–2.2 A/AA violations and best practices on every screen × viewport × theme | axe-core |
| | `probes` | measured contrast (oklch-safe), tap targets under 24px (crediting labels and `::after` hit areas), controls with no accessible name, polluted names, competing primary buttons, placeholder-only labels, disabled submits, small text, emphasis inflation | ux-ui-audit |
| | `craft` | what axe and the probes miss: shape contrast under 3:1 (WCAG 1.4.11: dots, pips, rings, control edges, any CSS colour including `color-mix()`), status shown only by colour (1.4.1: a `late`/`error` item that adds no word, icon or label), text an ellipsis, clamp or clip actually cuts off (titles, buttons and tabs warn), and pinch-zoom blocked (1.4.4) as desktop, iPhone and Android each see it, since apps often add the block for one platform only | built in |
| | `focus` | real Tab key presses, then the focused element's ring: missing indicator (2.4.7), ring contrast under 3:1 (1.4.11), focusable `div`s with no role | ux-ui-audit |
| | `impeccable` | design anti-patterns on the rendered page (over the same CDP session) and in the source | impeccable |
| | `routes` | every visible same-origin link plus routes found in source: 5xx, 404, slow, PDFs served as HTML; links to other sites that 404; pages that answer HEAD differently from GET | built in |
| | `headers` | CSP (and unsafe-inline without nonces), nosniff, referrer, framing, HSTS, Permissions-Policy, cookie HttpOnly/SameSite/Secure; with `headers.urls`, production is the truth and the booted dev server's header findings drop to info | built in |
| | `source` | a static read of the front-end source for habits: native `confirm()`/`alert()`, `title=` hover tooltips, `role="button"` spans with no tabindex, click handlers on plain divs, zoom blocks, layout-property transitions, `outline: none`, files over 750 KB. One finding per habit, with a count and the first places | built in |
| | `secrets` | gitleaks over the source | gitleaks |
| | `lighthouse` | performance, accessibility, best practices, SEO, attached to the same signed-in Chrome | Lighthouse |
| | `flows` | everyday jobs walked like a person on a phone: real taps at each control's centre (an overlay in the way is caught), typing into the focused field, then an expectation. Per job: done or broken, taps and fields against a budget, the first visible response to each tap in ms, tapped controls under 44px, thumb reach of the finishing tap; `flows.json` and a shot per job | built in |
| reading pass | `copy` | error pages served as 200 (`Fatal error`, `Uncaught …Exception`, tracebacks, stack traces), screens that all show the same words (a redirect, sign-in wall or error page), leaked `undefined`/`NaN`/`[object Object]`, template leaks, lorem ipsum/TODO, doubled words, "1 items", ambiguous dates, clipped text, case drift, near-duplicate names across screens, dead-end empty states; every screen's words saved to `copy.txt` | ux-ui-audit LTR probe + built in |

### Mobile apps (iOS and Android)

Every screen × light/dark × text size (default and the largest accessibility size). Native, cross-platform
(React Native, Flutter, .NET MAUI) and web-view apps (Capacitor, Cordova, Ionic): on iOS, web content that idb's tree
dump can't see is read by hit-testing the screen, the way VoiceOver reaches it.

| Check | What it finds | Standard |
|---|---|---|
| `mobile-a11y` | controls with no accessible name (VoiceOver/TalkBack say only "button"), tap targets under 24×24 (fail) or under 44 pt / 48 dp (warn), fields named only by a hint, labels that read like file names (`ic_back`), unnamed images, look-alike controls, screens with no headings | WCAG 2.2 4.1.2, 2.5.8; Apple HIG; Material 3 |
| `mobile-layout` | at the largest text size: text pushed off the screen, text cut off with "…", overlapping text, controls that drop out of reach | WCAG 1.4.4; Dynamic Type; Android font scale |
| `mobile-contrast` | text contrast measured from the screenshot pixels under each text element, in light and dark | WCAG 1.4.3 |
| `mobile-copy` | the reading pass on every label; every screen's words saved to `copy.txt` | built in |
| `mobile-stability` | crashes and ANRs during the run, the app not running at the end, launch time (Android's own `TotalTime`) | Android vitals; Apple launch guidance |

Screens are reached by launching, deep links and steps (`{ tap: "Label" }` by accessibility label, scrolling to find
it; `{ type }`, `{ back }`, `{ wait }`). The run restores the device's appearance and text size when it ends.

The [`fullybaked-mobile` skill](plugin/skills/fullybaked-mobile/SKILL.md) covers what no tool can measure on a phone
(VoiceOver/TalkBack order and gestures, Reduce Motion, the keyboard covering fields, safe areas, rotation, offline,
permission prompts, store-review rules), and how to read the mobile report.

### Both

| Layer | Check | What it finds |
|---|---|---|
| agent | `agent-review` (`--deep`, or weekly with `agent.weekly`) Also scores each screen 1–5 (load, main action, feedback, consistency, beauty, and fit with `agent.taste` when given) and names the shorter path for any walkthrough over budget; scores of 2 or less become warnings. | `claude -p` looks at shrunken screenshots and reads the screens' words against a condensed review guide (from impeccable, Vercel's interface guidelines and ux-ui-audit's reading pass; the mobile checklist for apps) and the app's own design docs; only screens that changed since the last review; its findings join the report with evidence, plus a list of false positives ([cost](#agent-review-cost))|
| self-improving | `scout` (`--scout`, or weekly) | re-checks every tool's stars, last push, licence, npm downloads and latest version; searches GitHub per need, weighted by what the last report found; `--apply` bumps pins and lists candidates |

Noise control: an example that shows up on most screens (a nav label, a header line) is reported once as the
app's shared navigation ("fix it once"), not on every screen; an `info` lead seen on 3+ screens is one line; filled
tabs, segments, chips, cards and fills that don't stand out from their background don't count as competing primary
buttons; a collapsed or visually-hidden box isn't reported as clipped text. House-style rules go in `ignore` with a `why`.

Every finding is de-duplicated across screens, viewports, themes and text sizes (`home, tasks · phone · light+dark`),
carries a severity (**fail** · **warn** · **info**), a rule id, a screenshot link where it has one, and is marked 🆕
when it wasn't in the previous run; the report lists what was fixed since.

## Compared with the upstream tools

Measured with [`scripts/compare.js`](scripts/compare.js) on a production single-page web app (26 screens × phone/desktop × light/dark, Dec 5 2026). Each upstream tool ran on its own, the way its docs say to use it: axe-core on every screen × viewport × theme, the five ux-ui-audit probes, impeccable's detector over CDP, the Lighthouse CLI signed in, the app's own layout script, and its existing audit script's report from the same commit. fullybaked then ran on a fresh instance with the same commit and seed. A **unit** is one rule on one element (or one thing) at one viewport. **False positives** are judged the same way for every tool: the element is WCAG-exempt (disabled, inert, `aria-hidden`, not rendered, off-screen), an inline link (target-size exception), named by placeholder/title, or a Lighthouse audit of the local server's transport.

| Tool | Items reported | Distinct units | Repeats | False positives | Real units | Covered by fullybaked |
|---|--:|--:|--:|--:|--:|--:|
| axe-core | 9 | 3 | 6 | 0 | 3 | 3 (100%) |
| ux-ui-audit probes | 2,706 | 713 | 1,993 | 116 | 703 | 702 (99.9%) |
| impeccable detector | 75 | 12 | 63 | 0 | 12 | 12 (100%) |
| Lighthouse | 10 | 10 | 0 | 0 | 10 | 10 (100%) |
| the app's layout script | 0 | 0 | 0 | 0 | 0 | — (clean) |
| the app's audit script | 28 | 27 | 1 | 0 | 27 | 27 (100%) |
| **All upstream together** | **2,828** | 764 | 2,063 | 116 | **754** | — |
| **fullybaked** | **481** (160 fail/warn) | 756 | **0** across checks | **1**¹ | — | **753 / 754** |

- **Superset:** 753 of 754 real upstream units. The one left is a row inside a collapsible group the app remembers per browser: it was open in the upstream browser and shut in fullybaked's.²
- **One sixth of the reading:** 481 items instead of 2,828, because repeats across screens, viewports and themes merge into one finding, lead lists group per screen, and the same defect from two engines becomes one finding (axe + probe on the same element → axe's finding with the probe's measurement as evidence; impeccable's low-contrast/tiny-text/skipped-heading fold into the matching axe or probe finding; probe overflow into layout's).
- **False positives:** the 116 upstream ones are shown as `info` with the reason (`exempt: disabled`, `its label is the tap target`…), never as fail/warn. ¹ The one left was rendered in fullybaked's run and not in the upstream run (UI state), so it may be real.
- **23 findings no upstream tool produced:** a link to another site that answered 404 to link checkers, a form running past the right edge at 2× text, copy findings (plural templates, near-duplicate names, clipped text), cookie flags, and routes declared in source.

Re-run it on your own app: `bun scripts/compare.js my-app.audit.js [--layout-script=<clone>/scripts/check.js] [--baseline=<existing audit report.json>]`.

² The measurement's own limits: tools that boot their own copy see the same commit and seed but not the same process, and seeded data shows the day's date, so the matcher treats "Friday, December 4" and "Saturday, December 5" as the same text.

### Mobile

There's no single upstream tool to beat on phones: Apple's Accessibility Inspector and Google's Accessibility Scanner
are interactive apps you point at one screen at a time. fullybaked runs their core checks (names, target sizes,
contrast, text scaling) unattended on every screen × appearance × text size, adds layout-at-largest-text, copy,
crashes and launch time, and reads web-view content on iOS that a plain tree dump misses. Checked against the stock
Settings apps on iOS 27 and Android 17 and against a Capacitor app; `test/mobile.test.js` plants each defect and
confirms it's caught without a device.

## Setup

1. [Bun](https://bun.sh) ≥ 1.1.
2. `git clone https://github.com/rezaustin/fullybaked && cd fullybaked && bun bin/fullybaked.js install`
   installs every tool at a pinned version into `~/.cache/fullybaked`: axe-core and Lighthouse, gitleaks, and on a
   Mac with Xcode idb (idb_companion plus fb-idb in a private Python venv). Downloads are checked against pinned
   sha256 sums; nothing goes into Homebrew, pip --user or the app. Copies you already have are used instead. An
   audit that finds one missing fetches it itself.
3. For web apps: Google Chrome (or set `CHROME=/path/to/chrome`).
4. For iOS apps: Xcode with a Simulator runtime. (Intel Macs: `brew install facebook/fb/idb-companion`, since idb
   ships its companion for Apple silicon only.)
5. For Android apps: the Android SDK platform-tools (`adb`) and either a device with USB debugging or an emulator
   image (fullybaked boots it headless if nothing is connected). `ANDROID_HOME` is honoured.
6. Optional: the [impeccable](https://github.com/pbakaus/impeccable) skill at `~/.claude/skills/impeccable`
   (design check; skipped if absent), `gh auth login` (scout),
   Claude Code signed in (`--deep`).
7. `bun test` — the self-test boots a fixture web app with planted defects and runs the mobile checks on planted
   trees and screenshots.

No Node needed; everything runs under Bun.

## Usage

```
fullybaked [run] <config>        run every layer
    --quick                     first theme only, no larger text, no Lighthouse
    --deep                      plus the agent review
    --thorough                  the agent review at full-critique depth (Opus, full guides, whole docs, up to 100
                                findings, its own cache): a monthly deep pass next to the cheap weekly one
    --only=axe,probes           just these checks   (web: tests layout axe probes craft focus copy impeccable flows routes headers source secrets lighthouse;
                                                     mobile: mobile-a11y mobile-layout mobile-contrast mobile-copy mobile-stability)
    --skip=lighthouse           all but these
    --screens=home,tasks        just these screens
    --changed                   only screens the change since the last run touched (web): a screen whose name is in a
                                changed path or the diff; shared files (styles, layouts, the app shell) mean every screen
    --repo=/path                audit this source folder (a worktree, say) instead of the config's — read only
    --out=dir                   report folder (default ./audit-out/<name>)
    --scout [--apply]           also re-rank the toolset
    --fail-on=fail|warn|never   exit-code threshold (default fail)
fullybaked scout [config] [--apply]
fullybaked init <name> [url|ios|android]   write a starter <name>.audit.js
fullybaked tools                 the registry and what's installed
fullybaked install               install the pinned tools
fullybaked self-test
```

Output: `audit-out/<name>/<time>/` with `report.md`, `report.json`, `shots/`, `copy.txt`, Lighthouse JSON, and
`review.md` with `--deep`; `audit-out/<name>/latest` points at the newest. Exit 0 clean, 1 on any `fail`, 2 when the
run itself broke.

## Config

One file per app, `<name>.audit.js` (JS, so it can hold functions) or `.json`. A web app needs `url` or `boot`; a
mobile app needs `platform` and `app`. Examples: [`examples/web-app.audit.js`](examples/web-app.audit.js),
[`examples/ios-app.audit.js`](examples/ios-app.audit.js), [`examples/android-app.audit.js`](examples/android-app.audit.js);
`fullybaked init` writes a starter.

| Key | Default | Meaning |
|---|---|---|
| `name` | `"app"` | report title and output folder |
| `platform` | `"web"` | `"web"`, `"ios"` (Simulator) or `"android"` (device or emulator) |
| `app` | — | iOS: `{ ios: { bundleId, app: "path/App.app", device: "iPhone 17" } }`; Android: `{ android: { package, activity, apk, serial, avd } }` (all but the id optional) |
| `url` | — | web: audit an app that's already running |
| `source` | config folder | `{ git, ref }` (shallow clone kept fresh in the cache) or `{ path }`; becomes `{repo}` |
| `boot` | — | web: `{ seed: [[cmd…]], cmd: […], env: {}, health: "/", cleanEnv: true, portEnv: "PORT", timeoutMs }` — runs in an empty temp folder (`{work}`) with only `PATH`/`HOME` unless `cleanEnv: false`, on a free port (`{port}`) |
| `avoidPorts` | `[]` | ports never picked for a booted app (live services on this machine) |
| `signIn` | — | web: `{ url, check, wait, after: "js run after sign-in and before each flow (dismiss a welcome)" }` or `{ steps: async (page, base) => {} }` |
| `flows` | — | web: `[{ name, start: "#hash or /path", maxTaps, steps: [{ tap: "name", in: "container" }, { type: "text", into? }, { key: "Enter" }, { expect: { text } \| { js } \| { gone } }] }]` — run only on a booted app (they change data) unless `flowsOnUrl: true` |
| `flowViewports` | all | e.g. `["phone"]` |
| `flowBudget` | | `{ feedbackMs: 100, slowFeedbackMs: 400, stepMs: 1000, minTarget: 44 }` |
| `screens` | web `{ list: ["/"] }`, mobile the launch screen | web: `{ list }`, `{ discover: "js → paths or #hashes" }` or `{ crawl: N }`; mobile: `{ list: [{ name, open: "myapp://link", steps: [{ tap: "Label" }, { type: "text" }, { back: true }, { wait: 500 }] }] }` |
| `screenRoot` | body | web: selector for the visible screen (layout and copy look only inside it) |
| `viewports` | phone 393×852, desktop 1280×900 | web: `{ name, w, h, mobile, dpr }` |
| `themes` | `["light", "dark"]` | `prefers-color-scheme` on the web; the device appearance on mobile |
| `textScales` | `[1, 2]` | web: layout re-checked at each; `textScaleScript: s => "js"` for apps with their own text-size setting |
| `textSizes` | `["default", "largest"]` | mobile: Dynamic Type / font scale; `"largest-standard"` stops short of the accessibility sizes |
| `minTarget` | 44 (iOS) / 48 (Android) | mobile: the comfortable tap-target size behind the `warn` |
| `waitMs` | `500` | settle time after showing each screen |
| `sourceScan` | `{ scan: true }` | `{ dirs, bigFileKb }`: folders for the source scan (default `impeccable.source`, else public/src/app/…) |
| `focusTabs` | `4` | web: Tab presses per screen for the focus check |
| `tests` | — | `{ cmd, cwd, env }` |
| `routes` | | web: `{ extra: [], fromSource: [{ file, pattern }], skip: "regex", infoStatus: [{ status, path }], external: true, externalMax: 60, userAgent: "link-check" }` — `userAgent` is what links to other sites see (neutral by default) |
| `changed` | | `{ global: "regex" }`: files that touch every screen, for `--changed` (default: stylesheets, layout/app/main/index/theme files, package.json, lockfiles) |
| `headers` | | web: `{ urls: [] }` extra live URLs |
| `impeccable` | | web: `{ source: ["public"] }` dirs for the static scan |
| `lighthouse` | | web: `{ paths: ["/"], formFactors: ["mobile", "desktop"] }` |
| `agent` | | `{ context: "who uses it", docs: ["docs/design.md"], taste: ["one line per principle"], weekly: true }`, plus `model` (`"sonnet"`), `effort` (`"medium"`), `fallbackModel`, `budgetUsd` (3), `maxInputTokens` (120000), `maxEdge` (800), `desktopEvery` (4), `themes` (`"first"` or `"all"`), `guides` (`"digest"` or `"full"`), `incremental` (true), `maxAgeDays` (30), `docMaxTokens` (6000) — see [Agent review cost](#agent-review-cost) |
| `ignore` | `[]` | `[{ check, rule, where, text, why }]` regexes; matches become `info` (ignored); `why` is shown as "house style: …" |
| `severity` | `{}` | `{ "axe:region": "info" }` |
| `ignoreConsole` | `[]` | web: regexes for console errors to ignore |
| `needs` | `{}` | scout weight boosts, e.g. `{ mobile: 1 }` |
| `scoutWeekly` | `false` | run the scout when the last one is a week old |

Placeholders in `boot`, `tests` and `source`: `{repo}` `{work}` `{port}` `{bun}` `{home}`.

Seeding: put anything longer than one command in a script file in the app's repo and call it, so a failure shows
its own line numbers (a failing seed prints its exit code, stdout and stderr):

```js
source: { path: "../my-php-app" },
boot: {
  seed: [["php", "{repo}/scripts/seed-sample.php", "{work}/app.sqlite"]],   // or ["{bun}", "{repo}/scripts/seed.js"]
  cmd: ["php", "-S", "127.0.0.1:{port}", "-t", "{repo}/public"],
  env: { APP_DB: "{work}/app.sqlite" },
  health: "/",
},
headers: { urls: ["https://my-app.example/"] },   // production headers; the dev server's become info
```

## Agent review cost

**Depth.** The weekly review returns up to `agent.maxFindings` (40) findings and checks every screen against
`<rules>`: the lines of the app's own docs that state a rule ("never…", "one primary…", "don't…"), numbered and
sent whole even when a doc is cut to fit; a break comes back as kind `rule` with its R-number. `--thorough`
(override with `agent.thorough: {…}`) is the same review at full-critique depth for a monthly run.

`--deep` runs one `claude -p` on your Claude Code sign-in (no API key). It is kept cheap on purpose:

- **One message, one call.** Every shot goes in as an image block (after a `shot: <file>` line, so findings can
  cite it), with the guide, the app's docs, the findings and the copy as text, in a single stream-json message on
  stdin. The agent has no tools, so it reads no files: no round trips that re-send the growing context, and it sees
  every shot it is given (reading files one by one, it opened 5 of 53). Prompt caching is off for that call
  (`DISABLE_PROMPT_CACHING=1`): with one call and runs a week apart, a cache write only adds to the price.
- **Bare run.** No tools (`--tools ""`), no MCP servers, plugins, skills or user settings
  (`--strict-mcp-config`, `--disable-slash-commands`, `--setting-sources project`,
  `--exclude-dynamic-system-prompt-sections`). On a machine with many connectors that is ~6.6k tokens of
  overhead instead of ~53k. (`--bare` would be leaner still but needs an API key.)
- **Sonnet at medium effort**, a `--max-budget-usd` cap, an optional `--fallback-model`.
- **Fewer, smaller pictures.** The first theme of every screen and viewport (on iOS/Android, of every text size); another theme only where a finding
  names it; text-scale shots that show a problem. Shrunk to JPEG with the long edge at most 800 px in the same
  headless Chrome (desktop 1280×900 is ~1,536 tokens, 800×563 is ~600; a 393×852 phone shot ~394). Text stays
  legible at 800 px, and every word is sent as text too.
- **Desktop when it adds something.** On the web, the first viewport (phone) always; the others (desktop) for a
  screen only when a failing check names that viewport alone on at most 3 screens, when its shot is new or changed
  since the agent last saw it, or in every 4th full review (`desktopEvery`). Desktop warnings that cover nearly every
  screen wait for that full look.
- **Only what changed.** Each shot gets a 256-bit fingerprint and each screen's words a hash
  (`audit-out/<name>/agent-cache.json`). The next run reviews only new or changed screens and carries the other
  findings forward, marked "carried from". Nothing changed: no call at all. A full review at least every 30 days,
  when the guide, docs, model or prompt change, or with `FULLYBAKED_AGENT_FULL=1`.
- **Less to read.** A condensed guide (`vendor/agent-guide.md`) instead of ~25k tokens of source guides
  (`guides: "full"` brings them back); only the findings and copy of the screens under review; each app doc cut to
  6k tokens; the docs copied in, so the agent gets no access to the repo.
- **Estimated first.** [tokenx](https://github.com/johannschopplich/tokenx) (vendored) and the image formula estimate
  the input; over `maxInputTokens`, shots are left out (other themes, then desktop, then screens) and picked up next run.
- **Answers once.** `--json-schema` returns the review as JSON; `review.md` is rendered from it. The caps (12
  findings, 8 false positives, 5 things that work) are applied after, not in the schema: a schema miss costs a second
  call. Each run appends tokens, cost and turns to `audit-out/<name>/agent-usage.jsonl` and the report's note.

Measured on a 26-screen staff web app (26 screens × phone/desktop × light/dark; same inputs, measured with
[ccusage](https://github.com/ccusage/ccusage)):

| | first version | Read loop | repeat run, nothing changed |
|---|--:|--:|--:|
| model | Opus (default) | Sonnet, medium | — |
| tokens (input + cache + output) | 1,943,383 | 108,414 | 0 |
| cost at API prices | $1.64 | $0.21 | $0 |
| time | 3 min 59 s | 48 s | 2 s |
| findings | 31 + 15 info | 11 + 5 info (capped at 12) | carried |

Then the one-message review, on the same app's audit output (Sonnet, medium; three runs of the Read loop, cost as
`claude -p` reports it):

| | Read loop (3 runs) | one message, first full review | later full review | nothing changed |
|---|--:|--:|--:|--:|
| shots sent / seen | 53 / 5–6 | 53 / 53 | 34 / 34 (7 of 26 desktop) | — |
| app docs read | 0 of 3 | 3 of 3 | 3 of 3 | — |
| API calls | 10–11 turns | 1 | 1 | 0 |
| tokens in / out | 61–94k / 5.1–9.2k | 67.8k / 3.7k | 53.8k / 3.5k | 0 |
| cost | $0.14–0.23 | $0.17 | $0.14 | $0 |
| time | 34–52 s | 25 s | 25 s | 2 s |

## For agents (Claude Code)

`plugin/` is a Claude Code plugin with two skills (`fullybaked` for running and reading any audit,
`fullybaked-mobile` for phone apps and the manual checks tools can't do) and an `/audit` slash command. This repo is
also a plugin marketplace:

```
claude plugin marketplace add rezaustin/fullybaked
claude plugin install fullybaked@fullybaked
```

Then `/audit` (or `/audit my-app.audit.js --quick`) runs it in the background and replies with the totals, what's
new, and the five fixes to do first.

## The toolset re-evaluates itself

[`registry/tools.json`](registry/tools.json) lists the needs (a11y, design, ux, copy, layout, perf, links, security,
code, mobile, guidelines) and every tool as `active`, `optional`, `candidate` or `retired`, with its licence. The
scout weights each need by the config's `needs` and by how many findings the last report had in it, re-checks each
tool's health, searches GitHub per need (500+ stars, pushed in the last 180 days), and notes each candidate's licence
— permissive ones can be borrowed with attribution (add them to NOTICE), others only called. Wiring a candidate in
is a normal change: a check in `src/audit.js`, status `active`.

## Credits

| Tool | Stars (Dec 5 2026) | Licence | How fullybaked uses it |
|---|--:|---|---|
| [pbakaus/impeccable](https://github.com/pbakaus/impeccable) | 122k | Apache-2.0 | called (its detector binary) |
| [microsoft/playwright](https://github.com/microsoft/playwright) | 102k | Apache-2.0 | candidate (not used; raw CDP instead) |
| [ChromeDevTools/chrome-devtools-mcp](https://github.com/ChromeDevTools/chrome-devtools-mcp) | 61k | Apache-2.0 | candidate |
| [meta/idb](https://github.com/meta/idb) | 5k | MIT | called (pinned 1.8.0): the iOS Simulator's accessibility tree, taps, swipes |
| [Android SDK platform-tools](https://developer.android.com/tools/releases/platform-tools) (adb, uiautomator) | — | Apache-2.0 | called: the Android tree, screenshots, dark theme, font scale, launch timing |
| Xcode `simctl` | — | Apple | called: Simulator install, launch, links, screenshots, appearance, Dynamic Type |
| [gitleaks/gitleaks](https://github.com/gitleaks/gitleaks) | 32k | MIT | called (pinned 8.30.1) |
| [GoogleChrome/lighthouse](https://github.com/GoogleChrome/lighthouse) | 31k | Apache-2.0 | called (pinned 13.7.0) |
| [mobile-dev-inc/Maestro](https://github.com/mobile-dev-inc/Maestro) | 17k | Apache-2.0 | candidate (scripted flows; needs Java) |
| [webpro-nl/knip](https://github.com/webpro-nl/knip) | 13k | ISC | candidate |
| [dequelabs/axe-core](https://github.com/dequelabs/axe-core) | 8k (119M npm/wk) | MPL-2.0 | injected unmodified (pinned 4.14.1) |
| [harlan-zw/unlighthouse](https://github.com/harlan-zw/unlighthouse) | 5k | MIT | candidate |
| [pa11y/pa11y](https://github.com/pa11y/pa11y) | 5k | LGPL-3.0 | retired (axe-core direct is lighter) |
| [vercel-labs/web-interface-guidelines](https://github.com/vercel-labs/web-interface-guidelines) | 1.3k | MIT | paraphrased in `vendor/agent-guide.md`; fetched in full with `guides: "full"` |
| [johannschopplich/tokenx](https://github.com/johannschopplich/tokenx) | 191 (2.3M npm/wk) | MIT | **vendored** (`vendor/tokenx`, 9 kB) for the agent review's token estimate |
| [JustinBeckwith/linkinator](https://github.com/JustinBeckwith/linkinator) | 1.3k | MIT | retired: its external-link job is built into `routes` |
| [uxbyissa/ux-ui-audit](https://github.com/uxbyissa/ux-ui-audit) | 7 | MIT | **five probe scripts vendored** + reading-pass guide ([NOTICE](NOTICE)) |

Code is copied only from permissive licences, with attribution in [NOTICE](NOTICE); everything else is called as an
external tool.
