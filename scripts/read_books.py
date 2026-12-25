"""Read books against the index through the Claude API, and say what the entries get wrong or leave out.

  python scripts/read_books.py --out <folder> --cap <dollars> <work-id> ...
  python scripts/read_books.py --plan <work-id> ...      fetch and split only, no API calls

Two batches at half price. The first reads each book in parts and notes every passage that takes a
position on an idea, with a quotation that is then looked for in the text. The second compares the
notes with the present entries and drafts corrections. Nothing is written to the index itself.

Each batch is sent only if its worst possible cost fits under what is left of the cap. A book that
already has results in the folder is not paid for twice, and an unfinished batch is picked up again.
Needs ANTHROPIC_API_KEY. Run it from .github/workflows/read-books.yml.
"""
import argparse, html, json, re, sys, time, unicodedata, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
READER, EDITOR = 'claude-sonnet-5-6', 'claude-opus-5-6'
PRICE = {READER: (1.0, 5.0), EDITOR: (2.0, 10.0)}  # batch dollars per million tokens, in and out
MAX_OUT = {READER: 16000, EDITOR: 32000}
PART = 36000   # characters
WAIT = 5 * 3600  # seconds before giving up; the next run picks the batch up again

load = lambda p: json.loads(Path(p).read_text())
save = lambda p, d: Path(p).write_text(json.dumps(d, ensure_ascii=False, indent=1) + '\n')


def fetch(number, repo):
    """The plain text of a Project Gutenberg book from its GITenberg copy, without the licence pages."""
    base = f'https://raw.githubusercontent.com/GITenberg/{urllib.parse.quote(repo)}/master/'
    for name in (f'{number}-0.txt', f'{number}.txt', f'{number}-8.txt', f'old/{number}.txt', f'old/{number}-0.txt'):
        try:
            raw = urllib.request.urlopen(base + name, timeout=60).read()
        except urllib.error.HTTPError as e:
            if e.code != 404: raise
            continue
        try: t = raw.decode('utf-8')
        except UnicodeDecodeError: t = raw.decode('latin-1')
        t = t.replace('\r\n', '\n')
        m = re.search(r'\*\*\*\s*START OF (THE|THIS) PROJECT[^\n]*(\n[^\n*]*\*\*\*)?', t) or re.search(r'\*END[ *]*THE SMALL PRINT[^\n]*\n', t)
        if m: t = t[m.end():]
        m = re.search(r'\n\s*(\*\*\*\s*END OF (THE|THIS) PROJECT|End of (the )?Project Gutenberg)', t)
        if m: t = t[:m.start()]
        return t.strip()
    raise SystemExit(f'no text found for ebook {number} in {repo}')


def page(url):
    """The text of one file elsewhere on the web: plain text, a scan's text, or a page with its tags removed."""
    for wait in (5, 20, 60, 0):
        try:
            raw = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'open-syntopicon-reader/1.0'}), timeout=90).read(); break
        except (urllib.error.URLError, TimeoutError) as e:
            if not wait or getattr(e, 'code', 0) in (401, 403, 404): raise SystemExit(f'{url}: {e}')
            time.sleep(wait)
    try: t = raw.decode('utf-8')
    except UnicodeDecodeError: t = raw.decode('cp1252', 'replace')
    t = t.replace('\r\n', '\n')
    if re.match(r'\s*<', t):
        if m := re.search(r'(?s)<pre\b[^>]*>(.{5000,})</pre>', t): t = m.group(1)
        t = re.sub(r'(?is)<(script|style|head|teiHeader)\b.*?</\1>', '', t)
        t = re.sub(r'(?i)</?(p|div|h\d|li|tr|br|blockquote|head|l|lg|section|dd|dt)\b[^>]*>', '\n\n', t)
        t = html.unescape(re.sub(r'<[^>]+>', '', t))
    m = re.search(r'\*\*\*\s*START OF (THE|THIS) PROJECT[^\n]*', t)
    if m: t = t[m.end():]
    m = re.search(r'\*\*\*\s*END OF (THE|THIS) PROJECT', t)
    return t[:m.start()] if m else t


def cut(t, start, end, where):
    """The part of a text between two patterns; a pattern that is given must be found."""
    for pattern, tail in ((start, True), (end, False)):
        if not pattern: continue
        m = re.search(pattern, t)
        if not m: raise SystemExit(f'{where}: "{pattern}" not found')
        t = t[m.start():] if tail else t[:m.start()]
    return t


