import * as M from './model.js';
import * as T from './tracker.js';
import { buildIndex, search as runSearch } from './search.js';
import { renderTracker, renderJobPreview } from './charts/tracker.js';
import { el, pct, jobsK, tierChip, copyButton, quote, pageURL, donenessStrip, shortTitle, SITE } from './util.js';
import { renderDoneness } from './charts/doneness.js';
import { renderCountdown, renderAggregate } from './charts/countdown.js';
import { renderJobCard } from './charts/jobcard.js';
import { renderRobots } from './charts/robots.js';
import { renderSingularity, renderEvidence } from './charts/singularity.js';
import { computeStory, renderHero, renderFindings, scenarioName, scenarioPhrase, scenarioParams, settingsSummary } from './story.js';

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

const AGI_MIN = 2027, AGI_MAX = 2070;

// ------------------------------------------------------------------ state
const url = new URLSearchParams(location.search);
const state = {
  agiYear: clampYear(+url.get('agi') || scenarios.default || 2030),
  adoption: [0.5, 1, 1.75].includes(+url.get('adopt')) ? +url.get('adopt') : 1,
  job: url.get('job') || '15-1252',
  donenessYear: 'now',
  measure: 'tech',
  drill: parseDrill(url.get('cat')), // [] | [major] | [major, minor]
  openGroup: url.get('open'),         // countdown expanded group
  useSignals: url.get('signals') !== 'off',
  industry: url.get('ind') || 'legal',
};
function clampYear(y) { return Math.round(Math.max(AGI_MIN, Math.min(AGI_MAX, y))); }

function parseDrill(cat) {
  if (!cat) return [];
  const major = cat.slice(0, 2);
  if (!groupBy[major]) return [];
  return cat.length >= 7 && minorBy[cat] ? [major, cat] : [major];
}

const params = () => ({ ...M.DEFAULT_PARAMS, agiYear: state.agiYear, adoption: state.adoption });

// Results cache: recomputed whenever scenario changes.
let results = new Map();
let story = null;
function compute() {
  occupations = state.useSignals ? adjusted.occs : baseOccupations;
  domains = state.useSignals ? adjusted.doms : baseDomains;
  const p = params();
  results = new Map(occupations.map(o => [o.soc, M.analyse(o, domains, p)]));
  story = computeStory(ctx);
}

const ctx = {
  M, T, groups, groupBy, minors, minorBy, robotics, agi, scenarios, state, tracker, industryBy,
  baseOccupations, baseDomains, adjusted, trackerAdj,
  get occupations() { return occupations; },
  get domains() { return domains; },
  get story() { return story; },
  params, get results() { return results; },
  scenarioPhrase: opts => scenarioPhrase(ctx, opts),
  scenarioName: () => scenarioName(ctx),
  scenarioParams: extra => scenarioParams(ctx, extra),
  shareURL: (extra = {}, hash = '') => pageURL(scenarioParams(ctx, extra), hash),
  selectIndustry: key => {
    state.industry = key; syncURL(); renderTracker(ctx);
    document.getElementById('tracker').scrollIntoView({ behavior: smooth() });
  },
  setAgi: y => setAgi(y),
  selectJob: soc => { state.job = soc; syncURL(); renderJob(); document.getElementById('your-job').scrollIntoView({ behavior: smooth() }); },
  rerender: () => renderAll(),
  rerenderSection: id => { renderSection(id); syncURL(); },
};
const smooth = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

// --------------------------------------------------------------- controls
const agiInput = document.getElementById('agi-year');
const agiOut = document.getElementById('agi-out');
const agiName = document.getElementById('agi-name');
const presetBox = document.getElementById('agi-presets');
const ticks = document.getElementById('agi-ticks');
const miniInput = document.getElementById('mini-agi');
const miniOut = document.getElementById('mini-out');
const miniPreset = document.getElementById('mini-preset');
const miniSummary = document.getElementById('mini-summary');
const minibar = document.getElementById('minibar');
const frac = y => (y - AGI_MIN) / (AGI_MAX - AGI_MIN);

