// Robotics section: domain readiness / 50% year, milestone swimlanes,
// humanoid prices, industrial installs, deployment trackers, forecasts.
import { INK, SERIES, TIER_COLORS, svgIn, chartWidth, tipOn, el, pct, jobsK, table, linkTo, hostOf, parseYM } from '../util.js';
const d3 = window.d3;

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
  const { domains, occupations, state } = ctx;
  const p = ctx.params();
  const physJobs = d3.rollup(occupations, v => d3.sum(v, o => o.emp * o.phys), o => o.dom);
  const rows = Object.entries(domains)
    .filter(([k]) => k !== 'office' && k !== 'general')
    .map(([k, d]) => ({ k, ...d, eff: ctx.M.robotY50(d, p), jobs: physJobs.get(k) || 0 }))
    .sort((a, b) => a.y50 - b.y50);

  const box = document.getElementById('robot-domains');
  const W = chartWidth(box, 560), RH = 22;
  const m = { t: 26, r: 16, b: 28, l: Math.min(300, W * 0.5) };
  const H = m.t + m.b + rows.length * RH;
  const svg = svgIn(box, W, H).attr('aria-label', 'Robot readiness by domain and year robots do half the work');
  const x = d3.scaleLinear([2026, 2052], [m.l + 54, W - m.r]).clamp(true);
  const bx = d3.scaleLinear([0, 0.5], [0, 44]).clamp(true);
  svg.append('g').attr('class', 'grid').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(6).tickSize(-(H - m.t - m.b)).tickFormat(''));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(6).tickFormat(d3.format('d')).tickSizeOuter(0));
  svg.append('text').attr('class', 'lbl-2').attr('x', m.l).attr('y', 14).text('Today');
  svg.append('text').attr('class', 'lbl-2').attr('x', W - m.r).attr('y', 14).attr('text-anchor', 'end').text('Year robots do 50% →');
  const ax = x(state.agiYear);
  if (state.agiYear <= 2052) {
    svg.append('line').attr('class', 'ref-line').attr('x1', ax).attr('x2', ax).attr('y1', m.t - 4).attr('y2', H - m.b).attr('stroke', INK);
    svg.append('text').attr('class', 'ref-label').attr('x', ax + 3).attr('y', m.t - 6).attr('font-weight', 700).text(`AGI ${state.agiYear}`);
  }

  const g = svg.selectAll('g.r').data(rows).join('g').attr('class', 'r focus-ring').attr('tabindex', 0)
    .attr('transform', (d, i) => `translate(0,${m.t + i * RH + RH / 2})`)
    .attr('aria-label', d => `${d.label}: ${pct(d.readiness_2026)} ready today, 50% by ${Math.round(d.eff)}`);
  g.append('rect').attr('class', 'hit').attr('x', 0).attr('y', -RH / 2).attr('width', W).attr('height', RH);
  g.append('text').attr('class', 'lbl').attr('x', m.l - 8).attr('y', 4).attr('text-anchor', 'end')
    .text(d => { const mx = Math.floor((m.l - 16) / 6.6); return d.label.length > mx ? `${d.label.slice(0, mx - 1)}…` : d.label; });
  g.append('rect').attr('x', m.l).attr('y', -4).attr('height', 8).attr('width', 44).attr('rx', 4).attr('fill', '#efe7e0');
  g.append('rect').attr('x', m.l).attr('y', -4).attr('height', 8).attr('width', d => Math.max(2, bx(d.readiness_2026))).attr('rx', 4).attr('fill', SERIES[0]);
  g.filter(d => d.eff < d.y50).append('line').attr('x1', d => x(d.eff)).attr('x2', d => x(d.y50)).attr('stroke', '#bdb3aa').attr('stroke-width', 1.5);
  g.append('circle').attr('cx', d => x(d.y50)).attr('cy', 0).attr('r', 5).attr('fill', SERIES[1]).attr('stroke', '#fff').attr('stroke-width', 2);
  g.filter(d => d.eff < d.y50).append('circle').attr('cx', d => x(d.eff)).attr('cy', 0).attr('r', 5)
    .attr('fill', '#fff').attr('stroke', SERIES[1]).attr('stroke-width', 2);
  tipOn(g, d => [
    { text: `50% of tasks by ${Math.round(d.eff)}`, cls: 'tv' },
    { text: d.label },
    { text: `Ready today ${pct(d.readiness_2026)} · baseline 50% year ${d.y50}${d.eff < d.y50 ? `, pulled to ${Math.round(d.eff)} by AGI` : ''}`, cls: 'tn' },
    { text: `≈ ${jobsK(d.jobs)} job-equivalents of physical work in this domain`, cls: 'tn' },
    ...(d.notes ? [{ text: d.notes, cls: 'tn' }] : []),
  ]);
  box.prepend(el('div', { class: 'legend' },
    el('span', {}, el('span', { class: 'sw', style: `background:${SERIES[0]}` }), 'Ready today (bar spans 0–50%)'),
    el('span', {}, el('span', { class: 'ring', style: `background:${SERIES[1]}` }), 'Baseline 50% year'),
    el('span', {}, el('span', { class: 'ring', style: `border:2px solid ${SERIES[1]};width:8px;height:8px` }), 'Pulled forward by AGI')));
}

