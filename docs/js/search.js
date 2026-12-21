// Job search: matches what people actually type ("rn", "uber driver",
// "atorney", "warehouse") against every job's official title, ~56,000
// alternate titles from O*NET, hand-added aliases, and industry names.
// Pure functions, no DOM: tested in tests/search.test.mjs.

const W_TITLE = 1.0, W_ALT = 0.9, W_IND = 1.0;
// Filler people type around a job title ("I am a nurse", "my job is accountant").
const STOP = new Set(['i', 'im', 'am', 'a', 'an', 'the', 'my', 'is', 'job', 'work', 'as', 'at', 'in', 'for', 'of', 'do', 'what', 'about', 'like', 'currently', 'career']);

/** Lower-case words, punctuation removed, simple plural stemming. */
export function tokens(s) {
  return String(s).toLowerCase().replace(/&/g, ' and ').replace(/[’']s\b/g, '').replace(/[^a-z0-9]+/g, ' ')
    .trim().split(' ').filter(Boolean).map(stem);
}
function stem(w) {
  if (w.length <= 3) return w;
  if (w.endsWith('ies') && w.length > 4) return w.slice(0, -3) + 'y';
  if (/(ss|us|is)$/.test(w)) return w;
  if (/(ches|shes|xes|sses)$/.test(w)) return w.slice(0, -2);
  if (w.endsWith('s')) return w.slice(0, -1);
  return w;
}

/** Levenshtein distance with transpositions, giving up beyond `max`. */
export function editDistance(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2 = null, prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + c);
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev; prev = cur;
  }
  return prev[b.length];
}

/**
 * Build the index.
 * occupations: [{soc, title, emp}], titles: {soc: [alt titles]},
 * industries: [{key, label, search_terms?}], industryOf: soc -> key
 */
export function buildIndex(occupations, titles = {}, industries = [], industryOf = () => null) {
  const entries = [];   // {kind: 'job'|'industry', id, text, toks, w}
  const add = (kind, id, text, w) => {
    const toks = tokens(text);
    if (toks.length) entries.push({ kind, id, text, toks, w });
  };
  for (const o of occupations) {
    add('job', o.soc, o.title, W_TITLE);
    for (const t of titles[o.soc] || []) add('job', o.soc, t, W_ALT);
  }
  for (const ind of industries) {
    add('industry', ind.key, ind.label, W_IND);
    for (const t of ind.search_terms || []) add('industry', ind.key, t, W_IND);
  }
  const post = new Map();   // token -> entry ids
  entries.forEach((e, i) => { for (const t of new Set(e.toks)) (post.get(t) || post.set(t, []).get(t)).push(i); });
  const occBy = new Map(occupations.map(o => [o.soc, o]));
  return { entries, post, vocab: [...post.keys()], occBy, industryOf, indBy: new Map(industries.map(i => [i.key, i])) };
}

// How well a typed word matches an indexed word: exact 1, prefix ~0.85, typo 0.65.
// Typos are only tried when the word matches nothing exactly or as a prefix, so
// "lawyer" doesn't also pull in "layer".
function candidates(index, q, isLast) {
  const out = new Map();
  if (index.post.has(q)) out.set(q, 1);
  for (const v of index.vocab) {
    if (v !== q && v.startsWith(q) && (isLast || q.length >= 3)) out.set(v, 0.85 - 0.01 * Math.min(10, v.length - q.length));
  }
  if (out.size) return out;
  const maxEd = q.length >= 8 ? 2 : q.length >= 4 ? 1 : 0;
  if (maxEd) for (const v of index.vocab) if (v[0] === q[0] && editDistance(q, v, maxEd) <= maxEd) out.set(v, 0.65);
  return out;
}

/**
 * Search. Returns { jobs: [{soc, score, via, exact}], industries: [{key, score}], ignored: [words] }.
 * `via` is the alternate title that matched, when it isn't the official one.
 */
