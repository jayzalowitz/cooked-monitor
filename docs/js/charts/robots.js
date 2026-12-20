// Robotics section: when robots can do half of each kind of physical work,
// milestones, humanoid prices, industrial installs, deployment trackers, forecasts.
import {
  INK, INK2, SERIES, PLATE, svgIn, chartWidth, tipOn, el, pct, yr, jobsK, jobsWords, table, linkTo, hostOf, parseYM,
  isNarrow, fit, monthName, upperFirst, textBoxes, ruleAround,
} from '../util.js';
const d3 = window.d3;

// Plain names for sentences.
const SHORT = {
  warehouse: 'warehouse picking', material_moving: 'forklift and loading work', driving: 'taxi and bus driving', welding: 'welding',
  agriculture_field: 'farm field work', manufacturing: 'factory assembly', mining: 'mining', retail: 'retail checkout and stocking',
  lab: 'lab bench work', trucking: 'long-haul trucking', rail_marine: 'rail and marine work', dishwashing: 'dishwashing',
  cleaning: 'janitorial work', delivery: 'last-mile delivery', security: 'security patrols', food_prep: 'cooking',
  food_service: 'serving and bussing', landscaping: 'landscaping', agriculture_harvest: 'crop picking', housekeeping: 'housekeeping',
  aviation: 'flying', construction: 'construction', equipment_repair: 'vehicle and equipment repair', medical: 'hands-on clinical work',
  roofing: 'roofing', care: 'elder and child care', surgery: 'surgery', personal_care: 'hair and beauty work',
  skilled_trades: 'plumbing and electrical work', emergency: 'firefighting and policing', performance: 'live performance',
};

export function renderRobots(ctx) {
  domainChart(ctx);
  const R = ctx.robotics || {};
  milestones(R.milestones || []);
  prices(R.humanoid_price_points || []);
  industrial(R.industrial_robots || []);
  deployments(R.deployment_metrics || []);
  forecasts(R.humanoid_forecasts || []);
}

