# Brief: the course of an idea

For each idea you are given, write a short account of how the argument about it moves through the
books in this index: where it begins, what holds steady, where it turns, and where it stands in the
most recent books. A reader sees it at the top of the idea's page, above a chart of positions and
the individual entries. It is the thread that lets them follow a tradition.

## Sources of truth

- `data/reference.md` lists every idea with its positions ("strands") and every work id with title,
  author and year. Cite only work ids that appear there. Read the strands for each idea first: your
  account should make sense of them, and may name them in plain words.
- Write from your knowledge of the books. Say only what you are confident the book holds. If you are
  unsure a book treats the idea, leave it out.

## Format

One JSON file, an array with one object per idea:

```json
[
  { "idea": "justice", "turns": [
    { "text": "…", "works": ["plato-republic", "aristotle-ethics"] },
    { "text": "…", "works": ["hobbes"] }
  ] }
]
```

## Rules

- 3 to 6 turns per idea, in chronological order. A turn is one stage of the argument.
- Each turn is 25 to 50 words, one to three plain sentences. State what the books at that stage hold
  and how that keeps or changes what came before. Name authors or books in the sentence.
- `works` lists the 1 to 4 work ids that carry that turn, earliest first. Every book named in the
  text should be in `works`, and the earliest work of each turn must not be earlier than the
  earliest work of the turn before.
- Cover the whole shelf where the idea really lives there. If the Analects, the Gita, the Qur'an or
  Nagarjuna take up the idea, give them a turn or a place in one; do not add them for show.
- At least one turn should say what stayed the same, and at least one what changed.
- Plain, direct prose. No dashes, no semicolons, no rhetorical questions, no "not X but Y" flourishes,
  no hedging words such as "arguably" or "perhaps". No quotation longer than five words.
- Do not write an introduction or conclusion about "the conversation" or "the tradition". Every
  sentence should carry a claim about what a book holds.

## Check

Run `node scripts/check-arcs.mjs data/arcs/<your-file>.json <idea ids…>` from `/home/user/syntopicon`
and fix everything it reports until it prints OK. Write only your own file. Do not edit any other
file in the project.
