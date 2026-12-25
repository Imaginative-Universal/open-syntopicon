"""Check the entries that were added from the reading a second time, against the book itself, through the Claude API.

  python scripts/check_entries.py --out <folder> --cap <dollars> all | <work-id> ...
  python scripts/check_entries.py --out <folder> --plan all      gather the passages only, no API calls

<folder> holds the results of read_books.py. Each added entry was drafted from notes. Here it is judged
against the text around the passages those notes came from. Nothing is written to the index itself.
Batches go out in two halves, each only if its worst possible cost fits under what is left of the cap.
"""
import argparse, re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import read_books as rb
from read_books import ROOT, EDITOR, STR, NULLSTR, arr, obj, load, save

AROUND = 1000  # characters of the book shown on each side of a noted quotation
rb.MAX_OUT[EDITOR] = 12000

SYSTEM = ('You check an index of ideas in great books. Each entry gives a stance, the book\'s own claim in a line; a note on what is said or '
    'shown; and the positions it is filed under. It was drafted from a reader\'s notes, without the book at hand. You are given the entries for '
    'one book and, for each, the text around the passages it rests on.\n\nCheck every claim in the stance and the note against that text: who speaks, '
    'what is said, whether the author holds it or only reports it, names, numbers and events. Judge strictly and fairly: supported; partly, when '
    'some claim is false or overstated; wrong, when the entry misstates the passage; unsettled, when the text given does not show a claim '
    'either way. An entry may simplify, and leaving something out is an error only if it misleads. Do not mark an entry down for a claim you know to be '
    'true of the book because it lies outside the text given: call it supported if the rest holds, and say so in problem.\n\nproblem is one sentence, or null. For partly '
    'and wrong give a corrected stance and note, else null. A stance is at most 10 plain words. A note is 25 to 45 words in short declarative '
    'sentences: no praise, no metaphors, no em dashes, no quotation longer than a few words. Change only what is wrong. misfiled lists the '
    'position ids that plainly do not fit the entry, usually none.')


def places(quotes, text, plain, index):
    """The stretches of the book around the quotations, joined where they overlap."""
    spans = []
    for q in quotes:
        for piece in re.split(r'\.\.\.|…', q):
            p = rb.plain(piece); at = plain.find(p) if len(p) > 11 else -1
            if at >= 0: spans.append([max(0, index[at] - AROUND), min(len(text), index[at + len(p) - 1] + AROUND)]); break
    out = []
    for s in sorted(spans):
        if out and s[0] <= out[-1][1]: out[-1][1] = max(s[1], out[-1][1])
        else: out.append(s)
    return ['…' + text[a:b].strip() + '…' for a, b in out]


def flatten(text):
    """The text on one line, its bare letters as read_books.plain leaves them, and where each letter stands."""
    text = re.sub(r'\s+', ' ', text)
    skip = [False] * len(text)
    for m in re.finditer(r'\[\d+\] |\b\d+:\d+(:\d+)?\b|\[[A-Za-z]\]', text): skip[m.start():m.end()] = [True] * (m.end() - m.start())
    letters, index = [], []
    for i, c in enumerate(text):
        if skip[i]: continue
        for d in rb.unicodedata.normalize('NFKD', c).lower():
            if 'a' <= d <= 'z': letters.append(d); index.append(i)
    return text, ''.join(letters), index


def main():
    a = argparse.ArgumentParser(); a.add_argument('works', nargs='+'); a.add_argument('--out', default='readings')
    a.add_argument('--cap', type=float, default=5); a.add_argument('--plan', action='store_true'); a = a.parse_args()
    out = Path(a.out); works = {w['id']: w for w in load(ROOT / 'site/data/works.json')}
    ideas = {i['id']: i for i in load(ROOT / 'site/data/ideas.json')}; entries = load(ROOT / 'site/data/treatments.json')
    repos = dict(re.split(r'\s*\|\s*', l.strip(), maxsplit=1) for l in (ROOT / 'data/gitenberg.txt').read_text().splitlines() if l.strip() and l[0] != '#')
    sources = load(ROOT / 'data/sources.json')
    todo = [k for k in works if (a.works == ['all'] or k in a.works) and (out / f'{k}-audit.json').exists() and not (out / f'{k}-second.json').exists()]

    def prepare(k):
        try:
            text = rb.gather(sources[k]) if k in sources else '\n\n'.join(rb.fetch(str(e['id']), repos[str(e['id'])]) for e in works[k]['gutenberg']['editions'])
        except (Exception, SystemExit) as e: return k, None, 0, f'no text: {e}'
        text, plain, index = flatten(text); notes = load(out / f'{k}-notes.json')['notes']; blocks = []; none = []
        for m in load(out / f'{k}-audit.json')['missing']:
            e = next((e for e in entries if e['work'] == k and e['idea'] == m['idea']), None)
            if not e: continue
            i = ideas[e['idea']]; label = {s['id']: s['label'] for s in i['strands']}
            near = places([notes[n - 1]['quote'] for n in m['evidence'] if 0 < n <= len(notes)][:8], text, plain, index)
            if not near: none.append(e['idea']); continue
            blocks.append(f"<entry idea=\"{e['idea']}\">\nIdea: {i['name']}. {i['gloss']}\nStance: {e['stance']}\nNote: {e['note']}\nPositions: "
                + '; '.join(f'{s}={label[s]}' for s in e['strands']) + '\n<text>\n' + '\n\n'.join(near) + '\n</text>\n</entry>')
        w = works[k]
        return k, f"The book is {w['author']}, {w['title']}.\n\n" + '\n\n'.join(blocks), len(blocks), f'no passage found for {none}' if none else ''

    requests = {}; total = 0
    schema = obj(entries=arr(obj(idea=STR, verdict={'type': 'string', 'enum': ['supported', 'partly', 'wrong', 'unsettled']}, problem=NULLSTR, stance=NULLSTR, note=NULLSTR, misfiled=arr(STR))))
    with ThreadPoolExecutor(6) as pool:
        for k, prompt, n, trouble in pool.map(prepare, todo):
            if trouble: print(f'{k}: {trouble}')
            if n: requests[k] = (SYSTEM, prompt, schema); total += n
    print(f'{len(requests)} books, {total} entries, {sum(len(p) for _, p, _ in requests.values()):,} characters')
    if a.plan: return

    import anthropic
    run = rb.Reader(anthropic.Anthropic(), out, a.cap)
    ids = list(requests); half = (len(ids) + 1) // 2
    for n, part in enumerate((ids[:half], ids[half:]), 1):
        for k, v in run.batch(f'second{n}', EDITOR, {k: requests[k] for k in part}).items(): save(out / f'{k}-second.json', v)
    print(f'This run cost about ${run.spent:.2f}.')


if __name__ == '__main__': main()
