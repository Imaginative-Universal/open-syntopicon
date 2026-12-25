// The form controls the views share: a dropdown that can be typed into, and a row of
// choices whose highlight slides to the one chosen.

import { h, fold } from './util.js';

/**
 * Keep a highlight behind the chosen child of a row. `find` returns that child.
 * The highlight is measured again whenever the row changes size, as when a font arrives.
 */
export function slider(row, find) {
  const thumb = h('i.thumb', { 'aria-hidden': 'true' });
  row.prepend(thumb);
  let placed = false;
  const place = () => {
    const on = find();
    if (!on || !on.offsetWidth) { thumb.hidden = !on; placed = false; return; }
    thumb.hidden = false;
    thumb.classList.toggle('still', !placed);
    Object.assign(thumb.style, { width: `${on.offsetWidth}px`, height: `${on.offsetHeight}px`, transform: `translate(${on.offsetLeft}px, ${on.offsetTop}px)` });
    if (!placed) { void thumb.offsetWidth; thumb.classList.remove('still'); placed = true; }
  };
  new ResizeObserver(place).observe(row);
  return place;
}

/** A row of choices: options are [value, text]. Set `.value` to change it from outside. */
export function segmented(label, options, value, onchange) {
  const buttons = options.map(([v, text]) => h('button', { type: 'button', onclick: () => { if (v !== value) { set(v); onchange(v); } } }, text));
  const row = h('div.seg', { role: 'group', 'aria-label': label }, buttons);
  const place = slider(row, () => buttons[options.findIndex(([v]) => v === value)]);
  function set(v) {
    value = v;
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i][0] === v)));
    place();
  }
  set(value);
  Object.defineProperty(row, 'value', { get: () => value, set });
  return row;
}

let made = 0;
/**
 * A dropdown. Each option is { value, text, note, count }: `note` is set beside the text and
 * searched with it, `count` stands at the right. With `search` the list can be narrowed by
 * typing; without it, typing a letter jumps to the next option that starts with it. Choosing the
 * selected option again goes back to `none`, the first option unless another value is given.
 */
