// Industry tracker: a table with a quotable status line per industry, the industry
// file (previews from real-work tests, how the projection moved, the signal feed),
// and the preview box on job cards.
import {
  SERIES, INK, ACCENT, PLATE, svgIn, chartWidth, tipOn, showTip, hideTip, el, pct, yr, jobsK, linkTo, hostOf,
  monthName, copyButton, quote, tierChip, tierColor, isNarrow, lowerFirst, upperFirst,
} from '../util.js';
const d3 = window.d3;

const TYPE_LABEL = {
  benchmark: 'Test result', adoption: 'Adoption', deployment: 'Deployment', layoffs_hiring: 'Jobs & hiring',
  regulation: 'Rules & courts', study: 'Study', product: 'Product', funding: 'Funding', incident: 'Incident',
};
const PARAM_LABEL = {
  exposure_add: v => `AI can do ${v > 0 ? 'more' : 'less'} of this work (${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)} pts)`,
  lag_add: v => `adoption ${v < 0 ? 'faster' : 'slower'} by ${Math.abs(v)} yr`,
  robot_y50_add: v => (v < 0 ? `robots arrive ${Math.abs(v)} yr sooner` : `robots delayed ${Math.abs(v)} yr`),
};
export const effectText = e => (e && PARAM_LABEL[e.param] ? PARAM_LABEL[e.param](e.value) : null);

let typeFilter = null, typeFilterInd = null;
let showAllSignals = false, showAllBench = false, showAllRows = false;
let baseCache = { key: null, byInd: null };
const fin = v => v != null && isFinite(v);
const narrowScreen = () => window.matchMedia('(max-width: 640px)').matches;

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

// ---- previews: real-work tests -------------------------------------------
const isFrac = b => (b.unit || 'fraction') === 'fraction';
const cleanName = b => String(b.name).replace(/\s+-\s+.*(reported|all-pass).*$/i, '').trim();

/** Work-sample tests that feed the model for one industry, with parity. */
function workSamples(tracker, T, key) {
  return tracker.benchmarks.filter(b => b.industry === key && b.work_sample && isFrac(b))
    .map(b => ({ b, best: T.bestAsOf(b), par: T.parity(b), w: b.weight || 1 }))
    .filter(d => d.par != null);
}
const combined = list => (list.length ? d3.sum(list, d => d.par * d.w) / d3.sum(list, d => d.w) : null);

/** The single test an industry's status line leads with. */
function featured(list, empBySoc) {
  const cover = b => d3.sum(b.occupations || [], s => empBySoc.get(s) || 0);
  return [...list].sort((a, c) => (c.w - a.w)
    || ((c.b.human_baseline != null) - (a.b.human_baseline != null))
    || (cover(c.b) - cover(a.b))
    || String(c.best.date).localeCompare(String(a.best.date)))[0] || null;
}

function benchPhrase(b, best) {
  if (/^gdpval-/i.test(b.id) || /^GDPval:/i.test(b.name)) {
    const role = String(b.name).replace(/^GDPval:\s*/i, '').replace(/,\s*except.*$/i, '').toLowerCase();
    return `the best AI's work matched or beat that of ${role} in ${pct(best.score)} of blind comparisons (OpenAI's GDPval test)`;
  }
  if (b.id === 'harvey-lab' || /legal agent benchmark/i.test(b.name)) {
    return `AI agents fully complete ${pct(best.score)} of realistic legal matters on Harvey's Legal Agent Benchmark (LAB)`;
  }
  if (b.human_baseline != null && b.human_baseline < 0.99) return `the best AI scores ${pct(best.score)} on ${cleanName(b)}, against ${pct(b.human_baseline)} for human experts`;
  return `the best AI scores ${pct(best.score)} on ${cleanName(b)}`;
}

function industryNoun(label) {
  const m = String(label).match(/^(.*?)\s*\((.+)\)\s*$/);
  return `${(m ? `${m[2]} ${m[1]}` : label).toLowerCase()} work`;
}