function domainChart(ctx) {
  const { domains, occupations, state, M } = ctx;
  const p = ctx.params();
  const physJobs = d3.rollup(occupations, v => d3.sum(v, o => o.emp * o.phys), o => o.dom);
  const rows = Object.entries(domains)
    .filter(([k]) => k !== 'office' && k !== 'general')
    .map(([k, d]) => ({ k, ...d, eff: M.robotY50(d, p), now: M.robotAt(d, M.NOW, p), jobs: physJobs.get(k) || 0 }))
    .sort((a, b) => (a.y50 - b.y50) || (a.eff - b.eff) || a.label.localeCompare(b.label));

  // headline + dek, live
  const byEff = [...rows].sort((a, b) => a.eff - b.eff);
  const first = byEff[0];
  const lastBig = [...byEff].reverse().find(r => r.jobs >= 1000) || byEff.at(-1);
  document.getElementById('robots-h').textContent =
    `Robots can do half of ${SHORT[first.k] || first.label.toLowerCase()} by ${yr(first.eff)}, but half of ${SHORT[lastBig.k] || lastBig.label.toLowerCase()} only by ${yr(lastBig.eff)}`;
  const tot = d3.sum(occupations, o => o.emp);
  const ph = d3.sum(occupations, o => o.emp * o.phys);
  const ready = d3.sum(occupations, o => o.emp * o.phys * M.robotAt(domains[o.dom] || domains.general, M.NOW, p)) / (ph || 1);
  document.getElementById('robots-dek').textContent =
    `Software alone can't cook a roofer. Physical work is ${pct(ph / tot)} of all US work, and robots can do about ${pct(ready)} of it commercially today, mostly in warehouses, factories and on farms. An earlier singularity speeds them up, because AI designs the robots, but robots still have to be built, sold and trusted, so the hardest hands-on work keeps the longest lag.`;

  const box = document.getElementById('robot-domains');
  const W = chartWidth(box, 560);
  const narrow = W < 470;
  const RH = narrow ? 38 : 23;
  const m = narrow ? { t: 44, r: 38, b: 26, l: 4 } : { t: 44, r: 40, b: 26, l: Math.min(220, W * 0.4) };
  const H = m.t + m.b + rows.length * RH;
  const svg = svgIn(box, W, H).attr('aria-label', `Year robots can do half the work, by kind of physical work, assuming the singularity hits in ${state.agiYear}`);
  const BW = narrow ? 40 : 44;
  const x = d3.scaleLinear([2026, 2052], [m.l + BW + 14, W - m.r]).clamp(true);
  const bx = d3.scaleLinear([0, 0.5], [0, BW]).clamp(true);
  const ticks = narrow ? [2030, 2040, 2050] : [2030, 2035, 2040, 2045, 2050];
  const grid = svg.append('g').attr('class', 'grid');
  const refs = svg.append('g');
  svg.append('g').attr('class', 'axis no-line').attr('transform', `translate(0,${H - m.b + 4})`).call(d3.axisBottom(x).tickValues(ticks).tickFormat(d3.format('d')).tickSize(0));
  svg.append('text').attr('class', 'lbl-2').attr('x', m.l).attr('y', 12).text('Today');
  svg.append('text').attr('class', 'lbl-2').attr('x', x(2026)).attr('y', 12).text('Year robots can do half →');
  const ax = state.agiYear <= 2052 ? x(state.agiYear) : null;
  if (ax != null) {
    const end = ax > W - 90;
    svg.append('text').attr('class', 'ref-label strong halo').attr('x', end ? ax - 4 : ax + 4).attr('y', m.t - 10)
      .attr('text-anchor', end ? 'end' : 'start').text(`Singularity ${state.agiYear}`);
  }

  const g = svg.selectAll('g.r').data(rows).join('g').attr('class', 'r focus-ring').attr('tabindex', 0)
    .attr('transform', (d, i) => `translate(0,${m.t + i * RH})`)
    .attr('aria-label', d => `${d.label}: robots can do ${pct(d.now)} today; half by ${yr(d.eff)}${d.eff < d.y50 - 0.05 ? `, pulled forward from ${d.y50} by the singularity` : ''}`);
  g.append('rect').attr('class', 'hit').attr('x', 0).attr('y', 0).attr('width', W).attr('height', RH);
  const cy = narrow ? RH - 11 : RH / 2;
  g.append('text').attr('class', 'lbl').attr('x', narrow ? m.l : m.l - 10).attr('y', narrow ? 14 : cy + 4)
    .attr('text-anchor', narrow ? 'start' : 'end')
    .text(d => fit(upperFirst(SHORT[d.k] || d.label.replace(/\s*\(.*\)/, '')), narrow ? W - m.l - m.r : m.l - 14, 6.7));
  // On narrow screens each row's name sits above its track: vertical rules break around names.
  const boxes = narrow ? textBoxes(svg, 'g.r text.lbl') : [];
  ticks.forEach(t => ruleAround(grid, x(t), m.t, H - m.b, boxes));
  if (ax != null) ruleAround(refs, ax, m.t - 20, H - m.b, boxes, 'ref-line strong');
  g.append('rect').attr('x', m.l).attr('y', cy - 4).attr('height', 8).attr('width', BW).attr('rx', 4).attr('fill', '#efe8e0');
  g.append('rect').attr('x', m.l).attr('y', cy - 4).attr('height', 8).attr('width', d => Math.max(3, bx(d.now))).attr('rx', 4).attr('fill', SERIES[0]);
  const apart = d => x(d.y50) - x(d.eff) > 9;
  g.filter(apart).append('line').attr('x1', d => x(d.eff) + 5).attr('x2', d => x(d.y50) - 5)
    .attr('y1', cy).attr('y2', cy).attr('stroke', '#c9bfb3').attr('stroke-width', 1.5);
  g.filter(apart).append('circle').attr('cx', d => x(d.y50)).attr('cy', cy).attr('r', 4.5)
    .attr('fill', PLATE).attr('stroke', INK2).attr('stroke-width', 1.5);
  g.append('circle').attr('class', 'mark').attr('cx', d => x(d.eff)).attr('cy', cy).attr('r', 5.5).attr('fill', INK).attr('stroke', PLATE).attr('stroke-width', 2);
  g.append('text').attr('class', 'lbl-2 num').attr('x', W - m.r + 8).attr('y', cy + 4).text(d => yr(d.eff));
  tipOn(g, d => [
    { text: `Half the work by ${yr(d.eff)}`, cls: 'tv' },
    { text: d.label },
    { text: `Robots can do ${pct(d.now)} today · research estimate for half: ${d.y50}${d.eff < d.y50 - 0.05 ? `, pulled to ${yr(d.eff)} by the singularity in ${state.agiYear}` : ''}`, cls: 'tn' },
    { text: `About ${jobsWords(d.jobs)} jobs' worth of physical work`, cls: 'tn' },
  ]);
  box.prepend(el('div', { class: 'legend' },
    el('span', {}, el('span', { class: 'sw', style: `background:${SERIES[0]};height:8px;border-radius:4px` }), 'Robots can do today (bar = 0 to 50%)'),
    el('span', {}, el('span', { class: 'ring', style: `border:1.5px solid ${INK2};width:9px;height:9px` }), 'Half the work: research estimate'),
    el('span', {}, el('span', { class: 'ring', style: `background:${INK}` }), `Half the work: singularity in ${state.agiYear}`)));
  let tb = document.getElementById('robot-domains-table');
  if (!tb) { tb = el('details', { class: 'table-view', id: 'robot-domains-table' }); box.after(tb); }
  const open = tb.open;
  tb.replaceChildren(el('summary', {}, 'Show as a table'),
    el('div', {}, table(['Kind of physical work', 'Robots can do today', 'Half: research estimate', `Half: singularity in ${state.agiYear}`, 'Jobs of physical work'],
      rows.map(d => [d.label, pct(d.now), String(d.y50), yr(d.eff), jobsK(d.jobs)]), [1, 2, 3, 4])));
  tb.open = open;
}

