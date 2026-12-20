// The singularity clock: forecast dot plot, METR task-length trend, Metaculus history,
// frontier tests; plus the evidence feed.
import { INK, SERIES, PLATE, svgIn, chartWidth, tipOn, el, table, linkTo, hostOf, parseYM, isNarrow, fit, monthName, textBoxes, ruleAround } from '../util.js';
const d3 = window.d3;

// Fold the forecast types into three families (categorical cap for dot plots).
const FAMILY = { lab_leader: 0, expert: 0, prediction_market: 1, model: 1, scenario: 1, survey: 2 };
const FAMILY_LABEL = ['AI leaders and individual experts', 'Markets, models and scenarios', 'Surveys of researchers'];
const AGI_LIKE = /agi|hlmi|powerful|transformative|automated ai researcher|weak/i;
const TARGET = {
  AGI: 'AGI', 'weak AGI': 'weak AGI', HLMI: 'human-level AI', FAOL: 'all jobs automatable', superintelligence: 'ASI',
  'automated AI researcher': 'AI that does AI research', singularity: 'the singularity', 'powerful AI': 'powerful AI', 'transformative AI': 'transformative AI',
};
let evidenceAll = false;

export function renderSingularity(ctx) {
  const A = ctx.agi || {};
  forecastChart(ctx, A.forecasts || []);
  metrChart(A.metr_time_horizons || [], A.metr_doubling_months);
  metaculusChart(A.metaculus_history || []);
  benchmarks(A.capability_benchmarks || []);
}

