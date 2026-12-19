// Procedural pixel-art scenery. Every generator draws natively at scale k (pixels per metre
// divided by 20), so a barn far away is drawn crisply at its own size rather than shrunk.
// Each prop returns an albedo canvas plus an emissive canvas (windows, signs, lamps).
import { canvas, R, P, H, V, poly, disc, ellipse, line, outline, shadeBands, atop, text35, text35w, dither } from '../render/pix.js';
import { ramp, mix, mulberry, clamp } from '../core/util.js';

const cache = new Map();
export function prop(type, k, o = {}) {
  const key = `${type}|${k.toFixed(3)}|${o.seed || 0}|${o.season || ''}|${o.snow ? 1 : 0}|${o.name || ''}|${o.biome || ''}|${o.variant || 0}`;
  let p = cache.get(key);
  if (p) return p;
  const fn = GEN[type];
  if (!fn) return null;
  p = fn(k, o, mulberry(((o.seed || 1) * 2654435761) >>> 0));
  cache.set(key, p);
  if (cache.size > 900) cache.delete(cache.keys().next().value);
  return p;
}
export function clearPropCache() { cache.clear(); }

// helpers ------------------------------------------------------------
const M = (m, k) => Math.max(1, Math.round(m * 20 * k)); // metres -> px at scale k
function sheet(wm, hm, k, extraTop = 0) {
  const w = M(wm, k) + 4, h = M(hm, k) + 4 + extraTop;
  const [c, x] = canvas(w, h); const [e, ex] = canvas(w, h);
  return { c, x, e, ex, w, h, gy: h - 1, cx: Math.floor(w / 2) };
}
const done = (S, ax = S.cx, o = {}) => ({ cv: S.c, em: S.e, w: S.w, h: S.h, ax, ay: S.gy, ...o });
const LEAF = {
  spring: ['#4f8a34', '#3a6c28', '#6fae46', '#28501e'], summer: ['#3f7a2c', '#2e5e22', '#5a9638', '#1f4418'],
  fall: ['#b8642a', '#8a4420', '#d89a3a', '#5a2e18'], winter: null,
};
const leafFor = (season, rng) => {
  if (season === 'fall') { const v = rng(); return v < 0.33 ? LEAF.fall : v < 0.66 ? ['#c89a2a', '#9a6e1e', '#e8c24a', '#6a4a14'] : ['#a8402a', '#7a2a1e', '#d0603a', '#4a1a12']; }
  return LEAF[season] || LEAF.summer;
};
function windowGrid(S, x0, y0, cols, rows, ww, wh, gx, gy, k, rng, lit = 0.55, col = '#ffd890', glass = '#25324a') {
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const X = x0 + c * (ww + gx), Y = y0 + r * (wh + gy);
    R(S.x, X, Y, ww, wh, glass);
    if (ww > 1 && wh > 1) R(S.x, X, Y, ww, 1, '#4a5d80');
    if (rng() < lit) { R(S.ex, X, Y, ww, wh, col); if (ww > 2) R(S.ex, X, Y + wh - 1, ww, 1, mix(col, '#ff9a40', 0.4)); }
  }
}
function roofSnow(S, pts) { poly(S.x, pts, '#eef3fa'); }

