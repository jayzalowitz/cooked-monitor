// The story layer: plain-English, quotable sentences computed live from the model.
// Every sentence that contains a number is built here or next to its chart, so the
// numbers a reader quotes always match the scenario on screen.
import { el, pct, yr, jobsWords, jobsK, copyButton, quote, pageURL, tierColor, TIER_RANGE, steakIcon, upperFirst, shortTitle } from './util.js';

// How to say each forecast preset in a sentence.
const PRESET_TEXT = {
  'AI 2027 scenario': { name: 'The AI 2027 scenario', noun: 'the AI 2027 scenario', as: 'the year the AI 2027 scenario imagines' },
  "OpenAI's goal": { name: "OpenAI's goal: an AI researcher", noun: "OpenAI's goal of an AI researcher by 2028", as: 'when OpenAI aims to have an AI that does AI research' },
  'Kurzweil': { name: "Ray Kurzweil's forecast", noun: "Ray Kurzweil's date for human-level AI", as: "Ray Kurzweil's date for human-level AI" },
  'Metaculus': { name: 'Metaculus community forecast', noun: 'the Metaculus community forecast', as: "the Metaculus community's date for general AI" },
  'Superforecasters': { name: "Superforecasters' median", noun: "the superforecasters' median forecast", as: "superforecasters' median for human-level AI" },
  'AI experts': { name: "AI researchers' median", noun: "AI researchers' median forecast", as: "AI researchers' median for human-level AI" },
  'Slow': { name: 'A slow path (illustrative)', noun: 'an illustrative slow path', as: 'an illustrative slow path' },
};
const presetText = p => PRESET_TEXT[p.label] || { name: `${p.label} forecast`, noun: `the ${p.label} forecast`, as: `the ${p.label} forecast` };

export function presetFor(ctx) {
  return (ctx.scenarios.presets || []).find(p => p.year === ctx.state.agiYear) || null;
}
/** Short name of the scenario for the readout ("Metaculus community forecast"). */
export function scenarioName(ctx) {
  const p = presetFor(ctx);
  return p ? presetText(p).name : 'Your own scenario';
}
/** "assuming the singularity hits in 2030 (the Metaculus community forecast)" + settings. */
export function scenarioPhrase(ctx, { settings = true } = {}) {
  const { state } = ctx;
  const p = presetFor(ctx);
  let s = `assuming the singularity hits in ${state.agiYear}`;
  if (p) s += ` (${presetText(p).noun})`;
  if (settings) {
    if (state.adoption < 1) s += ' and fast adoption';
    else if (state.adoption > 1) s += ' and slow adoption';
    if (!state.useSignals) s += ', baseline model without tracked evidence';
  }
  return s;
}
export function settingsSummary(ctx) {
  const { state } = ctx;
  const a = state.adoption < 1 ? 'Fast' : state.adoption > 1 ? 'Slow' : 'Normal';
  return `${a} adoption · evidence ${state.useSignals ? 'on' : 'off'}`;
}
/** Query params that reopen the current scenario (singularity year always explicit). */
export function scenarioParams(ctx, extra = {}) {
  const { state } = ctx;
  return {
    agi: state.agiYear,
    adopt: state.adoption !== 1 ? state.adoption : null,
    signals: state.useSignals ? null : 'off',
    ...extra,
  };
}

/** First year the employment-weighted *actually replaced* share reaches `threshold`.
 * That share never falls over time, so a yearly scan plus bisection is exact enough. */
export function weightedCrossing(M, occs, doms, threshold, p, from = 2024, to = 2100) {
  const f = t => M.weightedRealised(occs, doms, t, p);
  if (f(to) < threshold) return null;
  let hi = null;
  for (let t = from; t <= to; t += 1) if (f(t) >= threshold) { hi = t; break; }
  if (hi == null) return null;
  let lo = hi - 1;
  for (let i = 0; i < 10; i++) { const mid = (lo + hi) / 2; if (f(mid) >= threshold) hi = mid; else lo = mid; }
  return hi;
}

