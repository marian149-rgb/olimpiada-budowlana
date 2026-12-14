# -*- coding: utf-8 -*-
"""Regeneruje web/questions.json z plików danych, z których powstały PDF-y w /workspace/test-corka/zestaw/.
Nic nie jest przepisywane ręcznie: tekst pytań, odpowiedzi, wyjaśnień i podstaw prawnych pochodzi 1:1 z d_*.py / data_*.py.
Uruchom: /workspace/test-corka/venv/bin/python build_data.py
"""
import json, re, sys, html, importlib, importlib.util, os
WORK = '/workspace/test-corka/work'
W5 = '/workspace/test-corka/w5'
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'docs', 'questions.json')
sys.path.insert(0, WORK)

# te same funkcje co w work/gen.py (clean usuwa nagłówki stron z arkusza)
BAD = re.compile(r'\s*\d{1,2} (MARCA|LISTOPADA|GRUDNIA|LUTEGO|KWIETNIA) \d{4} r\.? ETAP \S+( GODZINA: \d{1,2}:\d{2})?\s*')
def clean(s): return BAD.sub(' ', s).strip()
def esc(s): return html.escape(s, quote=False)
ALLOWED = re.compile(r'&lt;(/?)(b|i)&gt;')
def safe_markup(s):
    """dane w5 zawierają znaczniki <b>/<i> (tak jak w PDF) – zostawiamy tylko je, resztę escapujemy"""
    return ALLOWED.sub(lambda m: '<%s%s>' % (m.group(1), m.group(2)), html.escape(s, quote=False))
def plain(s): return re.sub(r'<[^>]+>', '', s)

# kolejność = kolejność wysyłki PDF-ów 1/8 … 8/8
TESTS = [
  ('v-okr-2026', 'work', 'd_vokr', 'V edycja · okręgowy · 2026'),
  ('v-cen-2026', 'w5', 'data_2026c', 'V edycja · centralny · 2026'),
  ('v-szk-2025', 'work', 'd_vszk', 'V edycja · szkolny · 2025'),
  ('iv-okr-2025', 'work', 'd_ivokr', 'IV edycja · okręgowy · 2025'),
  ('iv-szk-2024', 'work', 'd_ivszk', 'IV edycja · szkolny · 2024'),
  ('iii-cen-2024', 'w5', 'data_2024c', 'III edycja · centralny · 2024'),
  ('ii-okr-2023', 'w5', 'data_2023o', 'II edycja · okręgowy · 2023'),
  ('i-woj-2022', 'w5', 'data_2022', 'I edycja · wojewódzki · 2022'),
]

def letters(raw):
    return [c for c in 'ABC' if c in raw] if raw not in ('—', '') else []

def from_work(tid, mod):
    d = importlib.import_module(mod)
    qs = json.load(open(d.QFILE, encoding='utf-8'))
    new = getattr(d, 'NEW', {})
    out = []
    for q in qs:
        n = q['n']; a = d.ANS[n]
        raw, why, basis = a[0], a[1], a[2]
        pew = a[3] if len(a) > 3 else 'wysoka'; note = a[4] if len(a) > 4 else ''
        is_open = not q['o']
        item = dict(id='%s-%s' % (tid, n), n=str(n), q=esc(clean(q['q'])),
                    opts={k: esc(clean(v)) for k, v in q['o'].items()},
                    answerRaw=raw, correct=[] if is_open else letters(raw),
                    answerLabel=('' if is_open else (raw if raw in ('A', 'B', 'C') else (a[5] if len(a) > 5 else raw))),
                    modelAnswer=esc(a[5]) if is_open and len(a) > 5 else '',
                    why=esc(why), basis=esc(basis), confidence=pew,
                    note=esc(note), open=is_open, wt=None)
        if n in new:
            kind, txt = new[n]
            item['wt'] = dict(kind=kind, text=esc(txt))
        out.append(item)
    info = dict(title=esc(d.TITLE), sub=esc(d.SUB), notes=[esc(x) for x in [getattr(d, 'STATE', ''), getattr(d, 'KEYNOTE', ''), getattr(d, 'LAWSUM', '')] if x])
    return out, info

WT_DIFF = re.compile(r'Nieaktualne według nowych WT|żadna z odpowiedzi nie byłaby|żadna odpowiedź nie jest dokładnie poprawna')
WT_SAME = re.compile(r'nadal poprawne|nadal [ABC]\b|[ABC] pozostaje|odległość 15 m została')
WT_ANY = re.compile(r'nowe WT|nowych WT|1\.12\.2026')
def from_w5(tid, mod):
    spec = importlib.util.spec_from_file_location(mod, os.path.join(W5, mod + '.py'))
    d = importlib.util.module_from_spec(spec); spec.loader.exec_module(d)
    out = []
    for q in d.Q:
        n, qq, opts, ans, why, law, conf, note = q
        item = dict(id='%s-%s' % (tid, n), n=str(n), q=safe_markup(qq),
                    opts={'ABCD'[i]: safe_markup(o) for i, o in enumerate(opts)},
                    answerRaw=ans, correct=letters(ans), answerLabel=ans, modelAnswer='',
                    why=safe_markup(why), basis=safe_markup(law), confidence=conf,
                    note=safe_markup(note), open=False, wt=None)
        if note and WT_DIFF.search(note):
            item['wt'] = dict(kind='diff', text=None)   # tekst = note (pokazywany niżej), bez duplikowania
        elif note and WT_ANY.search(note):
            # „odpowiedź bez zmian” tylko gdy uwaga mówi to wprost; w innym wypadku ogólne „od 1.12.2026 jest inaczej”
            item['wt'] = dict(kind='same' if WT_SAME.search(note) else 'diff', text=None)
        out.append(item)
    info = dict(title=safe_markup(d.TITLE), sub=safe_markup(getattr(d, 'INTRO', '')),
                notes=[safe_markup(x) for x in getattr(d, 'NOTES', [])] + [safe_markup(x) for x in getattr(d, 'KEYNOTES', [])])
    return out, info

