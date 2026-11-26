(function (global) {
  'use strict';
  const core = global.MathRushMultiplication, $ = id => document.getElementById(id);
  const embedded = global.MathRushEmbed?.embedded;
  let language = embedded ? global.MathRushEmbed.language : 'ru';
  try { if (!embedded) language = localStorage.getItem('mathRushHomeLanguage') === 'en' ? 'en' : 'ru'; } catch (_) {}
  const state = { mode: 'explore', question: null, results: [], recent: [], hinted: false, answered: false, started: 0, tables: 'all', batch: false };
  const memo = { table: 7, level: 'look', shuffle: false, rows: [], hidden: new Set(), answers: {}, checked: false, started: 0 };
  const LEVELS = ['look', 'gaps', 'memory'];
  const remember = (name, value) => { try { if (!embedded) localStorage.setItem(`mathRushTables.${name}`, JSON.stringify(value)); } catch (_) {} };
  const recall = name => { try { return JSON.parse(localStorage.getItem(`mathRushTables.${name}`)); } catch (_) { return null; } };
  const tr = (ru, en) => language === 'ru' ? ru : en;
  const e = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const summaries = () => core.history(global.MathRushProgress.load().attempts);

  ['exploreA', 'exploreB'].forEach(id => {
    for (let n = 1; n <= 12; n++) {
      const option = document.createElement('option');
      option.value = n; option.textContent = n; $(id).append(option);
    }
  });
  $('exploreA').value = '7'; $('exploreB').value = '8';
  try {
    const savedMemo = recall('memo'), savedTables = recall('practice');
    if (savedMemo && (savedMemo.table === 'all' || (Number.isInteger(savedMemo.table) && savedMemo.table >= 1 && savedMemo.table <= 12))) memo.table = savedMemo.table;
    if (savedMemo && LEVELS.includes(savedMemo.level)) memo.level = savedMemo.level;
    if (savedTables) state.tables = core.tables(savedTables);
  } catch (_) {}

  // Links: #memorize-7, #memorize-all, #practice-2,3,4, #review-all
  function readHash() {
    const match = /^#(memorize|practice|review)(?:[-/=](all|[\d,+-]+))?$/.exec(decodeURIComponent(global.location?.hash || ''));
    if (!match) return null;
    try {
      if (match[1] === 'memorize' && match[2]) memo.table = match[2] === 'all' ? 'all' : core.tables(match[2])[0];
      else if (match[2]) state.tables = core.tables(match[2]);
    } catch (_) { return null; }
    return match[1];
  }
  function writeHash() {
    if (embedded || !global.history?.replaceState) return;
    const tables = state.tables === 'all' ? 'all' : state.tables.join(',');
    const hash = state.mode === 'explore' ? '' : state.mode === 'memorize' ? `#memorize-${memo.table}` : `#${state.mode}-${tables}`;
    try { global.history.replaceState(null, '', hash || global.location.pathname + global.location.search); } catch (_) {}
  }
  const tableName = table => table === 'all' ? tr('вся таблица', 'the whole table') : tr(`таблица на ${table}`, `the ${table} times table`);
  const tablesName = () => state.tables === 'all' ? tr('все таблицы 2–12', 'all tables 2–12') : state.tables.length === 1 ? tableName(state.tables[0]) : tr(`таблицы на ${state.tables.join(', ')}`, `the ${state.tables.join(', ')} tables`);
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
    explore(); renderMap(); renderPracticeChips();
    if (state.mode === 'memorize') renderMemo();
    else if (state.mode !== 'explore') {
      renderQuestion();
      if (draft && $('factAnswer') && !state.answered) $('factAnswer').value = draft;
    }
    global.dispatchEvent(new CustomEvent('mathrush:language'));
  }

  function explore() {
    const a = Number($('exploreA').value), b = Number($('exploreB').value);
    $('exploreEquation').textContent = `${a} × ${b} = ${a * b}`;
    $('exploreStrategy').textContent = core.strategy(a, b, language);
    $('exploreCommutative').textContent = tr(
      `${a} групп по ${b} и ${b} групп по ${a} содержат одинаковое количество: ${a * b}.`,
      `${a} groups of ${b} and ${b} groups of ${a} contain the same total: ${a * b}.`);
    const array = $('arrayPicture');
    array.style.setProperty('--columns', b);
    array.setAttribute('aria-label', tr(`${a} рядов по ${b} точек, всего ${a * b}`, `${a} rows of ${b} dots, ${a * b} in total`));
    array.replaceChildren();
    for (let i = 0; i < a * b; i++) {
      const dot = document.createElement('i');
      dot.setAttribute('aria-hidden', 'true');
      if (Math.floor(i / b) >= 5) dot.className = 'alternate';
      array.append(dot);
    }
  }

  function renderMap() {
    if (state.batch) return;
    const known = summaries(), map = $('factMap');
    map.innerHTML = '<span aria-hidden="true">×</span>' + Array.from({ length: 12 }, (_, i) => `<span aria-hidden="true">${i + 1}</span>`).join('');
    for (let a = 1; a <= 12; a++) {
      const label = document.createElement('span');
      label.textContent = a; label.setAttribute('aria-hidden', 'true'); map.append(label);
      for (let b = 1; b <= 12; b++) {
        const item = known.get(core.key(a, b));
        const status = item ? item.needsHelp ? 'needs-review' : 'independent' : '';
        const button = document.createElement('button');
        button.type = 'button'; button.textContent = a * b; button.className = status;
        const description = item ? item.needsHelp ? tr('повторить', 'revisit') : tr('последний ответ самостоятельно', 'last recalled independently') : tr('ещё не пробовал', 'not tried yet');
        button.setAttribute('aria-label', `${a} × ${b}: ${description}`);
        button.addEventListener('click', () => {
          $('exploreA').value = a; $('exploreB').value = b; setMode('explore');
          $('explore').scrollIntoView({ block: 'start', behavior: 'smooth' });
        });
        map.append(button);
      }
    }
  }

  function setMode(mode) {
    state.mode = mode;
    document.querySelectorAll('[data-mode]').forEach(button => {
      button.setAttribute('aria-selected', String(button.dataset.mode === mode));
      button.tabIndex = button.dataset.mode === mode ? 0 : -1;
    });
    $('explore').hidden = mode !== 'explore';
    $('memorize').hidden = mode !== 'memorize';
    $('practice').hidden = mode === 'explore' || mode === 'memorize';
    $('practice').setAttribute('aria-labelledby', mode === 'review' ? 'tab-review' : 'tab-practice');
    if (mode === 'explore') explore(); else if (mode === 'memorize') newSheet(); else { renderPracticeChips(); startRound(); }
    writeHash();
  }

  function chip(label, pressed, extra = '') {
    return `<button type="button" class="facts-chip${extra}" aria-pressed="${pressed}">${label}</button>`;
  }
  function renderPracticeChips() {
    const known = summaries(), box = $('practiceTables');
    box.innerHTML = chip(tr('Все 2–12', 'All 2–12'), state.tables === 'all', ' wide') +
      Array.from({ length: 12 }, (_, i) => i + 1).map(n => chip(`× ${n}${learned(n, known) ? ' ✓' : ''}`, state.tables !== 'all' && state.tables.includes(n))).join('');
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
      ? Array.from({ length: 144 }, (_, i) => ({ a: Math.floor(i / 12) + 1, b: i % 12 + 1 }))
      : Array.from({ length: 12 }, (_, i) => ({ a: t, b: i + 1 }));
    memo.rows = t !== 'all' && memo.shuffle && memo.level !== 'look' ? core.shuffle(rows) : rows;
    memo.hidden = core.hidden(memo.rows.length, memo.level);
    memo.answers = {}; memo.checked = false; memo.started = performance.now();
    remember('memo', { table: memo.table, level: memo.level });
    renderMemo();
  }

  function renderMemo() {
    const t = memo.table, known = summaries();
    $('memoTitle').textContent = t === 'all' ? tr('Вся таблица умножения', 'The whole times table') : tr(`Таблица на ${t}`, `The ${t} times table`);
    $('memoTip').textContent = t === 'all'
      ? tr('Не пугайся 144 клеток: половину ты уже знаешь, потому что 3 × 7 = 7 × 3. Сначала посмотри, затем закрывай пропуски.', 'Don’t worry about 144 cells: you already know half, because 3 × 7 = 7 × 3. Look first, then fill the gaps.')
      : core.tableTip(t, language);
    const tables = $('memoTables');
    tables.innerHTML = chip(tr('Вся таблица', 'Whole table') + (learned('all', known) ? ' ✓' : ''), t === 'all', ' wide') +
      Array.from({ length: 12 }, (_, i) => i + 1).map(n => chip(`× ${n}${learned(n, known) ? ' ✓' : ''}`, t === n)).join('');
    [...tables.children].forEach((button, i) => {
      button.setAttribute('role', 'tab'); button.setAttribute('aria-selected', button.getAttribute('aria-pressed')); button.removeAttribute('aria-pressed');
      button.addEventListener('click', () => { memo.table = i === 0 ? 'all' : i; memo.level = 'look'; writeHash(); newSheet(); });
    });
    const names = { look: tr('1. Смотри и проговаривай', '1. Look and say'), gaps: tr('2. Заполни пропуски', '2. Fill the gaps'), memory: tr('3. По памяти', '3. From memory') };
    $('memoLevels').innerHTML = LEVELS.map(level => chip(names[level], memo.level === level, ' step')).join('');
    [...$('memoLevels').children].forEach((button, i) => button.addEventListener('click', () => { memo.level = LEVELS[i]; newSheet(); }));
    $('memoShuffleWrap').hidden = t === 'all' || memo.level === 'look';
    $('memoShuffle').checked = memo.shuffle;
    $('memoSheet').innerHTML = t === 'all' ? memoGrid() : memoList();
    const inputs = [...$('memoSheet').querySelectorAll('input')];
    inputs.forEach((input, i) => {
      input.addEventListener('input', () => { memo.answers[input.dataset.i] = input.value; });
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
    const steps = memo.level === 'look';
    return `<div class="memo-list">${memo.rows.map((row, i) => `<div class="memo-row${memo.checked && memo.hidden.has(i) ? isRight(i) ? ' ok' : ' bad' : ''}"><span class="memo-q">${row.a} × ${row.b} =</span>${cell(row, i)}${steps && i ? `<small>+${row.a}</small>` : ''}</div>`).join('')}</div>`;
  }

  function memoGrid() {
    let html = '<div class="facts-map-wrap"><div class="memo-grid"><span>×</span>' + Array.from({ length: 12 }, (_, i) => `<span>${i + 1}</span>`).join('');
    memo.rows.forEach((row, i) => {
      if (row.b === 1) html += `<span>${row.a}</span>`;
      html += `<div class="memo-cell${row.a === row.b ? ' square' : ''}">${cell(row, i)}</div>`;
    });
    return html + '</div></div>';
  }

  function renderMemoFooter() {
    const actions = $('memoActions'), result = $('memoResult'), t = memo.table, level = LEVELS.indexOf(memo.level);
    const practise = t === 'all' ? '' : `<button type="button" class="button secondary" id="memoPractise">${tr(`Практика: только ×${t}`, `Practise only ×${t}`)}</button>`;
    result.className = 'facts-memo-result';
    if (memo.level === 'look') {
      result.textContent = '';
      actions.innerHTML = `<button type="button" class="button" id="memoNext">${tr('Посмотрел — закрыть половину →', 'Done looking — hide half →')}</button>${practise}`;
    } else if (!memo.checked) {
      result.textContent = tr(`Впиши ${memo.hidden.size} ответов. Enter — к следующей клетке.`, `Fill in ${memo.hidden.size} answers. Enter moves to the next cell.`);
      actions.innerHTML = `<button type="button" class="button" id="memoCheck">${tr('Проверить', 'Check')}</button><button type="button" class="button secondary" id="memoPeek">${tr('Подсмотреть', 'Peek')}</button>`;
    } else {
      const right = [...memo.hidden].filter(isRight).length, all = right === memo.hidden.size;
      result.className = `facts-memo-result ${all ? 'correct' : 'revisit'}`;
      result.textContent = all
        ? level === 2 ? tr('Отлично! Всё по памяти и без ошибок.', 'Great! All from memory, no mistakes.') : tr(`Всё верно: ${right} из ${memo.hidden.size}. Переходи к следующему шагу.`, `All correct: ${right} of ${memo.hidden.size}. Move on to the next step.`)
        : tr(`Верно ${right} из ${memo.hidden.size}. Ошибки подсвечены — посмотри на них и попробуй ещё раз.`, `${right} of ${memo.hidden.size} correct. Mistakes are highlighted — look at them and try again.`);
      const next = all && level < 2 ? `<button type="button" class="button" id="memoNext">${tr('Следующий шаг →', 'Next step →')}</button>` : '';
      const nextTable = all && level === 2 && t !== 'all' ? `<button type="button" class="button" id="memoNextTable">${t < 12 ? tr(`Дальше: таблица на ${t + 1} →`, `Next: the ${t + 1} table →`) : tr('Вся таблица →', 'Whole table →')}</button>` : '';
      actions.innerHTML = `${next}${nextTable}<button type="button" class="button${next || nextTable ? ' secondary' : ''}" id="memoAgain">${tr('Ещё раз', 'Try again')}</button>${practise}`;
    }
    $('memoNext')?.addEventListener('click', () => { memo.level = LEVELS[Math.min(2, level + 1)]; newSheet(); focusFirst(); });
    $('memoNextTable')?.addEventListener('click', () => { memo.table = t < 12 ? t + 1 : 'all'; memo.level = 'look'; writeHash(); newSheet(); });
    $('memoAgain')?.addEventListener('click', () => { newSheet(); focusFirst(); });
    $('memoCheck')?.addEventListener('click', checkSheet);
    $('memoPeek')?.addEventListener('click', () => { memo.level = 'look'; newSheet(); });
    $('memoPractise')?.addEventListener('click', () => { state.tables = [t]; remember('practice', state.tables); setMode('practice'); });
  }
  const focusFirst = () => $('memoSheet').querySelector('input')?.focus({ preventScroll: true });

  function checkSheet() {
    if (memo.checked) return;
    const answered = [...memo.hidden].filter(i => String(memo.answers[i] ?? '').trim() !== '');
    if (!answered.length) { $('memoResult').textContent = tr('Сначала впиши хотя бы один ответ.', 'Fill in at least one answer first.'); focusFirst(); return; }
    memo.checked = true;
    const each = Math.min(86400000, (performance.now() - memo.started) / answered.length);
    state.batch = true;
    try {
      answered.forEach(i => {
        const row = memo.rows[i];
        global.MathRushProgress.recordAttempt(`tables-${row.a}x${row.b}`, isRight(i), each, 'simple');
      });
    } finally { state.batch = false; }
    renderMap(); renderMemo();
    $('memoResult').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function startRound() {
    state.results = []; state.recent = [];
    nextQuestion();
  }

  function nextQuestion() {
    if (state.results.length >= 10) { state.question = null; renderQuestion(); return; }
    const fact = core.choose(core.facts(state.tables), summaries(), state.recent, state.mode === 'review');
    state.question = core.question(fact, $('formatSelect').value);
    state.hinted = false; state.answered = false; state.started = performance.now();
    state.recent.push(fact.key);
    renderQuestion();
    $('factAnswer')?.focus({ preventScroll: true });
  }

  function renderQuestion() {
    const review = state.mode === 'review';
    $('practiceTitle').textContent = (review ? tr('Вернись к сложным примерам', 'Revisit the tricky facts') : tr('Короткий раунд: 10 заданий', 'A short round: 10 questions')) + ' · ' + tablesName();
    $('reviewNote').textContent = review
      ? tr('Чаще возвращаем ошибки и ответы с подсказкой. Когда повторять ещё рано, добавляем новые примеры.', 'Mistakes and hinted answers return more often. When learned facts are not due yet, we include new ones.')
      : tr('Без таймера. Подсказка помогает разобраться; XP даём за самостоятельный правильный ответ.', 'No timer. Hints help you understand; XP rewards independent correct recall.');
    const q = state.question;
    if (!q) { renderSummary(); return; }
    const correct = state.results.filter(result => result.independent).length;
    const last = state.answered ? state.results.at(-1) : null;
    const hint = core.strategy(q.fact.a, q.fact.b, language) + (q.format === 'multiply' ? '' : tr(' Вспомни, как связаны умножение и деление.', ' Recall how multiplication and division are connected.'));
    $('roundArea').innerHTML = `
      <div class="facts-round-meta"><span>${tr('Задание', 'Question')} ${state.results.length + (state.answered ? 0 : 1)} / 10</span><span>${tr('Самостоятельно', 'Independent')}: ${correct}</span></div>
      <div class="progress-track"><span style="width:${state.results.length * 10}%"></span></div>
      <div class="facts-question"><p class="facts-equation" id="factPrompt">${q.prompt}</p>
        <form class="facts-answer-form" id="factForm">
          <input id="factAnswer" inputmode="numeric" autocomplete="off" maxlength="3" aria-label="${tr('Ответ', 'Answer')}" aria-describedby="factPrompt factFeedback" ${state.answered ? 'disabled' : ''}>
          <button class="button" type="submit" ${state.answered ? 'disabled' : ''}>${tr('Проверить', 'Check')}</button>
        </form>
        <p id="factFeedback" class="facts-feedback ${last ? last.correct ? 'correct' : 'revisit' : ''}" role="status">${last ? feedback(last, q) : ''}</p>
        <div class="facts-actions" style="justify-content:center">
          <button class="button secondary" type="button" id="factHint" ${state.hinted || state.answered ? 'disabled' : ''}>${tr('Показать способ', 'Show a strategy')}</button>
          <button class="button" type="button" id="factNext" ${state.answered ? '' : 'hidden'}>${state.results.length === 10 ? tr('Итоги', 'Round summary') : tr('Следующий пример', 'Next question')} →</button>
        </div>
        <div id="factHintText" class="facts-hint" ${state.hinted || state.answered ? '' : 'hidden'}>${e(hint)}</div>
      </div>`;
    $('factForm').addEventListener('submit', submitAnswer);
    $('factHint').addEventListener('click', () => {
      if (state.answered || state.hinted) return;
      state.hinted = true;
      $('factHintText').hidden = false; $('factHint').disabled = true;
      $('factAnswer').focus({ preventScroll: true });
    });
    $('factNext').addEventListener('click', nextQuestion);
  }

  function feedback(result, q) {
    if (!result.correct) return tr(`Верный ответ: ${q.expected}. Разберём способ и вернёмся к этому примеру.`, `The answer is ${q.expected}. Explore the strategy; this fact will return.`);
    if (!result.independent) return tr('Верно с подсказкой. Позже попробуем вспомнить самостоятельно.', 'Correct with a hint. Try recalling it independently later.');
    return tr('Верно, самостоятельно! +10 XP', 'Correct, independently! +10 XP');
  }

  function submitAnswer(event) {
    event.preventDefault();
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
    renderQuestion();
    $('factNext').focus({ preventScroll: true });
  }

  function renderSummary() {
    const count = state.results.filter(result => result.independent).length;
    const revisit = new Map(state.results.filter(result => !result.independent).map(result => [result.fact.key, result.fact]));
    $('roundArea').innerHTML = `<div class="facts-summary"><h3>${tr('Раунд завершён', 'Round complete')}</h3><p>${tr(`Самостоятельно: ${count} из ${state.results.length}.`, `Independent recall: ${count} of ${state.results.length}.`)}</p>
      <p>${revisit.size ? tr('К этим примерам стоит вернуться:', 'Revisit these facts:') : tr('Хорошая работа. Сделай перерыв и попробуй снова в другой день.', 'Good work. Take a break and try recalling these on another day.')}</p>
      <ul>${[...revisit.values()].map(f => `<li>${f.a} × ${f.b} = ${f.a * f.b}</li>`).join('')}</ul>
      <div class="facts-actions"><button class="button" id="anotherRound">${tr('Ещё короткий раунд', 'Another short round')}</button><a href="learn.html#multiplication">${tr('Вернуться к объяснениям', 'Back to explanations')}</a></div></div>`;
    $('anotherRound').addEventListener('click', startRound);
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
  ['exploreA', 'exploreB'].forEach(id => $(id).addEventListener('change', explore));
  $('swapFactors').addEventListener('click', () => {
    const a = $('exploreA').value; $('exploreA').value = $('exploreB').value; $('exploreB').value = a; explore();
  });
  $('practiseThis').addEventListener('click', () => { state.tables = [Number($('exploreA').value)]; remember('practice', state.tables); setMode('practice'); });
  $('formatSelect').addEventListener('change', startRound);
  $('memoShuffle').addEventListener('change', () => { memo.shuffle = $('memoShuffle').checked; newSheet(); });
  global.addEventListener('mathrush:progress', renderMap);
  global.addEventListener('hashchange', () => { const mode = readHash(); if (mode) setMode(mode); });
  Promise.resolve(global.MathRushCloud?.ready).finally(() => { const mode = readHash(); translate(); setMode(mode || 'explore'); });
})(window);
