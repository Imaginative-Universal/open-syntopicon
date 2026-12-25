// Books: the whole shelf as a table, where any book can be moved in or out of the canon
// by hand; and a page for each book.

import { CHECKED, READ_FROM } from '../checked.js';
import { h, fold, yearOf, plural, spell, KINDS, LINK_VERB } from '../util.js';
import { db, state, isActive, byLists, only1952, setIndex, setWorkActive, togglePick, setPick, entriesOfWork, entriesOfIdea, kinOf, repliesFrom, repliesTo,
  langName, workLabel, authorShort, byline, activeIds } from '../store.js';
import { dropdown, segmented, field } from '../controls.js';
import { entryCard, editionsOf, librarySearches, outLink } from '../parts.js';

const ui = { q: '', kind: 'all', show: 'all', sort: 'year', dir: 1, focus: null };

export function mount(root, param) {
  return param ? page(root, param) : table(root);
}

// ---------- the shelf ----------

const COLS = [
  ['title', 'Title'], ['author', 'Author'], ['year', 'Written'], ['lang', 'Language'], ['kind', 'Kind'], ['lists', 'On these lists'], ['ideas', 'Ideas'],
];
const SORTS = {
  title: (a, b) => a.title.replace(/^(The|A|An) /, '').localeCompare(b.title.replace(/^(The|A|An) /, '')),
  author: (a, b) => a.author.localeCompare(b.author) || a.year - b.year,
  year: (a, b) => a.year - b.year,
  lang: (a, b) => langName(a.lang).localeCompare(langName(b.lang)) || a.year - b.year,
  kind: (a, b) => a.kind.localeCompare(b.kind) || a.year - b.year,
  lists: (a, b) => b.canons.length - a.canons.length || a.year - b.year,
  ideas: (a, b) => entriesOfWork(b.id).length - entriesOfWork(a.id).length || a.year - b.year,
};

function table(root) {
  const wrap = h('div.sheet');
  const count = h('p.small.muted');
  const search = h('input', { type: 'search', id: 'book-filter', placeholder: 'Title, author, language or place', value: ui.q, autocomplete: 'off' });
  search.addEventListener('input', () => { ui.q = search.value; draw(); });
  const kind = dropdown({ id: 'book-kind', label: 'Kind', value: ui.kind,
    options: [{ value: 'all', text: 'Every kind', count: db.works.length },
      ...Object.entries(KINDS).map(([id, name]) => ({ value: id, text: name, count: db.works.filter((w) => w.kind === id).length }))],
    onchange: (v) => { ui.kind = v; draw(); } });
  const seg = segmented('Show', [['all', 'All'], ['in', 'In the canon'], ['out', 'Left out']], ui.show, (v) => { ui.show = v; draw(); });

  function draw() {
    const q = fold(ui.q.trim());
    const rows = db.works.filter((w) => (ui.kind === 'all' || w.kind === ui.kind)
      && (ui.show === 'all' || (ui.show === 'in') === isActive(w))
      && (!q || fold(`${w.title} ${w.short} ${w.author} ${langName(w.lang)} ${w.place}`).includes(q)))
      .sort((a, b) => SORTS[ui.sort](a, b) * ui.dir);
    count.textContent = `${plural(rows.length, 'book')} shown, ${rows.filter(isActive).length} of them in the canon.`;
    if (!rows.length) {
      wrap.replaceChildren(h('div.empty', h('h2', 'No book matches'), h('p', 'Clear the search box or widen the filters to see every book.')));
      return;
    }
    const head = h('tr',
      h('th', { scope: 'col' }, 'In canon'),
      COLS.map(([id, label]) => h('th', { scope: 'col', 'aria-sort': ui.sort === id ? (ui.dir === 1 ? 'ascending' : 'descending') : null },
        h('button', { type: 'button', onclick: () => { if (ui.sort === id) ui.dir *= -1; else { ui.sort = id; ui.dir = 1; } draw(); } }, label))),
      h('th', { scope: 'col' }, 'Compare'));
    const body = rows.map((w) => {
      const on = isActive(w), picked = state.pick.includes(w.id);
      const old = only1952(), hand = !old && on !== byLists(w);
      return h('tr' + (on ? '' : '.off'),
        h('td', h('input', { type: 'checkbox', checked: on, disabled: old, id: `in-${w.id}`, 'aria-label': `${w.title} in the canon`,
          title: old ? 'Switch to the expanded index to choose books' : hand ? (on ? 'Added by hand' : 'Removed by hand') : null,
          onchange: (e) => { ui.focus = w.id; setWorkActive(w.id, e.target.checked); } }),
          hand ? h('span.small.muted', { title: on ? 'Added by hand' : 'Removed by hand' }, on ? ' +' : ' −') : null),
        h('td', h('a.title-i', { href: `#work-${w.id}` }, w.title)),
        h('td', authorShort(w)),
        h('td.num', yearOf(w)),
        h('td', langName(w.lang)),
        h('td', h('span.kindcell', h('i.sw.' + w.kind), KINDS[w.kind])),
        h('td', h('span.badges', w.canons.map((c) => h('span.badge', { title: db.canon.get(c)?.long }, db.canon.get(c)?.short ?? c)))),
        h('td.num', entriesOfWork(w.id).length),
        h('td', h('button.btn.quiet.tiny', { type: 'button', 'aria-pressed': String(picked), 'aria-label': `${picked ? 'Remove' : 'Add'} ${w.title} ${picked ? 'from' : 'to'} the comparison`,
          onclick: () => togglePick(w.id) }, picked ? 'Chosen' : 'Add')));
    });
    wrap.replaceChildren(h('table.books', h('thead', head), h('tbody', body)));
    if (ui.focus) { document.getElementById(`in-${ui.focus}`)?.focus({ preventScroll: true }); ui.focus = null; }
  }

  root.append(h('div.view',
    h('section.lede',
      h('h1', 'The books'),
      h('p', 'Every book in the index and the lists that include it. ' + (only1952()
        ? 'The 1952 index is showing, so its books are fixed. Switch to the expanded index above to choose reading lists and books.'
        : 'The reading lists above add or remove books in bulk. The checkboxes here add or remove one book at a time.'))),
    h('div.controls',
      h('label.ctl', { for: 'book-filter' }, h('span', 'Find a book'), search),
      field('Kind', kind),
      field('Show', seg)),
    count, wrap));
  draw();
  return Object.assign(() => {}, { onPick: draw });
}