/** The quotable status for an industry, without the industry name or the scenario clause. */
function statusBody(ind, s, feat) {
  const noun = industryNoun(ind.label);
  const wd = s.adj.wellDone, fc = s.adj.fullyCooked;
  let proj;
  if (fin(wd) && fin(fc)) proj = `the model projects ${noun} half automated by ${yr(wd)} and fully cooked by ${yr(fc)}`;
  else if (fin(wd)) proj = `the model projects ${noun} half automated by ${yr(wd)}, but never fully cooked`;
  else proj = `the model projects ${noun} never even half automated`;
  return feat ? `${upperFirst(benchPhrase(feat.b, feat.best))}; ${proj}` : `No test of AI on real work tracked yet; ${proj}`;
}
const statusLine = (ind, s, feat) => `${ind.label}: ${statusBody(ind, s, feat)}`;
const withScenario = (line, ctx) => `${line}, ${ctx.scenarioPhrase()}.`;

function shift(a, b, short = false) {
  if (!fin(a) || !fin(b)) return { text: '–', cls: '' };
  const d = b - a;
  if (Math.abs(d) < 0.25) return { text: 'no change', cls: '' };
  const n = Math.abs(d).toFixed(1).replace(/\.0$/, '');
  return { text: `${n} yr ${d < 0 ? 'sooner' : 'later'}${short ? '' : ''}`, cls: d < 0 ? 'sooner' : 'later' };
}

