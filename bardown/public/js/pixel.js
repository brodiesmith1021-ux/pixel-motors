// Low-level pixel-art drawing helpers. Everything is drawn at low resolution onto canvases
// with image smoothing disabled and later scaled up with nearest-neighbour filtering.

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0);
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  return [c, g];
}

export function rect(g, x, y, w, h, col) { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
export function px(g, x, y, col) { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), 1, 1); }

/** Filled ellipse made of whole pixels (no anti-aliasing). */
export function ellipse(g, cx, cy, rx, ry, col) {
  g.fillStyle = col;
  cx = Math.round(cx); cy = Math.round(cy);
  const RY = Math.max(0.5, ry), RX = Math.max(0.5, rx);
  for (let y = -Math.ceil(RY); y <= Math.ceil(RY); y++) {
    const t = 1 - (y * y) / (RY * RY); if (t < 0) continue;
    const hw = Math.round(RX * Math.sqrt(t));
    g.fillRect(cx - hw, cy + y, hw * 2 + 1, 1);
  }
}

/** Ellipse outline (ring) of thickness t. */
export function ring(g, cx, cy, rx, ry, col, t = 1) {
  g.fillStyle = col;
  const steps = Math.max(24, Math.round((rx + ry) * 3));
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    g.fillRect(Math.round(cx + Math.cos(a) * rx - t / 2), Math.round(cy + Math.sin(a) * ry - t / 2), t, t);
  }
}

/** Thick pixel line (square brush). */
export function line(g, x0, y0, x1, y1, col, w = 1) {
  g.fillStyle = col;
  const dx = x1 - x0, dy = y1 - y0;
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
  const o = Math.floor(w / 2);
  for (let i = 0; i <= n; i++) {
    const x = Math.round(x0 + (dx * i) / n), y = Math.round(y0 + (dy * i) / n);
    g.fillRect(x - o, y - o, w, w);
  }
}

/** Scanline polygon fill: pts = [[x,y],...] */
export function poly(g, pts, col) {
  g.fillStyle = col;
  let minY = Infinity, maxY = -Infinity;
  for (const p of pts) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
  minY = Math.floor(minY); maxY = Math.ceil(maxY);
  for (let y = minY; y <= maxY; y++) {
    const xs = []; const yy = y + 0.5;
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
      if ((ay <= yy && by > yy) || (by <= yy && ay > yy)) xs.push(ax + ((yy - ay) / (by - ay)) * (bx - ax));
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const x0 = Math.round(xs[i]), x1 = Math.round(xs[i + 1]);
      if (x1 > x0) g.fillRect(x0, y, x1 - x0, 1);
    }
  }
}

/** Ordered (Bayer) dither between two colours, for retro gradients. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export function ditherRect(g, x, y, w, h, colA, colB, t) {
  rect(g, x, y, w, h, colA);
  g.fillStyle = colB;
  const lvl = t * 16;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (BAYER[((y + j) & 3) * 4 + ((x + i) & 3)] < lvl) g.fillRect(x + i, y + j, 1, 1);
}

/** Vertical banded gradient with dithered transitions. stops: [[t, color], ...] */
export function bandGradient(g, x, y, w, h, stops) {
  for (let j = 0; j < h; j++) {
    const t = j / Math.max(1, h - 1);
    let i = 0; while (i < stops.length - 2 && t > stops[i + 1][0]) i++;
    const [t0, c0] = stops[i], [t1, c1] = stops[i + 1];
    const f = Math.max(0, Math.min(1, (t - t0) / Math.max(0.0001, t1 - t0)));
    rect(g, x, y + j, w, 1, c0);
    g.fillStyle = c1;
    const lvl = f * 16;
    for (let k = 0; k < w; k++) if (BAYER[((y + j) & 3) * 4 + ((x + k) & 3)] < lvl) g.fillRect(x + k, y + j, 1, 1);
  }
}