// ---------- one book ----------

function page(root, id) {
  const w = db.work.get(id);
  if (!w) {
    root.append(h('div.empty', h('h2', 'No such book in the index'), h('p', h('a', { href: '#books' }, 'See all the books'))));
    return () => {};
  }
  const view = h('div.view');
  root.append(view);
  const live = activeIds();
  const on = isActive(w);
  const entries = [...entriesOfWork(id)].sort((a, b) => b.weight - a.weight || db.idea.get(a.idea).name.localeCompare(db.idea.get(b.idea).name));

  const editions = editionsOf(w);
  const actions = h('div.panel-actions');
  const drawActions = () => {
    const picked = state.pick.includes(id);
    actions.replaceChildren(
      h('button.btn', { type: 'button', 'aria-pressed': String(picked), onclick: () => togglePick(id) }, picked ? 'In the comparison' : 'Add to comparison'),
      only1952() ? (on ? null : h('button.btn.quiet', { type: 'button', onclick: () => setIndex('all') }, 'Show the expanded index'))
        : h('button.btn.quiet', { type: 'button', onclick: () => setWorkActive(id, !on) }, on ? 'Leave it out of the canon' : 'Bring it into the canon'),
      h('a.btn.quiet', { href: '#map' }, 'See it on the map'));
  };
  drawActions();

  view.append(h('section.work-head', h('div.work-main',
    h('p.small', h('a', { href: '#books' }, 'All books')),
    h('h1', w.title),
    h('p.by', w.author),
    w.blurb ? h('p', w.blurb) : null,
    w.note ? h('p.small.muted', w.note) : null,
    on ? null : only1952() ? h('p.small', h('strong', 'Not in the 1952 set. '), 'Its entries under Adler’s ideas are below, but it is left out of the map, the comparisons and the idea pages of the 1952 index.')
      : h('p.small', h('strong', 'Outside the current canon. '), 'Its entries are below, but it is left out of the map, the comparisons and the idea pages until you add it.'),
    actions),
    h('dl.facts.sheet', [['Written', yearOf(w)], ['Language', langName(w.lang)], ['Place', w.place],
      ['Kind', h('span.key', h('i.sw.' + w.kind), KINDS[w.kind])],
      ['Lists', w.canons.map((c) => db.canon.get(c)?.name ?? c).join(', ')],
      ['Read it', [
        editions.length
          ? [h('div.reads', editions.length === 1 ? outLink(editions[0], 'Project Gutenberg') : [h('span', 'Project Gutenberg:'), editions.map((e) => outLink(e))]),
            h('p.small.muted', `${w.gutenberg.note ? `${w.gutenberg.note} ` : ''}Free in English. An older translation may number passages differently.`)]
          : h('p.small.muted', w.year > 1930 ? 'Not on Project Gutenberg. It is probably still under copyright.' : 'Project Gutenberg has no English text of it.'),
        h('div.reads.others', h('span', editions.length ? 'Other editions, search:' : 'Search for a copy:'), librarySearches(w).map((l) => outLink(l)))]]].map(([k, v]) => h('div', h('dt', k), h('dd', v))))));

  if (!entries.length) {
    view.append(h('div.empty', h('h2', 'Not yet indexed'), h('p', 'This book is listed but no entries have been written for it.')));
    return Object.assign(() => {}, { onPick: drawActions });
  }

  // kin and replies
  const kin = on ? kinOf(id, 7) : [];
  const out = repliesFrom(id).sort((a, b) => db.work.get(a.to).year - db.work.get(b.to).year);
  const inc = repliesTo(id).sort((a, b) => db.work.get(a.from).year - db.work.get(b.from).year);
  const replyItem = (other, links) => h('li',
    h('span', h('a.title-i', { href: `#work-${other.id}` }, workLabel(other)), h('span.small.muted', ` ${byline(other)}`),
      h('span.sub', [...new Set(links.map((l) => `${LINK_VERB[l.type]} on ${db.idea.get(l.idea).name}`))].join('; '))),
    h('span.n', yearOf(other)));
  view.append(h('section.work-cols',
    h('div.work-col', h('h3', 'Closest books'),
      kin.length ? h('ul.kin', kin.map(({ other, pair }) => {
        const o = db.work.get(other);
        return h('li',
          h('span', h('a.title-i', { href: `#work-${o.id}` }, workLabel(o)), h('span.small.muted', ` ${byline(o)}`),
            h('span.sub', pair.shared.slice(0, 3).map((x) => db.idea.get(x.idea).name).join(', '),
              pair.shared.length > 3 ? ` and ${pair.shared.length - 3} more` : '')),
          h('button.linkish.small', { type: 'button', onclick: () => { setPick([id, o.id]); location.hash = 'compare'; } }, 'compare'));
      })) : h('p.muted', on ? 'No other book in the current canon shares an idea with it.' : only1952() ? 'The closest books are shown in the expanded index.' : 'Add the book to the canon to see which books are closest to it.')),
    h('div.work-col', h('h3', 'It answers'),
      out.length ? h('ul.kin', out.map((r) => replyItem(db.work.get(r.to), r.links)))
        : h('p.muted', 'No direct reply to an earlier book in the current canon is recorded.')),
    h('div.work-col', h('h3', 'It is answered by'),
      inc.length ? h('ul.kin', inc.map((r) => replyItem(db.work.get(r.from), r.links)))
        : h('p.muted', 'No later book in the current canon is recorded as replying to it.'))));

  // entries
  const answeredBy = (t) => {
    const list = [];
    for (const e of entriesOfIdea(t.idea)) for (const l of e.links) if (l.to === id && live.has(e.work)) list.push({ from: e.work, type: l.type, note: l.note });
    return list;
  };
  view.append(h('section.stack',
    h('h2', `What it says, under ${spell(entries.length)} ${entries.length === 1 ? 'idea' : 'ideas'}`),
    h('p.muted', `The ideas most central to the book come first. Each entry states a position and names passages where you can start reading. ${CHECKED.has(w.id) ? `Claude compared the positions with ${READ_FROM[w.id] ?? `a free English text${w.gutenberg?.note ? ', which holds only part of the work or differs from it' : ''}`}. The quotations under each entry come from that reading. References marked as not checked come from memory.` : 'Neither has been checked against the text.'}`),
    h('div', entries.map((t) => entryCard(t, { headedBy: 'idea', answeredBy: answeredBy(t) })))));

  return Object.assign(() => {}, { onPick: drawActions });
}
