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
// Soft horizontal profile used to paint one row of a funnel or rain veil: a rounded
// column, lit on the left (backlit gap behind it), shaded on the right, feathered edges.
const stripCache = new Map();
function profileStrip(core, lite, shade, soft, alpha = 1) {
  const key = core + lite + shade + soft + alpha;
  let c = stripCache.get(key);
  if (c) return c;
  const [cv, x] = canvas(48, 1), img = x.createImageData(48, 1);
  const A = rgb(core), B = rgb(lite), C = rgb(shade);
  for (let i = 0; i < 48; i++) {
    const u = (i + 0.5) / 24 - 1, au = Math.abs(u);
    const a = clamp((1 - au) / soft, 0, 1);
    const k = u < 0 ? clamp(-u * 1.2 - 0.25, 0, 1) * 0.8 : 0, d = u > 0 ? clamp(u * 1.1 - 0.1, 0, 1) * 0.9 : 0;
    for (let ch = 0; ch < 3; ch++) img.data[i * 4 + ch] = A[ch] + (B[ch] - A[ch]) * k + (C[ch] - A[ch]) * d;
    img.data[i * 4 + 3] = Math.round(255 * alpha * a * a * (3 - 2 * a));
  }
  x.putImageData(img, 0, 0);
  stripCache.set(key, cv); if (stripCache.size > 64) stripCache.delete(stripCache.keys().next().value);
  return cv;
}
function softBlob(ctx, x, y, rx, ry, col, a0, a1 = 0) {
  if (rx < 1 || ry < 0.5) return;
  ctx.save(); ctx.translate(x, y); ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, rgba(col, a0)); g.addColorStop(0.55, rgba(col, a0 * 0.75 + a1 * 0.25)); g.addColorStop(1, rgba(col, a1));
  ctx.fillStyle = g; ctx.fillRect(-rx, -rx, rx * 2, rx * 2); ctx.restore();
}

