// Shared helpers: formatting, colors, tooltip, copy/cite, small DOM utilities.
const d3 = window.d3;

const css = getComputedStyle(document.documentElement);
export const cssVar = name => css.getPropertyValue(name).trim();

export const TIER_COLORS = {
  'raw': cssVar('--d-raw'),
  'rare': cssVar('--d-rare'),
  'medium-rare': cssVar('--d-medium-rare'),
  'medium': cssVar('--d-medium'),
  'well-done': cssVar('--d-well-done'),
  'burnt': cssVar('--d-burnt'),
};
// Label ink inside a tier fill. By APCA only the lightest step (Raw) takes
// near-black; every other step reads better in white.
export const TIER_INK = { 'raw': '#1c1714' };
export const TIER_RANGE = {
  'raw': 'under 10%', 'rare': '10–25%', 'medium-rare': '25–40%',
  'medium': '40–60%', 'well-done': '60–80%', 'burnt': '80% and up',
};

export const SERIES = [cssVar('--series-1'), cssVar('--series-2'), cssVar('--series-3')];
export const INK = cssVar('--text-primary');
export const INK2 = cssVar('--text-secondary');
export const ACCENT = cssVar('--accent');
export const PLATE = cssVar('--plate') || '#ffffff';

export const SITE = { name: 'Cooked Monitor', asOf: 'Dec 2026', asOfLong: 'December 2026' };

export const pct = v => v == null || !isFinite(v) ? '–' : `${Math.round(v * 100)}%`;
export const pct1 = v => v == null || !isFinite(v) ? '–' : `${(v * 100).toFixed(1)}%`;
export const yr = v => v == null || !isFinite(v) ? 'Never' : `${Math.round(v)}`;
export const jobsK = k => {
  if (k == null) return '–';
  if (k >= 1000) return `${(k / 1000).toFixed(k >= 10000 ? 0 : 1).replace(/\.0$/, '')}M`;
  return `${Math.round(k)}K`;
};
/** Jobs (in thousands) as words for sentences: "26 million", "996,000". */
export const jobsWords = k => {
  if (k == null || !isFinite(k)) return '–';
  if (k >= 1000) return `${(k / 1000).toFixed(k >= 10000 ? 0 : 1).replace(/\.0$/, '')} million`;
  if (k < 1) return 'fewer than 1,000';
  return `${d3.format(',')(Math.round(k) * 1000)}`;
};
export const usd = v => v == null ? '–' : `$${d3.format(',')(Math.round(v))}`;
export const monthName = s => {
  const [y, m] = String(s || '').split('-').map(Number);
  if (!y) return '';
  return m ? `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${y}` : String(y);
};
export const lowerFirst = s => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
export const upperFirst = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

export function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'style') n.style.cssText = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return n;
}

const SVGNS = 'http://www.w3.org/2000/svg';
export function svgEl(tag, attrs = {}, ...children) {
  const n = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v);
  for (const c of children.flat()) if (c) n.append(c);
  return n;
}

// Small line icons (decorative; the button text carries the meaning).
const ICONS = {
  copy: [['rect', { x: 5.5, y: 5.5, width: 8, height: 8, rx: 1.6 }], ['path', { d: 'M3.5 10.5h-.4A1.6 1.6 0 0 1 1.5 8.9V3.1a1.6 1.6 0 0 1 1.6-1.6h5.8a1.6 1.6 0 0 1 1.6 1.6v.4' }]],
  check: [['path', { d: 'M2.5 8.5l3.5 3.5 7.5-8' }]],
  link: [['path', { d: 'M6.6 9.4a2.8 2.8 0 0 0 4 0l2.3-2.3a2.8 2.8 0 0 0-4-4l-.9.9' }], ['path', { d: 'M9.4 6.6a2.8 2.8 0 0 0-4 0L3.1 8.9a2.8 2.8 0 0 0 4 4l.9-.9' }]],
  arrow: [['path', { d: 'M3 8h10M9 4l4 4-4 4' }]],
};
export function icon(name) {
  return svgEl('svg', { viewBox: '0 0 15 15', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false' },
    (ICONS[name] || []).map(([t, a]) => svgEl(t, a)));
}

// ---- copy & cite -------------------------------------------------------
const toastEl = () => document.getElementById('toast');
let toastTimer = null;
export function toast(msg) {
  const t = toastEl();
  if (!t) return;
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 2400);
}

