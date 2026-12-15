// The animated pixel-art arena backdrop used behind the lobby, rooms and question screens:
// night sky, snowy mountains, pines, floodlight towers, stands full of a moving crowd,
// glass + boards and a perspective ice surface — plus falling snow.
import { makeCanvas, rect, ellipse, ring, poly, bandGradient, rng, line, shade } from './pixel.js';

const CROWD_COLS = ['#d23b3b', '#2f62d6', '#f2c14e', '#ffffff', '#36a852', '#8e44c9', '#e07a2e', '#1d2b5e', '#c9d6ff', '#ff6f91', '#2ab3b3'];
const SKIN = ['#f1c7a3', '#d9a27a', '#a8714c', '#7a4a2c', '#ffd9b8'];

export class Arena {
  constructor(canvas) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.excite = 0;      // 0..1 crowd energy
    this.flash = 0;
    this.t = 0;
    this.reduceMotion = false;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const vw = window.innerWidth, vh = window.innerHeight;
    const scale = Math.max(2, Math.round(Math.max(vw, vh) / 380));
    this.W = Math.ceil(vw / scale); this.H = Math.ceil(vh / scale);
    this.canvas.width = this.W; this.canvas.height = this.H;
    this.g.imageSmoothingEnabled = false;
    this.build();
  }

  build() {
    const W = this.W, H = this.H;
    const R = rng(1337);
    const portrait = H > W;
    this.horizon = Math.round(H * (portrait ? 0.30 : 0.34));     // top of far stands
    this.boardY = Math.round(H * (portrait ? 0.47 : 0.55));      // far boards top
    const [bg, g] = makeCanvas(W, H);

    // --- sky
    bandGradient(g, 0, 0, W, this.horizon + 10, [[0, '#070b24'], [0.45, '#121c4c'], [0.8, '#26357a'], [1, '#3b4b97']]);
    // --- mountains (two layers)
    const mtn = (base, amp, col, snow, seed, peaks) => {
      const r = rng(seed); const pts = [[0, H]]; let x = -10;
      while (x < W + 20) { const hgt = base - amp * (0.4 + r() * 0.6); pts.push([x, hgt]); x += W / peaks * (0.6 + r() * 0.8); pts.push([x, base - amp * r() * 0.25]); x += W / peaks * (0.3 + r() * 0.4); }
      pts.push([W + 20, H]);
      poly(g, pts, col);
      // snow caps: re-draw tops in white clipped to top part
      g.save(); g.beginPath(); g.rect(0, 0, W, base - amp * 0.55); g.clip();
      poly(g, pts, snow);
      g.restore();
      return pts;
    };
    mtn(this.horizon + 4, H * 0.2, '#2a3a7c', '#b9c8f2', 7, 3);
    mtn(this.horizon + 8, H * 0.13, '#1c2a62', '#dfe8ff', 11, 4);
    // --- pine trees row
    for (let x = -4; x < W + 4; x += 5 + R() * 6) {
      const h = 8 + R() * 10, y = this.horizon + 10;
      poly(g, [[x, y - h], [x - h * 0.35, y], [x + h * 0.35, y]], '#0f2540');
      poly(g, [[x, y - h], [x - h * 0.12, y - h * 0.6], [x + h * 0.12, y - h * 0.6]], '#e8f0ff');
    }

    // --- far stands
    const sTop = this.horizon + 2, sBot = this.boardY - 6;
    rect(g, 0, sTop, W, sBot - sTop, '#121a45');
    for (let y = sTop + 3; y < sBot; y += 4) rect(g, 0, y, W, 1, '#1b2660');
    // roof rail + banners
    rect(g, 0, sTop - 3, W, 3, '#0a0f2c'); rect(g, 0, sTop - 1, W, 1, '#3a4fa8');
    const bannerCols = ['#c8102e', '#ffffff', '#1f4fd8', '#f2b705'];
    for (let i = 0, x = W * 0.12; x < W * 0.9; x += W / 7, i++) {
      rect(g, x, sTop - 9, 6, 8, bannerCols[i % 4]); rect(g, x, sTop - 9, 6, 1, '#0a0f2c');
      rect(g, x + 2, sTop - 7, 2, 3, i % 4 === 1 ? '#1f4fd8' : '#fff');
    }
    // jumbotron
    const jx = Math.round(W / 2 - 18), jy = sTop - 2;
    rect(g, jx - 1, jy - 15, 38, 15, '#05081c'); rect(g, jx, jy - 14, 36, 13, '#14204f');
    rect(g, jx + 3, jy - 11, 30, 7, '#0b1336');

    // --- side boards in perspective + side stands
    this.leftEdge = [[W * 0.06, this.boardY], [-W * 0.55, H + 2]];
    this.rightEdge = [[W * 0.94, this.boardY], [W * 1.55, H + 2]];
    poly(g, [[0, sTop + 6], [W * 0.06, sBot], [W * 0.06, this.boardY], [-W * 0.55, H], [0, H]], '#101845');
    poly(g, [[W, sTop + 6], [W * 0.94, sBot], [W * 0.94, this.boardY], [W * 1.55, H], [W, H]], '#101845');

    // --- ice surface
    const iceTop = this.boardY + 6;
    poly(g, [[W * 0.06, iceTop], [W * 0.94, iceTop], [W * 1.55, H + 2], [-W * 0.55, H + 2]], '#dfeafa');
    bandGradient(g, 0, iceTop, W, H - iceTop, [[0, '#cfdcf3'], [0.35, '#e3edfb'], [1, '#f3f8ff']]);
    // re-cover outside the rink with stands (the gradient painted full width)
    poly(g, [[0, iceTop], [W * 0.06, iceTop], [-W * 0.55, H + 2], [0, H + 2]], '#101845');
    poly(g, [[W, iceTop], [W * 0.94, iceTop], [W * 1.55, H + 2], [W, H + 2]], '#101845');
    // perspective helper: depth z 0 (far boards) .. 1 (camera)
    const yAt = z => iceTop + (H - iceTop) * Math.pow(z, 1.6);
    const xL = y => W * 0.06 + ((y - iceTop) / (H - iceTop)) * (-W * 0.61);
    const xR = y => W * 0.94 + ((y - iceTop) / (H - iceTop)) * (W * 0.61);
    const hline = (z, col, th) => { const y = Math.round(yAt(z)); const t = Math.max(1, Math.round(th * (0.4 + z))); rect(g, xL(y), y, xR(y) - xL(y), t, col); };
    this.iceTop = iceTop; this.yAt = yAt; this.xL = xL; this.xR = xR;
    hline(0.06, '#d0313c', 1);          // far goal line
    hline(0.26, '#2a54c9', 2);          // far blue line
    hline(0.47, '#d0313c', 3);          // centre red line
    hline(0.72, '#2a54c9', 4);          // near blue line
    // centre circle + dot
    const cy = yAt(0.47), cR = W * 0.11 * (0.55 + 0.47);
    ring(g, W / 2, cy, cR, cR * 0.28, '#2a54c9', 1);
    ellipse(g, W / 2, cy, 2, 1, '#2a54c9');
    // faceoff circles near
    for (const side of [-1, 1]) {
      const fy = yAt(0.88), fx = W / 2 + side * W * 0.3, fr = W * 0.14;
      ring(g, fx, fy, fr, fr * 0.3, '#d0313c', 2);
      ellipse(g, fx, fy, 3, 1, '#d0313c');
      const ffy = yAt(0.12); ring(g, W / 2 + side * W * 0.2, ffy, W * 0.06, W * 0.016, '#d0313c', 1);
    }
    // far crease + net
    const gy = Math.round(yAt(0.06));
    ellipse(g, W / 2, gy + 1, 7, 2, '#7fb2ff'); rect(g, W / 2 - 7, gy - 1, 14, 2, '#cfdcf3');
    rect(g, W / 2 - 5, gy - 5, 10, 5, '#e7eef9'); rect(g, W / 2 - 5, gy - 5, 10, 1, '#d0313c'); rect(g, W / 2 - 5, gy - 5, 1, 5, '#d0313c'); rect(g, W / 2 + 4, gy - 5, 1, 5, '#d0313c');
    // ice scratches & shine
    for (let i = 0; i < W * 0.6; i++) { const y = iceTop + R() * (H - iceTop); const x = xL(y) + R() * (xR(y) - xL(y)); rect(g, x, y, 2 + R() * 5, 1, R() < 0.5 ? '#ffffff' : '#c3d3ee'); }
    for (let i = 0; i < 6; i++) { const y = iceTop + 4 + i * 2; rect(g, W * 0.3 + i * 3, y, W * 0.12, 1, '#ffffff'); }

    // --- far boards + glass
    rect(g, W * 0.06, this.boardY - 14, W * 0.88, 14, 'rgba(170,200,255,0.18)'); // glass
    for (let x = W * 0.06; x < W * 0.94; x += 22) rect(g, x, this.boardY - 14, 1, 14, 'rgba(220,235,255,0.35)');
    rect(g, W * 0.06, this.boardY - 15, W * 0.88, 1, '#9fb6e8');
    rect(g, W * 0.06, this.boardY, W * 0.88, 6, '#f4f7ff');
    rect(g, W * 0.06, this.boardY + 4, W * 0.88, 2, '#f2b705'); // yellow kickplate
    rect(g, W * 0.06, this.boardY - 1, W * 0.88, 1, '#c7d1e8');
    // ad panels
    const ads = ['#c8102e', '#1f4fd8', '#13824a', '#f2b705'];
    for (let i = 0, x = W * 0.1; x < W * 0.88; x += W * 0.14, i++) rect(g, x, this.boardY + 1, W * 0.08, 2, ads[i % 4]);
    // side boards (perspective strips)
    for (const [edge, s] of [[this.leftEdge, 1], [this.rightEdge, -1]]) {
      const [[x0, y0], [x1, y1]] = edge;
      poly(g, [[x0, y0 - 14], [x0, y0 + 6], [x1, y1 + 30], [x1, y1 - 60]], 'rgba(170,200,255,0.12)');
      poly(g, [[x0, y0], [x0, y0 + 6], [x1, y1 + 40], [x1, y1]], '#f4f7ff');
      poly(g, [[x0, y0 + 4], [x0, y0 + 6], [x1, y1 + 40], [x1, y1 + 26]], '#f2b705');
      line(g, x0, y0 - 15, x1, y1 - 62, '#9fb6e8', 1);
    }

    // --- light towers
    this.lights = [];
    for (const lx of [W * 0.02, W * 0.98]) {
      const top = Math.round(H * 0.06), x = Math.round(lx);
      rect(g, x - 1, top + 10, 3, this.horizon + 20 - top, '#2b3566');
      for (let i = 0; i < 5; i++) line(g, x - 1, top + 14 + i * 9, x + 1, top + 19 + i * 9, '#3d4a86', 1);
      rect(g, x - 9, top, 19, 11, '#1a2250');
      for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) this.lights.push({ x: x - 7 + c * 4, y: top + 2 + r * 4, ph: R() * 6 });
    }

    this.static = bg;
    // --- crowd placement: sample far stands and side stands
    this.crowd = [];
    for (let y = sTop + 2; y < sBot - 1; y += 4) for (let x = 1; x < W; x += 3 + (R() * 2 | 0)) if (R() < 0.86) this.crowd.push(person(R, x, y, 1));
    const sidePts = (inside) => {
      for (let y = sTop + 8; y < H; y += 3) {
        const s = 1 + (y - sTop) / H * 2.2; const step = 3 * s;
        for (let x = 0; x < W; x += step * (0.8 + R() * 0.4)) if (inside(x, y) && R() < 0.8) this.crowd.push(person(R, x, y, s));
      }
    };
    sidePts((x, y) => { // left stand region above left board line
      const t = (y - this.boardY) / (H - this.boardY);
      const edgeX = y < this.boardY ? W * 0.06 - 2 : W * 0.06 + t * (-W * 0.61) - 6;
      return x < edgeX - 2 && y > sTop + 6 + x * 0.2;
    });
    sidePts((x, y) => {
      const t = (y - this.boardY) / (H - this.boardY);
      const edgeX = y < this.boardY ? W * 0.94 + 2 : W * 0.94 + t * (W * 0.61) + 6;
      return x > edgeX + 2 && y > sTop + 6 + (W - x) * 0.2;
    });
    this.crowd.sort((a, b) => a.y - b.y);

    // snow
    this.snow = Array.from({ length: Math.round(W * H / 260) }, () => ({ x: R() * W, y: R() * H, s: R() < 0.15 ? 2 : 1, v: 4 + R() * 10, d: R() * 6 }));
  }

  draw(dt) {
    this.t += dt;
    const g = this.g, W = this.W, H = this.H, t = this.t;
    g.drawImage(this.static, 0, 0);
    // stars twinkle
    for (let i = 0; i < 26; i++) { const x = (i * 97) % W, y = (i * 53) % Math.max(4, this.horizon - 20); if (Math.sin(t * 2 + i) > 0.2) rect(g, x, y, 1, 1, i % 5 ? '#c9d6ff' : '#fff6c8'); }
    // flood lights flicker
    for (const l of this.lights) {
      const on = Math.sin(t * 7 + l.ph) > -0.97;
      rect(g, l.x, l.y, 3, 3, on ? '#fff7d6' : '#c9c08e');
      if (on) rect(g, l.x + 1, l.y + 1, 1, 1, '#ffffff');
    }
    // jumbotron text scroll
    const jx = Math.round(W / 2 - 18), jy = this.horizon - 13;
    for (let i = 0; i < 6; i++) { const on = (Math.floor(t * 4) + i) % 6 < 4; rect(g, jx + 4 + i * 5, jy + 2, 3, 3, on ? (this.excite > 0.5 ? '#ffd23f' : '#58a6ff') : '#0b1336'); }
    if (!this.reduceMotion) this.drawIce(g, t, dt);
    // crowd
    const ex = this.excite;
    for (const p of this.crowd) {
      const jump = this.reduceMotion ? 0 : Math.max(0, Math.sin(t * (3 + ex * 7) + p.ph)) * (0.25 + ex * 1.6) * p.s;
      const y = Math.round(p.y - jump);
      const s = p.s;
      rect(g, p.x, y + s * 1.5, 2 * s, 2 * s, p.shirt);
      rect(g, p.x + 0.5 * s, y, s * 1.2 + 0.5, s * 1.4 + 0.5, p.skin);
      if (p.hat) rect(g, p.x + 0.3 * s, y - 0.4 * s, s * 1.5, s * 0.6 + 0.5, p.hat);
      if (ex > 0.55 && p.arms && !this.reduceMotion) rect(g, p.x - 0.5 * s, y - s, 1, s * 1.4, p.skin), rect(g, p.x + 2 * s, y - s, 1, s * 1.4, p.skin);
      if (p.sign && ex > 0.3) rect(g, p.x - s, y - 3 * s, 4 * s, 2 * s, '#ffffff');
    }
    // camera flashes when excited
    if (ex > 0.2 && !this.reduceMotion) for (let i = 0; i < 1 + ex * 6; i++) if (Math.random() < 0.25) { const p = this.crowd[(Math.random() * this.crowd.length) | 0]; if (p) rect(g, p.x, p.y - 1, 2, 2, '#ffffff'); }
    // snow
    for (const s of this.snow) {
      s.y += s.v * dt; s.x += Math.sin(t + s.d) * 4 * dt;
      if (s.y > H) { s.y = -2; s.x = Math.random() * W; }
      rect(g, s.x, s.y, s.s, s.s, s.s > 1 ? '#ffffff' : '#dfe8ff');
    }
    if (this.flash > 0) { g.fillStyle = `rgba(255,220,120,${this.flash * 0.35})`; g.fillRect(0, 0, W, H); this.flash = Math.max(0, this.flash - dt * 1.5); }
    this.excite = Math.max(0.08, this.excite - dt * 0.12);
  }
}

