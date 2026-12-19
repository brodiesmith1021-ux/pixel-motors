// The walkable garage / headquarters. Four visibly different expansion levels; owned vehicles
// sit in their bays; stations open the dealership, customisation, computer (radar + forecast
// desk), contract board, research lab, office, archive and the cot (advance time).
import { rt, go, ensureEngine, tickClock, skipTime } from '../core/runtime.js';
import { game, bus, saveGame, garageLevel, hourOfDay, seasonPhase, fmtTime, fmtDate, fmtTemp, activeVehicle } from '../core/state.js';
import { input, touchControls } from '../core/input.js';
import { canvas, R, P, H, V, poly, disc, line, dither, text35, text35w } from '../render/pix.js';
import { mulberry, mix, clamp, lerp, el, fmtMoney, fmtNum, hash1 } from '../core/util.js';
import { drawVehicle, drawVehicleEmissive, vehicleSprite } from '../render/vehicles.js';
import { VEHICLE } from '../data/vehicles.js';
import { REGION } from '../data/regions.js';
import { GARAGE_LEVELS, levelXp } from '../data/progression.js';
import { lighting } from '../world/sky.js';
import { routePoint } from '../world/route.js';
import { openScreen, modal, toast, anyOverlay, closeTop, fadeTo } from '../ui/ui.js';
import { openDealership, openCustomize, openContracts, openResearchLab, openOffice, openArchive, openForecastDesk, openPause, openWorldMap } from '../ui/screens.js';
import { openRadar } from '../radar/radar.js';
import { refreshBoard } from '../systems/missions.js';
import { ICON } from '../ui/icons.js';
import { audio } from '../audio/audio.js';
import { TYPES } from '../weather/engine.js';

const FLOOR = 196, CEIL = 12, BAY_W = 196, GH = 240, ZOOM = 1.5; // interior is drawn at 1.5x pixel zoom
// wall / floor palettes per garage level
const STYLE = [
  { wall: '#5a5148', wall2: '#4a423a', rib: '#6a6056', floor: '#4a4844', floor2: '#3e3c39', trim: '#2a2622', ceil: '#211d1a', light: 'bulb', glow: '#ffd89a' },
  { wall: '#7c8a96', wall2: '#6c7a86', rib: '#8a98a4', floor: '#5c5e60', floor2: '#4e5052', trim: '#2a3440', ceil: '#232a32', light: 'tube', glow: '#e8f4ff' },
  { wall: '#c9d2da', wall2: '#b8c2cc', rib: '#d8e0e6', floor: '#6a7078', floor2: '#5e646c', trim: '#1f4f9a', ceil: '#2a3038', light: 'panel', glow: '#f4faff' },
  { wall: '#1a2436', wall2: '#151d2c', rib: '#22304a', floor: '#2a3346', floor2: '#232b3c', trim: '#2f7cf6', ceil: '#0e131e', light: 'led', glow: '#bfe0ff' },
];

function layout(level) {
  const g = GARAGE_LEVELS[level - 1];
  const st = [];
  let x = 40;
  st.push({ id: 'exit', x: x + 70, w: 140, label: 'Drive out', icon: 'exit' });
  x += 180;
  for (let i = 0; i < g.bays; i++) { st.push({ id: 'bay', bay: i, x: x + BAY_W / 2, w: BAY_W - 30, label: 'Vehicle bay' }); x += BAY_W; }
  x += 20;
  const add = (id, w, label, icon) => { st.push({ id, x: x + w / 2, w: w - 14, label, icon }); x += w; };
  add('dealer', 96, level >= 3 ? 'Fleet terminal (dealership)' : 'Dealer catalogue', 'car');
  add('board', 96, 'Contract board', 'contract');
  add('computer', level >= 3 ? 150 : 104, level >= 3 ? 'Radar control room' : 'Weather computer', 'radar');
  add('lab', level >= 3 ? 140 : 96, level >= 3 ? 'Research lab' : 'Research bench', 'flask');
  add('office', level >= 3 ? 140 : 92, level >= 2 ? 'Office' : 'Desk', 'people');
  add('archive', 84, 'Weather archive', 'archive');
  add('bed', 96, level >= 4 ? 'Crew lounge (rest)' : 'Cot (rest)', 'bed');
  return { stations: st, width: x + 40 };
}

