# -*- coding: utf-8 -*-
"""Kontrola treści: porównuje web/questions.json z gotowymi PDF-ami (pdftotext)."""
import json, re, subprocess, html, sys, os
HERE = os.path.dirname(os.path.abspath(__file__))
Z = '/workspace/test-corka/zestaw/'
PDF = {'v-okr-2026':'2026_edycja-V_okregowy','v-cen-2026':'2026_edycja-V_centralny','v-szk-2025':'2025_edycja-V_szkolny','iv-okr-2025':'2025_edycja-IV_okregowy','iv-szk-2024':'2024_edycja-IV_szkolny','iii-cen-2024':'2024_edycja-III_centralny','ii-okr-2023':'2023_edycja-II_okregowy','i-woj-2022':'2022_edycja-I_wojewodzki-okregowy'}
data = json.load(open(os.path.join(HERE, 'docs', 'questions.json'), encoding='utf-8'))
def norm(s): return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', s))).strip()
def nospace(s): return re.sub(r'\s+', '', s)
problems = []; summary = []
for t in data['tests']:
    fn = Z + PDF[t['id']] + '_odpowiedzi.pdf'
    txt = subprocess.run(['pdftotext', fn, '-'], capture_output=True, text=True).stdout
    flat = nospace(txt.replace('\x0c', ' '))
    key = txt.split('Klucz odpowiedzi')[-1]
    # klucz: "12 – B*" (work) albo "12. B*" (w5)
    ent = re.findall(r'(\d{1,2}a?)\s*(?:–|\.)\s*(A/B|B/C|A/C|[ABC]|—|opis\.)(\*?)', key)
    keymap = {}
    for n, a, star in ent:
        if n not in keymap: keymap[n] = (a, star)
    qs = t['questions']
    labels = re.findall(r'(?:Poprawna|Wzorcowa) odpowiedź:', txt)
    row = dict(test=t['id'], app=len(qs), pdf_key=len(keymap), pdf_part2=len(labels), mismatches=0, text_missing=0)
    if len(keymap) != len(qs) or len(labels) != len(qs):
        problems.append('%s: liczba pytań app=%d, klucz PDF=%d, część 2 PDF=%d' % (t['id'], len(qs), len(keymap), len(labels)))
    for q in qs:
        k = keymap.get(q['n'])
        exp = 'opis.' if q['open'] else q['answerRaw']
        if not k:
            problems.append('%s pyt. %s: brak w kluczu PDF' % (t['id'], q['n'])); row['mismatches'] += 1; continue
        if k[0] != exp:
            problems.append('%s pyt. %s: app=%s, klucz PDF=%s' % (t['id'], q['n'], exp, k[0])); row['mismatches'] += 1
        # correct[] zgodne z literami z klucza
        if not q['open'] and q['correct'] != [c for c in 'ABC' if c in k[0]]:
            problems.append('%s pyt. %s: correct=%s vs klucz %s' % (t['id'], q['n'], q['correct'], k[0])); row['mismatches'] += 1
        # dosłowna zgodność tekstu (bez spacji, bo PDF łamie wiersze)
        for field in ['q', 'why', 'basis'] + (['note'] if q['note'] else []):
            if nospace(norm(q[field])) not in flat:
                problems.append('%s pyt. %s: pole %s nie występuje dosłownie w PDF' % (t['id'], q['n'], field)); row['text_missing'] += 1
        for L, o in q['opts'].items():
            if nospace(norm(o)) not in flat:
                problems.append('%s pyt. %s: odpowiedź %s nie występuje dosłownie w PDF' % (t['id'], q['n'], L)); row['text_missing'] += 1
        if q['wt'] and q['wt'].get('text') and nospace(norm(q['wt']['text'])) not in flat:
            problems.append('%s pyt. %s: uwaga o nowym WT nie występuje w PDF' % (t['id'], q['n'])); row['text_missing'] += 1
    summary.append(row)
for r in summary: print(r)
print('PROBLEMY:', len(problems))
for p in problems: print(' -', p)
sys.exit(1 if problems else 0)
