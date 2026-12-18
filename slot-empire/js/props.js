/* SLOT EMPIRE - reusable pixel-art props shared by the location scenes. */
(function () {
  'use strict';
  const SE = window.SE, P = SE.P;
  const R = SE.PROPS = {};

  // brick wall with per-brick color variation, mortar and grime
  R.bricks = function (x, X, Y, w, h, pal, rnd, opts) {
    opts = opts || {};
    const bw = opts.bw || 10, bh = opts.bh || 5;
    P.rect(x, X, Y, w, h, pal.mortar);
    for (let row = 0; row * bh < h; row++) {
      const off = (row % 2) * (bw / 2);
      for (let col = -1; col * bw < w + bw; col++) {
        const bx = X + col * bw + off, by = Y + row * bh;
        const v = rnd();
        const c = v < 0.2 ? pal.b2 : v < 0.38 ? pal.b3 : pal.b1;
        const x0 = Math.max(X, bx), x1 = Math.min(X + w, bx + bw - 1);
        if (x1 <= x0) continue;
        P.rect(x, x0, by, x1 - x0, bh - 1, c);
        P.rect(x, x0, by, x1 - x0, 1, P.shade(c, 0.08));
        if (rnd() < 0.12) P.dot(x, x0 + (rnd() * (x1 - x0)), by + 1 + (rnd() * (bh - 2)), P.shade(c, -0.25));
      }
    }
    // grime toward the ground
    if (opts.grime !== false) {
      for (let j = 0; j < h; j++) {
        const t = j / h;
        if (t < 0.55) continue;
        const d = (t - 0.55) / 0.45 * 0.55;
        x.fillStyle = 'rgba(8,4,14,' + (d * 0.5).toFixed(3) + ')';
        x.fillRect(X, Y + j, w, 1);
      }
      // water stains
      for (let i = 0; i < w / 40; i++) {
        const sx = X + rnd() * w, sy = Y + rnd() * h * 0.6, sl = 10 + rnd() * 30;
        x.fillStyle = 'rgba(10,6,18,0.18)'; x.fillRect(sx | 0, sy | 0, 2 + (rnd() * 3 | 0), sl | 0);
      }
    }
  };

  R.pavement = function (x, X, Y, w, h, cols, rnd) {
    P.vgrad(x, X, Y, w, h, cols);
    for (let i = 0; i < w * h / 90; i++) P.dot(x, X + rnd() * w, Y + rnd() * h, rnd() < 0.5 ? P.shade(cols[0], 0.06) : P.shade(cols[1], -0.15));
    // cracks
    for (let i = 0; i < w / 60; i++) {
      let cx = X + rnd() * w, cy = Y + 2 + rnd() * (h - 4);
      for (let k = 0; k < 10; k++) { P.dot(x, cx, cy, P.shade(cols[1], -0.35)); cx += rnd() < 0.5 ? 1 : -1 + (rnd() * 3 | 0); cy += rnd() < 0.6 ? 0 : 1; }
    }
  };

  R.puddle = function (x, cx, cy, rx, ry, base, hi) {
    P.ellipse(x, cx, cy, rx, ry, P.shade(base, -0.3));
    P.ellipse(x, cx, cy, rx - 1, Math.max(1, ry - 1), base);
    P.hline(x, cx - rx + 3, cy - 1, Math.max(1, rx * 0.6 | 0), hi);
    P.hline(x, cx + 1, cy + 1, Math.max(1, rx * 0.4 | 0), P.shade(hi, -0.3));
  };

  R.trashCan = function (x, X, F, rnd, rusty) {
    const w = 18, h = 24, Y = F - h;
    P.rect(x, X + 1, Y + 3, w - 2, h - 3, '#5d5a6e');
    for (let i = 0; i < w - 2; i += 3) P.rect(x, X + 2 + i, Y + 4, 1, h - 5, '#4a4758');
    P.rect(x, X + 1, Y + 3, 2, h - 3, '#7c7990'); P.rect(x, X + w - 3, Y + 3, 2, h - 3, '#3c3a4a');
    P.rect(x, X + 2, Y + 9, w - 4, 1, '#3c3a4a'); P.rect(x, X + 2, Y + 17, w - 4, 1, '#3c3a4a');
    P.rect(x, X, Y, w, 4, '#6e6b82'); P.rect(x, X, Y, w, 1, '#8e8ba4'); P.rect(x, X + 6, Y - 2, 6, 2, '#5d5a6e');
    if (rusty) for (let i = 0; i < 9; i++) P.dot(x, X + 2 + rnd() * (w - 4), Y + 4 + rnd() * (h - 6), rnd() < 0.5 ? '#7a3d22' : '#9c5328');
    // dent
    P.rect(x, X + 5, Y + 12, 3, 3, '#4a4758');
    P.rect(x, X, F - 1, w, 1, '#1a1424');
  };

  R.bag = function (x, cx, F, s, col) {
    col = col || '#1e1b28';
    P.ellipse(x, cx, F - 5 * s, 7 * s, 5 * s, col);
    P.ellipse(x, cx - 2 * s, F - 6 * s, 4 * s, 3 * s, P.shade(col, 0.08));
    P.rect(x, cx - 1, F - 11 * s, 3, 2 * s, col);
    P.dot(x, cx - 3 * s, F - 8 * s, P.shade(col, 0.4)); P.dot(x, cx - 4 * s, F - 7 * s, P.shade(col, 0.25));
    P.hline(x, cx - 6 * s, F - 1, 12 * s, '#0c0a12');
  };

  R.sodaCan = function (x, X, Y, col, rot) {
    if (rot) { P.rect(x, X, Y, 6, 3, col); P.rect(x, X, Y, 1, 3, '#c8ccd8'); P.rect(x, X + 5, Y, 1, 3, '#9aa0b8'); P.hline(x, X + 1, Y, 4, P.shade(col, 0.3)); }
    else { P.rect(x, X, Y, 3, 5, col); P.rect(x, X, Y, 3, 1, '#c8ccd8'); P.vline(x, X, Y + 1, 4, P.shade(col, 0.3)); }
  };
  R.bottle = function (x, X, Y, col, lying) {
    if (lying) { P.rect(x, X, Y, 7, 3, col); P.rect(x, X + 7, Y + 1, 3, 1, col); P.hline(x, X + 1, Y, 4, P.shade(col, 0.4)); }
    else { P.rect(x, X, Y + 3, 3, 6, col); P.rect(x, X + 1, Y, 1, 3, col); P.vline(x, X, Y + 4, 3, P.shade(col, 0.45)); }
  };
  R.paper = function (x, X, Y) { P.rect(x, X, Y, 7, 4, '#c8c0b0'); P.rect(x, X + 1, Y + 1, 4, 1, '#8a8478'); P.rect(x, X + 1, Y + 3, 5, 1, '#9a9488'); P.dot(x, X + 6, Y, '#8a8478'); };
  R.banana = function (x, X, Y) { P.rect(x, X, Y + 2, 6, 1, '#e8c020'); P.rect(x, X + 1, Y + 1, 2, 1, '#e8c020'); P.rect(x, X + 4, Y, 1, 2, '#c09010'); P.dot(x, X, Y + 1, '#5a4010'); };

  R.dumpster = function (x, X, F) {
    const w = 46, h = 28, Y = F - h;
    P.rect(x, X, Y + 4, w, h - 6, '#1f4a3a'); P.rect(x, X, Y + 4, w, 2, '#2e6650');
    for (let i = 6; i < w - 4; i += 8) P.rect(x, X + i, Y + 8, 2, h - 14, '#183a2e');
    P.rect(x, X - 2, Y, w + 4, 5, '#245544'); P.rect(x, X - 2, Y, w + 4, 1, '#3a7a60');
    P.rect(x, X + 3, F - 2, 4, 2, '#111'); P.rect(x, X + w - 7, F - 2, 4, 2, '#111');
    P.rect(x, X + 4, Y + 12, 10, 4, '#d8d0b8'); P.rect(x, X + 5, Y + 13, 8, 1, '#3a3a3a');
    P.rect(x, X + 20, Y - 3, 8, 4, '#1e1b28'); P.rect(x, X + 30, Y - 2, 5, 3, '#c8c0b0');
  };

  R.crate = function (x, X, F, w, h, col) {
    col = col || '#7a5230';
    const Y = F - h;
    P.rect(x, X, Y, w, h, P.shade(col, -0.35));
    P.rect(x, X + 1, Y + 1, w - 2, h - 2, col);
    for (let j = Y + 4; j < F - 2; j += 5) P.hline(x, X + 1, j, w - 2, P.shade(col, -0.2));
    P.line(x, X + 1, Y + 1, X + w - 2, F - 2, P.shade(col, -0.3));
    P.hline(x, X + 1, Y + 1, w - 2, P.shade(col, 0.2));
  };

  // chain link fence section
  R.fence = function (x, X0, X1, top, F, col, post) {
    const c = col || '#3e3c62';
    for (let X = X0; X < X1; X++) for (let Y = top; Y < F; Y++) {
      const a = (X + Y) % 6, b = (X - Y + 600) % 6;
      if (a === 0 || b === 0) P.dot(x, X, Y, c);
    }
    P.rect(x, X0, top, X1 - X0, 2, post || '#55537a');
    for (let X = X0; X < X1; X += 48) { P.rect(x, X, top - 3, 3, F - top + 3, post || '#55537a'); P.vline(x, X, top - 3, F - top + 3, '#6e6c96'); }
  };

  // distant city silhouette with windows
  R.city = function (x, X, W, base, minH, maxH, col, winCols, rnd, density) {
    let bx = X;
    while (bx < X + W) {
      const bw = 10 + (rnd() * 22 | 0), bh = minH + rnd() * (maxH - minH) | 0;
      P.rect(x, bx, base - bh, bw, bh, col);
      if (rnd() < 0.3) P.rect(x, bx + (bw / 2 | 0), base - bh - 6, 1, 6, col);
      if (rnd() < 0.2) P.rect(x, bx + 2, base - bh - 3, bw - 4, 3, col);
      for (let wy = base - bh + 3; wy < base - 2; wy += 4) for (let wx = bx + 2; wx < bx + bw - 2; wx += 3)
        if (rnd() < (density || 0.25)) P.dot(x, wx, wy, winCols[(rnd() * winCols.length) | 0]);
      bx += bw + (rnd() * 3 | 0);
    }
  };

  R.moon = function (x, cx, cy, r) {
    P.glow(x, cx, cy, r * 3, '#6a52a8', 0.35, 5);
    P.circle(x, cx, cy, r, '#d8c8ec'); P.circle(x, cx - 1, cy - 1, r - 1, '#ece2f8');
    P.circle(x, cx + 3, cy - 2, 2, '#c8b6e0'); P.circle(x, cx - 4, cy + 3, 2, '#c8b6e0'); P.circle(x, cx + 2, cy + 5, 1, '#c8b6e0');
  };

  R.cloud = function (x, cx, cy, w, col, hi) {
    for (let i = 0; i < w / 6; i++) P.ellipse(x, cx - w / 2 + i * 6 + 3, cy + Math.sin(i * 1.7) * 2, 7, 3 + (i % 3), col);
    if (hi) P.hline(x, cx - w / 2 + 4, cy - 4, w - 8, hi);
  };

  // small background slot machine (decoration in casino locations)
  R.bgMachine = function (x, X, F, s, rnd) {
    const w = s.w || 22, h = s.h || 40, Y = F - h;
    P.rect(x, X, Y + 6, w, h - 6, s.body);
    P.rect(x, X + 1, Y + 7, 2, h - 8, P.shade(s.body, 0.15));
    P.rect(x, X + w - 2, Y + 7, 2, h - 8, P.shade(s.body, -0.3));
    P.rrect(x, X - 1, Y, w + 2, 8, s.top);
    P.rect(x, X + 2, Y + 2, w - 4, 3, s.sign || '#ffd23a');
    P.rect(x, X + 3, Y + 12, w - 6, 9, '#0d0a14');
    const cw = (w - 8) / 3;
    const sym = ['#e0203a', '#f4b52a', '#3a8aff', '#e0203a', '#7ac83a'];
    for (let i = 0; i < 3; i++) { P.rect(x, X + 4 + i * cw, Y + 13, cw - 1, 7, '#e8e0d0'); P.rect(x, X + 4 + i * cw + (cw / 2 | 0) - 1, Y + 15, 2, 3, sym[(X + i * 3) % 5]); }
    P.rect(x, X + 3, Y + 24, w - 6, 3, P.shade(s.body, -0.4));
    P.rect(x, X + 4, Y + 25, 4, 1, '#ff4060');
    P.rect(x, X + 3, F - 8, w - 6, 5, '#0d0a14');
    P.rect(x, X + w, Y + 12, 2, 10, '#8a8aa0');
  };

  R.chandelier = function (x, cx, top, size, gold, crystal) {
    const s = size;
    P.vline(x, cx, 0, top, gold);
    P.ellipse(x, cx, top + 3 * s, 10 * s, 2 * s, gold);
    P.ellipse(x, cx, top + 8 * s, 14 * s, 2 * s, gold);
    P.rect(x, cx - 1, top, 3, 12 * s, gold);
    for (let i = -3; i <= 3; i++) {
      const xx = cx + i * 4 * s;
      P.vline(x, xx, top + 8 * s, 4 * s, crystal);
      P.dot(x, xx, top + 12 * s, '#ffffff');
      P.vline(x, cx + i * 3 * s, top + 3 * s, 3 * s, crystal);
    }
    for (let i = -2; i <= 2; i++) { P.rect(x, cx + i * 6 * s - 1, top + 5 * s, 2, 3, '#fff6d0'); }
  };

  R.column = function (x, X, top, F, w, c1, c2, c3) {
    P.rect(x, X, top, w, F - top, c1);
    for (let i = 2; i < w - 2; i += 3) P.vline(x, X + i, top + 6, F - top - 12, c2);
    P.vline(x, X + 1, top + 6, F - top - 12, c3);
    P.rect(x, X - 2, top, w + 4, 5, c3); P.rect(x, X - 2, top + 4, w + 4, 1, c2);
    P.rect(x, X - 2, F - 6, w + 4, 6, c3); P.rect(x, X - 2, F - 6, w + 4, 1, '#ffffff');
  };

  R.plant = function (x, cx, F, s, pot) {
    P.rect(x, cx - 5 * s, F - 9 * s, 10 * s, 9 * s, pot || '#c9a24a');
    P.rect(x, cx - 6 * s, F - 10 * s, 12 * s, 2 * s, P.shade(pot || '#c9a24a', 0.25));
    const leaf = (dx, dy, l) => { for (let i = 0; i < l; i++) P.dot(x, cx + dx * i * 0.8, F - 10 * s - i * dy, i % 3 === 0 ? '#3aa84a' : '#2a7a3a'); };
    for (let k = 0; k < 9; k++) leaf(Math.cos(k * 0.7) * 1.4, 1 + (k % 3) * 0.4, 10 * s + (k % 4) * 3);
  };

  R.rope = function (x, X0, X1, Y, F, gold, velvet) {
    const posts = [X0, X1];
    for (const px of posts) { P.rect(x, px, Y, 3, F - Y, gold); P.rect(x, px - 1, Y - 2, 5, 3, P.shade(gold, 0.3)); P.rect(x, px - 2, F - 2, 7, 2, gold); }
    for (let X = X0 + 3; X < X1; X++) {
      const t = (X - X0) / (X1 - X0); const sag = Math.sin(t * Math.PI) * 5;
      P.rect(x, X, Y + 1 + sag, 1, 2, velvet);
    }
  };

  R.neonSign = function (x, text, cx, Y, sc, col, on) {
    const w = P.textWidth(text, sc);
    if (on) P.ellipseGlow(x, cx, Y + 3.5 * sc, w * 0.65, 6 * sc, col, 0.4, 4);
    P.textC(x, text, cx, Y, on ? '#ffffff' : P.shade(col, -0.55), sc);
    if (on) {
      // colored tube edges
      const [c, cx2] = P.canvas(w + 2, 7 * sc + 2);
      P.text(cx2, text, 1, 1, col, sc);
      x.globalAlpha = 0.85; x.drawImage(c, Math.round(cx - w / 2) - 1, Y - 1); x.drawImage(c, Math.round(cx - w / 2) + 1, Y + 1); x.globalAlpha = 1;
      P.textC(x, text, cx, Y, P.mix(col, '#ffffff', 0.7), sc);
    }
  };

  R.window = function (x, X, Y, w, h, frame, skyCols, rnd) {
    P.rect(x, X - 2, Y - 2, w + 4, h + 4, frame);
    P.vgrad(x, X, Y, w, h, skyCols);
    R.city(x, X, w, Y + h, h * 0.2, h * 0.7, '#0a0818', ['#ffd77a', '#ff9ad0', '#9ad0ff'], rnd, 0.35);
    P.rect(x, X + (w / 2 | 0) - 1, Y, 2, h, frame);
    P.rect(x, X, Y + (h / 2 | 0) - 1, w, 2, frame);
  };
})();
