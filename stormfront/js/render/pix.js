// Pixel-art drawing toolkit. Everything draws on integer pixels with no anti-aliasing.
import { rgb, mix, ramp, clamp, mulberry } from '../core/util.js';

export function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
  const x = c.getContext('2d'); x.imageSmoothingEnabled = false;
  return [c, x];
}
export function R(x, X, Y, w, h, col) { x.fillStyle = col; x.fillRect(Math.round(X), Math.round(Y), Math.round(w), Math.round(h)); }
export function P(x, X, Y, col) { x.fillStyle = col; x.fillRect(Math.round(X), Math.round(Y), 1, 1); }
export function H(x, X, Y, w, col) { R(x, X, Y, w, 1, col); }
export function V(x, X, Y, h, col) { R(x, X, Y, 1, h, col); }
// Scanline polygon fill with crisp pixel edges.
export function poly(x, pts, col) {
  x.fillStyle = col;
  let minY = Infinity, maxY = -Infinity;
  for (const p of pts) { if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1]; }
  minY = Math.floor(minY); maxY = Math.ceil(maxY);
  const n = pts.length;
  for (let y = minY; y < maxY; y++) {
    const cy = y + 0.5, xs = [];
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const [x1, y1] = pts[j], [x2, y2] = pts[i];
      if ((y1 <= cy && y2 > cy) || (y2 <= cy && y1 > cy)) xs.push(x1 + (cy - y1) / (y2 - y1) * (x2 - x1));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) { const a = Math.round(xs[k]), b = Math.round(xs[k + 1]); if (b > a) x.fillRect(a, y, b - a, 1); }
  }
}
export function disc(x, cx, cy, r, col) {
  x.fillStyle = col;
  for (let y = -Math.ceil(r); y <= Math.ceil(r); y++) {
    const w = Math.sqrt(Math.max(0, r * r - (y + 0.5) * (y + 0.5)));
    if (w > 0) x.fillRect(Math.round(cx - w), Math.round(cy + y), Math.round(w * 2) || 1, 1);
  }
}
export function ellipse(x, cx, cy, rx, ry, col) {
  x.fillStyle = col;
  for (let y = -Math.ceil(ry); y <= Math.ceil(ry); y++) {
    const t = (y + 0.5) / ry; if (Math.abs(t) > 1) continue;
    const w = rx * Math.sqrt(1 - t * t);
    x.fillRect(Math.round(cx - w), Math.round(cy + y), Math.max(1, Math.round(w * 2)), 1);
  }
}
export function line(x, x0, y0, x1, y1, col) {
  x.fillStyle = col;
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let e = dx + dy, guard = 0;
  while (guard++ < 4000) { x.fillRect(x0, y0, 1, 1); if (x0 === x1 && y0 === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
}
export function dither(x, X, Y, w, h, col, phase = 0, step = 2) {
  x.fillStyle = col;
  for (let yy = 0; yy < h; yy++) for (let xx = (yy + phase) % step; xx < w; xx += step) x.fillRect(X + xx, Y + yy, 1, 1);
}
export function vgrad(x, X, Y, w, h, cols) { // banded vertical gradient (dithered seams)
  const n = cols.length - 1;
  for (let yy = 0; yy < h; yy++) {
    const t = yy / Math.max(1, h - 1) * n, i = Math.min(n - 1, Math.floor(t)), f = t - i;
    x.fillStyle = mix(cols[i], cols[i + 1], Math.round(f * 4) / 4);
    x.fillRect(X, Y + yy, w, 1);
  }
}

// Outline pass: pixels bordering transparency are darkened; top edges get a rim light.
export function outline(c, darkAmt = 0.55, rim = 0.18, mode = 'dark') {
  const x = c.getContext('2d');
  const W = c.width, Hh = c.height;
  const im = x.getImageData(0, 0, W, Hh), d = im.data;
  const a = i => d[i * 4 + 3] > 20;
  const out = new Uint8Array(W * Hh);
  for (let y = 0; y < Hh; y++) for (let xx = 0; xx < W; xx++) {
    const i = y * W + xx; if (!a(i)) continue;
    const up = y > 0 && a(i - W), dn = y < Hh - 1 && a(i + W), lf = xx > 0 && a(i - 1), rt = xx < W - 1 && a(i + 1);
    if (!dn || !lf || !rt) out[i] = 1; else if (!up) out[i] = 2;
  }
  for (let i = 0; i < W * Hh; i++) {
    if (!out[i]) continue;
    const o = i * 4;
    if (out[i] === 1) { const k = 1 - darkAmt; d[o] = d[o] * k + 4; d[o + 1] = d[o + 1] * k + 5; d[o + 2] = d[o + 2] * k + 12; }
    else if (rim > 0) { d[o] += (255 - d[o]) * rim; d[o + 1] += (255 - d[o + 1]) * rim; d[o + 2] += (255 - d[o + 2]) * rim; }
  }
  void mode;
  x.putImageData(im, 0, 0);
}
// Shade a part drawn on its own canvas: vertical light ramp using source-atop.
export function shadeBands(c, bands) { // bands: [[y0, y1, color, alpha]]
  const x = c.getContext('2d');
  x.save(); x.globalCompositeOperation = 'source-atop';
  for (const [y0, y1, col, a] of bands) { x.globalAlpha = a ?? 1; x.fillStyle = col; x.fillRect(0, Math.round(y0), c.width, Math.round(y1 - y0)); }
  x.restore();
}
export function atop(c, fn) { const x = c.getContext('2d'); x.save(); x.globalCompositeOperation = 'source-atop'; fn(x); x.restore(); }

// Tiny 3x5 pixel font for signage and water towers.
const F35 = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111', F: '111100110100100', G: '011100101101011', H: '101101111101101',
  I: '111010010010111', J: '001001001101010', K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010', P: '110101110100100',
  Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010', U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101',
  Y: '101101010010010', Z: '111001010100111', 0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110', 4: '101101111001001', 5: '111100110001110',
  6: '011100111101111', 7: '111001010010010', 8: '111101111101111', 9: '111101111001110', '-': '000000111000000', '.': '000000000000010', "'": '010010000000000', '/': '001001010100100', ' ': '000000000000000', '&': '010101010101011',
};
export function text35(x, str, X, Y, col, scale = 1) {
  str = String(str).toUpperCase();
  let cx = X;
  for (const ch of str) {
    const g = F35[ch] || F35[' '];
    for (let i = 0; i < 15; i++) if (g[i] === '1') R(x, cx + (i % 3) * scale, Y + Math.floor(i / 3) * scale, scale, scale, col);
    cx += 4 * scale;
  }
  return cx - X;
}
export const text35w = (str, scale = 1) => String(str).length * 4 * scale - scale;

export { rgb, mix, ramp, clamp, mulberry };
