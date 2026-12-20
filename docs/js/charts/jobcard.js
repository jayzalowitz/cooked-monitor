// Job card: one occupation's doneness, timeline curves and source scores.
import { TIER_COLORS, TIER_INK, INK, SERIES, svgIn, chartWidth, showTip, hideTip, el, pct, yr, jobsK, usd } from '../util.js';
const d3 = window.d3;

const SOURCES = [
  { key: 'beta', label: 'OpenAI/UPenn LLM exposure (β)', href: 'https://arxiv.org/abs/2303.10130', max: 1 },
  { key: 'ms', label: 'Microsoft AI applicability', href: 'https://arxiv.org/abs/2507.07935', max: 0.5 },
  { key: 'aei', label: 'Anthropic observed exposure', href: 'https://huggingface.co/datasets/Anthropic/EconomicIndex', max: 0.75 },
  { key: 'aioe', label: 'Felten AIOE (percentile)', href: 'https://github.com/AIOE-Data/AIOE', max: 1 },
  { key: 'fo', label: 'Frey & Osborne 2013 P(computerisation)', href: 'https://www.oxfordmartin.ox.ac.uk/publications/the-future-of-employment', max: 1 },
  { key: 'phys', label: 'Physical share of tasks (O*NET)', href: 'https://github.com/microsoft/working-with-ai', max: 1 },
];

export function renderJobCard(box, o, ctx) {
  const { M, domains, groupBy, results, state } = ctx;
  const p = ctx.params();
  const r = results.get(o.soc);
  const dom = domains[o.dom] || domains.general;
  const tierKey = r.tierNow.key;

  const badge = el('span', { class: `badge${TIER_INK[tierKey] ? ' light' : ''}`, style: `background:${TIER_COLORS[tierKey]}` },
    `${r.tierNow.label} today · ${pct(r.techNow)}`);

  const lagYrs = (o.lag * p.adoption).toFixed(1).replace(/\.0$/, '');
  const robotY50 = M.robotY50(dom, p);
  const why = [
    `${pct(1 - o.phys)} of the tasks are cognitive (screen, paper, talk) and ${pct(o.phys)} are physical.`,
    `AI exposure of the cognitive work today: ${pct(r.cogNow)}. About half of the exposed tasks can be fully done by AI now, and the rest get there as AI approaches AGI (${state.agiYear}).`,
    `Robot domain: ${dom.label}. About ${pct(dom.readiness_2026)} of these physical tasks are robot-ready today, reaching 50% around ${Math.round(robotY50)}${robotY50 < dom.y50 ? ' (pulled forward by AGI)' : ''}.`,
    `Adoption lag: ${lagYrs} years from "technically possible" to "actually replaced" (regulation, licensing, liability, procurement).`,
    o.hp >= 0.2 ? `Human premium: ${pct(o.hp)} of the work stays human by preference or law${o.why ? ` (${o.why})` : ''}.` : null,
    o.chg != null ? `BLS projected ${o.chg >= 0 ? '+' : ''}${o.chg}% employment change for 2022–32 (made before the AI boom).` : null,
  ].filter(Boolean);

  const stats = el('div', { class: 'job-stats' },
    stat('Technically automatable today', pct(r.techNow), `AI exposure ${pct(o.x)} · robots ${pct(r.robotNow)}`),
    stat('Well done (50% replaced)', yr(r.wellDone), r.wellDone ? `${Math.max(0, Math.round(r.wellDone - M.NOW))} years from now` : 'human floor'),
    stat('Fully cooked (job gone)', yr(r.fullyCooked), r.fullyCooked ? `${Math.max(0, Math.round(r.fullyCooked - M.NOW))} years from now` : 'human premium keeps >20%'),
    stat('Workers (2022)', jobsK(o.emp), `median pay ${usd(o.wage)}`),
  );

  const chartBox = el('div', { class: 'chart' });
  const scores = el('table', { class: 'scorelist' });
  for (const s of SOURCES) {
    const v = o[s.key];
    const w = v == null ? 0 : Math.min(1, v / s.max);
    scores.append(el('tr', {},
      el('td', { style: 'width:52%' }, el('a', { href: s.href, target: '_blank', rel: 'noopener' }, s.label)),
      el('td', {}, el('div', { class: 'bar' }, el('span', { style: `width:${w * 100}%` }))),
      el('td', { class: 'num' }, v == null ? 'n/a' : s.max === 1 ? pct(v) : v.toFixed(2))));
  }

  const share = el('button', { class: 'chip', type: 'button', onclick: async () => {
    try { await navigator.clipboard.writeText(location.href); share.textContent = 'Link copied'; } catch { share.textContent = location.href; }
  } }, 'Copy link to this result');

  box.replaceChildren(el('div', { class: 'card' },
    el('div', { class: 'job-head' },
      el('div', {}, el('h3', {}, o.title),
        el('div', { class: 'soc' }, `SOC ${o.soc} · ${groupBy[o.major].title} · typical entry: ${o.edu || 'n/a'}`)),
      el('div', {}, badge)),
    stats,
    el('div', { class: 'job-grid' },
      el('div', {}, chartBox),
      el('div', {},
        el('ul', { class: 'why' }, why.map(w => el('li', {}, w))),
        el('h3', { style: 'margin-top:12px' }, 'What the source datasets say'),
        scores, el('p', {}, share))),
  ));

  drawCurves(chartBox, o, dom, r, ctx);
}

