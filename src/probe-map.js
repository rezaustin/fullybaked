// probe-map.js — turns raw ux-ui-audit probe output into findings, exhaustively: every issue-shaped signal the probes
// emit becomes a finding (most as `info` when it is a lead rather than a defect), each tagged with a stable unit id so
// the comparison harness (scripts/compare.js) can prove nothing a probe reported was dropped.

/** Stable identity of one probe signal: probe:path:item@viewport[/theme]. */
export const ident = item => {
  if (item == null) return "";
  if (typeof item !== "object") return String(item).replace(/https?:\/\/(127\.0\.0\.1|localhost):\d+/g, "").slice(0, 80);
  return String(item.selector || item.rendered || item.fragment || item.full || item.text || item.name || item.href || item.placeholder || item.role || JSON.stringify(item)).replace(/:nth-(child|of-type)\(\d+\)/g, "").slice(0, 80);
};
// Paths whose result depends on the colour scheme: their units carry the theme.
export const THEMED = /^(core:contrast|focus:)/;
export const unitOf = (probe, path, item, viewport, theme) => `${probe}:${path}:${ident(item)}@${viewport}${THEMED.test(`${probe}:${path}`) ? "/" + theme : ""}`;

// Arrays in probe output that are measurements, not issues. Everything else non-empty is a signal.
export const METRIC_PATHS = new Set([
  "core:structure.outline", "core:head.openGraph", "core:head.twitter", "core:head.hreflang", "core:forms",
  "heur:cognitiveLoad.navigationGroups", "heur:cognitiveLoad.forms", "heur:fitts.primaryActions", "heur:visualHierarchy.typeScaleSteps",
  "heur:interactionStates.missing", // reported as one summarised finding below
  "perc:alignment.dominantEdges", "perc:responsiveness.slowInteractionEvents",
  "ltr:capitalisation.stylesFound", "perc:topBand.contentBearing", "perc:similarity",
]);

/** Every issue-shaped signal in raw output, generically (the harness's independent enumerator). */
export function signals(probe, raw) {
  const out = [];
  const walk = (v, path) => {
    if (Array.isArray(v)) {
      if (!v.length || METRIC_PATHS.has(`${probe}:${path}`) || /(^viewport$|(^|\.)(values|samples|labels|destinations|examples|variants|swallowedControls|typeScaleSteps|stylesFound|dominantEdges)(\.|$))/.test(path)) return;
      for (const x of v) out.push({ path, item: x });
      return;
    }
    if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k);
  };
  walk(raw, "");
  // Non-array signals the probes express as values.
  if (probe === "core") {
    if (raw.layout?.horizontalOverflow) out.push({ path: "layout.horizontalOverflow", item: `${raw.layout.horizontalOverflow.scrollWidth}px` });
    if (raw.head && !raw.head.lang) out.push({ path: "head.lang", item: "missing" });
    if (raw.structure && raw.structure.h1Count !== 1) out.push({ path: "structure.h1Count", item: String(raw.structure.h1Count) });
    if (raw.structure && raw.structure.skipLink === false) out.push({ path: "structure.skipLink", item: "missing" });
  }
  if (probe === "heur") {
    if (raw.fitts?.competingPrimaries) out.push({ path: "fitts.competingPrimaries", item: raw.fitts.competingPrimaries.labels.join("|") });
    for (const [k, d] of Object.entries(raw.designSystem || {})) if (d?.verdict && !/consistent/.test(d.verdict)) out.push({ path: `designSystem.${k}`, item: String(d.count) });
    const m = raw.interactionStates?.missing || [];
    if (m.length) out.push({ path: "interactionStates.missing", item: m.join(",") });
  }
  if (probe === "perc") {
    if (raw.emphasis && parseInt(raw.emphasis.proportionBold) > 40) out.push({ path: "emphasis.proportionBold", item: raw.emphasis.proportionBold });
    if (raw.alignment?.strayEdges > 2) out.push({ path: "alignment.strayEdges", item: String(raw.alignment.strayEdges) });
    for (const s of raw.similarity || []) if (s.distinctTreatments >= 3) out.push({ path: "similarity.treatments", item: s.role });
  }
  if (probe === "ltr") {
    if (raw.capitalisation?.mixed) out.push({ path: "capitalisation.mixed", item: raw.capitalisation.stylesFound.join(",") });
    if (raw.punctuation && raw.punctuation.consistent === false) out.push({ path: "punctuation.inconsistent", item: String(raw.punctuation.endingWithPeriod) });
  }
  if (probe === "focus" && raw.verdict) {
    for (const k of ["visibleIndicator", "note_1_4_11", "semantics", "note_thickness"]) if (/^FAIL|thin/.test(raw.verdict[k] || "")) out.push({ path: `verdict.${k}`, item: `${raw.focusedElement.tag} ${raw.focusedElement.text || raw.focusedElement.ariaLabel || ""}` });
  }
  return out;
}

