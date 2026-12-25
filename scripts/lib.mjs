// Parsers for the hand-edited source files in data/.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const DATA = join(ROOT, 'data');

const lines = (file) =>
  readFileSync(join(DATA, file), 'utf8').split('\n').filter((l) => l.trim() && !l.trim().startsWith('#'));

const cells = (line) => line.split('|').map((c) => c.trim());

export function readIdeas() {
  const ideas = [];
  for (const line of lines('ideas.txt')) {
    if (/^\s/.test(line)) {
      const m = line.trim().match(/^([a-z0-9-]+):\s*(.+)$/);
      if (!m) throw new Error(`ideas.txt: bad strand line "${line}"`);
      ideas.at(-1).strands.push({ id: m[1], label: m[2] });
    } else {
      const [rawId, name, family, gloss] = cells(line);
      const added = rawId.startsWith('+');
      ideas.push({ id: rawId.replace(/^\+/, ''), name, family, adler: !added, gloss, strands: [] });
    }
  }
  return ideas;
}

export const LANGS = {
  akk: 'Akkadian', grc: 'Greek', lat: 'Latin', heb: 'Hebrew', san: 'Sanskrit', pli: 'Pali',
  lzh: 'Classical Chinese', jpn: 'Japanese', ara: 'Arabic', fas: 'Persian', ita: 'Italian',
  fra: 'French', frm: 'Middle French', spa: 'Spanish', eng: 'English', enm: 'Middle English',
  deu: 'German', dan: 'Danish', rus: 'Russian', nor: 'Norwegian', guj: 'Gujarati',
};

export function readWorks() {
  return lines('works.txt').map((line) => {
    const [id, title, short, author, yearRaw, lang, place, kind, canons, note] = cells(line);
    const circa = yearRaw.startsWith('~');
    const year = Number(yearRaw.replace('~', ''));
    if (!Number.isFinite(year)) throw new Error(`works.txt: bad year for ${id}`);
    if (!LANGS[lang]) throw new Error(`works.txt: unknown language ${lang} for ${id}`);
    if (!['lit', 'sci', 'soc', 'phil'].includes(kind)) throw new Error(`works.txt: bad kind for ${id}`);
    const list = canons ? canons.split(/\s+/).filter(Boolean) : [];
    return { id, title, short: short || title, author, year, circa, lang, place, kind,
      canons: list.length ? list : ['xx'], note: note || '' };
  });
}

/** Editions on Project Gutenberg, by work id. */
export function readGutenberg() {
  return new Map(lines('gutenberg.txt').map((line) => {
    const [id, numbers, note] = cells(line);
    const editions = numbers.split(',').map((x) => {
      const [n, label] = x.split('=').map((y) => y.trim());
      if (!/^\d+$/.test(n)) throw new Error(`gutenberg.txt: bad number "${n}" for ${id}`);
      return { id: Number(n), ...(label ? { label } : {}) };
    });
    return [id, { editions, ...(note ? { note } : {}) }];
  }));
}

export function readLexicon() {
  return lines('lexicon.txt').map((line) => {
    const [id, term, translit, lang, ideas, gloss] = cells(line);
    if (!LANGS[lang]) throw new Error(`lexicon.txt: unknown language ${lang} for ${id}`);
    return { id, term, translit: translit || '', lang, ideas: ideas.split(/\s+/).filter(Boolean), gloss };
  });
}

export function readBatches() {
  const dir = join(DATA, 'treatments');
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => ({
    file: f, ...JSON.parse(readFileSync(join(dir, f), 'utf8')),
  }));
}

export const LINK_TYPES = ['develops', 'transforms', 'rejects', 'parallels'];

const words = (s) => s.trim().split(/\s+/).filter(Boolean).length;