// ---- the table ----------------------------------------------------------------
export function renderTracker(ctx) {
  const { tracker, state, T, M, baseOccupations } = ctx;
  if (!tracker.industries.length) return;
  const stats = industryStats(ctx);
  const empBySoc = new Map(baseOccupations.map(o => [o.soc, o.emp]));
  const latest = {}, counts = {};
  for (const s of tracker.signals) {
    counts[s.industry] = (counts[s.industry] || 0) + 1;
    if (!latest[s.industry] || s.date > latest[s.industry]) latest[s.industry] = s.date;
  }
  const info = {};
  for (const ind of tracker.industries) {
    const ws = workSamples(tracker, T, ind.key);
    info[ind.key] = { ws, par: combined(ws), feat: featured(ws, empBySoc) };
  }

  const rows = tracker.industries.map(ind => ({ ind, s: stats[ind.key], i: info[ind.key] }))
    .sort((a, b) => (fin(a.s.adj.fullyCooked) ? a.s.adj.fullyCooked : 9999) - (fin(b.s.adj.fullyCooked) ? b.s.adj.fullyCooked : 9999)
      || (fin(a.s.adj.wellDone) ? a.s.adj.wellDone : 9999) - (fin(b.s.adj.wellDone) ? b.s.adj.wellDone : 9999));

  // section headline: lead with the most advanced real-work preview
  const leader = rows.filter(r => r.i.par != null).sort((a, b) => b.i.par - a.i.par)[0];
  const nTests = d3.sum(rows, r => r.i.ws.length);
  const first = rows[0];
  const h = document.getElementById('tracker-h');
  if (h && first) {
    h.textContent = `${first.ind.label} is first to be fully cooked, by ${yr(first.s.adj.fullyCooked)}`;
    document.getElementById('tracker-dek').replaceChildren(
      `We log what actually happens in ${tracker.industries.length} industries: ${tracker.signals.length} dated signals so far, from AI test results to layoffs and new rules. `,
      `${nTests} tests grade AI on real professional work; they act as previews and feed the model.`,
      leader ? ` The furthest along: ${leader.ind.label.toLowerCase()}, where AI reaches ${pct(leader.i.par)} of expert level on average.` : '',
      ' Every line below can be copied with its source.');
  }

  const narrow = narrowScreen();
  const shown = narrow && !showAllRows ? rows.filter((r, i) => i < 6 || r.ind.key === state.industry) : rows;
  const tbl = el('table', { class: 'ind-table' });
  tbl.append(el('caption', { class: 'visually-hidden' }, 'Industries ranked by the year they are fully cooked, with what tests of AI on real work show'));
  tbl.append(el('thead', {}, el('tr', {},
    el('th', { scope: 'col' }, 'Industry'), el('th', { scope: 'col' }, 'Automatable today'),
    el('th', { scope: 'col', class: 'n' }, 'Half automated'), el('th', { scope: 'col', class: 'n' }, 'Fully cooked'),
    el('th', { scope: 'col' }, 'AI vs experts on real work'), el('th', { scope: 'col' }, 'Evidence moved it'),
    el('th', { scope: 'col', class: 'n' }, 'Signals'))));
  for (const { ind, s, i } of shown) {
    const select = () => { state.industry = ind.key; showAllSignals = false; showAllBench = false; ctx.rerenderSection('tracker'); };
    const line = statusLine(ind, s, i.feat);
    const mv = shift(s.base.fullyCooked, s.adj.fullyCooked);
    const tb = el('tbody', { class: state.industry === ind.key ? 'sel' : null, onclick: select },
      el('tr', { class: 'ind-tr' },
        el('td', { class: 'c-name' }, el('button', { type: 'button', class: 'ind-name', 'aria-pressed': String(state.industry === ind.key), onclick: e => { e.stopPropagation(); select(); } }, ind.label),
          el('span', { class: 'ind-sub' }, `${jobsK(s.jobs)} jobs`)),
        el('td', { 'data-label': 'Automatable today' }, tierChip(M.tierOf(s.adj.techNow), s.adj.techNow)),
        el('td', { class: 'n', 'data-label': 'Half automated' }, yr(s.adj.wellDone)),
        el('td', { class: 'n', 'data-label': 'Fully cooked' }, el('span', { class: 'yr-big' }, yr(s.adj.fullyCooked))),
        el('td', { class: 'c-prev', 'data-label': 'AI vs experts on real work' }, i.par != null
          ? el('span', { class: 'meter', title: `${i.ws.length} test${i.ws.length > 1 ? 's' : ''} of AI on real work` },
            el('span', { class: 'meter-bar', 'aria-hidden': 'true' }, el('span', { style: `width:${i.par * 100}%` })),
            `${pct(i.par)} of expert level`, el('span', { class: 'muted' }, ` · ${i.ws.length} test${i.ws.length > 1 ? 's' : ''}`))
          : el('span', { class: 'muted' }, 'No real-work test yet')),
        el('td', { class: 'c-moved', 'data-label': 'Evidence moved it' }, el('span', { class: `moved ${mv.cls}` }, mv.text)),
        el('td', { class: 'n c-sig', 'data-label': 'Signals' }, `${counts[ind.key] || 0}`, latest[ind.key] ? el('span', { class: 'ind-sub' }, monthName(latest[ind.key].slice(0, 7))) : null)),
      el('tr', { class: 'say-row' }, el('td', { colspan: 7 },
        el('div', { class: 'say-line' }, el('span', {}, `${statusBody(ind, s, i.feat)}.`),
          copyButton(() => quote(withScenario(line, ctx), ctx.shareURL({ ind: ind.key }, 'tracker')), { label: 'Copy', title: `Copy: ${line}` })))));
    tbl.append(tb);
  }
  const wrap = el('div', { class: 'table-scroll' }, tbl);
  const more = narrow && rows.length > shown.length
    ? el('button', { type: 'button', class: 'more-btn', onclick: () => { showAllRows = true; ctx.rerenderSection('tracker'); } }, `Show all ${rows.length} industries`)
    : null;
  document.getElementById('tracker-table').replaceChildren(wrap, ...(more ? [more] : []));

  renderDetail(ctx, stats, info);
}