// small sprites on the rink: a Zamboni resurfacing the ice and a few skaters doing laps
Arena.prototype.drawIce = function (g, t, dt) {
  const W = this.W;
  // Zamboni: crosses the rink at mid-depth, leaving a glossy wet strip that slowly dries
  const lap = 26, ph = (t % lap) / lap, dir = Math.floor(t / lap) % 2 ? -1 : 1;
  const z = 0.36 + (Math.floor(t / lap) % 3) * 0.12;
  const y = Math.round(this.yAt(z)), xl = this.xL(y), xr = this.xR(y);
  const sc = 0.7 + z * 1.4;
  const x = dir > 0 ? xl - 20 + (xr - xl + 40) * ph : xr + 20 - (xr - xl + 40) * ph;
  this.wet = (this.wet || []).filter(w => (w.a -= dt * 0.05) > 0);
  if (!this.lastWet || Math.abs(x - this.lastWet) > 2) { this.lastWet = x; if (x > xl && x < xr) this.wet.push({ x: Math.round(x - dir * 8 * sc), y: y + Math.round(1 * sc), w: Math.ceil(3 * sc), h: Math.max(1, Math.round(2 * sc)), a: 1 }); }
  for (const w of this.wet) { g.globalAlpha = w.a * 0.55; rect(g, w.x, w.y, w.w, w.h, '#ffffff'); g.globalAlpha = w.a * 0.25; rect(g, w.x, w.y + w.h, w.w, 1, '#9cc0f0'); }
  g.globalAlpha = 1;
  if (x > xl - 24 && x < xr + 24) drawZamboni(g, Math.round(x), y, sc, dir, t);
  // skaters gliding in loops
  for (let i = 0; i < 3; i++) {
    const a = t * (0.35 + i * 0.07) + i * 2.1;
    const zz = 0.2 + 0.18 * (1 + Math.sin(a)) * 0.5 + i * 0.1;
    const yy = Math.round(this.yAt(zz)), cx = W / 2 + Math.cos(a) * W * (0.22 + i * 0.05);
    const s = 0.6 + zz * 1.2, stride = Math.sin(t * 8 + i) > 0 ? 1 : 0;
    const col = ['#c8102e', '#1f4fd8', '#1f8a46'][i];
    g.globalAlpha = 0.25; rect(g, cx - 2 * s, yy, 4 * s, 1, '#3b5590'); g.globalAlpha = 1;
    rect(g, cx - s, yy - 6 * s, 2 * s, 3 * s, col);            // jersey
    rect(g, cx - s * 0.7, yy - 7.6 * s, 1.5 * s, 1.6 * s, '#10173a'); // helmet
    rect(g, cx - s + stride, yy - 3 * s, s, 3 * s, '#10173a');   // legs
    rect(g, cx + (1 - stride) * s * 0.5, yy - 3 * s, s, 3 * s, '#10173a');
    rect(g, cx + (Math.sin(a) > 0 ? s : -3 * s), yy - 1, 3 * s, 1, '#c79a5a'); // stick
  }
};

