// Countdown (half automated -> fully cooked, by job group, expandable) and the
// "US work automated over time" line chart.
import {
  TIER_COLORS, INK, SERIES, PLATE, svgIn, chartWidth, tipOn, showTip, hideTip, el, pct, yr, jobsK, jobsWords,
  table, isNarrow, shortTitle, fit, lowerFirst,
} from '../util.js';
import { weightedCrossing } from '../story.js';
const d3 = window.d3;

const X0 = 2026, X1 = 2075;
const fin = v => v != null && isFinite(v);
const C_HALF = TIER_COLORS['medium'];
const C_FULL = TIER_COLORS['burnt'];
const listWords = a => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);

export function renderCountdown(ctx) {
  const { M, occupations, groups, results, state, scenarios } = ctx;

  const groupRows = groups.map(g => {
    const occs = occupations.filter(o => o.major === g.code);
    const items = occs.map(o => ({ o, r: results.get(o.soc) }));
    return {
      id: g.code, label: g.short, full: g.title, group: true, w: d3.sum(occs, o => o.emp),
      wd: M.weightedMedianYear(items.map(d => ({ year: d.r.wellDone, w: d.o.emp }))),
      fc: M.weightedMedianYear(items.map(d => ({ year: d.r.fullyCooked, w: d.o.emp }))),
      phys: d3.sum(occs, o => o.phys * o.emp) / (d3.sum(occs, o => o.emp) || 1),
      n: occs.length,
    };
  }).sort((a, b) => ((fin(a.fc) ? a.fc : 1e9) - (fin(b.fc) ? b.fc : 1e9)) || ((fin(a.wd) ? a.wd : 1e9) - (fin(b.wd) ? b.wd : 1e9)));

  // ---- headline: who cooks first, who last ----
  const k = 5;
  const physOf = rs => d3.sum(rs, r => r.phys * r.w) / (d3.sum(rs, r => r.w) || 1);
  const pFirst = physOf(groupRows.slice(0, k)), pLast = physOf(groupRows.slice(-k));
  const first = groupRows[0], second = groupRows[1];
  const finite = groupRows.filter(g => fin(g.fc));
  const lastFinite = finite.at(-1);
  const nevers = groupRows.filter(g => !fin(g.fc));
  document.getElementById('countdown-h').textContent = pFirst < pLast - 0.15
    ? 'Desk jobs cook first; hands-on jobs last'
    : pFirst > pLast + 0.15 ? 'Hands-on jobs cook first; desk jobs last' : `${first.label} cooks first; ${lowerFirst(lastFinite?.label || '')} last`;
  const dek = [
    `${first.label} work is fully cooked by ${yr(first.fc)}, and ${lowerFirst(second.label)} by ${yr(second.fc)}. `,
    lastFinite ? `${lastFinite.label} ${/s$/.test(lastFinite.label) && !/sales$/i.test(lastFinite.label) ? 'hold' : 'holds'} out until ${yr(lastFinite.fc)}` : '',
    nevers.length ? `${lastFinite ? ', and ' : ''}the typical ${listWords(nevers.map(g => g.label.toLowerCase()))} job never fully cooks, because people or the law keep a human in it` : '',
    '. Each bar runs from the year half of a group\'s work is automated to the year it is fully cooked. Click a group to see every job in it.',
  ];
  document.getElementById('countdown-dek').textContent = dek.join('');

  const rows = [];
  for (const g of groupRows) {
    rows.push(g);
    if (state.openGroup === g.id) {
      const kids = occupations.filter(o => o.major === g.id).map(o => {
        const r = results.get(o.soc);
        return { id: o.soc, label: shortTitle(o.title), full: o.title, w: o.emp, wd: r.wellDone, fc: r.fullyCooked, child: true };
      }).sort((a, b) => ((fin(a.fc) ? a.fc : 1e9) - (fin(b.fc) ? b.fc : 1e9)) || ((fin(a.wd) ? a.wd : 1e9) - (fin(b.wd) ? b.wd : 1e9)));
      rows.push(...kids);
    }
  }

  const box = document.getElementById('countdown-chart');
  const W = chartWidth(box);
  const narrow = isNarrow(W);
  const RH = narrow ? 42 : 28, RHc = narrow ? 34 : 21;
  const m = narrow ? { t: 60, r: 46, b: 26, l: 4 } : { t: 60, r: 64, b: 30, l: Math.min(290, Math.max(220, W * 0.27)) };
  const H = m.t + m.b + 6 + d3.sum(rows, r => (r.child ? RHc : RH));
  const svg = svgIn(box, W, H).attr('aria-label', `When each job group is half automated and fully cooked, assuming the singularity hits in ${state.agiYear}`);
  const x = d3.scaleLinear([X0, X1], [m.l + (narrow ? 4 : 0), W - m.r]).clamp(true);
  const ticks = narrow ? [2030, 2040, 2050, 2060, 2070] : d3.range(2030, X1 + 1, 5);

  const defs = svg.append('defs');
  const grad = defs.append('linearGradient').attr('id', 'cd-grad');
  grad.append('stop').attr('offset', '0%').attr('stop-color', C_HALF);
  grad.append('stop').attr('offset', '100%').attr('stop-color', C_FULL);
  const fade = defs.append('linearGradient').attr('id', 'cd-fade');
  fade.append('stop').attr('offset', '0%').attr('stop-color', C_HALF);
  fade.append('stop').attr('offset', '100%').attr('stop-color', C_HALF).attr('stop-opacity', 0);

  svg.append('g').attr('class', 'grid').attr('transform', `translate(0,${H - m.b})`)
    .call(d3.axisBottom(x).tickValues(ticks).tickFormat('').tickSize(-(H - m.t - m.b)));
  let yPos = m.t + 6;
  for (const r of rows) { const h = r.child ? RHc : RH; r.top = yPos; r.h = h; yPos += h; }

  // reference lines: your AGI year + the singularity marker; names sit above the year axis
  const refs = [{ year: state.agiYear, label: narrow ? `Singularity ${state.agiYear}` : `Singularity ${state.agiYear} · your scenario`, strong: true }, ...(scenarios.refs || [])]
    .filter(r => r.year >= X0 && r.year <= X1).sort((a, b) => a.year - b.year);
  let lastEnd = -1e9;
  for (const rf of refs) {
    const xx = x(rf.year);
    const label = narrow && !rf.strong ? rf.label.replace(/^Kurzweil singularity/, 'Singularity') : rf.label;
    const wEst = label.length * 6.6;
    const anchorEnd = xx + 4 + wEst > W - 2;
    const lx = anchorEnd ? xx - 4 : xx + 4;
    const row = (anchorEnd ? lx - wEst : lx) < lastEnd + 8 ? 1 : 0;
    lastEnd = anchorEnd ? lx : lx + wEst;
    if (narrow) {
      // on phones the row names sit above the bars, so the line breaks around them
      svg.append('line').attr('class', `ref-line${rf.strong ? ' strong' : ''}`).attr('x1', xx).attr('x2', xx).attr('y1', 6 + row * 13).attr('y2', m.t - 18);
      const g = svg.append('g').attr('class', `ref-line${rf.strong ? ' strong' : ''}`);
      for (const r of rows) g.append('line').attr('x1', xx).attr('x2', xx).attr('y1', r.top + (r.child ? 17 : 21)).attr('y2', r.top + r.h);
    } else {
      svg.append('line').attr('class', `ref-line${rf.strong ? ' strong' : ''}`).attr('x1', xx).attr('x2', xx).attr('y1', 6 + row * 13).attr('y2', H - m.b);
    }
    svg.append('text').attr('class', `ref-label halo${rf.strong ? ' strong' : ''}`).attr('x', lx).attr('y', 14 + row * 13)
      .attr('text-anchor', anchorEnd ? 'end' : 'start').text(label);
  }
  svg.append('g').attr('class', 'axis no-line haloed').attr('transform', `translate(0,${H - m.b + 4})`)
    .call(d3.axisBottom(x).tickValues(ticks).tickFormat(d3.format('d')).tickSize(0));
  svg.append('g').attr('class', 'axis no-line haloed').attr('transform', `translate(0,${m.t - 6})`)
    .call(d3.axisTop(x).tickValues(ticks).tickFormat(d3.format('d')).tickSize(0));

  // label then bar on phones; label column on wider screens
  for (const r of rows) r.by = narrow ? r.top + r.h - (r.child ? 10 : 12) : r.top + r.h / 2;

  const node = svg.append('g').selectAll('g.row').data(rows).join('g').attr('class', 'row focus-ring clickable')
    .attr('tabindex', 0).attr('role', 'button')
    .attr('aria-expanded', d => (d.group ? String(state.openGroup === d.id) : null))
    .attr('aria-label', d => `${d.full}: half automated ${yr(d.wd)}, fully cooked ${yr(d.fc)}, ${jobsK(d.w)} jobs. ${d.group ? (state.openGroup === d.id ? 'Collapse' : 'Show every job') : 'Open the job card'}`);
  node.append('rect').attr('class', 'hit').attr('x', 0).attr('width', W).attr('y', d => d.top).attr('height', d => d.h);
  node.filter(d => d.group && state.openGroup === d.id).append('rect').attr('class', 'row-bg')
    .attr('x', 0).attr('width', W).attr('y', d => d.top).attr('height', d => d.h).attr('rx', 6);
  node.filter(d => d.child).append('rect').attr('class', 'row-bg soft')
    .attr('x', 0).attr('width', W).attr('y', d => d.top).attr('height', d => d.h);

  const labelX = d => (d.child ? (narrow ? 18 : 22) : 4);
  const labelY = d => (narrow ? d.top + (d.child ? 13 : 16) : d.by + 4);
  const labelRoom = d => (narrow ? W - m.r - labelX(d) - 60 : m.l - labelX(d) - 56);
  const haloOn = d => (d.child ? ' on-soft' : state.openGroup === d.id ? ' on-wash' : '');
  node.append('text').attr('class', d => (d.child ? 'lbl lbl-sm halo' : 'lbl lbl-b halo') + haloOn(d))
    .attr('x', labelX).attr('y', labelY)
    .text(d => {
      const base = d.group ? `${state.openGroup === d.id ? '▾' : '▸'} ${d.label}` : d.label;
      return fit(base, labelRoom(d), d.child ? 6.2 : 7);
    });
  node.append('text').attr('class', d => `lbl-2 halo${haloOn(d)}`).attr('x', d => (narrow ? W - m.r : m.l - 10)).attr('y', labelY).attr('text-anchor', 'end')
    .text(d => `${jobsK(d.w)}${narrow ? ' jobs' : ''}`);

  // bar: half automated -> fully cooked, shading from medium to burnt
  const bh = d => (d.child ? (narrow ? 5 : 6) : (narrow ? 8 : 10));
  node.filter(d => fin(d.wd)).append('rect')
    .attr('x', d => x(d.wd)).attr('width', d => Math.max(bh(d), x(fin(d.fc) ? d.fc : X1) - x(d.wd)))
    .attr('y', d => d.by - bh(d) / 2).attr('height', bh).attr('rx', d => bh(d) / 2)
    .attr('fill', d => (fin(d.fc) ? 'url(#cd-grad)' : 'url(#cd-fade)'));
  node.filter(d => fin(d.wd)).append('circle').attr('class', 'mark').attr('cx', d => x(d.wd)).attr('cy', d => d.by)
    .attr('r', d => (d.child ? 4 : 5.5)).attr('fill', C_HALF).attr('stroke', PLATE).attr('stroke-width', 2);
  node.filter(d => fin(d.fc)).append('circle').attr('class', 'mark').attr('cx', d => x(d.fc)).attr('cy', d => d.by)
    .attr('r', d => (d.child ? 4.5 : 6.5)).attr('fill', C_FULL).attr('stroke', PLATE).attr('stroke-width', 2);
  node.append('text').attr('class', d => (d.child ? 'lbl-2' : 'lbl lbl-b')).attr('x', W - m.r + 8).attr('y', d => d.by + 4)
    .text(d => (fin(d.fc) ? Math.round(d.fc) : 'Never'));

  tipOn(node, d => [
    { text: fin(d.fc) ? `Fully cooked ${yr(d.fc)}` : 'Never fully cooked', cls: 'tv' },
    { text: d.full },
    { text: `Half automated ${yr(d.wd)} · ${jobsK(d.w)} jobs${d.n ? ` · ${d.n} occupations` : ''}`, cls: 'tn' },
    { text: d.group ? (state.openGroup === d.id ? 'Click to collapse' : 'Click to list every job') : 'Click for the job card', cls: 'tn' },
  ]);
  node.on('click keydown', (e, d) => {
    if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
    if (e.type === 'keydown') e.preventDefault();
    hideTip();
    if (d.group) {
      state.openGroup = state.openGroup === d.id ? null : d.id;
      ctx.rerenderSection('countdown');
      const again = [...box.querySelectorAll('g.row')].find(n => n.__data__ && n.__data__.id === d.id);
      if (e.type === 'keydown' && again) again.focus();
    } else ctx.selectJob(d.id);
  });

  box.prepend(el('div', { class: 'legend' },
    el('span', {}, el('span', { class: 'ring', style: `background:${C_HALF}` }), 'Half automated (50%)'),
    el('span', {}, el('span', { class: 'ring', style: `background:${C_FULL}` }), 'Fully cooked (80%)'),
    el('span', {}, el('span', { class: 'ln', style: `background:linear-gradient(90deg, ${C_HALF}, rgba(165,64,42,0));width:22px;height:6px` }), 'Never fully cooked')));

  document.getElementById('countdown-table').replaceChildren(table(
    ['Job group', 'Jobs', 'Half automated', 'Fully cooked'],
    groupRows.map(g => [g.full, jobsK(g.w), yr(g.wd), yr(g.fc)]), [1, 2, 3]));
}