// Rain-wrapped tornado with a churning debris cloud, after a real wedge photographed under a
// supercell: dark funnel, feathered rain-veiled edges, helical striations, lofted debris.
// x: ground contact (screen), topY: cloud base, groundY: ground line, s: pixel scale factor.
// opts.wall draws the lowered wall cloud it hangs from; opts.light (0-1) is daylight.
export function drawTornado(ctx, x, topY, groundY, s, T, t, pal, flash = 0, opts = {}) {
  const str = clamp(T.strength, 0, 1.15);
  if (str <= 0.02) return;
  const H0 = groundY - topY;
  if (H0 < 4) return;
  const ef = T.ef, wKm = T.width ?? (0.15 + ef * 0.25);
  const rope = clamp(T.rope ?? (ef <= 1 ? 0.5 : 0), 0, 1);
  const wedge = clamp((wKm - 0.25) / 0.8, 0, 1) * (1 - rope);
  const light = opts.light ?? 1;
  const topW = (22 + 62 * wedge + 12 * clamp(wKm, 0, 1)) * s * (1 - rope * 0.5);
  const botW = Math.max(1.5 * s, topW * lerp(0.07, 0.58, wedge) * (0.6 + 0.4 * clamp(str, 0, 1)) * (1 - rope * 0.6));
  const condense = clamp(0.25 + str * 0.95 - rope * 0.15, 0.2, 1); // condensation funnel reach
  const reachY = topY + H0 * condense;
  // colours: dark blue-grey funnel, a little lighter than the base; silhouetted by lightning
  const sil = clamp(flash * 1.6, 0, 0.85);
  const core = mix(mix(pal.dark, pal.base, 0.75), '#0c0c14', 0.15 + sil * 0.8);
  const lite = mix(mix(pal.dark, pal.mid, 0.38 * light + 0.1), '#14141e', sil);
  const shade = mix(pal.base, '#06060a', 0.35 + sil * 0.5);
  const veilC = mix(mix(pal.dark, pal.mid, 0.35), '#2a2a36', sil);
  const dust = mix(mix('#3e3832', pal.base, 0.4), '#101014', sil);
  const lean = Math.sin(T.age * 0.3 + 1), wrap = clamp(0.35 + wedge * 0.55 + (opts.rain || 0) * 0.3, 0, 0.9);
  const cxAt = f => x + Math.sin(t * 1.6 + f * 4.5 + T.age) * (3 + rope * 12) * s * f + Math.sin(t * 4 + f * 11) * 0.6 * s * (1 - wedge * 0.7)
    + (8 + rope * 30) * s * (f * f - f) * lean;
  const wAt = f => {
    const base = botW + (topW - botW) * Math.pow(1 - f, lerp(2.4, 1.5, wedge)); // concave flare into the base
    return Math.max(1, base * (1 + (texNoise(f * 40, t * 1.5 + 7) - 0.5) * 0.14)); // ragged, rain-torn edges
  };
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  // backlit gap behind and beside the tornado (bright sky under the base), daylight only
  if (light > 0.1 && opts.backlight !== false) {
    ctx.globalCompositeOperation = 'screen';
    const bl = opts.backlight === 'soft' ? 0.5 : 1;
    softBlob(ctx, x, groundY - H0 * 0.38, topW * 1.3 + 40 * s, H0 * 0.62 + 6 * s, '#a8a4b0', 0.42 * light * bl, 0); // rain-lit veil behind the funnel
    softBlob(ctx, x + (botW * 0.5 + 40 * s), groundY - H0 * 0.16, H0 * 0.7 + 34 * s, H0 * 0.3 + 8 * s, '#d0c8bc', 0.38 * light * bl, 0); // bright gap under the base
    ctx.globalCompositeOperation = 'source-over';
  }
  const veil = profileStrip(veilC, veilC, shade, 0.9, 1);
  const body = profileStrip(core, lite, shade, lerp(0.3, 0.45, wedge), 1);
  const faint = profileStrip(dust, dust, shade, 0.9, 1);
  const y0 = Math.floor(topY), y1 = Math.ceil(groundY);
  // rain wrapping: a wider translucent veil, thicker toward the ground on the rain side
  for (let y = y0; y < y1; y++) {
    const f = (y - topY) / H0, w = wAt(f), cx = cxAt(f);
    const vw = w * (1.35 + wrap * 0.9) + 10 * s * wrap;
    ctx.globalAlpha = wrap * 0.32 * (0.6 + 0.4 * f) * smooth01(f / 0.1);
    ctx.drawImage(veil, cx - vw * 0.5 + w * 0.12 * wrap, y, vw, 1);
  }
  // funnel body
  for (let y = y0; y < y1; y++) {
    const f = (y - topY) / H0, w = wAt(f), cx = cxAt(f);
    if (y > reachY) { // vortex below the visible funnel: thin dust whirl
      ctx.globalAlpha = 0.28 * clamp(str, 0, 1) * (0.5 + 0.5 * (y - reachY) / Math.max(1, y1 - reachY));
      ctx.drawImage(faint, cx - w * 0.5, y, w, 1);
      continue;
    }
    const tip = clamp((reachY - y) / (H0 * 0.12 + 2), 0, 1); // the condensation tip tapers and fades
    ctx.globalAlpha = (0.97 - f * 0.12) * (0.35 + 0.65 * tip) * (opts.wall ? 0.3 + 0.7 * smooth01(f / 0.07) : 1);
    const ww = w * (0.55 + 0.45 * tip);
    ctx.drawImage(body, cx - ww * 0.5, y, ww, 1);
  }
  // helical striations sliding across the face: the visible sign of rotation
  const n = Math.max(3, Math.round(topW / (5 * s)));
  const spin = 2.2 + 5 * (1 - wedge);
  for (let y = y0; y < Math.min(y1, reachY); y += 1) {
    const f = (y - topY) / H0, w = wAt(f), cx = cxAt(f);
    if (w < 3) continue;
    for (let k = 0; k < n; k++) {
      const hk = hashF(k * 5.3 + 2);
      const ang = -t * spin * (0.8 + hk * 0.4) + k * TAU / n + hk * 1.7 + (y - topY) / (6 * s + 2) * (0.6 + hk * 0.6);
      const c = Math.cos(ang); if (c < 0.15) continue; // only the near face
      const u = Math.sin(ang);
      ctx.globalAlpha = 0.13 * c * (1 - Math.abs(u)) * (0.4 + texNoise(k * 9 + y * 0.05, y * 0.11) * 0.9);
      ctx.fillStyle = k % 2 ? lite : shade;
      ctx.fillRect(cx + u * w * 0.42 - s * 0.6, y, Math.max(1, w * 0.06 + s * 0.4), 1);
    }
  }
  // churning debris cloud at the base
  ctx.globalAlpha = 1;
  const gx = cxAt(1), str1 = clamp(str, 0, 1);
  const dr = (botW * 0.65 + (14 + ef * 6) * s) * (0.45 + 0.55 * str1);
  if (dr > 2) {
    for (let i = 0; i < 6; i++) {
      const a = t * 0.9 + i * 1.7, ox = Math.cos(a) * dr * 0.35, oy = Math.abs(Math.sin(a * 0.8 + i)) * dr * 0.18;
      softBlob(ctx, gx + ox, groundY - dr * 0.3 - oy * 1.6, dr * (0.5 + (i % 3) * 0.16), dr * 0.42, i % 2 ? dust : mix(dust, veilC, 0.5), 0.5 * str1, 0);
    }
    softBlob(ctx, gx, groundY - dr * 0.75, dr * 0.55, dr * 0.6, mix(dust, veilC, 0.4), 0.35 * str1, 0); // sheath climbing the funnel
    softBlob(ctx, gx, groundY - 1, dr * 1.3, dr * 0.2, mix(dust, '#000000', 0.3), 0.55 * str1, 0);
  }
  // debris specks: orbiting, lofted up the funnel, flung outward
  ctx.globalAlpha = 1;
  const np = Math.round((50 + ef * 45) * clamp(str, 0.25, 1) * Math.min(1.6, s));
  for (let i = 0; i < np; i++) {
    const h1 = hashF(i * 3.1), h2 = hashF(i * 7.7 + 1), h3 = hashF(i * 1.3 + 5), h4 = hashF(i * 9.1 + 2);
    const life = (t * (0.18 + h4 * 0.25) + h3) % 1; // each speck rises, then is flung out and falls
    const lofted = h2 > 0.82;
    const hy = lofted ? life * H0 * (0.35 + h1 * 0.4) : Math.sin(life * Math.PI) * dr * (0.6 + h1 * 1.2);
    const fH = clamp(1 - hy / H0, 0, 1);
    const rad = lofted ? wAt(fH) * (0.55 + h4 * 0.5) + life * 14 * s : dr * (0.35 + h1 * 0.9) + life * dr * 0.5;
    const ang = t * (3.2 / (0.6 + h1)) + h3 * TAU;
    const front = Math.sin(ang);
    const px = (lofted ? cxAt(fH) : gx) + Math.cos(ang) * rad, py = groundY - hy - front * rad * 0.12;
    const sz = Math.max(1, Math.round((h4 > 0.85 ? 2 : 1) * Math.min(2, s)));
    ctx.globalAlpha = clamp((front > 0 ? 0.85 : 0.4) * str1 * (lofted ? 1 - life * 0.6 : 1), 0, 1);
    ctx.fillStyle = h4 > 0.6 ? '#141210' : h4 > 0.3 ? '#2c2620' : '#3e362e';
    ctx.fillRect(Math.round(px), Math.round(py), sz, h4 > 0.93 ? 1 : sz);
  }
  ctx.globalAlpha = 1;
  if (opts.wall) drawWallCloud(ctx, cxAt(0), topY, topW, s, t, pal, flash);
  ctx.restore();
}
const shaftCache = new Map();
function shaftSprite(col) { // 2D-feathered precipitation shaft with vertical streaks
  let c = shaftCache.get(col); if (c) return c;
  const [cv, x] = canvas(32, 64), img = x.createImageData(32, 64), C = rgb(col);
  for (let yy = 0; yy < 64; yy++) for (let xx = 0; xx < 32; xx++) {
    const u = Math.abs(xx - 15.5) / 16, h = Math.max(0, 1 - u * u * 1.6) ** 1.5, v = yy / 63;
    const streak = 0.65 + 0.35 * texNoise(xx * 1.7, yy * 0.08);
    const a = h * streak * (0.9 - v * 0.55) * Math.min(1, yy / 4);
    const o = (yy * 32 + xx) * 4; img.data[o] = C[0]; img.data[o + 1] = C[1]; img.data[o + 2] = C[2]; img.data[o + 3] = Math.round(clamp(a, 0, 1) * 200);
  }
  x.putImageData(img, 0, 0); shaftCache.set(col, cv); if (shaftCache.size > 24) shaftCache.delete(shaftCache.keys().next().value);
  return cv;
}
function smooth01(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }
function hashF(n) { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); }

