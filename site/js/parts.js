// Pieces shared by several views: a term set in its own script, and one index entry.

import { h, yearOf, KINDS, LINK_VERB } from './util.js';
import { db, state, togglePick, workLabel, authorShort, byline, activeIds } from './store.js';

export function specimen(termId, link = true) {
  const t = db.term.get(termId);
  if (!t) return null;
  return h(link ? 'a.specimen' : 'span.specimen', link ? { href: `#term-${t.id}`, title: t.gloss } : { title: t.gloss },
    h('span.native', { lang: t.lang, dir: 'auto' }, t.term),
    t.translit ? h('span.translit', t.translit) : null);
}

/** The editions on Project Gutenberg, matched book by book in data/gutenberg.txt. */
export const editionsOf = (w) => (w.gutenberg?.editions ?? []).map((e) => ({ label: e.label, url: `https://www.gutenberg.org/ebooks/${e.id}` }));

/** Searches of other libraries, for a book Gutenberg lacks or a reader who wants another translation. */
const NO_AUTHOR = /anonymous|bible|testament|canon|scripture|school|^paul$/i;
export function librarySearches(w) {
  const plain = (x) => x.normalize('NFD').replace(/\p{M}/gu, '').replace(/[ʿʾ]/g, '');
  const title = plain(w.title).split(/[:,]/)[0].replace(/^(The|A|An) /, '');
  const name = authorShort(w), scripture = /bible|testament|^paul$/i.test(name);
  const known = w.author.match(/\((Avicenna|Averroes)\)/)?.[1];
  const surname = plain(name).split(/ and |, /)[0].replace(/ Jr\.$/, '').match(/^(Murasaki|Sima)\b|(Du )?[^ -]+$/)[0];
  const author = scripture ? 'Bible' : NO_AUTHOR.test(name) ? '' : known ?? surname;
  const last = title.includes(author) ? '' : author;  // Mencius by Mencius needs the name once
  const q = encodeURIComponent(`${title} ${last}`.trim());
  return [{ label: 'Internet Archive', url: `https://archive.org/search?query=${q}` },
    { label: 'Open Library', url: `https://openlibrary.org/search?q=${q}` }];
}
export const outLink = (l, text = l.label) => h('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer' }, text);

/** The line after a passage reference: where to open the book, or nothing if Gutenberg lacks it. */
function readIt(w) {
  const all = editionsOf(w);
  if (!all.length) return null;
  if (all.length === 1) return [' ', outLink(all[0], w.gutenberg.note ? 'Read part of it on Project Gutenberg' : 'Read it on Project Gutenberg')];
  return [' On Project Gutenberg: ', all.map((e, i) => [i ? ', ' : '', outLink(e)])];
}

/** Quotations noted in the reading, one file per book, fetched when a reader opens them. */
const quoted = new Map();
const passagesOf = (id) => {
  if (!quoted.has(id)) {
    quoted.set(id, fetch(`data/passages/${id}.json`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }));
    quoted.get(id).catch(() => quoted.delete(id));  // so that opening it again retries
  }
  return quoted.get(id);
};
const passage = ([where, quote, edition, place]) => h('li', h('q', quote), ' ', where ? h('span.where', where) : null,
  edition ? [where ? '. ' : ' ', outLink({ url: `https://www.gutenberg.org/cache/epub/${edition}/pg${edition}-images.html${place}` }, 'Read it in place')] : null);

/** Where an entry's idea is found in the book: the passages noted in the reading, then the references given from memory. */
export function places(t, extra = null) {
  const w = db.work.get(t.work);
  let list = null;
  if (t.found) {
    const ul = h('ul');
    list = h('details.found', { ontoggle: (e) => {
      if (!e.target.open || ul.childElementCount) return;
      ul.replaceChildren(h('li', 'Loading the passages.'));
      passagesOf(w.id).then((p) => ul.replaceChildren(...p[t.idea].map(passage)),
        () => ul.replaceChildren(h('li', 'The passages did not load. Close this and open it again to retry.')));
    } }, h('summary', h('span', t.found.length ? `Found in the text: ${t.found.join('; ')}` : 'Found in the text')), ul);
  }
  const cited = t.loci ? `${t.found ? 'Also cited, not checked: ' : 'Cited from memory: '}${t.loci}.` : null;
  return [list, cited || extra ? h('p.loci', cited, extra) : null];
}

export const weightDots = (n) => h('span.weight', { title: ['', 'A passage people cite', 'A substantial treatment', 'An organizing theme of the book'][n], role: 'img', 'aria-label': `Weight ${n} of 3` },
  [1, 2, 3].map((i) => h('i' + (i <= n ? '.on' : ''))));

export function replyLine(verbType, target, note, { incoming = false } = {}) {
  const by = byline(target);
  const Verb = LINK_VERB[verbType][0].toUpperCase() + LINK_VERB[verbType].slice(1);
  return h('p.reply', h('i.linekey.' + verbType),
    h('span', incoming ? null : [h('span.verb', Verb), ' '], h('a.title-i', { href: `#work-${target.id}` }, workLabel(target)), by ? ` (${by})` : '', incoming ? [' ', h('span.verb', `${LINK_VERB[verbType]} it`)] : null, '. ', note));
}

/**
 * One entry of the index. On an idea's page it is headed by the book; on a book's page by the idea.
 * `answeredBy` lists later entries that reply to this one.
 */
export function entryCard(t, { headedBy = 'work', answeredBy = [] } = {}) {
  const w = db.work.get(t.work), idea = db.idea.get(t.idea), live = activeIds();
  const picked = state.pick.includes(w.id);
  const out = t.links.filter((l) => live.has(l.to));
  return h('article.entry' + (headedBy === 'idea' ? '.for-work' : ''), { id: headedBy === 'work' ? `e-${w.id}` : `e-${idea.id}` },
    headedBy === 'work'
      ? h('div.when', h('span', yearOf(w)), h('span.kindline', { title: KINDS[w.kind] }, h('i.sw.' + w.kind), weightDots(t.weight)))
      : h('div.when', h('a.idea-name', { href: `#idea-${idea.id}` }, idea.name), weightDots(t.weight)),
    h('div.body',
      headedBy === 'work' ? h('p.src', h('a.title-i', { href: `#work-${w.id}` }, w.title), `, ${authorShort(w)}`) : null,
      h('p.stance', t.stance),
      h('p.note', t.note),
      t.strands.length ? h('div.tags', t.strands.map((st) => h('span.tag', idea.strand.get(st)?.label ?? st))) : null,
      t.terms.length ? h('div.specimens', t.terms.map((x) => specimen(x))) : null,
      places(t, headedBy === 'work' ? readIt(w) : null),
      headedBy === 'work' ? h('div.entry-actions',
        h('button.btn.quiet.tiny', { type: 'button', 'aria-pressed': String(picked), onclick: () => togglePick(w.id) },
          picked ? 'In the comparison' : 'Add to comparison')) : null),
    out.length || answeredBy.length ? h('div.replies',
      out.map((l) => replyLine(l.type, db.work.get(l.to), l.note)),
      answeredBy.map((a) => replyLine(a.type, db.work.get(a.from), a.note, { incoming: true }))) : null);
}
