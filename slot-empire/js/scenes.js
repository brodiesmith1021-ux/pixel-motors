/* SLOT EMPIRE - the six locations plus the main menu backdrop.
   Each scene has bg() (static, cached), anim() (animated, behind the machine)
   and front() (weather/particles in front). L = layout {W,H,F (floor y),cx}. */
(function () {
  'use strict';
  const SE = window.SE, P = SE.P, R = SE.PROPS;
  const SC = SE.SCENES = {};

  // ---------------------------------------------------------------- shared weather
  function makeRain(L, n) {
    const drops = [];
    for (let i = 0; i < n; i++) drops.push({ x: Math.random() * (L.W + 40), y: Math.random() * L.H, v: 3 + Math.random() * 2.5, l: 3 + (Math.random() * 4 | 0) });
    return drops;
  }
  function drawRain(x, L, st, dt, col) {
    x.fillStyle = col || 'rgba(170,160,255,0.35)';
    for (const d of st.rain) {
      d.y += d.v * dt * 60; d.x -= d.v * 0.25 * dt * 60;
      if (d.y > L.F + 4 + (d.x % 30)) {
        if (Math.random() < 0.3) st.splash.push({ x: d.x, y: d.y, t: 0 });
        d.y = -10 - Math.random() * 40; d.x = Math.random() * (L.W + 40);
      }
      for (let k = 0; k < d.l; k++) x.fillRect((d.x + k * 0.25) | 0, (d.y - k) | 0, 1, 1);
    }
    x.fillStyle = 'rgba(190,180,255,0.5)';
    st.splash = st.splash.filter(s => {
      s.t += dt;
      const r = s.t * 14 | 0;
      x.fillRect((s.x - r) | 0, s.y | 0, 1, 1); x.fillRect((s.x + r) | 0, s.y | 0, 1, 1);
      if (s.t < 0.08) x.fillRect(s.x | 0, (s.y - 2) | 0, 1, 1);
      return s.t < 0.25;
    });
  }
  function flicker(t, seed, broken) {
    // returns 0..1 light level with occasional stutters
    const n = Math.sin(t * 13.1 + seed) * Math.sin(t * 7.3 + seed * 2) * Math.sin(t * 2.1 + seed);
    if (broken && n > 0.55) return 0.1;
    if (broken && Math.sin(t * 0.7 + seed) > 0.97) return Math.random() < 0.5 ? 0.1 : 1;
    return 0.85 + 0.15 * Math.sin(t * 30 + seed);
  }
  SE.flicker = flicker;
  function dust(L, n, cols) {
    const a = []; for (let i = 0; i < n; i++) a.push({ x: Math.random() * L.W, y: Math.random() * L.F, v: 0.5 + Math.random(), p: Math.random() * 6, c: cols[i % cols.length] });
    return a;
  }
  function drawDust(x, L, list, t, dt, rise) {
    for (const d of list) {
      d.y -= (rise ? d.v * 6 : -d.v * 2) * dt; d.x += Math.sin(t + d.p) * 0.1;
      if (d.y < 0) d.y = L.F; if (d.y > L.F) d.y = 0;
      const a = 0.3 + 0.3 * Math.sin(t * 2 + d.p);
      x.fillStyle = P.rgba(d.c, a); x.fillRect(d.x | 0, d.y | 0, 1, 1);
    }
  }

  // ================================================================ 1. THE ALLEY
  SC.alley = {
    tint: '#2a1f5c',
    bg(x, L, rnd) {
      const { W, H, F, cx } = L;
      P.vgrad(x, 0, 0, W, F, ['#0b0920', '#151036', '#22184a', '#2e2160', '#3a2a6c']);
      for (let i = 0; i < 40; i++) P.dot(x, rnd() * W, rnd() * F * 0.5, rnd() < 0.3 ? '#c8c0ff' : '#6a60a8');
      R.moon(x, Math.min(W - 24, cx + W * 0.28), Math.max(22, F - 190), 11);
      R.cloud(x, cx + 40, F - 170, 70, '#241a4a', '#3a2c6a'); R.cloud(x, cx - 90, F - 150, 60, '#21184a');
      R.city(x, 0, W, F - 34, 30, 110, '#140f2e', ['#e0b050', '#c08ae0', '#806ad0'], rnd, 0.16);
      R.city(x, 0, W, F - 20, 20, 70, '#1c1540', ['#ffd77a', '#e090ff'], rnd, 0.1);
      // fence behind the machine
      R.fence(x, cx - 60, W, F - 72, F, '#3c3a64', '#56547c');
      // utility pole + wires
      const px = Math.min(W - 14, cx + 92);
      P.rect(x, px, 0, 5, F, '#3a2c34'); P.vline(x, px + 1, 0, F, '#54424a'); P.vline(x, px + 4, 0, F, '#261c22');
      P.rect(x, px - 14, F - 200, 33, 3, '#3a2c34'); P.rect(x, px - 12, F - 203, 2, 3, '#8a8aa0'); P.rect(x, px + 15, F - 203, 2, 3, '#8a8aa0');
      for (let k = 0; k < 3; k++) {
        for (let X = 0; X < px; X++) { const t = X / px; P.dot(x, X, F - 205 + k * 4 + Math.sin(t * Math.PI) * (16 + k * 3), '#0e0a18'); }
      }
      // left building with bricks
      const wr = Math.max(70, cx - 48);
      L.wallRight = wr;
      R.bricks(x, 0, 0, wr, F, { b1: '#3b2539', b2: '#45293f', b3: '#30202f', mortar: '#1d1322' }, rnd);
      P.rect(x, wr - 4, 0, 4, F, '#22152a'); P.vline(x, wr - 5, 0, F, '#4c3048');
      // drain pipe
      P.rect(x, wr - 13, 0, 4, F - 2, '#3c3850'); P.vline(x, wr - 12, 0, F - 2, '#5a5674');
      for (let y = 20; y < F; y += 46) P.rect(x, wr - 14, y, 6, 2, '#2c2a3c');
      P.rect(x, wr - 16, F - 4, 9, 3, '#3c3850');
      // vent grille
      const vx = wr - 62, vy = F - 128;
      if (vx > 4) {
        P.rect(x, vx, vy, 34, 22, '#1a1220'); P.rect(x, vx + 1, vy + 1, 32, 20, '#4a4a60');
        for (let j = 0; j < 6; j++) { P.rect(x, vx + 3, vy + 3 + j * 3, 28, 2, '#26222f'); P.hline(x, vx + 3, vy + 3 + j * 3, 28, '#5e5e78'); }
      }
      // graffiti
      if (wr > 120) {
        const gx = Math.max(8, wr - 110), gy = F - 84;
        const [g, gc] = P.canvas(70, 30);
        P.text(gc, 'DREAM', 2, 2, '#9a4ad0', 2); P.text(gc, 'BIG...', 16, 17, '#9a4ad0', 1);
        x.globalAlpha = 0.6; x.drawImage(g, gx, gy); x.globalAlpha = 1;
        for (let i = 0; i < 14; i++) P.dot(x, gx + 4 + rnd() * 60, gy + 16 + rnd() * 12, 'rgba(154,74,208,0.5)');
      }
      // crown doodle
      const kx = wr - 40, ky = F - 165;
      if (kx > 10) { x.globalAlpha = 0.5; P.line(x, kx, ky + 10, kx + 3, ky, '#d0a040'); P.line(x, kx + 3, ky, kx + 7, ky + 6, '#d0a040'); P.line(x, kx + 7, ky + 6, kx + 11, ky, '#d0a040'); P.line(x, kx + 11, ky, kx + 14, ky + 10, '#d0a040'); P.hline(x, kx, ky + 10, 15, '#d0a040'); x.globalAlpha = 1; }
      // wall lamp bracket
      L.lamp = { x: wr - 30, y: F - 148 };
      P.rect(x, L.lamp.x - 1, L.lamp.y - 14, 3, 12, '#2a2a3a'); P.rect(x, L.lamp.x - 1, L.lamp.y - 14, 10, 2, '#2a2a3a');
      // ground
      R.pavement(x, 0, F, W, H - F, ['#2a2238', '#1d1729', '#120e1a'], rnd);
      P.hline(x, 0, F, W, '#3f3552'); P.hline(x, 0, F + 1, W, '#2e2640');
      // dumpster far right / far left
      if (W - (cx + 110) > 50) R.dumpster(x, cx + 112, F);
      // trash can and bags right of the machine
      R.trashCan(x, cx + 66, F, rnd, true);
      R.bag(x, cx + 96, F, 1.3); R.bag(x, cx + 86, F + 1, 0.9, '#25222e');
      R.bag(x, 14, F, 1.2); R.bag(x, 28, F + 2, 0.8, '#25222e');
      // litter
      R.sodaCan(x, cx - 30, F + 8, '#c62a35', true); R.sodaCan(x, cx + 58, F + 14, '#c62a35', true); R.sodaCan(x, cx - 92, F + 4, '#2a7ac6', false);
      R.bottle(x, cx + 34, F + 10, '#2e6a3a', true); R.bottle(x, cx - 104, F - 9, '#5a3a1a', false);
      R.paper(x, cx - 60, F + 16); R.paper(x, cx + 104, F + 9); R.banana(x, cx + 4, F + 18);
      // puddles
      R.puddle(x, cx - 20, F + 22, 22, 3, '#2c2a5a', '#8070c8');
      R.puddle(x, cx + 80, F + 30, 14, 2, '#2c2a5a', '#7060b8');
      // manhole
      const mh = Math.min(W - 26, cx + 130);
      P.ellipse(x, mh, F + 26, 16, 4, '#121018'); P.ellipse(x, mh, F + 26, 14, 3, '#2c2836');
      for (let i = -10; i <= 10; i += 4) P.vline(x, mh + i, F + 24, 4, '#1c1a24');
      L.manhole = { x: mh, y: F + 24 };
    },
    init(L) { return { rain: makeRain(L, Math.round(L.W * L.H / 900)), splash: [], steam: [], moths: [0, 2, 4], rat: -1, ratX: 0 }; },
    anim(x, L, t, st, dt) {
      const lv = flicker(t, 1.3, true);
      const lp = L.lamp;
      // lamp light
      P.cone(x, lp.x + 4, lp.y + 3, L.F + 10, 8, 70, '#ffb860', 0.22 * lv, 3);
      P.glow(x, lp.x + 4, lp.y + 2, 26, '#ffb060', 0.35 * lv, 4);
      P.rect(x, lp.x - 3, lp.y - 3, 15, 4, '#3a3a4c'); P.rect(x, lp.x - 1, lp.y - 4, 11, 1, '#55556a');
      P.rect(x, lp.x + 1, lp.y + 1, 7, 2, lv > 0.5 ? '#fff0b0' : '#6a5a3a');
      // moths around the lamp
      if (lv > 0.5) for (const m of st.moths) P.dot(x, lp.x + 4 + Math.cos(t * 3 + m) * (6 + m), lp.y + 6 + Math.sin(t * 4.3 + m) * 4, '#e8d8c0');
      // puddle shimmer
      const sh = (Math.sin(t * 2) + 1) / 2;
      P.hline(x, L.cx - 30 + sh * 6, L.F + 21, 6, 'rgba(200,180,255,0.5)');
      // steam from manhole
      if (Math.random() < dt * 8) st.steam.push({ x: L.manhole.x + (Math.random() - 0.5) * 16, y: L.manhole.y, t: 0 });
      st.steam = st.steam.filter(s => {
        s.t += dt; s.y -= dt * 10; s.x += Math.sin(s.t * 3) * 0.15;
        const r = 2 + s.t * 4; x.fillStyle = 'rgba(180,170,220,' + Math.max(0, 0.16 - s.t * 0.05) + ')';
        P.circle(x, s.x, s.y, r | 0, x.fillStyle);
        return s.t < 3;
      });
      // occasional rat
      if (st.rat < 0 && Math.random() < dt * 0.04) { st.rat = 0; st.ratX = L.W + 10; }
      if (st.rat >= 0) {
        st.rat += dt; st.ratX -= dt * 70;
        const rx = st.ratX | 0, ry = L.F + 6, leg = (t * 20 | 0) % 2;
        P.rect(x, rx, ry, 6, 3, '#4a4048'); P.rect(x, rx - 2, ry + 1, 2, 2, '#4a4048'); P.dot(x, rx - 2, ry + 1, '#e04060');
        P.rect(x, rx + 6, ry + 1, 5, 1, '#8a6a70'); P.dot(x, rx + 1 + leg, ry + 3, '#2a2028'); P.dot(x, rx + 4 - leg, ry + 3, '#2a2028');
        if (st.ratX < -20) st.rat = -1;
      }
    },
    front(x, L, t, st, dt, opts) {
      if (opts.rain) drawRain(x, L, st, dt);
      // lightning
      if (opts.flash && Math.sin(t * 0.37) > 0.9993) st.bolt = 0.25;
      if (st.bolt > 0) { st.bolt -= dt; x.fillStyle = 'rgba(200,190,255,' + (st.bolt * 0.6) + ')'; x.fillRect(0, 0, L.W, L.H); }
    }
  };

  // ================================================================ 2. THE BACKROOM
  SC.backroom = {
    tint: '#3a2a1a',
    bg(x, L, rnd) {
      const { W, H, F, cx } = L;
      // wallpaper: faded green stripes
      P.rect(x, 0, 0, W, F, '#2c3326');
      for (let X = 0; X < W; X += 12) { P.rect(x, X, 0, 5, F, '#343c2c'); P.vline(x, X + 2, 0, F, '#3a432f'); }
      for (let Y = 8; Y < F; Y += 16) for (let X = 8; X < W; X += 12) P.dot(x, X, Y, '#4a5238');
      // peeling patches
      for (let i = 0; i < W / 50; i++) { const px = rnd() * W, py = 20 + rnd() * (F - 60); P.rect(x, px, py, 8 + rnd() * 10, 5 + rnd() * 8, '#4a4232'); P.rect(x, px + 1, py + 1, 4, 2, '#5a5040'); }
      // wainscot panel
      const wy = F - 38;
      P.rect(x, 0, wy, W, 38, '#3a2416'); P.hline(x, 0, wy, W, '#6a4a2c'); P.hline(x, 0, wy + 1, W, '#4e321e');
      for (let X = 4; X < W; X += 26) { P.frame(x, X, wy + 6, 20, 28, '#2a180e'); P.hline(x, X + 1, wy + 7, 18, '#4e321e'); }
      // ceiling + pipes
      P.rect(x, 0, 0, W, 14, '#1a1610'); P.hline(x, 0, 14, W, '#0e0c08');
      P.rect(x, 0, 18, W, 5, '#4a4438'); P.hline(x, 0, 18, W, '#6e6656'); P.hline(x, 0, 22, W, '#2a2620');
      for (let X = 30; X < W; X += 70) { P.rect(x, X, 16, 5, 9, '#5a5446'); }
      P.rect(x, 0, 28, W, 3, '#5a3a2a'); P.hline(x, 0, 28, W, '#7a5240');
      // framed painting (crooked) and a sign
      const fx = cx - 120;
      if (fx > 6) { P.rect(x, fx, F - 140, 34, 26, '#6a4a1a'); P.rect(x, fx + 2, F - 138, 30, 22, '#2a3a5a'); P.rect(x, fx + 2, F - 124, 30, 8, '#3a5a3a'); P.circle(x, fx + 22, F - 132, 3, '#e8d080'); }
      const sx = cx + 70;
      P.rect(x, sx, F - 150, 40, 16, '#c8b890'); P.rect(x, sx + 1, F - 149, 38, 14, '#e8dcb8');
      P.textC(x, 'NO COPS', sx + 20, F - 145, '#8a1a1a', 1);
      // door with peephole on the far left
      const dx = Math.max(4, cx - 175);
      P.rect(x, dx, F - 96, 40, 96, '#1e140c'); P.rect(x, dx + 3, F - 93, 34, 93, '#4a2e1a');
      P.rect(x, dx + 7, F - 86, 26, 30, '#56361e'); P.rect(x, dx + 7, F - 50, 26, 40, '#56361e');
      P.rect(x, dx + 15, F - 78, 10, 3, '#0e0a06'); P.circle(x, dx + 30, F - 46, 2, '#c8a040');
      // background machines (worn)
      const bm = { body: '#5a3a2a', top: '#3a2418', sign: '#c89a40', w: 22, h: 44 };
      if (cx + 120 < W) R.bgMachine(x, cx + 98, F, bm, rnd);
      if (cx + 150 < W) R.bgMachine(x, cx + 126, F, Object.assign({}, bm, { body: '#3a4a5a', top: '#22303e' }), rnd);
      // floor: worn planks
      P.rect(x, 0, F, W, H - F, '#3a2414');
      for (let Y = F; Y < H; Y += 4) { P.hline(x, 0, Y, W, '#2a180c'); for (let X = (Y * 7) % 23; X < W; X += 23 + (rnd() * 10 | 0)) P.vline(x, X, Y, 4, '#2a180c'); }
      for (let i = 0; i < W * 0.6; i++) P.dot(x, rnd() * W, F + rnd() * (H - F), '#4e321e');
      // rug under the machine
      P.ellipse(x, cx, F + 8, 70, 9, '#5a1a1a'); P.ellipse(x, cx, F + 8, 64, 7, '#7a2a24'); P.ellipse(x, cx, F + 8, 50, 5, '#5a1a1a');
      for (let i = -60; i < 60; i += 6) P.dot(x, cx + i, F + 8, '#c8a040');
      // old armchair left
      const ax = cx - 120;
      if (ax > -10) {
        P.rect(x, ax, F - 30, 40, 22, '#4a2a3a'); P.rect(x, ax + 2, F - 28, 36, 4, '#6a3a4e');
        P.rect(x, ax - 4, F - 20, 8, 20, '#3a1e2c'); P.rect(x, ax + 36, F - 20, 8, 20, '#3a1e2c');
        P.rect(x, ax + 2, F - 12, 36, 10, '#5a3248'); P.rect(x, ax, F - 2, 3, 2, '#1a0e08'); P.rect(x, ax + 37, F - 2, 3, 2, '#1a0e08');
        P.rect(x, ax + 10, F - 22, 6, 3, '#c8b890');
      }
      // crates + bottles right
      R.crate(x, cx + 62, F, 22, 18, '#6a4628'); R.crate(x, cx + 66, F - 18, 16, 14, '#7a5230');
      R.bottle(x, cx + 70, F - 27, '#2e6a3a'); R.bottle(x, cx + 75, F - 27, '#7a4a1a'); R.bottle(x, cx + 50, F + 6, '#2e6a3a', true);
      // small table with old CRT TV
      const tx = cx + 142;
      if (tx + 30 < W) {
        P.rect(x, tx, F - 22, 30, 3, '#4e321e'); P.rect(x, tx + 2, F - 19, 2, 19, '#3a2414'); P.rect(x, tx + 26, F - 19, 2, 19, '#3a2414');
        P.rect(x, tx + 3, F - 42, 24, 20, '#2a2a2a'); P.rect(x, tx + 5, F - 40, 16, 14, '#101418');
        L.tv = { x: tx + 5, y: F - 40 };
      }
      L.bulb = { x: cx - 2, y: 31 };
    },
    init(L) { return { smoke: dust(L, 40, ['#c8b890', '#a89870']), haze: 0 }; },
    anim(x, L, t, st, dt) {
      const sw = Math.sin(t * 0.9) * 6;
      const b = L.bulb, bx = b.x + sw, by = b.y + 34;
      P.line(x, b.x, b.y, bx, by - 3, '#1a1410');
      const lv = flicker(t, 4.2, false);
      P.cone(x, bx | 0, by, L.F + 12, 6, 150, '#ffc070', 0.16 * lv, 3);
      P.glow(x, bx | 0, by, 46, '#ffb060', 0.3 * lv, 5);
      P.rect(x, bx - 3, by - 4, 6, 3, '#3a3020'); P.circle(x, bx | 0, by + 1, 2, '#fff0b8');
      if (L.tv) {
        const k = (t * 8 | 0) % 3;
        P.rect(x, L.tv.x, L.tv.y, 16, 14, ['#3a4a6a', '#4a5a7a', '#344462'][k]);
        for (let j = 0; j < 14; j += 2) P.hline(x, L.tv.x, L.tv.y + j, 16, 'rgba(0,0,0,0.3)');
        P.glow(x, L.tv.x + 8, L.tv.y + 7, 18, '#6a8ad0', 0.15, 3);
      }
    },
    front(x, L, t, st, dt) {
      drawDust(x, L, st.smoke, t, dt, true);
      x.fillStyle = 'rgba(160,130,90,0.06)'; x.fillRect(0, 0, L.W, L.F * 0.5);
    }
  };

  // ================================================================ 3. NEON CASINO
  SC.neon = {
    tint: '#3a1a6a',
    bg(x, L, rnd) {
      const { W, H, F, cx } = L;
      P.vgrad(x, 0, 0, W, F, ['#0e0620', '#1a0a36', '#28104e', '#2e1458']);
      // wall panels with vertical light strips
      for (let X = 0; X < W; X += 40) { P.rect(x, X, 40, 2, F - 40, '#3a1a6a'); P.vline(x, X, 40, F - 40, '#5a2a9a'); }
      // ceiling with spotlights
      P.rect(x, 0, 0, W, 24, '#08040f'); P.hline(x, 0, 24, W, '#3a1a6a');
      for (let X = 20; X < W; X += 50) { P.rect(x, X - 3, 22, 7, 3, '#2a2a3a'); }
      // back row of machines (small, distant)
      const row = F - 26;
      const cols = [['#2a1a5a', '#ff3aa0'], ['#1a3a5a', '#3ad0ff'], ['#4a1a3a', '#ffd23a']];
      for (let X = 4, i = 0; X < W; X += 26, i++) {
        if (Math.abs(X + 11 - cx) < 70) continue;
        const c = cols[i % 3];
        R.bgMachine(x, X, row, { body: c[0], top: P.shade(c[0], -0.3), sign: c[1], w: 20, h: 36 }, rnd);
      }
      // floor: 80s carpet
      P.rect(x, 0, F - 26, W, 26 + H - F, '#1a0a2e');
      for (let Y = row; Y < H; Y++) for (let X = 0; X < W; X++) {
        const k = ((X >> 3) + (Y >> 3)) & 3, d = (X * 3 + Y * 5) % 17;
        if (d === 0) P.dot(x, X, Y, k ? '#3ad0ff' : '#ff3aa0');
        else if ((X + Y * 2) % 13 === 0) P.dot(x, X, Y, '#3a1a5a');
      }
      x.fillStyle = 'rgba(10,4,20,0.35)'; x.fillRect(0, row, W, 6);
      P.hline(x, 0, F, W, 'rgba(255,58,160,0.25)');
      // pillars
      for (const px of [cx - 120, cx + 108]) {
        if (px < -10 || px > W) continue;
        P.rect(x, px, 24, 12, F - 24, '#1e0c3a'); P.vline(x, px + 1, 24, F - 24, '#4a2a8a'); P.vline(x, px + 10, 24, F - 24, '#12061f');
      }
      const half = (L.mw || 100) / 2;
      const lx = cx - half - 48, rx = cx + half + 44;
      const top = L.my !== undefined && L.my > 60 ? Math.round(L.my / 2) - 4 : 34;
      L.signs = [
        { t: 'CASINO', x: L.my > 60 ? cx : lx, y: L.my > 60 ? top : 44, c: '#ff3aa0', s: L.my > 60 ? 2 : 1 },
        { t: '777', x: lx, y: 66, c: '#3ad0ff', s: 2 },
        { t: 'WIN', x: rx, y: 50, c: '#ffd23a', s: 2 }
      ];
      L.cherry = { x: lx, y: 110 };
      L.star = { x: rx, y: 96 };
    },
    init(L) { return { sweep: 0, sparkle: dust(L, 30, ['#ff3aa0', '#3ad0ff', '#ffd23a']) }; },
    anim(x, L, t, st, dt) {
      // spotlight beams sweeping
      for (let i = 0; i < 3; i++) {
        const a = Math.sin(t * 0.5 + i * 2.1) * 0.5;
        const sx = L.cx - 100 + i * 100;
        const ex = sx + Math.sin(a) * 120;
        x.globalCompositeOperation = 'lighter';
        x.fillStyle = P.rgba(['#ff3aa0', '#3ad0ff', '#b04aff'][i], 0.05);
        x.beginPath(); x.moveTo(sx - 2, 24); x.lineTo(sx + 2, 24); x.lineTo(ex + 22, L.F); x.lineTo(ex - 22, L.F); x.fill();
        x.globalCompositeOperation = 'source-over';
      }
      // background machine lights blinking
      for (let X = 4, i = 0; X < L.W; X += 26, i++) {
        if (Math.abs(X + 11 - L.cx) < 70) continue;
        const on = ((t * 4 | 0) + i) % 3 === 0;
        if (on) P.glow(x, X + 10, L.F - 60, 6, ['#ff3aa0', '#3ad0ff', '#ffd23a'][i % 3], 0.5, 2);
      }
      for (const s of L.signs) {
        const on = !(s.t === 'WIN' && Math.sin(t * 2.7) > 0.85) && !(Math.sin(t * 9 + s.x) > 0.985);
        R.neonSign(x, s.t, s.x, s.y, s.s, s.c, on);
      }
      // neon cherry + star outlines
      const c = L.cherry, pulse = 0.5 + 0.5 * Math.sin(t * 3);
      P.glow(x, c.x, c.y, 14, '#ff3a5a', 0.25 + pulse * 0.2, 3);
      for (let a = 0; a < 20; a++) { const k = a / 20 * Math.PI * 2; P.dot(x, c.x - 4 + Math.cos(k) * 4, c.y + 4 + Math.sin(k) * 4, '#ff8aa0'); P.dot(x, c.x + 5 + Math.cos(k) * 4, c.y + 3 + Math.sin(k) * 4, '#ff8aa0'); }
      P.line(x, c.x - 4, c.y, c.x + 2, c.y - 9, '#7aff9a'); P.line(x, c.x + 5, c.y - 1, c.x + 2, c.y - 9, '#7aff9a');
      const s = L.star; const sp = 0.5 + 0.5 * Math.sin(t * 2.3 + 1);
      P.glow(x, s.x, s.y, 14, '#ffd23a', 0.25 + sp * 0.2, 3);
      for (let i = 0; i < 5; i++) {
        const a1 = -Math.PI / 2 + i * Math.PI * 2 / 5, a2 = a1 + Math.PI * 2 / 5 * 2;
        P.line(x, s.x + Math.cos(a1) * 9, s.y + Math.sin(a1) * 9, s.x + Math.cos(a2) * 9, s.y + Math.sin(a2) * 9, '#fff0a0');
      }
      // floor reflection of the main sign
      P.ellipseGlow(x, L.cx, L.F + 4, 80, 5, '#ff3aa0', 0.12, 3);
    },
    front(x, L, t, st, dt) { drawDust(x, L, st.sparkle, t, dt, true); }
  };

  // ================================================================ 4. THE GRAND
  SC.grand = {
    tint: '#5a3a10',
    bg(x, L, rnd) {
      const { W, H, F, cx } = L;
      // warm cream walls with gold panels
      P.vgrad(x, 0, 0, W, F, ['#3a1e10', '#5a3418', '#7a4a22', '#8a5a2a']);
      for (let X = 10; X < W; X += 60) {
        P.frame(x, X, 50, 44, F - 90, '#c89a3a'); P.frame(x, X + 2, 52, 40, F - 94, '#7a5020');
        P.vgrad(x, X + 3, 53, 38, F - 96, ['#6a3a1a', '#7a4422', '#6a3a1a']);
      }
      // red velvet curtains at the sides
      const cw = Math.max(24, (W - 250) / 2);
      for (const side of [0, 1]) {
        const X0 = side ? W - cw : 0;
        for (let i = 0; i < cw; i++) {
          const k = Math.sin((i / 6) * Math.PI);
          P.vline(x, X0 + i, 0, F, k > 0.3 ? '#8a1424' : k > -0.3 ? '#6a0e1a' : '#4a0812');
        }
        P.rect(x, X0, 0, cw, 10, '#c89a3a'); for (let i = 0; i < cw; i += 4) P.rect(x, X0 + i, 10, 2, 4, '#e8c060');
      }
      // ceiling molding
      P.rect(x, 0, 0, W, 18, '#2a1408'); P.hline(x, 0, 18, W, '#e8c060'); P.hline(x, 0, 19, W, '#a87a2a');
      for (let X = 0; X < W; X += 6) P.rect(x, X, 20, 3, 3, '#c89a3a');
      // columns
      for (const px of [cx - 116, cx + 102]) if (px > -12 && px < W) R.column(x, px, 24, F, 14, '#e8dcc0', '#c8b898', '#fff8e8');
      // background ornate machines
      const st = { body: '#7a1a1a', top: '#c89a3a', sign: '#fff0a0', w: 22, h: 46 };
      for (const X of [cx - 160, cx - 186, cx + 130, cx + 156]) if (X > -20 && X < W) R.bgMachine(x, X, F, st, rnd);
      // marble checker floor with reflections
      for (let Y = F; Y < H; Y++) {
        const depth = (Y - F + 1);
        const tw = 8 + depth * 0.5;
        for (let X = 0; X < W; X++) {
          const u = Math.floor((X - cx) / tw + 1000), v = Math.floor(depth / (4 + depth * 0.15));
          const dark = (u + v) & 1;
          let c = dark ? '#2a2420' : '#e8e0d0';
          if (!dark && ((X * 7 + Y * 3) % 23 === 0)) c = '#c8c0b0';
          if (dark && ((X * 5 + Y * 11) % 19 === 0)) c = '#3a3430';
          P.dot(x, X, Y, c);
        }
      }
      x.fillStyle = 'rgba(255,200,120,0.08)'; x.fillRect(0, F, W, H - F);
      P.hline(x, 0, F, W, '#c89a3a');
      // gold rope barriers
      R.rope(x, cx - 96, cx - 64, F - 16, F, '#e8c060', '#8a1424');
      R.rope(x, cx + 62, cx + 94, F - 16, F, '#e8c060', '#8a1424');
      R.plant(x, cx - 140, F, 1.1, '#c9a24a'); R.plant(x, cx + 140, F, 1.1, '#c9a24a');
      L.chand = [{ x: cx, y: 22, s: 1.4 }, { x: cx - 130, y: 22, s: 1 }, { x: cx + 130, y: 22, s: 1 }];
    },
    init(L) { return { sparkle: dust(L, 26, ['#fff8d0', '#ffe080']) }; },
    anim(x, L, t, st, dt) {
      for (const c of L.chand) {
        P.glow(x, c.x, c.y + 10 * c.s, 40 * c.s, '#ffd890', 0.28, 5);
        R.chandelier(x, c.x, c.y, c.s, '#e8c060', '#d8f0ff');
        for (let i = 0; i < 4; i++) {
          const k = (t * 1.7 + i * 1.3 + c.x) % 4;
          if (k < 0.3) { const sx = c.x + (i - 1.5) * 8 * c.s, sy = c.y + 12 * c.s; P.dot(x, sx, sy - 1, '#fff'); P.dot(x, sx, sy + 1, '#fff'); P.dot(x, sx - 1, sy, '#fff'); P.dot(x, sx + 1, sy, '#fff'); }
        }
      }
      // reflections of chandeliers on the marble
      for (const c of L.chand) P.ellipseGlow(x, c.x, L.F + 10, 18 * c.s, 3, '#fff0c0', 0.12, 3);
    },
    front(x, L, t, st, dt) { drawDust(x, L, st.sparkle, t, dt, false); }
  };

  // ================================================================ 5. BILLIONAIRE'S CLUB
  SC.club = {
    tint: '#0a3a2a',
    bg(x, L, rnd) {
      const { W, H, F, cx } = L;
      P.vgrad(x, 0, 0, W, F, ['#03120c', '#062218', '#0a2e20', '#0c3424']);
      // art-deco arches with night windows
      for (let X = cx - 200; X < W + 40; X += 80) {
        if (Math.abs(X - cx) < 30) continue;
        const ax = X - 22, aw = 44, top = 40;
        P.rect(x, ax - 3, top, aw + 6, F - top - 30, '#d4a840');
        R.window(x, ax, top + 4, aw, F - top - 40, '#c89a3a', ['#060a20', '#101a40', '#1a2a5a'], rnd);
        P.ellipse(x, X, top + 2, 25, 12, '#d4a840'); P.ellipse(x, X, top + 4, 22, 10, '#101a40');
        for (let i = -3; i <= 3; i++) P.line(x, X, top + 14, X + i * 7, top - 4, '#c89a3a');
      }
      // gold deco ceiling bands
      P.rect(x, 0, 0, W, 22, '#020a06');
      for (let X = 0; X < W; X += 16) { P.line(x, X, 22, X + 8, 8, '#a8802a'); P.line(x, X + 16, 22, X + 8, 8, '#a8802a'); }
      P.hline(x, 0, 22, W, '#f0c860'); P.hline(x, 0, 24, W, '#a8802a');
      // dark marble floor with gold inlay
      P.vgrad(x, 0, F, W, H - F, ['#14201a', '#0a120e', '#060a08']);
      for (let i = 0; i < W * 1.5; i++) { const X = rnd() * W, Y = F + rnd() * (H - F); P.dot(x, X, Y, rnd() < 0.5 ? '#2a3a30' : '#1e2c24'); }
      for (let k = 0; k < 4; k++) { const y = F + 4 + k * k * 4; if (y < H) P.hline(x, 0, y, W, '#6a5420'); }
      for (let X = cx % 30; X < W; X += 30) P.line(x, cx + (X - cx) * 0.3, F, X + (X - cx) * 1.2, H, '#3a3014');
      P.hline(x, 0, F, W, '#f0c860');
      // golden statues on pedestals
      const statue = (sx) => {
        if (sx < -10 || sx > W + 10) return;
        P.rect(x, sx - 10, F - 26, 20, 26, '#1a2a22'); P.rect(x, sx - 12, F - 28, 24, 3, '#d4a840'); P.rect(x, sx - 12, F - 3, 24, 3, '#d4a840');
        P.circle(x, sx, F - 50, 4, '#e8b840'); P.rect(x, sx - 4, F - 46, 8, 14, '#e8b840'); P.rect(x, sx - 7, F - 44, 3, 9, '#c89a2a'); P.rect(x, sx + 4, F - 52, 3, 10, '#c89a2a');
        P.circle(x, sx + 5, F - 55, 3, '#ffd860'); P.rect(x, sx - 4, F - 32, 3, 4, '#c89a2a'); P.rect(x, sx + 1, F - 32, 3, 4, '#c89a2a');
        P.vline(x, sx - 3, F - 48, 12, '#fff0a0');
      };
      statue(cx - 105); statue(cx + 105);
      // velvet lounge sofas
      const sofa = (sx) => { if (sx < -40 || sx > W) return; P.rect(x, sx, F - 22, 44, 14, '#5a0a2a'); P.rect(x, sx, F - 10, 44, 8, '#4a0822'); P.rect(x, sx - 3, F - 16, 5, 14, '#3a061a'); P.rect(x, sx + 42, F - 16, 5, 14, '#3a061a');
        for (let i = 4; i < 44; i += 10) P.dot(x, sx + i, F - 16, '#d4a840'); P.rect(x, sx + 1, F - 2, 2, 2, '#d4a840'); P.rect(x, sx + 41, F - 2, 2, 2, '#d4a840'); };
      sofa(cx - 180); sofa(cx + 140);
      L.fountain = { x: Math.max(30, cx - 150), y: F };
      L.goldPile = { x: Math.min(W - 30, cx + 128), y: F };
    },
    init(L) { return { drops: [], sparkle: dust(L, 30, ['#f0c860', '#ffffff', '#a8ffd8']) }; },
    anim(x, L, t, st, dt) {
      // crystal glow on arches
      for (let X = L.cx - 200; X < L.W + 40; X += 80) if (Math.abs(X - L.cx) >= 30) P.glow(x, X, 44, 18, '#f0c860', 0.12 + 0.05 * Math.sin(t + X), 3);
      // small fountain
      const f = L.fountain;
      if (f.x > 10 && f.x < L.cx - 70) {
        P.ellipse(x, f.x, f.y - 4, 18, 4, '#d4a840'); P.ellipse(x, f.x, f.y - 5, 16, 3, '#2a6a8a');
        P.rect(x, f.x - 2, f.y - 22, 4, 18, '#d4a840'); P.ellipse(x, f.x, f.y - 22, 7, 2, '#d4a840');
        if (Math.random() < dt * 40) st.drops.push({ x: f.x, y: f.y - 24, vx: (Math.random() - 0.5) * 20, vy: -20 - Math.random() * 10 });
        st.drops = st.drops.filter(d => { d.vy += 60 * dt; d.x += d.vx * dt; d.y += d.vy * dt; P.dot(x, d.x, d.y, '#a8e8ff'); return d.y < f.y - 5; });
      }
      // gold coin pile glitter
      const g = L.goldPile;
      if (g.x > L.cx + 70) {
        for (let i = 0; i < 6; i++) P.ellipse(x, g.x - 10 + i * 4, g.y - 2 - (i % 3), 4, 2, i % 2 ? '#e8b840' : '#ffd860');
        P.ellipse(x, g.x, g.y - 6, 8, 3, '#ffd860');
        const k = (t * 3 | 0) % 6; P.dot(x, g.x - 10 + k * 4, g.y - 6, '#ffffff');
      }
    },
    front(x, L, t, st, dt) { drawDust(x, L, st.sparkle, t, dt, true); }
  };

  // ================================================================ 6. THE SKYLINE
  SC.skyline = {
    tint: '#1a2a6a',
    bg(x, L, rnd) {
      const { W, H, F, cx } = L;
      // panoramic sky
      P.vgrad(x, 0, 0, W, F, ['#04030e', '#0a0a2a', '#1a1450', '#3a2070', '#7a3a80', '#c8607a']);
      for (let i = 0; i < 70; i++) P.dot(x, rnd() * W, rnd() * F * 0.45, rnd() < 0.2 ? '#ffffff' : '#8a8ad0');
      R.moon(x, Math.min(W - 30, cx + W * 0.3), 34, 13);
      // three layers of city
      R.city(x, -10, W + 20, F - 10, 60, 160, '#120a30', ['#6a5ab0', '#a07ad0'], rnd, 0.2);
      R.city(x, -10, W + 20, F - 6, 40, 120, '#0c0820', ['#ffd77a', '#ff9ad0', '#9ad0ff', '#ffffff'], rnd, 0.32);
      // landmark tower with spire
      const tx = cx - 60;
      P.rect(x, tx, F - 190, 16, 190, '#0a0618'); P.rect(x, tx + 4, F - 210, 8, 20, '#0a0618'); P.rect(x, tx + 7, F - 240, 2, 30, '#0a0618');
      for (let y = F - 185; y < F; y += 5) for (let k = 0; k < 3; k++) if (rnd() < 0.5) P.dot(x, tx + 3 + k * 5, y, '#ffe8a0');
      R.city(x, -10, W + 20, F, 20, 70, '#06040f', ['#ffd77a', '#ffffff', '#ff7aa0'], rnd, 0.4);
      L.tower = { x: tx + 8, y: F - 240 };
      // panoramic window frames
      for (let X = (cx % 70) - 70; X < W + 70; X += 70) { P.rect(x, X, 0, 4, F, '#0e0e1a'); P.vline(x, X + 1, 0, F, '#3a3a5a'); }
      P.rect(x, 0, 0, W, 8, '#0e0e1a'); P.hline(x, 0, 8, W, '#e8e8f8');
      // glass reflection streaks
      for (let X = 0; X < W; X += 70) { x.fillStyle = 'rgba(255,255,255,0.04)'; x.beginPath(); x.moveTo(X + 20, 8); x.lineTo(X + 36, 8); x.lineTo(X + 6, F); x.lineTo(X - 10, F); x.fill(); }
      // rail + polished black floor reflecting the city
      P.rect(x, 0, F - 14, W, 2, '#d8d8e8'); for (let X = 2; X < W; X += 12) P.rect(x, X, F - 12, 1, 12, '#9a9ab8');
      P.rect(x, 0, F - 1, W, 1, '#f0d070');
      const [rc, rx] = P.canvas(W, F);
      rx.drawImage(x.canvas, 0, 0);
      x.save(); x.globalAlpha = 0.22; x.translate(0, F * 2); x.scale(1, -1); x.drawImage(rc, 0, 0, W, F, 0, 0, W, F); x.restore();
      x.fillStyle = 'rgba(6,4,16,0.55)'; x.fillRect(0, F, W, H - F);
      for (let Y = F + 3; Y < H; Y += 6) P.hline(x, 0, Y, W, 'rgba(240,208,112,0.08)');
      // white & gold pillars
      for (const px of [cx - 118, cx + 104]) if (px > -14 && px < W) R.column(x, px, 8, F, 14, '#f0f0f8', '#c8c8d8', '#f0d070');
    },
    init(L) { return { fw: [], heli: Math.random() * 20, cars: [] }; },
    anim(x, L, t, st, dt) {
      // searchlights
      for (let i = 0; i < 2; i++) {
        const a = Math.sin(t * 0.3 + i * 2) * 0.6, sx = L.cx + (i ? 120 : -150);
        x.globalCompositeOperation = 'lighter'; x.fillStyle = 'rgba(180,190,255,0.05)';
        x.beginPath(); x.moveTo(sx - 2, L.F - 20); x.lineTo(sx + 2, L.F - 20); x.lineTo(sx + Math.sin(a) * 300 + 20, -10); x.lineTo(sx + Math.sin(a) * 300 - 20, -10); x.fill();
        x.globalCompositeOperation = 'source-over';
      }
      // tower beacon
      if ((t * 1.2) % 1 < 0.5) P.glow(x, L.tower.x, L.tower.y, 6, '#ff3a3a', 0.8, 2);
      // helicopter crossing
      st.heli += dt;
      const hx = ((st.heli * 18) % (L.W + 80)) - 40, hy = 50 + Math.sin(st.heli * 0.5) * 6;
      P.rect(x, hx, hy, 6, 2, '#1a1a2a'); P.hline(x, hx - 3, hy - 1, 12, '#3a3a5a'); P.hline(x, hx - 4, hy + 1, 4, '#1a1a2a');
      if ((t * 3 | 0) % 2) P.dot(x, hx + 5, hy + 2, '#ff4040'); else P.dot(x, hx, hy + 2, '#40ff60');
      // highway lights in the distance
      if (Math.random() < dt * 4) { const d = Math.random() < 0.5 ? 1 : -1; st.cars.push({ x: d > 0 ? -4 : L.W + 4, d, y: L.F - 17 + (d > 0 ? 0 : 2) }); }
      st.cars = st.cars.filter(c => { c.x += c.d * dt * 30; P.dot(x, c.x, c.y, c.d > 0 ? '#fff0c0' : '#ff4040'); return c.x > -10 && c.x < L.W + 10; });
      // fireworks
      if (Math.random() < dt * 0.35) {
        const fx = 20 + Math.random() * (L.W - 40), fy = 20 + Math.random() * (L.F * 0.4), col = ['#ff5aa0', '#5ad0ff', '#ffd23a', '#9aff7a'][Math.random() * 4 | 0];
        for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2; st.fw.push({ x: fx, y: fy, vx: Math.cos(a) * (14 + Math.random() * 6), vy: Math.sin(a) * (14 + Math.random() * 6), t: 0, c: col }); }
      }
      st.fw = st.fw.filter(p => { p.t += dt; p.vy += 12 * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.t < 1.3) P.dot(x, p.x, p.y, p.t > 1 ? P.shade(p.c, -0.5) : p.c); return p.t < 1.3; });
    },
    front(x, L, t, st, dt) {}
  };

  SC.list = ['alley', 'backroom', 'neon', 'grand', 'club', 'skyline'];

  // ---------------------------------------------------------------- cached static backgrounds
  const cache = {};
  SC.background = function (id, L) {
    const k = id + ':' + L.W + 'x' + L.H + ':' + L.F + ':' + L.cx + ':' + L.mw + ':' + L.my;
    if (cache[k]) { Object.assign(L, cache[k].extra); return cache[k].c; }
    const [c, x] = P.canvas(L.W, L.H);
    const before = Object.keys(L);
    SC[id].bg(x, L, P.rng(1234 + SC.list.indexOf(id) * 77));
    const extra = {}; for (const kk in L) if (!before.includes(kk)) extra[kk] = L[kk];
    for (const kk in cache) delete cache[kk];
    cache[k] = { c, extra };
    return c;
  };
  // small preview for the travel map
  const thumbs = {};
  SC.thumb = function (id) {
    if (thumbs[id]) return thumbs[id];
    const L = { W: 200, H: 120, F: 100, cx: 100 };
    const [c, x] = P.canvas(L.W, L.H);
    SC[id].bg(x, L, P.rng(99));
    const st = SC[id].init(L);
    SC[id].anim(x, L, 1, st, 0.016);
    thumbs[id] = c.toDataURL();
    return thumbs[id];
  };
})();