export function dropdown({ id = `dd-${++made}`, label, options, value = '', search = null, none = options[0].value, onchange }) {
  const listId = `${id}-list`;
  const text = h('span.dd-text');
  const button = h('button.dd-button', { type: 'button', id, 'aria-haspopup': 'listbox', 'aria-expanded': 'false', 'aria-controls': listId }, text);
  const list = h('ul.dd-list', { role: 'listbox', id: listId, 'aria-label': label, tabindex: -1 });
  const input = search ? h('input', { type: 'search', placeholder: search, 'aria-label': search, role: 'combobox', 'aria-expanded': 'true',
    'aria-controls': listId, 'aria-autocomplete': 'list', autocomplete: 'off', spellcheck: 'false' }) : null;
  const pop = h('div.dd-pop', { hidden: true }, input ? h('div.dd-search', input) : null, list);
  const root = h('div.dd', button, pop);
  const keys = new Map(options.map((o) => [o, fold(`${o.text} ${o.note ?? ''}`)]));
  const field = input ?? list;
  let shown = options, at = -1, typed = '', typedAt = 0;

  function label_() {
    const o = options.find((x) => x.value === value) ?? options[0];
    text.textContent = o.text;
    button.setAttribute('aria-label', `${label}: ${o.text}`);
    button.classList.toggle('set', o !== options[0]);
  }
  function draw() {
    list.replaceChildren(...(shown.length ? shown.map((o, i) => h('li', { role: 'option', id: `${listId}-${i}`, 'data-value': o.value, 'aria-selected': String(o.value === value),
      title: o.value === value && value !== none ? 'Choose again to clear' : null },
      h('span.dd-name', o.text, o.note ? h('span.dd-note', o.note) : null), o.count == null ? null : h('span.dd-count', o.count)))
      : [h('li.dd-none', { role: 'presentation' }, 'Nothing matches')]));
    mark(at);
  }
  function mark(i, scroll = true) {
    list.children[at]?.classList.remove('at');
    at = shown.length ? Math.max(0, Math.min(shown.length - 1, i)) : -1;
    const el = shown.length ? list.children[at] : null;
    el?.classList.add('at');
    if (el) field.setAttribute('aria-activedescendant', el.id); else field.removeAttribute('aria-activedescendant');
    if (el && scroll) {
      if (el.offsetTop < list.scrollTop) list.scrollTop = el.offsetTop - 4;
      else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight + 4;
    }
  }
  function open() {
    if (!pop.hidden) return;
    shown = options;
    if (input) input.value = '';
    pop.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    at = Math.max(0, options.findIndex((o) => o.value === value));
    draw();
    // Keep the list on the page: hang it from the right edge, or above, where there is no room.
    pop.classList.remove('left', 'up');
    const b = button.getBoundingClientRect(), p = pop.getBoundingClientRect();
    pop.classList.toggle('left', p.right > document.documentElement.clientWidth - 8);
    pop.classList.toggle('up', p.bottom > innerHeight - 8 && b.top - p.height > 60);
    mark(at);
    field.focus({ preventScroll: true });
    document.addEventListener('pointerdown', outside, true);
  }
  function close(refocus) {
    if (pop.hidden) return;
    pop.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', outside, true);
    if (refocus) button.focus({ preventScroll: true });
  }
  const outside = (e) => { if (!root.contains(e.target)) close(false); };
  function choose(o) {
    const next = o.value === value ? none : o.value;
    const changed = next !== value;
    value = next;
    label_();
    close(true);
    if (changed) onchange?.(value);
  }

  button.addEventListener('click', () => (pop.hidden ? open() : close(true)));
  button.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); open(); } });
  list.addEventListener('pointerdown', (e) => { if (input) e.preventDefault(); });
  list.addEventListener('pointermove', (e) => { const li = e.target.closest('[role="option"]'); if (li) mark([...list.children].indexOf(li), false); });
  list.addEventListener('click', (e) => { const li = e.target.closest('[role="option"]'); if (li) choose(shown[[...list.children].indexOf(li)]); });
  input?.addEventListener('input', () => {
    const q = fold(input.value.trim());
    // Names that begin with what was typed come before names that only contain it.
    shown = q ? options.filter((o) => keys.get(o).includes(q)).sort((a, b) => keys.get(b).startsWith(q) - keys.get(a).startsWith(q)) : options;
    at = 0;
    list.scrollTop = 0;
    draw();
  });
  pop.addEventListener('keydown', (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[e.key];
    if (step) mark(at + step);
    else if (e.key === 'Home' && !input) mark(0);
    else if (e.key === 'End' && !input) mark(shown.length - 1);
    else if (e.key === 'Enter' || (e.key === ' ' && !input)) { if (shown[at]) choose(shown[at]); }
    else if (e.key === 'Escape') { e.stopPropagation(); close(true); }
    else if (e.key === 'Tab') { close(true); return; }
    else if (!input && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      typed = Date.now() - typedAt < 700 ? typed + fold(e.key) : fold(e.key);
      typedAt = Date.now();
      const from = typed.length === 1 ? at + 1 : at;
      const i = [...shown.keys()].map((k) => (k + from) % shown.length).find((k) => keys.get(shown[k]).startsWith(typed));
      if (i != null) mark(i);
    } else return;
    e.preventDefault();
  });
  root.addEventListener('focusout', (e) => { if (e.relatedTarget && !root.contains(e.relatedTarget)) close(false); });

  label_();
  Object.defineProperty(root, 'value', { get: () => value, set: (v) => { if (v !== value) { value = v; label_(); } } });
  return root;
}

/** A control under its label. */
export const field = (label, control) => h('div.ctl', h('span', label), control);
