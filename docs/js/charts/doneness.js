// The doneness curve: employment density by automation share, with drill-down
// markers (major group -> minor group -> occupation).
import { TIER_COLORS, INK, svgIn, chartWidth, tipOn, el, pct, jobsK, table } from '../util.js';
const d3 = window.d3;

const YEARS = ['now', 2028, 2030, 2035, 2040, 'agi'];

export function renderDoneness(ctx) {
  const { M, occupations, groupBy, minorBy, domains, state } = ctx;
  const p = ctx.params();

  // year toggle
  const yBox = document.getElementById('doneness-year');
  yBox.replaceChildren(...YEARS.map(y => el('button', {
    role: 'radio', 'aria-checked': String(state.donenessYear === y),
    onclick: () => { state.donenessYear = y; ctx.rerender(); },
  }, y === 'now' ? 'Today' : y === 'agi' ? `At AGI (${state.agiYear})` : String(y))));
  for (const b of document.querySelectorAll('#doneness-measure button')) {
    b.setAttribute('aria-checked', String(b.dataset.v === state.measure));
    b.onclick = () => { state.measure = b.dataset.v; ctx.rerender(); };
  }

  const t = state.donenessYear === 'now' ? M.NOW : state.donenessYear === 'agi' ? state.agiYear : state.donenessYear;
  const shareOf = o => {
    const dom = domains[o.dom] || domains.general;
    return state.measure === 'tech' ? M.techShare(o, dom, t, p) : M.realisedShare(o, dom, t, p);
  };

  // scope + items for the current drill level
  const [major, minor] = state.drill;
  const scope = occupations.filter(o => (!major || o.major === major) && (!minor || o.minor === minor));
  const vals = scope.map(o => ({ o, s: shareOf(o), w: o.emp || 0 }));
  let items;
  if (!major) {
    items = d3.groups(vals, d => d.o.major).map(([k, vs]) => ({
      id: k, label: groupBy[k].short, full: groupBy[k].title, level: 'major', ...agg(vs),
    }));
  } else if (!minor) {
    items = d3.groups(vals, d => d.o.minor).map(([k, vs]) => ({
      id: k, label: shortTitle(minorBy[k]?.title || k), full: minorBy[k]?.title || k, level: 'minor', ...agg(vs),
    }));
  } else {
    items = vals.map(v => ({ id: v.o.soc, label: shortTitle(v.o.title), full: v.o.title, level: 'occ', s: v.s, w: v.w, n: 1 }));
  }

  // crumbs
  const crumbs = document.getElementById('doneness-crumbs');
  const parts = [el('button', { onclick: () => { state.drill = []; ctx.rerender(); } }, 'All US jobs')];
  if (major) parts.push(el('span', { class: 'sep' }, '›'), el('button', { onclick: () => { state.drill = [major]; ctx.rerender(); } }, groupBy[major].short));
  if (minor) parts.push(el('span', { class: 'sep' }, '›'), el('span', {}, shortTitle(minorBy[minor]?.title || minor)));
  crumbs.replaceChildren(...parts);

  // ---- density (weighted histogram + gaussian smoothing) ----
  const N = 101;
  const hist = new Float64Array(N);
  for (const v of vals) hist[Math.max(0, Math.min(N - 1, Math.round(v.s * 100)))] += v.w;
  const bw = 3;
  const dens = Array.from({ length: N }, (_, i) => {
    let s = 0;
    for (let j = 0; j < N; j++) s += hist[j] * Math.exp(-0.5 * ((i - j) / bw) ** 2);
    return { x: i / 100, y: s };
  });
  const totalW = d3.sum(vals, v => v.w) || 1;
  const norm = d3.sum(dens, d => d.y) || 1;
  for (const d of dens) d.y = (d.y / norm) * totalW; // jobs (K) per 1-pt bin

  // ---- layout ----
  const box = document.getElementById('doneness-chart');
  // ---- label budget decides the height: staircase rows above the curve ----
  const LH = 15;
  const maxLabels = 22;
  const nLabels = Math.min(items.length, maxLabels);
  const W = chartWidth(box);
  const curveH = 200;
  const m = { t: 22, r: 170, b: 54, l: 52 };
  const H = m.t + nLabels * LH + curveH + m.b + 10;
  const svg = svgIn(box, W, H).attr('aria-label', `Employment by automation share, ${state.measure === 'tech' ? 'technically doable' : 'actually replaced'}, ${state.donenessYear}`);
  const x = d3.scaleLinear([0, 1], [m.l, W - m.r]);
  const yMax = d3.max(dens, d => d.y) || 1;
  const y = d3.scaleLinear([0, yMax], [H - m.b, H - m.b - curveH]);
  

  // tier bands under the curve
  const tiers = M.TIERS.map((tier, i) => ({ ...tier, max: M.TIERS[i + 1]?.min ?? 1.0001 }));
  const area = d3.area().x(d => x(d.x)).y0(y(0)).y1(d => y(d.y)).curve(d3.curveBasis);
  const g = svg.append('g');
  for (const tier of tiers) {
    const seg = dens.filter(d => d.x >= tier.min - 0.005 && d.x <= tier.max + 0.005);
    g.append('path').attr('d', area(seg)).attr('fill', TIER_COLORS[tier.key]).attr('fill-opacity', 0.38);
    // tier name along the baseline
    const cx = x((tier.min + Math.min(1, tier.max)) / 2);
    svg.append('text').attr('class', 'lbl-2').attr('x', cx).attr('y', H - m.b + 34)
      .attr('text-anchor', 'middle').style('text-transform', 'uppercase').style('letter-spacing', '.06em')
      .text(tier.label);
    if (tier.min > 0) svg.append('line').attr('x1', x(tier.min)).attr('x2', x(tier.min))
      .attr('y1', y(0)).attr('y2', y(0) + 22).attr('stroke', '#cfc6bd');
  }
  g.append('path').attr('d', d3.line().x(d => x(d.x)).y(d => y(d.y)).curve(d3.curveBasis)(dens))
    .attr('fill', 'none').attr('stroke', INK).attr('stroke-width', 2);

  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${y(0)})`)
    .call(d3.axisBottom(x).ticks(10).tickFormat(d3.format('.0%')).tickSizeOuter(0));
  svg.append('text').attr('class', 'lbl-2').attr('x', W - m.r).attr('y', H - 4).attr('text-anchor', 'end')
    .text(state.measure === 'tech' ? 'Share of the work AI + robots can technically do →' : 'Share of the work actually automated →');

  // median marker
  const sorted = [...vals].sort((a, b) => a.s - b.s);
  let acc = 0, med = 0;
  for (const v of sorted) { acc += v.w; if (acc >= totalW / 2) { med = v.s; break; } }
  svg.append('line').attr('class', 'ref-line').attr('x1', x(med)).attr('x2', x(med)).attr('y1', y(0)).attr('y2', y(yMax) - 10);
  svg.append('text').attr('class', 'ref-label').attr('x', x(med) - 4).attr('y', H - m.b - 6).attr('text-anchor', 'end').text(`Median job ${pct(med)}`);

  // ---- markers with staircase labels (sorted by x, one row each) ----
  const densAt = s => dens[Math.max(0, Math.min(N - 1, Math.round(s * 100)))].y;
  const labelSet = new Set([...items].sort((a, b) => b.w - a.w).slice(0, maxLabels).map(d => d.id));
  let row = 0;
  const markers = [...items].sort((a, b) => a.s - b.s).map(d => {
    const cx = x(d.s), cy = y(densAt(d.s));
    const ly = labelSet.has(d.id) ? m.t + 10 + (row++) * LH : null;
    return { ...d, cx, cy, ly };
  });

  const mg = svg.append('g');
  const node = mg.selectAll('g.mk').data(markers).join('g').attr('class', 'mk focus-ring clickable')
    .attr('tabindex', 0).attr('role', 'button')
    .attr('aria-label', d => `${d.full}: ${pct(d.s)} automatable, ${jobsK(d.w)} jobs`);
  node.filter(d => d.ly != null).append('line')
    .attr('x1', d => d.cx).attr('x2', d => d.cx).attr('y1', d => d.cy - 5).attr('y2', d => d.ly + 4)
    .attr('stroke', '#cfc6bd').attr('stroke-width', 1);
  const rScale = d3.scaleSqrt([0, d3.max(items, d => d.w) || 1], [4, 11]);
  node.append('circle').attr('class', 'mark').attr('cx', d => d.cx).attr('cy', d => d.cy)
    .attr('r', d => rScale(d.w)).attr('fill', d => TIER_COLORS[M.tierOf(d.s).key])
    .attr('stroke', '#fff').attr('stroke-width', 2);
  node.append('circle').attr('class', 'hit').attr('cx', d => d.cx).attr('cy', d => d.cy).attr('r', 13);
  const lab = node.filter(d => d.ly != null).append('text').attr('class', 'lbl')
    .attr('x', d => d.cx + 5).attr('y', d => d.ly);
  lab.append('tspan').attr('font-weight', 600).text(d => d.label);
  lab.append('tspan').attr('class', 'lbl-2').attr('dx', 5).text(d => pct(d.s));

  tipOn(node, d => [
    { text: pct(d.s), cls: 'tv' },
    { text: d.full },
    { text: `${M.tierOf(d.s).label} · ${jobsK(d.w)} jobs${d.n > 1 ? ` · ${d.n} occupations` : ''}`, cls: 'tn' },
    { text: d.level === 'occ' ? 'Click for the full job card' : 'Click to drill down', cls: 'tn' },
  ]);
  node.on('click keydown', (e, d) => {
    if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
    if (e.type === 'keydown') e.preventDefault();
    if (d.level === 'major') state.drill = [d.id];
    else if (d.level === 'minor') state.drill = [major, d.id];
    else { ctx.selectJob(d.id); return; }
    ctx.rerender();
  });

  // table view
  const tbl = document.getElementById('doneness-table');
  tbl.replaceChildren(table(['Group / occupation', 'Automatable', 'Doneness', 'Jobs'],
    [...items].sort((a, b) => b.s - a.s).map(d => [d.full, pct(d.s), M.tierOf(d.s).label, jobsK(d.w)]), [1, 3]));
}

function agg(vs) {
  const w = d3.sum(vs, v => v.w) || 1;
  return { s: d3.sum(vs, v => v.s * v.w) / w, w: d3.sum(vs, v => v.w), n: vs.length };
}

export function shortTitle(t) {
  return t.replace(/ occupations$/i, '').replace(/, except .*$/i, '').replace(/ and related workers$/i, '')
    .replace(/^Miscellaneous /i, 'Other ').replace(/, all other$/i, ' (other)');
}
