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

export const weightDots = (n) => h('span.weight', { title: ['', 'A passage people cite', 'A substantial treatment', 'An organizing theme of the book'][n], role: 'img', 'aria-label': `Weight ${n} of 3` },
  [1, 2, 3].map((i) => h('i' + (i <= n ? '.on' : ''))));

export function replyLine(verbType, target, note, { incoming = false } = {}) {
  const by = byline(target);
  return h('p.reply',
    h('span.verb', h('i.linekey.' + verbType), incoming ? `${LINK_VERB[verbType]} it` : LINK_VERB[verbType]),
    h('span', h('a.title-i', { href: `#work-${target.id}` }, workLabel(target)), by ? ` (${by}). ` : '. ', note));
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
      t.loci ? h('p.loci', t.loci) : null,
      out.length || answeredBy.length ? h('div.replies',
        out.map((l) => replyLine(l.type, db.work.get(l.to), l.note)),
        answeredBy.map((a) => replyLine(a.type, db.work.get(a.from), a.note, { incoming: true }))) : null,
      headedBy === 'work' ? h('div.entry-actions',
        h('button.btn.quiet.tiny', { type: 'button', 'aria-pressed': String(picked), onclick: () => togglePick(w.id) },
          picked ? 'In the comparison' : 'Add to comparison')) : null));
}
