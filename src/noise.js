// noise.js — keeps the report short enough to act on.
//
// 1. Shared chrome: an example that shows up on most screens (a nav label, a header date) is the app shell, not
//    that screen. It moves into one finding "on N screens", and drops out of every per-screen finding.
// 2. Repeated leads: an `info` rule seen on 3+ screens becomes one finding listing the screens, not one per screen.
// Units (the comparison harness's proof that nothing was dropped) move with the examples, so coverage is kept.

const prefixOf = t => { const i = t.indexOf('"'); return i < 0 ? t : t.slice(0, i); };
const SHARED_MIN = 3;

export function hoistShared(check, screenCount) {
  const F = check.findings;
  // 1. Shared examples, per rule × severity.
  const byRule = new Map();
  for (const f of F) if (f._ex && f._at?.screen.size) { const k = `${f.rule}|${f.sev}`; if (!byRule.has(k)) byRule.set(k, []); byRule.get(k).push(f); }
  const remove = new Set();
  for (const [k, list] of byRule) {
    const screens = new Set(list.flatMap(f => [...f._at.screen]));
    if (screens.size < SHARED_MIN) continue;
    const seenOn = new Map();
    for (const f of list) for (const ex of f._ex) { if (!seenOn.has(ex)) seenOn.set(ex, new Set()); for (const s of f._at.screen) seenOn.get(ex).add(s); }
    const need = Math.max(SHARED_MIN, Math.ceil(Math.max(screens.size, screenCount * 0.5) * 0.6));
    const shared = [...seenOn].filter(([, s]) => s.size >= need).map(([ex]) => ex);
    if (!shared.length) continue;
    const f0 = list[0];
    const hoisted = check.add({ sev: f0.sev, rule: f0.rule, key: `${k}|shared`, text: `${prefixOf(f0.text)}${shared.slice(0, 4).join(", ")} — on ${Math.max(...shared.map(e => seenOn.get(e).size))} screens, so it's the app's shared navigation or header: fix it once`, viewport: [...f0._at.viewport][0], theme: [...f0._at.theme][0] });
    hoisted._at.screen = new Set(["all screens"]);
    const bare = shared.map(e => e.replace(/^"|"$/g, "").slice(0, 30));
    for (const f of list) {
      // Units naming a shared example move to the shared finding; the rest stay with the screen.
      const moving = [...f._units].filter(u => bare.some(b => u.includes(b)));
      for (const u of moving) { hoisted._units.add(u); if (f._ex.size > moving.length) f._units.delete(u); }
      for (const v of f._at.viewport) hoisted._at.viewport.add(v);
      const left = [...f._ex].filter(e => !shared.includes(e));
      if (!left.length) { remove.add(f); continue; }
      f._ex = new Set(left);
      f.text = `${prefixOf(f.text)}${left[0]}`;
    }
  }
  // 2. Repeated info leads.
  const infos = new Map();
  for (const f of F) if (!remove.has(f) && f.sev === "info" && f.rule && f._at?.screen.size && !f._at.screen.has("all screens")) { if (!infos.has(f.rule)) infos.set(f.rule, []); infos.get(f.rule).push(f); }
  for (const [rule, list] of infos) {
    const screens = new Set(list.flatMap(f => [...f._at.screen]));
    if (list.length < 2 || screens.size < SHARED_MIN) continue;
    const [keep, ...rest] = list;
    for (const f of rest) {
      for (const k of ["screen", "viewport", "theme"]) for (const x of f._at[k]) keep._at[k].add(x);
      for (const u of f._units) keep._units.add(u);
      if (f._ex && keep._ex) for (const e of f._ex) keep._ex.add(e);
      remove.add(f);
    }
    keep.text = `${keep.text} (same lead on ${screens.size} screens)`;
  }
  check.findings = F.filter(f => !remove.has(f));
  return check;
}
