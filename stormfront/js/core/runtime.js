// Shared runtime: canvas, scene manager, the single weather engine and the game clock.
import { game, settings, season, bus, saveGame, onBeforeSave, dayIndex } from './state.js';
import { WeatherEngine } from '../weather/engine.js';
import { REGION } from '../data/regions.js';
import { routePoint } from '../world/route.js';
import { snapshotWeather } from '../radar/radar.js';
import { offsetLL } from './util.js';

export const rt = {
  canvas: null, ctx: null, W: 640, H: 360, scale: 2,
  scene: null, engine: null, clockRunning: false, paused: false,
  playerLL: null, // {lat, lon, region}
};

export function initCanvas() {
  rt.canvas = document.getElementById('game');
  rt.ctx = rt.canvas.getContext('2d', { alpha: false });
  resize();
  addEventListener('resize', resize);
  addEventListener('orientationchange', () => setTimeout(resize, 200));
}
export function resize() {
  const vw = innerWidth, vh = innerHeight;
  rt.H = 360;
  rt.W = Math.round(Math.min(860, Math.max(480, rt.H * vw / vh)) / 2) * 2;
  rt.canvas.width = rt.W; rt.canvas.height = rt.H;
  rt.ctx.imageSmoothingEnabled = false;
  rt.scale = vh / rt.H;
  // keep the pixel canvas filling the screen; CSS scales it with nearest-neighbour
  bus.emit('resize', rt);
}

export function setScene(s, arg) {
  if (rt.scene && rt.scene.exit) rt.scene.exit();
  rt.scene = s;
  if (s.enter) s.enter(arg);
}

// ---------- weather & clock ----------
export function ensureEngine() {
  if (rt.engine && rt.engine._game === game) return rt.engine;
  if (game.weather) rt.engine = WeatherEngine.load(game.weather);
  else {
    rt.engine = new WeatherEngine(game.seed);
    rt.engine.time = game.time;
    prewarm(rt.engine);
  }
  rt.engine._game = game;
  rt.engine.time = game.time;
  return rt.engine;
}
// Populate a fresh simulation so the radar is alive from the first minute, and give the new
// player a developing storm close to home for their first chase.
function prewarm(E) {
  const t0 = game.time;
  E.time = t0 - 10 * 60;
  for (let i = 0; i < 60; i++) E.update(10, focusFor('plains'));
  E.time = t0;
  const R = REGION.plains;
  const [la, lo] = routePoint(R, R.hq + 0.08);
  const [sla, slo] = offsetLL(la, lo, -70, -40);
  E.spawn('supercell', sla, slo, { startMature: false, maxI: 0.86, torPot: 1.4, dir: 55, speed: 38, life: 360, intensity: 0.35, age: 40 });
  for (let i = 0; i < 6; i++) snapshotWeather(E);
}
export function focusFor(regionId) {
  const R = REGION[regionId];
  const [lat, lon] = routePoint(R, 0.5);
  return { lat, lon, boost: 0.15, regionClimate: R.climate[season()] };
}
onBeforeSave(g => { if (rt.engine) g.weather = rt.engine.serialize(); });

let snapAcc = 0, saveAcc = 0, lastDay = -1;
// Advance game time by real seconds dtReal (1 real second = 1 game minute at timeScale 1).
export function tickClock(dtReal, mult = 1) {
  if (!game || !rt.engine) return 0;
  const dtMin = dtReal * (settings.timeScale || 1) * mult;
  game.time += dtMin;
  rt.engine.update(dtMin, focusFor(game.region));
  snapAcc += dtMin;
  if (snapAcc >= 10) { snapAcc = 0; snapshotWeather(rt.engine); }
  saveAcc += dtReal;
  if (saveAcc > 30) { saveAcc = 0; saveGame(); }
  const d = dayIndex();
  if (d !== lastDay) { if (lastDay >= 0) bus.emit('newday', d); lastDay = d; }
  return dtMin;
}
// Skip time quickly (sleeping, travelling): the simulation runs in coarse steps.
export function skipTime(minutes) {
  rt.engine.update(minutes, focusFor(game.region));
  game.time += minutes;
  for (let i = 0; i < 6; i++) snapshotWeather(rt.engine);
  bus.emit('timeskip', minutes);
}

// Scene registry so scenes can switch to each other without import cycles.
rt.scenes = {};
export function go(name, arg) { setScene(rt.scenes[name], arg); }