for (const p of scenarios.presets || []) {
  presetBox.append(el('button', {
    type: 'button', 'data-y': p.year, title: p.note || '', 'aria-pressed': 'false',
    onclick: () => setAgi(p.year),
  }, p.label, el('span', { class: 'py' }, p.year)));
  ticks.append(el('span', { 'data-y': p.year, style: `left:${(frac(p.year) * 100).toFixed(2)}%` }));
  miniPreset.append(el('option', { value: p.year }, `${p.label} · ${p.year}`));
}
miniPreset.append(el('option', { value: 'custom', disabled: true }, 'Your own year'));
miniPreset.addEventListener('change', () => { if (miniPreset.value !== 'custom') setAgi(+miniPreset.value); });

function setAgi(y, mode = 'full') {
  state.agiYear = clampYear(y);
  syncControls();
  scheduleRender(mode);
}
for (const input of [agiInput, miniInput]) {
  input.addEventListener('input', () => setAgi(+input.value, 'drag'));
  input.addEventListener('change', () => setAgi(+input.value, 'full'));
}

for (const b of document.querySelectorAll('#signals-toggle button')) {
  b.addEventListener('click', () => { state.useSignals = b.dataset.v === 'on'; syncControls(); scheduleRender(); });
}
for (const b of document.querySelectorAll('#adopt button')) {
  b.addEventListener('click', () => { state.adoption = +b.dataset.v; syncControls(); scheduleRender(); });
}

