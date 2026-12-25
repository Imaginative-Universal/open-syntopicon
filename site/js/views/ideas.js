// Ideas: the index of ideas, and for each one a trace of how the positions taken on it
// begin, persist, change and fall silent from book to book.

import { h, s, fold, year, yearOf, plural, ERAS, eraOf, LINK_VERB, LINK_GLOSS, timeAxis, yearTicks, tip, debounce, reducedMotion } from '../util.js';
import { db, activeIds, only1952, setIndex, entriesOfIdea, ideaCount, termsOfIdea, langRank, langName, authorShort, cite } from '../store.js';
import { dropdown, segmented, field } from '../controls.js';
import { entryCard } from '../parts.js';

const FAMILIES = [
  ['being', 'Being and nature'], ['knowing', 'Knowing and speaking'], ['sciences', 'The sciences'],
  ['human', 'The human being'], ['ethics', 'The good life'], ['polis', 'The city'],
  ['sacred', 'The sacred'], ['arts', 'The arts'],
];
const ui = { q: '', order: 'family', strand: null, idea: null };

export function mount(root, param) {
  return param ? trace(root, param) : index(root);
}

// ---------- the index of ideas ----------

function index(root) {
  const body = h('div.sheet');
  const search = h('input', { type: 'search', id: 'idea-filter', placeholder: 'Justice, dao, Geist…', value: ui.q, autocomplete: 'off' });
  search.addEventListener('input', () => { ui.q = search.value; draw(); });
  const seg = segmented('Order', [['family', 'By family'], ['az', 'A to Z'], ['count', 'Most discussed']], ui.order, (v) => { ui.order = v; draw(); });

  const row = (i, max) => {
    const n = ideaCount(i.id);
    return h('a.idea-row' + (n ? '' : '.none'), { href: `#idea-${i.id}` },
      h('span.nm', i.name, i.adler ? null : h('sup', { title: 'Added to Adler’s 102' }, '+')),
      h('span.bar', { 'aria-hidden': 'true' }, h('i', { style: { width: `${max ? (n / max) * 100 : 0}%` } })),
      h('span.ct', { title: plural(n, 'book') }, n));
  };

  function draw() {
    const q = fold(ui.q.trim());
    const termHit = (i) => termsOfIdea(i.id).some((t) => t.key.includes(q));
    const list = db.ideas.filter((i) => !q || fold(`${i.name} ${i.gloss}`).includes(q) || termHit(i));
    const max = Math.max(1, ...db.ideas.map((i) => ideaCount(i.id)));
    if (!list.length) {
      body.replaceChildren(h('div.empty', h('h2', 'No idea matches that'), h('p', 'Try a shorter word, or look it up under Terms, which searches Greek, Latin, Sanskrit, Chinese and the other original languages.')));
      return;
    }
    if (ui.order === 'family') {
      body.replaceChildren(h('div.idea-index', FAMILIES.map(([id, name]) => {
        const mine = list.filter((i) => i.family === id).sort((a, b) => a.name.localeCompare(b.name));
        return mine.length ? h('section.family', h('h2', name), mine.map((i) => row(i, max))) : null;
      })));
    } else {
      const sorted = [...list].sort(ui.order === 'az' ? (a, b) => a.name.localeCompare(b.name) : (a, b) => ideaCount(b.id) - ideaCount(a.id) || a.name.localeCompare(b.name));
      body.replaceChildren(h('div.idea-index', h('section.family', { style: { 'break-inside': 'auto' } }, sorted.map((i) => row(i, max)))));
    }
  }
  draw();

  const added = db.all.ideas.filter((i) => !i.adler).length;
  root.append(h('div.view',
    h('section.lede',
      h('h1', 'The ideas'),
      h('p', `${only1952() ? `Adler’s 102 Great Ideas. The expanded index has ${added} more.` : `Adler’s 102 Great Ideas, and ${added} more needed for the books added since, marked +.`} Each bar counts the books in the current canon that treat the idea. Open an idea to see how it was treated over time.`)),
    h('div.controls',
      h('label.ctl', { for: 'idea-filter' }, h('span', 'Find an idea, in English or its own language'), search),
      field('Order', seg)),
    body));
  return () => {};
}

// ---------- one idea through time ----------

const OTHER = 'none';
const onRow = (t, strand) => !!t && (strand === OTHER ? !t.strands.length : t.strands.includes(strand));

