// Job card: one occupation's doneness, timeline and the evidence behind it.
import {
  TIER_INK, SERIES, ACCENT, INK, PLATE, svgIn, chartWidth, showTip, hideTip, el, pct, yr, jobsK, usd,
  copyButton, quote, donenessStrip, tierColor, isNarrow, shortTitle, lowerFirst, upperFirst,
} from '../util.js';
const d3 = window.d3;

const ordinal = n => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`; };
const SOURCES = [
  { key: 'beta', label: 'Tasks an AI chatbot plus tools could speed up', src: 'OpenAI & University of Pennsylvania, 2023', href: 'https://arxiv.org/abs/2303.10130', fmt: v => pct(v), bar: v => v },
  { key: 'ms', label: 'How much people use Copilot for this work', src: 'Microsoft Research, 2025 (score; highest jobs ≈ 0.5)', href: 'https://arxiv.org/abs/2507.07935', fmt: v => v.toFixed(2), bar: v => v / 0.5 },
  { key: 'aei', label: 'Tasks seen in real Claude conversations', src: 'Anthropic Economic Index, 2026', href: 'https://huggingface.co/datasets/Anthropic/EconomicIndex', fmt: v => pct(v), bar: v => v },
  { key: 'aioe', label: 'AI exposure compared with all jobs', src: 'Felten, Raj & Seamans (percentile)', href: 'https://github.com/AIOE-Data/AIOE', fmt: v => ordinal(Math.round(v * 100)), bar: v => v },
  { key: 'fo', label: '2013 odds this job gets computerised', src: 'Frey & Osborne, 2013', href: 'https://www.oxfordmartin.ox.ac.uk/publications/the-future-of-employment', fmt: v => pct(v), bar: v => v },
  { key: 'phys', label: 'Share of the tasks that are physical', src: 'O*NET, classified by Microsoft Research', href: 'https://github.com/microsoft/working-with-ai', fmt: v => pct(v), bar: v => v },
];

/** The shareable one-sentence summary (plain text) for a job. */
export function jobSentence(o, r, ctx) {
  const name = shortTitle(o.title);
  let s = `${name}: ${pct(r.techNow)} of the work is automatable today.`;
  if (r.wellDone != null) s += ` Half of the job will actually be automated by ${yr(r.wellDone)}`;
  else s += ' Less than half of the job is ever automated';
  if (r.fullyCooked != null) s += `, and it will be fully cooked, 80% automated, by ${yr(r.fullyCooked)}`;
  else if (o.hp >= 0.2) s += `${r.wellDone != null ? ', but the job never fully cooks' : ''}: people insist a human does at least ${pct(o.hp)} of it`;
  else s += ', and it is not fully cooked before 2100';
  return `${s}, ${ctx.scenarioPhrase()}.`;
}

export function renderJobCard(box, o, ctx) {
  const { M, domains, groupBy, results, state } = ctx;
  const p = ctx.params();
  const r = results.get(o.soc);
  const dom = domains[o.dom] || domains.general;
  const tier = r.tierNow;
  const atAgi = M.techShare(o, dom, state.agiYear, p);
  const url = () => ctx.shareURL({ job: o.soc }, 'your-job');
  const sentence = () => jobSentence(o, results.get(o.soc), ctx);

  const badge = el('span', { class: `badge${TIER_INK[tier.key] ? ' light' : ''}`, style: `background:${tierColor(tier.key)}` }, `${tier.label} today`);

  // summary with emphasis on the numbers
  const b = t => el('strong', {}, t);
  const sum = [el('strong', {}, shortTitle(o.title)), ': ', b(pct(r.techNow)), ' of the work is automatable today. '];
  if (r.wellDone != null) sum.push('Half of the job will actually be automated by ', b(yr(r.wellDone)));
  else sum.push('Less than half of the job is ever automated');
  if (r.fullyCooked != null) sum.push(', and it will be ', el('mark', {}, 'fully cooked'), ', 80% automated, by ', b(yr(r.fullyCooked)), '.');
  else if (o.hp >= 0.2) sum.push(r.wellDone != null ? ', but the job never fully cooks' : '', `: people insist a human does at least ${pct(o.hp)} of it.`);
  else sum.push(', and it is not fully cooked before 2100.');

  const yearsFrom = t => { const n = Math.round(t - M.NOW); return n <= 0 ? 'already' : `in ${n} year${n === 1 ? '' : 's'}`; };
  const stats = el('div', { class: 'jc-stats' },
    stat('Automatable today', pct(r.techNow), null, `AI: ${pct(r.cogNow)} of desk work · robots: ${pct(r.robotNow)} of physical work`),
    stat('Half automated', yr(r.wellDone), r.wellDone != null ? tierColor('medium') : null, r.wellDone != null ? yearsFrom(r.wellDone) : 'too much stays human'),
    stat('Fully cooked', yr(r.fullyCooked), r.fullyCooked != null ? tierColor('burnt') : null, r.fullyCooked != null ? yearsFrom(r.fullyCooked) : o.hp >= 0.2 ? `${pct(o.hp)} stays human` : 'not before 2100'),
    stat('Workers', jobsK(o.emp), null, `median pay ${usd(o.wage)} a year`),
  );

  const lagYrs = (Math.max(0.5, o.lag + (o.lagAdd || 0)) * p.adoption).toFixed(1).replace(/\.0$/, '');
  const robotY50 = M.robotY50(dom, p);
  const autoShare = o.auto != null ? `Tests of AI on real work in this field suggest ${pct(o.auto)}` : 'About half';
  const why = [
    `${pct(1 - o.phys)} of the tasks happen at a desk, on a screen or in conversation; ${pct(o.phys)} are physical.`,
    `AI can already help with ${pct(r.cogNow)} of the desk work. ${autoShare} of that can be handed over completely today; the rest follows as AI closes in on the singularity in ${state.agiYear}.`,
    o.phys >= 0.1 && o.dom !== 'office' ? `The physical tasks are ${lowerFirst(String(dom.label).replace(/\s*\(.*\)\s*/, '').replace(/\s+work$/i, ''))} work. Robots can do about ${pct(r.robotNow)} of that today and half around ${Math.round(robotY50)}${robotY50 < dom.y50 - 0.5 ? ', pulled forward by the singularity' : ''}.` : null,
    `Adoption lag: about ${lagYrs} years from “a machine can do it” to “the work is actually replaced” (rules, licensing, liability, purchasing).`,
    o.hp >= 0.2 ? `People or the law insist a human does ${pct(o.hp)} of this work${o.why ? ` (${lowerFirst(o.why)})` : ''}, so it never fully cooks.` : null,
    o.chg != null ? `Before the AI boom, the Bureau of Labor Statistics projected ${o.chg >= 0 ? '+' : ''}${o.chg}% employment change for 2022–32.` : null,
  ].filter(Boolean);

  const scores = el('ul', { class: 'research' });
  for (const s of SOURCES) {
    const v = o[s.key];
    const w = v == null ? 0 : Math.max(0, Math.min(1, s.bar(v)));
    scores.append(el('li', {},
      el('a', { class: 'r-label', href: s.href, target: '_blank', rel: 'noopener' }, s.label),
      el('span', { class: 'r-src' }, s.src),
      el('span', { class: 'r-val' },
        el('span', { class: 'bar', 'aria-hidden': 'true' }, el('span', { style: `width:${w * 100}%` })),
        el('span', { class: 'num' }, v == null ? 'n/a' : s.fmt(v)))));
  }

  const chartBox = el('div', { class: 'chart' });
  const strip = donenessStrip(M.TIERS, {
    size: 'sm',
    markers: [
      { v: r.techNow, label: 'Today', value: pct(r.techNow) },
      { v: atAgi, label: `At the singularity (${state.agiYear})`, short: `Singularity, ${state.agiYear}`, value: pct(atAgi), hollow: true },
    ],
  });

  box.replaceChildren(el('article', { class: 'jc', 'aria-labelledby': 'jc-title' },
    el('div', { class: 'jc-top' },
      el('div', {},
        el('p', { class: 'jc-eyebrow' }, groupBy[o.major].title, ' · ', el('span', { class: 'code' }, `SOC ${o.soc}`), o.edu ? ` · usually needs: ${lowerFirst(o.edu)}` : ''),
        el('h3', { class: 'jc-title', id: 'jc-title' }, o.title)),
      badge,
      el('p', { class: 'jc-summary' }, ...sum),
      el('p', { class: 'jc-assume' }, `${upperFirst(ctx.scenarioPhrase())}. Change it with the singularity slider.`),
      el('div', { class: 'actions' },
        copyButton(() => quote(sentence(), url()), { label: 'Copy this summary', title: 'Copies the sentence, its source and a link' }),
        copyButton(url, { label: 'Copy link to this job', iconName: 'link', toastMsg: 'Link copied' }))),
    el('div', { class: 'jc-strip' },
      el('p', { class: 'fig-note', style: 'margin:0 0 4px' }, 'How cooked: the share of this job\'s work machines could do'), strip),
    stats,
    el('div', { class: 'jc-body' },
      el('div', {}, el('h4', {}, 'When the work goes'), chartBox),
      el('div', {},
        el('h4', {}, 'Why it scores this way'),
        el('ul', { class: 'why' }, why.map(w => el('li', {}, w))))),
    el('section', { class: 'jc-research', 'aria-label': 'What the research says' },
      el('h4', {}, 'What the research says about this job'),
      scores),
  ));

  drawCurves(chartBox, o, dom, r, ctx);
}

function stat(k, v, dot, s) {
  return el('div', { class: 'jc-stat' }, el('div', { class: 'k' }, k),
    el('div', { class: 'v' }, dot ? el('span', { class: 'mk', style: `background:${dot}`, 'aria-hidden': 'true' }) : null, v),
    el('div', { class: 's' }, s));
}

function drawCurves(box, o, dom, r, ctx) {
  const { M, state } = ctx;
  const p = ctx.params();
  const W = chartWidth(box, 620);
  const narrow = isNarrow(W);
  const H = narrow ? 250 : 300;
  const m = { t: 22, r: narrow ? 10 : 16, b: 28, l: narrow ? 46 : 52 };
  const x0 = 2022, x1 = narrow ? 2055 : 2060;
  const svg = svgIn(box, W, H).attr('aria-label', `Timeline for ${o.title}: what machines could do and what is actually replaced, ${x0} to ${x1}`);
  const x = d3.scaleLinear([x0, x1], [m.l, W - m.r]);
  const y = d3.scaleLinear([0, 1], [H - m.b, m.t]);
  const ts = d3.range(x0, x1 + 0.01, 0.25);
  const tech = ts.map(t => ({ t, v: M.techShare(o, dom, t, p) }));
  const real = ts.map(t => ({ t, v: M.realisedShare(o, dom, t, p) }));

  // doneness scale along the y axis
  const tiers = M.TIERS.map((t, i) => ({ ...t, max: M.TIERS[i + 1]?.min ?? 1 }));
  svg.append('g').selectAll('rect').data(tiers).join('rect')
    .attr('x', m.l - 9).attr('width', 5).attr('y', d => y(d.max) + 1).attr('height', d => Math.max(0, y(d.min) - y(d.max) - 2))
    .attr('rx', 1.5).attr('fill', d => tierColor(d.key));
  svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`)
    .call(d3.axisLeft(y).tickValues([0.2, 0.4, 0.6, 0.8, 1]).tickSize(-(W - m.l - m.r)).tickFormat(''));
  svg.append('g').attr('class', 'axis no-line').attr('transform', `translate(${m.l - 12},0)`)
    .call(d3.axisLeft(y).tickValues([0, 0.2, 0.4, 0.6, 0.8, 1]).tickFormat(d3.format('.0%')).tickSize(0));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`)
    .call(d3.axisBottom(x).ticks(narrow ? 4 : 7).tickFormat(d3.format('d')).tickSizeOuter(0));

  // reference lines: the two milestones and the AGI year (names added once the direct labels are placed)
  const refs = [[0.5, 'Half automated · 50%'], [0.8, 'Fully cooked · 80%']];
  for (const [v] of refs) svg.append('line').attr('class', 'ref-line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(v)).attr('y2', y(v));
  if (state.agiYear >= x0 && state.agiYear <= x1) {
    const ax = x(state.agiYear);
    svg.append('line').attr('class', 'ref-line strong').attr('x1', ax).attr('x2', ax).attr('y1', m.t - 8).attr('y2', H - m.b);
    svg.append('text').attr('class', 'ref-label strong halo').attr('x', ax + 5).attr('y', m.t - 10).text(`Singularity ${state.agiYear}`);
  }

  const line = d3.line().x(d => x(d.t)).y(d => y(d.v)).curve(d3.curveMonotoneX);
  svg.append('path').attr('d', d3.area().x(d => x(d.t)).y0(y(0)).y1(d => y(d.v)).curve(d3.curveMonotoneX)(real))
    .attr('fill', ACCENT).attr('fill-opacity', 0.1);
  svg.append('path').attr('d', line(tech)).attr('fill', 'none').attr('stroke', SERIES[0]).attr('stroke-width', 2).attr('stroke-linejoin', 'round');
  svg.append('path').attr('d', line(real)).attr('fill', 'none').attr('stroke', ACCENT).attr('stroke-width', 2.5).attr('stroke-linejoin', 'round');

  // today marker on the "could do" line
  svg.append('circle').attr('cx', x(M.NOW)).attr('cy', y(r.techNow)).attr('r', 5).attr('fill', SERIES[0]).attr('stroke', PLATE).attr('stroke-width', 2);
  svg.append('text').attr('class', 'lbl halo').attr('x', x(M.NOW) - 8).attr('y', y(r.techNow) + 4).attr('text-anchor', 'end')
    .text(narrow ? pct(r.techNow) : `Today ${pct(r.techNow)}`);

  // milestones on the "actually replaced" line, labelled directly
  const ms = [[r.wellDone, 'medium', 'Half'], [r.fullyCooked, 'burnt', 'Fully cooked']].filter(([t]) => t != null && t <= x1);
  const boxes = [];
  ms.forEach(([t, key, label], i) => {
    const cx = x(t), cy = y(M.realisedShare(o, dom, t, p));
    svg.append('circle').attr('cx', cx).attr('cy', cy).attr('r', 6).attr('fill', tierColor(key)).attr('stroke', PLATE).attr('stroke-width', 2);
    const right = cx < W - 120;
    const dy = i === 0 ? 16 : -10;
    const text = `${label} ${yr(t)}`, w = text.length * 7.2, lx = cx + (right ? 9 : -9);
    boxes.push([right ? lx : lx - w, cy + dy - 12, right ? lx + w : lx, cy + dy + 3]);
    svg.append('text').attr('class', 'lbl lbl-b halo').attr('x', lx).attr('y', cy + dy)
      .attr('text-anchor', right ? 'start' : 'end').text(text);
  });
  for (const [v, label] of refs) {
    const w = label.length * 6.4, x2 = W - m.r, y2 = y(v) - 5;
    const hit = boxes.some(([a, b, c, d]) => a < x2 && c > x2 - w && b < y2 + 3 && d > y2 - 12);
    if (!hit) svg.append('text').attr('class', 'ref-label halo').attr('x', x2).attr('y', y2).attr('text-anchor', 'end').text(label);
  }

  // legend (two series)
  box.prepend(el('div', { class: 'legend' },
    el('span', {}, el('span', { class: 'ln', style: `background:${SERIES[0]}` }), 'What machines could do'),
    el('span', {}, el('span', { class: 'ln', style: `background:${ACCENT};height:3px` }), 'Actually replaced (after the adoption lag)')));

  const cross = svg.append('line').attr('stroke', '#bdb3aa').attr('y1', m.t).attr('y2', H - m.b).attr('opacity', 0);
  svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b).attr('fill', 'transparent')
    .on('pointermove', e => {
      const [px] = d3.pointer(e);
      const i = Math.max(0, Math.min(ts.length - 1, Math.round((x.invert(px) - x0) * 4)));
      cross.attr('x1', x(ts[i])).attr('x2', x(ts[i])).attr('opacity', 1);
      showTip(e, [{ text: String(Math.floor(ts[i])), cls: 'tv' },
        { key: SERIES[0], text: `${pct(tech[i].v)} machines could do` },
        { key: ACCENT, text: `${pct(real[i].v)} actually replaced` },
        { text: `${M.tierOf(real[i].v).label}`, cls: 'tn' }]);
    })
    .on('pointerleave', () => { cross.attr('opacity', 0); hideTip(); });
}