// ---- the industry file -------------------------------------------------------
function renderDetail(ctx, stats, info) {
  const { tracker, state, T, M, industryBy, baseOccupations, baseDomains } = ctx;
  const ind = industryBy[state.industry] || tracker.industries[0];
  const s = stats[ind.key];
  const i = info[ind.key];
  if (typeFilterInd !== ind.key) { typeFilter = null; typeFilterInd = ind.key; }
  const box = document.getElementById('tracker-detail');
  const benches = tracker.benchmarks.filter(b => b.industry === ind.key).map(b => ({ b, best: T.bestAsOf(b), par: b.work_sample && isFrac(b) ? T.parity(b) : null }))
    .sort((a, b) => (b.b.work_sample - a.b.work_sample) || ((b.par ?? -1) - (a.par ?? -1)) || String(b.best?.date || '').localeCompare(String(a.best?.date || '')));
  const signals = tracker.signals.filter(x => x.industry === ind.key).sort((a, b) => b.date.localeCompare(a.date));
  const nEff = signals.filter(x => x.effect).length;
  const line = statusLine(ind, s, i.feat);
  const mv = shift(s.base.fullyCooked, s.adj.fullyCooked);
  const url = () => ctx.shareURL({ ind: ind.key }, 'tracker');

  const head = el('div', { class: 'ind-card-head' },
    el('div', {},
      el('p', { class: 'eyebrow' }, 'Industry file'),
      el('h3', { id: 'ind-h' }, ind.label),
      el('p', { class: 'jc-eyebrow' }, `${s.n} occupations · ${jobsK(s.jobs)} jobs · ${signals.length} signals · ${benches.length} tests tracked`)),
    el('p', { class: 'ind-say' }, `${statusBody(ind, s, i.feat)}.`),
    el('p', { class: 'jc-assume' }, `${upperFirst(ctx.scenarioPhrase())}.`),
    el('div', { class: 'actions' },
      copyButton(() => quote(withScenario(line, ctx), url()), { label: 'Copy this status' }),
      copyButton(url, { label: 'Copy link', iconName: 'link', toastMsg: 'Link copied' })));

  const stat = (k, v, sub) => el('div', { class: 'ist' }, el('div', { class: 'k' }, k), el('div', { class: 'v' }, v), el('div', { class: 's' }, sub));
  const statsRow = el('div', { class: 'ind-stats' },
    stat('Automatable today', pct(s.adj.techNow), `${M.tierOf(s.adj.techNow).label} · without evidence ${pct(s.base.techNow)}`),
    stat('Half automated', yr(s.adj.wellDone), `without evidence: ${yr(s.base.wellDone)}`),
    stat('Fully cooked', yr(s.adj.fullyCooked), `without evidence: ${yr(s.base.fullyCooked)}`),
    stat('Evidence moved it', mv.text, `${nEff} signal${nEff === 1 ? '' : 's'} with a model effect`));

  // previews
  const autoNote = i.par != null
    ? [`On average AI reaches `, el('strong', {}, `${pct(i.par)} of expert level`), ` on the ${i.ws.length} test${i.ws.length > 1 ? 's' : ''} marked “drives the model”, so the model treats `,
      el('strong', {}, pct(Math.min(T.AUTO_AT_PARITY, Math.max(T.AUTO_MIN, T.AUTO_AT_PARITY * i.par)))), ' of this industry\'s AI-exposed work as automatable today, instead of the default 50%. Each job averages all of these tests; tests of that specific job count double.']
    : ['None of these tests grades AI on finished professional work yet, so the model uses its default: half of AI-exposed work counts as automatable today.'];
  if (!state.useSignals) autoNote.push(' Evidence is switched off in your settings, so the rest of the page uses the defaults; this file shows what the evidence would change.');
  const list = el('ul', { class: 'bench-list' });
  const benchShown = showAllBench ? benches : benches.slice(0, 5);
  for (const d of benchShown) list.append(benchRow(d));
  const previews = el('section', { class: 'ind-sec', 'aria-label': 'Previews' },
    el('h4', {}, 'Preview: what tests of AI on real work say'),
    el('p', { class: 'fig-note' }, ...autoNote),
    benches.length ? list : el('p', { class: 'muted' }, 'No tests tracked yet.'),
    benches.length > benchShown.length ? el('button', { type: 'button', class: 'more-btn', onclick: () => { showAllBench = true; renderDetail(ctx, stats, info); } }, `Show all ${benches.length} tests`) : null);

  // projection over time
  const chartBox = el('div', { class: 'chart' });
  const proj = el('section', { class: 'ind-sec', 'aria-label': 'Projection history' },
    el('h4', {}, 'How the projection moved as evidence arrived'),
    el('p', { class: 'fig-note' }, 'The year this industry is half automated and fully cooked, recalculated using only the evidence known at each date, for your scenario.'),
    chartBox);

  // signal feed
  const typeCounts = d3.rollup(signals, v => v.length, x => x.type);
  const types = [...typeCounts.keys()].sort((a, b) => typeCounts.get(b) - typeCounts.get(a));
  const filtered = signals.filter(x => !typeFilter || x.type === typeFilter);
  const feedShown = showAllSignals ? filtered : filtered.slice(0, 6);
  const setFilter = t => { typeFilter = t; showAllSignals = false; renderDetail(ctx, stats, info); };
  const filt = el('div', { class: 'chips', role: 'group', 'aria-label': 'Filter signals by type' },
    el('button', { type: 'button', class: 'chip', 'aria-pressed': String(!typeFilter), onclick: () => setFilter(null) }, 'All ', el('span', { class: 'n' }, signals.length)),
    ...types.map(t => el('button', { type: 'button', class: 'chip', 'aria-pressed': String(typeFilter === t), onclick: () => setFilter(t) }, TYPE_LABEL[t] || t, ' ', el('span', { class: 'n' }, typeCounts.get(t)))));
  const feed = el('ol', { class: 'feed', reversed: true }, ...feedShown.map(signalItem));
  const feedBox = el('section', { class: 'ind-sec', 'aria-label': 'Signals' },
    el('h4', {}, `What happened: ${signals.length} signals`),
    el('p', { class: 'fig-note' }, 'Newest first. Most signals are context; the few marked “moves the model” nudge exposure, adoption speed or robot timing, within strict caps.'),
    signals.length ? filt : null,
    signals.length ? feed : el('p', { class: 'muted' }, 'Nothing logged yet.'),
    filtered.length > feedShown.length ? el('button', { type: 'button', class: 'more-btn', onclick: () => { showAllSignals = true; renderDetail(ctx, stats, info); } }, `Show all ${filtered.length}`) : null);

  box.replaceChildren(el('article', { class: 'ind-card', 'aria-labelledby': 'ind-h' }, head, statsRow, previews, proj, feedBox));
  drawProjection(chartBox, T.projectionHistory(tracker, baseOccupations, baseDomains, ind.key, ctx.params()), ctx);
}