function syncControls() {
  const y = state.agiYear;
  const name = scenarioName(ctx);
  for (const o of [agiOut, miniOut]) o.textContent = y;
  agiName.textContent = name;
  for (const input of [agiInput, miniInput]) {
    if (+input.value !== y) input.value = y;
    input.style.setProperty('--fill', `${(frac(y) * 100).toFixed(2)}%`);
    input.setAttribute('aria-valuetext', `Singularity in ${y}: ${name}`);
  }
  for (const b of presetBox.querySelectorAll('button')) b.setAttribute('aria-pressed', String(+b.dataset.y === y));
  for (const t of ticks.children) t.classList.toggle('on', +t.dataset.y === y);
  const match = (scenarios.presets || []).some(p => p.year === y);
  miniPreset.value = match ? String(y) : 'custom';
  for (const b of document.querySelectorAll('#adopt button')) b.setAttribute('aria-checked', String(+b.dataset.v === state.adoption));
  for (const b of document.querySelectorAll('#signals-toggle button')) b.setAttribute('aria-checked', String((b.dataset.v === 'on') === state.useSignals));
  miniSummary.textContent = settingsSummary(ctx);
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

// The compact scenario bar shows once the hero has scrolled away, except while
// the full scenario panel is itself on screen.
minibar.hidden = false;
{
  const seen = { top: true, scenario: false };
  const sync = () => {
    const on = !seen.top && !seen.scenario;
    minibar.classList.toggle('on', on);
    minibar.toggleAttribute('inert', !on);
  };
  const io = new IntersectionObserver(entries => {
    for (const e of entries) seen[e.target.id] = e.isIntersecting;
    sync();
  }, { threshold: 0 });
  io.observe(document.getElementById('top'));
  io.observe(document.getElementById('scenario'));
}

// ------------------------------------------------------------------ search
// Matches official titles, ~56,000 alternate titles (O*NET, loaded on first use),
// hand-added everyday titles, typos and industry names. See search.js.
const search = document.getElementById('job-search');
const list = document.getElementById('job-results');
let active = -1, options = [];
const indOf = soc => T.industryOf(soc, tracker.industries);
let index = buildIndex(baseOccupations, {}, tracker.industries, indOf);
let titlesLoading = null;
function loadTitles() {
  if (!titlesLoading) {
    titlesLoading = fetchJSON('data/titles.json', { titles: {} }).then(d => {
      index = buildIndex(baseOccupations, d.titles || {}, tracker.industries, indOf);
      if (search.value.trim() && document.activeElement === search) doSearch();
    });
  }
  return titlesLoading;
}
search.addEventListener('focus', loadTitles, { once: true });

function doSearch() {
  const raw = search.value.trim();
  if (!raw) { closeList(); return; }
  const res = runSearch(index, raw, { limit: 12 });
  options = [
    ...res.industries.map(d => ({ kind: 'industry', key: d.key })),
    ...res.jobs.map(j => ({ kind: 'job', o: baseOccupations.find(o => o.soc === j.soc), via: j.via })),
  ];
  const rows = [];
  if (res.partial) rows.push(el('li', { class: 'note', role: 'presentation' }, 'No job matches all of those words. Closest matches:'));
  options.forEach((opt, i) => {
    const attrs = { role: 'option', id: `opt-${i}`, 'aria-selected': String(i === active), onmousedown: e => { e.preventDefault(); pick(opt); } };
    if (opt.kind === 'industry') {
      const ind = industryBy[opt.key];
      const n = baseOccupations.filter(o => indOf(o.soc) === opt.key);
      rows.push(el('li', { ...attrs, class: 'opt-ind' },
        el('span', { class: 'r-main' }, el('span', { class: 'r-kicker' }, 'Industry'), el('span', { class: 'r-title' }, ind.label)),
        el('span', { class: 'meta' }, `${n.length} jobs · ${jobsK(n.reduce((t, o) => t + o.emp, 0))} workers`, el('span', { class: 'r-go' }, 'See tracker →'))));
    } else {
      const { o, via } = opt;
      const r = results.get(o.soc);
      const ind = industryBy[indOf(o.soc)];
      rows.push(el('li', attrs,
        el('span', { class: 'r-main' },
          el('span', { class: 'r-title' }, o.title),
          el('span', { class: 'r-sub' }, via ? `Matched “${via}”` : '', via && ind ? ' · ' : '', ind ? ind.label : '')),
        el('span', { class: 'meta' }, tierChip(r.tierNow, r.techNow), `${jobsK(o.emp)} jobs`)));
    }
  });
  if (!options.length) {
    rows.push(el('li', { class: 'note', role: 'presentation' },
      `No match for “${raw}”. Try another name for the job, like “teacher”, “driver” or “nurse”, or an industry, like “banking” or “construction”.`));
  }
  list.replaceChildren(...rows);
  list.hidden = false;
  search.setAttribute('aria-expanded', 'true');
  if (active >= 0) search.setAttribute('aria-activedescendant', `opt-${active}`); else search.removeAttribute('aria-activedescendant');
}
function closeList() { list.hidden = true; active = -1; search.setAttribute('aria-expanded', 'false'); search.removeAttribute('aria-activedescendant'); }
function pick(opt) {
  closeList();
  if (opt.kind === 'industry') { search.value = ''; ctx.selectIndustry(opt.key); return; }
  search.value = opt.o.title; state.job = opt.o.soc; syncURL(); renderJob();
}
search.addEventListener('input', () => { active = -1; loadTitles(); doSearch(); });
search.addEventListener('keydown', e => {
  if (list.hidden) return;
  if (e.key === 'ArrowDown') { active = Math.min(options.length - 1, active + 1); doSearch(); e.preventDefault(); }
  else if (e.key === 'ArrowUp') { active = Math.max(0, active - 1); doSearch(); e.preventDefault(); }
  else if (e.key === 'Enter' && options[Math.max(0, active)]) { pick(options[Math.max(0, active)]); e.preventDefault(); }
  else if (e.key === 'Escape') closeList();
});
search.addEventListener('blur', () => setTimeout(closeList, 100));

const QUICK = ['29-1141', '15-1252', '53-3032', '41-2011', '43-4051', '13-2011', '23-1011', '25-2021', '47-2181', '35-2014'];
const quickBox = document.getElementById('quick-picks');
quickBox.append(el('span', {}, 'Try:'), ...QUICK.map(soc => baseOccupations.find(o => o.soc === soc)).filter(Boolean)
  .map(o => el('button', { type: 'button', class: 'chip', onclick: () => { state.job = o.soc; search.value = ''; syncURL(); renderJob(); } }, shortTitle(o.title))));

function renderJob() {
  const o = occupations.find(x => x.soc === state.job) || occupations.find(x => x.soc === '15-1252');
  renderJobCard(document.getElementById('job-card'), o, ctx);
  renderJobPreview(document.getElementById('job-card'), o, ctx);
  for (const b of quickBox.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.textContent === shortTitle(o.title)));
}

