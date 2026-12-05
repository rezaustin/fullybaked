// flows.js — task walkthroughs: does a real job get done, in how many taps, and does every tap answer at once?
//
// A flow is a list of steps run like a person on a phone would: real pointer events at the element's centre (so an
// overlay in the way is caught), typing into the focused field, then an expectation. Per flow it measures taps,
// fields, time, how long each tap took to show any response, the tapped controls' size and thumb reach.
//
//   flows: [{ name: "Add a task", start: "#home", maxTaps: 3, steps: [
//     { tap: "Add a task" },                 // accessible name / visible text (exact, then prefix, then contains)
//     { tap: "Sunday", in: "nav.tabbar" },   // only inside this container
//     { type: "Buy candles" },               // into the focused field, or { type, into: "selector or name" }
//     { tap: "Add for me" },
//     { key: "Enter" },
//     { expect: { text: "Buy candles" } },   // or { js: "expr → truthy" } or { gone: "text" }
//   ] }]
//
// Flows change data, so they run only on an app the toolkit booted (sample data), unless `flowsOnUrl: true`.

const sleep = ms => new Promise(r => setTimeout(r, ms));

// In-page helpers: element lookup by name, visibility, a mutation counter for "did anything respond?".
export const FLOW_HELPERS = `(() => {
  const vis = el => { if (!el) return false; const r = el.getBoundingClientRect(); if (!r.width || !r.height) return false; const cs = getComputedStyle(el); return cs.visibility !== "hidden" && cs.display !== "none" && cs.opacity !== "0" && !el.closest("[inert],[aria-hidden=true]"); };
  const name = el => [el.getAttribute("aria-label"), (el.getAttribute("aria-labelledby") || "").split(/\\s+/).map(id => document.getElementById(id)?.innerText || "").join(" "), el.innerText, el.value && el.type !== "text" ? el.value : "", el.getAttribute("title"), el.getAttribute("placeholder"), el.labels?.[0]?.innerText].map(s => String(s || "").replace(/\\s+/g, " ").trim()).filter(Boolean);
  const CTRL = "button, a[href], [role=button], [role=tab], [role=link], [role=menuitem], [role=checkbox], [role=switch], input, textarea, select, summary, label, [tabindex]:not([tabindex='-1']), [contenteditable=true]";
  window.__rzFind = (q, within) => {
    const roots = within ? [...document.querySelectorAll(within)].filter(vis) : [document];
    if (/^[#.\\[]|^[a-z]+[#.\\[]/.test(q)) { const el = roots.flatMap(r => [...r.querySelectorAll(q)]).find(vis); return el || null; }
    const want = q.toLowerCase(), all = roots.flatMap(r => [...r.querySelectorAll(CTRL)]).filter(vis);
    for (const test of [n => n === want, n => n.startsWith(want), n => n.includes(want)]) { const el = all.find(e => name(e).some(n => test(n.toLowerCase()))); if (el) return el; }
    return null;
  };
  window.__rzTextVisible = t => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.textContent.includes(t) && vis(n.parentElement)) return true; return [...document.querySelectorAll("input,textarea")].some(e => vis(e) && (e.value || "").includes(t)); };
  window.__rzMut = 0;
  if (!window.__rzObs) { window.__rzObs = new MutationObserver(l => { window.__rzMut += l.length; }); window.__rzObs.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true }); }
  return true;
})()`;

const LOCATE = (q, within) => `(() => { const el = __rzFind(${JSON.stringify(q)}, ${JSON.stringify(within || "")}); if (!el) return null; el.scrollIntoView({ block: "center", inline: "nearest" }); const r = el.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: Math.round(r.width), h: Math.round(r.height), vh: innerHeight, covered: !!(top && top !== el && !el.contains(top) && !top.contains(el)), coveredBy: top && top !== el && !el.contains(top) ? (top.innerText || top.tagName).trim().slice(0, 40) : "", label: (el.getAttribute("aria-label") || el.innerText || el.getAttribute("placeholder") || el.tagName).replace(/\\s+/g, " ").trim().slice(0, 40) }; })()`;