// ---- US work automated over time ---------------------------------------
const YEARS = d3.range(2022, 2060.01, 0.5);
const ANCHOR_NAME = { 'AI 2027': 'AI 2027 scenario' };
const ANCHOR_NOUN = { 'AI 2027': 'the AI 2027 scenario', Superforecasters: 'the superforecasters', 'AI experts': 'AI experts' };
let anchorCache = { key: null, series: null };

export function renderAggregate(ctx) {
  const { M, occupations, domains, state, scenarios } = ctx;
  const anchors = (scenarios.anchors || [{ label: 'AI 2027', year: 2027 }, { label: 'Superforecasters', year: 2047 }, { label: 'AI experts', year: 2050 }]).slice(0, 3);
  const totalK = d3.sum(occupations, o => o.emp);
  const base = ctx.params();
  const mk = (p, extra) => ({
    ...extra,
    pts: YEARS.map(t => ({ t, v: M.weightedRealised(occupations, domains, t, p) })),
    half: weightedCrossing(M, occupations, domains, 0.5, p),
  });
  const key = `${state.adoption}|${state.useSignals}`;
  if (anchorCache.key !== key) {
    anchorCache = {
      key,
      series: anchors.map((a, i) => mk({ ...base, agiYear: a.year }, { key: a.label, year: a.year, label: `${ANCHOR_NAME[a.label] || a.label} · ${a.year}`, short: ANCHOR_NAME[a.label] || a.label, noun: ANCHOR_NOUN[a.label] || a.label, color: SERIES[i], width: 2 })),
    };
  }
  // If your year is one of the reference forecasts, its line would sit exactly
  // under yours: drop it and name your line after it instead.
  const same = anchorCache.series.find(s => s.year === state.agiYear);
  const you = { key: 'you', label: `Your scenario · singularity ${state.agiYear}${same ? ` (${same.short})` : ''}`, short: 'You', color: INK, width: 3,
    pts: YEARS.map(t => ({ t, v: M.weightedRealised(occupations, domains, t, base) })), half: ctx.story.halfYear };
  const series = [you, ...anchorCache.series.filter(s => s !== same)];

  // headline
  document.getElementById('aggregate-h').textContent = fin(you.half)
    ? `Half of all US work is automated by ${yr(you.half)} in your scenario`
    : 'In your scenario, US work never reaches half automated before 2100';
  const cmp = anchorCache.series.map((s, i) => (i === 0 ? `with the singularity in ${s.year} (${s.noun}), half of US work is automated by ${yr(s.half)}` : `with ${s.year} (${s.noun}), by ${yr(s.half)}`));
  document.getElementById('aggregate-dek').textContent =
    `Share of today's US work that is actually automated, in your scenario and three published forecasts. For comparison, ${cmp.slice(0, -1).join('; ')}; and ${cmp.at(-1)}. This counts work replaced, not net jobs: new kinds of work are not modeled.`;

  const box = document.getElementById('aggregate-chart');
  const W = chartWidth(box);
  const narrow = isNarrow(W);
  const H = narrow ? 280 : 360;
  const m = { t: 18, r: narrow ? 14 : 168, b: 30, l: 42 };
  const svg = svgIn(box, W, H).attr('aria-label', `Share of US work actually automated over time. Your scenario reaches half by ${yr(you.half)}.`);
  const x = d3.scaleLinear([2022, 2060], [m.l, W - m.r]);
  const y = d3.scaleLinear([0, 1], [H - m.b, m.t]);
  svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`)
    .call(d3.axisLeft(y).tickValues([0.2, 0.4, 0.6, 0.8, 1]).tickSize(-(W - m.l - m.r)).tickFormat(''));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(narrow ? 4 : 8).tickFormat(d3.format('d')).tickSizeOuter(0));
  svg.append('g').attr('class', 'axis no-line').attr('transform', `translate(${m.l - 6},0)`).call(d3.axisLeft(y).tickValues([0, 0.2, 0.4, 0.6, 0.8, 1]).tickFormat(d3.format('.0%')).tickSize(0));
  svg.append('line').attr('class', 'ref-line').attr('x1', x(M.NOW)).attr('x2', x(M.NOW)).attr('y1', m.t).attr('y2', H - m.b);
  svg.append('text').attr('class', 'ref-label halo').attr('x', x(M.NOW) + 5).attr('y', m.t + 10).text('Today');
  svg.append('line').attr('class', 'ref-line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(0.5)).attr('y2', y(0.5));
  svg.append('text').attr('class', 'ref-label halo').attr('x', W - m.r - 4).attr('y', y(0.5) - 7).attr('text-anchor', 'end').text(narrow ? 'Half · 50%' : 'Half of all US work · 50%');

  const line = d3.line().x(d => x(d.t)).y(d => y(d.v)).curve(d3.curveMonotoneX);
  for (const s of [...series].reverse()) {
    svg.append('path').attr('d', line(s.pts)).attr('fill', 'none').attr('stroke', s.color)
      .attr('stroke-width', s.width).attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round');
  }
  // where each line crosses half: dot on the 50% line, year below it (two rows if crowded)
  const cross = series.filter(s => fin(s.half) && s.half <= 2060).sort((a, b) => a.half - b.half);
  const lastRow = [-1e9, -1e9];
  for (const s of cross) {
    const cx = x(s.half);
    svg.append('circle').attr('cx', cx).attr('cy', y(0.5)).attr('r', s.key === 'you' ? 5.5 : 4.5).attr('fill', s.color).attr('stroke', PLATE).attr('stroke-width', 2);
    const row = cx - lastRow[0] >= 32 ? 0 : cx - lastRow[1] >= 32 ? 1 : -1;
    if (row < 0) continue;
    lastRow[row] = cx;
    svg.append('text').attr('class', `lbl-2 halo${s.key === 'you' ? ' lbl-b' : ''}`).attr('x', cx).attr('y', y(0.5) + 20 + row * 14)
      .attr('text-anchor', 'middle').text(Math.round(s.half));
  }

  // end labels (wide screens): leader lines keep them apart
  if (!narrow) {
    const ends = series.map(s => ({ s, y0: y(s.pts.at(-1).v), y: y(s.pts.at(-1).v) })).sort((a, b) => a.y0 - b.y0);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 16) ends[i].y = ends[i - 1].y + 16;
    const over = ends.at(-1).y - (H - m.b);
    if (over > 0) for (const e of ends) e.y -= over;
    for (const e of ends) {
      svg.append('circle').attr('cx', x(2060)).attr('cy', e.y0).attr('r', 4).attr('fill', e.s.color).attr('stroke', PLATE).attr('stroke-width', 2);
      svg.append('path').attr('d', `M${x(2060) + 6},${e.y0}L${x(2060) + 14},${e.y}`).attr('stroke', '#bdb3aa').attr('fill', 'none');
      const t = svg.append('text').attr('class', `lbl${e.s.key === 'you' ? ' lbl-b' : ''}`).attr('x', x(2060) + 17).attr('y', e.y + 4);
      t.append('tspan').text(e.s.key === 'you' ? `You (${state.agiYear})` : e.s.short);
      t.append('tspan').attr('class', 'lbl-2').attr('dx', 5).text(pct(e.s.pts.at(-1).v));
    }
  }

  // crosshair
  const ch = svg.append('line').attr('stroke', '#bdb3aa').attr('y1', m.t).attr('y2', H - m.b).attr('opacity', 0).attr('pointer-events', 'none');
  svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b)
    .attr('fill', 'transparent')
    .on('pointermove', e => {
      const t = Math.round(x.invert(d3.pointer(e)[0]) * 2) / 2;
      const idx = Math.max(0, Math.min(YEARS.length - 1, Math.round((t - 2022) * 2)));
      ch.attr('x1', x(YEARS[idx])).attr('x2', x(YEARS[idx])).attr('opacity', 1);
      showTip(e, [{ text: String(Math.floor(YEARS[idx])), cls: 'tv' },
        ...series.map(s => ({ key: s.color, text: `${pct(s.pts[idx].v)} · ${s.label}` })),
        { text: `In your scenario: work of about ${jobsWords(you.pts[idx].v * totalK)} of today's jobs`, cls: 'tn' }]);
    })
    .on('pointerleave', () => { ch.attr('opacity', 0); hideTip(); });

  box.prepend(el('div', { class: 'legend' }, series.map(s => el('span', {},
    el('span', { class: 'ln', style: `background:${s.color};height:${s.width}px` }), s.label))));

  // table view
  const cols = [2030, 2035, 2040, 2050, 2060];
  const at = (s, t) => s.pts[Math.round((t - 2022) * 2)].v;
  document.getElementById('aggregate-table').replaceChildren(table(
    ['Scenario', ...cols.map(String), 'Half automated by'],
    series.map(s => [s.label, ...cols.map(t => pct(at(s, t))), yr(s.half)]), [1, 2, 3, 4, 5, 6]));
}