function milestones(list) {
  const box = document.getElementById('robot-milestones');
  if (!list.length) { box.replaceChildren(el('p', { class: 'lede small' }, 'Milestone data not available.')); return; }
  const data = list.map(d => ({ ...d, t: parseYM(d.date) })).filter(d => d.t);
  const lanes = ['humanoid', 'non_humanoid'];
  const W = chartWidth(box, 560), H = 230;
  const m = { t: 24, r: 14, b: 28, l: 14 };
  const svg = svgIn(box, W, H).attr('aria-label', 'Robotics milestones timeline');
  const x = d3.scaleLinear([d3.min(data, d => d.t) - 0.5, 2027.2], [m.l, W - m.r]);
  const laneY = d3.scaleBand(lanes, [m.t, H - m.b]).padding(0.1);
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(8).tickFormat(d3.format('d')).tickSizeOuter(0));
  lanes.forEach((ln, i) => {
    svg.append('text').attr('class', 'lbl').attr('font-weight', 600).attr('x', m.l).attr('y', laneY(ln) + 10)
      .text(ln === 'humanoid' ? 'Humanoid robots' : 'Special-purpose robots (AVs, arms, AMRs, drones)');
    svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', laneY(ln) + laneY.bandwidth()).attr('y2', laneY(ln) + laneY.bandwidth()).attr('stroke', '#efe7e0');
  });
  // jitter vertically within lane, deterministic
  const jit = d => {
    let h = 0; for (const c of (d.event || '') + d.date) h = (h * 31 + c.charCodeAt(0)) % 997;
    return (h / 997);
  };
  const nodes = svg.selectAll('g.m').data(data).join('g').attr('class', 'm focus-ring').attr('tabindex', 0)
    .attr('aria-label', d => `${d.date} ${d.company}: ${d.event}`);
  const cy = d => laneY(d.kind === 'humanoid' ? 'humanoid' : 'non_humanoid') + 22 + jit(d) * (laneY.bandwidth() - 30);
  nodes.append('circle').attr('class', 'hit').attr('cx', d => x(d.t)).attr('cy', cy).attr('r', 12);
  nodes.append('circle').attr('class', 'mark').attr('cx', d => x(d.t)).attr('cy', cy)
    .attr('r', d => 3 + (d.significance || 1) * 1.6)
    .attr('fill', d => (d.kind === 'humanoid' ? SERIES[1] : SERIES[0])).attr('fill-opacity', 0.85)
    .attr('stroke', '#fff').attr('stroke-width', 2);
  tipOn(nodes, d => [
    { text: `${d.date} · ${d.company}${d.robot ? ` ${d.robot}` : ''}`, cls: 'tv' },
    { text: d.event },
    { text: `${(d.domain || '').replace(/_/g, ' ')} · ${hostOf(d.source_url)}`, cls: 'tn' },
  ]);
  nodes.on('click', (e, d) => d.source_url && window.open(d.source_url, '_blank', 'noopener'));
  let tb = document.getElementById('milestone-table');
  if (!tb) { tb = el('details', { class: 'table-view', id: 'milestone-table' }); box.after(tb); }
  tb.replaceChildren(el('summary', {}, `All ${data.length} milestones`),
    table(['Date', 'Kind', 'Company', 'Event', 'Source'], [...data].sort((a, b) => b.t - a.t)
      .map(d => [d.date, d.kind === 'humanoid' ? 'Humanoid' : 'Special-purpose', d.company, d.event, linkTo(d.source_url, hostOf(d.source_url) || 'link')])));
  box.prepend(el('div', { class: 'legend' },
    el('span', {}, el('span', { class: 'ring', style: `background:${SERIES[1]}` }), 'Humanoid'),
    el('span', {}, el('span', { class: 'ring', style: `background:${SERIES[0]}` }), 'Special-purpose')));
}

