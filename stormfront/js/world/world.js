// The side-view driving world. The camera sits Z0 metres from the road, so the ground is a
// true perspective plane: rows near the horizon are far away and scroll slowly, rows near the
// bottom are close and scroll fast. Props live at fixed depths and are drawn natively at the
// scale of their depth, giving smooth multi-layer parallax with consistent pixel density.
import { prop } from './props.js';
import { routeLenM, fracToX, GEO_SCALE } from './route.js';
import { clamp, lerp, mix, rgb, hash1, hash2, noise1, fbm1, texNoise, mulberry, smoothstep } from '../core/util.js';
import { canvas, R, line, P } from '../render/pix.js';

export const H = 360, HZ = 196, ROAD_Y = 306, Z0 = 20;
const K = ROAD_Y - HZ;
export const depthY = d => HZ + K * Z0 / (Z0 + d);
export const depthS = d => Z0 / (Z0 + d); // scale relative to the road plane (k)
export const ROAD = { near: -3.6, far: 7.2, center: 3.6 };

// ---------------------------------------------------------------- biomes
export const BIOMES = {
  plains: {
    grass: { spring: '#6a9a3e', summer: '#7a9a40', fall: '#a08a4a', winter: '#9a8c6a' },
    crops: { spring: ['#5a8a34', '#6aa040', '#7a5a3a', '#8aa848'], summer: ['#d8b048', '#5a8a2e', '#c89a3a', '#7a9a38', '#a85a2e'], fall: ['#b08a4a', '#8a6a3a', '#c8a050', '#6a4a2e'], winter: ['#a89878', '#8a7a5a', '#b8a888'] },
    dirt: '#8a6a44', hills: '#6a7a52', far: 'flat', trees: [['tree', 3], ['bush', 2]], farTrees: ['tree'],
    farm: [['barn', 3], ['silo', 2], ['farmhouse', 2], ['windmill', 2], ['hay', 3], ['cow', 2], ['abandoned', 0.6]],
  },
  texas: {
    grass: { spring: '#8a9a4a', summer: '#a89a58', fall: '#a8925a', winter: '#a08c66' },
    crops: { spring: ['#8a9a4a', '#b07a4a', '#9aa060'], summer: ['#c8b070', '#b07a48', '#e8e0d0', '#9a9a52'], fall: ['#b89a60', '#e8e2d8', '#a8784a'], winter: ['#a8906a', '#b8805a'] },
    dirt: '#b07a4a', hills: '#a86a48', far: 'mesa', trees: [['mesquite', 4], ['bush', 2]], farTrees: ['mesquite'],
    farm: [['pumpjack', 4], ['windmill', 2], ['cow', 3], ['barn', 1], ['farmhouse', 1], ['abandoned', 1], ['hay', 1]],
  },
  gulf: {
    grass: { spring: '#4f8a3a', summer: '#4a8236', fall: '#6a8a40', winter: '#6a7a48' },
    crops: { spring: ['#5a9a3a', '#4a7a3a'], summer: ['#5aa040', '#3a7a3a', '#7aa84a'], fall: ['#8a9a4a', '#6a8a3a'], winter: ['#7a8a50', '#6a7a4a'] },
    dirt: '#7a6a4a', hills: '#4a6a4a', far: 'coast', water: '#3a5a5a', trees: [['oak', 3], ['cypress', 2], ['bush', 2]], farTrees: ['oak', 'cypress'],
    farm: [['stilthouse', 3], ['refinery', 1.2], ['house', 2], ['cow', 1]],
  },
  mountain: {
    grass: { spring: '#7a9a4a', summer: '#8a9a52', fall: '#a8945a', winter: '#e4e8ee' },
    crops: { spring: ['#7a9a4a', '#8aa058'], summer: ['#a8a058', '#8a9a52', '#c8b068'], fall: ['#b8a060', '#a8885a'], winter: ['#e8ecf2', '#dce2ea'] },
    dirt: '#8a7a62', hills: '#6a7088', far: 'mountains', trees: [['pine', 5], ['bush', 1]], farTrees: ['pine'],
    farm: [['farmhouse', 1], ['barn', 1], ['cow', 2], ['house', 1], ['hay', 1]],
  },
  lakes: {
    grass: { spring: '#5a9a3e', summer: '#4f8a36', fall: '#8a8a42', winter: '#e8ecf2' },
    crops: { spring: ['#5a8a34', '#6a5a3a', '#7aa040'], summer: ['#4a8a2e', '#d0b048', '#6a9a3a'], fall: ['#a87a3a', '#8a5a2e', '#c89a40'], winter: ['#eceff4', '#e0e6ee'] },
    dirt: '#6a5a44', hills: '#4a6a48', far: 'lake', water: '#4a6a8a', trees: [['tree', 5], ['pine', 1]], farTrees: ['tree'],
    farm: [['barn', 2], ['silo', 2], ['farmhouse', 2], ['house', 1], ['lighthouse', 0.4], ['cow', 1]],
  },
  florida: {
    grass: { spring: '#5a9a44', summer: '#4f9440', fall: '#5a9444', winter: '#6a9a4a' },
    crops: { spring: ['#4a8a3a', '#e8a83a', '#5a9a40'], summer: ['#4a8a3a', '#3a7a34', '#e8a83a'], fall: ['#4a8a3a', '#e8a83a'], winter: ['#5a8a40', '#e8a83a'] },
    dirt: '#c8b890', hills: '#4a7a54', far: 'coast', water: '#3a7a8a', trees: [['palm', 4], ['cypress', 1], ['oak', 1], ['bush', 2]], farTrees: ['palm', 'oak'],
    farm: [['stilthouse', 1], ['house', 3], ['motel', 0.6], ['cow', 1], ['lighthouse', 0.3]],
  },
};
const LAYERS = [ // depth (m), kind
  { d: 520, kind: 'far' }, { d: 220, kind: 'farm' }, { d: 95, kind: 'mid' }, { d: 42, kind: 'near' }, { d: 16, kind: 'edge' }, { d: 8, kind: 'roadside' },
];

