// About: what the Syntopicon was, what this version changes, and how far to trust it.

import { h } from '../util.js';
import { db } from '../store.js';
import { outLink } from '../parts.js';
import { CHECKED, VERDICTS, ADDED } from '../checked.js';

// Free copies of books Project Gutenberg lacks in English, found December 2026.
// Each row: work id, [url, what the copy is], ..., then an optional remark.
const ia = (id) => `https://archive.org/details/${id}`;
const ENGLISH = [
  ['aristotle-physics', [ia('worksofaristotle0002wdro_q4j2'), 'Hardie and Gaye, 1930']],
  ['aristotle-rhetoric', ['https://github.com/PerseusDL/canonical-greekLit/tree/master/data/tlg0086/tlg038', 'Freese, 1926']],
  ['aristotle-de-anima', [ia('aristotledeanima005947mbp'), 'Hicks, 1907, with the Greek']],
  ['aristotle-metaphysics', [ia('worksofaristotle0008jasm'), 'Ross, 1908']],
  ['xunzi', [ia('in.ernet.dli.2015.103953'), 'Dubs, 1928'], 'a selection of its books'],
  ['nagarjuna', ['https://www.wisdomlib.org/buddhism/book/mulamadhyamaka-karika-english', 'Batchelor'], 'a modern version under a Creative Commons license'],
  ['anselm', [ia('stanselmeproslog00anseuoft'), 'Deane, 1903']],
  ['pizan', ['https://github.com/textcreationpartnership/A20897', 'Anslay, 1521'], 'in the spelling of its time'],
  ['galileo', [ia('dialoguesconcern00galiuoft'), 'Crew and de Salvio, 1914']],
  ['leibniz', ['https://en.wikisource.org/wiki/Monadology_(Leibniz,_tr._Latta)', 'Latta, 1898']],
  ['montesquieu', [ia('spiritoflawsinc01mont'), 'Nugent, volume 1'], [ia('spiritoflawsincl02montuoft'), 'volume 2']],
  ['hegel-phenomenology', [ia('cu31924097557171'), 'Baillie, 1910, volume 1'], [ia('phenomenologyof02hege'), 'volume 2']],
  ['hegel-history', [ia('lecturesonphilos01hege_0'), 'Sibree, 1872 printing']],
  ['capital', ['https://www.marxists.org/archive/marx/works/1867-c1/index.htm', 'Moore and Aveling, 1887']],
  ['weber', ['https://standardebooks.org/ebooks/max-weber/the-protestant-ethic-and-the-spirit-of-capitalism/talcott-parsons', 'Parsons, 1930']],
  ['to-the-lighthouse', ['https://standardebooks.org/ebooks/virginia-woolf/to-the-lighthouse', 'Standard Ebooks']],
];
const OTHER = [
  ['sima-qian', [ia('lesmemoireshisto0001edou'), 'French, Chavannes, volume 1'], 'he translated only part of the work'],
  ['ptolemy', [ia('desclaudiusptole01ptoluoft'), 'German, Manitius, 1912, volume 1'], [ia('desclaudiusptole02ptoluoft'), 'volume 2']],
  ['avicenna', [ia('diemetaphysikavi00avicuoft'), 'German, Horten, 1907']],
  ['ibn-khaldun', [ia('lesprolgomne01abdauoft'), 'French, de Slane, 1863, part 1'], [ia('lesprolgomne02abdauoft'), 'part 2'], [ia('lesprolgomne03abdauoft'), 'part 3']],
  ['copernicus', [ia('nicolaicopernici00cope_1'), 'Latin, 1543']],
  ['sor-juana', [ia('famayobrasposthu00juan'), 'Spanish, 1700']],
];
const copies = (rows) => h('ul', rows.map(([id, ...rest]) => {
  const w = db.work.get(id), links = rest.filter(Array.isArray), remark = rest.find((r) => typeof r === 'string');
  return h('li', h('a', { href: `#work-${id}` }, w.title), ', ', links.map(([url, label], i) => [i ? ', ' : '', outLink({ url, label })]), remark ? ` (${remark})` : '', '.');
}));

