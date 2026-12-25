// Compare: choose a few books and see which ideas they share, where they agree,
// and where they part.

import { h, fold, yearOf, plural, spell, Spell, spelled, listing, LINK_VERB } from '../util.js';
import { db, state, activeWorks, isActive, only1952, setIndex, togglePick, setPick, setWorkActive, workLabel, authorShort, byline } from '../store.js';
import { specimen } from '../parts.js';

const ui = { open: null };

const SUGGESTIONS = [
  ['plato-republic', 'analects', 'hobbes'],
  ['aristotle-ethics', 'mencius', 'kant-groundwork'],
  ['genesis', 'milton', 'frankenstein'],
  ['hobbes', 'locke-treatise', 'rousseau-contract'],
  ['buddha', 'epictetus', 'schopenhauer'],
  ['douglass', 'du-bois', 'morrison'],
];

export function mount(root) {
  const view = h('div.view');
  root.append(view);
  const draw = () => view.replaceChildren(...render());
  draw();
  return Object.assign(() => {}, { onPick: draw });
}

function render() {
  const picks = state.pick.map((id) => db.work.get(id)).filter(Boolean);
  const live = picks.filter(isActive).sort((a, b) => a.year - b.year);
  const out = [
    h('section.lede',
      h('h1', 'What do these books hold in common?'),
      h('p', 'Choose two to six books. The table puts their positions side by side, idea by idea, oldest book first, and marks where they agree.')),
    picker(picks),
  ];
  if (live.length < 2) {
    out.push(h('div.empty',
      h('h2', picks.length ? 'Add one more book' : 'No books chosen yet'),
      h('p', 'Type a title or an author above, or start from one of the suggested sets. You can also add books from the map or from any idea page.')));
    return out;
  }
  out.push(...results(live));
  return out;
}

// ---------- choosing books ----------

function picker(picks) {
  const chips = picks.map((w) => {
    const on = isActive(w);
    return h('span.pick-chip' + (on ? '' : '.out'),
      h('span', h('span.title-i', workLabel(w)), h('span.muted.small', ` ${byline(w)}`)),
      on ? null : h('button.linkish.small', { type: 'button', onclick: () => only1952() ? setIndex('all') : setWorkActive(w.id, true),
        title: only1952() ? 'This book is not in the 1952 set' : 'This book is outside the current canon' }, only1952() ? 'show expanded index' : 'bring into canon'),
      h('button', { type: 'button', 'aria-label': `Remove ${w.title}`, onclick: () => togglePick(w.id) }, '×'));
  });
  const ids = new Set(activeWorks().map((w) => w.id));
  const sets = SUGGESTIONS.filter((set) => set.every((id) => ids.has(id)));
  return h('section.picker',
    h('div.picked-list', chips, combo(), picks.length ? h('button.linkish.small', { type: 'button', onclick: () => setPick([]) }, 'Clear all') : null),
    sets.length ? h('div.suggest', h('span', 'Try'),
      sets.map((set) => h('button.btn.quiet.tiny', { type: 'button', onclick: () => { ui.open = null; setPick(set); } },
        set.map((id) => workLabel(db.work.get(id))).join(', ')))) : null);
}

