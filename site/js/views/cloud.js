// The cloud: ideas as words in a slowly turning 3-D space, with the books that treat them
// floating between. Drawn on one canvas. Drag turns it, the wheel or a pinch zooms, and
// choosing a word or a book lights what it is joined to and brings it to the front.

import { markPath, reducedMotion } from '../util.js';
import { db, activeWorks, entriesOfWork, ideaCount, termsOfIdea, workLabel } from '../store.js';

const REF = 32;          // words are measured and drawn at this size, then scaled
const TILT = 0.95;       // the cloud turns freely sideways but never upside down
const CAMERA = 2.9;      // distance from the center, in cloud radii
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const cache = { key: null, nodes: null };
const view = { yaw: 0.5, tilt: -0.18, zoom: 1, panX: 0, panY: 0, paused: false, seen: false };

/** The word an idea goes by in another language: the most cited one no larger idea has taken. */
function nativeTerm(ideaId, taken) {
  const uses = (t) => (db.byTerm.get(t.id) ?? []).length;
  return termsOfIdea(ideaId).filter((t) => t.lang !== 'eng' && !taken.has(t.term)).sort((a, b) => uses(b) - uses(a))[0] ?? null;
}

// ---------- placing ----------

/** Books are drawn toward the ideas they treat and everything pushes apart, in three dimensions. */
function arrange(works) {
  const key = works.map((w) => w.id).join();
  if (cache.key === key) return cache.nodes;
  const ideas = db.ideas.filter((i) => ideaCount(i.id) > 0).sort((a, b) => a.family.localeCompare(b.family));
  const golden = Math.PI * (3 - Math.sqrt(5));
  const nodes = ideas.map((idea, i) => {
    const y = 1 - (2 * (i + 0.5)) / ideas.length, r = Math.sqrt(1 - y * y);
    return { type: 'idea', id: idea.id, idea, n: ideaCount(idea.id), ties: [], x: r * Math.cos(i * golden), y, z: r * Math.sin(i * golden) };
  });
  const byIdea = new Map(nodes.map((n) => [n.id, n]));
  works.forEach((w, i) => {
    const node = { type: 'work', id: w.id, w, ties: [] };
    for (const e of entriesOfWork(w.id)) {
      const to = byIdea.get(e.idea);
      if (to) { node.ties.push({ node: to, weight: e.weight }); to.ties.push({ node, weight: e.weight }); }
    }
    node.n = node.ties.length;
    const total = node.ties.reduce((a, t) => a + t.weight, 0) || 1;
    for (const k of ['x', 'y', 'z']) node[k] = node.ties.reduce((a, t) => a + t.node[k] * t.weight, 0) / total + Math.sin(i * 7.3 + k.charCodeAt(0)) * 0.05;
    nodes.push(node);
  });
  const N = nodes.length, fx = new Float64Array(N), fy = new Float64Array(N), fz = new Float64Array(N);
  nodes.forEach((n, i) => { n.i = i; });
  for (let step = 0; step < 140; step++) {
    const heat = 0.09 * (1 - step / 140) + 0.004;
    fx.fill(0); fy.fill(0); fz.fill(0);
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
      const a = nodes[i], b = nodes[j], dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
      const push = (a.type === b.type ? (a.type === 'idea' ? 0.02 : 0.006) : 0.004) / (dx * dx + dy * dy + dz * dz + 0.01);
      fx[i] += dx * push; fy[i] += dy * push; fz[i] += dz * push;
      fx[j] -= dx * push; fy[j] -= dy * push; fz[j] -= dz * push;
    }
    for (const n of nodes) {
      const total = n.ties.reduce((a, t) => a + t.weight ** 2, 0) || 1;
      for (const t of n.ties) {
        const pull = (n.type === 'work' ? 1.6 : 0.7) * t.weight ** 2 / total;
        fx[n.i] += (t.node.x - n.x) * pull; fy[n.i] += (t.node.y - n.y) * pull; fz[n.i] += (t.node.z - n.z) * pull;
      }
    }
    for (const n of nodes) { n.x += fx[n.i] * heat; n.y += fy[n.i] * heat; n.z += fz[n.i] * heat; }
  }
  // Keep each direction, but spread the distances so the middle is not crowded.
  for (const [type, inner] of [['idea', 0.42], ['work', 0.3]]) {
    const mine = nodes.filter((n) => n.type === type);
    const mean = ['x', 'y', 'z'].map((k) => mine.reduce((a, n) => a + n[k], 0) / (mine.length || 1));
    for (const n of mine) { n.x -= mean[0]; n.y -= mean[1]; n.z -= mean[2]; n.r = Math.hypot(n.x, n.y, n.z) || 1e-6; }
    mine.sort((a, b) => a.r - b.r).forEach((n, i) => {
      const r = inner + (1 - inner) * Math.cbrt((i + 1) / mine.length);
      n.x *= r / n.r; n.y *= r / n.r; n.z *= r / n.r;
    });
  }
  nodes.forEach((n, i) => { n.phase = i * 2.399; n.pace = 0.35 + ((i * 37) % 100) / 260; n.alpha = 0; n.shift = 0; });
  cache.key = key; cache.nodes = nodes;
  return nodes;
}

