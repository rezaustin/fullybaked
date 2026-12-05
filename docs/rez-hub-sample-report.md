# Rez Hub audit · 2026-12-05 06-17-57

Commit `3dab874` · rez-audit 0.1.0 · 26 screens × phone/desktop × light/dark · text 1/2×

**10 fail · 150 warn · 321 info across 11 checks (4 pass, 4 warn, 2 fail, 1 skipped)**

| Check | Result | Fail | Warn | Info | Note |
|---|---|--:|--:|--:|---|
| Test suite | pass | 0 | 0 | 0 | 1075 pass, 0 fail |
| Secrets in source (gitleaks) | skip | 0 | 0 | 0 | gitleaks not installed (brew install gitleaks) |
| Layout & errors (every viewport × text scale) | fail | 2 | 0 | 0 | 26 screens × 2 viewports × 2 themes, text 1/2× |
| Accessibility (axe-core, WCAG 2.2 AA) | pass | 0 | 0 | 3 | 26 screens × 2 viewports × 2 themes |
| Measured UX probes (ux-ui-audit) | fail | 8 | 117 | 241 | 26 screens × 2 viewports × 2 themes |
| Keyboard focus (real Tab presses) | pass | 0 | 0 | 0 | 4 Tab presses per screen |
| Copy & reading pass | warn | 0 | 5 | 68 | 26 screens read → copy.txt |
| Design anti-patterns (impeccable) | warn | 0 | 18 | 0 |  |
| Links, routes and files | warn | 0 | 4 | 5 | 16 routes, 3 external links |
| Security headers & cookies | pass | 0 | 0 | 2 |  |
| Lighthouse (performance, a11y, best practices) | warn | 0 | 6 | 2 | mobile performance 68, mobile accessibility 100, mobile best-practices 100, mobile seo 82, desktop performance 98, desktop accessibility 100, desktop best-practices 100, desktop seo 82 |

## Layout & errors (every viewport × text scale)

- **fail** · reports · phone 2× text · light · `past-right-edge` — <form#nbAddForm > input.txurl> runs 33px past the right edge · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/reports-phone-2x.png)
- **fail** · reports · phone 2× text · light · `past-right-edge` — <form#nbAddForm > select.txurl> runs 150px past the right edge · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/reports-phone-2x.png)

## Accessibility (axe-core, WCAG 2.2 AA)

- **info** · meeting, meetings · phone · light+dark · `heading-order` — [best practice] Heading levels should only increase by one (moderate; 1 element, e.g. `.nb-ed.outline[data-sec="notes"] > h3:nth-child(1)`) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/meeting-phone-light.png)
  - Heading order invalid
- **info** · rota · desktop · light+dark · `empty-table-header` — [best practice] Table header text should not be empty (minor; 1 element, e.g. `th:nth-child(8)`) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/rota-desktop-light.png)
  - Element does not have text that is visible to screen readers
- **info** · meetings, meeting · desktop · light+dark · `heading-order` — [best practice] Heading levels should only increase by one (moderate; 1 element, e.g. `.nb-ed.outline[data-sec="notes"] > h3:nth-child(1)`) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/meetings-desktop-light.png)
  - Heading order invalid

## Measured UX probes (ux-ui-audit)

