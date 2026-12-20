// Procedural pixel-art vehicles. Each model has its own silhouette, glass, lights and
// equipment — no model is a recolour of another. Sprites are built once per paint/option
// combination and cached. Wheels are separate rotating sprites so suspension and wheel
// spin can animate independently of the body.
import { canvas, R, P, H, V, poly, disc, ellipse, line, outline, shadeBands, atop, text35, dither } from './pix.js';
import { ramp, mix, shade, rgba, mulberry } from '../core/util.js';
import { VEHICLE } from '../data/vehicles.js';
import { VEHICLE_ART } from '../data/vehicle-art.js';

const PAD_X = 10, SPR_H = 84, GROUND = 6; // sprite layout
const cache = new Map();

export function vehicleSprite(rec) {
  const def = VEHICLE[rec.id];
  const art = ART[rec.id];
  const useArt = art && art.ready;
  const key = useArt
    ? `img|${rec.id}|${rec.paint.body}|${Math.round((rec.damage || 0) * 4)}`
    : `${rec.id}|${rec.paint.body}|${rec.paint.accent}|${rec.paint.trim}|${rec.livery}|${rec.roof}|${rec.wheels}|${Math.round((rec.damage || 0) * 4)}`;
  let s = cache.get(key);
  if (s) return s;
  s = useArt ? buildFromArt(def, rec, art) : build(def, rec);
  if (art && !useArt) return s; // art still loading: use the procedural stand-in, don't cache it
  cache.set(key, s);
  if (cache.size > 60) cache.delete(cache.keys().next().value);
  return s;
}

// ------------------------------------------------------------------ bitmap vehicle art
// Hand-drawn sprites from assets/vehicles (cut by tools/build_vehicle_sprites.py). Side views
// have their wheels cut out and re-drawn as spinning sprites; 3/4 views keep them painted on.
const ART = {};
for (const id in VEHICLE_ART) ART[id] = { meta: VEHICLE_ART[id], ready: false };
const loadImg = src => new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
let artPromise = null;
export function preloadVehicleArt(base = '') {
  if (artPromise) return artPromise;
  artPromise = Promise.all(Object.keys(ART).map(async id => {
    const a = ART[id];
    const [side, alt, hero] = await Promise.all([
      loadImg(`${base}assets/vehicles/${id}.png`),
      a.meta.alt ? loadImg(`${base}assets/vehicles/${id}-alt.png`) : null,
      loadImg(`${base}assets/vehicles/${id}-hero.png`),
    ]);
    if (!side) return;
    Object.assign(a, { side, alt, hero, ready: true });
  })).then(() => { cache.clear(); });
  return artPromise;
}
export const hasVehicleArt = id => !!(ART[id] && ART[id].ready);

const lumOf = (r, g, b) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;
const hexRgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
// Repaint the neutral body panels with the chosen colour, keeping the art's shading.
// Light-bodied vehicles remap the bright neutral band, dark ones the dark band, so
// lettering, glass, tyres and lights keep their own colours.
function tintCanvas(c, def, paint) {
  if (!paint || paint.body === def.paint.body) return;
  const x = c.getContext('2d'), id = x.getImageData(0, 0, c.width, c.height), d = id.data;
  const dark = lumOf(...hexRgb(def.paint.body)) < 0.4;
  const [lo, hi] = def.tintBand || (dark ? [0.12, 0.46] : [0.5, 1.0]);
  const maxChroma = dark ? 26 : 52; // white paint is shaded with blue-grey; keep those pixels
  const base = hexRgb(paint.body), sh = hexRgb(ramp(paint.body, -0.5)), hl = hexRgb(ramp(paint.body, 0.22));
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx - mn > maxChroma) continue; // coloured: glass, lights, rust, decals
    if (r > g + 28 && r > b + 28) continue; // warm: lamps and rust streaks
    const L = lumOf(r, g, b);
    if (L < lo || L > hi) continue;
    const t = (L - lo) / (hi - lo);
    const a = t < 0.7 ? sh : base, bb = t < 0.7 ? base : hl, k = t < 0.7 ? t / 0.7 : (t - 0.7) / 0.3;
    d[i] = a[0] + (bb[0] - a[0]) * k; d[i + 1] = a[1] + (bb[1] - a[1]) * k; d[i + 2] = a[2] + (bb[2] - a[2]) * k;
  }
  x.putImageData(id, 0, 0);
}
// Lights glow in the emissive pass: red tail/marker lamps anywhere, bright warm or
// blue-white lamps near the nose, amber beacons on the roof.
function lightsFrom(src, front) {
  const W = src.width, H = src.height;
  const d = src.getContext('2d').getImageData(0, 0, W, H).data;
  const [c, x] = canvas(W, H);
  const out = x.createImageData(W, H), o = out.data;
  for (let y = 0; y < H; y++) for (let X = 0; X < W; X++) {
    const i = (y * W + X) * 4;
    if (!d[i + 3]) continue;
    const r = d[i], g = d[i + 1], b = d[i + 2], L = lumOf(r, g, b);
    const nose = X > W * (1 - front) && y > H * 0.35;
    const red = r > 150 && g < 80 && b < 80 && r - g > 90;
    const amber = r > 220 && g > 120 && g < 200 && b < 90 && y < H * 0.45;
    const lamp = nose && L > 0.86 && (r - b > 18 || b - r > 22);
    if (red || amber || lamp) { o[i] = r; o[i + 1] = g; o[i + 2] = b; o[i + 3] = 255; }
  }
  x.putImageData(out, 0, 0);
  return c;
}
function wheelFrames(srcCtx, cx, cy, r) {
  const D = r * 2 + 3, N = 8;
  const [one, ox] = canvas(D, D);
  ox.drawImage(srcCtx.canvas, cx - r - 1, cy - r - 1, D, D, 0, 0, D, D);
  const [mask, mx] = canvas(D, D); disc(mx, r + 1, r + 1, r + 0.5, '#000');
  ox.globalCompositeOperation = 'destination-in'; ox.drawImage(mask, 0, 0); // one pass: disc() draws row by row
  const [c, x] = canvas(D * N, D);
  x.imageSmoothingEnabled = false;
  for (let f = 0; f < N; f++) {
    x.save(); x.translate(f * D + D / 2, D / 2); x.rotate(f / N * Math.PI * 2 / 5); // 5-lug rims repeat every 72 deg
    x.drawImage(one, -D / 2, -D / 2); x.restore();
  }
  return { c, D, N, r };
}
function buildFromArt(def, rec, art) {
  const A = art.meta, side = art.side;
  const W = A.w + PAD_X * 2, Ht = Math.max(SPR_H, A.h + GROUND + 2);
  const gy = Ht - GROUND, ox = PAD_X, oy = gy - A.h;
  const rng = mulberry(def.len * 31 + def.id.length);
  const damage = rec.damage || 0;
  const [back, kx] = canvas(W, Ht);
  const layer = img => {
    const [c, x] = canvas(W, Ht);
    x.drawImage(img, ox, oy);
    tintCanvas(c, def, rec.paint);
    return [c, x];
  };
  const [body, bx] = layer(side);
  const [bodyAlt, ax] = art.alt ? layer(art.alt) : [body, bx];
  const emis = lightsFrom(body, A.wb ? 0.1 : 0.35);
  const emisAlt = art.alt ? lightsFrom(bodyAlt, 0.1) : emis;
  const wheels = [];
  if (A.wb) for (const wx of A.wb) {
    const cx = ox + wx, cy = gy - 1 - A.wr;
    wheels.push({ x: wx, ...wheelFrames(bx, cx, cy, A.wr) });
    disc(kx, cx, cy, A.wr + 1, '#0b0c10'); // dark wheel well behind the tyre
    for (const x of art.alt ? [bx, ax] : [bx]) { x.save(); x.globalCompositeOperation = 'destination-out'; disc(x, cx, cy, A.wr + 0.5, '#000'); x.restore(); }
  }
  if (damage > 0.05) {
    const n = Math.round(damage * 18);
    const pts = []; for (let i = 0; i < n; i++) pts.push([ox + 6 + rng() * (A.w - 12), oy + A.h * (0.35 + rng() * 0.45)]);
    for (const x of art.alt ? [bx, ax] : [bx]) {
      x.save(); x.globalCompositeOperation = 'source-atop';
      pts.forEach(([px, py], i) => { dither(x, Math.round(px), Math.round(py), 4, 2, 'rgba(20,18,16,0.55)', i); P(x, px + 1, py - 1, 'rgba(255,255,255,0.35)'); });
      x.restore();
    }
  }
  return { body, bodyAlt, back, emis, emisAlt, w: W, h: Ht, padX: PAD_X, ground: GROUND, def, img: true, wheels };
}
// Large 3/4 view for the dealership and customise screens, in the vehicle's current paint.
export function vehicleHero(rec) {
  const art = ART[rec.id];
  if (!art || !art.ready || !art.hero) return null;
  const [c, x] = canvas(art.hero.width, art.hero.height);
  x.drawImage(art.hero, 0, 0);
  tintCanvas(c, VEHICLE[rec.id], rec.paint);
  return c;
}