export function computeStory(ctx) {
  const { M, occupations, domains, results, state } = ctx;
  const p = ctx.params();
  const emp = o => o.emp || 0;
  const totalK = occupations.reduce((s, o) => s + emp(o), 0);
  const techNow = M.weightedTech(occupations, domains, M.NOW, p);
  const atAgi = M.weightedRealised(occupations, domains, state.agiYear, p);
  const halfYear = weightedCrossing(M, occupations, domains, 0.5, p);
  const medFC = M.weightedMedianYear(occupations.map(o => ({ year: results.get(o.soc).fullyCooked, w: emp(o) })));
  let fc2035 = 0, never = 0;
  const tiers = M.TIERS.map(t => ({ ...t, k: 0 }));
  const tierIdx = Object.fromEntries(M.TIERS.map((t, i) => [t.key, i]));
  for (const o of occupations) {
    const r = results.get(o.soc);
    if (r.fullyCooked == null) never += emp(o);
    else if (Math.round(r.fullyCooked) <= 2035) fc2035 += emp(o);
    tiers[tierIdx[r.tierNow.key]].k += emp(o);
  }
  const neverEx = occupations.filter(o => results.get(o.soc).fullyCooked == null)
    .sort((a, b) => emp(b) - emp(a)).slice(0, 3).map(o => shortTitle(o.title).toLowerCase());
  // Industries ranked by when they are fully cooked (employment-weighted median).
  const { T, tracker } = ctx;
  const byInd = new Map();
  for (const o of occupations) {
    const k = T.industryOf(o.soc, tracker.industries);
    (byInd.get(k) || byInd.set(k, []).get(k)).push({ year: results.get(o.soc).fullyCooked, w: emp(o) });
  }
  const industries = tracker.industries
    .map(i => ({ label: i.label, year: M.weightedMedianYear(byInd.get(i.key) || []) }))
    .filter(i => isFinite(i.year))
    .sort((a, b) => a.year - b.year);
  return { totalK, techNow, atAgi, halfYear, medFC, fc2035, never, neverEx, tiers, industries };
}

/** 0.36 -> "more than 1 in 3"; 0.25 -> "1 in 4"; 0.56 -> "more than half". */
const oneIn = f => {
  if (f >= 0.5) return Math.abs(f - 0.5) < 0.01 ? 'half of them' : 'more than half';
  const r = Math.round(1 / f);
  if (Math.abs(f - 1 / r) < 0.01) return `1 in ${r}`;
  return `more than 1 in ${Math.ceil(1 / f)}`;
};

const listAnd = xs => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

// ------------------------------------------------------------------ hero
export function renderHero(ctx, S) {
  const { state } = ctx;
  const p = presetFor(ctx);
  const dek = document.getElementById('hero-dek');
  const b = t => el('strong', {}, t);
  const as = p ? `, ${presetText(p).as},` : ',';
  const share2035 = S.fc2035 / S.totalK;
  const parts = [];
  if (S.fc2035 >= 1) {
    parts.push(el('mark', {}, upperFirst(jobsWords(S.fc2035))), ` US jobs, ${oneIn(share2035)}, are `,
      el('mark', {}, 'fully cooked'), ' by ', b('2035'), `: 80% of the work automated. `);
  }
  parts.push('AI and robots can already do ', b(pct(S.techNow)), ' of the work Americans are paid to do. ',
    `If the singularity hits in `, b(String(state.agiYear)), `${as} `);
  if (S.halfYear) parts.push('half of all US work is actually automated by ', b(yr(S.halfYear)), '.');
  else parts.push('less than half of US work is ever automated.');
  dek.replaceChildren(...parts);

  // the doneness "menu": US jobs by how cooked they are today
  const box = document.getElementById('hero-scale');
  const max = Math.max(...S.tiers.map(t => t.k)) || 1;
  const list = el('ol', { class: 'menu', 'aria-label': 'US jobs by doneness today' });
  S.tiers.forEach((t, i) => {
    list.append(el('li', {},
      steakIcon(t.key, i),
      el('span', { class: 'm-name' }, t.label, el('span', { class: 'm-range' }, TIER_RANGE[t.key])),
      el('span', { class: 'm-bar', 'aria-hidden': 'true' }, el('span', { style: `width:${(t.k / max) * 100}%;background:${tierColor(t.key)}` })),
      el('span', { class: 'm-val' }, t.k >= 1 ? jobsK(t.k) : '0', el('small', {}, 'jobs'))));
  });
  box.replaceChildren(list,
    el('p', { class: 'menu-foot' }, 'Bars: today\'s 164 million US jobs by the share of their work machines could already do. ',
      el('strong', {}, 'Burnt means fully cooked:'), ' 80% of the work automated, the job as we know it gone.'));
}

