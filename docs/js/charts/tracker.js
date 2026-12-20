// Industry tracker: per-industry table, leading-indicator benchmarks ("previews"),
// projection-over-time chart, and the signal feed. Plus a preview box on job cards.
import { SERIES, INK, svgIn, chartWidth, tipOn, showTip, hideTip, el, pct, yr, jobsK, linkTo, hostOf } from '../util.js';
const d3 = window.d3;

const TYPE_LABEL = {
  benchmark: 'Benchmark', adoption: 'Adoption', deployment: 'Deployment', layoffs_hiring: 'Jobs & hiring',
  regulation: 'Regulation', study: 'Study', product: 'Product', funding: 'Funding', incident: 'Incident',
};
const PARAM_LABEL = {
  exposure_add: v => `${v > 0 ? '+' : ''}${Math.round(v * 100)} pts AI exposure`,
  lag_add: v => `adoption ${v < 0 ? 'faster' : 'slower'} by ${Math.abs(v)} yr`,
  robot_y50_add: v => `robots ${v < 0 ? 'arrive' : 'delayed'} ${Math.abs(v)} yr ${v < 0 ? 'sooner' : ''}`.trim(),
};
export const effectText = e => (e && PARAM_LABEL[e.param] ? PARAM_LABEL[e.param](e.value) : null);

let typeFilter = null;
let baseCache = { key: null, byInd: null };

function industryStats(ctx) {
  const { T, tracker, baseOccupations, baseDomains, adjusted, state } = ctx;
  const p = ctx.params();
  const key = `${state.agiYear}|${state.adoption}`;
  if (baseCache.key !== key) {
    const byInd = {};
    for (const ind of tracker.industries) {
      const baseM = baseOccupations.filter(o => T.industryOf(o.soc, tracker.industries) === ind.key);
      const adjM = adjusted.occs.filter(o => o.ind === ind.key);
      byInd[ind.key] = {
        base: T.industryYears(baseM, baseDomains, p),
        adj: T.industryYears(adjM, adjusted.doms, p),
        jobs: d3.sum(baseM, o => o.emp),
        n: baseM.length,
      };
    }
    baseCache = { key, byInd };
  }
  return baseCache.byInd;
}

const fin = v => v != null && isFinite(v);
function shift(a, b) {
  if (!fin(a) || !fin(b)) return '';
  const d = b - a;
  if (Math.abs(d) < 0.25) return 'no change';
  return `${Math.abs(d).toFixed(1)} yr ${d < 0 ? 'sooner' : 'later'}`;
}

export function renderTracker(ctx) {
  const { tracker, state, T } = ctx;
  if (!tracker.industries.length) return;
  const stats = industryStats(ctx);
  const latest = {}, counts = {};
  for (const s of tracker.signals) {
    counts[s.industry] = (counts[s.industry] || 0) + 1;
    if (!latest[s.industry] || s.date > latest[s.industry]) latest[s.industry] = s.date;
  }
  const preview = {};
  for (const b of tracker.benchmarks) {
    if (!b.work_sample) continue;
    const par = T.parity(b);
    if (par == null) continue;
    if (!preview[b.industry] || par > preview[b.industry].par) preview[b.industry] = { par, b };
  }

  // ---- industry table ----
  const rows = tracker.industries.map(ind => ({ ind, s: stats[ind.key] }))
    .sort((a, b) => (fin(a.s.adj.fullyCooked) ? a.s.adj.fullyCooked : 9999) - (fin(b.s.adj.fullyCooked) ? b.s.adj.fullyCooked : 9999));
  const tbl = el('table', { class: 'ind-table' });
  tbl.append(el('thead', {}, el('tr', {},
    el('th', {}, 'Industry'), el('th', { class: 'n' }, 'Jobs'), el('th', {}, 'Best real-work test score vs experts'),
    el('th', { class: 'n' }, 'Well done'), el('th', { class: 'n' }, 'Fully cooked'), el('th', {}, 'Moved by evidence'), el('th', { class: 'n' }, 'Signals'))));
  const tb = el('tbody');
  for (const { ind, s } of rows) {
    const pv = preview[ind.key];
    const tr = el('tr', {
      class: `ind-row${state.industry === ind.key ? ' sel' : ''}`, tabindex: 0, role: 'button',
      'aria-label': `${ind.label}: fully cooked ${yr(s.adj.fullyCooked)}`,
      onclick: () => { state.industry = ind.key; renderTracker(ctx); },
      onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); state.industry = ind.key; renderTracker(ctx); } },
    },
    el('td', {}, el('strong', {}, ind.label)),
    el('td', { class: 'n' }, jobsK(s.jobs)),
    el('td', {}, pv ? el('span', { class: 'meter' }, el('span', { class: 'meter-bar' }, el('span', { style: `width:${pv.par * 100}%` })), ` ${pct(pv.par)} · ${pv.b.name}`) : el('span', { class: 'muted' }, 'no real-work test yet')),
    el('td', { class: 'n' }, yr(s.adj.wellDone)),
    el('td', { class: 'n' }, el('strong', {}, yr(s.adj.fullyCooked))),
    el('td', {}, shift(s.base.fullyCooked, s.adj.fullyCooked)),
    el('td', { class: 'n' }, `${counts[ind.key] || 0}${latest[ind.key] ? ` · ${latest[ind.key].slice(0, 7)}` : ''}`));
    tb.append(tr);
  }
  tbl.append(tb);
  document.getElementById('tracker-table').replaceChildren(el('div', { class: 'table-scroll' }, tbl));

  renderDetail(ctx, stats);
}

