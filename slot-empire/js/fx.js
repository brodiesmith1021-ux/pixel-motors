/* SLOT EMPIRE - particles, floating numbers, screen shake and flashes. */
(function () {
  'use strict';
  const SE = window.SE, P = SE.P;
  const FX = SE.FX = { parts: [], texts: [], shake: 0, flash: 0, flashCol: '#ffffff', rays: 0 };

  FX.coins = function (x, y, n, spread, up) {
    for (let i = 0; i < n; i++) FX.parts.push({ k: 'coin', x: x + (Math.random() - 0.5) * (spread || 10), y, vx: (Math.random() - 0.5) * 70, vy: -(up || 60) - Math.random() * 80, t: 0, life: 1.6 + Math.random(), r: Math.random() * 6 });
  };
  FX.pour = function (x, y, n) { // coins spilling from the tray
    for (let i = 0; i < n; i++) FX.parts.push({ k: 'coin', x: x + (Math.random() - 0.5) * 30, y, vx: (Math.random() - 0.5) * 50, vy: -10 - Math.random() * 40, t: -i * 0.03, life: 1.5 + Math.random(), r: Math.random() * 6, floor: y + 12 + Math.random() * 14 });
  };
  FX.sparks = function (x, y, n, col) {
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = 20 + Math.random() * 60; FX.parts.push({ k: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: 0.4 + Math.random() * 0.5, c: col || '#ffe680' }); }
  };
  FX.confetti = function (W, n) {
    const cols = ['#ff3aa0', '#3ad0ff', '#ffd23a', '#7aff7a', '#ff7a3a', '#ffffff'];
    for (let i = 0; i < n; i++) FX.parts.push({ k: 'conf', x: Math.random() * W, y: -10 - Math.random() * 60, vx: (Math.random() - 0.5) * 20, vy: 20 + Math.random() * 30, t: 0, life: 4, c: cols[i % cols.length], r: Math.random() * 6 });
  };
  FX.text = function (txt, x, y, col, sc, life) { FX.texts.push({ txt, x, y, col: col || '#ffd23a', sc: sc || 1, t: 0, life: life || 1.4 }); };
  FX.doShake = (a) => { if (SE.state && SE.state.settings.shake) FX.shake = Math.max(FX.shake, a); };
  FX.doFlash = (a, c) => { if (SE.state && SE.state.settings.flash) { FX.flash = Math.max(FX.flash, a); FX.flashCol = c || '#ffffff'; } };

  FX.update = function (dt, L) {
    FX.shake = Math.max(0, FX.shake - dt * 12);
    FX.flash = Math.max(0, FX.flash - dt * 2.5);
    FX.rays = Math.max(0, FX.rays - dt);
    FX.parts = FX.parts.filter(p => {
      p.t += dt; if (p.t < 0) return true;
      if (p.k === 'coin') {
        p.vy += 180 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += dt * 12;
        const floor = p.floor || L.F + 18;
        if (p.y > floor && p.vy > 0) { p.y = floor; p.vy *= -0.35; p.vx *= 0.6; if (Math.abs(p.vy) < 8) p.vy = 0; }
      } else if (p.k === 'spark') { p.vx *= 0.92; p.vy *= 0.92; p.vy += 30 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
      else if (p.k === 'conf') { p.x += (p.vx + Math.sin(p.t * 3 + p.r) * 12) * dt; p.y += p.vy * dt; p.r += dt * 8; }
      return p.t < p.life;
    });
    FX.texts = FX.texts.filter(o => { o.t += dt; o.y -= dt * 14; return o.t < o.life; });
  };

  const coinFrames = [];
  function coinFrame(i) {
    if (!coinFrames.length) {
      const widths = [4, 3, 1, 3];
      widths.forEach(w => {
        const [c, x] = P.canvas(9, 9);
        P.ellipse(x, 4, 4, w, 4, '#a8650a'); if (w > 1) P.ellipse(x, 4, 4, w - 1, 3, '#ffc533'); else P.vline(x, 4, 1, 7, '#ffd860');
        if (w > 2) { P.vline(x, 3, 2, 4, '#fff0a0'); P.dot(x, 5, 4, '#a8650a'); }
        coinFrames.push(c);
      });
    }
    return coinFrames[(i | 0) % 4];
  }

  FX.draw = function (x, L, t) {
    // victory rays behind everything in front layer
    if (FX.rays > 0) {
      const a = Math.min(1, FX.rays) * 0.18;
      x.save(); x.globalCompositeOperation = 'lighter'; x.fillStyle = 'rgba(255,220,120,' + a + ')';
      const cx = L.cx, cy = L.my + 70;
      for (let i = 0; i < 12; i++) {
        const an = t * 0.6 + i * Math.PI / 6;
        x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(an) * 400, cy + Math.sin(an) * 400); x.lineTo(cx + Math.cos(an + 0.13) * 400, cy + Math.sin(an + 0.13) * 400); x.fill();
      }
      x.restore();
    }
    for (const p of FX.parts) {
      if (p.t < 0) continue;
      const fade = p.t > p.life - 0.3 ? (p.life - p.t) / 0.3 : 1;
      x.globalAlpha = Math.max(0, fade);
      if (p.k === 'coin') x.drawImage(coinFrame(p.vy === 0 ? 0 : p.r), p.x - 4 | 0, p.y - 4 | 0);
      else if (p.k === 'spark') { P.dot(x, p.x, p.y, p.c); if (p.t < 0.2) P.dot(x, p.x - p.vx * 0.02, p.y - p.vy * 0.02, p.c); }
      else if (p.k === 'conf') P.rect(x, p.x, p.y, Math.abs(Math.cos(p.r)) * 2 + 1, 2, p.c);
    }
    x.globalAlpha = 1;
    for (const o of FX.texts) {
      const a = o.t > o.life - 0.4 ? (o.life - o.t) / 0.4 : 1;
      const pop = o.t < 0.12 ? 1 + (0.12 - o.t) * 4 : 1;
      x.globalAlpha = Math.max(0, a);
      const sc = Math.max(1, Math.round(o.sc * pop));
      P.textC(x, o.txt, o.x, o.y | 0, o.col, sc, '#1a0a12');
      x.globalAlpha = 1;
    }
    if (FX.flash > 0) { x.fillStyle = P.rgba(FX.flashCol, Math.min(0.7, FX.flash)); x.fillRect(0, 0, L.W, L.H); }
  };
})();
