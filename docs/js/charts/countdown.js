// Countdown (well done -> fully cooked ranges by category, expandable) and the
// aggregate "US work automated over time" line chart.
import { TIER_COLORS, INK, INK2, SERIES, svgIn, chartWidth, tipOn, showTip, hideTip, el, pct, yr, jobsK, table } from '../util.js';
import { shortTitle } from './doneness.js';
const d3 = window.d3;

const X0 = 2026, X1 = 2075;

export function renderCountdown(ctx) {
  const { M, occupations, groups, groupBy, results, state, scenarios } = ctx;

  const rowsFor = list => list.map(o => {
    const r = results.get(o.soc);
    return { id: o.soc, label: shortTitle(o.title), full: o.title, w: o.emp, wd: r.wellDone, fc: r.fullyCooked, tier: r.tierNow, occ: o };
  });

  const groupRows = groups.map(g => {
    const occs = occupations.filter(o => o.major === g.code);
    const items = occs.map(o => ({ o, r: results.get(o.soc) }));
    return {
      id: g.code, label: g.short, full: g.title, group: true, w: d3.sum(occs, o => o.emp),
      wd: M.weightedMedianYear(items.map(d => ({ year: d.r.wellDone, w: d.o.emp }))),
      fc: M.weightedMedianYear(items.map(d => ({ year: d.r.fullyCooked, w: d.o.emp }))),
      n: occs.length,
    };
  }).sort((a, b) => (a.fc - b.fc) || (a.wd - b.wd));

  const rows = [];
  for (const g of groupRows) {
    rows.push(g);
    if (state.openGroup === g.id) {
      const kids = rowsFor(occupations.filter(o => o.major === g.id))
        .sort((a, b) => ((a.fc ?? 1e9) - (b.fc ?? 1e9)) || ((a.wd ?? 1e9) - (b.wd ?? 1e9)));
      rows.push(...kids.map(k => ({ ...k, child: true })));
    }
  }

  const box = document.getElementById('countdown-chart');
  const W = chartWidth(box);
  const RH = 26, RHc = 19;
  const m = { t: 34, r: 70, b: 30, l: Math.min(280, W * 0.32) };
  const H = m.t + m.b + d3.sum(rows, r => (r.child ? RHc : RH));
  const svg = svgIn(box, W, H).attr('aria-label', 'Years until each job category is well done and fully cooked');
  const x = d3.scaleLinear([X0, X1], [m.l, W - m.r]).clamp(true);

  svg.append('g').attr('class', 'grid').attr('transform', `translate(0,${H - m.b})`)
    .call(d3.axisBottom(x).ticks(10).tickFormat('').tickSize(-(H - m.t - m.b)));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`)
    .call(d3.axisBottom(x).ticks(10).tickFormat(d3.format('d')).tickSizeOuter(0));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${m.t})`)
    .call(d3.axisTop(x).ticks(10).tickFormat(d3.format('d')).tickSizeOuter(0));

  // reference lines: AGI (scenario) + singularity markers
  const refs = [{ year: state.agiYear, label: `AGI (your scenario) ${state.agiYear}`, strong: true },
    ...(scenarios.refs || [])];
  let lastX = -1e9, tier = 0;
  for (const rf of refs.sort((a, b) => a.year - b.year)) {
    if (rf.year < X0 || rf.year > X1) continue;
    const xx = x(rf.year);
    tier = xx - lastX < 110 ? (tier + 1) % 2 : 0; lastX = xx;
    svg.append('line').attr('class', 'ref-line').attr('x1', xx).attr('x2', xx).attr('y1', m.t).attr('y2', H - m.b)
      .attr('stroke', rf.strong ? INK : null);
    svg.append('text').attr('class', 'ref-label').attr('x', xx + 3).attr('y', m.t + 12 + tier * 12)
      .attr('font-weight', rf.strong ? 700 : 400).text(rf.label);
  }

  let yPos = m.t + 6;
  const rowG = svg.append('g');
  for (const r of rows) {
    const h = r.child ? RHc : RH;
    r.y = yPos + h / 2; yPos += h;
  }
  const node = rowG.selectAll('g.row').data(rows).join('g').attr('class', d => `row focus-ring ${d.group ? 'clickable' : 'clickable'}`)
    .attr('tabindex', 0).attr('role', 'button')
    .attr('aria-label', d => `${d.full}: well done ${yr(d.wd)}, fully cooked ${yr(d.fc)}`);
  node.append('rect').attr('class', 'hit').attr('x', 0).attr('width', W).attr('y', d => d.y - (d.child ? RHc : RH) / 2).attr('height', d => (d.child ? RHc : RH));
  node.filter(d => d.group && state.openGroup === d.id).append('rect')
    .attr('x', 0).attr('width', W).attr('y', d => d.y - RH / 2).attr('height', RH).attr('fill', '#f6f0ea');

  node.append('text').attr('class', d => (d.child ? 'lbl-2' : 'lbl'))
    .attr('x', d => (d.child ? 22 : 4)).attr('y', d => d.y + 4)
    .attr('font-weight', d => (d.group ? 600 : 400))
    .text(d => {
      const base = d.group ? `${state.openGroup === d.id ? '▾' : '▸'} ${d.label}` : d.label;
      const max = Math.floor((m.l - (d.child ? 74 : 60)) / 6.3);
      return base.length > max ? `${base.slice(0, max - 1)}…` : base;
    });
  node.append('text').attr('class', 'lbl-2').attr('x', m.l - 8).attr('y', d => d.y + 4).attr('text-anchor', 'end')
    .text(d => jobsK(d.w));

  const fin = v => v != null && isFinite(v);
  // range bar well-done -> fully-cooked (or to the right edge if never)
  node.append('line')
    .attr('x1', d => x(fin(d.wd) ? d.wd : X1)).attr('x2', d => x(fin(d.fc) ? d.fc : X1))
    .attr('y1', d => d.y).attr('y2', d => d.y)
    .attr('stroke', d => (fin(d.fc) ? TIER_COLORS['medium'] : '#d8cfc7'))
    .attr('stroke-width', d => (d.child ? 5 : 8)).attr('stroke-linecap', 'round')
    .attr('stroke-opacity', 0.55);
  node.filter(d => fin(d.wd)).append('circle').attr('class', 'mark').attr('cx', d => x(d.wd)).attr('cy', d => d.y)
    .attr('r', d => (d.child ? 4 : 5.5)).attr('fill', TIER_COLORS['medium']).attr('stroke', '#fff').attr('stroke-width', 2);
  node.filter(d => fin(d.fc)).append('circle').attr('class', 'mark').attr('cx', d => x(d.fc)).attr('cy', d => d.y)
    .attr('r', d => (d.child ? 4.5 : 6.5)).attr('fill', TIER_COLORS['burnt']).attr('stroke', '#fff').attr('stroke-width', 2);
  node.append('text').attr('class', d => (d.child ? 'lbl-2' : 'lbl')).attr('x', W - m.r + 8).attr('y', d => d.y + 4)
    .attr('font-weight', d => (d.group ? 600 : 400))
    .text(d => (fin(d.fc) ? (d.fc > X1 ? `${Math.round(d.fc)}` : Math.round(d.fc)) : 'never*'));

  tipOn(node, d => [
    { text: fin(d.fc) ? `Fully cooked ${yr(d.fc)}` : 'Never fully cooked*', cls: 'tv' },
    { text: d.full },
    { text: `Well done ${yr(d.wd)} · ${jobsK(d.w)} jobs${d.n ? ` · ${d.n} occupations` : ''}`, cls: 'tn' },
    { text: d.group ? 'Click to list every occupation' : 'Click for the job card', cls: 'tn' },
  ]);
  node.on('click keydown', (e, d) => {
    if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
    if (e.type === 'keydown') e.preventDefault();
    if (d.group) { state.openGroup = state.openGroup === d.id ? null : d.id; renderCountdown(ctx); }
    else ctx.selectJob(d.id);
  });

  // legend
  const leg = el('div', { class: 'legend' },
    el('span', {}, el('span', { class: 'ring', style: `background:${TIER_COLORS['medium']}` }), 'Well done (50% automated)'),
    el('span', {}, el('span', { class: 'ring', style: `background:${TIER_COLORS['burnt']}` }), 'Fully cooked (80%, job gone)'),
    el('span', {}, '* never: human-premium work keeps the job above 20%'));
  box.prepend(leg);

  document.getElementById('countdown-table').replaceChildren(table(
    ['Category', 'Jobs', 'Well done', 'Fully cooked'],
    groupRows.map(g => [g.full, jobsK(g.w), yr(g.wd), yr(g.fc)]), [1, 2, 3]));
}