// ------------------------------------------------------------------ static background art
function buildBackground(level) {
  const S = STYLE[level - 1], L = layout(level), W = L.width;
  const [c, x] = canvas(W, GH);
  const r = mulberry(level * 77);
  // ceiling
  R(x, 0, 0, W, CEIL, S.ceil);
  for (let i = 0; i < W; i += 64) { R(x, i, 0, 6, CEIL, mix(S.ceil, '#000000', 0.3)); R(x, i, CEIL - 8, 64, 3, mix(S.ceil, '#ffffff', 0.06)); }
  // wall
  R(x, 0, CEIL, W, FLOOR - CEIL, S.wall);
  if (level === 1) { // corrugated metal with rust streaks
    for (let i = 0; i < W; i += 4) { V(x, i, CEIL, FLOOR - CEIL, S.rib); V(x, i + 2, CEIL, FLOOR - CEIL, S.wall2); }
    for (let i = 0; i < 40; i++) { const px = r() * W, h = 20 + r() * 80; x.globalAlpha = 0.35; R(x, px, CEIL + r() * 60, 2, h, '#7a4a2a'); x.globalAlpha = 1; }
    for (let i = 0; i < W; i += 160) R(x, i, CEIL, 5, FLOOR - CEIL, '#3a332c');
  } else if (level === 2) { // painted cinder block
    for (let yy = CEIL; yy < FLOOR; yy += 10) { H(x, 0, yy, W, S.wall2); for (let i = ((yy / 10) % 2) * 12; i < W; i += 24) V(x, i, yy, 10, S.wall2); }
    R(x, 0, FLOOR - 70, W, 3, '#2f7cf6');
  } else if (level === 3) { // clean panels with a blue stripe
    for (let i = 0; i < W; i += 48) V(x, i, CEIL, FLOOR - CEIL, S.wall2);
    R(x, 0, FLOOR - 92, W, 10, '#1f4f9a'); R(x, 0, FLOOR - 82, W, 2, '#f4c34a');
  } else { // dark navy panels with LED strips
    for (let i = 0; i < W; i += 56) { V(x, i, CEIL, FLOOR - CEIL, S.wall2); V(x, i + 1, CEIL, FLOOR - CEIL, S.rib); }
    R(x, 0, CEIL + 10, W, 2, '#2f7cf6'); R(x, 0, FLOOR - 40, W, 2, '#2f7cf6');
  }
  // floor
  R(x, 0, FLOOR, W, GH - FLOOR, S.floor);
  for (let yy = FLOOR; yy < GH; yy += 4) H(x, 0, yy, W, mix(S.floor, S.floor2, (yy - FLOOR) / (GH - FLOOR)));
  for (let i = 0; i < W / 14; i++) { x.globalAlpha = level === 1 ? 0.35 : 0.12; const sx = r() * W, sy = FLOOR + 8 + r() * 34, sw = 2 + r() * 8; R(x, sx, sy, sw, 1 + r() * 2, '#2a2826'); x.globalAlpha = 1; }
  R(x, 0, FLOOR - 4, W, 4, S.trim);
  // roll-up door
  const ex = L.stations[0];
  const dx0 = ex.x - 70, dx1 = ex.x + 70;
  R(x, dx0 - 6, CEIL + 20, dx1 - dx0 + 12, FLOOR - CEIL - 20, '#2a2a2e');
  for (let yy = CEIL + 26; yy < FLOOR - 4; yy += 8) { R(x, dx0, yy, dx1 - dx0, 7, level >= 3 ? '#9aa4ae' : '#8a8478'); H(x, dx0, yy + 6, dx1 - dx0, level >= 3 ? '#6a7480' : '#5a5448'); }
  R(x, dx0 + 10, CEIL + 70, dx1 - dx0 - 20, 22, '#0a0e16'); // door windows (outside drawn live)
  text35(x, 'EXIT', ex.x - 7, CEIL + 10, '#e85a4a');
  // bays
  for (const s of L.stations.filter(s => s.id === 'bay')) {
    const bx = s.x - BAY_W / 2;
    R(x, bx + 6, FLOOR + 4, 2, 36, '#c8a422'); R(x, bx + BAY_W - 8, FLOOR + 4, 2, 36, '#c8a422');
    text35(x, String(s.bay + 1), s.x - 2, FLOOR + 33, '#c8a422');
    if (level >= 2 && s.bay === 0) { R(x, bx + 20, FLOOR - 96, 6, 96, '#c8281e'); R(x, bx + BAY_W - 26, FLOOR - 96, 6, 96, '#c8281e'); R(x, bx + 14, FLOOR - 100, BAY_W - 28, 5, '#8a1a12'); }
    // tool wall behind each bay
    if (level >= 2) { R(x, bx + 40, CEIL + 30, BAY_W - 80, 60, level >= 4 ? '#1e2a40' : '#a88a5a'); for (let k = 0; k < 18; k++) { const tx = bx + 46 + (k % 9) * 12, ty = CEIL + 36 + Math.floor(k / 9) * 26; R(x, tx, ty, 2, 14 + (k * 7) % 8, ['#c8281e', '#2a5ac8', '#9aa0a8', '#3a3a3a'][k % 4]); R(x, tx - 2, ty, 6, 3, '#6a6e74'); } }
    else { R(x, bx + 50, CEIL + 50, 90, 34, '#6a5238'); for (let k = 0; k < 6; k++) R(x, bx + 56 + k * 14, CEIL + 54, 3, 18 + (k % 3) * 5, '#4a4a4e'); }
  }
  // station furniture
  for (const s of L.stations) {
    const sx = s.x, w = s.w;
    switch (s.id) {
      case 'dealer': {
        if (level >= 3) { R(x, sx - 18, FLOOR - 74, 36, 74, '#2a3240'); R(x, sx - 14, FLOOR - 70, 28, 22, '#0a1430'); R(x, sx - 8, FLOOR - 40, 16, 4, '#5a6270'); }
        else { R(x, sx - 30, FLOOR - 34, 60, 34, '#6a5040'); R(x, sx - 30, FLOOR - 36, 60, 3, '#8a6a50'); R(x, sx - 16, FLOOR - 44, 26, 8, '#c8b890'); R(x, sx - 14, FLOOR - 43, 22, 1, '#2a4aa0'); R(x, sx + 14, FLOOR - 44, 8, 8, '#1a1a1a'); }
        poster(x, sx - 22, CEIL + 34, 44, 30, level);
        break;
      }
      case 'board': {
        R(x, sx - 34, CEIL + 50, 68, 54, '#5a3a22'); R(x, sx - 31, CEIL + 53, 62, 48, '#b08a5a');
        for (let k = 0; k < 7; k++) { const px = sx - 28 + (k % 4) * 15, py = CEIL + 56 + Math.floor(k / 4) * 22; R(x, px, py, 12, 16, k % 3 ? '#f2f0e6' : '#ffe9a0'); P(x, px + 5, py + 1, '#c8281e'); H(x, px + 2, py + 6, 8, '#8a8a8a'); H(x, px + 2, py + 9, 6, '#8a8a8a'); }
        text35(x, 'CONTRACTS', sx - 17, CEIL + 42, level >= 4 ? '#bfe0ff' : '#2a2622');
        break;
      }
      case 'computer': {
        R(x, sx - w / 2, FLOOR - 40, w, 6, level >= 3 ? '#3a4250' : '#6a5040'); R(x, sx - w / 2 + 4, FLOOR - 34, 4, 34, '#2a2a2a'); R(x, sx + w / 2 - 8, FLOOR - 34, 4, 34, '#2a2a2a');
        if (level >= 3) { for (let k = 0; k < 3; k++) R(x, sx - 66 + k * 46, CEIL + 34, 40, 30, '#0a0e18'); R(x, sx - 70, CEIL + 30, 140, 3, '#3a4250'); }
        R(x, sx - 8, FLOOR - 60, 4, 20, '#2a2a2a'); // chair back
        break;
      }
      case 'lab': {
        R(x, sx - w / 2, FLOOR - 36, w, 5, level >= 3 ? '#e8ecf0' : '#7a6248'); R(x, sx - w / 2 + 3, FLOOR - 31, w - 6, 31, level >= 3 ? '#b8c2cc' : '#5a4836');
        for (let k = 0; k < (level >= 3 ? 5 : 3); k++) { const bx2 = sx - w / 2 + 10 + k * 22; R(x, bx2, FLOOR - 50, 8, 14, ['#3aa06a', '#2a7ad8', '#c84a3a', '#e8c22a', '#9a6ad8'][k]); R(x, bx2 + 2, FLOOR - 54, 4, 4, '#c8d0d8'); }
        if (level >= 3) { R(x, sx - 20, CEIL + 34, 40, 44, '#e8ecf0'); R(x, sx - 16, CEIL + 38, 32, 18, '#2a4a6a'); disc(x, sx, CEIL + 66, 6, '#9aa4ae'); }
        else { R(x, sx - 16, CEIL + 50, 32, 40, '#8a9098'); line(x, sx - 14, CEIL + 60, sx + 14, CEIL + 80, '#4a4e54'); }
        break;
      }
      case 'office': {
        if (level >= 2) { R(x, sx - w / 2, CEIL + 24, w, FLOOR - CEIL - 24, level >= 4 ? 'rgba(120,170,230,0.18)' : 'rgba(170,200,230,0.22)'); R(x, sx - w / 2, CEIL + 24, 3, FLOOR - CEIL - 24, '#8a96a4'); R(x, sx + w / 2 - 3, CEIL + 24, 3, FLOOR - CEIL - 24, '#8a96a4'); R(x, sx - w / 2, CEIL + 24, w, 3, '#8a96a4'); }
        R(x, sx - 34, FLOOR - 34, 68, 5, '#6a4a32'); R(x, sx - 32, FLOOR - 29, 4, 29, '#4a3424'); R(x, sx + 28, FLOOR - 29, 4, 29, '#4a3424');
        R(x, sx - 10, FLOOR - 46, 16, 12, '#2a2e36'); R(x, sx - 8, FLOOR - 44, 12, 8, '#3a6aa8');
        R(x, sx + 14, FLOOR - 40, 6, 6, '#e8e2d0');
        // framed certificates / trophies
        for (let k = 0; k < Math.min(4, 1 + level); k++) { R(x, sx - 30 + k * 16, CEIL + 50, 12, 15, '#c9a227'); R(x, sx - 29 + k * 16, CEIL + 51, 10, 13, '#f2ecd8'); }
        if (level >= 4) { R(x, sx - 40, CEIL + 76, 80, 3, '#2f7cf6'); }
        break;
      }
      case 'archive': {
        R(x, sx - 30, FLOOR - 120, 60, 120, level >= 3 ? '#4a5260' : '#5a4632');
        for (let k = 0; k < 5; k++) { R(x, sx - 28, FLOOR - 118 + k * 24, 56, 3, '#2a2a2a'); for (let b = 0; b < 8; b++) R(x, sx - 26 + b * 7, FLOOR - 114 + k * 24, 5, 17, ['#2a5ac8', '#c8281e', '#e8c22a', '#3a8a4a', '#e8e2d0', '#6a4a8a'][(b + k * 3) % 6]); }
        break;
      }
      case 'bed': {
        if (level >= 4) { R(x, sx - 40, FLOOR - 26, 80, 26, '#2a4a8a'); R(x, sx - 40, FLOOR - 40, 80, 14, '#3a5a9a'); R(x, sx - 44, FLOOR - 40, 6, 40, '#1d2b52'); R(x, sx + 38, FLOOR - 40, 6, 40, '#1d2b52'); }
        else { R(x, sx - 36, FLOOR - 18, 72, 6, '#5a6a4a'); R(x, sx - 34, FLOOR - 12, 2, 12, '#3a3a3a'); R(x, sx + 32, FLOOR - 12, 2, 12, '#3a3a3a'); R(x, sx - 34, FLOOR - 24, 16, 6, '#e8e2d0'); R(x, sx - 16, FLOOR - 21, 48, 4, '#6a4a3a'); }
        R(x, sx + 20, CEIL + 50, 26, 26, '#e8e2d0'); disc(x, sx + 33, CEIL + 63, 10, '#f4f2ea'); line(x, sx + 33, CEIL + 63, sx + 33, CEIL + 56, '#1a1a1a'); line(x, sx + 33, CEIL + 63, sx + 38, CEIL + 63, '#1a1a1a');
        break;
      }
    }
  }
  if (level >= 4) { const lx = L.stations.find(s => s.id === 'computer').x; text35(x, 'STORMFRONT', lx - text35w('STORMFRONT', 2) / 2, CEIL + 8, '#bfe0ff', 2); }
  else if (level === 3) { const lx = L.stations.find(s => s.id === 'board').x; text35(x, 'STORMFRONT RESEARCH', lx - 30, CEIL + 8, '#1f4f9a'); }
  else text35(x, level === 2 ? 'STORMFRONT FIELD STATION' : 'STORMFRONT', 260, CEIL + 10, level === 2 ? '#1d2b52' : '#c8b890');
  return { c, L, W };
}
function poster(x, X, Y, w, h, level) {
  R(x, X, Y, w, h, '#e8e2d0'); R(x, X + 2, Y + 2, w - 4, h - 10, level >= 3 ? '#1d2b52' : '#4a6a8a');
  poly(x, [[X + w / 2 - 8, Y + 6], [X + w / 2 + 8, Y + 6], [X + w / 2 + 1, Y + h - 10], [X + w / 2 - 1, Y + h - 10]], '#c8ccd4');
}

