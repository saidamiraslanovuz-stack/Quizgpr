import { icon } from './icons.js';
import { t } from './i18n.js';
import { getSettings } from './store.js';

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export const LETTERS = 'ABCDEFGH';

/* -------------------------------- Toasts -------------------------------- */

const TOAST_ICON = { success: 'checkCircle', error: 'xCircle', info: 'info' };

/** Shows a toast. In Silent Mode only errors are shown. */
export function toast(message, type = 'success') {
  if (getSettings().silent && type !== 'error') return;
  const root = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `${icon(TOAST_ICON[type] || 'info')}<span>${esc(message)}</span>`;
  root.appendChild(el);
  while (root.children.length > 3) root.firstElementChild.remove();
  setTimeout(() => {
    el.classList.add('out');
    el.addEventListener('animationend', () => el.remove(), { once: true });
  }, type === 'error' ? 5000 : 2600);
}

/* -------------------------------- Modals -------------------------------- */

let lastFocus = null;

function openModal(html, { onClose, className = '' } = {}) {
  const root = document.getElementById('modal-root');
  lastFocus = document.activeElement;
  root.innerHTML = `<div class="modal-backdrop"><div class="modal ${className}" role="dialog" aria-modal="true">${html}</div></div>`;
  const backdrop = root.firstElementChild;
  const close = (value) => {
    document.removeEventListener('keydown', onKey);
    root.innerHTML = '';
    if (lastFocus && lastFocus.focus) lastFocus.focus();
    onClose && onClose(value);
  };
  const onKey = (e) => {
    if (e.key === 'Escape') close(false);
  };
  document.addEventListener('keydown', onKey);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close(false);
  });
  return { el: backdrop.firstElementChild, close };
}

export function confirmDialog({ title, body, confirmLabel, danger = true }) {
  return new Promise((resolve) => {
    const { el, close } = openModal(
      `<h3>${esc(title)}</h3><p>${esc(body)}</p>
       <div class="btn-row">
         <button class="btn btn-secondary" data-act="cancel">${esc(t('common.cancel'))}</button>
         <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-act="ok">${esc(confirmLabel || t('common.confirm'))}</button>
       </div>`,
      { onClose: resolve }
    );
    el.querySelector('[data-act="cancel"]').addEventListener('click', () => close(false));
    const ok = el.querySelector('[data-act="ok"]');
    ok.addEventListener('click', () => close(true));
    ok.focus();
  });
}

export function imageDialog(src) {
  const { el, close } = openModal(`<img src="${esc(src)}" alt="${esc(t('analyzer.screenshot'))}" />`, { className: 'modal-image' });
  el.addEventListener('click', () => close());
}

/* ------------------------------- Clipboard ------------------------------ */

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

/* ------------------------------- Helpers -------------------------------- */

export function ringSvg(value, color) {
  const r = 40;
  const c = 2 * Math.PI * r;
  const off = c * (1 - Math.max(0, Math.min(100, value)) / 100);
  return `<svg viewBox="0 0 96 96"><circle class="track" cx="48" cy="48" r="${r}"/><circle class="bar" cx="48" cy="48" r="${r}" stroke="${color}" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${c.toFixed(2)}" data-offset="${off.toFixed(2)}"/></svg>`;
}

/** Animates rings rendered with ringSvg (stroke-dashoffset transition). */
export function animateRings(root = document) {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      $$('.ring .bar[data-offset]', root).forEach((c) => c.setAttribute('stroke-dashoffset', c.dataset.offset));
    })
  );
}

export function confidenceColor(v) {
  return v >= 75 ? '#22c55e' : v >= 50 ? '#f59e0b' : '#f43f5e';
}

export function confidenceLabel(v) {
  return v >= 75 ? t('result.high') : v >= 50 ? t('result.medium') : t('result.low');
}

export function relTime(ts, lang) {
  const diff = (Date.now() - ts) / 1000;
  try {
    const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
    if (diff < 60) return rtf.format(0, 'second');
    if (diff < 3600) return rtf.format(-Math.floor(diff / 60), 'minute');
    if (diff < 86400) return rtf.format(-Math.floor(diff / 3600), 'hour');
    if (diff < 604800) return rtf.format(-Math.floor(diff / 86400), 'day');
  } catch {
    /* fall through */
  }
  return new Date(ts).toLocaleDateString(lang);
}

export function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1048576).toFixed(1)} MB`;
}

export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
