// Shared weather simulation. One instance drives the national radar, the driving world,
// missions and the forecast desk. All positions are real latitude/longitude; all times
// are game minutes. Nothing here is real-world data: it is a stylised but physically
// motivated simulation (ingredients -> storm mode -> lifecycle).
import { clamp, lerp, smoothstep, mulberry, range, irange, pick, weighted, texNoise, offsetLL, haversine, DEG, fbm2, noise1, hash1 } from '../core/util.js';
import { GEO } from '../data/geo.js';
import { REGIONS } from '../data/regions.js';
import { START_DATE } from '../core/state.js';

export const TYPES = {
  thunderstorm: { label: 'Thunderstorm', conv: true, color: '#ffd54a' },
  multicell: { label: 'Multicell Cluster', conv: true, color: '#ffb03a' },
  supercell: { label: 'Supercell', conv: true, color: '#ff4b3a' },
  squall: { label: 'Squall Line', conv: true, color: '#ff8a3a' },
  tropical: { label: 'Tropical Storm', conv: true, color: '#3ad7ff' },
  hurricane: { label: 'Hurricane', conv: true, color: '#c86bff' },
  blizzard: { label: 'Blizzard', snow: true, color: '#d8ecff' },
  snow: { label: 'Snowstorm', snow: true, color: '#9cc8ff' },
  rain: { label: 'Rain Shield', color: '#58c26a' },
  fog: { label: 'Dense Fog', noRadar: true, color: '#b9c2cf' },
  heat: { label: 'Heat Wave', noRadar: true, color: '#ff7a3a' },
};
const HURRICANE_NAMES = ['Ana', 'Bram', 'Celine', 'Dorian', 'Elsa', 'Fabian', 'Gaia', 'Hector', 'Isla', 'Jonah', 'Kira', 'Leon', 'Maren', 'Nolan', 'Opal', 'Pierce', 'Rhea', 'Silas', 'Tessa', 'Vance', 'Wren'];

// Point-in-polygon test against US land (for land/sea decisions)
const US_POLYS = GEO.us;
const US_BB = US_POLYS.map(r => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let i = 0; i < r.length; i += 2) { a = Math.min(a, r[i]); c = Math.max(c, r[i]); b = Math.min(b, r[i + 1]); d = Math.max(d, r[i + 1]); } return [a, b, c, d]; });
const _landCache = new Map();
export function isLand(lat, lon) {
  const key = (Math.round(lat * 4) << 12) ^ Math.round((lon + 180) * 4);
  let v = _landCache.get(key);
  if (v !== undefined) return v;
  v = false;
  const la = Math.round(lat * 4) / 4, lo = Math.round(lon * 4) / 4;
  for (let p = 0; p < US_POLYS.length && !v; p++) {
    const bb = US_BB[p]; if (lo < bb[0] || lo > bb[2] || la < bb[1] || la > bb[3]) continue;
    const r = US_POLYS[p]; let ins = false;
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const xi = r[i], yi = r[i + 1], xj = r[j], yj = r[j + 1];
      if (((yi > la) !== (yj > la)) && (lo < (xj - xi) * (la - yi) / (yj - yi) + xi)) ins = !ins;
    }
    v = ins;
  }
  // Canada/Mexico interior counts as land for weather purposes
  if (!v && lat > 49 && lon > -124 && lon < -66) v = true;
  if (!v && lat < 31.8 && lat > 18 && lon < -97.5 && lon > -117) v = lon < -98.5 || lat > 26;
  _landCache.set(key, v);
  return v;
}

// NEXRAD sites used as the origin for simulated velocity scans.
export const RADAR_SITES = [
  ['KTLX', 'Oklahoma City', 35.33, -97.28], ['KICT', 'Wichita', 37.65, -97.44], ['KEAX', 'Kansas City', 38.81, -94.26], ['KFWS', 'Dallas/Ft Worth', 32.57, -97.3],
  ['KLBB', 'Lubbock', 33.65, -101.81], ['KHGX', 'Houston', 29.47, -95.08], ['KLCH', 'Lake Charles', 30.13, -93.22], ['KLIX', 'New Orleans', 30.34, -89.83],
  ['KFTG', 'Denver', 39.79, -104.55], ['KCYS', 'Cheyenne', 41.15, -104.81], ['KPUX', 'Pueblo', 38.46, -104.18], ['KLOT', 'Chicago', 41.6, -88.08],
  ['KGRR', 'Grand Rapids', 42.89, -85.54], ['KDTX', 'Detroit', 42.7, -83.47], ['KAMX', 'Miami', 25.61, -80.41], ['KMLB', 'Melbourne', 28.11, -80.65],
  ['KTBW', 'Tampa', 27.71, -82.4], ['KFFC', 'Atlanta', 33.36, -84.57], ['KOKX', 'New York', 40.87, -72.86], ['KLWX', 'Sterling', 38.98, -77.48],
  ['KMPX', 'Minneapolis', 44.85, -93.57], ['KOAX', 'Omaha', 41.32, -96.37], ['KAMA', 'Amarillo', 35.23, -101.71], ['KDDC', 'Dodge City', 37.76, -99.97],
  ['KATX', 'Seattle', 48.19, -122.5], ['KMUX', 'San Francisco', 37.16, -121.9], ['KSOX', 'Los Angeles', 33.82, -117.64], ['KIWA', 'Phoenix', 33.29, -111.67],
  ['KLSX', 'St. Louis', 38.7, -90.68], ['KBMX', 'Birmingham', 33.17, -86.77], ['KNQA', 'Memphis', 35.34, -89.87], ['KBOX', 'Boston', 41.96, -71.14],
];

export function nearestSite(lat, lon) {
  let best = RADAR_SITES[0], bd = 1e9;
  for (const s of RADAR_SITES) { const d = haversine(lat, lon, s[2], s[3]); if (d < bd) { bd = d; best = s; } }
  return best;
}

function seasonPhaseOf(t) { const d = new Date(START_DATE + t * 60000); return (d - Date.UTC(d.getUTCFullYear(), 0, 1)) / (365.25 * 86400000); }
function hourOf(t) { return ((t / 60) % 24 + 24) % 24; }
function localHour(t, lon) { return ((hourOf(t) + (lon + 90) / 15) % 24 + 24) % 24; } // game clock is US Central time

export class WeatherEngine {
  constructor(seed = 1) {
    this.seed = seed;
    this.rng = mulberry(seed);
    this.systems = [];
    this.strikes = [];      // {lat, lon, t, sys}
    this.tracks = [];       // tornado damage tracks {id, ef, pts:[[lat,lon]], t0, t1, sys}
    this.fronts = [];       // synoptic troughs: {lon, spd, amp, lat0, tilt}
    this.nextId = 1;
    this.hurricaneIdx = 0;
    this.time = 0;
    this.history = [];      // radar loop snapshots handled by radar module
    this.events = [];       // recent notable events for news ticker
    this.newStrikes = [];   // strikes generated this update (consumed by world)
  }

