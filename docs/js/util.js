// Shared helpers: formatting, colors, tooltip, small DOM utilities.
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
// Label ink inside a tier fill: near-black on the two lightest steps.
export const TIER_INK = { 'raw': '#0b0b0b', 'rare': '#0b0b0b' };

export const SERIES = [cssVar('--series-1'), cssVar('--series-2'), cssVar('--series-3')];
export const INK = cssVar('--text-primary');
export const INK2 = cssVar('--text-secondary');

export const pct = v => v == null || !isFinite(v) ? '–' : `${Math.round(v * 100)}%`;
export const pct1 = v => v == null || !isFinite(v) ? '–' : `${(v * 100).toFixed(1)}%`;
export const yr = v => v == null || !isFinite(v) ? 'Never*' : `${Math.round(v)}`;
export const jobsK = k => {
  if (k == null) return '–';
  if (k >= 1000) return `${(k / 1000).toFixed(k >= 10000 ? 0 : 1)}M`;
  return `${Math.round(k)}K`;
};
export const usd = v => v == null ? '–' : `$${d3.format(',')(Math.round(v))}`;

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

/** Responsive SVG of a given logical size. */
export function svgIn(container, width, height) {
  const root = d3.select(container);
  root.selectAll('svg').remove();
  return root.append('svg').attr('viewBox', `0 0 ${width} ${height}`).attr('role', 'img');
}

export function chartWidth(container, fallback = 900) {
  const cw = container.clientWidth;
  return Math.max(320, cw > 0 ? cw - 24 : fallback);
}

export function table(headers, rows, numericCols = []) {
  const t = el('table');
  t.append(el('thead', {}, el('tr', {}, headers.map(h => el('th', {}, h)))));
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
