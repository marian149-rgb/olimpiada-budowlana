'use strict';
/* Budowlana Olimpiada – trening (statyczna aplikacja, postęp w localStorage) */
const KEY = 'oowpib-v1';
const STAGE_DATE = new Date(2026, 11, 17); // etap okręgowy VI edycji
let DATA = null, Q = {}, TESTS = [], ALLQ = [], TOPIC = {};
let S = load();
let SES = null;   // sesja ćwiczeń / powtórki
let EX = null;    // egzamin
let FL = null;    // fiszki
let VIEW = 'home';
const app = () => document.getElementById('app');

function defState() {
  return { v: 1, xp: 0, bestCombo: 0, answered: 0, stats: {}, mistakes: {}, streakDays: 0, lastDay: null,
    settings: { examCount: 30, examMinutes: 45, examTest: 'all' }, exams: [], flashKnown: {} };
}
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.v === 1) return Object.assign(defState(), s); } catch (e) {}
  return defState();
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }

/* ---------- pomocnicze ---------- */
const pad = n => String(n).padStart(2, '0');
function dayStr(t) { const d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function yesterdayStr() { const d = new Date(); d.setDate(d.getDate() - 1); return dayStr(d.getTime()); }
function touchStreak() {
  const today = dayStr(Date.now());
  if (S.lastDay === today) return;
  S.streakDays = (S.lastDay === yesterdayStr()) ? S.streakDays + 1 : 1;
  S.lastDay = today;
}
function currentStreak() { return (S.lastDay === dayStr(Date.now()) || S.lastDay === yesterdayStr()) ? S.streakDays : 0; }
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const gradable = q => !q.open && q.correct.length > 0;
const isMastered = id => (S.stats[id] && S.stats[id].last === 'ok');
const strip = h => { const d = document.createElement('div'); d.innerHTML = h; return d.textContent; };
function plural(n, one, few, many) { if (n === 1) return one; const d = n % 10, h = n % 100; return (d >= 2 && d <= 4 && (h < 12 || h > 14)) ? few : many; }
function testOf(q) { return TESTS.find(t => t.id === q.test); }
function pct(a, b) { return b ? Math.round(100 * a / b) : 0; }
function daysToStage() { const t = new Date(); t.setHours(0, 0, 0, 0); return Math.round((STAGE_DATE - t) / 86400000); }

function progressFor(ids) { const g = ids.filter(id => gradable(Q[id])); return { done: g.filter(isMastered).length, total: g.length }; }
function mistakeCount() { return Object.keys(S.mistakes).filter(id => Q[id]).length; }

/* zapis odpowiedzi: statystyki, seria dni, kolejka błędów */
function record(q, ok) {
  S.answered++;
  touchStreak();
  const st = S.stats[q.id] || (S.stats[q.id] = { seen: 0, ok: 0, bad: 0, last: null });
  st.seen++;
  if (ok === null) { st.last = 'neutral'; save(); return 'neutral'; }
  if (ok) st.ok++; else st.bad++;
  st.last = ok ? 'ok' : 'bad';
  let res = 'none';
  const m = S.mistakes[q.id];
  if (!ok) { S.mistakes[q.id] = { streak: 0, due: S.answered + 2 }; res = 'queued'; }
  else if (m) {
    if (S.answered >= m.due) {
      m.streak++;
      if (m.streak >= 2) { delete S.mistakes[q.id]; res = 'cleared'; }
      else { m.due = S.answered + 3; res = 'step'; }
    } else res = 'early';
  }
  save();
  return res;
}

/* ---------- widoki ---------- */
function setView(v, push) {
  VIEW = v;
  if (push && history.state?.v !== 'in') history.pushState({ v: 'in' }, '');
  window.scrollTo(0, 0);
}
window.addEventListener('popstate', () => {
  if (EX && !EX.finished) { history.pushState({ v: 'in' }, ''); confirmModal('Przerwać egzamin?', 'Odpowiedzi z tego egzaminu nie zostaną policzone.', 'Przerwij', () => { stopExam(); home(); }); return; }
  home(true);
});

function badges(q, after) {
  let h = '';
  if (q.wt && q.wt.kind === 'diff') h += '<span class="badge wt" data-testid="badge-wt">⚠️ Od 1.12.2026 jest inaczej</span>';
  if (q.wt && q.wt.kind === 'same') h += '<span class="badge wtsame" data-testid="badge-wt">ℹ️ Nowe WT od 1.12.2026 – odpowiedź bez zmian</span>';
  if (q.wt && q.wt.kind === 'law') h += '<span class="badge law" data-testid="badge-law">📜 Zmiana prawa po dacie testu</span>';
  if (q.confidence !== 'wysoka') h += '<span class="badge doubt" data-testid="badge-doubt">❓ Pytanie wątpliwe (pewność: ' + q.confidence + ')</span>';
  if (after && q.correct.length > 1) h += '<span class="badge multi" data-testid="badge-multi">✅ Dobre są ' + q.correct.join(' i ') + '</span>';
  if (after && gradable(q) === false && !q.open) h += '<span class="badge none" data-testid="badge-none">Brak poprawnej odpowiedzi</span>';
  return h;
}
function afterBadges(q) {
  let h = '';
  if (q.correct.length > 1) h += '<span class="badge multi" data-testid="badge-multi">✅ Dobre są ' + q.correct.join(' i ') + '</span>';
  if (!q.open && !q.correct.length) h += '<span class="badge none" data-testid="badge-none">Brak poprawnej odpowiedzi</span>';
  return h;
}
function explain(q) {
  let h = '';
  if (q.open) h += '<p><b>Wzorcowa odpowiedź:</b> ' + q.modelAnswer + '</p>';
  else h += '<p><b>Poprawna odpowiedź:</b> ' + q.answerLabel + '</p>';
  if (q.why) h += '<p><b>Dlaczego?</b> ' + q.why + '</p>';
  if (q.basis) h += '<p><b>Podstawa prawna:</b> ' + q.basis + '</p>';
  if (q.confidence !== 'wysoka') h += '<div class="note" data-testid="note-doubt"><b>Pewność: ' + q.confidence + '.</b> ' + q.note + '</div>';
  else if (q.note) h += '<div class="note' + (q.wt && !q.wt.text ? (q.wt.kind === 'diff' ? ' wt' : ' wtsame') : '') + '"><b>Uwaga:</b> ' + q.note + '</div>';
  if (q.wt && q.wt.text) {
    const lab = { diff: 'Uwaga: od 1.12.2026 jest inaczej:', same: 'Nowe WT (od 1.12.2026):', law: 'Zmiana prawa po dacie testu:' }[q.wt.kind];
    h += '<div class="note ' + (q.wt.kind === 'diff' ? 'wt' : q.wt.kind === 'same' ? 'wtsame' : 'law') + '" data-testid="note-wt"><b>' + lab + '</b> ' + q.wt.text + '</div>';
  }
  if (q.wt && (q.wt.kind === 'diff' || q.wt.kind === 'same')) h += '<div class="small muted">Na olimpiadzie (stan prawny z 1.09.2026) obowiązują <b>stare WT</b> – ucz się odpowiedzi według nich.</div>';
  return h;
}
function qMeta(q) {
  const t = testOf(q);
  return '<div class="qmeta">' + t.short + ' · pytanie ' + q.n + ' · ' + q.topics.map(x => TOPIC[x]).join(', ') + '</div>';
}

/* ---------- START ---------- */
function home(fromPop) {
  stopExam(); EX = null; SES = null; FL = null;
  setView('home');
  if (!fromPop && history.state?.v === 'in') history.replaceState({ v: 'home' }, '');
  const all = progressFor(ALLQ.map(q => q.id));
  const d = daysToStage();
  const mc = mistakeCount();
  let h = '<div class="topbar"><div class="grow"><h1>🏗️ Budowlana Olimpiada</h1><div class="small muted">trening do etapu okręgowego</div></div></div>';
  h += '<div class="row" style="margin:6px 0"><span class="stat fire" data-testid="streak">🔥 ' + currentStreak() + ' ' + plural(currentStreak(), 'dzień', 'dni', 'dni') + '</span>'
     + '<span class="stat xp" data-testid="xp">⚡ ' + S.xp + ' XP</span><span class="stat combo" data-testid="best-combo">🏆 combo ' + S.bestCombo + '</span></div>';
  h += '<div class="card hero"><div style="display:flex;justify-content:space-between;align-items:baseline"><b>Postęp ogólny</b><b data-testid="overall-pct">' + pct(all.done, all.total) + '%</b></div>'
     + '<div class="bar" style="margin:8px 0"><span style="width:' + pct(all.done, all.total) + '%"></span></div>'
     + '<div class="small muted" data-testid="overall-count">Opanowane: ' + all.done + ' z ' + all.total + ' pytań' + (d >= 0 ? ' · do etapu okręgowego: ' + (d === 0 ? 'DZIŚ!' : d + ' ' + plural(d, 'dzień', 'dni', 'dni')) : '') + '</div></div>';
  h += '<div class="grid2">'
     + '<button class="btn tile" data-testid="btn-practice" onclick="practiceMenu()"><span class="ico">📚</span>Ćwicz</button>'
     + '<button class="btn red tile" data-testid="btn-review" onclick="startReview()"><span class="ico">🔁</span>Powtórka błędów' + (mc ? '<span class="count" data-testid="mistake-count">' + mc + '</span>' : '') + '</button>'
     + '<button class="btn blue tile" data-testid="btn-exam" onclick="examMenu()"><span class="ico">⏱️</span>Egzamin</button>'
     + '<button class="btn purple tile" data-testid="btn-flash" onclick="flashMenu()"><span class="ico">🃏</span>Fiszki</button>'
     + '</div>';
  const chg = ALLQ.filter(q => q.change);
  h += '<button class="btn news" data-testid="btn-newwt" onclick="newsMode()"><span class="ico">🆕</span> Co nowego od 1.12.2026<small>nowe warunki techniczne i zmiany prawa · ' + chg.length + ' ' + plural(chg.length, 'pytanie', 'pytania', 'pytań') + '</small></button>';
  h += '<div class="card"><h3 style="margin-top:0">Testy z poprzednich lat</h3>';
  for (const t of TESTS) {
    const p = progressFor(t.questions.map(q => q.id));
    h += '<div class="testrow" data-testid="test-' + t.id + '" onclick="startPractice(\'test\',\'' + t.id + '\')"><div class="grow"><div class="name">' + t.short + '</div>'
       + '<div class="bar" style="height:8px;margin-top:5px"><span style="width:' + pct(p.done, p.total) + '%"></span></div>'
       + '<div class="tag">' + t.questions.length + ' pytań · opanowane ' + p.done + '/' + p.total + '</div></div><div class="pct" data-testid="pct-' + t.id + '">' + pct(p.done, p.total) + '%</div></div>';
  }
  h += '</div>';
  h += '<div class="card small"><b>📌 Ważne:</b> etap VI edycji opiera się na prawie z 1.09.2026, więc ucz się według <b>starych warunków technicznych</b> (Dz.U. 2022 poz. 1225). Pytania oznaczone <span class="badge wt">⚠️ Od 1.12.2026 jest inaczej</span> opisują przepisy, które od 1.12.2026 brzmią inaczej (czasem zmienia się też odpowiedź) – na olimpiadzie zaznaczaj odpowiedź według starych WT.</div>';
  h += '<button class="btn ghost" data-testid="btn-settings" onclick="settings()">⚙️ Ustawienia</button>';
  h += '<div class="small muted center">Pytania: oficjalne arkusze olimpiady (edycje I–V). Wyjaśnienia: nieoficjalne, sprawdzone z przepisami (grudzień 2026).</div>';
  app().innerHTML = h;
}

/* ---------- ĆWICZ ---------- */
let onlyUnknown = false;
let SES_BACK = 'practice';
function practiceMenu() {
  setView('practiceMenu', true);
  let h = '<div class="topbar"><button class="x" onclick="home()" aria-label="Wróć">‹</button><h1 class="grow">📚 Ćwicz</h1></div>';
  h += '<button class="btn" data-testid="practice-random" onclick="startPractice(\'random\')">🎲 Wszystko losowo (15 pytań)</button>';
  h += '<label class="small" style="display:flex;gap:8px;align-items:center;margin:6px 2px"><input type="checkbox" data-testid="only-unknown" ' + (onlyUnknown ? 'checked' : '') + ' onchange="onlyUnknown=this.checked"> Tylko pytania, których jeszcze nie umiem</label>';
  h += '<h2>Według testu</h2><div class="card">';
  for (const t of TESTS) h += '<div class="testrow" data-testid="ptest-' + t.id + '" onclick="startPractice(\'test\',\'' + t.id + '\')"><div class="grow"><div class="name">' + t.short + '</div><div class="tag">' + t.questions.length + ' pytań, po kolei</div></div><div>›</div></div>';
  h += '</div><h2>Według tematu</h2><div class="card">';
  for (const tp of DATA.topics) {
    const ids = ALLQ.filter(q => q.topics.includes(tp.id)).map(q => q.id);
    if (!ids.length) continue;
    const p = progressFor(ids);
    h += '<div class="testrow" data-testid="ptopic-' + tp.id + '" onclick="startPractice(\'topic\',\'' + tp.id + '\')"><div class="grow"><div class="name">' + tp.name + '</div><div class="tag">' + ids.length + ' pytań · opanowane ' + p.done + '/' + p.total + '</div></div><div class="pct">' + pct(p.done, p.total) + '%</div></div>';
  }
  h += '</div><div class="small muted">Tematy są przypisane automatycznie (po słowach kluczowych i przepisach) – to tylko grupowanie, treść pytań się nie zmienia.</div>';
  app().innerHTML = h;
}
function startPractice(kind, id) {
  SES_BACK = 'practice';
  let qs, title;
  if (kind === 'test') { const t = TESTS.find(x => x.id === id); qs = t.questions; title = t.short; }
  else if (kind === 'topic') { qs = shuffle(ALLQ.filter(q => q.topics.includes(id))); title = TOPIC[id]; }
  else if (kind === 'changes') { qs = ALLQ.filter(q => q.change); title = 'Co nowego od 1.12.2026'; SES_BACK = 'news'; }
  else { qs = shuffle(ALLQ.filter(q => !q.open)).slice(0, 15); title = 'Losowo'; }
  if (onlyUnknown) { const f = qs.filter(q => !isMastered(q.id) && (gradable(q) || q.open)); if (f.length) qs = kind === 'random' ? shuffle(ALLQ.filter(q => !q.open && gradable(q) && !isMastered(q.id))).slice(0, 15) : f; }
  SES = { mode: 'practice', title, list: qs.map(q => q.id), idx: 0, combo: 0, maxCombo: 0, xp: 0, ok: 0, bad: 0, answered: false };
  setView('quiz', true);
  renderQ();
}
function startReview() {
  const n = mistakeCount();
  SES = { mode: 'review', title: 'Powtórka błędów', list: [], idx: 0, combo: 0, maxCombo: 0, xp: 0, ok: 0, bad: 0, answered: false, start: n, cleared: 0, cur: null, filler: false };
  setView('quiz', true);
  if (!n) return renderReviewEmpty(true);
  nextReview();
}
function nextReview() {
  const ids = Object.keys(S.mistakes).filter(id => Q[id]);
  if (!ids.length) return renderReviewEmpty(false);
  const due = ids.filter(id => S.answered >= S.mistakes[id].due).sort((a, b) => S.mistakes[a].due - S.mistakes[b].due);
  if (due.length) { SES.cur = due[0]; SES.filler = false; }
  else {
    // żadne pytanie z kolejki nie może jeszcze wrócić (odstęp) – wstaw przerywnik
    const pool = ALLQ.filter(q => gradable(q) && !S.mistakes[q.id]);
    SES.cur = (pool.length ? pool[Math.floor(Math.random() * pool.length)] : Q[ids[0]]).id;
    SES.filler = !!pool.length;
  }
  SES.answered = false;
  renderQ();
}
function renderReviewEmpty(nothing) {
  app().innerHTML = '<div class="topbar"><button class="x" onclick="home()" aria-label="Zamknij">✕</button><h1 class="grow">🔁 Powtórka błędów</h1></div>'
    + '<div class="card center" data-testid="review-empty"><div class="done-emoji">' + (nothing ? '🎯' : '🏆') + '</div><h2>' + (nothing ? 'Brak błędów do powtórki' : 'Wszystkie błędy poprawione!') + '</h2>'
    + '<p class="muted">' + (nothing ? 'Pytania, na które odpowiesz źle, trafią tutaj. Wychodzą z kolejki dopiero po 2 dobrych odpowiedziach z rzędu (z przerwą między nimi).' : 'Zdobyte w tej powtórce: ' + SES.xp + ' XP') + '</p></div>'
    + '<button class="btn" onclick="home()">Na start</button>';
}
function curQ() { return SES.mode === 'review' ? Q[SES.cur] : Q[SES.list[SES.idx]]; }
function renderQ() {
  const q = curQ();
  let prog, label;
  if (SES.mode === 'review') { const left = mistakeCount(); prog = pct(Math.max(0, SES.start - left), Math.max(SES.start, 1)); label = 'W kolejce: ' + left; }
  else { prog = pct(SES.idx, SES.list.length); label = (SES.idx + 1) + ' / ' + SES.list.length; }
  let h = '<div class="qhead"><button class="x" data-testid="quit" onclick="endSession()" aria-label="Zakończ">✕</button><div class="bar"><span data-testid="progress" style="width:' + prog + '%"></span></div>'
    + '<span class="stat combo" data-testid="combo">🔥 ' + SES.combo + '</span></div>';
  h += '<div class="small muted" style="display:flex;justify-content:space-between"><span data-testid="qcounter">' + label + '</span><span data-testid="session-xp">⚡ ' + S.xp + ' XP</span></div>';
  if (SES.mode === 'review') {
    const m = S.mistakes[q.id];
    h += '<div class="small" data-testid="review-info" style="margin-top:6px">' + (SES.filler ? '☕ Pytanie-przerywnik (żeby powtórki nie szły jedna po drugiej)' : '🔁 Do wyjścia z kolejki: ' + (m ? m.streak : 0) + '/2 dobrych z rzędu') + '</div>';
  }
  h += qMeta(q) + '<div>' + badges(q, false) + '</div>';
  h += '<div class="question" data-testid="question" data-qid="' + q.id + '">' + q.q + '</div>';
  if (q.open) {
    h += '<div class="small muted">Pytanie opisowe – odpowiedz w myślach albo na kartce, potem sprawdź.</div><div id="opts"></div>'
      + '<button class="btn blue" data-testid="show-model" onclick="showModel()">Pokaż wzorcową odpowiedź</button>';
  } else {
    h += '<div id="opts">';
    for (const L of Object.keys(q.opts)) h += '<button class="opt" data-testid="opt-' + L + '" data-l="' + L + '" onclick="answer(\'' + L + '\')"><span class="l">' + L + '</span><span>' + q.opts[L] + '</span></button>';
    h += '</div>';
  }
  h += '<div id="fb"></div>';
  app().innerHTML = h;
}
function showModel() {
  const q = curQ();
  if (SES.answered) return; SES.answered = true;
  S.answered++; touchStreak(); const st = S.stats[q.id] || (S.stats[q.id] = { seen: 0, ok: 0, bad: 0, last: null }); st.seen++; st.last = 'open'; save();
  document.querySelector('[data-testid=show-model]').remove();
  document.getElementById('fb').innerHTML = '<div class="fb neutral" data-testid="feedback" data-result="open"><div class="title">📝 Porównaj ze wzorcem</div><div class="body">' + explain(q) + '</div></div>'
    + '<button class="btn" data-testid="next" onclick="nextQ()">Dalej</button>';
}
function answer(L) {
  if (SES.answered) return;
  SES.answered = true;
  const q = curQ();
  const none = q.correct.length === 0;
  const ok = none ? null : q.correct.includes(L);
  const res = record(q, ok);
  let gain = 0, title, cls;
  if (ok === null) { cls = 'neutral'; title = '🤔 W tym pytaniu żadna odpowiedź nie jest poprawna'; }
  else if (ok) {
    SES.combo++; SES.ok++; SES.maxCombo = Math.max(SES.maxCombo, SES.combo); S.bestCombo = Math.max(S.bestCombo, SES.combo);
    gain = 10 + 2 * Math.min(SES.combo - 1, 5) + (res === 'cleared' ? 20 : 0);
    S.xp += gain; SES.xp += gain; save();
    cls = 'ok'; title = ['Świetnie!', 'Dobrze!', 'Brawo!', 'Super!'][Math.floor(Math.random() * 4)] + ' +' + gain + ' XP';
  } else { SES.combo = 0; SES.bad++; cls = 'bad'; title = 'Niestety… dobra odpowiedź: ' + q.correct.join(' lub '); }
  document.querySelectorAll('#opts .opt').forEach(b => {
    b.disabled = true; const l = b.dataset.l;
    if (none) { if (l === L) b.classList.add('neutral'); }
    else if (q.correct.includes(l)) b.classList.add('ok');
    else if (l === L) b.classList.add('bad');
  });
  let extra = '';
  if (ok && SES.combo >= 3) extra += '<div class="combo-pop" data-testid="combo-pop">🔥 Combo x' + SES.combo + '!</div>';
  if (q.correct.length > 1) extra += '<div class="small">W tym pytaniu uznajemy obie odpowiedzi: ' + q.correct.join(' i ') + ' (błąd w arkuszu).</div>';
  if (ok === null) extra += '<div class="small">To błąd w arkuszu – nie liczy się jako błąd i nie zabiera combo.</div>';
  if (res === 'queued') extra += '<div class="small" data-testid="queued-info">➕ Dodano do „Powtórki błędów”.</div>';
  if (res === 'step') extra += '<div class="small" data-testid="step-info">🔁 Powtórka: 1/2 – jeszcze raz dobrze i pytanie wychodzi z kolejki.</div>';
  if (res === 'cleared') extra += '<div class="small" data-testid="cleared-info">🏆 Pytanie wyszło z powtórki! +20 XP bonusu</div>';
  if (res === 'early') extra += '<div class="small">🔁 To pytanie jest w powtórce – dobra odpowiedź liczy się, gdy wróci po przerwie.</div>';
  document.getElementById('fb').innerHTML = '<div class="fb ' + cls + '" data-testid="feedback" data-result="' + cls + '"><div class="title">' + title + '</div>' + extra
    + '<div>' + afterBadges(q) + '</div><div class="body">' + explain(q) + '</div></div>'
    + '<button class="btn ' + (cls === 'bad' ? 'red' : '') + '" data-testid="next" onclick="nextQ()">Dalej</button>';
  document.querySelector('[data-testid=combo]').textContent = '🔥 ' + SES.combo;
  document.querySelector('[data-testid=session-xp]').textContent = '⚡ ' + S.xp + ' XP';
  document.querySelector('[data-testid=next]').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
function nextQ() {
  if (SES.mode === 'review') return nextReview();
  SES.idx++; SES.answered = false;
  if (SES.idx >= SES.list.length) return sessionDone();
  renderQ();
}
function endSession() {
  if (SES && SES.mode === 'practice' && (SES.ok + SES.bad) > 0) return sessionDone();
  home();
}
function sessionDone() {
  const n = SES.ok + SES.bad;
  app().innerHTML = '<div class="card center" data-testid="session-done"><div class="done-emoji">🎉</div><h2>Lekcja ukończona!</h2>'
    + '<div class="big" data-testid="session-score">' + SES.ok + '/' + n + '</div><div class="muted">dobrych odpowiedzi (' + pct(SES.ok, n) + '%)</div>'
    + '<p><span class="stat xp">⚡ +' + SES.xp + ' XP</span> <span class="stat combo">🔥 najlepsze combo ' + SES.maxCombo + '</span></p>'
    + (SES.bad ? '<p class="small">Błędne pytania czekają w „Powtórce błędów”.</p>' : '') + '</div>'
    + (SES.bad ? '<button class="btn red" onclick="startReview()">🔁 Powtórz błędy</button>' : '')
    + (SES_BACK === 'news' ? '<button class="btn orange" data-testid="back-news" onclick="newsMode()">🆕 Wróć do „Co nowego od 1.12.2026”</button>' : '')
    + '<button class="btn" data-testid="home" onclick="home()">Na start</button>';
}

/* ---------- EGZAMIN ---------- */
function examMenu() {
  setView('examMenu', true);
  const s = S.settings;
  let opts = '<option value="all">Wszystkie testy (losowo)</option>' + TESTS.map(t => '<option value="' + t.id + '"' + (s.examTest === t.id ? ' selected' : '') + '>' + t.short + '</option>').join('');
  let h = '<div class="topbar"><button class="x" onclick="home()" aria-label="Wróć">‹</button><h1 class="grow">⏱️ Egzamin</h1></div>'
    + '<div class="card"><p class="small">Jak na prawdziwym etapie: losowy zestaw pytań na czas. Wynik i wyjaśnienia zobaczysz dopiero na końcu.</p>'
    + '<label class="field">Z jakich pytań<select id="exTest" data-testid="exam-test">' + opts + '</select></label>'
    + '<label class="field">Liczba pytań<input id="exCount" data-testid="exam-count" type="number" min="1" max="100" value="' + s.examCount + '"></label>'
    + '<label class="field">Czas (minuty)<input id="exMin" data-testid="exam-min" type="number" min="1" max="180" value="' + s.examMinutes + '"></label></div>'
    + '<button class="btn blue" data-testid="exam-start" onclick="startExam()">Start egzaminu</button>'
    + '<div class="small muted">Prawdziwy etap okręgowy: 35 pytań, 60 minut. Pytania z błędem w arkuszu (bez poprawnej odpowiedzi) i opisowe nie są losowane.</div>';
  if (S.exams.length) {
    h += '<h2>Ostatnie egzaminy</h2><div class="card">' + S.exams.slice(-5).reverse().map(e => '<div class="testrow"><div class="grow">' + e.date + '</div><div class="pct">' + e.score + '/' + e.total + ' (' + pct(e.score, e.total) + '%)</div></div>').join('') + '</div>';
  }
  if (document.getElementById('exTest')) document.getElementById('exTest').value = s.examTest;
  app().innerHTML = h;
  document.getElementById('exTest').value = TESTS.some(t => t.id === s.examTest) ? s.examTest : 'all';
}
function startExam() {
  const test = document.getElementById('exTest').value;
  const count = Math.max(1, Math.min(100, parseInt(document.getElementById('exCount').value, 10) || 30));
  const mins = Math.max(1, Math.min(180, parseFloat(document.getElementById('exMin').value) || 45));
  S.settings.examTest = test; S.settings.examCount = count; S.settings.examMinutes = mins; save();
  const pool = (test === 'all' ? ALLQ : TESTS.find(t => t.id === test).questions).filter(gradable);
  const ids = shuffle(pool).slice(0, count).map(q => q.id);
  EX = { ids, answers: {}, idx: 0, endAt: Date.now() + mins * 60000, total: mins * 60000, finished: false, timer: null };
  setView('exam', true);
  EX.timer = setInterval(tick, 250);
  renderExam();
}
function stopExam() { if (EX && EX.timer) { clearInterval(EX.timer); EX.timer = null; } }
function fmt(ms) { const s = Math.max(0, Math.ceil(ms / 1000)); return pad(Math.floor(s / 60)) + ':' + pad(s % 60); }
function tick() {
  if (!EX || EX.finished) return;
  const left = EX.endAt - Date.now();
  const el = document.querySelector('[data-testid=timer]');
  if (el) { el.textContent = '⏱️ ' + fmt(left); el.classList.toggle('low', left < 60000); }
  if (left <= 0) finishExam(true);
}
function renderExam() {
  const q = Q[EX.ids[EX.idx]], a = EX.answers[q.id];
  const answered = Object.keys(EX.answers).length;
  let h = '<div class="qhead"><button class="x" data-testid="quit" onclick="quitExam()" aria-label="Przerwij">✕</button><div class="bar"><span data-testid="progress" style="width:' + pct(answered, EX.ids.length) + '%"></span></div>'
    + '<span class="timer" data-testid="timer">⏱️ ' + fmt(EX.endAt - Date.now()) + '</span></div>';
  h += '<div class="small muted" data-testid="qcounter">Pytanie ' + (EX.idx + 1) + ' / ' + EX.ids.length + ' · odpowiedziano ' + answered + '</div>';
  h += qMeta(q) + '<div>' + badges(q, false) + '</div><div class="question" data-testid="question" data-qid="' + q.id + '">' + q.q + '</div><div id="opts">';
  for (const L of Object.keys(q.opts)) h += '<button class="opt' + (a === L ? ' sel' : '') + '" data-testid="opt-' + L + '" onclick="examPick(\'' + L + '\')"><span class="l">' + L + '</span><span>' + q.opts[L] + '</span></button>';
  h += '</div><div class="row"><button class="btn ghost" data-testid="exam-prev" onclick="examGo(-1)"' + (EX.idx === 0 ? ' disabled' : '') + '>‹ Wstecz</button>'
    + '<button class="btn blue" data-testid="exam-next" onclick="examGo(1)"' + (EX.idx === EX.ids.length - 1 ? ' disabled' : '') + '>Dalej ›</button></div>';
  h += '<div class="qnav">' + EX.ids.map((id, i) => '<button class="' + (EX.answers[id] ? 'done' : '') + (i === EX.idx ? ' cur' : '') + '" onclick="examJump(' + i + ')">' + (i + 1) + '</button>').join('') + '</div>';
  h += '<button class="btn orange" data-testid="exam-finish" onclick="askFinish()">Zakończ i sprawdź</button>';
  app().innerHTML = h;
}
function examPick(L) { const id = EX.ids[EX.idx]; EX.answers[id] = L; if (EX.idx < EX.ids.length - 1) { EX.idx++; } renderExam(); }
function examGo(d) { EX.idx = Math.max(0, Math.min(EX.ids.length - 1, EX.idx + d)); renderExam(); }
function examJump(i) { EX.idx = i; renderExam(); }
function askFinish() {
  const left = EX.ids.length - Object.keys(EX.answers).length;
  confirmModal('Zakończyć egzamin?', left ? 'Bez odpowiedzi: ' + left + ' ' + plural(left, 'pytanie', 'pytania', 'pytań') + ' (liczą się jako błędne).' : 'Odpowiedziano na wszystkie pytania.', 'Zakończ', () => finishExam(false));
}
function quitExam() { confirmModal('Przerwać egzamin?', 'Odpowiedzi z tego egzaminu nie zostaną policzone.', 'Przerwij', () => { stopExam(); EX = null; home(); }); }
function finishExam(timeout) {
  if (!EX || EX.finished) return;
  EX.finished = true; stopExam(); closeModal();
  let score = 0;
  for (const id of EX.ids) {
    const q = Q[id], a = EX.answers[id];
    if (!a) continue;
    const ok = q.correct.includes(a);
    if (ok) score++;
    record(q, ok);
  }
  S.xp += score * 5;
  const d = new Date();
  S.exams.push({ date: dayStr(d.getTime()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()), score, total: EX.ids.length });
  if (S.exams.length > 30) S.exams = S.exams.slice(-30);
  save();
  const p = pct(score, EX.ids.length);
  let h = '<div class="card center" data-testid="exam-result">' + (timeout ? '<div class="badge wt" data-testid="timeout">⌛ Czas minął!</div>' : '')
    + '<div class="done-emoji">' + (p >= 80 ? '🏆' : p >= 60 ? '👍' : '💪') + '</div><h2>Wynik egzaminu</h2>'
    + '<div class="big" data-testid="exam-score">' + score + '/' + EX.ids.length + '</div><div class="muted" data-testid="exam-pct">' + p + '%</div>'
    + '<p><span class="stat xp">⚡ +' + score * 5 + ' XP</span></p>'
    + '<p class="small">' + (p >= 80 ? 'Świetny wynik!' : p >= 60 ? 'Nieźle! Przejrzyj błędy poniżej.' : 'Nie poddawaj się – błędy trafiły do powtórki.') + '</p></div>';
  h += '<button class="btn" data-testid="home" onclick="home()">Na start</button>';
  h += '<h2>Przegląd odpowiedzi</h2><div class="card" data-testid="exam-review">';
  EX.ids.forEach((id, i) => {
    const q = Q[id], a = EX.answers[id], ok = a && q.correct.includes(a);
    h += '<div class="rev" data-testid="rev-item" data-ok="' + (ok ? '1' : '0') + '"><b>' + (ok ? '✅' : '❌') + ' ' + (i + 1) + '. </b>' + q.q
      + '<div class="ans">Twoja odpowiedź: <b>' + (a ? a + ' – ' + q.opts[a] : 'brak odpowiedzi') + '</b></div>'
      + (ok ? '' : '<div class="ans">Poprawna: <b>' + q.correct.map(c => c + ' – ' + q.opts[c]).join(' / ') + '</b></div>')
      + '<div>' + badges(q, true) + '</div><details><summary>Dlaczego?</summary><div class="small">' + explain(q) + '<div class="tag">' + testOf(q).short + ', pytanie ' + q.n + '</div></div></details></div>';
  });
  h += '</div><button class="btn" onclick="home()">Na start</button>';
  app().innerHTML = h;
  window.scrollTo(0, 0);
}


/* ---------- CO NOWEGO OD 1.12.2026 ---------- */
let NEWS_FILTER = 'all';
const NEWS_LAB = {
  diff: ['wt', '⚠️ Od 1.12.2026 jest inaczej'],
  same: ['wtsame', '✅ Od 1.12.2026 odpowiedź bez zmian'],
  law: ['law', '📜 Zmiana prawa po dacie testu'],
};
function olympiadAnswer(q) {
  if (q.open) return '📝 ' + q.modelAnswer;
  if (!q.correct.length) return '— ' + q.answerLabel;
  return q.correct.map(c => c + ') ' + q.opts[c]).join('<br>lub ');
}
function newsMode(filter) {
  setView('news', true);
  if (filter) NEWS_FILTER = filter;
  const all = ALLQ.filter(q => q.change);
  const wt = all.filter(q => q.change.section === 'wt');
  const law = all.filter(q => q.change.section === 'law');
  const wtDiff = wt.filter(q => q.change.kind === 'diff');
  let h = '<div class="topbar"><button class="x" data-testid="news-back" onclick="home()" aria-label="Wróć">‹</button><h1 class="grow">🆕 Co nowego od 1.12.2026</h1></div>';
  h += '<div class="card explain" data-testid="news-explainer">'
     + '<p><b>W czwartek (17.12.2026, etap okręgowy VI edycji) odpowiedzi liczy się według prawa z 1.09.2026.</b> Regulamin olimpiady (edycje 6–10) mówi: „Testy wiedzy oraz zadania praktyczne są przygotowywane zgodnie z aktualnym stanem prawnym literatury, obowiązującym na dzień 1 września roku, w którym odbywa się dana edycja Olimpiady” (Regulamin OOWPIB, edycje 6–10). Dlatego obowiązują <b>stare warunki techniczne</b> (Dz.U. 2022 poz. 1225).</p>'
     + '<p>Nowe warunki techniczne (Dz.U. 2026 poz. 1579) działają od 1.12.2026. Warto wiedzieć, co się zmieniło, ale <b>na olimpiadzie odpowiadaj według starych WT</b>.</p>'
     + '<p class="small muted">Poniżej każde pytanie z uwagą o nowych WT albo o zmianie prawa po dacie testu. Treść uwag jest przepisana dosłownie z opracowanych testów (PDF).</p></div>';
  h += '<button class="btn orange" data-testid="news-practice" onclick="startPractice(\'changes\')">🏋️ Ćwicz te pytania (' + all.length + ')</button>';
  h += '<div class="filters">'
     + '<span class="pill' + (NEWS_FILTER === 'all' ? ' on' : '') + '" data-testid="filter-all" onclick="newsMode(\'all\')">Wszystkie (' + all.length + ')</span>'
     + '<span class="pill' + (NEWS_FILTER === 'wt' ? ' on' : '') + '" data-testid="filter-wt" onclick="newsMode(\'wt\')">Nowe WT od 1.12.2026 (' + wt.length + ')</span>'
     + '<span class="pill' + (NEWS_FILTER === 'law' ? ' on' : '') + '" data-testid="filter-law" onclick="newsMode(\'law\')">Zmiany prawa po dacie testu (' + law.length + ')</span></div>';
  const item = q => {
    const c = q.change, lab = NEWS_LAB[c.kind];
    let x = '<div class="card newsq" data-testid="news-item" data-qid="' + q.id + '" data-section="' + c.section + '" data-kind="' + c.kind + '">'
      + '<div class="tag">' + testOf(q).short + ', pytanie ' + q.n + '</div>'
      + '<div>' + (q.confidence !== 'wysoka' ? '<span class="badge doubt" data-testid="badge-doubt">❓ Pytanie wątpliwe (pewność: ' + q.confidence + ')</span>' : '') + '<span class="badge ' + lab[0] + '" data-testid="news-label">' + lab[1] + '</span></div>'
      + '<div class="question" style="font-size:16px" data-testid="news-q">' + q.q + '</div>';
    if (!q.open) for (const L of Object.keys(q.opts)) x += '<div class="miniopt' + (q.correct.includes(L) ? ' ok' : '') + '"><b>' + L + '.</b> ' + q.opts[L] + '</div>';
    x += '<div class="ansbox" data-testid="news-olympiad"><b>✅ Na olimpiadzie (według starych WT, prawo z 1.09.2026) liczy się:</b><br>' + olympiadAnswer(q) + '</div>';
    if (c.kind === 'same') x += '<div class="status same" data-testid="news-status">✅ Według nowych WT odpowiedź bez zmian.</div>';
    if (c.kind === 'diff') x += '<div class="status diff" data-testid="news-status">⚠️ Od 1.12.2026 jest inaczej – przeczytaj uwagę poniżej. Na olimpiadzie zaznacz odpowiedź według starych WT.</div>';
    x += '<div class="note ' + (c.kind === 'diff' ? 'wt' : c.kind === 'same' ? 'wtsame' : 'law') + '" data-testid="news-change"><b>' + (c.section === 'law' ? 'Zmiana prawa:' : 'Co mówią nowe WT:') + '</b> ' + c.text + '</div>';
    x += '<p class="small" data-testid="news-basis"><b>Podstawa prawna:</b> ' + q.basis + '</p>';
    if (q.confidence !== 'wysoka') x += '<div class="note" data-testid="note-doubt"><b>Pewność: ' + q.confidence + '.</b> ' + q.note + '</div>';
    if (q.why) x += '<details><summary>Dlaczego taka odpowiedź?</summary><p class="small">' + q.why + '</p></details>';
    return x + '</div>';
  };
  const section = (list) => {
    let x = '';
    for (const t of TESTS) { const l = list.filter(q => q.test === t.id); if (l.length) { x += '<div class="small muted" style="margin:8px 2px 0;font-weight:700">' + t.short + '</div>' + l.map(item).join(''); } }
    return x;
  };
  if (NEWS_FILTER !== 'law') {
    const same = wt.length - wtDiff.length;
    h += '<h2 data-testid="sec-wt">📐 Nowe warunki techniczne od 1.12.2026 (' + wt.length + ' pytań)</h2>';
    h += '<p class="small">Od 1.12.2026 jest inaczej: <b>' + wtDiff.length + '</b> ' + plural(wtDiff.length, 'pytanie', 'pytania', 'pytań') + '. Według nowych WT odpowiedź bez zmian: <b>' + same + '</b>. Tak wynika z uwag przy pytaniach.</p>';
    h += section(wt);
  }
  if (NEWS_FILTER !== 'wt') {
    h += '<h2 data-testid="sec-law">📜 Zmiany prawa po dacie testu (' + law.length + ' pytań)</h2>';
    h += section(law);
  }
  h += '<button class="btn orange" onclick="startPractice(\'changes\')">🏋️ Ćwicz te pytania (' + all.length + ')</button><button class="btn" onclick="home()">Na start</button>';
  app().innerHTML = h;
}

/* ---------- FISZKI ---------- */
function flashFacts(q) { return q.correct.map(c => strip(q.opts[c])).join(' ') + ' ' + strip(q.modelAnswer || ''); }
function flashDecks() {
  const base = ALLQ.filter(q => q.open || q.correct.length);
  const decks = [{ id: 'num', name: '🔢 Liczby i terminy', ids: base.filter(q => /\d/.test(flashFacts(q))).map(q => q.id) },
                 { id: 'all', name: '📦 Wszystkie pytania', ids: base.map(q => q.id) }];
  for (const tp of DATA.topics) { const ids = base.filter(q => q.topics.includes(tp.id)).map(q => q.id); if (ids.length) decks.push({ id: 't-' + tp.id, name: tp.name, ids }); }
  return decks;
}
function flashMenu() {
  setView('flashMenu', true);
  const decks = flashDecks();
  let h = '<div class="topbar"><button class="x" onclick="home()" aria-label="Wróć">‹</button><h1 class="grow">🃏 Fiszki</h1></div>'
    + '<p class="small muted">Przód: pytanie z arkusza. Tył: poprawna odpowiedź, krótkie wyjaśnienie i przepis. Nic tu nie jest dopisane – wszystko pochodzi z opracowanych testów.</p><div class="card">';
  for (const d of decks) { const known = d.ids.filter(id => S.flashKnown[id]).length; h += '<div class="testrow" data-testid="deck-' + d.id + '" onclick="startFlash(\'' + d.id + '\')"><div class="grow"><div class="name">' + d.name + '</div><div class="tag">' + d.ids.length + ' fiszek · umiem ' + known + '</div></div><div>›</div></div>'; }
  app().innerHTML = h + '</div>';
}
function startFlash(deckId) {
  const d = flashDecks().find(x => x.id === deckId);
  FL = { name: d.name, queue: shuffle(d.ids), flipped: false, known: 0, total: d.ids.length };
  setView('flash', true);
  renderFlash();
}
function renderFlash() {
  if (!FL.queue.length) {
    app().innerHTML = '<div class="card center" data-testid="flash-done"><div class="done-emoji">🌟</div><h2>Talia przerobiona!</h2><p>Umiesz ' + FL.known + ' z ' + FL.total + '.</p></div><button class="btn purple" onclick="flashMenu()">Inna talia</button><button class="btn" onclick="home()">Na start</button>';
    return;
  }
  const q = Q[FL.queue[0]];
  let back;
  if (q.open) back = '<p><b>Wzorcowa odpowiedź:</b> ' + q.modelAnswer + '</p>';
  else back = '<p style="font-size:18px"><b>✔ ' + q.correct.map(c => c + ') ' + q.opts[c]).join('<br>lub ') + '</b></p>' + (q.why ? '<p>' + q.why + '</p>' : '');
  back += '<p class="small"><b>Podstawa prawna:</b> ' + q.basis + '</p>' + (q.confidence !== 'wysoka' || q.wt ? '<div>' + badges(q, true) + '</div>' : '');
  let h = '<div class="qhead"><button class="x" onclick="flashMenu()" aria-label="Zamknij">✕</button><div class="bar"><span style="width:' + pct(FL.known, FL.total) + '%"></span></div><span class="stat" data-testid="flash-left">' + FL.queue.length + '</span></div>'
    + '<div class="small muted">' + FL.name + '</div>'
    + '<div class="card flash" data-testid="flashcard" data-side="' + (FL.flipped ? 'back' : 'front') + '" onclick="flipFlash()"><div class="face">'
    + (FL.flipped ? back : '<div class="front-q">' + q.q + '</div>' + (q.open ? '' : '<div class="small muted" style="margin-top:8px">(' + Object.keys(q.opts).length + ' odpowiedzi do wyboru w arkuszu)</div>'))
    + '</div><div class="hint">' + (FL.flipped ? '' : 'Dotknij, żeby odwrócić') + '</div><div class="tag">Źródło: ' + testOf(q).short + ', pytanie ' + q.n + '</div></div>';
  if (FL.flipped) h += '<div class="row"><button class="btn red" data-testid="flash-again" onclick="flashRate(false)">Jeszcze nie</button><button class="btn" data-testid="flash-know" onclick="flashRate(true)">Umiem ✔</button></div>';
  else h += '<button class="btn purple" data-testid="flash-flip" onclick="flipFlash()">Odwróć</button>';
  app().innerHTML = h;
}
function flipFlash() { if (!FL.flipped) { FL.flipped = true; renderFlash(); } }
function flashRate(knew) {
  const id = FL.queue.shift();
  if (knew) { FL.known++; S.flashKnown[id] = true; touchStreak(); save(); }
  else { FL.queue.push(id); }
  FL.flipped = false; renderFlash();
}

/* ---------- USTAWIENIA ---------- */
function settings() {
  setView('settings', true);
  const st = Object.values(S.stats);
  app().innerHTML = '<div class="topbar"><button class="x" onclick="home()" aria-label="Wróć">‹</button><h1 class="grow">⚙️ Ustawienia</h1></div>'
    + '<div class="card"><h3 style="margin-top:0">Twoje statystyki</h3><div class="small">Odpowiedzi: ' + S.answered + ' · dobrych: ' + st.reduce((a, s) => a + s.ok, 0) + ' · złych: ' + st.reduce((a, s) => a + s.bad, 0) + '<br>XP: ' + S.xp + ' · rekord combo: ' + S.bestCombo + ' · egzaminy: ' + S.exams.length + '<br>W powtórce: ' + mistakeCount() + '</div></div>'
    + '<div class="card"><h3 style="margin-top:0">Jak to działa</h3><div class="small"><p>📚 <b>Ćwicz</b> – odpowiedź od razu, z wyjaśnieniem i przepisem. Dobra odpowiedź = XP, kilka z rzędu = combo.</p><p>🔁 <b>Powtórka błędów</b> – każde źle rozwiązane pytanie wraca, aż odpowiesz dobrze 2 razy z rzędu (z przerwą między nimi).</p><p>⏱️ <b>Egzamin</b> – na czas, wynik dopiero na końcu.</p><p>Postęp zapisuje się tylko na tym telefonie (w przeglądarce).</p></div></div>'
    + '<div class="card small">Dane: ' + ALLQ.length + ' pytań z 8 testów (edycje I–V), wygenerowane ' + DATA.generated + '. Wyjaśnienia są nieoficjalne – jeśli organizator poda inny klucz, zaufaj kluczowi.</div>'
    + '<button class="btn red" data-testid="reset" onclick="askReset()">🗑️ Wyzeruj postęp</button>';
}
function askReset() { confirmModal('Wyzerować cały postęp?', 'Znikną XP, seria dni, statystyki, powtórka błędów i wyniki egzaminów. Tego nie da się cofnąć.', 'Tak, wyzeruj', () => { S = defState(); save(); home(); }); }

/* ---------- modal ---------- */
function confirmModal(title, text, okLabel, onOk) {
  const m = document.getElementById('modal');
  m.innerHTML = '<div class="sheet" data-testid="modal"><h2 style="margin-top:0">' + title + '</h2><p>' + text + '</p><div class="row"><button class="btn ghost" data-testid="modal-cancel">Anuluj</button><button class="btn red" data-testid="modal-ok">' + okLabel + '</button></div></div>';
  m.classList.remove('hidden');
  m.querySelector('[data-testid=modal-cancel]').onclick = closeModal;
  m.querySelector('[data-testid=modal-ok]').onclick = () => { closeModal(); onOk(); };
  m.onclick = e => { if (e.target === m) closeModal(); };
}
function closeModal() { const m = document.getElementById('modal'); m.classList.add('hidden'); m.innerHTML = ''; }

/* ---------- start ---------- */
async function init() {
  try {
    const r = await fetch('questions.json', { cache: 'no-cache' });
    DATA = await r.json();
  } catch (e) {
    app().innerHTML = '<div class="card">Nie udało się wczytać pytań. Sprawdź internet i odśwież stronę.</div>'; return;
  }
  TESTS = DATA.tests;
  for (const tp of DATA.topics) TOPIC[tp.id] = tp.name;
  for (const t of TESTS) for (const q of t.questions) { q.test = t.id; Q[q.id] = q; ALLQ.push(q); }
  history.replaceState({ v: 'home' }, '');
  home();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
}
init();