function build(def, rec) {
  const W = def.len + PAD_X * 2, Ht = SPR_H;
  const [body, bx] = canvas(W, Ht);
  const [back, kx] = canvas(W, Ht);
  const [emis, ex] = canvas(W, Ht);
  const gy = Ht - GROUND;
  const pt = (x, h) => [PAD_X + x, gy - h];
  const paint = rec.paint;
  const C = {
    body: paint.body, hi: ramp(paint.body, 0.28), lo: ramp(paint.body, -0.28), dk: ramp(paint.body, -0.55),
    acc: paint.accent, accLo: ramp(paint.accent, -0.3), trim: paint.trim, trimHi: ramp(paint.trim, 0.25),
    glass: '#1e2a40', glassMid: '#2f4466', glassHi: '#8fb2dc', chrome: '#c9d1da', chromeLo: '#7d8794',
    head: '#fff4cf', tail: '#e0281e', tailLo: '#8a120c', amber: '#ffae2a',
  };
  const rng = mulberry(def.len * 31 + def.id.length);
  // ---- builder API in vehicle coordinates (x from rear, h above ground) ----
  const part = (fn, shading) => {
    const [pc, px] = canvas(W, Ht);
    fn(px);
    if (shading) shadeBands(pc, shading);
    return pc;
  };
  const fillP = (x, pts, col) => poly(x, pts.map(([a, b]) => pt(a, b)), col);
  const rect = (x, x0, h0, w, hh, col) => R(x, PAD_X + x0, gy - h0 - hh, w, hh, col);
  const arches = (x, extra = 2) => { x.save(); x.globalCompositeOperation = 'destination-out'; for (const ax of def.wb) disc(x, PAD_X + ax, gy - def.wr, def.wr + extra, '#000'); x.restore(); };
  const wells = (extra = 2) => { for (const ax of def.wb) { disc(kx, PAD_X + ax, gy - def.wr, def.wr + extra, '#0b0c10'); } };
  const glass = (pts, opt = {}) => {
    const g = part(x => fillP(x, pts, C.glass));
    atop(g, x => {
      const ys = pts.map(p => p[1]); const top = Math.max(...ys), bot = Math.min(...ys);
      R(x, 0, gy - top, W, Math.ceil((top - bot) * 0.45), C.glassMid);
      R(x, 0, gy - top, W, 1, '#5b7aa4');
      const xs = pts.map(p => p[0]); const x0 = Math.min(...xs), x1 = Math.max(...xs);
      // diagonal reflection streaks
      for (let k = 0; k < 2; k++) {
        const sx = x0 + (x1 - x0) * (0.25 + k * 0.42);
        for (let y = 0; y < top - bot; y++) { R(x, PAD_X + sx + y * 0.7, gy - bot - y, k ? 1 : 2, 1, k ? 'rgba(160,195,235,0.55)' : 'rgba(160,195,235,0.8)'); }
      }
      if (opt.tint) { x.globalAlpha = 0.35; R(x, 0, 0, W, Ht, opt.tint); x.globalAlpha = 1; }
    });
    bx.drawImage(g, 0, 0);
  };
  const seam = (x0, h0, h1, col = C.dk) => V(bx, PAD_X + x0, gy - h1, h1 - h0, col);
  const hseam = (x0, x1, h, col = C.dk) => H(bx, PAD_X + x0, gy - h, x1 - x0, col);
  const handle = (x0, h) => { R(bx, PAD_X + x0, gy - h, 4, 1, C.dk); R(bx, PAD_X + x0, gy - h - 1, 4, 1, C.hi); };
  const light = (x0, h0, w, hh, col, glow = true) => { rect(bx, x0, h0, w, hh, col); if (glow) rect(ex, x0, h0, w, hh, col); };
  const mirror = (x0, h0) => { rect(bx, x0, h0, 3, 3, C.trim); rect(bx, x0 + 1, h0 + 1, 1, 1, C.glassHi); rect(bx, x0 - 1, h0 + 1, 1, 1, C.trim); };
  const logo = (cx, ch, r = 4) => { // STORMFRONT tornado badge
    disc(bx, PAD_X + cx, gy - ch, r + 1, C.trim); disc(bx, PAD_X + cx, gy - ch, r, '#f4f6fa');
    for (let i = 0; i < r * 2 - 1; i++) H(bx, PAD_X + cx - r + 1 + i * 0.35, gy - ch - r + 1 + i, Math.max(1, (r * 2 - i) * 0.8), i % 2 ? '#1d2b52' : '#3a4a72');
  };
  const roofGear = (x0, x1, hRoof) => {
    const roof = rec.roof;
    if (roof === 'rack') { rect(bx, x0 + 2, hRoof, x1 - x0 - 4, 1, C.trim); for (let x = x0 + 3; x < x1 - 3; x += 7) rect(bx, x, hRoof + 1, 1, 2, C.trim); rect(bx, x0 + 2, hRoof + 3, x1 - x0 - 4, 1, C.trimHi); }
    else if (roof === 'lightbar') { rect(bx, x0 + 6, hRoof, x1 - x0 - 12, 1, C.trim); rect(bx, x0 + 8, hRoof + 1, x1 - x0 - 16, 3, '#2a2c30'); for (let x = x0 + 9; x < x1 - 9; x += 4) { rect(bx, x, hRoof + 2, 2, 1, C.amber); rect(ex, x, hRoof + 2, 2, 1, C.amber); } }
    else if (roof === 'mast') { const mx = x0 + (x1 - x0) * 0.35; rect(bx, mx, hRoof, 1, 14, '#9aa3ad'); rect(bx, mx - 4, hRoof + 13, 9, 1, '#9aa3ad'); disc(bx, PAD_X + mx - 4, gy - hRoof - 15, 1.5, '#d8dde2'); disc(bx, PAD_X + mx + 4, gy - hRoof - 15, 1.5, '#d8dde2'); rect(bx, mx - 2, hRoof + 6, 5, 3, '#e8ebef'); rect(bx, x0 + 4, hRoof, x1 - x0 - 8, 1, C.trim); }
  };
  const livery = (x0, x1, hLo, hHi) => {
    const L = rec.livery;
    const lay = part(x => fillP(x, [[x0, hLo], [x1, hLo], [x1, hHi], [x0, hHi]], 'transparent'));
    void lay;
    if (L === 'stripe') { rect(bx, x0, hLo + (hHi - hLo) * 0.45, x1 - x0, 2, C.acc); rect(bx, x0, hLo + (hHi - hLo) * 0.45 + 3, x1 - x0, 1, C.acc); }
    else if (L === 'research') { rect(bx, x0, hLo + 2, x1 - x0, 3, C.acc); text35(bx, 'STORMFRONT', PAD_X + x0 + (x1 - x0) / 2 - 19, gy - hHi + 3, C.acc === '#e8eef2' ? '#e8eef2' : C.accLo); }
    else if (L === 'checker') { for (let x = x0; x < x1; x += 2) for (let r = 0; r < 2; r++) if (((x - x0) / 2 + r) % 2 === 0) rect(bx, x, hLo + 3 + r * 2, 2, 2, C.acc); }
    else if (L === 'bolt') { const cx = (x0 + x1) / 2; poly(bx, [pt(cx - 14, hLo + 3), pt(cx + 2, hHi - 2), pt(cx, hLo + (hHi - hLo) * 0.5), pt(cx + 16, hHi - 1), pt(cx - 2, hLo + 2), pt(cx, hLo + (hHi - hLo) * 0.45)], C.acc); }
    else if (L === 'radar') { const cx = x0 + (x1 - x0) * 0.6, ch = (hLo + hHi) / 2; for (let r = 3; r < 14; r += 3) { for (let a = -0.9; a < 0.9; a += 0.08) P(bx, PAD_X + cx - Math.cos(a) * r, gy - ch - Math.sin(a) * r, C.acc); } }
    else if (L === 'flames') { for (let i = 0; i < 6; i++) { const fx = x0 + 6 + i * ((x1 - x0) * 0.08); poly(bx, [pt(fx, hLo + 2), pt(fx + 10 + i * 2, hLo + 4 + (i % 2) * 3), pt(fx + 4, hLo + 6)], i % 2 ? C.acc : C.accLo); } }
  };
  const rust = (x0, x1, h0, h1, n) => { for (let i = 0; i < n; i++) { const x = x0 + rng() * (x1 - x0), h = h0 + rng() * (h1 - h0); dither(bx, PAD_X + Math.round(x), gy - Math.round(h), 3 + (rng() * 4 | 0), 2, i % 2 ? '#7a3f1c' : '#a35a28', i); } };
  const damage = rec.damage || 0;

  MODELS[def.art]({ def, C, bx, kx, ex, pt, part, fillP, rect, arches, wells, glass, seam, hseam, handle, light, mirror, logo, roofGear, livery, rust, outline, shadeBands, W, Ht, gy, rng, rec });

  // damage: dents, scratches and cracked glass
  if (damage > 0.05) {
    const n = Math.round(damage * 14);
    for (let i = 0; i < n; i++) { const x = 6 + rng() * (def.len - 12), h = 8 + rng() * 18; dither(bx, PAD_X + Math.round(x), gy - Math.round(h), 4, 2, 'rgba(20,18,16,0.55)', i); P(bx, PAD_X + x + 1, gy - h - 1, 'rgba(255,255,255,0.35)'); }
  }
  return { body, back, emis, w: W, h: Ht, padX: PAD_X, ground: GROUND, def };
}

