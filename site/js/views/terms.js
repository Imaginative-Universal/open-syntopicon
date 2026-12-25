// Terms: the words the books actually use, in their own scripts, each tied to the ideas
// it was filed under and the books that turn on it.

import { h, fold, plural, reducedMotion } from '../util.js';
import { db, activeIds, LANG_ORDER, langRank, langName, workLabel } from '../store.js';
import { specimen } from '../parts.js';

const ui = { q: '', lang: 'all' };

export function mount(root, param) {
  const target = param && db.term.get(param);
  if (target) { ui.q = ''; ui.lang = 'all'; }
  const live = activeIds();
  const body = h('div.terms-layout');

  const search = h('input', { type: 'search', id: 'term-filter', placeholder: 'logos, λόγος, dharma, 道, Geist…', value: ui.q, autocomplete: 'off', spellcheck: 'false' });
  search.addEventListener('input', () => { ui.q = search.value; draw(); });
  const langs = [...new Set(db.lexicon.map((t) => t.lang))].sort((a, b) => langRank(a) - langRank(b));
  const pickLang = h('select', { id: 'term-lang' },
    h('option', { value: 'all' }, 'Every language'),
    langs.map((l) => h('option', { value: l, selected: ui.lang === l }, `${langName(l)} (${db.lexicon.filter((t) => t.lang === l).length})`)));
  pickLang.addEventListener('change', () => { ui.lang = pickLang.value; draw(); });

  const uses = (t) => (db.byTerm.get(t.id) ?? []).filter((e) => live.has(e.work));

  function card(t) {
    const used = uses(t);
    // the same idea in other tongues: one word per language, nearest languages first
    const seen = new Set([t.lang]);
    const kin = [];
    for (const idea of t.ideas) for (const o of db.lexicon) {
      if (o === t || seen.has(o.lang) || !o.ideas.includes(idea)) continue;
      seen.add(o.lang); kin.push(o);
    }
    kin.sort((a, b) => langRank(a.lang) - langRank(b.lang));
    return h('article.term', { id: `t-${t.id}` },
      h('div.head',
        h('span.native', { lang: t.lang, dir: 'auto' }, t.term),
        t.translit ? h('span.translit', t.translit) : null),
      h('p.gloss', t.gloss),
      h('p.where', h('span', 'Filed under'),
        t.ideas.map((i) => db.idea.get(i)).filter(Boolean).map((i) => h('a', { href: `#idea-${i.id}` }, i.name))),
      kin.length ? h('p.where', h('span', 'Compare'), kin.slice(0, 6).map((o) => specimen(o.id))) : null,
      used.length
        ? h('details', target === t ? { open: true } : null,
          h('summary', `Used in ${plural(used.length, 'entry', 'entries')} in ${plural(new Set(used.map((e) => e.work)).size, 'book')}`),
          h('ul', used.map((e) => {
            const w = db.work.get(e.work), idea = db.idea.get(e.idea);
            return h('li', h('a.title-i', { href: `#work-${w.id}` }, workLabel(w)), ' on ',
              h('a', { href: `#idea-${idea.id}` }, idea.name), `: ${e.stance}`);
          })))
        : h('p.small.muted', 'No book in the current canon is indexed with this word.'));
  }

  function draw() {
    const q = fold(ui.q.trim());
    const list = db.lexicon.filter((t) => (ui.lang === 'all' || t.lang === ui.lang)
      && (!q || t.key.includes(q) || t.ideas.some((i) => fold(db.idea.get(i)?.name ?? '').includes(q))));
    if (!list.length) {
      body.replaceChildren(h('div.empty', h('h2', 'No word matches that'),
        h('p', 'Search works in the original script or in Latin letters without accents: “arete” finds ἀρετή, “ren” finds 仁. You can also type an English idea such as “justice” to see every word filed under it.')));
      return;
    }
    const groups = LANG_ORDER.filter((l) => list.some((t) => t.lang === l)).map((l) => {
      const mine = list.filter((t) => t.lang === l).sort((a, b) => (a.translit || a.term).localeCompare(b.translit || b.term));
      return h('section.lang-group',
        h('h2', langName(l), h('span.small.muted', { style: { 'font-style': 'normal', 'font-family': 'var(--font-body)' } }, `  ${plural(mine.length, 'word')}`)),
        h('div.term-grid', mine.map(card)));
    });
    body.replaceChildren(...groups);
  }
  draw();

  const cited = db.lexicon.filter((t) => uses(t).length).length;
  root.append(h('div.view',
    h('section.lede',
      h('h1', 'Terms in the original languages'),
      h('p', 'The 1952 index was built from English translations, so ἀρετή, virtus, virtù and 德 were all filed under “Virtue”. Here each word is listed in its own script with its meaning, the ideas it is filed under and the books that use it.'),
      h('p', `${plural(db.lexicon.length, 'word')} in ${plural(langs.length, 'language')}. ${cited} of them are cited by books in the current canon.`)),
    h('div.controls',
      h('label.ctl', { for: 'term-filter' }, h('span', 'Find a word, in any script'), search),
      h('label.ctl', { for: 'term-lang' }, h('span', 'Language'), pickLang)),
    body));

  let timer = null;
  if (target) {
    timer = setTimeout(() => {
      const el = document.getElementById(`t-${target.id}`);
      if (!el) return;
      el.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
      el.classList.add('flash');
      timer = setTimeout(() => el.classList.remove('flash'), 2400);
    }, 60);
  } else if (param) {
    body.prepend(h('div.empty', h('h2', 'That word is not in the index'), h('p', 'All the words are listed below.')));
  }
  return () => clearTimeout(timer);
}