function benchRow({ b, best, par }) {
  const frac = isFrac(b);
  const fmt = v => (frac ? pct(v) : d3.format(',.3~s')(v).replace('G', 'B'));
  const row = el('li', { class: 'bench-row' },
    el('div', {},
      el('div', { class: 'bench-name' }, cleanName(b), b.work_sample ? el('span', { class: 'tag' }, 'drives the model') : null),
      el('div', { class: 'bench-org' }, [b.org, best ? `best: ${best.system}, ${monthName(best.date)}` : null].filter(Boolean).join(' · '))));
  const score = el('div', { class: 'bench-score' });
  if (best) {
    score.append(el('div', { class: 'val' }, fmt(best.score), ' ', el('small', {}, frac ? (b.human_baseline != null ? `vs ${pct(b.human_baseline)} for experts` : 'best AI score') : (b.unit || ''))));
    if (frac) {
      score.append(el('div', { class: 'bench-meter', role: 'img', 'aria-label': `Best AI score ${pct(best.score)}${b.human_baseline != null ? `, experts ${pct(b.human_baseline)}` : ''}` },
        el('span', { style: `width:${Math.min(1, best.score) * 100}%` }),
        b.human_baseline != null ? el('i', { style: `left:${b.human_baseline * 100}%`, title: 'Human expert level' }) : null));
    }
  }
  row.append(score);
  const spark = el('div', { class: 'bench-spark' });
  row.append(spark);
  row.append(el('details', { class: 'bench-desc' }, el('summary', {}, 'About this test'),
    el('p', {}, b.description || ''),
    el('p', {}, linkTo(b.url, 'Test details'), best && best.source_url ? ' · ' : '', best && best.source_url ? linkTo(best.source_url, 'latest result') : '',
      par != null ? ` · AI at ${pct(par)} of expert level` : '')));
  const s = (b.series || []).map(pt => ({ ...pt, t: parseDate(pt.date) })).filter(pt => pt.t && isFinite(pt.score)).sort((a, c) => a.t - c.t);
  if (s.length > 1) {
    const W = 120, H = 40;
    const svg = d3.select(spark).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', `${cleanName(b)}: results over time`);
    const x = d3.scaleLinear(d3.extent(s, d => d.t), [4, W - 4]);
    const ymax = frac ? 1 : d3.max(s, d => d.score) * 1.1;
    const y = d3.scaleLinear([0, ymax], [H - 4, 4]);
    if (b.human_baseline != null && b.human_baseline <= ymax) svg.append('line').attr('class', 'ref-line').attr('x1', 0).attr('x2', W).attr('y1', y(b.human_baseline)).attr('y2', y(b.human_baseline));
    svg.append('path').attr('d', d3.line().x(d => x(d.t)).y(d => y(d.score))(s)).attr('fill', 'none').attr('stroke', SERIES[0]).attr('stroke-width', 2).attr('stroke-linejoin', 'round');
    const g = svg.selectAll('g').data(s).join('g').attr('tabindex', 0).attr('class', 'focus-ring')
      .attr('aria-label', d => `${d.date} ${d.system}: ${fmt(d.score)}`);
    g.append('circle').attr('class', 'hit').attr('cx', d => x(d.t)).attr('cy', d => y(d.score)).attr('r', 10);
    g.append('circle').attr('class', 'mark').attr('cx', d => x(d.t)).attr('cy', d => y(d.score)).attr('r', 3.5).attr('fill', SERIES[0]).attr('stroke', PLATE).attr('stroke-width', 1.5);
    tipOn(g, d => [{ text: fmt(d.score), cls: 'tv' }, { text: d.system }, { text: `${monthName(d.date)}${d.note ? ` · ${d.note}` : ''}`, cls: 'tn' }]);
  }
  return row;
}

