import * as M from './model.js';
import * as T from './tracker.js';
import { renderTracker, renderJobPreview } from './charts/tracker.js';
import { el, pct, yr, jobsK } from './util.js';
import { renderDoneness } from './charts/doneness.js';
import { renderCountdown, renderAggregate } from './charts/countdown.js';
import { renderJobCard } from './charts/jobcard.js';
import { renderRobots } from './charts/robots.js';
import { renderSingularity, renderEvidence } from './charts/singularity.js';

const fetchJSON = (path, fallback = null) =>
  fetch(path).then(r => (r.ok ? r.json() : fallback)).catch(() => fallback);

const [occData, robotics, agi, scenarios, tracker] = await Promise.all([
  fetchJSON('data/occupations.json'),
  fetchJSON('data/robotics.json', {}),
  fetchJSON('data/agi.json', {}),
  fetchJSON('data/scenarios.json', { presets: [] }),
  fetchJSON('data/tracker.json', { industries: [], signals: [], benchmarks: [] }),
]);

const { groups, minors } = occData;
const baseOccupations = occData.occupations;
const baseDomains = occData.domains;
// Active (possibly signal-adjusted) data; reassigned by compute().
let occupations = baseOccupations;
let domains = baseDomains;
// Tracker adjustments as of today (all evidence) — fixed for the session.
const trackerAdj = T.adjustmentsAsOf(tracker, baseOccupations, Infinity);
const adjusted = T.applyAdjustments(baseOccupations, baseDomains, trackerAdj);
const industryBy = Object.fromEntries(tracker.industries.map(i => [i.key, i]));
const groupBy = Object.fromEntries(groups.map(g => [g.code, g]));
const minorBy = Object.fromEntries(minors.map(m => [m.code, m]));

// ------------------------------------------------------------------ state
const url = new URLSearchParams(location.search);
const state = {
  agiYear: +url.get('agi') || scenarios.default || 2030,
  adoption: +url.get('adopt') || 1,
  job: url.get('job') || '15-1252',
  donenessYear: 'now',
  measure: 'tech',
  drill: parseDrill(url.get('cat')), // [] | [major] | [major, minor]
  openGroup: url.get('open'),         // countdown expanded group
  useSignals: url.get('signals') !== 'off',
  industry: url.get('ind') || 'legal',
};

function parseDrill(cat) {
  if (!cat) return [];
  const major = cat.slice(0, 2);
  if (!groupBy[major]) return [];
  return cat.length >= 7 && minorBy[cat] ? [major, cat] : [major];
}

const params = () => ({ ...M.DEFAULT_PARAMS, agiYear: state.agiYear, adoption: state.adoption });

// Results cache: recomputed whenever scenario changes.
let results = new Map();
function compute() {
  occupations = state.useSignals ? adjusted.occs : baseOccupations;
  domains = state.useSignals ? adjusted.doms : baseDomains;
  const p = params();
  results = new Map(occupations.map(o => [o.soc, M.analyse(o, domains, p)]));
}

const ctx = {
  M, T, groups, groupBy, minors, minorBy, robotics, agi, scenarios, state, tracker, industryBy,
  baseOccupations, baseDomains, adjusted, trackerAdj,
  get occupations() { return occupations; },
  get domains() { return domains; },
  params, get results() { return results; },
  selectIndustry: key => { state.industry = key; syncURL(); renderTracker(ctx); document.getElementById('tracker').scrollIntoView({ behavior: 'smooth' }); },
  setAgi: y => { setAgi(y); },
  selectJob: soc => { state.job = soc; syncURL(); renderJob(); document.getElementById('your-job').scrollIntoView({ behavior: 'smooth' }); },
  rerender: () => renderAll(),
};

// --------------------------------------------------------------- controls
const agiInput = document.getElementById('agi-year');
const agiOut = document.getElementById('agi-out');
const presetBox = document.getElementById('agi-presets');

for (const p of scenarios.presets || []) {
  presetBox.append(el('button', {
    type: 'button', 'data-y': p.year, title: p.note || '',
    onclick: () => setAgi(p.year),
  }, p.label, el('span', { class: 'py' }, p.year)));
}

function setAgi(y) {
  state.agiYear = Math.round(Math.max(2027, Math.min(2070, y)));
  agiInput.value = state.agiYear;
  scheduleRender();
}
agiInput.addEventListener('input', () => setAgi(+agiInput.value));

for (const b of document.querySelectorAll('#signals-toggle button')) {
  b.addEventListener('click', () => { state.useSignals = b.dataset.v === 'on'; scheduleRender(); });
}

for (const b of document.querySelectorAll('#adopt button')) {
  b.addEventListener('click', () => {
    state.adoption = +b.dataset.v;
    scheduleRender();
  });
}

let raf = null;
function scheduleRender() {
  if (raf) cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => { raf = null; renderAll(); });
}

function syncControls() {
  agiOut.textContent = state.agiYear;
  agiInput.value = state.agiYear;
  for (const b of presetBox.querySelectorAll('button')) b.setAttribute('aria-pressed', String(+b.dataset.y === state.agiYear));
  for (const b of document.querySelectorAll('#adopt button')) b.setAttribute('aria-checked', String(+b.dataset.v === state.adoption));
  for (const b of document.querySelectorAll('#signals-toggle button')) b.setAttribute('aria-checked', String((b.dataset.v === 'on') === state.useSignals));
}