function trace(root, id) {
  const idea = db.idea.get(id);
  if (!idea) {
    root.append(h('div.empty', h('h2', 'No such idea in the index'), h('p', h('a', { href: '#ideas' }, 'See all the ideas'))));
    return () => {};
  }
  if (ui.idea !== id) { ui.idea = id; ui.strand = null; }
  const yr = (t) => db.work.get(t.work).year;
  const entries = [...entriesOfIdea(id)].sort((a, b) => yr(a) - yr(b));
  const live = activeIds();
  const view = h('div.view');
  root.append(view);

  // header
  const sorted = (idea.adler ? [...db.ideas] : [...db.all.ideas]).sort((a, b) => a.name.localeCompare(b.name));
  const at = sorted.indexOf(idea), prev = sorted[at - 1], next = sorted[at + 1];
  const jump = dropdown({ id: 'idea-jump', label: 'Go to another idea', search: 'Type an idea', value: id, none: '',
    options: sorted.map((i) => ({ value: i.id, text: i.name, count: ideaCount(i.id) })), onchange: (v) => { location.hash = v ? `idea-${v}` : 'ideas'; } });
  const first = entries[0] && db.work.get(entries[0].work), last = entries.at(-1) && db.work.get(entries.at(-1).work);
  view.append(h('section.trace-head',
    h('div.trace-nav',
      h('a', { href: '#ideas' }, 'All ideas'),
      prev ? h('a', { href: `#idea-${prev.id}`, title: 'Previous idea' }, `Previous: ${prev.name}`) : null,
      jump,
      next ? h('a', { href: `#idea-${next.id}`, title: 'Next idea' }, `Next: ${next.name}`) : null),
    h('h1', idea.name),
    h('p.gloss', idea.gloss),
    h('p.muted', entries.length
      ? [`${plural(entries.length, 'book')} in the current canon ${entries.length === 1 ? 'takes' : 'take'} it up`,
        entries.length > 1 ? `, from ${cite(first)} (${yearOf(first)}) to ${cite(last)} (${yearOf(last)}).` : '.',
        idea.adler ? ' One of Adler’s 102.' : ' Not among Adler’s 102; added here.']
      : (idea.adler ? 'One of Adler’s 102.' : 'Not among Adler’s 102; added here.'))));

  // the words for it
  const terms = termsOfIdea(id).sort((a, b) => langRank(a.lang) - langRank(b.lang) || a.translit.localeCompare(b.translit));
  const account = h('div.account');
  const words = terms.length ? h('section.words.sheet',
      h('h2', 'Terms for this idea in the original languages'),
      terms.map((t) => h('a', { href: `#term-${t.id}`, title: t.gloss },
        h('span.native', { lang: t.lang, dir: 'auto' }, t.term),
        h('span.translit', t.translit),
        h('span.lang', langName(t.lang))))) : null;

  if (!entries.length && only1952()) {
    if (words) account.append(words);
    const n = db.all.treatments.filter((t) => t.idea === id).length;
    view.append(h('div.empty',
      h('h2', idea.adler ? 'No book of the 1952 set takes this up' : 'Not in the 1952 Syntopicon'),
      h('p', `The expanded index has ${plural(n, 'entry', 'entries')} under ${idea.name}.`),
      h('button.btn', { type: 'button', onclick: () => setIndex('all') }, 'Show the expanded index')), account);
    return () => {};
  }
  if (!entries.length) {
    if (words) account.append(words);
    view.append(h('div.empty',
      h('h2', 'No book in the current canon takes this up'),
      h('p', `The whole index has ${plural((db.byIdea.get(id) ?? []).length, 'entry', 'entries')} under ${idea.name}. Switch more reading lists on in the bar above to see them.`)), account);
    return () => {};
  }

  // the course of the argument, if an account was written for this idea
  const arc = db.arc.get(id);
  const allTurns = arc?.turns ?? [];
  const turns = allTurns.filter((t) => !t.works.length || t.works.some((w) => live.has(w)));
  if (turns.length) {
    const hidden = allTurns.length - turns.length;
    account.append(h('section.arc',
      h('h2', 'How the argument developed'),
      turns.map((t) => {
        const cited = t.works.filter((w) => live.has(w));
        return h('p', t.text, cited.length ? h('span.cites', cited.map((w, i) => [i ? ', ' : '',
          h('a', { href: `#work-${w}`, onclick: (e) => { if (db.entry.has(`${w}|${id}`)) { e.preventDefault(); goTo(w); } } }, cite(db.work.get(w)))])) : null);
      }),
      hidden ? h('p.small.muted', `${hidden === 1 ? 'One stage is' : `${hidden} stages are`} hidden because the books ${hidden === 1 ? 'it cites' : 'they cite'} are outside the current canon.`) : null));
  }
  if (words) account.append(words);

  // strands
  const lanes = idea.strands.map((st) => {
    const items = entries.filter((t) => t.strands.includes(st.id));
    return items.length ? { st, items, first: items[0], last: items.at(-1), span: yr(items.at(-1)) - yr(items[0]) } : null;
  }).filter(Boolean).sort((a, b) => yr(a.first) - yr(b.first) || b.items.length - a.items.length);
  // entries that fit none of the listed positions still get a row
  const loose = entries.filter((t) => !t.strands.length);
  if (loose.length) lanes.push({ st: { id: OTHER, label: 'None of these positions' }, items: loose, first: loose[0], last: loose.at(-1), span: 0 });
  if (ui.strand && !lanes.some((l) => l.st.id === ui.strand)) ui.strand = null;

  const links = [];
  for (const t of entries) for (const l of t.links) {
    if (live.has(l.to)) links.push({ from: t.work, to: l.to, type: l.type, note: l.note, anchored: !!db.entry.get(`${l.to}|${id}`), weight: t.weight });
  }
  const answered = new Map();
  for (const l of links) { if (!answered.has(l.to)) answered.set(l.to, []); answered.get(l.to).push(l); }

  const chartBox = h('div.strand-chart');
  const listBox = h('div.stack.wide');
  const typesUsed = ['develops', 'transforms', 'rejects', 'parallels'].filter((t) => links.some((l) => l.anchored && l.type === t));

  view.append(h('section.figure.sheet',
    h('div.figure-head',
      h('h2', 'Positions through time'),
      h('p', 'Each row is a position on the idea and each dot is a book that holds it. A row that runs for centuries is a tradition. Select a row to see only the books on that row.')),
    chartBox,
    h('div.legend',
      typesUsed.map((t) => h('span.key', h('i.linekey.' + t), `${LINK_VERB[t]}: ${LINK_GLOSS[t]}`)),
      h('span.key', h('span.weight', { 'aria-hidden': 'true' }, h('i.on'), h('i.on'), h('i.on')), 'Larger dots where the idea is central to the book'))));

  view.append(account, insights(idea, entries, lanes.filter((l) => l.st.id !== OTHER), links, yr));
  view.append(listBox);

  function goTo(workId) {
    if (ui.strand && !onRow(db.entry.get(`${workId}|${id}`), ui.strand)) { ui.strand = null; drawChart(); drawList(); }
    const el = document.getElementById(`e-${workId}`);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
    el.classList.add('flash');
    setTimeout(() => el.classList.remove('flash'), 1800);
  }
  function setStrand(sid) { ui.strand = ui.strand === sid ? null : sid; drawChart(); drawList(); }

  // ----- the chart -----
  function drawChart() {
    const W = Math.max(560, Math.floor(chartBox.clientWidth) || 960);
    const labelW = W < 760 ? 176 : 290, x0 = labelW + 18, x1 = W - 58;
    const works = [...new Set(entries.map((t) => t.work))].map((w) => db.work.get(w));
    const axis = timeAxis(works, (w) => w.year, x0, x1, 0.62);
    const X = (workId) => axis.x(db.work.get(workId));
    const arcs = links.filter((l) => l.anchored);
    const top = 34, bandH = arcs.length ? 84 : 0, laneH = 36, barH = 22;
    const lanesTop = top + bandH + 14, axisY = lanesTop + lanes.length * laneH + 6, H = axisY + 30;
    const maxChars = Math.floor((labelW - 12) / 6.9);
    const clip = (str) => (str.length > maxChars ? str.slice(0, maxChars - 1).trimEnd() + '…' : str);

    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img',
      'aria-label': `${idea.name}: ${plural(lanes.length, 'position')} across ${plural(entries.length, 'book')}. The same record follows as text below.` });
    const dots = [], arcEls = [];
    const light = (ids) => {
      for (const d of dots) { d.el.classList.toggle('hot', !!ids && ids.has(d.w)); d.el.classList.toggle('dim', !!ids && !ids.has(d.w)); }
      for (const a of arcEls) a.el.classList.toggle('dim', !!ids && !(ids.has(a.l.from) && ids.has(a.l.to)));
    };
    const rest = () => {
      tip.hide();
      point(null);
      for (const d of dots) { d.el.classList.toggle('on', d.strand === ui.strand); d.el.classList.remove('hot'); d.el.classList.toggle('dim', !!ui.strand && d.strand !== ui.strand); }
      for (const a of arcEls) a.el.classList.toggle('dim', !!ui.strand);
    };

    // the ages, as columns behind everything, named where the name fits
    const left = x0 - 16, right = x1 + 16;
    const [from, to] = axis.domain;
    let edge = left;
    ERAS.filter((e, i) => e.to > from && (i === 0 || ERAS[i - 1].to <= to)).forEach((era, i, all) => {
      const end = i === all.length - 1 ? right : axis.at(era.to), w = end - edge;
      svg.append(s('rect.age', { class: i % 2 ? 'odd' : null, x: edge, y: 0, width: Math.max(0, w), height: axisY, rx: 10 }));
      const name = [era.name, { nineteenth: '19th century', ancient: 'Ancient', medieval: 'Medieval' }[era.id]].find((n) => n && n.length * 6.1 + 14 < w);
      if (name) svg.append(s('text.age-name', { x: edge + 10, y: 20 }, name));
      edge = end;
    });
    for (const t of yearTicks(axis, 62)) {
      svg.append(s('line.gridline', { x1: t.x, x2: t.x, y1: axisY - 5, y2: axisY }),
        s('text', { x: t.x, y: axisY + 20, 'text-anchor': 'middle', class: 'strand-count' }, year(t.y)));
    }
    // a line down through every row where the book under the pointer appears
    const guide = s('line.guide', { y1: top, y2: axisY, x1: 0, x2: 0, visibility: 'hidden' });
    const point = (w) => { if (w) { guide.setAttribute('x1', X(w)); guide.setAttribute('x2', X(w)); } guide.setAttribute('visibility', w ? 'visible' : 'hidden'); };

    // replies
    if (arcs.length) {
      const y0 = top + bandH;
      svg.append(s('text.band-label', { x: labelW - 12, y: y0 - 4, 'text-anchor': 'end' }, 'Direct replies'));
      for (const l of [...arcs].sort((a, b) => Math.abs(X(b.from) - X(b.to)) - Math.abs(X(a.from) - X(a.to)))) {
        const a = X(l.to), b = X(l.from), dx = Math.max(2, b - a);
        const d = `M${a},${y0} A${dx / 2},${Math.min(bandH - 8, 12 + dx * 0.2)} 0 0 1 ${b},${y0}`;
        const el = s('path.arc-link.' + l.type, { d });
        const from = db.work.get(l.from), to = db.work.get(l.to);
        const hit = s('path.arc-hit', { d });
        hit.addEventListener('pointerenter', (e) => {
          light(new Set([l.from, l.to]));
          tip.show(e, h('p', h('strong', `${cite(from)} ${LINK_VERB[l.type]} ${cite(to)}`)), h('p.dimmer', l.note));
        });
        hit.addEventListener('pointermove', (e) => tip.move(e));
        hit.addEventListener('pointerleave', rest);
        hit.addEventListener('click', () => goTo(l.from));
        arcEls.push({ el, l });
        svg.append(el, hit);
      }
    }

    // lanes
    svg.append(s('text.band-label', { x: x1 + 36, y: lanesTop - 8, 'text-anchor': 'middle' }, 'Books'));
    lanes.forEach((lane, i) => {
      const y = lanesTop + i * laneH + laneH / 2;
      const on = ui.strand === lane.st.id;
      const label = s('text.strand-label', { x: labelW - 12, y: y + 5, 'text-anchor': 'end', tabindex: 0, role: 'button', 'aria-pressed': String(on),
        style: `cursor: pointer` }, s('title', `${lane.st.label}. Select to follow this position alone.`), clip(lane.st.label));
      label.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setStrand(lane.st.id); } });
      const row = s('g.row', { class: on ? 'on' : ui.strand ? 'dim' : null },
        s('rect.row-hit', { x: 0, y: y - laneH / 2 + 1, width: W, height: laneH - 2, rx: 10 }), label,
        lane.st.id === OTHER ? null : s('rect.span', { x: X(lane.first.work) - barH / 2, y: y - barH / 2, width: X(lane.last.work) - X(lane.first.work) + barH, height: barH, rx: barH / 2 }),
        s('text.strand-count', { x: x1 + 36, y: y + 4.5, 'text-anchor': 'middle' }, lane.items.length));
      row.addEventListener('click', () => setStrand(lane.st.id));
      svg.append(row);
      for (const t of lane.items) {
        const w = db.work.get(t.work), cx = axis.x(w);
        const el = s('circle.sdot', { cx, cy: y, r: [0, 3.8, 5.2, 7][t.weight] });
        dots.push({ el, w: w.id, strand: lane.st.id });
        svg.append(el);
      }
    });
    svg.append(guide);
    // generous hit targets on top of everything
    lanes.forEach((lane, i) => {
      const y = lanesTop + i * laneH + laneH / 2;
      for (const t of lane.items) {
        const w = db.work.get(t.work);
        const hit = s('circle', { cx: axis.x(w), cy: y, r: 13, fill: 'transparent', style: 'cursor: pointer' });
        hit.addEventListener('pointerenter', (e) => {
          light(new Set([w.id]));
          point(w.id);
          tip.show(e, h('p', h('strong.title-i', w.title)), h('p.dimmer', `${authorShort(w)}, ${yearOf(w)}`), h('p', t.stance));
        });
        hit.addEventListener('pointermove', (e) => tip.move(e));
        hit.addEventListener('pointerleave', rest);
        hit.addEventListener('click', () => goTo(w.id));
        svg.append(hit);
      }
    });
    chartBox.replaceChildren(svg);
    rest();
  }

  // ----- the record -----
  function drawList() {
    const lane = ui.strand && lanes.find((l) => l.st.id === ui.strand);
    const shown = lane ? lane.items : entries;
    const head = h('div.stack',
      h('h2', lane?.st.id === OTHER ? 'Books that hold none of the listed positions' : lane ? `One tradition: ${lane.st.label}` : 'Entries, book by book'),
      lane
        ? h('p.muted', `${plural(shown.length, 'book')}${lane.span ? ` over ${lane.span.toLocaleString()} years` : ''}. `,
          h('button.linkish', { type: 'button', onclick: () => setStrand(lane.st.id) }, `Show all ${entries.length} books`))
        : h('p.muted', 'Oldest first. Each entry gives the book’s position in a line, then how it argues it, the words it uses, and what it answers.'));
    const eras = ERAS.map((era) => {
      const mine = shown.filter((t) => eraOf(yr(t)) === era);
      return mine.length ? h('section.era',
        h('h2', era.name, ' ', h('span.count', plural(mine.length, 'book'))),
        mine.map((t) => entryCard(t, { headedBy: 'work', answeredBy: answered.get(t.work) ?? [] }))) : null;
    });
    listBox.replaceChildren(head, ...eras.filter(Boolean));
  }

  drawChart();
  drawList();
  let lastW = chartBox.clientWidth;
  const ro = new ResizeObserver(debounce(() => { if (Math.abs(chartBox.clientWidth - lastW) > 4) { lastW = chartBox.clientWidth; drawChart(); } }, 120));
  ro.observe(chartBox);
  return Object.assign(() => { ro.disconnect(); tip.hide(); }, { onPick: drawList });
}