// ================= MODELS =================
const MODELS = {
  // 1994 two-door SUV: boxy, two-tone, spare tire on the tailgate, rust.
  scout(B) {
    const { C, bx, pt, part, fillP, arches, wells, glass, seam, hseam, handle, light, mirror, roofGear, livery, rust, outline, shadeBands, def, rect, gy, W, Ht } = B;
    wells(2);
    const lower = part(x => {
      fillP(x, [[1, 7], [90, 7], [91, 10], [91, 21], [88, 24], [70, 25], [8, 25], [1, 24]], C.body);
      fillP(x, [[1, 7], [91, 7], [91, 13], [1, 13]], C.acc); // two-tone lower band
    }, [[gy - 25, gy - 23, C.hi, 0.9], [gy - 15, gy - 13, C.dk, 0.45], [gy - 9, gy - 7, C.dk, 0.6]]);
    arches(lower.getContext('2d'), 2); outline(lower, 0.5, 0.2); bx.drawImage(lower, 0, 0);
    const cab = part(x => fillP(x, [[4, 25], [62, 25], [56, 41], [6, 42], [4, 40]], C.body), [[gy - 42, gy - 40, C.hi, 0.9]]);
    outline(cab, 0.5, 0.25); bx.drawImage(cab, 0, 0);
    glass([[8, 27], [36, 27], [36, 39], [9, 39]], {});
    glass([[39, 27], [55, 27], [54, 31], [51, 39], [39, 39]]);
    glass([[58, 26.5], [61.5, 26.5], [56.5, 39.5], [54.5, 39.5]]);
    seam(37, 26, 40, C.trim); seam(38, 26, 40, C.trim);
    hseam(8, 88, 16, C.lo); seam(63, 8, 24); seam(36, 8, 24);
    handle(55, 20);
    rect(bx, 89, 9, 3, 6, C.trim); rect(bx, 0, 8, 3, 6, C.trim); // bumpers
    rect(bx, 86, 17, 5, 4, '#2a2622'); for (let i = 0; i < 4; i++) rect(bx, 87, 17 + i, 4, 1, i % 2 ? '#4a4440' : '#2a2622'); // grille
    light(88, 18, 3, 3, C.head); light(1, 17, 2, 5, C.tail);
    rect(bx, 88, 14, 3, 1, C.amber); mirror(60, 27);
    // spare tire
    disc(bx, B.pt(0, 0)[0] - 3, gy - 22, 7, '#1c1c1f'); disc(bx, B.pt(0, 0)[0] - 3, gy - 22, 4, '#3a3a40'); disc(bx, B.pt(0, 0)[0] - 3, gy - 22, 2, '#7a808a');
    rust(4, 86, 8, 14, 9); rust(70, 90, 18, 24, 3);
    livery(10, 84, 14, 24);
    roofGear(8, 56, 42);
    void def; void W; void Ht; void pt;
  },

  // High-roof research van with mesonet mast.
  van(B) {
    const { C, bx, ex, part, fillP, arches, wells, glass, seam, hseam, handle, light, mirror, livery, outline, rect, gy, pt } = B;
    wells(2);
    const shell = part(x => fillP(x, [[1, 8], [106, 8], [107, 11], [107, 21], [104, 24], [94, 26], [86, 44], [82, 47], [3, 47], [1, 45]], C.body),
      [[gy - 47, gy - 45, C.hi, 0.8], [gy - 26, gy - 25, C.hi, 0.5], [gy - 12, gy - 8, C.dk, 0.45]]);
    arches(shell.getContext('2d'), 2); outline(shell, 0.5, 0.22); bx.drawImage(shell, 0, 0);
    glass([[86, 27], [93, 27], [85.5, 44], [80, 44]]);
    glass([[66, 28], [80, 28], [80, 41], [66, 41]]);
    glass([[50, 30], [62, 30], [62, 40], [50, 40]]);
    seam(64, 9, 44); seam(46, 9, 44); seam(20, 9, 44, B.C.lo); hseam(46, 64, 44, B.C.lo);
    handle(60, 24); handle(42, 24);
    rect(bx, 104, 9, 4, 6, C.trim); rect(bx, 0, 9, 3, 6, C.trim);
    rect(bx, 100, 16, 6, 5, '#23262c'); light(104, 19, 3, 3, C.head); rect(bx, 104, 16, 3, 2, C.amber); light(1, 22, 2, 8, C.tail);
    mirror(88, 29);
    hseam(2, 104, 26, C.acc); hseam(2, 104, 25, C.acc); hseam(2, 92, 15, C.acc);
    livery(6, 46, 12, 24);
    B.logo(28, 34, 5);
    // mesonet mast: boom ahead of the windshield with instruments
    rect(bx, 30, 47, 46, 2, '#8d96a0'); for (let x = 32; x < 74; x += 6) rect(bx, x, 49, 1, 2, '#8d96a0');
    rect(bx, 70, 49, 1, 12, '#b9c0c8'); rect(bx, 66, 60, 9, 1, '#b9c0c8'); disc(bx, pt(66, 0)[0], gy - 62, 1.5, '#e8ebef'); disc(bx, pt(75, 0)[0], gy - 62, 1.5, '#e8ebef');
    rect(bx, 68, 54, 5, 3, '#f2f4f6'); rect(bx, 69, 55, 3, 1, '#8d96a0');
    rect(bx, 76, 49, 22, 1, '#b9c0c8'); rect(bx, 96, 46, 2, 4, '#e8ebef');
    rect(bx, 40, 49, 4, 6, '#5a636e'); rect(ex, 41, 53, 1, 1, '#ff3a2a');
  },

  // Modern full-size research SUV.
  suv(B) {
    const { C, bx, part, fillP, arches, wells, glass, seam, hseam, handle, light, mirror, livery, roofGear, outline, rect, gy, logo } = B;
    wells(2);
    const lower = part(x => fillP(x, [[1, 9], [101, 9], [103, 12], [103, 22], [100, 26], [82, 28], [4, 28], [1, 25]], C.body),
      [[gy - 28, gy - 26, C.hi, 0.9], [gy - 19, gy - 18, C.lo, 0.5], [gy - 13, gy - 9, C.dk, 0.35]]);
    arches(lower.getContext('2d'), 2); outline(lower, 0.5, 0.22); bx.drawImage(lower, 0, 0);
    const cab = part(x => fillP(x, [[3, 28], [80, 28], [68, 42], [8, 43], [3, 40]], C.body), [[gy - 43, gy - 41, C.hi, 0.9]]);
    outline(cab, 0.5, 0.25); bx.drawImage(cab, 0, 0);
    // black lower cladding
    fillP(bx, [[2, 9], [102, 9], [102, 13], [2, 13]], C.trim);
    glass([[6, 30], [24, 30], [24, 40], [8, 40]]);
    glass([[27, 30], [48, 30], [48, 40], [27, 40]]);
    glass([[51, 30], [70, 30], [65, 40], [51, 40]]);
    glass([[73, 29.5], [78, 29.5], [67.5, 41], [66, 41]]);
    seam(25, 29, 41, C.trim); seam(26, 29, 41, C.trim); seam(49, 29, 41, C.trim); seam(50, 29, 41, C.trim);
    seam(49, 10, 28); seam(73, 10, 28); seam(26, 10, 28); hseam(4, 100, 19, C.lo);
    handle(44, 24); handle(68, 24);
    rect(bx, 98, 16, 5, 6, '#15171b'); for (let i = 0; i < 3; i++) rect(bx, 98, 17 + i * 2, 5, 1, '#3a3f48');
    light(97, 22, 6, 2, C.head); rect(bx, 98, 21, 4, 1, C.amber); light(1, 20, 2, 6, C.tail); rect(bx, 2, 26, 1, 1, C.tail);
    rect(bx, 100, 10, 3, 4, C.trim); mirror(74, 31);
    livery(28, 72, 14, 27);
    logo(40, 21, 4);
    roofGear(10, 66, 43);
  },

  // Medium-duty truck with an X-band Doppler dish.
  radar(B) {
    const { C, bx, ex, part, fillP, arches, wells, glass, seam, hseam, handle, light, mirror, livery, outline, rect, gy, pt, def } = B;
    wells(2);
    // chassis rail and flatbed
    rect(bx, 2, 11, 98, 4, '#202328');
    const bed = part(x => fillP(x, [[0, 15], [92, 15], [92, 22], [0, 22]], C.acc), [[gy - 22, gy - 21, ramp(C.acc, 0.25)], [gy - 16, gy - 15, C.accLo]]);
    arches(bed.getContext('2d'), 2); outline(bed, 0.5, 0.2); bx.drawImage(bed, 0, 0);
    for (let x = 4; x < 90; x += 10) rect(bx, x, 16, 1, 5, C.accLo);
    // equipment boxes
    const box = part(x => { fillP(x, [[6, 22], [34, 22], [34, 36], [6, 36]], '#d9dde2'); fillP(x, [[36, 22], [50, 22], [50, 32], [36, 32]], '#c2c8cf'); }, [[gy - 36, gy - 35, '#ffffff', 0.7]]);
    outline(box, 0.5, 0.2); bx.drawImage(box, 0, 0);
    for (let x = 8; x < 33; x += 4) rect(bx, x, 25, 2, 8, '#a9b0b9');
    rect(ex, 40, 28, 2, 1, '#38ff7a'); rect(ex, 44, 28, 2, 1, '#ffb02a');
    // pedestal + dish
    rect(bx, 62, 22, 8, 10, '#8c949e'); rect(bx, 60, 31, 12, 3, '#6c747e');
    const dish = part(x => { ellipse(x, pt(66, 0)[0], gy - 50, 9, 19, '#eef1f4'); }, [[gy - 70, gy - 60, '#ffffff', 0.6], [gy - 40, gy - 30, '#b8c0c8', 0.6]]);
    outline(dish, 0.4, 0.2); bx.drawImage(dish, 0, 0);
    ellipse(bx, pt(67, 0)[0], gy - 50, 5, 13, '#d2d8de');
    line(bx, pt(67, 0)[0], gy - 50, pt(80, 0)[0], gy - 51, '#6c747e'); line(bx, pt(66, 0)[0], gy - 66, pt(80, 0)[0], gy - 51, '#8c949e'); line(bx, pt(66, 0)[0], gy - 34, pt(80, 0)[0], gy - 51, '#8c949e');
    rect(bx, 79, 50, 3, 3, '#3a3f46');
    // stabiliser jacks
    rect(bx, 8, 4, 2, 8, '#d0a020'); rect(bx, 84, 4, 2, 8, '#d0a020'); rect(bx, 7, 3, 4, 1, '#4a4f56'); rect(bx, 83, 3, 4, 1, '#4a4f56');
    // cab
    const cab = part(x => fillP(x, [[92, 11], [126, 11], [128, 14], [128, 26], [124, 30], [118, 31], [110, 45], [94, 46], [92, 44]], C.body),
      [[gy - 46, gy - 44, C.hi, 0.9], [gy - 15, gy - 11, C.dk, 0.4]]);
    arches(cab.getContext('2d'), 2); outline(cab, 0.5, 0.22); bx.drawImage(cab, 0, 0);
    glass([[96, 33], [108, 33], [108, 43], [96, 43]]);
    glass([[111, 32], [117, 32], [109.5, 43.5], [109.5, 43.5]]);
    seam(109, 12, 44, C.trim); handle(104, 27);
    rect(bx, 124, 14, 5, 10, '#1b1e23'); for (let i = 0; i < 5; i++) rect(bx, 124, 15 + i * 2, 5, 1, '#3f454e');
    light(125, 25, 3, 3, C.head); rect(bx, 125, 23, 3, 1, C.amber); light(0, 17, 2, 4, C.tail);
    rect(bx, 126, 11, 3, 3, '#2a2d33'); mirror(118, 33);
    rect(bx, 96, 46, 14, 2, '#2a2d33'); for (let x = 97; x < 109; x += 3) { rect(bx, x, 47, 2, 1, C.amber); rect(ex, x, 47, 2, 1, C.amber); }
    hseam(93, 126, 20, C.acc); hseam(93, 126, 19, C.acc);
    livery(8, 48, 36, 44);
    // dual rear wheels hint
    void def;
  },

  // Dominator-style armoured interceptor.
  bastion(B) {
    const { C, bx, ex, part, fillP, arches, wells, glass, seam, hseam, light, mirror, livery, outline, rect, gy, pt } = B;
    wells(1);
    const hull = part(x => {
      fillP(x, [[0, 6], [110, 6], [112, 10], [112, 21], [104, 27], [84, 29], [70, 44], [44, 46], [30, 44], [10, 40], [0, 30]], C.body);
    }, [[gy - 46, gy - 43, C.hi, 0.7], [gy - 29, gy - 27, C.hi, 0.5], [gy - 10, gy - 6, C.dk, 0.5]]);
    // skirts cover the top of the wheels: arches smaller
    const hx = hull.getContext('2d'); hx.save(); hx.globalCompositeOperation = 'destination-out';
    for (const ax of B.def.wb) { R(hx, pt(ax - 9, 0)[0], gy - 12, 18, 13, '#000'); disc(hx, pt(ax, 0)[0], gy - 11, 9, '#000'); }
    hx.restore();
    outline(hull, 0.55, 0.15); bx.drawImage(hull, 0, 0);
    // armour plate facets
    for (const [a, b] of [[[12, 40], [30, 30]], [[30, 30], [30, 8]], [[60, 28], [60, 8]], [[84, 28], [84, 8]], [[30, 30], [84, 28]]]) line(bx, pt(...a)[0], pt(...a)[1], pt(...b)[0], pt(...b)[1], C.dk);
    hseam(2, 110, 14, C.lo);
    for (let x = 4; x < 108; x += 6) { B.rect(bx, x, 8, 1, 1, '#4a4c52'); B.rect(bx, x, 25, 1, 1, '#4a4c52'); }
    // slit windows (polycarbonate)
    glass([[48, 34], [66, 34], [72, 41], [48, 41]], { tint: '#3a2a10' });
    glass([[34, 34], [45, 34], [45, 40], [34, 40]], { tint: '#3a2a10' });
    // accent wedge stripe
    fillP(bx, [[2, 16], [108, 18], [108, 21], [2, 19]], C.acc);
    // roof camera dome & antennas
    rect(bx, 42, 46, 18, 3, '#2a2c30'); disc(bx, pt(52, 0)[0], gy - 51, 3.5, '#151618'); disc(bx, pt(53, 0)[0], gy - 52, 1.5, '#5a8ac0');
    rect(bx, 34, 46, 1, 10, '#6a6e74'); rect(bx, 38, 46, 1, 7, '#6a6e74');
    light(104, 20, 6, 2, C.head); light(108, 16, 3, 2, C.amber); light(0, 24, 2, 5, C.tail);
    rect(bx, 110, 7, 3, 9, '#2a2c30'); for (let y = 8; y < 16; y += 2) rect(bx, 110, y, 3, 1, '#4a4c52');
    mirror(72, 36);
    // hydraulic spikes
    rect(bx, 20, 2, 2, 5, '#9aa0a8'); rect(bx, 92, 2, 2, 5, '#9aa0a8');
    livery(34, 82, 10, 28);
    void ex; void seam;
  },

  // TIV1-inspired: riveted steel box with turret hatch and drop skirts.
  viv1(B) {
    const { C, bx, part, fillP, wells, glass, seam, hseam, light, livery, outline, rect, gy, pt } = B;
    wells(1);
    const hull = part(x => {
      fillP(x, [[0, 5], [114, 5], [116, 8], [116, 24], [108, 30], [94, 31], [88, 43], [8, 44], [0, 40]], C.body);
    }, [[gy - 44, gy - 42, C.hi, 0.6], [gy - 31, gy - 30, C.hi, 0.4], [gy - 8, gy - 5, C.dk, 0.5]]);
    const hx = hull.getContext('2d'); hx.save(); hx.globalCompositeOperation = 'destination-out';
    for (const ax of B.def.wb) { R(hx, pt(ax - 10, 0)[0], gy - 10, 20, 11, '#000'); disc(hx, pt(ax, 0)[0], gy - 12, 8, '#000'); }
    hx.restore();
    outline(hull, 0.55, 0.12); bx.drawImage(hull, 0, 0);
    // steel panel seams and rivets
    for (const x of [20, 40, 60, 80, 100]) seam(x, 6, x > 88 ? 30 : 43, C.lo);
    hseam(1, 114, 18, C.lo); hseam(1, 114, 31, C.lo);
    for (let x = 3; x < 114; x += 4) { B.rect(bx, x, 7, 1, 1, C.hi); B.rect(bx, x, 29, 1, 1, C.hi); }
    for (let x = 3; x < 88; x += 4) B.rect(bx, x, 42, 1, 1, C.hi);
    // drop skirts (lowered rubber flaps)
    for (const ax of B.def.wb) { rect(bx, ax - 11, 1, 2, 9, '#1b1c1e'); rect(bx, ax + 9, 1, 2, 9, '#1b1c1e'); }
    // slit windows
    glass([[90, 33], [98, 33], [93, 41], [88, 41]], { tint: '#202020' });
    glass([[66, 35], [84, 35], [84, 39], [66, 39]], { tint: '#202020' });
    // turret hatch with camera port
    const tur = part(x => fillP(x, [[52, 44], [76, 44], [74, 52], [56, 53], [52, 50]], C.body), [[gy - 53, gy - 51, C.hi, 0.6]]);
    outline(tur, 0.55, 0.15); bx.drawImage(tur, 0, 0);
    glass([[66, 46], [73, 46], [72, 50], [66, 50]], { tint: '#000' });
    rect(bx, 56, 53, 1, 9, '#8a8e94'); rect(bx, 54, 61, 5, 1, '#8a8e94');
    light(112, 20, 4, 3, C.head); light(0, 30, 2, 6, C.tail); rect(bx, 112, 16, 3, 2, C.amber);
    rect(bx, 114, 6, 3, 8, '#2a2b28');
    // yellow hazard chevrons
    for (let i = 0; i < 5; i++) B.fillP(bx, [[100 + i * 3, 6], [102 + i * 3, 6], [104 + i * 3, 11], [102 + i * 3, 11]], i % 2 ? '#1b1c1e' : C.acc);
    livery(8, 84, 20, 30);
  },

  // Overland expedition truck with habitation box.
  expedition(B) {
    const { C, bx, ex, part, fillP, arches, wells, glass, seam, hseam, handle, light, mirror, livery, outline, rect, gy, pt } = B;
    wells(2);
    rect(bx, 6, 15, 120, 5, '#1d2018');
    const box = part(x => fillP(x, [[0, 20], [88, 20], [88, 58], [2, 58], [0, 56]], mix(C.body, '#ffffff', 0.25)), [[gy - 58, gy - 56, '#ffffff', 0.6], [gy - 23, gy - 20, C.lo, 0.5]]);
    outline(box, 0.45, 0.2); bx.drawImage(box, 0, 0);
    glass([[10, 38], [30, 38], [30, 50], [10, 50]]); glass([[56, 40], [74, 40], [74, 50], [56, 50]]);
    rect(bx, 36, 22, 14, 28, mix(C.body, '#ffffff', 0.15)); seam(36, 22, 50, C.lo); seam(49, 22, 50, C.lo); hseam(36, 50, 50, C.lo); handle(45, 36);
    glass([[39, 40], [47, 40], [47, 47], [39, 47]]);
    rect(ex, 12, 40, 16, 8, 'rgba(255,190,110,0.5)');
    rect(bx, 2, 58, 84, 2, '#2b2f28'); for (let x = 4; x < 84; x += 6) rect(bx, x, 60, 1, 4, '#2b2f28'); rect(bx, 4, 63, 80, 1, '#2b2f28');
    rect(bx, 10, 60, 18, 6, C.acc); rect(bx, 32, 60, 12, 5, '#3a3a36'); rect(bx, 60, 60, 20, 3, '#2f3a4a');
    for (let h = 22; h < 58; h += 4) rect(bx, -2, h, 3, 1, '#5a5e56'); rect(bx, -2, 22, 1, 36, '#5a5e56');
    const cab = part(x => fillP(x, [[90, 15], [130, 15], [132, 18], [132, 30], [128, 33], [114, 35], [108, 50], [92, 51], [90, 49]], C.body), [[gy - 51, gy - 49, C.hi, 0.8], [gy - 19, gy - 15, C.dk, 0.4]]);
    arches(cab.getContext('2d'), 3); outline(cab, 0.5, 0.2); bx.drawImage(cab, 0, 0);
    const acab = part(x => fillP(x, [[6, 20], [86, 20], [86, 22], [6, 22]], C.acc)); bx.drawImage(acab, 0, 0);
    glass([[94, 37], [106, 37], [106, 48], [94, 48]]); glass([[109, 37], [113, 37], [107.5, 48.5], [107, 48.5]]);
    seam(107, 16, 49, C.trim); handle(102, 31);
    rect(bx, 128, 18, 5, 10, '#1d2018'); light(129, 29, 3, 3, C.head); rect(bx, 129, 27, 3, 1, C.amber); light(0, 24, 2, 5, C.tail);
    rect(bx, 130, 14, 4, 5, '#2a2d26'); mirror(114, 38);
    rect(bx, 92, 51, 16, 2, '#2a2d26'); for (let x = 93; x < 107; x += 4) { rect(bx, x, 52, 3, 1, '#fff4cf'); rect(ex, x, 52, 3, 1, '#fff4cf'); }
    rect(bx, 120, 33, 1, 18, '#3a3d36'); // snorkel
    livery(4, 86, 22, 36);
    void pt;
  },

  // TIV2-inspired flagship: long six-wheel armoured hull with a rotating camera turret.
  viv2(B) {
    const { C, bx, ex, part, fillP, wells, glass, seam, hseam, light, livery, outline, rect, gy, pt } = B;
    wells(1);
    const hull = part(x => {
      fillP(x, [[0, 5], [130, 5], [140, 12], [140, 20], [118, 34], [96, 38], [20, 39], [4, 36], [0, 28]], C.body);
    }, [[gy - 39, gy - 36, C.hi, 0.6], [gy - 22, gy - 20, C.hi, 0.35], [gy - 9, gy - 5, C.dk, 0.55]]);
    const hx = hull.getContext('2d'); hx.save(); hx.globalCompositeOperation = 'destination-out';
    for (const ax of B.def.wb) { R(hx, pt(ax - 10, 0)[0], gy - 9, 20, 10, '#000'); disc(hx, pt(ax, 0)[0], gy - 12, 7, '#000'); }
    hx.restore();
    outline(hull, 0.55, 0.12); bx.drawImage(hull, 0, 0);
    // sloped armour facets
    line(bx, pt(118, 34)[0], pt(118, 34)[1], pt(122, 8)[0], pt(122, 8)[1], C.dk);
    line(bx, pt(96, 38)[0], pt(96, 38)[1], pt(96, 8)[0], pt(96, 8)[1], C.lo);
    for (const x of [30, 54, 74]) seam(x, 7, 38, C.lo);
    hseam(2, 126, 20, C.lo);
    for (let x = 3; x < 128; x += 5) rect(bx, x, 7, 1, 1, C.hi);
    // white accent band and hazard edge
    fillP(bx, [[2, 22], [116, 22], [113, 25], [2, 25]], C.acc);
    for (let i = 0; i < 6; i++) fillP(bx, [[124 + i * 2.5, 6 + i * 1.2], [126 + i * 2.5, 6 + i * 1.2], [127 + i * 2.5, 10 + i * 1.2], [125 + i * 2.5, 10 + i * 1.2]], i % 2 ? '#e8c22a' : '#1a1a1a');
    glass([[100, 28], [112, 28], [104, 35], [98, 35]], { tint: '#101010' });
    glass([[78, 30], [92, 30], [92, 34], [78, 34]], { tint: '#101010' });
    // turret
    const tur = part(x => { fillP(x, [[46, 39], [86, 39], [82, 52], [52, 54], [46, 50]], ramp(C.body, 0.08)); }, [[gy - 54, gy - 51, C.hi, 0.6]]);
    outline(tur, 0.55, 0.15); bx.drawImage(tur, 0, 0);
    rect(bx, 70, 43, 14, 7, '#141618'); disc(bx, pt(80, 0)[0], gy - 46.5, 3, '#0a0b0c'); disc(bx, pt(81, 0)[0], gy - 47, 1.5, '#4a78b8'); P(bx, pt(82, 0)[0], gy - 48, '#cfe4ff');
    for (let x = 50; x < 68; x += 3) rect(bx, x, 45, 1, 5, C.lo);
    rect(bx, 54, 54, 1, 10, '#8a8e94'); rect(bx, 58, 54, 1, 7, '#8a8e94');
    light(132, 15, 6, 2, C.head); light(136, 12, 3, 1, C.amber); light(0, 26, 2, 6, C.tail);
    rect(ex, 60, 52, 2, 1, '#ff3a2a');
    // skirts
    for (const ax of B.def.wb) { rect(bx, ax - 11, 1, 22, 2, '#151618'); }
    livery(6, 94, 26, 37);
  },
};

