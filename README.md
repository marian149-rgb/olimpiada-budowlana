# Budowlana Olimpiada – trening (PWA)

Aplikacja w stylu Duolingo do nauki na Olimpiadę Wiedzy o Procesie Inwestycyjno-Budowlanym.
Statyczna strona (folder `docs/`), bez logowania; postęp w localStorage telefonu; działa offline.

- `build_data.py` – generuje `docs/questions.json` z plików danych PDF-ów (`/workspace/test-corka/work/d_*.py`, `/workspace/test-corka/w5/data_*.py`). Treści nie przepisujemy ręcznie.
- `check_content.py` – porównuje questions.json z 8 PDF-ami (`pdftotext`): liczba pytań, klucz odpowiedzi, dosłowny tekst pytań/odpowiedzi/wyjaśnień/podstaw prawnych.
- `tests/e2e.js` – test Playwright w widoku iPhone 13 (`node tests/e2e.js [URL]`), zrzuty w `/workspace/olimpiada-quiz-shots/`.
- `deploy.sh` – utworzenie publicznego repo `marian149-rgb/olimpiada-budowlana` i GitHub Pages (main, /docs). Wymaga `gh auth login`.

Przebudowa po zmianie danych:
    /workspace/test-corka/venv/bin/python build_data.py && /workspace/test-corka/venv/bin/python check_content.py
Po każdej zmianie plików aplikacji podbij `CACHE` w `docs/sw.js`, żeby telefony pobrały nową wersję.