// ------------------------------------------------------------------ the crew member you walk around as
function drawPerson(ctx, x, y, dir, walk, t) {
  ctx.save();
  if (dir < 0) { ctx.translate(Math.round(x) * 2, 0); ctx.scale(-1, 1); }
  const X = Math.round(x), Y = Math.round(y);
  const ph = Math.sin(walk);
  const step = walk ? Math.round(ph * 3) : 0, bob = walk ? Math.abs(Math.round(ph)) : 0;
  ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(X - 7, Y, 14, 2);
  // legs
  R(ctx, X - 4 + step, Y - 14, 3, 13, '#2a3a5a'); R(ctx, X + 1 - step, Y - 14, 3, 13, '#24324e');
  R(ctx, X - 5 + step, Y - 2, 5, 2, '#3a2a1e'); R(ctx, X + 1 - step, Y - 2, 5, 2, '#3a2a1e');
  // torso: company jacket
  R(ctx, X - 5, Y - 27 - bob, 10, 14, '#1f5ad0'); R(ctx, X - 5, Y - 27 - bob, 10, 2, '#2a6ae8'); R(ctx, X + 2, Y - 24 - bob, 2, 2, '#f4c34a');
  R(ctx, X - 5, Y - 16 - bob, 10, 2, '#16408f');
  // arm
  R(ctx, X - 1 - step, Y - 25 - bob, 3, 11, '#1a4ab0'); R(ctx, X - 1 - step, Y - 15 - bob, 3, 2, '#d8a07a');
  // head + cap
  R(ctx, X - 3, Y - 34 - bob, 7, 7, '#d8a07a'); R(ctx, X + 2, Y - 32 - bob, 1, 1, '#2a1e18');
  R(ctx, X - 4, Y - 36 - bob, 8, 3, '#c8281e'); R(ctx, X + 2, Y - 34 - bob, 4, 1, '#a81e16');
  R(ctx, X - 4, Y - 33 - bob, 2, 3, '#4a3020');
  ctx.restore();
  void t;
}

