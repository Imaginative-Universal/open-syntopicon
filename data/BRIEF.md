# Indexing brief

We are rebuilding Mortimer Adler's Syntopicon (the idea index to the Great Books) as an open,
multilingual dataset for a website. A reader will pick an idea and see every book that treats it
laid along a timeline, or pick several books and see what they hold in common and where they part.
So entries for the same idea in different books must be **comparable**: each says, concretely and
briefly, what *this* book claims or dramatizes about *this* idea.

You are indexing a batch of works. For each work you write a one-line blurb and a set of entries
(one entry = one work's treatment of one idea).

Read `data/reference.md` first. It lists every idea with its strands, every work id, and every
term id. Use only ids found there (or declared by you under `newStrands` / `newTerms`).

## How many entries

- Wide-ranging treatises (Republic, Nicomachean Ethics, Summa, Leviathan, Critique of Pure Reason and
  their like): 14 to 20.
- Most works of philosophy, history, science, scripture: 9 to 13.
- Plays, poems, novels, speeches, short essays: 6 to 9.

Index the ideas the work really engages. Lead with its organizing themes, but also include the more
technical ideas (definition, induction, quantity, hypothesis, element, relation ...) wherever the work
is a classic place to find them. Use the post-Adler ideas (equality, power, self, suffering,
liberation, ritual, way, emptiness, gender, race, technology, alienation, unconscious, recognition,
empire) wherever they fit: they exist because the 1952 list could not see them.

## Fields of an entry

- `idea`: an idea id.
- `weight`: 3 = an organizing theme of the whole work (at most four per work); 2 = a substantial
  treatment; 1 = brief, but a passage people cite.
- `stance`: the book's position in at most 10 plain words, as a claim in the book's own voice.
  No author name, no "argues that". Good: "Justice is each part doing its own work."
  For literature, state what the action shows: "Blood vengeance must give way to the court."
- `note`: 25 to 45 words. What is actually said or shown, and the distinctive move. Name the key
  passage, example or character. No plot summary, no praise, no filler verbs ("explores",
  "delves into", "grapples with"). Write so that two notes on the same idea can be set side by side.
- `strands`: 1 to 3 strand ids from that idea's list: the positions this work itself holds or
  embodies. If it attacks a position, tag its own position, not the target. If truly none fits,
  declare a new strand under `newStrands` (sparingly; try hard to use the existing ones).
- `terms`: 0 to 3 term ids: original-language words that carry this treatment in this work, in the
  work's own language or a language it quotes or inherits. Only words that really operate in the
  text. If an important one is missing from the lexicon, declare it under `newTerms`.
- `loci`: where to look, in the standard citation form for that work (Stephanus or Bekker numbers,
  book.chapter, act.scene, canto, part/question/article, section numbers). Cite only what you are
  confident of. A correct broad locus ("Book IV") beats a precise wrong one. Use "" if unsure.
- `links`: 0 to 2. How this treatment stands to an **earlier** work in our list on the same idea.
  Aim for a link on a third to a half of your entries: they are what lets a reader trace a tradition.
  - `to`: the earlier work's id (its year must not be later than this work's).
  - `type`: one of
    - `develops`: takes up the earlier position and carries it further.
    - `transforms`: keeps the frame but changes what it means (eros becomes caritas).
    - `rejects`: argues against it or overturns it.
    - `parallels`: a strikingly similar position with no line of transmission (for instance across
      traditions that never met).
  - `note`: at most 20 words on exactly what is kept or what is changed.
  Link only where the relation is real: the author read, answers or inherits the earlier work (first
  three types), or the convergence is specific (parallels). Prefer the predecessor actually in view.
  The earlier work should plausibly have its own entry for the same idea.

## Standards

This is reference material. Do not invent passages. No quotations longer than a few words. Where
scholars disagree about a reading, give the mainstream one. Keep every statement checkable against
the text.

Plain style: short declarative sentences, no em dashes, no semicolons where a full stop will do.

## File format

Write one JSON file at the path you were given:

```json
{
  "works": [
    {
      "work": "plato-republic",
      "blurb": "Socrates builds a city in speech to find out what justice is and whether it pays.",
      "treatments": [
        {
          "idea": "justice",
          "weight": 3,
          "stance": "Justice is each part doing its own work.",
          "note": "Against Thrasymachus, Socrates finds justice writ large in a city of three classes and then in a soul of three parts. It is their harmony under reason, and so it is the soul's health and good in itself.",
          "strands": ["harmony"],
          "terms": ["dikaiosyne", "psyche"],
          "loci": "I 331c-354c; IV 427d-445e",
          "links": [
            { "to": "oresteia", "type": "transforms", "note": "Order replacing vengeance moves from the law court into the soul." }
          ]
        }
      ]
    }
  ],
  "newTerms": [
    { "id": "kallipolis", "term": "καλλίπολις", "translit": "kallípolis", "lang": "grc", "ideas": ["state"], "gloss": "The beautiful city: Socrates' name for the city built in speech." }
  ],
  "newStrands": [
    { "idea": "justice", "id": "example-id", "label": "A label of at most eight words" }
  ]
}
```

`newTerms` and `newStrands` may be empty arrays. A new term's `lang` must be one of: akk, grc, lat,
heb, san, pli, lzh, jpn, ara, fas, ita, fra, frm, spa, eng, enm, deu, dan, rus, nor, guj. Give
`term` in its own script and `translit` in Latin letters (leave `translit` as "" when they are the
same). The gloss says what the usual English rendering loses, in at most 22 words.

## Checking

Run this until it prints OK, fixing whatever it reports:

```
node scripts/check-batch.mjs <your file> <work-id> <work-id> ...
```

Pass all your work ids so it confirms none is missing. Do not edit any other file.

When done, reply with a short report: number of works and entries, the new terms and new strands you
declared, and any entry you are unsure of.
