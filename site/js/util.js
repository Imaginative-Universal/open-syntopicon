// Small DOM and formatting helpers. Everything that reaches the page goes through
// text nodes, never innerHTML, so data is always treated as text.

const SVG_NS = 'http://www.w3.org/2000/svg';

function build(el, attrs, kids) {
  if (attrs && (attrs.nodeType || typeof attrs !== 'object' || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.setAttribute('class', [el.getAttribute('class'), v].filter(Boolean).join(' '));
    else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  const add = (kid) => {
    if (kid == null || kid === false) return;
    if (Array.isArray(kid)) kid.forEach(add);
    else el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  };
  kids.forEach(add);
  return el;
}

/** h('div.card.wide', {id: 'x'}, 'text', child) */
export function h(spec, attrs, ...kids) {
  const [tag, ...classes] = spec.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  return build(el, attrs, kids);
}

/** Same, for SVG elements. */
export function s(spec, attrs, ...kids) {
  const [tag, ...classes] = spec.split('.');
  const el = document.createElementNS(SVG_NS, tag);
  if (classes.length) el.setAttribute('class', classes.join(' '));
  return build(el, attrs, kids);
}

/** Replace an element's children; arrays are flattened and empty values skipped, as in h(). */
export function fill(el, ...kids) {
  el.replaceChildren(...kids.flat(Infinity).filter((k) => k != null && k !== false));
  return el;
}

export const $ = (sel, root = document) => root.querySelector(sel);

/** Fold case and strip accents so "arete", "aretē" and "ἀρετή" can meet halfway. */
export const fold = (str) => String(str ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ς/g, 'σ');

export function year(y, circa = false) {
  const c = circa ? 'c. ' : '';
  if (y < 0) return `${c}${-y} BCE`;
  if (y < 1000) return `${c}${y} CE`;
  return `${c}${y}`;
}
export const yearOf = (w) => year(w.year, w.circa);

export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
/** Small numbers as words, for headings set in the display face, where a lone digit reads as a figure in a table. */
export const spell = (n) => NUMBER_WORDS[n] ?? n.toLocaleString();
export const Spell = (n) => { const w = spell(n); return w[0].toUpperCase() + w.slice(1); };
export const spelled = (n, one, many = one + 's') => `${Spell(n)} ${n === 1 ? one : many}`;

export function listing(items, max = 3) {
  const shown = items.slice(0, max);
  const rest = items.length - shown.length;
  if (!shown.length) return '';
  if (rest > 0) return `${shown.join(', ')} and ${rest} more`;
  if (shown.length === 1) return shown[0];
  return `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`;
}

export const ERAS = [
  { id: 'ancient', name: 'Antiquity', to: 500 },
  { id: 'medieval', name: 'Middle Ages', to: 1450 },
  { id: 'early-modern', name: 'Early modern', to: 1789 },
  { id: 'nineteenth', name: 'The long nineteenth century', to: 1914 },
  { id: 'recent', name: 'Since 1914', to: Infinity },
];
export const eraOf = (y) => ERAS.find((e) => y < e.to);

export const KINDS = {
  lit: 'Imaginative literature',
  soc: 'History and social thought',
  sci: 'Mathematics and natural science',
  phil: 'Philosophy and theology',
};

/** The outline of a book's mark, by kind, about as large to the eye as a circle of radius r. */
export function markPath(kind, r) {
  if (kind === 'soc') { const a = r * 0.88; return `M${-a},${-a}H${a}V${a}H${-a}Z`; }
  if (kind === 'sci') { const a = r * 1.18; return `M0,${-a}L${a * 0.98},${a * 0.76}H${-a * 0.98}Z`; }
  return `M${-r},0A${r},${r} 0 1 1 ${r},0A${r},${r} 0 1 1 ${-r},0Z`;
}

export const LINK_VERB = { develops: 'develops', transforms: 'transforms', rejects: 'rejects', parallels: 'parallels' };
export const LINK_GLOSS = {
  develops: 'takes the earlier position further',
  transforms: 'keeps the terms but changes the claim',
  rejects: 'argues against it',
  parallels: 'reaches a similar position independently',
};

/**
 * A time axis that gives crowded centuries room. Each item is placed partly by its date and
 * partly by its rank in date order, so 2,700 years fit without the moderns piling up.
 * Returns { x(item), at(year) }.
 */
export function timeAxis(items, getYear, x0, x1, blend = 0.62) {
  const sorted = [...items].sort((a, b) => getYear(a) - getYear(b));
  const n = sorted.length;
  if (n === 0) return { x: () => (x0 + x1) / 2, at: () => (x0 + x1) / 2, domain: [0, 0] };
  const y0 = getYear(sorted[0]), y1 = getYear(sorted[n - 1]);
  const lin = (y) => (y1 === y0 ? 0.5 : (y - y0) / (y1 - y0));
  const pos = new Map();
  const knotsY = [], knotsP = [];
  sorted.forEach((it, i) => {
    const p = n === 1 ? 0.5 : blend * (i / (n - 1)) + (1 - blend) * lin(getYear(it));
    pos.set(it, x0 + p * (x1 - x0));
    const y = getYear(it);
    if (knotsY.length && knotsY.at(-1) === y) knotsP[knotsP.length - 1] = (knotsP.at(-1) + p) / 2;
    else { knotsY.push(y); knotsP.push(p); }
  });
  const at = (y) => {
    if (knotsY.length === 1) return (x0 + x1) / 2;
    if (y <= knotsY[0]) return x0 + knotsP[0] * (x1 - x0);
    if (y >= knotsY.at(-1)) return x0 + knotsP.at(-1) * (x1 - x0);
    let i = 1;
    while (knotsY[i] < y) i++;
    const t = (y - knotsY[i - 1]) / (knotsY[i] - knotsY[i - 1]);
    return x0 + (knotsP[i - 1] + t * (knotsP[i] - knotsP[i - 1])) * (x1 - x0);
  };
  return { x: (it) => pos.get(it), at, domain: [y0, y1] };
}

/** Year ticks that fall inside a domain and keep a minimum pixel distance. */
export function yearTicks(axis, minGap = 54) {
  const [y0, y1] = axis.domain;
  const candidates = [-2000, -1500, -1200, -1000, -800, -600, -500, -400, -300, -200, -100, 1, 100, 200, 400, 600, 800, 1000,
    1200, 1300, 1400, 1500, 1600, 1650, 1700, 1750, 1800, 1825, 1850, 1875, 1900, 1925, 1950, 1975, 2000];
  const out = [];
  for (const y of candidates) {
    if (y < y0 - 1 || y > y1 + 1) continue;
    const x = axis.at(y);
    if (out.length && x - out.at(-1).x < minGap) continue;
    out.push({ y, x });
  }
  return out;
}

// One floating tooltip for the whole page.
const tipEl = () => document.getElementById('tip');
export const tip = {
  show(evt, ...content) {
    const el = tipEl();
    el.replaceChildren(...content.flat().filter(Boolean));
    el.hidden = false;
    this.move(evt);
  },
  move(evt) {
    const el = tipEl();
    if (el.hidden) return;
    const pad = 14, r = el.getBoundingClientRect();
    let x = evt.clientX + pad, y = evt.clientY + pad;
    if (x + r.width > innerWidth - 8) x = evt.clientX - r.width - pad;
    if (y + r.height > innerHeight - 8) y = evt.clientY - r.height - pad;
    el.style.left = Math.max(6, x) + 'px';
    el.style.top = Math.max(6, y) + 'px';
  },
  at(node, ...content) {
    const r = node.getBoundingClientRect();
    this.show({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }, ...content);
  },
  hide() { const el = tipEl(); if (el) el.hidden = true; },
};

export function debounce(fn, ms = 120) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
