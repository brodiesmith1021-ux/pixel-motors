/* SLOT EMPIRE - the slot machine: seven pixel-art designs, reel animation, lever, lights. */
(function () {
  'use strict';
  const SE = window.SE, P = SE.P;
  const M = SE.MACHINE_GFX = {};

  const CW = 22, CH = 19, GAP = 2; // reel cell size
  const STYLES = {
    rust:    { body: '#8c867a', dark: '#4e4a44', light: '#b0aa9c', trim: '#a87a2a', marq: '#8a1a20', marqDark: '#4a0a10', text: ['#ffd23a', '#e8841a'],
               reel: '#e6dcc2', reelDark: '#b8ac90', panel: '#3a2a2a', btn: '#b81e28', bulb: '#ffd860', topper: 'siren' },
    seven:   { body: '#efe2c4', dark: '#a89a78', light: '#fff8e8', trim: '#c8ccd8', marq: '#c8202a', marqDark: '#6a0a12', text: ['#ffffff', '#ffd23a'],
               reel: '#fbf6ea', reelDark: '#cfc4a8', panel: '#c8202a', btn: '#e83040', bulb: '#fff0a0', topper: 'seven', side: '#c8202a' },
    neon:    { body: '#1c1234', dark: '#0e081c', light: '#3a2a5a', trim: '#ff3aa0', marq: '#120a24', marqDark: '#06030e', text: ['#ffffff', '#ff8ad0'],
               reel: '#140c26', reelDark: '#0a0614', panel: '#2a1a4a', btn: '#ff3aa0', bulb: '#3ad0ff', topper: 'neon', tube2: '#3ad0ff', darkReel: true },
    diamond: { body: '#a8b0c8', dark: '#5a6280', light: '#e8ecf8', trim: '#e8ecf8', marq: '#1a3a7a', marqDark: '#0a1a40', text: ['#ffffff', '#8fe6ff'],
               reel: '#f0f6ff', reelDark: '#b8c8e0', panel: '#2a4a9a', btn: '#3a8aff', bulb: '#bff4ff', topper: 'diamond', side: '#2a5ab0' },
    emperor: { body: '#d4a030', dark: '#7a5010', light: '#ffe080', trim: '#ffe080', marq: '#9a1414', marqDark: '#4a0808', text: ['#fff6c2', '#ffc533'],
               reel: '#fff8e0', reelDark: '#d8c890', panel: '#9a1414', btn: '#e8b030', bulb: '#ffe8a0', topper: 'pagoda', side: '#a81a1a' },
    royal:   { body: '#5a1a8a', dark: '#2a0a44', light: '#8a4ac0', trim: '#f0c040', marq: '#3a0a5a', marqDark: '#1a0428', text: ['#fff6c2', '#f0c040'],
               reel: '#fbf4ff', reelDark: '#d0c0e0', panel: '#3a0a5a', btn: '#f0c040', bulb: '#fff0a0', topper: 'crown', side: '#7a2aaa' },
    cosmic:  { body: '#120c34', dark: '#06041a', light: '#2a2060', trim: '#5af0ff', marq: '#0a0620', marqDark: '#04020e', text: ['#ffffff', '#c890ff'],
               reel: '#0e0a28', reelDark: '#06041a', panel: '#1a1050', btn: '#b04aff', bulb: '#9af0ff', topper: 'planet', darkReel: true, tube2: '#ff5ad0' }
  };
  M.STYLES = STYLES;

  // geometry for n reels
  M.geom = function (n) {
    const iw = n * CW + (n - 1) * GAP, ih = CH * 3;
    const bw = iw + 26;
    const g = { n, iw, ih, bw, h: 168, top: 16 };
    g.marq = { x: -3, y: 16, w: bw + 6, h: 26 };
    g.led = { x: 9, y: 45, w: bw - 18, h: 9 };
    g.win = { x: 13, y: 58, w: iw, h: ih };
    g.panel = { x: 4, y: g.win.y + ih + 6, w: bw - 8, h: 13 };
    g.spin = { x: Math.round(bw / 2 - 20), y: g.panel.y + 2, w: 40, h: 9 };
    g.tray = { x: Math.round(bw / 2 - 22), y: g.panel.y + 22, w: 44, h: 14 };
    g.base = g.h - 7;
    g.lever = { px: bw + 1, py: g.win.y + 30 };
    return g;
  };
  M.CW = CW; M.CH = CH; M.GAP = GAP;

  // ---------------------------------------------------------------- static body (cached)
  const bodyCache = {};
  M.body = function (id, n, q) {
    const k = id + n + ':' + q;
    if (bodyCache[k]) return bodyCache[k];
    const g = M.geom(n), s = STYLES[id];
    const pad = 12;
    const [c, x] = P.canvas(g.bw + pad * 2 + 14, g.h + pad);
    x.translate(pad, pad - 2);
    const rnd = P.rng(n * 31 + q * 7 + id.length * 101);
    const rust = id === 'rust';
    const wreck = rust ? Math.max(0, 1 - q / 5) : 0; // 1 = fully wrecked
    let body = s.body, dark = s.dark, light = s.light, side = s.side;
    if (rust && q >= 4) { body = '#c8342c'; dark = '#6a1414'; light = '#ee6a5a'; side = '#f0e0c0'; }
    const B = g.bw;

    // shadow on the floor
    x.fillStyle = 'rgba(0,0,0,0.45)';
    P.ellipse(x, B / 2, g.h - 1, B / 2 + 10, 4, 'rgba(0,0,0,0.45)');

    // main cabinet
    P.rect(x, 0, g.top + 22, B, g.h - g.top - 22, '#140c10');
    P.rect(x, 1, g.top + 22, B - 2, g.h - g.top - 23, body);
    // side bevels
    P.rect(x, 1, g.top + 22, 3, g.h - g.top - 23, light); P.rect(x, B - 4, g.top + 22, 3, g.h - g.top - 23, dark);
    if (side) { P.rect(x, 4, g.top + 26, 4, g.h - g.top - 40, side); P.rect(x, B - 8, g.top + 26, 4, g.h - g.top - 40, side); }
    // lower cabinet panel
    const ly = g.panel.y + 14;
    P.rect(x, 4, ly, B - 8, g.base - ly - 1, P.shade(body, -0.12));
    P.rect(x, 4, ly, B - 8, 1, P.shade(body, -0.35));
    // decorative lower panel per style
    if (id === 'seven' || (rust && q >= 4)) { P.rect(x, 10, ly + 3, B - 20, 5, side || '#f0e0c0'); P.textC(x, '777', B / 2, ly + 30, P.shade(body, -0.3), 1); }
    if (id === 'diamond') for (let i = 0; i < 5; i++) P.rect(x, 10 + i * (B - 20) / 5, ly + 3, (B - 20) / 5 - 2, 4, i % 2 ? '#2a5ab0' : '#8fe6ff');
    if (id === 'emperor') { for (let X = 8; X < B - 8; X += 6) P.rect(x, X, ly + 3, 3, 3, '#a81a1a'); P.circle(x, B / 2, ly + 30, 4, '#a81a1a'); P.circle(x, B / 2, ly + 30, 2, '#ffe080'); }
    if (id === 'royal') { for (let X = 8; X < B - 8; X += 8) { P.dot(x, X, ly + 4, '#f0c040'); P.dot(x, X + 4, ly + 6, '#f0c040'); } }
    if (id === 'neon' || id === 'cosmic') { P.hline(x, 6, ly + 3, B - 12, s.trim); P.hline(x, 6, g.base - 4, B - 12, s.tube2); }
    // coin tray
    const t = g.tray;
    P.rect(x, t.x - 2, t.y - 2, t.w + 4, t.h + 4, P.shade(body, -0.45));
    P.rect(x, t.x, t.y, t.w, t.h, '#0c080a'); P.rect(x, t.x, t.y + t.h - 4, t.w, 4, '#2a2228');
    P.hline(x, t.x, t.y + t.h - 4, t.w, '#4a4048');
    P.rect(x, t.x - 2, t.y - 2, t.w + 4, 1, P.shade(body, 0.3));
    // base plinth
    P.rect(x, -1, g.base, B + 2, 7, P.shade(dark, -0.3)); P.rect(x, -1, g.base, B + 2, 1, s.trim);
    P.rect(x, 3, g.h - 2, 6, 2, '#0a0608'); P.rect(x, B - 9, g.h - 2, 6, 2, '#0a0608');

    // upper head (behind marquee)
    P.rect(x, 0, g.top + 4, B, 24, '#140c10'); P.rect(x, 1, g.top + 5, B - 2, 22, P.shade(body, -0.08));
    // organic rust patches + bare metal on the cabinet (Rust Bucket), fading as it is repaired
    if (rust && q < 5) {
      const nz = P.noise(n * 13 + 5, 9), nz2 = P.noise(n * 7 + 99, 5);
      const thr = 0.5 + q * 0.07;
      const w = g.win, d0 = g.led, pn = g.panel, tr = g.tray;
      const skip = (X, Y) => (X >= w.x - 5 && X < w.x + w.w + 5 && Y >= w.y - 5 && Y < w.y + w.h + 5) || (X >= d0.x - 2 && X < d0.x + d0.w + 2 && Y >= d0.y - 2 && Y < d0.y + d0.h + 2) ||
        (Y >= pn.y - 1 && Y < pn.y + pn.h + 1) || (X >= tr.x - 2 && X < tr.x + tr.w + 2 && Y >= tr.y - 2 && Y < tr.y + tr.h + 2);
      for (let Y = g.top + 5; Y < g.base; Y++) for (let X = 1; X < B - 1; X++) {
        if (skip(X, Y)) continue;
        const edge = Math.min(X, B - 1 - X) < 6 ? 0.1 : 0;
        const low = (Y - g.top) / (g.h - g.top) * 0.16;
        const v = nz(X, Y) + edge + low;
        if (v > thr + 0.16) P.dot(x, X, Y, v > thr + 0.3 ? '#4e2412' : '#6e3418');
        else if (v > thr + 0.08) P.dot(x, X, Y, '#8e4620');
        else if (v > thr) { if (P.bayer(X, Y) < (v - thr) / 0.08) P.dot(x, X, Y, '#a8582a'); }
        else if (nz2(X, Y) > 0.74 + q * 0.03) P.dot(x, X, Y, P.shade(body, 0.18)); // chipped paint
      }
      // rust drips under the panel
      for (let i = 0; i < 9 * wreck; i++) { const rx = 5 + rnd() * (B - 10); if (rx > tr.x - 3 && rx < tr.x + tr.w + 3) continue; P.vline(x, rx, pn.y + pn.h + 1, 3 + rnd() * 10, 'rgba(110,52,24,0.75)'); }
      for (let i = 0; i < 16 * wreck; i++) { const sx = 3 + rnd() * (B - 10), sy = g.top + 26 + rnd() * (g.h - 50); if (skip(sx, sy)) continue; P.line(x, sx, sy, sx + 2 + rnd() * 5, sy + rnd() * 2, P.shade(body, 0.3)); }
    }
    // LED display bezel
    const d = g.led;
    P.rect(x, d.x - 2, d.y - 2, d.w + 4, d.h + 4, '#140c10'); P.rect(x, d.x - 1, d.y - 1, d.w + 2, d.h + 2, P.shade(body, -0.4));
    P.rect(x, d.x, d.y, d.w, d.h, '#1a0606');

    // reel window frame
    const w = g.win;
    P.rect(x, w.x - 5, w.y - 5, w.w + 10, w.h + 10, '#140c10');
    P.rect(x, w.x - 4, w.y - 4, w.w + 8, w.h + 8, s.trim);
    P.rect(x, w.x - 4, w.y - 4, w.w + 8, 1, P.shade(s.trim, 0.4)); P.rect(x, w.x - 4, w.y + w.h + 3, w.w + 8, 1, P.shade(s.trim, -0.4));
    P.rect(x, w.x - 2, w.y - 2, w.w + 4, w.h + 4, '#0a0608');
    // payline arrows
    const py = w.y + CH + (CH >> 1);
    for (let i = 0; i < 3; i++) { P.vline(x, w.x - 4 + i, py - 2 + i, 5 - i * 2, '#e8303a'); P.vline(x, w.x + w.w + 3 - i, py - 2 + i, 5 - i * 2, '#e8303a'); }

    // control panel ledge
    const p = g.panel;
    P.rect(x, p.x - 2, p.y - 1, p.w + 4, p.h + 2, '#140c10');
    P.rect(x, p.x - 1, p.y, p.w + 2, p.h, s.panel); P.rect(x, p.x - 1, p.y, p.w + 2, 1, P.shade(s.panel, 0.35));
    P.rect(x, p.x - 1, p.y + p.h - 2, p.w + 2, 2, P.shade(s.panel, -0.4));
    // small bet buttons
    for (const bx of [p.x + 4, p.x + 12, p.x + p.w - 18, p.x + p.w - 10]) { P.rect(x, bx, p.y + 4, 6, 4, '#140c10'); P.rect(x, bx, p.y + 4, 6, 3, bx < B / 2 ? '#e8c030' : '#30a050'); }

    // lever mount
    const lv = g.lever;
    P.rect(x, lv.px - 1, lv.py - 9, 7, 18, '#140c10'); P.rect(x, lv.px, lv.py - 8, 5, 16, '#8a8ea8'); P.rect(x, lv.px, lv.py - 8, 5, 1, '#c8ccd8');
    P.circle(x, lv.px + 3, lv.py, 3, '#5a5e78'); P.circle(x, lv.px + 3, lv.py, 1, '#c8ccd8');

    // ---- wear and tear (Rust Bucket) / shine (others)
    if (rust) {
      if (wreck > 0.5) { P.rect(x, B - 22, g.panel.y + 22, 10, 7, '#5a5448'); P.rect(x, B - 21, g.panel.y + 23, 4, 2, '#6a6458'); } // dent
      if (q >= 6) { P.vline(x, 6, g.top + 26, g.h - g.top - 40, '#ffffff'); }
    } else {
      // chrome/shine stripes
      P.vline(x, 2, g.top + 24, g.h - g.top - 30, P.shade(light, 0.4));
      if (q >= 3) P.vline(x, B - 3, g.top + 24, g.h - g.top - 30, P.shade(s.trim, 0.2));
    }
    // quality trim upgrades for every machine: brass/gold edging
    if (q >= 5) { P.hline(x, 1, g.panel.y + 13, B - 2, '#f0c860'); P.hline(x, 1, g.top + 27, B - 2, '#f0c860'); }
    if (q >= 7) { for (let X = 6; X < B - 6; X += 10) P.dot(x, X, g.base + 3, '#ffffff'); }

    const res = { c, ox: pad, oy: pad - 2, g };
    bodyCache[k] = res;
    return res;
  };

  // ---------------------------------------------------------------- marquee + topper (static part)
  const marqCache = {};
  M.marquee = function (id, n, q) {
    const k = id + n + ':' + q;
    if (marqCache[k]) return marqCache[k];
    const g = M.geom(n), s = STYLES[id], m = g.marq;
    const [c, x] = P.canvas(m.w + 20, 50);
    const ox = 10, oy = 24;
    const rust = id === 'rust';
    const wreck = rust ? Math.max(0, 1 - q / 5) : 0;
    const rnd = P.rng(77 + n);
    x.translate(ox, oy);
    // marquee box
    if (id === 'seven' || id === 'cosmic') {
      P.rrect(x, 0, 0, m.w, m.h, '#140c10', 6); P.rrect(x, 1, 1, m.w - 2, m.h - 2, s.marq, 5);
    } else {
      P.rrect(x, 0, 0, m.w, m.h, '#140c10', 2); P.rrect(x, 1, 1, m.w - 2, m.h - 2, s.marq, 2);
    }
    P.rect(x, 5, 5, m.w - 10, m.h - 10, s.marqDark);
    P.rect(x, 6, 6, m.w - 12, m.h - 12, P.shade(s.marq, -0.15));
    // sign text
    const sign = SE.MACH[id].sign;
    const sc = P.textWidth(sign, 2) < m.w - 16 ? 2 : 1;
    if (id === 'neon') { /* drawn as live neon in dynamic pass */ }
    else P.signText(x, sign, m.w / 2, Math.round(m.h / 2 - 3.5 * sc) - 1, sc, s.text[0], s.text[1], '#1a0608');
    if (rust && wreck > 0) {
      for (let i = 0; i < 30 * wreck; i++) P.dot(x, 6 + rnd() * (m.w - 12), 6 + rnd() * (m.h - 12), rnd() < 0.5 ? '#5a2a14' : 'rgba(30,10,10,0.6)');
      // crack in the sign
      if (wreck > 0.4) { P.line(x, m.w * 0.62, 6, m.w * 0.7, m.h - 7, 'rgba(20,6,8,0.8)'); P.line(x, m.w * 0.7, 12, m.w * 0.78, 9, 'rgba(20,6,8,0.8)'); }
    }
    // topper (static parts)
    const cx = m.w / 2;
    if (s.topper === 'siren') { P.rect(x, cx - 9, -4, 18, 4, '#3a2a2a'); P.rect(x, cx - 9, -4, 18, 1, '#6a5a5a'); }
    if (s.topper === 'seven') { P.rrect(x, cx - 14, -10, 28, 10, '#c8ccd8', 3); P.rrect(x, cx - 12, -8, 24, 7, '#c8202a', 2); P.textC(x, '777', cx, -8, '#ffd23a', 1); }
    if (s.topper === 'diamond') { P.rect(x, cx - 12, -4, 24, 4, '#5a6280'); P.rect(x, cx - 12, -4, 24, 1, '#e8ecf8'); x.drawImage(P.scaleUp(SE.SPR.get('diamond'), 1), cx - 8, -20); }
    if (s.topper === 'pagoda') {
      for (let i = 0; i < 6; i++) P.hline(x, cx - 22 + i * 2, -2 - i * 2, 44 - i * 4, i % 2 ? '#a81a1a' : '#d4a030');
      P.rect(x, cx - 26, -2, 4, 2, '#d4a030'); P.rect(x, cx + 22, -2, 4, 2, '#d4a030'); P.dot(x, cx - 27, -3, '#ffe080'); P.dot(x, cx + 26, -3, '#ffe080');
      P.circle(x, cx, -16, 3, '#ffe080'); P.dot(x, cx - 1, -17, '#ffffff');
    }
    if (s.topper === 'crown') x.drawImage(P.scaleUp(SE.SPR.get('crown'), 2), cx - 16, -24);
    if (s.topper === 'planet') { P.ellipse(x, cx, -9, 22, 3, '#5af0ff'); P.circle(x, cx, -10, 8, '#7a4ad0'); P.circle(x, cx - 2, -12, 5, '#9a6af0'); P.ellipse(x, cx, -8, 22, 2, 'rgba(90,240,255,0.6)'); P.hline(x, cx - 22, -8, 13, '#9af8ff'); }
    if (s.topper === 'neon') { P.rect(x, cx - 16, -6, 32, 6, '#1c1234'); P.hline(x, cx - 16, -6, 32, '#3ad0ff'); }
    const res = { c, ox, oy };
    marqCache[k] = res;
    return res;
  };

  // marquee bulb positions
  function bulbs(g) {
    const m = g.marq, out = [];
    const step = 6;
    for (let X = 4; X <= m.w - 4; X += step) { out.push([X, 2]); }
    for (let Y = 2 + step; Y <= m.h - 3; Y += step) out.push([m.w - 3, Y]);
    for (let X = m.w - 4; X >= 4; X -= step) out.push([X, m.h - 3]);
    for (let Y = m.h - 3 - step; Y > 2; Y -= step) out.push([2, Y]);
    return out;
  }

  // ---------------------------------------------------------------- reels
  // reel strip state is owned by the game; this draws it.
  const overlayCache = {};
  function reelShade(id, w, h) {
    const k = id + w + 'x' + h;
    if (overlayCache[k]) return overlayCache[k];
    const [c, x] = P.canvas(w, h);
    for (let j = 0; j < h; j++) {
      const t = Math.abs(j - h / 2) / (h / 2);
      const a = Math.pow(t, 2.2) * 0.75;
      for (let i = 0; i < w; i++) if (P.bayer(i, j) < a) { x.fillStyle = 'rgba(0,0,0,0.55)'; x.fillRect(i, j, 1, 1); }
    }
    x.fillStyle = 'rgba(255,255,255,0.18)'; x.fillRect(0, (h * 0.3) | 0, w, 1);
    overlayCache[k] = c;
    return c;
  }
  const blurCache = {};
  function blurred(id) {
    if (blurCache[id]) return blurCache[id];
    const sp = SE.SPR.get(id);
    const [c, x] = P.canvas(sp.width, sp.height + 8);
    x.globalAlpha = 0.35; for (let k = 0; k < 8; k += 2) x.drawImage(sp, 0, k); x.globalAlpha = 1; x.drawImage(sp, 0, 4);
    blurCache[id] = c; return c;
  }

  // ---------------------------------------------------------------- full draw
  // st: { id, n, q, reels:[{strip, pos, speed}], leverA (0..1), t, lights: 'idle'|'spin'|'win'|'big', win:{cells}, led:'text', winT, freeSpins, pressed }
  M.draw = function (x, X, Y, st) {
    const g = M.geom(st.n), s = STYLES[st.id];
    const t = st.t;
    const shake = st.shake || 0;
    X += shake ? Math.round((Math.random() - 0.5) * shake) : 0;
    const body = M.body(st.id, st.n, st.q);
    const rust = st.id === 'rust';
    const wreck = rust ? Math.max(0, 1 - st.q / 5) : 0;

    // ambient glow behind the machine
    const glowCol = st.lights === 'big' ? '#ffd23a' : st.id === 'neon' ? '#ff3aa0' : st.id === 'cosmic' ? '#7a4aff' : s.bulb;
    P.ellipseGlow(x, X + g.bw / 2, Y + g.h / 2, g.bw * 0.8, g.h * 0.55, glowCol, st.lights === 'big' ? 0.35 : 0.12 + 0.03 * st.q, 4);

    x.drawImage(body.c, X - body.ox, Y - body.oy);

    // cosmic: animated starfield on side panels
    if (st.id === 'cosmic') {
      for (let i = 0; i < 14; i++) {
        const sx = X + 3 + (i % 2) * (g.bw - 7), sy = Y + g.top + 26 + ((i * 17 + t * 12) % (g.h - g.top - 40));
        P.dot(x, sx + (i % 3 === 0 ? 1 : 0), sy, i % 4 ? '#9af0ff' : '#ff9af0');
      }
    }
    // neon tubes around the cabinet
    if (st.id === 'neon' || st.id === 'cosmic') {
      const p = 0.75 + 0.25 * Math.sin(t * 4);
      P.glow(x, X + 2, Y + g.h / 2, 8, s.trim, 0.25 * p, 2); P.glow(x, X + g.bw - 2, Y + g.h / 2, 8, s.tube2, 0.25 * p, 2);
      P.vline(x, X + 1, Y + g.top + 24, g.h - g.top - 32, P.mix(s.trim, '#ffffff', 0.4 * p));
      P.vline(x, X + g.bw - 2, Y + g.top + 24, g.h - g.top - 32, P.mix(s.tube2, '#ffffff', 0.4 * p));
    }

    // ---- reels
    const w = g.win;
    const wx = X + w.x, wy = Y + w.y;
    x.save();
    x.beginPath(); x.rect(wx, wy, w.w, w.h); x.clip();
    for (let i = 0; i < st.n; i++) {
      const rx = wx + i * (CW + GAP);
      P.rect(x, rx, wy, CW, w.h, s.reel);
      P.vline(x, rx, wy, w.h, s.reelDark); P.vline(x, rx + CW - 1, wy, w.h, s.reelDark);
      if (rust && wreck > 0.3) { x.fillStyle = 'rgba(120,90,40,' + (0.25 * wreck) + ')'; x.fillRect(rx, wy, CW, w.h); }
      const r = st.reels[i];
      if (!r) continue;
      const pos = r.pos;
      const base = Math.floor(pos);
      const frac = pos - base;
      const fast = r.speed > 6;
      for (let k = -1; k < 4; k++) {
        const idx = base + k;
        const id = r.strip[((idx % r.strip.length) + r.strip.length) % r.strip.length];
        const sy = Math.round(wy + (k - frac) * CH);
        const cx = rx + 3, cy = sy + 1;
        // payline cell index is base+1 when frac == 0
        const isWin = st.win && !r.moving && k === 1 && st.win.cells.includes(i);
        if (isWin) {
          const on = (t * 6 | 0) % 2 === 0;
          P.rect(x, rx + 1, sy, CW - 2, CH, on ? '#ffe680' : '#fff6c0');
        }
        if (fast) x.drawImage(blurred(id), cx, cy - 4);
        else x.drawImage(SE.SPR.get(id), cx, cy);
        if (st.win && st.win.scatter && !r.moving) for (const sc of st.win.scatter) if (sc[1] === i && sc[0] === k && (t * 6 | 0) % 2 === 0) P.frame(x, rx + 1, sy, CW - 2, CH, '#ff4fa0');
        if (st.dimLosers && !r.moving && st.win && !(k === 1 && st.win.cells.includes(i))) { x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(rx, sy, CW, CH); }
      }
    }
    x.drawImage(reelShade(st.id, w.w, w.h), wx, wy);
    if (s.darkReel) { x.fillStyle = 'rgba(255,255,255,0.04)'; x.fillRect(wx, wy, w.w, 1); }
    // payline
    const ply = wy + CH + (CH >> 1);
    x.fillStyle = st.win ? 'rgba(255,60,70,0.9)' : 'rgba(232,48,58,0.45)';
    x.fillRect(wx, ply, w.w, 1);
    // glass glare
    x.fillStyle = 'rgba(255,255,255,0.10)';
    for (let j = 0; j < w.h; j++) x.fillRect(wx + w.w * 0.62 - j * 0.4, wy + j, 4, 1);
    x.restore();
    // reel separators
    for (let i = 1; i < st.n; i++) P.rect(x, wx + i * (CW + GAP) - GAP, wy, GAP, w.h, '#0a0608');
    // cracked glass (wrecked rust bucket)
    if (rust && st.q < 2) {
      x.strokeStyle = 'rgba(255,255,255,0.45)';
      P.line(x, wx + 8, wy + 4, wx + 16, wy + 18, 'rgba(255,255,255,0.4)'); P.line(x, wx + 16, wy + 18, wx + 12, wy + 30, 'rgba(255,255,255,0.4)');
      P.line(x, wx + 16, wy + 18, wx + 28, wy + 22, 'rgba(255,255,255,0.35)');
    }
    // cobwebs
    if (rust && st.q < 1) {
      const cwx = X + g.bw - 1, cwy = Y + g.top + 22;
      for (let i = 0; i < 6; i++) P.line(x, cwx, cwy, cwx - 14 + i * 2, cwy + 2 + i * 3, 'rgba(220,220,240,0.35)');
      for (let r = 4; r < 14; r += 4) for (let i = 0; i < 6; i++) P.dot(x, cwx - r * Math.cos(i * 0.3), cwy + r * Math.sin(i * 0.3 + 0.2), 'rgba(220,220,240,0.5)');
      P.line(x, X + 2, Y + g.panel.y + 14, X + 14, Y + g.panel.y + 30, 'rgba(220,220,240,0.25)');
    }

    // ---- LED display
    const d = g.led;
    const ledText = st.led || '';
    x.save(); x.beginPath(); x.rect(X + d.x, Y + d.y, d.w, d.h); x.clip();
    const tw = P.textWidth(ledText, 1);
    let lx = X + d.x + (d.w - tw) / 2;
    if (tw > d.w - 2) lx = X + d.x + d.w - ((t * 30) % (tw + d.w));
    const ledCol = st.id === 'neon' || st.id === 'cosmic' ? '#5af0ff' : st.id === 'diamond' ? '#8fe6ff' : '#ff4a3a';
    const ledOn = !(rust && st.q < 2 && Math.sin(t * 3.1) > 0.92);
    if (ledOn) {
      // dim segment background
      P.text(x, '8888888888888888', X + d.x + 1, Y + d.y + 1, P.rgba(ledCol, 0.08), 1);
      P.text(x, ledText, lx | 0, Y + d.y + 1, ledCol, 1);
    }
    x.restore();

    // ---- spin button (lights up)
    const b = g.spin;
    const pressed = st.pressed > 0;
    const pulse = st.canSpin ? 0.5 + 0.5 * Math.sin(t * 5) : 0;
    P.rect(x, X + b.x - 1, Y + b.y - 1, b.w + 2, b.h + 2, '#140c10');
    P.rect(x, X + b.x, Y + b.y + (pressed ? 1 : 0), b.w, b.h - (pressed ? 1 : 0), P.mix(s.btn, '#ffffff', pulse * 0.25));
    if (!pressed) P.rect(x, X + b.x, Y + b.y + b.h - 2, b.w, 2, P.shade(s.btn, -0.4));
    P.rect(x, X + b.x + 1, Y + b.y + (pressed ? 1 : 0), b.w - 2, 1, P.shade(s.btn, 0.45));
    P.textC(x, st.freeSpins ? 'FREE' : 'SPIN', X + b.x + b.w / 2, Y + b.y + 1 + (pressed ? 1 : 0), st.id === 'royal' || st.id === 'emperor' ? '#3a0a0a' : '#fff6c2', 1);
    if (st.canSpin) P.ellipseGlow(x, X + b.x + b.w / 2, Y + b.y + 4, 26, 7, s.btn, 0.18 * pulse, 2);

    // ---- lever
    const lv = g.lever, la = st.leverA || 0;
    const ang = -1.25 + la * 2.1; // up (-) to down (+)
    const L = 30;
    const ex = X + lv.px + 3 + Math.cos(ang) * 4, ey = Y + lv.py + Math.sin(ang) * L;
    const lx0 = X + lv.px + 3, ly0 = Y + lv.py;
    P.line(x, lx0, ly0, ex + 4, ey, '#5a5e78'); P.line(x, lx0 + 1, ly0, ex + 5, ey, '#c8ccd8'); P.line(x, lx0 + 2, ly0, ex + 6, ey, '#8a8ea8');
    const ballCol = rust ? (st.q < 3 ? '#a8302a' : '#e8303a') : st.id === 'emperor' || st.id === 'royal' ? '#f0c040' : st.id === 'neon' ? '#ff3aa0' : st.id === 'cosmic' ? '#b04aff' : st.id === 'diamond' ? '#8fe6ff' : '#e8303a';
    P.circle(x, ex + 5, ey, 4, '#140c10'); P.circle(x, ex + 5, ey, 3, P.shade(ballCol, -0.3)); P.circle(x, ex + 4, ey - 1, 2, ballCol); P.dot(x, ex + 3, ey - 2, '#ffffff');
    st._lever = { x: ex - 4, y: Math.min(ey, ly0) - 6, w: 18, h: Math.abs(ly0 - ey) + 14 };

    // ---- marquee
    const mq = M.marquee(st.id, st.n, st.q);
    x.drawImage(mq.c, X + g.marq.x - mq.ox, Y + g.marq.y - mq.oy);
    const m = g.marq, mx = X + m.x, my = Y + m.y;
    if (st.id === 'neon') {
      const on = !(Math.sin(t * 7) > 0.96);
      SE.PROPS.neonSign(x, 'NEON', mx + m.w / 2, my + 6, 2, (t * 0.5 | 0) % 2 ? '#ff3aa0' : '#3ad0ff', on);
    }
    // bulbs: chase pattern, some broken on the wrecked machine
    const list = bulbs(g);
    const speed = st.lights === 'big' ? 22 : st.lights === 'win' ? 14 : st.lights === 'spin' ? 10 : 3;
    const brokenN = rust ? Math.round(list.length * 0.35 * wreck) : 0;
    const brokenRnd = P.rng(9);
    const broken = new Set(); for (let i = 0; i < brokenN; i++) broken.add((brokenRnd() * list.length) | 0);
    list.forEach(([bx, by], i) => {
      let on;
      if (st.lights === 'big') on = ((t * speed | 0) % 2) === 0;
      else on = ((i + (t * speed | 0)) % 3) !== 0;
      if (broken.has(i)) on = i % 2 ? SE.flicker(t, i, true) > 0.5 : false;
      const c = on ? (st.lights === 'big' && i % 2 ? '#ffffff' : s.bulb) : P.shade(s.bulb, -0.6);
      P.rect(x, mx + bx - 1, my + by - 1, 2, 2, c);
      if (on && (st.lights !== 'idle' || i % 3 === 0)) P.dot(x, mx + bx - 1, my + by - 1, '#ffffff');
    });
    if (st.lights !== 'idle') P.ellipseGlow(x, mx + m.w / 2, my + m.h / 2, m.w * 0.6, m.h, s.bulb, st.lights === 'big' ? 0.3 : 0.12, 3);

    // topper animation
    const tcx = mx + m.w / 2;
    if (s.topper === 'siren') {
      const active = st.lights === 'win' || st.lights === 'big';
      const ph = Math.sin(t * (active ? 14 : 1.2));
      const col = active ? (ph > 0 ? '#ff4040' : '#c81010') : (rust && st.q < 2 ? '#6a1a1a' : '#a81a1a');
      P.circle(x, tcx, my - 8, 6, '#3a0a0a'); P.rect(x, tcx - 6, my - 8, 13, 5, '#3a0a0a');
      P.circle(x, tcx, my - 8, 5, col); P.rect(x, tcx - 5, my - 8, 11, 4, col);
      P.rect(x, tcx - 3, my - 11, 2, 3, '#ffb0b0');
      if (active) { P.glow(x, tcx, my - 8, 20, '#ff3030', 0.5, 3); const bx = Math.cos(t * 14) * 30; P.cone(x, tcx + bx | 0, my - 8, my - 2, 2, 20, '#ff4040', 0.2, 2); }
    }
    if (s.topper === 'diamond') { const k = (t * 2) % 3; if (k < 0.4) { P.dot(x, tcx - 3, my - 15, '#fff'); P.dot(x, tcx - 3, my - 17, '#fff'); P.dot(x, tcx - 4, my - 16, '#fff'); P.dot(x, tcx - 2, my - 16, '#fff'); } P.glow(x, tcx, my - 12, 12, '#8fe6ff', 0.25, 3); }
    if (s.topper === 'crown' || s.topper === 'pagoda') P.glow(x, tcx, my - 12, 14, '#ffe080', 0.18 + 0.1 * Math.sin(t * 2), 3);
    if (s.topper === 'planet') { const a = t * 1.5; P.dot(x, tcx + Math.cos(a) * 20, my - 9 + Math.sin(a) * 2.5, '#ffffff'); P.glow(x, tcx, my - 10, 16, '#9a6af0', 0.2, 3); }
    if (s.topper === 'neon') { const on = (t * 2 | 0) % 2; P.text(x, '777', tcx - 8, my - 8, on ? '#3ad0ff' : '#ff3aa0', 1); }
    if (s.topper === 'seven' && st.lights !== 'idle') P.glow(x, tcx, my - 5, 12, '#ffd23a', 0.3, 2);

    // quality sparkle sweep (machines in good condition gleam)
    if (st.q >= 3 && !(rust && st.q < 4)) {
      const period = 6 - Math.min(3, st.q * 0.3);
      const k = (t % period) / period;
      if (k < 0.25) {
        const sx = X + k * 4 * (g.bw + 20) - 10;
        x.save(); x.beginPath(); x.rect(X, Y + g.top + 4, g.bw, g.h - g.top - 12); x.clip();
        x.fillStyle = 'rgba(255,255,255,0.14)';
        for (let j = 0; j < g.h; j++) x.fillRect(sx + j * 0.35, Y + j, 3, 1);
        x.restore();
      }
    }
    return g;
  };
})();