function milestones(list) {
  const box = document.getElementById('robot-milestones');
  if (!list.length) { box.replaceChildren(el('p', { class: 'muted' }, 'Milestone data not available.')); return; }
  const data = list.map(d => ({ ...d, t: parseYM(d.date) })).filter(d => d.t);
  const lanes = ['humanoid', 'non_humanoid'];
  const W = chartWidth(box, 560);
  const narrow = isNarrow(W);
  const H = narrow ? 210 : 230;
  const m = { t: 8, r: 10, b: 26, l: 8 };
  const svg = svgIn(box, W, H).attr('aria-label', `Timeline of ${data.length} robotics milestones since ${Math.floor(d3.min(data, d => d.t))}`);
  const x = d3.scaleLinear([d3.min(data, d => d.t) - 0.5, 2027.2], [m.l, W - m.r]);
  const laneY = d3.scaleBand(lanes, [m.t, H - m.b]).paddingInner(0.12);
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(narrow ? 4 : 8).tickFormat(d3.format('d')).tickSizeOuter(0));
  lanes.forEach(ln => {
    svg.append('rect').attr('x', m.l).attr('width', W - m.l - m.r).attr('y', laneY(ln)).attr('height', laneY.bandwidth()).attr('rx', 8).attr('fill', '#faf7f2');
    svg.append('text').attr('class', 'lbl lbl-b').attr('x', m.l + 10).attr('y', laneY(ln) + 17)
      .text(ln === 'humanoid' ? 'Humanoid robots' : narrow ? 'Special-purpose robots' : 'Special-purpose robots: self-driving cars, arms, warehouse robots, drones');
  });
  const jit = d => { let h = 0; for (const c of (d.event || '') + d.date) h = (h * 31 + c.charCodeAt(0)) % 997; return h / 997; };
  const nodes = svg.selectAll('g.m').data(data).join('g').attr('class', 'm focus-ring clickable').attr('tabindex', 0).attr('role', 'link')
    .attr('aria-label', d => `${monthName(d.date)}, ${d.company}: ${d.event}`);
  const cy = d => laneY(d.kind === 'humanoid' ? 'humanoid' : 'non_humanoid') + 30 + jit(d) * (laneY.bandwidth() - 40);
  nodes.append('circle').attr('class', 'hit').attr('cx', d => x(d.t)).attr('cy', cy).attr('r', 12);
  nodes.append('circle').attr('class', 'mark').attr('cx', d => x(d.t)).attr('cy', cy)
    .attr('r', d => 3 + (d.significance || 1) * 1.6)
    .attr('fill', d => (d.kind === 'humanoid' ? SERIES[1] : SERIES[0]))
    .attr('stroke', PLATE).attr('stroke-width', 1.5);
  tipOn(nodes, d => [
    { text: `${monthName(d.date)} · ${d.company}${d.robot ? `, ${d.robot}` : ''}`, cls: 'tv' },
    { text: d.event },
    { text: `${(d.domain || '').replace(/_/g, ' ')} · ${hostOf(d.source_url)} (click to open)`, cls: 'tn' },
  ]);
  const open = d => d.source_url && window.open(d.source_url, '_blank', 'noopener');
  nodes.on('click', (e, d) => open(d)).on('keydown', (e, d) => { if (e.key === 'Enter') open(d); });
  let tb = document.getElementById('milestone-table');
  if (!tb) { tb = el('details', { class: 'table-view', id: 'milestone-table' }); box.after(tb); }
  const wasOpen = tb.open;
  tb.replaceChildren(el('summary', {}, `All ${data.length} milestones as a table`),
    el('div', {}, table(['Date', 'Kind', 'Company', 'What happened', 'Source'], [...data].sort((a, b) => b.t - a.t)
      .map(d => [monthName(d.date), d.kind === 'humanoid' ? 'Humanoid' : 'Special-purpose', d.company, d.event, linkTo(d.source_url, hostOf(d.source_url) || 'link')]))));
  tb.open = wasOpen;
  box.prepend(el('div', { class: 'legend' },
    el('span', {}, el('span', { class: 'ring', style: `background:${SERIES[1]}` }), 'Humanoid'),
    el('span', {}, el('span', { class: 'ring', style: `background:${SERIES[0]}` }), 'Special-purpose')));
}

