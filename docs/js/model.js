// Cooked Monitor — the timeline model. Pure functions, no DOM; runs in the
// browser and under `node --test`. See METHODOLOGY.md for the reasoning.

export const NOW = 2026.97; // data vintage: December 2026

export const DEFAULT_PARAMS = {
  agiYear: 2030,      // year AI can do ~all cognitive work a remote human can
  adoption: 1.0,      // multiplier on adoption lag (0.5 = fast, 2 = slow)
  robotLagAfterAgi: 5,// years after AGI for a typical robot domain to hit 50% (scaled by difficulty)
  fullyCooked: 0.8,   // realised automation share that counts as "job gone"
  wellDone: 0.5,
};

// Doneness tiers on automation share (0–1)
export const TIERS = [
  { key: 'raw',         label: 'Raw',         min: 0.0 },
  { key: 'rare',        label: 'Rare',        min: 0.1 },
  { key: 'medium-rare', label: 'Medium rare', min: 0.25 },
  { key: 'medium',      label: 'Medium',      min: 0.4 },
  { key: 'well-done',   label: 'Well done',   min: 0.6 },
  { key: 'burnt',       label: 'Burnt',       min: 0.8 },
];

export function tierOf(share) {
  let t = TIERS[0];
  for (const tier of TIERS) if (share >= tier.min) t = tier;
  return t;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Share of an occupation's non-physical tasks AI can do today (0–1). */
export function cognitiveExposure(occ) {
  const nonPhys = Math.max(0.05, 1 - occ.phys);
  return clamp(occ.x / nonPhys + (occ.eAdd || 0), 0, 1);
}

/** Share of exposed work fully automatable today: global prior, or the
 * occupation's own value when tracked work-sample benchmarks provide one. */
const autoNow = occ => (occ.auto != null ? occ.auto : AUTOMATABLE_NOW);

/** AI progress 0→1 between now and the AGI year. Before NOW, decays back. */
/** min(u, 1) with the corner rounded over +/-w, so curves have no sharp kinks. */
function softMin1(u, w = 0.15) {
  if (u <= 1 - w) return u;
  if (u >= 1 + w) return 1;
  return u - (u - 1 + w) ** 2 / (4 * w);
}

function progress(t, p) {
  if (t <= NOW) return 0;
  return softMin1(Math.max(0, (t - NOW) / Math.max(0.25, p.agiYear - NOW)));
}

/** Share of *exposed* tasks AI can fully do (not just speed up) today.
 * Exposure measures (Eloundou beta, Microsoft applicability) count tasks AI
 * can help with; automation needs more. Anthropic's Economic Index finds
 * roughly half of observed usage is automation-style (directive) — so 0.5. */
export const AUTOMATABLE_NOW = 0.5;

/** Cognitive tasks technically automatable at time t. */
export function cognitiveAt(occ, t, p) {
  const cap = 1 - occ.hp;
  const e = Math.min(cap, cognitiveExposure(occ));
  if (t <= NOW) {
    // Capability was far lower a few years ago (METR task horizons double
    // every ~7 months), so extrapolate backwards steeply (tau = 1y).
    return e * autoNow(occ) * Math.exp((t - NOW) / 1.0);
  }
  const prog = progress(t, p);
  // Already-exposed tasks go from "assisted" to "fully automated" by 60% of
  // the way to AGI; harder (unexposed) work unlocks later on a convex curve.
  const a0 = autoNow(occ);
  const s = a0 + (1 - a0) * softMin1(prog / 0.6);
  const a = 0.7 + 1.8 * (1 - e);
  return e * s + (cap - e) * Math.pow(prog, a);
}

/** Year robots do 50% of a domain's tasks. AGI pulls it forward, but hardware
 * still has to be designed, built and deployed: harder domains (later baseline
 * y50) keep a longer post-AGI lag (0.3x to 1.5x of robotLagAfterAgi). */
export function robotY50(domain, p) {
  const difficulty = clamp((domain.y50 - NOW) / 15, 0.3, 1.5);
  return Math.min(domain.y50, p.agiYear + p.robotLagAfterAgi * difficulty);
}

/** Robot domain logistic. y50 pulls forward if AGI arrives first. */
export function robotAt(domain, t, p) {
  const r0 = clamp(domain.readiness_2026, 0.005, 0.95);
  const y50 = robotY50(domain, p);
  let k;
  if (y50 - NOW > 0.5) k = Math.log((1 - r0) / r0) / (y50 - NOW);
  else k = 0.6;
  k = clamp(k, 0.15, 1.5);
  return 1 / (1 + Math.exp(-k * (t - y50)));
}

/** Technically automatable share of the whole job at time t. */
export function techShare(occ, domain, t, p) {
  const cap = 1 - occ.hp;
  const c = cognitiveAt(occ, t, p);
  const r = Math.min(cap, robotAt(domain, t, p));
  return (1 - occ.phys) * c + occ.phys * r;
}

/** Realised (actually-replaced) share: technical share delayed by adoption lag. */
// Adoption isn't one date: some employers move well before the typical lag and
// some well after. Spread each job's lag over +/-LAG_SPREAD of itself (triangular
// weights). This also keeps jobs that share a lag from all switching over in the
// same year, which made the national curve lumpy.
export const LAG_SPREAD = 0.5;
const SPREAD_PTS = [[-1, 1], [-0.5, 2], [0, 3], [0.5, 2], [1, 1]].map(([d, w]) => [d, w / 9]);
// Small fixed per-job offset (from the SOC code) so the 800+ jobs that share a
// round-number lag don't all step at once; averages out to zero.
const jitterCache = new Map();
function lagJitter(soc = '') {
  let j = jitterCache.get(soc);
  if (j == null) {
    let h = 2166136261;
    for (let i = 0; i < soc.length; i++) h = Math.imul(h ^ soc.charCodeAt(i), 16777619);
    j = ((h >>> 0) / 4294967295 - 0.5) * 0.3; // -0.15 .. +0.15
    jitterCache.set(soc, j);
  }
  return j;
}
export function realisedShare(occ, domain, t, p) {
  const lag = Math.max(0.5, occ.lag + (occ.lagAdd || 0)) * (1 + lagJitter(occ.soc)) * p.adoption;
  let v = 0;
  for (const [d, w] of SPREAD_PTS) v += w * techShare(occ, domain, t - lag * (1 + d * LAG_SPREAD), p);
  return v;
}

/** First year (0.1y resolution) the realised share crosses `threshold`, or null. */
export function crossingYear(occ, domain, threshold, p, until = 2100) {
  if ((1 - occ.hp) < threshold - 1e-9) return null; // human-premium floor
  for (let t = 2020; t <= until; t += 0.1) {
    if (realisedShare(occ, domain, t, p) >= threshold) return Math.round(t * 10) / 10;
  }
  return null;
}

export function analyse(occ, domains, p = DEFAULT_PARAMS) {
  const dom = domains[occ.dom] || domains.general;
  const techNow = techShare(occ, dom, NOW, p);
  return {
    techNow,
    exposure: occ.x,
    tierNow: tierOf(techNow),
    cogNow: cognitiveExposure(occ),
    robotNow: robotAt(dom, NOW, p),
    wellDone: crossingYear(occ, dom, p.wellDone, p),
    fullyCooked: crossingYear(occ, dom, p.fullyCooked, p),
  };
}

/** Employment-weighted aggregate of the realised share for a set of occupations. */
export function weightedRealised(occs, domains, t, p) {
  let num = 0, den = 0;
  for (const o of occs) {
    const w = o.emp || 0;
    num += w * realisedShare(o, domains[o.dom] || domains.general, t, p);
    den += w;
  }
  return den ? num / den : 0;
}

export function weightedTech(occs, domains, t, p) {
  let num = 0, den = 0;
  for (const o of occs) {
    const w = o.emp || 0;
    num += w * techShare(o, domains[o.dom] || domains.general, t, p);
    den += w;
  }
  return den ? num / den : 0;
}

/** Employment-weighted median of a per-occupation year (nulls = never → Infinity). */
export function weightedMedianYear(items) {
  const xs = items.map(d => ({ y: d.year == null ? Infinity : d.year, w: d.w || 0 }))
    .sort((a, b) => a.y - b.y);
  const total = xs.reduce((s, d) => s + d.w, 0);
  let acc = 0;
  for (const d of xs) { acc += d.w; if (acc >= total / 2) return d.y; }
  return Infinity;
}