  // ---------------- persistence ----------------
  serialize() {
    return { seed: this.seed, systems: this.systems, tracks: this.tracks.slice(-40), fronts: this.fronts, nextId: this.nextId, hurricaneIdx: this.hurricaneIdx, time: this.time };
  }
  static load(o) {
    const e = new WeatherEngine(o.seed);
    Object.assign(e, { systems: o.systems || [], tracks: o.tracks || [], fronts: o.fronts || [], nextId: o.nextId || 1, hurricaneIdx: o.hurricaneIdx || 0, time: o.time || 0 });
    e.rng = mulberry((o.seed ^ (o.time | 0)) >>> 0);
    return e;
  }

  // ---------------- environment (ingredients) ----------------
  // Returns the thermodynamic/kinematic environment at a point. Used for spawning,
  // the forecast desk and the driving world's ambient conditions.
  env(lat, lon, t = this.time) {
    const s = seasonPhaseOf(t);
    const annual = -Math.cos(2 * Math.PI * (s - 0.045)); // -1 mid Jan, +1 mid Jul
    const springness = Math.exp(-Math.pow((s - 0.37) / 0.12, 2)); // peaks mid May
    const lh = localHour(t, lon);
    const diurnal = Math.sin(2 * Math.PI * (lh - 9) / 24); // max 15:00
    // high terrain west of 104W, but the low Sonoran/Mojave desert (S Arizona, SE California) is hot, not alpine
    const elev = lon < -104 && lon > -120 ? clamp((-104 - lon) / 4, 0, 1) * smoothstep(32.5, 35.5, lat) : 0;
    const desert = lon < -109 && lon > -118 ? smoothstep(36, 33.5, lat) : 0;
    let temp = 64 + annual * (14 + (lat - 25) * 0.75) - (lat - 33) * 1.3 - elev * 12 + desert * 8 + diurnal * (9 + 4 * (1 - this.cloudiness(lat, lon)));
    // Gulf / Atlantic moisture source
    const gulf = Math.exp(-Math.pow((lat - 28) / (7 + 4 * Math.max(0, annual)), 2)) * smoothstep(-106, -98, lon) * (1 - smoothstep(-78, -72, lon) * 0.4);
    const atl = Math.exp(-Math.pow((lon + 76) / 4, 2)) * smoothstep(48, 30, lat) * 0.6;
    let moist = clamp(gulf + atl, 0, 1);
    // dryline in spring/early summer over the southern high plains
    const drylineLon = -101.5 + 1.5 * Math.sin(t / 1440 * 0.9 + this.seed) + diurnal * 0.8;
    const dry = smoothstep(drylineLon + 0.6, drylineLon - 0.8, lon) * (lat < 42 ? 1 : 0.5);
    moist *= 1 - dry * 0.85;
    let lift = 0.15 + dry * 0 + Math.exp(-Math.pow((lon - drylineLon) / 0.8, 2)) * springness * 0.6 * (lat > 30 && lat < 41 ? 1 : 0.3);
    let shear = 12 + springness * 22 + Math.max(0, -annual) * 20 + (lat - 30) * 0.6;
    // moving troughs / cold fronts
    for (const f of this.fronts) {
      const fl = f.lon + (lat - f.lat0) * f.tilt;
      const dx = lon - fl;
      const near = Math.exp(-Math.pow(dx / 1.6, 2));
      lift += near * 0.75 * f.amp;
      if (dx < 0) { moist *= 1 - 0.7 * smoothstep(0, -3, dx) * f.amp; temp -= 14 * smoothstep(0, -4, dx) * f.amp; }
      else { moist = Math.min(1, moist + 0.35 * f.amp * Math.exp(-dx / 8) * smoothstep(52, 35, lat)); }
      shear += 26 * f.amp * Math.exp(-Math.pow(dx / 6, 2)) * smoothstep(28, 36, lat);
    }
    // sea-breeze lift for Florida & Gulf coast in summer afternoons
    const fl = (lat < 31 && lon > -88 && lon < -79.5) || (lat < 30.8 && lon > -97.5 && lon < -88);
    if (fl) lift += 0.45 * Math.max(0, annual) * Math.max(0, diurnal);
    // terrain lift on the Front Range
    if (lon > -106 && lon < -103.5 && lat > 36 && lat < 43) lift += 0.3 * Math.max(0, diurnal) * (0.5 + 0.5 * Math.max(0, annual));
    const dew = clamp(22 + moist * 54 + annual * 6 - elev * 14, -10, 80);
    const dewDep = Math.max(0, temp - dew);
    temp = Math.max(temp, dew);
    const cape = clamp((dew - 48) * 95 + (temp - 70) * 22, 0, 5500) * (0.55 + 0.45 * Math.max(0, diurnal + 0.2));
    const lcl = dewDep * 222; // feet, rough
    const lclF = clamp((2000 - lcl) / 1000 + 1, 0, 2) / 2;
    const scp = (cape / 1000) * (shear / 40) * Math.min(1, lift * 1.4);
    const stp = (cape / 1500) * clamp((shear - 25) / 25, 0, 2) * lclF * Math.min(1, lift * 1.5) * (shear > 30 ? 1 : 0.4);
    const snowy = temp < 34;
    return { temp, dew, moist, cape, shear, lift: clamp(lift, 0, 1.5), scp, stp, lcl, snowy, annual, springness, diurnal, lh };
  }
  cloudiness(lat, lon) { // cheap cloud cover proxy from systems
    let c = 0;
    for (const s of this.systems) { if (TYPES[s.type].noRadar) continue; const d = haversine(lat, lon, s.lat, s.lon); c = Math.max(c, clamp(1 - d / (s.radius * 2.2), 0, 1)); }
    return c;
  }

