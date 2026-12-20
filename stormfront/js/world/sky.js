// Sky, lighting and atmospheric weather visuals for the side-view world.
import { canvas, R, P, H, V, disc, ellipse, poly, line } from '../render/pix.js';
import { clamp, lerp, mix, rgb, mulberry, smoothstep, noise1, fbm1, texNoise, TAU, rgba } from '../core/util.js';

// ---------------------------------------------------------------- lighting
const KEYS = [ // sun elevation (deg) -> palette
  { e: -18, top: '#02040b', hz: '#0a1024', amb: '#262e4c', sun: '#000000' },
  { e: -9, top: '#070d24', hz: '#232a55', amb: '#3c4270', sun: '#5a3a6a' },
  { e: -3, top: '#18204a', hz: '#8a4a5a', amb: '#7a6278', sun: '#ff7a4a' },
  { e: 2, top: '#2a3a74', hz: '#f08848', amb: '#c88a72', sun: '#ffb070' },
  { e: 9, top: '#3a62aa', hz: '#f0c090', amb: '#ead0bc', sun: '#ffe0b0' },
  { e: 22, top: '#3a74c4', hz: '#a8d0ee', amb: '#ffffff', sun: '#fff8e8' },
  { e: 90, top: '#2e6cc0', hz: '#a0ccee', amb: '#ffffff', sun: '#ffffff' },
];
export function sunElevation(hour, annual = 0) {
  const dayLen = 12.2 + 2.6 * annual; const noon = 13.4; const rise = noon - dayLen / 2, set = noon + dayLen / 2;
  const maxE = 50 + 22 * annual;
  if (hour >= rise && hour <= set) return Math.sin(Math.PI * (hour - rise) / (set - rise)) * maxE;
  const nightLen = 24 - dayLen; const t = hour > set ? hour - set : hour + 24 - set;
  return -Math.sin(Math.PI * t / nightLen) * (40 - 20 * annual);
}
export function lighting(hour, annual, cover, gloom, fog = 0, heat = 0) {
  const e = sunElevation(hour, annual);
  let a = KEYS[0], b = KEYS[KEYS.length - 1];
  for (let i = 0; i < KEYS.length - 1; i++) if (e >= KEYS[i].e && e <= KEYS[i + 1].e) { a = KEYS[i]; b = KEYS[i + 1]; break; }
  if (e < KEYS[0].e) b = a;
  const t = b === a ? 0 : (e - a.e) / (b.e - a.e);
  let top = mix(a.top, b.top, t), hz = mix(a.hz, b.hz, t), amb = mix(a.amb, b.amb, t), sun = mix(a.sun, b.sun, t);
  const night = clamp((-e + 2) / 12, 0, 1);
  // storm cover: grey-out, and under heavy cores a sickly green-teal cast
  const c = clamp(cover, 0, 1);
  // storm decks read blue-violet; low sun keeps a warm band glowing under the cloud base
  const golden = clamp(1 - Math.abs(e - 3) / 9, 0, 1) * (1 - night);
  const stormTop = mix('#34324c', '#0a0a16', night), stormHz = mix(mix('#6c6a88', '#8a8a78', gloom * 0.5), '#16141e', night);
  top = mix(top, stormTop, c * 0.85); hz = mix(hz, mix(stormHz, mix(hz, '#ff9a50', 0.35), golden * 0.7), c * 0.7);
  amb = mix(amb, mix(mix('#8c8ca8', '#c89a80', golden * 0.4), '#4a5a58', gloom), c * 0.75);
  if (gloom > 0) amb = mix(amb, '#3a4a4c', gloom * 0.5 * (1 - night));
  if (fog > 0) { hz = mix(hz, mix('#c8ccd2', '#2a2e38', night), fog * 0.8); top = mix(top, mix('#b0b8c4', '#1a1e28', night), fog * 0.6); amb = mix(amb, mix('#d8dce0', '#3a3e48', night), fog * 0.4); }
  if (heat > 0) { hz = mix(hz, '#f0d8a0', heat * 0.35 * (1 - night)); amb = mix(amb, '#fff0d0', heat * 0.2); }
  return { e, top, hz, amb, sun, night, cover: c, golden, sunVisible: e > -2 && c < 0.75 };
}