function parseDate(s) {
  const [y, m, d] = String(s).split('-').map(Number);
  return y ? y + ((m || 6) - 1) / 12 + ((d || 15) - 1) / 365 : null;
}
const fmtDay = s => {
  const [y, m, d] = String(s).split('-').map(Number);
  if (!d) return monthName(s);
  return `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${d}, ${y}`;
};

export function signalItem(sig) {
  const eff = effectText(sig.effect);
  return el('li', { class: 'sig' },
    el('div', { class: 'sig-when' }, el('time', { datetime: sig.date }, fmtDay(sig.date)), el('span', { class: 'sig-type' }, TYPE_LABEL[sig.type] || sig.type)),
    el('div', {},
      el('p', { class: 'sig-title' }, sig.title),
      sig.metric ? el('p', { class: 'sig-metric' }, sig.metric) : null,
      sig.summary ? el('p', { class: 'sig-sum' }, sig.summary) : null,
      el('div', { class: 'sig-foot' },
        eff ? el('span', { class: 'eff', title: sig.effect.why || '' }, `Moves the model: ${eff}`) : el('span', { class: 'ctx' }, 'Context'),
        linkTo(sig.source_url, hostOf(sig.source_url) || 'source'),
        sig.confidence === 'low' ? el('span', { class: 'muted' }, 'low confidence') : null)));
}