  // ---------------- spawning ----------------
  spawn(type, lat, lon, opt = {}) {
    const r = this.rng;
    const env = this.env(lat, lon);
    const sp = { id: this.nextId++, type, lat, lon, age: 0, seed: (r() * 1e6) | 0, discovered: false, born: this.time };
    // motion follows the mid-level steering flow: SW -> NE in the warm season over the plains
    const steer = 45 + (env.annual < 0 ? 20 : 0) + (lon < -100 ? 10 : 0) + range(r, -25, 25);
    switch (type) {
      case 'thunderstorm': Object.assign(sp, { radius: range(r, 7, 13), life: range(r, 60, 170), speed: range(r, 12, 35), dir: steer + range(r, -20, 20), maxI: range(r, 0.35, 0.7) }); break;
      case 'multicell': Object.assign(sp, { radius: range(r, 18, 32), life: range(r, 180, 360), speed: range(r, 20, 45), dir: steer, maxI: range(r, 0.55, 0.8), cells: Array.from({ length: irange(r, 3, 6) }, () => ({ u: range(r, -1, 1), v: range(r, -1, 1), ph: r(), sz: range(r, 0.35, 0.6) })) }); break;
      case 'supercell': Object.assign(sp, { radius: range(r, 14, 22), life: range(r, 200, 420), speed: range(r, 30, 60), dir: steer + 15 + range(r, -10, 15), maxI: range(r, 0.75, 1), torPot: clamp(env.stp * range(r, 0.5, 1.3), 0, 3), tornado: null, torCount: 0, cooldown: range(r, 30, 90) }); break;
      case 'squall': Object.assign(sp, { radius: 30, length: range(r, 160, 520), life: range(r, 360, 840), speed: range(r, 40, 75), dir: steer + 30 + range(r, -10, 20), maxI: range(r, 0.65, 0.95), bow: range(r, 0.05, 0.35) }); break;
      case 'tropical': case 'hurricane': {
        const cat = type === 'hurricane' ? irange(r, 1, 4) : 0;
        Object.assign(sp, { radius: type === 'hurricane' ? range(r, 230, 380) : range(r, 170, 280), life: range(r, 3 * 1440, 6 * 1440), speed: range(r, 12, 24), dir: range(r, 285, 320), maxI: type === 'hurricane' ? 0.6 + cat * 0.1 : 0.5, cat, name: HURRICANE_NAMES[this.hurricaneIdx++ % HURRICANE_NAMES.length], eye: range(r, 14, 28) });
        break;
      }
      case 'blizzard': Object.assign(sp, { radius: range(r, 240, 420), life: range(r, 720, 1800), speed: range(r, 25, 50), dir: range(r, 50, 100), maxI: range(r, 0.7, 1) }); break;
      case 'snow': Object.assign(sp, { radius: range(r, 140, 320), life: range(r, 480, 1300), speed: range(r, 20, 45), dir: range(r, 60, 110), maxI: range(r, 0.45, 0.8) }); break;
      case 'rain': Object.assign(sp, { radius: range(r, 140, 420), life: range(r, 480, 1300), speed: range(r, 20, 45), dir: steer + range(r, -20, 30), maxI: range(r, 0.35, 0.6), stretch: range(r, 1.2, 2.4) }); break;
      case 'fog': Object.assign(sp, { radius: range(r, 60, 180), life: range(r, 180, 480), speed: range(r, 0, 8), dir: range(r, 0, 360), maxI: range(r, 0.6, 1) }); break;
      case 'heat': Object.assign(sp, { radius: range(r, 280, 600), life: range(r, 2 * 1440, 5 * 1440), speed: range(r, 2, 10), dir: range(r, 40, 120), maxI: range(r, 0.6, 1) }); break;
    }
    Object.assign(sp, opt);
    sp.intensity = opt.intensity ?? (opt.startMature ? sp.maxI : 0.05);
    if (opt.startMature) sp.age = sp.life * 0.3;
    sp.stage = 'developing';
    this.systems.push(sp);
    return sp;
  }

  stormDay(t = this.time) { return Math.floor(t / 1440); }

  // Pick a spawn location for convective weather, biased toward favourable ingredients.
  trySpawn(focus) {
    const r = this.rng;
    const s = seasonPhaseOf(this.time);
    const annual = -Math.cos(2 * Math.PI * (s - 0.045));
    const conv = this.systems.filter(x => TYPES[x.type].conv).length;
    const winter = annual < -0.35;
    const counts = {}; for (const x of this.systems) counts[x.type] = (counts[x.type] || 0) + 1;
    const total = this.systems.length;
    if (total > 46) return;
    // 1) convective candidates
    const nCand = 10;
    let best = null, bestScore = 0;
    for (let i = 0; i < nCand; i++) {
      let lat, lon;
      if (focus && i < 5) { [lat, lon] = offsetLL(focus.lat, focus.lon, range(r, -450, 450), range(r, -350, 350)); }
      else { lat = range(r, 25, 48.5); lon = range(r, -123, -69); }
      if (!isLand(lat, lon)) continue;
      const e = this.env(lat, lon);
      if (e.snowy) continue;
      const score = Math.max(0, (e.cape / 2500) * e.lift + (focus && i < 5 ? focus.boost || 0 : 0)) * range(r, 0.6, 1.4);
      if (score > bestScore) { bestScore = score; best = { lat, lon, e }; }
    }
    if (best && bestScore > 0.22 && conv < 26) {
      const e = best.e;
      let type = 'thunderstorm';
      const w = [['thunderstorm', 3], ['multicell', 1.6 + e.cape / 2500]];
      if (e.shear > 30) w.push(['supercell', (e.scp + (focus && focus.regionClimate ? (focus.regionClimate.supercell || 0) * 0.3 : 0)) * 1.4]);
      if (e.shear > 26 && e.lift > 0.6) w.push(['squall', 0.9 * e.lift]);
      type = weighted(r, w);
      if (type === 'squall' && (counts.squall || 0) >= 3) type = 'multicell';
      this.spawn(type, best.lat, best.lon);
    }
    // 2) large-scale systems keep national coverage realistic
    if ((counts.rain || 0) < (winter ? 3 : 4) && r() < 0.06) {
      const lat = range(r, 33, 49), lon = range(r, -124, -72);
      const e = this.env(lat, lon);
      this.spawn(e.snowy ? 'snow' : 'rain', lat, lon);
    }
    if (winter || (annual < -0.1 && r() < 0.5)) {
      if ((counts.snow || 0) + (counts.blizzard || 0) < 3 && r() < 0.05) {
        const lat = range(r, 38, 48), lon = range(r, -112, -76);
        this.spawn(r() < 0.35 ? 'blizzard' : 'snow', lat, lon);
      }
    }
    // tropical season Jun-Nov
    if (s > 0.42 && s < 0.9 && (counts.tropical || 0) + (counts.hurricane || 0) < 2 && r() < 0.0035 * (1 + Math.max(0, annual))) {
      const lat = range(r, 20.5, 25.5), lon = range(r, -88, -72);
      this.spawn(r() < 0.45 ? 'hurricane' : 'tropical', lat, lon, { intensity: 0.4 });
    }
    // fog: night/morning, humid
    const hr = hourOf(this.time);
    if ((hr > 22 || hr < 9) && (counts.fog || 0) < 3 && r() < 0.02) {
      const lat = range(r, 28, 45), lon = range(r, -100, -76);
      if (isLand(lat, lon) && this.env(lat, lon).moist > 0.35) this.spawn('fog', lat, lon);
    }
    if (annual > 0.55 && (counts.heat || 0) < 1 && r() < 0.004) {
      this.spawn('heat', range(r, 30, 38), range(r, -102, -90));
    }
  }

  ensureFronts() {
    const r = this.rng;
    this.fronts = this.fronts.filter(f => f.lon < -62);
    while (this.fronts.length < 2) {
      const last = this.fronts.length ? Math.min(...this.fronts.map(f => f.lon)) : -95;
      this.fronts.push({ lon: Math.min(last - range(r, 14, 22), -110), spd: range(r, 0.28, 0.48), amp: range(r, 0.5, 1), lat0: 40, tilt: range(r, 0.2, 0.7) });
    }
  }

