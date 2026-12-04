import { icon, LOGO } from './icons.js';
import { t, setLang, getLang } from './i18n.js';
import * as store from './store.js';
import { api } from './api.js';
import { prepareImage } from './image.js';
import { esc, $, $$, LETTERS, toast, confirmDialog, imageDialog, copyText, ringSvg, animateRings, confidenceColor, confidenceLabel, relTime, formatBytes } from './ui.js';
import { renderLearn, learnStats } from './learn.js';

/* ================================ State ================================= */

const AVATARS = [
  'linear-gradient(135deg,#8b5cf6,#3b82f6)',
  'linear-gradient(135deg,#ec4899,#8b5cf6)',
  'linear-gradient(135deg,#06b6d4,#3b82f6)',
  'linear-gradient(135deg,#22c55e,#06b6d4)',
  'linear-gradient(135deg,#f59e0b,#ef4444)',
  'linear-gradient(135deg,#64748b,#1e293b)',
];
const THEME_COLORS = { midnight: '#04050b', navy: '#060b1f', light: '#f5f6fb' };
const ROUTES = ['home', 'history', 'learn', 'settings', 'account'];
const NAV_ICONS = { home: 'home', history: 'history', learn: 'learn', settings: 'settings', account: 'user' };

const state = {
  route: 'home',
  config: null, // server config (no secrets)
  configError: false,
  models: [],
  modelsLoading: false,
  az: newAnalyzer(),
};

function newAnalyzer() {
  return { image: null, question: '', options: ['', '', '', ''], result: null, loading: false, error: null, abort: null, historyId: null };
}

const ctx = { state, rerender: () => render(), go, refreshConfig, renderShell: () => renderShell() };

/* ============================== Utilities =============================== */

function connected() {
  return Boolean(state.config?.active?.configured);
}

function currentModel() {
  return store.getSettings().model || state.config?.active?.model || '';
}

const ERROR_CODES = ['no_provider', 'no_model', 'auth', 'rate_limited', 'timeout', 'unreachable', 'bad_format', 'empty', 'bad_code'];

function errorMessage(err) {
  if (err?.code === 'offline') return t('errors.offline');
  if (err?.code === 'no_provider' && state.config?.serverLocked) return t('errors.code.no_provider_locked');
  if (ERROR_CODES.includes(err?.code)) return t('errors.code.' + err.code);
  return err?.message || t('errors.generic');
}

function applyTheme() {
  const theme = store.getSettings().theme;
  document.documentElement.dataset.theme = THEME_COLORS[theme] ? theme : 'midnight';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', THEME_COLORS[theme] || THEME_COLORS.midnight);
}

function initials(name) {
  const n = (name || '').trim();
  if (!n) return 'Q';
  return n.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}

function avatarHtml(cls = '') {
  const s = store.getSettings();
  return `<span class="avatar ${cls}" data-avatar="${Number(s.avatar) || 0}">${esc(initials(s.name))}</span>`;
}

function paintAvatars(root = document) {
  $$('.avatar[data-avatar]', root).forEach((el) => el.style.setProperty('--avatar', AVATARS[Number(el.dataset.avatar)] || AVATARS[0]));
}

/* ============================ Shell & router ============================ */

function go(route) {
  const target = `#/${route}`;
  if (location.hash !== target) location.hash = target;
  else render();
}