function prices(list) {
  const box = document.getElementById('humanoid-prices');
  const data = list.filter(d => d.usd > 0 && d.year).map(d => ({ ...d }));
  if (!data.length) { box.replaceChildren(el('p', { class: 'muted' }, 'Price data not available.')); return; }
  const W = chartWidth(box, 560), H = 210;
  const m = { t: 14, r: 16, b: 28, l: 50 };
  const svg = svgIn(box, W, H).attr('aria-label', 'Announced humanoid robot prices by year, log scale');
  const y0 = d3.min(data, d => d.year), y1 = d3.max(data, d => d.year);
  const x = d3.scaleLinear([y0 - 0.5, y1 + 0.5], [m.l, W - m.r]);
  const y = d3.scaleLog([1000, 1e6], [H - m.b, m.t]).clamp(true);
  const yt = [1e3, 1e4, 1e5, 1e6];
  svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).tickValues(yt).tickSize(-(W - m.l - m.r)).tickFormat(''));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).tickValues(d3.range(y0, y1 + 1)).tickFormat(d3.format('d')).tickSizeOuter(0));
  svg.append('g').attr('class', 'axis no-line').attr('transform', `translate(${m.l - 6},0)`).call(d3.axisLeft(y).tickValues(yt).tickFormat(v => `$${d3.format('~s')(v).replace('k', 'K')}`).tickSize(0));
  const seen = {};
  for (const d of data) { seen[d.year] = (seen[d.year] || 0) + 1; d.dx = (seen[d.year] - 1) * 9 - 5; }
  const n = svg.selectAll('g.p').data(data).join('g').attr('class', 'p focus-ring').attr('tabindex', 0)
    .attr('aria-label', d => `${d.robot}, ${d.year}: $${d3.format(',')(d.usd)}`);
  n.append('circle').attr('class', 'hit').attr('cx', d => x(d.year) + d.dx).attr('cy', d => y(d.usd)).attr('r', 12);
  n.append('circle').attr('class', 'mark').attr('cx', d => x(d.year) + d.dx).attr('cy', d => y(d.usd)).attr('r', 5.5).attr('fill', SERIES[1]).attr('stroke', PLATE).attr('stroke-width', 2);
  const cheapest = data.reduce((a, b) => (b.usd < a.usd ? b : a));
  const nearRight = x(cheapest.year) > W - 170;
  svg.append('text').attr('class', 'lbl halo').attr('text-anchor', nearRight ? 'end' : 'start')
    .attr('x', x(cheapest.year) + cheapest.dx + (nearRight ? -10 : 10)).attr('y', y(cheapest.usd) + 4)
    .text(`${cheapest.robot}: $${d3.format(',')(cheapest.usd)}`);
  tipOn(n, d => [{ text: `$${d3.format(',')(d.usd)}`, cls: 'tv' }, { text: `${d.robot} (${d.year})` }, ...(d.note ? [{ text: d.note, cls: 'tn' }] : [])]);
}