function drawProjection(box, hist, ctx) {
  const pts = hist.points;
  const W = chartWidth(box, 700);
  const narrow = isNarrow(W);
  const H = narrow ? 210 : 240;
  const m = { t: 16, r: narrow ? 92 : 140, b: 28, l: 44 };
  const now = ctx.M.NOW;
  const vals = pts.flatMap(p => [p.wellDone, p.fullyCooked]).filter(fin);
  if (!vals.length) { box.replaceChildren(el('p', { class: 'muted' }, 'This industry never reaches half automated in this scenario.')); return; }
  const svg = svgIn(box, W, H).attr('aria-label', 'Projected half-automated and fully-cooked years, as evidence arrived');
  const x = d3.scaleLinear([pts[0].t, now], [m.l, W - m.r]);
  const y = d3.scaleLinear([d3.min(vals) - 1, d3.max(vals) + 1], [H - m.b, m.t]).nice();
  svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(W - m.l - m.r)).tickFormat(''));
  svg.append('g').attr('class', 'axis no-line').attr('transform', `translate(${m.l - 6},0)`).call(d3.axisLeft(y).ticks(5).tickFormat(d3.format('d')).tickSize(0));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(narrow ? 3 : 5).tickFormat(d3.format('d')).tickSizeOuter(0));
  const series = [
    { key: 'fullyCooked', label: 'Fully cooked', color: tierColor('burnt') },
    { key: 'wellDone', label: 'Half automated', color: tierColor('medium-rare') },
  ];
  const ends = [];
  for (const s of series) {
    const data = [...pts.filter(p => fin(p[s.key])), { ...pts.at(-1), t: now }];
    if (data.length < 2) continue;
    svg.append('path').attr('d', d3.line().x(d => x(d.t)).y(d => y(d[s.key])).curve(d3.curveStepAfter)(data))
      .attr('fill', 'none').attr('stroke', s.color).attr('stroke-width', 2.5);
    svg.append('circle').attr('cx', x(now)).attr('cy', y(data.at(-1)[s.key])).attr('r', 4.5).attr('fill', s.color).attr('stroke', PLATE).attr('stroke-width', 2);
    ends.push({ s, y0: y(data.at(-1)[s.key]), v: data.at(-1)[s.key] });
  }
  ends.sort((a, b) => a.y0 - b.y0);
  for (let k = 0; k < ends.length; k++) ends[k].y = ends[k].y0;
  if (ends.length === 2 && ends[1].y - ends[0].y < 30) { const mid = (ends[0].y0 + ends[1].y0) / 2; ends[0].y = mid - 15; ends[1].y = mid + 15; }
  for (const e of ends) {
    if (Math.abs(e.y - e.y0) > 2) svg.append('path').attr('d', `M${x(now) + 6},${e.y0}L${x(now) + 14},${e.y}`).attr('stroke', '#bdb3aa').attr('fill', 'none');
    const t = svg.append('text').attr('class', 'lbl').attr('x', x(now) + 16).attr('y', e.y - 2);
    t.append('tspan').attr('class', 'lbl-b').attr('font-weight', 750).text(Math.round(e.v));
    t.append('tspan').attr('x', x(now) + 16).attr('dy', 13).attr('class', 'lbl-2').text(e.s.label);
  }
  const cross = svg.append('line').attr('stroke', '#bdb3aa').attr('y1', m.t).attr('y2', H - m.b).attr('opacity', 0);
  svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b).attr('fill', 'transparent')
    .on('pointermove', e => {
      const t = x.invert(d3.pointer(e)[0]);
      let cur = pts[0];
      for (const p of pts) if (p.t <= t) cur = p;
      cross.attr('x1', x(t)).attr('x2', x(t)).attr('opacity', 1);
      const yrs = Math.floor(t), mo = Math.min(12, Math.floor((t - yrs) * 12) + 1);
      showTip(e, [{ text: `As of ${monthName(`${yrs}-${mo}`)}`, cls: 'tv' },
        { key: series[0].color, text: `Fully cooked ${yr(cur.fullyCooked)}` }, { key: series[1].color, text: `Half automated ${yr(cur.wellDone)}` },
        { text: cur.baseline ? 'Before any tracked evidence' : 'With the evidence known by then', cls: 'tn' }]);
    })
    .on('pointerleave', () => { cross.attr('opacity', 0); hideTip(); });
  box.prepend(el('div', { class: 'legend' }, series.map(s => el('span', {}, el('span', { class: 'ln', style: `background:${s.color};height:3px` }), s.label))));
}

