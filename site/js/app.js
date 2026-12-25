// Boot, routing, the canon bar and the comparison tray.

import { h, $, fill, plural, tip } from './util.js';
import { db, load, state, subscribe, toggleCanon, setCanons, activeWorks, handEdits, clearHandEdits, togglePick, setPick, workLabel } from './store.js';
import { slider } from './controls.js';
import * as map from './views/map.js';
import * as compare from './views/compare.js';
import * as ideas from './views/ideas.js';
import * as terms from './views/terms.js';
import * as books from './views/books.js';
import * as about from './views/about.js';

const VIEWS = { map, compare, ideas, terms, books, about };
const main = $('#main');
let current = { name: null, param: null, cleanup: null };

function route() {
  const hash = decodeURIComponent(location.hash.replace(/^#/, ''));
  if (!hash) return { name: 'map', param: null };
  if (VIEWS[hash]) return { name: hash, param: null };
  const m = hash.match(/^(idea|term|work)-(.+)$/);
  if (m) return { name: { idea: 'ideas', term: 'terms', work: 'books' }[m[1]], param: m[2] };
  return { name: 'map', param: null };
}

function show({ keepScroll = false } = {}) {
  const { name, param } = route();
  const y = scrollY;
  current.cleanup?.();
  tip.hide();
  main.replaceChildren();
  current = { name, param, cleanup: null };
  try {
    current.cleanup = VIEWS[name].mount(main, param) ?? null;
  } catch (err) {
    console.error(err);
    main.append(h('div.empty', h('h2', 'This view could not be drawn'), h('p', String(err.message ?? err))));
  }
  for (const a of document.querySelectorAll('.views a')) {
    if (a.dataset.view === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  placeTab();
  drawTray();
  if (keepScroll) scrollTo(0, y); else scrollTo(0, 0);
}

const placeTab = slider($('.views'), () => $('.views [aria-current]'));

// ---------- canon bar ----------

function drawCanonBar() {
  const bar = $('#canonbar');
  const counts = new Map(db.canons.map((c) => [c.id, 0]));
  for (const w of db.works) for (const c of w.canons) counts.set(c, (counts.get(c) ?? 0) + 1);
  const edits = handEdits();
  const total = () => [h('strong', activeWorks().length), ` of ${db.works.length} books`];
  const actions = () => [
    edits ? h('span', `${plural(edits, 'book')} changed by hand, `, h('button.linkish', { type: 'button', onclick: clearHandEdits }, 'undo')) : null,
    h('button', { type: 'button', onclick: () => setCanons(db.canons.map((c) => c.id)) }, 'All lists'),
    h('button', { type: 'button', onclick: () => setCanons(['g1']) }, 'Only 1952'),
    h('a', { href: '#books' }, 'Choose book by book'),
  ];
  fill($('#canon-actions'), h('p.canon-count', total()), actions());
  // On a narrow screen the lists fold behind one line; `open` survives a redraw.
  const toggle = h('button.canon-toggle', { type: 'button', 'aria-expanded': String(bar.classList.contains('open')), 'aria-controls': 'canon-lists',
    onclick: () => toggle.setAttribute('aria-expanded', String(bar.classList.toggle('open'))) }, h('b', total()), h('span', 'Reading lists'));
  const held = document.activeElement?.closest?.('.list-chip')?.dataset.list;
  bar.replaceChildren(
    toggle,
    h('div.canon-lists', { role: 'group', id: 'canon-lists', 'aria-label': 'Reading lists' },
      db.canons.map((c) => h('button.list-chip', {
        type: 'button', role: 'checkbox', 'aria-checked': String(state.canons.has(c.id)), 'data-list': c.id, title: `${c.long}. ${c.note}`,
        onclick: () => toggleCanon(c.id),
      }, c.name, h('span.n', counts.get(c.id))))),
    h('div.canon-actions', actions()),
  );
  if (held) bar.querySelector(`[data-list="${held}"]`)?.focus({ preventScroll: true });
}

// ---------- comparison tray ----------

function drawTray() {
  const tray = $('#tray');
  const picks = state.pick.map((id) => db.work.get(id)).filter(Boolean);
  if (!picks.length || current.name === 'compare') { tray.hidden = true; return; }
  tray.hidden = false;
  fill(tray,
    h('span.tray-label', 'To compare'),
    picks.map((w) => h('span.pick', workLabel(w),
      h('button', { type: 'button', 'aria-label': `Remove ${w.title}`, onclick: () => togglePick(w.id) }, '×'))),
    picks.length >= 2
      ? h('a.go', { href: '#compare' }, `Compare ${picks.length} books`)
      : h('span', 'Pick one more'),
    h('button', { type: 'button', onclick: () => setPick([]) }, 'Clear'),
  );
}

// ---------- boot ----------

$('.skip').addEventListener('click', (e) => { e.preventDefault(); main.focus(); main.scrollIntoView(); });

load().then(() => {
  drawCanonBar();
  show();
  addEventListener('hashchange', () => show());
  subscribe((what) => {
    if (what === 'canon') { drawCanonBar(); show({ keepScroll: true }); }
    if (what === 'pick') { drawTray(); current.cleanup?.onPick?.(); }
  });
}).catch((err) => {
  console.error(err);
  main.replaceChildren(h('div.empty', h('h2', 'The index did not load'), h('p', String(err.message ?? err)), h('p', 'Reload the page to try again.')));
});