const SOURCE_SHORT = [
  [/^Forecasting Research Institute LEAP Wave \d+:\s*(\w+)/i, m => `FRI panel of ${m[1]}`],
  [/^AI Impacts 2023 Expert Survey/i, () => 'AI Impacts researcher survey'],
  [/^Existential Risk Persuasion Tournament/i, () => 'XPT superforecasters'],
  [/^Ajeya Cotra, Biological Anchors/i, () => 'Ajeya Cotra, Bio Anchors'],
  [/^Ajeya Cotra, two-year update/i, () => 'Ajeya Cotra, update'],
  [/^AI Futures Project/i, () => 'AI Futures Project'],
  [/^Epoch AI GATE/i, () => 'Epoch AI GATE model'],
  [/^Ege Erdil/i, () => 'Ege Erdil (Epoch AI)'],
  [/^OpenAI \(Sam Altman/i, () => 'OpenAI'],
  [/^Samotsvety/i, () => 'Samotsvety forecasters'],
];
function shortSource(src) {
  const s = String(src);
  for (const [rx, f] of SOURCE_SHORT) { const m = s.match(rx); if (m) return f(m); }
  return s.split(/\s[(\u2018'"]|, ['\u2018"]|:\s/)[0].trim();
}

function forecastChart(ctx, list) {
  const { state } = ctx;
  const box = document.getElementById('forecast-chart');
  const data = list.filter(d => d.median_year).map(d => ({ ...d, fam: FAMILY[d.type] ?? 0, agiLike: AGI_LIKE.test(d.target) }))
    .sort((a, b) => a.median_year - b.median_year);
  if (!data.length) { box.replaceChildren(el('p', { class: 'muted' }, 'Forecast data not available.')); return; }

  // headline: the middle forecast of expert-level AI (the singularity's onset), and where your year sits
  const agiYears = data.filter(d => d.agiLike).map(d => d.median_year).sort((a, b) => a - b);
  const med = d3.quantileSorted(agiYears, 0.5);
  const sooner = agiYears.filter(y => y < state.agiYear).length;
  document.getElementById('singularity-h').textContent = `Half of ${agiYears.length} published forecasts of expert-level AI say ${Math.round(med)} or sooner`;
  document.getElementById('singularity-dek').textContent =
    `When AI leaders, forecasters, markets and researcher surveys expect AI to match human experts (what most of them call AGI), and when they expect ASI or the singularity. Your singularity year, ${state.agiYear}, is later than ${sooner} of the ${agiYears.length} forecasts of expert-level AI. Click one to make it your singularity year.`;

  const W = chartWidth(box);
  const narrow = isNarrow(W);
  const RH = narrow ? 36 : 22;
  const m = narrow ? { t: 34, r: 34, b: 26, l: 4 } : { t: 34, r: 40, b: 28, l: Math.min(360, W * 0.38) };
  const H = m.t + m.b + data.length * RH;
  const svg = svgIn(box, W, H).attr('aria-label', `${data.length} forecasts of expert-level AI, ASI and the singularity, by median year`);
  const lo = 2025, hi = Math.max(2125, d3.max(data, d => d.p90_year || d.median_year) + 5);
  // log of years-from-2023: spreads the crowded near term, keeps 2100+ on the page
  const x = d3.scaleLog([lo - 2023, hi - 2023], [m.l + (narrow ? 4 : 0), W - m.r]);
  const X = yv => x(Math.max(lo, Math.min(hi, yv)) - 2023);
  const ticks = (narrow ? [2027, 2030, 2040, 2060, 2100] : [2026, 2027, 2030, 2035, 2040, 2050, 2060, 2075, 2100]).filter(t => t <= hi);
  const grid = svg.append('g').attr('class', 'grid');
  const refs = svg.append('g');
  const ax = X(state.agiYear);
  const end = ax > W - 140;
  svg.append('text').attr('class', 'ref-label strong halo').attr('x', end ? ax - 4 : ax + 4).attr('y', 12)
    .attr('text-anchor', end ? 'end' : 'start').text(`Your singularity: ${state.agiYear}`);
  for (const pos of ['top', 'bottom']) {
    svg.append('g').attr('class', 'axis no-line haloed').attr('transform', `translate(0,${pos === 'top' ? m.t - 6 : H - m.b + 4})`)
      .call((pos === 'top' ? d3.axisTop : d3.axisBottom)(x).tickValues(ticks.map(t => t - 2023)).tickFormat(v => String(Math.round(v + 2023))).tickSize(0));
  }

  const g = svg.selectAll('g.f').data(data).join('g').attr('class', d => `f focus-ring${d.agiLike ? ' clickable' : ''}`)
    .attr('transform', (d, i) => `translate(0,${m.t + i * RH})`)
    .attr('tabindex', 0).attr('role', d => (d.agiLike ? 'button' : 'link'))
    .attr('aria-label', d => `${d.source}: ${TARGET[d.target] || d.target} by ${Math.round(d.median_year)}. ${d.agiLike ? 'Use as your singularity year' : 'Open the source'}`);
  g.append('rect').attr('class', 'hit').attr('x', 0).attr('y', 0).attr('width', W).attr('height', RH);
  g.filter(d => d.agiLike && Math.round(d.median_year) === state.agiYear).append('rect').attr('class', 'row-bg')
    .attr('x', 0).attr('y', 1).attr('width', W).attr('height', RH - 2).attr('rx', 6);
  const cy = narrow ? RH - 10 : RH / 2;
  const label = d => `${shortSource(d.source)}${d.made ? ` (${String(d.made).slice(0, 4)})` : ''} · ${TARGET[d.target] || d.target}`;
  g.append('text').attr('class', 'lbl').attr('x', narrow ? m.l : m.l - 10).attr('y', narrow ? 13 : cy + 4).attr('text-anchor', narrow ? 'start' : 'end')
    .text(d => fit(label(d), narrow ? W - m.l - 8 : m.l - 14, 6.5));
  const ranged = d => d.p10_year && d.p90_year;
  g.filter(ranged).append('line')
    .attr('x1', d => X(d.p10_year)).attr('x2', d => X(d.p90_year)).attr('y1', cy).attr('y2', cy)
    .attr('stroke', d => SERIES[d.fam]).attr('stroke-opacity', 0.3).attr('stroke-width', 6).attr('stroke-linecap', 'round');
  g.append('circle').attr('class', 'mark').attr('cx', d => X(d.median_year)).attr('cy', cy).attr('r', 5.5)
    .attr('fill', d => SERIES[d.fam]).attr('stroke', PLATE).attr('stroke-width', 2);
  // year beside the dot: on the right, unless it would sit across your singularity line and there is room on the left
  const yearAt = d => {
    const r = X(ranged(d) ? Math.max(d.median_year, d.p90_year) : d.median_year) + 10;
    const l = X(ranged(d) ? Math.min(d.median_year, d.p10_year) : d.median_year) - 10;
    return r - 4 <= ax && ax <= r + 32 && l - 32 > (narrow ? m.l : m.l + 2) ? { x: l, a: 'end' } : { x: r, a: 'start' };
  };
  g.append('text').attr('class', 'lbl-2 num').attr('x', d => yearAt(d).x).attr('text-anchor', d => yearAt(d).a).attr('y', cy + 4)
    .text(d => Math.round(d.median_year));
  // vertical rules stay off every label they would cross
  const boxes = textBoxes(svg, 'g.f text, g.axis text');
  ticks.forEach(t => ruleAround(grid, x(t - 2023), m.t, H - m.b, boxes));
  ruleAround(refs, ax, 4, H - m.b, boxes, 'ref-line strong');
  tipOn(g, d => [
    { text: `${TARGET[d.target] || d.target}: ${Math.round(d.median_year)}${ranged(d) ? ` (likely range ${d.p10_year}–${d.p90_year})` : ''}`, cls: 'tv' },
    { text: d.source },
    ...(d.quote ? [{ text: `“${d.quote}”`, cls: 'tn' }] : []),
    { text: `${d.made ? monthName(d.made) : ''} · ${hostOf(d.source_url)}${d.agiLike ? ' · click to use as your singularity year' : ' · click to open the source'}`, cls: 'tn' },
  ]);
  g.on('click keydown', (e, d) => {
    if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
    if (e.type === 'keydown') e.preventDefault();
    if (d.agiLike) ctx.setAgi(d.median_year);
    else if (d.source_url) window.open(d.source_url, '_blank', 'noopener');
  });
  box.prepend(el('div', { class: 'legend' }, FAMILY_LABEL.map((l, i) =>
    el('span', {}, el('span', { class: 'ring', style: `background:${SERIES[i]}` }), l)),
  el('span', {}, el('span', { class: 'ln', style: `background:${SERIES[0]};opacity:.35;height:6px;width:22px` }), 'Likely range, where published')));

  let det = document.getElementById('forecast-table');
  if (!det) { det = el('details', { class: 'table-view', id: 'forecast-table' }); box.after(det); }
  const open = det.open;
  det.replaceChildren(el('summary', {}, 'Show as a table, with sources'),
    el('div', {}, table(['Who', 'Forecast of', 'Definition', 'Median year', 'Made', 'Source'],
      data.map(d => [d.source, TARGET[d.target] || d.target, d.definition || '', String(Math.round(d.median_year)), d.made ? monthName(d.made) : '', linkTo(d.source_url, hostOf(d.source_url) || 'link')]), [3])));
  det.open = open;
}

function fmtMin(v) {
  if (v < 1) return `${Math.round(v * 60)} seconds`;
  if (v < 60) return `${Math.round(v)} minutes`;
  if (v < 60 * 24) return `${(v / 60).toFixed(1).replace(/\.0$/, '')} hours`;
  return `${(v / 60 / 8).toFixed(1).replace(/\.0$/, '')} work days`;
}

function metrChart(list, doubling) {
  const box = document.getElementById('metr-chart');
  const data = list.map(d => ({ ...d, t: parseYM(d.release_date), v: +d.horizon_minutes_50pct, suite: d.suite || 'TH1' }))
    .filter(d => d.t && d.v > 0).sort((a, b) => a.t - b.t);
  if (data.length < 2) { box.replaceChildren(el('p', { class: 'muted' }, 'METR data not available.')); return; }
  // METR changed its task suite in 2026 (harder tasks -> lower numbers), so each suite is its own series.
  const suites = [...new Set(data.map(d => d.suite))].slice(0, 3);
  const W = chartWidth(box, 560);
  const narrow = isNarrow(W);
  const H = narrow ? 260 : 300;
  const m = { t: 16, r: 12, b: 28, l: 78 };
  const svg = svgIn(box, W, H).attr('aria-label', 'Length of tasks frontier AI can finish half the time, over time, log scale');
  const t0 = d3.min(data, d => d.t), t1 = 2028.5;
  const x = d3.scaleLinear([t0 - 0.3, t1], [m.l, W - m.r]);
  const y = d3.scaleLog([Math.min(0.05, d3.min(data, d => d.v)), 124800], [H - m.b, m.t]).clamp(true);
  const latest = suites.at(-1);
  const recent = data.filter(d => d.suite === latest);
  const pts = recent.length >= 3 ? recent : data.filter(d => d.t >= 2023);
  const mx = d3.mean(pts, d => d.t), my = d3.mean(pts, d => Math.log(d.v));
  const slope = d3.sum(pts, d => (d.t - mx) * (Math.log(d.v) - my)) / d3.sum(pts, d => (d.t - mx) ** 2);
  const trend = t => Math.exp(my + slope * (t - mx));
  const dblMonths = (Math.log(2) / slope) * 12;

  const yt = [{ v: 1, l: '1 minute' }, { v: 60, l: '1 hour' }, { v: 480, l: '1 work day' }, { v: 2400, l: '1 work week' }, { v: 10400, l: '1 work month' }, { v: 124800, l: '1 work year' }];
  svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).tickValues(yt.map(d => d.v)).tickSize(-(W - m.l - m.r)).tickFormat(''));
  svg.append('g').attr('class', 'axis no-line').attr('transform', `translate(${m.l - 6},0)`).call(d3.axisLeft(y).tickValues(yt.map(d => d.v)).tickFormat((v, i) => yt[i].l).tickSize(0));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(narrow ? 4 : 7).tickFormat(d3.format('d')).tickSizeOuter(0));

  const lastT = d3.max(pts, d => d.t);
  const proj = d3.range(lastT, t1, 0.02).filter(t => trend(t) <= 124800);
  svg.append('path').attr('class', 'ref-line').attr('d', d3.line().x(d => x(d)).y(d => y(trend(d)))(proj));
  if (proj.length) {
    const te = proj.at(-1);
    svg.append('text').attr('class', 'ref-label halo').attr('x', x(te) - 8).attr('y', y(trend(te)) + 4).attr('text-anchor', 'end')
      .text(`Trend: doubles every ${dblMonths.toFixed(1)} months`);
  }
  suites.forEach((su, i) => {
    const s = data.filter(d => d.suite === su);
    svg.append('path').attr('d', d3.line().x(d => x(d.t)).y(d => y(d.v))(s)).attr('fill', 'none').attr('stroke', SERIES[i]).attr('stroke-width', 2);
    const g = svg.selectAll(`g.s${i}`).data(s).join('g').attr('class', `s${i} focus-ring`).attr('tabindex', 0)
      .attr('aria-label', d => `${d.model}: ${fmtMin(d.v)}`);
    g.append('circle').attr('class', 'hit').attr('cx', d => x(d.t)).attr('cy', d => y(d.v)).attr('r', 12);
    g.append('circle').attr('class', 'mark').attr('cx', d => x(d.t)).attr('cy', d => y(d.v)).attr('r', 4).attr('fill', SERIES[i]).attr('stroke', PLATE).attr('stroke-width', 1.5);
    tipOn(g, d => [{ text: fmtMin(d.v), cls: 'tv' }, { text: d.model }, { text: `released ${monthName(d.release_date)} · METR task set ${d.suite}`, cls: 'tn' }]);
  });
  const best = data.reduce((a, b) => (b.v > a.v ? b : a));
  svg.append('text').attr('class', 'lbl lbl-b halo').attr('x', x(best.t) - 8).attr('y', y(best.v) - 10).attr('text-anchor', 'end').text(`${best.model}: ${fmtMin(best.v)}`);
  const suiteName = su => (/TH2/.test(su) ? `Harder 2026 task set (${su})` : `Original task set (${su})`);
  if (suites.length > 1) box.prepend(el('div', { class: 'legend' }, suites.map((su, i) => el('span', {}, el('span', { class: 'ln', style: `background:${SERIES[i]}` }), suiteName(su)))));
  if (doubling && doubling.note && !document.getElementById('metr-note')) {
    box.after(el('details', { class: 'table-view', id: 'metr-note' }, el('summary', {}, 'About these measurements'),
      el('p', { class: 'fig-note' }, `${doubling.note} `, linkTo(doubling.source_url, 'Source'))));
  }
}

function metaculusChart(list) {
  const box = document.getElementById('metaculus-chart');
  const data = list.map(d => ({ ...d, t: parseYM(d.date), v: +d.median_year })).filter(d => d.t && d.v);
  if (data.length < 2) { box.replaceChildren(el('p', { class: 'muted' }, 'Metaculus history not available.')); return; }
  const qs = [...new Set(data.map(d => d.question))].slice(0, 3);
  const W = chartWidth(box, 560);
  const narrow = isNarrow(W);
  const H = narrow ? 260 : 300;
  const m = { t: 16, r: 88, b: 28, l: 44 };
  const svg = svgIn(box, W, H).attr('aria-label', 'The Metaculus community forecast of the year of general AI, as it moved over time');
  const x = d3.scaleLinear(d3.extent(data, d => d.t), [m.l, W - m.r]);
  const y = d3.scaleLinear([Math.min(2024, d3.min(data, d => d.v) - 2), d3.max(data, d => d.v) + 3], [H - m.b, m.t]);
  svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(6).tickSize(-(W - m.l - m.r)).tickFormat(''));
  svg.append('g').attr('class', 'axis no-line').attr('transform', `translate(${m.l - 6},0)`).call(d3.axisLeft(y).ticks(6).tickFormat(d3.format('d')).tickSize(0));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(narrow ? 4 : 6).tickFormat(d3.format('d')).tickSizeOuter(0));
  const ends = [];
  qs.forEach((q, i) => {
    const s = data.filter(d => d.question === q).sort((a, b) => a.t - b.t);
    svg.append('path').attr('d', d3.line().x(d => x(d.t)).y(d => y(d.v))(s)).attr('fill', 'none').attr('stroke', SERIES[i]).attr('stroke-width', 2);
    const g = svg.selectAll(`g.q${i}`).data(s).join('g').attr('class', `q${i} focus-ring`).attr('tabindex', 0)
      .attr('aria-label', d => `${q}, forecast in ${monthName(d.date)}: ${Math.round(d.v)}`);
    g.append('circle').attr('class', 'hit').attr('cx', d => x(d.t)).attr('cy', d => y(d.v)).attr('r', 12);
    g.append('circle').attr('class', 'mark').attr('cx', d => x(d.t)).attr('cy', d => y(d.v)).attr('r', 4).attr('fill', SERIES[i]).attr('stroke', PLATE).attr('stroke-width', 1.5);
    tipOn(g, d => [{ text: String(Math.round(d.v)), cls: 'tv' }, { text: `Metaculus “${q}”, as forecast in ${monthName(d.date)}` }, ...(d.note ? [{ text: d.note, cls: 'tn' }] : [])]);
    const l = s.at(-1);
    ends.push({ q, l, y0: y(l.v), y: y(l.v) });
  });
  ends.sort((a, b) => a.y0 - b.y0);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 32) ends[i].y = ends[i - 1].y + 32;
  for (const e of ends) {
    const t = svg.append('text').attr('class', 'lbl').attr('x', x(e.l.t) + 9).attr('y', e.y - 2);
    t.append('tspan').attr('class', 'lbl-b').text(Math.round(e.l.v));
    t.append('tspan').attr('class', 'lbl-2').attr('x', x(e.l.t) + 9).attr('dy', 13).text(e.q);
  }
  if (qs.length > 1) box.prepend(el('div', { class: 'legend' }, qs.map((q, i) => el('span', {}, el('span', { class: 'ln', style: `background:${SERIES[i]}` }), `Metaculus “${q}”`))));
}