function prices(list) {
  const box = document.getElementById('humanoid-prices');
  const data = list.filter(d => d.usd > 0 && d.year).map(d => ({ ...d }));
  if (!data.length) { box.replaceChildren(el('p', { class: 'lede small' }, 'Price data not available.')); return; }
  const W = chartWidth(box, 560), H = 220;
  const m = { t: 14, r: 16, b: 28, l: 56 };
  const svg = svgIn(box, W, H).attr('aria-label', 'Humanoid robot price points by year, log scale');
  const y0 = d3.min(data, d => d.year), y1 = d3.max(data, d => d.year);
  const x = d3.scaleLinear([y0 - 0.5, y1 + 0.5], [m.l, W - m.r]);
  const y = d3.scaleLog([1000, 1e6], [H - m.b, m.t]).clamp(true);
  const yt = [1e3, 1e4, 1e5, 1e6];
  const xt = d3.range(y0, y1 + 1);
  svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).tickValues(yt).tickSize(-(W - m.l - m.r)).tickFormat(''));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).tickValues(xt).tickFormat(d3.format('d')).tickSizeOuter(0));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).tickValues(yt).tickFormat(v => `$${d3.format('~s')(v)}`).tickSizeOuter(0));
  // jitter same-year points
  const seen = {};
  for (const d of data) { const k = d.year; seen[k] = (seen[k] || 0) + 1; d.dx = (seen[k] - 1) * 7 - 7; }
  const n = svg.selectAll('g.p').data(data).join('g').attr('class', 'p focus-ring').attr('tabindex', 0)
    .attr('aria-label', d => `${d.robot} ${d.year}: $${d.usd}`);
  n.append('circle').attr('class', 'hit').attr('cx', d => x(d.year) + d.dx).attr('cy', d => y(d.usd)).attr('r', 12);
  n.append('circle').attr('cx', d => x(d.year) + d.dx).attr('cy', d => y(d.usd)).attr('r', 5).attr('fill', SERIES[1]).attr('stroke', '#fff').attr('stroke-width', 2);
  const cheapest = data.reduce((a, b) => (b.usd < a.usd ? b : a));
  const nearRight = x(cheapest.year) > W - 180;
  svg.append('text').attr('class', 'lbl').attr('text-anchor', nearRight ? 'end' : 'start')
    .attr('x', x(cheapest.year) + cheapest.dx + (nearRight ? -9 : 9)).attr('y', y(cheapest.usd) + 4)
    .text(`${cheapest.robot} $${d3.format(',')(cheapest.usd)}`);
  tipOn(n, d => [{ text: `$${d3.format(',')(d.usd)}`, cls: 'tv' }, { text: `${d.robot} (${d.year})` }, ...(d.note ? [{ text: d.note, cls: 'tn' }] : [])]);
}

