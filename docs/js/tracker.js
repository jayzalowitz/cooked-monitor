// Cooked Monitor — tracker: turns the dated signal log + benchmark results in
// data/tracker/ into model adjustments "as of" any date. Pure functions, no DOM.

import * as M from './model.js';

// Caps on the *cumulative* effect of all signals (per occupation / domain).
export const CAPS = { exposure_add: 0.15, lag_add: 3, robot_y50_add: 4 };
// Work-sample benchmark at human-expert parity -> this share of exposed work
// counts as fully automatable now.
export const AUTO_AT_PARITY = 0.9;
export const AUTO_MIN = 0.15;
/** Benchmarks that test an occupation directly count this many times over. */
export const OWN_WEIGHT = 2;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** "2026-12" or "2026-12-18" -> decimal year (mid-month if no day). */
export function dateToYear(s) {
  const [y, m, d] = String(s).split('-').map(Number);
  return y + ((m || 6) - 1) / 12 + ((d || 15) - 1) / 365;
}

export function industryOf(soc, industries) {
  let best = null, len = -1;
  for (const ind of industries) {
    for (const r of ind.rules) if (soc.startsWith(r) && r.length > len) { best = ind.key; len = r.length; }
  }
  return best;
}

/** Best score so far for a benchmark, as of a decimal year. */
export function bestAsOf(bench, asOf = Infinity) {
  let best = null;
  for (const pt of bench.series) {
    if (dateToYear(pt.date) > asOf) continue;
    if (!best || (bench.higher_is_better === false ? pt.score < best.score : pt.score > best.score)) best = pt;
  }
  return best;
}

/** How close a work-sample benchmark is to human-expert parity (0..1). */
export function parity(bench, asOf = Infinity) {
  const b = bestAsOf(bench, asOf);
  if (!b) return null;
  return clamp(b.score / (bench.human_baseline || 1), 0, 1);
}

/**
 * Compute adjustments as of a decimal year.
 * Returns { occ: Map<soc, {auto, eAdd, lagAdd, evidence[]}>, dom: Map<domain, y50Add> }
 */
export function adjustmentsAsOf(tracker, occupations, asOf = Infinity) {
  const industries = tracker.industries;
  const indOf = new Map(occupations.map(o => [o.soc, industryOf(o.soc, industries)]));
  const occ = new Map(occupations.map(o => [o.soc, { auto: null, eAdd: 0, lagAdd: 0, evidence: [] }]));
  const dom = new Map();

  // 1) work-sample benchmarks -> automatable-now share.
  // Partial pooling: an occupation averages every work-sample benchmark in its
  // industry, and benchmarks that test that occupation directly count double.
  // One noisy benchmark can't swing a job on its own.
  const byInd = new Map();
  for (const b of tracker.benchmarks) {
    if (!b.work_sample) continue;
    const par = parity(b, asOf);
    if (par == null) continue;
    const entry = { id: b.id, name: b.name, par, w: b.weight || 1, socs: new Set(b.occupations || []) };
    (byInd.get(b.industry) || byInd.set(b.industry, []).get(b.industry)).push(entry);
  }
  for (const o of occupations) {
    const list = byInd.get(indOf.get(o.soc));
    if (!list) continue;
    let sw = 0, sp = 0;
    for (const e of list) {
      const w = e.w * (e.socs.has(o.soc) ? OWN_WEIGHT : 1);
      sw += w; sp += w * e.par;
    }
    const a = occ.get(o.soc);
    a.auto = clamp(AUTO_AT_PARITY * (sp / sw), AUTO_MIN, AUTO_AT_PARITY);
    const own = list.filter(e => e.socs.has(o.soc));
    const shown = (own.length ? own : list).slice().sort((x, y) => y.w - x.w);
    a.evidence.push(...shown.map(e => ({ kind: 'benchmark', id: e.id, text: `${e.name}: ${Math.round(e.par * 100)}% of expert level` })));
  }

  // 2) signal effects
  for (const s of tracker.signals) {
    if (!s.effect || dateToYear(s.date) > asOf) continue;
    const { param, value } = s.effect;
    if (param === 'robot_y50_add') {
      dom.set(s.domain, clamp((dom.get(s.domain) || 0) + value, -CAPS.robot_y50_add, CAPS.robot_y50_add));
      continue;
    }
    // Scope: listed occupations > the industry's occupations in the signal's
    // robot domain > the whole industry.
    const targets = s.occupations && s.occupations.length
      ? s.occupations.filter(soc => occ.has(soc))
      : occupations.filter(o => indOf.get(o.soc) === s.industry && (!s.domain || o.dom === s.domain)).map(o => o.soc);
    for (const soc of targets) {
      const a = occ.get(soc);
      if (param === 'exposure_add') a.eAdd = clamp(a.eAdd + value, -CAPS.exposure_add, CAPS.exposure_add);
      if (param === 'lag_add') a.lagAdd = clamp(a.lagAdd + value, -CAPS.lag_add, CAPS.lag_add);
      a.evidence.push({ kind: 'signal', id: s.id, text: s.title });
    }
  }
  return { occ, dom, indOf };
}

