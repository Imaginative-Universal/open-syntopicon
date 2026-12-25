// Usage: node scripts/check-batch.mjs data/treatments/<batch>.json [work-id ...]
// Validates a batch of index entries. With work ids, also checks every one of them is present.
import { readFileSync } from 'node:fs';
import { readIdeas, readWorks, readLexicon, checkBatch } from './lib.mjs';

const [file, ...expected] = process.argv.slice(2);
if (!file) { console.error('Give the path of a batch file.'); process.exit(2); }

let batch;
try { batch = JSON.parse(readFileSync(file, 'utf8')); }
catch (e) { console.error(`Not valid JSON: ${e.message}`); process.exit(1); }

const problems = checkBatch(batch, { ideas: readIdeas(), works: readWorks(), lexicon: readLexicon() });
const present = new Set((batch.works ?? []).map((w) => w.work));
for (const id of expected) if (!present.has(id)) problems.push(`[${id}] expected in this batch but missing`);

const n = (batch.works ?? []).reduce((a, w) => a + (w.treatments?.length ?? 0), 0);
const links = (batch.works ?? []).reduce((a, w) => a + (w.treatments ?? []).reduce((b, t) => b + (t.links?.length ?? 0), 0), 0);
console.log(`${batch.works?.length ?? 0} works, ${n} entries, ${links} links, ${batch.newTerms?.length ?? 0} new terms, ${batch.newStrands?.length ?? 0} new strands`);
if (problems.length) {
  console.log(`\n${problems.length} problem(s):`);
  for (const p of problems) console.log(' - ' + p);
  process.exit(1);
}
console.log('OK');