- **fail** · rota · phone · light+dark · `target-size-2.5.8` — tap target 20 x 20px, under 24×24 — input "(no text)" (`input#prPast`) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/rota-phone-light.png)
- **fail** · meeting, meetings · phone · light+dark · `target-size-2.5.8` — tap target 108 x 21px, under 24×24 — a "Parish on track ›" (`article#nbDoc > div.nb-seed > a.link`) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/meeting-phone-light.png)
- **fail** · tasks · phone · light+dark · `target-size-2.5.8` — tap target 178 x 19px, under 24×24 — span "Sermon prep, Proper 23" (`div.rows > div.row > span.grow > span.tk-open`) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/tasks-phone-light.png)
- **fail** · settings · phone · light+dark · `target-size-2.5.8` — tap target 71 x 19px, under 24×24 — a "Preview ›" (`div#weekBriefMore > span > a.link`) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/settings-phone-light.png)
- **fail** · settings · phone · light+dark · `target-size-2.5.8` — tap target 20 x 20px, under 24×24 — input "(no text)" (`input#fbShot`) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/settings-phone-light.png)
- **fail** · reports · phone · light+dark · `target-size-2.5.8` — tap target 20 x 20px, under 24×24 — input "(no text)" (`form#nbAddForm > label.small > input`) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/reports-phone-light.png)
- **fail** · reports · phone · light+dark · `name-4.1.2` — input[checkbox] has no accessible name (`form#nbAddForm > label.small > input`) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/reports-phone-light.png)
- **fail** · reports · desktop · light+dark · `name-4.1.2` — input[checkbox] has no accessible name (`form#nbAddForm > label.small > input`) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/reports-desktop-light.png)
- **warn** · home · phone · light · `small-text` — text under 12px (11px): "My work" (+7 more: "Saturday, December 5 · Week of"; "Next"; "Your Sunday · Dec 6"; …) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/home-phone-light.png)
- **warn** · home · phone · light · `competing-primaries` — controls styled as primary compete: "Sunday", "Show me around" · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/home-phone-light.png)
- **warn** · sunday · phone · light · `small-text` — text under 12px (11px): "My work" (+7 more: "Sunday, December 6, 2026 · Yea"; "/3"; "Documents"; …) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/sunday-phone-light.png)
- **warn** · sunday · phone · light · `competing-primaries` — controls styled as primary compete: "Get ready", "0/3 Documents , 0 of 3 ready", "– Roles , not in yet", "0 On slides , no announcements y" · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/sunday-phone-light.png)
- **warn** · runthrough · phone · light · `small-text` — text under 12px (11px): "My work" (+7 more: "Sunday 7:45 · Advent 2 · led b"; "No plan yet"; "Who's here"; …) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/runthrough-phone-light.png)
- **warn** · attendance · phone · light · `small-text` — text under 12px (11px): "My work" (+7 more: "Desk"; ", 3 due today or overdue, 3 ne"; "Sunday"; …) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/attendance-phone-light.png)
- **warn** · attendance · phone · light · `competing-primaries` — controls styled as primary compete: "9:00 in the pews", "9:00 Kids Chapel", "Nursery", "Kids class" · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/attendance-phone-light.png)
- **warn** · calendar · phone · light · `small-text` — text under 12px (11px): "My work" (+7 more: "Dec 5 – Dec 11 · the next 7 da"; "Book me"; "Promote"; …) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/calendar-phone-light.png)
- **warn** · calendar, hevent, series · phone · light · `competing-primaries` — controls styled as primary compete: "Week", "Month", "7:45 AM Run-through, led by the ", "9 AM Holy Eucharist + Kids Chape" · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/calendar-phone-light.png)
- **warn** · projects · phone · light · `small-text` — text under 12px (11px): "My work" (+7 more: "Saturday, December 5"; "Weekly · Dec 6"; "Weekly"; …) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/projects-phone-light.png)
- **warn** · projects · phone · light · `competing-primaries` — controls styled as primary compete: "+ New goal", "All 0", "+ Area", "WEEKLY · DEC 6 Weekly Sunday, Ad" · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/projects-phone-light.png)
- **warn** · hevent · phone · light · `small-text` — text under 12px (11px): "My work" (+7 more: "Dec 5 – Dec 11 · the next 7 da"; "Book me"; "Promote"; …) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/hevent-phone-light.png)
- **warn** · form · phone · light · `small-text` — text under 12px (11px): "My work" (+7 more: "Form"; "Desk"; ", 3 due today or overdue, 3 ne"; …) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/form-phone-light.png)
- **warn** · formans · phone · light · `small-text` — text under 12px (11px): "My work" (+7 more: "Answers"; "Desk"; ", 3 due today or overdue, 3 ne"; …) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/formans-phone-light.png)
- **warn** · serving · phone · light · `small-text` — text under 12px (11px): "My work" (+7 more: "Volunteer form · Planning Cent"; "Desk"; ", 3 due today or overdue, 3 ne"; …) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/serving-phone-light.png)
- **warn** · serving · phone · light · `competing-primaries` — controls styled as primary compete: "Needs you (0)", "All (0)" · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/serving-phone-light.png)
- **warn** · promote · phone · light · `small-text` — text under 12px (11px): "My work" (+7 more: "Communications"; "Desk"; ", 3 due today or overdue, 3 ne"; …) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/promote-phone-light.png)
- **warn** · expenses · phone · light · `small-text` — text under 12px (11px): "My work" (+7 more: "Check requests and expense rep"; "Desk"; ", 3 due today or overdue, 3 ne"; …) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/expenses-phone-light.png)
- **warn** · series · phone · light · `small-text` — text under 12px (11px): "My work" (+7 more: "Dec 5 – Dec 11 · the next 7 da"; "Book me"; "Promote"; …) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/series-phone-light.png)
- **warn** · rota · phone · light · `small-text` — text under 12px (11px): "My work" (+7 more: "Desk"; ", 3 due today or overdue, 3 ne"; "Sunday"; …) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/rota-phone-light.png)
- **warn** · nativity · phone · light · `small-text` — text under 12px (11px): "My work" (+7 more: "Desk"; ", 3 due today or overdue, 3 ne"; "Sunday"; …) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/nativity-phone-light.png)
- **warn** · templates · phone · light · `small-text` — text under 12px (11px): "My work" (+7 more: "Desk"; ", 3 due today or overdue, 3 ne"; "Sunday"; …) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/templates-phone-light.png)
- **warn** · meetings · phone · light · `small-text` — text under 12px (11px): "My work" (+7 more: "Desk"; ", 3 due today or overdue, 3 ne"; "Sunday"; …) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/meetings-phone-light.png)
- **warn** · meeting, meetings · phone · light+dark · `past-right-edge` — <article#nbDoc > div.nb-bar > details.nb-menu-wrap > div.nb-menu> ends at 557px, past the viewport · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/meeting-phone-light.png)
- **warn** · meeting, meetings · phone · light+dark · `past-right-edge` — <div.nb-bar > details.nb-menu-wrap > div.nb-menu > div.phone> ends at 550px, past the viewport · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/meeting-phone-light.png)
- **warn** · meeting, meetings · phone · light+dark · `past-right-edge` — <details.nb-menu-wrap > div.nb-menu > div.phone > button> ends at 417px, past the viewport · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/meeting-phone-light.png)
- **warn** · meeting, meetings · phone · light+dark · `past-right-edge` — <div.nb-menu > div.phone > button > b> ends at 412px, past the viewport · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/meeting-phone-light.png)
- **warn** · meeting · phone · light · `small-text` — text under 12px (11px): "My work" (+7 more: "⌥⇧↑"; "Desk"; ", 3 due today or overdue, 3 ne"; …) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/meeting-phone-light.png)
- **warn** · team · phone · light · `small-text` — text under 12px (11px): "My work" (+6 more: "Handed to you"; "Today"; "Rita"; …) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/team-phone-light.png)
- **warn** · tasks · phone · light · `small-text` — text under 12px (11px): "My work" (+7 more: "Saturday, December 5"; "Focus (2)"; "Late (2)"; …) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/tasks-phone-light.png)
- **warn** · tasks · phone · light · `competing-primaries` — controls styled as primary compete: "Add a task", "Add" · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/tasks-phone-light.png)
- **warn** · review · phone · light · `small-text` — text under 12px (11px): "My work" (+6 more: "Staff"; "Not started"; "Desk"; …) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/review-phone-light.png)
- **warn** · review · phone · light · `competing-primaries` — controls styled as primary compete: "Feedback", "", "Open 2026 reviews" · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/review-phone-light.png)
- **warn** · person · phone · light · `small-text` — text under 12px (11px): "My work" (+7 more: "Desk"; ", 3 due today or overdue, 3 ne"; "Sunday"; …) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/person-phone-light.png)
- **warn** · rita · phone · light · `small-text` — text under 12px (11px): "My work" (+7 more: "Saturday, December 5 · Week of"; "Next"; "Your Sunday · Dec 6"; …) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/rita-phone-light.png)
- **warn** · settings · phone · light+dark · `polluted-name` — accessible name swallows its options: "Your day by email Off 6 AM · Email 7:30 AM · Email" · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/settings-phone-light.png)
- **warn** · settings · phone · light+dark · `polluted-name` — accessible name swallows its options: "Monday brief Your week by email, Mondays at 7 AM On Off" · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/settings-phone-light.png)
- **warn** · settings · phone · light+dark · `polluted-name` — accessible name swallows its options: "Email alerts Your choice is saved now; emails start once the" · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/settings-phone-light.png)
- **warn** · settings · phone · light+dark · `polluted-name` — accessible name swallows its options: "Text size On all your devices Small Default Large Extra larg" · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/settings-phone-light.png)
- **warn** · settings · phone · light+dark · `polluted-name` — accessible name swallows its options: "Season colors Follows the church year On Off" · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/settings-phone-light.png)
- **warn** · settings · phone · light+dark · `polluted-name` — accessible name swallows its options: "Text size in Drive Meeting notes and your notes 90% 100% 115" · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/settings-phone-light.png)
- **warn** · settings · phone · light · `small-text` — text under 12px (11px): "My work" (+7 more: "Signed in · demo"; "Desk"; ", 3 due today or overdue, 3 ne"; …) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/settings-phone-light.png)
- **warn** · settings · phone · light · `competing-primaries` — controls styled as primary compete: "Start", "Show", "Off 6 AM · Email 7:30 AM · Email" · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/settings-phone-light.png)
- **warn** · numbers · phone · light · `small-text` — text under 12px (11px): "My work" (+7 more: "Saturday, December 5 · Advent "; "Desk"; ", 3 due today or overdue, 3 ne"; …) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/numbers-phone-light.png)
- **warn** · numbers · phone · light · `competing-primaries` — controls styled as primary compete: "On track", "Growth" · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/numbers-phone-light.png)
- **warn** · reports · phone · light · `small-text` — text under 12px (11px): "My work" (+7 more: "Through Sunday, Nov 29 · in-pe"; "+16% vs. 2025 · 140"; "Oct 11"; …) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/reports-phone-light.png)
- **warn** · home, rita · desktop · light+dark · `target-size-2.5.8` — tap target 21 x 23px, under 24×24 — button "Go" (`div#tourRows > div.row > button.link`) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/home-desktop-light.png)
- **warn** · home, rita · desktop · light+dark · `target-size-2.5.8` — tap target 109 x 23px, under 24×24 — button "Hide for today" (`button#tourLater`) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/home-desktop-light.png)
- **warn** · home, rita · desktop · light+dark · `target-size-2.5.8` — tap target 73 x 23px, under 24×24 — button "I'm all set" (`button#tourDone`) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/home-desktop-light.png)
- **warn** · home, rita · desktop · light · `competing-primaries` — controls styled as primary compete: "Search, or add a task", "New", "Desk 6 , 3 due today or overdue,", "Sunday" · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/home-desktop-light.png)
- **warn** · sunday · desktop · light+dark · `target-size-2.5.8` — tap target 32 x 23px, under 24×24 — button "Add" (`form#annAdd > button.link`) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/sunday-desktop-light.png)
- **warn** · sunday · desktop · light · `competing-primaries` — controls styled as primary compete: "Search, or add a task", "New", "Sunday", "Get ready" · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/sunday-desktop-light.png)
- **warn** · runthrough · desktop · light+dark · `target-size-2.5.8` — tap target 102 x 23px, under 24×24 — button "‹ This Sunday" (`section#runthrough > div.head > button.back`) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/runthrough-desktop-light.png)
- **warn** · runthrough, rota · desktop · light · `competing-primaries` — controls styled as primary compete: "Search, or add a task", "New", "Sunday" · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/runthrough-desktop-light.png)
- **warn** · attendance · desktop · light+dark · `target-size-2.5.8` — tap target 102 x 23px, under 24×24 — button "‹ This Sunday" (`section#attendance > div.head > button.back`) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/attendance-desktop-light.png)
- **warn** · attendance · desktop · light · `competing-primaries` — controls styled as primary compete: "Search, or add a task", "New", "Sunday", "9:00 in the pews" · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/attendance-desktop-light.png)
- **warn** · calendar, hevent, series · desktop · light+dark · `target-size-2.5.8` — tap target 119 x 19px, under 24×24 — button "Newsletter sent" (`div#wk > div.wk-col > button.wk-ev`) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/calendar-desktop-light.png)
- **warn** · calendar, hevent, series · desktop · light+dark · `target-size-2.5.8` — tap target 234 x 23px, under 24×24 — button "+ Record time off for someone" (`button#oooRecord`) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/calendar-desktop-light.png)
- **warn** · calendar, hevent, series · desktop · light+dark · `target-size-2.5.8` — tap target 149 x 23px, under 24×24 — button "Plan one as a goal ›" (`div#evRows > p.small > button.link`) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/calendar-desktop-light.png)
- **warn** · calendar, hevent, series · desktop · light · `competing-primaries` — controls styled as primary compete: "Search, or add a task", "New", "Calendar", "Week" · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/calendar-desktop-light.png)
- **warn** · projects · desktop · light · `competing-primaries` — controls styled as primary compete: "Search, or add a task", "New", "Goals", "All goals 0" · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/projects-desktop-light.png)
- **warn** · form · desktop · light+dark · `target-size-2.5.8` — tap target 51 x 23px, under 24×24 — button "‹ Goals" (`button#fbBack`) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/form-desktop-light.png)
- **warn** · form · desktop · light+dark · `target-size-2.5.8` — tap target 97 x 23px, under 24×24 — button "Go to Goals ›" (`p#fbState > button.link`) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/form-desktop-light.png)
- **warn** · form, formans · desktop · light · `competing-primaries` — controls styled as primary compete: "Search, or add a task", "New", "Goals" · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/form-desktop-light.png)
- **warn** · formans · desktop · light+dark · `target-size-2.5.8` — tap target 51 x 23px, under 24×24 — button "‹ Goals" (`button#faBack`) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/formans-desktop-light.png)
- **warn** · formans · desktop · light+dark · `target-size-2.5.8` — tap target 97 x 23px, under 24×24 — button "Go to Goals ›" (`p#faSum > button.link`) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/formans-desktop-light.png)
- **warn** · serving · desktop · light+dark · `target-size-2.5.8` — tap target 58 x 23px, under 24×24 — button "‹ Forms" (`button#svBack`) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/serving-desktop-light.png)
- **warn** · serving · desktop · light+dark · `target-size-2.5.8` — tap target 72 x 23px, under 24×24 — button "Copy link" (`p#svSum > button.link`) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/serving-desktop-light.png)
- **warn** · serving · desktop · light · `competing-primaries` — controls styled as primary compete: "Search, or add a task", "New", "Drive & forms", "Needs you (0)" · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/serving-desktop-light.png)
- **warn** · promote · desktop · light+dark · `target-size-2.5.8` — tap target 48 x 23px, under 24×24 — button "‹ Desk" (`button#pmBack`) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/promote-desktop-light.png)
- **warn** · promote · desktop · light · `competing-primaries` — controls styled as primary compete: "Search, or add a task", "New", "Desk 6 , 3 due today or overdue,", "+ Promote an event" · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/promote-desktop-light.png)
- **warn** · expenses · desktop · light · `competing-primaries` — controls styled as primary compete: "Search, or add a task", "New", "Expenses", "New check request" · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/expenses-desktop-light.png)
- …and 286 more in report.json