// ================= WHEELS =================
const wheelCache = new Map();
export function wheelSheet(r, style, tireCol = '#18181b') {
  const key = r + style + tireCol;
  let s = wheelCache.get(key);
  if (s) return s;
  const N = 12, D = r * 2 + 2;
  const [c, x] = canvas(D * N, D);
  for (let f = 0; f < N; f++) {
    const cx = f * D + r + 1, cy = r + 1, a0 = f / N * Math.PI * 2 / (style === 'offroad' ? 1 : 1);
    disc(x, cx, cy, r, tireCol);
    // tread blocks around the rim rotate with the wheel
    const nb = Math.round(r * 1.6);
    for (let i = 0; i < nb; i++) { const a = a0 + i / nb * Math.PI * 2; P(x, cx + Math.cos(a) * (r - 0.6) - 0.5, cy + Math.sin(a) * (r - 0.6) - 0.5, i % 2 ? '#2c2c31' : '#0e0e10'); }
    disc(x, cx, cy, r - 2, '#232327');
    // sidewall highlight
    for (let a = -2.6; a < -1.2; a += 0.12) P(x, cx + Math.cos(a) * (r - 1.5) - 0.5, cy + Math.sin(a) * (r - 1.5) - 0.5, '#3c3c44');
    const rr = Math.max(3, Math.round(r * 0.58));
    if (style === 'steel') {
      disc(x, cx, cy, rr, '#8d949c'); disc(x, cx, cy, rr - 1, '#a9b0b8');
      for (let i = 0; i < 6; i++) { const a = a0 + i / 6 * Math.PI * 2; P(x, cx + Math.cos(a) * rr * 0.6 - 0.5, cy + Math.sin(a) * rr * 0.6 - 0.5, '#5d646c'); }
      disc(x, cx, cy, 1.6, '#d6dbe0');
    } else if (style === 'spoke') {
      // polished alloy: bright rim lip, dark pockets between five spokes, machined hub
      disc(x, cx, cy, rr, '#7d848c'); disc(x, cx, cy, rr - 1, '#c2c8ce');
      for (let i = 0; i < 5; i++) { const a = a0 + (i + 0.5) / 5 * Math.PI * 2; disc(x, cx + Math.cos(a) * rr * 0.56, cy + Math.sin(a) * rr * 0.56, Math.max(1, rr * 0.3), '#25282d'); }
      disc(x, cx, cy, Math.max(1.5, rr * 0.3), '#8f969d'); P(x, cx - 1, cy - 1, '#eef1f4');
    } else if (style === 'offroad') {
      disc(x, cx, cy, rr, '#2a2c2e'); disc(x, cx, cy, rr - 1.5, '#4a4e52');
      for (let i = 0; i < 10; i++) { const a = a0 + i / 10 * Math.PI * 2; P(x, cx + Math.cos(a) * (rr - 0.8) - 0.5, cy + Math.sin(a) * (rr - 0.8) - 0.5, '#c0c6cc'); }
      for (let i = 0; i < 8; i++) { const a = a0 + i / 8 * Math.PI * 2; P(x, cx + Math.cos(a) * rr * 0.45 - 0.5, cy + Math.sin(a) * rr * 0.45 - 0.5, '#1a1c1e'); }
      disc(x, cx, cy, 1.5, '#9aa0a6');
    } else { // turbine
      disc(x, cx, cy, rr, '#c8cfd6');
      for (let i = 0; i < 8; i++) { const a = a0 + i / 8 * Math.PI * 2; for (let t = 0.3; t < 1; t += 0.12) { const b = a + t * 0.9; P(x, cx + Math.cos(b) * rr * t - 0.5, cy + Math.sin(b) * rr * t - 0.5, '#59616b'); } }
      disc(x, cx, cy, 1.8, '#2a2e34');
    }
  }
  s = { c, D, N, r };
  wheelCache.set(key, s);
  return s;
}

