// World-map art: a satellite-style terrain colouring of North America (procedural biomes
// over the radar's own coastline data), hurricane swirls, and per-region postcard pictures
// rendered with the game's own world renderer.
import { clamp, lerp, smoothstep, texNoise } from '../core/util.js';
import { drawBaseMap } from '../radar/geo.js';
import { WorldView } from '../world/view.js';
import { routeLenKm } from '../world/route.js';

const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
// band: 0 below a, 1 above b
const band = (v, a, b) => smoothstep(a, b, v);

// Biome colour for a land point. Broad, recognisable zones rather than real land cover.
function landColour(lat, lon0, n1, n2) {
  const lon = lon0 + (n1 - 0.5) * 3.2; // ragged biome edges
  const forest = [46, 88, 40], forestDk = [34, 70, 34], prairie = [118, 128, 66], tan = [156, 140, 92];
  const desert = [186, 152, 104], red = [176, 120, 80], mountain = [104, 96, 70], rock = [150, 140, 116];
  const boreal = [36, 64, 40], tundra = [122, 120, 98], ice = [222, 226, 230], tropic = [40, 96, 46];
  // east of the plains: forest, a little lighter in the south-east and the Corn Belt
  let c = mixc(forest, [70, 110, 52], clamp(n1 * 1.2 - 0.1, 0, 1));
  const corn = band(lon, -96, -93) * (1 - band(lon, -86, -83)) * band(lat, 38, 40) * (1 - band(lat, 44, 46));
  c = mixc(c, [96, 122, 60], corn * 0.7);
  // the plains: yellow-green turning tan towards the High Plains, browner in Texas
  const plains = 1 - band(lon, -98, -95);
  c = mixc(c, mixc(prairie, tan, band(lon, -101, -104)), plains);
  c = mixc(c, [150, 128, 84], plains * band(-lat, -34, -31) * 0.6);
  // the Rockies and the intermountain west
  const west = 1 - band(lon, -106, -103.5);
  const mtn = clamp(0.35 + (n2 - 0.5) * 2.2, 0, 1);
  let wc = mixc(mountain, rock, mtn);
  if (n2 > 0.8 && lat > 37) wc = mixc(wc, ice, clamp((n2 - 0.8) * 4, 0, 0.6)); // snowcaps
  // deserts: Great Basin tan, the south-west orange-red, Sonora/Chihuahua
  const dry = (1 - band(lat, 40, 43)) * band(lon, -121, -118.5);
  wc = mixc(wc, mixc(desert, red, band(-lat, -37, -34) * clamp(n1 * 1.4, 0, 1)), dry * (0.55 + 0.45 * (1 - mtn)));
  // Pacific north-west forests, California's valleys and coast
  wc = mixc(wc, forestDk, (1 - band(lon, -122, -119.5)) * band(lat, 40, 42.5));
  wc = mixc(wc, [138, 136, 84], (1 - band(lon, -121.5, -119.5)) * (1 - band(lat, 38.5, 40.5)) * band(lat, 34, 35.5) * 0.7);
  c = mixc(c, wc, west);
  // Mexico: dry north, green tropical south
  c = mixc(c, mixc(desert, tropic, 1 - band(lat, 19, 23)), (1 - band(lat, 28.5, 31.5)) * (1 - band(lon, -97, -95)) * (1 - band(-lon, 87, 90)));
  c = mixc(c, tropic, (1 - band(lat, 22, 26)) * band(lon, -92, -89));
  // Florida, the Caribbean: lush
  c = mixc(c, [54, 104, 48], (1 - band(lat, 29, 31)) * band(lon, -88, -86));
  // Canada: boreal forest, then tundra and ice
  c = mixc(c, mixc(boreal, forestDk, n1), band(lat, 48.5, 52));
  c = mixc(c, tundra, band(lat, 58, 63) * (0.6 + 0.4 * n1));
  c = mixc(c, ice, band(lat, 66, 72));
  // texture
  const k = 0.84 + n1 * 0.22 + (n2 - 0.5) * 0.1;
  return [c[0] * k, c[1] * k, c[2] * k];
}