/** Adds an industry preview block to a rendered job card. */
export function renderJobPreview(cardRoot, occ, ctx) {
  const { tracker, T, industryBy } = ctx;
  const key = T.industryOf(occ.soc, tracker.industries);
  const ind = industryBy[key];
  if (!ind) return;
  const card = cardRoot.querySelector('.jc');
  if (!card) return;
  const benches = tracker.benchmarks.filter(b => b.industry === key && T.parity(b) != null && isFrac(b))
    .sort((a, b) => ((b.occupations || []).includes(occ.soc) - (a.occupations || []).includes(occ.soc)) || (b.work_sample - a.work_sample)
      || String(T.bestAsOf(b).date).localeCompare(String(T.bestAsOf(a).date)) * -1).slice(0, 3);
  const sigs = tracker.signals.filter(s => s.industry === key && (!s.occupations || !s.occupations.length || s.occupations.includes(occ.soc)))
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  if (!benches.length && !sigs.length) return;
  const adj = ctx.trackerAdj.occ.get(occ.soc);
  const box = el('section', { class: 'job-preview', 'aria-label': `${ind.label} preview` },
    el('p', { class: 'eyebrow' }, `Preview from the industry tracker: ${ind.label}`),
    adj && adj.auto != null
      ? el('p', { class: 'say' }, ctx.state.useSignals
        ? `Tests of AI on real work in this field put it at about ${pct(adj.auto / T.AUTO_AT_PARITY)} of expert level, so the model treats ${pct(adj.auto)} of this job's AI-exposed tasks as automatable today, instead of the default 50%.`
        : `Evidence is switched off, so this job uses the default: 50% of its AI-exposed tasks count as automatable today. With evidence on, tests of AI on real work in this field (about ${pct(adj.auto / T.AUTO_AT_PARITY)} of expert level) would make it ${pct(adj.auto)}.`)
      : el('p', { class: 'say' }, 'No test of AI on finished work in this field yet; the model uses its default.'),
    benches.length ? el('ul', {}, benches.map(b => {
      const best = T.bestAsOf(b);
      return el('li', {}, el('strong', {}, `${cleanName(b)}: `), `${pct(best.score)} (${best.system}, ${monthName(best.date)})`, b.human_baseline != null ? `, experts ${pct(b.human_baseline)}` : '');
    })) : null,
    sigs.length ? el('ul', {}, sigs.map(s => el('li', {}, `${monthName(s.date.slice(0, 7))}: ${s.title} `, linkTo(s.source_url, `(${hostOf(s.source_url) || 'source'})`)))) : null,
    el('button', { class: 'chip', type: 'button', onclick: () => ctx.selectIndustry(key) }, `Open the ${ind.label} file`, ' →'));
  card.append(box);
}
