// Local persistence for NON-sensitive data only (settings, history, learning progress).
// API keys are never stored here — they live on the server for the session.

const KEYS = { settings: 'quizgpt.settings.v1', history: 'quizgpt.history.v1', learn: 'quizgpt.learn.v1' };
const HISTORY_LIMIT = 150;
const LEARN_LIMIT = 40;

const DEFAULT_SETTINGS = {
  theme: 'midnight',
  lang: null, // auto-detect on first run
  delay: 0, // seconds
  silent: false,
  model: '',
  name: '',
  avatar: 0,
};

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false; // quota exceeded or storage disabled (e.g. private mode)
  }
}

const listeners = new Set();
export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function emit(what) {
  listeners.forEach((fn) => fn(what));
}

/* ------------------------------- Settings ------------------------------- */

let settings = { ...DEFAULT_SETTINGS, ...read(KEYS.settings, {}) };
if (!settings.lang) settings.lang = (navigator.language || 'en').toLowerCase().startsWith('tr') ? 'tr' : 'en';

export function getSettings() {
  return settings;
}

export function setSettings(patch) {
  settings = { ...settings, ...patch };
  write(KEYS.settings, settings);
  emit('settings');
}

export function resetSettings() {
  settings = { ...DEFAULT_SETTINGS, lang: settings.lang };
  write(KEYS.settings, settings);
  emit('settings');
}

/* -------------------------------- History ------------------------------- */

let history = read(KEYS.history, []);
if (!Array.isArray(history)) history = [];

export function getHistory() {
  return history;
}

export function getHistoryItem(id) {
  return history.find((h) => h.id === id) || null;
}

function saveHistory() {
  // If storage is full, drop thumbnails from the oldest items, then oldest items.
  let ok = write(KEYS.history, history);
  let i = history.length - 1;
  while (!ok && i >= 0) {
    if (history[i].thumb) history[i].thumb = null;
    else history.pop();
    ok = write(KEYS.history, history);
    i = Math.min(i - 1, history.length - 1);
  }
  emit('history');
  return ok;
}

export function addHistory(item) {
  const entry = { id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2), createdAt: Date.now(), ...item };
  history.unshift(entry);
  if (history.length > HISTORY_LIMIT) history.length = HISTORY_LIMIT;
  saveHistory();
  return entry;
}

export function deleteHistory(id) {
  history = history.filter((h) => h.id !== id);
  saveHistory();
}

export function clearHistory() {
  history = [];
  saveHistory();
}

/* ---------------------------- Learning mode ----------------------------- */

let learn = read(KEYS.learn, { sessions: [] });
if (!learn || !Array.isArray(learn.sessions)) learn = { sessions: [] };

export function getLearn() {
  return learn;
}

export function addLearnSession(session) {
  learn.sessions.unshift({ id: String(Date.now()), finishedAt: Date.now(), ...session });
  if (learn.sessions.length > LEARN_LIMIT) learn.sessions.length = LEARN_LIMIT;
  write(KEYS.learn, learn);
  emit('learn');
}

export function clearLearn() {
  learn = { sessions: [] };
  write(KEYS.learn, learn);
  emit('learn');
}

/* ------------------------------- Export --------------------------------- */

export function exportData() {
  return { app: 'QuizGPT', version: 1, exportedAt: new Date().toISOString(), settings: { ...settings }, history, learn };
}

export function importData(data) {
  if (!data || data.app !== 'QuizGPT') throw new Error('not-quizgpt');
  if (Array.isArray(data.history)) {
    const ids = new Set(history.map((h) => h.id));
    const incoming = data.history.filter((h) => h && typeof h.id === 'string' && typeof h.question === 'string' && !ids.has(h.id));
    history = [...incoming, ...history].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, HISTORY_LIMIT);
    saveHistory();
  }
  if (data.learn && Array.isArray(data.learn.sessions)) {
    const ids = new Set(learn.sessions.map((s) => s.id));
    learn.sessions = [...data.learn.sessions.filter((s) => s && !ids.has(s.id)), ...learn.sessions].sort((a, b) => (b.finishedAt || 0) - (a.finishedAt || 0)).slice(0, LEARN_LIMIT);
    write(KEYS.learn, learn);
    emit('learn');
  }
  if (data.settings && typeof data.settings === 'object') {
    const { theme, lang, delay, silent, name, avatar } = data.settings;
    setSettings({ theme, lang, delay, silent, name, avatar });
  }
}

export function storageBytes() {
  let n = 0;
  try {
    for (const k of Object.values(KEYS)) n += (localStorage.getItem(k) || '').length * 2;
  } catch {
    /* ignore */
  }
  return n;
}