const toU32 = (hex) => { const [r, g, b] = rgb(hex); return (255 << 24) | (b << 16) | (g << 8) | r; };
const mixU = (a, b, t) => { const ar = a & 255, ag = (a >> 8) & 255, ab = (a >> 16) & 255; const br = b & 255, bg = (b >> 8) & 255, bb = (b >> 16) & 255; return (255 << 24) | ((ab + (bb - ab) * t) << 16) | ((ag + (bg - ag) * t) << 8) | (ar + (br - ar) * t); };
const shadeU = (a, k) => { const r = Math.min(255, (a & 255) * k), g = Math.min(255, ((a >> 8) & 255) * k), b = Math.min(255, ((a >> 16) & 255) * k); return (255 << 24) | (b << 16) | (g << 8) | r; };

export class World {
  constructor(region, opts = {}) {
    this.R = region; this.biome = BIOMES[region.biome]; this.bid = region.biome;
    this.seed = opts.seed || 1;
    this.len = routeLenM(region);
    this.towns = region.towns.map(t => ({ ...t, x: fracToX(region, t.at), half: 60 + t.size * 70 }));
    this.rivers = region.rivers.map(f => ({ x: fracToX(region, f), w: 9 + hash1(f * 1000, 3) * 10 }));
    this.stations = region.stations.map((f, i) => ({ x: fracToX(region, f), id: region.id + '-st' + i }));
    this.hq = region.id === 'plains' ? { x: fracToX(region, region.hq) } : null;
    this.base = this.hq || { x: fracToX(region, region.hq) }; // motel/base camp in other regions
    this.gas = this.towns.filter(t => t.size >= 1).map(t => ({ x: t.x + 70, town: t.name }));
    this.gravel = []; // gravel stretches between towns
    for (let i = 0; i < this.towns.length - 1; i++) { const a = this.towns[i], b = this.towns[i + 1]; if (hash1(i, this.seed) < 0.45) { const m = (a.x + b.x) / 2; this.gravel.push([m - 60, m + 60]); } }
    this.setSeason(opts.season || 'summer', opts.snowCover || 0);
    this.debris = [];
  }
  setSeason(season, snowCover = 0) {
    if (this.season === season && Math.abs((this.snowCover || 0) - snowCover) < 0.05) return;
    this.season = season; this.snowCover = snowCover;
    const B = this.biome;
    this.pal = {
      grass: toU32(B.grass[season]), crops: B.crops[season].map(toU32), dirt: toU32(B.dirt), water: toU32(B.water || '#3a5a7a'),
      asphalt: toU32('#2c2e35'), asphalt2: toU32('#24262c'), conc: toU32('#8a8a86'), gravel: toU32('#8a8072'), gravel2: toU32('#6a6258'),
      yellow: toU32('#e0b830'), white: toU32('#e8e8e2'), snow: toU32('#eef2f8'), snow2: toU32('#d2dae6'), lot: toU32('#5a5a5c'), sand: toU32('#d8c898'), mud: toU32('#5a4a36'),
    };
  }
  townAt(x) { for (const t of this.towns) if (Math.abs(x - t.x) < t.half) return t; return null; }
  riverAt(x) { for (const r of this.rivers) if (Math.abs(x - r.x) < r.w + 6) return r; return null; }
  surfaceAt(x) {
    if (this.riverAt(x)) return 'bridge';
    if (this.townAt(x)) return 'concrete';
    for (const [a, b] of this.gravel) if (x > a && x < b) return 'gravel';
    return 'asphalt';
  }

  // ------------------------------------------------------------ far background
  drawFar(ctx, cam, W, L, haze) {
    const B = this.biome;
    const hcol = mix(L.hz, haze.col, haze.fog);
    const prof = (X, layer) => {
      if (B.far === 'mountains') return layer === 0 ? 70 + 75 * fbm1(X / 2600 + 3, 4) + 30 * Math.max(0, fbm1(X / 900, 3) - 0.4) : 20 + 26 * fbm1(X / 900 + 9, 3);
      if (B.far === 'mesa') { const n = fbm1(X / 1600 + 2, 3); return layer === 0 ? (n > 0.55 ? 24 + 4 * fbm1(X / 120, 2) : n > 0.5 ? (n - 0.5) * 480 : 4 + 6 * n) : 6 + 8 * fbm1(X / 400, 2); }
      if (B.far === 'lake' || B.far === 'coast') return layer === 0 ? 0 : 5 + 7 * fbm1(X / 300, 3);
      return layer === 0 ? 4 + 8 * fbm1(X / 1800, 3) : 6 + 9 * fbm1(X / 350 + 4, 3);
    };
    const layers = [{ d: 9000, col: mix(B.hills, hcol, 0.62), l: 0 }, { d: 2600, col: mix(B.far === 'mountains' ? '#4a5a48' : B.hills, hcol, 0.35), l: 1 }];
    for (const ly of layers) {
      const s = depthS(ly.d) * 20, gy = depthY(ly.d);
      const lit = mix(ly.col, L.sun === '#000000' ? ly.col : '#ffffff', 0.08);
      for (let x = 0; x < W; x += 2) {
        const X = cam.x + (x - cam.sx) / s;
        let h = prof(X, ly.l) * (ly.l === 0 && B.far === 'mountains' ? 1 : 1);
        if (h < 0.5) continue;
        const top = gy - h;
        R(ctx, x, top, 2, gy - top + 1, ly.col);
        R(ctx, x, top, 2, 2, lit);
        if (B.far === 'mountains' && ly.l === 0) {
          // shade each slope by which way it faces: sun from the left lights rising faces
          const slope = prof(X + 10 / s, 0) - prof(X - 10 / s, 0);
          const face = clamp(slope * 0.25, -1, 1);
          R(ctx, x, top + 2, 2, gy - top - 1, face < 0 ? mix(ly.col, '#1a2030', 0.13 * -face) : mix(ly.col, '#ffffff', 0.05 * face));
          const snowLine = 104 - (this.season === 'winter' ? 40 : this.season === 'summer' ? 0 : 18);
          if (h > snowLine) {
            // ragged snow edge: depth varies smoothly along the ridge, not per column
            const depth = Math.min(h - snowLine, (h - snowLine) * 0.6 + 3) * (0.7 + 0.5 * fbm1(X / 140 + 7, 2));
            R(ctx, x, top, 2, Math.max(2, depth), mix(mix('#f2f6fc', '#a8b4c8', clamp(-face, 0, 1)), hcol, 0.35));
          }
        }
      }
    }
    // distant water band (lake / gulf / ocean)
    if (B.far === 'lake' || B.far === 'coast') {
      const y0 = Math.round(depthY(1200)), y1 = Math.round(depthY(9000));
      R(ctx, 0, y1, W, y0 - y1 + 1, mix(B.water, L.hz, 0.4));
      for (let x = 0; x < W; x += 6) if (hash2(x, Math.floor(cam.x / 40), 5) < 0.4) R(ctx, x, y1 + 1 + (x * 7) % Math.max(1, y0 - y1), 3, 1, mix(B.water, '#ffffff', 0.25));
    }
  }