## Copy & reading pass

- **warn** · sunday · phone · light · `plural` — "0 messages" — zero rendered as a count · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/sunday-phone-light.png)
- **warn** · serving, meetings · phone+desktop · light · `plural` — "0 answers" — zero rendered as a count · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/serving-phone-light.png)
- **warn** · settings · phone · light · `no-headroom` — "Edit" fills 119% of its box and is already clipped (+2 more: "Hours a week" fills 17600% of its box and is already clippe; "Add" fills 119% of its box and is already clipped) · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/settings-phone-light.png)
- **warn** · calendar, hevent, series · desktop · light · `plural` — "0 days" — zero rendered as a count · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/calendar-desktop-light.png)
- **warn** · calendar, hevent, series · desktop · light · `plural` — "0 Sundays" — zero rendered as a count · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/calendar-desktop-light.png)
- **info** · home · phone+desktop · light · `no-headroom` — "Start" fills 100% of its box (+13 more: "6 Desk , 3 due today or overdue, 3" fills 100% of its box; "Sunday" fills 100% of its box; "Goals" fills 100% of its box; …)
- **info** · home · phone · light · `case-drift` — mixed label case: Title Case ×2,Sentence case ×12,UPPERCASE ×3
- **info** · sunday · phone+desktop · light · `no-headroom` — "6 Desk , 3 due today or overdue, 3" fills 100% of its box (+13 more: "Sunday" fills 100% of its box; "Goals" fills 100% of its box; "Calendar" fills 100% of its box; …)
- **info** · sunday · phone · light · `clipped` — text clipped by 39px: "This Sunday"
- **info** · sunday, tasks, numbers · phone+desktop · light · `case-drift` — mixed label case: Title Case ×1,Sentence case ×12
- **info** · sunday · phone+desktop · light · `helper-punctuation` — 2 helper texts end with a period, the rest don't
- **info** · runthrough · phone+desktop · light · `no-headroom` — "6 Desk , 3 due today or overdue, 3" fills 100% of its box (+12 more: "Sunday" fills 100% of its box; "Goals" fills 100% of its box; "Calendar" fills 100% of its box; …)
- **info** · runthrough, rota, review · phone+desktop · light · `case-drift` — mixed label case: Title Case ×2,Sentence case ×7
- **info** · attendance · phone+desktop · light · `no-headroom` — "6 Desk , 3 due today or overdue, 3" fills 100% of its box (+12 more: "Sunday" fills 100% of its box; "Goals" fills 100% of its box; "Calendar" fills 100% of its box; …)
- **info** · attendance · phone · light · `case-drift` — mixed label case: Title Case ×4,Sentence case ×9
- **info** · calendar · phone+desktop · light · `no-headroom` — "6 Desk , 3 due today or overdue, 3" fills 100% of its box (+12 more: "Sunday" fills 100% of its box; "Goals" fills 100% of its box; "Calendar" fills 100% of its box; …)
- **info** · calendar, hevent, series · phone · light · `case-drift` — mixed label case: Title Case ×3,Sentence case ×12
- **info** · projects · phone+desktop · light · `no-headroom` — "6 Desk , 3 due today or overdue, 3" fills 100% of its box (+13 more: "Sunday" fills 100% of its box; "Goals" fills 100% of its box; "Calendar" fills 100% of its box; …)
- **info** · projects, form, formans, serving · phone+desktop · light · `case-drift` — mixed label case: Title Case ×2,Sentence case ×8
- **info** · hevent · phone+desktop · light · `no-headroom` — "6 Desk , 3 due today or overdue, 3" fills 100% of its box (+12 more: "Sunday" fills 100% of its box; "Goals" fills 100% of its box; "Calendar" fills 100% of its box; …)
- **info** · form · phone+desktop · light · `no-headroom` — "6 Desk , 3 due today or overdue, 3" fills 100% of its box (+12 more: "Sunday" fills 100% of its box; "Goals" fills 100% of its box; "Calendar" fills 100% of its box; …)
- **info** · formans · phone+desktop · light · `no-headroom` — "6 Desk , 3 due today or overdue, 3" fills 100% of its box (+12 more: "Sunday" fills 100% of its box; "Goals" fills 100% of its box; "Calendar" fills 100% of its box; …)
- **info** · serving · phone+desktop · light · `no-headroom` — "6 Desk , 3 due today or overdue, 3" fills 100% of its box (+12 more: "Sunday" fills 100% of its box; "Goals" fills 100% of its box; "Calendar" fills 100% of its box; …)
- **info** · serving, sunday · phone+desktop · light · `case-drift` — mixed label case: Title Case ×2,Sentence case ×10
- **info** · promote · phone+desktop · light · `no-headroom` — "6 Desk , 3 due today or overdue, 3" fills 100% of its box (+12 more: "Sunday" fills 100% of its box; "Goals" fills 100% of its box; "Calendar" fills 100% of its box; …)
- **info** · promote, reports, expenses · phone+desktop · light · `case-drift` — mixed label case: Title Case ×1,Sentence case ×9
- **info** · expenses · phone+desktop · light · `no-headroom` — "Needs you" fills 100% of its box (+17 more: "Cards" fills 100% of its box; "All" fills 100% of its box; "Yours" fills 100% of its box; …)
- **info** · expenses, meetings · phone · light · `case-drift` — mixed label case: Title Case ×1,Sentence case ×11
- **info** · series · phone+desktop · light · `no-headroom` — "6 Desk , 3 due today or overdue, 3" fills 100% of its box (+12 more: "Sunday" fills 100% of its box; "Goals" fills 100% of its box; "Calendar" fills 100% of its box; …)
- **info** · rota · phone+desktop · light · `no-headroom` — "6 Desk , 3 due today or overdue, 3" fills 100% of its box (+13 more: "Sunday" fills 100% of its box; "Goals" fills 100% of its box; "Calendar" fills 100% of its box; …)
- **info** · rota, review · phone · light · `case-drift` — mixed label case: Title Case ×2,Sentence case ×9
- **info** · nativity · phone+desktop · light · `no-headroom` — "6 Desk , 3 due today or overdue, 3" fills 100% of its box (+12 more: "Sunday" fills 100% of its box; "Goals" fills 100% of its box; "Calendar" fills 100% of its box; …)
- **info** · nativity, templates, team, tasks · phone+desktop · light · `case-drift` — mixed label case: Title Case ×1,Sentence case ×10
- **info** · templates · phone+desktop · light · `no-headroom` — "6 Desk , 3 due today or overdue, 3" fills 100% of its box (+12 more: "Sunday" fills 100% of its box; "Goals" fills 100% of its box; "Calendar" fills 100% of its box; …)
- **info** · meetings · phone+desktop · light · `no-headroom` — "6 Desk , 3 due today or overdue, 3" fills 100% of its box (+13 more: "Sunday" fills 100% of its box; "Goals" fills 100% of its box; "Calendar" fills 100% of its box; …)
- **info** · meetings · phone+desktop · light · `clipped` — text clipped by 53px: "The last 8 Sundays against last year · in the Hub" (+4 more: "Front Porch and neighborhood events, by year · in the Hub"; "Everything: forms, notes, Drive, reports"; "Every form, open ones first"; …)
- **info** · meeting · phone+desktop · light · `no-headroom` — "My view" fills 100% of its box (+14 more: "6 Desk , 3 due today or overdue, 3" fills 100% of its box; "Sunday" fills 100% of its box; "Goals" fills 100% of its box; …)
- **info** · meeting, settings · phone+desktop · light · `case-drift` — mixed label case: Title Case ×4,Sentence case ×12
- **info** · team · phone+desktop · light · `no-headroom` — "6 Desk , 3 due today or overdue, 3" fills 100% of its box (+13 more: "Sunday" fills 100% of its box; "Goals" fills 100% of its box; "Calendar" fills 100% of its box; …)
- **info** · team · phone+desktop · light · `clipped` — text clipped by 693px: "Rita: Welcome to the Hub, @Rector! This is Team, where staff" (+2 more: "Rita: Vestry moved to Sun Oct 18, 12:45. @Rector agenda dra; "4 members · Producing this Sunday. Posts are tagged with th)
- **info** · tasks · phone+desktop · light · `no-headroom` — "6 Desk , 3 due today or overdue, 3" fills 100% of its box (+12 more: "Sunday" fills 100% of its box; "Goals" fills 100% of its box; "Calendar" fills 100% of its box; …)
- **info** · review · phone+desktop · light · `no-headroom` — "6 Desk , 3 due today or overdue, 3" fills 100% of its box (+12 more: "Sunday" fills 100% of its box; "Goals" fills 100% of its box; "Calendar" fills 100% of its box; …)
- **info** · person · phone+desktop · light · `no-headroom` — "6 Desk , 3 due today or overdue, 3" fills 100% of its box (+12 more: "Sunday" fills 100% of its box; "Goals" fills 100% of its box; "Calendar" fills 100% of its box; …)
- **info** · person, attendance · phone+desktop · light · `case-drift` — mixed label case: Title Case ×4,Sentence case ×7
- **info** · rita · phone+desktop · light · `no-headroom` — "Start" fills 100% of its box (+13 more: "6 Desk , 3 due today or overdue, 3" fills 100% of its box; "Sunday" fills 100% of its box; "Goals" fills 100% of its box; …)
- **info** · rita, home · phone+desktop · light · `case-drift` — mixed label case: Title Case ×1,Sentence case ×12,UPPERCASE ×3
- **info** · settings · phone+desktop · light · `no-headroom` — "Preview ›" fills 100% of its box (+11 more: "Desk 6 , 3 due today or overdue, 3" fills 100% of its box; "Sunday" fills 100% of its box; "Goals" fills 100% of its box; …)
- **info** · numbers · phone+desktop · light · `no-headroom` — "6 Desk , 3 due today or overdue, 3" fills 100% of its box (+12 more: "Sunday" fills 100% of its box; "Goals" fills 100% of its box; "Calendar" fills 100% of its box; …)
- **info** · reports · phone+desktop · light · `no-headroom` — "6 Desk , 3 due today or overdue, 3" fills 100% of its box (+12 more: "Sunday" fills 100% of its box; "Goals" fills 100% of its box; "Calendar" fills 100% of its box; …)
- **info** · runthrough · desktop · light · `case-drift` — mixed label case: Title Case ×2,Sentence case ×5
- **info** · calendar · desktop · light · `clipped` — text clipped by 105px: "Run-through, led by the Rector" (+9 more: "Holy Eucharist + Kids Chapel"; "Coffee & Formation"; "Exec meeting"; …)
- **info** · 5 screens · desktop · light · `case-drift` — mixed label case: Title Case ×5,Sentence case ×12
- **info** · calendar, hevent, series · desktop · light · `helper-punctuation` — 3 helper texts end with a period, the rest don't
- **info** · projects · desktop · light · `clipped` — text clipped by 38px: "Community Engagement" (+4 more: "Family & Youth Ministry"; "Formation & Programs"; "Worship, Liturgy & Music"; …)
- **info** · hevent · desktop · light · `clipped` — text clipped by 105px: "Run-through, led by the Rector" (+9 more: "Holy Eucharist + Kids Chapel"; "Coffee & Formation"; "Exec meeting"; …)
- **info** · form, formans · desktop · light · `case-drift` — mixed label case: Title Case ×2,Sentence case ×6
- **info** · promote, reports · desktop · light · `case-drift` — mixed label case: Title Case ×1,Sentence case ×7
- **info** · series · desktop · light · `clipped` — text clipped by 105px: "Run-through, led by the Rector" (+9 more: "Holy Eucharist + Kids Chapel"; "Coffee & Formation"; "Exec meeting"; …)
- **info** · nativity, templates · desktop · light · `case-drift` — mixed label case: Title Case ×1,Sentence case ×8
- **info** · meeting · desktop · light · `clipped` — text clipped by 107px: "Everything: forms, notes, Drive, reports" (+2 more: "Every form, open ones first"; "Every decision, newest first")
- **info** · team · desktop · light · `case-drift` — mixed label case: Title Case ×3,Sentence case ×11
- **info** · person · desktop · light · `case-drift` — mixed label case: Title Case ×4,Sentence case ×5
- **info** · home, rita, templates · `near-duplicate-name` — "Take" (2×) vs "Make" (1×) — one name or a typo?
- **info** · home, rita, calendar, hevent · `near-duplicate-name` — "Tick" (2×) vs "Nick" (9×) — one name or a typo?
- **info** · home, rita, team · `near-duplicate-name` — "Tick" (2×) vs "Pick" (1×) — one name or a typo?
- **info** · home, rita, reports · `near-duplicate-name` — "Name" (2×) vs "Same" (1×) — one name or a typo?
- **info** · attendance, reports · `near-duplicate-name` — "Save" (1×) vs "Same" (1×) — one name or a typo?
- **info** · calendar, hevent, series, settings · `near-duplicate-name` — "Book" (3×) vs "Look" (1×) — one name or a typo?
- **info** · calendar, hevent, series, rota · `near-duplicate-name` — "Show" (10×) vs "Shown" (1×) — one name or a typo?
- **info** · calendar, hevent, series, meeting · `near-duplicate-name` — "Nick" (9×) vs "Pick" (1×) — one name or a typo?
- **info** · calendar, hevent, series, tasks · `near-duplicate-name` — "Next" (4×) vs "Text" (2×) — one name or a typo?
- **info** · meeting, settings · `near-duplicate-name` — "Looking" (2×) vs "Booking" (1×) — one name or a typo?
- **info** · team, settings · `near-duplicate-name` — "Mark" (1×) vs "Dark" (1×) — one name or a typo?