/** Validate one batch object against the source files. Returns a list of problems. */
export function checkBatch(batch, { ideas, works, lexicon }, { strict = true } = {}) {
  const problems = [];
  const ideaById = new Map(ideas.map((i) => [i.id, i]));
  const workById = new Map(works.map((w) => [w.id, w]));
  const termIds = new Set(lexicon.map((t) => t.id));
  const newStrands = new Map();
  for (const s of batch.newStrands ?? []) {
    if (!ideaById.has(s.idea)) problems.push(`newStrands: unknown idea "${s.idea}"`);
    if (!/^[a-z0-9-]+$/.test(s.id ?? '')) problems.push(`newStrands: bad id "${s.id}"`);
    if (!s.label) problems.push(`newStrands: ${s.idea}/${s.id} has no label`);
    newStrands.set(`${s.idea}/${s.id}`, s);
  }
  for (const t of batch.newTerms ?? []) {
    if (!/^[a-z0-9-]+$/.test(t.id ?? '')) problems.push(`newTerms: bad id "${t.id}"`);
    if (termIds.has(t.id)) problems.push(`newTerms: "${t.id}" already exists in the lexicon`);
    if (!t.term || !t.lang || !t.gloss) problems.push(`newTerms: "${t.id}" needs term, lang and gloss`);
    if (t.lang && !LANGS[t.lang]) problems.push(`newTerms: "${t.id}" has unknown lang "${t.lang}"`);
    for (const i of t.ideas ?? []) if (!ideaById.has(i)) problems.push(`newTerms: "${t.id}" names unknown idea "${i}"`);
    termIds.add(t.id);
  }
  if (!Array.isArray(batch.works)) return ['batch has no "works" array'];
  for (const entry of batch.works) {
    const w = workById.get(entry.work);
    const at = `[${entry.work}]`;
    if (!w) { problems.push(`${at} unknown work id`); continue; }
    if (!entry.blurb || words(entry.blurb) > 32) problems.push(`${at} blurb missing or over 32 words`);
    const seen = new Set();
    if (!Array.isArray(entry.treatments) || entry.treatments.length < 4) problems.push(`${at} needs at least 4 treatments`);
    for (const t of entry.treatments ?? []) {
      const here = `${at} ${t.idea}:`;
      const idea = ideaById.get(t.idea);
      if (!idea) { problems.push(`${here} unknown idea id`); continue; }
      if (seen.has(t.idea)) problems.push(`${here} idea listed twice`);
      seen.add(t.idea);
      if (![1, 2, 3].includes(t.weight)) problems.push(`${here} weight must be 1, 2 or 3`);
      if (!t.stance || words(t.stance) > 12 || t.stance.length > 90) problems.push(`${here} stance missing or too long (max 12 words)`);
      if (!t.note) problems.push(`${here} note missing`);
      else if (strict && (words(t.note) < 18 || words(t.note) > 60)) problems.push(`${here} note should be 18 to 60 words (has ${words(t.note)})`);
      if (!Array.isArray(t.strands) || t.strands.length < 1 || t.strands.length > 3) problems.push(`${here} needs 1 to 3 strands`);
      for (const s of t.strands ?? []) {
        if (!idea.strands.some((x) => x.id === s) && !newStrands.has(`${t.idea}/${s}`)) {
          problems.push(`${here} unknown strand "${s}" (options: ${idea.strands.map((x) => x.id).join(', ')})`);
        }
      }
      for (const term of t.terms ?? []) if (!termIds.has(term)) problems.push(`${here} unknown term "${term}"`);
      if ((t.terms ?? []).length > 3) problems.push(`${here} at most 3 terms`);
      if (t.loci != null && (typeof t.loci !== 'string' || t.loci.length > 80)) problems.push(`${here} loci must be a string of at most 80 characters`);
      for (const l of t.links ?? []) {
        const target = workById.get(l.to);
        if (!target) { problems.push(`${here} link to unknown work "${l.to}"`); continue; }
        if (l.to === entry.work) problems.push(`${here} link to itself`);
        if (target.year > w.year) problems.push(`${here} link to "${l.to}" (${target.year}) which is later than this work (${w.year})`);
        if (!LINK_TYPES.includes(l.type)) problems.push(`${here} link type must be one of ${LINK_TYPES.join(', ')}`);
        if (!l.note || words(l.note) > 28) problems.push(`${here} link note missing or over 28 words`);
      }
      if ((t.links ?? []).length > 2) problems.push(`${here} at most 2 links`);
    }
  }
  return problems;
}