/** Runs one flow on the current page. Returns { name, ok, taps, fields, ms, steps, error }. */
export async function runFlow(page, flow, { mobile = true, show }) {
  const res = { name: flow.name, ok: true, taps: 0, fields: 0, ms: 0, steps: [], error: "" };
  const t0 = Date.now();
  await page.run(FLOW_HELPERS);
  if (flow.start) await show(flow.start);
  await page.run(FLOW_HELPERS);
  const settle = async (limit = 4000) => { // until 300 ms pass with no DOM change
    const end = Date.now() + limit; let last = await page.run("window.__rzMut"), quiet = Date.now();
    while (Date.now() < end) { await sleep(60); const m = await page.run("window.__rzMut"); if (m !== last) { last = m; quiet = Date.now(); } else if (Date.now() - quiet > 300) break; }
  };
  for (const [i, s] of (flow.steps || []).entries()) {
    const step = { i: i + 1, kind: Object.keys(s)[0] };
    res.steps.push(step);
    try {
      if (s.tap) {
        step.target = s.tap;
        let at = null;
        for (let k = 0; k < 15 && !at; k++) { at = await page.run(LOCATE(s.tap, s.in)); if (!at) await sleep(200); }
        if (!at) throw new Error(`can't find "${s.tap}" to tap`);
        Object.assign(step, { w: at.w, h: at.h, label: at.label, covered: at.covered && at.coveredBy, reach: mobile ? (at.y > at.vh * 0.55 ? "easy" : at.y > at.vh * 0.3 ? "stretch" : "regrip") : "n/a" });
        await page.run("window.__rzMut = 0");
        const before = Date.now();
        for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, button: "left", clickCount: 1, pointerType: mobile ? "touch" : "mouse" });
        res.taps++;
        // First response: any DOM change (pressed state, sheet opening, checkmark…).
        step.feedbackMs = null;
        while (Date.now() - before < 1500) { if (await page.run("window.__rzMut") > 0) { step.feedbackMs = Date.now() - before; break; } await sleep(16); }
        await settle(); step.ms = Date.now() - before;
      } else if (s.type != null) {
        if (s.into) { const at = await page.run(LOCATE(s.into)); if (!at) throw new Error(`can't find field "${s.into}"`); await page.run(`__rzFind(${JSON.stringify(s.into)}).focus()`); }
        const ok = await page.run(`(() => { const a = document.activeElement; return !!a && (a.matches("input, textarea, [contenteditable=true]")); })()`);
        if (!ok) throw new Error(`nothing to type "${s.type}" into (no focused field)`);
        await page.send("Input.insertText", { text: String(s.type) });
        res.fields++; step.target = String(s.type).slice(0, 40); await settle(1500);
      } else if (s.key) {
        step.target = s.key; await page.run("window.__rzMut = 0");
        await page.key(s.key, s.key, s.key === "Enter" ? 13 : s.key === "Escape" ? 27 : 0); await settle();
      } else if (s.expect) {
        const e = s.expect, end = Date.now() + (e.timeout || 3000);
        const probe = e.js ? e.js : e.text ? `__rzTextVisible(${JSON.stringify(e.text)})` : e.gone ? `!__rzTextVisible(${JSON.stringify(e.gone)})` : "true";
        step.target = e.text || e.gone || e.js;
        let ok = false; while (!ok && Date.now() < end) { ok = !!(await page.run(probe).catch(() => false)); if (!ok) await sleep(150); }
        if (!ok) throw new Error(e.text ? `"${e.text}" never appeared` : e.gone ? `"${e.gone}" never went away` : `expectation false: ${e.js}`);
      } else if (s.wait) await sleep(s.wait);
    } catch (err) { res.ok = false; res.error = `step ${i + 1}: ${err.message}`; step.error = err.message; break; }
  }
  res.ms = Date.now() - t0;
  return res;
}

