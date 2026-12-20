// Game state, persistence and a tiny event bus. Every system reads and writes `game`.
import { levelXp, ACH, GARAGE_LEVELS } from '../data/progression.js';
import { VEHICLE, OLD_DEFAULT_PAINT } from '../data/vehicles.js';

const KEY = 'stormfront.save.v1';
const SETTINGS_KEY = 'stormfront.settings.v1';
export const START_DATE = Date.UTC(2027, 3, 3, 0, 0); // calendar origin: 3 April 2027 (local game time)

const listeners = {};
export const bus = {
  on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); return () => bus.off(ev, fn); },
  off(ev, fn) { const l = listeners[ev]; if (l) listeners[ev] = l.filter(f => f !== fn); },
  emit(ev, data) { (listeners[ev] || []).slice().forEach(f => f(data)); },
};

export const DEFAULT_SETTINGS = { master: 0.8, sfx: 0.9, ambience: 0.9, engine: 0.8, units: 'imperial', touch: 'auto', quality: 'high', liveData: true, shake: true, timeScale: 1, sceneArt: 'painted' };
export let settings = loadSettings();
function loadSettings() { try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') }; } catch { return { ...DEFAULT_SETTINGS }; } }
export function saveSettings() { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch {} bus.emit('settings', settings); }

export function newVehicleRecord(id) {
  const def = VEHICLE[id];
  return { id, paint: { ...def.paint }, livery: id === 'scout' ? 'none' : 'research', wheels: id === 'scout' ? 'steel' : 'spoke', roof: id === 'scout' ? 'rack' : 'none', upgrades: {}, damage: 0, fuel: 1, km: 0 };
}

export function newGame() {
  return {
    v: 1, created: Date.now(), seed: (Math.random() * 1e9) | 0,
    time: 9 * 60, // minutes since START_DATE 00:00 -> 9:00 on day one
    money: 6500, rep: 0, xp: 0, level: 1, rp: 0, rpTotal: 0,
    region: 'plains', unlocked: ['plains'],
    pos: { region: 'plains', x: null, dir: 1 },
    vehicles: [newVehicleRecord('scout')], active: 'scout',
    equipment: ['camera'], loadout: ['camera'],
    garage: 1, research: [],
    contracts: { board: [], active: [], completed: 0, lastRefresh: -1 },
    archive: { storms: [], photos: [], findings: [], contracts: [] },
    achievements: {},
    stats: { km: 0, photos: 0, tornadoes: 0, probes: 0, scans: 0, earned: 0, maxWind: 0, forecasts: 0 },
    weather: null, forecast: null, tutorial: { step: 0, seen: {} },
  };
}

export let game = null;
export function setGame(g) { game = g; bus.emit('game', g); }
export function hasSave() { try { return !!localStorage.getItem(KEY); } catch { return false; } }
export function loadGame() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const g = JSON.parse(raw);
    const base = newGame();
    // shallow-merge so saves from older builds gain new fields
    for (const k in base) if (g[k] === undefined) g[k] = base[k];
    for (const k of ['stats', 'contracts', 'archive', 'tutorial']) g[k] = { ...base[k], ...g[k] };
    // drop records for vehicles that no longer exist in this build
    g.vehicles = (g.vehicles || []).filter(v => v && VEHICLE[v.id]);
    for (const v of g.vehicles) if (v.paint && OLD_DEFAULT_PAINT[v.id] === v.paint.body) v.paint = { ...VEHICLE[v.id].paint };
    if (!g.vehicles.length) g.vehicles = [newVehicleRecord('scout')];
    if (!g.vehicles.some(v => v.id === g.active)) g.active = g.vehicles[0].id;
    return g;
  } catch (e) { console.warn('save load failed', e); return null; }
}
let saveHook = null;
export function onBeforeSave(fn) { saveHook = fn; }
export function saveGame() {
  if (!game) return false;
  try {
    if (saveHook) saveHook(game);
    localStorage.setItem(KEY, JSON.stringify(game));
    return true;
  } catch (e) {
    // quota: drop oldest photo thumbnails and retry once
    if (game.archive.photos.length > 6) { game.archive.photos.slice(0, game.archive.photos.length - 6).forEach(p => { p.img = null; }); try { localStorage.setItem(KEY, JSON.stringify(game)); return true; } catch {} }
    console.warn('save failed', e); return false;
  }
}
export function deleteSave() { try { localStorage.removeItem(KEY); } catch {} }