  // Advance the simulation by dt game minutes.
  update(dt, focus) {
    if (dt <= 0) return;
    // sub-step large jumps (e.g. sleeping) in 10-minute steps
    if (dt > 10) { let left = dt; while (left > 0) { const st = Math.min(10, left); this.update(st, focus); left -= st; } return; }
    this.time += dt;
    this.newStrikes.length = 0;
    this.ensureFronts();
    for (const f of this.fronts) f.lon += f.spd * dt / 60; // degrees of longitude per hour
    // spawn attempts roughly every 6 game minutes
    this._spawnAcc = (this._spawnAcc || 0) + dt;
    while (this._spawnAcc >= 6) { this._spawnAcc -= 6; this.trySpawn(focus); }
    const r = this.rng;
    for (const s of this.systems) {
      s.age += dt;
      const f = s.age / s.life;
      // lifecycle envelope
      let env = f < 0.22 ? smoothstep(0, 0.22, f) : f < 0.72 ? 1 : 1 - smoothstep(0.72, 1, f);
      s.stage = f < 0.22 ? 'developing' : f < 0.72 ? 'mature' : 'dissipating';
      let target = s.maxI * (0.08 + 0.92 * env);
      // tropical systems respond to land/sea
      if (s.type === 'hurricane' || s.type === 'tropical') {
        const land = isLand(s.lat, s.lon);
        if (land) { s.maxI = Math.max(0.15, s.maxI - dt * 0.00035); }
        else if (s.lat < 30) { s.maxI = Math.min(1, s.maxI + dt * 0.00008); }
        if (s.type === 'tropical' && s.maxI > 0.62 && !land) { s.type = 'hurricane'; s.cat = 1; this.events.push({ t: this.time, msg: `${s.name} strengthens into a hurricane` }); }
        if (s.type === 'hurricane') s.cat = clamp(Math.round((s.intensity - 0.55) / 0.09), 1, 5);
        if (s.type === 'hurricane' && s.intensity < 0.5) { s.type = 'tropical'; s.cat = 0; }
        // recurvature: turn north then northeast as it gains latitude
        const want = s.lat < 26 ? 295 : s.lat < 30 ? 330 : 25;
        s.dir += clamp(((want - s.dir + 540) % 360) - 180, -1, 1) * dt * 0.012;
        if (s.lat > 30) s.speed = Math.min(40, s.speed + dt * 0.004);
      }
      s.intensity += (target - s.intensity) * Math.min(1, dt * 0.05);
      // motion
      const km = s.speed * dt / 60;
      const [la, lo] = offsetLL(s.lat, s.lon, km * Math.sin(s.dir * DEG), km * Math.cos(s.dir * DEG));
      s.lat = la; s.lon = lo;
      if (TYPES[s.type].conv) this.lightning(s, dt);
      if (s.type === 'supercell') this.updateTornado(s, dt);
      if (s.type === 'multicell') for (const c of s.cells) c.ph = (c.ph + dt / 70) % 1;
    }
    // remove dead systems
    const before = this.systems.length;
    this.systems = this.systems.filter(s => s.age < s.life && s.lat > 14 && s.lat < 58 && s.lon > -140 && s.lon < -50);
    if (this.systems.length !== before) { /* dissipated */ }
    // age out strikes (30 min) and tracks (2 days)
    const t = this.time;
    if (this.strikes.length > 2500) this.strikes.splice(0, this.strikes.length - 2500);
    while (this.strikes.length && t - this.strikes[0].t > 30) this.strikes.shift();
    this.tracks = this.tracks.filter(k => t - (k.t1 || t) < 2880);
    if (this.events.length > 30) this.events.splice(0, this.events.length - 30);
    void r;
  }

  lightning(s, dt) {
    const rate = (s.type === 'supercell' ? 7 : s.type === 'squall' ? 14 : s.type === 'hurricane' ? 3 : s.type === 'multicell' ? 6 : 3) * Math.pow(s.intensity, 2.2);
    let n = rate * dt;
    const r = this.rng;
    while (n > 0) {
      if (n < 1 && r() > n) break;
      n -= 1;
      let u, v; // storm frame km
      if (s.type === 'squall') { v = range(r, -0.5, 0.5) * s.length; u = this.squallBow(s, v) - range(r, 0, 25); }
      else if (s.type === 'hurricane' || s.type === 'tropical') { const a = r() * 6.283, d = range(r, 0.15, 0.9) * s.radius; u = Math.cos(a) * d; v = Math.sin(a) * d; }
      else { const a = r() * 6.283, d = Math.pow(r(), 0.7) * s.radius * (s.type === 'supercell' ? 1.6 : 1); u = Math.cos(a) * d + (s.type === 'supercell' ? s.radius * 0.4 : 0); v = Math.sin(a) * d * 0.8; }
      const [lat, lon] = this.frameToLL(s, u, v);
      const st = { lat, lon, t: this.time, sys: s.id, cg: r() < 0.3 };
      this.strikes.push(st); this.newStrikes.push(st);
    }
  }