## Design anti-patterns (impeccable)

- **warn** · 26 screens · phone+desktop · light · `overused-font` — Inter, Roboto, Fraunces, Geist, Plus Jakarta Sans, and Space Grotesk are used on so many sites they no longer feel distinctive. — `Primary font: montserrat (100% of text)` · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/home-phone-light.png)
- **warn** · projects · phone+desktop · light · `kicker-above-heading` — A tiny tracked uppercase or small-caps label sitting as its own block directly above a heading is banned outright, repeated or not. — `kicker "Saturday, December 5" above h1 "Goals"` · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/projects-phone-light.png)
- **warn** · form · phone+desktop · light · `kicker-above-heading` — A tiny tracked uppercase or small-caps label sitting as its own block directly above a heading is banned outright, repeated or not. — `kicker "Form" above h1 "This form isn't here"` · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/form-phone-light.png)
- **warn** · formans · phone+desktop · light · `kicker-above-heading` — A tiny tracked uppercase or small-caps label sitting as its own block directly above a heading is banned outright, repeated or not. — `kicker "Answers" above h1 "This form isn't here"` · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/formans-phone-light.png)
- **warn** · promote · phone+desktop · light · `kicker-above-heading` — A tiny tracked uppercase or small-caps label sitting as its own block directly above a heading is banned outright, repeated or not. — `kicker "Communications" above h1 "Promote an event"` · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/promote-phone-light.png)
- **warn** · expenses · phone+desktop · light · `kicker-above-heading` — A tiny tracked uppercase or small-caps label sitting as its own block directly above a heading is banned outright, repeated or not. — `kicker "Check requests and expense reports" above h1 "Expenses"` · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/expenses-phone-light.png)
- **warn** · meeting, meetings · phone+desktop · light · `heading-rhythm` — A heading binds to the content it introduces, so the rendered space above it should exceed the space below it. — `h3 "Looking back" has 20px above vs 42px below — it reads as bound to the block ` · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/meeting-phone-light.png)
- **warn** · meeting, meetings · phone+desktop · light · `heading-rhythm` — A heading binds to the content it introduces, so the rendered space above it should exceed the space below it. — `h3 "Anything else" has 14px above vs 52px below — it reads as bound to the block` · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/meeting-phone-light.png)
- **warn** · tasks · phone+desktop · light · `kicker-above-heading` — A tiny tracked uppercase or small-caps label sitting as its own block directly above a heading is banned outright, repeated or not. — `kicker "Saturday, December 5" above h1 "My tasks"` · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/tasks-phone-light.png)
- **warn** · serving · desktop · light · `line-length` — Text lines wider than ~80 characters are hard to read. — `~147 chars on 2 of 2 rendered lines (aim for <80)` · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/serving-desktop-light.png)
- **warn** · settings · desktop · light · `first-viewport-column-overflow` — A multi-column opening section lets one column run far past the fold while its sibling fits in a single viewport, so the short column floats in dead space and the fold falls deep i — `div.cols opens the page with one column running 179% of the viewport tall while ` · [shot](https://github.com/rezaustin/rez-audit/releases/latest)&nbsp;(zip: shots/settings-desktop-light.png)
- **warn** · public/index.html · `dark-glow` — Colored glow shadows — a zero-offset chromatic halo (box- or text-shadow) on any background, or any colored blurred shadow on a dark background — are the default "cool" look of AI-
- **warn** · public/index.html · `tiny-text` — Body text below 12px is hard to read, especially on high-DPI screens.
- **warn** · public/index.html · `overused-font` — Inter, Roboto, Fraunces, Geist, Plus Jakarta Sans, and Space Grotesk are used on so many sites they no longer feel distinctive.
- **warn** · public/index.html · `nested-cards` — Cards inside cards create visual noise and excessive depth.
- **warn** · public/index.html · `pulsing-dot` — Small pulsing status dots simulate liveness decoratively.
- **warn** · public/serving.html · `low-contrast` — Text does not meet WCAG AA contrast requirements (4.5:1 for body, 3:1 for large text).
- **warn** · public/serving.html · `overused-font` — Inter, Roboto, Fraunces, Geist, Plus Jakarta Sans, and Space Grotesk are used on so many sites they no longer feel distinctive.

## Links, routes and files

- **warn** · /book/rector — 404
- **warn** · /print/expenses — 404
- **warn** · /print/meeting — 404
- **warn** · https://nativity.rezaustin.com/ · `external-404` — 404 (linked from home)
- **info** · /print/growth — 503 (expected on sample data)
- **info** · /print/growth.pdf — 503 (expected on sample data)
- **info** · /print/readings — 503 (expected on sample data)
- **info** · /print/readings.pdf — 503 (expected on sample data)
- **info** · /print/readings.pdf?view=1 — 503 (expected on sample data)

## Security headers & cookies

- **info** · booted app / · `permissions-policy` — no Permissions-Policy
- **info** · https://hub.rezaustin.com/ · `permissions-policy` — no Permissions-Policy

## Lighthouse (performance, a11y, best practices)

- **warn** · / mobile · `performance` — Performance 68/100
- **warn** · / mobile · `seo` — SEO 82/100
- **warn** · / · mobile · `first-contentful-paint` — First Contentful Paint (4.2 s)
- **warn** · / · mobile · `largest-contentful-paint` — Largest Contentful Paint (5.5 s)
- **warn** · / · mobile · `speed-index` — Speed Index (4.2 s)
- **warn** · / desktop · `seo` — SEO 82/100
- **info** · / · mobile+desktop · `meta-description` — Document does not have a meta description
- **info** · / · mobile+desktop · `crawlable-anchors` — Links are not crawlable

---

Screenshots in `shots/` (every screen × viewport × theme); every screen's words in `copy.txt`.
Severity: **fail** blocks (WCAG A/AA failures, errors, missing CSP, scores under 50) · **warn** worth fixing · **info** context.