// Lowered, rotating wall cloud under the updraft base; the tornado descends from it.
export function drawWallCloud(ctx, x, y, topW, s, t, pal, flash = 0) {
  const w = topW * 1.9 + 34 * s, h = 10 * s + topW * 0.22;
  const c = mix(pal.base, '#0a0a12', 0.2 + clamp(flash, 0, 1) * 0.4), c2 = mix(pal.dark, pal.base, 0.6);
  ctx.save(); ctx.imageSmoothingEnabled = true;
  for (let i = 0; i < 7; i++) { const hx = hashF(i * 4.1 + 3); softBlob(ctx, x + (hx - 0.5) * w * 0.8, y - h * (0.2 + hashF(i * 2.7) * 0.6), w * (0.3 + hx * 0.25), h * (0.6 + hashF(i) * 0.5), i % 3 ? c : c2, 0.8, 0); }
  // ragged, rotating lower edge: scud tags circling the funnel
  for (let i = 0; i < 14; i++) {
    const a = t * 0.6 + i * TAU / 14, cx = x + Math.cos(a) * w * 0.42, front = Math.sin(a);
    const rr = (3 + hashF(i * 1.9) * 7) * s;
    softBlob(ctx, cx, y + h * (0.05 + hashF(i * 3.7) * 0.3) + front * h * 0.2, rr * 2.2, rr * 0.8, c, 0.25 + front * 0.2, 0);
  }
  ctx.restore();
}