function drawZamboni(g, x, y, s, dir, t) {
  const w = Math.round(16 * s), h = Math.round(8 * s), x0 = x - w / 2, y0 = y - h;
  g.globalAlpha = 0.25; rect(g, x0, y, w, Math.max(1, s), '#33497e'); g.globalAlpha = 1;
  rect(g, x0, y0 + h * 0.25, w, h * 0.65, '#f4f7fd');                       // body
  rect(g, x0, y0 + h * 0.5, w, Math.max(1, h * 0.14), '#1f4fd8');           // stripe
  const cab = dir > 0 ? x0 + w * 0.55 : x0 + w * 0.12;
  rect(g, cab, y0 - h * 0.15, w * 0.33, h * 0.42, '#c8d8ee');                // cab
  rect(g, cab + w * 0.06, y0 - h * 0.05, w * 0.2, h * 0.22, '#5a7bbf');      // window
  rect(g, cab + w * 0.11, y0 - h * 0.02, Math.max(1, s * 1.5), Math.max(1, s * 1.5), '#f1c7a3'); // driver
  rect(g, dir > 0 ? x0 + w : x0 - s * 2, y0 + h * 0.6, s * 2, h * 0.3, '#8a93b8'); // conditioner at the back
  for (const wx of [0.2, 0.75]) rect(g, x0 + w * wx - s, y - s * 2, s * 2.4, s * 2.2, '#10173a');
  if (Math.floor(t * 3) % 2) rect(g, cab + w * 0.15, y0 - h * 0.3, Math.max(1, s), Math.max(1, s), '#ffb020'); // beacon
}