function benchmarks(list) {
  const box = document.getElementById('bench-grid');
  if (!box) return;
  box.replaceChildren();
  for (const b of list) {
    const s = (b.series || []).map(d => ({ ...d, t: parseYM(d.date), v: +d.score })).filter(d => d.t && isFinite(d.v)).sort((a, b2) => a.t - b2.t);
    if (s.length < 2) continue;
    const l = s.at(-1);
    const cell = el('figure', { class: 'bench' },
      el('figcaption', {}, el('div', { class: 'bt' }, b.benchmark), el('div', { class: 'bv' }, `${Math.round(l.v * 100)}%`, el('small', {}, ` ${l.model}, ${monthName(l.date)}`))));
    box.append(cell);
    const W = 260, H = 96, m = { t: 8, r: 10, b: 20, l: 30 };
    const svg = d3.select(cell).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img')
      .attr('aria-label', `${b.benchmark}: from ${Math.round(s[0].v * 100)}% in ${monthName(s[0].date)} to ${Math.round(l.v * 100)}% in ${monthName(l.date)}`);
    const x = d3.scaleLinear(d3.extent(s, d => d.t), [m.l, W - m.r]);
    const y = d3.scaleLinear([0, 1], [H - m.b, m.t]);
    svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).tickValues([0, 0.5, 1]).tickSize(-(W - m.l - m.r)).tickFormat(''));
    svg.append('g').attr('class', 'axis no-line').attr('transform', `translate(${m.l - 4},0)`).call(d3.axisLeft(y).tickValues([0, 0.5, 1]).tickFormat(d3.format('.0%')).tickSize(0));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).tickValues([...new Set(s.map(d => Math.ceil(d.t)))].filter(v => v >= x.domain()[0] && v <= x.domain()[1])).tickFormat(d3.format('d')).tickSizeOuter(0));
    svg.append('path').attr('d', d3.line().x(d => x(d.t)).y(d => y(d.v)).curve(d3.curveStepAfter)(s)).attr('fill', 'none').attr('stroke', SERIES[0]).attr('stroke-width', 2);
    const g = svg.selectAll('g.p').data(s).join('g').attr('class', 'p focus-ring').attr('tabindex', 0)
      .attr('aria-label', d => `${d.model}, ${monthName(d.date)}: ${Math.round(d.v * 100)}%`);
    g.append('circle').attr('class', 'hit').attr('cx', d => x(d.t)).attr('cy', d => y(d.v)).attr('r', 10);
    g.append('circle').attr('class', 'mark').attr('cx', d => x(d.t)).attr('cy', d => y(d.v)).attr('r', 3.5).attr('fill', SERIES[0]).attr('stroke', PLATE).attr('stroke-width', 1.5);
    tipOn(g, d => [{ text: `${Math.round(d.v * 100)}%`, cls: 'tv' }, { text: d.model }, { text: monthName(d.date), cls: 'tn' }]);
    if (b.note || b.unit) cell.append(el('figcaption', { class: 'bn' }, b.note || b.unit));
  }
}

export function renderEvidence(ctx) {
  const box = document.getElementById('evidence-list');
  const list = [...((ctx.agi || {}).labor_evidence || [])].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  if (!list.length) { box.replaceChildren(el('p', { class: 'muted' }, 'Evidence feed not available.')); return; }
  const first = list.at(-1);
  document.getElementById('evidence-dek').textContent =
    `${list.length} studies, data releases and company actions on AI and work since ${monthName(first.date)}, newest first. Each links to its source.`;
  const shown = evidenceAll ? list : list.slice(0, 6);
  const cards = shown.map(e => el('article', { class: 'ev' },
    el('p', { class: 'date' }, monthName(e.date)),
    e.metric ? el('p', { class: 'metric-v' }, e.metric) : null,
    el('p', { class: 'finding-t' }, e.finding),
    el('p', { class: 'src' }, linkTo(e.source_url, e.source || hostOf(e.source_url)))));
  const grid = el('div', { class: 'evidence-grid' }, ...cards);
  const more = list.length > shown.length
    ? el('button', { type: 'button', class: 'more-btn', onclick: () => { evidenceAll = true; renderEvidence(ctx); } }, `Show all ${list.length}`)
    : null;
  box.replaceChildren(grid, ...(more ? [more] : []));
}