/** Adds a 1px outline around every opaque pixel of a canvas (in place). */
export function outline(canvas, col = '#0a0f2a', diagonal = false) {
  const g = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  const img = g.getImageData(0, 0, w, h); const d = img.data;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) mask[i] = d[i * 4 + 3] > 40 ? 1 : 0;
  const [r, gg, b] = hexToRgb(col);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (mask[i]) continue;
    let hit = (x > 0 && mask[i - 1]) || (x < w - 1 && mask[i + 1]) || (y > 0 && mask[i - w]) || (y < h - 1 && mask[i + w]);
    if (!hit && diagonal) hit = (x > 0 && y > 0 && mask[i - w - 1]) || (x < w - 1 && y > 0 && mask[i - w + 1]) || (x > 0 && y < h - 1 && mask[i + w - 1]) || (x < w - 1 && y < h - 1 && mask[i + w + 1]);
    if (hit) { d[i * 4] = r; d[i * 4 + 1] = gg; d[i * 4 + 2] = b; d[i * 4 + 3] = 255; }
  }
  g.putImageData(img, 0, 0);
  return canvas;
}

export function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const v = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
export function shade(hex, amt) {
  const [r, g, b] = hexToRgb(hex);
  const f = c => Math.max(0, Math.min(255, Math.round(amt >= 0 ? c + (255 - c) * amt : c * (1 + amt))));
  return '#' + [f(r), f(g), f(b)].map(v => v.toString(16).padStart(2, '0')).join('');
}

/** Seeded PRNG so procedural scenery is stable between frames. */
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

/**
 * Crisp pixel text: renders text with the pixel font onto a canvas, thresholds the alpha (no AA),
 * fills with a stepped vertical gradient and adds two outline rings + a drop shadow.
 */
export function pixelText(text, { size = 24, font = 'Pixelify Sans', weight = 700, fill = ['#ffffff'], outlines = ['#0a1a4a', '#050a1f'], shadow = 2, pad = 6 } = {}) {
  const [m, mg] = makeCanvas(10, 10);
  mg.font = `${weight} ${size}px "${font}"`;
  const tw = Math.ceil(mg.measureText(text).width);
  const W = tw + pad * 2 + shadow, H = Math.ceil(size * 1.25) + pad * 2 + shadow;
  const [c, g] = makeCanvas(W, H);
  g.font = mg.font; g.textBaseline = 'top'; g.fillStyle = '#fff';
  g.fillText(text, pad, pad + Math.round(size * 0.05));
  const img = g.getImageData(0, 0, W, H); const d = img.data;
  const mask = new Uint8Array(W * H);
  let top = H, bot = 0;
  for (let i = 0; i < W * H; i++) if (d[i * 4 + 3] > 110) { mask[i] = 1; const y = (i / W) | 0; if (y < top) top = y; if (y > bot) bot = y; }
  const layers = [mask];
  let cur = mask;
  for (let o = 0; o < outlines.length; o++) {
    const nx = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (cur[i] || (x > 0 && cur[i - 1]) || (x < W - 1 && cur[i + 1]) || (y > 0 && cur[i - W]) || (y < H - 1 && cur[i + W])) nx[i] = 1;
    }
    layers.push(nx); cur = nx;
  }
  const out = g.createImageData(W, H); const od = out.data;
  const put = (i, col) => { const [r, gg, b] = hexToRgb(col); od[i * 4] = r; od[i * 4 + 1] = gg; od[i * 4 + 2] = b; od[i * 4 + 3] = 255; };
  // shadow (offset outermost layer)
  const outer = layers[layers.length - 1];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sx = x - shadow, sy = y - shadow;
    if (sx >= 0 && sy >= 0 && outer[sy * W + sx]) put(y * W + x, '#02040f');
  }
  for (let li = layers.length - 1; li >= 1; li--) for (let i = 0; i < W * H; i++) if (layers[li][i]) put(i, outlines[li - 1]);
  const span = Math.max(1, bot - top);
  for (let i = 0; i < W * H; i++) if (mask[i]) {
    const y = (i / W) | 0; const t = (y - top) / span;
    put(i, fill[Math.min(fill.length - 1, Math.floor(t * fill.length))]);
  }
  g.clearRect(0, 0, W, H); g.putImageData(out, 0, 0);
  return c;
}

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const ease = {
  inOut: t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  out: t => 1 - Math.pow(1 - t, 3),
  in: t => t * t * t,
  back: t => { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },
};