// ------------------------------------------------------------------ method & cite
document.getElementById('method-scale').append(donenessStrip(M.TIERS));
const citeActions = document.getElementById('cite-actions');
const citeText = document.getElementById('cite-text');
const citation = () => `${SITE.name} (2026). “How cooked is your job? AI and robot automation timelines for 832 US occupations.” Data as of ${SITE.asOfLong}. Scenario: ${scenarioPhrase(ctx)}. ${ctx.shareURL()}`;
citeActions.append(el('div', { class: 'actions' }, copyButton(citation, { label: 'Copy citation', toastMsg: 'Citation copied' }),
  copyButton(() => ctx.shareURL(), { label: 'Copy link to this scenario', iconName: 'link', toastMsg: 'Link copied' })));
function renderCite() {
  citeText.textContent = citation();
  document.getElementById('print-scenario').textContent = `Scenario shown: ${scenarioPhrase(ctx)}. ${SITE.name}, data as of ${SITE.asOfLong}.`;
}

// ------------------------------------------------------------------ render
// Visible sections render on every slider tick; the rest catch up when it rests.
const SECTIONS = {
  top: () => renderHero(ctx, story),
  findings: () => renderFindings(ctx, story),
  'your-job': () => renderJob(),
  doneness: () => renderDoneness(ctx),
  countdown: () => { renderCountdown(ctx); renderAggregate(ctx); },
  tracker: () => renderTracker(ctx),
  robots: () => renderRobots(ctx),
  singularity: () => renderSingularity(ctx),
};
const visible = new Set();
const io = new IntersectionObserver(entries => {
  for (const e of entries) {
    if (e.isIntersecting) {
      visible.add(e.target.id);
      if (dirty.has(e.target.id)) { renderSection(e.target.id); }
    } else visible.delete(e.target.id);
  }
}, { rootMargin: '400px 0px' });
for (const id of Object.keys(SECTIONS)) { const n = document.getElementById(id); if (n) io.observe(n); }

const dirty = new Set();
function renderSection(id) { dirty.delete(id); SECTIONS[id](); }

let raf = null, pendingMode = null, idle = null;
function scheduleRender(mode = 'full') {
  pendingMode = pendingMode === 'full' || mode === 'full' ? 'full' : 'drag';
  if (raf) return;
  raf = requestAnimationFrame(() => { raf = null; const m = pendingMode; pendingMode = null; renderAll(m); });
}

function renderAll(mode = 'full') {
  compute();
  syncControls();
  syncURL();
  renderCite();
  for (const id of Object.keys(SECTIONS)) {
    if (mode === 'full' || visible.has(id)) renderSection(id);
    else dirty.add(id);
  }
  clearTimeout(idle);
  if (dirty.size) idle = setTimeout(() => { for (const id of [...dirty]) renderSection(id); }, 350);
}

renderAll('full');
renderEvidence(ctx);
document.documentElement.classList.add('ready');
let rw, lastW = window.innerWidth;
window.addEventListener('resize', () => {
  if (window.innerWidth === lastW) return; // ignore mobile URL-bar height changes
  lastW = window.innerWidth;
  clearTimeout(rw); rw = setTimeout(() => renderAll('full'), 150);
});