  // ------------------------------------------------------------ ground plane (per pixel)
  drawGround(ctx, cam, W, L, wx) {
    const y0 = HZ + 1, Hh = H - y0;
    if (!this.gimg || this.gimg.width !== W) { this.gimg = ctx.createImageData(W, Hh); this.g32 = new Uint32Array(this.gimg.data.buffer); }
    const D = this.g32, p = this.pal;
    const snow = Math.max(this.snowCover, wx.snowCover || 0);
    const wet = wx.wet || 0;
    const skyU = toU32(L.hz), skyU2 = toU32(L.top);
    const hazeU = toU32(mix(L.hz, wx.hazeCol, wx.fog));
    const vis = wx.visibility;
    const B = this.biome, farMode = B.far;
    const town = (X) => this.townAt(X);
    for (let j = 0; j < Hh; j++) {
      const y = y0 + j;
      const d = Z0 * K / (y - HZ + 0.5) - Z0;
      const s = 20 * Z0 / (Z0 + d);
      const haze = clamp(1 - Math.exp(-Math.max(0, d) / vis), 0, 0.96);
      const row = j * W;
      const isRoad = d > ROAD.near && d < ROAD.far;
      const dcell = Math.floor(d / 70);
      for (let x = 0; x < W; x++) {
        const X = cam.x + (x - cam.sx) / s;
        let c;
        const riv = this.riverAt(X);
        if (isRoad) {
          if (riv && Math.abs(X - riv.x) < riv.w + 6) { // bridge deck
            c = ((X * 2 | 0) % 6 === 0) ? p.gravel2 : p.conc;
            if (d > ROAD.far - 0.8 || d < ROAD.near + 0.5) c = toU32('#6a6a6e');
          } else {
            const n = texNoise(X * 3.1, d * 4.3);
            const surf = this.surfaceAt(X);
            c = surf === 'gravel' ? (n > 0.55 ? p.gravel : p.gravel2) : surf === 'concrete' ? (n > 0.6 ? shadeU(p.conc, 0.92) : p.conc) : (n > 0.62 ? p.asphalt : n < 0.3 ? p.asphalt2 : p.asphalt);
            if (surf !== 'gravel') {
              if (Math.abs(d - ROAD.center) < 0.12 && (X % 12 + 12) % 12 < 4.5) c = p.yellow;
              else if (Math.abs(d - (ROAD.near + 0.3)) < 0.1 || Math.abs(d - (ROAD.far - 0.35)) < 0.1) c = p.white;
              if (surf === 'concrete' && ((X % 6 + 6) % 6) < 0.12) c = shadeU(c, 0.8);
            }
            if (snow > 0.05) {
              const track = Math.abs(d - 0.9) < 0.55 || Math.abs(d + 0.9) < 0.55 || Math.abs(d - 5.4) < 0.5;
              const sv = snow * (track ? 0.35 : 1) * (0.75 + 0.5 * n);
              c = mixU(c, n > 0.5 ? p.snow : p.snow2, clamp(sv, 0, 1));
            }
            if (wet > 0.02) {
              c = shadeU(c, 1 - 0.28 * wet);
              const pud = texNoise(X * 0.35 + 50, d * 1.1);
              if (pud > 0.6) c = mixU(c, (j & 1) ? skyU : skyU2, clamp((pud - 0.6) * 3.5 * wet, 0, 0.75));
            }
          }
        } else if (d <= ROAD.near) { // near verge
          const n = texNoise(X * 2.2, d * 3);
          c = d > ROAD.near - 1 ? (n > 0.5 ? p.gravel : p.gravel2) : (n > 0.55 ? shadeU(p.grass, 1.08) : n < 0.3 ? shadeU(p.grass, 0.82) : p.grass);
          if (snow > 0.05) c = mixU(c, p.snow, clamp(snow * (0.6 + 0.6 * n), 0, 1));
          if (wet > 0.3 && n > 0.72) c = mixU(c, skyU, 0.35 * wet);
        } else if (d < ROAD.far + 2.2) {
          const n = texNoise(X * 2.5, d * 3.5); c = n > 0.5 ? p.gravel : p.gravel2;
          if (snow > 0.05) c = mixU(c, p.snow, clamp(snow, 0, 1));
        } else {
          // terrain
          const n = texNoise(X * 0.9, d * 0.8);
          if (riv && Math.abs(X - riv.x) < riv.w * (1 + d / 300)) {
            const rp = texNoise(X * 0.5 + this.seed, d * 0.3 + cam.t * 0.6);
            c = mixU(p.water, skyU, 0.25 + rp * 0.3);
            if (snow > 0.6 && farMode !== 'coast') c = mixU(c, p.snow2, 0.5);
          } else if ((farMode === 'lake' && d > 650) || (farMode === 'coast' && d > 900)) {
            c = mixU(p.water, skyU, 0.35 + 0.15 * n);
          } else {
            const T = d < 70 ? town(X) : null;
            if (T) {
              c = d < 22 ? (n > 0.5 ? p.lot : shadeU(p.lot, 0.9)) : (n > 0.6 ? shadeU(p.grass, 1.05) : p.grass);
              if (d < 22 && ((X % 5 + 5) % 5) < 0.15) c = shadeU(p.lot, 1.3);
            } else {
              const fx = Math.floor(X / 140), fid = hash2(fx, dcell, this.seed);
              const crop = p.crops[Math.floor(fid * p.crops.length)];
              if (fid < 0.22 || this.pasture) c = n > 0.55 ? shadeU(p.grass, 1.06) : n < 0.35 ? shadeU(p.grass, 0.88) : p.grass;
              else {
                c = crop;
                // row texture: half the fields run toward the horizon, half parallel to the road
                if (fid > 0.6) { const rr = ((X % 3) + 3) % 3; if (rr < 0.9) c = shadeU(c, 0.84); else if (rr < 1.3) c = shadeU(c, 1.08); }
                else { const rr = ((d % 2.4) + 2.4) % 2.4; if (rr < 0.8) c = shadeU(c, 0.86); }
                if (n > 0.7) c = shadeU(c, 1.06);
              }
              // field boundaries / dirt tracks
              const fxf = (X / 140) - fx; if (fxf < 0.012 || (d % 70) < 1.2) c = p.dirt;
              if (farMode === 'coast' && this.bid === 'gulf' && texNoise(X * 0.08, d * 0.06) > 0.66) c = mixU(p.water, skyU, 0.3);
              if (this.bid === 'florida' && texNoise(X * 0.06 + 9, d * 0.05) > 0.7) c = p.sand;
            }
            if (snow > 0.05) c = mixU(c, n > 0.4 ? p.snow : p.snow2, clamp(snow * (0.7 + 0.5 * n), 0, 1));
            if (wet > 0.5 && n > 0.78) c = mixU(c, skyU, 0.3);
          }
        }
        if (haze > 0.01) c = mixU(c, hazeU, haze);
        D[row + x] = c;
      }
    }
    ctx.putImageData(this.gimg, 0, y0);
  }