function industrial(list) {
  const box = document.getElementById('industrial-robots');
  const data = list.filter(d => d.year && d.installations).sort((a, b) => a.year - b.year);
  if (!data.length) { box.replaceChildren(el('p', { class: 'muted' }, 'IFR data not available.')); return; }
  const W = chartWidth(box, 560), H = 210;
  const narrow = isNarrow(W);
  const m = { t: 20, r: 8, b: 28, l: 40 };
  const svg = svgIn(box, W, H).attr('aria-label', `Industrial robots installed worldwide per year, ${data[0].year} to ${data.at(-1).year}`);
  const x = d3.scaleBand(data.map(d => d.year), [m.l, W - m.r]).padding(0.3);
  const y = d3.scaleLinear([0, d3.max(data, d => d.installations) * 1.12], [H - m.b, m.t]);
  svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickSize(-(W - m.l - m.r)).tickFormat(''));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).tickValues(x.domain().filter((d, i) => i % (narrow ? 3 : 2) === 0)).tickSizeOuter(0));
  svg.append('g').attr('class', 'axis no-line').attr('transform', `translate(${m.l - 6},0)`).call(d3.axisLeft(y).ticks(4).tickFormat(v => d3.format('~s')(v).replace('k', 'K')).tickSize(0));
  const bw = Math.min(24, x.bandwidth());
  const g = svg.selectAll('g.b').data(data).join('g').attr('class', 'b focus-ring').attr('tabindex', 0)
    .attr('aria-label', d => `${d.year}: ${d3.format(',')(d.installations)} installed`);
  g.append('rect').attr('class', 'hit').attr('x', d => x(d.year)).attr('width', x.bandwidth()).attr('y', m.t).attr('height', H - m.t - m.b);
  g.append('path').attr('class', 'mark').attr('fill', SERIES[0]).attr('d', d => {
    const x0 = x(d.year) + (x.bandwidth() - bw) / 2, y0 = y(d.installations), h = y(0) - y0, r = Math.min(4, h);
    return `M${x0},${y(0)}V${y0 + r}Q${x0},${y0} ${x0 + r},${y0}H${x0 + bw - r}Q${x0 + bw},${y0} ${x0 + bw},${y0 + r}V${y(0)}Z`;
  });
  const last = data.at(-1);
  svg.append('text').attr('class', 'lbl lbl-b').attr('text-anchor', 'end').attr('x', x(last.year) + x.bandwidth() / 2 + bw / 2).attr('y', y(last.installations) - 6)
    .text(`${d3.format('.3~s')(last.installations).replace('k', 'K')} in ${last.year}`);
  tipOn(g, d => [{ text: d3.format(',')(d.installations), cls: 'tv' }, { text: `installed in ${d.year}` },
    ...(d.operational_stock ? [{ text: `${d3.format(',')(d.operational_stock)} at work worldwide`, cls: 'tn' }] : [])]);
}

function deployments(list) {
  const box = document.getElementById('deploy-metrics');
  box.replaceChildren();
  const PRIORITY = [/amazon/i, /waymo paid/i, /humanoid shipments/i, /optimus.*reality/i, /aurora cumulative/i, /zipline/i, /starship/i, /da vinci/i];
  const picked = PRIORITY.map(rx => list.find(mt => rx.test(mt.metric))).filter(Boolean);
  for (const mt of list) if (picked.length < 8 && !picked.includes(mt)) picked.push(mt);
  for (const mtr of picked) {
    const s = (mtr.series || []).map(d => ({ t: parseYM(d.date), v: +d.value, date: d.date })).filter(d => d.t && isFinite(d.v)).sort((a, b) => a.t - b.t);
    if (!s.length) continue;
    const last = s.at(-1);
    const spark = el('div', { class: 'spark' });
    box.append(el('div', { class: 'metric' },
      el('div', { class: 'mt' }, mtr.metric),
      el('div', { class: 'mv' }, d3.format(',.3~s')(last.v).replace('G', 'B').replace('k', 'K')),
      spark,
      el('div', { class: 'md' }, `${mtr.unit ? `${mtr.unit} · ` : ''}as of ${monthName(last.date)} · `, linkTo((mtr.source_urls || [])[0], 'source'))));
    if (s.length > 1) {
      const W = 120, H = 40;
      const svg = d3.select(spark).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('aria-hidden', 'true');
      const x = d3.scaleLinear(d3.extent(s, d => d.t), [4, W - 6]);
      const y = d3.scaleLinear([0, d3.max(s, d => d.v)], [H - 4, 4]);
      svg.append('path').attr('d', d3.line().x(d => x(d.t)).y(d => y(d.v))(s)).attr('fill', 'none').attr('stroke', '#bdb3aa').attr('stroke-width', 2).attr('stroke-linejoin', 'round');
      svg.append('circle').attr('cx', x(last.t)).attr('cy', y(last.v)).attr('r', 4).attr('fill', SERIES[0]).attr('stroke', PLATE).attr('stroke-width', 2);
    }
  }
  if (!box.children.length) box.append(el('p', { class: 'muted' }, 'Deployment data not available.'));
}

function forecasts(list) {
  const box = document.getElementById('humanoid-forecasts');
  if (!list.length) { box.replaceChildren(); return; }
  box.replaceChildren(table(['Source', 'Published', 'Target year', 'Robots', 'Market ($ billions)', 'Note'],
    [...list].sort((a, b) => (a.target_year || 0) - (b.target_year || 0)).map(f => [
      linkTo(f.source_url, f.source), f.published ? monthName(f.published) : '', f.target_year || '',
      f.units ? d3.format(',.3~s')(f.units).replace('G', 'B').replace('k', 'K') : '–',
      f.market_usd_billions ? d3.format(',')(f.market_usd_billions) : '–', f.note || '']), [2, 3, 4]));
}