function renderDetail(ctx, stats) {
  const { tracker, state, T, industryBy, baseOccupations, baseDomains } = ctx;
  const ind = industryBy[state.industry] || tracker.industries[0];
  const s = stats[ind.key];
  const box = document.getElementById('tracker-detail');
  const benches = tracker.benchmarks.filter(b => b.industry === ind.key)
    .sort((a, b) => (b.work_sample - a.work_sample) || ((T.parity(b) || 0) < (T.parity(a) || 0) ? -1 : 1));
  const signals = tracker.signals.filter(x => x.industry === ind.key).sort((a, b) => b.date.localeCompare(a.date));

  const head = el('div', { class: 'ind-head' },
    el('div', {}, el('h3', {}, ind.label), el('div', { class: 'muted' }, `${s.n} occupations · ${jobsK(s.jobs)} jobs`)),
    el('div', { class: 'ind-stats' },
      stat('Well done', yr(s.adj.wellDone), `baseline ${yr(s.base.wellDone)}`),
      stat('Fully cooked', yr(s.adj.fullyCooked), `baseline ${yr(s.base.fullyCooked)} · ${shift(s.base.fullyCooked, s.adj.fullyCooked)}`),
      stat('Automatable today', pct(s.adj.techNow), `baseline ${pct(s.base.techNow)}`)));

  // previews
  const prevBox = el('div', { class: 'bench-grid' });
  for (const b of benches) prevBox.append(benchCard(b, T));
  const previews = el('div', {},
    el('h4', {}, 'Preview: leading indicators'),
    el('p', { class: 'lede small' }, 'Tests of AI on this industry\'s actual work. Tests marked “drives the model” grade real professional deliverables against expert standard; how close AI gets to experts sets how much of the exposed work counts as automatable today.'),
    benches.length ? prevBox : el('p', { class: 'muted' }, 'No benchmarks tracked yet. Add one with scripts/track.py new-benchmark.'));

  // projection over time
  const chartBox = el('div', { class: 'chart' });
  const proj = el('div', {}, el('h4', {}, 'How the projection moved as evidence arrived'),
    el('p', { class: 'lede small' }, 'Employment-weighted median year this industry is well done or fully cooked, recalculated with only the evidence known at each date (your AGI scenario).'),
    chartBox);

  // signal feed
  const types = [...new Set(signals.map(x => x.type))];
  const filt = el('div', { class: 'chips' },
    el('button', { class: 'chip', 'aria-pressed': String(!typeFilter), onclick: () => { typeFilter = null; renderDetail(ctx, stats); } }, `All ${signals.length}`),
    ...types.map(t => el('button', { class: 'chip', 'aria-pressed': String(typeFilter === t), onclick: () => { typeFilter = t; renderDetail(ctx, stats); } }, TYPE_LABEL[t] || t)));
  const feed = el('div', { class: 'feed' }, ...signals.filter(x => !typeFilter || x.type === typeFilter).map(sig => signalItem(sig)));
  const feedBox = el('div', {}, el('h4', {}, `Signals (${signals.length})`), filt, feed);

  box.replaceChildren(el('div', { class: 'card ind-card' }, head, previews, proj, feedBox));
  drawProjection(chartBox, T.projectionHistory(tracker, baseOccupations, baseDomains, ind.key, ctx.params()), ctx);
}

function stat(k, v, sub) {
  return el('div', { class: 'ist' }, el('div', { class: 'k' }, k), el('div', { class: 'v' }, v), el('div', { class: 's' }, sub));
}

