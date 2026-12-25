// The map: the books of the canon and the ideas that join them, as a turning cloud of words,
// as a flat map of books, or along a line of time.

/* global d3 */
import { h, s, fill, tip, markPath, yearOf, plural, listing, KINDS, timeAxis, yearTicks, reducedMotion, debounce, LINK_GLOSS } from '../util.js';
import { db, state, activeWorks, affinities, replies, repliesFrom, repliesTo, kinOf, pairOf, entriesOfWork, entriesOfIdea,
  ideaCount, togglePick, setPick, dominantType, workLabel, authorShort, langName } from '../store.js';
import { segmented, dropdown, field } from '../controls.js';
import { createCloud } from './cloud.js';

// What the reader has set, kept while they move between views.
const ui = { layout: 'cloud', words: 'english', connect: 'shared', k: 3, kr: 2, lens: '', focus: null, edge: null };
const lastPos = new Map();
const LANES = ['lit', 'phil', 'soc', 'sci'];

export function mount(root) {
  const works = activeWorks();
  const view = h('div.view');
  root.append(view);
  const intro = h('p');
  const drawIntro = () => {
    intro.textContent = ui.layout === 'cloud'
      ? 'Each word is an idea, larger when more books treat it. Each mark is a book, floating among its ideas. Choose either one to see what it is joined to.'
      : 'Each mark is a book. Its shape shows the kind of book and its size how many ideas it takes up. Lines join books that treat the same ideas.';
  };
  drawIntro();
  view.append(h('section.lede', h('h1', 'How the books connect through the ideas they share'), intro));

  if (!works.length) {
    view.append(h('div.empty', h('h2', 'No books included'), h('p', 'Turn on a reading list in the bar above to see the map.')));
    return null;
  }
  if (ui.focus && !works.some((w) => w.id === ui.focus)) ui.focus = null;
  if (ui.edge && !(works.some((w) => w.id === ui.edge[0]) && works.some((w) => w.id === ui.edge[1]))) ui.edge = null;
  if (ui.lens && ideaCount(ui.lens) < 1) ui.lens = '';

  // ---------- controls ----------
  const seg = (label, key, options) => field(label, segmented(label, options, ui[key], (value) => { ui[key] = value; ui.edge = null; redrawAll(); }));
  const range = (text, key) => {
    const says = () => `${text}: ${ui[key]}`;
    const name = h('span', says());
    const input = h('input', { type: 'range', id: key === 'k' ? 'links-per-book' : 'replies-per-book', min: 1, max: 6, step: 1, value: ui[key] });
    const paint = () => { name.textContent = says(); input.style.setProperty('--at', `${(input.value - 1) * 20}%`); };
    input.addEventListener('input', () => { ui[key] = +input.value; paint(); });
    input.addEventListener('change', () => layout(true));
    paint();
    return h('label.ctl', name, input);
  };

  const lens = dropdown({ id: 'lens', label: 'Highlight one idea', search: 'Type an idea', value: ui.lens,
    options: [{ value: '', text: 'All ideas' },
      ...[...db.ideas].sort((a, b) => a.name.localeCompare(b.name)).filter((i) => ideaCount(i.id) > 0)
        .map((i) => ({ value: i.id, text: i.name, count: ideaCount(i.id) }))],
    onchange: (v) => { ui.lens = v; ui.edge = null; if (cloud) ui.focus = null; layout(true); if (v) cloud?.show('idea', v); drawPanel(); } });
  const find = dropdown({ id: 'find', label: 'Find a book', search: 'Type a title or an author', value: ui.focus ?? '',
    options: [{ value: '', text: 'Any book' },
      ...[...works].sort((a, b) => a.title.localeCompare(b.title)).map((w) => ({ value: w.id, text: w.title, note: authorShort(w) }))],
    onchange: (v) => { ui.focus = v || null; ui.edge = null; refresh(); drawPanel(); if (v) center(v); } });

  // Built once and hidden when they do not apply, so a highlight can slide and focus is kept.
  const words = seg('Words in', 'words', [['english', 'English'], ['native', 'Original languages']]);
  const connect = seg('Join books that', 'connect', [['shared', 'Share ideas'], ['replies', 'Answer each other']]);
  const perBook = range('Lines per book', 'k'), perReply = range('Replies per book', 'kr');
  const controls = h('div.controls', seg('Arrange', 'layout', [['cloud', 'Cloud'], ['affinity', 'By affinity'], ['time', 'In time']]),
    words, connect, perBook, perReply, field('Highlight one idea', lens), field('Find a book', find));
  function drawControls() {
    lens.value = ui.lens;
    find.value = ui.focus ?? '';
    const flat = ui.layout !== 'cloud';
    words.hidden = flat;
    connect.hidden = !flat;
    perBook.hidden = !flat || ui.connect !== 'shared';
    perReply.hidden = !flat || ui.connect !== 'replies';
  }

  const legend = h('div.legend');
  function drawLegend() {
    fill(legend,
      Object.entries(KINDS).map(([k, name]) => h('span.key', h('i.sw.' + k), name)),
      ui.connect === 'replies' && ui.layout !== 'cloud' ? Object.keys(LINK_GLOSS).map((t) => h('span.key', h('i.linekey.' + t), `${t}: ${LINK_GLOSS[t]}`)) : null);
  }

  // ---------- chart ----------
  const svgEl = s('svg', { role: 'img', 'aria-label': `Map of ${works.length} books joined by the ideas they share. The Books view lists the same books as a table.` });
  const note = h('p.chart-note');
  const canvas = h('canvas', { tabindex: 0, role: 'img', 'aria-label': `Cloud of ${db.ideas.filter((i) => ideaCount(i.id)).length} ideas and ${works.length} books. Arrow keys turn it, plus and minus zoom. The Ideas and Books views list the same things as text.` });
  let cloud = null;
  const pause = h('button', { type: 'button', onclick: () => { cloud.pause(!cloud.paused); drawPause(); } });
  const drawPause = () => { pause.textContent = cloud?.paused ? 'Resume' : 'Pause'; pause.hidden = !cloud || cloud.still; };
  const chartEl = h('div.chart', svgEl, canvas,
    h('div.zoomers', pause,
      h('button', { type: 'button', 'aria-label': 'Zoom in', onclick: () => (cloud ? cloud.zoomBy(1.4) : zoomBy(1.4)) }, '+'),
      h('button', { type: 'button', 'aria-label': 'Zoom out', onclick: () => (cloud ? cloud.zoomBy(1 / 1.4) : zoomBy(1 / 1.4)) }, '−'),
      h('button', { type: 'button', 'aria-label': 'Fit the map to the frame', onclick: () => (cloud ? cloud.fit() : fit(true)) }, 'Fit')));
  const panel = h('aside.panel', { 'aria-live': 'polite' });
  view.append(h('div.sky.sheet', controls, chartEl, panel, h('div.chart-foot', legend, note)));

  const svg = d3.select(svgEl);
  const defs = svg.append('defs');
  for (const t of ['develops', 'transforms', 'rejects', 'parallels']) {
    defs.append('marker').attr('id', `arrow-${t}`).attr('viewBox', '0 0 8 8').attr('refX', 7).attr('refY', 4)
      .attr('markerUnits', 'userSpaceOnUse').attr('markerWidth', 9).attr('markerHeight', 9).attr('orient', 'auto')
      .append('path').attr('d', 'M0,0.8 L7.2,4 L0,7.2 Z').attr('class', `arrowhead ${t}`);
  }
  const axisG = svg.append('g').attr('class', 'axis');
  const edgeG = svg.append('g');
  const nodeG = svg.append('g');
  const labelG = svg.append('g');  // names sit above every dot so none is painted over

  const nodes = works.map((w) => {
    const n = entriesOfWork(w.id).length, p = lastPos.get(w.id);
    return { id: w.id, w, n, r: (2 + Math.sqrt(n) * 1.25) * (innerWidth < 620 ? 0.65 : 1), x: p?.x, y: p?.y };
  });
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const rank = new Map([...nodes].sort((a, b) => b.n - a.n).map((n, i) => [n.id, i]));
  let edges = [], axis = null, lanes = null, t = d3.zoomIdentity, hover = null, size = { w: 800, h: 600 };

  const zoom = d3.zoom().scaleExtent([0.35, 8]).on('zoom', (e) => { t = e.transform; place(false); });
  svg.call(zoom).on('dblclick.zoom', null);
  svg.on('click', (e) => { if (e.target === svgEl) { ui.focus = null; ui.edge = null; refresh(); drawPanel(); } });

  const cloudWiring = {
    selected: () => ({ idea: ui.lens, work: ui.focus, pair: ui.edge, words: ui.words }),
    picked: (id) => state.pick.includes(id),
    on: {
      idea(id) { ui.lens = id; ui.focus = ui.edge = null; cloud.show('idea', id); drawControls(); drawPanel(); },
      work(id, add) { if (add) { togglePick(id); return; } ui.focus = id; ui.edge = null; cloud.show('work', id); drawPanel(); },
      clear() { ui.lens = ''; ui.focus = ui.edge = null; cloud.refresh(); drawControls(); drawPanel(); },
      tip: (e, n) => tip.show(e, n.type === 'work' ? nodeTip(n) : ideaTip(n.idea)),
      untip: () => tip.hide(),
    },
  };

  function buildEdges() {
    const lit = ui.lens ? new Set(entriesOfIdea(ui.lens).map((x) => x.work)) : null;
    const out = [];
    if (ui.connect === 'replies') {
      // Each book keeps its fullest replies; with one idea lit, every reply on that idea is drawn.
      const bySource = new Map();
      for (const r of replies()) {
        const links = ui.lens ? r.links.filter((l) => l.idea === ui.lens) : r.links;
        if (!links.length) continue;
        const e = { source: r.from, target: r.to, kind: 'reply', links, type: dominantType(links), value: links.length };
        if (!bySource.has(r.from)) bySource.set(r.from, []);
        bySource.get(r.from).push(e);
      }
      for (const list of bySource.values()) {
        list.sort((a, b) => b.value - a.value || db.work.get(b.target).year - db.work.get(a.target).year);
        out.push(...(ui.lens ? list : list.slice(0, ui.kr)));
      }
    } else if (lit) {
      // With one idea lit, join the books that take the same position on it.
      const es = entriesOfIdea(ui.lens), cand = new Map(es.map((e) => [e.work, []]));
      for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) {
        const agree = es[i].strands.filter((x) => es[j].strands.includes(x));
        if (!agree.length) continue;
        const gap = Math.abs(db.work.get(es[i].work).year - db.work.get(es[j].work).year);
        const c = { source: es[i].work, target: es[j].work, kind: 'line', agree, value: agree.length * 10 - gap / 1000 };
        cand.get(es[i].work).push(c); cand.get(es[j].work).push(c);
      }
      const keep = new Set();
      for (const list of cand.values()) list.sort((a, b) => b.value - a.value).slice(0, ui.k).forEach((c) => keep.add(c));
      out.push(...keep);
    } else {
      const keep = new Map();
      for (const [id, list] of affinities().byNode) for (const p of list.slice(0, ui.k)) keep.set(`${p.a}|${p.b}`, p);
      for (const p of keep.values()) out.push({ source: p.a, target: p.b, kind: 'shared', pair: p, value: p.score });
    }
    const max = Math.max(1e-6, ...out.map((e) => e.value)), min = Math.min(...out.map((e) => e.value), max);
    for (const e of out) e.norm = max === min ? 0.5 : (e.value - min) / (max - min);
    return out;
  }

  function layout(animate) {
    size = { w: chartEl.clientWidth || 800, h: chartEl.clientHeight || 600 };
    svgEl.toggleAttribute('hidden', ui.layout === 'cloud');
    canvas.hidden = ui.layout !== 'cloud';
    if (ui.layout === 'cloud') {
      if (cloud) cloud.refresh(); else cloud = createCloud(chartEl, canvas, cloudWiring);
      drawPause();
      note.textContent = 'Drag to turn, scroll or pinch to zoom.';
      return;
    }
    if (cloud) { cloud.destroy(); cloud = null; drawPause(); }
    svg.attr('viewBox', `0 0 ${size.w} ${size.h}`);
    edges = buildEdges();
    const sim = d3.forceSimulation(nodes).stop();
    const linkF = d3.forceLink(edges.map((e) => ({ ...e }))).id((d) => d.id);
    if (ui.layout === 'time') {
      const top = 26, bottom = 46, laneH = (size.h - top - bottom) / LANES.length;
      lanes = new Map(LANES.map((k, i) => [k, top + laneH * (i + 0.5)]));
      axis = timeAxis(nodes, (d) => d.w.year, 28, size.w - 28);
      sim.force('link', linkF.strength(0))
        .force('x', d3.forceX((d) => axis.x(d)).strength(1))
        .force('y', d3.forceY((d) => lanes.get(d.w.kind)).strength(0.075))
        .force('collide', d3.forceCollide((d) => d.r + 3.5).iterations(3));
      for (const n of nodes) { n.x = axis.x(n); if (n.y == null) n.y = lanes.get(n.w.kind); }
    } else {
      axis = null; lanes = null;
      sim.force('link', linkF.distance((d) => 30 + 74 * (1 - d.norm)).strength((d) => 0.1 + 0.5 * d.norm))
        .force('charge', d3.forceManyBody().strength(-78).distanceMax(340))
        .force('x', d3.forceX(size.w / 2).strength(0.05))
        .force('y', d3.forceY(size.h / 2).strength(0.075))
        .force('collide', d3.forceCollide((d) => d.r + 3));
    }
    const fresh = nodes.some((n) => n.x == null);
    sim.alpha(fresh ? 1 : 0.6);
    for (let i = 0, n = fresh ? 320 : 180; i < n; i++) {
      sim.tick();
      // In the time layout a book never leaves its own lane.
      if (lanes) for (const n of nodes) {
        const c = lanes.get(n.w.kind), half = (size.h - 72) / LANES.length / 2;
        n.y = Math.max(c - half + 22 + n.r, Math.min(c + half - 6 - n.r, n.y));
      }
    }
    if (!lanes) spread();
    for (const n of nodes) lastPos.set(n.id, { x: n.x, y: n.y });
    join();
    t = d3.zoomIdentity; svg.call(zoom.transform, t);  // both layouts are already sized to the frame
    place(animate && !reducedMotion());
    refresh();
    note.textContent = ui.layout === 'time'
      ? 'Time runs left to right. Crowded centuries are given extra room, so the axis is not to scale.'
      : ui.lens ? `Lines join books that hold the same position on ${db.idea.get(ui.lens).name}.`
      : ui.connect === 'replies' ? 'Arrows run from the later book to the one it answers.' : 'Drag to move, scroll to zoom.';
  }

  // The simulation settles into a small round cluster whatever the frame. Stretch it to the
  // frame, rank and distance mixed so that a few outlying books do not leave the middle crowded.
  function spread() {
    const box = { x: [22, size.w - (size.w > 700 ? 96 : 30)], y: [size.w > 700 ? 26 : 58, size.h - 20] };
    for (const dim of ['x', 'y']) {
      const by = [...nodes].sort((a, b) => a[dim] - b[dim]), lo = by[0][dim], span = by.at(-1)[dim] - lo || 1, [a, b] = box[dim];
      const at = by.map((n, i) => 0.5 * ((n[dim] - lo) / span) + 0.5 * (by.length > 1 ? i / (by.length - 1) : 0.5));
      by.forEach((n, i) => { n[dim] = a + at[i] * (b - a); n.vx = 0; n.vy = 0; });
    }
    const home = new Map(nodes.map((n) => [n.id, [n.x, n.y]]));
    const settle = d3.forceSimulation(nodes).stop()
      .force('x', d3.forceX((d) => home.get(d.id)[0]).strength(0.12)).force('y', d3.forceY((d) => home.get(d.id)[1]).strength(0.12))
      .force('collide', d3.forceCollide((d) => d.r + 4).iterations(3));
    for (let i = 0; i < 80; i++) settle.tick();
    for (const n of nodes) { n.x = Math.max(box.x[0], Math.min(box.x[1], n.x)); n.y = Math.max(box.y[0], Math.min(box.y[1], n.y)); }
  }

  function join() {
    edgeG.selectAll('g.e').data(edges, (d) => `${d.source}|${d.target}|${d.kind}`).join((enter) => {
      const g = enter.append('g').attr('class', 'e');
      g.append('path').attr('class', 'edge');
      g.append('path').attr('class', 'edge-hit');
      return g;
    })
      .each(function (d) {
        const line = d3.select(this).select('path.edge');
        line.attr('class', `edge ${d.kind === 'reply' ? d.type : ''}`)
          .attr('stroke-width', d.kind === 'reply' ? 0.9 + Math.min(d.value, 5) * 0.3 : d.kind === 'line' ? 1.2 : 0.6 + 2.4 * d.norm)
          .attr('stroke-opacity', d.kind === 'shared' ? (ui.layout === 'time' ? 0.12 + 0.3 * d.norm : 0.28 + 0.45 * d.norm) : (edges.length > 160 ? 0.5 : 0.8))
          .attr('marker-end', d.kind === 'reply' ? `url(#arrow-${d.type})` : null);
      })
      .on('pointerenter', (e, d) => { hover = { edge: d }; refresh(); tip.show(e, edgeTip(d)); })
      .on('pointermove', (e) => tip.move(e))
      .on('pointerleave', () => { hover = null; refresh(); tip.hide(); })
      .on('click', (e, d) => { e.stopPropagation(); ui.edge = [d.source, d.target]; ui.focus = null; refresh(); drawPanel(); });

    nodeG.selectAll('g.node').data(nodes, (d) => d.id).join((enter) => {
      const g = enter.append('g').attr('class', 'node');
      g.append('circle').attr('class', 'ring');
      g.append('path').attr('class', (d) => `dot ${d.w.kind}`);
      g.append('circle').attr('class', 'hit');
      return g;
    })
      .each(function (d) {
        const g = d3.select(this);
        g.select('.dot').attr('d', markPath(d.w.kind, d.r));
        g.select('.ring').attr('r', d.r + 4);
        g.select('.hit').attr('r', Math.max(d.r + 5, 12));
      })
      .on('pointerenter', (e, d) => { hover = { node: d.id }; refresh(); tip.show(e, nodeTip(d)); })
      .on('pointermove', (e) => tip.move(e))
      .on('pointerleave', () => { hover = null; refresh(); tip.hide(); })
      .on('click', (e, d) => {
        e.stopPropagation();
        if (e.shiftKey) { togglePick(d.id); return; }
        ui.focus = d.id; ui.edge = null; refresh(); drawPanel();
      })
      .on('dblclick', (e, d) => { e.stopPropagation(); togglePick(d.id); });

    labelG.selectAll('text').data(nodes, (d) => d.id).join('text').attr('class', 'label').attr('dy', '0.32em').text((d) => workLabel(d.w));
  }

  const sx = (d) => t.applyX(d.x), sy = (d) => t.applyY(d.y);
  function edgePath(d) {
    const a = nodeById.get(d.source), b = nodeById.get(d.target);
    let x1 = sx(a), y1 = sy(a), x2 = sx(b), y2 = sy(b);
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
    if (d.kind !== 'reply') return `M${x1},${y1}L${x2},${y2}`;
    const ux = dx / len, uy = dy / len;
    x1 += ux * (a.r + 1); y1 += uy * (a.r + 1); x2 -= ux * (b.r + 5); y2 -= uy * (b.r + 5);
    const bend = Math.min(60, len * 0.16);
    const cx = (x1 + x2) / 2 - uy * bend, cy = (y1 + y2) / 2 + ux * bend;
    return `M${x1},${y1}Q${cx},${cy} ${x2},${y2}`;
  }

  function place(animate) {
    const ns = nodeG.selectAll('g.node'), es = edgeG.selectAll('g.e'), ls = labelG.selectAll('text');
    const lt = (d) => `translate(${sx(d) + d.r + 4},${sy(d)})`;
    if (animate) {
      ns.transition().duration(650).attr('transform', (d) => `translate(${sx(d)},${sy(d)})`);
      ls.transition().duration(650).attr('transform', lt);
      es.selectAll('path').transition().duration(650).attr('d', function () { return edgePath(d3.select(this.parentNode).datum()); });
    } else {
      ns.interrupt().attr('transform', (d) => `translate(${sx(d)},${sy(d)})`);
      ls.interrupt().attr('transform', lt);
      es.selectAll('path').interrupt().attr('d', function () { return edgePath(d3.select(this.parentNode).datum()); });
    }
    drawAxis();
    labels();
  }

  function drawAxis() {
    axisG.selectAll('*').remove();
    if (ui.layout !== 'time' || !axis) return;
    const y = size.h - 30;
    for (const tick of yearTicks(axis, 62 / Math.max(1, t.k))) {
      const x = t.applyX(tick.x);
      if (x < 10 || x > size.w - 10) continue;
      axisG.append('line').attr('class', 'gridline').attr('x1', x).attr('x2', x).attr('y1', 8).attr('y2', y);
      axisG.append('text').attr('x', x).attr('y', y + 16).attr('text-anchor', 'middle').text(tick.y < 0 ? `${-tick.y} BCE` : tick.y);
    }
    axisG.append('line').attr('x1', 0).attr('x2', size.w).attr('y1', y).attr('y2', y);
    const laneH = (size.h - 72) / LANES.length;
    for (const [k, cy] of lanes) {
      axisG.append('text').attr('class', 'lane-label').attr('x', 10).attr('y', t.applyY(cy - laneH / 2) + 14).text(KINDS[k]);
    }
  }

  function hot() {
    const set = new Set();
    const around = (id) => { set.add(id); for (const e of edges) { if (e.source === id) set.add(e.target); if (e.target === id) set.add(e.source); } };
    if (hover?.node) around(hover.node);
    else if (hover?.edge) { set.add(hover.edge.source); set.add(hover.edge.target); }
    else if (ui.focus) around(ui.focus);
    else if (ui.edge) { set.add(ui.edge[0]); set.add(ui.edge[1]); }
    return set;
  }

  function refresh() {
    if (cloud) { cloud.refresh(); return; }
    const set = hot(), lit = ui.lens ? new Set(entriesOfIdea(ui.lens).map((x) => x.work)) : null;
    const centre = hover?.node ?? (hover ? null : ui.focus);
    const pair = hover?.edge ? [hover.edge.source, hover.edge.target] : hover ? null : ui.edge;
    nodeG.selectAll('g.node')
      .classed('dim', (d) => (lit && !lit.has(d.id)) || (set.size > 0 && !set.has(d.id)))
      .classed('focus', (d) => d.id === ui.focus || (ui.edge?.includes(d.id) ?? false))
      .classed('picked', (d) => state.pick.includes(d.id));
    edgeG.selectAll('g.e').select('path.edge')
      .classed('on', (d) => d.kind !== 'reply' && (centre ? d.source === centre || d.target === centre : !!pair && pair.includes(d.source) && pair.includes(d.target)))
      .classed('dim', (d) => {
      if (centre) return d.source !== centre && d.target !== centre;
      if (pair) return !(pair.includes(d.source) && pair.includes(d.target));
      return false;
    });
    labels();
  }

  // Names are placed greedily, most-indexed books first, and a name is skipped if it would
  // collide with one already placed. Books in the lit set are always named.
  const byRank = [...nodes].sort((a, b) => rank.get(a.id) - rank.get(b.id));
  const labelW = (d) => workLabel(d.w).length * 6.4 + 6;
  function labels() {
    const set = hot(), lit = ui.lens ? new Set(entriesOfIdea(ui.lens).map((x) => x.work)) : null;
    const budget = (lit ? 80 : 74) * t.k * t.k * (size.w / 900);
    const dots = nodes.map((d) => ({ id: d.id, x: sx(d) - d.r * 0.8, y: sy(d) - d.r * 0.8, w: d.r * 1.6, h: d.r * 1.6 }));
    const placed = [], side = new Map();
    const hits = (b, q) => b.x < q.x + q.w && q.x < b.x + b.w && b.y < q.y + q.h && q.y < b.y + b.h;
    const box = (d, left) => { const w = labelW(d); return { x: left ? sx(d) - d.r - 2 - w : sx(d) + d.r + 2, y: sy(d) - 8, w, h: 16 }; };
    const free = (d, b) => b.x >= 2 && b.x + b.w <= size.w - 2 && !placed.some((q) => hits(b, q)) && !dots.some((q) => q.id !== d.id && hits(b, q));
    const put = (d, force) => {
      const right = box(d, false), left = box(d, true);
      const pick = free(d, right) ? right : free(d, left) ? left : null;
      if (!pick && !force) return false;
      const b = pick ?? (right.x + right.w > size.w - 2 ? left : right);
      placed.push(b); side.set(d.id, b === left);
      return true;
    };
    for (const d of byRank) if (set.has(d.id) || state.pick.includes(d.id) || d.id === ui.focus) put(d, true);
    if (!set.size) for (const d of byRank) {
      if (side.size >= budget) break;
      if (side.has(d.id) || (lit && !lit.has(d.id)) || d.n === 0) continue;
      if (sx(d) < -20 || sx(d) > size.w + 20 || sy(d) < -20 || sy(d) > size.h + 20) continue;
      put(d, false);
    }
    labelG.selectAll('text')
      .attr('display', (d) => (side.has(d.id) ? null : 'none'))
      .attr('text-anchor', (d) => (side.get(d.id) ? 'end' : 'start'))
      .attr('dx', (d) => (side.get(d.id) ? -2 * (d.r + 4) : 0));
  }

  function fit(animate) {
    const next = d3.zoomIdentity;
    if (animate && !reducedMotion()) svg.transition().duration(500).call(zoom.transform, next);
    else svg.call(zoom.transform, next);
  }
  const zoomBy = (f) => (reducedMotion() ? svg.call(zoom.scaleBy, f) : svg.transition().duration(250).call(zoom.scaleBy, f));
  function center(id) {
    if (cloud) { cloud.show('work', id); return; }
    const n = nodeById.get(id); if (!n) return;
    const k = Math.max(t.k, 1.3);
    // centered on the book, but never past the edge of the map
    const at = (len, v) => Math.max(len - k * len, Math.min(0, len / 2 - k * v));
    const next = d3.zoomIdentity.translate(at(size.w, n.x), at(size.h, n.y)).scale(k);
    if (reducedMotion()) svg.call(zoom.transform, next); else svg.transition().duration(500).call(zoom.transform, next);
  }

  // ---------- tooltips ----------
  function nodeTip(d) {
    const kin = kinOf(d.id, 3).map((k) => workLabel(db.work.get(k.other)));
    const entry = ui.lens ? db.entry.get(`${d.id}|${ui.lens}`) : null;
    return [
      h('p', h('span.title-i', d.w.title)),
      h('p.dimmer', `${authorShort(d.w)}, ${yearOf(d.w)}`),
      entry ? h('p', entry.stance) : h('p.dimmer', d.n ? `${plural(d.n, 'idea')} indexed${kin.length ? `. Closest to ${listing(kin)}.` : '.'}` : 'Not yet indexed.'),
    ];
  }
  function ideaTip(idea) {
    const terms = db.lexicon.filter((t) => t.ideas.includes(idea.id) && t.lang !== 'eng').slice(0, 3);
    return [h('p', h('strong', idea.name)), h('p.dimmer', idea.gloss),
      h('p.dimmer', `${plural(ideaCount(idea.id), 'book')}${terms.length ? `. ${terms.map((t) => (t.translit ? `${t.term} (${t.translit})` : t.term)).join(', ')}` : ''}`)];
  }
  function edgeTip(d) {
    const a = db.work.get(d.source), b = db.work.get(d.target);
    if (d.kind === 'reply') {
      return [h('p', h('strong', `${workLabel(a)} answers ${workLabel(b)}`)),
        h('p.dimmer', listing(d.links.map((l) => `${db.idea.get(l.idea).name} (${l.type})`), 4))];
    }
    if (d.kind === 'line') {
      const idea = db.idea.get(ui.lens);
      return [h('p', h('strong', `${workLabel(a)} and ${workLabel(b)}`)), h('p.dimmer', `Both hold: ${d.agree.map((x) => idea.strand.get(x).label).join('; ')}`)];
    }
    return [h('p', h('strong', `${workLabel(a)} and ${workLabel(b)}`)),
      h('p.dimmer', `${plural(d.pair.shared.length, 'shared idea')}: ${listing(d.pair.shared.map((x) => db.idea.get(x.idea).name), 5)}`)];
  }

  // ---------- side panel ----------
  const focusOn = (id) => { ui.focus = id; ui.edge = null; refresh(); cloud?.show('work', id); drawPanel(); };
  const workButton = (w) => h('button.linkish', { type: 'button', onclick: () => focusOn(w.id) }, h('span.title-i', workLabel(w)));

  function drawPanel() {
    drawControls();
    if (ui.focus) return panel.replaceChildren(...workPanel(db.work.get(ui.focus)));
    if (ui.edge) return panel.replaceChildren(...pairPanel(ui.edge[0], ui.edge[1]));
    if (ui.lens) return panel.replaceChildren(...lensPanel(db.idea.get(ui.lens)));
    panel.replaceChildren(...restPanel());
  }

  function workPanel(w) {
    const picked = state.pick.includes(w.id);
    const kin = kinOf(w.id, 7);
    const out = repliesFrom(w.id), inn = repliesTo(w.id);
    const entries = [...entriesOfWork(w.id)].sort((a, b) => b.weight - a.weight || a.idea.localeCompare(b.idea));
    return [
      h('h2.title-i', w.title),
      h('p.meta', `${w.author}, ${yearOf(w)}. ${langName(w.lang)}, ${w.place}. ${KINDS[w.kind]}.`),
      w.blurb ? h('p', w.blurb) : null,
      h('div.badges', w.canons.map((c) => h('span.badge', db.canon.get(c).name))),
      h('div.panel-actions',
        h('button.btn', { type: 'button', onclick: () => togglePick(w.id) }, picked ? 'Remove from comparison' : 'Add to comparison'),
        h('a.btn.quiet', { href: `#work-${w.id}` }, 'Open its page')),
      kin.length ? [h('h4', 'Closest books in this canon'),
        h('ul.kin', kin.map((k) => h('li', workButton(db.work.get(k.other)), h('span.n', plural(k.pair.shared.length, 'idea')))))] : null,
      out.length ? [h('h4', 'It answers'),
        h('ul.kin', out.map((r) => h('li', workButton(db.work.get(r.to)), h('span.n', `${dominantType(r.links)}, ${plural(r.links.length, 'idea')}`))))] : null,
      inn.length ? [h('h4', 'Answered by'),
        h('ul.kin', inn.map((r) => h('li', workButton(db.work.get(r.from)), h('span.n', `${dominantType(r.links)}, ${plural(r.links.length, 'idea')}`))))] : null,
      entries.length ? [h('h4', 'Ideas it takes up'),
        h('div.tags', entries.map((e) => h('a.tag', { href: `#idea-${e.idea}`, title: e.stance }, db.idea.get(e.idea).name)))] : null,
    ].flat();
  }

  function pairPanel(aId, bId) {
    const a = db.work.get(aId), b = db.work.get(bId), p = pairOf(aId, bId);
    const agree = p.shared.filter((x) => x.agree.length).length;
    const direct = replies().filter((r) => (r.from === aId && r.to === bId) || (r.from === bId && r.to === aId));
    return [
      h('h2', h('span.title-i', workLabel(a)), ' and ', h('span.title-i', workLabel(b))),
      h('p.meta', `${plural(p.shared.length, 'idea')} in common. On ${agree} of them the two take the same position.`),
      h('div.panel-actions',
        h('button.btn', { type: 'button', onclick: () => { setPick([aId, bId]); location.hash = 'compare'; } }, 'Compare these two'),
        h('button.btn.quiet', { type: 'button', onclick: () => focusOn(aId) }, workLabel(a)),
        h('button.btn.quiet', { type: 'button', onclick: () => focusOn(bId) }, workLabel(b))),
      direct.length ? [h('h4', 'Direct replies'), h('ul.kin', direct.flatMap((r) => r.links.map((l) =>
        h('li', h('span', `${workLabel(db.work.get(r.from))} ${l.type} on `, h('a', { href: `#idea-${l.idea}` }, db.idea.get(l.idea).name), `: ${l.note}`)))))] : null,
      h('h4', 'Where they meet'),
      h('ul.kin', p.shared.slice(0, 14).map((x) => {
        const idea = db.idea.get(x.idea);
        return h('li', h('a', { href: `#idea-${x.idea}` }, idea.name),
          h('span.n', x.agree.length ? idea.strand.get(x.agree[0]).label : 'different positions'));
      })),
    ].flat();
  }

  function lensPanel(idea) {
    const es = entriesOfIdea(idea.id);
    const first = db.work.get(es[0].work), last = db.work.get(es.at(-1).work);
    return [
      h('h2', idea.name),
      h('p', idea.gloss),
      h('p.meta', `${plural(es.length, 'book')} in this canon take it up, from ${workLabel(first)} (${yearOf(first)}) to ${workLabel(last)} (${yearOf(last)}).`),
      h('div.panel-actions', h('a.btn', { href: `#idea-${idea.id}` }, 'Trace it through time'),
        h('button.btn.quiet', { type: 'button', onclick: () => { ui.lens = ''; layout(true); drawControls(); drawPanel(); } }, 'Show all ideas')),
      h('h4', 'Positions taken'),
      h('ul.kin', idea.strands.map((st) => ({ st, n: es.filter((e) => e.strands.includes(st.id)).length })).filter((x) => x.n)
        .sort((a, b) => b.n - a.n).map((x) => h('li', h('span', x.st.label), h('span.n', plural(x.n, 'book'))))),
    ];
  }

  function restPanel() {
    const top = [...affinities().pairs.values()].sort((a, b) => b.score - a.score).slice(0, 7);
    const answered = new Map();
    for (const r of replies()) answered.set(r.to, (answered.get(r.to) ?? 0) + 1);
    const most = [...answered].sort((a, b) => b[1] - a[1]).slice(0, 6);
    return [
      h('h2', 'How to read the map'),
      h('p', ui.layout === 'cloud' ? 'A book sits closest to the ideas most central to it, so books that treat the same ideas gather around the same words. Words at the back are fainter. Turn the cloud to bring them forward.' : 'Books that treat the same ideas are placed close together. A rare idea counts for more than a common one, and holding the same position counts for more than treating the same idea.'),
      h('p.meta', ui.layout === 'cloud' ? 'Shift-click a mark to add the book to a comparison. A pair below shows only the ideas the two share.' : 'Select a mark for a book, a line for a pair. Shift-click or double-click a mark to add it to a comparison.'),
      top.length ? [h('h4', 'Closest pairs in this canon'),
        h('ul.kin', top.map((p) => h('li',
          h('button.linkish', { type: 'button', onclick: () => { ui.edge = [p.a, p.b]; ui.focus = null; refresh(); drawPanel(); } },
            h('span.title-i', workLabel(db.work.get(p.a))), ' and ', h('span.title-i', workLabel(db.work.get(p.b)))),
          h('span.n', plural(p.shared.length, 'idea')))))] : null,
      most.length ? [h('h4', 'Most answered books'),
        h('ul.kin', most.map(([id, n]) => h('li', workButton(db.work.get(id)), h('span.n', `by ${plural(n, 'book')}`))))] : null,
    ].flat();
  }

  function redrawAll() { drawIntro(); drawControls(); drawLegend(); layout(true); drawPanel(); }

  drawControls(); drawLegend(); layout(false); drawPanel();
  const ro = new ResizeObserver(debounce(() => { if (cloud) { cloud.resize(); return; } if (chartEl.clientWidth && Math.abs(chartEl.clientWidth - size.w) > 8) layout(false); }, 200));
  ro.observe(chartEl);

  return Object.assign(() => { ro.disconnect(); cloud?.destroy(); tip.hide(); }, { onPick() { refresh(); drawPanel(); } });
}
