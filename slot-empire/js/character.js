/* SLOT EMPIRE - the gambler. Drawn from a simple pixel "rig" (shaded capsules + auto outline).
   Sits miserably in the alley and dresses up as the fortune grows. */
(function () {
  'use strict';
  const SE = window.SE, P = SE.P;
  const C = SE.CHAR = {};
  const LX = -0.55, LY = -0.83; // light direction (from the upper left)

  // pixel grid painter with per-pixel shading
  function Grid(w, h) { this.w = w; this.h = h; this.px = new Array(w * h).fill(null); }
  Grid.prototype.set = function (x, y, c) { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.px[y * this.w + x] = c; };
  Grid.prototype.get = function (x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.px[y * this.w + x] : null; };
  function shadeOf(c, nx, ny) {
    const d = nx * LX + ny * LY;
    return d > 0.45 ? c.l : d < -0.35 ? c.d : c.b;
  }
  function pal(base) { return { b: base, l: P.shade(base, 0.22), d: P.shade(base, -0.3) }; }
  // capsule from (x0,y0) to (x1,y1), radius r
  Grid.prototype.cap = function (x0, y0, x1, y1, r, c) {
    const minX = Math.floor(Math.min(x0, x1) - r - 1), maxX = Math.ceil(Math.max(x0, x1) + r + 1);
    const minY = Math.floor(Math.min(y0, y1) - r - 1), maxY = Math.ceil(Math.max(y0, y1) + r + 1);
    const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1;
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5, py = y + 0.5;
      let t = ((px - x0) * dx + (py - y0) * dy) / L2; t = Math.max(0, Math.min(1, t));
      const cx = x0 + dx * t, cy = y0 + dy * t, ex = px - cx, ey = py - cy, d = Math.sqrt(ex * ex + ey * ey);
      if (d <= r) this.set(x, y, shadeOf(c, ex / (r || 1), ey / (r || 1)));
    }
  };
  Grid.prototype.ell = function (cx, cy, rx, ry, c, flat) {
    for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++) for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) {
      const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry;
      if (nx * nx + ny * ny <= 1) this.set(x, y, flat ? c : shadeOf(c, nx, ny));
    }
  };
  Grid.prototype.poly = function (pts, c) {
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (const p of pts) { minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
    for (let y = Math.floor(minY); y <= maxY; y++) for (let x = Math.floor(minX); x <= maxX; x++) {
      const px = x + 0.5, py = y + 0.5; let ins = false;
      for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) {
        const [xa, ya] = pts[a], [xb, yb] = pts[b];
        if ((ya > py) !== (yb > py) && px < (xb - xa) * (py - ya) / (yb - ya) + xa) ins = !ins;
      }
      if (ins) this.set(x, y, c);
    }
  };
  Grid.prototype.toCanvas = function (outline) {
    const [c, x] = P.canvas(this.w, this.h);
    const out = this.px.slice();
    if (outline) for (let y = 0; y < this.h; y++) for (let X = 0; X < this.w; X++) {
      if (this.get(X, y)) continue;
      if (this.get(X - 1, y) || this.get(X + 1, y) || this.get(X, y - 1) || this.get(X, y + 1)) out[y * this.w + X] = outline;
    }
    for (let i = 0; i < out.length; i++) if (out[i]) { x.fillStyle = out[i]; x.fillRect(i % this.w, (i / this.w) | 0, 1, 1); }
    return c;
  };

  // outfits per location
  const OUTFITS = [
    { hair: '#6a3a1c', skin: '#e0a880', shirt: '#d8d0c0', pants: '#3a4262', shoe: '#6a6e80', sole: '#d8d8e0', sit: true, torn: true, dirty: true },
    { hair: '#6a3a1c', skin: '#e0a880', shirt: '#5a6074', pants: '#34466a', shoe: '#4a3a2a', sole: '#c8c8d0', sit: true, up: true, hoodie: true },
    { hair: '#5a2e14', skin: '#e0a880', shirt: '#6a3aa8', pants: '#2a3a6a', shoe: '#f0f0f0', sole: '#ff3aa0', hoodie: true, chainC: '#ffd23a' },
    { hair: '#3a200e', skin: '#e0a880', shirt: '#1e2448', pants: '#1e2448', shoe: '#1a1a1a', sole: '#3a3a3a', suit: true, tie: '#c81e2a' },
    { hair: '#2a1608', skin: '#e0a880', shirt: '#16161c', pants: '#16161c', shoe: '#0e0e0e', sole: '#f0c040', suit: true, bow: '#f0c040', shades: true, chainC: '#f0c040' },
    { hair: '#2a1608', skin: '#e0a880', shirt: '#f2f2f8', pants: '#f2f2f8', shoe: '#f0c040', sole: '#a87a2a', suit: true, bow: '#f0c040', shades: true, crown: true, chainC: '#f0c040' }
  ];
  C.OUTFITS = OUTFITS;

  function hairBlob(g, cx, cy, r, col, facing) {
    const c = pal(col);
    g.ell(cx - 1, cy - 1, r + 1, r, c);
    // messy spikes
    const spikes = [[-0.95, -0.45], [-0.55, -0.9], [-0.05, -1.05], [0.45, -0.9], [-1.05, 0.2]];
    for (const [sx, sy] of spikes) g.cap(cx + sx * r * 0.8, cy + sy * r * 0.8, cx + sx * (r + 1.6), cy + sy * (r + 1.4), 1, c);
    if (facing) g.cap(cx + r * 0.4, cy - r * 0.6, cx + r + 1, cy - r * 0.2, 1.3, c); // fringe toward the face
  }

  function drawSit(o, up) {
    const g = new Grid(54, 62);
    const skin = pal(o.skin), shirt = pal(o.shirt), pants = pal(o.pants), shoe = pal(o.shoe);
    const farP = pal(P.shade(o.pants, -0.25)), farS = pal(P.shade(o.shoe, -0.25));
    // far leg
    g.cap(16, 51, 31, 34, 5, farP); g.cap(31, 34, 34, 53, 4.2, farP); g.ell(37, 56, 5.5, 3, farS);
    // torso (back against the wall)
    g.cap(14, 49, 18, 28, 8.5, shirt);
    if (o.hoodie) g.cap(13, 30, 16, 24, 6, pal(P.shade(o.shirt, -0.12)));
    // near leg
    g.cap(18, 52, 35, 36, 5.6, pants); g.cap(35, 36, 38, 55, 4.8, pants);
    g.ell(41, 57, 6.5, 3.2, shoe); for (let x = 35; x < 48; x++) g.set(x, 59, o.sole);
    if (o.torn) { g.set(35, 38, o.skin); g.set(36, 38, o.skin); g.set(36, 39, skin.d); g.set(37, 47, o.skin); }
    if (o.dirty) { g.set(14, 40, shirt.d); g.set(16, 44, shirt.d); g.set(12, 36, shirt.d); }
    // arms crossed on the knees
    g.cap(22, 29, 31, 32, 3.8, shirt);
    g.cap(31, 32, 39, 30, 3.1, skin); g.ell(40, 30, 2.6, 2.4, skin);
    g.cap(23, 27, 33, 28, 3.4, pal(P.shade(o.shirt, -0.15)));
    if (!up) {
      // head bowed onto the arms
      g.ell(31, 23, 7.5, 7, skin);
      hairBlob(g, 29, 20, 7.5, o.hair, false);
      g.set(32, 27, skin.d); g.set(33, 27, skin.d); // ear
    } else {
      g.cap(21, 25, 23, 20, 3, skin); // neck
      g.ell(25, 15, 7, 7.5, skin);
      hairBlob(g, 23, 12, 7.2, o.hair, true);
      g.set(29, 15, '#1a1020'); g.set(29, 14, '#1a1020'); // eye
      g.set(28, 12, P.shade(o.hair, -0.2)); g.set(29, 12, P.shade(o.hair, -0.2)); // brow
      g.set(29, 19, skin.d); g.set(30, 19, skin.d); // mouth
      g.set(23, 16, skin.d); // ear
    }
    return g;
  }

  function drawStand(o, cheer) {
    const g = new Grid(40, 90);
    const skin = pal(o.skin), shirt = pal(o.shirt), pants = pal(o.pants), shoe = pal(o.shoe);
    const farP = pal(P.shade(o.pants, -0.22)), farSh = pal(P.shade(o.shirt, -0.2)), farS = pal(P.shade(o.shoe, -0.22));
    const lift = cheer ? 0 : 0;
    // legs
    g.cap(17, 54, 16, 70, 4.6, farP); g.cap(16, 70, 16, 83, 4, farP); g.ell(19, 86, 5.2, 2.6, farS);
    g.cap(22, 54, 23, 70, 4.8, pants); g.cap(23, 70, 23, 83, 4.2, pants); g.ell(26, 86, 5.6, 2.8, shoe);
    for (let x = 21; x < 32; x++) g.set(x, 88, o.sole);
    // far arm
    if (cheer) { g.cap(14, 32, 8, 22, 3.4, farSh); g.cap(8, 22, 6, 10, 3, farSh); g.ell(6, 8, 2.6, 2.6, skin); }
    else { g.cap(14, 32, 12, 44, 3.4, farSh); g.cap(12, 44, 13, 54, 3, farSh); g.ell(13, 56, 2.5, 2.5, pal(P.shade(o.skin, -0.15))); }
    // torso
    g.cap(19, 52, 19, 32, 9.5, shirt);
    g.cap(19, 54, 19, 50, 8.5, pants);
    if (o.suit) {
      // white shirt V + lapels
      g.poly([[16, 28], [23, 28], [19.5, 40]], o.shirt === '#f2f2f8' ? '#ffffff' : '#f0f0f0');
      g.cap(16, 29, 18.5, 40, 1, pal(P.shade(o.shirt, -0.2))); g.cap(23, 29, 20.5, 40, 1, pal(P.shade(o.shirt, 0.15)));
      if (o.tie) { g.cap(19.5, 30, 19.5, 41, 1.2, pal(o.tie)); }
      if (o.bow) { g.ell(18, 29.5, 1.8, 1.4, pal(o.bow), true); g.ell(21, 29.5, 1.8, 1.4, pal(o.bow), true); g.set(19, 29, o.bow); g.set(20, 29, o.bow); }
      for (let y = 43; y < 51; y += 4) g.set(21, y, P.shade(o.shirt, -0.4)); // buttons
    }
    if (o.hoodie) { g.cap(14, 30, 18, 23, 5, pal(P.shade(o.shirt, -0.15))); g.set(21, 34, '#f0f0f0'); g.set(21, 35, '#f0f0f0'); g.set(18, 34, '#f0f0f0'); g.set(18, 36, '#f0f0f0'); }
    if (o.chainC) { for (let i = 0; i < 7; i++) g.set(16 + i, 31 + Math.round(Math.sin(i / 6 * Math.PI) * 3), i % 2 ? o.chainC : P.shade(o.chainC, 0.4)); }
    // neck + head
    g.cap(19, 26, 20, 20, 3.2, skin);
    g.ell(20, 13, 7.5, 8.5, skin);
    hairBlob(g, 18, 9, 7.6, o.hair, true);
    g.set(28, 14, skin.b); g.set(28, 15, skin.d); // nose
    if (o.shades) { for (let x = 21; x < 28; x++) g.set(x, 13, '#0a0a12'); g.set(22, 14, '#0a0a12'); g.set(23, 14, '#0a0a12'); g.set(25, 14, '#0a0a12'); g.set(26, 14, '#0a0a12'); g.set(22, 13, '#7a7ac0'); }
    else { g.set(25, 13, '#1a1020'); g.set(25, 12, '#1a1020'); g.set(24, 10, P.shade(o.hair, -0.2)); g.set(25, 10, P.shade(o.hair, -0.2)); }
    if (cheer) { g.set(24, 17, '#5a1018'); g.set(25, 17, '#5a1018'); g.set(26, 17, '#5a1018'); g.set(25, 18, '#e85a6a'); }
    else { g.set(25, 17, skin.d); g.set(26, 17, skin.d); g.set(26, 16, skin.d); }
    g.set(18, 14, skin.d); // ear
    // near arm
    if (cheer) { g.cap(24, 32, 30, 22, 3.6, shirt); g.cap(30, 22, 32, 10, 3.2, shirt); g.ell(32, 7, 2.8, 2.8, skin); }
    else { g.cap(24, 32, 26, 44, 3.6, shirt); g.cap(26, 44, 26, 54, 3.2, shirt); g.ell(26, 56, 2.7, 2.7, skin); }
    if (o.crown) {
      const cr = pal('#f0c040');
      g.poly([[13, 3], [14, -4], [17, 0], [20, -5], [23, 0], [26, -4], [27, 3]].map(p => [p[0], p[1] + 2]), '#f0c040');
      for (let x = 14; x < 27; x++) g.set(x, 4, cr.d);
      g.set(20, 2, '#e3243b'); g.set(16, 3, '#3a8aff'); g.set(24, 3, '#3a8aff');
    }
    return g;
  }

  const cache = {};
  C.sprite = function (loc, pose) {
    const k = loc + pose;
    if (cache[k]) return cache[k];
    const o = OUTFITS[loc];
    const g = pose === 'sit' ? drawSit(o, false) : pose === 'sitUp' ? drawSit(o, true) : drawStand(o, pose === 'cheer');
    cache[k] = g.toCanvas('#120a14');
    return cache[k];
  };

  // runtime state
  C.state = { cheerT: 0, upT: 0, bubble: null, bubbleT: 0, nextBubble: 6 };
  C.react = function (tier) {
    if (tier === 'small') C.state.upT = 1.2;
    if (tier === 'big' || tier === 'mega' || tier === 'jackpot') { C.state.upT = 3; C.state.cheerT = tier === 'big' ? 1.6 : 3; C.say(tier === 'jackpot' ? 'JACKPOT!!' : tier === 'mega' ? 'YES!!!' : 'NICE!'); }
  };
  C.say = function (text, dur) { C.state.bubble = text; C.state.bubbleT = dur || 2.2; };

  const IDLE_LINES = [
    ['...', 'just one more...', 'so cold...', '$?', 'my luck will turn', 'need a sandwich'],
    ['getting there...', 'smells like smoke', 'one more spin', 'feeling lucky'],
    ['love these lights', 'big money!', "let's go!"],
    ['fancy...', 'champagne?', 'living the dream'],
    ['members only', 'too easy', 'buy the club?'],
    ['king of the city', 'what a view', 'Slot Emperor!']
  ];

  C.draw = function (x, L, loc, t, dt) {
    const s = C.state;
    s.upT = Math.max(0, s.upT - dt); s.cheerT = Math.max(0, s.cheerT - dt);
    const o = OUTFITS[loc];
    let X, Y, headY;
    if (o.sit) {
      const pose = s.upT > 0 || (o.up && Math.sin(t * 0.25) > 0.2) ? 'sitUp' : 'sit';
      const spr = C.sprite(loc, pose);
      X = L.charX - spr.width + 4; Y = L.F - spr.height + 3;
      let dy = 0;
      if (pose === 'sit') dy = Math.sin(t * 1.4) > 0.75 ? 1 : 0; // slow, sad breathing
      if (s.cheerT > 0) dy = -(Math.abs(Math.sin(t * 12)) * 3 | 0);
      P.ellipse(x, X + spr.width / 2 - 2, L.F, 18, 2, 'rgba(0,0,0,0.45)');
      x.drawImage(spr, X, Y + dy);
      X += spr.width * 0.5; headY = Y + (pose === 'sit' ? 12 : 2);
    } else {
      const pose = s.cheerT > 0 ? 'cheer' : 'stand';
      const spr = C.sprite(loc, pose);
      X = L.charX - spr.width + 2; Y = L.F - spr.height + 1;
      let dy = Math.sin(t * 2.2) > 0.6 ? 1 : 0;
      if (pose === 'cheer') dy = -(Math.abs(Math.sin(t * 9)) * 7 | 0);
      P.ellipse(x, X + spr.width / 2 + 2, L.F, 12, 2, 'rgba(0,0,0,0.45)');
      x.drawImage(spr, X, Y + dy);
      X += spr.width * 0.55; headY = Y - (o.crown ? 6 : 0);
    }
    // thought bubbles
    s.nextBubble -= dt;
    if (s.nextBubble <= 0 && !s.bubble) {
      const lines = IDLE_LINES[loc];
      C.say(lines[(Math.random() * lines.length) | 0], 2.6);
      s.nextBubble = 14 + Math.random() * 16;
    }
    if (s.bubble) {
      s.bubbleT -= dt;
      const txt = s.bubble.toUpperCase();
      const w = P.textWidth(txt, 1) + 6;
      const minX = (L.safeL || 0) + 2;
      const bx = Math.round(Math.max(minX, Math.min(L.mx - w - 2 > minX ? L.mx - w - 2 : L.W - w - 2, X - w / 2))), by = Math.round(headY - 16);
      P.rrect(x, bx - 1, by - 1, w + 2, 11, '#120a14'); P.rrect(x, bx, by, w, 9, '#f4f0e6');
      const tx = Math.max(bx + 2, Math.min(bx + w - 3, Math.round(X)));
      P.rect(x, tx - 1, by + 9, 3, 2, '#120a14'); P.dot(x, tx, by + 9, '#f4f0e6');
      P.text(x, txt, bx + 3, by + 1, '#2a1a30', 1);
      if (s.bubbleT <= 0) s.bubble = null;
    }
    return { x: X, y: Y };
  };
})();
