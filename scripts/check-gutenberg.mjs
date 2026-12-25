// Prints each book beside the catalog's title for the ebook number it is given, to compare by eye.
// Usage: node scripts/check-gutenberg.mjs <catalogue.csv>
// The catalog is https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv, or the copy with an
// id,type,issued,title,language,authors header at https://github.com/datasets/gutenberg-catalogue.
import { readFileSync } from 'node:fs';
import { readWorks, readGutenberg } from './lib.mjs';

const wanted = new Map();
const works = new Map(readWorks().map((w) => [w.id, w]));
for (const [id, g] of readGutenberg()) for (const e of g.editions) wanted.set(e.id, [...(wanted.get(e.id) ?? []), id]);
let bad = 0;
const text = readFileSync(process.argv[2], 'utf8');
const seen = new Set();
for (const m of text.matchAll(/^(\d+),(\w+),([\d-]*),("(?:[^"]|"")*"|[^,\n]*),("(?:[^"]|"")*"|[^,\n]*),/gm)) {
  const books = wanted.get(+m[1]);
  if (!books) continue;
  seen.add(+m[1]);
  const ok = m[2] === 'Text' && m[5].replace(/"/g, '').split('; ').includes('en');
  if (!ok) bad++;
  console.log(`${ok ? '  ' : '! '}${m[1].padEnd(6)} ${books.map((b) => works.get(b).title).join(' / ').padEnd(48)} ${m[4].slice(0, 90)}`);
}
for (const [n, books] of wanted) if (!seen.has(n)) { bad++; console.log(`! ${n} (${books.join()}) is not in the catalog`); }
console.log(bad ? `${bad} to fix` : `${seen.size} numbers found, all English texts`);
process.exit(bad ? 1 : 0);