export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* fall through */ }
  try {
    const ta = el('textarea', { style: 'position:fixed;top:-1000px;opacity:0', 'aria-hidden': 'true' });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}

/** A "Copy" button. getText() is called at click time so the text is always current. */
export function copyButton(getText, { label = 'Copy', done = 'Copied', title = null, cls = '', iconName = 'copy', toastMsg = 'Copied to your clipboard, with its source' } = {}) {
  const txt = el('span', {}, label);
  const b = el('button', { type: 'button', class: `copy-btn ${cls}`.trim(), title: title || null });
  b.append(icon(iconName), txt);
  b.addEventListener('click', async e => {
    e.stopPropagation();
    const text = getText();
    const ok = await copyText(text);
    if (ok) {
      b.classList.add('done');
      txt.textContent = done;
      toast(toastMsg);
      setTimeout(() => { b.classList.remove('done'); txt.textContent = label; }, 1800);
    } else {
      window.prompt('Copy this text:', text);
    }
  });
  return b;
}

export const citeTail = () => `Source: ${SITE.name}, data as of ${SITE.asOf}.`;
/** Absolute URL of this page with the given query params (scenario included by the caller). */
export function pageURL(params = {}, hash = '') {
  const u = new URL(location.href);
  u.search = '';
  u.hash = '';
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '') u.searchParams.set(k, v);
  return `${u.toString()}${hash ? `#${hash}` : ''}`;
}
/** A paste-ready quote: the sentence, the source line, and a link that reopens the scenario. */
export const quote = (sentence, url) => `${sentence} ${citeTail()} ${url}`;

// ---- doneness visuals -------------------------------------------------
export function tierColor(key) { return TIER_COLORS[key] || TIER_COLORS.raw; }

/** "● Medium rare 36%" chip. */
export function tierChip(tier, share = null) {
  return el('span', { class: 'tier' }, el('i', { style: `background:${tierColor(tier.key)}` }), tier.label,
    share != null ? el('span', { class: 'tv' }, pct(share)) : null);
}

/** Side view of a steak slice: the crust thickens and darkens as the job cooks. */
export function steakIcon(key, i = 0) {
  const crust = [0, 1.6, 2.6, 3.6, 5, 0][i];
  const fill = tierColor(key);
  const g = [svgEl('rect', { x: 1, y: 2, width: 42, height: 22, rx: 9, fill: i >= 5 ? '#2b120b' : '#6b2c1b' })];
  if (i < 5) g.push(svgEl('rect', { x: 1 + crust, y: 2 + crust, width: 42 - 2 * crust, height: 22 - 2 * crust, rx: Math.max(3, 9 - crust), fill }));
  else g.push(svgEl('rect', { x: 4, y: 5, width: 36, height: 16, rx: 6, fill }));
  // a little marbling so it reads as meat
  g.push(svgEl('path', { d: 'M9 12c4-3 8 2 12-1s7 1 11-1', fill: 'none', stroke: 'rgba(255,255,255,.38)', 'stroke-width': 1.3, 'stroke-linecap': 'round' }));
  return svgEl('svg', { class: 'steak', viewBox: '0 0 44 26', 'aria-hidden': 'true', focusable: 'false' }, g);
}

/**
 * The doneness strip: six tier segments on a 0–100% scale, with optional markers.
 * markers: [{ v: 0..1, label: 'Today', value: '36%', hollow: bool }]
 */