// Draw a vehicle: x = screen x of the vehicle's rear (facing right) or front (facing left),
// groundY = screen y of the road surface; state = {dir, wheelAngle, suspF, suspR, pitch, lights, night}
export function drawVehicle(ctx, rec, x, groundY, st = {}) {
  const spr = vehicleSprite(rec);
  const def = spr.def;
  const ws = spr.img ? null : wheelSheet(def.wr, rec.wheels || 'steel');
  const dir = st.dir || 1;
  const sy = Math.round(groundY - spr.h + spr.ground);
  const bodyLift = st.lift || 0;
  ctx.save();
  if (dir < 0) { ctx.translate(Math.round(x) * 2 + spr.w, 0); ctx.scale(-1, 1); }
  const X = Math.round(x);
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(X + spr.padX - 2, Math.round(groundY) - 1, def.len + 4, 2);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(X + spr.padX + 2, Math.round(groundY) + 1, def.len - 4, 1);
  // pitch: rear and front halves get different offsets
  const half = Math.round(spr.w / 2);
  const oR = Math.round((st.suspR || 0) + bodyLift), oF = Math.round((st.suspF || 0) + bodyLift);
  ctx.drawImage(spr.back, 0, 0, half, spr.h, X, sy + oR, half, spr.h);
  ctx.drawImage(spr.back, half, 0, spr.w - half, spr.h, X + half, sy + oF, spr.w - half, spr.h);
  if (spr.img) {
    const body = dir < 0 ? spr.bodyAlt : spr.body;
    ctx.drawImage(body, 0, 0, half, spr.h, X, sy + oR, half, spr.h);
    ctx.drawImage(body, half, 0, spr.w - half, spr.h, X + half, sy + oF, spr.w - half, spr.h);
    for (const w of spr.wheels) {
      const f = ((Math.floor((st.wheelAngle || 0) / (Math.PI * 2 / 5) * w.N) % w.N) + w.N) % w.N;
      ctx.drawImage(w.c, f * w.D, 0, w.D, w.D, X + spr.padX + w.x - w.r - 1, Math.round(groundY - 2 * w.r - 2 + (st.wheelLift || 0)), w.D, w.D);
    }
    ctx.restore();
    return { spr, sy, oR, oF };
  }
  const frame = ((Math.floor((st.wheelAngle || 0) / (Math.PI * 2) * ws.N) % ws.N) + ws.N) % ws.N;
  for (const ax of def.wb) {
    const wx = X + spr.padX + ax - def.wr - 1, wy = Math.round(groundY - def.wr * 2 - 1 + (st.wheelLift || 0));
    ctx.drawImage(ws.c, frame * ws.D, 0, ws.D, ws.D, wx, wy, ws.D, ws.D);
  }
  ctx.drawImage(spr.body, 0, 0, half, spr.h, X, sy + oR, half, spr.h);
  ctx.drawImage(spr.body, half, 0, spr.w - half, spr.h, X + half, sy + oF, spr.w - half, spr.h);
  ctx.restore();
  return { spr, sy, oR, oF };
}
// Emissive pass (headlights, light bars) drawn after scene lighting.
export function drawVehicleEmissive(ctx, rec, x, groundY, st = {}, k = 1) {
  const spr = vehicleSprite(rec);
  const dir = st.dir || 1;
  const sy = Math.round(groundY - spr.h + spr.ground);
  ctx.save();
  if (dir < 0) { ctx.translate(Math.round(x) * 2 + spr.w, 0); ctx.scale(-1, 1); }
  const X = Math.round(x), half = Math.round(spr.w / 2);
  const oR = Math.round((st.suspR || 0) + (st.lift || 0)), oF = Math.round((st.suspF || 0) + (st.lift || 0));
  ctx.globalAlpha = k;
  const em = spr.img && dir < 0 ? spr.emisAlt : spr.emis;
  ctx.drawImage(em, 0, 0, half, spr.h, X, sy + oR, half, spr.h);
  ctx.drawImage(em, half, 0, spr.w - half, spr.h, X + half, sy + oF, spr.w - half, spr.h);
  ctx.restore();
}
// Static preview (garage, dealership, thumbnails)
export function vehiclePreview(rec, scale = 1, bg = null) {
  const spr = vehicleSprite(rec);
  const [c, x] = canvas(spr.w * scale, (spr.h) * scale);
  if (bg) { x.fillStyle = bg; x.fillRect(0, 0, c.width, c.height); }
  const [t, tx] = canvas(spr.w, spr.h);
  drawVehicle(tx, rec, 0, spr.h - spr.ground, { wheelAngle: 0 });
  x.imageSmoothingEnabled = false; x.drawImage(t, 0, 0, c.width, c.height);
  return c;
}
export { rgba, shade };