  updateTornado(s, dt) {
    const r = this.rng;
    if (s.tornado) {
      const T = s.tornado;
      T.age += dt;
      if (T.pot == null) { T.pot = T.ef; T.cyc = 0.8; T.cycT = 0.8; T.cycAt = 0; T.wind = TOR_WIND[T.ef] * T.strength; T.maxEf = T.ef; }
      const [lat, lon] = this.frameToLL(s, T.u, T.v);
      T.lat = lat; T.lon = lon;
      // slight left turn late in life ("occlusion")
      if (T.age > T.life * 0.6) { T.v += dt * 0.08; T.u -= dt * 0.05; }
      // Intensity is not a fixed curve: the vortex goes through cycles as the parent
      // mesocyclone tightens and loosens, so the rating can rise and fall during its life.
      const f = T.age / T.life;
      const env = smooth01(f / 0.12) * (f > 0.82 ? smooth01((1 - f) / 0.18) : 1); // spin-up / rope-out
      if (T.age >= T.cycAt) { T.cycT = clamp(0.45 + r() * 0.75 + (T.cycT < 0.6 ? 0.15 : 0), 0.35, 1.18); T.cycAt = T.age + range(r, 2.5, 7); }
      T.cyc += (T.cycT - T.cyc) * Math.min(1, dt * 0.35) + (r() - 0.5) * 0.03 * Math.sqrt(dt);
      T.cyc = clamp(T.cyc, 0.3, 1.2);
      const storm = clamp(0.55 + 0.6 * (s.intensity - 0.6), 0.5, 1.05);
      const peak = TOR_PEAK[T.pot];
      T.wind = env * (60 + (peak - 60) * T.cyc * storm);
      T.strength = clamp(T.wind / Math.max(80, TOR_WIND[T.pot]), 0, 1.15);
      const ef = efFromWind(T.wind);
      if (T.age > 1 && ef !== T.ef && Math.abs(T.wind - EF_EDGE[Math.max(ef, T.ef)]) > 4) {
        T.trend = ef > T.ef ? 1 : -1; T.trendAt = T.age;
        if (ef >= 2 && ef > T.maxEf) this.events.push({ t: this.time, msg: `Tornado with cell ${cellName(s)} intensifying — now EF${ef}`, sys: s.id, tor: true });
        T.ef = ef; T.maxEf = Math.max(T.maxEf, ef);
      } else if (T.trendAt != null && T.age - T.trendAt > 3) T.trend = 0;
      // width follows strength; rope-out narrows it sharply
      T.rope = f > 0.8 ? smooth01((f - 0.8) / 0.2) : (T.strength < 0.3 ? 0.5 : 0);
      const wTarget = (0.08 + T.pot * 0.2) * (0.35 + 0.75 * clamp(T.strength, 0, 1.1)) * (1 - T.rope * 0.85);
      T.width += (wTarget - T.width) * Math.min(1, dt * 0.5);
      const track = this.tracks.find(k => k.id === T.trackId);
      if (track) {
        track.ef = Math.max(track.ef, T.ef); track.w = Math.max(track.w || 0, T.width);
        if ((T.age - (T._lastPt || 0)) >= 1) { track.pts.push([+lat.toFixed(4), +lon.toFixed(4), T.ef]); T._lastPt = T.age; }
      }
      if (T.age >= T.life || s.stage === 'dissipating' && s.intensity < 0.4) {
        if (track) { track.t1 = this.time; track.pts.push([+lat.toFixed(4), +lon.toFixed(4), T.ef]); }
        this.events.push({ t: this.time, msg: `Tornado with cell ${cellName(s)} has lifted (peak EF${T.maxEf})`, sys: s.id });
        s.tornado = null; s.cooldown = range(r, 25, 80);
      }
      return;
    }
    s.cooldown -= dt;
    if (s.cooldown > 0 || s.stage !== 'mature' || s.intensity < 0.72) return;
    const p = 0.006 * s.torPot * dt;
    if (r() < p) {
      const pot = s.torPot;
      const ef = weighted(r, [[0, 40 - pot * 8], [1, 30], [2, 14 + pot * 4], [3, 8 + pot * 4], [4, 3 + pot * 3], [5, 0.6 + pot * 1.2]]);
      const life = range(r, 5, 14) + ef * range(r, 5, 12);
      const T = { ef: 0, pot: ef, maxEf: 0, age: 0, life, u: -0.45 * s.radius, v: -0.4 * s.radius, strength: 0, wind: 0, cyc: 0.75, cycT: 0.75, cycAt: 0, trend: 0, rope: 0, width: 0.05, trackId: 'T' + s.id + '-' + (s.torCount + 1) };
      [T.lat, T.lon] = this.frameToLL(s, T.u, T.v);
      s.tornado = T; s.torCount++;
      this.tracks.push({ id: T.trackId, ef: 0, w: 0.05, pts: [[+T.lat.toFixed(4), +T.lon.toFixed(4), 0]], t0: this.time, t1: null, sys: s.id, surveyed: false });
      this.events.push({ t: this.time, msg: `Tornado reported with storm cell ${cellName(s)}`, sys: s.id, tor: true });
    }
  }

  // ---------------- geometry ----------------
  frameToLL(s, u, v) { // storm frame (u along motion, v to the left) km -> lat/lon
    const sn = Math.sin(s.dir * DEG), cs = Math.cos(s.dir * DEG);
    const dx = u * sn - v * cs, dy = u * cs + v * sn;
    return offsetLL(s.lat, s.lon, dx, dy);
  }
  squallBow(s, v) { const t = v / (s.length / 2); return s.bow * s.length * 0.35 * (1 - t * t); }