const cache = new Map();
// Draw the terrain map for the view into ctx (full canvas size).
export function drawTerrainMap(ctx, view) {
  const key = view.key();
  let img = cache.get(key);
  if (!img) {
    const S = 2; // compute at half resolution, then scale up smoothly
    const w = Math.max(2, Math.ceil(view.w / S)), h = Math.max(2, Math.ceil(view.h / S));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d');
    const sv = Object.create(Object.getPrototypeOf(view)); Object.assign(sv, view, { w, h, scale: view.scale / S });
    drawBaseMap(g, sv, { ocean: '#0000ff', land: '#00ff00', lake: '#0000ff', state: 'rgba(0,0,0,0)', country: 'rgba(0,0,0,0)' });
    const id = g.getImageData(0, 0, w, h), d = id.data;
    const land = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) land[i] = d[i * 4 + 1] / 255;
    // coast distance (blurred land mask) for shallow water and beaches
    const blur = (src, r) => {
      const a = new Float32Array(w * h), b = new Float32Array(w * h);
      for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x <= r; x++) s += src[y * w + clamp(x, 0, w - 1)]; for (let x = 0; x < w; x++) { a[y * w + x] = s / (2 * r + 1); s += src[y * w + clamp(x + r + 1, 0, w - 1)] - src[y * w + clamp(x - r, 0, w - 1)]; } }
      for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += a[clamp(y, 0, h - 1) * w + x]; for (let y = 0; y < h; y++) { b[y * w + x] = s / (2 * r + 1); s += a[clamp(y + r + 1, 0, h - 1) * w + x] - a[clamp(y - r, 0, h - 1) * w + x]; } }
      return b;
    };
    const near = blur(land, Math.max(2, Math.round(w / 90)));
    for (let y = 0; y < h; y++) {
      const [lat] = sv.toLL(0, y);
      for (let x = 0; x < w; x++) {
        const i = y * w + x, o = i * 4;
        const lon = sv.toLL(x, y)[1];
        let c;
        if (land[i] > 0.5) {
          const n1 = texNoise(lon * 6 + 40, lat * 6 + 9) * 0.55 + texNoise(lon * 24, lat * 24) * 0.3 + texNoise(lon * 90 + 5, lat * 90) * 0.15;
          const n2 = texNoise(lon * 14 + 7, lat * 18 + 3) * 0.45 + texNoise(lon * 50 + 1, lat * 60) * 0.35 + texNoise(lon * 140, lat * 140 + 2) * 0.2;
          c = landColour(lat, lon, n1, n2);
        } else {
          const sh = clamp(near[i] * 2.2, 0, 1), n = texNoise(lon * 4 + 3, lat * 4 + 1);
          c = mixc([14, 42, 82], [26, 70, 112], clamp(n * 0.8 + (lat - 20) / 60, 0, 1));
          c = mixc(c, [52, 128, 150], sh * sh * 0.8);
        }
        d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255;
      }
    }
    g.putImageData(id, 0, 0);
    img = cv;
    if (cache.size > 6) cache.clear();
    cache.set(key, img);
  }
  ctx.save(); ctx.imageSmoothingEnabled = true; ctx.drawImage(img, 0, 0, view.w, view.h); ctx.restore();
  // borders on top: faint state lines, brighter national borders
  drawBaseMap(ctx, Object.assign(Object.create(Object.getPrototypeOf(view)), view), { ocean: 'rgba(0,0,0,0)', land: 'rgba(0,0,0,0)', lake: 'rgba(0,0,0,0)', state: 'rgba(255,255,255,0.16)', country: 'rgba(255,255,255,0.42)', stateW: Math.max(1, view.w / 1400), countryW: Math.max(1.2, view.w / 900) });
}

// A tropical cyclone as seen from orbit: spiral bands around a clear eye.
export function drawCycloneSwirl(ctx, x, y, r, cat = 1, rot = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  const g = ctx.createRadialGradient(0, 0, r * 0.05, 0, 0, r);
  g.addColorStop(0, 'rgba(255,255,255,0.0)'); g.addColorStop(0.12, 'rgba(250,252,255,0.95)'); g.addColorStop(0.45, 'rgba(235,240,248,0.75)'); g.addColorStop(1, 'rgba(230,236,245,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
  ctx.lineCap = 'round';
  for (let arm = 0; arm < 4; arm++) {
    ctx.beginPath();
    for (let k = 0; k <= 60; k++) {
      const t = k / 60, a = arm * Math.PI / 2 + t * 4.6, rr = r * (0.14 + t * 1.15);
      const px = Math.cos(a) * rr, py = Math.sin(a) * rr * 0.92;
      k ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.strokeStyle = `rgba(245,248,255,${0.5 + cat * 0.06})`; ctx.lineWidth = r * 0.16; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = r * 0.06; ctx.stroke();
  }
  // eye
  ctx.fillStyle = 'rgba(30,60,90,0.85)'; ctx.beginPath(); ctx.arc(0, 0, r * (0.05 + cat * 0.008), 0, 7); ctx.fill();
  ctx.restore();
}

// Postcard picture of a region, from the game's own side-view renderer (cached).
const pics = new Map();
const DEMO = { id: 90002, seed: 515, type: 'supercell', intensity: 0.85, stage: 'mature', radius: 16, dir: 60 };
export function regionPicture(R) {
  if (pics.has(R.id)) return pics.get(R.id);
  const W = 560, cv = document.createElement('canvas'); cv.width = W; cv.height = 360;
  try {
    const view = new WorldView(R, { seed: 11, season: 'summer' });
    const Wd = view.world;
    const len = routeLenKm(R) * 1000 / 60;
    let x = len * 0.5; for (let k = 0; k < 40 && Wd.towns.some(t => Math.abs(t.x - x) < t.half + 380); k++) x += 230;
    Wd.noPoles = true;
    const p = { cam: { x, sx: W / 2, t: 0 }, hour: 18.6, annual: 0.5, cover: 0.45, gloom: 0.3, fog: 0, heat: 0, dt: 1 / 60,
      storms: [{ s: DEMO, along: 2, cross: 30, flip: false }], wet: 0, snowCover: 0, visibility: 1400, wind: 14, windX: -20,
      rain: 0, snow: 0, hail: 0, traffic: [], debris: [], vehicles: [], cumulus: 0.5 };
    const ctx = cv.getContext('2d');
    for (let i = 0; i < 3; i++) view.render(ctx, W, p);
  } catch (e) { console.warn('region picture', e); }
  pics.set(R.id, cv);
  return cv;
}