def gather(source):
    """A book whose text is not at GITenberg, put together as data/sources.json describes."""
    out = []
    for s in source['texts']:
        t = '\n\n'.join(cut(page(u), *(s.get('page') or (None, None)), u) for u in s['urls'])
        t = cut(t, s.get('start'), s.get('end'), s['urls'][0])
        if s.get('drop'): t = re.sub(s['drop'], '', t)
        out.append(re.sub(r'(?<=[^\W\d_])[-¬]\s*\n\s*(?=[^\W\d_])', '', t))  # words broken across lines
    return '\n\n'.join(out)


def split(text):
    """Numbered paragraphs, gathered into parts of about PART characters."""
    paras = [re.sub(r'\s+', ' ', p).strip() for p in re.split(r'\n\s*\n', text)]
    parts, cur, size = [], [], 0
    for n, p in enumerate([p for p in paras if p], 1):
        cur.append(f'[{n}] {p}'); size += len(p)
        if size > PART: parts.append('\n'.join(cur)); cur, size = [], 0
    if cur: parts.append('\n'.join(cur))
    return parts


def plain(s):
    s = unicodedata.normalize('NFKD', re.sub(r'\[\d+\] |\b\d+:\d+(:\d+)?\b', '', s)).lower()
    return re.sub(r'[^a-z]+', '', re.sub(r'\[[a-z]\]', '', s))


def quoted(quote, book):
    """Whether every piece of the quotation (pieces are what an ellipsis separates) is in the book."""
    pieces = [plain(x) for x in re.split(r'\.\.\.|…', quote)]
    return any(pieces) and all(p in book for p in pieces)


def obj(**props): return {'type': 'object', 'properties': props, 'required': list(props), 'additionalProperties': False}
def arr(items): return {'type': 'array', 'items': items}
STR, NULLSTR, WEIGHT = {'type': 'string'}, {'type': ['string', 'null']}, {'type': 'integer', 'enum': [1, 2, 3]}


class Reader:
    def __init__(self, client, out, cap):
        self.client, self.out, self.cap = client, Path(out), cap
        self.out.mkdir(parents=True, exist_ok=True)
        self.spent = 0.0
        self.log = load(self.out / 'costs.json') if (self.out / 'costs.json').exists() else []

    def batch(self, stage, model, requests):
        """Send requests {id: (system, prompt, schema)} as one batch; return {id: parsed answer}."""
        pending = self.out / f'pending-{stage}.json'
        if pending.exists():
            p = load(pending); bid = p['id']
            if set(p['requests']) != set(requests): raise SystemExit(f"{stage}: batch {bid} is unfinished. Run it again first with these books: {' '.join(sorted({c.split('__')[0] for c in p['requests']}))}")
            print(f'{stage}: picking up batch {bid}')
        else:
            if not requests: return {}
            pin, pout = PRICE[model]; tokens = 0; reqs = []
            for cid, (system, prompt, schema) in requests.items():
                sys_ = [{'type': 'text', 'text': system, 'cache_control': {'type': 'ephemeral'}}]
                msgs = [{'role': 'user', 'content': prompt}]
                tokens += self.client.messages.count_tokens(model=model, system=sys_, messages=msgs).input_tokens + 6000
                reqs.append({'custom_id': cid, 'params': {'model': model, 'max_tokens': MAX_OUT[model], 'system': sys_, 'messages': msgs,
                    'output_config': {'effort': 'medium', 'format': {'type': 'json_schema', 'schema': schema}}}})
            worst = tokens * pin * 1.25 / 1e6 + len(reqs) * MAX_OUT[model] * pout / 1e6  # 1.25: every cache write paid for
            left = self.cap - self.spent
            print(f'{stage}: {len(reqs)} requests, about {tokens:,} tokens in, at most ${worst:.2f}; ${left:.2f} left under the cap')
            if worst > left: raise SystemExit('Stopped before sending: the worst case is over the cap.')
            bid = self.client.messages.batches.create(requests=reqs).id
            save(pending, {'id': bid, 'model': model, 'requests': list(requests)}); print(f'{stage}: sent batch {bid}', flush=True)
        end = time.time() + WAIT
        while (b := self.client.messages.batches.retrieve(bid)).processing_status != 'ended':
            if time.time() > end: raise SystemExit(f'{stage}: still running. Run this again to pick it up.')
            time.sleep(30)
        good, bad, use = {}, {}, dict(input=0, cache_write=0, cache_read=0, output=0)
        for r in self.client.messages.batches.results(bid):
            if r.result.type != 'succeeded':
                err = getattr(getattr(r.result, 'error', None), 'error', None)
                bad[r.custom_id] = f'{r.result.type} {getattr(err, "message", "")}'.strip(); continue
            m = r.result.message; u = m.usage
            use['input'] += u.input_tokens; use['output'] += u.output_tokens
            use['cache_write'] += u.cache_creation_input_tokens or 0; use['cache_read'] += u.cache_read_input_tokens or 0
            text = [x.text for x in m.content if x.type == 'text']
            if m.stop_reason != 'end_turn' or not text: bad[r.custom_id] = m.stop_reason; continue
            good[r.custom_id] = json.loads(text[-1])
        pin, pout = PRICE[model]
        cost = (use['input'] * pin + use['cache_write'] * pin * 1.25 + use['cache_read'] * pin * 0.1 + use['output'] * pout) / 1e6
        self.spent += cost
        self.log.append(dict(stage=stage, model=model, batch=bid, answered=len(good), failed=bad, tokens=use, dollars=round(cost, 4)))
        save(self.out / 'costs.json', self.log); pending.unlink()
        print(f'{stage}: {len(good)} answered, {len(bad)} failed {bad or ""}, ${cost:.2f}', flush=True)
        return good