// How each signal reads in the report. [regex on path, severity (fn of ctx), rule, text(item, raw)]
const q = s => `"${String(s ?? "").slice(0, 60)}"`;
const measurable = x => (x.boxWidth ?? 99) >= 16 && (x.contentWidth ?? 0) <= (x.boxWidth ?? 1) * 3;
const RULES = {
  core: [
    [/^contrast\.failures$/, "fail", "contrast-1.4.3", x => `text contrast ${x.ratio}:1, needs ${x.required}:1 — ${q(x.text)} (${x.color} on ${x.background}, ${x.fontSize})`],
    [/^contrast\.unverifiable$/, "info", "contrast-unverifiable", x => `contrast ${x.ratio}:1 can't be verified (${x.warning}) — ${q(x.text)}`],
    [/^tapTargets\.tooSmall$/, c => (c.item.exemptInlineLink ? "info" : c.mobile ? "fail" : "warn"), "target-size-2.5.8", x => `tap target ${x.size}px, under 24×24 — ${x.tag} ${q(x.text)}${x.exemptInlineLink ? " (inline link: exempt)" : ""} (\`${x.selector}\`)`],
    [/^naming\.unnamed$/, "fail", "name-4.1.2", x => `${x.tag}${x.type ? `[${x.type}]` : ""} has no accessible name (\`${x.selector}\`)`],
    [/^naming\.pollutedNames$/, "warn", "polluted-name", x => `accessible name swallows its options: ${q(x.accessibleName)}`],
    [/^naming\.duplicateNames$/, "warn", "same-name-different-place", x => `${x.count} controls named ${q(x.name)} go to different places (${(x.destinations || []).slice(0, 3).join(", ")})`],
    [/^duplicateDestinations$/, "info", "same-place-different-names", x => `${x.href} is linked as ${(x.labels || []).slice(0, 3).map(q).join(", ")}`],
    [/^structure\.skippedLevels$/, "info", "heading-skip", x => `heading level skipped: ${typeof x === "string" ? x : JSON.stringify(x)}`],
    [/^structure\.imagesMissingAlt$/, "fail", "img-alt-1.1.1", x => `image without alt: ${ident(x)}`],
    [/^structure\.h1Count$/, "info", "h1-count", x => `${x} <h1> elements on the screen (one is expected)`],
    [/^structure\.skipLink$/, "info", "skip-link", () => "no skip link to the main content"],
    [/^head\.lang$/, "fail", "html-lang", () => "<html> has no lang"],
    [/^disabledSubmits$/, "warn", "disabled-submit", x => `submit ${q(ident(x))} is disabled`],
    [/^layout\.horizontalOverflow$/, "fail", "sideways-scroll", x => `the page scrolls sideways (${x})`],
    [/^layout\.overflowingElements$/, "warn", "past-right-edge", x => `<${x.selector}> ends at ${x.right}px, past the viewport`],
  ],
  heur: [
    [/^fitts\.competingPrimaries$/, "warn", "competing-primaries", x => `controls styled as primary compete: ${x.split("|").slice(0, 4).map(q).join(", ")}`],
    [/^fitts\.hardestTargets$/, "info", "fitts-hard-target", x => `hard to hit (Fitts ID ${x.index}${x.reachability && x.reachability !== "n/a" ? `, ${x.reachability}` : ""}): ${q(x.text)}`],
    [/^microcopy\.placeholderAsOnlyLabel$/, "warn", "placeholder-as-label", x => `field labelled only by its placeholder ${q(x.placeholder)} (\`${x.selector}\`)`],
    [/^microcopy\.submitBlockedWithoutExplanation$/, "warn", "disabled-submit", x => `submit ${q(x.text)} disabled before the user acted`],
    [/^microcopy\.withoutHelperText$/, "info", "no-helper-text", x => `${x.type} field has no helper text (\`${x.selector}\`)`],
    [/^visualHierarchy\.smallTextUnder12px$/, c => (c.mobile ? "warn" : "info"), "small-text", x => `text under 12px (${x.size}): ${q(x.text)}`],
    [/^interactionStates\.missing$/, x => (/focus,.*focusVisible|focusVisible.*focus/.test(x.item) ? "warn" : "info"), "missing-state-styles", x => `no stylesheet rules for: ${x}`],
    [/^interactionStates\.pointerCursorMissing$/, "info", "no-pointer-cursor", x => `clickable without a pointer cursor: ${q(ident(x))}`],
    [/^cognitiveLoad\.longSelects$/, "info", "long-select", x => `${ident(x)}: ${x.note || "long select"}`],
    [/^designSystem\./, "info", "design-system-drift", (x, p) => `${p.split(".")[1].replace(/^distinct/, "").replace(/([A-Z])/g, " $1").trim().toLowerCase()}: ${x} distinct values (above a typical scale)`],
  ],
  perc: [
    [/^proximity\.uniformlySpacedGroups$/, "info", "gestalt-proximity", x => `items spaced uniformly, so groups don't read as groups: ${ident(x)}`],
    [/^proximity\.orphanedHeadings$/, "info", "orphaned-heading", x => `heading sits closer to the content above than below: ${q(ident(x))}`],
    [/^similarity\.treatments$/, "info", "gestalt-similarity", x => `${x}: 3+ visual treatments for one kind of control`],
    [/^alignment\.strayEdges$/, "info", "grid-stray-edges", x => `${x} blocks off the grid's dominant edges`],
    [/^chunking$/, "info", "miller-chunking", x => `${ident(x)}: ${x.items ?? x.count ?? ""} items without grouping`],
    [/^emphasis\.proportionBold$/, "info", "emphasis-inflation", x => `${x} of on-screen text is semibold or heavier — weight has stopped carrying hierarchy`],
    [/^affordance\.indistinctInlineLinks$/, "warn", "indistinct-link", x => `inline link not distinguishable from text: ${q(ident(x))}`],
    [/^affordance\.noPointerCursor$/, "info", "no-pointer-cursor", x => `clickable without a pointer cursor: ${q(ident(x))}`],
    [/^constraints$/, "info", "input-constraints", x => `${x.selector || "input"}: ${x.issue || x.note || "missing input constraint"}`],
  ],
  ltr: [
    // "0 posts" is a style choice ("No posts yet"), and numbers in stat tiles and tables aren't empty states: info.
    [/^pluralCandidates$/, x => (/zero/i.test(x.item.issue || "") ? "info" : "warn"), "plural", x => `${q(x.rendered)} — ${x.issue || "plural template"}`],
    [/^formatting\.ambiguousDates$/, "warn", "ambiguous-date", x => `ambiguous date ${q(x.rendered)}`],
    [/^formatting\.ungroupedNumbers$/, "info", "ungrouped-number", x => `${q(x.rendered)} — write ${x.suggested}`],
    // A box under 16px wide (or text 3× its box) is a collapsed or visually-hidden element, not text about to clip.
    [/^expansionHeadroom\.tightControls$/, c => (c.item.alreadyClipped && measurable(c.item) ? "warn" : "info"), "no-headroom", x => measurable(x) ? `${q(x.text)} fills ${x.fill} of its box${x.alreadyClipped ? " and is already clipped" : ""}` : `${q(x.text)} sits in a ${x.boxWidth}px box (collapsed or visually hidden — check it's meant to be)`],
    [/^concatenation\.fragments$/, "info", "concatenated-sentence", x => `sentence built from fragments: ${q(x.parentText)}`],
    [/^foreignRuns\.runs$/, x => (x.item.hasLangAttribute ? "info" : "info"), "foreign-run-no-lang", x => `${x.script} text${x.hasLangAttribute ? "" : " without lang"}: ${q(x.text)}`],
    [/^truncation\.clipped$/, "info", "clipped", x => `text clipped by ${x.shortfall}: ${q(x.full)}`],
    [/^capitalisation\.mixed$/, "info", "case-drift", x => `mixed label case: ${x}`],
    [/^punctuation\.inconsistent$/, "info", "helper-punctuation", x => `${x} helper texts end with a period, the rest don't`],
    [/^capitalisation\.samples/, null],
  ],
  focus: [
    [/^verdict\.visibleIndicator$/, "fail", "focus-visible-2.4.7", x => `${x}: no visible focus indicator`],
    [/^verdict\.note_1_4_11$/, "fail", "focus-contrast-1.4.11", (x, p, raw) => `${x}: focus ring ${raw.verdict.contrastRatio}:1 (${raw.indicator.outlineColor} on ${raw.indicator.backgroundBehind}), needs 3:1`],
    [/^verdict\.semantics$/, "warn", "focusable-no-role", x => `${x}: focusable with no role — announced as text, no Space/Enter for free`],
    [/^verdict\.note_thickness$/, "info", "thin-ring", (x, p, raw) => `${x}: focus ring ${raw.indicator.outlineWidth} wide (2px recommended, SC 2.4.13 AAA)`],
  ],
};

/** Findings for one probe run: [{ unit, sev, rule, text, selector, path }]. */
export function probeFindings(probe, raw, ctx) {
  const res = [];
  for (const s of signals(probe, raw)) {
    const r = (RULES[probe] || []).find(([re]) => re.test(s.path));
    if (r && r[1] === null) continue;
    const c = { ...ctx, item: s.item };
    const sev = !r ? "info" : typeof r[1] === "function" ? r[1](c) : r[1];
    const rule = r ? r[2] : s.path.replace(/\./g, "-");
    const text = r ? r[3](s.item, s.path, raw) : `${s.path}: ${ident(s.item)}`;
    const themed = THEMED.test(`${probe}:${s.path}`);
    // key: one finding per rule × thing (two probes saying the same thing merge); viewport only where it matters.
    const perView = sev !== "info" && probe !== "ltr";
    res.push({ unit: unitOf(probe, s.path, s.item, ctx.viewport, ctx.theme), key: `${rule}|${ident(s.item)}${perView ? "@" + ctx.viewport : ""}${themed ? "/" + ctx.theme : ""}`, sev, rule, text, selector: s.item?.selector || null, path: s.path });
  }
  return res;
}