export function donenessStrip(tiers, { markers = [], size = '', labels = true } = {}) {
  const t = tiers.map((x, i) => ({ ...x, max: tiers[i + 1]?.min ?? 1 }));
  const box = el('div', { class: `dstrip ${size}`.trim() });
  if (markers.length) {
    // Place labels on rows so they never collide. The strip width is estimated
    // from the viewport (labels are ~7px per character).
    const vw = window.innerWidth || 1200;
    const stripW = vw < 640 ? vw - 70 : Math.min(vw, 1240) - 140;
    const narrow = vw < 560;
    const ext = m => {
      const text = `${narrow && m.short ? m.short : m.label} ${m.value}`;
      const w = text.length * 7 + 8, px = m.v * stripW;
      const side = m.v > 0.82 ? 'right' : m.v < 0.12 ? 'left' : 'center';
      return side === 'right' ? [px - w, px] : side === 'left' ? [px, px + w] : [px - w / 2, px + w / 2];
    };
    const rows = [];
    const placed = [...markers].sort((a, b) => a.v - b.v).map(m => {
      const [a, b] = ext(m);
      let r = 0;
      while (rows[r] && rows[r].some(([c, d]) => a < d + 6 && c < b + 6)) r++;
      (rows[r] = rows[r] || []).push([a, b]);
      return { ...m, row: r };
    });
    const nRows = Math.max(1, rows.length);
    const marks = el('div', { class: 'dstrip-marks', style: `height:${nRows * 22 + 10}px` });
    for (const m of placed) {
      const side = m.v > 0.82 ? ' right' : m.v < 0.12 ? ' left' : '';
      const mk = el('div', { class: `dstrip-mark${side}${m.hollow ? ' hollow' : ''}`, style: `left:${(m.v * 100).toFixed(2)}%;--stem:${8 + m.row * 22}px` },
        narrow && m.short ? m.short : m.label, ' ', el('b', {}, m.value));
      marks.append(mk);
    }
    box.append(marks);
  }
  const bar = el('div', { class: 'dstrip-bar', role: 'img', 'aria-label': `Doneness scale${markers.length ? `: ${markers.map(m => `${m.label} ${m.value}`).join(', ')}` : ''}` });
  t.forEach(x => bar.append(el('div', { class: 'dstrip-seg', style: `left:calc(${x.min * 100}% + 1px);width:calc(${(x.max - x.min) * 100}% - 2px);background:${tierColor(x.key)}` })));
  for (const m of markers) bar.append(el('span', { class: `dstrip-pin${m.hollow ? ' hollow' : ''}`, style: `left:${(m.v * 100).toFixed(2)}%` }));
  box.append(bar);
  if (labels) {
    const lab = el('div', { class: 'dstrip-labels', 'aria-hidden': 'true' });
    t.forEach(x => lab.append(el('div', { class: 'dstrip-label', style: `left:${x.min * 100}%;width:${(x.max - x.min) * 100}%` }, x.label, el('small', {}, TIER_RANGE[x.key]))));
    box.append(lab);
  }
  return box;
}

// ---- tooltip (text-only DOM; labels are data, never innerHTML) ----
const tip = document.getElementById('tooltip');
export function showTip(event, rows) {
  tip.replaceChildren();
  for (const r of rows) {
    const line = el('div', { class: r.cls || 'row' });
    if (r.key) line.append(el('span', { class: 'key', style: `background:${r.key}` }));
    line.append(document.createTextNode(r.text));
    tip.append(line);
  }
  tip.hidden = false;
  moveTip(event);
}
export function moveTip(event) {
  const pad = 14;
  let x, y;
  if (event && event.clientX != null && (event.clientX || event.clientY)) { x = event.clientX; y = event.clientY; }
  else if (event && event.target && event.target.getBoundingClientRect) {
    const b = event.target.getBoundingClientRect(); x = b.right; y = b.top;
  } else { x = 20; y = 20; }
  const w = tip.offsetWidth, h = tip.offsetHeight;
  let left = x + pad, top = y + pad;
  if (left + w > window.innerWidth - 8) left = x - w - pad;
  if (top + h > window.innerHeight - 8) top = y - h - pad;
  tip.style.left = `${Math.max(8, left)}px`;
  tip.style.top = `${Math.max(8, top)}px`;
}
export function hideTip() { tip.hidden = true; }

