(function (global) {
  'use strict';
  const core = global.MathRushMultiplication, $ = id => document.getElementById(id);
  const embedded = global.MathRushEmbed?.embedded;
  let language = embedded ? global.MathRushEmbed.language : 'ru';
  try { if (!embedded) language = localStorage.getItem('mathRushHomeLanguage') === 'en' ? 'en' : 'ru'; } catch (_) {}
  const state = { mode: 'memorize', question: null, results: [], recent: [], hinted: false, answered: false, started: 0, tables: 'all' };
  const memo = { table: 7, level: 'look', shuffle: false, rows: [], hidden: new Set(), answers: {}, checked: false, started: 0 };
  const LEVELS = ['look', 'gaps', 'memory'];
  const remember = (name, value) => { try { if (!embedded) localStorage.setItem(`mathRushTables.${name}`, JSON.stringify(value)); } catch (_) {} };
  const recall = name => { try { return JSON.parse(localStorage.getItem(`mathRushTables.${name}`)); } catch (_) { return null; } };
  const tr = (ru, en) => language === 'ru' ? ru : en;
  const e = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const summaries = () => core.history(global.MathRushProgress.load().attempts);

  try {
    const savedMemo = recall('memo'), savedTables = recall('practice');
    if (savedMemo && (savedMemo.table === 'all' || (Number.isInteger(savedMemo.table) && savedMemo.table >= 1 && savedMemo.table <= core.MAX))) memo.table = savedMemo.table;
    if (savedMemo && LEVELS.includes(savedMemo.level)) memo.level = savedMemo.level;
    if (savedTables) state.tables = core.tables(savedTables);
  } catch (_) {}

  // Links: #learn-7, #learn-all, #practice-2,3,4
  function readHash() {
    const match = /^#(learn|memorize|practice|review)(?:[-/=](all|[\d,+-]+))?$/.exec(decodeURIComponent(global.location?.hash || ''));
    if (!match) return null;
    const learn = match[1] === 'learn' || match[1] === 'memorize';
    try {
      if (learn && match[2]) memo.table = match[2] === 'all' ? 'all' : core.tables(match[2])[0];
      else if (match[2]) state.tables = core.tables(match[2]);
    } catch (_) { return null; }
    return learn ? 'memorize' : 'practice';
  }
  function writeHash() {
    if (embedded || !global.history?.replaceState) return;
    const tables = state.tables === 'all' ? 'all' : state.tables.join(',');
    const hash = state.mode === 'memorize' ? `#learn-${memo.table}` : `#practice-${tables}`;
    try { global.history.replaceState(null, '', hash || global.location.pathname + global.location.search); } catch (_) {}
  }
  function learned(table, known = summaries()) {
    return core.facts(table).every(fact => known.get(fact.key) && !known.get(fact.key).needsHelp);
  }

  function translate() {
    const draft = $('factAnswer')?.value;
    document.documentElement.lang = language;
    document.title = tr('Таблица умножения — Math Rush', 'Times tables — Math Rush');
    document.querySelectorAll('[data-ru][data-en]').forEach(node => { node.textContent = node.dataset[language]; });
    document.querySelectorAll('[data-language]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.language === language)));
    try { if (!embedded) localStorage.setItem('mathRushHomeLanguage', language); } catch (_) {}
    renderPracticeChips();
    if (state.mode === 'memorize') renderMemo();
    else {
      renderQuestion();
      if (draft && $('factAnswer') && !state.answered) $('factAnswer').value = draft;
    }
    global.dispatchEvent(new CustomEvent('mathrush:language'));
  }

  function setMode(mode) {
    state.mode = mode;
    document.querySelectorAll('[data-mode]').forEach(button => {
      button.setAttribute('aria-selected', String(button.dataset.mode === mode));
      button.tabIndex = button.dataset.mode === mode ? 0 : -1;
    });
    $('memorize').hidden = mode !== 'memorize';
    $('practice').hidden = mode !== 'practice';
    clearTimer();
    if (mode === 'memorize') newSheet(); else { renderPracticeChips(); startRound(); }
    writeHash();
  }

  function chip(label, pressed, extra = '') {
    return `<button type="button" class="facts-chip${extra}" aria-pressed="${pressed}">${label}</button>`;
  }
  function renderPracticeChips() {
    const known = summaries(), box = $('practiceTables');
    box.innerHTML = chip(tr('Все', 'All'), state.tables === 'all', ' wide') +
      Array.from({ length: core.MAX }, (_, i) => i + 1).map(n => chip(`× ${n}${learned(n, known) ? ' ✓' : ''}`, state.tables !== 'all' && state.tables.includes(n))).join('');
    [...box.children].forEach((button, i) => button.addEventListener('click', () => {
      if (i === 0) state.tables = 'all';
      else {
        const current = state.tables === 'all' ? [] : state.tables;
        state.tables = core.tables(current.includes(i) ? current.filter(n => n !== i) : [...current, i]);
      }
      remember('practice', state.tables);
      renderPracticeChips(); writeHash(); startRound();
    }));
  }

  // ---- Memorise a table: look → fill the gaps → from memory ----
  function newSheet() {
    const t = memo.table;
    const rows = t === 'all'
      ? Array.from({ length: core.MAX }, (_, i) => i + 1).flatMap(a => Array.from({ length: core.MAX - a + 1 }, (_, j) => ({ a, b: a + j })))
      : Array.from({ length: core.MAX - t + 1 }, (_, i) => ({ a: t, b: t + i }));
    memo.rows = t !== 'all' && memo.shuffle && memo.level !== 'look' ? core.shuffle(rows) : rows;
    memo.hidden = core.hidden(memo.rows.length, memo.level);
    memo.answers = {}; memo.checked = false; memo.started = performance.now();
    remember('memo', { table: memo.table, level: memo.level });
    renderMemo();
  }

  function renderMemo() {
    const t = memo.table, known = summaries();
    $('memoTitle').textContent = t === 'all' ? tr('Вся таблица умножения', 'The whole times table') : tr(`Таблица на ${t}`, `The ${t} times table`);
    const tables = $('memoTables');
    tables.innerHTML = chip(tr('Вся таблица', 'Whole table') + (learned('all', known) ? ' ✓' : ''), t === 'all', ' wide') +
      Array.from({ length: core.MAX }, (_, i) => i + 1).map(n => chip(`× ${n}${learned(n, known) ? ' ✓' : ''}`, t === n)).join('');
    [...tables.children].forEach((button, i) => {
      button.setAttribute('role', 'tab'); button.setAttribute('aria-selected', button.getAttribute('aria-pressed')); button.removeAttribute('aria-pressed');
      button.addEventListener('click', () => { memo.table = i === 0 ? 'all' : i; memo.level = 'look'; writeHash(); newSheet(); });
    });
    const names = { look: tr('1. Смотри', '1. Look'), gaps: tr('2. Пропуски', '2. Gaps'), memory: tr('3. По памяти', '3. From memory') };
    $('memoLevels').innerHTML = LEVELS.map(level => chip(names[level], memo.level === level, ' step')).join('');
    [...$('memoLevels').children].forEach((button, i) => button.addEventListener('click', () => { memo.level = LEVELS[i]; newSheet(); }));
    $('memoShuffleWrap').hidden = t === 'all' || memo.level === 'look';
    $('memoShuffle').checked = memo.shuffle;
    $('memoSheet').innerHTML = t === 'all' ? memoGrid() : memoList();
    const inputs = [...$('memoSheet').querySelectorAll('input')];
    inputs.forEach((input, i) => {
      input.addEventListener('input', () => {
        memo.answers[input.dataset.i] = input.value;
        if (!isRight(Number(input.dataset.i))) { input.classList.remove('is-right'); return; }
        input.classList.add('is-right'); replay(input.parentElement, 'fx-pop');
        const next = inputs.slice(i + 1).find(field => !isRight(Number(field.dataset.i)));
        if (next) next.focus({ preventScroll: false });
      });
      input.addEventListener('keydown', event => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        if (inputs[i + 1]) inputs[i + 1].focus(); else checkSheet();
      });
    });
    renderMemoFooter();
  }

  const isRight = i => core.answer(memo.answers[i] ?? '') === memo.rows[i].a * memo.rows[i].b;
  function cell(row, i) {
    const product = row.a * row.b;
    if (!memo.hidden.has(i)) return `<b>${product}</b>`;
    const typed = memo.answers[i] ?? '';
    if (!memo.checked) return `<input data-i="${i}" inputmode="numeric" autocomplete="off" maxlength="3" value="${e(typed)}" aria-label="${row.a} × ${row.b}">`;
    if (isRight(i)) return `<b class="memo-ok">${product}</b>`;
    return `<b class="memo-bad" title="${e(tr('Ты написал', 'You wrote'))}: ${e(typed || '—')}">${product}${typed ? ` <s>${e(typed)}</s>` : ''}</b>`;
  }

  function memoList() {
    // One column, like a single column of the whole table
    return `<div class="memo-stairs single"><div class="memo-col"><h3>${memo.table}</h3><div class="memo-col-box">${memo.rows.map((row, i) => `<div class="memo-cell${memo.checked && memo.hidden.has(i) ? isRight(i) ? ' ok' : ' bad' : ''}"><span>${row.a} × ${row.b} =</span>${cell(row, i)}</div>`).join('')}</div></div></div>`;
  }

  function memoGrid() {
    // Staircase: one column per table, n × n … n × 9 (no repeated facts)
    let html = '<div class="memo-stairs">';
    memo.rows.forEach((row, i) => {
      if (row.b === row.a) html += `${i ? '</div></div>' : ''}<div class="memo-col"><h3>${row.a}</h3><div class="memo-col-box">`;
      const state = memo.checked && memo.hidden.has(i) ? isRight(i) ? ' ok' : ' bad' : '';
      html += `<div class="memo-cell${state}"><span>${row.a} × ${row.b} =</span>${cell(row, i)}</div>`;
    });
    return html + '</div></div></div>';
  }

  function renderMemoFooter() {
    const actions = $('memoActions'), result = $('memoResult'), t = memo.table, level = LEVELS.indexOf(memo.level);
    const practise = t === 'all' ? '' : `<button type="button" class="button secondary" id="memoPractise">${tr(`Практика ×${t}`, `Practise ×${t}`)}</button>`;
    result.className = 'facts-memo-result';
    if (memo.level === 'look') {
      result.textContent = '';
      actions.innerHTML = `<button type="button" class="button" id="memoNext">${tr('Дальше →', 'Next →')}</button>${practise}`;
    } else if (!memo.checked) {
      result.textContent = '';
      actions.innerHTML = `<button type="button" class="button" id="memoCheck">${tr('Проверить', 'Check')}</button><button type="button" class="button secondary" id="memoPeek">${tr('Подсмотреть', 'Peek')}</button>`;
    } else {
      const right = [...memo.hidden].filter(isRight).length, all = right === memo.hidden.size;
      result.className = `facts-memo-result ${all ? 'correct' : 'revisit'}`;
      result.textContent = all
        ? `${right} / ${memo.hidden.size} ✓`
        : `${right} / ${memo.hidden.size}`;
      const next = all && level < 2 ? `<button type="button" class="button" id="memoNext">${tr('Дальше →', 'Next →')}</button>` : '';
      const nextTable = all && level === 2 && t !== 'all' ? `<button type="button" class="button" id="memoNextTable">${t < core.MAX ? `× ${t + 1} →` : tr('Вся таблица →', 'Whole table →')}</button>` : '';
      actions.innerHTML = `${next}${nextTable}<button type="button" class="button${next || nextTable ? ' secondary' : ''}" id="memoAgain">${tr('Ещё раз', 'Try again')}</button>${practise}`;
    }
    $('memoNext')?.addEventListener('click', () => { memo.level = LEVELS[Math.min(2, level + 1)]; newSheet(); focusFirst(); });
    $('memoNextTable')?.addEventListener('click', () => { memo.table = t < core.MAX ? t + 1 : 'all'; memo.level = 'look'; writeHash(); newSheet(); });
    $('memoAgain')?.addEventListener('click', () => { newSheet(); focusFirst(); });
    $('memoCheck')?.addEventListener('click', checkSheet);
    $('memoPeek')?.addEventListener('click', () => { memo.level = 'look'; newSheet(); });
    $('memoPractise')?.addEventListener('click', () => { state.tables = [t]; remember('practice', state.tables); setMode('practice'); });
  }
  const focusFirst = () => $('memoSheet').querySelector('input')?.focus({ preventScroll: true });

  function checkSheet() {
    if (memo.checked) return;
    const answered = [...memo.hidden].filter(i => String(memo.answers[i] ?? '').trim() !== '');
    if (!answered.length) { $('memoResult').textContent = tr('Впиши ответ.', 'Enter an answer.'); focusFirst(); return; }
    memo.checked = true;
    const each = Math.min(86400000, (performance.now() - memo.started) / answered.length);
    answered.forEach(i => {
      const row = memo.rows[i];
      global.MathRushProgress.recordAttempt(`tables-${row.a}x${row.b}`, isRight(i), each, 'simple');
    });
    renderMemo();
    $('memoResult').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function startRound() {
    state.results = []; state.recent = []; state.streak = 0;
    nextQuestion();
  }

  // ---- effects (visual only, no sound) ----
  function burst(host, count = 14, spread = 90) {
    if (!host) return;
    const layer = document.createElement('div');
    layer.className = 'fx-layer'; layer.setAttribute('aria-hidden', 'true');
    const colours = ['#635bff', '#12b76a', '#fdb022', '#f63d68', '#2e90fa', '#9e77ed'];
    for (let i = 0; i < count; i++) {
      const dot = document.createElement('i'), angle = (Math.PI * 2 * i) / count + Math.random() * .5;
      const distance = spread * (.55 + Math.random() * .6);
      dot.style.setProperty('--dx', `${Math.cos(angle) * distance}px`);
      dot.style.setProperty('--dy', `${Math.sin(angle) * distance - 20}px`);
      dot.style.background = colours[i % colours.length];
      if (i % 3 === 0) dot.className = 'bar';
      layer.append(dot);
    }
    host.append(layer);
    setTimeout(() => layer.remove(), 900);
  }
  function floatText(host, text, className = '') {
    if (!host) return;
    const tag = document.createElement('span');
    tag.className = `fx-float ${className}`; tag.textContent = text; tag.setAttribute('aria-hidden', 'true');
    host.append(tag);
    setTimeout(() => tag.remove(), 1000);
  }
  function replay(node, className) {
    if (!node) return;
    node.classList.remove(className); void node.offsetWidth; node.classList.add(className);
  }
  const clearTimer = () => { clearTimeout(state.timer); state.timer = 0; };

  function nextQuestion() {
    clearTimer();
    if (state.results.length >= 10) { state.question = null; renderQuestion(); return; }
    const fact = core.choose(core.facts(state.tables), summaries(), state.recent, false);
    state.question = core.question(fact, $('formatSelect').value);
    state.hinted = false; state.answered = false; state.started = performance.now();
    state.recent.push(fact.key);
    renderQuestion();
    $('factAnswer')?.focus({ preventScroll: true });
  }

  function renderQuestion() {
    $('practiceTitle').textContent = state.tables === 'all' ? tr('Все таблицы', 'All tables') : state.tables.map(n => `×${n}`).join('  ');
    const q = state.question;
    if (!q) { renderSummary(); return; }
    const correct = state.results.filter(result => result.independent).length;
    const last = state.answered ? state.results.at(-1) : null;
    const hint = core.strategy(q.fact.a, q.fact.b, language) + (q.format === 'multiply' ? '' : '');
    $('roundArea').innerHTML = `
      <div class="facts-round-meta"><span>${tr('Задание', 'Question')} ${state.results.length + (state.answered ? 0 : 1)} / 10</span><span class="facts-score"><span id="factStreak" class="facts-streak" ${state.streak >= 2 ? '' : 'hidden'}>🔥 ${state.streak}</span><span id="factCorrect">✓ ${correct}</span></span></div>
      <div class="progress-track"><span id="factProgress" style="width:${state.results.length * 10}%"></span></div>
      <div class="facts-question" id="factCard"><p class="facts-equation" id="factPrompt">${q.prompt}</p>
        <form class="facts-answer-form" id="factForm">
          <input id="factAnswer" inputmode="numeric" autocomplete="off" maxlength="3" aria-label="${tr('Ответ', 'Answer')}" aria-describedby="factPrompt factFeedback" ${state.answered ? 'disabled' : ''}>
          <button class="button" type="submit" ${state.answered ? 'disabled' : ''}>${tr('Проверить', 'Check')}</button>
        </form>
        <p id="factFeedback" class="facts-feedback ${last ? last.correct ? 'correct' : 'revisit' : ''}" role="status">${last ? feedback(last, q) : ''}</p>
        <div class="facts-actions" style="justify-content:center">
          <button class="button secondary" type="button" id="factHint" ${state.hinted || state.answered ? 'disabled' : ''}>${tr('Подсказка', 'Hint')}</button>
        </div>
        <div id="factHintText" class="facts-hint" ${state.hinted || state.answered ? '' : 'hidden'}>${e(hint)}</div>
      </div>`;
    $('factForm').addEventListener('submit', submitAnswer);
    // A correct answer submits itself as soon as it is typed
    $('factAnswer').addEventListener('input', () => {
      if (!state.answered && core.answer($('factAnswer').value) === q.expected) submitAnswer();
    });
    $('factHint').addEventListener('click', () => {
      if (state.answered || state.hinted) return;
      state.hinted = true;
      $('factHintText').hidden = false; $('factHint').disabled = true;
      $('factAnswer').focus({ preventScroll: true });
    });
  }

  function feedback(result, q) {
    if (!result.correct) return tr(`Ответ: ${q.expected}`, `Answer: ${q.expected}`);
    if (!result.independent) return tr('Верно (с подсказкой)', 'Correct (with a hint)');
    return tr('Верно! +10 XP', 'Correct! +10 XP');
  }

  function submitAnswer(event) {
    event?.preventDefault();
    if (state.answered || !state.question) return;
    const value = core.answer($('factAnswer').value);
    if (value === null) {
      $('factFeedback').textContent = tr('Введи целое число.', 'Enter a whole number.');
      $('factAnswer').focus(); return;
    }
    const q = state.question, correct = value === q.expected;
    state.answered = true;
    state.results.push({ fact: q.fact, correct, independent: correct && !state.hinted });
    const mode = `tables-${state.hinted ? 'guided-' : ''}${q.fact.a}x${q.fact.b}`;
    global.MathRushProgress.recordAttempt(mode, correct, Math.min(86400000, performance.now() - state.started), 'simple');
    state.streak = correct && !state.hinted ? (state.streak || 0) + 1 : 0;
    if (correct) {
      // Keep the card on screen: celebrate, then move on by itself
      const card = $('factCard'), input = $('factAnswer');
      input.disabled = true; input.classList.add('is-right');
      $('factForm').querySelector('button').disabled = true; $('factHint').disabled = true;
      $('factFeedback').className = 'facts-feedback correct'; $('factFeedback').textContent = feedback(state.results.at(-1), q);
      $('factProgress').style.width = `${state.results.length * 10}%`;
      $('factCorrect').textContent = `✓ ${state.results.filter(result => result.independent).length}`;
      const streak = $('factStreak');
      if (state.streak >= 2) { streak.hidden = false; streak.textContent = `🔥 ${state.streak}`; replay(streak, 'fx-pop'); }
      replay($('factPrompt'), 'fx-pop'); replay(card, 'fx-glow');
      burst(card, state.streak >= 5 ? 24 : 14, state.streak >= 5 ? 140 : 95);
      if (!state.hinted) floatText(card, '+10');
      if ([3, 5, 10].includes(state.streak)) floatText(card, tr(`Серия ${state.streak}!`, `${state.streak} in a row!`), 'big');
      state.timer = setTimeout(nextQuestion, 700);
    } else {
      renderQuestion();
      replay($('factCard'), 'fx-shake');
      state.timer = setTimeout(nextQuestion, 1700);
    }
  }

  function renderSummary() {
    const count = state.results.filter(result => result.independent).length;
    const revisit = new Map(state.results.filter(result => !result.independent).map(result => [result.fact.key, result.fact]));
    $('roundArea').innerHTML = `<div class="facts-summary"><h3>${tr('Раунд завершён', 'Round complete')}</h3><p>${`${count} / ${state.results.length}`}</p>
      ${revisit.size ? `<p>${tr('Повторить:', 'Revisit:')}</p>` : ''}
      <ul>${[...revisit.values()].map(f => `<li>${f.a} × ${f.b} = ${f.a * f.b}</li>`).join('')}</ul>
      <div class="facts-actions"><button class="button" id="anotherRound">${tr('Ещё раунд', 'Another round')}</button></div></div>`;
    $('anotherRound').addEventListener('click', startRound);
    const box = $('roundArea').querySelector('.facts-summary');
    if (count === state.results.length && count) { burst(box, 36, 220); setTimeout(() => burst(box, 28, 170), 250); floatText(box, '🏆', 'big'); }
    else if (count >= 7) burst(box, 20, 150);
  }

  document.querySelectorAll('[data-language]').forEach(button => button.addEventListener('click', () => { language = button.dataset.language; translate(); }));
  document.querySelectorAll('[data-mode]').forEach(button => {
    button.addEventListener('click', () => setMode(button.dataset.mode));
    button.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const tabs = [...document.querySelectorAll('[data-mode]')], current = tabs.indexOf(button);
      const index = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      setMode(tabs[index].dataset.mode); tabs[index].focus();
    });
  });
  $('formatSelect').addEventListener('change', startRound);
  $('memoShuffle').addEventListener('change', () => { memo.shuffle = $('memoShuffle').checked; newSheet(); });
    global.addEventListener('hashchange', () => { const mode = readHash(); if (mode) setMode(mode); });
  Promise.resolve(global.MathRushCloud?.ready).finally(() => { const mode = readHash(); translate(); setMode(mode || 'memorize'); });
})(window);