// ---------------------------------------------------------------- sky
const STARS = (() => { const r = mulberry(77); return Array.from({ length: 140 }, () => [r(), r() * 0.62, r() < 0.12 ? 2 : 1, r() * 10]); })();
export function drawSky(ctx, W, HZ, L, t, sunX) {
  const g = ctx.createLinearGradient(0, 0, 0, HZ + 10);
  g.addColorStop(0, L.top); g.addColorStop(0.65, mix(L.top, L.hz, 0.55)); g.addColorStop(1, L.hz);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, HZ + 12);
  // stars
  const sv = L.night * (1 - L.cover * 1.2);
  if (sv > 0.05) for (const [sx, sy, sz, ph] of STARS) {
    const tw = 0.6 + 0.4 * Math.sin(t * 2 + ph * 7);
    ctx.globalAlpha = clamp(sv * tw, 0, 1);
    R(ctx, sx * W, sy * HZ, sz, sz, sz > 1 ? '#fff6e0' : '#c8d4ff');
  }
  ctx.globalAlpha = 1;
  // sun / moon
  const e = L.e;
  if (e > -6 && L.cover < 0.85) {
    const sy = HZ - Math.max(-6, e) * (HZ / 70);
    const a = clamp(1 - L.cover * 1.1, 0, 1);
    ctx.globalAlpha = a * 0.25; disc(ctx, sunX, sy, 22, L.sun); ctx.globalAlpha = a * 0.4; disc(ctx, sunX, sy, 13, L.sun);
    ctx.globalAlpha = a; disc(ctx, sunX, sy, 8, mix(L.sun, '#ffffff', 0.5)); ctx.globalAlpha = 1;
  } else if (L.night > 0.5 && L.cover < 0.7) {
    const my = HZ * 0.28; const mx = W * 0.78;
    ctx.globalAlpha = 0.15 * (1 - L.cover); disc(ctx, mx, my, 16, '#cfd8ff');
    ctx.globalAlpha = 1 - L.cover; disc(ctx, mx, my, 7, '#eef2ff'); disc(ctx, mx + 3, my - 1, 6, L.top);
    ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------- cloud palettes
export function cloudPalette(L) {
  const lit = mix(mix('#ffffff', L.sun, 0.45), L.top, L.night * 0.85);
  const mid = mix(mix('#c4c2da', L.hz, 0.35), '#1c1a30', L.night * 0.85);
  const dark = mix(mix('#48465e', L.top, 0.1), '#07060e', L.night * 0.9);
  const base = mix('#24223a', '#05040a', L.night * 0.8);
  return { lit, mid, dark, base, key: lit + mid + dark };
}

// fair-weather cumulus
const cuCache = new Map();
export function cumulus(seed, size, pal) {
  const key = seed + ':' + size + ':' + pal.key;
  let c = cuCache.get(key); if (c) return c;
  const r = mulberry(seed);
  const w = Math.round(30 + size * 70), h = Math.round(w * 0.45);
  const [cv, x] = canvas(w, h);
  const puffs = [];
  const n = 5 + Math.round(size * 6);
  for (let i = 0; i < n; i++) { const px = w * (0.15 + 0.7 * (i / (n - 1))) + (r() - 0.5) * 6, rr = h * (0.22 + r() * 0.22) * (1 - Math.abs(i / (n - 1) - 0.5) * 0.8); puffs.push([px, h - rr - 2 - r() * h * 0.25, rr]); }
  for (const [px, py, rr] of puffs) disc(x, px, py + 1, rr, pal.dark);
  for (const [px, py, rr] of puffs) disc(x, px, py, rr * 0.92, pal.mid);
  for (const [px, py, rr] of puffs) disc(x, px - rr * 0.25, py - rr * 0.25, rr * 0.6, pal.lit);
  R(x, w * 0.12, h - 3, w * 0.76, 2, pal.dark);
  c = cv; cuCache.set(key, c); if (cuCache.size > 120) cuCache.delete(cuCache.keys().next().value);
  return c;
}

// ---------------------------------------------------------------- storm structures
const stCache = new Map();
// Build a storm cloud sprite. Native size ~420 px wide; drawn scaled with distance.
export function stormSprite(s, pal, flip = false) {
  const tb = s.tornado ? 1 : 0;
  const ib = Math.round(s.intensity * 6);
  const key = `${s.id}:${s.type}:${ib}:${s.stage}:${pal.key}:${flip}:${tb}`;
  let o = stCache.get(key); if (o) return o;
  o = buildStorm(s, pal, flip);
  stCache.set(key, o); if (stCache.size > 24) stCache.delete(stCache.keys().next().value);
  return o;
}
function puff(x, px, py, rr, pal, lightDir = -1) {
  disc(x, px - lightDir * rr * 0.12, py + rr * 0.14, rr, pal.dark);
  disc(x, px, py, rr * 0.9, pal.mid);
  disc(x, px + lightDir * rr * 0.28, py - rr * 0.3, rr * 0.55, pal.lit);
}
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
// Storm clouds: a back layer (anvil) and a front layer (striated updraft base, shelf, wall
// cloud) are procedural density fields shaded from their surface normals; the convective
// towers are painted billow by billow as lit spheres. Everything is posterised into a
// dithered pixel-art ramp built from the current sky lighting.
function buildStorm(s, pal, flip) {
  const r = mulberry(s.seed || s.id * 991);
  const I = s.intensity, type = s.type;
  const W = 440, Hh = 300, base = 214, ground = 300;
  const [cv, x] = canvas(W, Hh);
  const [rain, rx] = canvas(W, Hh);
  const dev = s.stage === 'developing' ? 0.72 : 1;
  const sc = type === 'supercell', sq = type === 'squall', mc = type === 'multicell';
  const towerX = sc ? 300 : sq ? 220 : 240;
  const topY = base - (sc ? 190 : mc ? 150 : sq ? 128 : 138) * (0.55 + 0.45 * I) * dev;
  const so = (s.seed || s.id) % 211;
  const nz = (px, py, f) => texNoise(px * f + so * 3, py * f + so);
  const T = new Float32Array(W * Hh).fill(-9); // tone buffer (-9 = empty)
  const hgtOf = y => clamp((base - y) / (base - topY), 0, 1);
  // shade a density field into the tone buffer using normals from its near-surface band
  const shadeField = (D, extra) => {
    for (let y = 1; y < Hh - 1; y++) for (let px = 1; px < W - 1; px++) {
      const i = y * W + px, v = D[i]; if (v < 0.5) continue;
      const bay = BAYER[(px & 3) + ((y & 3) << 2)] / 16;
      if (v < 0.56 && bay > (v - 0.5) * 16) continue;
      const c = j => Math.min(1, D[j]);
      const gx = c(i + 1) - c(i - 1) + 0.5 * (c(i + 1 - W) - c(i - 1 - W) + c(i + 1 + W) - c(i - 1 + W));
      const gy = c(i + W) - c(i - W) + 0.5 * (c(i + W + 1) - c(i - W + 1) + c(i + W - 1) - c(i - W - 1));
      const gl = Math.hypot(gx, gy) || 1, rim = clamp(gl * 5, 0, 1);
      const lit = (gx / gl) * 0.62 + (gy / gl) * 0.78; // light from the upper left
      T[i] = 0.4 + lit * 0.3 * rim + hgtOf(y) * 0.3 + (nz(px, y, 1.4) - 0.5) * 0.25 + (extra ? extra(px, y) : 0);
    }
  };
  // ---------------- back layer: anvil
  const anvil = s.stage === 'developing' && !sc ? null : sc ? { x0: 4, x1: towerX + 56, y: topY - 6, th0: 30 + 30 * I, th1: 10 } : mc ? { x0: 40, x1: 380, y: topY + 6, th0: 18, th1: 8 } : sq ? { x0: -10, x1: 450, y: topY + 14, th0: 24, th1: 20 } : I > 0.45 ? { x0: towerX - 120, x1: towerX + 30, y: topY + 4, th0: 14, th1: 5 } : null;
  if (anvil) {
    const D = new Float32Array(W * Hh);
    const { x0: ax0, x1: ax1, y: ay, th0, th1 } = anvil;
    for (let px = Math.max(0, ax0 - 24); px < Math.min(W, ax1 + 34); px++) {
      const t = clamp((px - ax0) / (ax1 - ax0), 0, 1);
      const fadeR = 1 - smoothstep(0.96, 1.1, (px - ax0) / (ax1 - ax0));
      const th = lerp(th1, th0, Math.pow(t, 0.7));
      const top = ay - 4 * Math.sin(t * Math.PI) + (1 - t) * 6 - (sc ? 6 * smoothstep(0.8, 1, t) : 0);
      const fadeL = smoothstep(-0.12, 0.08, (px - ax0) / (ax1 - ax0));
      for (let y = Math.max(0, Math.floor(top - 6)); y < Math.min(Hh, top + th + 12); y++) {
        const u = (y - top) / th;
        const mam = I > 0.8 && sc ? Math.max(0, Math.sin(px * 0.3) * Math.sin(y * 0.8)) * 0.15 : 0; // mammatus lumps
        const under = 1 + (nz(px, y, 0.7) - 0.5) * 0.6 + mam;
        const v = (1 - Math.abs(u - 0.5) * 2 + 0.25) * fadeL * fadeR - (1 - fadeR) * 0.4 + (nz(px, y, 1.1) - 0.5) * 0.5 + (nz(px, y, 2.6) - 0.5) * 0.2 - (u > under ? 1 : 0);
        D[y * W + px] = v;
      }
    }
    shadeField(D, () => 0.05);
  }
  // ---------------- towers: billows painted as lit spheres
  const towers = [];
  if (sc) towers.push({ x: towerX, top: topY, w0: 54, w1: 72 });
  else if (mc) { const n = 3 + Math.floor(r() * 2); for (let i = 0; i < n; i++) towers.push({ x: 110 + i * (240 / (n - 1)) + (r() - 0.5) * 20, top: topY + (i === 1 ? 0 : 20 + r() * 40), w0: 30 + r() * 10, w1: 40 + r() * 10 }); }
  else if (sq) { for (let i = 0; i < 9; i++) towers.push({ x: 20 + i * 50 + (r() - 0.5) * 16, top: topY + 20 + r() * 30, w0: 26, w1: 34 + r() * 8 }); }
  else towers.push({ x: towerX, top: topY, w0: 30 + I * 10, w1: 38 + I * 14 });
  const puffs = [];
  for (const t of towers) {
    for (let y = base - 6; y > t.top + t.w1 * 0.45; y -= t.w0 * 0.36) {
      const f = clamp((base - y) / (base - t.top), 0, 1), hw = lerp(t.w0, t.w1, f);
      const n = 3 + (r() < 0.5 ? 1 : 0);
      for (let k = 0; k < n; k++) puffs.push([t.x + (k / (n - 1) - 0.5) * hw * 1.2 + (r() - 0.5) * hw * 0.25, y + (r() - 0.5) * 10, hw * (0.38 + r() * 0.22)]);
    }
    // cauliflower crown
    const cr = t.w1;
    puffs.push([t.x - cr * 0.5, t.top + cr * 0.62, cr * 0.42], [t.x + cr * 0.5, t.top + cr * 0.58, cr * 0.44], [t.x + (r() - 0.5) * 8, t.top + cr * 0.4, cr * 0.48]);
    for (let k = 0; k < 4; k++) puffs.push([t.x + (k - 1.5) * cr * 0.34, t.top + cr * (0.18 + r() * 0.12), cr * (0.2 + r() * 0.1)]);
  }
  // paint from the top down so lower billows overlap the ones above them
  puffs.sort((a, b) => a[1] - b[1]);
  for (const [cx, cy, rad] of puffs) {
    const pv = (r() - 0.5) * 0.12;
    const x0 = Math.max(0, Math.floor(cx - rad - 3)), x1 = Math.min(W - 1, Math.ceil(cx + rad + 3));
    const y0 = Math.max(0, Math.floor(cy - rad - 3)), y1 = Math.min(base + 1, Math.ceil(cy + rad + 3));
    for (let y = y0; y < y1; y++) for (let px = x0; px <= x1; px++) {
      const dx = (px - cx) / rad, dy = (y - cy) / rad;
      const rr = Math.hypot(dx, dy) - (nz(px, y, 1.6) - 0.5) * 0.35;
      if (rr > 1) continue;
      const bay = BAYER[(px & 3) + ((y & 3) << 2)] / 16;
      if (rr > 0.93 && bay > (1 - rr) * 14) continue;
      const nzv = Math.sqrt(Math.max(0, 1 - rr * rr));
      const lit = -dx * 0.5 - dy * 0.62 + nzv * 0.6; // sphere normal · light
      T[y * W + px] = 0.12 + lit * 0.4 + hgtOf(y) * 0.38 + clamp((towerX - px) / 200, -0.5, 0.5) * 0.22 + pv - (rr > 0.86 ? 0.06 : 0);
    }
  }
  // ---------------- front layer: striated updraft base, shelf cloud, wall cloud, inflow tail
  const F = new Float32Array(W * Hh);
  let front = false;
  if (sc && s.stage !== 'developing') {
    front = true;
    for (let y = base - 74; y < base; y++) {
      const f = (base - y) / 74, hw = lerp(150, 62, Math.pow(f, 0.75));
      for (let px = Math.max(0, Math.floor(towerX - 20 - hw - 24)); px < Math.min(W, towerX - 20 + hw + 24); px++) F[y * W + px] = 1.05 - Math.abs(px - (towerX - 20)) / hw + (nz(px, y * 2, 0.5) - 0.5) * 0.45 - (f > 0.8 ? (f - 0.8) * 3 : 0);
    }
  }
  if (sq) {
    front = true;
    for (let y = base - 46; y < base + 16; y++) for (let px = 0; px < W; px++) {
      const lead = 16 + (y - (base - 46)) * 0.9 + Math.sin(px * 0.02) * 6;
      F[y * W + px] = clamp((px - lead) / 30, -1, 1) + 0.3 + (nz(px, y, 0.8) - 0.5) * 0.45 - (y > base ? (y - base) / 14 + (px > 120 ? 1 : 0) : 0);
    }
  }
  const wx = towerX + 18, wallDepth = sc ? (I > 0.7 ? 30 : 16) : 0;
  if (wallDepth) {
    front = true;
    for (let y = base - 6; y < base + wallDepth + 2; y++) for (let px = wx - 50; px < wx + 50; px++) { const v = 1 - Math.abs(px - wx) / (46 - Math.max(0, y - base) * 0.9) - Math.max(0, y - base) / (wallDepth + 4) * 0.6 + (nz(px, y, 1.4) - 0.5) * 0.4; const i = y * W + px; if (v > F[i]) F[i] = v; }
    if (I > 0.6) for (let px = wx - 150; px < wx - 40; px++) { const t = (wx - 40 - px) / 110; const y0 = base + 2 + t * 4, h = 6 * (1 - t) + 2; for (let y = Math.floor(y0); y < y0 + h; y++) { const v = 0.75 - t * 0.2 + (nz(px, y, 1.6) - 0.5) * 0.6; const i = y * W + px; if (v > F[i]) F[i] = v; } }
  }
  if (front) shadeField(F, (px, y) => (sc && y < base ? Math.sin(y * 0.55 + Math.sin(px * 0.03) * 2) * 0.1 : sq ? Math.sin(y * 0.42) * 0.1 : 0));
  // ---------------- dark, slightly ragged cloud base
  for (let px = 0; px < W; px++) {
    const by = base + (nz(px, 0, 1.5) - 0.5) * 4;
    for (let y = Math.floor(base - 12); y < Hh; y++) {
      const i = y * W + px; if (T[i] === -9) continue;
      const inWall = wallDepth && Math.abs(px - wx) < 50 && y < base + wallDepth + 2;
      if (y > by && !inWall && !(sq && y < base + 16) && !(sc && px < wx - 40 && px > wx - 150 && y < base + 12)) { T[i] = -9; continue; }
      T[i] -= 0.3 * clamp((y - base + 12) / 12, 0, 1);
    }
  }
  // ---------------- posterise
  const rampC = [mix(pal.base, '#000000', 0.3), pal.base, mix(pal.base, pal.dark, 0.5), pal.dark, mix(pal.dark, pal.mid, 0.5), pal.mid, mix(pal.mid, pal.lit, 0.55), pal.lit].map(rgb);
  const N = rampC.length - 1;
  const img = x.createImageData(W, Hh), d8 = img.data;
  for (let i = 0; i < T.length; i++) {
    const tone = T[i]; if (tone === -9) continue;
    const px = i % W, y = (i / W) | 0;
    const lv = clamp(Math.floor(tone * N + BAYER[(px & 3) + ((y & 3) << 2)] / 16 - 0.25), 0, N), c = rampC[lv], o = i * 4;
    d8[o] = c[0]; d8[o + 1] = c[1]; d8[o + 2] = c[2]; d8[o + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  // ---------------- precipitation shafts (soft, streaked, fading near the ground)
  if (s.stage !== 'developing' || I > 0.3) {
    const rx0 = sc ? 70 : sq ? 40 : towerX - 80, rx1 = sc ? wx - 52 : sq ? 430 : towerX + 30;
    const rimg = rx.createImageData(W, Hh), r8 = rimg.data;
    const rc = rgb(mix(pal.dark, pal.base, 0.35)), hc = rgb(mix(pal.mid, '#8ab8a8', 0.5));
    for (let px = Math.max(0, rx0 - 20); px < Math.min(W, rx1 + 20); px++) {
      const edge = clamp(Math.min((px - rx0) / 34, (rx1 - px) / 34), 0, 1);
      for (let y = base - 4; y < ground; y++) {
        const slant = px + (y - base) * 0.35;
        const streak = 0.55 + 0.45 * texNoise(slant * 0.8, y * 0.05 + so);
        const fadeG = 1 - smoothstep(ground - 30, ground, y) * 0.35;
        const a = edge * streak * fadeG * (0.35 + 0.6 * I);
        const hk = sc && I > 0.75 ? clamp(1 - Math.abs(px - (rx1 - 40)) / 30, 0, 1) * 0.45 : 0;
        const o = (y * W + px) * 4;
        r8[o] = lerp(rc[0], hc[0], hk); r8[o + 1] = lerp(rc[1], hc[1], hk); r8[o + 2] = lerp(rc[2], hc[2], hk); r8[o + 3] = Math.round(clamp(a, 0, 0.92) * 255);
      }
    }
    rx.putImageData(rimg, 0, 0);
  }
  const out = { cv, rain, w: W, h: Hh, base, ground, towerX, wallX: towerX + 18 };
  if (flip) {
    const [f, fx] = canvas(W, Hh); fx.translate(W, 0); fx.scale(-1, 1); fx.drawImage(cv, 0, 0);
    const [fr, frx] = canvas(W, Hh); frx.translate(W, 0); frx.scale(-1, 1); frx.drawImage(rain, 0, 0);
    out.cv = f; out.rain = fr; out.towerX = W - out.towerX; out.wallX = W - out.wallX;
  }
  return out;
}

// Overcast deck texture (tileable horizontally)
const ocCache = new Map();
export function overcast(pal, rough = 0.5) {
  const key = pal.key + rough.toFixed(1);
  let c = ocCache.get(key); if (c) return c;
  const W = 512, Hh = 150;
  const [cv, x] = canvas(W, Hh);
  const r = mulberry(Math.round(rough * 100) + 7);
  // dark deck body with a dithered vertical gradient
  const top = mix(pal.base, pal.dark, 0.25), low = mix(pal.dark, pal.mid, 0.25);
  for (let y = 0; y < 96; y++) for (let xx = 0; xx < W; xx++) {
    const n = texNoise(xx * 0.6, y * 1.6) - 0.5;
    const t = y / 96 + n * 0.35 + ((xx + y) % 2 ? 0.04 : -0.04);
    P(x, xx, y, t < 0.35 ? top : t < 0.7 ? mix(top, low, 0.5) : low);
  }
  // rounded billows along the underside (wrapping horizontally so the texture tiles)
  const puffs = [];
  for (let i = 0; i < 46; i++) puffs.push([r() * W, 84 + r() * 26 * rough + r() * 10, 9 + r() * 16]);
  puffs.sort((a, b) => a[1] - b[1]);
  for (const [px, py, rr] of puffs) for (const off of [-W, 0, W]) {
    const cx = px + off; if (cx < -rr || cx > W + rr) continue;
    for (let y = Math.floor(py - rr); y <= py + rr; y++) for (let xx = Math.floor(cx - rr); xx <= cx + rr; xx++) {
      if (xx < 0 || xx >= W || y < 0 || y >= Hh) continue;
      const dx = (xx - cx) / rr, dy = (y - py) / rr, d = dx * dx + dy * dy;
      if (d > 1) continue;
      const sh = dy * 0.7 - dx * 0.2 + (texNoise(xx * 1.4, y * 1.4) - 0.5) * 0.6;
      P(x, xx, y, sh > 0.45 ? pal.base : sh > 0.05 ? mix(pal.base, pal.dark, 0.55) : sh > -0.4 ? pal.dark : mix(pal.dark, pal.mid, 0.45));
    }
  }
  // ragged scud fringe
  for (let xx = 0; xx < W; xx++) { const L = 100 + Math.floor(texNoise(xx * 0.9, 3) * 30 * rough); for (let y = L; y < L + 4; y++) if ((xx * 7 + y * 3) % 5 < 2) P(x, xx, y, pal.base); }
  c = cv; ocCache.set(key, c); if (ocCache.size > 8) ocCache.delete(ocCache.keys().next().value);
  return c;
}

// ---------------------------------------------------------------- tornado
// x: ground contact (screen), topY: cloud base, groundY: ground line, s: pixel scale factor
export function drawTornado(ctx, x, topY, groundY, s, T, t, pal, flash = 0) {
  const ef = T.ef, str = clamp(T.strength, 0, 1);
  if (str <= 0.02) return;
  const shapeW = ef >= 4 ? 'wedge' : ef >= 2 ? 'cone' : 'rope';
  const H0 = groundY - topY;
  if (H0 < 4) return;
  const topW = (26 + ef * 9) * s, botW = (shapeW === 'wedge' ? 22 + ef * 10 : shapeW === 'cone' ? 4 + ef * 2 : 2) * s;
  const condense = clamp(str * 1.25, 0, 1); // how far the condensation funnel reaches down
  const body = mix(pal.dark, pal.base, 0.35), shadow = mix(pal.base, '#000000', 0.25), lite = mix(pal.dark, pal.mid, 0.55);
  const reachY = topY + H0 * condense;
  const lean = Math.sin(T.age * 0.3 + 1);
  for (let y = Math.floor(topY); y < groundY; y++) {
    const f = (y - topY) / H0;
    const wob = Math.sin(t * 2.2 + f * 5 + T.age) * (shapeW === 'rope' ? 14 : 4) * s * f + Math.sin(t * 5 + f * 13) * s;
    const bend = (shapeW === 'rope' ? 26 : 8) * s * (f * f - f) * lean; // gentle S-curve
    const w = Math.max(1, lerp(topW, botW, Math.pow(f, shapeW === 'wedge' ? 0.8 : 0.42)));
    const cx = x + wob + bend;
    if (y > reachY) { // dusty debris whirl below the visible funnel
      ctx.globalAlpha = 0.5 * str; R(ctx, cx - w * 0.5, y, Math.max(1, w), 1, '#5a4c3e'); ctx.globalAlpha = 1; continue;
    }
    R(ctx, cx - w / 2, y, w, 1, body);
    R(ctx, cx + w * 0.18, y, Math.max(1, w * 0.32), 1, shadow); // shaded side
    R(ctx, cx - w / 2, y, Math.max(1, w * 0.14), 1, lite); // lit edge
    const ph = ((y * 0.5 - t * 40) % 9 + 9) % 9; // rotating striations
    if (ph < 1.2 && w > 3) R(ctx, cx - w * 0.3 + ((y * 5) % Math.max(1, Math.round(w * 0.5))), y, Math.max(1, w * 0.2), 1, lite);
  }
  // ground debris cloud: dithered, swirling, darker at the core
  const dc = (14 + ef * 12) * s * str;
  for (let i = 0; i < 70; i++) {
    const a = t * 3.2 + i * 0.9, rr = dc * (0.15 + ((i * 37) % 100) / 100);
    const dx = Math.cos(a) * rr * 1.2, dy = -Math.abs(Math.sin(a * 0.7 + i)) * rr * 0.75;
    const sz = Math.max(1, Math.round((2 + (i % 3)) * s));
    ctx.globalAlpha = (0.35 + 0.4 * (1 - rr / dc)) * str;
    R(ctx, x + dx, groundY + dy - 1, sz, sz, i % 4 === 0 ? '#2e2620' : i % 2 ? '#6a5a48' : '#4a3e32');
  }
  ctx.globalAlpha = 1;
  void flash;
}

// ---------------------------------------------------------------- precipitation particles
export class Precip {
  constructor() { this.drops = []; this.splash = []; this.flakes = []; this.hail = []; }
  update(dt, W, H, roadY, o) {
    const target = Math.round(o.rain * 520), ft = Math.round(o.snow * 380), ht = Math.round(o.hail * 60);
    while (this.drops.length < target) this.drops.push({ x: Math.random() * W, y: Math.random() * H, l: 4 + Math.random() * 7, v: 360 + Math.random() * 180, z: Math.random() });
    if (this.drops.length > target) this.drops.length = target;
    while (this.flakes.length < ft) this.flakes.push({ x: Math.random() * W, y: Math.random() * H, v: 20 + Math.random() * 40, z: Math.random(), ph: Math.random() * 6 });
    if (this.flakes.length > ft) this.flakes.length = ft;
    while (this.hail.length < ht) this.hail.push({ x: Math.random() * W, y: -Math.random() * H, vy: 300 + Math.random() * 200, vx: 0, b: 0 });
    if (this.hail.length > ht) this.hail.length = ht;
    const wx = o.windX; // screen-x drift (px/s)
    for (const d of this.drops) {
      d.y += d.v * dt * (0.6 + d.z * 0.6); d.x += wx * dt * (0.5 + d.z);
      if (d.y > H || (d.z > 0.4 && d.y > roadY + (d.z - 0.4) * 50)) {
        if (d.z > 0.4 && o.rain > 0.2 && Math.random() < 0.6) this.splash.push({ x: d.x, y: d.y, t: 0 });
        d.y = -10 - Math.random() * 40; d.x = Math.random() * (W + 200) - 100;
      }
      if (d.x < -60) d.x += W + 120; else if (d.x > W + 60) d.x -= W + 120;
    }
    for (const f of this.flakes) { f.y += f.v * dt; f.ph += dt * 2; f.x += (wx * 0.8 + Math.sin(f.ph) * 15) * dt * (0.5 + f.z); if (f.y > H) { f.y = -5; f.x = Math.random() * W; } if (f.x < -10) f.x += W + 20; else if (f.x > W + 10) f.x -= W + 20; }
    for (const h of this.hail) { h.y += h.vy * dt; h.x += (h.vx + wx * 0.3) * dt; if (h.y > roadY + 10 && h.b < 1) { h.vy = -h.vy * 0.35; h.vx = (Math.random() - 0.5) * 80; h.b++; h.y = roadY + 10; o.onHail && o.onHail(); } else if (h.b >= 1) h.vy += 900 * dt; if (h.y > H || h.b > 1 && h.y > roadY + 30) { h.y = -10 - Math.random() * 100; h.x = Math.random() * W; h.vy = 300 + Math.random() * 200; h.vx = 0; h.b = 0; } }
    for (const s of this.splash) s.t += dt;
    this.splash = this.splash.filter(s => s.t < 0.12).slice(-120);
  }
  draw(ctx, o) {
    const col = o.night ? 'rgba(150,170,210,0.42)' : 'rgba(205,215,230,0.5)';
    ctx.strokeStyle = col; ctx.lineWidth = 1;
    const sl = o.windX / 400;
    ctx.beginPath();
    for (const d of this.drops) { const l = d.l * (0.6 + d.z * 0.7); ctx.moveTo(Math.round(d.x), Math.round(d.y)); ctx.lineTo(Math.round(d.x + sl * l * 3), Math.round(d.y + l)); }
    ctx.stroke();
    ctx.fillStyle = col;
    for (const s of this.splash) { ctx.fillRect(Math.round(s.x - 1), Math.round(s.y), 1, 1); ctx.fillRect(Math.round(s.x + 1), Math.round(s.y - 1), 1, 1); }
    ctx.fillStyle = o.night ? '#b8c4dc' : '#f4f8ff';
    for (const f of this.flakes) { const sz = f.z > 0.75 ? 2 : 1; ctx.fillRect(Math.round(f.x), Math.round(f.y), sz, sz); }
    ctx.fillStyle = '#e8f0f4';
    for (const h of this.hail) ctx.fillRect(Math.round(h.x), Math.round(h.y), 2, 2);
  }
}

// ---------------------------------------------------------------- lightning
export function makeBolt(x0, y0, x1, y1, seed) {
  const r = mulberry(seed);
  const segs = [];
  const walk = (ax, ay, bx, by, depth, wid) => {
    const n = Math.max(4, Math.round(Math.hypot(bx - ax, by - ay) / 9));
    let px = ax, py = ay;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const nx = lerp(ax, bx, t) + (i < n ? (r() - 0.5) * 18 * (1 - depth * 0.3) : 0), ny = lerp(ay, by, t) + (i < n ? (r() - 0.5) * 4 : 0);
      segs.push([px, py, nx, ny, wid]);
      if (depth < 2 && r() < 0.18) walk(nx, ny, nx + (r() - 0.5) * 80, ny + 20 + r() * 50, depth + 1, Math.max(1, wid - 1));
      px = nx; py = ny;
    }
  };
  walk(x0, y0, x1, y1, 0, 2);
  return segs;
}
export function drawBolt(ctx, segs, a) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = `rgba(150,170,255,${0.35 * a})`; ctx.lineWidth = 5; ctx.beginPath();
  for (const [x0, y0, x1, y1] of segs) { ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); }
  ctx.stroke();
  ctx.restore();
  for (const [x0, y0, x1, y1, w] of segs) { ctx.globalAlpha = a; line(ctx, x0, y0, x1, y1, '#f4f6ff'); if (w > 1) line(ctx, x0 + 1, y0, x1 + 1, y1, '#dfe6ff'); }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- radar thumbnail scene
export function renderStormThumb(cv, s) {
  const x = cv.getContext('2d'); x.imageSmoothingEnabled = false;
  const W = cv.width, Hh = cv.height, HZ = Math.round(Hh * 0.72);
  const L = lighting(18.6, 0.6, s.type === 'supercell' ? 0.35 : 0.55, 0.2);
  drawSky(x, W, HZ, L, 0, W * 0.15);
  const pal = cloudPalette(L);
  if (['supercell', 'thunderstorm', 'multicell', 'squall'].includes(s.type)) {
    const sp = stormSprite({ ...s, tornado: s.tornado }, pal, false);
    const k = Math.min(W / sp.w * 1.05, (HZ + 6) / sp.base * 0.95);
    x.imageSmoothingEnabled = true;
    const dx = W / 2 - sp.w * k * 0.55, dy = HZ - sp.base * k;
    x.drawImage(sp.rain, dx, dy, sp.w * k, sp.h * k);
    x.drawImage(sp.cv, dx, dy, sp.w * k, sp.h * k);
    x.imageSmoothingEnabled = false;
    if (s.tornado) drawTornado(x, dx + sp.wallX * k, HZ - 2 - (sp.base - sp.base) * k - 14 * k * 2 + 2, HZ + 2, k * 1.4, { ...s.tornado, strength: 1 }, 1, pal);
  } else {
    const oc = overcast(pal, 0.7);
    x.drawImage(oc, 0, 0, W, Hh * 0.6);
    if (s.type === 'hurricane' || s.type === 'tropical' || s.type === 'rain') { x.globalAlpha = 0.5; for (let i = 0; i < 160; i++) { const px = (i * 37) % W, py = (i * 53) % Hh; line(x, px, py, px - 3, py + 7, '#c8d0dc'); } x.globalAlpha = 1; }
    if (s.type === 'blizzard' || s.type === 'snow') { x.globalAlpha = 0.7; x.fillStyle = '#e8eef6'; x.fillRect(0, 0, W, Hh); x.globalAlpha = 1; for (let i = 0; i < 220; i++) P(x, (i * 37) % W, (i * 71) % Hh, '#ffffff'); }
    if (s.type === 'fog') { x.globalAlpha = 0.75; x.fillStyle = '#c8ccd2'; x.fillRect(0, 0, W, Hh); x.globalAlpha = 1; }
    if (s.type === 'heat') { x.globalAlpha = 0.4; x.fillStyle = '#f0c070'; x.fillRect(0, 0, W, Hh); x.globalAlpha = 1; }
  }
  // ground
  const g = x.createLinearGradient(0, HZ, 0, Hh); g.addColorStop(0, '#3a4a2a'); g.addColorStop(1, '#1a2414');
  x.fillStyle = g; x.fillRect(0, HZ, W, Hh - HZ);
  for (let i = 0; i < W; i += 4) { x.fillStyle = i % 8 ? '#4a5a32' : '#2a3a1e'; x.fillRect(i, HZ + 2 + (i % 3), 2, 1); }
  for (let i = 0; i < 4; i++) { const px = 20 + i * 60; R(x, px, HZ - 8, 1, 10, '#2a2018'); }
}
export { rgba };