  // ------------------------------------------------------------ props
  // Collect visible props for a layer. Returns [{p, sx, gy, X}] sorted by X.
  layerProps(layer, cam, W) {
    const B = this.biome, k = depthS(layer.d), s = k * 20;
    const out = [];
    const xMin = cam.x + (-cam.sx - 60 / s * 20) / s, xMax = cam.x + (W - cam.sx + 60) / s;
    const chunk = layer.kind === 'far' ? 120 : layer.kind === 'farm' ? 70 : 30;
    const season = this.season, snow = this.snowCover > 0.3, biome = this.bid;
    const add = (type, X, o = {}) => { const p = prop(type, k, { season, snow, biome, ...o }); if (p) out.push({ p, X, type, o }); };
    const cz = this.clearFrac && [cam.x + (this.clearFrac[0] * W - cam.sx) / s, cam.x + (this.clearFrac[1] * W - cam.sx) / s]; // screen span kept clear
    for (let c = Math.floor(xMin / chunk) - 1; c <= Math.floor(xMax / chunk) + 1; c++) {
      const r = mulberry((c * 73856093) ^ (layer.d * 19349663) ^ this.seed);
      const X0 = c * chunk;
      if (X0 < -400 || X0 > this.len + 400) continue;
      if (cz && layer.kind !== 'far' && layer.kind !== 'roadside' && X0 + chunk > cz[0] && X0 < cz[1]) continue;
      const T = this.townAt(X0 + chunk / 2);
      if (this.riverAt(X0 + chunk / 2) && layer.d < 100) { if (layer.kind === 'mid' || layer.kind === 'near') { if (r() < 0.6) add(pickW(r, B.trees), X0 + r() * chunk, { seed: c }); } continue; }
      if (layer.kind === 'far') {
        const n = 1 + Math.floor(r() * 3);
        for (let i = 0; i < n; i++) add(B.farTrees[Math.floor(r() * B.farTrees.length)], X0 + r() * chunk, { seed: (c * 7 + i) % 40 });
        if (r() < 0.18 && !T) add(pickW(r, B.farm), X0 + r() * chunk, { seed: c % 30, variant: c % 3 });
      } else if (layer.kind === 'farm') {
        if (T && T.size >= 2) { if (r() < 0.7) add(r() < 0.5 ? 'storefront' : 'house', X0 + r() * chunk, { seed: c % 50, variant: c % 6 }); }
        else if (r() < 0.55) { const t = pickW(r, B.farm); add(t, X0 + r() * chunk * 0.6, { seed: c % 40, variant: c % 3 }); if (t === 'barn' && r() < 0.6) add('silo', X0 + chunk * 0.75, { seed: c % 20 }); }
        const n = Math.floor(r() * 3); for (let i = 0; i < n; i++) add(pickW(r, B.trees), X0 + r() * chunk, { seed: (c * 3 + i) % 60 });
      } else if (layer.kind === 'mid') {
        if (T) { if (r() < 0.75) add(pickW(r, [['house', 4], ['storefront', T.size], ['church', 0.4], ['farmhouse', 1]]), X0 + r() * chunk, { seed: c % 60, variant: c % 6 }); if (r() < 0.4) add(pickW(r, B.trees), X0 + r() * chunk, { seed: c % 40 }); }
        else { if (r() < 0.45) add(pickW(r, B.trees), X0 + r() * chunk, { seed: c % 80 }); if (r() < 0.08) add(pickW(r, B.farm), X0 + r() * chunk, { seed: c % 40, variant: c % 3 }); }
      } else if (layer.kind === 'near') {
        if (T) { if (r() < 0.45) add(pickW(r, [['house', 3], ['storefront', T.size], ['diner', 0.5]]), X0 + r() * chunk, { seed: c % 60, variant: c % 6 }); if (r() < 0.3) add('car', X0 + r() * chunk, { variant: c % 7 }); }
        else { if (r() < 0.3) add(pickW(r, B.trees), X0 + r() * chunk, { seed: c % 80 }); if (r() < 0.1) add('billboard', X0 + r() * chunk, { variant: c % 5 }); if (r() < 0.2 && biome !== 'florida') add('fence', X0, { }); }
      } else if (layer.kind === 'edge') {
        if (!T) { if (r() < 0.5) add('grass', X0 + r() * chunk, { seed: c % 30 }); if (r() < 0.12) add('mailbox', X0 + r() * chunk, {}); if (r() < 0.12) add('bush', X0 + r() * chunk, { seed: c % 20 }); }
      } else if (layer.kind === 'roadside') {
        if (r() < 0.35) add('grass', X0 + r() * chunk, { seed: c % 30 });
      }
    }
    // fixed points of interest
    const inView = X => X > xMin - 200 && X < xMax + 200;
    // props placed by a scene (e.g. the title screen's windmill, barn and fence line)
    if (this.extraProps) for (const e of this.extraProps) if (e.kind === layer.kind && inView(e.X)) add(e.type, e.X, e.o || {});
    if (layer.kind === 'far') for (const t of this.towns) if (t.size >= 3 && inView(t.x)) add('skyline', t.x, { seed: t.x | 0 });
    if (layer.kind === 'farm') for (const t of this.towns) {
      if (inView(t.x - 30)) add('watertower', t.x - 30, { name: t.name, seed: 1 });
      if (biome === 'plains' && inView(t.x + 80)) add('elevator', t.x + 80, { name: t.name, seed: 2 });
      if (biome === 'gulf' && t.size >= 2 && inView(t.x + 120)) add('refinery', t.x + 120, { seed: 3 });
    }
    if (layer.kind === 'near') {
      for (const t of this.towns) { if (inView(t.x + 70)) add('gas', t.x + 70, { variant: t.x % 3 | 0 }); if (t.size >= 2 && inView(t.x - 70)) add('motel', t.x - 70, { variant: t.x % 2 | 0 }); if (inView(t.x + 20) && t.size >= 1) add('church', t.x + 20, { seed: 4 }); }
      if (this.hq && inView(this.hq.x)) add('hq', this.hq.x, { variant: this.garageLevel || 1 });
    }
    if (layer.kind === 'edge') {
      for (const st of this.stations) if (inView(st.x)) add('station', st.x, { seed: 5 });
      for (const t of this.towns) for (const sx of [t.x - t.half - 10, t.x + t.half + 10]) if (inView(sx)) add('sign', sx, { variant: 2, name: t.name });
    }
    if (layer.kind === 'roadside') {
      // telephone poles every 45 m, streetlights in towns, route shields & speed signs
      const p0 = Math.floor(xMin / 45), p1 = Math.ceil(xMax / 45);
      if (!this.noPoles) for (let i = p0; i <= p1; i++) { const X = i * 45; if (this.riverAt(X)) continue; if (this.townAt(X)) { if (i % 2 === 0) add('streetlight', X + 8, {}); } add('pole', X, {}); }
      const s0 = Math.floor(xMin / 900), s1 = Math.ceil(xMax / 900);
      for (let i = s0; i <= s1; i++) { add('sign', i * 900 + 300, { variant: 1, name: this.R.highway.replace(/[^0-9]/g, '').slice(0, 2) || '1' }); add('sign', i * 900 + 620, { variant: i % 3 === 0 ? 3 : 0, name: '65' }); }
    }
    for (const o of out) { o.sx = cam.sx + (o.X - cam.x) * s; o.gy = depthY(layer.d); }
    return out.filter(o => o.sx + o.p.w > -40 && o.sx - o.p.w < W + 40);
  }