export function search(index, query, { limit = 12 } = {}) {
  const all = tokens(query);
  const content = all.filter(t => !STOP.has(t));
  const res = searchTokens(index, content.length ? content : all, limit);
  // Nothing matches every word: fall back to the best match for each word.
  if (!res.jobs.length && content.length > 1) {
    const merged = new Map();
    for (const t of content) {
      for (const j of searchTokens(index, [t], limit).jobs) {
        const m = merged.get(j.soc);
        if (!m || j.score > m.score) merged.set(j.soc, j);
      }
    }
    res.jobs = [...merged.values()].sort((a, b) => b.score - a.score || b.emp - a.emp).slice(0, limit);
    res.partial = res.jobs.length > 0;
  }
  return res;
}

function searchTokens(index, toks, limit) {
  let qt = toks;
  if (!qt.length) return { jobs: [], industries: [], ignored: [] };
  // Words that match nothing at all ("amazon" in "amazon warehouse", "my", "job")
  // are skipped, as long as something is left to search for.
  const cands = qt.map((q, i) => candidates(index, q, i === qt.length - 1));
  const ignored = qt.filter((_, i) => !cands[i].size);
  const keep = qt.map((_, i) => cands[i].size > 0);
  if (keep.some(Boolean)) { qt = qt.filter((_, i) => keep[i]); cands.splice(0, cands.length, ...cands.filter(c => c.size)); }
  else return { jobs: [], industries: [], ignored };
  // every remaining word must match some word of the entry
  let scores = null;
  cands.forEach(cand => {
    const here = new Map();
    for (const [tok, s] of cand) {
      for (const id of index.post.get(tok)) {
        if (scores && !scores.has(id)) continue;
        if (s > (here.get(id) || 0)) here.set(id, s);
      }
    }
    if (scores) for (const [id, s] of here) here.set(id, s + scores.get(id));
    scores = here;
  });

  const qKey = qt.join(' ');
  const bestJob = new Map(), bestInd = new Map();
  for (const [id, raw] of scores) {
    const e = index.entries[id];
    const avg = raw / qt.length;                        // 0..1: quality of the word matches
    const extra = Math.max(0, e.toks.length - qt.length);
    const joined = e.toks.join(' ');
    let s = avg * e.w - 0.03 * Math.min(extra, 8);
    if (joined === qKey) s += 0.5;                       // the whole title, exactly
    else if (joined.startsWith(qKey)) s += 0.15;
    const m = e.kind === 'job' ? bestJob : bestInd;
    const prev = m.get(e.id);
    // industries only on a whole word or a clear start of one ("bank", "hosp"), never "pa" -> "paperwork"
    if (e.kind === 'industry' && joined !== qKey && !(joined.startsWith(qKey) && qKey.length >= 4) && !e.toks.includes(qKey)) continue;
    if (!prev || s > prev.score) m.set(e.id, { score: s, text: e.text, exact: joined === qKey, w: e.w, own: prev ? prev.own : -Infinity });
    if (e.w === W_TITLE) m.get(e.id).own = Math.max(m.get(e.id).own, s);
  }

  const jobs = [...bestJob].map(([soc, b]) => {
    const o = index.occBy.get(soc);
    // name the alternate title only when the official one didn't match about as well
    return { soc, score: b.score, exact: b.exact, via: b.w === W_TITLE || b.own >= b.score - 0.1 ? null : b.text, emp: o.emp || 0 };
  })
    // stronger match first; near-ties go to the bigger occupation
    .sort((a, b) => (Math.abs(b.score - a.score) > 0.04 ? b.score - a.score : b.emp - a.emp))
    .slice(0, limit);

  const inds = [...bestInd].map(([key, b]) => ({ key, score: b.score })).sort((a, b) => b.score - a.score);
  const top = inds.length ? inds[0].score : 0;
  const industries = inds.filter(d => d.score >= 0.9 && d.score >= top - 0.2).slice(0, 2);
  return { jobs, industries, ignored };
}