// ---------- economy & progression helpers ----------
export function hasResearch(id) { return game.research.includes(id); }
export function ownsVehicle(id) { return game.vehicles.some(v => v.id === id); }
export function activeVehicle() { return game.vehicles.find(v => v.id === game.active) || game.vehicles[0]; }
export function hasEquip(id) {
  const v = activeVehicle(); const def = VEHICLE[v.id];
  return game.loadout.includes(id) || (def && def.builtin.includes(id));
}
export function garageLevel() { return GARAGE_LEVELS[game.garage - 1]; }

export function addMoney(v, why) { game.money += v; if (v > 0) game.stats.earned += v; bus.emit('money', { v, why }); }
export function addRep(v) { game.rep = Math.max(0, game.rep + v); bus.emit('rep', v); }
export function addRP(v) { v = Math.round(v * (hasResearch('datapro') ? 1.25 : 1)); game.rp += v; game.rpTotal += v; bus.emit('rp', v); if (game.rpTotal >= 500) unlockAch('researcher'); return v; }
export function addXP(v) {
  game.xp += v;
  let up = false;
  while (game.xp >= levelXp(game.level)) { game.xp -= levelXp(game.level); game.level++; up = true; }
  if (up) bus.emit('levelup', game.level);
}
export function unlockAch(id) {
  if (!game || game.achievements[id]) return;
  const a = ACH[id]; if (!a) return;
  game.achievements[id] = game.time;
  game.money += a.reward;
  bus.emit('achievement', a);
}
export function reqMet(req) { // 'rep:1500' | 'ach:ef4' | undefined
  if (!req) return true;
  const [k, v] = req.split(':');
  if (k === 'rep') return game.rep >= +v;
  if (k === 'ach') return !!game.achievements[v];
  return true;
}
export function reqText(req) { if (!req) return ''; const [k, v] = req.split(':'); return k === 'rep' ? `Requires ${(+v).toLocaleString()} reputation` : `Requires achievement: ${ACH[v] ? ACH[v].name : v}`; }

// ---------- calendar ----------
export function gameDate(t = game.time) { return new Date(START_DATE + t * 60000); }
export function hourOfDay(t = game.time) { return ((t / 60) % 24 + 24) % 24; }
export function dayIndex(t = game.time) { return Math.floor(t / 1440); }
export function monthOf(t = game.time) { return gameDate(t).getUTCMonth(); }
export function season(t = game.time) { const m = monthOf(t); return m >= 2 && m <= 4 ? 'spring' : m >= 5 && m <= 7 ? 'summer' : m >= 8 && m <= 10 ? 'fall' : 'winter'; }
export function seasonPhase(t = game.time) { // 0..1 through the year from Jan 1
  const d = gameDate(t); const y0 = Date.UTC(d.getUTCFullYear(), 0, 1); return (d - y0) / (365.25 * 86400000);
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function fmtDate(t = game.time) { const d = gameDate(t); return `${MON[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`; }
export function fmtTime(t = game.time) { const h = Math.floor(hourOfDay(t)), m = Math.floor(((t % 60) + 60) % 60); return `${(h % 12) || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; }
export function fmtDur(min) { min = Math.max(0, Math.round(min)); const d = Math.floor(min / 1440), h = Math.floor(min % 1440 / 60), m = min % 60; return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`; }

// ---------- units ----------
export const imperial = () => settings.units === 'imperial';
export const fmtSpeed = kmh => imperial() ? `${Math.round(kmh * 0.6214)} mph` : `${Math.round(kmh)} km/h`;
export const fmtDist = km => imperial() ? `${(km * 0.6214).toFixed(km < 16 ? 1 : 0)} mi` : `${km.toFixed(km < 10 ? 1 : 0)} km`;
export const fmtTemp = f => imperial() ? `${Math.round(f)}°F` : `${Math.round((f - 32) / 1.8)}°C`;
export const fmtWind = mph => imperial() ? `${Math.round(mph)} mph` : `${Math.round(mph * 1.609)} km/h`;
export const fmtAlt = ft => imperial() ? `${Math.round(ft / 1000) * 1000 >= 1000 ? (Math.round(ft / 1000) + ',000') : Math.round(ft)} ft` : `${(ft * 0.3048 / 1000).toFixed(1)} km`;
