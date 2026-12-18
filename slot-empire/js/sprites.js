/* SLOT EMPIRE - reel symbols and UI icons, drawn as 16x16 pixel sprites. */
(function () {
  'use strict';
  const SE = window.SE, P = SE.P;
  const S = SE.SPR = {};
  const OUT = '#1b0f1e';

  const MINI = { B: ['110', '101', '110', '101', '110'], A: ['010', '101', '111', '101', '101'], R: ['110', '101', '110', '101', '101'],
    $: ['011', '110', '010', '011', '110'], W: ['101', '101', '101', '111', '101'], X: ['101', '101', '010', '101', '101'], P: ['110', '101', '110', '100', '100'] };
  function mini(x, s, X, Y, c) {
    x.fillStyle = c;
    for (const ch of s) { const g = MINI[ch]; for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (g[j][i] === '1') x.fillRect(X + i, Y + j, 1, 1); X += 4; }
  }
  // fill rows: fn(y) => [x0, x1] or null
  function rows(x, y0, y1, fn, c) { x.fillStyle = c; for (let y = y0; y <= y1; y++) { const r = fn(y); if (r) x.fillRect(r[0], y, r[1] - r[0] + 1, 1); } }
  function poly(x, pts, c, w, h) {
    x.fillStyle = c;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const px = i + 0.5, py = j + 0.5; let inside = false;
      for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) {
        const [xa, ya] = pts[a], [xb, yb] = pts[b];
        if ((ya > py) !== (yb > py) && px < (xb - xa) * (py - ya) / (yb - ya) + xa) inside = !inside;
      }
      if (inside) x.fillRect(i, j, 1, 1);
    }
  }
  function build(draw, outline) {
    const [c, x] = P.canvas(14, 14);
    draw(x);
    return P.outline(c, outline || OUT);
  }

  const D = {};
  D.cherry = x => {
    P.line(x, 4, 6, 7, 1, '#3d6b25'); P.line(x, 10, 6, 8, 1, '#3d6b25'); P.line(x, 5, 6, 8, 1, '#5a9a32');
    P.ellipse(x, 10, 2, 2, 1, '#6cc644'); P.dot(x, 11, 1, '#a8f07a');
    P.circle(x, 4, 10, 3, '#8a0a24'); P.circle(x, 3, 9, 2, '#e0203a'); P.dot(x, 2, 8, '#ffd0d8'); P.dot(x, 3, 8, '#ff7d92');
    P.circle(x, 10, 10, 3, '#8a0a24'); P.circle(x, 9, 9, 2, '#e0203a'); P.dot(x, 8, 8, '#ffd0d8'); P.dot(x, 9, 8, '#ff7d92');
  };
  D.lemon = x => {
    P.ellipse(x, 7, 7, 6, 4, '#c27f0c'); P.ellipse(x, 7, 6, 5, 3, '#f6cd25'); P.ellipse(x, 6, 5, 3, 1, '#fde77a');
    P.dot(x, 4, 5, '#ffffff'); P.dot(x, 0, 7, '#c27f0c'); P.dot(x, 13, 7, '#c27f0c'); P.dot(x, 9, 9, '#d99a14'); P.dot(x, 6, 9, '#d99a14');
  };
  D.bell = x => {
    const f = y => { if (y < 1) return null; if (y <= 4) { const w = Math.round(Math.sqrt(9 - (4 - y) * (4 - y) * 0.6) + 0.8); return [7 - w, 6 + w]; }
      if (y <= 9) { const w = 3 + Math.round((y - 4) * 0.6); return [7 - w, 6 + w]; } if (y === 10) return [0, 13]; return null; };
    rows(x, 1, 10, f, '#a8650a');
    rows(x, 1, 9, y => { const r = f(y); return r && [r[0], r[1] - 2]; }, '#f4b52a');
    rows(x, 2, 8, y => { const r = f(y); return r && [r[0] + 1, r[0] + 2]; }, '#ffe58a');
    P.rect(x, 1, 10, 11, 1, '#d48e16');
    P.rect(x, 6, 0, 2, 1, '#a8650a');
    P.circle(x, 7, 12, 1, '#a8650a'); P.dot(x, 7, 12, '#f4b52a');
  };
  D.bar = x => {
    P.rrect(x, 0, 3, 14, 8, '#d9a52a'); P.rrect(x, 1, 4, 12, 6, '#191226'); P.rect(x, 1, 4, 12, 1, '#2e2346');
    mini(x, 'BAR', 2, 5, '#ffffff');
  };
  function seven(x, c0, c1, c2, c3) {
    P.rect(x, 2, 1, 11, 3, c1); P.rect(x, 2, 1, 11, 1, c2); P.rect(x, 2, 1, 2, 2, c0);
    for (let i = 0; i < 9; i++) { const xx = 11 - Math.round(i * 0.62); P.rect(x, xx - 2, 4 + i, 3, 1, c1); P.dot(x, xx, 4 + i, c3); }
    P.rect(x, 4, 13, 3, 1, c1);
    P.dot(x, 3, 2, c2);
  }
  D.seven = x => seven(x, '#8a0a24', '#e3243b', '#ff9aa8', '#9c0f2a');
  D.gold7 = x => { seven(x, '#9a5d00', '#ffc533', '#fff6c2', '#c27f0c'); P.dot(x, 13, 0, '#ffffff'); P.dot(x, 0, 12, '#fff6c2'); };
  D.coin = x => {
    P.circle(x, 7, 7, 6, '#a8650a'); P.circle(x, 6, 6, 5, '#f4b52a'); P.circle(x, 7, 7, 4, '#d48e16'); P.circle(x, 6, 6, 3, '#ffd34d');
    mini(x, '$', 6, 5, '#a8650a'); P.dot(x, 4, 3, '#fff6c2'); P.dot(x, 3, 4, '#fff6c2');
  };
  D.diamond = x => {
    poly(x, [[3, 2], [11, 2], [14, 5], [7, 14], [0, 5]], '#1a6fb8', 14, 14);
    poly(x, [[3, 2], [11, 2], [13, 5], [1, 5]], '#8fe6ff', 14, 14);
    poly(x, [[1, 5], [7, 5], [7, 13]], '#4fc4f0', 14, 14);
    poly(x, [[5, 2], [9, 2], [10, 5], [4, 5]], '#d6f8ff', 14, 14);
    P.dot(x, 4, 3, '#ffffff'); P.dot(x, 3, 6, '#bdf2ff');
  };
  function star(x, cx, cy, R, r, c) {
    const pts = [];
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5; const rr = i % 2 ? r : R; pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); }
    poly(x, pts, c, 14, 14);
  }
  D.wild = x => {
    star(x, 7, 7.6, 7.4, 3.2, '#b0128a'); star(x, 7, 7.4, 6.2, 2.6, '#ff4fd0'); star(x, 6.6, 7, 4, 1.7, '#ffd0f4');
    mini(x, 'W', 6, 6, '#7a0060');
  };
  D.crown = x => {
    poly(x, [[0, 3], [4, 7], [7, 1], [10, 7], [14, 3], [12, 12], [2, 12]], '#c27f0c', 14, 14);
    poly(x, [[1, 5], [4, 8], [7, 3], [10, 8], [13, 5], [11, 10], [3, 10]], '#ffc533', 14, 14);
    P.rect(x, 2, 10, 10, 3, '#d48e16'); P.rect(x, 2, 10, 10, 1, '#fff0a0');
    P.dot(x, 4, 11, '#e3243b'); P.dot(x, 7, 11, '#2e9cff'); P.dot(x, 10, 11, '#e3243b');
    P.dot(x, 0, 2, '#fff6c2'); P.dot(x, 7, 0, '#fff6c2'); P.dot(x, 13, 2, '#fff6c2');
  };
  D.bonus = x => {
    P.rect(x, 0, 3, 14, 9, '#c21a6a'); P.rect(x, 0, 3, 14, 7, '#ff4fa0'); P.rect(x, 1, 4, 12, 1, '#ffb0d6');
    x.clearRect(0, 6, 1, 3); x.clearRect(13, 6, 1, 3);
    for (let y = 4; y < 11; y += 2) P.dot(x, 3, y, '#ffd0e6');
    star(x, 8.5, 7.6, 3.4, 1.5, '#fff27a');
  };
  D.can = x => {
    poly(x, [[2, 4], [11, 1], [13, 8], [4, 12]], '#7d1520', 14, 14);
    poly(x, [[3, 4], [10, 2], [12, 7], [4, 10]], '#c62a35', 14, 14);
    P.line(x, 4, 6, 11, 4, '#e8e0d0'); P.line(x, 5, 7, 9, 6, '#e8e0d0');
    poly(x, [[1, 5], [3, 3], [5, 11], [3, 13]], '#9aa0a8', 14, 14); P.line(x, 2, 5, 3, 11, '#d0d6dc');
    P.dot(x, 8, 9, '#7d1520'); P.dot(x, 9, 3, '#e8606a');
  };
  D.bolt = x => {
    P.line(x, 5, 8, 12, 13, '#5c4434'); P.line(x, 6, 8, 13, 13, '#8a6a50'); P.line(x, 6, 7, 13, 12, '#5c4434');
    for (let i = 0; i < 4; i++) P.dot(x, 8 + i * 1.5, 10 + i * 1.2, '#b07a4a');
    poly(x, [[1, 3], [4, 1], [8, 2], [9, 6], [6, 8], [2, 7]], '#6b4a30', 14, 14);
    poly(x, [[2, 3], [4, 2], [7, 3], [7, 5], [5, 7], [3, 6]], '#a0764c', 14, 14);
    P.dot(x, 4, 3, '#d7a676'); P.dot(x, 6, 6, '#b8562a'); P.dot(x, 3, 5, '#b8562a');
  };

  // ---------------------------------------------------------------- icons
  D.clover = x => {
    const g = '#2e9a3a', l = '#5fd35a', h = '#b6f59c';
    P.circle(x, 4, 4, 3, g); P.circle(x, 9, 4, 3, g); P.circle(x, 4, 9, 3, g); P.circle(x, 9, 9, 3, g);
    P.circle(x, 4, 4, 2, l); P.circle(x, 9, 4, 2, l); P.circle(x, 4, 9, 2, l); P.circle(x, 9, 9, 2, l);
    P.dot(x, 3, 3, h); P.dot(x, 8, 3, h); P.dot(x, 3, 8, h);
    P.line(x, 7, 9, 11, 13, '#1f6b28');
  };
  D.clock = x => {
    P.rect(x, 6, 0, 3, 2, '#9aa0b8'); P.circle(x, 7, 8, 6, '#3c3f5a'); P.circle(x, 7, 8, 5, '#e8ecf8'); P.circle(x, 7, 8, 4, '#ffffff');
    P.vline(x, 7, 5, 4, '#1b1b2e'); P.hline(x, 7, 8, 3, '#1b1b2e'); P.dot(x, 7, 8, '#e3243b');
    P.dot(x, 3, 8, '#9aa0b8'); P.dot(x, 11, 8, '#9aa0b8'); P.dot(x, 7, 12, '#9aa0b8');
  };
  D.star = x => { star(x, 7, 7.6, 7.4, 3.2, '#c27f0c'); star(x, 7, 7.3, 6.2, 2.7, '#ffd23a'); star(x, 6.4, 6.6, 3.4, 1.5, '#fff3a6'); };
  D.gem = D.diamond;
  D.reel = x => {
    P.rrect(x, 1, 0, 12, 14, '#8a1020'); P.rect(x, 3, 1, 8, 2, '#ffd23a');
    P.rect(x, 2, 4, 10, 6, '#1b0f1e'); P.rect(x, 3, 5, 2, 4, '#f4f0e6'); P.rect(x, 6, 5, 2, 4, '#f4f0e6'); P.rect(x, 9, 5, 2, 4, '#f4f0e6');
    P.dot(x, 3, 6, '#e3243b'); P.dot(x, 6, 6, '#e3243b'); P.dot(x, 9, 6, '#f4b52a');
    P.rect(x, 3, 11, 8, 2, '#3a0a12'); P.rect(x, 13, 3, 1, 5, '#9aa0b8'); P.dot(x, 13, 2, '#e3243b');
  };
  D.ticket = D.bonus;
  D.wrench = x => {
    P.line(x, 3, 11, 9, 5, '#6b7088'); P.line(x, 2, 11, 9, 4, '#c8ccd8'); P.line(x, 3, 12, 10, 5, '#6b7088');
    P.circle(x, 10, 3, 3, '#c8ccd8'); x.clearRect(10, 0, 2, 4);
    P.circle(x, 3, 11, 2, '#9aa0b8'); P.dot(x, 3, 11, '#3c3f5a'); P.dot(x, 9, 2, '#ffffff');
  };
  D.auto = x => {
    for (let a = 0; a < 26; a++) {
      const t = a / 26 * Math.PI * 2; if (a % 13 > 10) continue;
      P.rect(x, 6 + Math.cos(t) * 5.2, 6 + Math.sin(t) * 5.2, 2, 2, '#3ad0ff');
    }
    poly(x, [[10, 0], [14, 4], [9, 5]], '#3ad0ff', 14, 14); poly(x, [[4, 14], [0, 10], [5, 9]], '#3ad0ff', 14, 14);
    P.circle(x, 7, 7, 2, '#ffd23a');
  };
  D.lever = x => {
    P.rect(x, 9, 9, 4, 5, '#6b7088'); P.rect(x, 10, 9, 2, 5, '#9aa0b8');
    P.line(x, 10, 10, 5, 3, '#c8ccd8'); P.line(x, 11, 10, 6, 3, '#8a90a8');
    P.circle(x, 4, 3, 3, '#9c0f2a'); P.circle(x, 3, 2, 2, '#ff3a4a'); P.dot(x, 2, 1, '#ffd0d8');
  };
  D.door = x => {
    P.rect(x, 2, 0, 10, 14, '#5a3420'); P.rect(x, 3, 1, 8, 13, '#8a5a32'); P.rect(x, 4, 2, 6, 4, '#a8743e'); P.rect(x, 4, 7, 6, 5, '#a8743e');
    P.dot(x, 9, 7, '#ffd23a'); P.rect(x, 0, 13, 14, 1, '#ffd23a');
  };
  D.trophy = x => {
    P.rect(x, 3, 0, 8, 6, '#c27f0c'); P.rect(x, 4, 0, 6, 6, '#ffc533'); P.circle(x, 7, 5, 4, '#ffc533'); P.rect(x, 3, 0, 8, 1, '#fff0a0');
    P.frame(x, 0, 1, 3, 4, '#c27f0c'); P.frame(x, 11, 1, 3, 4, '#c27f0c');
    P.rect(x, 6, 9, 2, 2, '#c27f0c'); P.rect(x, 3, 11, 8, 3, '#7a4a10'); P.rect(x, 4, 11, 6, 1, '#c27f0c');
    P.dot(x, 5, 2, '#ffffff');
  };
  D.gear = x => {
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; P.rect(x, 6 + Math.cos(a) * 5.5, 6 + Math.sin(a) * 5.5, 2, 2, '#9aa0b8'); }
    P.circle(x, 7, 7, 5, '#9aa0b8'); P.circle(x, 7, 7, 4, '#c8ccd8'); P.circle(x, 7, 7, 2, '#3c3f5a');
  };
  D.lock = x => {
    P.frame(x, 3, 0, 8, 8, '#9aa0b8'); P.frame(x, 4, 1, 6, 7, '#6b7088');
    P.rect(x, 1, 6, 12, 8, '#c27f0c'); P.rect(x, 2, 7, 10, 6, '#ffc533'); P.rect(x, 6, 9, 2, 3, '#5a3420');
  };
  D.map = x => {
    P.rect(x, 0, 2, 14, 11, '#c9b48a'); P.rect(x, 1, 3, 12, 9, '#efdcae');
    P.line(x, 2, 10, 6, 6, '#a87a4a'); P.line(x, 6, 6, 9, 8, '#a87a4a'); P.line(x, 9, 8, 12, 4, '#a87a4a');
    P.circle(x, 11, 4, 2, '#e3243b'); P.dot(x, 11, 4, '#ffffff');
  };
  D.chart = x => {
    P.rect(x, 1, 9, 3, 5, '#3ad0ff'); P.rect(x, 5, 6, 3, 8, '#5fd35a'); P.rect(x, 9, 2, 3, 12, '#ffd23a');
    P.line(x, 1, 6, 11, 0, '#ffffff');
  };
  D.gift = x => {
    P.rect(x, 1, 5, 12, 9, '#7a1a9a'); P.rect(x, 0, 3, 14, 3, '#b03ad0'); P.rect(x, 6, 3, 2, 11, '#ffd23a');
    P.line(x, 7, 3, 3, 0, '#ffd23a'); P.line(x, 7, 3, 11, 0, '#ffd23a'); P.rect(x, 0, 3, 14, 1, '#e08af5');
  };

  // ---- upgrade icons added with the location upgrade tiers
  D.dice = x => {
    P.rrect(x, 0, 2, 10, 10, '#d8d0e8'); P.rect(x, 1, 3, 8, 8, '#ffffff'); P.rect(x, 1, 10, 8, 1, '#b8aed0');
    P.rrect(x, 6, 5, 8, 8, '#a8182e'); P.rect(x, 7, 6, 6, 6, '#e3243b'); P.rect(x, 7, 6, 6, 1, '#ff7d92');
    P.dot(x, 3, 5, '#1b0f1e'); P.dot(x, 5, 7, '#1b0f1e');
    P.dot(x, 8, 7, '#ffffff'); P.dot(x, 10, 9, '#ffffff'); P.dot(x, 12, 11, '#ffffff'); P.dot(x, 12, 7, '#ffffff'); P.dot(x, 8, 11, '#ffffff');
  };
  D.flame = x => {
    poly(x, [[7, 0], [12, 6], [12, 10], [10, 13], [4, 13], [2, 10], [2, 6], [4, 3], [5, 6]], '#e3402a', 14, 14);
    poly(x, [[7, 4], [10, 8], [10, 11], [8, 13], [5, 13], [4, 11], [4, 8], [6, 7]], '#ff9a2a', 14, 14);
    poly(x, [[7, 8], [9, 11], [8, 13], [6, 13], [5, 11]], '#ffe680', 14, 14);
  };
  D.magnet = x => {
    P.rect(x, 1, 2, 4, 7, '#e3243b'); P.rect(x, 9, 2, 4, 7, '#e3243b');
    rows(x, 9, 13, y => { const w = [6, 6, 5, 4, 2][y - 9]; return [7 - w, 6 + w]; }, '#e3243b');
    P.rect(x, 2, 3, 1, 7, '#ff9aa8'); P.rect(x, 3, 11, 8, 1, '#a8182e');
    P.rect(x, 1, 0, 4, 2, '#d8dce8'); P.rect(x, 9, 0, 4, 2, '#d8dce8');
  };
  D.bank = x => {
    poly(x, [[7, 0], [14, 4], [0, 4]], '#ffc533', 14, 14); P.rect(x, 0, 4, 14, 1, '#c27f0c');
    for (const c of [1, 6, 11]) { P.rect(x, c, 5, 2, 6, '#efe6d0'); P.rect(x, c + 1, 5, 1, 6, '#b8ae98'); }
    P.rect(x, 0, 11, 14, 3, '#c27f0c'); P.rect(x, 0, 11, 14, 1, '#ffc533'); P.dot(x, 7, 2, '#7a4a10');
  };
  D.hourglass = x => {
    P.rect(x, 1, 0, 12, 2, '#a86a2a'); P.rect(x, 1, 12, 12, 2, '#a86a2a');
    poly(x, [[2, 2], [12, 2], [8, 7], [12, 12], [2, 12], [6, 7]], '#b8e4ff', 14, 14);
    poly(x, [[4, 3], [10, 3], [7, 6]], '#ffd23a', 14, 14); poly(x, [[7, 8], [11, 12], [3, 12]], '#ffd23a', 14, 14);
    P.rect(x, 7, 6, 1, 4, '#ffd23a');
  };
  D.xp = x => {
    P.rrect(x, 0, 2, 14, 10, '#3a2a7a'); P.rect(x, 1, 3, 12, 8, '#6a4ad0'); P.rect(x, 1, 3, 12, 1, '#9a80ff');
    mini(x, 'XP', 3, 5, '#ffe680');
  };
  D.planet = x => {
    P.circle(x, 7, 7, 5, '#5a2aa0'); P.circle(x, 6, 6, 4, '#8a4ae0'); P.dot(x, 5, 4, '#d0b0ff'); P.rect(x, 7, 8, 3, 1, '#5a2aa0');
    P.line(x, 0, 10, 13, 4, '#ffd23a'); P.line(x, 0, 11, 13, 5, '#c27f0c');
  };
  D.refund = x => {
    P.circle(x, 6, 8, 5, '#9a5d00'); P.circle(x, 6, 8, 4, '#ffc533'); P.circle(x, 5, 7, 2, '#ffe680'); mini(x, '$', 5, 6, '#9a5d00');
    P.rect(x, 9, 1, 5, 2, '#5fd35a'); P.line(x, 9, 2, 11, 0, '#5fd35a'); P.line(x, 9, 2, 11, 4, '#5fd35a');
  };
  D.handcoin = x => {
    P.circle(x, 7, 4, 3, '#9a5d00'); P.circle(x, 7, 4, 2, '#ffc533'); P.dot(x, 6, 3, '#fff6c2');
    P.rect(x, 1, 9, 9, 4, '#e8b088'); P.rect(x, 9, 8, 4, 3, '#e8b088'); P.rect(x, 1, 9, 9, 1, '#ffd0b0'); P.rect(x, 0, 9, 2, 5, '#3a5ad0');
  };

  S.cache = {};
  S.get = function (id) {
    if (!S.cache[id]) { const d = D[id] || D.coin; S.cache[id] = build(d); }
    return S.cache[id];
  };
  // data URL for DOM <img> icons
  const urlCache = {};
  S.url = function (id, scale) {
    const k = id + '@' + (scale || 4);
    if (!urlCache[k]) urlCache[k] = P.scaleUp(S.get(id), scale || 4).toDataURL();
    return urlCache[k];
  };
  S.img = (id, cls) => '<img class="pxi ' + (cls || '') + '" src="' + S.url(id) + '" alt="">';
})();