/** Findings for a flow result. Budgets: flow.maxTaps; cfg.flowBudget { feedbackMs, stepMs, minTarget }. */
export function flowFindings(r, flow, budget = {}) {
  const B = { feedbackMs: 100, slowFeedbackMs: 400, stepMs: 1000, minTarget: 44, ...budget };
  const out = [];
  const taps = r.steps.filter(s => s.kind === "tap");
  const summary = `${r.taps} tap${r.taps === 1 ? "" : "s"}${r.fields ? ` · ${r.fields} field${r.fields === 1 ? "" : "s"}` : ""} · ${(r.ms / 1000).toFixed(1)} s`;
  if (!r.ok) out.push({ sev: "fail", rule: "flow-broken", text: `${r.name}: ${r.error} (got ${summary} in)` });
  else out.push({ sev: "info", rule: "flow-summary", text: `${r.name}: done in ${summary}${taps.length ? ` · slowest first response ${Math.max(...taps.map(s => s.feedbackMs ?? 1500))} ms` : ""}` });
  if (flow.maxTaps && r.taps > flow.maxTaps) out.push({ sev: "warn", rule: "flow-too-many-taps", text: `${r.name}: ${r.taps} taps, budget ${flow.maxTaps}` });
  for (const s of taps) {
    const who = `${r.name}, step ${s.i} "${s.label || s.target}"`;
    if (s.covered) out.push({ sev: "fail", rule: "flow-covered", text: `${who}: covered by "${s.covered}" — the tap lands on that instead` });
    if (s.feedbackMs == null) out.push({ sev: "warn", rule: "flow-no-feedback", text: `${who}: nothing on screen changed for 1.5 s after the tap` });
    else if (s.feedbackMs > B.slowFeedbackMs) out.push({ sev: "warn", rule: "flow-slow-feedback", text: `${who}: first response after ${s.feedbackMs} ms (aim under ${B.feedbackMs} ms)` });
    if (s.ms > B.stepMs + 1500) out.push({ sev: "warn", rule: "flow-slow-step", text: `${who}: took ${(s.ms / 1000).toFixed(1)} s to settle` });
    if (s.w && Math.min(s.w, s.h) < B.minTarget) out.push({ sev: "warn", rule: "flow-small-target", text: `${who}: ${s.w}×${s.h}px, under ${B.minTarget}px (HIG 44pt, Material 48dp) on a step people take every day` });
    if (s.reach === "regrip" && s === taps[taps.length - 1]) out.push({ sev: "info", rule: "flow-reach", text: `${who}: the finishing tap is at the top of the phone screen (needs a regrip; thumb zone is the lower half)` });
  }
  return out;
}

/** Runs every flow for one viewport; adds findings to `check`. */
export async function runFlows({ page, cfg, check, viewport, show, reload, shot, log }) {
  const results = [];
  for (const flow of cfg.flows) {
    await reload();
    const r = await runFlow(page, flow, { mobile: !!viewport.mobile, show });
    const file = await shot(`flow-${flow.name.replace(/[^\w]+/g, "_").toLowerCase()}-${viewport.name}${r.ok ? "" : "-broken"}.png`);
    for (const f of flowFindings(r, flow, cfg.flowBudget)) check.add({ ...f, key: `${f.rule}|${f.text.replace(/\d+(\.\d+)? ?(ms|s)\b/g, "")}|${viewport.name}`, where: `flow: ${flow.name}`, viewport: viewport.name, shot: f.sev === "info" ? undefined : file, units: [`flow:${f.rule}|${flow.name}`] });
    results.push({ ...r, viewport: viewport.name, shot: file });
    log?.(`  flow ${flow.name} (${viewport.name}): ${r.ok ? "ok" : r.error} · ${r.taps} taps`);
  }
  return results;
}