  // Reflectivity (dBZ) contributed by one system at storm-frame offsets (u, v) in km.
  // Shapes: classic supercell (core, forward flank, hook, inflow notch), multicell clusters,
  // bowing squall lines with trailing stratiform rain, spiral-banded tropical cyclones,
  // comma-shaped winter storms and broad stratiform shields.
  sysDBZ(s, u, v, dxe, dyn) {
    const I = s.intensity, R = s.radius;
    const sd = (s.seed % 997) * 0.37;
    const evo = s.age * 0.012;
    const N = (x, y, sc) => texNoise(x / sc + sd + evo, y / sc + sd * 1.3);
    switch (s.type) {
      case 'thunderstorm': {
        const n = N(u, v, 3.5), n2 = N(u + 50, v, 1.4);
        const r = Math.hypot(u / (R * 1.15), v / R) * (0.75 + 0.55 * n);
        let d = 1 - r;
        const anvil = u > 0 ? Math.exp(-Math.pow((u - R * 1.3) / (R * 1.1), 2) - Math.pow(v / (R * 0.8), 2)) * 0.45 : 0;
        d = Math.max(d, anvil * (0.6 + 0.6 * n2) - 0.1);
        if (d <= 0) return 0;
        return 8 + d * (25 + 42 * I) * (0.75 + 0.45 * n2);
      }
      case 'multicell': {
        let best = 0;
        const n2 = N(u, v, 1.3);
        for (const c of s.cells) {
          const life = Math.sin(c.ph * Math.PI);
          const cx = c.u * R * 0.8, cy = c.v * R * 0.7, cr = c.sz * R * (0.6 + 0.5 * life);
          const r = Math.hypot(u - cx, v - cy) / cr * (0.8 + 0.4 * N(u - cx, v - cy, 3));
          const d = (1 - r) * (0.5 + 0.6 * life);
          if (d > best) best = d;
        }
        const shield = 0.38 * Math.exp(-Math.pow(u / (R * 1.4), 2) - Math.pow(v / (R * 1.2), 2)) * (0.6 + 0.7 * N(u, v, 6));
        const d = Math.max(best, shield - 0.08);
        if (d <= 0) return 0;
        return 8 + d * (28 + 40 * I) * (0.78 + 0.4 * n2);
      }
      case 'supercell': {
        const n = N(u, v, 3), n2 = N(u + 20, v - 7, 1.2);
        // main precipitation core, slightly forward-left of the updraft
        const core = Math.exp(-Math.pow((u - 0.15 * R) / (0.55 * R), 2) - Math.pow((v - 0.18 * R) / (0.5 * R), 2));
        // forward-flank downdraft precip extending downstream and to the left
        const ffd = 0.62 * Math.exp(-Math.pow((u - 1.25 * R) / (1.45 * R), 2) - Math.pow((v - 0.55 * R) / (0.95 * R), 2));
        // hook echo wrapping around the mesocyclone at the rear-right flank
        const mu = -0.35 * R, mv = -0.32 * R;
        const hu = u - mu, hv = v - mv;
        const ang = Math.atan2(hv, hu), rad = Math.hypot(hu, hv);
        // arc from ~north side (pointing into storm) sweeping clockwise to the rear
        const angOk = smoothstep(-0.4, 0.6, Math.cos(ang - 2.4)) ;
        const hook = 0.8 * Math.exp(-Math.pow((rad - 0.3 * R) / (0.11 * R), 2)) * angOk;
        // weak echo region / inflow notch on the right-front flank
        const notch = Math.exp(-Math.pow((u - 0.2 * R) / (0.35 * R), 2) - Math.pow((v + 0.55 * R) / (0.3 * R), 2));
        // light anvil precipitation far downstream
        const anvil = 0.32 * Math.exp(-Math.pow((u - 2.6 * R) / (1.6 * R), 2) - Math.pow((v - 0.3 * R) / (1.2 * R), 2));
        let d = Math.max(core * (0.85 + 0.3 * n), ffd * (0.6 + 0.8 * n), hook * (0.75 + 0.4 * n2), anvil * (0.4 + 1.0 * n)) - notch * 0.55;
        d -= 0.06;
        if (d <= 0) return 0;
        const dbz = 6 + d * (34 + 44 * I) * (0.86 + 0.28 * n2);
        return dbz + (core > 0.75 && I > 0.85 ? 8 * (core - 0.75) * 4 : 0);
      }
      case 'squall': {
        const L = s.length / 2;
        const t = v / L;
        if (Math.abs(t) > 1.15) return 0;
        const taper = 1 - smoothstep(0.7, 1.12, Math.abs(t));
        const bow = this.squallBow(s, v);
        const n = N(u, v, 4), n2 = N(u + 9, v, 1.3), n3 = N(0, v, 14);
        const w = 6 + 5 * n;
        const line = Math.exp(-Math.pow((u - bow) / w, 2)) * (0.55 + 0.6 * n3) * (0.7 + 0.5 * n);
        const behind = bow - u;
        const strat = behind > 6 && behind < 70 ? 0.44 * (1 - behind / 75) * (0.5 + 0.9 * N(u, v, 9)) : 0;
        const transition = behind > 6 && behind < 22 ? -0.12 : 0;
        const d = (Math.max(line, strat + transition) - 0.07) * taper;
        if (d <= 0) return 0;
        return 8 + d * (30 + 42 * I) * (0.82 + 0.34 * n2);
      }
      case 'tropical': case 'hurricane': {
        const r = Math.hypot(dxe, dyn);
        if (r > R * 1.25) return 0;
        const th = Math.atan2(dyn, dxe);
        const n = texNoise(dxe / 9 + sd, dyn / 9 + sd), n2 = texNoise(dxe / 3 + sd, dyn / 3);
        const eye = s.type === 'hurricane' ? s.eye * (1.2 - 0.4 * I) : 0;
        const ew = eye + 12;
        const wall = s.type === 'hurricane' ? Math.exp(-Math.pow((r - ew) / (8 + 6 * n), 2)) * (0.75 + 0.3 * I) : 0;
        const rot = s.age * 0.004;
        const arms = 2;
        const spiral = Math.cos(arms * th + Math.log(r + 5) * 3.6 - rot * 6);
        const band = smoothstep(0.25, 0.95, spiral) * Math.exp(-r / (R * 0.55)) * 1.15;
        const inner = Math.exp(-Math.pow(r / (ew * 2.6), 2)) * 0.55;
        const outerEnv = 1 - smoothstep(R * 0.7, R * 1.2, r);
        const asym = 0.8 + 0.3 * Math.cos(th - 0.3); // heavier on the right-front quadrant
        let d = Math.max(wall, (band * (0.45 + 0.8 * n) + inner * n) * asym) * outerEnv;
        if (r < eye) d *= smoothstep(eye * 0.5, eye, r) * 0.4;
        d -= 0.1;
        if (d <= 0) return 0;
        return 8 + d * (30 + 30 * I) * (0.8 + 0.4 * n2);
      }
      case 'blizzard': case 'snow': {
        const n = N(u, v, 25), n2 = N(u, v, 4);
        // comma head: broad shield poleward of the low with a trailing tail
        const head = Math.exp(-Math.pow(u / (R * 0.9), 2) - Math.pow((v - R * 0.15) / (R * 0.6), 2));
        const tail = s.type === 'blizzard' ? 0.55 * Math.exp(-Math.pow((v + R * 0.6) / (R * 0.25), 2)) * smoothstep(R * 1.2, 0, Math.abs(u + R * 0.2)) : 0;
        const d = Math.max(head * (0.55 + 0.8 * n), tail * (0.5 + 0.8 * n)) - 0.22;
        if (d <= 0) return 0;
        return 6 + d * (22 + 22 * I) * (0.7 + 0.6 * n2);
      }
      case 'rain': {
        const st = s.stretch || 1.6;
        const n = N(u, v, 30), n2 = N(u, v, 5), n3 = N(u, v, 1.6);
        const r = Math.hypot(u / (R * st * 0.6), v / (R * 0.6));
        const d = (1 - r) * (0.45 + 0.9 * n) - 0.18;
        if (d <= 0) return 0;
        return 6 + d * (26 + 24 * I) * (0.65 + 0.5 * n2) * (0.85 + 0.3 * n3);
      }
    }
    return 0;
  }

  // Sample composite reflectivity at a point.
  dbzAt(lat, lon) {
    let best = 0, snow = false, src = null;
    for (const s of this.systems) {
      if (TYPES[s.type].noRadar) continue;
      const ext = (s.type === 'squall' ? s.length * 0.6 : s.type === 'supercell' ? s.radius * 4.5 : s.type === 'thunderstorm' ? s.radius * 3 : s.radius * 1.7);
      const dlat = (lat - s.lat) * 111.2; if (Math.abs(dlat) > ext) continue;
      const dxe = (lon - s.lon) * 111.2 * Math.cos(s.lat * DEG); if (Math.abs(dxe) > ext) continue;
      const sn = Math.sin(s.dir * DEG), cs = Math.cos(s.dir * DEG);
      const u = dxe * sn + dlat * cs, v = -dxe * cs + dlat * sn;
      const d = this.sysDBZ(s, u, v, dxe, dlat);
      if (d > best) { best = d; snow = !!TYPES[s.type].snow; src = s; }
    }
    return { dbz: best, snow, sys: src };
  }