/** Attach hover + keyboard-focus tooltip to a d3 selection. */
export function tipOn(sel, rowsFn) {
  sel.on('pointerenter pointermove', (e, d) => showTip(e, rowsFn(d)))
    .on('pointerleave', hideTip)
    .on('focus', (e, d) => showTip(e, rowsFn(d)))
    .on('blur', hideTip);
}

/** Responsive SVG of a given logical size (1 unit = 1 CSS px at the measured width). */
export function svgIn(container, width, height) {
  const root = d3.select(container);
  // Charts re-render on every scenario change: clear the previous drawing and
  // any legend a chart put above it, or they stack up.
  root.selectAll(':scope > svg, :scope > .legend').remove();
  return root.append('svg').attr('viewBox', `0 0 ${width} ${height}`).attr('role', 'img');
}

/** Content width of a chart container (padding excluded). */
export function chartWidth(container, fallback = 900) {
  const cs = getComputedStyle(container);
  const w = container.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
  return Math.max(260, w > 0 ? Math.floor(w) : fallback);
}
export const isNarrow = W => W < 560;

/** Boxes of the text drawn in an SVG, in its own units (for keeping lines off labels). */
export function textBoxes(svg, selector = 'text') {
  const node = svg.node ? svg.node() : svg;
  const r0 = node.getBoundingClientRect();
  if (!r0.width) return [];
  const k = (node.viewBox?.baseVal?.width || r0.width) / r0.width;
  const out = [];
  for (const t of node.querySelectorAll(selector)) {
    const r = t.getBoundingClientRect();
    if (r.width) out.push({ x: (r.left - r0.left) * k, y: (r.top - r0.top) * k, w: r.width * k, h: r.height * k });
  }
  return out;
}

/** A vertical rule from y0 to y1 at x, broken wherever it would cross one of the boxes. */
export function ruleAround(parent, x, y0, y1, boxes, cls = null, pad = 3) {
  const cuts = boxes.filter(b => x >= b.x - pad && x <= b.x + b.w + pad && b.y + b.h > y0 && b.y < y1).sort((a, b) => a.y - b.y);
  const seg = (a, b) => { if (b - a > 2) parent.append('line').attr('class', cls).attr('x1', x).attr('x2', x).attr('y1', a).attr('y2', b); };
  let s = y0;
  for (const b of cuts) { seg(s, b.y - 1); s = Math.max(s, b.y + b.h + 1); }
  seg(s, y1);
}

export function table(headers, rows, numericCols = []) {
  const t = el('table');
  t.append(el('thead', {}, el('tr', {}, headers.map((h, i) => el('th', { scope: 'col', class: numericCols.includes(i) ? 'n' : null }, h)))));
  const tb = el('tbody');
  for (const r of rows) tb.append(el('tr', {}, r.map((c, i) => el('td', { class: numericCols.includes(i) ? 'n' : null }, c))));
  t.append(tb);
  return t;
}

export function linkTo(url, text) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return document.createTextNode(text);
    return el('a', { href: u.href, target: '_blank', rel: 'noopener' }, text);
  } catch { return document.createTextNode(text); }
}

export function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

export function parseYM(s) {
  if (!s) return null;
  const [y, m] = String(s).split('-').map(Number);
  return y + ((m || 6) - 0.5) / 12;
}

/** BLS titles without their legal tails: "Elementary school teachers, except special education" → "Elementary school teachers". */
export function shortTitle(t) {
  return String(t).replace(/ occupations$/i, '').replace(/, except .*$/i, '').replace(/ and related workers$/i, '')
    .replace(/^Miscellaneous /i, 'Other ').replace(/, all other$/i, ' (other)');
}

/** Truncate a label to fit `px` at roughly `cw` px per character. */
export function fit(s, px, cw = 6.4) {
  const max = Math.max(4, Math.floor(px / cw));
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}