export function renderAggregate(ctx) {
  const { M, occupations, domains, state, scenarios } = ctx;
  const anchors = (scenarios.anchors || [{ label: 'AGI 2028', year: 2028 }, { label: 'AGI 2033', year: 2033 }, { label: 'AGI 2047', year: 2047 }]).slice(0, 3);
  const years = d3.range(2022, 2060.01, 0.5);
  const totalK = d3.sum(occupations, o => o.emp);
  const base = ctx.params();
  const series = [
    { key: 'you', label: `Your scenario (AGI ${state.agiYear})`, color: INK, width: 2.5,
      pts: years.map(t => ({ t, v: M.weightedRealised(occupations, domains, t, base) })) },
    ...anchors.map((a, i) => ({
      key: a.label, label: `${a.label} (${a.year})`, color: SERIES[i], width: 2,
      pts: years.map(t => ({ t, v: M.weightedRealised(occupations, domains, t, { ...base, agiYear: a.year }) })),
    })),
  ];

  const box = document.getElementById('aggregate-chart');
  const W = chartWidth(box), H = 340;
  const m = { t: 16, r: 190, b: 30, l: 46 };
  const svg = svgIn(box, W, H).attr('aria-label', 'Share of US work automated over time by scenario');
  const x = d3.scaleLinear([2022, 2060], [m.l, W - m.r]);
  const y = d3.scaleLinear([0, 1], [H - m.b, m.t]);
  svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`)
    .call(d3.axisLeft(y).ticks(5).tickSize(-(W - m.l - m.r)).tickFormat(''));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(8).tickFormat(d3.format('d')).tickSizeOuter(0));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickFormat(d3.format('.0%')).tickSizeOuter(0));
  svg.append('line').attr('class', 'ref-line').attr('x1', x(M.NOW)).attr('x2', x(M.NOW)).attr('y1', m.t).attr('y2', H - m.b);
  svg.append('text').attr('class', 'ref-label').attr('x', x(M.NOW) + 4).attr('y', m.t + 10).text('Today');

  const line = d3.line().x(d => x(d.t)).y(d => y(d.v)).curve(d3.curveMonotoneX);
  for (const s of [...series].reverse()) {
    svg.append('path').attr('d', line(s.pts)).attr('fill', 'none').attr('stroke', s.color)
      .attr('stroke-width', s.width).attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round');
  }
  // end labels with simple collision avoidance (leader lines)
  const ends = series.map(s => ({ s, y0: y(s.pts.at(-1).v), y: y(s.pts.at(-1).v) })).sort((a, b) => a.y0 - b.y0);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 15) ends[i].y = ends[i - 1].y + 15;
  for (const e of ends) {
    svg.append('circle').attr('cx', x(2060)).attr('cy', e.y0).attr('r', 4).attr('fill', e.s.color).attr('stroke', '#fff').attr('stroke-width', 2);
    svg.append('line').attr('x1', x(2060) + 5).attr('x2', x(2060) + 12).attr('y1', e.y0).attr('y2', e.y).attr('stroke', '#bdb3aa');
    svg.append('text').attr('class', 'lbl').attr('x', x(2060) + 14).attr('y', e.y + 4)
      .attr('font-weight', e.s.key === 'you' ? 700 : 400).text(`${e.s.label} ${pct(e.s.pts.at(-1).v)}`);
  }

  // crosshair
  const cross = svg.append('line').attr('stroke', '#bdb3aa').attr('y1', m.t).attr('y2', H - m.b).attr('opacity', 0);
  svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b)
    .attr('fill', 'transparent')
    .on('pointermove', e => {
      const [px] = d3.pointer(e);
      const t = Math.round(x.invert(px) * 2) / 2;
      const idx = Math.max(0, Math.min(years.length - 1, Math.round((t - 2022) * 2)));
      cross.attr('x1', x(years[idx])).attr('x2', x(years[idx])).attr('opacity', 1);
      showTip(e, [{ text: String(Math.floor(years[idx])), cls: 'tv' },
        ...series.map(s => ({ key: s.color, text: `${pct(s.pts[idx].v)} · ${jobsK(s.pts[idx].v * totalK)} jobs · ${s.label}` }))]);
    })
    .on('pointerleave', () => { cross.attr('opacity', 0); hideTip(); });
}
