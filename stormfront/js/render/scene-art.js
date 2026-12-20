// Painted scene backdrops built from the player-supplied reference pictures
// (tools/build_scene_art.py writes assets/scenes/*.jpg). Settings can switch back to the
// code-drawn scenes.
import { settings } from '../core/state.js';

export const SCENE = { menu: null, garage: null, drive: null, driveTile: null, ready: false };
// Where things sit inside the painted pictures (picture pixels), so the real buttons can be
// laid exactly over the painted ones.
export const MENU_ART = { w: 525, h: 285, buttons: { x: 24, y: 103, w: 141, h: 30, step: 30.2 } };
export const GARAGE_ART = { w: 750, h: 194, menu: { x: 641, y: 69, w: 101, items: [69, 95, 117, 140, 163], h: 22 } };
export const DRIVE_ART = { h: 222 }; // picture bottom is the bottom of the guardrail

export const painted = () => false; // the reference pictures are art direction only; every scene is drawn

const loadImg = src => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });

let promise = null;
export function preloadSceneArt() {
  if (promise) return promise;
  promise = Promise.all(['menu', 'garage', 'drive'].map(async k => { SCENE[k] = await loadImg(`assets/scenes/${k}.jpg`); })).then(() => {
    if (SCENE.drive) SCENE.driveTile = seamless(SCENE.drive, 90);
    SCENE.ready = true;
  });
  return promise;
}

// A horizontally tileable copy: the last `o` columns cross-fade into the first ones.
function seamless(img, o) {
  const w = img.width, h = img.height;
  const cv = document.createElement('canvas'); cv.width = w - o; cv.height = h;
  const g = cv.getContext('2d');
  g.drawImage(img, 0, 0);
  const t = document.createElement('canvas'); t.width = o; t.height = h;
  const tg = t.getContext('2d');
  tg.drawImage(img, w - o, 0, o, h, 0, 0, o, h);
  tg.globalCompositeOperation = 'destination-in';
  const gr = tg.createLinearGradient(0, 0, o, 0); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  tg.fillStyle = gr; tg.fillRect(0, 0, o, h);
  g.drawImage(t, 0, 0);
  return cv;
}

// Fit a picture of size (iw, ih) into a box: 'cover' fills it, 'contain' shows all of it.
export function fitRect(iw, ih, W, H, mode = 'cover') {
  const s = mode === 'cover' ? Math.max(W / iw, H / ih) : Math.min(W / iw, H / ih);
  return { s, x: (W - iw * s) / 2, y: (H - ih * s) / 2, w: iw * s, h: ih * s };
}