# ---------- zmiany: nowe WT od 1.12.2026 / zmiana prawa po dacie testu (tylko istniejące teksty z danych) ----------
def change_for(it):
    if it['wt']:
        text = it['wt']['text'] if it['wt']['text'] else it['note']
        return dict(section='law' if it['wt']['kind'] == 'law' else 'wt', kind=it['wt']['kind'], text=text)
    # uwagi o zmianie prawa zapisane w polu „Uwaga”, nieoznaczone wcześniej
    n = plain(it['note'])
    if re.match(r'^(Od|Do) \d+\.\d+\.\d{4} ', n) or 'był zmieniany' in n:
        return dict(section='law', kind='law', text=it['note'])
    return None

# ---------- tematy (heurystyka; wpływa tylko na grupowanie) ----------
TOPICS = [
  ('wt', 'Warunki techniczne'),
  ('projekt', 'Projekt budowlany'),
  ('pnb', 'Pozwolenie na budowę'),
  ('zgl', 'Zgłoszenie i roboty bez formalności'),
  ('uczestnicy', 'Kierownik budowy i uczestnicy procesu'),
  ('uprawnienia', 'Uprawnienia budowlane'),
  ('dziennik', 'Rozpoczęcie budowy, dziennik, tablica'),
  ('odbiory', 'Odbiory i użytkowanie'),
  ('nadzor', 'Samowole, nadzór, katastrofy, organy'),
  ('utrzymanie', 'Utrzymanie obiektów i kontrole'),
  ('definicje', 'Definicje (art. 3)'),
  ('plan', 'Planowanie przestrzenne'),
  ('etyka', 'Kodeks etyki PIIB'),
  ('inne', 'Inne'),
]
def arts(basis):
    b = re.sub(r'§\s*\d+', ' ', basis)
    return set(int(x) for x in re.findall(r'art\.\s*(\d+)', b))
def topics_for(it):
    q = plain(it['q']).lower(); b = plain(it['basis']); bl = b.lower()
    o = ' '.join(plain(v) for v in it['opts'].values()).lower()
    A = arts(b); t = []
    def add(x):
        if x not in t: t.append(x)
    if 'kodeks' in bl: add('etyka')
    if re.search(r'\bWT\b|warunk\w* techniczn', b) or 'warunk' in q and 'techniczn' in q and 'budynk' in q: add('wt')
    if 'rozp. o projekcie' in bl or 'RPB' in b or A & {34, 35, 36} or re.search(r'projekt\w* (budowlan|techniczn|zagospodarowania|architektoniczno)', q): add('projekt')
    if A & {28, 32, 33, 35, 36, 37, 38, 39, 40} or 'pozwoleni' in q and 'budow' in q: add('pnb')
    if A & {29, 30, 31} or 'zgłosz' in q: add('zgl')
    if A & {17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27} or re.search(r'kierownik|inspektor\w* nadzoru inwestorskiego|projektant|inwestor|uczestnik', q): add('uczestnicy')
    if A & {12, 13, 14, 15, 16} or re.search(r'uprawnie|samodzieln\w* funkcj|praktyk', q): add('uprawnienia')
    if A & {41, 42, 43, 44, 45, 46, 47} or re.search(r'dziennik|tablic|rozpoczęci|prace przygotowawcze|plan bioz|bezpieczeństwa i ochrony zdrowia', q): add('dziennik')
    if A & {54, 55, 56, 57, 58, 59} or re.search(r'użytkowani|odbior|zakończeni', q): add('odbiory')
    if A & {48, 49, 50, 51, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84} or re.search(r'samowol|katastrof|rozbiórk|wstrzym|nadzoru budowlanego|administracji architektoniczno', q): add('nadzor')
    if A & {60, 61, 62, 63, 64, 65} or re.search(r'kontrol|książk|utrzymani|zarządc', q): add('utrzymanie')
    if 3 in A or re.search(r'rozumie się|należy przez to rozumieć', q): add('definicje')
    if 'upzp' in bl or 'planowaniu i zagospodarowaniu' in bl or re.search(r'miejscow\w* plan|warunk\w* zabudowy|zagospodarowania przestrzennego|plan\w* ogóln', q): add('plan')
    if not t: add('inne')
    return t

data = dict(generated=None, tests=[], topics=[dict(id=k, name=v) for k, v in TOPICS])
for tid, kind, mod, short in TESTS:
    qs, info = (from_work if kind == 'work' else from_w5)(tid, mod)
    for it in qs: it['topics'] = topics_for(it)
    for it in qs: it['change'] = change_for(it)
    data['tests'].append(dict(id=tid, short=short, source=mod, **info, questions=qs))
import datetime
data['generated'] = datetime.datetime.now().strftime('%Y-%m-%d %H:%M')
os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump(data, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
tot = sum(len(t['questions']) for t in data['tests'])
print('OK', OUT, 'testy:', len(data['tests']), 'pytania:', tot)
for t in data['tests']:
    print(' ', t['id'], len(t['questions']), 'otwarte:', sum(q['open'] for q in t['questions']), 'bez poprawnej:', sum((not q['open']) and not q['correct'] for q in t['questions']), 'wiele:', sum(len(q['correct']) > 1 for q in t['questions']), 'wt:', sum(bool(q['wt']) for q in t['questions']))
from collections import Counter
print(Counter(x for t in data['tests'] for q in t['questions'] for x in q['topics']))