/** Apply adjustments: returns new occupation + domain objects (inputs untouched). */
export function applyAdjustments(occupations, domains, adj) {
  const occs = occupations.map(o => {
    const a = adj.occ.get(o.soc);
    return a ? { ...o, auto: a.auto, eAdd: a.eAdd, lagAdd: a.lagAdd, ind: adj.indOf.get(o.soc) } : { ...o, ind: adj.indOf.get(o.soc) };
  });
  const doms = {};
  for (const [k, d] of Object.entries(domains)) {
    const add = adj.dom.get(k) || 0;
    doms[k] = add ? { ...d, y50: d.y50 + add, y50Shift: add } : d;
  }
  return { occs, doms };
}

/** Employment-weighted median well-done / fully-cooked years for a set of occupations. */
export function industryYears(occs, doms, p) {
  const items = occs.map(o => ({ o, r: M.analyse(o, doms, p) }));
  return {
    wellDone: M.weightedMedianYear(items.map(d => ({ year: d.r.wellDone, w: d.o.emp }))),
    fullyCooked: M.weightedMedianYear(items.map(d => ({ year: d.r.fullyCooked, w: d.o.emp }))),
    techNow: M.weightedTech(occs, doms, M.NOW, p),
  };
}

/**
 * How an industry's projection moved as evidence arrived: one point per
 * distinct evidence date (plus a "no evidence" baseline point).
 */
export function projectionHistory(tracker, occupations, domains, industryKey, p, since = 2023) {
  const members = occupations.filter(o => industryOf(o.soc, tracker.industries) === industryKey);
  const dates = new Set();
  for (const s of tracker.signals) if (s.industry === industryKey && s.effect) dates.add(dateToYear(s.date));
  for (const b of tracker.benchmarks) {
    if (b.industry !== industryKey || !b.work_sample) continue;
    for (const pt of b.series) dates.add(dateToYear(pt.date));
  }
  // robot-domain signals touching this industry's domains
  const memberDoms = new Set(members.map(o => o.dom));
  for (const s of tracker.signals) if (s.effect && s.effect.param === 'robot_y50_add' && memberDoms.has(s.domain)) dates.add(dateToYear(s.date));
  const ts = [...dates].filter(t => t >= since).sort((a, b) => a - b);
  const pts = [];
  const base = industryYears(members, domains, p);
  pts.push({ t: since, ...base, baseline: true });
  for (const t of ts) {
    const adj = adjustmentsAsOf(tracker, members, t);
    const { occs, doms } = applyAdjustments(members, domains, adj);
    pts.push({ t, ...industryYears(occs, doms, p) });
  }
  return { members, points: pts, baseline: base };
}
