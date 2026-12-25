// Loads the index, keeps the reader's choices (which index, which canon, which books to compare),
// and answers the questions the views ask of the data.

import { fold } from './util.js';

export const db = {
  works: [], ideas: [], canons: [], lexicon: [], treatments: [], arcs: [], langs: [],
  work: new Map(), idea: new Map(), term: new Map(), canon: new Map(), lang: new Map(), arc: new Map(),
  byWork: new Map(), byIdea: new Map(), byTerm: new Map(), entry: new Map(),
  all: { ideas: [], treatments: [] },   // everything, whichever index is showing
};

export async function load() {
  const names = ['works', 'ideas', 'canons', 'lexicon', 'treatments', 'arcs', 'langs'];
  const data = await Promise.all(names.map((n) => fetch(`data/${n}.json`).then((r) => {
    if (!r.ok) throw new Error(`Could not load data/${n}.json (${r.status})`);
    return r.json();
  })));
  names.forEach((n, i) => { db[n] = data[i]; });
  db.works.sort((a, b) => a.year - b.year || a.title.localeCompare(b.title));
  for (const w of db.works) db.work.set(w.id, w);
  for (const i of db.ideas) { db.idea.set(i.id, i); i.strand = new Map(i.strands.map((x) => [x.id, x])); }
  for (const t of db.lexicon) { db.term.set(t.id, t);
    const name = t.id.replace(/-/g, ' ');
    // Greek upsilon is written y or u: thymos, thumos.
    const other = t.lang === 'grc' ? name.replace(/y/g, 'u') : '';
    t.key = fold(`${t.term} ${t.translit} ${name} ${other} ${t.gloss}`);
  }
  for (const c of db.canons) db.canon.set(c.id, c);
  for (const l of db.langs) db.lang.set(l.id, l.name);
  for (const a of db.arcs) db.arc.set(a.idea, a);
  db.all = { ideas: db.ideas, treatments: db.treatments };
  restore();
  file();
}

/** File the entries under book, idea and word. The 1952 index leaves out the ideas Adler did not have. */
function file() {
  const all = state.index === 'all', { ideas, treatments } = db.all;
  db.ideas = all ? ideas : ideas.filter((i) => i.adler);
  db.treatments = all ? treatments : treatments.filter((t) => db.idea.get(t.idea).adler);
  for (const m of [db.byWork, db.byIdea, db.byTerm, db.entry]) m.clear();
  for (const t of db.treatments) {
    push(db.byWork, t.work, t); push(db.byIdea, t.idea, t);
    for (const term of t.terms) push(db.byTerm, term, t);
    db.entry.set(`${t.work}|${t.idea}`, t);
  }
  // How rare an idea is across the whole index: sharing "God" says less than sharing "Hypothesis".
  const N = db.works.length;
  for (const i of db.ideas) i.rarity = Math.log(1 + N / (1 + (db.byIdea.get(i.id)?.length ?? 0)));
}

function push(map, key, value) { if (!map.has(key)) map.set(key, []); map.get(key).push(value); }

// ---------- the reader's choices ----------

export const state = {
  index: 'all',        // 'all', or '1952' for Adler's ideas and the books of the 1952 set
  canons: new Set(),   // reading lists switched on
  plus: new Set(),     // books added by hand
  minus: new Set(),    // books removed by hand
  pick: [],            // books chosen for comparison, in order
};

const KEY = 'syntopicon.choices.v1';
const listeners = new Set();
export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

function restore() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { /* storage may be unavailable */ }
  if (saved?.index === '1952') state.index = '1952';
  const known = (ids, map) => (ids ?? []).filter((id) => map.has(id));
  if (saved && Array.isArray(saved.canons)) {
    state.canons = new Set(known(saved.canons, db.canon));
    state.plus = new Set(known(saved.plus, db.work));
    state.minus = new Set(known(saved.minus, db.work));
    state.pick = known(saved.pick, db.work).slice(0, 6);
  } else {
    state.canons = new Set(db.canons.map((c) => c.id));
  }
}

function changed(what) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ index: state.index, canons: [...state.canons], plus: [...state.plus], minus: [...state.minus], pick: state.pick }));
  } catch { /* fine without it */ }
  for (const fn of listeners) fn(what);
}

/** Switch between the 1952 index and the expanded one. The reading lists chosen for the expanded one are kept. */
export function setIndex(index) {
  if (index === state.index) return;
  state.index = index; file();
  changed('canon');
}
export const only1952 = () => state.index === '1952';
export const in1952 = (w) => w.canons.includes('g1');

export function toggleCanon(id) {
  state.canons.has(id) ? state.canons.delete(id) : state.canons.add(id);
  changed('canon');
}
export function setCanons(ids) {
  state.canons = new Set(ids); state.plus.clear(); state.minus.clear();
  changed('canon');
}
export const byLists = (w) => w.canons.some((c) => state.canons.has(c));
export const isActive = (w) => (only1952() ? in1952(w) : (byLists(w) || state.plus.has(w.id)) && !state.minus.has(w.id));
export function setWorkActive(id, on) {
  const w = db.work.get(id);
  state.plus.delete(id); state.minus.delete(id);
  if (on && !byLists(w)) state.plus.add(id);
  if (!on && byLists(w)) state.minus.add(id);
  changed('canon');
}
export const handEdits = () => state.plus.size + state.minus.size;
export function clearHandEdits() { state.plus.clear(); state.minus.clear(); changed('canon'); }

export function togglePick(id) {
  const i = state.pick.indexOf(id);
  if (i >= 0) state.pick.splice(i, 1);
  else { if (state.pick.length >= 6) state.pick.shift(); state.pick.push(id); }
  changed('pick');
}
export function setPick(ids) { state.pick = ids.filter((id) => db.work.has(id)).slice(0, 6); changed('pick'); }

