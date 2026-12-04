import { icon } from './icons.js';
import { t, getLang } from './i18n.js';
import * as store from './store.js';
import { api } from './api.js';
import { BANK, CATEGORIES } from './bank.js';
import { esc, $, $$, LETTERS, toast, confirmDialog, ringSvg, animateRings, confidenceColor, relTime, shuffle } from './ui.js';

// Module state survives navigation, so a quiz in progress is not lost.
const L = {
  phase: 'setup', // setup | quiz | results | review
  category: 'all',
  count: 10,
  topic: '',
  difficulty: 'medium',
  aiCount: 5,
  generating: false,
  genError: null,
  source: 'bank',
  questions: [],
  idx: 0,
  answers: [], // chosen index per question
  aiExplain: {}, // idx -> { loading, text, error }
  review: null,
};

let ctxRef = null;

const ERROR_CODES = ['no_provider', 'no_model', 'auth', 'rate_limited', 'timeout', 'unreachable', 'bad_format', 'empty'];
function translateError(err) {
  if (err?.code === 'offline') return t('errors.offline');
  if (ERROR_CODES.includes(err?.code)) return t('errors.code.' + err.code);
  return err?.message || t('errors.generic');
}
let keysBound = false;

export function learnStats() {
  const sessions = store.getLearn().sessions;
  const answered = sessions.reduce((a, s) => a + (s.total || 0), 0);
  const correct = sessions.reduce((a, s) => a + (s.correct || 0), 0);
  const best = sessions.reduce((m, s) => Math.max(m, s.total ? Math.round((s.correct / s.total) * 100) : 0), 0);
  return { sessions: sessions.length, answered, correct, accuracy: answered ? Math.round((correct / answered) * 100) : 0, best };
}

export function renderLearn(main, ctx) {
  ctxRef = ctx;
  if (!keysBound) {
    document.addEventListener('keydown', onKey);
    keysBound = true;
  }
  main.innerHTML = '<div class="view" id="learn-root"></div>';
  draw();
}

function root() {
  return $('#learn-root');
}

function draw() {
  const el = root();
  if (!el) return;
  ({ setup: drawSetup, quiz: drawQuiz, results: drawResults, review: drawReview })[L.phase](el);
}

function connected() {
  return Boolean(ctxRef?.state.config?.active?.configured);
}

function model() {
  return store.getSettings().model || ctxRef?.state.config?.active?.model || '';
}

/* -------------------------------- Setup --------------------------------- */