def main():
    a = argparse.ArgumentParser(); a.add_argument('works', nargs='+'); a.add_argument('--out', default='readings')
    a.add_argument('--cap', type=float, default=5); a.add_argument('--plan', action='store_true'); a = a.parse_args()
    works = {w['id']: w for w in load(ROOT / 'site/data/works.json')}
    ideas = load(ROOT / 'site/data/ideas.json'); entries = load(ROOT / 'site/data/treatments.json')
    repos = dict(re.split(r'\s*\|\s*', l.strip(), maxsplit=1) for l in (ROOT / 'data/gitenberg.txt').read_text().splitlines() if l.strip() and l[0] != '#')
    sources = load(ROOT / 'data/sources.json'); books = {}
    for k in dict.fromkeys(a.works):
        if k not in works: raise SystemExit(f'unknown book {k}')
        nums = [str(e['id']) for e in (works[k].get('gutenberg') or {}).get('editions', [])]
        if k not in sources and (not nums or any(n not in repos for n in nums)): raise SystemExit(f'{k}: no source text recorded')
        text = gather(sources[k]) if k in sources else '\n\n'.join(fetch(n, repos[n]) for n in nums)
        books[k] = dict(parts=split(text), plain=plain(text))
        print(f"{k}: {len(text.split()):,} words, {len(books[k]['parts'])} parts")
    if a.plan: return

    import anthropic
    run = Reader(anthropic.Anthropic(), a.out, a.cap)
    ids = [i['id'] for i in ideas]; strands = {i['id']: {s['id'] for s in i['strands']} for i in ideas}
    listing = '\n'.join(f"{i['id']} | {i['name']}: {i['gloss']} | positions: " + '; '.join(f"{s['id']}={s['label']}" for s in i['strands']) for i in ideas)
    IDEA = {'type': 'string', 'enum': ids}
    title = lambda k: f"{works[k]['author']}, {works[k]['title']}"

    read_sys = ('You read great books closely for an index of ideas like Adler\'s Syntopicon. You are given one part of a book, in order, with '
        'numbered paragraphs. Read all of it and note each passage that takes a position on one of the ideas below. Record what is really there, '
        'usually 10 to 25 passages in a part, and do not pad. Skip an editor\'s or translator\'s introduction, notes and contents, and any other '
        'work printed in the same volume.\n\nFor each passage give: idea, its id; where, the book, chapter, act, scene or section as the text '
        'names it, then the paragraph number; quote, 8 to 25 words copied exactly, in the language of the text; stance, one plain English sentence saying what position is taken and, '
        'in a play, story or dialogue, who takes it; position, the id of a listed position under that idea that fits, or null; weight, 3 for an '
        'organizing theme, 2 for a substantial treatment, 1 for a brief but notable one.\n\nThe ideas and their positions:\n' + listing)
    notes_schema = obj(notes=arr(obj(idea=IDEA, where=STR, quote=STR, stance=STR, position=NULLSTR, weight=WEIGHT)))
    without = {k: set(sources.get(k, {}).get('without', [])) for k in books}  # parts the reader declined, twice
    todo = {}
    for k, b in books.items():
        f = run.out / f'{k}-notes.json'
        b['old'] = load(f) if f.exists() else dict(read=[], notes=[])
        if len(b['old']['read']) == len(b['parts']): print(f'{k}: already read')
        for i, p in enumerate(b['parts'], 1):
            if i in b['old']['read'] or i in without[k]: continue
            todo[f'{k}__{i}'] = (read_sys, f"The book is {title(k)}. This is part {i} of {len(b['parts'])}.\n\n<text>\n{p}\n</text>", notes_schema)
    got = run.batch('read', READER, todo)
    for k, b in books.items():
        mine = {int(c.split('__')[1]): v['notes'] for c, v in got.items() if c.split('__')[0] == k}
        if not mine: continue
        out = b['old']['notes']
        for i in sorted(mine):
            for x in mine[i]:
                x['part'] = i; x['found'] = quoted(x['quote'], b['plain'])
                if x['position'] not in strands[x['idea']]: x['position'] = None
                out.append(x)
        save(run.out / f'{k}-notes.json', dict(parts=len(b['parts']), read=sorted({*mine, *b['old']['read']}), notes=sorted(out, key=lambda x: x['part'])))
        print(f"{k}: {len(out)} passages, {sum(not x['found'] for x in out)} quotations not found, {len(mine)} of {len(b['parts'])} parts")

    edit_sys = ('You edit an index of ideas in great books. Its entries were first written from memory. A reader has since gone through the book '
        'and noted passages with quotations. Judge each present entry strictly and fairly against those notes: supported, partly, wrong, or '
        'unsettled when the notes do not show it either way. The notes are a selection, so silence alone is not an error. Say what is wrong in one '
        'sentence, or null. For an entry that is partly right or wrong, give a corrected stance and note, else null.\n\nThen list the ideas '
        'most central to the book that have no entry, eight at most and fewer if fewer deserve it, and draft one for each. Leave out any that would '
        'mostly repeat a present entry. A stance is at most 10 plain words, the book\'s own claim. A note is 25 to '
        '45 words: what is said or shown, naming the passage, example or character. Short declarative sentences, no praise, no metaphors, no em '
        'dashes, no quotation longer than a few words. Use only what the notes support. positions are 1 to 3 position ids from that idea\'s list, '
        'or empty if none fits. where names the places in the book.\n\nThe ideas and their positions:\n' + listing)
    N = {'type': 'integer'}
    edit_schema = obj(
        entries=arr(obj(idea=IDEA, verdict={'type': 'string', 'enum': ['supported', 'partly', 'wrong', 'unsettled']}, problem=NULLSTR, stance=NULLSTR, note=NULLSTR, evidence=arr(N))),
        missing=arr(obj(idea=IDEA, weight=WEIGHT, stance=STR, note=STR, positions=arr(STR), where=STR, evidence=arr(N))))
    todo = {}
    for k in books:
        f = run.out / f'{k}-notes.json'
        if (run.out / f'{k}-audit.json').exists() or not f.exists(): continue
        n = load(f)
        if len({*n['read'], *without[k]}) < n['parts']: print(f'{k}: not every part was read, so its entries are not judged'); continue
        rows = '\n'.join(f"{i}. {x['idea']} ({x['position']}, {x['weight']}) {x['where']}: \"{x['quote']}\" {x['stance']}" for i, x in enumerate(n['notes'], 1) if x['found'])
        now = [{q: e[q] for q in ('idea', 'stance', 'note', 'strands', 'loci')} for e in entries if e['work'] == k]
        todo[k] = (edit_sys, f"The book is {title(k)}.\n\n<present_entries>\n{json.dumps(now, ensure_ascii=False)}\n</present_entries>\n\n<notes>\n{rows}\n</notes>\n\n"
            + (f"Part {', '.join(map(str, sorted(without[k])))} of {n['parts']} could not be read, so the notes have a gap there.\n\n" if without[k] else '') +
            'evidence is a list of the note numbers you relied on.', edit_schema)
    for k, v in run.batch('edit', EDITOR, todo).items():
        save(run.out / f'{k}-audit.json', v)
        print(k, {s: sum(e['verdict'] == s for e in v['entries']) for s in ('supported', 'partly', 'wrong', 'unsettled')}, len(v['missing']), 'missing')
    print(f'This run cost about ${run.spent:.2f}.')
    if any(l['failed'] for l in run.log): print('Some requests failed; see costs.json.')


if __name__ == '__main__': main()