function combo() {
  const list = h('ul.combo-list', { role: 'listbox', id: 'add-book-list', hidden: true });
  let matches = [], at = -1;
  const input = h('input', {
    type: 'search', id: 'add-book', placeholder: 'Add a book by title or author', autocomplete: 'off',
    role: 'combobox', 'aria-controls': 'add-book-list', 'aria-expanded': 'false', 'aria-label': 'Add a book by title or author',
    oninput: () => search(),
    onfocus: () => search(),
    onkeydown: (e) => {
      if (e.key === 'ArrowDown') { at = Math.min(matches.length - 1, at + 1); paint(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { at = Math.max(0, at - 1); paint(); e.preventDefault(); }
      else if (e.key === 'Enter' && matches[at]) { choose(matches[at]); e.preventDefault(); }
      else if (e.key === 'Escape') close();
    },
    onblur: () => setTimeout(close, 150),
  });
  function search() {
    const q = fold(input.value.trim());
    const pool = activeWorks().filter((w) => !state.pick.includes(w.id));
    matches = (q ? pool.filter((w) => fold(`${w.title} ${w.author} ${w.short}`).includes(q)) : pool).slice(0, q ? 14 : 8);
    at = matches.length ? 0 : -1;
    paint();
  }
  function paint() {
    list.hidden = !matches.length;
    input.setAttribute('aria-expanded', String(!!matches.length));
    list.replaceChildren(...matches.map((w, i) => h('li', {
      role: 'option', 'aria-selected': String(i === at), onmousedown: (e) => { e.preventDefault(); choose(w); },
    }, h('span', h('span.title-i', w.title), h('span.muted', ` ${authorShort(w)}`)), h('span.yr', yearOf(w)))));
  }
  function close() { list.hidden = true; input.setAttribute('aria-expanded', 'false'); }
  function choose(w) { togglePick(w.id); }
  return h('span.combo', input, list);
}

// ---------- the comparison ----------

function results(live) {
  const n = live.length;
  const rows = [];
  const only = new Map(live.map((w) => [w.id, []]));
  for (const idea of db.ideas) {
    const entries = live.map((w) => db.entry.get(`${w.id}|${idea.id}`));
    const present = entries.filter(Boolean);
    if (present.length === 1) only.get(present[0].work).push(idea);
    if (present.length < 2) continue;
    const tally = new Map();
    for (const e of present) for (const st of e.strands) tally.set(st, (tally.get(st) ?? 0) + 1);
    const common = [...tally].filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]).map(([st]) => st);
    const unanimous = [...tally].filter(([, c]) => c === present.length).map(([st]) => st);
    rows.push({ idea, entries, count: present.length, weight: present.reduce((a, e) => a + e.weight, 0), common, unanimous });
  }
  rows.sort((a, b) => b.count - a.count || b.weight - a.weight || a.idea.name.localeCompare(b.idea.name));
  const inAll = rows.filter((r) => r.count === n).length;
  const agree = rows.filter((r) => r.common.length).length;
  const single = [...only.values()].reduce((a, l) => a + l.length, 0);
  if (ui.open === null) ui.open = new Set(rows.slice(0, 1).map((r) => r.idea.id));

  const names = listing(live.map(workLabel), 6);
  const some = rows.length - inAll;
  const headline = n === 2
    ? `${spelled(rows.length, 'idea')} in common.`
    : `${spelled(inAll, 'idea')} ${inAll === 1 ? 'is' : 'are'} treated by all ${spell(n)}.${some ? ` ${Spell(some)} more ${some === 1 ? 'is' : 'are'} shared by some of them.` : ''}`;
  const summary = h('section.cmp-summary',
    h('p.headline', headline),
    h('p.muted', rows.length
      ? `On ${agree} of ${plural(rows.length, 'shared idea')}, at least two of these books take the same position. ${plural(single, 'idea')} ${single === 1 ? 'appears' : 'appear'} in only one of them.`
      : `${names} have no indexed idea in common.`),
    rows.length + single ? h('div.overlap', { role: 'img', 'aria-label': `${inAll} ideas in all, ${rows.length - inAll} in some, ${single} in only one` },
      h('span.all', { style: { flex: String(inAll) } }), h('span.some', { style: { flex: String(rows.length - inAll) } }), h('span', { style: { flex: String(single) } })) : null,
    rows.length + single ? h('div.legend',
      h('span.key', h('i.sw.t-all'), n === 2 ? `${inAll} in both` : `${inAll} in all ${n}`),
      n > 2 ? h('span.key', h('i.sw.t-some'), `${rows.length - inAll} in some`) : null,
      h('span.key', h('i.sw.t-one'), `${single} in only one`)) : null);

  const table = h('section.cmp-table.sheet', { style: { '--n': String(n) } },
    h('div.cmp-head', h('h4', 'Idea'),
      live.map((w) => h('div.wk',
        h('a.title-i', { href: `#work-${w.id}` }, workLabel(w)),
        h('span.small.muted', `${authorShort(w)}, ${yearOf(w)}`)))),
    rows.map((r) => row(r, live)));

  const loners = h('section.only-list',
    h('h2.cmp-section-title', 'Treated by only one of them'),
    live.map((w) => h('div.row',
      h('div', h('span.title-i', workLabel(w))),
      only.get(w.id).length
        ? h('div.tags', only.get(w.id).map((i) => h('a.tag', { href: `#idea-${i.id}` }, i.name)))
        : h('span.muted.small', 'No idea that the others do not also treat.'))));

  return [summary, rows.length ? table : null, loners];
}

function row(r, live) {
  const { idea } = r;
  const how = r.unanimous.length && r.count > 1
    ? `Shared position: ${idea.strand.get(r.unanimous[0]).label.toLowerCase()}`
    : r.common.length ? `${r.count > 2 ? 'Some agree' : 'Shared position'}: ${idea.strand.get(r.common[0]).label.toLowerCase()}`
    : 'Different positions';
  const cells = r.entries.map((e) => e
    ? h('div.cmp-cell', h('span.stance', e.stance),
      h('span.tags', e.strands.map((st) => h('span.tag' + (r.common.includes(st) ? '.common' : ''), idea.strand.get(st)?.label ?? st))))
    : h('div.cmp-cell.absent', 'not taken up'));

  // Replies among the chosen books on this idea.
  const ids = new Set(live.map((w) => w.id));
  const direct = [];
  for (const e of r.entries.filter(Boolean)) for (const l of e.links) {
    if (ids.has(l.to)) direct.push(h('p', h('strong', `${workLabel(db.work.get(e.work))} ${LINK_VERB[l.type]} ${workLabel(db.work.get(l.to))}. `), l.note));
  }
  const detail = h('div.cmp-detail',
    h('div.side', h('span', idea.gloss), h('a', { href: `#idea-${idea.id}` }, 'Trace this idea through time')),
    r.entries.map((e) => e
      ? h('div.cell', h('p', e.note),
        e.terms.length ? h('div.specimens', e.terms.map((t) => specimen(t))) : null,
        e.loci ? h('p.loci', e.loci) : null)
      : h('div.cell')),
    direct.length ? h('div.cmp-links', direct) : null);

  return h('details.cmp-row', {
    open: ui.open.has(idea.id),
    ontoggle: (e) => { e.target.open ? ui.open.add(idea.id) : ui.open.delete(idea.id); },
  }, h('summary', h('div.idea-name', idea.name, h('span.how', how)), cells), detail);
}
