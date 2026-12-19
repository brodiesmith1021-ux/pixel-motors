// DOM interface helpers: screens, modals, toasts.
import { el } from '../core/util.js';
import { ICON } from './icons.js';
import { audio } from '../audio/audio.js';

export const uiRoot = () => document.getElementById('ui');
export const stack = []; // open overlay screens (topmost last)
export const anyOverlay = () => stack.length > 0;

export function toast(msg, cls = '') {
  const t = el('div', { class: 'toast ' + cls }, msg);
  const box = document.getElementById('toasts');
  box.append(t);
  while (box.children.length > 4) box.firstChild.remove();
  setTimeout(() => t.remove(), 3700);
}

// Full-screen overlay with a header bar. Returns handles to fill it.
export function openScreen({ title, icon = 'info', onClose, cls = '', right = null }) {
  const head = el('div', { class: 'screen-head' });
  const h = el('h2', { html: (ICON[icon] || '') + `<span>${title}</span>` });
  const closeBtn = el('button', { class: 'btn small', title: 'Close (Esc)', html: ICON.close + '<span>Close</span>' });
  head.append(h);
  if (right) head.append(right);
  head.append(closeBtn);
  const body = el('div', { class: 'screen-body' });
  const root = el('div', { class: 'screen ' + cls }, head, body);
  uiRoot().append(root);
  const handle = {
    root, head, body, title: h,
    close() {
      if (handle.closed) return; handle.closed = true;
      root.remove();
      const i = stack.indexOf(handle); if (i >= 0) stack.splice(i, 1);
      onClose && onClose();
    },
  };
  closeBtn.onclick = () => { audio.ui('back'); handle.close(); };
  stack.push(handle);
  audio.ui('open');
  return handle;
}

// Centered dialog. buttons: [{label, cls, onClick, keep}]
export function modal({ title, body, buttons = [{ label: 'OK', cls: 'primary' }], onClose, wide = false, titleCls = '' }) {
  const mb = el('div', { class: 'mb' });
  if (typeof body === 'string') mb.innerHTML = body; else if (body) mb.append(body);
  const mf = el('div', { class: 'mf' });
  const box = el('div', { class: 'modal panel solid', style: wide ? { width: 'min(860px,100%)' } : {} }, el('div', { class: 'mh' }, el('h2', { class: titleCls }, title)), mb, mf);
  const wrap = el('div', { class: 'modal-wrap' }, box);
  const handle = {
    root: wrap, body: mb,
    close() { if (handle.closed) return; handle.closed = true; wrap.remove(); const i = stack.indexOf(handle); if (i >= 0) stack.splice(i, 1); onClose && onClose(); },
  };
  for (const b of buttons) {
    const btn = el('button', { class: 'btn ' + (b.cls || '') }, b.label);
    if (b.disabled) btn.disabled = true;
    btn.onclick = () => { audio.ui('click'); const r = b.onClick && b.onClick(handle); if (!b.keep && r !== false) handle.close(); };
    mf.append(btn);
  }
  uiRoot().append(wrap);
  stack.push(handle);
  audio.ui('open');
  return handle;
}

export function closeTop() { const t = stack[stack.length - 1]; if (t) { audio.ui('back'); t.close(); return true; } return false; }
export function closeAll() { while (stack.length) stack[stack.length - 1].close(); }

export function statRow(label, v, max = 1, val = null, cls = '') {
  return `<div class="statrow"><span>${label}</span><div class="bar ${cls}"><i style="width:${Math.max(2, Math.min(100, v / max * 100))}%"></i></div><b>${val ?? Math.round(v / max * 100)}</b></div>`;
}

export function fadeTo(fn) {
  const f = document.getElementById('fade');
  f.classList.add('on');
  setTimeout(() => { fn(); setTimeout(() => f.classList.remove('on'), 60); }, 360);
}
