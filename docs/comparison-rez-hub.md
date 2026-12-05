# rez-audit vs the upstream tools · Rez Hub · 2026-12-05 06-12-13

One sample instance, 11 rez-audit checks. A *unit* is one rule on one element (or one thing) at one viewport. *Real* excludes units judged false positives (WCAG exemptions on the element, inline-link exception, a name from placeholder/title, Lighthouse audits of the local server's transport).

| Tool | Items reported | Distinct units | Repeats | False positives | Real units | Covered by rez-audit | Missed |
|---|--:|--:|--:|--:|--:|--:|--:|
| axe-core | 9 | 3 | 6 | 0 | 3 | 3 | 0 |
| ux-ui-audit probes | 2706 | 713 | 1993 | 116 | 703 | 702 | 1 |
| impeccable detector | 75 | 12 | 63 | 0 | 12 | 12 | 0 |
| Lighthouse | 10 | 10 | 0 | 0 | 10 | 10 | 0 |
| screen-check | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| make audit (Rez Hub) | 28 | 27 | 1 | 0 | 27 | 27 | 0 |
| **All upstream together** | 2828 | 764 | 2063 | 116 | 754 | 753 | 1 |
| **rez-audit** | 481 (160 fail/warn) | 756 | 0 cross-check | 1 shown as fail/warn | — | **753/754** | **1** |

rez-audit also reports 23 findings no upstream tool produced (copy/reading pass, cookies, routes from source, near-duplicate names, layout past-edge, …).

## Missed units

- `core:tapTargets.tooSmall:details#ak-who-priya > div.rows > div.row > input.check@desktop`

## rez-audit summary

10 fail · 150 warn · 321 info across 11 checks (4 pass, 4 warn, 2 fail, 1 skipped)