  // Wind vector (m/s, east/north) at a point, for simulated velocity scans and the driving world.
  windAt(lat, lon) {
    const e = this.env(lat, lon);
    // ambient southwesterly flow, stronger with shear
    let we = 4 + e.shear * 0.12, wn = 3 + e.shear * 0.08;
    for (const s of this.systems) {
      const d = haversine(lat, lon, s.lat, s.lon);
      if (d > s.radius * 3 + (s.length || 0) * 0.6) continue;
      const dxe = (lon - s.lon) * 111.2 * Math.cos(s.lat * DEG), dyn = (lat - s.lat) * 111.2;
      const sn = Math.sin(s.dir * DEG), cs = Math.cos(s.dir * DEG);
      const u = dxe * sn + dyn * cs, v = -dxe * cs + dyn * sn;
      const I = s.intensity;
      if (s.type === 'supercell') {
        // mesocyclone: cyclonic (counter-clockwise) rotation centred on the hook
        const [mla, mlo] = this.frameToLL(s, -0.35 * s.radius, -0.32 * s.radius);
        const mx = (lon - mlo) * 111.2 * Math.cos(mla * DEG), my = (lat - mla) * 111.2;
        const rr = Math.hypot(mx, my) + 0.01, rm = 4.5;
        const vt = 32 * I * (rr < rm ? rr / rm : Math.pow(rm / rr, 0.9));
        we += -my / rr * vt; wn += mx / rr * vt;
        if (s.tornado) {
          const tx = (lon - s.tornado.lon) * 111.2 * Math.cos(lat * DEG), ty = (lat - s.tornado.lat) * 111.2;
          const tr = Math.hypot(tx, ty) + 0.01, rc = Math.max(0.25, (s.tornado.width || 0.3) * 0.5 + 0.2);
          const vmax = (s.tornado.wind ?? TOR_WIND[s.tornado.ef] * s.tornado.strength) * 0.447;
          const tv = vmax * (tr < rc ? tr / rc : Math.pow(rc / tr, 1.1));
          we += -ty / tr * tv; wn += tx / tr * tv;
        }
        // rear flank downdraft surge
        const rfd = Math.exp(-Math.pow((u + 0.6 * s.radius) / (0.5 * s.radius), 2) - Math.pow((v + 0.2 * s.radius) / (0.6 * s.radius), 2));
        we += sn * 18 * I * rfd; wn += cs * 18 * I * rfd;
      } else if (s.type === 'squall') {
        const bow = this.squallBow(s, v);
        const behind = bow - u;
        const jet = behind > -4 && behind < 40 ? Math.exp(-Math.pow((behind - 8) / 14, 2)) * (1 - smoothstep(0.7, 1.1, Math.abs(v / (s.length / 2)))) : 0;
        we += sn * 30 * I * jet; wn += cs * 30 * I * jet;
      } else if (s.type === 'hurricane' || s.type === 'tropical') {
        const r = Math.hypot(dxe, dyn) + 0.01, rw = (s.eye || 20) + 12;
        const vmax = (s.type === 'hurricane' ? [0, 38, 46, 54, 63, 72][s.cat || 1] : 25) * (0.6 + 0.4 * I);
        const vt = vmax * (r < rw ? r / rw : Math.pow(rw / r, 0.55)) * (1 - smoothstep(s.radius, s.radius * 1.6, r));
        we += -dyn / r * vt; wn += dxe / r * vt;
        we += sn * s.speed / 3.6 * 0.5; wn += cs * s.speed / 3.6 * 0.5;
      } else if (s.type === 'blizzard') {
        const k = clamp(1 - d / s.radius, 0, 1);
        we += 16 * I * k; wn -= 10 * I * k;
      } else if (TYPES[s.type].conv) {
        // gust front outflow
        const k = Math.exp(-Math.pow(Math.max(0, d - s.radius * 0.6) / s.radius, 2)) * I;
        we += (dxe / (d + 1)) * 10 * k; wn += (dyn / (d + 1)) * 10 * k;
      }
    }
    return [we, wn];
  }

  // Ground conditions for the driving world.
  conditionsAt(lat, lon) {
    const e = this.env(lat, lon);
    const { dbz, snow, sys } = this.dbzAt(lat, lon);
    const [we, wn] = this.windAt(lat, lon);
    const wind = Math.hypot(we, wn) * 2.237; // mph
    let fog = 0, heat = 0, nearest = null, nd = 1e9, tornado = null, td = 1e9, hail = 0;
    for (const s of this.systems) {
      const d = haversine(lat, lon, s.lat, s.lon);
      if (s.type === 'fog') fog = Math.max(fog, clamp(1 - d / s.radius, 0, 1) * s.intensity);
      else if (s.type === 'heat') heat = Math.max(heat, clamp(1 - d / s.radius, 0, 1) * s.intensity);
      else if (d < nd && TYPES[s.type].conv) { nd = d; nearest = s; }
      if (s.tornado) { const dt = haversine(lat, lon, s.tornado.lat, s.tornado.lon); if (dt < td) { td = dt; tornado = s; } }
      if (s.type === 'supercell' && s.intensity > 0.8) {
        const [cla, clo] = this.frameToLL(s, 0.15 * s.radius, 0.18 * s.radius);
        const dc = haversine(lat, lon, cla, clo);
        if (dc < s.radius * 0.45) hail = Math.max(hail, (s.intensity - 0.75) * 10 * (1 - dc / (s.radius * 0.45)));
      }
    }
    const rain = dbz > 12 ? clamp((dbz - 12) / 48, 0, 1) : 0;
    const isSnow = snow || (rain > 0 && e.snowy);
    // lightning activity overhead from recent strikes within 25 km
    let lightning = 0;
    for (let i = this.strikes.length - 1; i >= 0; i--) { const st = this.strikes[i]; if (this.time - st.t > 3) break; if (haversine(lat, lon, st.lat, st.lon) < 25) lightning++; }
    return { env: e, dbz, rain: isSnow ? 0 : rain, snow: isSnow ? clamp(rain * 1.6 + (sys && sys.type === 'blizzard' ? 0.3 : 0), 0, 1) : 0, wind, windE: we, windN: wn, fog, heat, nearest, nearestKm: nd, tornado, tornadoKm: td, hail, lightning, sys, temp: e.temp - rain * 10 };
  }

