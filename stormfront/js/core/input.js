// Keyboard and touch input. Scenes read `input.down(action)` / `input.pressed(action)`.
import { el } from './util.js';
import { settings } from './state.js';
import { ICON } from '../ui/icons.js';

const MAP = {
  left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'],
  brake: ['Space'], interact: ['KeyE', 'Enter'], photo: ['KeyC'], scan: ['KeyR'], probe: ['KeyP'], drone: ['KeyF'],
  radar: ['KeyM', 'Tab'], map: ['KeyN'], uturn: ['KeyT'], anchor: ['KeyH'], lights: ['KeyL'], pause: ['Escape'], contracts: ['KeyJ'],
};
const keys = new Set(), edge = new Set(), virt = new Set(), vedge = new Set();
export const input = {
  down(a) { return (MAP[a] || []).some(k => keys.has(k)) || virt.has(a); },
  pressed(a) { return (MAP[a] || []).some(k => edge.has(k)) || vedge.has(a); },
  endFrame() { edge.clear(); vedge.clear(); },
  press(a) { vedge.add(a); },
  touchMode: false,
};
addEventListener('keydown', e => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) return;
  if (!keys.has(e.code)) edge.add(e.code);
  keys.add(e.code);
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); virt.clear(); });

export function isTouchDevice() {
  if (settings.touch === 'on') return true;
  if (settings.touch === 'off') return false;
  return matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
}

// Build on-screen controls for a scene. layout: 'drive' | 'walk' | null
export function touchControls(layout, extra = []) {
  const root = document.getElementById('touch');
  root.innerHTML = '';
  virt.clear();
  input.touchMode = !!layout && isTouchDevice();
  document.body.classList.toggle('touch-drive', input.touchMode && layout === 'drive');
  if (!input.touchMode) { root.classList.add('hidden'); return; }
  root.classList.remove('hidden');
  const btn = (action, html, style, cls = '', hold = true) => {
    const b = el('div', { class: 'tbtn ' + cls, html });
    Object.assign(b.style, style);
    const on = e => { e.preventDefault(); b.classList.add('down'); if (hold) virt.add(action); vedge.add(action); };
    const off = e => { e.preventDefault(); b.classList.remove('down'); virt.delete(action); };
    b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off);
    root.append(b);
    return b;
  };
  const sb = 'calc(14px + env(safe-area-inset-bottom, 0px))';
  if (layout === 'drive') {
    btn('left', 'BRAKE<br>REV', { left: 'calc(14px + env(safe-area-inset-left,0px))', bottom: sb, width: '92px', height: '92px', textAlign: 'center', lineHeight: '1.1' }, 'pedal');
    btn('right', 'GAS', { right: 'calc(14px + env(safe-area-inset-right,0px))', bottom: sb, width: '100px', height: '112px' }, 'pedal');
  } else if (layout === 'walk') {
    btn('left', ICON.left, { left: 'calc(14px + env(safe-area-inset-left,0px))', bottom: sb, width: '78px', height: '78px' });
    btn('right', ICON.right, { left: 'calc(104px + env(safe-area-inset-left,0px))', bottom: sb, width: '78px', height: '78px' });
    btn('interact', 'USE', { right: 'calc(14px + env(safe-area-inset-right,0px))', bottom: sb, width: '84px', height: '84px' }, '', false);
  }
  for (const e of extra) btn(e.action, e.html, e.style, e.cls || '', e.hold);
}