// The parent supercell seen from underneath or nearby: a broad dark updraft base with a
// rotating striated mesocyclone, the lowered wall cloud, a clear slot carved by the rear
// flank downdraft and the forward-flank rain and hail core alongside.
export function drawSupercellBase(ctx, x, baseY, groundY, sc, t, pal, o = {}) {
  const W = ctx.canvas.width, light = o.light ?? 1, flash = o.flash || 0, side = o.side || 1;
  const rx = 150 * sc + 90, c = mix(pal.base, '#08080e', 0.25), mid = mix(pal.dark, pal.base, 0.5);
  ctx.save(); ctx.imageSmoothingEnabled = true;
  // forward-flank core: soft streaked rain shafts with a whiter hail core, drifting
  const fx = x + side * (rx * 0.75), fw = rx * 0.9, hgt = groundY + 4 - baseY;
  const rc = mix(mix(pal.mid, pal.dark, 0.55), '#ffffff', flash * 0.3);
  const shaft = shaftSprite(rc), hshaft = shaftSprite(mix(pal.mid, '#e8ecf4', 0.6));
  for (let i = 0; i < 7; i++) {
    const sw = fw / 4 + (i % 3) * 10 * sc, sx = fx - fw / 2 + i * fw / 7 + Math.sin(t * 0.4 + i) * 6 * sc - sw / 2;
    ctx.save(); ctx.globalAlpha = 0.45 + 0.25 * Math.sin(i * 2.3 + t * 0.3) ** 2;
    ctx.translate(sx, baseY); ctx.transform(1, 0, -side * 0.12, 1, 0, 0);
    ctx.drawImage(shaft, 0, 0, sw, hgt); ctx.restore();
  }
  ctx.save(); ctx.globalAlpha = 0.5 * (o.hail ?? 0.6); ctx.translate(fx - fw * 0.2, baseY); ctx.transform(1, 0, -side * 0.12, 1, 0, 0);
  ctx.drawImage(hshaft, 0, 0, fw * 0.3, hgt); ctx.restore();
  // clear slot: brighter sky wrapping around the back of the meso (rear flank downdraft)
  if (light > 0.1) { ctx.globalCompositeOperation = 'screen'; softBlob(ctx, x - side * rx * 0.55, baseY + (groundY - baseY) * 0.45, rx * 0.45, (groundY - baseY) * 0.6, '#b8b6b0', 0.25 * light, 0); ctx.globalCompositeOperation = 'source-over'; }
  // broad updraft base, darkest under the meso
  softBlob(ctx, x + side * rx * 0.2, baseY - 22 * sc, rx * 1.3, 36 * sc + 14, c, 0.85, 0);
  for (let i = 0; i < 9; i++) { // lumpy, turbulent underside
    const hx = hashF(i * 3.3 + 1), hy = hashF(i * 7.1 + 4), a = t * 0.05 + i;
    softBlob(ctx, x + (hx - 0.45) * rx * 1.6 + Math.sin(a) * 4 * sc, baseY - (4 + hy * 22) * sc, rx * (0.18 + hy * 0.2), (8 + hx * 8) * sc, i % 3 ? c : mid, 0.75, 0);
  }
  // faint rotating striations around the mesocyclone
  ctx.strokeStyle = mix(pal.mid, pal.dark, 0.5); ctx.lineWidth = Math.max(1, sc * 0.8);
  for (let b = 0; b < 3; b++) {
    ctx.globalAlpha = 0.06 + 0.03 * Math.sin(t * 0.3 + b);
    ctx.beginPath(); ctx.ellipse(x - side * rx * 0.05, baseY - (14 + b * 10) * sc, rx * (0.5 - b * 0.08), (6 + b * 2) * sc, 0, Math.PI * (0.15 + b * 0.05), Math.PI * (0.8 - b * 0.05)); ctx.stroke();
  }
  ctx.restore();
  void W;
}

