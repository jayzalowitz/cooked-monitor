// Singularity clock: forecast dot plot, METR time-horizon trend, Metaculus
// history; plus the evidence feed.
import { INK, SERIES, svgIn, chartWidth, tipOn, el, table, linkTo, hostOf, parseYM } from '../util.js';
const d3 = window.d3;

// Fold the forecast types into three families (categorical cap for dot plots).
const FAMILY = {
  lab_leader: 0, expert: 0,
  prediction_market: 1, model: 1, scenario: 1,
  survey: 2,
};
const FAMILY_LABEL = ['Lab leaders & individual experts', 'Markets, models & scenarios', 'Researcher surveys'];
const AGI_LIKE = /agi|hlmi|powerful|transformative|automated ai researcher|weak/i;

export function renderSingularity(ctx) {
  const A = ctx.agi || {};
  forecastChart(ctx, A.forecasts || []);
  metrChart(A.metr_time_horizons || [], A.metr_doubling_months);
  metaculusChart(A.metaculus_history || []);
  benchmarks(A.capability_benchmarks || []);
}

function benchmarks(list) {
  const box = document.getElementById('bench-grid');
  if (!box) return;
  box.replaceChildren();
  for (const b of list) {
    const s = (b.series || []).map(d => ({ ...d, t: parseYM(d.date), v: +d.score })).filter(d => d.t && isFinite(d.v)).sort((a, b2) => a.t - b2.t);
    if (s.length < 2) continue;
    const cell = el('div', { class: 'bench' }, el('div', { class: 'bt' }, b.benchmark));
    box.append(cell);
    const W = 260, H = 120, m = { t: 10, r: 12, b: 20, l: 30 };
    const svg = d3.select(cell).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img')
      .attr('aria-label', `${b.benchmark}: ${Math.round(s[0].v * 100)}% to ${Math.round(s.at(-1).v * 100)}%`);
    const x = d3.scaleLinear(d3.extent(s, d => d.t), [m.l, W - m.r]);
    const y = d3.scaleLinear([0, 1], [H - m.b, m.t]);
    svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).tickValues([0, 0.5, 1]).tickSize(-(W - m.l - m.r)).tickFormat(''));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).tickValues([0, 0.5, 1]).tickFormat(d3.format('.0%')).tickSizeOuter(0));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).tickValues([...new Set(s.map(d => Math.floor(d.t)))].filter(v => v >= x.domain()[0])).tickFormat(d3.format('d')).tickSizeOuter(0));
    svg.append('path').attr('d', d3.line().x(d => x(d.t)).y(d => y(d.v)).curve(d3.curveStepAfter)(s)).attr('fill', 'none').attr('stroke', SERIES[0]).attr('stroke-width', 2);
    const g = svg.selectAll('g.p').data(s).join('g').attr('class', 'p focus-ring').attr('tabindex', 0);
    g.append('circle').attr('class', 'hit').attr('cx', d => x(d.t)).attr('cy', d => y(d.v)).attr('r', 10);
    g.append('circle').attr('cx', d => x(d.t)).attr('cy', d => y(d.v)).attr('r', 3.5).attr('fill', SERIES[0]).attr('stroke', '#fff').attr('stroke-width', 1.5);
    tipOn(g, d => [{ text: `${Math.round(d.v * 100)}%`, cls: 'tv' }, { text: d.model }, { text: d.date, cls: 'tn' }]);
    const l = s.at(-1);
    svg.append('text').attr('class', 'lbl').attr('x', x(l.t) - 4).attr('y', y(l.v) + 14).attr('text-anchor', 'end').attr('font-weight', 600).text(`${Math.round(l.v * 100)}%`);
    if (b.note) cell.append(el('div', { class: 'bn' }, b.note));
  }
}