// ------------------------------------------------------------------ scene
export const garageScene = {
  enter() {
    this.E = ensureEngine();
    refreshBoard();
    this.level = game.garage;
    this.bg = buildBackground(this.level);
    const ex = this.bg.L.stations[0];
    this.px = ex.x + 90; this.dir = 1; this.walk = 0; this.camX = 0; this.t = 0;
    this.buildDOM();
    touchControls('walk');
    audio.silenceWorld();
    audio.clank();
    saveGame();
    this.offs = [bus.on('money', () => this.refreshDOM()), bus.on('levelup', () => this.refreshDOM())];
    if (!game.tutorial.seen.garage) { game.tutorial.seen.garage = true; setTimeout(() => toast(input.touchMode ? 'Welcome to your garage. Walk with the arrow buttons and tap USE at a station. The contract board has your first job.' : 'Welcome to your garage. Walk with ← → (A/D) and press E to use stations. The contract board has your first job.', 'blue'), 500); }
  },
  exit() { this.dom.remove(); touchControls(null); this.offs.forEach(f => f()); },
  buildDOM() {
    const d = this.dom = el('div', { class: 'pass', style: { position: 'absolute', inset: 0 } });
    this.top = el('div', { class: 'hud-top' });
    this.clock = el('div', { class: 'hud-clock' });
    const menuBtn = el('button', { class: 'iconbtn', style: { width: '36px', height: '36px', marginLeft: '4px' }, html: ICON.menu, title: 'Menu (Esc)' });
    menuBtn.onclick = () => this.pause();
    this.clockTxt = el('div');
    this.clock.append(this.clockTxt, menuBtn);
    this.prompt = el('div', { class: 'prompt hidden', style: { bottom: 'calc(30% + var(--safe-b))' } });
    this.title = el('div', { class: 'banner info', style: { position: 'absolute', left: '50%', top: 'calc(70px + var(--safe-t))', transform: 'translateX(-50%)', pointerEvents: 'none' } });
    d.append(this.top, this.clock, this.title, this.prompt);
    document.getElementById('ui').append(d);
    this.refreshDOM();
  },
  refreshDOM() {
    if (!this.top) return;
    this.top.innerHTML = `<div class="stat">${ICON.money}<span>${fmtMoney(game.money)}</span></div><div class="stat">${ICON.star}<span>Lv. ${game.level}</span></div><div class="stat">${ICON.trophy}<span>Rep: ${fmtNum(game.rep)}</span></div><div class="stat">${ICON.flask}<span>${fmtNum(game.rp)} RP</span></div>`;
    this.title.innerHTML = `${GARAGE_LEVELS[this.level - 1].name} · ${REGION[game.region].name}`;
  },
  pause() { if (!anyOverlay()) openPause({ onQuit: () => fadeTo(() => go('menu')) }); },
  use(s) {
    audio.ui('open');
    switch (s.id) {
      case 'exit': saveGame(); fadeTo(() => go('drive', game.pos.region === game.region && game.pos.x != null ? {} : {})); break;
      case 'bay': {
        const v = game.vehicles[s.bay];
        if (!v) { toast('Empty bay. Buy another vehicle at the dealer catalogue.', ''); return; }
        game.active = v.id;
        openCustomize(); break;
      }
      case 'dealer': openDealership(); break;
      case 'board': openContracts(); break;
      case 'computer': this.computerMenu(); break;
      case 'lab': openResearchLab(); break;
      case 'office': openOffice(() => { this.level = game.garage; this.bg = buildBackground(this.level); this.refreshDOM(); }); break;
      case 'archive': openArchive('storms', { onHistoric: h => this.openRadar({ historic: h }) }); break;
      case 'bed': this.sleepMenu(); break;
    }
  },
  computerMenu() {
    modal({
      title: 'Weather computer', body: '<p class="dim">Check the national radar, plan an intercept, travel to another region or issue a forecast.</p>',
      buttons: [
        { label: 'National radar', cls: 'primary', onClick: () => setTimeout(() => this.openRadar(), 0) },
        { label: 'World map & travel', onClick: () => setTimeout(() => openWorldMap({ from: 'garage', onTravel: r => this.travel(r) }), 0) },
        { label: game.level >= 3 ? 'Forecast desk' : 'Forecast desk (level 3)', disabled: game.level < 3, onClick: () => setTimeout(() => openForecastDesk(this.E), 0) },
        { label: 'Close' },
      ],
    });
  },
  openRadar(o = {}) {
    const R0 = REGION[game.region];
    const [lat, lon] = routePoint(R0, R0.hq);
    this.dom.style.display = 'none'; touchControls(null);
    openRadar({ engine: this.E, player: () => ({ lat, lon, region: game.region }), onTravel: r => this.travel(r), onClose: () => { this.dom.style.display = ''; touchControls('walk'); }, historic: o.historic });
  },
  travel({ region, frac, minutes = 0, cost = 0 }) {
    if (cost > game.money) { toast('Not enough money for the trip.', 'red'); return false; }
    fadeTo(() => { if (cost) game.money -= cost; if (minutes) skipTime(minutes); game.region = region; const R0 = REGION[region]; go('drive', { x: null, frac, dir: 1, _fromFrac: true }); toast(`Arrived on ${R0.highway}, ${R0.name}`, 'blue'); });
    return true;
  },
  sleepMenu() {
    const h = hourOfDay();
    const toMorning = Math.round(((30 - h) % 24 || 24) * 60);
    modal({
      title: 'Rest', body: `<p>It is ${fmtTime()} on ${fmtDate()}. Time keeps moving for the weather while you rest.</p>`,
      buttons: [
        { label: `Sleep until 6:00 AM (${Math.round(toMorning / 60)} h)`, cls: 'primary', onClick: () => this.sleep(toMorning) },
        { label: 'Nap 3 hours', onClick: () => this.sleep(180) },
        { label: 'Wait 1 hour', onClick: () => this.sleep(60) },
        { label: 'Cancel' },
      ],
    });
  },
  sleep(min) {
    fadeTo(() => { skipTime(min); refreshBoard(); saveGame(); toast(`Rested ${Math.round(min / 60)} h. It is now ${fmtTime()}.`, 'blue'); });
  },
  update(dt) {
    this.t += dt;
    if (input.pressed('pause')) { if (!closeTop()) this.pause(); }
    if (!anyOverlay()) tickClock(dt, 1);
    this.clockTxt.innerHTML = `<div class="t">${fmtTime()}</div><div class="d">${fmtDate()}</div>`;
    if (anyOverlay()) { this.prompt.classList.add('hidden'); return; }
    if (input.pressed('radar')) this.openRadar();
    if (input.pressed('contracts')) openContracts();
    if (input.pressed('map')) openWorldMap({ from: 'garage', onTravel: r => this.travel(r) });
    const mv = (input.down('right') ? 1 : 0) - (input.down('left') ? 1 : 0);
    const W = this.bg.W;
    if (mv) { this.dir = mv; this.px = clamp(this.px + mv * 78 * dt, 30, W - 30); const before = Math.floor(this.walk / Math.PI); this.walk += dt * 11; if (Math.floor(this.walk / Math.PI) !== before) audio.footstep(); }
    else this.walk = 0;
    const vw = rt.W / ZOOM; const target = clamp(this.px - vw / 2, 0, Math.max(0, W - vw));
    this.camX = lerp(this.camX, target, 1 - Math.exp(-dt * 6));
    // nearest station
    let near = null;
    for (const s of this.bg.L.stations) if (Math.abs(this.px - s.x) < s.w / 2 + 6) near = s;
    this.near = near;
    if (near) {
      let label = near.label;
      if (near.id === 'bay') { const v = game.vehicles[near.bay]; label = v ? `${VEHICLE[v.id].name} · customise${v.id === game.active ? ' (active)' : ''}` : 'Empty bay'; }
      this.prompt.innerHTML = `<kbd>${input.touchMode ? 'USE' : 'E'}</kbd> ${label}`; this.prompt.classList.remove('hidden');
      if (input.pressed('interact')) this.use(near);
    } else this.prompt.classList.add('hidden');
    audio.soundscape({ garage: true, rain: this.outsideRain || 0, inside: true, wind: 0 });
  },
  render(out) {
    const W = Math.ceil(rt.W / ZOOM), cam = Math.round(this.camX), S = STYLE[this.level - 1];
    if (!this.buf || this.buf.width !== W) [this.buf, this.bctx] = canvas(W, GH);
    const ctx = this.bctx;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, GH);
    // outside view through the door windows
    const R0 = REGION[game.region], [la, lo] = routePoint(R0, R0.hq);
    if (!this.condT || this.t - this.condT > 1) { this.condT = this.t; const c = this.E.conditionsAt(la, lo); this.outsideRain = c.rain; this.outsideCover = clamp(this.E.cloudAt(la, lo) + c.rain * 0.5, 0, 1); }
    const L = lighting(hourOfDay(), -Math.cos(2 * Math.PI * (seasonPhase() - 0.045)), this.outsideCover || 0, 0);
    const ex = this.bg.L.stations[0];
    const wx0 = ex.x - 60 - cam, wy0 = CEIL + 70;
    const g = ctx.createLinearGradient(0, wy0, 0, wy0 + 22); g.addColorStop(0, L.top); g.addColorStop(1, L.hz);
    ctx.fillStyle = g; ctx.fillRect(wx0, wy0, 120, 22);
    ctx.drawImage(this.bg.c, cam, 0, W, GH, 0, 0, W, GH);
    if (this.outsideRain > 0.1) { ctx.fillStyle = 'rgba(200,210,230,0.5)'; for (let i = 0; i < 30 * this.outsideRain; i++) { const rx = wx0 + 10 + (i * 37 + this.t * 60) % 100, ry = wy0 + (i * 13 + this.t * 140) % 22; ctx.fillRect(Math.round(rx), Math.round(ry), 1, 3); } }
    const comp = this.bg.L.stations.find(s => s.id === 'computer');
    this.drawScreens(ctx, comp.x - cam, W);
    // vehicles in bays
    for (const s of this.bg.L.stations) {
      if (s.id !== 'bay') continue;
      const v = game.vehicles[s.bay]; if (!v) continue;
      const spr = vehicleSprite(v);
      const vx = s.x - cam - spr.padX - VEHICLE[v.id].len / 2;
      if (vx > W + 20 || vx + spr.w < -20) continue;
      const lift = this.level >= 2 && s.bay === 0 ? -5 : 0;
      drawVehicle(ctx, v, vx, FLOOR + 18 + lift, { dir: 1, wheelAngle: 0, lift: 0 });
      if (v.id === game.active) { ctx.fillStyle = 'rgba(47,124,246,0.45)'; ctx.fillRect(Math.round(s.x - cam - BAY_W / 2 + 12), FLOOR + 38, BAY_W - 24, 1); }
    }
    drawPerson(ctx, this.px - cam, FLOOR + 24, this.dir, this.walk, this.t);
    // interior lighting: ambient darkening + light pools
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = ['#a8a098', '#c8ccd2', '#e0e4ea', '#b8c4d8'][this.level - 1];
    ctx.fillRect(0, 0, W, GH);
    for (let lx = 80; lx < this.bg.W; lx += this.level === 1 ? 210 : 150) {
      const sx = lx - cam; if (sx < -140 || sx > W + 140) continue;
      const flick = this.level === 1 && hash1(Math.floor(this.t * 8), lx) > 0.97 ? 0.4 : 1;
      ctx.globalCompositeOperation = 'lighter';
      const gr = ctx.createRadialGradient(sx, CEIL + 2, 2, sx, CEIL + 90, 140);
      gr.addColorStop(0, `rgba(255,240,210,${0.18 * flick})`); gr.addColorStop(1, 'rgba(255,240,210,0)');
      ctx.fillStyle = gr; ctx.fillRect(sx - 150, CEIL, 300, GH - CEIL);
      ctx.globalCompositeOperation = 'source-over';
      if (S.light === 'bulb') { R(ctx, sx, 0, 1, CEIL - 3, '#1a1a1a'); disc(ctx, sx, CEIL - 1, 2, flick < 1 ? '#8a7a5a' : '#fff4d0'); }
      else if (S.light === 'tube') R(ctx, sx - 24, CEIL - 4, 48, 2, '#f4faff');
      else if (S.light === 'panel') R(ctx, sx - 30, CEIL - 4, 60, 3, '#ffffff');
      else R(ctx, sx - 34, CEIL - 3, 68, 2, '#bfe0ff');
    }
    ctx.restore();
    // glossy floor reflection at research-centre level and above
    if (this.level >= 3) { ctx.save(); ctx.globalAlpha = 0.14; ctx.translate(0, FLOOR * 2); ctx.scale(1, -1); ctx.drawImage(this.buf, 0, FLOOR - (GH - FLOOR), W, GH - FLOOR, 0, FLOOR - (GH - FLOOR), W, GH - FLOOR); ctx.restore(); }
    if (this.near) { const s = this.near; const sx = s.x - cam; ctx.fillStyle = 'rgba(90,160,255,0.7)'; ctx.fillRect(Math.round(sx - s.w / 2), FLOOR + 40, Math.round(s.w), 1); }
    out.imageSmoothingEnabled = false;
    out.drawImage(this.buf, 0, 0, W, GH, 0, 0, W * ZOOM, GH * ZOOM);
  },
  drawScreens(ctx, cx, VW) {
    const lvl = this.level, t = this.t;
    const screens = lvl >= 3 ? [[cx - 66, CEIL + 34, 40, 30], [cx - 20, CEIL + 34, 40, 30], [cx + 26, CEIL + 34, 40, 30], [cx - 14, FLOOR - 60, 28, 18]] : [[cx - 14, FLOOR - 62, 28, 22]];
    const R0 = REGION[game.region], [hla, hlo] = routePoint(R0, R0.hq);
    screens.forEach(([sx, sy, w, h], i) => {
      if (sx > VW || sx + w < 0) return;
      if (lvl < 3 && i === 0) { R(ctx, sx - 2, sy - 2, w + 4, h + 4, '#c8c0a8'); R(ctx, sx + w / 2 - 3, sy + h + 2, 6, 6, '#a8a090'); }
      R(ctx, sx, sy, w, h, '#06140e');
      if (i === 1 || (lvl < 3 && i === 0) || i === 3) {
        // mini radar of storms near HQ: the same simulation the national radar shows
        const cxm = sx + w / 2, cym = sy + h / 2, sc = w / 2 / 320;
        for (const s of this.E.systems) {
          if (TYPES[s.type].noRadar) continue;
          const dx = (s.lon - hlo) * 111 * Math.cos(hla * Math.PI / 180), dy = (s.lat - hla) * 111;
          const px = cxm + dx * sc, py = cym - dy * sc; if (px < sx || px > sx + w || py < sy || py > sy + h) continue;
          const col = s.intensity > 0.8 ? '#ff3a2a' : s.intensity > 0.55 ? '#f4c34a' : '#3ac85a';
          R(ctx, px - 1, py - 1, 3, 3, col); if (s.tornado) P(ctx, px, py, '#ff00ff');
        }
        P(ctx, cxm, cym, '#ffffff');
        const a = t * 2; line(ctx, cxm, cym, cxm + Math.cos(a) * w / 2.2, cym + Math.sin(a) * h / 2.2, '#2a8a4a');
      } else if (i === 0) { for (let k = 0; k < w - 4; k += 2) { const v = Math.sin(k * 0.3 + t * 2) * 0.5 + 0.5; R(ctx, sx + 2 + k, sy + h - 3 - v * (h - 8), 1, 1, '#4ac8ff'); } text35(ctx, 'CAPE', sx + 2, sy + 2, '#4ac8ff'); }
      else { for (let k = 0; k < 5; k++) R(ctx, sx + 3, sy + 4 + k * 5, (Math.sin(t + k) * 0.5 + 0.5) * (w - 6), 2, '#f4c34a'); }
    });
  },
};
void mix; void dither; void levelXp; void fmtTemp; void activeVehicle; void openScreen; void drawVehicleEmissive;