// ---------------------------------------------------------------- precipitation particles
// Rain in three depth layers (fine distant streaks to long near ones), carried in gusting
// sheets with drifting curtains, crown splashes and spray on the road; hail of mixed size
// that bounces, glints and collects on the asphalt; wind-blown snow.
export class Precip {
  constructor() { this.drops = []; this.splash = []; this.flakes = []; this.hail = []; this.stones = []; this.t = 0; }
  update(dt, W, H, roadY, o) {
    this.t += dt;
    const target = Math.round(o.rain * 760), ft = Math.round(o.snow * 380), ht = Math.round(o.hail * 70);
    const roadTop = roadY - 28, roadBot = roadY + 24;
    while (this.drops.length < target) this.drops.push(this.newDrop(W, H, roadTop, roadBot, true));
    if (this.drops.length > target) this.drops.length = target;
    while (this.flakes.length < ft) this.flakes.push({ x: Math.random() * W, y: Math.random() * H, v: 20 + Math.random() * 40, z: Math.random(), ph: Math.random() * 6 });
    if (this.flakes.length > ft) this.flakes.length = ft;
    const hmax = 1 + (o.hailSize ?? o.hail) * 3;
    while (this.hail.length < ht) this.hail.push(this.newHail(W, H, hmax, roadTop, roadBot, true));
    if (this.hail.length > ht) this.hail.length = ht;
    const wx = o.windX, scroll = o.scroll || 0; // screen-x drift (px/s); ground scroll this frame (px)
    for (const d of this.drops) {
      const sp = d.v * dt; d.y += sp; d.x += wx * dt * (0.45 + d.z * 0.8) - scroll * d.z;
      if (d.y >= d.land) {
        if (d.z > 0.3 && o.rain > 0.12 && Math.random() < 0.75) this.splash.push({ x: d.x, y: d.land, t: 0, k: d.z, ice: false });
        Object.assign(d, this.newDrop(W, H, roadTop, roadBot, false));
      }
      if (d.x < -80) d.x += W + 160; else if (d.x > W + 80) d.x -= W + 160;
    }
    for (const f of this.flakes) { f.y += f.v * dt; f.ph += dt * 2; f.x += (wx * 0.8 + Math.sin(f.ph) * 15) * dt * (0.5 + f.z) - scroll * f.z; if (f.y > H) { f.y = -5; f.x = Math.random() * W; } if (f.x < -10) f.x += W + 20; else if (f.x > W + 10) f.x -= W + 20; }
    for (const h of this.hail) {
      h.vy += 260 * dt; h.y += h.vy * dt; h.x += (h.vx + wx * 0.25) * dt - scroll; h.spin += dt * 12;
      if (h.vy > 0 && h.y >= h.land) {
        if (h.b === 0) { o.onHail && o.onHail(); this.splash.push({ x: h.x, y: h.land, t: 0, k: h.sz / 3, ice: true }); }
        if (h.b < 2 && h.sz > 1) { h.vy = -h.vy * (0.32 - h.b * 0.12); h.vx = (Math.random() - 0.5) * 70; h.b++; h.y = h.land; }
        else { if (this.stones.length < 150) this.stones.push({ x: h.x, y: h.land, sz: h.sz, life: 14 + Math.random() * 10 }); Object.assign(h, this.newHail(W, H, hmax, roadTop, roadBot, false)); }
      }
      if (h.x < -20) h.x += W + 40; else if (h.x > W + 20) h.x -= W + 40;
    }
    for (const st of this.stones) { st.x -= scroll; st.life -= dt * (o.hail > 0.05 ? 0.4 : 1.6); }
    this.stones = this.stones.filter(st => st.life > 0 && st.x > -10 && st.x < W + 10);
    for (const s of this.splash) { s.t += dt; s.x -= scroll; }
    this.splash = this.splash.filter(s => s.t < (s.ice ? 0.09 : 0.16)).slice(-220);
  }
  newDrop(W, H, roadTop, roadBot, anywhere) {
    const z = Math.random();
    // distant drops vanish into the haze above the horizon; near ones reach the road
    const land = z < 0.3 ? 190 + Math.random() * 90 : z < 0.7 ? roadTop + Math.random() * (roadBot - roadTop) * 0.6 : roadTop + 10 + Math.random() * (H - roadTop);
    return { x: Math.random() * (W + 160) - 80, y: anywhere ? Math.random() * land : -10 - Math.random() * 60, z, land, l: 3 + z * 13 + Math.random() * 4, v: 420 + z * 380 + Math.random() * 80 };
  }
  newHail(W, H, hmax, roadTop, roadBot, anywhere) {
    const r = Math.random(), sz = Math.max(1, Math.min(4, Math.round(1 + r * r * (hmax - 1))));
    const land = roadTop + Math.random() * (roadBot - roadTop + 20);
    return { x: Math.random() * W, y: anywhere ? Math.random() * land : -10 - Math.random() * 120, vy: 380 + Math.random() * 160 + sz * 30, vx: 0, b: 0, sz, land, spin: Math.random() * 6 };
  }
  draw(ctx, o) {
    const t = this.t, W = ctx.canvas.width, H = ctx.canvas.height;
    const night = o.night, rain = o.rain ?? 0.5;
    const base = night ? [150, 168, 205] : [200, 210, 226];
    const sl = o.windX / 480;
    // rain curtains: broad translucent sheets drifting with the wind
    if (rain > 0.3) {
      ctx.save();
      const a = (rain - 0.3) * 0.15;
      for (let i = 0; i < 5; i++) {
        const span = W + 400, cx = ((i * 271 + t * (o.windX * 0.6 + 18 * (i % 2 ? 1 : -0.4))) % span + span) % span - 200, w = 70 + (i * 53) % 90;
        const g = ctx.createLinearGradient(cx - w, 0, cx + w, 0);
        const c = `rgba(${base[0]},${base[1]},${base[2]},`;
        g.addColorStop(0, c + '0)'); g.addColorStop(0.5, c + (a * (0.6 + 0.4 * Math.sin(t * 0.7 + i) ** 2)) + ')'); g.addColorStop(1, c + '0)');
        ctx.save(); ctx.transform(1, 0, sl * 3, 1, 0, 0); // shear so the soft edges follow the slant of the rain
        ctx.fillStyle = g; ctx.fillRect(cx - w, 0, w * 2, H); ctx.restore();
      }
      ctx.restore();
    }
    // streaks, bucketed by depth for alpha; gust sheets thin and thicken the rain
    const thr = clamp((1 - rain) * 0.55, 0, 0.5);
    const layers = [[0, 0.3, 0.13], [0.3, 0.7, 0.22], [0.7, 0.93, 0.34], [0.93, 1.01, 0.45]];
    for (const [z0, z1, a] of layers) {
      ctx.strokeStyle = `rgba(${base[0]},${base[1]},${base[2]},${a})`; ctx.lineWidth = z0 >= 0.93 ? 1.5 : 1;
      ctx.beginPath();
      for (const d of this.drops) {
        if (d.z < z0 || d.z >= z1) continue;
        const g = 0.5 + 0.5 * Math.sin(d.x * 0.011 - t * 1.4 + Math.sin(d.x * 0.029 + t * 0.6) * 1.5);
        if (g < thr) continue;
        const l = d.l; ctx.moveTo(d.x, d.y); ctx.lineTo(d.x + sl * l * 3, d.y + l);
      }
      ctx.stroke();
    }
    // splashes: crown of droplets, ripple on the wet road; ice impacts glint
    for (const s of this.splash) {
      const f = s.t / (s.ice ? 0.09 : 0.16), x = Math.round(s.x), y = Math.round(s.y);
      if (s.ice) { ctx.fillStyle = `rgba(255,255,255,${1 - f})`; ctx.fillRect(x - 1, y, 3, 1); ctx.fillRect(x, y - 1, 1, 3); continue; }
      ctx.fillStyle = `rgba(${base[0]},${base[1]},${base[2]},${0.75 * (1 - f)})`;
      const sp = 1 + Math.round(f * 2 * (0.5 + s.k)), up = Math.round(Math.sin(f * Math.PI) * 2 * (0.5 + s.k));
      ctx.fillRect(x - sp, y - up, 1, 1); ctx.fillRect(x + sp, y - up, 1, 1);
      if (f < 0.4) ctx.fillRect(x, y - 1 - up, 1, 1);
      ctx.globalAlpha = 0.35 * (1 - f); ctx.fillRect(x - sp - 1, y + 1, sp * 2 + 3, 1); ctx.globalAlpha = 1;
    }
    // road spray and mist kicked up by heavy rain
    if (rain > 0.35 && o.roadY) {
      const a = (rain - 0.35) * 0.35, c = `rgba(${base[0]},${base[1]},${base[2]},`;
      const g = ctx.createLinearGradient(0, o.roadY - 30, 0, o.roadY + 22);
      g.addColorStop(0, c + '0)'); g.addColorStop(0.6, c + a + ')'); g.addColorStop(1, c + a * 0.4 + ')');
      ctx.fillStyle = g; ctx.fillRect(0, o.roadY - 30, W, 52);
    }
    ctx.fillStyle = night ? '#b8c4dc' : '#f4f8ff';
    for (const f of this.flakes) { const sz = f.z > 0.75 ? 2 : 1; ctx.fillRect(Math.round(f.x), Math.round(f.y), sz, sz); }
    // hailstones lying on the road, then falling and bouncing stones
    for (const st of this.stones) { ctx.globalAlpha = clamp(st.life / 4, 0, 0.9); stone(ctx, st.x, st.y, Math.max(1, st.sz - 1), night, 0); }
    ctx.globalAlpha = 1;
    for (const h of this.hail) {
      if (h.b === 0) { const tl = Math.round(h.vy * 0.014); ctx.fillStyle = night ? 'rgba(200,210,230,0.3)' : 'rgba(235,240,248,0.38)'; ctx.fillRect(Math.round(h.x + h.sz / 2 - 0.5), Math.round(h.y - tl), Math.max(1, h.sz - 1), tl); } // motion blur: hail falls fast
      stone(ctx, h.x, h.y, h.sz, night, h.spin);
    }
  }
}
function stone(ctx, x, y, sz, night, spin) {
  x = Math.round(x); y = Math.round(y);
  const hi = night ? '#d6deec' : '#ffffff', mid = night ? '#a8b4c8' : '#dfe8f0', lo = night ? '#5e6a80' : '#8e9aac';
  if (sz <= 1) { ctx.fillStyle = hi; ctx.fillRect(x, y, 1, 1); return; }
  if (sz === 2) { ctx.fillStyle = mid; ctx.fillRect(x, y, 2, 2); ctx.fillStyle = hi; ctx.fillRect(x, y, 1, 1); return; }
  ctx.fillStyle = mid; ctx.fillRect(x + 1, y, sz - 2, sz); ctx.fillRect(x, y + 1, sz, sz - 2);
  ctx.fillStyle = lo; ctx.fillRect(x + sz - 1, y + 1, 1, sz - 2); ctx.fillRect(x + 1, y + sz - 1, sz - 2, 1);
  ctx.fillStyle = hi; ctx.fillRect(x + 1, y + 1, 1, 1);
  if (Math.sin(spin) > 0.7) ctx.fillRect(x + 1, y + 1, sz - 2, 1); // glint as it tumbles
}

