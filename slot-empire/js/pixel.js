/* SLOT EMPIRE - pixel-art drawing toolkit.
   Everything is drawn into small low-resolution canvases that are scaled up with
   nearest-neighbour filtering, so every shape stays on the pixel grid. */
(function () {
  'use strict';
  const SE = window.SE;
  const P = SE.P = {};

  // ---------------------------------------------------------------- utils
  P.canvas = function (w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0);
    const x = c.getContext('2d');
    x.imageSmoothingEnabled = false;
    return [c, x];
  };
  P.rng = function (seed) {
    let s = (seed >>> 0) || 1;
    return function () { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; };
  };
  const rgbCache = {};
  P.rgb = function (hex) {
    let c = rgbCache[hex];
    if (c) return c;
    let h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    c = [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)];
    rgbCache[hex] = c; return c;
  };
  P.mix = function (a, b, t) {
    const A = P.rgb(a), B = P.rgb(b);
    const r = Math.round(A[0] + (B[0] - A[0]) * t), g = Math.round(A[1] + (B[1] - A[1]) * t), bl = Math.round(A[2] + (B[2] - A[2]) * t);
    return '#' + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1);
  };
  P.shade = (c, k) => k >= 0 ? P.mix(c, '#ffffff', k) : P.mix(c, '#000000', -k);
  P.rgba = function (hex, a) { const c = P.rgb(hex); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; };

  // ---------------------------------------------------------------- primitives
  P.rect = function (x, X, Y, w, h, c) { if (c) x.fillStyle = c; x.fillRect(X | 0, Y | 0, w | 0, h | 0); };
  P.dot = function (x, X, Y, c) { x.fillStyle = c; x.fillRect(X | 0, Y | 0, 1, 1); };
  P.hline = (x, X, Y, w, c) => P.rect(x, X, Y, w, 1, c);
  P.vline = (x, X, Y, h, c) => P.rect(x, X, Y, 1, h, c);
  P.frame = function (x, X, Y, w, h, c) { P.rect(x, X, Y, w, 1, c); P.rect(x, X, Y + h - 1, w, 1); P.rect(x, X, Y, 1, h); P.rect(x, X + w - 1, Y, 1, h); };
  // rect with 1px cut corners
  P.rrect = function (x, X, Y, w, h, c, r) {
    r = r || 1; x.fillStyle = c;
    for (let i = 0; i < r; i++) x.fillRect(X + r - i, Y + i, w - (r - i) * 2, 1), x.fillRect(X + r - i, Y + h - 1 - i, w - (r - i) * 2, 1);
    x.fillRect(X, Y + r, w, h - r * 2);
  };
  P.line = function (x, x0, y0, x1, y1, c) {
    x.fillStyle = c; x0 |= 0; y0 |= 0; x1 |= 0; y1 |= 0;
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let e = dx + dy;
    for (let i = 0; i < 2000; i++) {
      x.fillRect(x0, y0, 1, 1);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * e;
      if (e2 >= dy) { e += dy; x0 += sx; }
      if (e2 <= dx) { e += dx; y0 += sy; }
    }
  };
  P.circle = function (x, cx, cy, r, c) {
    x.fillStyle = c;
    for (let dy = -r; dy <= r; dy++) {
      const w = Math.floor(Math.sqrt(r * r - dy * dy) + 0.35);
      x.fillRect((cx - w) | 0, (cy + dy) | 0, w * 2 + 1, 1);
    }
  };
  P.ellipse = function (x, cx, cy, rx, ry, c) {
    x.fillStyle = c;
    for (let dy = -ry; dy <= ry; dy++) {
      const w = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry))) + 0.3);
      x.fillRect((cx - w) | 0, (cy + dy) | 0, w * 2 + 1, 1);
    }
  };
  // stepped (banded) radial glow, the pixel-art way to light things
  P.glow = function (x, cx, cy, r, c, a, steps) {
    steps = steps || 4;
    const op = x.globalCompositeOperation;
    x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < steps; i++) {
      const rr = Math.round(r * (1 - i / steps));
      if (rr < 1) break;
      x.fillStyle = P.rgba(c, a / steps);
      for (let dy = -rr; dy <= rr; dy++) {
        const w = Math.floor(Math.sqrt(rr * rr - dy * dy));
        x.fillRect((cx - w) | 0, (cy + dy) | 0, w * 2 + 1, 1);
      }
    }
    x.globalCompositeOperation = op;
  };
  P.ellipseGlow = function (x, cx, cy, rx, ry, c, a, steps) {
    steps = steps || 4;
    const op = x.globalCompositeOperation;
    x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < steps; i++) {
      const k = 1 - i / steps;
      P.ellipse(x, cx, cy, Math.max(1, Math.round(rx * k)), Math.max(1, Math.round(ry * k)), P.rgba(c, a / steps));
    }
    x.globalCompositeOperation = op;
  };
  // light cone from (cx,top) widening down to (bottom)
  P.cone = function (x, cx, top, bottom, w0, w1, c, a, steps) {
    steps = steps || 3;
    const op = x.globalCompositeOperation;
    x.globalCompositeOperation = 'lighter';
    for (let s = 0; s < steps; s++) {
      const k = 1 - s / steps;
      x.fillStyle = P.rgba(c, a / steps);
      for (let y = top; y < bottom; y++) {
        const t = (y - top) / (bottom - top);
        const hw = Math.round((w0 + (w1 - w0) * t) * k / 2);
        x.fillRect(cx - hw, y, hw * 2, 1);
      }
    }
    x.globalCompositeOperation = op;
  };

  // smooth value noise in [0,1] (for organic rust, clouds, stains)
  P.noise = function (seed, cell) {
    cell = cell || 8;
    const h = (i, j) => { let n = (i * 374761393 + j * 668265263 + seed * 982451653) | 0; n = (n ^ (n >>> 13)) * 1274126177; return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
    const sm = t => t * t * (3 - 2 * t);
    const one = (x, y, c) => {
      const gx = x / c, gy = y / c, i = Math.floor(gx), j = Math.floor(gy), fx = sm(gx - i), fy = sm(gy - j);
      const a = h(i, j), b = h(i + 1, j), cc = h(i, j + 1), d = h(i + 1, j + 1);
      return a + (b - a) * fx + (cc - a) * fy + (a - b - cc + d) * fx * fy;
    };
    return (x, y) => one(x, y, cell) * 0.6 + one(x + 31, y + 17, cell / 2) * 0.28 + one(x + 7, y + 3, cell / 4) * 0.12;
  };

  // ---------------------------------------------------------------- dithering
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16);
  P.bayer = (X, Y) => BAYER[(Y & 3) * 4 + (X & 3)];
  // vertical dithered gradient through a list of colors
  P.vgrad = function (x, X, Y, w, h, cols) {
    X |= 0; Y |= 0; w |= 0; h |= 0;
    if (w <= 0 || h <= 0) return;
    const img = x.getImageData(X, Y, w, h); const d = img.data;
    const rc = cols.map(P.rgb); const n = rc.length - 1;
    for (let j = 0; j < h; j++) {
      const t = (j / Math.max(1, h - 1)) * n;
      const i0 = Math.min(n - 1, Math.floor(t)); const f = t - i0;
      for (let i = 0; i < w; i++) {
        const c = f > P.bayer(X + i, Y + j) ? rc[Math.min(n, i0 + 1)] : rc[i0];
        const o = (j * w + i) * 4;
        d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255;
      }
    }
    x.putImageData(img, X, Y);
  };
  // checker-dither fill (50% pattern) between two colors
  P.dither = function (x, X, Y, w, h, c1, c2, density) {
    density = density === undefined ? 0.5 : density;
    x.fillStyle = c1; x.fillRect(X, Y, w, h);
    x.fillStyle = c2;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (P.bayer(X + i, Y + j) < density) x.fillRect(X + i, Y + j, 1, 1);
  };

  // ---------------------------------------------------------------- sprites from strings
  // rows: array of strings; pal: {char: color}; '.' or ' ' = transparent
  P.sprite = function (rows, pal, scale) {
    scale = scale || 1;
    const h = rows.length, w = rows[0].length;
    const [c, x] = P.canvas(w * scale, h * scale);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const ch = rows[j][i];
      if (ch === '.' || ch === ' ' || ch === undefined) continue;
      const col = pal[ch]; if (!col) continue;
      x.fillStyle = col; x.fillRect(i * scale, j * scale, scale, scale);
    }
    return c;
  };
  // procedural sprite: fn(x,y) => color|null, followed by an automatic dark outline
  P.make = function (w, h, fn, outline) {
    const [c, x] = P.canvas(w, h);
    const grid = [];
    for (let j = 0; j < h; j++) { grid.push([]); for (let i = 0; i < w; i++) grid[j].push(fn(i, j)); }
    if (outline) {
      const og = grid.map(r => r.slice());
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        if (grid[j][i]) continue;
        const n = (grid[j - 1] && grid[j - 1][i]) || (grid[j + 1] && grid[j + 1][i]) || grid[j][i - 1] || grid[j][i + 1];
        if (n) og[j][i] = outline;
      }
      for (let j = 0; j < h; j++) grid[j] = og[j];
    }
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (grid[j][i]) { x.fillStyle = grid[j][i]; x.fillRect(i, j, 1, 1); }
    return c;
  };
  // add a 1px outline around any existing sprite canvas
  P.outline = function (src, col) {
    const w = src.width + 2, h = src.height + 2;
    const [c, x] = P.canvas(w, h);
    const sd = src.getContext('2d').getImageData(0, 0, src.width, src.height).data;
    const a = (i, j) => i >= 0 && j >= 0 && i < src.width && j < src.height && sd[(j * src.width + i) * 4 + 3] > 0;
    x.fillStyle = col;
    for (let j = -1; j <= src.height; j++) for (let i = -1; i <= src.width; i++) {
      if (a(i, j)) continue;
      if (a(i - 1, j) || a(i + 1, j) || a(i, j - 1) || a(i, j + 1)) x.fillRect(i + 1, j + 1, 1, 1);
    }
    x.drawImage(src, 1, 1);
    return c;
  };
  // tint every opaque pixel of a sprite with one color (for silhouettes/flash)
  P.tint = function (src, col) {
    const [c, x] = P.canvas(src.width, src.height);
    x.drawImage(src, 0, 0);
    x.globalCompositeOperation = 'source-in';
    x.fillStyle = col; x.fillRect(0, 0, c.width, c.height);
    return c;
  };
  P.flipX = function (src) {
    const [c, x] = P.canvas(src.width, src.height);
    x.translate(src.width, 0); x.scale(-1, 1); x.drawImage(src, 0, 0);
    return c;
  };
  P.scaleUp = function (src, k) {
    const [c, x] = P.canvas(src.width * k, src.height * k);
    x.imageSmoothingEnabled = false; x.drawImage(src, 0, 0, c.width, c.height);
    return c;
  };

  // ---------------------------------------------------------------- bitmap font (5x7)
  const F = {
    A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110',
    C: '01110 10001 10000 10000 10000 10001 01110', D: '11110 10001 10001 10001 10001 10001 11110',
    E: '11111 10000 10000 11110 10000 10000 11111', F: '11111 10000 10000 11110 10000 10000 10000',
    G: '01110 10001 10000 10111 10001 10001 01111', H: '10001 10001 10001 11111 10001 10001 10001',
    I: '11111 00100 00100 00100 00100 00100 11111', J: '00111 00010 00010 00010 00010 10010 01100',
    K: '10001 10010 10100 11000 10100 10010 10001', L: '10000 10000 10000 10000 10000 10000 11111',
    M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 11001 10101 10011 10001 10001 10001',
    O: '01110 10001 10001 10001 10001 10001 01110', P: '11110 10001 10001 11110 10000 10000 10000',
    Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001',
    S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100',
    U: '10001 10001 10001 10001 10001 10001 01110', V: '10001 10001 10001 10001 10001 01010 00100',
    W: '10001 10001 10001 10101 10101 10101 01010', X: '10001 10001 01010 00100 01010 10001 10001',
    Y: '10001 10001 01010 00100 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111',
    0: '01110 10011 10101 10101 10101 11001 01110', 1: '00100 01100 00100 00100 00100 00100 01110',
    2: '01110 10001 00001 00110 01000 10000 11111', 3: '11110 00001 00001 01110 00001 00001 11110',
    4: '00010 00110 01010 10010 11111 00010 00010', 5: '11111 10000 11110 00001 00001 10001 01110',
    6: '00110 01000 10000 11110 10001 10001 01110', 7: '11111 00001 00010 00100 01000 01000 01000',
    8: '01110 10001 10001 01110 10001 10001 01110', 9: '01110 10001 10001 01111 00001 00010 01100',
    $: '00100 01111 10100 01110 00101 11110 00100', '!': '00100 00100 00100 00100 00100 00000 00100',
    '.': '00000 00000 00000 00000 00000 00000 00100', ',': '00000 00000 00000 00000 00000 00100 01000',
    ':': '00000 00100 00000 00000 00000 00100 00000', '-': '00000 00000 00000 11111 00000 00000 00000',
    '+': '00000 00100 00100 11111 00100 00100 00000', '%': '11001 11010 00010 00100 01000 01011 10011',
    "'": '00100 00100 01000 00000 00000 00000 00000', '/': '00001 00010 00010 00100 01000 01000 10000',
    '?': '01110 10001 00001 00110 00100 00000 00100', 'x': '00000 00000 10001 01010 00100 01010 10001',
    ' ': '00000 00000 00000 00000 00000 00000 00000', '*': '00100 10101 01110 11111 01110 10101 00100'
  };
  const FONT = {};
  for (const k in F) FONT[k] = F[k].split(' ').map(r => r.split('').map(Number));
  P.textWidth = (s, sc) => (sc || 1) * (s.length * 6 - 1);
  P.text = function (x, s, X, Y, c, sc, shadow) {
    sc = sc || 1; s = String(s).toUpperCase();
    if (shadow) P.text(x, s, X + sc, Y + sc, shadow, sc);
    x.fillStyle = c;
    let cx = X | 0;
    for (const ch of s) {
      const g = FONT[ch] || FONT['?'];
      for (let j = 0; j < 7; j++) for (let i = 0; i < 5; i++) if (g[j][i]) x.fillRect(cx + i * sc, (Y | 0) + j * sc, sc, sc);
      cx += 6 * sc;
    }
  };
  P.textC = function (x, s, cx, Y, c, sc, shadow) { P.text(x, s, Math.round(cx - P.textWidth(String(s), sc) / 2), Y, c, sc, shadow); };
  // chunky outlined sign text: draws outline, then a 2-tone fill
  P.signText = function (x, s, cx, Y, sc, top, bottom, outline) {
    const w = P.textWidth(s, sc), h = 7 * sc;
    const [c, cx2] = P.canvas(w, h);
    P.text(cx2, s, 0, 0, top, sc);
    // bottom half color
    cx2.globalCompositeOperation = 'source-atop';
    cx2.fillStyle = bottom; cx2.fillRect(0, Math.ceil(h * 0.55), w, h);
    cx2.fillStyle = 'rgba(255,255,255,0.55)'; cx2.fillRect(0, 0, w, sc);
    const o = P.outline(c, outline || '#1a0c12');
    const X = Math.round(cx - o.width / 2);
    x.drawImage(P.tint(o, 'rgba(0,0,0,0.5)'), X + 1, Y + 1);
    x.drawImage(o, X, Y);
    return o.width;
  };
})();