function stat(k, v, s) {
  return el('div', {}, el('div', { class: 'k' }, k), el('div', { class: 'v' }, v), el('div', { class: 's' }, s));
}

function drawCurves(box, o, dom, r, ctx) {
  const { M, state } = ctx;
  const p = ctx.params();
  const W = Math.max(320, chartWidth(box, 620)), H = 280;
  const m = { t: 18, r: 18, b: 30, l: 42 };
  const svg = svgIn(box, W, H).attr('aria-label', `Automation timeline for ${o.title}`);
  const x = d3.scaleLinear([2022, 2060], [m.l, W - m.r]);
  const y = d3.scaleLinear([0, 1], [H - m.b, m.t]);
  const ts = d3.range(2022, 2060.01, 0.25);
  const tech = ts.map(t => ({ t, v: M.techShare(o, dom, t, p) }));
  const real = ts.map(t => ({ t, v: M.realisedShare(o, dom, t, p) }));

  svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`)
    .call(d3.axisLeft(y).ticks(5).tickSize(-(W - m.l - m.r)).tickFormat(''));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(7).tickFormat(d3.format('d')).tickSizeOuter(0));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickFormat(d3.format('.0%')).tickSizeOuter(0));

  const refH = (v, label) => {
    svg.append('line').attr('class', 'ref-line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(v)).attr('y2', y(v));
    svg.append('text').attr('class', 'ref-label').attr('x', m.l + 4).attr('y', y(v) - 4).text(label);
  };
  refH(0.5, 'Well done 50%');
  refH(0.8, 'Fully cooked 80%');
  const refV = (t, label) => {
    if (t < 2022 || t > 2060) return;
    svg.append('line').attr('class', 'ref-line').attr('x1', x(t)).attr('x2', x(t)).attr('y1', m.t).attr('y2', H - m.b);
    svg.append('text').attr('class', 'ref-label').attr('x', x(t) + 4).attr('y', H - m.b - 6).text(label);
  };
  refV(state.agiYear, `AGI ${state.agiYear}`);

  const line = d3.line().x(d => x(d.t)).y(d => y(d.v)).curve(d3.curveMonotoneX);
  svg.append('path').attr('d', d3.area().x(d => x(d.t)).y0(y(0)).y1(d => y(d.v)).curve(d3.curveMonotoneX)(real))
    .attr('fill', SERIES[1]).attr('fill-opacity', 0.1);
  svg.append('path').attr('d', line(tech)).attr('fill', 'none').attr('stroke', SERIES[0]).attr('stroke-width', 2);
  svg.append('path').attr('d', line(real)).attr('fill', 'none').attr('stroke', SERIES[1]).attr('stroke-width', 2);

  for (const [t, c] of [[r.wellDone, '--d-medium'], [r.fullyCooked, '--d-burnt']]) {
    if (t && t <= 2060) svg.append('circle').attr('cx', x(t)).attr('cy', y(M.realisedShare(o, dom, t, p)))
      .attr('r', 5).attr('fill', getComputedStyle(document.documentElement).getPropertyValue(c)).attr('stroke', '#fff').attr('stroke-width', 2);
  }
  // today marker
  svg.append('circle').attr('cx', x(M.NOW)).attr('cy', y(r.techNow)).attr('r', 4.5).attr('fill', SERIES[0]).attr('stroke', '#fff').attr('stroke-width', 2);

  // legend (2 series)
  const lg = el('div', { class: 'legend' },
    el('span', {}, el('span', { class: 'ln', style: `background:${SERIES[0]}` }), 'Technically doable by AI + robots'),
    el('span', {}, el('span', { class: 'ln', style: `background:${SERIES[1]}` }), 'Actually replaced (after adoption lag)'));
  box.prepend(lg);

  const cross = svg.append('line').attr('stroke', '#bdb3aa').attr('y1', m.t).attr('y2', H - m.b).attr('opacity', 0);
  svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b).attr('fill', 'transparent')
    .on('pointermove', e => {
      const [px] = d3.pointer(e);
      const i = Math.max(0, Math.min(ts.length - 1, Math.round((x.invert(px) - 2022) * 4)));
      cross.attr('x1', x(ts[i])).attr('x2', x(ts[i])).attr('opacity', 1);
      showTip(e, [{ text: String(Math.floor(ts[i])), cls: 'tv' },
        { key: SERIES[0], text: `${pct(tech[i].v)} technically doable` },
        { key: SERIES[1], text: `${pct(real[i].v)} actually replaced` }]);
    })
    .on('pointerleave', () => { cross.attr('opacity', 0); hideTip(); });
}