function syncURL() {
  const q = new URLSearchParams();
  if (state.agiYear !== (scenarios.default || 2030)) q.set('agi', state.agiYear);
  if (state.adoption !== 1) q.set('adopt', state.adoption);
  if (state.job) q.set('job', state.job);
  if (state.drill.length) q.set('cat', state.drill.at(-1));
  if (state.openGroup) q.set('open', state.openGroup);
  if (!state.useSignals) q.set('signals', 'off');
  if (state.industry && state.industry !== 'legal') q.set('ind', state.industry);
  history.replaceState(null, '', `${location.pathname}?${q}${location.hash}`);
}

// ------------------------------------------------------------------ tiles
function renderTiles() {
  const p = params();
  const totalK = occupations.reduce((s, o) => s + (o.emp || 0), 0);
  const techNow = M.weightedTech(occupations, domains, M.NOW, p);
  const realNow = M.weightedRealised(occupations, domains, M.NOW, p);
  const atAgi = M.weightedRealised(occupations, domains, state.agiYear, p);
  const at2035 = M.weightedRealised(occupations, domains, 2035, p);
  const medFC = M.weightedMedianYear(occupations.map(o => ({ year: results.get(o.soc).fullyCooked, w: o.emp })));
  const neverK = occupations.filter(o => results.get(o.soc).fullyCooked == null).reduce((s, o) => s + o.emp, 0);

  const box = document.getElementById('tiles');
  box.replaceChildren(
    el('div', { class: 'tile hero' },
      el('div', { class: 'label' }, `US work actually automated by the time AGI arrives (${state.agiYear})`),
      el('div', { class: 'value' }, pct(atAgi)),
      el('div', { class: 'sub' }, `≈ ${jobsK(atAgi * totalK)} full-time-job equivalents of today's ${jobsK(totalK)} jobs. Already replaced today: ${pct(realNow)}.`)),
    el('div', { class: 'tile' },
      el('div', { class: 'label' }, 'Technically automatable today'),
      el('div', { class: 'value' }, pct(techNow)),
      el('div', { class: 'sub' }, 'share of all US work hours, AI + robots')),
    el('div', { class: 'tile' },
      el('div', { class: 'label' }, 'Median US job fully cooked'),
      el('div', { class: 'value' }, yr(medFC)),
      el('div', { class: 'sub' }, `by 2035: ${pct(at2035)} automated · ${jobsK(neverK)} jobs never fully cook`)),
  );
}

// ------------------------------------------------------------------ search
const search = document.getElementById('job-search');
const list = document.getElementById('job-results');
let active = -1, matches = [];
const norm = s => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ');
const index = occupations.map(o => ({ o, k: norm(`${o.title} ${o.soc} ${groupBy[o.major].title}`) }));

function doSearch() {
  const q = norm(search.value).trim();
  if (!q) { closeList(); return; }
  const terms = q.split(/\s+/);
  matches = index.filter(({ k }) => terms.every(t => k.includes(t)))
    .sort((a, b) => (b.o.title.toLowerCase().startsWith(terms[0]) - a.o.title.toLowerCase().startsWith(terms[0])) || (b.o.emp - a.o.emp))
    .slice(0, 12).map(d => d.o);
  list.replaceChildren(...matches.map((o, i) => {
    const r = results.get(o.soc);
    return el('li', { role: 'option', id: `opt-${i}`, 'aria-selected': String(i === active), onmousedown: e => { e.preventDefault(); pick(o); } },
      el('span', {}, o.title), el('span', { class: 'meta' }, `${r.tierNow.label} · ${jobsK(o.emp)} jobs`));
  }));
  if (!matches.length) list.replaceChildren(el('li', { class: 'meta' }, 'No match. Try a broader word.'));
  list.hidden = false;
  search.setAttribute('aria-expanded', 'true');
}
function closeList() { list.hidden = true; active = -1; search.setAttribute('aria-expanded', 'false'); }
function pick(o) { closeList(); search.value = o.title; state.job = o.soc; syncURL(); renderJob(); }
search.addEventListener('input', () => { active = -1; doSearch(); });
search.addEventListener('keydown', e => {
  if (list.hidden) return;
  if (e.key === 'ArrowDown') { active = Math.min(matches.length - 1, active + 1); doSearch(); e.preventDefault(); }
  else if (e.key === 'ArrowUp') { active = Math.max(0, active - 1); doSearch(); e.preventDefault(); }
  else if (e.key === 'Enter' && matches[Math.max(0, active)]) { pick(matches[Math.max(0, active)]); e.preventDefault(); }
  else if (e.key === 'Escape') closeList();
});
search.addEventListener('blur', () => setTimeout(closeList, 100));

function renderJob() {
  const o = occupations.find(x => x.soc === state.job) || occupations.find(x => x.soc === '15-1252');
  renderJobCard(document.getElementById('job-card'), o, ctx);
  renderJobPreview(document.getElementById('job-card'), o, ctx);
}

// ------------------------------------------------------------------ render
function renderAll() {
  compute();
  syncControls();
  syncURL();
  renderTiles();
  renderJob();
  renderTracker(ctx);
  renderDoneness(ctx);
  renderCountdown(ctx);
  renderAggregate(ctx);
  renderRobots(ctx);
  renderSingularity(ctx);
}

renderAll();
renderEvidence(ctx);
let rw;
window.addEventListener('resize', () => { clearTimeout(rw); rw = setTimeout(renderAll, 150); });