// ---------- derived views of the data, cached until the canon changes ----------

const cache = new Map();
function memo(name, fn) {
  const hit = cache.get(name);
  if (hit && hit.v === canonVersion()) return hit.value;
  const value = fn();
  cache.set(name, { v: canonVersion(), value });
  return value;
}
let canonV = 0;
subscribe((what) => { if (what === 'canon') canonV++; });
const canonVersion = () => canonV;

export const activeWorks = () => memo('works', () => db.works.filter(isActive));
export const activeIds = () => memo('ids', () => new Set(activeWorks().map((w) => w.id)));

export const entriesOfWork = (id) => db.byWork.get(id) ?? [];
/** Entries for an idea, oldest first, within the current canon. */
export const entriesOfIdea = (id) => memo(`idea:${id}`, () => {
  const ids = activeIds();
  return (db.byIdea.get(id) ?? []).filter((t) => ids.has(t.work));
});
export const ideaCount = (id) => entriesOfIdea(id).length;

/** What two books share: the ideas both treat, and a score that favors rarer ideas and agreement. */
export function sharedBetween(a, b) {
  const A = db.byWork.get(a) ?? [], shared = [];
  let score = 0;
  for (const ta of A) {
    const tb = db.entry.get(`${b}|${ta.idea}`);
    if (!tb) continue;
    const agree = ta.strands.filter((x) => tb.strands.includes(x));
    const s = db.idea.get(ta.idea).rarity * (ta.weight * tb.weight / 9) * (agree.length ? 1.6 : 1);
    score += s;
    shared.push({ idea: ta.idea, a: ta, b: tb, agree, s });
  }
  shared.sort((x, y) => y.s - x.s);
  return { a, b, score, shared };
}

/** Every pair of books in the canon that shares at least one idea. */
export const affinities = () => memo('aff', () => {
  const ws = activeWorks(), pairs = new Map(), byNode = new Map(ws.map((w) => [w.id, []]));
  for (let i = 0; i < ws.length; i++) for (let j = i + 1; j < ws.length; j++) {
    const p = sharedBetween(ws[i].id, ws[j].id);
    if (!p.shared.length) continue;
    pairs.set(`${p.a}|${p.b}`, p);
    byNode.get(p.a).push(p); byNode.get(p.b).push(p);
  }
  for (const list of byNode.values()) list.sort((x, y) => y.score - x.score);
  return { pairs, byNode };
});
export const pairOf = (a, b) => affinities().pairs.get(`${a}|${b}`) ?? affinities().pairs.get(`${b}|${a}`) ?? sharedBetween(a, b);
export const kinOf = (id, n = 6) => (affinities().byNode.get(id) ?? []).slice(0, n).map((p) => ({ other: p.a === id ? p.b : p.a, pair: p }));

/** Direct replies between books in the canon: later book -> earlier book, with every idea they meet on. */
export const replies = () => memo('replies', () => {
  const ids = activeIds(), map = new Map();
  for (const t of db.treatments) {
    if (!ids.has(t.work)) continue;
    for (const l of t.links) {
      if (!ids.has(l.to)) continue;
      const key = `${t.work}|${l.to}`;
      if (!map.has(key)) map.set(key, { from: t.work, to: l.to, links: [] });
      map.get(key).links.push({ idea: t.idea, type: l.type, note: l.note });
    }
  }
  return [...map.values()];
});
export const repliesFrom = (id) => replies().filter((r) => r.from === id);
export const repliesTo = (id) => replies().filter((r) => r.to === id);

/** The dominant kind of reply in a bundle of links. */
export function dominantType(links) {
  const order = ['rejects', 'transforms', 'develops', 'parallels'];
  const n = {};
  for (const l of links) n[l.type] = (n[l.type] ?? 0) + 1;
  return order.reduce((best, t) => ((n[t] ?? 0) > (n[best] ?? 0) ? t : best), order.find((t) => n[t]) ?? 'develops');
}

export const termsOfIdea = (id) => db.lexicon.filter((t) => t.ideas.includes(id));
export const LANG_ORDER = ['akk', 'grc', 'heb', 'lat', 'san', 'pli', 'lzh', 'ara', 'fas', 'jpn', 'enm', 'ita', 'frm', 'fra', 'spa', 'eng', 'deu', 'dan', 'nor', 'rus', 'guj'];
export const langRank = (l) => { const i = LANG_ORDER.indexOf(l); return i < 0 ? 99 : i; };
export const langName = (l) => db.lang.get(l) ?? l;

export const workLabel = (w) => (w.short === w.title && !/^(Poems|Essays)$/.test(w.title) ? w.title : w.short);
export const authorShort = (w) => w.author.replace(/\s*\(.*\)$/, '');

/** The author, unless the book's short label already names them ("Locke, Second Treatise", "Zhuangzi"). */
export const byline = (w) => { const a = authorShort(w); return workLabel(w).includes(a.split(' ').at(-1)) ? '' : a; };

const COLLECTIVE = /^(Anonymous|Hebrew Bible|New Testament|Pali Canon|Islamic scripture)/;
let perAuthor = null;
/** The shortest unambiguous way to name a book in running text: "Hobbes", "Plato, Republic", "Genesis". */
export function cite(w) {
  perAuthor ??= db.works.reduce((m, x) => m.set(x.author, (m.get(x.author) ?? 0) + 1), new Map());
  if (COLLECTIVE.test(w.author) || !byline(w)) return workLabel(w);
  return perAuthor.get(w.author) > 1 ? `${authorShort(w)}, ${workLabel(w)}` : authorShort(w);
}