function parseRoute() {
  const r = location.hash.replace(/^#\/?/, '').split('?')[0];
  return ROUTES.includes(r) ? r : 'home';
}

function renderShell() {
  const s = store.getSettings();
  const histCount = store.getHistory().length;
  const navItem = (r) => `
    <a class="nav-item ${state.route === r ? 'active' : ''}" href="#/${r}" ${state.route === r ? 'aria-current="page"' : ''} title="${esc(t('nav.' + r))}">
      ${icon(NAV_ICONS[r])}<span>${esc(t('nav.' + r))}</span>
      ${r === 'history' && histCount ? `<em class="nav-badge">${histCount}</em>` : ''}
    </a>`;

  const active = state.config?.active;
  const status = !state.config
    ? `<span class="dot"></span>${esc(t('status.checking'))}`
    : active?.configured
      ? `<strong><span class="dot on"></span>${esc(active.providerLabel)}</strong>${esc(currentModel() || t('status.noModel'))}`
      : `<strong><span class="dot off"></span>${esc(t('status.notConnected'))}</strong><a href="#/settings">${esc(t('status.connect'))}</a>`;

  $('#sidebar').innerHTML = `
    <a class="brand" href="#/home" aria-label="QuizGPT">${LOGO}<span class="brand-name">Quiz<span>GPT</span></span></a>
    <div class="nav-label">${esc(t('nav.workspace'))}</div>
    ${navItem('home')}${navItem('history')}${navItem('learn')}
    <div class="nav-label">${esc(t('nav.preferences'))}</div>
    ${navItem('settings')}${navItem('account')}
    <div class="sidebar-foot">
      <div class="status-card">${status}</div>
      <a class="user-chip" href="#/account" title="${esc(t('nav.account'))}">${avatarHtml()}<div class="uc-text"><div>${esc(s.name || t('account.guest'))}</div><small>${esc(t('account.freePlan'))}</small></div></a>
    </div>`;

  $('#topbar').innerHTML = `
    <button class="btn btn-ghost btn-icon" id="menu-btn" aria-label="${esc(t('nav.menu'))}">${icon('menu')}</button>
    <a class="brand" href="#/home" aria-label="QuizGPT">${LOGO}<span class="brand-name">Quiz<span>GPT</span></span></a>
    <a class="btn btn-ghost btn-icon" href="#/account" aria-label="${esc(t('nav.account'))}">${avatarHtml()}</a>`;

  $('#tabbar').innerHTML = ROUTES.map(
    (r) => `<a class="tab ${state.route === r ? 'active' : ''}" href="#/${r}" ${state.route === r ? 'aria-current="page"' : ''}>${icon(NAV_ICONS[r])}<span>${esc(t('nav.' + r))}</span></a>`
  ).join('');

  $('#menu-btn').addEventListener('click', () => toggleDrawer(true));
  paintAvatars();
}

function toggleDrawer(open) {
  $('#shell').classList.toggle('drawer-open', open);
  $('#scrim').hidden = !open;
}

function render() {
  state.route = parseRoute();
  applyTheme();
  document.documentElement.lang = getLang();
  toggleDrawer(false);
  renderShell();
  const main = $('#main');
  const views = { home: renderHome, history: renderHistory, learn: (m) => renderLearn(m, ctx), settings: renderSettings, account: renderAccount };
  main.innerHTML = '';
  views[state.route](main);
  paintAvatars(main);
  document.title = state.route === 'home' ? 'QuizGPT — ' + t('home.tagline') : `${t('nav.' + state.route)} · QuizGPT`;
}

/* ================================= Home ================================= */

function renderHome(main) {
  const s = store.getSettings();
  const greeting = s.name ? t('home.hi', { name: s.name.split(' ')[0] }) : t('home.eyebrow');
  const active = state.config?.active;

  main.innerHTML = `
  <div class="view">
    <section class="hero">
      <div class="hero-eyebrow"><span class="spark">${icon('sparkles')}</span>${esc(greeting)}</div>
      <h1>${esc(t('home.welcome1'))} <span class="grad-text">QuizGPT</span></h1>
      <p>${esc(t('home.tagline'))}</p>
      <div class="hero-row">
        ${active?.configured
          ? `<span class="pill pill-green"><span class="dot on"></span>${esc(t('home.connectedTo', { provider: active.providerLabel }))}</span>`
          : state.config
            ? `<a class="pill pill-amber" href="#/settings">${icon('alert')}${esc(t('home.noProvider'))}</a>`
            : ''}
        <a class="pill" href="#/learn">${icon('learn')}${esc(t('home.practice'))}</a>
        <span class="pill">${icon('shield')}${esc(t('home.private'))}</span>
      </div>
    </section>

    <div class="home-grid">
      <section class="card" id="analyzer" aria-labelledby="az-title"></section>
      <aside class="home-side">
        <section class="card" id="model-card"></section>
        <section class="card" id="stats-card"></section>
        <section class="card card-recent" id="recent-card"></section>
      </aside>
    </div>
    <p class="footer-note">${esc(t('footer.disclaimer'))}</p>
  </div>`;

  renderAnalyzer();
  renderModelCard($('#model-card'));
  renderStats();
  renderRecent();
}

/* ------------------------------ Analyzer -------------------------------- */

function renderAnalyzer() {
  const el = $('#analyzer');
  if (!el) return;
  const az = state.az;
  const maxMB = state.config?.maxImageMB || 5;

  const imageBlock = az.image
    ? `<div class="preview">
        <img src="${esc(az.image.thumb)}" alt="${esc(t('analyzer.screenshot'))}" id="az-preview-img" />
        <div class="pv-meta">
          <div class="pv-name">${esc(az.image.name)}</div>
          <div class="small faint">${az.image.width}×${az.image.height} · ${formatBytes(az.image.bytes)}</div>
          <div class="small muted">${esc(t('analyzer.imageReady'))}</div>
        </div>
        <button class="btn btn-ghost btn-icon" id="az-remove-img" aria-label="${esc(t('analyzer.removeImage'))}">${icon('x')}</button>
      </div>`
    : `<label class="dropzone" id="az-drop" tabindex="0">
        <input type="file" id="az-file" accept="image/png,image/jpeg,image/webp,image/gif,image/heic,image/heif,image/*" />
        <span class="dz-icon">${icon('upload')}</span>
        <span class="dz-text"><strong>${esc(t('analyzer.uploadTitle'))}</strong><span>${esc(t('analyzer.uploadHint', { mb: maxMB }))}</span></span>
      </label>`;

  const optionRows = az.options
    .map(
      (o, i) => `<div class="option-row">
        <span class="letter">${LETTERS[i]}</span>
        <input class="input" data-opt="${i}" value="${esc(o)}" maxlength="300" placeholder="${esc(t('analyzer.optionPh', { letter: LETTERS[i] }))}" aria-label="${esc(t('analyzer.optionPh', { letter: LETTERS[i] }))}" autocomplete="off" />
        <button class="btn btn-ghost btn-icon btn-sm" data-remove-opt="${i}" aria-label="${esc(t('analyzer.removeOption'))}" ${az.options.length <= 2 ? 'disabled' : ''}>${icon('x')}</button>
      </div>`
    )
    .join('');

  el.innerHTML = `
    <div class="card-head">
      <h2 class="card-title" id="az-title"><span class="ic">${icon('sparkles')}</span>${esc(t('analyzer.title'))}</h2>
      <button class="btn btn-ghost btn-sm" id="az-example">${icon('wand')}<span>${esc(t('analyzer.example'))}</span></button>
    </div>
    ${state.config && !connected()
      ? `<div class="notice notice-warn">${icon('alert')}<div><strong>${esc(t('analyzer.noProviderTitle'))}</strong><br />${esc(state.config.serverLocked ? t('analyzer.lockedBody') : state.config.hosted ? t('analyzer.noProviderBodyHosted') : t('analyzer.noProviderBody'))}<br /><a class="btn btn-secondary btn-sm" href="#/settings">${icon('key')}${esc(t('analyzer.openSettings'))}</a></div></div><div style="height:18px"></div>`
      : ''}
    <div id="az-form">
      ${imageBlock}
      <div class="divider">${esc(t('analyzer.or'))}</div>
      <div class="field">
        <label class="label" for="az-q">${esc(t('analyzer.question'))}<span class="faint small" id="az-count">${az.question.length}/2000</span></label>
        <textarea class="textarea" id="az-q" maxlength="2000" placeholder="${esc(t('analyzer.questionPh'))}">${esc(az.question)}</textarea>
      </div>
      <div class="field">
        <span class="label">${esc(t('analyzer.options'))}<span class="faint small">${esc(t('analyzer.optional'))}</span></span>
        <div class="options" id="az-options">${optionRows}</div>
        <div><button class="btn btn-ghost btn-sm" id="az-add-opt" ${az.options.length >= 8 ? 'disabled' : ''}>${icon('plus')}<span>${esc(t('analyzer.addOption'))}</span></button></div>
        <p class="hint">${esc(t('analyzer.optionsHint'))}</p>
      </div>
      <div class="analyze-bar">
        <button class="btn btn-ghost" id="az-clear">${icon('refresh')}<span>${esc(t('analyzer.clear'))}</span></button>
        <button class="btn btn-primary btn-lg" id="az-go" ${az.loading ? 'disabled' : ''}>
          ${az.loading ? '<span class="spinner"></span>' : icon('sparkles')}<span>${esc(az.loading ? t('analyzer.analyzing') : t('analyzer.analyze'))}</span>
          ${az.loading ? '' : `<span class="kbd">${/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘↵' : 'Ctrl ↵'}</span>`}
        </button>
      </div>
    </div>
    <div id="az-out" aria-live="polite"></div>`;

  bindAnalyzer(el);
  renderOutput();
}

function bindAnalyzer(el) {
  const az = state.az;
  const fileInput = $('#az-file', el);
  const drop = $('#az-drop', el);

  if (fileInput) fileInput.addEventListener('change', () => fileInput.files[0] && handleFile(fileInput.files[0]));
  if (drop) {
    drop.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fileInput.click();
      }
    });
    ['dragenter', 'dragover'].forEach((ev) =>
      drop.addEventListener(ev, (e) => {
        e.preventDefault();
        drop.classList.add('drag');
      })
    );
    ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, () => drop.classList.remove('drag')));
    drop.addEventListener('drop', (e) => {
      e.preventDefault();
      const f = e.dataTransfer?.files?.[0];
      if (f) handleFile(f);
    });
  }
  $('#az-remove-img', el)?.addEventListener('click', () => {
    az.image = null;
    renderAnalyzer();
  });
  $('#az-preview-img', el)?.addEventListener('click', () => imageDialog(az.image.dataUrl));

  const q = $('#az-q', el);
  q.addEventListener('input', () => {
    az.question = q.value;
    $('#az-count', el).textContent = `${q.value.length}/2000`;
  });
  q.addEventListener('keydown', submitShortcut);

  $$('[data-opt]', el).forEach((inp) => {
    inp.addEventListener('input', () => (az.options[Number(inp.dataset.opt)] = inp.value));
    inp.addEventListener('keydown', submitShortcut);
  });
  $$('[data-remove-opt]', el).forEach((b) =>
    b.addEventListener('click', () => {
      az.options.splice(Number(b.dataset.removeOpt), 1);
      renderAnalyzer();
    })
  );
  $('#az-add-opt', el).addEventListener('click', () => {
    if (az.options.length >= 8) return;
    az.options.push('');
    renderAnalyzer();
    $(`[data-opt="${az.options.length - 1}"]`)?.focus();
  });
  $('#az-example', el).addEventListener('click', () => {
    Object.assign(az, { question: t('analyzer.exampleQ'), options: ['Berlin', 'Madrid', 'Paris', 'Rome'], result: null, error: null });
    renderAnalyzer();
  });
  $('#az-clear', el).addEventListener('click', () => resetAnalyzer(false));
  $('#az-go', el).addEventListener('click', analyze);
}

function submitShortcut(e) {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    analyze();
  }
}

async function handleFile(file) {
  const maxBytes = (state.config?.maxImageMB || 5) * 1024 * 1024;
  try {
    const img = await prepareImage(file, maxBytes);
    state.az.image = img;
    state.az.result = null;
    state.az.error = null;
    renderAnalyzer();
    toast(t('analyzer.imageAdded'), 'info');
  } catch (err) {
    const key = { type: 'errors.imageType', size: 'errors.imageSize', decode: 'errors.imageDecode' }[err.message] || 'errors.imageDecode';
    toast(t(key, { mb: state.config?.maxImageMB || 5 }), 'error');
  }
}

function resetAnalyzer(focus = true) {
  state.az.abort?.abort();
  state.az = newAnalyzer();
  renderAnalyzer();
  if (focus) {
    $('#analyzer')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => $('#az-q')?.focus({ preventScroll: true }), 350);
  }
}

async function analyze() {
  const az = state.az;
  if (az.loading) return;
  const question = az.question.trim();
  const options = az.options.map((o) => o.trim()).filter(Boolean);

  if (!question && !az.image) {
    az.error = t('errors.needQuestion');
    az.result = null;
    return renderOutput();
  }
  if (options.length === 1) {
    az.error = t('errors.oneOption');
    az.result = null;
    return renderOutput();
  }
  if (!connected()) {
    az.error = t('errors.noProvider');
    az.errorCode = 'no_provider';
    az.result = null;
    return renderOutput();
  }

  const s = store.getSettings();
  az.loading = true;
  az.error = null;
  az.errorCode = null;
  az.result = null;
  az.abort = new AbortController();
  const started = Date.now();
  renderAnalyzer();
  $('#az-out')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

  try {
    const result = await api.analyze({ question, options, image: az.image?.dataUrl || null, language: getLang(), model: currentModel() }, az.abort.signal);
    const wait = Math.max(0, (Number(s.delay) || 0) * 1000 - (Date.now() - started));
    if (wait) await new Promise((r) => setTimeout(r, wait));
    if (state.az !== az) return; // user moved on
    az.result = result;
    const entry = store.addHistory({
      question: result.question || question,
      options: result.options,
      answerIndex: result.answerIndex,
      answer: result.answer,
      confidence: result.confidence,
      explanation: result.explanation,
      model: result.model,
      thumb: az.image?.thumb || null,
      hadImage: Boolean(az.image),
    });
    az.historyId = entry.id;
    toast(t('analyzer.done'));
  } catch (err) {
    if (err.code === 'aborted') {
      az.error = null;
    } else {
      az.error = errorMessage(err);
      az.errorCode = err.code;
    }
  } finally {
    az.loading = false;
    az.abort = null;
    if (state.az === az && state.route === 'home') {
      renderAnalyzer();
      renderShell();
      renderStats();
      renderRecent();
      if (az.result) $('#az-out')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }
}

function renderOutput() {
  const out = $('#az-out');
  if (!out) return;
  const az = state.az;
  if (az.loading) {
    out.innerHTML = `
      <div class="analyzing">
        <div class="orb"></div>
        <strong>${esc(t('loading.title'))}</strong>
        <div class="steps">
          ${['loading.s1', 'loading.s2', 'loading.s3'].map((k, i) => `<div class="step ${i === 0 ? 'active' : ''}" data-step="${i}"><span class="s-ic">${icon('check')}</span>${esc(t(k))}</div>`).join('')}
        </div>
        <div class="shimmer"><div></div><div></div><div></div></div>
        <button class="btn btn-ghost btn-sm" id="az-cancel">${icon('x')}<span>${esc(t('common.cancel'))}</span></button>
      </div>`;
    $('#az-cancel', out).addEventListener('click', () => az.abort?.abort());
    const steps = $$('.step', out);
    [1100, 2600].forEach((ms, idx) =>
      setTimeout(() => {
        if (!steps[idx].isConnected) return;
        steps[idx].classList.replace('active', 'done');
        steps[idx + 1].classList.add('active');
      }, ms)
    );
    return;
  }
  if (az.error) {
    out.innerHTML = `<div class="notice notice-error" style="margin-top:20px">${icon('alert')}<div><strong>${esc(t('errors.title'))}</strong><br />${esc(az.error)}
      ${az.errorCode === 'no_provider' || az.errorCode === 'auth' || az.errorCode === 'no_model' ? `<br /><a class="btn btn-secondary btn-sm" href="#/settings">${icon('key')}${esc(t('analyzer.openSettings'))}</a>` : ''}</div></div>`;
    return;
  }
  if (az.result) {
    out.innerHTML = resultHtml(az.result);
    bindResult(out, az.result);
    return;
  }
  out.innerHTML = '';
}

function resultHtml(r) {
  const hasAnswer = r.answerIndex >= 0 || (r.answer && r.options.length === 0);
  const color = confidenceColor(r.confidence);
  const main = r.answerIndex >= 0 ? `<span class="rl">${LETTERS[r.answerIndex]}.</span> ${esc(r.answer)}` : esc(r.answer || t('result.noAnswer'));
  return `
    <div class="result">
      <div class="result-top ${hasAnswer ? '' : 'unknown'}">
        <div class="result-answer">
          <div class="result-kicker">${icon('checkCircle')}${esc(t('result.kicker'))}</div>
          <div class="result-main">${main}</div>
        </div>
        <div class="ring" role="img" aria-label="${esc(t('result.confidence'))}: ${r.confidence}%">
          ${ringSvg(r.confidence, color)}
          <div class="ring-val"><div><b>${r.confidence}%</b><small>${esc(confidenceLabel(r.confidence))}</small></div></div>
        </div>
      </div>
      ${r.question ? `<p class="question-echo">${esc(r.question)}</p>` : ''}
      ${r.options.length
        ? `<div class="answer-list">${r.options
            .map(
              (o, i) => `<div class="answer ${i === r.answerIndex ? 'correct' : r.answerIndex >= 0 ? 'dim' : ''}">
                <span class="letter">${LETTERS[i]}</span><span class="a-text">${esc(o)}</span>
                ${i === r.answerIndex ? `<span class="a-ic">${icon('check')}</span>` : ''}
              </div>`
            )
            .join('')}</div>`
        : ''}
      <div class="explain">
        <h4>${icon('lightbulb')}${esc(t('result.explanation'))}</h4>
        <p>${esc(r.explanation)}</p>
      </div>
      <div class="result-meta">
        <span class="pill">${icon('target')}${esc(t('result.confidence'))}: ${r.confidence}%</span>
        ${r.model ? `<span class="pill">${icon('cpu')}${esc(r.model)}</span>` : ''}
        ${r.latencyMs ? `<span class="pill">${icon('clock')}${(r.latencyMs / 1000).toFixed(1)}s</span>` : ''}
      </div>
      <div class="result-actions">
        <button class="btn btn-secondary" id="r-copy">${icon('copy')}<span>${esc(t('result.copy'))}</span></button>
        <button class="btn btn-primary" id="r-next">${icon('arrowRight')}<span>${esc(t('result.next'))}</span></button>
      </div>
      <p class="hint" style="margin-top:12px">${esc(t('result.disclaimer'))}</p>
    </div>`;
}

function bindResult(root, r) {
  animateRings(root);
  $('#r-copy', root).addEventListener('click', async () => {
    const text = r.answerIndex >= 0 ? `${LETTERS[r.answerIndex]}. ${r.answer}` : r.answer;
    const ok = await copyText(text);
    toast(ok ? t('result.copied') : t('errors.copy'), ok ? 'success' : 'error');
  });
  $('#r-next', root).addEventListener('click', () => resetAnalyzer(true));
}

/** Reopen a saved history item into the analyzer. */
function openHistoryItem(id) {
  const h = store.getHistoryItem(id);
  if (!h) return;
  state.az = newAnalyzer();
  Object.assign(state.az, {
    question: h.question || '',
    options: h.options?.length ? h.options.slice() : ['', '', '', ''],
    result: { question: h.question, options: h.options || [], answerIndex: h.answerIndex, answer: h.answer, confidence: h.confidence, explanation: h.explanation, model: h.model },
    historyId: h.id,
  });
  if (h.thumb) state.az.image = { dataUrl: h.thumb, thumb: h.thumb, name: t('history.savedThumb'), width: 220, height: 0, bytes: Math.floor(h.thumb.length * 0.75), fromHistory: true };
  go('home');
  setTimeout(() => $('#az-out')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
}

/* ---------------------------- Side widgets ------------------------------ */

function renderModelCard(el) {
  if (!el) return;
  const model = currentModel();
  const list = state.models.slice();
  if (model && !list.includes(model)) list.unshift(model);
  const disabled = !connected();

  el.innerHTML = `
    <div class="card-head">
      <h2 class="card-title"><span class="ic">${icon('cpu')}</span>${esc(t('model.title'))}</h2>
      <button class="btn btn-ghost btn-icon btn-sm" id="mdl-refresh" aria-label="${esc(t('model.refresh'))}" ${disabled ? 'disabled' : ''}>${state.modelsLoading ? '<span class="spinner"></span>' : icon('refresh')}</button>
    </div>
    ${disabled
      ? `<p class="small muted" style="margin:0 0 12px">${esc(t('model.connectFirst'))}</p><a class="btn btn-secondary btn-sm" href="#/settings">${icon('key')}${esc(t('status.connect'))}</a>`
      : list.length
        ? `<select class="select" id="mdl-select" aria-label="${esc(t('model.title'))}">
            ${model ? '' : `<option value="">${esc(t('model.choose'))}</option>`}
            ${list.map((m) => `<option value="${esc(m)}" ${m === model ? 'selected' : ''}>${esc(m)}</option>`).join('')}
          </select>
          <p class="hint" style="margin-top:8px">${esc(t('model.hint', { provider: state.config.active.providerLabel }))}</p>`
        : `<div class="input-group"><input class="input" id="mdl-input" value="${esc(model)}" placeholder="${esc(t('model.placeholder'))}" autocomplete="off" autocapitalize="off" spellcheck="false" /></div>
           <p class="hint" style="margin-top:8px">${esc(t('model.manualHint'))}</p>`}`;

  $('#mdl-refresh', el)?.addEventListener('click', () => loadModels(true));
  $('#mdl-select', el)?.addEventListener('change', (e) => {
    store.setSettings({ model: e.target.value });
    toast(t('model.changed', { model: e.target.value }));
    renderShell();
  });
  const inp = $('#mdl-input', el);
  inp?.addEventListener('change', () => {
    store.setSettings({ model: inp.value.trim() });
    toast(t('model.changed', { model: inp.value.trim() }));
    renderShell();
  });
}

async function loadModels(showToast) {
  if (!connected()) return;
  state.modelsLoading = true;
  $$('#model-card, #settings-model').forEach((el) => renderModelCard(el));
  try {
    const { models } = await api.models();
    state.models = models;
    if (showToast) toast(t('model.loaded', { n: models.length }), 'info');
  } catch (err) {
    state.models = [];
    if (showToast) toast(errorMessage(err), 'error');
  } finally {
    state.modelsLoading = false;
    $$('#model-card, #settings-model').forEach((el) => renderModelCard(el));
  }
}

function renderStats() {
  const el = $('#stats-card');
  if (!el) return;
  const hist = store.getHistory();
  const avg = hist.length ? Math.round(hist.reduce((a, h) => a + (h.confidence || 0), 0) / hist.length) : 0;
  const ls = learnStats();

  // Last 7 days activity
  const days = [];
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const today = startOfDay(new Date());
  for (let i = 6; i >= 0; i--) {
    const from = today - i * 86400000;
    const n = hist.filter((h) => h.createdAt >= from && h.createdAt < from + 86400000).length + store.getLearn().sessions.filter((s) => s.finishedAt >= from && s.finishedAt < from + 86400000).length;
    days.push({ from, n });
  }
  const max = Math.max(1, ...days.map((d) => d.n));
  const fmt = new Intl.DateTimeFormat(getLang(), { weekday: 'narrow' });

  el.innerHTML = `
    <div class="card-head"><h2 class="card-title"><span class="ic">${icon('chart')}</span>${esc(t('stats.title'))}</h2></div>
    <div class="stats">
      <div class="stat"><div class="stat-value">${hist.length}</div><div class="stat-label">${esc(t('stats.analyzed'))}</div></div>
      <div class="stat"><div class="stat-value">${hist.length ? avg + '%' : '—'}</div><div class="stat-label">${esc(t('stats.avgConf'))}</div></div>
      <div class="stat"><div class="stat-value">${ls.sessions}</div><div class="stat-label">${esc(t('stats.quizzes'))}</div></div>
      <div class="stat"><div class="stat-value">${ls.answered ? ls.accuracy + '%' : '—'}</div><div class="stat-label">${esc(t('stats.accuracy'))}</div></div>
    </div>
    <div class="sparkbars" aria-label="${esc(t('stats.week'))}">${days.map((d, i) => `<div class="${d.n ? '' : 'zero'}" data-h="${Math.max(6, (d.n / max) * 100)}" data-i="${i}" title="${d.n}"></div>`).join('')}</div>
    <div class="sparklabels">${days.map((d) => `<span>${esc(fmt.format(new Date(d.from)))}</span>`).join('')}</div>`;
  $$('.sparkbars div', el).forEach((b) => {
    b.style.height = b.dataset.h + '%';
    b.style.animationDelay = Number(b.dataset.i) * 40 + 'ms';
  });
}

function renderRecent() {
  const el = $('#recent-card');
  if (!el) return;
  const items = store.getHistory().slice(0, 5);
  el.innerHTML = `
    <div class="card-head">
      <h2 class="card-title"><span class="ic">${icon('history')}</span>${esc(t('recent.title'))}</h2>
      ${items.length ? `<a class="btn btn-ghost btn-sm" href="#/history">${esc(t('recent.all'))}</a>` : ''}
    </div>
    ${items.length
      ? `<div class="list">${items.map((h) => historyRowSmall(h)).join('')}</div>`
      : `<div class="empty"><div class="empty-ic">${icon('history')}</div><h3>${esc(t('recent.emptyTitle'))}</h3>${esc(t('recent.empty'))}</div>`}`;
  $$('[data-open]', el).forEach((b) => b.addEventListener('click', () => openHistoryItem(b.dataset.open)));
}

function historyRowSmall(h) {
  const ans = h.answerIndex >= 0 ? `${LETTERS[h.answerIndex]}. ${h.answer}` : h.answer || '—';
  return `<button class="list-item" data-open="${esc(h.id)}">
    ${h.thumb ? `<img class="thumb" src="${esc(h.thumb)}" alt="" />` : `<span class="thumb">${icon('sparkles')}</span>`}
    <span class="li-main"><span class="li-title">${esc(h.question || t('history.imageQuestion'))}</span><span class="li-sub">${esc(ans)} · ${h.confidence}%</span></span>
  </button>`;
}

/* =============================== History ================================ */

function renderHistory(main) {
  const all = store.getHistory();
  main.innerHTML = `
  <div class="view">
    <div class="page-head">
      <div><h1 class="page-title">${esc(t('history.title'))}</h1><p class="page-sub">${esc(t('history.sub'))}</p></div>
      <button class="btn btn-danger-ghost" id="h-clear" ${all.length ? '' : 'disabled'}>${icon('trash')}<span>${esc(t('history.clearAll'))}</span></button>
    </div>
    ${all.length
      ? `<div class="toolbar"><div class="input-group search">${icon('search', 's-ic')}<input class="input" id="h-search" type="search" placeholder="${esc(t('history.search'))}" aria-label="${esc(t('history.search'))}" /></div><span class="pill" id="h-count"></span></div>
         <div class="history-list" id="h-list"></div>`
      : `<div class="card"><div class="empty"><div class="empty-ic">${icon('history')}</div><h3>${esc(t('history.emptyTitle'))}</h3><p>${esc(t('history.empty'))}</p><a class="btn btn-primary" href="#/home">${icon('sparkles')}${esc(t('history.analyzeFirst'))}</a></div></div>`}
  </div>`;

  $('#h-clear', main).addEventListener('click', async () => {
    const ok = await confirmDialog({ title: t('history.clearTitle'), body: t('history.clearBody', { n: store.getHistory().length }), confirmLabel: t('history.clearAll') });
    if (!ok) return;
    store.clearHistory();
    toast(t('history.cleared'));
    render();
  });

  const list = $('#h-list', main);
  if (!list) return;
  const search = $('#h-search', main);
  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const items = store.getHistory().filter((h) => !q || `${h.question} ${h.answer} ${(h.options || []).join(' ')}`.toLowerCase().includes(q));
    $('#h-count', main).textContent = t('history.count', { n: items.length });
    list.innerHTML = items.length
      ? items
          .map((h, i) => {
            const ans = h.answerIndex >= 0 ? `${LETTERS[h.answerIndex]}. ${h.answer}` : h.answer || '—';
            const confCls = h.confidence >= 75 ? 'pill-green' : h.confidence >= 50 ? 'pill-amber' : 'pill-red';
            return `<article class="history-item" data-id="${esc(h.id)}" style="animation-delay:${Math.min(i, 10) * 30}ms">
              ${h.thumb ? `<img class="thumb" src="${esc(h.thumb)}" alt="" />` : `<span class="thumb">${icon('sparkles')}</span>`}
              <div class="hi-main" data-open="${esc(h.id)}" role="button" tabindex="0">
                <div class="hi-q">${esc(h.question || t('history.imageQuestion'))}</div>
                <div class="hi-a">✓ ${esc(ans)}</div>
                <div class="hi-meta">
                  <span class="pill ${confCls}">${h.confidence}%</span>
                  <span class="small faint">${esc(relTime(h.createdAt, getLang()))}</span>
                  ${h.hadImage ? `<span class="pill">${icon('image')}${esc(t('history.screenshot'))}</span>` : ''}
                </div>
              </div>
              <div class="hi-actions">
                <button class="btn btn-secondary btn-sm" data-open="${esc(h.id)}">${icon('arrowRight')}<span>${esc(t('history.open'))}</span></button>
                <button class="btn btn-ghost btn-icon btn-sm" data-del="${esc(h.id)}" aria-label="${esc(t('history.delete'))}">${icon('trash')}</button>
              </div>
            </article>`;
          })
          .join('')
      : `<div class="empty">${esc(t('history.noMatch'))}</div>`;

    $$('[data-open]', list).forEach((b) => {
      b.addEventListener('click', () => openHistoryItem(b.dataset.open));
      b.addEventListener('keydown', (e) => e.key === 'Enter' && openHistoryItem(b.dataset.open));
    });
    $$('[data-del]', list).forEach((b) =>
      b.addEventListener('click', () => {
        const item = b.closest('.history-item');
        item.classList.add('removing');
        setTimeout(() => {
          store.deleteHistory(b.dataset.del);
          toast(t('history.deleted'));
          if (!store.getHistory().length) render();
          else {
            renderShell();
            draw();
          }
        }, 220);
      })
    );
  };
  search.addEventListener('input', draw);
  draw();
}

/* =============================== Settings =============================== */

function renderSettings(main) {
  const s = store.getSettings();
  const seg = (name, items, value) =>
    `<div class="segmented" role="group" data-seg="${name}">${items.map(([v, label]) => `<button type="button" data-v="${esc(v)}" aria-pressed="${String(v) === String(value)}">${esc(label)}</button>`).join('')}</div>`;

  main.innerHTML = `
  <div class="view">
    <div class="page-head"><div><h1 class="page-title">${esc(t('settings.title'))}</h1><p class="page-sub">${esc(t('settings.sub'))}</p></div></div>
    <div class="settings-grid">
      <div class="settings-col">
        <section class="card">
          <div class="card-head"><h2 class="card-title"><span class="ic">${icon('palette')}</span>${esc(t('settings.appearance'))}</h2></div>
          <div class="setting-block">
            <div class="sr-title">${esc(t('settings.theme'))}</div>
            <div class="sr-sub">${esc(t('settings.themeSub'))}</div>
            <div class="theme-swatches">
              ${['midnight', 'navy', 'light'].map((th) => `<button class="swatch" data-theme-pick="${th}" aria-pressed="${s.theme === th}"><span class="sw sw-${th}"></span>${esc(t('theme.' + th))}</button>`).join('')}
            </div>
          </div>
          <div class="setting-block">
            <div class="sr-title">${esc(t('settings.language'))}</div>
            <div class="sr-sub">${esc(t('settings.languageSub'))}</div>
            ${seg('lang', [['en', 'English'], ['tr', 'Türkçe']], s.lang)}
          </div>
        </section>

        <section class="card">
          <div class="card-head"><h2 class="card-title"><span class="ic">${icon('zap')}</span>${esc(t('settings.behavior'))}</h2></div>
          <div class="setting-block">
            <div class="sr-title">${esc(t('settings.delay'))}</div>
            <div class="sr-sub">${esc(t('settings.delaySub'))}</div>
            ${seg('delay', [[0, t('settings.instant')], [1, '1s'], [2, '2s'], [3, '3s'], [5, '5s']], s.delay)}
          </div>
          <div class="setting-row">
            <div class="sr-text"><div class="sr-title">${esc(t('settings.silent'))}</div><div class="sr-sub">${esc(t('settings.silentSub'))}</div></div>
            <button class="switch" role="switch" id="silent-switch" aria-checked="${Boolean(s.silent)}" aria-label="${esc(t('settings.silent'))}"></button>
          </div>
        </section>

        <section class="card">
          <div class="card-head"><h2 class="card-title"><span class="ic">${icon('database')}</span>${esc(t('settings.data'))}</h2></div>
          <div class="setting-row">
            <div class="sr-text"><div class="sr-title">${esc(t('settings.clearHistory'))}</div><div class="sr-sub">${esc(t('settings.clearHistorySub', { n: store.getHistory().length }))}</div></div>
            <button class="btn btn-danger-ghost btn-sm" id="s-clear-hist" ${store.getHistory().length ? '' : 'disabled'}>${icon('trash')}<span>${esc(t('settings.clear'))}</span></button>
          </div>
          <div class="setting-row">
            <div class="sr-text"><div class="sr-title">${esc(t('settings.clearLearn'))}</div><div class="sr-sub">${esc(t('settings.clearLearnSub'))}</div></div>
            <button class="btn btn-danger-ghost btn-sm" id="s-clear-learn" ${store.getLearn().sessions.length ? '' : 'disabled'}>${icon('trash')}<span>${esc(t('settings.clear'))}</span></button>
          </div>
          <div class="setting-row">
            <div class="sr-text"><div class="sr-title">${esc(t('settings.reset'))}</div><div class="sr-sub">${esc(t('settings.resetSub'))}</div></div>
            <button class="btn btn-secondary btn-sm" id="s-reset">${icon('refresh')}<span>${esc(t('settings.resetBtn'))}</span></button>
          </div>
        </section>
      </div>

      <div class="settings-col">
        <section class="card" id="api-card"></section>
        <section class="card" id="settings-model"></section>
        <section class="card">
          <div class="card-head"><h2 class="card-title"><span class="ic">${icon('info')}</span>${esc(t('settings.about'))}</h2></div>
          <p class="small muted" style="margin:0">${esc(t('settings.aboutBody'))}</p>
          <p class="small faint" style="margin:10px 0 0">QuizGPT v1.0.0 · ${esc(t('footer.disclaimer'))}</p>
        </section>
      </div>
    </div>
  </div>`;

  $$('[data-theme-pick]', main).forEach((b) =>
    b.addEventListener('click', () => {
      store.setSettings({ theme: b.dataset.themePick });
      applyTheme();
      $$('[data-theme-pick]', main).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      toast(t('settings.saved'));
    })
  );
  $$('[data-seg]', main).forEach((group) =>
    $$('button', group).forEach((b) =>
      b.addEventListener('click', () => {
        const key = group.dataset.seg;
        const val = key === 'delay' ? Number(b.dataset.v) : b.dataset.v;
        store.setSettings({ [key]: val });
        if (key === 'lang') {
          setLang(val);
          render();
        } else $$('button', group).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        toast(t('settings.saved'));
      })
    )
  );
  $('#silent-switch', main).addEventListener('click', (e) => {
    const on = e.currentTarget.getAttribute('aria-checked') !== 'true';
    store.setSettings({ silent: on });
    e.currentTarget.setAttribute('aria-checked', String(on));
    toast(t('settings.saved'));
  });
  $('#s-clear-hist', main).addEventListener('click', async () => {
    if (!(await confirmDialog({ title: t('history.clearTitle'), body: t('history.clearBody', { n: store.getHistory().length }), confirmLabel: t('history.clearAll') }))) return;
    store.clearHistory();
    toast(t('history.cleared'));
    render();
  });
  $('#s-clear-learn', main).addEventListener('click', async () => {
    if (!(await confirmDialog({ title: t('settings.clearLearn'), body: t('settings.clearLearnSub'), confirmLabel: t('settings.clear') }))) return;
    store.clearLearn();
    toast(t('settings.saved'));
    render();
  });
  $('#s-reset', main).addEventListener('click', async () => {
    if (!(await confirmDialog({ title: t('settings.reset'), body: t('settings.resetSub'), confirmLabel: t('settings.resetBtn'), danger: false }))) return;
    store.resetSettings();
    render();
    toast(t('settings.saved'));
  });

  renderApiCard($('#api-card', main));
  renderModelCard($('#settings-model', main));
}

function renderApiCard(el, notice = null) {
  const cfg = state.config;
  if (!cfg) {
    el.innerHTML = `<div class="card-head"><h2 class="card-title"><span class="ic">${icon('key')}</span>${esc(t('api.title'))}</h2></div>
      ${state.configError ? `<div class="notice notice-error">${icon('alert')}<div>${esc(t('errors.offline'))}<br /><button class="btn btn-secondary btn-sm" id="api-retry">${icon('refresh')}${esc(t('common.retry'))}</button></div></div>` : `<div class="empty"><span class="spinner"></span></div>`}`;
    $('#api-retry', el)?.addEventListener('click', () => refreshConfig().then(() => renderApiCard(el)));
    return;
  }
  const a = cfg.active;
  const presets = cfg.presets;
  const sessionCfg = a.source === 'session' ? a : null;
  const selected = el.dataset.provider || sessionCfg?.provider || (presets.find((p) => p.id === 'ollama')?.available ? 'ollama' : 'gemini');
  const preset = presets.find((p) => p.id === selected) || presets[0];
  const baseUrl = el.dataset.baseUrl ?? (sessionCfg && sessionCfg.provider === selected ? sessionCfg.baseUrl : preset.baseUrl);
  const keepKey = sessionCfg && sessionCfg.provider === selected && sessionCfg.hasKey;
  const modelVal = el.dataset.model ?? (store.getSettings().model || a.model || '');

  const statusHtml = a.configured
    ? `<div class="provider-status"><span class="dot on"></span><div class="ps-text"><strong>${esc(t('api.connected', { provider: a.providerLabel }))}</strong><span>${esc(a.source === 'server' ? t('api.sourceServer') : t('api.sourceSession'))}${a.keyHint ? ' · ' + esc(a.keyHint) : ''} · ${esc(a.baseUrl)}</span></div>
       ${a.source === 'session' ? `<button class="btn btn-ghost btn-sm" id="api-disconnect">${icon('logout')}<span>${esc(t('api.disconnect'))}</span></button>` : ''}</div>`
    : `<div class="provider-status"><span class="dot off"></span><div class="ps-text"><strong>${esc(t('api.notConnected'))}</strong><span>${esc(t('api.notConnectedSub'))}</span></div></div>`;

  if (!cfg.allowUserKeys) {
    el.innerHTML = `<div class="card-head"><h2 class="card-title"><span class="ic">${icon('key')}</span>${esc(t('api.title'))}</h2></div>${statusHtml}<div class="notice notice-info">${icon('shield')}<div>${esc(t('api.adminOnly'))}</div></div>`;
    return;
  }

  const accessHtml = !cfg.accessRequired
    ? ''
    : cfg.serverLocked
      ? `<form id="unlock-form" class="notice notice-info" style="margin-bottom:18px;display:block" autocomplete="off">
           <div style="display:flex;gap:10px;align-items:flex-start">${icon('shield')}<div><strong>${esc(t('api.accessTitle'))}</strong><br /><span class="small">${esc(t('api.accessBody'))}</span></div></div>
           <div class="input-group" style="margin-top:12px"><input class="input" id="unlock-code" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${esc(t('api.accessPh'))}" aria-label="${esc(t('api.accessPh'))}" /></div>
           <button type="submit" class="btn btn-primary btn-sm" id="unlock-btn" style="margin-top:10px">${icon('key')}<span>${esc(t('api.unlock'))}</span></button>
         </form>
         <div class="divider">${esc(t('api.orOwnKey'))}</div>`
      : a.source === 'server'
        ? `<div class="btn-row" style="margin:-6px 0 18px"><button class="btn btn-ghost btn-sm" id="lock-btn">${icon('logout')}<span>${esc(t('api.lock'))}</span></button></div><div class="divider">${esc(t('api.orOwnKey'))}</div>`
        : '';

  el.innerHTML = `
    <div class="card-head"><h2 class="card-title"><span class="ic">${icon('key')}</span>${esc(t('api.title'))}</h2></div>
    ${statusHtml}
    ${accessHtml}
    <form id="api-form" autocomplete="off" novalidate>
      <div class="form-grid">
        <div class="field span-2">
          <label class="label" for="api-provider">${esc(t('api.provider'))}</label>
          <select class="select" id="api-provider">${presets.map((p) => `<option value="${esc(p.id)}" ${p.id === selected ? 'selected' : ''} ${p.available === false ? 'disabled' : ''}>${esc(p.label)}${p.available === false ? ' — ' + esc(t('api.selfHostOnly')) : ''}</option>`).join('')}</select>
        </div>
        <div class="field span-2">
          <label class="label" for="api-base">${esc(t('api.baseUrl'))}</label>
          <input class="input" id="api-base" value="${esc(baseUrl)}" placeholder="https://…/v1" inputmode="url" autocapitalize="off" spellcheck="false" />
        </div>
        <div class="field span-2">
          <label class="label" for="api-key">${esc(t('api.key'))}<span class="faint small">${preset.needsKey ? esc(t('api.required')) : esc(t('analyzer.optional'))}</span></label>
          <div class="input-group">
            <input class="input" id="api-key" type="password" autocomplete="new-password" autocapitalize="off" spellcheck="false" placeholder="${esc(keepKey ? t('api.keySaved', { hint: sessionCfg.keyHint }) : t('api.keyPh'))}" />
            <button type="button" class="btn btn-ghost btn-icon" id="api-eye" aria-label="${esc(t('api.showKey'))}">${icon('eye')}</button>
          </div>
        </div>
        <div class="field span-2">
          <label class="label" for="api-model">${esc(t('api.model'))}</label>
          <input class="input" id="api-model" list="api-models" value="${esc(modelVal)}" placeholder="${esc(t('model.placeholder'))}" autocapitalize="off" spellcheck="false" />
          <datalist id="api-models">${state.models.map((m) => `<option value="${esc(m)}"></option>`).join('')}</datalist>
          <p class="hint">${esc(cfg.hosted ? t('api.modelHintHosted') : t('api.modelHint'))}</p>
        </div>
      </div>
      <div class="cost-note" style="margin-top:16px">${icon('info')}<span><b>${esc(t('api.cost'))}:</b> ${esc(t('cost.' + preset.id))}</span></div>
      <div class="notice notice-info" style="margin-top:12px">${icon('shield')}<div class="small">${esc(t('api.security'))}</div></div>
      <div id="api-notice"></div>
      <div class="btn-row" style="margin-top:18px">
        <button type="submit" class="btn btn-primary" id="api-save">${icon('check')}<span>${esc(t('api.saveTest'))}</span></button>
        ${a.configured ? `<button type="button" class="btn btn-secondary" id="api-test">${icon('zap')}<span>${esc(t('api.test'))}</span></button>` : ''}
      </div>
    </form>`;

  if (notice) $('#api-notice', el).innerHTML = notice;

  const remember = () => {
    el.dataset.provider = $('#api-provider', el).value;
    el.dataset.baseUrl = $('#api-base', el).value;
    el.dataset.model = $('#api-model', el).value;
  };
  $('#api-provider', el).addEventListener('change', (e) => {
    el.dataset.provider = e.target.value;
    delete el.dataset.baseUrl;
    el.dataset.model = $('#api-model', el).value;
    renderApiCard(el);
  });
  $('#api-eye', el).addEventListener('click', () => {
    const k = $('#api-key', el);
    k.type = k.type === 'password' ? 'text' : 'password';
    $('#api-eye', el).innerHTML = icon(k.type === 'password' ? 'eye' : 'eyeOff');
  });
  $('#api-disconnect', el)?.addEventListener('click', async () => {
    try {
      const r = await api.clearConfig();
      state.config.active = r.active;
      state.models = [];
      store.setSettings({ model: '' });
      ['provider', 'baseUrl', 'model'].forEach((k) => delete el.dataset[k]);
      toast(t('api.disconnected'));
      renderShell();
      renderApiCard(el);
      renderModelCard($('#settings-model'));
      if (connected()) loadModels(false);
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  });
  $('#api-test', el)?.addEventListener('click', () => testConnection(el));
  $('#unlock-form', el)?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#unlock-btn', el);
    btn.disabled = true;
    try {
      await api.unlock($('#unlock-code', el).value.trim());
      await refreshConfig();
      toast(t('api.unlocked'));
      renderShell();
      await loadModels(false);
      await testConnection(el);
    } catch (err) {
      renderApiCard(el, `<div class="notice notice-error" style="margin-top:12px">${icon('alert')}<div>${esc(errorMessage(err))}</div></div>`);
    }
  });
  $('#lock-btn', el)?.addEventListener('click', async () => {
    try {
      await api.lock();
      await refreshConfig();
      state.models = [];
      toast(t('api.locked'));
      renderShell();
      renderApiCard(el);
      renderModelCard($('#settings-model'));
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  });
  $('#api-form', el).addEventListener('submit', async (e) => {
    e.preventDefault();
    remember();
    const btn = $('#api-save', el);
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner"></span><span>${esc(t('api.saving'))}</span>`;
    const model = $('#api-model', el).value.trim();
    const apiKey = $('#api-key', el).value.trim();
    try {
      const r = await api.saveConfig({ provider: $('#api-provider', el).value, baseUrl: $('#api-base', el).value.trim(), apiKey, model, keepKey: !apiKey });
      state.config.active = r.active;
      store.setSettings({ model });
      $('#api-key', el).value = '';
      renderShell();
      await loadModels(false);
      await testConnection(el);
    } catch (err) {
      renderApiCard(el, `<div class="notice notice-error" style="margin-top:12px">${icon('alert')}<div>${esc(errorMessage(err))}</div></div>`);
    }
  });
}

