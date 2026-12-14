// E2E: node e2e.js [BASE_URL]
const { chromium, devices } = require('playwright');
const fs = require('fs');
const BASE = process.argv[2] || 'http://localhost:8765/';
const SHOTS = '/workspace/olimpiada-quiz-shots/';
const DATA = JSON.parse(fs.readFileSync(__dirname + '/../docs/questions.json', 'utf8'));
const Q = {}; for (const t of DATA.tests) for (const q of t.questions) Q[q.id] = q;
const results = []; const errors = [];
function check(name, cond, info) { results.push({ name, ok: !!cond, info: info || '' }); console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? ' — ' + info : '')); }
const txt = (p, sel) => p.locator(sel).first().innerText();
async function qid(p) { return p.locator('[data-testid=question]').getAttribute('data-qid'); }
async function answerCorrect(p) { const q = Q[await qid(p)]; const L = q.correct[0] || 'A'; await p.click('[data-testid=opt-' + L + ']'); return q; }
async function answerWrong(p) { const q = Q[await qid(p)]; const L = ['A', 'B', 'C'].find(x => !q.correct.includes(x)); await p.click('[data-testid=opt-' + L + ']'); return q; }
const num = s => parseInt(String(s).replace(/[^0-9]/g, ''), 10);

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], locale: 'pl-PL', timezoneId: 'Africa/Cairo' });
  const p = await ctx.newPage();
  p.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  p.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await p.goto(BASE); await p.waitForSelector('[data-testid=btn-practice]');
  check('Ekran startowy się ładuje', await p.locator('h1').count() > 0);
  check('Start: 0 XP i seria 0 dni', (await txt(p, '[data-testid=xp]')).includes('0 XP') && (await txt(p, '[data-testid=streak]')).includes('0'));
  const sw = await p.evaluate(() => document.documentElement.scrollWidth);
  check('Brak poziomego przewijania na telefonie (390 px)', sw <= 390, 'scrollWidth=' + sw);

  // --- ĆWICZ: test V okręgowy po kolei
  await p.click('[data-testid=btn-practice]');
  await p.click('[data-testid=ptest-v-okr-2026]');
  check('Ćwicz: pierwsze pytanie to V okręgowy pyt. 1', (await qid(p)) === 'v-okr-2026-1');
  await answerCorrect(p);
  check('Dobra odpowiedź → zielony feedback', (await p.getAttribute('[data-testid=feedback]', 'data-result')) === 'ok');
  check('Pyt. 1 V okręgowy: poprawna A (korekta)', await p.locator('[data-testid=opt-A].ok').count() === 1);
  check('Feedback ma „Dlaczego?” i „Podstawa prawna”', (await txt(p, '[data-testid=feedback]')).includes('Dlaczego?') && (await txt(p, '[data-testid=feedback]')).includes('Podstawa prawna'));
  check('XP po 1 dobrej = 10', (await txt(p, '[data-testid=session-xp]')).includes('10 XP'));
  check('Combo = 1', (await txt(p, '[data-testid=combo]')).includes('1'));
  await p.click('[data-testid=next]');
  check('Pasek postępu rośnie', (await p.getAttribute('[data-testid=progress]', 'style')).includes('width:3%'));
  await answerCorrect(p);
  check('Combo = 2 i XP = 22 (bonus za combo)', (await txt(p, '[data-testid=combo]')).includes('2') && (await txt(p, '[data-testid=session-xp]')).includes('22 XP'));
  await p.click('[data-testid=next]');
  await answerCorrect(p); await p.click('[data-testid=next]');
  const wq = await answerWrong(p);
  check('Zła odpowiedź → czerwony feedback', (await p.getAttribute('[data-testid=feedback]', 'data-result')) === 'bad');
  check('Zła odpowiedź zeruje combo', (await txt(p, '[data-testid=combo]')).trim().endsWith('0'));
  check('Zła odpowiedź → dodano do powtórki', await p.locator('[data-testid=queued-info]').count() === 1);
  check('Po złej odpowiedzi widać poprawną na zielono', await p.locator('#opts .opt.ok').count() >= 1);
  await p.screenshot({ path: SHOTS + '02_pytanie_zla_odpowiedz.png', fullPage: true });
  await p.click('[data-testid=next]');
  await answerCorrect(p);
  await p.screenshot({ path: SHOTS + '03_pytanie_dobra_odpowiedz.png', fullPage: true });
  await p.click('[data-testid=quit]');
  check('Zakończenie lekcji → podsumowanie 4/5', (await txt(p, '[data-testid=session-score]')) === '4/5');
  await p.click('[data-testid=home]');
  check('Start: postęp ogólny 4 opanowane', (await txt(p, '[data-testid=overall-count]')).includes('Opanowane: 4 z'));
  check('Start: postęp testu V okręgowy = 11% (4/35)', (await txt(p, '[data-testid=pct-v-okr-2026]')) === '11%');
  check('Start: 1 pytanie w powtórce', (await txt(p, '[data-testid=mistake-count]')) === '1');
  check('Start: seria dni = 1', (await txt(p, '[data-testid=streak]')).includes('1 dzień'));
  const xpHome = num(await txt(p, '[data-testid=xp]'));
  check('Start: XP = 4 dobre z combo (10+12+14+10=46)', xpHome === 46, 'XP=' + xpHome);
  await p.screenshot({ path: SHOTS + '01_start.png', fullPage: true });

  // --- POWTÓRKA BŁĘDÓW
  await p.click('[data-testid=btn-review]');
  const seq = [];
  let guard = 0, stepSeen = false, cleared = false, backToBack = false, last = null;
  while (guard++ < 15) {
    if (await p.locator('[data-testid=review-empty]').count()) break;
    const id = await qid(p); const info = await txt(p, '[data-testid=review-info]');
    seq.push(id === wq.id ? 'B' : 'f');
    if (id === wq.id && last === wq.id) backToBack = true;
    await answerCorrect(p);
    if (await p.locator('[data-testid=step-info]').count()) stepSeen = true;
    if (await p.locator('[data-testid=cleared-info]').count()) cleared = true;
    last = id;
    await p.click('[data-testid=next]');
  }
  check('Powtórka: przerywniki między powtórkami (sekwencja ' + seq.join('') + ')', seq.join('') === 'fBfffB', seq.join(''));
  check('Powtórka: po 1. dobrej odpowiedzi „1/2”, pytanie zostaje w kolejce', stepSeen);
  check('Powtórka: pytanie nie wraca od razu (nie jedno po drugim)', !backToBack);
  check('Powtórka: po 2. dobrej pytanie wychodzi z kolejki', cleared && await p.locator('[data-testid=review-empty]').count() === 1);
  await p.click('text=Na start');
  check('Start: powtórka pusta', await p.locator('[data-testid=mistake-count]').count() === 0);

  // reset passu w kolejce: zła → dobra → zła → wraca na 0/2
  await p.click('[data-testid=btn-practice]'); await p.click('[data-testid=ptest-v-szk-2025]');
  const w2 = await answerWrong(p); await p.click('[data-testid=quit]'); await p.click('[data-testid=home]');
  await p.click('[data-testid=btn-review]');
  for (let i = 0; i < 6; i++) { const id = await qid(p); if (id === w2.id) { await answerWrong(p); await p.click('[data-testid=next]'); break; } await answerCorrect(p); await p.click('[data-testid=next]'); }
  const st = await p.evaluate(id => JSON.parse(localStorage.getItem('oowpib-v1')).mistakes[id], w2.id);
  check('Powtórka: zła odpowiedź w powtórce zeruje licznik (0/2)', st && st.streak === 0, JSON.stringify(st));
  await p.click('[data-testid=quit]');

  // --- PYTANIA Z FLAGAMI: IV okręgowy (16 brak poprawnej, 19 A i B, 28 nowe WT)
  await p.click('[data-testid=btn-practice]'); await p.click('[data-testid=ptest-iv-okr-2025]');
  for (let i = 1; i <= 35; i++) {
    const id = await qid(p); const n = Q[id].n;
    if (n === '16') {
      check('IV okr. 16: odznaka „pytanie wątpliwe”', await p.locator('[data-testid=badge-doubt]').count() === 1);
      const before = await txt(p, '[data-testid=combo]');
      await p.click('[data-testid=opt-A]');
      check('IV okr. 16: brak poprawnej → neutralny feedback, bez kary', (await p.getAttribute('[data-testid=feedback]', 'data-result')) === 'neutral' && (await txt(p, '[data-testid=combo]')) === before && await p.locator('[data-testid=queued-info]').count() === 0);
      await p.screenshot({ path: SHOTS + '05_pytanie_bez_poprawnej_odpowiedzi.png', fullPage: true });
    } else if (n === '19') {
      await p.click('[data-testid=opt-B]');
      check('IV okr. 19: odpowiedź B też uznana (A i B poprawne)', (await p.getAttribute('[data-testid=feedback]', 'data-result')) === 'ok' && await p.locator('[data-testid=badge-multi]').count() === 1);
    } else if (n === '28') {
      check('IV okr. 28: odznaka „Od 1.12.2026 jest inaczej”', (await txt(p, '[data-testid=badge-wt]')).includes('Od 1.12.2026 jest inaczej'));
      await p.click('[data-testid=opt-B]');
      check('IV okr. 28: B poprawna (stare WT) + uwaga o nowym WT', (await p.getAttribute('[data-testid=feedback]', 'data-result')) === 'ok' && (await txt(p, '[data-testid=note-wt]')).includes('od 1.12.2026 jest inaczej'));
      await p.screenshot({ path: SHOTS + '04_pytanie_nowe_WT.png', fullPage: true });
    } else if (n === '25') {
      check('IV okr. 25: odznaka „Zmiana prawa po dacie testu”', await p.locator('[data-testid=badge-law]').count() === 1);
      await answerCorrect(p);
    } else await answerCorrect(p);
    await p.click('[data-testid=next]');
  }
  check('Ukończenie całego testu (35) → podsumowanie', await p.locator('[data-testid=session-done]').count() === 1, await txt(p, '[data-testid=session-score]'));
  await p.click('[data-testid=home]');
  check('Start: IV okręgowy 100% (34/34 gradowanych)', (await txt(p, '[data-testid=pct-iv-okr-2025]')) === '100%');

  // V okręgowy 33: B lub C uznane
  await p.click('[data-testid=btn-practice]'); await p.click('[data-testid=ptest-v-okr-2026]');
  for (let i = 1; i <= 33; i++) {
    const id = await qid(p);
    if (Q[id].n === '33') { await p.click('[data-testid=opt-C]'); check('V okr. 33: C też uznana (B lub C) + odznaka wątpliwe', (await p.getAttribute('[data-testid=feedback]', 'data-result')) === 'ok' && await p.locator('[data-testid=badge-doubt]').count() === 1); }
    else await answerCorrect(p);
    await p.click('[data-testid=next]');
  }
  await p.click('[data-testid=quit]'); await p.click('[data-testid=home]');
  // pytanie opisowe (IV szkolny 24)
  await p.click('[data-testid=btn-practice]'); await p.click('[data-testid=ptest-iv-szk-2024]');
  for (let i = 1; i <= 24; i++) { if (Q[await qid(p)].open) break; await answerCorrect(p); await p.click('[data-testid=next]'); }
  check('Pytanie opisowe: przycisk „Pokaż wzorcową odpowiedź”', await p.locator('[data-testid=show-model]').count() === 1);
  await p.click('[data-testid=show-model]');
  check('Pytanie opisowe: wzorcowa odpowiedź się pokazuje', (await txt(p, '[data-testid=feedback]')).includes('Wzorcowa odpowiedź'));
  await p.click('[data-testid=quit]'); await p.click('[data-testid=home]');

  // losowo + temat
  await p.click('[data-testid=btn-practice]'); await p.click('[data-testid=practice-random]');
  check('Wszystko losowo: 15 pytań', (await txt(p, '[data-testid=qcounter]')).includes('/ 15'));
  await p.click('[data-testid=quit]');
  await p.click('[data-testid=btn-practice]'); await p.click('[data-testid=ptopic-zgl]');
  const tq = Q[await qid(p)];
  check('Według tematu: pytanie z tematu „zgłoszenie”', tq.topics.includes('zgl'));
  await p.click('[data-testid=quit]');

  // --- EGZAMIN (zakończony ręcznie)
  await p.click('[data-testid=btn-exam]');
  await p.fill('[data-testid=exam-count]', '5'); await p.fill('[data-testid=exam-min]', '45');
  await p.click('[data-testid=exam-start]');
  check('Egzamin: licznik czasu 45:00', (await txt(p, '[data-testid=timer]')).includes('45:00') || (await txt(p, '[data-testid=timer]')).includes('44:59'));
  await answerCorrect(p);
  check('Egzamin: brak feedbacku w trakcie', await p.locator('[data-testid=feedback]').count() === 0);
  await answerCorrect(p); await answerWrong(p);
  // przycisk wstecz telefonu w trakcie egzaminu → pytanie o przerwanie
  await p.goBack();
  check('Egzamin: „wstecz” w telefonie pyta o przerwanie', await p.locator('[data-testid=modal]').count() === 1);
  await p.click('[data-testid=modal-cancel]');
  check('Egzamin: po „Anuluj” egzamin trwa', await p.locator('[data-testid=timer]').count() === 1);
  await p.click('[data-testid=exam-finish]');
  check('Egzamin: ostrzeżenie o 2 pytaniach bez odpowiedzi', (await txt(p, '[data-testid=modal]')).includes('Bez odpowiedzi: 2'));
  await p.click('[data-testid=modal-ok]');
  check('Egzamin: wynik 2/5', (await txt(p, '[data-testid=exam-score]')) === '2/5');
  check('Egzamin: 40%', (await txt(p, '[data-testid=exam-pct]')) === '40%');
  check('Egzamin: przegląd 5 pytań (2 ✅, 3 ❌)', await p.locator('[data-testid=rev-item]').count() === 5 && await p.locator('[data-testid=rev-item][data-ok="1"]').count() === 2);
  await p.locator('[data-testid=exam-review] details').first().click();
  check('Egzamin: przegląd ma wyjaśnienia', (await txt(p, '[data-testid=exam-review]')).includes('Podstawa prawna'));
  await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: SHOTS + '06_egzamin_wynik.png', fullPage: false });
  await p.click('[data-testid=home]');
  check('Egzamin: zła odpowiedź trafiła do powtórki', num(await txt(p, '[data-testid=mistake-count]')) >= 2);

  // --- FISZKI
  await p.click('[data-testid=btn-flash]'); await p.click('[data-testid=deck-num]');
  const left0 = num(await txt(p, '[data-testid=flash-left]'));
  check('Fiszki: przód karty', (await p.getAttribute('[data-testid=flashcard]', 'data-side')) === 'front');
  await p.click('[data-testid=flash-flip]');
  check('Fiszki: tył karty z odpowiedzią i przepisem', (await p.getAttribute('[data-testid=flashcard]', 'data-side')) === 'back' && (await txt(p, '[data-testid=flashcard]')).includes('Podstawa prawna'));
  await p.screenshot({ path: SHOTS + '07_fiszka.png', fullPage: false });
  await p.click('[data-testid=flash-know]');
  check('Fiszki: „Umiem” zmniejsza talię', num(await txt(p, '[data-testid=flash-left]')) === left0 - 1);
  await p.click('[data-testid=flash-flip]'); await p.click('[data-testid=flash-again]');
  check('Fiszki: „Jeszcze nie” zostawia kartę w talii', num(await txt(p, '[data-testid=flash-left]')) === left0 - 1);
  await p.goto(BASE); await p.waitForSelector('[data-testid=btn-practice]');

  // --- TRWAŁOŚĆ po odświeżeniu
  const before = { xp: await txt(p, '[data-testid=xp]'), ov: await txt(p, '[data-testid=overall-count]'), mc: await txt(p, '[data-testid=mistake-count]'), st: await txt(p, '[data-testid=streak]') };
  await p.reload(); await p.waitForSelector('[data-testid=btn-practice]');
  const after = { xp: await txt(p, '[data-testid=xp]'), ov: await txt(p, '[data-testid=overall-count]'), mc: await txt(p, '[data-testid=mistake-count]'), st: await txt(p, '[data-testid=streak]') };
  check('Po odświeżeniu postęp zostaje (XP, opanowane, powtórka, seria)', JSON.stringify(before) === JSON.stringify(after) && num(after.xp) > 0, JSON.stringify(after));

  // --- OFFLINE (service worker)
  const swOk = await p.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; });
  check('Service worker aktywny', swOk);
  const man = await p.evaluate(async () => { const r = await fetch('manifest.webmanifest'); const j = await r.json(); return j.icons.length; });
  check('Manifest z ikonami', man >= 2);
  await p.reload(); await p.waitForTimeout(500);
  await ctx.setOffline(true);
  await p.reload(); await p.waitForSelector('[data-testid=btn-practice]', { timeout: 8000 }).catch(() => {});
  check('Działa offline (odświeżenie bez internetu)', await p.locator('[data-testid=btn-practice]').count() === 1);
  await ctx.setOffline(false);

  // --- RESET
  await p.click('[data-testid=btn-settings]'); await p.click('[data-testid=reset]');
  await p.click('[data-testid=modal-cancel]');
  check('Reset: „Anuluj” niczego nie kasuje', (await p.evaluate(() => JSON.parse(localStorage.getItem('oowpib-v1')).xp)) > 0);
  await p.click('[data-testid=reset]'); await p.click('[data-testid=modal-ok]');
  check('Reset: XP 0, postęp 0%, brak powtórek', (await txt(p, '[data-testid=xp]')).includes('0 XP') && (await txt(p, '[data-testid=overall-pct]')) === '0%' && await p.locator('[data-testid=mistake-count]').count() === 0);
  await p.reload(); await p.waitForSelector('[data-testid=btn-practice]');
  check('Reset: po odświeżeniu nadal 0', (await txt(p, '[data-testid=xp]')).includes('0 XP'));

  // --- EGZAMIN: koniec czasu (sztuczny zegar)
  const p2 = await ctx.newPage();
  p2.on('console', m => { if (m.type() === 'error') errors.push('console(p2): ' + m.text()); });
  p2.on('pageerror', e => errors.push('pageerror(p2): ' + e.message));
  await p2.clock.install();
  await p2.goto(BASE); await p2.waitForSelector('[data-testid=btn-exam]');
  await p2.click('[data-testid=btn-exam]');
  await p2.fill('[data-testid=exam-count]', '3'); await p2.fill('[data-testid=exam-min]', '1');
  await p2.click('[data-testid=exam-start]');
  check('Egzamin na czas: start 01:00', (await txt(p2, '[data-testid=timer]')).includes('01:00'));
  await answerCorrect(p2);
  await p2.clock.fastForward(30000);
  check('Egzamin na czas: odlicza (ok. 00:30)', /00:(29|30|31)/.test(await txt(p2, '[data-testid=timer]')), await txt(p2, '[data-testid=timer]'));
  await p2.clock.fastForward(31000);
  await p2.waitForSelector('[data-testid=exam-result]', { timeout: 5000 }).catch(() => {});
  check('Egzamin na czas: po upływie czasu automatyczny koniec', await p2.locator('[data-testid=timeout]').count() === 1);
  check('Egzamin na czas: wynik 1/3, nieodpowiedziane = „brak odpowiedzi”', (await txt(p2, '[data-testid=exam-score]')) === '1/3' && (await txt(p2, '[data-testid=exam-review]')).includes('brak odpowiedzi'));
  await p2.screenshot({ path: SHOTS + '08_egzamin_koniec_czasu.png', fullPage: false });


  // --- CO NOWEGO OD 1.12.2026
  await p.goto(BASE); await p.waitForSelector('[data-testid=btn-practice]');
  await p.evaluate(() => localStorage.removeItem('oowpib-v1')); await p.reload(); await p.waitForSelector('[data-testid=btn-practice]');
  const chg = Object.values(Q).filter(q => q.change);
  const wtN = chg.filter(q => q.change.section === 'wt').length, lawN = chg.filter(q => q.change.section === 'law').length;
  check('Start: kafelek „Co nowego od 1.12.2026” widoczny', await p.locator('[data-testid=btn-newwt]').isVisible() && (await txt(p, '[data-testid=btn-newwt]')).includes('Co nowego od 1.12.2026'));
  await p.click('[data-testid=btn-newwt]');
  const items = await p.$$eval('[data-testid=news-item]', els => els.map(e => ({ id: e.dataset.qid, section: e.dataset.section, kind: e.dataset.kind, q: e.querySelector('[data-testid=news-q]').innerHTML, ch: e.querySelector('[data-testid=news-change]').innerHTML.replace(/^<b>[^<]*<\/b>\s*/, ''), basis: e.querySelector('[data-testid=news-basis]').innerHTML.replace(/^<b>[^<]*<\/b>\s*/, ''), oly: e.querySelector('[data-testid=news-olympiad]').textContent, status: (e.querySelector('[data-testid=news-status]') || {}).textContent || '' })));
  check('Co nowego: liczba pytań = liczba pytań z uwagą o nowych WT / zmianie prawa (' + chg.length + ')', items.length === chg.length, 'widoczne=' + items.length);
  check('Co nowego: ' + wtN + ' pytań o nowe WT, ' + lawN + ' o zmiany prawa po dacie testu', items.filter(i => i.section === 'wt').length === wtN && items.filter(i => i.section === 'law').length === lawN);
  check('Co nowego: te same pytania co w danych', items.map(i => i.id).sort().join() === chg.map(q => q.id).sort().join());
  const bad = items.filter(i => { const q = Q[i.id]; return i.q !== q.q || i.ch !== q.change.text || i.basis !== q.basis || i.kind !== q.change.kind || !q.correct.every(c => i.oly.includes(c + ') ' + q.opts[c].replace(/<[^>]+>/g, ''))) || (q.change.kind === 'same') !== i.status.includes('bez zmian') || (q.change.kind === 'diff') !== i.status.includes('inaczej'); });
  check('Co nowego: pytanie, uwaga i podstawa prawna dosłownie jak w danych; odpowiedź olimpijska i status zgodne', bad.length === 0, bad.map(b => b.id).join(','));
  const ex = await txt(p, '[data-testid=news-explainer]');
  check('Co nowego: wyjaśnienie (stan prawny 1.09.2026, § 25, stare WT, nowe WT od 1.12.2026)', ['1.09.2026', '„Testy wiedzy oraz zadania praktyczne są przygotowywane zgodnie z aktualnym stanem prawnym literatury, obowiązującym na dzień 1 września roku, w którym odbywa się dana edycja Olimpiady”', 'Regulamin OOWPIB, edycje 6–10', 'Dz.U. 2022 poz. 1225', 'Dz.U. 2026 poz. 1579', '1.12.2026'].every(x => ex.includes(x)));
  await p.screenshot({ path: SHOTS + '09_co_nowego.png', fullPage: false });
  await p.click('[data-testid=filter-law]');
  check('Co nowego: filtr „Zmiany prawa” pokazuje tylko te pytania', await p.locator('[data-testid=news-item]').count() === lawN && await p.locator('[data-testid=sec-wt]').count() === 0);
  await p.click('[data-testid=filter-wt]');
  check('Co nowego: filtr „Nowe WT” pokazuje tylko te pytania', await p.locator('[data-testid=news-item]').count() === wtN && await p.locator('[data-testid=sec-law]').count() === 0);
  await p.click('[data-testid=filter-all]');
  check('Co nowego: brak poziomego przewijania', (await p.evaluate(() => document.documentElement.scrollWidth)) <= 390);
  await p.click('[data-testid=news-practice]');
  check('Co nowego: ćwiczenie tylko tych pytań (' + chg.length + ')', (await txt(p, '[data-testid=qcounter]')).includes('/ ' + chg.length) && !!Q[await qid(p)].change);
  let seen = new Set(), wrongDone = false, okN = 0;
  for (let i = 0; i < chg.length; i++) {
    const id = await qid(p); seen.add(id);
    if (!wrongDone && !Q[id].open && Q[id].correct.length) { await answerWrong(p); wrongDone = true; check('Co nowego: ćwiczenie – zła odpowiedź daje czerwony feedback', (await p.getAttribute('[data-testid=feedback]', 'data-result')) === 'bad'); }
    else { await answerCorrect(p); if (!Q[id].open && Q[id].correct.length) okN++; }
    await p.click('[data-testid=next]');
  }
  check('Co nowego: ćwiczenie obejmuje każde z tych pytań raz', seen.size === chg.length && [...seen].every(id => Q[id].change));
  check('Co nowego: podsumowanie ćwiczenia', await p.locator('[data-testid=session-done]').count() === 1, await txt(p, '[data-testid=session-score]'));
  check('Co nowego: błędne pytanie trafiło do powtórki', await p.locator('text=Powtórz błędy').count() === 1);
  await p.click('[data-testid=back-news]');
  check('Co nowego: powrót do listy zmian', await p.locator('[data-testid=news-explainer]').count() === 1);
  await p.goBack();
  check('Co nowego: przycisk wstecz telefonu wraca na start', await p.locator('[data-testid=btn-newwt]').count() === 1);

  check('Brak błędów w konsoli', errors.length === 0, errors.join(' | '));
  await browser.close();
  const failed = results.filter(r => !r.ok);
  fs.writeFileSync(__dirname + '/e2e-results.json', JSON.stringify({ base: BASE, passed: results.length - failed.length, failed: failed.length, results }, null, 1));
  console.log('\nRAZEM: ' + (results.length - failed.length) + '/' + results.length + ' OK');
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