  // Draw all prop layers into ctx (the world canvas), back to front, with atmospheric haze
  // accumulated after each depth group. `extra` holds depth-sorted dynamic items (tornado,
  // traffic) as {d, draw(ctx)}. Emissive sprites are queued in `emis` for the light pass.
  drawProps(ctx, cam, W, L, wx, extra, emis, t) {
    const hazeCol = mix(L.hz, wx.hazeCol, wx.fog);
    const vis = wx.visibility;
    const items = extra.slice().sort((a, b) => b.d - a.d);
    let ei = 0;
    const flushExtra = (d) => { while (ei < items.length && items[ei].d >= d) { items[ei].draw(ctx); ei++; } };
    for (let li = 0; li < LAYERS.length; li++) {
      const layer = LAYERS[li];
      flushExtra(layer.d);
      const list = this.propsOff ? [] : this.layerProps(layer, cam, W);
      const k = depthS(layer.d);
      // wires between consecutive poles
      if (layer.kind === 'roadside') {
        const poles = list.filter(o => o.type === 'pole' && !this.damageAt(o.X, layer.d)).sort((a, b) => a.X - b.X);
        ctx.fillStyle = '#20242a';
        for (let i = 0; i < poles.length - 1; i++) {
          const A = poles[i], Bp = poles[i + 1];
          for (let w = 0; w < 4; w++) {
            const [ax, ay] = A.p.wires[w], [bx2, by2] = Bp.p.wires[w];
            const x0 = A.sx - A.p.ax + ax, y0 = A.gy - A.p.ay + ay, x1 = Bp.sx - Bp.p.ax + bx2, y1 = Bp.gy - Bp.p.ay + by2;
            const sag = 6 + (wx.wind || 0) * 0.04 * Math.sin(t * 3 + w);
            for (let xx = Math.max(0, Math.floor(x0)); xx < Math.min(W, x1); xx++) { const f = (xx - x0) / (x1 - x0); ctx.fillRect(xx, Math.round(lerp(y0, y1, f) + sag * 4 * f * (1 - f)), 1, 1); }
          }
        }
      }
      for (const o of list) {
        const x = Math.round(o.sx - o.p.ax), y = Math.round(o.gy - o.p.ay);
        const dm = this.damageAt(o.X, layer.d);
        if (dm && this.drawDamaged(ctx, o, x, y, dm, k)) continue;
        let sway = 0;
        if ((o.type === 'tree' || o.type === 'palm' || o.type === 'pine' || o.type === 'oak') && wx.wind > 25) sway = Math.round(Math.sin(t * 2.5 + o.X) * clamp((wx.wind - 25) / 40, 0, 1.5) * 2 * k);
        if (sway) { const hh = Math.floor(o.p.h * 0.6); ctx.drawImage(o.p.cv, 0, 0, o.p.w, hh, x + sway, y, o.p.w, hh); ctx.drawImage(o.p.cv, 0, hh, o.p.w, o.p.h - hh, x, y + hh, o.p.w, o.p.h - hh); }
        else ctx.drawImage(o.p.cv, x, y);
        if (o.p.em) emis.push([o.p.em, x, y, o.type]);
        if (o.type === 'windmill') this.drawWindmill(ctx, x, y, o.p, t, wx);
        if (o.type === 'pumpjack') this.drawPumpjack(ctx, x, y, o.p, t + o.X);
        if (o.type === 'streetlight') emis.push(['lamp', x + o.p.lamp[0], y + o.p.lamp[1], k]);
      }
      // bridge truss sits just behind the road
      if (layer.kind === 'roadside') for (const r of this.rivers) this.drawBridge(ctx, cam, r, W);
      // haze over everything drawn so far, limited to rows above the next layer's ground line
      const next = LAYERS[li + 1] ? LAYERS[li + 1].d : 0;
      const a = clamp((1 - Math.exp(-layer.d / vis)) - (1 - Math.exp(-next / vis)), 0, 0.9);
      if (a > 0.01) { ctx.save(); ctx.globalCompositeOperation = 'source-atop'; ctx.globalAlpha = a; ctx.fillStyle = hazeCol; ctx.fillRect(0, 0, W, Math.ceil(depthY(next))); ctx.restore(); }
    }
    flushExtra(-1e9 + 1);
  }
  // Tornado damage swaths crossing the road (set by the drive scene). The path is narrower in
  // the distance only in screen terms; in the world it continues across the fields.
  damageAt(X, d) {
    if (!this.damage || !this.damage.length || d > 240) return null;
    let best = null;
    for (const z of this.damage) {
      const off = Math.abs(X - z.x - d * 0.35); // the path crosses the road at an angle
      if (off < z.half) { const sev = z.ef - (off > z.half * 0.6 ? 1 : 0); if (sev >= 0 && (!best || sev > best.ef)) best = { ef: sev, seed: (X * 13.7) % 1 }; }
    }
    return best;
  }
  // Damage by the Enhanced Fujita indicators: shingles and branches (EF0), roofs and trees
  // snapped (EF1-2), walls down and trees debarked (EF3), only debris left (EF4-5).
  drawDamaged(ctx, o, x, y, dm, k) {
    const p = o.p, ef = dm.ef, t = o.type;
    const isTree = ['tree', 'oak', 'pine', 'palm', 'mesquite', 'cypress'].includes(t);
    const isBldg = ['house', 'farmhouse', 'barn', 'storefront', 'church', 'silo', 'gas', 'diner', 'motel', 'abandoned', 'stilthouse', 'elevator'].includes(t);
    const s = Math.max(1, Math.round(k * 2));
    if (isTree) {
      if (ef <= 0) { ctx.globalAlpha = 1; ctx.drawImage(p.cv, x, y); for (let i = 0; i < 3; i++) R(ctx, x + p.w * (0.2 + i * 0.3), y + p.h * 0.6 + i * s, 3 * s, s, '#3a4a26'); return true; }
      const keep = ef >= 3 ? 0.42 : ef === 2 ? 0.6 : 0.78; // snapped or stripped
      const cut = Math.floor(p.h * (1 - keep));
      ctx.drawImage(p.cv, 0, cut, p.w, p.h - cut, x, y + cut, p.w, p.h - cut);
      if (ef >= 3) { const tx = x + p.w / 2; R(ctx, tx - s, y + cut - 2 * s, 2 * s, p.h * 0.35, '#b8a688'); R(ctx, tx + s, y + cut - 3 * s, s, 2 * s, '#d0c0a0'); } // debarked stub
      else if (ef === 2) { R(ctx, x + p.w / 2 - s, y + cut - 4 * s, 2 * s, 5 * s, '#5a4632'); R(ctx, x + p.w / 2 + s, y + cut - 4 * s, 3 * s, s, '#cbb894'); }
      return true;
    }
    if (isBldg) {
      if (ef <= 0) { ctx.drawImage(p.cv, x, y); for (let i = 0; i < 4; i++) R(ctx, x + p.w * ((dm.seed * 7 + i * 0.23) % 0.8 + 0.1), y + p.h * 0.12 + (i % 2) * s * 2, 2 * s, s, '#2a2a30'); return true; }
      const keep = ef === 1 ? 0.82 : ef === 2 ? 0.66 : ef === 3 ? 0.42 : 0.12;
      const cut = Math.floor(p.h * (1 - keep));
      if (ef <= 3) {
        // drawn in columns with a jagged broken top edge, then exposed rafters / studs
        for (let xx = 0; xx < p.w; xx += 2 * s) {
          const j = Math.floor(((xx * 7.3 + dm.seed * 50) % 5) * s * (ef >= 3 ? 1.6 : 0.6)), cw = Math.min(2 * s, p.w - xx), c0 = Math.min(p.h - 1, cut + j);
          ctx.drawImage(p.cv, xx, c0, cw, p.h - c0, x + xx, y + c0, cw, p.h - c0);
        }
        for (let xx = s * 2; xx < p.w - s; xx += 4 * s) R(ctx, x + xx, y + cut - (ef === 1 ? 2 : 3) * s, s, (ef === 1 ? 3 : 4) * s, '#8a6a4a');
      }
      // rubble field
      const n = Math.round((ef + 1) * 3 * Math.max(1, p.w / 30));
      for (let i = 0; i < n; i++) { const rx = x + ((i * 37 + dm.seed * 97) % 1) * 0 + ((i * 53.3 + dm.seed * 211) % (p.w + 16 * s)) - 8 * s, ry = y + p.h - (1 + (i % 3)) * s; R(ctx, rx, ry, (2 + (i % 3)) * s, s, ['#8a6a4a', '#6a6268', '#a89a88', '#4a3a2e'][i % 4]); }
      if (ef >= 4) R(ctx, x - s, y + p.h - s, p.w + 2 * s, s, '#7a7672'); // bare slab
      return true;
    }
    if (t === 'pole') { // leaning, or snapped at the base
      ctx.save(); ctx.translate(x + p.ax, y + p.h); ctx.rotate((ef >= 3 ? 1.35 : 0.25 + ef * 0.18) * (dm.seed > 0.5 ? 1 : -1));
      if (ef >= 3) ctx.drawImage(p.cv, 0, 0, p.w, p.h, -p.ax, -p.h * 0.55, p.w, p.h * 0.55); else ctx.drawImage(p.cv, -p.ax, -p.h);
      ctx.restore(); return true;
    }
    if (t === 'bush' || t === 'grass' || t === 'hay' || t === 'cow') return ef >= 2; // swept away
    if (t === 'fence' || t === 'sign' || t === 'billboard' || t === 'mailbox' || t === 'streetlight') { if (ef >= 1) { ctx.drawImage(p.cv, 0, Math.floor(p.h * 0.5), p.w, Math.ceil(p.h * 0.5), x, y + Math.floor(p.h * 0.5), p.w, Math.ceil(p.h * 0.5)); return true; } }
    return false;
  }
    // belts of trees along the horizon (shelterbelts, woodlots, river timber): two depths,
    // rounded canopies lit from the sun side, hazier and bluer with distance
  drawBelts(ctx, cam, W, L, hcol, only) {
    const B = this.biome;
    {
      const pines = this.bid === 'plains' || this.bid === 'lakes';
      const sunC = L.sun === '#000000' ? null : L.sun;
      for (const [d, thr, hs0, seed, hz] of [[650, 0.3, 1.0, 13, 0.45], [240, 0.44, 1.0, 29, 0.2]]) {
        if (d !== only) continue;
        const s = depthS(d) * 20, gy = Math.round(depthY(d)) + 1;
        const base = mix(mix(B.hills, '#1c3422', 0.75), hcol, hz), dk = mix(base, '#070c08', 0.35), lt = sunC ? mix(base, sunC, 0.28) : base;
        let prevTop = gy;
        for (let x = 0; x < W; x++) {
          const X = cam.x + (x - cam.sx) / s;
          const belt = fbm1(X / 700 + seed, 3);
          if (belt < thr) { prevTop = gy; continue; }
          const m = clamp((belt - thr) * 9, 0, 1);
          const cell = Math.floor(X / 9), f = X / 9 - cell, hs = hash1(cell, 77 + seed);
          let h;
          if (pines && hs > 0.8) h = (12 + 9 * hash1(cell, 5)) * (1 - Math.abs(2 * f - 1)) ** 0.9 + 3;
          else h = (6 + 7 * hs) * Math.sqrt(Math.max(0, 1 - (2 * f - 1) ** 2)) + 5 + 3 * fbm1(X / 30, 2);
          h = Math.round(h * m * s * hs0);
          if (h < 1) { prevTop = gy; continue; }
          const top = gy - h;
          // vertical gradient: lit crown, dark understorey
          const g = ctx.createLinearGradient(0, top, 0, gy);
          g.addColorStop(0, lt); g.addColorStop(0.35, base); g.addColorStop(1, dk);
          ctx.fillStyle = g; ctx.fillRect(x, top, 1, h);
          if (top < prevTop - 1 && sunC) { ctx.fillStyle = lt; ctx.fillRect(x, top, 1, 2); } // sunlit left flanks
          if ((x + cell) % 3 === 0 && h > 4) { ctx.fillStyle = dk; ctx.fillRect(x, top + 2 + (cell % 3), 1, 1); } // leaf texture
          prevTop = top;
        }
      }
    }
  }
  // Scenery strips drawn between prop layers: a cornfield standing behind the road (plains
  // and lakes farmland) and a W-beam guardrail along the far shoulder.
  sceneryExtras(cam, W, L, wx, t) {
    const out = [], biome = this.bid, sunC = L.sun === '#000000' ? null : L.sun;
    if (this.biome.far !== 'mountains' && this.biome.far !== 'mesa' && !this.propsOff) {
      const hcol = mix(L.hz, wx.hazeCol, wx.fog);
      for (const d of [650, 240]) out.push({ d, draw: g => this.drawBelts(g, cam, W, L, hcol, d) });
    }
    const farm = (biome === 'plains' || biome === 'lakes' || biome === 'gulf') && !this.propsOff && !this.pasture;
    if (farm) out.push({ d: 11, draw: g => {
      const wind = clamp((wx.wind || 0) / 60, 0, 1.2);
      const leaf = mix('#3e5a26', '#6a5a2c', this.season === 'fall' ? 0.7 : this.season === 'summer' ? 0.1 : 0.35);
      const dark = mix(leaf, '#0a1006', 0.55), tas = mix('#c8a850', sunC || '#c8a850', 0.4);
      const leaf2 = mix(leaf, sunC || leaf, 0.3), mid = mix(leaf, dark, 0.5);
      for (let d = 26; d >= 11; d -= 3) {
        const k = depthS(d), s = 20 * k, gy = Math.round(depthY(d)), hgt = 2.3 * s;
        for (let x = 0; x < W; x++) {
          const X = cam.x + (x - cam.sx) / s;
          if (fbm1(X / 260 + 41, 2) < 0.46 || this.townAt(X) || this.riverAt(X)) continue;
          const pl = Math.floor(X / 0.3), fx = X / 0.3 - pl, hp = hash1(pl, d * 7);
          const sway = Math.sin(t * 2.2 + X * 0.15 + d) * wind * s * 0.08;
          const hh = Math.round(hgt * (0.82 + hp * 0.2) + Math.sin(fx * Math.PI) * s * 0.12); // a plant's leaves arch up
          const top = gy - hh;
          g.fillStyle = dark; g.fillRect(x, top + 2, 1, hh - 2);
          // leaf masses: lit on the upper side, broken into clumps along the stalk
          const lit = hp > 0.5 ? leaf2 : leaf;
          for (let yy = top + 1; yy < gy - hh * 0.3; yy += Math.max(2, Math.round(s * 0.22))) {
            const j = hash1(pl * 31 + yy, 3);
            if (j < 0.25) continue;
            g.fillStyle = j > 0.7 ? lit : mid; g.fillRect(x + Math.round(sway * (gy - yy) / hh), yy, 1, Math.max(1, Math.round(s * 0.16)));
          }
          if (fx < 0.18 && hp > 0.3) { g.fillStyle = tas; g.fillRect(x + Math.round(sway), top, 1, Math.max(1, Math.round(s * 0.14))); } // tassels catch the low sun
        }
      }
    } });
    if (!this.pasture) out.push({ d: ROAD.far + 0.15, draw: g => { // guardrail along the far shoulder
      const d = ROAD.far + 0.15, k = depthS(d), s = 20 * k, gy = Math.round(depthY(d));
      const rail = mix('#c4cad2', L.hz, 0.15), hi = mix('#f4f6f8', sunC || '#ffffff', 0.3), sh = mix(rail, '#101418', 0.6);
      const ry = gy - Math.round(0.72 * s);
      const segs = [];
      for (let x = 0; x < W; x++) { const X = cam.x + (x - cam.sx) / s; segs.push(!this.townAt(X) && !this.riverAt(X) && fbm1(X / 400 + 77, 2) > 0.3); }
      for (let x = 0; x < W; x++) {
        if (!segs[x]) continue;
        g.fillStyle = hi; g.fillRect(x, ry, 1, 1); g.fillStyle = rail; g.fillRect(x, ry + 1, 1, 2); g.fillStyle = sh; g.fillRect(x, ry + 3, 1, 1);
      }
      const post = 4; // metres between posts
      for (let X = Math.floor((cam.x - cam.sx / s) / post) * post; X < cam.x + (W - cam.sx) / s; X += post) {
        const x = Math.round(cam.sx + (X - cam.x) * s); if (x < 0 || x >= W || !segs[x]) continue;
        g.fillStyle = sh; g.fillRect(x, ry, 2, gy - ry); g.fillStyle = rail; g.fillRect(x, ry, 1, gy - ry);
      }
    } });
    return out;
  }
  drawWindmill(ctx, x, y, p, t, wx) {
    const [hx, hy] = p.hub; const r = p.bladeR; const a0 = t * (1.5 + (wx.wind || 0) * 0.05);
    for (let i = 0; i < 12; i++) { const a = a0 + i / 12 * Math.PI * 2; line(ctx, x + hx, y + hy, x + hx + Math.cos(a) * r, y + hy + Math.sin(a) * r, i % 2 ? '#8a8e94' : '#6a6e74'); }
  }
  drawPumpjack(ctx, x, y, p, t) {
    const [px, py] = p.pivot, L = p.beam, a = Math.sin(t * 1.4) * 0.35;
    const x0 = x + px - Math.cos(a) * L, y0 = y + py - Math.sin(a) * L, x1 = x + px + Math.cos(a) * L * 0.9, y1 = y + py + Math.sin(a) * L * 0.9;
    line(ctx, x0, y0, x1, y1, '#3a3a3a'); line(ctx, x0, y0 + 1, x1, y1 + 1, '#5a5a5a');
    R(ctx, x0 - 2, y0 - 1, 3, Math.max(3, L * 0.5), '#2a2a2a'); line(ctx, x0, y0 + L * 0.5, x0, y + py + L, '#1a1a1a');
  }
  drawBridge(ctx, cam, r, W) {
    const s = 20 * depthS(ROAD.far), x0 = cam.sx + (r.x - r.w - 8 - cam.x) * s, x1 = cam.sx + (r.x + r.w + 8 - cam.x) * s;
    if (x1 < -10 || x0 > W + 10) return;
    const gy = Math.round(depthY(ROAD.far)), h = Math.round(5.5 * s);
    const col = '#5a6a7a', dk = '#3a4654';
    R(ctx, x0, gy - h, x1 - x0, 2, col); R(ctx, x0, gy - 2, x1 - x0, 2, dk);
    const n = Math.max(2, Math.round((x1 - x0) / (4 * s)));
    for (let i = 0; i <= n; i++) { const xx = lerp(x0, x1, i / n); R(ctx, xx, gy - h, 2, h, col); if (i < n) { line(ctx, xx, gy - h, lerp(x0, x1, (i + 1) / n), gy - 2, dk); } }
  }
  // Foreground: near guardrail on bridges, grass tufts; drawn in front of the vehicle.
  drawNear(ctx, cam, W, t, wx) {
    const d = -5.2, s = 20 * depthS(d), gy = depthY(d);
    for (const r of this.rivers) {
      const x0 = cam.sx + (r.x - r.w - 8 - cam.x) * s, x1 = cam.sx + (r.x + r.w + 8 - cam.x) * s;
      if (x1 < 0 || x0 > W) continue;
      R(ctx, x0, gy - 18, x1 - x0, 3, '#8a96a2'); R(ctx, x0, gy - 15, x1 - x0, 1, '#4a5662');
      for (let xx = x0; xx < x1; xx += 26) R(ctx, xx, gy - 18, 3, 18, '#6a7682');
    }
    const c0 = Math.floor((cam.x + (-cam.sx) / s) / 3), c1 = Math.ceil((cam.x + (W - cam.sx) / s) / 3);
    const col = this.snowCover > 0.5 ? '#c8ccd4' : this.season === 'fall' ? '#8a7a3a' : this.season === 'winter' ? '#9a8a5a' : this.bid === 'texas' ? '#8a8a42' : '#3e6a2a';
    for (let c = c0; c <= c1; c++) {
      if (hash1(c, 11) > 0.35 || this.riverAt(c * 3)) continue;
      const X = c * 3 + hash1(c, 12) * 3, x = cam.sx + (X - cam.x) * s;
      const hgt = 5 + hash1(c, 13) * 9, sw = Math.sin(t * 3 + c) * (1 + (wx.wind || 0) * 0.05);
      for (let i = 0; i < 4; i++) line(ctx, x + i * 2, gy + 6, x + i * 2 + sw + (i - 1.5) * 2, gy + 6 - hgt + i, i % 2 ? col : mix(col, '#000000', 0.25));
    }
  }
}
function pickW(r, arr) { let t = 0; for (const [, w] of arr) t += w; let v = r() * t; for (const [it, w] of arr) { v -= w; if (v <= 0) return it; } return arr[0][0]; }
export { GEO_SCALE };