function drawSetup(el) {
  const ls = learnStats();
  const sessions = store.getLearn().sessions;
  const available = L.category === 'all' ? BANK.length : BANK.filter((q) => q.c === L.category).length;

  el.innerHTML = `
    <div class="page-head"><div><h1 class="page-title">${esc(t('learn.title'))}</h1><p class="page-sub">${esc(t('learn.sub'))}</p></div></div>
    <div class="learn-grid">
      <div class="settings-col">
        <section class="card">
          <div class="card-head"><h2 class="card-title"><span class="ic">${icon('learn')}</span>${esc(t('learn.practice'))}</h2><span class="pill">${icon('zap')}${esc(t('learn.offline'))}</span></div>
          <div class="field">
            <span class="label">${esc(t('learn.category'))}</span>
            <div class="chips" role="group">
              ${['all', ...CATEGORIES].map((c) => `<button class="chip" data-cat="${c}" aria-pressed="${L.category === c}">${esc(t('cat.' + c))}</button>`).join('')}
            </div>
          </div>
          <div class="field">
            <span class="label">${esc(t('learn.questions'))}</span>
            <div class="segmented" role="group">${[5, 10, 15].map((n) => `<button data-count="${n}" aria-pressed="${L.count === n}" ${n > available ? 'disabled' : ''}>${n}</button>`).join('')}</div>
            ${getLang() !== 'en' ? `<p class="hint">${esc(t('learn.bankLang'))}</p>` : ''}
          </div>
          <div class="btn-row" style="margin-top:20px"><button class="btn btn-primary btn-lg" id="l-start">${icon('arrowRight')}<span>${esc(t('learn.start'))}</span></button></div>
        </section>

        <section class="card">
          <div class="card-head"><h2 class="card-title"><span class="ic">${icon('wand')}</span>${esc(t('learn.aiTitle'))}</h2><span class="pill pill-purple">AI</span></div>
          <p class="small muted" style="margin:0 0 14px">${esc(t('learn.aiSub'))}</p>
          ${connected() ? '' : `<div class="notice notice-warn" style="margin-bottom:14px">${icon('alert')}<div>${esc(t('learn.aiNeedsProvider'))}<br /><a class="btn btn-secondary btn-sm" href="#/settings">${icon('key')}${esc(t('analyzer.openSettings'))}</a></div></div>`}
          <div class="field">
            <label class="label" for="l-topic">${esc(t('learn.topic'))}</label>
            <input class="input" id="l-topic" maxlength="120" value="${esc(L.topic)}" placeholder="${esc(t('learn.topicPh'))}" />
          </div>
          <div class="form-grid" style="margin-top:16px">
            <div class="field"><span class="label">${esc(t('learn.difficulty'))}</span>
              <div class="segmented" role="group">${['easy', 'medium', 'hard'].map((d) => `<button data-diff="${d}" aria-pressed="${L.difficulty === d}">${esc(t('learn.' + d))}</button>`).join('')}</div></div>
            <div class="field"><span class="label">${esc(t('learn.questions'))}</span>
              <div class="segmented" role="group">${[5, 8, 10].map((n) => `<button data-aicount="${n}" aria-pressed="${L.aiCount === n}">${n}</button>`).join('')}</div></div>
          </div>
          ${L.genError ? `<div class="notice notice-error" style="margin-top:14px">${icon('alert')}<div>${esc(L.genError)}</div></div>` : ''}
          <div class="btn-row" style="margin-top:20px">
            <button class="btn btn-primary" id="l-generate" ${!connected() || L.generating ? 'disabled' : ''}>${L.generating ? '<span class="spinner"></span>' : icon('sparkles')}<span>${esc(L.generating ? t('learn.generating') : t('learn.generate'))}</span></button>
          </div>
        </section>
      </div>

      <div class="settings-col">
        <section class="card">
          <div class="card-head"><h2 class="card-title"><span class="ic">${icon('trophy')}</span>${esc(t('learn.progress'))}</h2></div>
          <div class="stats">
            <div class="stat"><div class="stat-value">${ls.sessions}</div><div class="stat-label">${esc(t('stats.quizzes'))}</div></div>
            <div class="stat"><div class="stat-value">${ls.answered ? ls.accuracy + '%' : '—'}</div><div class="stat-label">${esc(t('stats.accuracy'))}</div></div>
            <div class="stat"><div class="stat-value">${ls.sessions ? ls.best + '%' : '—'}</div><div class="stat-label">${esc(t('learn.best'))}</div></div>
            <div class="stat"><div class="stat-value">${ls.correct}</div><div class="stat-label">${esc(t('learn.correctTotal'))}</div></div>
          </div>
        </section>
        <section class="card">
          <div class="card-head"><h2 class="card-title"><span class="ic">${icon('history')}</span>${esc(t('learn.past'))}</h2></div>
          ${sessions.length
            ? `<div class="list">${sessions
                .slice(0, 12)
                .map((s) => {
                  const pct = s.total ? Math.round((s.correct / s.total) * 100) : 0;
                  const cls = pct >= 75 ? 'pill-green' : pct >= 50 ? 'pill-amber' : 'pill-red';
                  const label = s.source === 'ai' ? s.topic : t('cat.' + (s.category || 'all'));
                  return `<button class="list-item" data-review="${esc(s.id)}"><span class="thumb">${icon(s.source === 'ai' ? 'wand' : 'learn')}</span>
                    <span class="li-main"><span class="li-title">${esc(label)}</span><span class="li-sub">${s.correct}/${s.total} · ${esc(relTime(s.finishedAt, getLang()))}</span></span>
                    <span class="pill ${cls}">${pct}%</span></button>`;
                })
                .join('')}</div>`
            : `<div class="empty"><div class="empty-ic">${icon('trophy')}</div><h3>${esc(t('learn.noSessionsTitle'))}</h3>${esc(t('learn.noSessions'))}</div>`}
        </section>
      </div>
    </div>`;

  $$('[data-cat]', el).forEach((b) =>
    b.addEventListener('click', () => {
      L.category = b.dataset.cat;
      const avail = L.category === 'all' ? BANK.length : BANK.filter((q) => q.c === L.category).length;
      if (L.count > avail) L.count = [5, 10, 15].filter((n) => n <= avail).pop() || 5;
      draw();
    })
  );
  $$('[data-count]', el).forEach((b) => b.addEventListener('click', () => ((L.count = Number(b.dataset.count)), draw())));
  $$('[data-diff]', el).forEach((b) => b.addEventListener('click', () => ((L.difficulty = b.dataset.diff), draw())));
  $$('[data-aicount]', el).forEach((b) => b.addEventListener('click', () => ((L.aiCount = Number(b.dataset.aicount)), draw())));
  const topic = $('#l-topic', el);
  topic.addEventListener('input', () => (L.topic = topic.value));
  topic.addEventListener('keydown', (e) => e.key === 'Enter' && generate());
  $('#l-start', el).addEventListener('click', startBank);
  $('#l-generate', el).addEventListener('click', generate);
  $$('[data-review]', el).forEach((b) =>
    b.addEventListener('click', () => {
      L.review = store.getLearn().sessions.find((s) => s.id === b.dataset.review);
      if (L.review) {
        L.phase = 'review';
        draw();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    })
  );
}

function startQuiz(questions, source) {
  Object.assign(L, { questions, source, idx: 0, answers: new Array(questions.length).fill(null), aiExplain: {}, phase: 'quiz', genError: null });
  draw();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function startBank() {
  const pool = L.category === 'all' ? BANK : BANK.filter((q) => q.c === L.category);
  const picked = shuffle(pool)
    .slice(0, L.count)
    .map((q) => {
      // Shuffle options too, tracking the correct one.
      const order = shuffle(q.options.map((_, i) => i));
      return { q: q.q, options: order.map((i) => q.options[i]), answer: order.indexOf(q.answer), explanation: q.explanation, c: q.c };
    });
  startQuiz(picked, 'bank');
}

async function generate() {
  if (L.generating || !connected()) return;
  const topic = L.topic.trim();
  if (topic.length < 2) {
    L.genError = t('learn.topicNeeded');
    return draw();
  }
  L.generating = true;
  L.genError = null;
  draw();
  try {
    const { questions } = await api.generate({ topic, count: L.aiCount, difficulty: L.difficulty, language: getLang(), model: model() });
    L.generating = false;
    toast(t('learn.generated', { n: questions.length }));
    startQuiz(questions, 'ai');
  } catch (err) {
    L.generating = false;
    L.genError = translateError(err);
    if (ctxRef.state.route === 'learn') draw();
  }
}

/* --------------------------------- Quiz --------------------------------- */

function score() {
  return L.answers.reduce((a, c, i) => a + (c === L.questions[i].answer ? 1 : 0), 0);
}

function drawQuiz(el) {
  const q = L.questions[L.idx];
  const chosen = L.answers[L.idx];
  const answered = chosen !== null;
  const isLast = L.idx === L.questions.length - 1;
  const ai = L.aiExplain[L.idx];
  const pct = ((L.idx + (answered ? 1 : 0)) / L.questions.length) * 100;

  el.innerHTML = `
    <section class="card quiz-card">
      <div class="quiz-top">
        <span class="pill pill-purple">${icon(L.source === 'ai' ? 'wand' : 'learn')}${esc(L.source === 'ai' ? L.topic : t('cat.' + (q.c || L.category)))}</span>
        <span class="small muted">${esc(t('learn.qOf', { n: L.idx + 1, total: L.questions.length }))}</span>
        <span class="pill pill-green">${icon('trophy')}${score()}</span>
      </div>
      <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}"><div style="width:${pct}%"></div></div>
      <h2 class="quiz-q">${esc(q.q)}</h2>
      <div class="quiz-options">
        ${q.options
          .map((o, i) => {
            let cls = '';
            let ic = '';
            if (answered) {
              if (i === q.answer) {
                cls = 'correct';
                ic = `<span class="a-ic">${icon('check')}</span>`;
              } else if (i === chosen) {
                cls = 'wrong';
                ic = `<span class="a-ic">${icon('x')}</span>`;
              } else cls = 'dim';
            }
            return `<button class="quiz-option ${cls}" data-choose="${i}" ${answered ? 'disabled' : ''}><span class="letter">${LETTERS[i]}</span><span class="a-text">${esc(o)}</span>${ic}</button>`;
          })
          .join('')}
      </div>
      ${answered
        ? `<div class="feedback explain ${chosen === q.answer ? 'good' : 'bad'}">
            <div class="feedback-title">${icon(chosen === q.answer ? 'checkCircle' : 'xCircle')}${esc(chosen === q.answer ? t('learn.correct') : t('learn.incorrect', { answer: `${LETTERS[q.answer]}. ${q.options[q.answer]}` }))}</div>
            <p>${esc(q.explanation || '')}</p>
            ${ai?.text ? `<div class="ai-explain">${esc(ai.text)}</div>` : ''}
            ${ai?.error ? `<div class="notice notice-error" style="margin-top:12px">${icon('alert')}<div>${esc(ai.error)}</div></div>` : ''}
            ${!ai?.text ? `<button class="btn btn-secondary btn-sm" id="q-ai" style="margin-top:12px" ${ai?.loading ? 'disabled' : ''}>${ai?.loading ? '<span class="spinner"></span>' : icon('sparkles')}<span>${esc(ai?.loading ? t('learn.explaining') : t('learn.explainAi'))}</span></button>` : ''}
          </div>`
        : ''}
      <div class="quiz-nav">
        <button class="btn btn-ghost" id="q-quit">${icon('x')}<span>${esc(t('learn.quit'))}</span></button>
        ${answered ? `<button class="btn btn-primary" id="q-next">${esc(isLast ? t('learn.finish') : t('learn.next'))}${icon('arrowRight')}</button>` : `<span class="hint" style="align-self:center">${esc(t('learn.keysHint'))}</span>`}
      </div>
    </section>`;

  $$('[data-choose]', el).forEach((b) => b.addEventListener('click', () => choose(Number(b.dataset.choose))));
  $('#q-next', el)?.addEventListener('click', next);
  $('#q-ai', el)?.addEventListener('click', explainWithAi);
  $('#q-quit', el).addEventListener('click', async () => {
    if (L.answers.some((a) => a !== null) && !(await confirmDialog({ title: t('learn.quitTitle'), body: t('learn.quitBody'), confirmLabel: t('learn.quit') }))) return;
    L.phase = 'setup';
    draw();
  });
  if (answered) $('#q-next', el)?.focus({ preventScroll: true });
}

function choose(i) {
  if (L.answers[L.idx] !== null) return;
  L.answers[L.idx] = i;
  draw();
  if (window.innerWidth < 760) $('.feedback')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function next() {
  if (L.answers[L.idx] === null) return;
  if (L.idx < L.questions.length - 1) {
    L.idx++;
    draw();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } else finish();
}

async function explainWithAi() {
  const idx = L.idx;
  if (!connected()) {
    L.aiExplain[idx] = { error: t('errors.noProvider') };
    return draw();
  }
  const q = L.questions[idx];
  L.aiExplain[idx] = { loading: true };
  draw();
  try {
    const r = await api.explain({ question: q.q, options: q.options, correctIndex: q.answer, chosenIndex: L.answers[idx], language: getLang(), model: model() });
    L.aiExplain[idx] = { text: r.explanation };
  } catch (err) {
    L.aiExplain[idx] = { error: translateError(err) };
  }
  if (L.phase === 'quiz' && L.idx === idx && ctxRef.state.route === 'learn') draw();
}

function finish() {
  const items = L.questions.map((q, i) => ({ q: q.q, options: q.options, answer: q.answer, chosen: L.answers[i], explanation: L.aiExplain[i]?.text || q.explanation || '' }));
  store.addLearnSession({ source: L.source, category: L.category, topic: L.source === 'ai' ? L.topic.trim() : '', total: items.length, correct: score(), items });
  L.phase = 'results';
  ctxRef.renderShell();
  draw();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ------------------------------- Results -------------------------------- */

function reviewList(items) {
  return items
    .map((it, i) => {
      const ok = it.chosen === it.answer;
      return `<div class="review-item">
        <div class="rv-q">${icon(ok ? 'checkCircle' : 'xCircle', ok ? 'ok' : 'no')}<span>${i + 1}. ${esc(it.q)}</span></div>
        <div class="rv-line">${esc(t('learn.yourAnswer'))}: <b>${it.chosen !== null && it.chosen !== undefined ? `${LETTERS[it.chosen]}. ${esc(it.options[it.chosen])}` : '—'}</b></div>
        ${ok ? '' : `<div class="rv-line">${esc(t('learn.correctAnswer'))}: <b>${LETTERS[it.answer]}. ${esc(it.options[it.answer])}</b></div>`}
        ${it.explanation ? `<div class="rv-exp">${esc(it.explanation)}</div>` : ''}
      </div>`;
    })
    .join('');
}

function drawResults(el) {
  const total = L.questions.length;
  const correct = score();
  const pct = Math.round((correct / total) * 100);
  const msg = pct === 100 ? t('learn.perfect') : pct >= 75 ? t('learn.great') : pct >= 50 ? t('learn.good') : t('learn.keepGoing');
  const items = L.questions.map((q, i) => ({ ...q, chosen: L.answers[i], explanation: L.aiExplain[i]?.text || q.explanation }));

  el.innerHTML = `
    <section class="card quiz-card">
      <div class="score-hero">
        <div class="ring">${ringSvg(pct, confidenceColor(pct))}<div class="ring-val"><div><b>${pct}%</b><small>${correct}/${total}</small></div></div></div>
        <h2>${esc(msg)}</h2>
        <p class="muted">${esc(t('learn.scoreLine', { correct, total }))}</p>
        <div class="btn-row" style="justify-content:center;margin-top:16px">
          <button class="btn btn-primary" id="r-again">${icon('refresh')}<span>${esc(t('learn.again'))}</span></button>
          <button class="btn btn-secondary" id="r-setup">${icon('learn')}<span>${esc(t('learn.newQuiz'))}</span></button>
        </div>
      </div>
      <h3 style="margin:10px 0 14px">${esc(t('learn.review'))}</h3>
      ${reviewList(items)}
    </section>`;
  animateRings(el);
  $('#r-again', el).addEventListener('click', () => {
    if (L.source === 'ai') startQuiz(L.questions.map((q) => ({ ...q })), 'ai');
    else startBank();
  });
  $('#r-setup', el).addEventListener('click', () => {
    L.phase = 'setup';
    draw();
  });
}

function drawReview(el) {
  const s = L.review;
  const pct = s.total ? Math.round((s.correct / s.total) * 100) : 0;
  el.innerHTML = `
    <section class="card quiz-card">
      <div class="quiz-top">
        <button class="btn btn-ghost btn-sm" id="rv-back">${icon('arrowLeft')}<span>${esc(t('common.back'))}</span></button>
        <span class="pill ${pct >= 75 ? 'pill-green' : pct >= 50 ? 'pill-amber' : 'pill-red'}">${s.correct}/${s.total} · ${pct}%</span>
      </div>
      <h2 class="quiz-q">${esc(s.source === 'ai' ? s.topic : t('cat.' + (s.category || 'all')))}</h2>
      <p class="muted small" style="margin-top:-10px">${esc(new Date(s.finishedAt).toLocaleString(getLang()))}</p>
      ${reviewList(s.items || [])}
    </section>`;
  $('#rv-back', el).addEventListener('click', () => {
    L.phase = 'setup';
    draw();
  });
}

/* ------------------------------ Keyboard -------------------------------- */

function onKey(e) {
  if (ctxRef?.state.route !== 'learn' || L.phase !== 'quiz') return;
  if (e.target.closest('input, textarea, select') || document.querySelector('.modal-backdrop')) return;
  const q = L.questions[L.idx];
  const k = e.key.toUpperCase();
  const idx = /^[1-8]$/.test(k) ? Number(k) - 1 : LETTERS.indexOf(k);
  if (L.answers[L.idx] === null && idx >= 0 && idx < q.options.length && k.length === 1) {
    e.preventDefault();
    choose(idx);
  } else if (e.key === 'Enter' && L.answers[L.idx] !== null && !e.target.closest('button')) {
    e.preventDefault();
    next();
  }
}