export function mount(root) {
  const n = (x) => x.toLocaleString();
  const links = db.all.treatments.reduce((sum, t) => sum + t.links.length, 0);
  const added = db.all.ideas.filter((i) => !i.adler);
  const strands = db.all.ideas.reduce((sum, i) => sum + i.strands.length, 0);
  const langs = new Set(db.lexicon.map((t) => t.lang)).size;
  const indexed = new Set(db.all.treatments.map((t) => t.work)).size;

  root.append(h('div.view',
    h('article.prose',
      h('h1', 'About this index'),

      h('section', h('h2', 'What the Syntopicon was'), h('div',
      h('p', 'In 1952 Encyclopaedia Britannica published Great Books of the Western World in fifty-four volumes. Volumes two and three were the Syntopicon, a word Mortimer Adler coined for “a collection of topics”. He and a large staff at the University of Chicago spent about eight years reading the set and filing passages under 102 Great Ideas, from Angel to World, divided into roughly 3,000 topics and carrying some 163,000 references.'),
      h('p', 'Its purpose was to let a reader follow one idea across every author in the set. Robert Hutchins and Adler called the exchange between those authors the Great Conversation.'))),

      h('section', h('h2', 'What this version changes'), h('div',
      h('ul',
        h('li', h('strong', 'Original-language terms are indexed. '), 'The original was built from English translations and filed under English headings, so ἀρετή, virtus, virtù and 德 were all filed under “Virtue”. Here an entry can cite the terms a book uses, in their own script, and the Terms view searches them with or without accents.'),
        h('li', h('strong', 'The old index can be compared with the new. '), 'The switch at the top of every page flips between “1952 Syntopicon”, which keeps only Adler’s 102 ideas and the books here that belong to the 1952 set, and “Expanded”, which has everything. Both show the entries written for this site. Adler’s own references are not reproduced.'),
        h('li', h('strong', 'The canon can be changed. '), 'Adler indexed 74 authors, all Western, ending with Freud. The 1990 edition, the St. John’s College program and its Eastern Classics, the Columbia Core, the Harvard Classics and Bloom’s canon each include a different set of books. Here each list can be turned on or off, and any single book can be added or removed. The map, the comparisons and every idea page then show only the books you have included.'),
        h('li', h('strong', 'Entries state a position. '), 'The Syntopicon told you where an idea is discussed and, on principle, not what is said there. Each entry here states the book’s position in a line and tags it with one or more of the positions that recur under that idea. The tags are what let the site show where two books agree, how long a position was held, and when a new position first appears.'),
        h('li', h('strong', 'Replies are recorded. '), 'Where a book develops, transforms or rejects an earlier one, the link is kept with a note, so a line of argument can be followed forward and back.'),
        h('li', h('strong', 'The list of ideas can grow. '), `Adler came to regret leaving Equality out of the 102. It is added here with ${added.length - 1} others needed for the added books: ${added.filter((i) => i.id !== 'equality').map((i) => i.name).join(', ')}.`)))),

      h('section', h('h2', 'How it was made, and how far to trust it'), h('div',
      h('p', 'The entries were drafted by Claude, an AI model: about two thirds from its general knowledge of these books, and the rest from reading them. Claude then checked the entries for 159 of the 184 books against a text, as described below. No human reader has checked them. A script checked the format of each entry: that it names a real book, idea, position and term, and that a reply points to an earlier book. The short account at the top of each idea’s page, “How the argument developed”, was drafted the same way and separately from the entries, so it sometimes names a book that has no entry under that idea.'),
      h('ul',
        h('li', 'A position stated in one line is an interpretation. Many are contested, and a different reader would file some books differently.'),
        h('li', 'A recorded reply does not always mean the later author read the earlier book. Some replies mark a position that reached the later author through intermediaries, and the note on the reply says so where that is known.'),
        h('li', '“Found in the text” opens the passages Claude noted while reading, each with a quotation that a script matched to the text it read. Where Project Gutenberg has that text, “Read it in place” opens the page at the passage. In an older browser it may open at the nearest heading or at the top. References marked “not checked” or “from memory” are the places usually cited for the point, and their numbering may differ from the edition linked.'),
        h('li', 'Coverage is selective: each book has entries for the ideas most central to it, usually thirteen to twenty-six, not for every idea it touches. A missing entry does not mean the book says nothing on the idea.'),
        h('li', 'Reading lists change. St. John’s and Columbia revise theirs regularly, and some lists name authors rather than works, so membership here is approximate. Where a list prints a different work by the same author, the book’s page says so.'),
        h('li', 'Dates for ancient works are conventional, and the time axis gives crowded centuries extra room, so distances on it are not to scale.')),
      h('p', 'The quickest way to judge the index is to open the page of a book you know well and see whether you agree with the positions it gives.'))),

      h('section', h('h2', 'What has been checked against the texts'), h('div',
      h('p', `Adler had a staff of readers. Here Claude read the books that have a usable free text, nearly all in English, noting each passage that takes a position on an idea and comparing the entries with those notes. ${n(CHECKED.size)} have been read:`),
      h('p', db.works.filter((w) => CHECKED.has(w.id)).flatMap((w, i) => [i ? ', ' : '', h('a', { href: `#work-${w.id}` }, w.title)]), '.'),
      h('p', `${n(Object.values(VERDICTS).reduce((a, b) => a + b))} entries written from memory were judged: ${n(VERDICTS.supported)} supported, ${n(VERDICTS.partly)} partly right, ${VERDICTS.wrong ? n(VERDICTS.wrong) : 'none'} wrong, and ${n(VERDICTS.unsettled)} that the notes could not settle, often because the free text holds only part of the work. Entries found partly right or wrong have been corrected.`),
      h('p', `The reading also turned up ideas these books treat that had no entry, and ${n(ADDED)} were added from the passages noted. Each of those was then judged a second time against the text around its passages. Of 1,202, 1,124 were supported and 78 were partly right and have been corrected. Where an entry fits none of the positions listed under an idea, it is left without one. No person has checked any of this.`),
      h('p', 'The comparison was made against notes, so a small error could have been missed. The Rousseau text lacks his preface and notes, and one sentence on animals in his entries rests on that preface.'),
      h('p', 'Claude also reviewed the replies between books against the corrected entries, partly from memory. Of the 1,679 where the later book’s text could be searched, 1,221 come from a text that mentions the earlier author or work somewhere, though the mention may be an editor’s and need not concern the same idea. Replies that claimed an influence without good reason were changed to parallels.'),
      h('p', `The entries for the other ${n(indexed - CHECKED.size)} books were written from memory and have not been checked, because no free text of them was found.`))),

      h('section', h('h2', 'Free copies of the older books'), h('div',
      h('p', `Project Gutenberg has an English text of ${n(db.works.filter((w) => w.gutenberg).length)} of the books here. These are free copies of others, found in December 2026. They are the copies Claude read for the comparison above. Some are scans with errors in the machine-read text.`),
      h('p', h('strong', 'In English')), copies(ENGLISH),
      h('p', h('strong', 'In another language only')), copies(OTHER),
      h('p', 'Most were published before 1931 and are out of copyright in the United States. The rules differ elsewhere, so check your own country’s before copying one.'))),

      h('section', h('h2', 'How closeness is measured'), h('div',
      h('p', 'Two books are joined on the map when they treat the same ideas. Sharing a rare idea counts for more than sharing a common one, an idea central to both books counts for more than one treated in passing, and taking the same position counts for more again. The flat map draws only each book’s strongest few ties, which you can raise or lower. In the cloud, each book is drawn toward the ideas it treats, most strongly toward those central to it. Switching to direct replies shows only recorded answers from a later book to an earlier one.'))),

      h('section', h('h2', 'What is in it now'), h('div',
      h('p', `${n(db.works.length)} books (${n(indexed)} with entries), ${n(db.all.ideas.length)} ideas divided into ${n(strands)} positions, ${n(db.all.treatments.length)} entries, ${n(links)} recorded replies, and ${n(db.lexicon.length)} terms in ${langs} languages, across ${db.canons.length} reading lists.`))),

      h('section', h('h2', 'Extending it'), h('div',
      h('p', 'The index is plain text. Books, ideas, terms and lists are each one line in a file, entries are JSON, and a small script checks them and builds the site’s data. Adding a book takes one line in the book list and a few entries. Adding a reading list takes one line and a tag on each book it includes. The new material then appears in every view.'))))));
  return () => {};
}