function benchCard(b, T) {
  const best = T.bestAsOf(b);
  const frac = (b.unit || 'fraction') === 'fraction';
  const card = el('div', { class: 'bench' },
    el('div', { class: 'bt' }, b.name, b.work_sample ? el('span', { class: 'tag' }, 'drives the model') : null),
    el('div', { class: 'bn' }, `${b.org} · ${b.description}`));
  if (best) {
    card.append(el('div', { class: 'bv' }, frac ? pct(best.score) : d3.format(',.3~s')(best.score),
      el('span', { class: 'muted' }, ` ${best.system} · ${best.date}`)));
    if (b.human_baseline != null) card.append(el('div', { class: 'bn' }, `Human expert level: ${frac ? pct(b.human_baseline) : b.human_baseline}${frac ? ` · AI at ${pct(T.parity(b))} of expert level` : ''}`));
  }
  const s = b.series.map(pt => ({ ...pt, t: T.dateToYear(pt.date) })).sort((a, c) => a.t - c.t);
  if (s.length > 1) {
    const W = 260, H = 70, m = { t: 6, r: 8, b: 14, l: 8 };
    const svg = d3.select(card).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img')
      .attr('aria-label', `${b.name} results over time`);
    const x = d3.scaleLinear(d3.extent(s, d => d.t), [m.l, W - m.r]);
    const ymax = frac ? 1 : d3.max(s, d => d.score) * 1.1;
    const y = d3.scaleLinear([0, ymax], [H - m.b, m.t]);
    if (b.human_baseline != null && b.human_baseline <= ymax) {
      svg.append('line').attr('class', 'ref-line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(b.human_baseline)).attr('y2', y(b.human_baseline));
    }
    svg.append('path').attr('d', d3.line().x(d => x(d.t)).y(d => y(d.score))(s)).attr('fill', 'none').attr('stroke', SERIES[0]).attr('stroke-width', 2);
    const g = svg.selectAll('g').data(s).join('g').attr('tabindex', 0).attr('class', 'focus-ring');
    g.append('circle').attr('class', 'hit').attr('cx', d => x(d.t)).attr('cy', d => y(d.score)).attr('r', 10);
    g.append('circle').attr('cx', d => x(d.t)).attr('cy', d => y(d.score)).attr('r', 3.5).attr('fill', SERIES[0]).attr('stroke', '#fff').attr('stroke-width', 1.5);
    tipOn(g, d => [{ text: frac ? pct(d.score) : d3.format(',')(d.score), cls: 'tv' }, { text: d.system }, { text: `${d.date}${d.note ? ` · ${d.note}` : ''}`, cls: 'tn' }]);
    svg.append('text').attr('class', 'lbl-2').attr('x', m.l).attr('y', H - 2).text(s[0].date.slice(0, 4));
    svg.append('text').attr('class', 'lbl-2').attr('x', W - m.r).attr('y', H - 2).attr('text-anchor', 'end').text(s.at(-1).date.slice(0, 4));
  }
  card.append(el('div', { class: 'bn' }, linkTo(b.url, 'About this test'), best ? ' · ' : '', best ? linkTo(best.source_url, 'latest result') : ''));
  return card;
}

export function signalItem(sig) {
  const eff = effectText(sig.effect);
  return el('article', { class: 'sig' },
    el('div', { class: 'sig-meta' }, el('span', { class: `type type-${sig.type}` }, TYPE_LABEL[sig.type] || sig.type), ` ${sig.date}`,
      sig.confidence === 'low' ? el('span', { class: 'muted' }, ' · low confidence') : null),
    el('div', { class: 'sig-title' }, sig.title),
    sig.metric ? el('div', { class: 'sig-metric' }, sig.metric) : null,
    el('div', { class: 'sig-sum' }, sig.summary),
    el('div', { class: 'sig-foot' },
      eff ? el('span', { class: 'eff', title: sig.effect.why || '' }, `Model: ${eff}`) : el('span', { class: 'muted' }, 'Context only (no model effect)'),
      ' · ', linkTo(sig.source_url, hostOf(sig.source_url) || 'source')));
}

function drawProjection(box, hist, ctx) {
  const pts = hist.points;
  const W = chartWidth(box, 700), H = 240;
  const m = { t: 14, r: 120, b: 28, l: 44 };
  const svg = svgIn(box, W, H).attr('aria-label', 'Projected well done and fully cooked year over time');
  const now = ctx.M.NOW;
  const x = d3.scaleLinear([pts[0].t, now], [m.l, W - m.r]);
  const vals = pts.flatMap(p => [p.wellDone, p.fullyCooked]).filter(fin);
  if (!vals.length) { box.replaceChildren(el('p', { class: 'muted' }, 'This industry never reaches well done in this scenario.')); return; }
  const y = d3.scaleLinear([d3.min(vals) - 1, d3.max(vals) + 1], [H - m.b, m.t]).nice();
  svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(W - m.l - m.r)).tickFormat(''));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickFormat(d3.format('d')).tickSizeOuter(0));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(5).tickFormat(d3.format('d')).tickSizeOuter(0));
  const series = [
    { key: 'fullyCooked', label: 'Fully cooked', color: INK },
    { key: 'wellDone', label: 'Well done', color: SERIES[1] },
  ];
  for (const s of series) {
    const data = [...pts.filter(p => fin(p[s.key])), { ...pts.at(-1), t: now }];
    if (data.length < 2) continue;
    svg.append('path').attr('d', d3.line().x(d => x(d.t)).y(d => y(d[s.key])).curve(d3.curveStepAfter)(data))
      .attr('fill', 'none').attr('stroke', s.color).attr('stroke-width', 2);
    const last = data.at(-1);
    svg.append('text').attr('class', 'lbl').attr('x', W - m.r + 6).attr('y', y(last[s.key]) + 4).text(`${s.label} ${Math.round(last[s.key])}`);
  }
  const cross = svg.append('line').attr('stroke', '#bdb3aa').attr('y1', m.t).attr('y2', H - m.b).attr('opacity', 0);
  svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b).attr('fill', 'transparent')
    .on('pointermove', e => {
      const t = x.invert(d3.pointer(e)[0]);
      let cur = pts[0];
      for (const p of pts) if (p.t <= t) cur = p;
      cross.attr('x1', x(t)).attr('x2', x(t)).attr('opacity', 1);
      const yrs = Math.floor(t), mo = Math.floor((t - yrs) * 12) + 1;
      showTip(e, [{ text: `As of ${yrs}-${String(mo).padStart(2, '0')}`, cls: 'tv' },
        { key: INK, text: `Fully cooked ${yr(cur.fullyCooked)}` }, { key: SERIES[1], text: `Well done ${yr(cur.wellDone)}` },
        { text: cur.baseline ? 'Before any tracked evidence' : 'With evidence up to this date', cls: 'tn' }]);
    })
    .on('pointerleave', () => { cross.attr('opacity', 0); hideTip(); });
}

