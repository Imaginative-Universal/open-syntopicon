// Builds site/data/*.json from the source files in data/.
// Usage: node scripts/compile.mjs
import { writeFileSync, readFileSync, readdirSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, DATA, LANGS, readIdeas, readWorks, readGutenberg, readLexicon, readBatches, checkBatch } from './lib.mjs';

const OUT = join(ROOT, 'site', 'data');
mkdirSync(OUT, { recursive: true });

const ideas = readIdeas();
const works = readWorks();
const lexicon = readLexicon();
const canons = JSON.parse(readFileSync(join(DATA, 'canons.json'), 'utf8'));
const batches = readBatches();

const ideaById = new Map(ideas.map((i) => [i.id, i]));
const workById = new Map(works.map((w) => [w.id, w]));
const termById = new Map(lexicon.map((t) => [t.id, t]));
const warnings = [];

const gutenberg = readGutenberg();
for (const id of gutenberg.keys()) if (!workById.has(id)) warnings.push(`gutenberg.txt: no work ${id}`);

// 1. Fold in what the batches declare. Positions first: a book in one file may use one declared in another.
for (const b of batches) {
  for (const s of b.newStrands ?? []) {
    const idea = ideaById.get(s.idea);
    if (!idea || !s.id || !s.label) continue;
    if (!idea.strands.some((x) => x.id === s.id)) idea.strands.push({ id: s.id, label: s.label });
  }
}
for (const b of batches) {
  for (const t of b.newTerms ?? []) {
    if (!t.id || !t.term || !LANGS[t.lang]) continue;
    if (termById.has(t.id)) {
      // Declared by two batches (or already in the lexicon): keep the first gloss, pool the ideas.
      const have = termById.get(t.id);
      for (const i of t.ideas ?? []) if (ideaById.has(i) && !have.ideas.includes(i)) have.ideas.push(i);
      continue;
    }
    const term = { id: t.id, term: t.term, translit: t.translit || '', lang: t.lang,
      ideas: (t.ideas ?? []).filter((i) => ideaById.has(i)), gloss: t.gloss || '' };
    lexicon.push(term); termById.set(term.id, term);
  }
}
for (const b of batches) {
  for (const p of checkBatch(b, { ideas, works, lexicon }, { strict: false })) {
    if (!/already exists in the lexicon/.test(p)) warnings.push(`${b.file}: ${p}`);  // repeats are pooled below
  }
}

// 2. Collect entries. data/passages holds, for each book read, the places noted under an idea:
// [where, quotation, Gutenberg number, link to the place on that page].
const passages = {};
rmSync(join(OUT, 'passages'), { recursive: true, force: true });  // rebuilt whole, so a removed book leaves nothing behind
mkdirSync(join(OUT, 'passages'));
for (const f of readdirSync(join(DATA, 'passages'))) {
  const id = f.replace(/\.json$/, ''), p = JSON.parse(readFileSync(join(DATA, 'passages', f), 'utf8'));
  if (!workById.has(id)) { warnings.push(`passages/${f}: no such work`); continue; }
  passages[id] = p;
  writeFileSync(join(OUT, 'passages', f), JSON.stringify(p));
}
const treatments = [];
const seen = new Set();
for (const b of batches) {
  for (const entry of b.works ?? []) {
    const w = workById.get(entry.work);
    if (!w) continue;
    if (entry.blurb) w.blurb = entry.blurb;
    for (const t of entry.treatments ?? []) {
      const idea = ideaById.get(t.idea);
      const key = `${w.id}|${t.idea}`;
      if (!idea || seen.has(key)) continue;
      seen.add(key);
      treatments.push({
        work: w.id, idea: t.idea, weight: [1, 2, 3].includes(t.weight) ? t.weight : 2,
        stance: t.stance ?? '', note: t.note ?? '',
        strands: (t.strands ?? []).filter((s) => idea.strands.some((x) => x.id === s)),
        terms: (t.terms ?? []).filter((x) => termById.has(x)),
        loci: t.loci ?? '',
        ...(passages[w.id]?.[t.idea] ? { found: [...new Set(passages[w.id][t.idea].map((p) => p[0]).filter(Boolean))] } : {}),
        links: (t.links ?? []).filter((l) => workById.has(l.to) && l.to !== w.id && workById.get(l.to).year <= w.year)
          .map((l) => ({ to: l.to, type: l.type, note: l.note ?? '' })),
      });
    }
  }
}
treatments.sort((a, b) => workById.get(a.work).year - workById.get(b.work).year || a.work.localeCompare(b.work) || a.idea.localeCompare(b.idea));

// 3. A link is "anchored" when the earlier work also has an entry for the same idea.
let anchored = 0, loose = 0;
for (const t of treatments) for (const l of t.links) {
  if (seen.has(`${l.to}|${t.idea}`)) anchored++; else { loose++; l.loose = true; }
}

// 4. Optional essays on each idea's course through time.
const arcs = [];
const arcDir = join(DATA, 'arcs');
if (existsSync(arcDir)) {
  for (const f of readdirSync(arcDir).filter((x) => x.endsWith('.json')).sort()) {
    for (const a of JSON.parse(readFileSync(join(arcDir, f), 'utf8'))) {
      if (!ideaById.has(a.idea)) { warnings.push(`${f}: arc for unknown idea ${a.idea}`); continue; }
      arcs.push({ idea: a.idea, turns: (a.turns ?? []).map((t) => ({ text: t.text, works: (t.works ?? []).filter((w) => workById.has(w)) })) });
    }
  }
}

// 5. Write.
const perWork = new Map();
for (const t of treatments) perWork.set(t.work, (perWork.get(t.work) ?? 0) + 1);
const perLine = (rows) => '[\n' + rows.map((r) => JSON.stringify(r)).join(',\n') + '\n]\n';
const write = (name, rows) => writeFileSync(join(OUT, name), perLine(rows));

write('works.json', works.map((w) => ({ ...w, blurb: w.blurb ?? '', ...(gutenberg.has(w.id) ? { gutenberg: gutenberg.get(w.id) } : {}) })));
write('ideas.json', ideas);
write('lexicon.json', lexicon);
write('canons.json', canons);
write('treatments.json', treatments);
write('arcs.json', arcs);
write('langs.json', Object.entries(LANGS).map(([id, name]) => ({ id, name })));

// 6. Report.
const perIdea = new Map();
for (const t of treatments) perIdea.set(t.idea, (perIdea.get(t.idea) ?? 0) + 1);
const empty = works.filter((w) => !perWork.has(w.id)).map((w) => w.id);
const thin = ideas.filter((i) => (perIdea.get(i.id) ?? 0) < 4).map((i) => `${i.id}(${perIdea.get(i.id) ?? 0})`);
console.log(`works ${works.length} (${works.length - empty.length} indexed), ideas ${ideas.length}, terms ${lexicon.length}`);
console.log(`entries ${treatments.length}, links ${anchored + loose} (${anchored} anchored, ${loose} loose), arcs ${arcs.length}`);
if (empty.length) console.log(`not yet indexed: ${empty.join(', ')}`);
if (thin.length) console.log(`thin ideas (<4 entries): ${thin.join(', ')}`);
if (warnings.length) {
  console.log(`\n${warnings.length} warning(s):`);
  for (const w of warnings.slice(0, 60)) console.log(' - ' + w);
  if (warnings.length > 60) console.log(` ... and ${warnings.length - 60} more`);
}
