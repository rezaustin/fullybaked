// findings.js — the one finding model every check writes into, with de-duplication across screens, viewports and
// themes, config ignores/severity overrides, and the diff against the previous run.

export const SEVS = ["fail", "warn", "info"];

export class Check {
  constructor(id, title, need) { Object.assign(this, { id, title, need, status: "pass", note: "", findings: [], ms: 0 }); this.t0 = Date.now(); this.seen = new Map(); }
  /** f: { sev, rule?, where?, text, key?, screen?, viewport?, theme?, evidence?, shot? } */
  add(f) {
    const key = f.key || `${f.rule || ""}|${f.where || ""}|${f.text}`;
    const had = this.seen.get(key);
    if (had) { if (!had.where && f.where) had.where = f.where; if (f.example && had._ex) had._ex.add(f.example); for (const k of ["screen", "viewport", "theme"]) if (f[k]) had._at[k].add(f[k]); for (const u of f.units || []) had._units.add(u); for (const e of f.els || []) had._els.add(e); return had; }
    const x = { sev: f.sev || "warn", rule: f.rule, where: f.where || "", text: f.text, ...(f.evidence ? { evidence: f.evidence } : {}), ...(f.shot ? { shot: f.shot } : {}), key: `${this.id}|${key}` };
    Object.defineProperty(x, "_units", { value: new Set(f.units || []), enumerable: false, writable: true });
    if (f.example) Object.defineProperty(x, "_ex", { value: new Set([f.example]), enumerable: false, writable: true });
    Object.defineProperty(x, "_els", { value: new Set((f.els || []).filter(Boolean)), enumerable: false, writable: true });
    x._at = { screen: new Set(f.screen ? [f.screen] : []), viewport: new Set(f.viewport ? [f.viewport] : []), theme: new Set(f.theme ? [f.theme] : []) };
    this.seen.set(key, x); this.findings.push(x);
    return x;
  }
}

const listOf = (s, many) => { const a = [...s]; return a.length > 4 ? `${a.length} ${many}` : a.join(", "); };

export function finish(c, cfg, log = () => {}) {
  c.ms = Date.now() - c.t0; delete c.t0; delete c.seen;
  const ign = (cfg?.ignore || []).map(i => ({ ...i, re: Object.fromEntries(["rule", "where", "text"].filter(k => i[k]).map(k => [k, new RegExp(i[k], "i")])) }));
  for (const f of c.findings) {
    const at = f._at; delete f._at;
    if (f._units?.size) f.units = [...f._units];
    if (f._els?.size) f.els = [...f._els].slice(0, 50);
    if (f._ex?.size > 1) { const ex = [...f._ex]; f.text = `${f.text} (+${ex.length - 1} more: ${ex.slice(1, 4).join("; ")}${ex.length > 4 ? "; …" : ""})`; f.count = ex.length; }
    if (at && (at.screen.size || at.viewport.size)) {
      const parts = [at.screen.size && listOf(at.screen, "screens"), at.viewport.size && [...at.viewport].join("+"), at.theme.size && [...at.theme].join("+")].filter(Boolean);
      f.where = [f.where, parts.join(" · ")].filter(Boolean).join(" · ");
      f.screens = [...at.screen];
    }
    const o = cfg?.severity?.[`${c.id}:${f.rule}`]; if (o) f.sev = o;
    const hit = ign.find(i => (!i.check || i.check === c.id) && Object.entries(i.re).every(([k, re]) => re.test(f[k] || "")));
    if (hit) { f.sev = "info"; f.ignored = true; if (hit.why) f.text = `${f.text} — house style: ${hit.why}`; }
  }
  c.findings.sort((a, b) => SEVS.indexOf(a.sev) - SEVS.indexOf(b.sev));
  if (c.status !== "skip" && c.status !== "error") c.status = c.findings.some(f => f.sev === "fail") ? "fail" : c.findings.some(f => f.sev === "warn") ? "warn" : "pass";
  const n = c.findings.filter(f => f.sev !== "info").length;
  log(`${{ pass: "✓", warn: "!", fail: "✗", skip: "–", error: "‼" }[c.status]} ${c.title}${n ? ` · ${n} finding${n === 1 ? "" : "s"}` : ""}${c.note ? ` · ${c.note}` : ""} (${(c.ms / 1000).toFixed(1)}s)`);
  return c;
}

export const skip = (c, why, cfg, log) => { c.status = "skip"; c.note = why; return finish(c, cfg, log); };
export const errored = (c, e, cfg, log) => { c.status = "error"; c.note = String(e?.message || e).split("\n")[0].slice(0, 200); return finish(c, cfg, log); };

/** Marks findings new since `prev` (a report.json) and lists the ones that went away. With `screens` (a partial run:
 *  --screens or --changed), findings that belong only to screens that weren't audited can't have been fixed. */
export function diff(checks, prev, screens = null) {
  if (!prev) return null;
  const ran = new Set(checks.filter(c => c.status !== "skip").map(c => c.id));
  const inRun = f => !screens || !f.screens?.length || f.screens.some(s => screens.has(s));
  const before = new Map(prev.checks.filter(c => ran.has(c.id)).flatMap(c => c.findings.filter(f => f.sev !== "info" && inRun(f)).map(f => [f.key, { ...f, check: c.title }])));
  const now = new Set();
  let added = 0;
  for (const c of checks) for (const f of c.findings) { now.add(f.key); if (f.sev !== "info" && !before.has(f.key)) { f.new = true; added++; } }
  const fixed = [...before.values()].filter(f => !now.has(f.key));
  return { since: prev.stamp, added, fixed };
}

// Screens that all show the same words are usually one page wearing many names: a redirect, a sign-in wall, an
// error page. A run that "passes" on them has tested nothing.
export function identicalScreens(corpus, c) {
  const by = new Map();
  for (const [screen, t] of corpus) { const k = t.replace(/\s+/g, " ").trim(); by.set(k, [...(by.get(k) || []), screen]); }
  for (const [text, screens] of by) {
    if (screens.length < 2) continue;
    const all = screens.length === corpus.size;
    const where = screens.slice(0, 6).join(", ") + (screens.length > 6 ? ` +${screens.length - 6}` : "");
    // Two addresses, one screen: usually a deep link that silently falls back to another screen.
    const text2 = screens.length === 2 && !all ? `${screens[1]} shows exactly what ${screens[0]} shows ("${text.slice(0, 50)}${text.length > 50 ? "…" : ""}"): a deep link that falls back without saying so? Open the thing it names, or say it's gone` : "";
    c.add({ sev: "warn", rule: "identical-screens", key: `identical|${screens.join(",")}`, where,
      text: text2 || `${all ? "every screen" : `${screens.length} screens`} show${all ? "s" : ""} the same words ("${text.slice(0, 60)}${text.length > 60 ? "…" : ""}"): a redirect, a sign-in wall or an error page? Findings on them say little about the real screens` });
  }
}