function forecastChart(ctx, list) {
  const { state } = ctx;
  const box = document.getElementById('forecast-chart');
  const data = list.filter(d => d.median_year).map(d => ({ ...d, fam: FAMILY[d.type] ?? 0 }))
    .sort((a, b) => a.median_year - b.median_year);
  if (!data.length) { box.replaceChildren(el('p', { class: 'lede small' }, 'Forecast data not available.')); return; }
  const W = chartWidth(box), RH = 20;
  const m = { t: 30, r: 20, b: 30, l: Math.min(340, W * 0.4) };
  const H = m.t + m.b + data.length * RH;
  const svg = svgIn(box, W, H).attr('aria-label', 'AGI and singularity forecasts by median year');
  const lo = 2024, hi = Math.max(2130, d3.max(data, d => d.p90_year || d.median_year) + 5);
  // log of years-from-2023: spreads the crowded near term, keeps 2100+ on the page
  const x = d3.scaleLog([lo - 2023, hi - 2023], [m.l, W - m.r]);
  const X = yv => x(Math.max(lo, Math.min(hi, yv)) - 2023);
  const ticks = [2025, 2027, 2030, 2035, 2040, 2050, 2060, 2075, 2100, 2125].filter(t => t <= hi);
  svg.append('g').attr('class', 'grid').attr('transform', `translate(0,${H - m.b})`)
    .call(d3.axisBottom(x).tickValues(ticks.map(t => t - 2023)).tickSize(-(H - m.t - m.b)).tickFormat(''));
  for (const pos of ['top', 'bottom']) {
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${pos === 'top' ? m.t : H - m.b})`)
      .call((pos === 'top' ? d3.axisTop : d3.axisBottom)(x).tickValues(ticks.map(t => t - 2023)).tickFormat(v => String(v + 2023)).tickSizeOuter(0));
  }
  const ax = X(state.agiYear);
  svg.append('line').attr('class', 'ref-line').attr('x1', ax).attr('x2', ax).attr('y1', m.t).attr('y2', H - m.b).attr('stroke', INK);
  svg.append('text').attr('class', 'ref-label').attr('x', ax + 4).attr('y', H - m.b - 6).attr('font-weight', 700).text(`Your AGI ${state.agiYear}`);

  const g = svg.selectAll('g.f').data(data).join('g').attr('class', 'f focus-ring')
    .attr('transform', (d, i) => `translate(0,${m.t + 4 + i * RH + RH / 2})`)
    .attr('tabindex', 0).attr('role', 'button')
    .classed('clickable', d => AGI_LIKE.test(d.target))
    .attr('aria-label', d => `${d.source}: ${d.target} by ${d.median_year}`);
  g.append('rect').attr('class', 'hit').attr('x', 0).attr('y', -RH / 2).attr('width', W).attr('height', RH);
  g.append('text').attr('class', 'lbl').attr('x', m.l - 8).attr('y', 4).attr('text-anchor', 'end')
    .text(d => {
      const s = `${shortSource(d.source)}${d.made ? ` (${String(d.made).slice(0, 4)})` : ""} · ${d.target}`;
      const max = Math.floor((m.l - 12) / 6.2);
      return s.length > max ? `${s.slice(0, max - 1)}…` : s;
    });
  g.filter(d => d.p10_year && d.p90_year).append('line')
    .attr('x1', d => X(d.p10_year)).attr('x2', d => X(d.p90_year)).attr('stroke', d => SERIES[d.fam]).attr('stroke-opacity', 0.35)
    .attr('stroke-width', 4).attr('stroke-linecap', 'round');
  g.append('circle').attr('class', 'mark').attr('cx', d => X(d.median_year)).attr('r', 5)
    .attr('fill', d => SERIES[d.fam]).attr('stroke', '#fff').attr('stroke-width', 2);
  g.append('text').attr('class', 'lbl-2').attr('x', d => X(Math.max(d.median_year, d.p90_year || 0)) + 9).attr('y', 4)
    .text(d => Math.round(d.median_year));
  tipOn(g, d => [
    { text: `${d.target}: ${Math.round(d.median_year)}${d.p10_year ? ` (${d.p10_year}–${d.p90_year})` : ''}`, cls: 'tv' },
    { text: d.source },
    ...(d.quote ? [{ text: `“${d.quote}”`, cls: 'tn' }] : []),
    { text: `${d.made || ''} · ${hostOf(d.source_url)}${AGI_LIKE.test(d.target) ? ' · click to use as your AGI year' : ''}`, cls: 'tn' },
  ]);
  g.on('click keydown', (e, d) => {
    if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
    if (e.type === 'keydown') e.preventDefault();
    if (AGI_LIKE.test(d.target)) ctx.setAgi(d.median_year);
    else if (d.source_url) window.open(d.source_url, '_blank', 'noopener');
  });
  box.prepend(el('div', { class: 'legend' }, FAMILY_LABEL.map((l, i) =>
    el('span', {}, el('span', { class: 'ring', style: `background:${SERIES[i]}` }), l)),
  el('span', {}, 'Faint bar = 10th–90th percentile where published')));

  let det = document.getElementById('forecast-table');
  if (!det) {
    det = el('details', { class: 'table-view', id: 'forecast-table' });
    box.after(det);
  }
  det.replaceChildren(el('summary', {}, 'Table view with sources'),
    table(['Source', 'Target', 'Definition', 'Median', 'Made', 'Link'], data.map(d => [d.source, d.target, d.definition || '', String(Math.round(d.median_year)), d.made || '', linkTo(d.source_url, hostOf(d.source_url) || 'link')]), [3]));
}

function metrChart(list, doubling) {
  const box = document.getElementById('metr-chart');
  const data = list.map(d => ({ ...d, t: parseYM(d.release_date), v: +d.horizon_minutes_50pct, suite: d.suite || 'TH1' }))
    .filter(d => d.t && d.v > 0).sort((a, b) => a.t - b.t);
  if (data.length < 2) { box.replaceChildren(el('p', { class: 'lede small' }, 'METR data not available.')); return; }
  // METR changed its task suite in 2026 (harder tasks -> lower numbers), so each suite is its own series.
  const suites = [...new Set(data.map(d => d.suite))].slice(0, 3);
  const W = chartWidth(box, 560), H = 300;
  const m = { t: 16, r: 16, b: 28, l: 74 };
  const svg = svgIn(box, W, H).attr('aria-label', 'METR 50% task horizon over time, log scale');
  const t0 = d3.min(data, d => d.t), t1 = 2028.5;
  const x = d3.scaleLinear([t0 - 0.3, t1], [m.l, W - m.r]);
  const y = d3.scaleLog([Math.min(0.05, d3.min(data, d => d.v)), 124800], [H - m.b, m.t]).clamp(true);
  const latest = suites.at(-1);
  const recent = data.filter(d => d.suite === latest);
  const pts = recent.length >= 3 ? recent : data.filter(d => d.t >= 2023);
  const mx = d3.mean(pts, d => d.t), my = d3.mean(pts, d => Math.log(d.v));
  const slope = d3.sum(pts, d => (d.t - mx) * (Math.log(d.v) - my)) / d3.sum(pts, d => (d.t - mx) ** 2);
  const fit = t => Math.exp(my + slope * (t - mx));
  const dblMonths = (Math.log(2) / slope) * 12;

  const yt = [{ v: 1, l: '1 min' }, { v: 60, l: '1 hour' }, { v: 480, l: '1 work day' }, { v: 2400, l: '1 work week' }, { v: 10400, l: '1 work month' }, { v: 124800, l: '1 work year' }];
  svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).tickValues(yt.map(d => d.v)).tickSize(-(W - m.l - m.r)).tickFormat(''));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).tickValues(yt.map(d => d.v)).tickFormat((v, i) => yt[i].l).tickSizeOuter(0));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(7).tickFormat(d3.format('d')).tickSizeOuter(0));

  const lastT = d3.max(pts, d => d.t);
  const proj = d3.range(lastT, t1, 0.02).filter(t => fit(t) <= 124800);
  svg.append('path').attr('class', 'ref-line').attr('d', d3.line().x(d => x(d)).y(d => y(fit(d)))(proj));
  if (proj.length) {
    const te = proj.at(-1);
    svg.append('text').attr('class', 'ref-label').attr('x', x(te) - 6).attr('y', y(fit(te)) + 4).attr('text-anchor', 'end')
      .text(`Trend: doubles every ${dblMonths.toFixed(1)} mo`);
  }
  suites.forEach((su, i) => {
    const s = data.filter(d => d.suite === su);
    svg.append('path').attr('d', d3.line().x(d => x(d.t)).y(d => y(d.v))(s)).attr('fill', 'none').attr('stroke', SERIES[i]).attr('stroke-width', 2);
    const g = svg.selectAll(`g.s${i}`).data(s).join('g').attr('class', `s${i} focus-ring`).attr('tabindex', 0)
      .attr('aria-label', d => `${d.model}: ${fmtMin(d.v)}`);
    g.append('circle').attr('class', 'hit').attr('cx', d => x(d.t)).attr('cy', d => y(d.v)).attr('r', 12);
    g.append('circle').attr('cx', d => x(d.t)).attr('cy', d => y(d.v)).attr('r', 4.5).attr('fill', SERIES[i]).attr('stroke', '#fff').attr('stroke-width', 2);
    tipOn(g, d => [{ text: fmtMin(d.v), cls: 'tv' }, { text: d.model }, { text: `released ${d.release_date} · METR suite ${d.suite}`, cls: 'tn' }]);
  });
  const best = data.reduce((a, b) => (b.v > a.v ? b : a));
  svg.append('text').attr('class', 'lbl').attr('x', x(best.t) - 8).attr('y', y(best.v) - 9).attr('text-anchor', 'end').attr('font-weight', 600).text(`${best.model}: ${fmtMin(best.v)}`);
  if (suites.length > 1) box.prepend(el('div', { class: 'legend' }, suites.map((su, i) => el('span', {}, el('span', { class: 'ln', style: `background:${SERIES[i]}` }), `METR suite ${su}`))));
  if (doubling && doubling.note && !document.getElementById('metr-note')) {
    box.after(el('p', { class: 'lede small', id: 'metr-note' }, `METR: ${doubling.note} `, linkTo(doubling.source_url, 'source')));
  }
}

function fmtMin(v) {
  if (v < 1) return `${Math.round(v * 60)} sec`;
  if (v < 60) return `${Math.round(v)} min`;
  if (v < 60 * 24) return `${(v / 60).toFixed(1).replace(/\.0$/, '')} hours`;
  return `${(v / 60 / 8).toFixed(1)} work days`;
}

function shortSource(src) {
  return String(src).split(/\s[(\u2018'"]|, ['\u2018"]/)[0].trim();
}

function metaculusChart(list) {
  const box = document.getElementById('metaculus-chart');
  const data = list.map(d => ({ ...d, t: parseYM(d.date), v: +d.median_year })).filter(d => d.t && d.v);
  if (data.length < 2) { box.replaceChildren(el('p', { class: 'lede small' }, 'Metaculus history not available.')); return; }
  const qs = [...new Set(data.map(d => d.question))].slice(0, 3);
  const W = chartWidth(box, 560), H = 300;
  const m = { t: 16, r: 90, b: 28, l: 46 };
  const svg = svgIn(box, W, H).attr('aria-label', 'Metaculus median AGI year over time');
  const x = d3.scaleLinear(d3.extent(data, d => d.t), [m.l, W - m.r]);
  const y = d3.scaleLinear([Math.min(2024, d3.min(data, d => d.v) - 2), d3.max(data, d => d.v) + 3], [H - m.b, m.t]);
  svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(6).tickSize(-(W - m.l - m.r)).tickFormat(''));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(6).tickFormat(d3.format('d')).tickSizeOuter(0));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(6).tickFormat(d3.format('d')).tickSizeOuter(0));
  qs.forEach((q, i) => {
    const s = data.filter(d => d.question === q).sort((a, b) => a.t - b.t);
    svg.append('path').attr('d', d3.line().x(d => x(d.t)).y(d => y(d.v))(s)).attr('fill', 'none').attr('stroke', SERIES[i]).attr('stroke-width', 2);
    const g = svg.selectAll(`g.q${i}`).data(s).join('g').attr('class', `q${i} focus-ring`).attr('tabindex', 0)
      .attr('aria-label', d => `${q}, ${d.date}: ${d.v}`);
    g.append('circle').attr('class', 'hit').attr('cx', d => x(d.t)).attr('cy', d => y(d.v)).attr('r', 12);
    g.append('circle').attr('cx', d => x(d.t)).attr('cy', d => y(d.v)).attr('r', 4).attr('fill', SERIES[i]).attr('stroke', '#fff').attr('stroke-width', 2);
    tipOn(g, d => [{ text: String(Math.round(d.v)), cls: 'tv' }, { text: `Metaculus ${q}, forecast as of ${d.date}` }, ...(d.note ? [{ text: d.note, cls: 'tn' }] : [])]);
    const l = s.at(-1);
    svg.append('text').attr('class', 'lbl').attr('x', x(l.t) + 8).attr('y', y(l.v) + 4).text(`${q} ${Math.round(l.v)}`);
  });
  if (qs.length > 1) box.prepend(el('div', { class: 'legend' }, qs.map((q, i) => el('span', {}, el('span', { class: 'ln', style: `background:${SERIES[i]}` }), `Metaculus ${q}`))));
}

export function renderEvidence(ctx) {
  const box = document.getElementById('evidence-list');
  const list = [...((ctx.agi || {}).labor_evidence || [])].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  if (!list.length) { box.replaceChildren(el('p', { class: 'lede small' }, 'Evidence feed not available.')); return; }
  box.replaceChildren(...list.map(e => el('article', { class: 'ev' },
    el('div', { class: 'date' }, e.date),
    e.metric ? el('div', { class: 'metric-v' }, e.metric) : null,
    el('div', {}, e.finding),
    el('div', { class: 'src' }, linkTo(e.source_url, e.source || hostOf(e.source_url))))));
}

