// Shared math, random, noise and colour helpers.
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => clamp((v - a) / (b - a), 0, 1);
export const smooth = t => t * t * (3 - 2 * t);
export const smoothstep = (a, b, v) => smooth(invLerp(a, b, v));
export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;
export const wrapAngle = a => ((a % 360) + 540) % 360 - 180;

export function mulberry(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function hash2(x, y, s = 0) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export const hash1 = (x, s = 0) => hash2(x, 0x9e37, s);
export const pick = (rng, arr) => arr[Math.floor(rng() * arr.length) % arr.length];
export const range = (rng, a, b) => a + (b - a) * rng();
export const irange = (rng, a, b) => Math.floor(a + (b - a + 1) * rng());
export function weighted(rng, items) { // [[item, weight], ...]
  let t = 0; for (const [, w] of items) t += w;
  let r = rng() * t;
  for (const [it, w] of items) { r -= w; if (r <= 0) return it; }
  return items[items.length - 1][0];
}

// 1D/2D value noise, deterministic.
export function noise1(x, s = 0) {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return lerp(hash1(i, s), hash1(i + 1, s), u);
}
export function noise2(x, y, s = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, s), b = hash2(ix + 1, iy, s), c = hash2(ix, iy + 1, s), d = hash2(ix + 1, iy + 1, s);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}
export function fbm2(x, y, oct = 4, s = 0) {
  let v = 0, a = 0.5, f = 1, t = 0;
  for (let i = 0; i < oct; i++) { v += a * noise2(x * f, y * f, s + i * 17); t += a; a *= 0.5; f *= 2.03; }
  return v / t;
}
export function fbm1(x, oct = 3, s = 0) {
  let v = 0, a = 0.5, f = 1, t = 0;
  for (let i = 0; i < oct; i++) { v += a * noise1(x * f, s + i * 31); t += a; a *= 0.5; f *= 2.1; }
  return v / t;
}

// Fast tileable noise texture for heavy per-pixel use (radar rendering).
export const NOISE_N = 256;
export const NOISE_TEX = (() => {
  const N = NOISE_N, t = new Float32Array(N * N);
  // tileable fbm by sampling noise on a torus via wrapped lattice
  const lat = (x, y, p, s) => hash2(((x % p) + p) % p, ((y % p) + p) % p, s);
  const vn = (x, y, p, s) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    return lerp(lerp(lat(ix, iy, p, s), lat(ix + 1, iy, p, s), ux), lerp(lat(ix, iy + 1, p, s), lat(ix + 1, iy + 1, p, s), ux), uy);
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let v = 0, a = 0.5, tot = 0;
    for (let o = 0; o < 5; o++) { const p = 8 << o; v += a * vn(x / N * p, y / N * p, p, o * 13); tot += a; a *= 0.52; }
    t[y * N + x] = v / tot;
  }
  // normalise to 0..1
  let mn = 1, mx = 0; for (const v of t) { if (v < mn) mn = v; if (v > mx) mx = v; }
  for (let i = 0; i < t.length; i++) t[i] = (t[i] - mn) / (mx - mn);
  return t;
})();
export function texNoise(x, y) { // bilinear sample, x/y in texels, wraps
  const N = NOISE_N;
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const x0 = ix & (N - 1), y0 = iy & (N - 1), x1 = (x0 + 1) & (N - 1), y1 = (y0 + 1) & (N - 1);
  const T = NOISE_TEX;
  const a = T[y0 * N + x0], b = T[y0 * N + x1], c = T[y1 * N + x0], d = T[y1 * N + x1];
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

// Colours
const _rgbCache = new Map();
export function rgb(hex) {
  let c = _rgbCache.get(hex);
  if (c) return c;
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map(ch => ch + ch).join('');
  c = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  _rgbCache.set(hex, c);
  return c;
}
const hx = v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
export const toHex = (r, g, b) => '#' + hx(r) + hx(g) + hx(b);
export function mix(a, b, t) { const A = rgb(a), B = rgb(b); return toHex(lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)); }
export function shade(hex, amt) { return amt >= 0 ? mix(hex, '#ffffff', amt) : mix(hex, '#070a16', -amt); }
// pixel-art style ramp: shadows shift cool, highlights shift warm
export function ramp(hex, amt) {
  if (amt < 0) return mix(mix(hex, '#1b1640', -amt * 0.5), '#05060c', -amt * 0.6);
  return mix(mix(hex, '#fff3c8', amt * 0.6), '#ffffff', amt * 0.35);
}
export function rgba(hex, a) { const c = rgb(hex); return `rgba(${c[0]},${c[1]},${c[2]},${a})`; }

export function fmtMoney(v) { return '$' + Math.round(v).toLocaleString('en-US'); }
export function fmtNum(v) { return Math.round(v).toLocaleString('en-US'); }
export function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const k in attrs) {
    const v = attrs[k];
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return e;
}
export function html(strings, ...vals) { // tagged template -> DocumentFragment root element
  const t = document.createElement('template');
  t.innerHTML = strings.reduce((a, s, i) => a + s + (i < vals.length ? vals[i] : ''), '').trim();
  return t.content.firstElementChild;
}
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Great-circle helpers (km)
export const EARTH_R = 6371;
export function haversine(lat1, lon1, lat2, lon2) {
  const p1 = lat1 * DEG, p2 = lat2 * DEG, dp = (lat2 - lat1) * DEG, dl = (lon2 - lon1) * DEG;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(a)));
}
export function bearing(lat1, lon1, lat2, lon2) { // degrees clockwise from north
  const p1 = lat1 * DEG, p2 = lat2 * DEG, dl = (lon2 - lon1) * DEG;
  const y = Math.sin(dl) * Math.cos(p2), x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return (Math.atan2(y, x) / DEG + 360) % 360;
}
// Local flat-earth offset: move (lat,lon) by dx km east, dy km north
export function offsetLL(lat, lon, dxKm, dyKm) {
  return [lat + dyKm / 111.2, lon + dxKm / (111.2 * Math.cos(lat * DEG))];
}
export function llToLocal(lat0, lon0, lat, lon) { // km east, km north
  return [(lon - lon0) * 111.2 * Math.cos(lat0 * DEG), (lat - lat0) * 111.2];
}
export const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
export const compass = deg => COMPASS[Math.round(((deg % 360) + 360) % 360 / 22.5) % 16];
