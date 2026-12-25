# Open Syntopicon

An index of ideas across the great books, after Mortimer Adler's Syntopicon (1952), rebuilt as a
static website. It indexes terms in their original languages, lets each reading list be turned on
or off, and records the position each book takes on an idea as well as where it discusses it.

## Layout

```
data/                 the index, as plain text you can edit
  works.txt           one line per book: id | title | short | author | year | lang | place | kind | lists | note
  ideas.txt           one block per idea: id | Name | family | gloss, then indented "strand-id: label" lines
  lexicon.txt         one line per term: id | term in its own script | transliteration | lang | ideas | gloss
  canons.json         the reading lists
  treatments/*.json   the entries: what a book says on an idea (see data/BRIEF.md for the format)
  passages/*.json     quotations noted in reading each book: [where, quotation, Gutenberg number, place on the page]
  gutenberg.txt       which Project Gutenberg ebook holds each book, and what is missing from it
  gitenberg.txt       where read_books.py gets each Gutenberg text
  arcs/*.json         optional short accounts of how each idea developed: [{ idea, turns: [{ text, works: [ids] }] }]
  BRIEF.md            the instructions the entries were written to
  ARCS.md             the instructions the per-idea accounts were written to
  reference.md        generated list of every valid id, for whoever writes entries
scripts/
  compile.mjs         checks the sources and writes site/data/*.json
  check-batch.mjs     checks one treatments file
  check-arcs.mjs      checks one arcs file
  reference.mjs       regenerates data/reference.md
  check_entries.py    judges entries added from the reading against the text (paid, run by hand)
  read_books.py       reads books through the Claude API and compares them with their entries
  check-gutenberg.mjs compares gutenberg.txt with Gutenberg's catalog
site/                 the website: index.html, css/, js/, data/ (generated)
```

## Build and view

```bash
node scripts/compile.mjs
```

```bash
python3 -m http.server 8000 --directory site
```

The site is plain HTML, CSS and JavaScript modules with no build step. It loads D3 from cdnjs and
three typefaces from Google Fonts; everything else is in `site/`.

## Publishing

Each push to `main` publishes `site/` to GitHub Pages through `.github/workflows/pages.yml`.

## Checking entries against the texts

The "Read books" workflow reads books through the Claude API and compares them with their entries.
It costs money, so it starts only by hand, from the Actions tab. Give it book ids and a spending cap.
It needs a repository secret named `ANTHROPIC_API_KEY`. Results go to the `readings` branch and change
nothing on the site until someone edits the entries.

## Extending it

- **Add a book.** Add a line to `data/works.txt`, then add its entries to a file in
  `data/treatments/`. Check them with `node scripts/check-batch.mjs data/treatments/<file>.json <work-id>`.
- **Link a free text.** Add the ebook number to `data/gutenberg.txt`. A book without a line there
  gets no Gutenberg link.
- **Add a reading list.** Add a record to `data/canons.json` and put its id in the lists column of
  each book it includes.
- **Add an idea or a position.** Add it to `data/ideas.txt`. A leading `+` marks an idea that is not
  one of Adler's 102.
- **Add a term.** Add a line to `data/lexicon.txt`, then cite its id in the `terms` of any entry.

Run `node scripts/compile.mjs` afterwards. It reports books without entries, ideas with fewer than
four entries, and anything in an entry that does not match the sources.

## What the data is

About two thirds of the entries were drafted by an AI model from general knowledge of the books. A model then read the 159
books that have a usable free text, corrected the entries those texts did not bear out and added others
from them. Each added entry was then judged again against the text around its passages, and 78 of the
1,202 were corrected. The quotations in `data/passages` come from that reading and were matched to the text by a
script. The other 25 books are unchecked, no person has checked any of it, the references in `loci` are
from memory, and membership of the reading lists is approximate. The About page
of the site says the same thing at more length.

## License

MIT. See [LICENSE](LICENSE).