// ---------------------------------------------------------------- lightning
// Fractal channel by midpoint displacement with forked, tapering branches. Segments are
// [x0, y0, x1, y1, width, depth].
export function makeBolt(x0, y0, x1, y1, seed, opts = {}) {
  const r = mulberry(seed);
  const segs = [];
  const channel = (ax, ay, bx, by, depth, wid) => {
    let pts = [[ax, ay], [bx, by]];
    let disp = Math.hypot(bx - ax, by - ay) * (opts.flat ? 0.12 : 0.22);
    while (pts.length < 96) {
      const np = [pts[0]];
      for (let i = 1; i < pts.length; i++) {
        const [px, py] = pts[i - 1], [qx, qy] = pts[i], len = Math.hypot(qx - px, qy - py);
        if (len < 3) { np.push(pts[i]); continue; }
        const nx = -(qy - py) / len, ny = (qx - px) / len, o = (r() - 0.5) * disp;
        np.push([(px + qx) / 2 + nx * o, (py + qy) / 2 + ny * o], pts[i]);
      }
      if (np.length === pts.length) break;
      pts = np; disp *= 0.56;
    }
    for (let i = 1; i < pts.length; i++) {
      segs.push([pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], wid, depth]);
      if (depth < 3 && i < pts.length * 0.8 && r() < (depth ? 0.05 : 0.085)) {
        const rest = Math.hypot(bx - pts[i][0], by - pts[i][1]);
        const ang = Math.atan2(by - ay, bx - ax) + (r() < 0.5 ? -1 : 1) * (0.35 + r() * 0.7);
        const L = rest * (0.18 + r() * 0.35) / (depth + 1);
        channel(pts[i][0], pts[i][1], pts[i][0] + Math.cos(ang) * L, pts[i][1] + Math.sin(ang) * L, depth + 1, Math.max(0.6, wid * 0.55));
      }
    }
  };
  channel(x0, y0, x1, y1, 0, opts.flat ? 1.2 : 2);
  return segs;
}
// a: brightness of the channel (return strokes reach 1); the faint branches fade first
export function drawBolt(ctx, segs, a) {
  if (a <= 0.01) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'lighter';
  const pass = (lw, col, alpha, maxDepth) => {
    ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.globalAlpha = alpha; ctx.beginPath();
    for (const [x0, y0, x1, y1, , d] of segs) if (d <= maxDepth) { ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); }
    ctx.stroke();
  };
  pass(9, '#5a64c8', 0.1 * a, 0);
  pass(4, '#8c9aff', 0.25 * a, 1);
  ctx.globalCompositeOperation = 'source-over';
  for (let depth = 3; depth >= 0; depth--) {
    const da = a * (depth === 0 ? 1 : depth === 1 ? 0.7 : 0.45) * (a > 0.5 ? 1 : depth ? 0.5 : 1);
    ctx.strokeStyle = depth ? '#d8dcff' : '#ffffff'; ctx.globalAlpha = clamp(da, 0, 1); ctx.lineWidth = depth ? 1 : a > 0.6 ? 2 : 1.3;
    ctx.beginPath();
    for (const [x0, y0, x1, y1, , d] of segs) if (d === depth) { ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); }
    ctx.stroke();
  }
  ctx.restore();
}
// the cloud lit from inside around a discharge
export function drawBoltGlow(ctx, x, y, r, a) {
  if (a <= 0.01) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  ctx.translate(x, y); ctx.scale(1, 0.5);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, `rgba(200,200,255,${0.5 * a})`); g.addColorStop(0.4, `rgba(150,140,230,${0.22 * a})`); g.addColorStop(1, 'rgba(120,110,200,0)');
  ctx.fillStyle = g; ctx.fillRect(-r, -r, r * 2, r * 2); ctx.restore();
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
    if (s.tornado) drawTornado(x, dx + sp.wallX * k, HZ - 28 * k, HZ + 2, k * 1.4, { ...s.tornado, strength: Math.max(0.6, s.tornado.strength) }, 1, pal, 0, { light: 0.8 });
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