// ------------------------------------------------------------------ findings
export function renderFindings(ctx, S) {
  const { state, M } = ctx;
  const scen = scenarioPhrase(ctx);
  const url = () => pageURL(scenarioParams(ctx), 'findings');
  const share2035 = S.fc2035 / S.totalK;
  const big = (n, unit) => (unit ? [n, el('small', {}, unit)] : [n]);
  const splitWords = s => { const m = String(s).match(/^([\d.,]+) (million)$/); return m ? big(m[1], m[2]) : big(s); };
  const neverEx = S.neverEx.length ? `, such as ${listAnd(S.neverEx)}` : '';
  const items = [
    {
      tier: 'well-done', big: S.fc2035 >= 1 ? splitWords(jobsWords(S.fc2035)) : big('None'),
      say: S.fc2035 >= 1 ? `of today's ${jobsWords(S.totalK)} US jobs, ${pct(share2035)}, are fully cooked by 2035.` : `of today's ${jobsWords(S.totalK)} US jobs is fully cooked by 2035.`,
      q: S.fc2035 >= 1 ? `${upperFirst(jobsWords(S.fc2035))} of today's ${jobsWords(S.totalK)} US jobs (${pct(share2035)}) will be fully cooked, 80% automated, by 2035, ${scen}.` : `None of today's ${jobsWords(S.totalK)} US jobs is fully cooked by 2035, ${scen}.`,
      note: `Counted at today's employment. ${upperFirst(scen)}.`,
    },
    {
      tier: M.tierOf(S.techNow).key, big: big(pct(S.techNow)),
      say: 'of the work Americans are paid to do could already be done by AI and robots.',
      q: `AI and robots could already do ${pct(S.techNow)} of the work Americans are paid to do.`,
      note: 'Today, December 2026: what is technically possible, before employers act on it.',
    },
    S.industries.length && {
      tier: 'burnt', big: big(yr(S.industries[0].year)),
      say: `is when ${S.industries[0].label.toLowerCase()} becomes the first industry to be fully cooked.`,
      q: `${S.industries[0].label} will be the first US industry to be fully cooked, with 80% of its work automated, by ${yr(S.industries[0].year)}, ${scen}.`,
      note: `${S.industries.length > 1 ? `Next: ${S.industries.slice(1, 3).map(i => `${i.label.toLowerCase()} (${yr(i.year)})`).join(', ')}. ` : ''}${upperFirst(scen)}.`,
    },
    {
      tier: 'medium', big: big(S.halfYear ? yr(S.halfYear) : 'Never'),
      say: S.halfYear ? 'is the year half of all US work is actually automated.' : 'is when half of US work gets automated, in this scenario.',
      q: S.halfYear ? `Half of all US work will actually be automated by ${yr(S.halfYear)}, ${scen}.` : `Less than half of US work is ever automated, ${scen}.`,
      note: `${upperFirst(scen)}.`,
    },
    {
      tier: 'burnt', big: big(yr(S.medFC)),
      say: 'is the year the typical US job is fully cooked: 80% of its work automated.',
      q: `The typical US job will be fully cooked, with 80% of its work automated, by ${yr(S.medFC)}, ${scen}.`,
      note: `Middle job of ${ctx.occupations.length} occupations, weighted by how many people do each. ${upperFirst(scen)}.`,
    },
    {
      tier: 'raw', big: splitWords(jobsWords(S.never)),
      say: `jobs never fully cook, because people or the law insist a human does a big part of the work${neverEx}.`,
      q: `${upperFirst(jobsWords(S.never))} US jobs never fully cook, because people or the law insist a human does a big part of the work${neverEx}.`,
      note: 'Jobs where at least 20% of the work stays human by preference or law.',
    },
  ].filter(Boolean);
  const grid = document.getElementById('findings-grid');
  grid.replaceChildren(...items.map(f => el('article', { class: 'finding' },
    el('span', { class: 'tick', style: `background:${tierColor(f.tier)}`, 'aria-hidden': 'true' }),
    el('div', { class: 'big' }, ...f.big),
    el('p', { class: 'say' }, f.say),
    el('p', { class: 'assume' }, f.note),
    el('div', { class: 'actions' }, copyButton(() => quote(f.q, url()), { label: 'Copy this stat', title: f.q })))));
  document.getElementById('findings-dek').replaceChildren(
    'Computed live, ', el('strong', {}, scen), '. Change the scenario and they change. ',
    'Copy any of them with its source and a link that reopens this exact scenario.');
}