async function testConnection(el) {
  const btn = $('#api-test', el) || $('#api-save', el);
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner"></span><span>${esc(t('api.testing'))}</span>`;
  }
  let notice;
  if (!currentModel()) {
    notice = `<div class="notice notice-warn" style="margin-top:12px">${icon('alert')}<div>${esc(t('api.savedNoModel'))}</div></div>`;
  } else {
    try {
      const r = await api.test(currentModel());
      notice = `<div class="notice notice-success" style="margin-top:12px">${icon('checkCircle')}<div><strong>${esc(t('api.testOk'))}</strong><br />${esc(r.model)} · ${(r.latencyMs / 1000).toFixed(1)}s</div></div>`;
      toast(t('api.testOk'));
    } catch (err) {
      notice = `<div class="notice notice-error" style="margin-top:12px">${icon('alert')}<div><strong>${esc(t('api.testFail'))}</strong><br />${esc(errorMessage(err))}</div></div>`;
    }
  }
  renderApiCard(el, notice);
  renderModelCard($('#settings-model'));
}

/* ================================ Account =============================== */

function renderAccount(main) {
  const s = store.getSettings();
  const hist = store.getHistory();
  const ls = learnStats();
  main.innerHTML = `
  <div class="view">
    <div class="page-head"><div><h1 class="page-title">${esc(t('account.title'))}</h1><p class="page-sub">${esc(t('account.sub'))}</p></div></div>
    <div class="settings-grid">
      <div class="settings-col">
        <section class="card">
          <div class="profile-head">${avatarHtml('avatar--lg')}<div><h2 id="acc-name-h">${esc(s.name || t('account.guest'))}</h2><span class="pill pill-purple">${icon('sparkles')}${esc(t('account.freePlan'))}</span></div></div>
          <div class="field">
            <label class="label" for="acc-name">${esc(t('account.name'))}</label>
            <input class="input" id="acc-name" value="${esc(s.name)}" maxlength="40" placeholder="${esc(t('account.namePh'))}" autocomplete="nickname" />
          </div>
          <div class="field">
            <span class="label">${esc(t('account.color'))}</span>
            <div class="avatar-colors">${AVATARS.map((_, i) => `<button class="avatar-color" data-color="${i}" aria-pressed="${Number(s.avatar) === i}" aria-label="${esc(t('account.color'))} ${i + 1}"></button>`).join('')}</div>
          </div>
          <p class="hint" style="margin-top:14px">${esc(t('account.localNote'))}</p>
        </section>
        <section class="card">
          <div class="card-head"><h2 class="card-title"><span class="ic">${icon('sparkles')}</span>${esc(t('account.plan'))}</h2></div>
          <p class="muted small" style="margin:0">${esc(t('account.planBody'))}</p>
        </section>
      </div>
      <div class="settings-col">
        <section class="card">
          <div class="card-head"><h2 class="card-title"><span class="ic">${icon('database')}</span>${esc(t('account.data'))}</h2></div>
          <dl class="kv">
            <dt>${esc(t('stats.analyzed'))}</dt><dd>${hist.length}</dd>
            <dt>${esc(t('stats.quizzes'))}</dt><dd>${ls.sessions}</dd>
            <dt>${esc(t('stats.accuracy'))}</dt><dd>${ls.answered ? ls.accuracy + '%' : '—'}</dd>
            <dt>${esc(t('account.storage'))}</dt><dd>${formatBytes(store.storageBytes())}</dd>
          </dl>
          <div class="btn-row" style="margin-top:18px">
            <button class="btn btn-secondary" id="acc-export">${icon('download')}<span>${esc(t('account.export'))}</span></button>
            <label class="btn btn-secondary" for="acc-import-file">${icon('upload')}<span>${esc(t('account.import'))}</span></label>
            <input type="file" id="acc-import-file" accept="application/json,.json" hidden />
          </div>
        </section>
        <section class="card">
          <div class="card-head"><h2 class="card-title"><span class="ic">${icon('shield')}</span>${esc(t('account.privacy'))}</h2></div>
          <div class="list">
            ${['p1', 'p2', 'p3', 'p4'].map((k) => `<div class="notice">${icon('checkCircle')}<div class="small">${esc(t('account.' + k))}</div></div>`).join('')}
          </div>
        </section>
      </div>
    </div>
  </div>`;

  $$('.avatar-color', main).forEach((b) => b.style.setProperty('background', AVATARS[Number(b.dataset.color)]));
  const nameInput = $('#acc-name', main);
  nameInput.addEventListener('input', () => {
    store.setSettings({ name: nameInput.value.trim() });
    $('#acc-name-h', main).textContent = nameInput.value.trim() || t('account.guest');
    $$('.avatar').forEach((a) => (a.textContent = initials(nameInput.value)));
  });
  nameInput.addEventListener('change', () => {
    renderShell();
    toast(t('settings.saved'));
  });
  $$('.avatar-color', main).forEach((b) =>
    b.addEventListener('click', () => {
      store.setSettings({ avatar: Number(b.dataset.color) });
      $$('.avatar-color', main).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      $$('.avatar').forEach((a) => (a.dataset.avatar = b.dataset.color));
      paintAvatars();
    })
  );
  $('#acc-export', main).addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(store.exportData(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `quizgpt-data-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast(t('account.exported'));
  });
  $('#acc-import-file', main).addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      if (f.size > 15 * 1024 * 1024) throw new Error('size');
      store.importData(JSON.parse(await f.text()));
      setLang(store.getSettings().lang);
      toast(t('account.imported'));
      render();
    } catch {
      toast(t('account.importFail'), 'error');
    }
  });
}

/* ================================= Boot ================================= */

async function refreshConfig() {
  try {
    state.config = await api.config();
    state.configError = false;
  } catch {
    state.configError = true;
  }
}

function onPaste(e) {
  if (state.route !== 'home') return;
  const item = Array.from(e.clipboardData?.items || []).find((i) => i.type.startsWith('image/'));
  if (!item) return;
  e.preventDefault();
  handleFile(item.getAsFile());
}

async function boot() {
  setLang(store.getSettings().lang);
  applyTheme();
  $('#scrim').addEventListener('click', () => toggleDrawer(false));
  document.addEventListener('keydown', (e) => e.key === 'Escape' && toggleDrawer(false));
  document.addEventListener('paste', onPaste);
  window.addEventListener('hashchange', render);
  render();
  await refreshConfig();
  render();
  if (state.configError) toast(t('errors.offline'), 'error');
  if (connected()) loadModels(false);
}

boot();
