# Review guide (condensed)

A short digest for the agent review, so it doesn't read ~25k tokens of source guides on every run. Written for this
toolkit, paraphrasing: impeccable's audit and critique references (Apache-2.0), Vercel's web interface guidelines (MIT)
and ux-ui-audit's reading pass (MIT). `agent: { guides: "full" }` gives the agent the full originals instead.

## Look (screenshots)
- Hierarchy: within 3 seconds, is the one most important thing on the screen obvious? One primary action, 1–2 secondary, the rest in a menu.
- Load: ≤4 items per group and ≤4 choices at a decision point; 5–7 is strained, 8+ is overload. Group by proximity or a shared surface. Reveal detail only when needed.
- Memory: the user shouldn't need to remember something from another screen to act on this one.
- Phone, one thumb, interrupted: primary actions in the bottom half; targets ≥24×24 px (44 is comfortable); nothing past the right edge; nothing hidden behind fixed bars or the home indicator.
- Text at 2×: rows still read, buttons don't clip or wrap mid-word, nothing overlaps.
- Dark theme: same hierarchy as light; no hard-coded light surfaces; borders and disabled states still visible.
- Consistency: one style per kind of control; spacing, radii and type sizes from one scale.
- Feedback: every action has a visible result; loading, empty, error and success states exist and say what to do next.

## Read (copy.txt)
- Placeholder copy that looks plausible: "Test", "foo", sample names, template text from another product.
- Contradictions: two numbers for one thing; a label that says one thing and leads to another.
- Naming drift: one feature, one name, everywhere.
- Empty states: each needs a next step the user can take from there; otherwise it's a dead end.
- Promises: if a screen promises something, it must be reachable; count the taps.
- Words: active voice, second person, specific button labels ("Save note", not "Continue"), errors that say how to fix, numerals for counts, no "0 items"/"1 items".

## Judge
- fail = blocks a task or breaks WCAG AA; warn = real difficulty or inconsistency; info = polish.
- A finding needs evidence: a shot file name or a verbatim quote. No evidence, no finding.
- The app's own docs win over this guide when they disagree.