// ---------- what the pattern shows ----------

function insights(idea, entries, lanes, links, yr) {
  const firstYear = yr(entries[0]), lastYear = yr(entries.at(-1));
  const W = (t) => db.work.get(t.work);
  const lived = lanes.filter((l) => l.items.length >= 2 && l.span > 0).sort((a, b) => b.span - a.span).slice(0, 3);
  const fresh = lanes.filter((l) => yr(l.first) > firstYear).sort((a, b) => yr(b.first) - yr(a.first)).slice(0, 3);
  const quiet = lanes.filter((l) => lastYear - yr(l.last) >= 150).sort((a, b) => yr(a.last) - yr(b.last)).slice(0, 3);
  const turns = links.filter((l) => l.type === 'rejects' || l.type === 'transforms')
    .sort((a, b) => b.weight - a.weight || (b.anchored ? 1 : 0) - (a.anchored ? 1 : 0)).slice(0, 4)
    .sort((a, b) => db.work.get(a.from).year - db.work.get(b.from).year);
  const col = (title, items, none) => h('section.insight', h('h3', title),
    items.length ? h('ul', items) : h('p.muted', none));
  return h('section.insights',
    col('Positions held longest', lived.map((l) => h('li', h('span.what', l.st.label),
      h('span.when', `${cite(W(l.first))} to ${cite(W(l.last))}: ${l.span.toLocaleString()} years, ${plural(l.items.length, 'book')}`))),
      'No position here recurs across more than one book in the current canon.'),
    col('Positions that appear later', fresh.map((l) => h('li', h('span.what', l.st.label),
      h('span.when', `first in ${cite(W(l.first))}, ${yearOf(W(l.first))}`))),
      'Every position here is already present in the earliest book.'),
    col('Positions that drop out', quiet.map((l) => h('li', h('span.what', l.st.label),
      h('span.when', `last indexed in ${cite(W(l.last))}, ${yearOf(W(l.last))}`))),
      'Every position is still held within 150 years of the latest book.'),
    col('Changes and rejections', turns.map((l) => h('li',
      h('span.what', `${cite(db.work.get(l.from))} ${LINK_VERB[l.type]} ${cite(db.work.get(l.to))}`),
      h('span.when', l.note))),
      'No book in the current canon is recorded as rejecting or transforming an earlier one on this idea.'));
}