function industrial(list) {
  const box = document.getElementById('industrial-robots');
  const data = list.filter(d => d.year && d.installations).sort((a, b) => a.year - b.year);
  if (!data.length) { box.replaceChildren(el('p', { class: 'lede small' }, 'IFR data not available.')); return; }
  const W = chartWidth(box, 560), H = 220;
  const m = { t: 18, r: 12, b: 28, l: 46 };
  const svg = svgIn(box, W, H).attr('aria-label', 'Industrial robot installations per year');
  const x = d3.scaleBand(data.map(d => d.year), [m.l, W - m.r]).padding(0.3);
  const y = d3.scaleLinear([0, d3.max(data, d => d.installations) * 1.12], [H - m.b, m.t]);
  svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickSize(-(W - m.l - m.r)).tickFormat(''));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).tickValues(x.domain().filter((d, i) => i % 2 === 0)).tickSizeOuter(0));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4, '~s').tickSizeOuter(0));
  const bw = Math.min(24, x.bandwidth());
  const g = svg.selectAll('g.b').data(data).join('g').attr('class', 'b focus-ring').attr('tabindex', 0)
    .attr('aria-label', d => `${d.year}: ${d.installations} installations`);
  g.append('rect').attr('class', 'hit').attr('x', d => x(d.year)).attr('width', x.bandwidth()).attr('y', m.t).attr('height', H - m.t - m.b);
  g.append('path').attr('fill', SERIES[0]).attr('d', d => {
    const x0 = x(d.year) + (x.bandwidth() - bw) / 2, y0 = y(d.installations), h = y(0) - y0, r = Math.min(4, h);
    return `M${x0},${y(0)}V${y0 + r}Q${x0},${y0} ${x0 + r},${y0}H${x0 + bw - r}Q${x0 + bw},${y0} ${x0 + bw},${y0 + r}V${y(0)}Z`;
  });
  const last = data.at(-1);
  svg.append('text').attr('class', 'lbl').attr('text-anchor', 'middle').attr('x', x(last.year) + x.bandwidth() / 2).attr('y', y(last.installations) - 5).text(d3.format('.3~s')(last.installations));
  tipOn(g, d => [{ text: d3.format(',')(d.installations), cls: 'tv' }, { text: `${d.year} installations` },
    ...(d.operational_stock ? [{ text: `Operational stock ${d3.format(',')(d.operational_stock)}`, cls: 'tn' }] : [])]);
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
    const spark = el('div');
    const card = el('div', { class: 'metric' },
      el('div', {},
        el('div', { class: 'mt' }, mtr.metric),
        el('div', { class: 'mv' }, `${d3.format(',.3~s')(last.v).replace('G', 'B')}${mtr.unit && !/robots|rides|miles|deliveries/i.test(mtr.metric) ? '' : ''}`),
        el('div', { class: 'md' }, `${mtr.unit || ''} · as of ${last.date}`, ' · ', linkTo((mtr.source_urls || [])[0], 'source'))),
      spark);
    box.append(card);
    if (s.length > 1) {
      const W = 140, H = 44;
      const svg = d3.select(spark).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('aria-hidden', 'true');
      const x = d3.scaleLinear(d3.extent(s, d => d.t), [4, W - 6]);
      const y = d3.scaleLinear([0, d3.max(s, d => d.v)], [H - 4, 4]);
      svg.append('path').attr('d', d3.line().x(d => x(d.t)).y(d => y(d.v))(s)).attr('fill', 'none').attr('stroke', '#bdb3aa').attr('stroke-width', 2);
      svg.append('circle').attr('cx', x(last.t)).attr('cy', y(last.v)).attr('r', 4).attr('fill', SERIES[0]).attr('stroke', '#fff').attr('stroke-width', 2);
    }
  }
  if (!box.children.length) box.append(el('p', { class: 'lede small' }, 'Deployment data not available.'));
}

function forecasts(list) {
  const box = document.getElementById('humanoid-forecasts');
  if (!list.length) { box.replaceChildren(); return; }
  box.replaceChildren(table(['Source', 'Published', 'Target year', 'Units', 'Market ($B)', 'Note'],
    [...list].sort((a, b) => (a.target_year || 0) - (b.target_year || 0)).map(f => [
      linkTo(f.source_url, f.source), f.published || '', f.target_year || '',
      f.units ? d3.format(',.3~s')(f.units).replace('G', 'B') : '–',
      f.market_usd_billions ? d3.format(',')(f.market_usd_billions) : '–', f.note || '']), [2, 3, 4]));
}
