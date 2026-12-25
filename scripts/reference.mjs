// Writes data/reference.md: one compact sheet of every id an indexer may use.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA, readIdeas, readWorks, readLexicon } from './lib.mjs';

const ideas = readIdeas(), works = readWorks(), lexicon = readLexicon();
const out = [];
out.push('# Reference sheet (generated: do not edit)\n');
out.push(`## Ideas and their strands (${ideas.length})\n`);
out.push('Format: `idea-id` Name. Then each strand as `strand-id` = label.\n');
for (const i of ideas) {
  out.push(`- \`${i.id}\` **${i.name}**. ${i.gloss} ` + i.strands.map((s) => `\`${s.id}\` = ${s.label}`).join('; '));
}
out.push(`\n## Works, in chronological order (${works.length})\n`);
out.push('Format: `work-id` year. Author, Title. A link may only point to a work with an earlier or equal year.\n');
for (const w of [...works].sort((a, b) => a.year - b.year)) {
  out.push(`- \`${w.id}\` ${w.year}. ${w.author}, ${w.title}`);
}
out.push(`\n## Terms already in the lexicon (${lexicon.length})\n`);
out.push('Format: `term-id` term (language).\n');
const byLang = new Map();
for (const t of lexicon) { if (!byLang.has(t.lang)) byLang.set(t.lang, []); byLang.get(t.lang).push(t); }
for (const [lang, list] of byLang) {
  out.push(`- **${lang}**: ` + list.map((t) => `\`${t.id}\` ${t.term}`).join(', '));
}
writeFileSync(join(DATA, 'reference.md'), out.join('\n') + '\n');
console.log(`ideas ${ideas.length} (strands ${ideas.reduce((a, i) => a + i.strands.length, 0)}), works ${works.length}, terms ${lexicon.length}`);
const ids = new Set(); for (const w of works) { if (ids.has(w.id)) console.log('DUPLICATE work', w.id); ids.add(w.id); }
const tids = new Set(); for (const t of lexicon) { if (tids.has(t.id)) console.log('DUPLICATE term', t.id); tids.add(t.id); }
const iids = new Set(ideas.map((i) => i.id));
for (const t of lexicon) for (const i of t.ideas) if (!iids.has(i)) console.log('term', t.id, 'names unknown idea', i);
for (const i of ideas) { const s = new Set(); for (const x of i.strands) { if (s.has(x.id)) console.log('DUPLICATE strand', i.id, x.id); s.add(x.id); } }
const canonCount = {}; for (const w of works) for (const c of w.canons) canonCount[c] = (canonCount[c] ?? 0) + 1;
console.log(canonCount);