// ------------------------------------------------------------------
const GEN = {
  tree(k, o, rng) { // deciduous broadleaf
    const hm = 9 + rng() * 6, wm = hm * (0.7 + rng() * 0.3);
    const S = sheet(wm, hm, k);
    const { x } = S, cx = S.cx, gy = S.gy;
    const trunkH = M(hm * 0.38, k), tw = Math.max(1, M(0.5, k));
    R(x, cx - Math.floor(tw / 2), gy - trunkH, tw, trunkH, '#4a3626'); if (tw > 2) V(x, cx - Math.floor(tw / 2), gy - trunkH, trunkH, '#2e2018');
    const L = leafFor(o.season, rng);
    if (!L) { // winter: bare branches
      const br = (x0, y0, a, len, d) => { if (d > 4 || len < 1) return; const x1 = x0 + Math.cos(a) * len, y1 = y0 - Math.sin(a) * len; line(x, x0, y0, x1, y1, d < 2 ? '#3e3026' : '#5a4a3c'); br(x1, y1, a + 0.45 + rng() * 0.2, len * 0.7, d + 1); br(x1, y1, a - 0.45 - rng() * 0.2, len * 0.7, d + 1); };
      br(cx, gy - trunkH, Math.PI / 2, M(hm * 0.25, k), 0);
      if (o.snow) for (let i = 0; i < M(wm, k); i++) P(x, cx - M(wm / 2, k) / 2 + rng() * M(wm, k) * 0.5, gy - trunkH - rng() * M(hm * 0.5, k), '#f2f6fc');
      return done(S);
    }
    const R0 = M(wm / 2, k), cyy = gy - trunkH - R0 * 0.6;
    const blobs = 5 + Math.round(k * 10);
    const pts = [];
    for (let i = 0; i < blobs; i++) { const a = rng() * Math.PI * 2, d = rng() * R0 * 0.55; pts.push([cx + Math.cos(a) * d, cyy + Math.sin(a) * d * 0.8, R0 * (0.35 + rng() * 0.25)]); }
    for (const [bx, by, br] of pts) disc(x, bx, by + br * 0.15, br, L[3]);
    for (const [bx, by, br] of pts) disc(x, bx, by, br * 0.92, L[1]);
    for (const [bx, by, br] of pts) disc(x, bx - br * 0.15, by - br * 0.2, br * 0.62, L[0]);
    for (const [bx, by, br] of pts) disc(x, bx - br * 0.3, by - br * 0.38, br * 0.3, L[2]);
    // leaf texture speckle
    if (k > 0.15) for (let i = 0; i < R0 * R0 * 0.6; i++) { const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * R0; const px = cx + Math.cos(a) * d, py = cyy + Math.sin(a) * d * 0.8; P(x, px, py, rng() < 0.5 ? L[3] : L[2]); }
    if (o.snow) for (const [bx, by, br] of pts) H(x, bx - br * 0.5, by - br * 0.85, br, '#eef3fa');
    outline(S.c, 0.35, 0);
    return done(S);
  },
  pine(k, o, rng) {
    const hm = 12 + rng() * 10, wm = hm * 0.38;
    const S = sheet(wm, hm, k); const { x } = S, cx = S.cx, gy = S.gy;
    const th = M(hm, k), tw = M(wm / 2, k);
    R(x, cx - Math.max(0, Math.floor(M(0.25, k))), gy - M(2, k), Math.max(1, M(0.5, k)), M(2, k), '#3a2a1e');
    const tiers = Math.max(3, Math.round(th / 7));
    const dark = o.biome === 'mountain' ? '#1f3a2a' : '#22402a', mid = o.biome === 'mountain' ? '#2e5038' : '#2f5a34', lite = '#4a7a48';
    for (let i = 0; i < tiers; i++) {
      const t = i / tiers, y0 = gy - M(1.5, k) - t * (th - M(1.5, k)), w = tw * (1 - t * 0.85) + 1;
      const ht = (th / tiers) * 1.6;
      poly(x, [[cx - w, y0], [cx + w, y0], [cx, y0 - ht]], dark);
      poly(x, [[cx - w * 0.8, y0 - 1], [cx + w * 0.15, y0 - 1], [cx, y0 - ht]], mid);
      if (k > 0.2) line(x, cx - w * 0.6, y0 - 1, cx - 1, y0 - ht + 2, lite);
      if (o.snow) { poly(x, [[cx - w * 0.6, y0 - ht * 0.35], [cx + w * 0.3, y0 - ht * 0.45], [cx, y0 - ht]], '#e8eef6'); }
    }
    outline(S.c, 0.3, 0);
    return done(S);
  },
  palm(k, o, rng) {
    const hm = 10 + rng() * 6;
    const S = sheet(8, hm + 2, k); const { x } = S, gy = S.gy;
    const lean = (rng() - 0.5) * M(2.5, k);
    const th = M(hm, k);
    let topX = S.cx, topY = gy - th;
    for (let i = 0; i < th; i++) { const t = i / th; const px = S.cx + lean * t * t; R(x, px, gy - i, Math.max(1, M(0.45, k)), 1, i % 3 === 0 ? '#6e5a3e' : '#8a7454'); topX = px; }
    const fronds = 7;
    for (let f = 0; f < fronds; f++) {
      const a = Math.PI * (0.05 + f / (fronds - 1) * 0.9) + (rng() - 0.5) * 0.2, len = M(3.5 + rng(), k);
      for (let i = 0; i < len; i++) { const t = i / len; const fx = topX + Math.cos(a) * i, fy = topY - Math.sin(a) * i * 0.7 + t * t * len * 0.6; P(x, fx, fy, t < 0.5 ? '#3f7a30' : '#5a9a3a'); if (k > 0.25) { P(x, fx, fy + 1, '#2a5a22'); } }
    }
    disc(x, topX, topY + 1, Math.max(1, M(0.5, k)), '#5a4a2a');
    return done(S, Math.floor(S.cx));
  },
  oak(k, o, rng) { // southern live oak with Spanish moss
    const hm = 9 + rng() * 4, wm = hm * 1.6;
    const S = sheet(wm, hm, k); const { x } = S, cx = S.cx, gy = S.gy;
    const th = M(hm * 0.35, k);
    R(x, cx - M(0.4, k), gy - th, M(0.8, k), th, '#3e3024');
    line(x, cx, gy - th + 2, cx - M(wm * 0.3, k), gy - th - M(1.5, k), '#3e3024'); line(x, cx, gy - th + 2, cx + M(wm * 0.32, k), gy - th - M(1.2, k), '#3e3024');
    const L = o.season === 'winter' ? ['#4a6a3a', '#34502a', '#6a8a4a', '#223a1c'] : ['#3f6a2e', '#2c4e22', '#5a8a3a', '#1c3618'];
    const R0 = M(wm / 2, k);
    for (let i = 0; i < 9; i++) { const bx = cx + (rng() - 0.5) * R0 * 1.6, by = gy - th - M(hm * 0.3, k) + (rng() - 0.5) * R0 * 0.4, br = R0 * (0.3 + rng() * 0.18); disc(x, bx, by, br, L[1]); disc(x, bx - br * 0.2, by - br * 0.2, br * 0.65, L[0]); disc(x, bx - br * 0.35, by - br * 0.4, br * 0.25, L[2]); }
    for (let i = 0; i < R0 * 0.8; i++) { const mx = cx + (rng() - 0.5) * R0 * 1.7, my = gy - th - M(hm * 0.15, k) + rng() * R0 * 0.2; V(x, mx, my, M(0.8 + rng() * 1.5, k), '#8a9a7a'); }
    outline(S.c, 0.3, 0);
    return done(S);
  },
  mesquite(k, o, rng) {
    const hm = 4 + rng() * 2, wm = hm * 1.5;
    const S = sheet(wm, hm, k); const { x } = S, cx = S.cx, gy = S.gy;
    for (let i = 0; i < 3; i++) line(x, cx, gy, cx + (i - 1) * M(1.4, k), gy - M(hm * 0.6, k), '#4a3a2a');
    const L = o.season === 'winter' ? ['#7a7a52', '#5a5a3a'] : ['#6a7a3a', '#4a5a2a'];
    for (let i = 0; i < 7; i++) { const bx = cx + (rng() - 0.5) * M(wm * 0.8, k), by = gy - M(hm * 0.65, k) + (rng() - 0.5) * M(1.4, k); disc(x, bx, by, M(0.9, k), L[1]); disc(x, bx - 1, by - 1, M(0.55, k), L[0]); }
    return done(S);
  },
  cypress(k, o, rng) {
    const hm = 14 + rng() * 6, wm = 4;
    const S = sheet(wm, hm, k); const { x } = S, cx = S.cx, gy = S.gy;
    poly(x, [[cx - M(1.2, k), gy], [cx + M(1.2, k), gy], [cx + M(0.3, k), gy - M(3, k)], [cx - M(0.3, k), gy - M(3, k)]], '#5a4a3a');
    for (let i = 0; i < 7; i++) { const by = gy - M(4 + i * 1.6, k); ellipse(x, cx + (rng() - 0.5) * M(1, k), by, M(1.6 - i * 0.12, k), M(1, k), i % 2 ? '#3a5a32' : '#4a6a3a'); }
    for (let i = 0; i < M(hm, k) / 3; i++) V(x, cx + (rng() - 0.5) * M(2.5, k), gy - M(4 + rng() * 8, k), M(1.5, k), '#9aa48a');
    return done(S);
  },
  bush(k, o, rng) {
    const S = sheet(3, 1.6, k); const { x } = S;
    const L = leafFor(o.season, rng) || ['#7a6a4a', '#5a4a34', '#9a8a6a', '#3a3024'];
    for (let i = 0; i < 4; i++) disc(x, S.cx + (rng() - 0.5) * M(1.6, k), S.gy - M(0.6, k), M(0.7, k), L[i % 2]);
    return done(S);
  },
  grass(k, o, rng) { // clump of tall grass / weeds
    const S = sheet(1.2, 1, k); const { x } = S;
    const col = o.season === 'winter' ? '#a8986a' : o.season === 'fall' ? '#a08a4a' : o.biome === 'texas' ? '#9a9a52' : '#5a8a3a';
    for (let i = 0; i < M(1, k) + 2; i++) { const bx = 1 + rng() * (S.w - 2), h = M(0.4 + rng() * 0.6, k); line(x, bx, S.gy, bx + (rng() - 0.5) * 2, S.gy - h, i % 2 ? col : ramp(col, -0.2)); }
    return done(S);
  },

  // ------------------------------------------------------------ buildings
  barn(k, o, rng) {
    const S = sheet(14, 12, k); const { x, ex } = S, gy = S.gy;
    const w = M(12, k), h = M(6.5, k), x0 = S.cx - Math.floor(w / 2);
    const red = o.variant === 1 ? '#7a6a5a' : '#9a2c22', redLo = ramp(red, -0.35), trim = '#e8e0d0';
    R(x, x0, gy - h, w, h, red);
    for (let i = x0 + 1; i < x0 + w; i += Math.max(2, M(0.6, k))) V(x, i, gy - h, h, redLo);
    // gambrel roof
    const rh = M(5, k);
    const roof = [[x0 - 1, gy - h], [x0 + w * 0.12, gy - h - rh * 0.6], [S.cx, gy - h - rh], [x0 + w * 0.88, gy - h - rh * 0.6], [x0 + w + 1, gy - h]];
    poly(x, roof, '#3a3a40'); poly(x, roof.map(([a, b]) => [a, b + 1]).slice(0, 3).concat([[S.cx, gy - h]]), '#4a4a52');
    if (o.snow) roofSnow(S, [[x0, gy - h - 1], [x0 + w * 0.12, gy - h - rh * 0.6], [S.cx, gy - h - rh], [S.cx, gy - h - rh + 2], [x0 + w * 0.12, gy - h - rh * 0.6 + 2]]);
    // big doors with white X trim
    const dw = M(4, k), dh = M(4.2, k), dx = S.cx - Math.floor(dw / 2);
    R(x, dx, gy - dh, dw, dh, redLo); if (k > 0.12) { R(x, dx, gy - dh, dw, 1, trim); V(x, dx, gy - dh, dh, trim); V(x, dx + dw - 1, gy - dh, dh, trim); V(x, dx + Math.floor(dw / 2), gy - dh, dh, trim); line(x, dx, gy - dh, dx + dw / 2, gy, trim); line(x, dx + dw / 2, gy - dh, dx, gy, trim); line(x, dx + dw / 2, gy - dh, dx + dw, gy, trim); line(x, dx + dw, gy - dh, dx + dw / 2, gy, trim); }
    // hay loft door
    const hw = M(1.6, k); R(x, S.cx - Math.floor(hw / 2), gy - h - M(1.5, k), hw, M(1.6, k), '#2a1a14'); if (rng() < 0.4) R(ex, S.cx - Math.floor(hw / 2), gy - h - M(1.5, k), hw, M(1.6, k), '#ffcf7a');
    R(x, x0, gy - h, w, 1, trim); V(x, x0, gy - h, h, trim); V(x, x0 + w - 1, gy - h, h, trim);
    outline(S.c, 0.4, 0);
    return done(S);
  },
  silo(k, o, rng) {
    const S = sheet(9, 16, k); const { x } = S, gy = S.gy;
    const w = M(3.6, k), h = M(13, k), x0 = S.cx - M(3.5, k);
    R(x, x0, gy - h, w, h, '#b8b4a8'); R(x, x0, gy - h, Math.max(1, Math.floor(w / 3)), h, '#d8d4c8'); R(x, x0 + w - Math.max(1, Math.floor(w / 4)), gy - h, Math.max(1, Math.floor(w / 4)), h, '#8a867c');
    for (let y = gy - h + 2; y < gy; y += Math.max(2, M(1.2, k))) H(x, x0, y, w, '#9a968a');
    ellipse(x, x0 + w / 2, gy - h, w / 2, Math.max(1, M(1.2, k)), '#7a3a2a');
    if (o.snow) ellipse(x, x0 + w / 2, gy - h - 1, w / 2, Math.max(1, M(0.8, k)), '#eef3fa');
    // grain bins
    for (let i = 0; i < 2; i++) { const bw = M(3, k), bh = M(3.6, k), bx = S.cx + M(0.6 + i * 3.4, k); R(x, bx, gy - bh, bw, bh, '#c8ccd0'); for (let y = gy - bh + 1; y < gy; y += 2) H(x, bx, y, bw, '#a8acb0'); poly(x, [[bx - 1, gy - bh], [bx + bw + 1, gy - bh], [bx + bw / 2, gy - bh - M(1.4, k)]], '#9aa0a6'); R(x, bx, gy - bh, Math.max(1, Math.floor(bw / 3)), bh, 'rgba(255,255,255,0.25)'); }
    outline(S.c, 0.35, 0);
    return done(S);
  },
  elevator(k, o, rng) { // grain elevator
    const S = sheet(14, 30, k); const { x, ex } = S, gy = S.gy;
    const n = 4, cw = M(2.6, k), h = M(22, k), x0 = S.cx - Math.floor(n * cw / 2);
    for (let i = 0; i < n; i++) { const X = x0 + i * cw; R(x, X, gy - h, cw, h, '#d0ccc0'); V(x, X, gy - h, h, '#a8a498'); R(x, X + 1, gy - h, Math.max(1, Math.floor(cw / 3)), h, '#e4e0d6'); }
    const hh = M(6, k), hw = M(4, k);
    R(x, S.cx - Math.floor(hw / 2), gy - h - hh, hw, hh, '#c4c0b4'); R(x, S.cx - Math.floor(hw / 2), gy - h - hh, hw, 1, '#8a867a');
    windowGrid(S, S.cx - Math.floor(hw / 2) + 1, gy - h - hh + M(1, k), 2, 1, Math.max(1, M(0.8, k)), Math.max(1, M(1, k)), Math.max(1, M(0.6, k)), 1, k, rng, 0.3);
    R(x, S.cx + M(3, k), gy - M(7, k), M(4, k), M(7, k), '#9a8a6a'); line(x, S.cx + M(1, k), gy - h + M(3, k), S.cx + M(7, k), gy - M(7, k), '#6a6a6a');
    if (o.name && k > 0.08) { const nm = o.name.split(' ')[0].toUpperCase(); const sc = Math.max(1, Math.round(k * 4)); const tw = text35w(nm, sc); text35(x, nm, S.cx - Math.floor(tw / 2), gy - Math.round(h * 0.7), '#3a3a40', sc); }
    R(ex, S.cx, gy - h - hh - 1, 1, 1, '#ff3a2a');
    outline(S.c, 0.35, 0);
    return done(S);
  },
  farmhouse(k, o, rng) {
    const S = sheet(11, 10, k); const { x, ex } = S, gy = S.gy;
    const cols = ['#e8e4dc', '#d8c8a8', '#b8c8d8', '#e0d0b0'];
    const wall = cols[o.variant % cols.length || 0], w = M(9, k), h = M(6, k), x0 = S.cx - Math.floor(w / 2);
    R(x, x0, gy - h, w, h, wall); for (let y = gy - h + 1; y < gy; y += Math.max(2, M(0.35, k))) H(x, x0, y, w, ramp(wall, -0.08));
    const rh = M(3.4, k); poly(x, [[x0 - 2, gy - h], [S.cx, gy - h - rh], [x0 + w + 2, gy - h]], '#4a3e3a'); line(x, x0 - 2, gy - h, S.cx, gy - h - rh, '#5e504a');
    if (o.snow) poly(x, [[x0 - 2, gy - h - 1], [S.cx, gy - h - rh], [S.cx + 2, gy - h - rh + 1], [x0, gy - h]], '#eef3fa');
    windowGrid(S, x0 + M(1, k), gy - h + M(1, k), 3, 2, Math.max(1, M(1, k)), Math.max(1, M(1.2, k)), M(1.7, k), M(1.4, k), k, rng, 0.5);
    // porch
    R(x, x0, gy - M(2.6, k), w, 1, '#6a5a4a'); for (let i = x0; i < x0 + w; i += Math.max(2, M(1.5, k))) V(x, i, gy - M(2.6, k), M(2.6, k), '#f4f0e8');
    R(x, x0 + M(0.5, k), gy - M(2.2, k), M(1, k), M(2.2, k), '#5a3a2a');
    R(x, x0 + w - M(1.8, k), gy - h - rh * 0.6, M(0.8, k), rh * 0.6, '#7a4a3a');
    outline(S.c, 0.4, 0);
    return done(S);
  },
  house(k, o, rng) {
    const S = sheet(9, 7, k); const { x } = S, gy = S.gy;
    const cols = ['#c8b898', '#a8b8c0', '#d8d0c0', '#b89878', '#98a888', '#c8a8a0'];
    const wall = cols[(o.variant || Math.floor(rng() * 6)) % cols.length], w = M(7.5, k), h = M(3.4, k), x0 = S.cx - Math.floor(w / 2);
    R(x, x0, gy - h, w, h, wall); for (let y = gy - h + 1; y < gy; y += Math.max(2, M(0.3, k))) H(x, x0, y, w, ramp(wall, -0.07));
    const rh = M(2.4, k), roofC = rng() < 0.5 ? '#4a4040' : '#5a4a3a';
    poly(x, [[x0 - 2, gy - h], [x0 + w * 0.3, gy - h - rh], [x0 + w * 0.7, gy - h - rh], [x0 + w + 2, gy - h]], roofC);
    if (o.snow) H(x, x0 + w * 0.3, gy - h - rh, w * 0.4, '#eef3fa');
    windowGrid(S, x0 + M(0.8, k), gy - h + M(0.9, k), 2, 1, Math.max(1, M(1.1, k)), Math.max(1, M(1, k)), M(1.4, k), 0, k, rng, 0.55);
    R(x, x0 + w - M(1.8, k), gy - M(2.1, k), M(0.9, k), M(2.1, k), '#5a4436');
    R(x, x0 + w + 1, gy - M(2.2, k), M(2.8, k), M(2.2, k), '#d8d8d0'); // garage
    outline(S.c, 0.4, 0);
    return done(S);
  },
  gas(k, o, rng) {
    const S = sheet(20, 9, k, M(1, k)); const { x, ex } = S, gy = S.gy;
    const brand = o.variant === 1 ? ['#2a6ae0', '#e8f0ff', 'FUEL'] : o.variant === 2 ? ['#18a050', '#f0fff0', 'GAS'] : ['#d8281e', '#fff4e8', 'GAS'];
    // store
    const sw = M(8, k), sh = M(4, k), sx = S.cx + M(2, k);
    R(x, sx, gy - sh, sw, sh, '#d8d4cc'); R(x, sx, gy - sh, sw, M(0.8, k), brand[0]);
    windowGrid(S, sx + M(0.6, k), gy - sh + M(1.2, k), 3, 1, M(1.8, k), M(2, k), M(0.6, k), 0, k, rng, 0.9, '#fff0c8');
    // canopy
    const cw = M(10, k), cx0 = S.cx - M(9.5, k), ch = M(5, k);
    R(x, cx0, gy - ch - M(0.8, k), cw, M(0.8, k), brand[1]); R(x, cx0, gy - ch - M(0.8, k), cw, Math.max(1, M(0.25, k)), brand[0]); R(x, cx0, gy - ch, cw, 1, '#3a3a40');
    R(ex, cx0 + 1, gy - ch + 1, cw - 2, 1, '#fff8e0');
    for (const px of [cx0 + M(1, k), cx0 + cw - M(1.5, k)]) R(x, px, gy - ch, Math.max(1, M(0.4, k)), ch, '#c8c8c8');
    for (const px of [cx0 + M(3, k), cx0 + M(6.5, k)]) { R(x, px, gy - M(1.6, k), M(0.8, k), M(1.6, k), '#e8e8e8'); R(x, px, gy - M(1.6, k), M(0.8, k), Math.max(1, M(0.3, k)), brand[0]); R(ex, px + 1, gy - M(1.2, k), Math.max(1, M(0.4, k)), 1, '#9cf0ff'); }
    // pylon sign
    const px = S.cx + M(9, k), ph = M(7, k);
    R(x, px, gy - ph, Math.max(1, M(0.3, k)), ph, '#7a7a80');
    const bw = M(2.4, k), bh = M(1.8, k);
    R(x, px - Math.floor(bw / 2), gy - ph - bh, bw, bh, brand[0]); R(ex, px - Math.floor(bw / 2) + 1, gy - ph - bh + 1, bw - 2, bh - 2, brand[0]);
    if (k > 0.25) text35(ex, brand[2], px - Math.floor(text35w(brand[2]) / 2), gy - ph - bh + Math.floor((bh - 5) / 2), '#ffffff');
    if (o.snow) H(x, cx0, gy - ch - M(0.8, k) - 1, cw, '#eef3fa');
    outline(S.c, 0.35, 0);
    return done(S);
  },
  motel(k, o, rng) {
    const S = sheet(22, 8, k, M(1, k)); const { x, ex } = S, gy = S.gy;
    const w = M(18, k), h = M(3.2, k), x0 = S.cx - Math.floor(w / 2);
    const wall = o.variant === 1 ? '#d8c0a0' : '#e0d8c8', door = ['#2a6a8a', '#8a3a2a', '#3a6a3a'][(o.variant || 0) % 3];
    R(x, x0, gy - h, w, h, wall); R(x, x0 - 1, gy - h - M(0.6, k), w + 2, M(0.6, k), '#6a5a4a');
    const n = Math.max(3, Math.floor(w / M(2.4, k)));
    for (let i = 0; i < n; i++) { const dx = x0 + M(0.6, k) + i * M(2.4, k); R(x, dx, gy - M(2.2, k), M(0.8, k), M(2.2, k), door); R(x, dx + M(1.1, k), gy - M(1.9, k), M(0.9, k), M(0.8, k), '#2a3448'); if (rng() < 0.5) R(ex, dx + M(1.1, k), gy - M(1.9, k), M(0.9, k), M(0.8, k), '#ffd890'); R(ex, dx + M(0.3, k), gy - M(2.5, k), 1, 1, '#ffe8b0'); }
    // neon sign
    const sx = x0 + w + M(1, k), sh = M(6, k);
    R(x, sx, gy - sh, Math.max(1, M(0.3, k)), sh, '#5a5a60');
    const bw = M(3.2, k), bh = M(1.6, k);
    R(x, sx - Math.floor(bw / 2), gy - sh - bh, bw, bh, '#1a2a3a');
    if (k > 0.25) text35(ex, 'MOTEL', sx - Math.floor(text35w('MOTEL') / 2), gy - sh - bh + Math.max(0, Math.floor((bh - 5) / 2)), '#ff4a8a'); else R(ex, sx - Math.floor(bw / 2) + 1, gy - sh - bh + 1, bw - 2, bh - 2, '#ff4a8a');
    R(ex, sx - Math.floor(bw / 2), gy - sh - bh - 1, bw, 1, '#4af0ff');
    if (o.snow) H(x, x0 - 1, gy - h - M(0.6, k) - 1, w + 2, '#eef3fa');
    outline(S.c, 0.35, 0);
    return done(S);
  },
  diner(k, o, rng) {
    const S = sheet(12, 6, k, M(1, k)); const { x, ex } = S, gy = S.gy;
    const w = M(10, k), h = M(3.4, k), x0 = S.cx - Math.floor(w / 2);
    R(x, x0, gy - h, w, h, '#c8ccd2'); R(x, x0, gy - h + M(1, k), w, Math.max(1, M(0.4, k)), '#c83a2a'); R(x, x0, gy - M(0.6, k), w, M(0.6, k), '#8a8e94');
    windowGrid(S, x0 + M(0.6, k), gy - h + M(1.6, k), 6, 1, M(1.1, k), M(1.1, k), M(0.4, k), 0, k, rng, 0.9, '#ffe8b8');
    R(x, x0, gy - h - M(0.4, k), w, M(0.4, k), '#aab0b8');
    if (k > 0.3) { text35(ex, 'DINER', S.cx - Math.floor(text35w('DINER') / 2), gy - h - M(0.4, k) - 7, '#ff5a3a'); }
    outline(S.c, 0.35, 0);
    return done(S);
  },
  church(k, o, rng) {
    const S = sheet(9, 18, k); const { x, ex } = S, gy = S.gy;
    const w = M(6, k), h = M(5, k), x0 = S.cx - Math.floor(w / 2) + M(1, k);
    R(x, x0, gy - h, w, h, '#ece8e0'); poly(x, [[x0 - 1, gy - h], [x0 + w / 2, gy - h - M(2.6, k)], [x0 + w + 1, gy - h]], '#5a5050');
    const tw = M(2.2, k), tx = x0 - tw + M(0.6, k), th = M(8, k);
    R(x, tx, gy - th, tw, th, '#f4f0e8'); poly(x, [[tx - 1, gy - th], [tx + tw / 2, gy - th - M(6, k)], [tx + tw + 1, gy - th]], '#4a4444');
    V(x, tx + Math.floor(tw / 2), gy - th - M(6, k) - M(1.4, k), M(1.4, k), '#d8c890'); H(x, tx + Math.floor(tw / 2) - 1, gy - th - M(6, k) - M(1, k), 3, '#d8c890');
    for (let i = 0; i < 3; i++) { const wx = x0 + M(0.8 + i * 1.8, k); R(x, wx, gy - h + M(1, k), M(0.8, k), M(2, k), '#3a4a7a'); if (rng() < 0.6) R(ex, wx, gy - h + M(1, k), M(0.8, k), M(2, k), '#ffcf8a'); }
    R(x, tx + M(0.6, k), gy - M(2, k), M(1, k), M(2, k), '#6a4a3a');
    if (o.snow) poly(x, [[x0 - 1, gy - h - 1], [x0 + w / 2, gy - h - M(2.6, k)], [x0 + w / 2 + 2, gy - h - M(2.6, k) + 2], [x0 + 1, gy - h]], '#eef3fa');
    outline(S.c, 0.35, 0);
    return done(S);
  },
  watertower(k, o, rng) {
    const S = sheet(12, 32, k); const { x, ex } = S, gy = S.gy;
    const h = M(22, k), tw = M(9, k), th = M(7, k), ty = gy - h - th;
    for (const lx of [-0.42, -0.14, 0.14, 0.42]) line(x, S.cx + lx * tw * 1.25, gy, S.cx + lx * tw * 0.8, gy - h, '#8a9098');
    for (let i = 1; i < 4; i++) H(x, S.cx - tw * 0.48 + i * tw * 0.02, gy - h * i / 4, tw * 0.95 - i * tw * 0.04, '#7a8088');
    for (let i = 0; i < 3; i++) line(x, S.cx - tw * 0.5, gy - h * i / 4, S.cx + tw * 0.48, gy - h * (i + 1) / 4, '#6a7078');
    const tank = '#d8dde2';
    R(x, S.cx - Math.floor(tw / 2), ty + M(1.5, k), tw, th - M(2.5, k), tank);
    ellipse(x, S.cx, ty + M(1.5, k), tw / 2, M(1.6, k), tank); ellipse(x, S.cx, ty + th - M(1, k), tw / 2, M(1.3, k), '#b8bec6');
    R(x, S.cx - Math.floor(tw / 2), ty + M(1, k), Math.floor(tw * 0.28), th - M(2, k), '#eef1f4');
    R(x, S.cx + Math.floor(tw * 0.22), ty + M(1, k), Math.floor(tw * 0.28), th - M(2, k), '#b0b6be');
    poly(x, [[S.cx - tw / 2, ty + M(1.2, k)], [S.cx, ty - M(1.6, k)], [S.cx + tw / 2, ty + M(1.2, k)]], '#a8aeb6');
    V(x, S.cx, ty - M(2.6, k), M(1, k), '#5a5e66'); R(ex, S.cx, ty - M(2.6, k), 1, 1, '#ff3a2a');
    H(x, S.cx - tw / 2 - 1, ty + th - M(1.5, k), tw + 2, '#6a7078');
    if (o.name) { let nm = o.name.split(' ')[0].toUpperCase(); if (text35w(nm) > tw + 2) nm = ''; const sc = Math.max(1, Math.floor(tw / (text35w(nm) + 4))); const ww = text35w(nm, sc); text35(x, nm, S.cx - Math.floor(ww / 2), ty + Math.floor(th / 2) - Math.floor(5 * sc / 2), '#2a3450', sc); }
    if (o.snow) ellipse(x, S.cx, ty, tw / 2.5, M(0.8, k), '#eef3fa');
    outline(S.c, 0.3, 0);
    return done(S);
  },
  storefront(k, o, rng) { // two-storey brick commercial block
    const S = sheet(16, 10, k); const { x, ex } = S, gy = S.gy;
    const n = 2 + Math.floor(rng() * 2), uw = M(5, k), h = M(7 + rng() * 2, k), x0 = S.cx - Math.floor(n * uw / 2);
    const bricks = ['#8a3a2a', '#9a5a3a', '#7a4a3a', '#a86a4a', '#6a5a5a'];
    for (let i = 0; i < n; i++) {
      const X = x0 + i * uw, hh = h - (i % 2) * M(1, k), col = bricks[Math.floor(rng() * bricks.length)];
      R(x, X, gy - hh, uw, hh, col);
      if (k > 0.2) for (let y = gy - hh + 1; y < gy; y += 2) for (let xx = X + ((y >> 1) % 2) * 2; xx < X + uw; xx += 4) P(x, xx, y, ramp(col, -0.15));
      R(x, X, gy - hh, uw, Math.max(1, M(0.4, k)), ramp(col, 0.25));
      windowGrid(S, X + M(0.7, k), gy - hh + M(1.2, k), 2, 1, M(1.2, k), M(1.6, k), M(1.3, k), 0, k, rng, 0.5);
      R(x, X + M(0.3, k), gy - M(2.8, k), uw - M(0.6, k), M(2.6, k), '#2a3040');
      R(ex, X + M(0.5, k), gy - M(2.5, k), uw - M(1, k), M(1.8, k), rng() < 0.7 ? '#ffe2a8' : '#2a3040');
      const aw = ['#2a6a4a', '#8a2a2a', '#2a4a8a', '#c88a2a'][Math.floor(rng() * 4)];
      for (let xx = X; xx < X + uw; xx += 2) R(x, xx, gy - M(3.3, k), 1, M(0.6, k), aw);
      R(x, X, gy - M(3.3, k), uw, 1, ramp(aw, 0.3));
      if (o.snow) H(x, X, gy - hh - 1, uw, '#eef3fa');
    }
    outline(S.c, 0.35, 0);
    return done(S);
  },
  abandoned(k, o, rng) {
    const S = sheet(9, 8, k); const { x } = S, gy = S.gy;
    const w = M(7, k), h = M(4, k), x0 = S.cx - Math.floor(w / 2), wall = '#8a8070';
    R(x, x0, gy - h, w, h, wall); for (let i = x0; i < x0 + w; i += Math.max(2, M(0.4, k))) V(x, i, gy - h, h, ramp(wall, -0.15 - rng() * 0.1));
    poly(x, [[x0 - 1, gy - h], [x0 + w * 0.45, gy - h - M(3, k)], [x0 + w + 1, gy - h + M(0.5, k)]], '#4a423a');
    for (let i = 0; i < 4; i++) P(x, x0 + w * (0.3 + rng() * 0.4), gy - h - M(rng() * 2, k), '#1a1614');
    for (let i = 0; i < 2; i++) { const wx = x0 + M(1 + i * 3.4, k); R(x, wx, gy - h + M(1, k), M(1.3, k), M(1.4, k), '#14141a'); line(x, wx, gy - h + M(1, k), wx + M(1.3, k), gy - h + M(2.4, k), '#7a6a50'); }
    R(x, x0 + M(5.6, k), gy - M(2.2, k), M(0.9, k), M(2.2, k), '#1a1614');
    dither(x, x0, gy - M(1, k), w, M(1, k), '#5a6a3a', 0, 3);
    outline(S.c, 0.4, 0);
    return done(S);
  },
  station(k, o, rng) { // automated research weather station
    const S = sheet(8, 12, k); const { x, ex } = S, gy = S.gy;
    const h = M(10, k);
    for (const [a, b] of [[-0.6, 0], [0.6, 0]]) line(x, S.cx + M(a, k), gy, S.cx + M(b, k), gy - h, '#a8aeb6');
    for (let i = 1; i < 5; i++) { const y = gy - h * i / 5; line(x, S.cx - M(0.6 * (1 - i / 5), k), y, S.cx + M(0.6 * (1 - (i + 1) / 5), k), y - h / 5, '#8a9098'); }
    R(x, S.cx - M(1.8, k), gy - h - 1, M(3.6, k), 1, '#c8ccd2');
    disc(x, S.cx - M(1.8, k), gy - h - 2, Math.max(1, M(0.3, k)), '#e8ebef'); disc(x, S.cx + M(1.8, k), gy - h - 2, Math.max(1, M(0.3, k)), '#e8ebef');
    R(x, S.cx - M(0.5, k), gy - h * 0.6, M(1, k), M(0.8, k), '#f2f4f6');
    poly(x, [[S.cx + M(1, k), gy - M(2.5, k)], [S.cx + M(3.5, k), gy - M(3.4, k)], [S.cx + M(3.5, k), gy - M(2.6, k)], [S.cx + M(1, k), gy - M(1.8, k)]], '#203a7a');
    R(x, S.cx - M(3, k), gy - M(1.6, k), M(2, k), M(1.6, k), '#d8dce0'); R(ex, S.cx - M(2.6, k), gy - M(1.2, k), 1, 1, '#3aff7a');
    R(ex, S.cx, gy - h - 3, 1, 1, '#ff3a2a');
    for (let i = -4; i <= 4; i += 2) V(x, S.cx + M(i, k), gy - M(1.2, k), M(1.2, k), '#7a7a7a'); H(x, S.cx - M(4, k), gy - M(1.1, k), M(8, k), '#9a9a9a');
    return done(S);
  },
  hq(k, o, rng) { // STORMFRONT garage exterior
    const S = sheet(30, 12, k, M(2, k)); const { x, ex } = S, gy = S.gy;
    const lvl = o.variant || 1;
    const w = M(14 + lvl * 4, k), h = M(6 + lvl * 0.8, k), x0 = S.cx - Math.floor(w / 2);
    const wall = lvl >= 3 ? '#5a6474' : '#7a7468';
    R(x, x0, gy - h, w, h, wall); for (let i = x0; i < x0 + w; i += Math.max(2, M(0.5, k))) V(x, i, gy - h, h, ramp(wall, -0.1));
    poly(x, [[x0 - 2, gy - h], [x0 + w / 2, gy - h - M(2, k)], [x0 + w + 2, gy - h]], '#3a3e46');
    if (o.snow) poly(x, [[x0 - 2, gy - h - 1], [x0 + w / 2, gy - h - M(2, k)], [x0 + w + 2, gy - h - 1]], '#eef3fa');
    const nb = Math.min(4, 1 + lvl);
    for (let i = 0; i < nb; i++) { const dw = M(3.6, k), dx = x0 + M(1.2, k) + i * (dw + M(1, k)); R(x, dx, gy - M(4, k), dw, M(4, k), '#b8bcc2'); for (let y = gy - M(4, k) + 1; y < gy; y += 2) H(x, dx, y, dw, '#9a9ea6'); R(ex, dx, gy - M(4, k) - 1, dw, 1, '#fff2c8'); }
    windowGrid(S, x0 + w - M(4.5, k), gy - h + M(1.2, k), 2, 2, M(1.2, k), M(1, k), M(0.6, k), M(0.6, k), k, rng, 0.85);
    const sw = M(9, k), sh = M(1.8, k), sx = S.cx - Math.floor(sw / 2), sy = gy - h - M(2.2, k) - sh;
    R(x, sx, sy, sw, sh, '#10141e'); R(x, sx, sy + sh - 1, sw, 1, '#c8281e');
    if (k > 0.2) { const t = 'STORMFRONT', sc = Math.max(1, Math.floor(sw / (text35w(t) + 4))); text35(ex, t, S.cx - Math.floor(text35w(t, sc) / 2), sy + Math.floor((sh - 5 * sc) / 2), '#f2f4fa', sc); }
    V(x, sx + 2, sy + sh, M(2.2, k), '#5a5e66'); V(x, sx + sw - 3, sy + sh, M(2.2, k), '#5a5e66');
    // radar dome on the roof for higher levels
    if (lvl >= 3) { const dx = x0 + M(2, k), dy = gy - h - M(1.4, k); R(x, dx + M(0.8, k), dy, M(0.4, k), M(1.2, k), '#8a9098'); disc(x, dx + M(1, k), dy - M(1, k), M(1.3, k), '#f2f4f6'); }
    outline(S.c, 0.35, 0);
    return done(S);
  },
  refinery(k, o, rng) {
    const S = sheet(24, 26, k); const { x, ex } = S, gy = S.gy;
    for (let i = 0; i < 4; i++) { const cw = M(1.4 + rng(), k), ch = M(10 + rng() * 12, k), cx = S.cx - M(10, k) + i * M(5, k); R(x, cx, gy - ch, cw, ch, '#8a9098'); for (let y = gy - ch + 2; y < gy; y += M(2, k)) H(x, cx - 1, y, cw + 2, '#5a6068'); R(ex, cx, gy - ch - 1, 1, 1, '#ff4a2a'); for (let y = gy - ch + 4; y < gy; y += M(4, k)) R(ex, cx + cw, y, 1, 1, '#ffe8a0'); }
    for (let i = 0; i < 3; i++) { const tw = M(4, k), th = M(3, k), tx = S.cx + M(2 + i * 4.4, k); R(x, tx, gy - th, tw, th, '#c8ccd0'); ellipse(x, tx + tw / 2, gy - th, tw / 2, Math.max(1, M(0.6, k)), '#a8acb0'); }
    const fx = S.cx + M(10, k), fh = M(20, k); R(x, fx, gy - fh, Math.max(1, M(0.6, k)), fh, '#6a7078');
    disc(ex, fx, gy - fh - M(1.2, k), M(0.9, k), '#ff9a2a'); disc(ex, fx, gy - fh - M(1.6, k), M(0.5, k), '#ffe08a');
    line(x, S.cx - M(10, k), gy - M(4, k), S.cx + M(12, k), gy - M(4, k), '#7a8088');
    return done(S);
  },
  lighthouse(k, o, rng) {
    const S = sheet(6, 18, k); const { x, ex } = S, gy = S.gy;
    const h = M(15, k);
    poly(x, [[S.cx - M(1.8, k), gy], [S.cx + M(1.8, k), gy], [S.cx + M(1.1, k), gy - h], [S.cx - M(1.1, k), gy - h]], '#f2f0ea');
    for (let i = 1; i < 4; i += 2) { const y0 = gy - h * i / 4, y1 = gy - h * (i + 1) / 4; poly(x, [[S.cx - M(1.8 - 0.7 * i / 4, k), y0], [S.cx + M(1.8 - 0.7 * i / 4, k), y0], [S.cx + M(1.8 - 0.7 * (i + 1) / 4, k), y1], [S.cx - M(1.8 - 0.7 * (i + 1) / 4, k), y1]], '#c83a2a'); }
    R(x, S.cx - M(0.9, k), gy - h - M(1.6, k), M(1.8, k), M(1.6, k), '#2a3040'); R(ex, S.cx - M(0.7, k), gy - h - M(1.4, k), M(1.4, k), M(1.2, k), '#fff6c8');
    poly(x, [[S.cx - M(1.2, k), gy - h - M(1.6, k)], [S.cx, gy - h - M(2.8, k)], [S.cx + M(1.2, k), gy - h - M(1.6, k)]], '#3a3a40');
    return done(S);
  },
  stilthouse(k, o, rng) {
    const S = sheet(9, 9, k); const { x } = S, gy = S.gy;
    const w = M(7, k), h = M(3.2, k), lift = M(2.6, k), x0 = S.cx - Math.floor(w / 2);
    for (let i = 0; i < 4; i++) V(x, x0 + 1 + Math.round(i * (w - 2) / 3), gy - lift, lift, '#6a5a4a');
    const wall = ['#a8c8c8', '#e8d8b0', '#c8a8b8'][(o.variant || 0) % 3];
    R(x, x0, gy - lift - h, w, h, wall); for (let y = gy - lift - h + 1; y < gy - lift; y += 2) H(x, x0, y, w, ramp(wall, -0.08));
    poly(x, [[x0 - 2, gy - lift - h], [S.cx, gy - lift - h - M(2.2, k)], [x0 + w + 2, gy - lift - h]], '#6a6a72');
    windowGrid(S, x0 + M(0.8, k), gy - lift - h + M(0.9, k), 3, 1, M(1, k), M(1, k), M(1.2, k), 0, k, rng, 0.5);
    line(x, x0 + w, gy - lift, x0 + w + M(2, k), gy, '#6a5a4a');
    outline(S.c, 0.35, 0);
    return done(S);
  },
  skyline(k, o, rng) { // distant city
    const S = sheet(60, 40, k); const { x, ex } = S, gy = S.gy;
    let X = 2;
    while (X < S.w - 4) {
      const bw = M(4 + rng() * 6, k), bh = M(8 + Math.pow(rng(), 2) * 30 * (1 - Math.abs(X / S.w - 0.5)), k);
      const col = mix('#6a7488', '#8a92a4', rng());
      R(x, X, gy - bh, bw, bh, col); R(x, X, gy - bh, Math.max(1, Math.floor(bw / 4)), bh, ramp(col, 0.1));
      for (let y = gy - bh + 2; y < gy - 1; y += 2) for (let xx = X + 1; xx < X + bw - 1; xx += 2) if (rng() < 0.3) P(ex, xx, y, rng() < 0.8 ? '#ffe2a0' : '#bfe0ff');
      if (rng() < 0.3) { V(x, X + Math.floor(bw / 2), gy - bh - M(3, k), M(3, k), '#8a92a4'); P(ex, X + Math.floor(bw / 2), gy - bh - M(3, k), '#ff3a2a'); }
      X += bw + (rng() < 0.3 ? M(1 + rng() * 3, k) : 0);
    }
    return done(S);
  },
  windmill(k, o, rng) { // tower only; blades drawn dynamically
    const S = sheet(5, 10, k); const { x } = S, gy = S.gy;
    const h = M(8.5, k);
    line(x, S.cx - M(1.4, k), gy, S.cx - M(0.3, k), gy - h, '#6a6e74'); line(x, S.cx + M(1.4, k), gy, S.cx + M(0.3, k), gy - h, '#6a6e74');
    for (let i = 1; i < 5; i++) H(x, S.cx - M(1.4 * (1 - i / 5), k), gy - h * i / 5, M(2.8 * (1 - i / 5), k) + 1, '#5a5e64');
    R(x, S.cx, gy - h - 1, M(1.4, k), M(0.6, k), '#5a5e64'); poly(x, [[S.cx + M(1.4, k), gy - h - 1], [S.cx + M(2.6, k), gy - h - M(0.8, k)], [S.cx + M(2.6, k), gy - h + M(0.4, k)]], '#7a7e84');
    return done(S, S.cx, { hub: [S.cx, gy - h - 1], bladeR: M(2, k) });
  },
  pumpjack(k, o, rng) { // base only; beam drawn dynamically
    const S = sheet(8, 5, k); const { x } = S, gy = S.gy;
    R(x, S.cx - M(3, k), gy - M(0.5, k), M(6, k), M(0.5, k), '#5a5a5a');
    line(x, S.cx - M(0.8, k), gy, S.cx, gy - M(3.2, k), '#6a6a6a'); line(x, S.cx + M(0.8, k), gy, S.cx, gy - M(3.2, k), '#6a6a6a');
    R(x, S.cx + M(1.6, k), gy - M(1.4, k), M(1.4, k), M(1.4, k), '#4a4a4a');
    return done(S, S.cx, { pivot: [S.cx, gy - M(3.2, k)], beam: M(3.2, k) });
  },
  cow(k, o, rng) {
    const S = sheet(2.6, 1.6, k); const { x } = S, gy = S.gy;
    const col = rng() < 0.5 ? '#2a2420' : rng() < 0.5 ? '#7a4a2a' : '#e8e0d4';
    R(x, S.cx - M(1, k), gy - M(1.3, k), M(2, k), M(0.7, k), col);
    for (const lx of [-0.9, -0.5, 0.5, 0.8]) V(x, S.cx + M(lx, k), gy - M(0.6, k), M(0.6, k), ramp(col, -0.3));
    R(x, S.cx + M(0.9, k), gy - M(1.45, k), M(0.5, k), M(0.45, k), col);
    if (col === '#e8e0d4') P(x, S.cx - M(0.2, k), gy - M(1.1, k), '#2a2420');
    return done(S);
  },
  hay(k, o, rng) {
    const S = sheet(1.8, 1.6, k); const { x } = S, gy = S.gy;
    disc(x, S.cx, gy - M(0.75, k), M(0.75, k), '#c8a858'); disc(x, S.cx - 1, gy - M(0.85, k), M(0.45, k), '#e0c878'); if (k > 0.3) for (let r = 1; r < M(0.75, k); r += 2) P(x, S.cx + r * 0.5, gy - M(0.75, k), '#a88838');
    return done(S);
  },
  billboard(k, o, rng) {
    const S = sheet(10, 9, k); const { x, ex } = S, gy = S.gy;
    const w = M(8, k), h = M(3.5, k), y0 = gy - M(8, k);
    V(x, S.cx - M(2.5, k), y0 + h, gy - y0 - h, '#5a4a3a'); V(x, S.cx + M(2.5, k), y0 + h, gy - y0 - h, '#5a4a3a');
    const ads = [['#1d2b52', '#f4c34a', 'CHASE SAFE'], ['#c8281e', '#ffffff', 'EAT AT JOES'], ['#2a6a3a', '#f0f0d0', 'FARM SUPPLY'], ['#e8e0c8', '#2a2a2a', 'MOTEL 9 MI'], ['#2a2a30', '#5aa0ff', 'RADAR APP']];
    const ad = ads[(o.variant || 0) % ads.length];
    R(x, S.cx - Math.floor(w / 2), y0, w, h, ad[0]); R(x, S.cx - Math.floor(w / 2), y0 + h, w, 1, '#3a3a3a');
    if (k > 0.25) { const sc = Math.max(1, Math.floor(w / (text35w(ad[2]) + 4))); text35(x, ad[2], S.cx - Math.floor(text35w(ad[2], sc) / 2), y0 + Math.floor((h - 5 * sc) / 2), ad[1], sc); }
    R(ex, S.cx - Math.floor(w / 2), y0 - 1, w, 1, 'rgba(255,240,200,0.6)');
    return done(S);
  },
  pole(k, o) { // telephone pole
    const S = sheet(2.6, 11, k); const { x } = S, gy = S.gy;
    const h = M(10, k), pw = Math.max(1, M(0.3, k));
    R(x, S.cx, gy - h, pw, h, '#5a4434'); if (pw > 1) V(x, S.cx, gy - h, h, '#3a2c22');
    R(x, S.cx - M(1.1, k), gy - h + M(0.6, k), M(2.2, k) + pw, Math.max(1, M(0.18, k)), '#5a4434');
    for (const ix of [-1, -0.4, 0.4, 1]) P(x, S.cx + M(ix, k), gy - h + M(0.6, k) - 1, '#9ab0b8');
    if (o.snow) H(x, S.cx - M(1.1, k), gy - h + M(0.6, k) - 1, M(2.2, k), '#eef3fa');
    return done(S, S.cx, { wires: [-1, -0.4, 0.4, 1].map(ix => [S.cx + M(ix, k), gy - h + M(0.6, k) - 1]) });
  },
  streetlight(k, o) {
    const S = sheet(2.4, 8, k); const { x, ex } = S, gy = S.gy;
    const h = M(7, k);
    R(x, S.cx, gy - h, Math.max(1, M(0.15, k)), h, '#6a6e74'); R(x, S.cx, gy - h, M(1.6, k), Math.max(1, M(0.15, k)), '#6a6e74');
    R(x, S.cx + M(1.2, k), gy - h, M(0.6, k), Math.max(1, M(0.25, k)), '#3a3e44'); R(ex, S.cx + M(1.2, k), gy - h + Math.max(1, M(0.25, k)), M(0.6, k), 1, '#ffd890');
    return done(S, S.cx, { lamp: [S.cx + M(1.5, k), gy - h + 2] });
  },
  sign(k, o) { // road signs: variant 0 speed limit, 1 route shield, 2 green town sign, 3 warning diamond, 4 mile marker
    const v = o.variant || 0;
    const S = sheet(5, 4, k); const { x } = S, gy = S.gy;
    const ph = M(2.2, k);
    if (v === 2) {
      const nm = (o.name || 'TOWN').toUpperCase(); const tw = text35w(nm) + 6, th = 13;
      const [c2, x2] = canvas(Math.max(S.w, tw + 4), S.h + 10); const g2 = c2.height - 1, cx = Math.floor(c2.width / 2);
      V(x2, cx - Math.floor(tw / 3), g2 - ph, ph, '#8a8e94'); V(x2, cx + Math.floor(tw / 3), g2 - ph, ph, '#8a8e94');
      R(x2, cx - Math.floor(tw / 2), g2 - ph - th, tw, th, '#1f6a3a'); R(x2, cx - Math.floor(tw / 2) + 1, g2 - ph - th + 1, tw - 2, th - 2, '#e8f0e8'); R(x2, cx - Math.floor(tw / 2) + 2, g2 - ph - th + 2, tw - 4, th - 4, '#1f6a3a');
      text35(x2, nm, cx - Math.floor(text35w(nm) / 2), g2 - ph - th + 4, '#f2f4f2');
      return { cv: c2, em: canvas(1, 1)[0], w: c2.width, h: c2.height, ax: cx, ay: g2 };
    }
    V(x, S.cx, gy - ph, ph, '#8a8e94');
    if (v === 0) { R(x, S.cx - 4, gy - ph - 11, 9, 11, '#f2f2f2'); R(x, S.cx - 4, gy - ph - 11, 9, 1, '#2a2a2a'); text35(x, (o.name || '65').slice(0, 2), S.cx - 3, gy - ph - 7, '#1a1a1a'); }
    else if (v === 1) { R(x, S.cx - 4, gy - ph - 9, 9, 9, '#f2f2f2'); R(x, S.cx - 3, gy - ph - 8, 7, 7, '#2a2a2a'); R(x, S.cx - 3, gy - ph - 8, 7, 2, '#c8281e'); R(x, S.cx - 3, gy - ph - 6, 7, 5, '#1d3a8a'); text35(x, (o.name || '35').slice(0, 2), S.cx - 3, gy - ph - 6, '#ffffff'); }
    else if (v === 3) { poly(x, [[S.cx, gy - ph - 11], [S.cx + 5.5, gy - ph - 5.5], [S.cx, gy - ph], [S.cx - 5.5, gy - ph - 5.5]], '#e8c22a'); line(x, S.cx, gy - ph - 8, S.cx, gy - ph - 4, '#1a1a1a'); }
    else { R(x, S.cx - 1, gy - ph - 5, 3, 5, '#1f6a3a'); P(x, S.cx, gy - ph - 3, '#ffffff'); }
    return done(S);
  },
  mailbox(k) { const S = sheet(0.8, 1.4, k); R(S.x, S.cx, S.gy - M(1.1, k), Math.max(1, M(0.12, k)), M(1.1, k), '#6a5a4a'); R(S.x, S.cx - M(0.25, k), S.gy - M(1.4, k), M(0.6, k), M(0.35, k), '#3a3a40'); return done(S); },
  car(k, o, rng) { // parked/traffic car silhouette (small, generic)
    const S = sheet(5, 2, k); const { x } = S, gy = S.gy;
    const cols = ['#c8281e', '#2a5ac8', '#e8e8e8', '#2a2a2a', '#7a8a9a', '#3a6a3a', '#c8a83a'];
    const c = cols[(o.variant || 0) % cols.length];
    poly(x, [[S.cx - M(2.2, k), gy - M(0.35, k)], [S.cx + M(2.2, k), gy - M(0.35, k)], [S.cx + M(2.2, k), gy - M(0.9, k)], [S.cx + M(1.1, k), gy - M(1.05, k)], [S.cx + M(0.6, k), gy - M(1.5, k)], [S.cx - M(1.2, k), gy - M(1.5, k)], [S.cx - M(1.8, k), gy - M(1.0, k)], [S.cx - M(2.2, k), gy - M(0.95, k)]], c);
    R(x, S.cx - M(1, k), gy - M(1.4, k), M(1.5, k), M(0.4, k), '#2a3448');
    disc(x, S.cx - M(1.4, k), gy - M(0.35, k), M(0.35, k), '#141414'); disc(x, S.cx + M(1.4, k), gy - M(0.35, k), M(0.35, k), '#141414');
    outline(S.c, 0.4, 0.1);
    return done(S);
  },
  fence(k, o) { // 6 m section of wooden ranch fence
    const S = sheet(6, 1.4, k); const { x } = S, gy = S.gy;
    const col = o.biome === 'texas' ? '#6a5a48' : '#7a6650';
    for (let i = 0; i <= 2; i++) V(x, 2 + Math.round(i * (S.w - 5) / 2), gy - M(1.2, k), M(1.2, k), col);
    H(x, 2, gy - M(1, k), S.w - 4, ramp(col, 0.1)); H(x, 2, gy - M(0.55, k), S.w - 4, ramp(col, 0.1));
    if (o.snow) H(x, 2, gy - M(1, k) - 1, S.w - 4, '#eef3fa');
    return done(S, 2);
  },
};
export const PROP_TYPES = Object.keys(GEN);
export { clamp };