// ---------- drawing ----------

/**
 * `selected()` returns { idea, work, pair, words } as the page has them now; `on` carries
 * idea(id), work(id, shiftKey), clear(), tip(event, node) and untip().
 */
export function createCloud(host, canvas, { selected, picked, on }) {
  const ctx = canvas.getContext('2d');
  const nodes = arrange(activeWorks());
  const ideas = nodes.filter((n) => n.type === 'idea'), books = nodes.filter((n) => n.type === 'work');
  const byKey = new Map(nodes.map((n) => [`${n.type}:${n.id}`, n]));
  const most = Math.max(...ideas.map((n) => n.n), 1), least = Math.min(...ideas.map((n) => n.n), most);
  const shapes = Object.fromEntries(['lit', 'phil', 'soc', 'sci'].map((k) => [k, new Path2D(markPath(k, 1))]));
  const still = reducedMotion();
  let size = { w: 1, h: 1, dpr: 1 }, color = {}, face = {}, words = null;
  let clock = 0, last = 0, raf = 0, visible = true, spin = 0, velYaw = 0, velTilt = 0, aim = null, hover = null;
  let entrance = still || view.seen ? 1 : 0;
  view.seen = true;

  function readTheme() {
    const css = getComputedStyle(document.documentElement), get = (k) => css.getPropertyValue(k).trim();
    color = { ink: get('--color-ink'), sheet: get('--color-sheet'), accent: get('--color-accent'), mark: get('--color-mark'), mark2: get('--color-mark-2'), tie: get('--color-tie') };
    face = { display: `600 ${REF}px ${get('--font-display')}`, body: `400 ${REF}px ${get('--font-native')}`, book: `500 ${REF}px ${get('--font-display')}` };
  }
  function measure() {
    words = selected().words;
    const taken = new Set();
    for (const n of [...ideas].sort((a, b) => b.n - a.n)) {
      const t = words === 'native' ? nativeTerm(n.id, taken) : null;
      if (t) taken.add(t.term);
      n.text = t ? t.term : n.idea.name; n.native = !!t;
      ctx.font = t ? face.body : face.display;
      n.width = ctx.measureText(n.text).width;
    }
    ctx.font = face.book;
    for (const n of books) { n.text = workLabel(n.w); n.width = ctx.measureText(n.text).width; }
  }
  function resize() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    size = { w: host.clientWidth || 800, h: host.clientHeight || 560, dpr };
    canvas.width = Math.round(size.w * dpr); canvas.height = Math.round(size.h * dpr);
    wake();
  }

  /** What is lit: the chosen nodes, and everything they are joined to. Two books light only what they share. */
  function focus() {
    const s = selected();
    if (!hover && s.pair) {
      const [a, b] = s.pair.map((id) => byKey.get(`work:${id}`));
      if (a && b) return { centers: [a, b], lit: new Set([a, b, ...a.ties.map((t) => t.node).filter((n) => b.ties.some((t) => t.node === n))]) };
    }
    const n = hover ?? byKey.get(`work:${s.work}`) ?? byKey.get(`idea:${s.idea}`);
    return n ? { centers: [n], lit: new Set([n, ...n.ties.map((t) => t.node)]) } : null;
  }

  function project() {
    const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), ct = Math.cos(view.tilt), st = Math.sin(view.tilt);
    const squash = clamp((size.h / size.w) * 1.12, 0.52, 1.3), eased = 1 - (1 - entrance) ** 3;
    const S = size.w * 0.385 * view.zoom * (0.55 + 0.45 * eased), drift = still ? 0 : 0.022;
    for (const n of nodes) {
      const x = n.x + drift * Math.sin(clock * n.pace + n.phase), z = n.z + drift * Math.sin(clock * n.pace * 0.8 + n.phase * 2);
      const y = (n.y + drift * Math.cos(clock * n.pace * 1.1 + n.phase)) * squash;
      const x1 = x * cy + z * sy, z1 = -x * sy + z * cy;
      const y2 = y * ct - z1 * st, z2 = y * st + z1 * ct;
      n.near = CAMERA / (CAMERA - z2);
      n.depth = clamp((z2 + 1) / 2, 0, 1);
      n.sx = size.w / 2 + view.panX + x1 * S * n.near;
      n.sy = size.h / 2 + view.panY + y2 * S * n.near;
    }
  }

  function draw() {
    const now = focus(), lit = now?.lit ?? null;
    const isCenter = (n) => !!now && now.centers.includes(n);
    const fit = clamp(size.w / 960, 0.62, 1.15), grow = Math.sqrt(view.zoom);
    const ease = still ? 1 : 0.13;

    // How strongly each word shows: near words over far ones, and a word that would run
    // into a nearer one fades back until there is room for it.
    for (const n of ideas) {
      const share = most === least ? 0.5 : (n.n - least) / (most - least);
      n.px = (12 + 25 * share ** 0.8) * fit * grow * n.near ** 1.35 * (n.native ? 1.12 : 1);
      n.box = { w: (n.width * n.px) / REF, h: n.px * 1.05 };
      // At rest every word stays inside the frame; zoomed in, words may run past it.
      const half = n.box.w / 2 + 6, inside = half * 2 < size.w ? clamp(n.sx, half, size.w - half) : size.w / 2;
      n.sx += (inside - n.sx) * clamp(1 - (view.zoom - 1) * 2, 0, 1);
      n.score = (lit?.has(n) ? 1e4 : 0) + (isCenter(n) ? 1e5 : 0) + n.px * (0.35 + n.depth) * (n.alpha > 0.3 ? 1.3 : 1);
    }
    const placed = [];
    const clash = (x, y, w, h) => placed.some((q) => Math.abs(q.x - x) * 2 < q.w + w && Math.abs(q.y - y) * 2 < q.h + h);
    for (const n of [...ideas].sort((a, b) => b.score - a.score)) {
      let blocked = clash(n.sx, n.sy, n.box.w, n.box.h), to = 0;
      // A lit word must stay readable, so it steps up or down out of another's way.
      if (blocked && lit?.has(n)) for (const k of [1, -1, 2, -2]) {
        if (!clash(n.sx, n.sy + k * n.box.h * 0.8, n.box.w, n.box.h)) { to = k * n.box.h * 0.8; blocked = false; break; }
      }
      n.shift += (to - n.shift) * ease; n.sy += to;
      if (!blocked) placed.push({ x: n.sx, y: n.sy, ...n.box });
      const fog = 0.2 + 0.8 * n.depth ** 1.4;
      n.sy += n.shift - to;
      n.goal = lit ? (lit.has(n) ? (blocked ? 0.3 : 1) : blocked ? 0 : 0.07) : blocked ? 0.035 * fog : fog;
    }
    const nameAll = view.zoom > 1.7;
    for (const n of [...books].sort((a, b) => b.depth - a.depth)) {
      n.goal = lit ? (lit.has(n) ? 1 : 0.07) : 0.25 + 0.65 * n.depth;
      n.px = 12.5 * clamp(fit, 0.86, 1.05) * (0.8 + 0.2 * n.near);
      const wants = lit?.has(n) || picked(n.id) || (!lit && nameAll && n.depth > 0.55);
      const w = (n.width * n.px) / REF, r = 2 + Math.sqrt(n.n) * 0.85 * n.near;
      n.rad = r * clamp(grow, 0.8, 1.6);
      const cx = n.sx + n.rad + 5 + w / 2;
      n.named = wants && (isCenter(n) || !clash(cx, n.sy, w, 15));
      if (n.named) placed.push({ x: cx, y: n.sy, w, h: 15 });
    }

    ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
    ctx.clearRect(0, 0, size.w, size.h);

    // ties: a faint web of each book's central ideas, and the chosen node's own in full
    ctx.lineWidth = 1; ctx.strokeStyle = color.tie; ctx.globalAlpha = (lit ? 0.07 : 0.2) * entrance;
    ctx.beginPath();
    for (const n of books) for (const t of n.ties) if (t.weight === 3 && n.depth + t.node.depth > 0.9) { ctx.moveTo(n.sx, n.sy); ctx.lineTo(t.node.sx, t.node.sy); }
    ctx.stroke();
    for (const chosen of now?.centers ?? []) {
      ctx.strokeStyle = color.accent;
      for (const t of chosen.ties) {
        if (!lit.has(t.node)) continue;
        ctx.globalAlpha = 0.18 + 0.45 * t.node.depth; ctx.lineWidth = 0.5 + t.weight * 0.45;
        ctx.beginPath(); ctx.moveTo(chosen.sx, chosen.sy); ctx.lineTo(t.node.sx, t.node.sy); ctx.stroke();
      }
    }

    let moving = false;
    ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    const paintText = (n, x, font, align, fill) => {
      const k = (n.px / REF) * size.dpr;
      ctx.setTransform(k, 0, 0, k, x * size.dpr, n.sy * size.dpr);
      if (ctx.font !== font) ctx.font = font;
      ctx.textAlign = align;
      if (lit?.has(n)) { ctx.strokeStyle = color.sheet; ctx.lineWidth = (5 * REF) / n.px; ctx.strokeText(n.text, 0, 0); }
      ctx.fillStyle = fill; ctx.fillText(n.text, 0, 0);
    };
    for (const n of [...nodes].sort((a, b) => a.depth - b.depth)) {
      const gap = n.goal - n.alpha;
      n.alpha += gap * ease;
      if (Math.abs(gap) > 0.01) moving = true;
      if (n.alpha < 0.012) continue;
      ctx.globalAlpha = n.alpha * entrance;
      if (n.type === 'idea') { paintText(n, n.sx, n.native ? face.body : face.display, 'center', isCenter(n) ? color.accent : color.ink); continue; }
      const k = n.rad * size.dpr, kind = n.w.kind;
      ctx.setTransform(k, 0, 0, k, n.sx * size.dpr, n.sy * size.dpr);
      ctx.fillStyle = isCenter(n) ? color.accent : kind === 'lit' ? color.sheet : kind === 'soc' ? color.mark2 : color.mark;
      ctx.fill(shapes[kind]);
      if (kind === 'lit' || picked(n.id)) { ctx.strokeStyle = isCenter(n) || picked(n.id) ? color.accent : color.mark; ctx.lineWidth = 1.7 / n.rad; ctx.stroke(shapes[kind]); }
      if (n.named) paintText(n, n.sx + n.rad + 5, face.book, 'left', isCenter(n) ? color.accent : color.ink);
    }
    ctx.globalAlpha = 1;
    return moving;
  }

  // ---------- motion ----------

  const floats = () => !still && !view.paused && visible && !document.hidden;
  function frame(now) {
    raf = 0;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016; last = now;
    let busy = false;
    if (floats()) clock += dt;
    if (entrance < 1) { entrance = Math.min(1, entrance + dt / 0.9); busy = true; }
    const wantSpin = floats() && !drag && !aim && !focus() ? 0.055 : 0;
    spin += (wantSpin - spin) * 0.04;
    if (!drag) {
      view.yaw += spin * dt + velYaw; view.tilt = clamp(view.tilt + velTilt, -TILT, TILT);
      velYaw *= 0.93; velTilt *= 0.93;
      if (Math.abs(velYaw) + Math.abs(velTilt) > 1e-4) busy = true;
    }
    if (aim) {
      const pull = still ? 1 : 0.09;
      let left = 0;
      for (const k of Object.keys(aim)) { const gap = aim[k] - view[k]; view[k] += gap * pull; left += Math.abs(gap) / (k.startsWith('pan') ? 200 : 1); }
      if (left < 0.004) aim = null; else busy = true;
    }
    project();
    if (draw()) busy = true;
    if (busy || floats()) wake();
    else last = 0;
  }
  function wake() { if (!raf && canvas.isConnected) raf = requestAnimationFrame(frame); }

  function bringForward(n) {
    const flat = Math.hypot(n.x, n.z);
    let yaw = Math.atan2(-n.x, n.z);
    yaw += Math.round((view.yaw - yaw) / (2 * Math.PI)) * 2 * Math.PI;  // the short way round
    const squash = clamp((size.h / size.w) * 1.12, 0.52, 1.3);
    aim = { yaw, tilt: clamp(Math.atan2(n.y * squash, flat), -0.6, 0.6), panX: 0, panY: 0 };
    velYaw = velTilt = 0;
  }

  function zoomBy(f, mx = size.w / 2, my = size.h / 2, glide = false) {
    const zoom = clamp(view.zoom * f, 0.6, 5), k = zoom / view.zoom;
    const rx = Math.max(0, zoom - 1) * size.w * 0.5, ry = Math.max(0, zoom - 1) * size.h * 0.5;
    const ox = mx - size.w / 2, oy = my - size.h / 2;
    const next = { zoom, panX: clamp(ox - (ox - view.panX) * k, -rx, rx), panY: clamp(oy - (oy - view.panY) * k, -ry, ry) };
    if (glide) aim = { ...(aim ?? {}), ...next }; else { aim = null; Object.assign(view, next); }
    wake();
  }

  // ---------- pointer and keyboard ----------

  const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function nodeAt(e) {
    const [x, y] = at(e);
    let best = null, bestD = 1e9;
    for (const n of books) {
      if (n.alpha < 0.12) continue;
      const onName = n.named && x > n.sx && x < n.sx + n.rad + 8 + (n.width * n.px) / REF && Math.abs(y - n.sy) < 9;
      const d = onName ? 0 : Math.hypot(n.sx - x, n.sy - y) - n.rad;
      if (d < (e.pointerType === 'touch' ? 12 : 5) && d - n.depth < bestD) { best = n; bestD = d - n.depth; }
    }
    if (best) return best;
    for (const n of ideas) {
      if (n.alpha < 0.12 || Math.abs(n.sx - x) > n.box.w / 2 + 3 || Math.abs(n.sy - y) > n.box.h / 2 + 2) continue;
      if (!best || n.alpha > best.alpha) best = n;
    }
    return best;
  }
  const pointers = new Map();
  let drag = null, pinch = 0;
  const setHover = (n, e) => {
    if (n !== hover) { hover = n; canvas.style.cursor = n ? 'pointer' : ''; wake(); }
    if (n) on.tip(e, n); else on.untip();
  };
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    drag = { x: e.clientX, y: e.clientY, moved: 0, node: nodeAt(e) };
    velYaw = velTilt = 0; pinch = 0; aim = null;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) { if (e.pointerType !== 'touch') setHover(nodeAt(e), e); return; }
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) { const [mx, my] = at({ clientX: (a[0] + b[0]) / 2, clientY: (a[1] + b[1]) / 2 }); zoomBy(d / pinch, mx, my); }
      pinch = d; drag.moved = 99;
      return;
    }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.moved < 4) return;
    setHover(null);
    canvas.style.cursor = 'grabbing';
    const turn = 3.1 / size.w / Math.sqrt(view.zoom);
    view.yaw += dx * turn; view.tilt = clamp(view.tilt - dy * turn, -TILT, TILT);
    velYaw = still ? 0 : dx * turn * 0.7; velTilt = still ? 0 : -dy * turn * 0.7;
    drag.last = e.timeStamp;
    wake();
  });
  const release = (e) => {
    if (!pointers.delete(e.pointerId) || pointers.size) { pinch = 0; return; }
    const d = drag; drag = null; canvas.style.cursor = '';
    if (e.timeStamp - (d.last ?? 0) > 80) velYaw = velTilt = 0;  // held still before letting go
    if (e.type === 'pointerup' && d.moved < 4) {
      if (!d.node) on.clear();
      else if (d.node.type === 'idea') on.idea(d.node.id);
      else on.work(d.node.id, e.shiftKey);
    }
    wake();
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('pointerleave', () => setHover(null));
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoomBy(Math.exp(-clamp(e.deltaY, -120, 120) * 0.0022), ...at(e)); }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    const turn = { ArrowLeft: ['yaw', -0.22], ArrowRight: ['yaw', 0.22], ArrowUp: ['tilt', 0.16], ArrowDown: ['tilt', -0.16] }[e.key];
    if (turn) { const [k, by] = turn, to = (aim?.[k] ?? view[k]) + by; aim = { ...(aim ?? {}), [k]: k === 'tilt' ? clamp(to, -TILT, TILT) : to }; }
    else if (e.key === '+' || e.key === '=') zoomBy(1.25, undefined, undefined, true);
    else if (e.key === '-') zoomBy(0.8, undefined, undefined, true);
    else if (e.key === 'Escape') on.clear();
    else return;
    e.preventDefault(); wake();
  });

  // ---------- upkeep ----------

  const retheme = () => { readTheme(); wake(); };
  const dark = matchMedia('(prefers-color-scheme: dark)');
  dark.addEventListener('change', retheme);
  const themed = new MutationObserver(retheme);
  themed.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const seen = new IntersectionObserver(([x]) => { visible = x.isIntersecting; if (visible) wake(); });
  seen.observe(canvas);
  document.addEventListener('visibilitychange', wake);
  readTheme(); measure(); resize();
  document.fonts?.ready.then(() => { measure(); wake(); });

  return {
    resize, wake, still,
    refresh() { if (selected().words !== words) { for (const n of ideas) n.alpha = 0; measure(); } wake(); },
    show(type, id) { const n = byKey.get(`${type}:${id}`); if (n) { bringForward(n); wake(); } },
    zoomBy: (f) => zoomBy(f, undefined, undefined, true),
    fit() { aim = { zoom: 1, panX: 0, panY: 0, tilt: -0.18 }; wake(); },
    get paused() { return view.paused; },
    pause(yes) { view.paused = yes; last = 0; wake(); },
    destroy() {
      cancelAnimationFrame(raf); raf = 0; seen.disconnect(); themed.disconnect();
      dark.removeEventListener('change', retheme); document.removeEventListener('visibilitychange', wake);
    },
  };
}