function person(R, x, y, s) {
  return {
    x: Math.round(x), y: Math.round(y), s,
    shirt: CROWD_COLS[(R() * CROWD_COLS.length) | 0], skin: SKIN[(R() * SKIN.length) | 0],
    hat: R() < 0.3 ? (R() < 0.5 ? '#c8102e' : '#1f4fd8') : null,
    ph: R() * 6.28, arms: R() < 0.6, sign: R() < 0.02,
  };
}

/** Same crowd look, reusable for the shot scene stands. */
export function drawCrowdRows(g, x0, y0, w, rows, t, excite, seed = 3, reduceMotion = false) {
  const R = rng(seed);
  for (let r = 0; r < rows; r++) {
    const y = y0 + r * 6;
    rect(g, x0, y + 5, w, 1, '#1b2660');
    for (let x = x0 + (r % 2) * 2; x < x0 + w; x += 4 + (R() * 2 | 0)) {
      const shirt = CROWD_COLS[(R() * CROWD_COLS.length) | 0], skin = SKIN[(R() * SKIN.length) | 0], ph = R() * 6.28, hat = R() < 0.25;
      const jump = reduceMotion ? 0 : Math.max(0, Math.sin(t * (3 + excite * 8) + ph)) * (0.3 + excite * 2.2);
      const yy = Math.round(y - jump);
      rect(g, x, yy + 2, 3, 3, shirt);
      rect(g, x + 0.5, yy, 2, 2, skin);
      if (hat) rect(g, x, yy - 1, 3, 1, shade(shirt, -0.2));
      if (excite > 0.5 && ph > 3 && !reduceMotion) { rect(g, x - 1, yy - 1, 1, 2, skin); rect(g, x + 3, yy - 1, 1, 2, skin); }
    }
  }
}
