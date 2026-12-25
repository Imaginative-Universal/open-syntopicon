// Checks one file of idea essays. Usage: node scripts/check-arcs.mjs data/arcs/<file>.json <idea-id>...
import { readFileSync } from 'node:fs';
import { readIdeas, readWorks } from './lib.mjs';

const [file, ...expected] = process.argv.slice(2);
const ideas = new Map(readIdeas().map((i) => [i.id, i]));
const works = new Map(readWorks().map((w) => [w.id, w]));
const problems = [];
let arcs;
try { arcs = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { console.log(`Not valid JSON: ${e.message}`); process.exit(1); }
if (!Array.isArray(arcs)) { console.log('The file must be a JSON array.'); process.exit(1); }
const words = (s) => String(s ?? '').trim().split(/\s+/).filter(Boolean).length;
const seen = new Set();
let turns = 0;
for (const a of arcs) {
  if (!ideas.has(a.idea)) { problems.push(`unknown idea "${a.idea}"`); continue; }
  if (seen.has(a.idea)) problems.push(`${a.idea}: appears twice`);
  seen.add(a.idea);
  if (!Array.isArray(a.turns) || a.turns.length < 3 || a.turns.length > 6) problems.push(`${a.idea}: needs 3 to 6 turns, has ${a.turns?.length ?? 0}`);
  let last = -Infinity;
  for (const [i, t] of (a.turns ?? []).entries()) {
    turns++;
    const n = words(t.text);
    if (n < 18 || n > 60) problems.push(`${a.idea} turn ${i + 1}: ${n} words (aim for 25 to 50)`);
    if (/—|–/.test(t.text ?? '')) problems.push(`${a.idea} turn ${i + 1}: contains a dash; use commas or full stops`);
    if (!Array.isArray(t.works) || t.works.length < 1 || t.works.length > 4) problems.push(`${a.idea} turn ${i + 1}: cite 1 to 4 works`);
    for (const w of t.works ?? []) if (!works.has(w)) problems.push(`${a.idea} turn ${i + 1}: unknown work "${w}"`);
    const ys = (t.works ?? []).filter((w) => works.has(w)).map((w) => works.get(w).year);
    if (ys.length) { const first = Math.min(...ys); if (first < last) problems.push(`${a.idea} turn ${i + 1}: starts earlier than the turn before it`); last = first; }
  }
}
for (const id of expected) if (!seen.has(id)) problems.push(`missing idea "${id}"`);
console.log(`${arcs.length} ideas, ${turns} turns`);
if (problems.length) { console.log(`${problems.length} problem(s):`); for (const p of problems) console.log(' - ' + p); process.exit(1); }
console.log('OK');
