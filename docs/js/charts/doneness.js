// The doneness curve: where US jobs sit on the doneness scale, with drill-down
// markers (job group -> sub-group -> single job).
import {
  TIER_COLORS, TIER_INK, TIER_RANGE, PLATE, svgIn, chartWidth, tipOn, showTip, hideTip, el, pct, jobsK, jobsWords,
  table, isNarrow, shortTitle, fit, upperFirst,
} from '../util.js';
export { shortTitle } from '../util.js';
const d3 = window.d3;

const YEARS = ['now', 2028, 2030, 2035, 2040, 'agi'];
const fmtYear = (y, agi) => (y === 'now' ? 'Today' : y === 'agi' ? `At the singularity (${agi})` : String(y));

export function renderDoneness(ctx) {
  const { M, occupations, groupBy, minorBy, domains, state } = ctx;
  const p = ctx.params();
  const redraw = () => ctx.rerenderSection('doneness');

  // ---- controls ----
  const yBox = document.getElementById('doneness-year');
  yBox.replaceChildren(...YEARS.map(y => el('button', {
    type: 'button', role: 'radio', 'aria-checked': String(state.donenessYear === y),
    onclick: () => { state.donenessYear = y; redraw(); },
  }, fmtYear(y, state.agiYear))));
  for (const b of document.querySelectorAll('#doneness-measure button')) {
    b.setAttribute('aria-checked', String(b.dataset.v === state.measure));
    b.onclick = () => { state.measure = b.dataset.v; redraw(); };
  }

  const t = state.donenessYear === 'now' ? M.NOW : state.donenessYear === 'agi' ? state.agiYear : state.donenessYear;
  const tech = state.measure === 'tech';
  const shareOf = o => {
    const dom = domains[o.dom] || domains.general;
    return tech ? M.techShare(o, dom, t, p) : M.realisedShare(o, dom, t, p);
  };

  // ---- scope + items for the current drill level ----
  const [major, minor] = state.drill;
  const scope = occupations.filter(o => (!major || o.major === major) && (!minor || o.minor === minor));
  const vals = scope.map(o => ({ o, s: shareOf(o), w: o.emp || 0 }));
  let items;
  if (!major) {
    items = d3.groups(vals, d => d.o.major).map(([k, vs]) => ({ id: k, label: groupBy[k].short, full: groupBy[k].title, level: 'major', ...agg(vs) }));
  } else if (!minor) {
    items = d3.groups(vals, d => d.o.minor).map(([k, vs]) => ({ id: k, label: shortTitle(minorBy[k]?.title || k), full: minorBy[k]?.title || k, level: 'minor', ...agg(vs) }));
  } else {
    items = vals.map(v => ({ id: v.o.soc, label: shortTitle(v.o.title), full: v.o.title, level: 'occ', s: v.s, w: v.w, n: 1 }));
  }

  // ---- crumbs ----
  const crumbs = document.getElementById('doneness-crumbs');
  const parts = [major
    ? el('button', { type: 'button', onclick: () => { state.drill = []; redraw(); } }, 'All US jobs')
    : el('span', { class: 'here' }, 'All US jobs')];
  if (major) {
    parts.push(el('span', { class: 'sep', 'aria-hidden': 'true' }, '›'), minor
      ? el('button', { type: 'button', onclick: () => { state.drill = [major]; redraw(); } }, groupBy[major].short)
      : el('span', { class: 'here' }, groupBy[major].short));
  }
  if (minor) parts.push(el('span', { class: 'sep', 'aria-hidden': 'true' }, '›'), el('span', { class: 'here' }, shortTitle(minorBy[minor]?.title || minor)));
  crumbs.replaceChildren(...parts);

  // ---- headline: the typical job in scope, in words ----
  const totalW = d3.sum(vals, v => v.w) || 1;
  const sorted = [...vals].sort((a, b) => a.s - b.s);
  let acc = 0, med = 0;
  for (const v of sorted) { acc += v.w; if (acc >= totalW / 2) { med = v.s; break; } }
  const tier = M.tierOf(med);
  const when = state.donenessYear === 'now' ? 'Today' : state.donenessYear === 'agi' ? `When the singularity hits in ${state.agiYear}` : `By ${state.donenessYear}`;
  const who = minor ? `the typical job among ${shortTitle(minorBy[minor]?.title || '').toLowerCase()}`
    : major ? `the typical ${groupBy[major].short.toLowerCase()} job` : 'the typical US job';
  const tierWord = tier.label.toLowerCase();
  document.getElementById('doneness-h').textContent = tech
    ? `${when}, ${who} is ${tierWord}: machines could do ${pct(med)} of its work`
    : `${when}, ${who} is ${tierWord}: ${pct(med)} of its work is actually automated`;
  const hot = d3.sum(vals.filter(v => v.s >= 0.6), v => v.w);
  const level = !major ? 'job group' : !minor ? 'sub-group' : 'job';
  document.getElementById('doneness-dek').replaceChildren(
    `The hill shows where ${major ? 'these' : 'US'} jobs sit on the doneness scale: the higher it is, the more people at that level. `,
    `Below it, each ${level} gets a row; ${minor ? 'click one for its full job card' : 'click one to open it'}. `,
    el('strong', {}, `${upperFirst(jobsWords(hot))} of ${jobsWords(totalW)} jobs (${pct(hot / totalW)})`),
    tech ? ' are well done or burnt: machines could do 60% or more of their work.' : ' are well done or burnt: 60% or more of their work is actually automated.');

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
  const norm = d3.sum(dens, d => d.y) || 1;
  for (const d of dens) d.y = (d.y / norm) * totalW;

  // ---- layout: the hill on top, the doneness strip as the shared x axis, then one row per group ----
  const box = document.getElementById('doneness-chart');
  const W = chartWidth(box);
  const narrow = isNarrow(W);
  const m = { t: 30, r: narrow ? 6 : 10, l: narrow ? 6 : 10, b: 30 };
  const hillH = narrow ? 120 : 170;
  const stripH = narrow ? 10 : 22;
  const axisH = narrow ? stripH + 40 : stripH + 30;
  const RH = items.length > 24 ? (narrow ? 24 : 21) : (narrow ? 26 : 24);
  const rows = [...items].sort((a, b) => b.s - a.s);
  const base = m.t + hillH;
  const rowsTop = base + axisH + 34;
  const H = rowsTop + rows.length * RH + m.b;
  const svg = svgIn(box, W, H).attr('aria-label', `Where ${major ? 'these' : 'US'} jobs sit on the doneness scale, ${tech ? 'what machines could do' : 'what is actually automated'}, ${fmtYear(state.donenessYear, state.agiYear)}. Typical job ${pct(med)}.`);
  const x = d3.scaleLinear([0, 1], [m.l, W - m.r]);
  const yMax = d3.max(dens, d => d.y) || 1;
  const y = d3.scaleLinear([0, yMax], [base, m.t]);

  // hill, filled tier by tier with a 2px surface gap at each boundary
  const tiers = M.TIERS.map((tr, i) => ({ ...tr, max: M.TIERS[i + 1]?.min ?? 1 }));
  const area = d3.area().x(d => x(d.x)).y0(base).y1(d => y(d.y)).curve(d3.curveBasis);
  const g = svg.append('g');
  for (const tr of tiers) {
    const seg = dens.filter(d => d.x >= tr.min - 0.005 && d.x <= tr.max + 0.005);
    g.append('path').attr('d', area(seg)).attr('fill', TIER_COLORS[tr.key]).attr('fill-opacity', 0.92);
    if (tr.min > 0) g.append('line').attr('x1', x(tr.min)).attr('x2', x(tr.min)).attr('y1', m.t - 2).attr('y2', base).attr('stroke', PLATE).attr('stroke-width', 2);
  }
  svg.append('text').attr('class', 'lbl-2').attr('x', m.l).attr('y', 12).text(narrow ? 'Height: how many people' : 'The hill: how many people sit at each level');

  // the doneness strip doubles as the x axis
  const sy = base + 3;
  const ax = svg.append('g').attr('aria-hidden', 'true');
  tiers.forEach((tr, i) => {
    const x0 = x(tr.min) + 1, x1 = x(tr.max) - 1;
    ax.append('rect').attr('x', x0).attr('y', sy).attr('width', Math.max(0, x1 - x0)).attr('height', stripH)
      .attr('rx', i === 0 || i === tiers.length - 1 ? 4 : 1).attr('fill', TIER_COLORS[tr.key]);
    const cx = (x0 + x1) / 2;
    if (!narrow) {
      ax.append('text').attr('x', cx).attr('y', sy + stripH / 2 + 4).attr('text-anchor', 'middle')
        .attr('class', 'strip-name').attr('fill', TIER_INK[tr.key] || '#fff').text(tr.label);
      ax.append('text').attr('class', 'lbl-2').attr('x', cx).attr('y', sy + stripH + 16).attr('text-anchor', 'middle').text(TIER_RANGE[tr.key]);
    } else {
      const ry = sy + stripH + 14 + (i % 2) * 14;
      ax.append('text').attr('class', 'lbl-2').attr('x', Math.max(m.l, Math.min(W - m.r, cx))).attr('y', ry)
        .attr('text-anchor', i === 0 ? 'start' : i === tiers.length - 1 ? 'end' : 'middle').text(tr.label);
    }
  });

  // typical job: dashed reference line with name + number, through hill and rows
  const mx = x(med);
  svg.append('line').attr('class', 'ref-line strong').attr('x1', mx).attr('x2', mx).attr('y1', m.t - 10).attr('y2', base);
  const right = mx < (W - m.r) - 130;
  svg.append('text').attr('class', 'ref-label strong halo').attr('x', mx + (right ? 6 : -6)).attr('y', m.t - 2)
    .attr('text-anchor', right ? 'start' : 'end').text(`Typical job ${pct(med)}`);

  // crosshair on the hill: how many jobs sit near any point on the scale
  const cross = svg.append('line').attr('stroke', '#bdb3aa').attr('y1', m.t).attr('y2', base).attr('opacity', 0).attr('pointer-events', 'none');
  svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', hillH).attr('fill', 'transparent')
    .on('pointermove', e => {
      const s = Math.max(0, Math.min(1, x.invert(d3.pointer(e)[0])));
      const near = d3.sum(vals.filter(v => Math.abs(v.s - s) <= 0.05), v => v.w);
      cross.attr('x1', x(s)).attr('x2', x(s)).attr('opacity', 1);
      showTip(e, [{ text: `${pct(s)} · ${M.tierOf(s).label}`, cls: 'tv' }, { text: `${jobsWords(near)} jobs within 5 points of this` }]);
    })
    .on('pointerleave', () => { cross.attr('opacity', 0); hideTip(); });

  // ---- one row per group: most cooked first ----
  svg.append('text').attr('class', 'lbl-2').attr('x', m.l).attr('y', rowsTop - 12)
    .text(level === 'job' ? 'Each job, most cooked first' : narrow ? 'Most cooked first · dot size: jobs' : `Each ${level}, most cooked first · dot size: number of jobs`);
  const rScale = d3.scaleSqrt([0, d3.max(items, d => d.w) || 1], narrow ? [3.5, 8] : [4, 9]);
  const CW = narrow ? 6.6 : 6.9;
  const node = svg.append('g').selectAll('g.mk').data(rows).join('g').attr('class', 'mk row focus-ring clickable')
    .attr('tabindex', 0).attr('role', 'button')
    .attr('transform', (d, i) => `translate(0,${rowsTop + i * RH})`)
    .attr('aria-label', d => `${d.full}: ${pct(d.s)} ${tech ? 'machines could do' : 'actually automated'}, ${M.tierOf(d.s).label}, ${jobsK(d.w)} jobs. ${d.level === 'occ' ? 'Open the job card' : 'Open this group'}`);
  node.append('rect').attr('class', 'hit').attr('x', 0).attr('y', 0).attr('width', W).attr('height', RH).attr('rx', 4);
  const cy = RH / 2;
  node.append('line').attr('x1', x(0)).attr('x2', d => x(d.s)).attr('y1', cy).attr('y2', cy).attr('stroke', '#e3dbd1').attr('stroke-width', 2).attr('stroke-linecap', 'round');
  node.append('circle').attr('class', 'mark').attr('cx', d => x(d.s)).attr('cy', cy).attr('r', d => rScale(d.w))
    .attr('fill', d => TIER_COLORS[M.tierOf(d.s).key]).attr('stroke', PLATE).attr('stroke-width', 2);
  const tx = node.append('text').attr('class', 'lbl halo').attr('y', cy + 4);
  node.each(function (d) {
    const r = rScale(d.w);
    const w = (d.label.length + 5) * CW;
    const roomR = (W - m.r) - (x(d.s) + r + 6);
    const roomL = (x(d.s) - r - 6) - m.l;
    d.side = roomR >= w || roomR >= roomL ? 'start' : 'end';
    d.tx = d.side === 'start' ? x(d.s) + r + 6 : x(d.s) - r - 6;
    d.shown = fit(d.label, (d.side === 'start' ? roomR : roomL) - 5 * CW, CW);
  });
  tx.attr('x', d => d.tx).attr('text-anchor', d => d.side);
  // the typical-job line continues through the rows, stepping around labels
  const segs = svg.insert('g', () => node.node().parentNode).attr('class', 'ref-line').attr('opacity', 0.6).attr('aria-hidden', 'true');
  rows.forEach((d, i) => {
    const w = (d.shown.length + 5) * CW;
    const [a, b] = d.side === 'start' ? [d.tx - 2, d.tx + w] : [d.tx - w, d.tx + 2];
    if (mx > a && mx < b) return;
    segs.append('line').attr('x1', mx).attr('x2', mx).attr('y1', rowsTop + i * RH).attr('y2', rowsTop + (i + 1) * RH);
  });
  tx.append('tspan').attr('class', 'lbl-b').text(d => d.shown);
  tx.append('tspan').attr('class', 'lbl-2').attr('dx', 5).text(d => pct(d.s));

  tipOn(node, d => [
    { text: `${pct(d.s)} · ${M.tierOf(d.s).label}`, cls: 'tv' },
    { text: d.full },
    { text: `${jobsK(d.w)} jobs${d.n > 1 ? ` · ${d.n} occupations` : ''}`, cls: 'tn' },
    { text: d.level === 'occ' ? 'Click for the full job card' : 'Click to open this group', cls: 'tn' },
  ]);
  node.on('click keydown', (e, d) => {
    if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
    if (e.type === 'keydown') e.preventDefault();
    hideTip();
    if (d.level === 'major') state.drill = [d.id];
    else if (d.level === 'minor') state.drill = [major, d.id];
    else { ctx.selectJob(d.id); return; }
    redraw();
  });

  // ---- table view ----
  document.getElementById('doneness-table').replaceChildren(table(
    [level === 'job' ? 'Job' : 'Job group', tech ? 'Machines could do' : 'Actually automated', 'Doneness', 'Jobs'],
    [...items].sort((a, b) => b.s - a.s).map(d => [d.full, pct(d.s), M.tierOf(d.s).label, jobsK(d.w)]), [1, 3]));
}

function agg(vs) {
  const w = d3.sum(vs, v => v.w) || 1;
  return { s: d3.sum(vs, v => v.s * v.w) / w, w: d3.sum(vs, v => v.w), n: vs.length };
}
