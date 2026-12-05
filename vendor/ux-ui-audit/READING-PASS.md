<!-- From uxbyissa/ux-ui-audit SKILL.md (MIT, Copyright (c) 2026 UXBYISSA; see LICENSE in this folder). Sections: The reading pass, Go to the data layer, Severity. -->

## The reading pass

This is the part that cannot be automated, so give it real attention rather than
skimming. Extract the full visible text of each page, then read it the way a
sceptical new user would.

**Hunt for placeholder copy.** Lorem ipsum is easy; the dangerous kind looks
plausible. "A traditional description for the premium plan." "Feature test."
"Test user." "Lorem". Names like `foo`, `usa` in lowercase among properly cased
entries, a country list with six countries where two are in the wrong language.
Anything that reads like it was typed to make the layout render.

**Cross-check claims against the product.** Marketing copy is often lifted from
a template for a different business. If a plan promises certificates, live
instructor sessions or downloadable courses, confirm those features exist. When
they do not, this is not a copy nit — a paid page promising things the product
cannot deliver is a commercial and legal exposure, and it should be the first
finding in the report.

**Look for internal contradictions**, then go find the source of each — the
data-layer section below explains why that single extra step decides whether a
finding gets fixed or debated. Two numbers for the same thing on one
card. A premium tier with a lower limit than the cheaper tier. A label that says
one thing and a destination that does another. These survive because each half
was written by a different person on a different day.

**Check naming consistency across the whole product.** One feature, one name.
Assistant names, tier names, and the words for core objects ("quiz" vs "test",
"folder" vs "collection") drift between screens and between locales.
`probe-parity.js` reports `nearDuplicateNames` for one-character variants such
as Limo/Lemo, but it only sees capitalised Latin words on the page it ran on —
terminology that drifts between two *different* words ("Tests" here, "Quizzes"
there) still needs you to read both locales side by side.

**Test every empty state.** An empty state without an action is a dead end, and
new users hit these before they hit anything else. Ask of each: what does the
user do next, and can they do it from here?

**Trace the product's central promise.** If onboarding says "upload your books",
find the upload control. Count the taps. When the headline promise has no entry
point on the main screen, that is usually the highest-impact finding in the
whole audit and no automated tool will ever surface it.

## Go to the data layer

When the reading pass turns up a contradiction, a suspicious number, or a
section that looks empty, do not stop at the rendered text. Find where that
value comes from — the API response the page fetched, the RSC or `__NEXT_DATA__`
payload, the config the component read. The network panel, or a `fetch` of the
same endpoint from the page, usually gets you there in one step.

Two reasons this is worth the extra minute.

**A number from the source cannot be argued with.** "The premium tier shows 10
where the cheaper one shows 20" invites a discussion about whether you misread
the layout. `premium → dailyQuizzes: 10` next to `plus → dailyQuizzes: 20`, read
from the response the page itself requested, ends the discussion.

**It tells you which team owns the bug**, which is the difference between a
finding that gets fixed and one that gets passed around:

- Rendered value **matches** the data → the data is wrong. Content or backend.
- Rendered value **differs** from the data → the rendering is wrong. Frontend.
- The data holds something the UI **never shows** → a missing feature, and
  usually the cheapest fix in the whole report, because the hard part is
  already done. A localised price sitting unused in the response while the page
  displays only USD is worth more to the team than most defects you will find.

Report the source value alongside the rendered one. That pairing is the finding.

**Stay read-only.** Follow GET endpoints the page already called; never issue a
write, and never replay a request that mutates state to see what it returns.

## Severity

Rank by consequence, not by how easy the defect is to describe.

- **Critical** — blocks a user, loses money, or misrepresents the product.
  Placeholder text on a pricing page, a broken primary flow, a purchase CTA
  weaker than an inert button, promises the product cannot keep.
- **Major** — the user completes the task but distrusts the product or takes a
  wrong turn. Broken plurals, mixed registers, contradictory numbers,
  dead-end empty states, buried core actions.
- **Accessibility** — cite the specific success criterion (`1.4.11`, `2.5.8`,
  `4.1.2`) with the measured number. Vague a11y findings get deprioritised;
  numbered ones get fixed.
- **Note** — real but low-consequence.

Then order the fix list by **impact divided by effort**. A one-line routing fix
that repairs the main navigation outranks a design system overhaul.