  // Cloud-top field for the simulated satellite view (0..1 brightness, 1 = coldest tops).
  cloudAt(lat, lon) {
    let c = 0;
    for (const s of this.systems) {
      if (s.type === 'heat') continue;
      const dxe = (lon - s.lon) * 111.2 * Math.cos(s.lat * DEG), dyn = (lat - s.lat) * 111.2;
      const ext = s.type === 'fog' ? s.radius * 1.2 : s.type === 'squall' ? s.length * 0.75 : s.type === 'supercell' ? s.radius * 6 : s.type === 'thunderstorm' ? s.radius * 4.5 : s.radius * 1.6;
      if (Math.abs(dxe) > ext || Math.abs(dyn) > ext) continue;
      const sn = Math.sin(s.dir * DEG), cs = Math.cos(s.dir * DEG);
      const u = dxe * sn + dyn * cs, v = -dxe * cs + dyn * sn;
      const n = texNoise(dxe / 14 + s.seed % 50, dyn / 14), n2 = texNoise(dxe / 4, dyn / 4 + s.seed % 30);
      let d = 0;
      if (s.type === 'fog') d = (1 - Math.hypot(dxe, dyn) / s.radius) * 0.45 * (0.6 + 0.6 * n);
      else if (s.type === 'supercell' || s.type === 'thunderstorm' || s.type === 'multicell') {
        const R = s.radius * (s.type === 'supercell' ? 1.6 : 1.2);
        // anvil blown downstream
        const a = Math.exp(-Math.pow((u - R * 1.4) / (R * 2.1), 2) - Math.pow(v / (R * 1.3), 2));
        const ot = Math.exp(-Math.pow(u / (R * 0.35), 2) - Math.pow(v / (R * 0.35), 2)); // overshooting top
        d = Math.max(a * (0.75 + 0.3 * n), ot * 1.1) * (0.5 + 0.5 * s.intensity) + 0.08 * n2 - 0.05;
      } else if (s.type === 'squall') {
        const bow = this.squallBow(s, v), L = s.length / 2;
        const k = 1 - smoothstep(0.8, 1.25, Math.abs(v / L));
        d = (Math.exp(-Math.pow((u - bow + 30) / 70, 2)) * (0.75 + 0.3 * n)) * k * (0.5 + 0.5 * s.intensity);
      } else if (s.type === 'hurricane' || s.type === 'tropical') {
        const r = Math.hypot(dxe, dyn), th = Math.atan2(dyn, dxe);
        const sp = Math.cos(2 * th + Math.log(r + 5) * 3.2 - s.age * 0.024);
        d = (0.55 + 0.35 * smoothstep(0, 1, sp)) * (1 - smoothstep(s.radius * 0.8, s.radius * 1.5, r)) * (0.8 + 0.3 * n);
        if (s.type === 'hurricane' && r < (s.eye || 20)) d *= 0.25;
      } else {
        const R = s.radius * 1.3;
        d = (1 - Math.hypot(u / (R * (s.stretch || 1.2)), v / R)) * (0.5 + 0.7 * n) * 0.7;
      }
      if (d > c) c = d;
    }
    // frontal cloud bands
    for (const f of this.fronts) {
      const fl = f.lon + (lat - f.lat0) * f.tilt;
      const k = Math.exp(-Math.pow((lon - fl - 0.8) / 2.2, 2)) * smoothstep(30, 38, lat) * f.amp;
      const n = texNoise(lon * 2.2, lat * 2.2);
      c = Math.max(c, k * (0.25 + 0.5 * n));
    }
    return clamp(c, 0, 1.2);
  }

  // ---------------- queries ----------------
  get(id) { return this.systems.find(s => s.id === id); }
  notable() {
    return this.systems.filter(s => !TYPES[s.type].noRadar || s.type === 'heat').map(s => ({ s, score: (s.type === 'supercell' ? 3 : s.type === 'hurricane' ? 3.5 : s.type === 'squall' ? 2 : s.type === 'blizzard' ? 2 : 1) * s.intensity + (s.tornado ? 3 : 0) })).sort((a, b) => b.score - a.score).map(x => x.s);
  }
  // Predict a system's future position (h hours ahead) by straight-line extrapolation (+ recurvature for tropical).
  project(s, hours) {
    let lat = s.lat, lon = s.lon, dir = s.dir;
    const steps = Math.max(1, Math.ceil(hours));
    for (let i = 0; i < steps; i++) {
      const h = Math.min(1, hours - i);
      if (s.type === 'hurricane' || s.type === 'tropical') { const want = lat < 26 ? 295 : lat < 30 ? 330 : 25; dir += clamp(((want - dir + 540) % 360) - 180, -0.72, 0.72) * 60 * h * 0.012 * 1.0; }
      const km = s.speed * h;
      [lat, lon] = offsetLL(lat, lon, km * Math.sin(dir * DEG), km * Math.cos(dir * DEG));
    }
    return [lat, lon];
  }
}

export const TOR_WIND = [75, 100, 125, 150, 185, 220]; // representative mph per EF rating
export const TOR_PEAK = [84, 108, 133, 162, 196, 232]; // strongest gust a tornado of each potential reaches
const EF_EDGE = [65, 86, 111, 136, 166, 201]; // Enhanced Fujita lower bounds (3-second gust, mph)
export function efFromWind(mph) { let e = 0; for (let i = 1; i < 6; i++) if (mph >= EF_EDGE[i]) e = i; return e; }
function smooth01(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }
export function cellName(s) {
  if (s.name) return (s.type === 'hurricane' ? 'Hurricane ' : 'Tropical Storm ') + s.name;
  const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  return L[s.id % L.length] + (10 + (s.id * 7) % 89);
}
export function stormTitle(s) {
  if (s.type === 'hurricane') return `Hurricane ${s.name}`;
  if (s.type === 'tropical') return `Tropical Storm ${s.name}`;
  return `${TYPES[s.type].label} ${cellName(s)}`;
}
export function intensityLabel(s) {
  const i = s.intensity;
  if (s.type === 'hurricane') return `Category ${s.cat}`;
  return i > 0.88 ? 'Extreme' : i > 0.72 ? 'Severe' : i > 0.5 ? 'Strong' : i > 0.3 ? 'Moderate' : 'Weak';
}
// Echo-top height estimate (ft)
export function stormTop(s) {
  const base = { supercell: 48000, squall: 42000, multicell: 40000, thunderstorm: 34000, hurricane: 52000, tropical: 45000, blizzard: 22000, snow: 18000, rain: 24000 }[s.type] || 15000;
  return Math.round((base * (0.55 + 0.45 * s.intensity) + (s.type === 'supercell' ? 16000 * s.intensity : 0)) / 1000) * 1000;
}
export function threatOf(s) {
  if (s.tornado) return { label: 'Tornado', lvl: 4 };
  if (s.type === 'hurricane') return { label: 'Hurricane winds', lvl: 4 };
  if (s.type === 'supercell') return s.intensity > 0.82 && s.torPot > 0.6 ? { label: 'Tornado possible', lvl: 3 } : { label: 'Large hail', lvl: 3 };
  if (s.type === 'squall') return { label: 'Damaging winds', lvl: 2 };
  if (s.type === 'blizzard') return { label: 'Whiteout', lvl: 2 };
  if (s.type === 'tropical') return { label: 'Flooding rain', lvl: 2 };
  if (s.type === 'heat') return { label: 'Extreme heat', lvl: 1 };
  if (s.type === 'fog') return { label: 'Low visibility', lvl: 1 };
  if (s.type === 'snow') return { label: 'Heavy snow', lvl: 1 };
  return s.intensity > 0.6 ? { label: 'Lightning, gusts', lvl: 1 } : { label: 'Lightning', lvl: 0 };
}

// Utility: distance & direction from a point to a system
export function rel(lat, lon, s) { return { km: haversine(lat, lon, s.lat, s.lon) }; }
export { hash1, noise1, fbm2, lerp, pick };
