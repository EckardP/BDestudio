(() => {
  'use strict';

  const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const $ = (id) => document.getElementById(id);

  let manifest = [];
  const bankCache = new Map();
  let currentQuiz = null;

  let items = [];
  let answers = [];
  let checked = [];
  let pos = 0;
  let mode = 'practice';
  let wrongIds = [];
  let attemptScopeText = '';

  function shuffle(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function formatInlineMd(text) {
    const escaped = String(text ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

    const codeSpans = [];
    const withPlaceholders = escaped.replace(/`([^`\n]+)`/g, (_, code) => {
      const token = `\u0000CODE${codeSpans.length}\u0000`;
      codeSpans.push(`<code>${code}</code>`);
      return token;
    });

    const formatted = withPlaceholders
      .replace(/\*\*(?!\s)([^*\n]+?)(?<!\s)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(?!\s)([^*\n]+?)(?<!\s)\*/g, '<em>$1</em>');

    return formatted.replace(/\u0000CODE(\d+)\u0000/g, (_, idx) => codeSpans[Number(idx)]);
  }

  function seenKey(quizId) {
    return `seen_${quizId}`;
  }

  function getSeen(quizId) {
    try {
      const raw = localStorage.getItem(seenKey(quizId));
      const parsed = JSON.parse(raw || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveSeen(quizId, ids) {
    try {
      localStorage.setItem(seenKey(quizId), JSON.stringify(ids));
    } catch {
      // Ignorar si el navegador restringe almacenamiento local
    }
  }

  function showSetupError(msg) {
    const el = $('setup-error');
    if (msg) {
      el.textContent = msg;
      el.hidden = false;
    } else {
      el.textContent = '';
      el.hidden = true;
    }
  }

  async function loadManifest() {
    try {
      const res = await fetch('data/manifest.json', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} al cargar data/manifest.json`);
      }
      const data = await res.json();
      if (!Array.isArray(data) || data.length === 0) {
        throw new Error('data/manifest.json no contiene simulacros disponibles.');
      }
      manifest = data;
      populateQuizSelector();
      await selectQuiz(manifest[0].id);
    } catch (err) {
      showSetupError(
        `No se pudo cargar data/manifest.json (${err.message}). ` +
          'Si abriste index.html directamente desde el disco (file://), levanta un servidor local con: python -m http.server'
      );
      $('quiz-select').disabled = true;
      $('group-select').disabled = true;
      $('start').disabled = true;
    }
  }

  function populateQuizSelector() {
    const select = $('quiz-select');
    select.replaceChildren();
    manifest.forEach((entry) => {
      const opt = document.createElement('option');
      opt.value = entry.id;
      opt.textContent = entry.title;
      select.append(opt);
    });
    select.disabled = false;
  }

  async function loadQuizBank(entry) {
    if (bankCache.has(entry.id)) {
      return bankCache.get(entry.id);
    }
    const res = await fetch(entry.file, { cache: 'no-store' });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} al cargar ${entry.file}`);
    }
    const quiz = await res.json();
    bankCache.set(entry.id, quiz);
    return quiz;
  }

  function getSelectedGroupIndex() {
    const val = $('group-select').value;
    if (!val || val === 'all') return null;
    const parsed = Number.parseInt(val, 10);
    return Number.isNaN(parsed) ? null : parsed;
  }

  function getAvailableQuestions(quiz = currentQuiz, groupIndex = getSelectedGroupIndex()) {
    if (!quiz) return [];
    if (groupIndex === null) return quiz.questions;
    return quiz.questions.filter((q) => q.group === groupIndex);
  }

  function populateGroupSelector() {
    const select = $('group-select');
    select.replaceChildren();

    if (!currentQuiz) {
      const opt = document.createElement('option');
      opt.value = 'all';
      opt.textContent = 'Todos los temas';
      select.append(opt);
      select.disabled = true;
      return;
    }

    const total = currentQuiz.questions.length;
    const allOpt = document.createElement('option');
    allOpt.value = 'all';
    allOpt.textContent = `Todos los temas (mixto — ${total} ${total === 1 ? 'pregunta' : 'preguntas'})`;
    select.append(allOpt);

    currentQuiz.groups.forEach((groupName, idx) => {
      const countInGroup = currentQuiz.questions.filter((q) => q.group === idx).length;
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = `${groupName} (${countInGroup} ${countInGroup === 1 ? 'pregunta' : 'preguntas'})`;
      select.append(opt);
    });

    select.value = 'all';
    select.disabled = false;
  }

  async function selectQuiz(quizId) {
    const entry = manifest.find((m) => m.id === quizId);
    if (!entry) return;

    showSetupError('');
    $('start').disabled = true;
    $('group-select').disabled = true;

    try {
      currentQuiz = await loadQuizBank(entry);
      populateGroupSelector();
      updateHeaderAndMeta();
      updateCountOptions();
      $('start').disabled = false;
    } catch (err) {
      currentQuiz = null;
      populateGroupSelector();
      $('quiz-meta').hidden = true;
      showSetupError(`No se pudo cargar el simulacro seleccionado (${err.message}).`);
    }
  }

  function updateHeaderAndMeta() {
    if (!currentQuiz) return;

    const selectedGroup = getSelectedGroupIndex();

    $('header-tag').textContent = currentQuiz.tag || 'Bases de Datos · Simulacro';
    $('header-title').textContent = currentQuiz.title;
    $('header-subtitle').textContent = currentQuiz.subtitle || '';
    $('header-pill').textContent =
      selectedGroup !== null
        ? `Bloque: ${currentQuiz.groups[selectedGroup]} · ${getAvailableQuestions(currentQuiz, selectedGroup).length} preguntas`
        : (currentQuiz.pill || `${currentQuiz.questions.length} preguntas · ${currentQuiz.groups.length} bloques`);

    const footerSources = $('footer-sources');
    footerSources.replaceChildren();
    const strong = document.createElement('strong');
    strong.textContent = 'Fuentes del temario: ';
    const sourcesText = Array.isArray(currentQuiz.sources) && currentQuiz.sources.length
      ? currentQuiz.sources.join(' · ')
      : (currentQuiz.sources_note || 'Documentación técnica en docs_md/.');
    footerSources.append(strong, sourcesText);

    const total = currentQuiz.questions.length;
    const seen = getSeen(currentQuiz.id).filter((id) =>
      currentQuiz.questions.some((q) => q.id === id)
    );

    $('quiz-meta-subtitle').textContent = currentQuiz.subtitle || '';
    if (selectedGroup !== null) {
      const groupQuestions = getAvailableQuestions(currentQuiz, selectedGroup);
      const seenInGroup = groupQuestions.filter((q) => seen.includes(q.id)).length;
      $('quiz-meta-counts').textContent =
        `Bloque seleccionado: ${groupQuestions.length} preguntas · ` +
        `Vistas en este bloque: ${seenInGroup}/${groupQuestions.length} (Total corte: ${seen.length}/${total})`;
    } else {
      $('quiz-meta-counts').textContent =
        `Banco de ${total} preguntas en ${currentQuiz.groups.length} bloques · ` +
        `Vistas en este simulacro: ${seen.length}/${total}`;
    }
    $('reset-seen').disabled = seen.length === 0;

    const groupsWrap = $('quiz-meta-groups');
    groupsWrap.replaceChildren();
    currentQuiz.groups.forEach((groupName, idx) => {
      const countInGroup = currentQuiz.questions.filter((q) => q.group === idx).length;
      const pill = document.createElement('span');
      pill.className = 'pill' + (selectedGroup === idx ? ' pill-active' : '');
      pill.textContent = `${groupName} (${countInGroup})`;
      groupsWrap.append(pill);
    });

    $('quiz-meta').hidden = false;
  }

  function updateCountOptions() {
    if (!currentQuiz) return;

    const selectedGroup = getSelectedGroupIndex();
    const isFiltered = selectedGroup !== null;
    const available = getAvailableQuestions(currentQuiz, selectedGroup).length;
    const countSelect = $('count');
    const previousVal = countSelect.value;

    const presets = [];
    if (isFiltered) {
      if (available > 10) presets.push({ value: '10', label: '10 · Repaso rápido' });
      if (available > 20) presets.push({ value: '20', label: '20 · Repaso del bloque' });
      if (available > 40) presets.push({ value: '40', label: '40 · Repaso amplio' });
    } else {
      if (available > 20) presets.push({ value: '20', label: '20 · Repaso mixto' });
      if (available > 40) presets.push({ value: '40', label: '40 · Repaso amplio' });
    }
    presets.push({ value: 'all', label: `${available} (Todas)` });
    presets.push({ value: 'custom', label: `Personalizada (1–${available})` });

    countSelect.replaceChildren();
    presets.forEach(({ value, label }) => {
      const opt = document.createElement('option');
      opt.value = value;
      opt.textContent = label;
      countSelect.append(opt);
    });

    const customInput = $('custom-count');
    customInput.min = '1';
    customInput.max = String(Math.max(1, available));
    const currentCustom = Number.parseInt(customInput.value, 10);
    if (Number.isNaN(currentCustom) || currentCustom > available || currentCustom < 1) {
      customInput.value = String(Math.min(10, Math.max(1, available)));
    }

    const validValues = new Set(presets.map((p) => p.value));
    if (previousVal && validValues.has(previousVal)) {
      countSelect.value = previousVal;
    } else if (!isFiltered && validValues.has('20')) {
      countSelect.value = '20';
    } else {
      countSelect.value = 'all';
    }

    toggleCustomInput();
  }

  function toggleCustomInput() {
    const isCustom = $('count').value === 'custom';
    $('custom-count-wrap').hidden = !isCustom;
  }

  function getRequestedCount() {
    const available = getAvailableQuestions().length;
    const val = $('count').value;
    if (val === 'all') return available;
    if (val === 'custom') {
      const parsed = Number.parseInt($('custom-count').value, 10);
      if (Number.isNaN(parsed) || parsed < 1) return 1;
      return Math.min(parsed, available);
    }
    return Math.min(Number.parseInt(val, 10) || available, available);
  }

  function chooseQuestions(quiz, requestedCount, groupIndex = null) {
    const bank = quiz.questions;
    const seen = getSeen(quiz.id);

    if (groupIndex !== null) {
      const pool = bank.filter((q) => q.group === groupIndex);
      const n = Math.min(requestedCount, pool.length);
      const fresh = shuffle(pool.filter((q) => !seen.includes(q.id)));
      const old = shuffle(pool.filter((q) => seen.includes(q.id)));
      const selected = fresh.concat(old).slice(0, n);

      let nextSeen = [...new Set(seen.concat(selected.map((q) => q.id)))];
      const poolIds = new Set(pool.map((q) => q.id));
      const seenInPoolCount = nextSeen.filter((id) => poolIds.has(id)).length;
      if (seenInPoolCount >= pool.length) {
        nextSeen = nextSeen.filter((id) => !poolIds.has(id));
      }
      saveSeen(quiz.id, nextSeen);

      return selected;
    }

    const n = Math.min(requestedCount, bank.length);

    const groupIndices = quiz.groups
      .map((_, idx) => idx)
      .filter((idx) => bank.some((q) => q.group === idx));

    const numGroups = groupIndices.length || 1;
    const baseQuota = Math.floor(n / numGroups);
    const remainder = n % numGroups;
    const shuffledGroups = shuffle(groupIndices);

    const selected = [];
    const selectedIds = new Set();

    shuffledGroups.forEach((g, idx) => {
      const quota = baseQuota + (idx < remainder ? 1 : 0);
      if (quota <= 0) return;

      const inGroup = bank.filter((q) => q.group === g);
      const fresh = shuffle(inGroup.filter((q) => !seen.includes(q.id)));
      const old = shuffle(inGroup.filter((q) => seen.includes(q.id)));
      const picked = fresh.concat(old).slice(0, quota);

      picked.forEach((q) => {
        selected.push(q);
        selectedIds.add(q.id);
      });
    });

    if (selected.length < n) {
      const remaining = bank.filter((q) => !selectedIds.has(q.id));
      const freshRest = shuffle(remaining.filter((q) => !seen.includes(q.id)));
      const oldRest = shuffle(remaining.filter((q) => seen.includes(q.id)));
      const needed = n - selected.length;
      freshRest.concat(oldRest).slice(0, needed).forEach((q) => {
        selected.push(q);
        selectedIds.add(q.id);
      });
    }

    let nextSeen = [...new Set(seen.concat(selected.map((q) => q.id)))];
    if (nextSeen.length >= bank.length) {
      nextSeen = [];
    }
    saveSeen(quiz.id, nextSeen);

    return selected;
  }

  function prepareQuestionItem(q) {
    const optFb = Array.isArray(q.option_feedback) ? q.option_feedback : null;
    const distractors = q.distractors || {};
    const choices = shuffle(
      q.options.map((text, origIndex) => {
        const fb = optFb
          ? (optFb[origIndex] || '')
          : (origIndex === q.answer ? (q.why_correct || '') : (distractors[String(origIndex)] || ''));
        return {
          origIndex,
          text,
          correct: origIndex === q.answer,
          whyWrong: origIndex === q.answer ? null : fb
        };
      })
    );
    return { ...q, choices };
  }

  function begin(specificIds) {
    if (!currentQuiz) return;

    mode = $('mode').value;
    const selectedGroup = getSelectedGroupIndex();
    const sourceQuestions = specificIds
      ? currentQuiz.questions.filter((q) => specificIds.includes(q.id))
      : chooseQuestions(currentQuiz, getRequestedCount(), selectedGroup);

    items = shuffle(sourceQuestions).map(prepareQuestionItem);
    answers = Array(items.length).fill(null);
    checked = Array(items.length).fill(false);
    pos = 0;

    if (specificIds) {
      attemptScopeText = `Repaso de errores · ${items.length} ${items.length === 1 ? 'pregunta' : 'preguntas'}`;
    } else if (selectedGroup !== null) {
      const groupName = currentQuiz.groups[selectedGroup] || `Bloque ${selectedGroup + 1}`;
      attemptScopeText = `Bloque específico: ${groupName} (${items.length} preguntas)`;
    } else {
      attemptScopeText = `Corte completo (mixto · ${items.length} preguntas)`;
    }

    $('header-pill').textContent = attemptScopeText;
    $('quiz-scope').textContent = `Alcance del intento: ${attemptScopeText}`;
    $('quiz-scope').hidden = false;
    $('results-scope').textContent = `Alcance del intento: ${attemptScopeText}`;
    $('results-scope').hidden = false;

    $('setup').hidden = true;
    $('results').hidden = true;
    $('quiz').hidden = false;
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function createFeedbackBlock(title, bodyText, modifierClass, isCode = false) {
    const block = document.createElement('div');
    block.className = `fb-block ${modifierClass}`;

    const label = document.createElement('span');
    label.className = 'fb-label';
    label.textContent = title;

    const p = document.createElement('p');
    if (isCode) {
      const code = document.createElement('code');
      code.textContent = bodyText;
      p.append(code);
    } else {
      p.innerHTML = formatInlineMd(bodyText);
    }

    block.append(label, p);
    return block;
  }

  function createDistractorsDetails(choices, excludeChoiceIndex, summaryText) {
    const wrongChoices = choices
      .map((choice, idx) => ({ choice, idx }))
      .filter(({ choice, idx }) => !choice.correct && idx !== excludeChoiceIndex);

    if (wrongChoices.length === 0) return null;

    const details = document.createElement('details');
    details.className = 'fb-distractors';

    const summary = document.createElement('summary');
    summary.textContent = summaryText;
    details.append(summary);

    const ul = document.createElement('ul');
    wrongChoices.forEach(({ choice, idx }) => {
      const li = document.createElement('li');
      const strong = document.createElement('strong');
      strong.innerHTML = `${LETTERS[idx]}) ${formatInlineMd(choice.text)}: `;
      const whySpan = document.createElement('span');
      whySpan.innerHTML = formatInlineMd(choice.whyWrong || 'Opción incorrecta.');
      li.append(strong, whySpan);
      ul.append(li);
    });

    details.append(ul);
    return details;
  }

  function buildStructuredFeedback(q, chosenIdx, { includeHeader }) {
    const container = document.createElement('div');
    const chosen = q.choices[chosenIdx];
    const ok = Boolean(chosen && chosen.correct);
    const correctIdx = q.choices.findIndex((c) => c.correct);
    const correctChoice = q.choices[correctIdx];

    if (includeHeader) {
      const header = document.createElement('div');
      header.className = 'feedback-verdict';

      const badge = document.createElement('span');
      badge.className = `badge ${ok ? 'badge-ok' : 'badge-wrong'}`;
      badge.textContent = ok ? 'Acierto' : 'Por reforzar';

      const verdict = document.createElement('strong');
      verdict.innerHTML = ok
        ? 'Acertaste. Verifica que dominas el porqué y los distractores.'
        : `Respuesta correcta: ${LETTERS[correctIdx]}) ${formatInlineMd(correctChoice.text)}`;

      header.append(badge, verdict);
      container.append(header);
    }

    const stack = document.createElement('div');
    stack.className = 'fb-stack';

    stack.append(
      createFeedbackBlock('Por qué es correcta', q.why_correct, 'fb-block--correct')
    );

    if (!ok && chosen) {
      const wrongText =
        `${LETTERS[chosenIdx]}) ${chosen.text} — ` +
        (chosen.whyWrong || 'Esta opción no corresponde con lo planteado en el enunciado.');
      stack.append(
        createFeedbackBlock('Por qué falla tu opción', wrongText, 'fb-block--wrong')
      );
      const otherDistractors = createDistractorsDetails(
        q.choices,
        chosenIdx,
        'Ver por qué fallan los demás distractores'
      );
      if (otherDistractors) stack.append(otherDistractors);
    } else {
      const allDistractors = createDistractorsDetails(
        q.choices,
        -1,
        'Por qué fallan los distractores (desplegar)'
      );
      if (allDistractors) stack.append(allDistractors);
    }

    stack.append(
      createFeedbackBlock('Pista clave del enunciado', q.key_clue, 'fb-block--clue')
    );

    stack.append(
      createFeedbackBlock('Fuente', q.source, 'fb-block--source', true)
    );

    container.append(stack);
    return container;
  }

  function render() {
    const q = items[pos];
    $('progress').textContent = `Pregunta ${pos + 1} de ${items.length}`;
    $('group-badge').textContent = currentQuiz.groups[q.group] || `Bloque ${q.group + 1}`;
    $('topic').textContent = q.topic;
    $('fill').style.width = `${((pos + 1) / items.length) * 100}%`;
    $('prompt').innerHTML = formatInlineMd(q.q);

    const optionsEl = $('options');
    optionsEl.replaceChildren();
    q.choices.forEach((choice, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'option';
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(answers[pos] === idx));

      const letter = document.createElement('span');
      letter.className = 'letter';
      letter.textContent = LETTERS[idx] || String(idx + 1);

      const text = document.createElement('span');
      text.innerHTML = formatInlineMd(choice.text);

      btn.append(letter, text);

      if (checked[pos]) {
        btn.disabled = true;
        if (choice.correct) {
          btn.classList.add('correct');
        } else if (answers[pos] === idx) {
          btn.classList.add('wrong');
        }
      }

      btn.onclick = () => {
        answers[pos] = idx;
        render();
      };

      optionsEl.append(btn);
    });

    $('prev').disabled = pos === 0;
    $('next').disabled = pos === items.length - 1 || (mode === 'practice' && !checked[pos]);
    $('check').hidden = mode === 'exam';
    $('check').disabled = answers[pos] === null || checked[pos];

    const feedbackEl = $('feedback');
    feedbackEl.hidden = !checked[pos];
    if (checked[pos]) {
      feedbackEl.className = 'feedback';
      feedbackEl.replaceChildren(
        buildStructuredFeedback(q, answers[pos], { includeHeader: true })
      );
    }

    $('answered').textContent = `${answers.filter((x) => x !== null).length} de ${items.length} respondidas`;
    $('notice').textContent = '';

    const navEl = $('nav');
    navEl.replaceChildren();
    items.forEach((_, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = String(idx + 1);
      btn.className =
        'num' +
        (answers[idx] !== null ? ' answered' : '') +
        (idx === pos ? ' active' : '');
      btn.setAttribute('aria-label', `Pregunta ${idx + 1}${answers[idx] !== null ? ', respondida' : ''}`);
      if (idx === pos) btn.setAttribute('aria-current', 'step');
      btn.onclick = () => {
        pos = idx;
        render();
        $('prompt').focus();
      };
      navEl.append(btn);
    });
  }

  function finish() {
    const missing = answers.filter((x) => x === null).length;
    if (missing) {
      $('notice').textContent = `Te faltan ${missing} preguntas. Responde todas antes de calificar.`;
      return;
    }

    let correct = 0;
    wrongIds = [];
    const stats = {};
    const reviewEl = $('review');
    reviewEl.replaceChildren();

    items.forEach((q, idx) => {
      const chosenIdx = answers[idx];
      const chosen = q.choices[chosenIdx];
      const ok = chosen.correct;
      const correctIdx = q.choices.findIndex((c) => c.correct);
      const correctChoice = q.choices[correctIdx];

      const groupLabel = currentQuiz.groups[q.group] || `Bloque ${q.group + 1}`;
      stats[groupLabel] ??= { n: 0, ok: 0 };
      stats[groupLabel].n++;
      if (ok) {
        stats[groupLabel].ok++;
        correct++;
      } else {
        wrongIds.push(q.id);
      }

      const card = document.createElement('div');
      card.className = 'review';

      const heading = document.createElement('h3');
      heading.innerHTML = `${idx + 1}. ${formatInlineMd(q.q)}`;

      const badgeRow = document.createElement('p');
      badgeRow.className = 'review-answer';
      const badge = document.createElement('span');
      badge.className = `badge ${ok ? 'badge-ok' : 'badge-wrong'}`;
      badge.textContent = ok ? 'Acierto' : 'Por repasar';
      const answerSpan = document.createElement('span');
      answerSpan.innerHTML = ` · Tu respuesta: ${LETTERS[chosenIdx]}) ${formatInlineMd(chosen.text)}`;
      badgeRow.append(badge, answerSpan);

      card.append(heading, badgeRow);

      if (!ok) {
        const correctP = document.createElement('p');
        correctP.className = 'review-answer';
        const strong = document.createElement('strong');
        strong.textContent = 'Respuesta correcta: ';
        const correctSpan = document.createElement('span');
        correctSpan.innerHTML = `${LETTERS[correctIdx]}) ${formatInlineMd(correctChoice.text)}`;
        correctP.append(strong, correctSpan);
        card.append(correctP);
      }

      card.append(buildStructuredFeedback(q, chosenIdx, { includeHeader: false }));
      reviewEl.append(card);
    });

    const overview = document.createElement('div');
    overview.className = 'feedback';
    const heading = document.createElement('strong');
    heading.textContent = 'Desempeño por bloque en este intento';
    overview.append(heading);

    Object.entries(stats).forEach(([groupLabel, s]) => {
      const line = document.createElement('p');
      line.textContent =
        `${groupLabel}: ${s.ok}/${s.n}` +
        (s.ok === s.n
          ? ' · Comprueba que puedes justificar los aciertos.'
          : ' · Revisa las explicaciones y repite los errores.');
      overview.append(line);
    });

    reviewEl.prepend(overview);

    $('score').textContent = `${correct} / ${items.length}`;
    $('summary').textContent =
      `${Math.round((correct / items.length) * 100)} % de aciertos. ` +
      (wrongIds.length
        ? 'Revisa la retroalimentación estructurada y vuelve a practicar las preguntas falladas.'
        : 'Has resuelto este intento sin errores. Repasa los distractores para consolidar el tema.');

    $('mistakes').disabled = wrongIds.length === 0;
    $('quiz').hidden = true;
    $('results').hidden = false;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function returnToMenu() {
    $('quiz').hidden = true;
    $('results').hidden = true;
    $('setup').hidden = false;
    updateHeaderAndMeta();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  $('quiz-select').addEventListener('change', (e) => {
    selectQuiz(e.target.value);
  });

  $('group-select').addEventListener('change', () => {
    updateHeaderAndMeta();
    updateCountOptions();
  });

  $('count').addEventListener('change', toggleCustomInput);

  $('reset-seen').addEventListener('click', () => {
    if (!currentQuiz) return;
    saveSeen(currentQuiz.id, []);
    updateHeaderAndMeta();
  });

  $('start').addEventListener('click', () => begin());
  $('prev').addEventListener('click', () => {
    if (pos > 0) {
      pos--;
      render();
    }
  });
  $('next').addEventListener('click', () => {
    if (pos < items.length - 1) {
      pos++;
      render();
    }
  });
  $('check').addEventListener('click', () => {
    if (answers[pos] !== null) {
      checked[pos] = true;
      render();
    }
  });
  $('finish').addEventListener('click', finish);
  $('back-menu').addEventListener('click', returnToMenu);
  $('results-menu').addEventListener('click', returnToMenu);
  $('retry').addEventListener('click', returnToMenu);
  $('mistakes').addEventListener('click', () => {
    const ids = [...wrongIds];
    $('mode').value = 'practice';
    begin(ids);
  });
  $('print').addEventListener('click', () => window.print());

  loadManifest();
})();