/** Adds an "industry preview" block to a rendered job card. */
export function renderJobPreview(cardRoot, occ, ctx) {
  const { tracker, T, industryBy } = ctx;
  const key = T.industryOf(occ.soc, tracker.industries);
  const ind = industryBy[key];
  if (!ind) return;
  const card = cardRoot.querySelector('.card');
  if (!card) return;
  const benches = tracker.benchmarks.filter(b => b.industry === key && T.parity(b) != null && (b.unit || 'fraction') === 'fraction')
    .sort((a, b) => (b.occupations || []).includes(occ.soc) - (a.occupations || []).includes(occ.soc) || b.work_sample - a.work_sample).slice(0, 3);
  const sigs = tracker.signals.filter(s => s.industry === key && (!s.occupations || !s.occupations.length || s.occupations.includes(occ.soc)))
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  if (!benches.length && !sigs.length) return;
  const adj = ctx.trackerAdj.occ.get(occ.soc);
  const box = el('div', { class: 'job-preview' },
    el('h4', {}, `${ind.label} preview`),
    adj && adj.auto != null ? el('p', { class: 'small' }, `Real-work tests put AI at about ${pct(adj.auto / T.AUTO_AT_PARITY)} of expert level for this kind of work, so the model treats ${pct(adj.auto)} of the AI-exposed tasks as automatable today (default 50%).`) : null,
    benches.length ? el('ul', { class: 'small' }, benches.map(b => {
      const best = T.bestAsOf(b);
      return el('li', {}, el('strong', {}, `${b.name}: `), `${pct(best.score)} (${best.system}, ${best.date})`, b.human_baseline != null ? ` vs expert ${pct(b.human_baseline)}` : '');
    })) : null,
    sigs.length ? el('ul', { class: 'small' }, sigs.map(s => el('li', {}, `${s.date}: ${s.title} `, linkTo(s.source_url, '↗')))) : null,
    el('button', { class: 'chip', type: 'button', onclick: () => ctx.selectIndustry(key) }, `See the full ${ind.label} tracker →`));
  card.append(box);
}
