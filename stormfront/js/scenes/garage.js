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
import { lighting, overcast, cloudPalette } from '../world/sky.js';
import { routePoint } from '../world/route.js';
import { openScreen, modal, toast, anyOverlay, closeTop, fadeTo } from '../ui/ui.js';
import { maybeOfferContract, openDealership, openCustomize, openContracts, openResearchLab, openOffice, openArchive, openForecastDesk, openPause, openWorldMap } from '../ui/screens.js';
import { openRadar } from '../radar/radar.js';
import { refreshBoard } from '../systems/missions.js';
import { ICON } from '../ui/icons.js';
import { audio } from '../audio/audio.js';
import { TYPES } from '../weather/engine.js';
import { painted, GARAGE_ART, fitRect } from '../render/scene-art.js';

const FLOOR = 196, CEIL = 12, BAY_W = 196, GH = 240, ZOOM = 1.5; // interior is drawn at 1.5x pixel zoom
// wall / floor palettes per garage level
const STYLE = [ // industrial hangar kit: dark, moody, lit by pendant lamps; rougher at lower levels
  { roof: '#15181e', wall: '#343c4a', wall2: '#2e3542', rib: '#3c4554', wains: '#262c36', stripe: 'hazard', floor: '#30343b', floor2: '#1e2126', steel: '#25467a', steelHi: '#4670b0', amb: '#747a90', pool: 0.42, lamps: 170 },
  { roof: '#161a20', wall: '#343c4a', wall2: '#2e3542', rib: '#3c4554', wains: '#262c36', stripe: 'hazard', floor: '#2e3238', floor2: '#1d2025', steel: '#284c86', steelHi: '#4a78bc', amb: '#7c8298', pool: 0.42, lamps: 150 },
  { roof: '#191c22', wall: '#3e4652', wall2: '#363e4a', rib: '#4c5562', wains: '#2a3038', stripe: 'blue', floor: '#303439', floor2: '#24272c', steel: '#28508a', steelHi: '#4a7cc0', amb: '#8a90a4', pool: 0.42, lamps: 130 },
  { roof: '#181b20', wall: '#3a424e', wall2: '#333a46', rib: '#48515e', wains: '#282d35', stripe: 'blue', floor: '#2c3035', floor2: '#212429', steel: '#2a56a0', steelHi: '#5088d0', amb: '#9096aa', pool: 0.44, lamps: 118 },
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
const TRUSS_Y = 34; // bottom chord of the roof trusses
function buildBackground(level) {
  const S = STYLE[level - 1], L = layout(level), W = L.width;
  const [c, x] = canvas(W, GH);
  const r = mulberry(level * 77);
  const bays = L.stations.filter(s => s.id === 'bay');
  const baysX0 = bays[0].x - BAY_W / 2, baysX1 = bays[bays.length - 1].x + BAY_W / 2;
  // roof underside: corrugated deck above steel trusses
  R(x, 0, 0, W, TRUSS_Y + 4, S.roof);
  for (let i = 0; i < W; i += 6) V(x, i, 0, TRUSS_Y, mix(S.roof, '#000000', 0.25));
  // wall panels
  const wTop = TRUSS_Y + 2, wBot = FLOOR - 46;
  R(x, 0, wTop, W, FLOOR - wTop, S.wall);
  { for (let i = 0; i < W; i += 28) { V(x, i, wTop, wBot - wTop, S.wall2); V(x, i + 1, wTop, wBot - wTop, S.rib); } H(x, 0, Math.round((wTop + wBot) / 2), W, S.wall2); }
  // wainscot and safety stripe
  R(x, 0, wBot, W, FLOOR - wBot, S.wains);
  for (let i = 0; i < W; i += 40) V(x, i, wBot, FLOOR - wBot, mix(S.wains, '#000000', 0.2));
  if (S.stripe === 'hazard') { for (let i = 0; i < W; i += 8) { R(x, i, wBot - 4, 4, 4, '#e0b828'); R(x, i + 4, wBot - 4, 4, 4, '#2a2a2a'); } }
  else { R(x, 0, wBot - 4, W, 3, '#2f6fd0'); R(x, 0, wBot - 1, W, 1, '#9ac4ff'); }
  // floor: polished concrete with control joints
  R(x, 0, FLOOR, W, GH - FLOOR, S.floor);
  for (let yy = FLOOR; yy < GH; yy++) H(x, 0, yy, W, mix(S.floor, S.floor2, Math.pow((yy - FLOOR) / (GH - FLOOR), 0.8)));
  for (let i = 0; i < W; i += 96) line(x, i, FLOOR, i - 30, GH, mix(S.floor2, '#000000', 0.15));
  for (let i = 0; i < W / (level === 1 ? 10 : 30); i++) { x.globalAlpha = level === 1 ? 0.3 : 0.1; R(x, r() * W, FLOOR + 6 + r() * 36, 2 + r() * 8, 1 + r() * 2, '#2a2826'); x.globalAlpha = 1; }
  R(x, 0, FLOOR - 3, W, 3, mix(S.wains, '#000000', 0.35));
  // trusses: chords, zig-zag webs and gusset plates
  R(x, 0, 6, W, 3, S.steel); H(x, 0, 6, W, S.steelHi);
  R(x, 0, TRUSS_Y, W, 3, S.steel); H(x, 0, TRUSS_Y, W, S.steelHi);
  for (let i = 0; i < W; i += 28) { line(x, i, TRUSS_Y, i + 14, 9, S.steel); line(x, i + 14, 9, i + 28, TRUSS_Y, S.steel); R(x, i + 13, 7, 3, 3, S.steelHi); }
  // columns at the bay boundaries, X-bracing on the plainer levels
  const cols = []; for (let cx = baysX0; cx <= baysX1 + 1; cx += BAY_W) cols.push(cx);
  for (let cx = baysX1 + 160; cx < W - 20; cx += 190) cols.push(cx);
  if (level <= 2) for (let k = 0; k < cols.length - 1; k++) { const a = cols[k] + 6, b2 = cols[k + 1] - 6; if (b2 - a > 250) continue; line(x, a, wTop + 4, b2, wBot - 8, mix(S.wall2, '#000000', 0.3)); line(x, b2, wTop + 4, a, wBot - 8, mix(S.wall2, '#000000', 0.3)); }
  // company sign over the bays
  const signX = level >= 3 ? (baysX0 + baysX1) / 2 : baysX0 + 150;
  companySign(x, signX, TRUSS_Y + (level >= 3 ? 10 : 14), level);
  for (const cx of cols) { R(x, cx - 5, TRUSS_Y, 10, FLOOR - TRUSS_Y, S.steel); R(x, cx - 2, TRUSS_Y, 4, FLOOR - TRUSS_Y, mix(S.steel, '#000000', 0.25)); V(x, cx - 5, TRUSS_Y, FLOOR - TRUSS_Y, S.steelHi); R(x, cx - 7, FLOOR - 4, 14, 4, mix(S.steel, '#000000', 0.3)); }
  // roll-up door
  const ex = L.stations[0];
  const dx0 = ex.x - 70, dx1 = ex.x + 70;
  R(x, dx0 - 6, TRUSS_Y + 10, dx1 - dx0 + 12, FLOOR - TRUSS_Y - 10, '#2a2d32');
  for (let yy = TRUSS_Y + 16; yy < FLOOR - 4; yy += 8) { R(x, dx0, yy, dx1 - dx0, 7, level >= 3 ? '#8a939c' : '#6e767f'); H(x, dx0, yy + 6, dx1 - dx0, level >= 3 ? '#5e6872' : '#4c535b'); }
  x.clearRect(dx0 + 10, CEIL + 70, dx1 - dx0 - 20, 22); for (let i = dx0 + 10; i < dx1 - 10; i += 30) R(x, i, CEIL + 70, 2, 22, '#2a2d32'); // door windows (outside drawn live)
  // clerestory windows high on the wall: the storm sky shows through them
  const signAt = level >= 3 ? (baysX0 + baysX1) / 2 : baysX0 + 150;
  for (let wxp = dx1 + 120; wxp < W - 60; wxp += 150) { if (Math.abs(wxp + 28 - signAt) < 150) continue; x.clearRect(wxp, wTop + 6, 56, 14); R(x, wxp - 2, wTop + 4, 60, 2, S.steelHi); R(x, wxp - 2, wTop + 20, 60, 2, S.steel); for (let k = 0; k <= 56; k += 14) R(x, wxp + k - 1, wTop + 6, 2, 14, S.steel); }
  for (let i = 0; i < 8; i++) R(x, dx0 - 6 + i * 20, FLOOR - 3, 10, 3, i % 2 ? '#2a2a2a' : '#e0b828');
  R(x, ex.x - 14, TRUSS_Y + 2, 28, 7, '#1a6a3a'); text35(x, 'EXIT', ex.x - 7, TRUSS_Y + 3, '#eaffea');
  // flag on the wall by the door
  flag(x, ex.x + 82, TRUSS_Y + 18, level >= 3 ? 2 : 1);
  // bays: lines, lifts, tool chests, wall monitors / pegboards
  for (const s of bays) {
    const bx = s.x - BAY_W / 2;
    R(x, bx + 8, FLOOR + 4, 2, 36, '#d8b02a'); R(x, bx + BAY_W - 10, FLOOR + 4, 2, 36, '#d8b02a');
    text35(x, String(s.bay + 1), s.x - 2, FLOOR + 33, '#d8b02a');
    if (level >= 2 && s.bay === 0) lift(x, bx, level);
    toolChest(x, bx + BAY_W - 36, FLOOR, level, s.bay);
    if (level >= 3) { wallMonitor(x, s.x - 26, wBot - 40, 52, 30); }
    else { R(x, bx + 46, wTop + 30, BAY_W - 92, 46, level === 1 ? '#7a6244' : '#a88a5a'); for (let k = 0; k < 16; k++) { const tx = bx + 52 + (k % 8) * 12, ty = wTop + 34 + Math.floor(k / 8) * 20; R(x, tx, ty, 2, 12 + (k * 7) % 6, ['#c8281e', '#2a5ac8', '#9aa0a8', '#3a3a3a'][k % 4]); R(x, tx - 2, ty, 6, 2, '#6a6e74'); } }
  }
  // glazed offices and labs on the right (research centre and up), mezzanine on the HQ
  if (level >= 3) {
    const off = L.stations.find(s => s.id === 'lab'), arc = L.stations.find(s => s.id === 'archive');
    const gx0 = off.x - off.w / 2 - 6, gx1 = arc.x - arc.w / 2 - 8;
    glassRoom(x, gx0, FLOOR - 112, gx1 - gx0, 112, r, level, true);
    if (level >= 4) { R(x, gx0 - 4, FLOOR - 118, gx1 - gx0 + 8, 6, S.steel); H(x, gx0 - 4, FLOOR - 118, gx1 - gx0 + 8, S.steelHi); glassRoom(x, gx0, TRUSS_Y + 6, gx1 - gx0, FLOOR - 118 - TRUSS_Y - 6, r, level, false); for (let i = gx0; i < gx1; i += 6) V(x, i, FLOOR - 128, 10, S.steel); H(x, gx0 - 4, FLOOR - 128, gx1 - gx0 + 8, S.steelHi); }
  }
  // station furniture
  for (const s of L.stations) {
    const sx = s.x, w = s.w;
    switch (s.id) {
      case 'dealer': {
        if (level >= 3) { R(x, sx - 18, FLOOR - 74, 36, 74, '#2a3240'); R(x, sx - 14, FLOOR - 70, 28, 22, '#0a1430'); R(x, sx - 8, FLOOR - 40, 16, 4, '#5a6270'); for (let k = 0; k < 4; k++) R(x, sx - 12, FLOOR - 66 + k * 5, 18 - k * 3, 2, '#3a8aff'); }
        else { R(x, sx - 30, FLOOR - 34, 60, 34, '#6a5040'); R(x, sx - 30, FLOOR - 36, 60, 3, '#8a6a50'); R(x, sx - 16, FLOOR - 44, 26, 8, '#c8b890'); R(x, sx - 14, FLOOR - 43, 22, 1, '#2a4aa0'); R(x, sx + 14, FLOOR - 44, 8, 8, '#1a1a1a'); }
        poster(x, sx - 22, wTop + 14, 44, 30, level);
        break;
      }
      case 'board': {
        R(x, sx - 34, wTop + 22, 68, 54, '#3a3e46'); R(x, sx - 31, wTop + 25, 62, 48, level >= 3 ? '#e8ecf0' : '#b08a5a');
        for (let k = 0; k < 7; k++) { const px = sx - 28 + (k % 4) * 15, py = wTop + 28 + Math.floor(k / 4) * 22; R(x, px, py, 12, 16, k % 3 ? '#f2f0e6' : '#ffe9a0'); P(x, px + 5, py + 1, '#c8281e'); H(x, px + 2, py + 6, 8, '#8a8a8a'); H(x, px + 2, py + 9, 6, '#8a8a8a'); }
        text35(x, 'CONTRACTS', sx - 17, wTop + 14, '#1d2533');
        break;
      }
      case 'computer': {
        R(x, sx - w / 2, FLOOR - 40, w, 6, level >= 3 ? '#3a4250' : '#6a5040'); R(x, sx - w / 2 + 4, FLOOR - 34, 4, 34, '#2a2a2a'); R(x, sx + w / 2 - 8, FLOOR - 34, 4, 34, '#2a2a2a');
        if (level >= 3) { for (let k = 0; k < 3; k++) R(x, sx - 68 + k * 46, CEIL + 32, 44, 34, '#20262e'); R(x, sx - 70, CEIL + 28, 140, 3, '#3a4250'); }
        R(x, sx - 8, FLOOR - 60, 4, 20, '#2a2a2a'); // chair back
        break;
      }
      case 'lab': {
        R(x, sx - w / 2 + 6, FLOOR - 36, w - 12, 5, level >= 3 ? '#e8ecf0' : '#7a6248'); R(x, sx - w / 2 + 9, FLOOR - 31, w - 18, 31, level >= 3 ? '#b8c2cc' : '#5a4836');
        for (let k = 0; k < (level >= 3 ? 5 : 3); k++) { const bx2 = sx - w / 2 + 14 + k * 22; R(x, bx2, FLOOR - 50, 8, 14, ['#3aa06a', '#2a7ad8', '#c84a3a', '#e8c22a', '#9a6ad8'][k]); R(x, bx2 + 2, FLOOR - 54, 4, 4, '#c8d0d8'); }
        if (level < 3) { R(x, sx - 16, wTop + 30, 32, 40, '#8a9098'); line(x, sx - 14, wTop + 40, sx + 14, wTop + 60, '#4a4e54'); }
        break;
      }
      case 'office': {
        R(x, sx - 34, FLOOR - 34, 68, 5, '#6a4a32'); R(x, sx - 32, FLOOR - 29, 4, 29, '#4a3424'); R(x, sx + 28, FLOOR - 29, 4, 29, '#4a3424');
        R(x, sx - 10, FLOOR - 46, 16, 12, '#2a2e36'); R(x, sx - 8, FLOOR - 44, 12, 8, '#3a6aa8');
        R(x, sx + 14, FLOOR - 40, 6, 6, '#e8e2d0');
        if (level < 3) for (let k = 0; k < Math.min(4, 1 + level); k++) { R(x, sx - 30 + k * 16, wTop + 30, 12, 15, '#c9a227'); R(x, sx - 29 + k * 16, wTop + 31, 10, 13, '#f2ecd8'); }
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
        R(x, sx + 20, wTop + 30, 26, 26, '#e8e2d0'); disc(x, sx + 33, wTop + 43, 10, '#f4f2ea'); line(x, sx + 33, wTop + 43, sx + 33, wTop + 36, '#1a1a1a'); line(x, sx + 33, wTop + 43, sx + 38, wTop + 43, '#1a1a1a');
        break;
      }
    }
  }
  return { c, L, W };
}
function flag(x, X, Y, k) { // US flag on the wall
  const w = 30 * k, h = 16 * k;
  R(x, X - 1, Y - 1, w + 2, h + 2, '#6a6e74');
  for (let i = 0; i < 13; i++) R(x, X, Y + Math.floor(i * h / 13), w, Math.ceil(h / 13), i % 2 ? '#f4f4f2' : '#c4202a');
  R(x, X, Y, Math.round(w * 0.42), Math.round(h * 7 / 13), '#2a3a7a');
  for (let j = 0; j < 4 * k; j++) for (let i = 0; i < 5 * k; i++) if ((i + j) % 2 === 0) P(x, X + 1 + i * 2.4, Y + 1 + j * 2, '#e8ecf4');
}
function companySign(x, cx, Y, level) {
  const big = level >= 3;
  const fs = big ? 30 : level === 2 ? 18 : 13;
  x.save();
  x.font = `italic 800 ${fs}px "Barlow Condensed", sans-serif`;
  const tw = x.measureText('STORMFRONT').width;
  const logoW = fs * 1.1, total = logoW + 6 + tw;
  const X0 = Math.round(cx - total / 2);
  { const pw = total + (big ? 36 : 22), ph = big ? fs + 30 : fs + 12;
    x.fillStyle = '#20242a'; x.fillRect(X0 - (pw - total) / 2 - 2, Y - 8, pw + 4, ph + 4);
    x.fillStyle = '#d6dae0'; x.fillRect(X0 - (pw - total) / 2, Y - 6, pw, ph);
    x.fillStyle = '#eef0f4'; x.fillRect(X0 - (pw - total) / 2, Y - 6, pw, 2); }
  // tornado swirl logo
  const lx = X0 + logoW / 2, ly = Y + fs * 0.52;
  x.strokeStyle = '#1d2533'; x.lineCap = 'round';
  for (let i = 0; i < 5; i++) { const rw = logoW * 0.5 * (1 - i * 0.17), yy = ly - fs * 0.38 + i * fs * 0.17; x.lineWidth = Math.max(1.5, fs * 0.09); x.beginPath(); x.ellipse(lx + i * fs * 0.04, yy, rw, fs * 0.07, -0.08, Math.PI * 0.05, Math.PI * 1.7); x.stroke(); }
  x.fillStyle = '#1d2533'; x.textBaseline = 'top';
  x.fillText('STORMFRONT', X0 + logoW + 6, Y);
  if (big) { x.font = `700 ${Math.round(fs * 0.4)}px "Barlow Condensed", sans-serif`; x.fillStyle = '#3a4250'; const sub = 'RESEARCH  &  DEVELOPMENT'; const sw = x.measureText(sub).width; x.fillText(sub, X0 + logoW + 6 + (tw - sw) / 2, Y + fs + 2); }
  x.restore();
}
function lift(x, bx, level) { // blue two-post vehicle lift
  const c1 = '#2f6fd0', c2 = '#1d4a96';
  for (const px of [bx + 18, bx + BAY_W - 26]) { R(x, px, FLOOR - 104, 8, 104, c1); R(x, px + 5, FLOOR - 104, 3, 104, c2); R(x, px - 2, FLOOR - 6, 12, 6, '#2a2e34'); R(x, px + 1, FLOOR - 98, 6, 10, '#e8c22a'); }
  R(x, bx + 14, FLOOR - 110, BAY_W - 28, 6, c2); H(x, bx + 14, FLOOR - 110, BAY_W - 28, '#5a8ce0');
  void level;
}
function toolChest(x, X, floor, level, seed) { // red rolling tool chest
  const h = 30 + (seed % 2) * 6, w = 24;
  R(x, X, floor - h - 2, w, h, '#b8221a'); R(x, X, floor - h - 2, w, 2, '#e04a3a'); R(x, X + w - 3, floor - h - 2, 3, h, '#8a1610');
  for (let yy = floor - h + 4; yy < floor - 4; yy += 5) { H(x, X + 1, yy, w - 4, '#7a120c'); R(x, X + 8, yy - 3, 8, 1, '#d8dde2'); }
  R(x, X + 1, floor - 2, 3, 2, '#1a1a1a'); R(x, X + w - 4, floor - 2, 3, 2, '#1a1a1a');
  if (level >= 2) { R(x, X - 30, floor - 30, 28, 3, '#5a5e64'); R(x, X - 29, floor - 27, 2, 27, '#3a3e44'); R(x, X - 5, floor - 27, 2, 27, '#3a3e44'); R(x, X - 26, floor - 38, 10, 8, '#2a2e34'); R(x, X - 25, floor - 37, 8, 5, '#4a90e0'); }
}
function wallMonitor(x, X, Y, w, h) {
  R(x, X - 2, Y - 2, w + 4, h + 4, '#1e2228'); R(x, X, Y, w, h, '#0c1a2c');
  for (let i = 0; i < 6; i++) R(x, X + 3 + i * 8, Y + h - 4 - ((i * 7) % 5) * 3, 5, 2 + ((i * 7) % 5) * 3, i % 2 ? '#3a8aff' : '#3ac88a');
  R(x, X + 3, Y + 3, w * 0.5, 2, '#9ac4ff');
}
function glassRoom(x, X, Y, w, h, r, level, ground) { // lit glazed room with desks, screens and crew
  R(x, X, Y, w, h, '#e9d9b8');
  R(x, X, Y, w, Math.round(h * 0.45), '#f2e6cc');
  for (let i = X + 8; i < X + w - 20; i += 34) { R(x, i, Y + 6, 20, 14, '#1e2a3a'); R(x, i + 2, Y + 8, 16, 10, ['#3a8aff', '#3ac88a', '#e8a23a'][(i / 34 | 0) % 3]); }
  const fy = Y + h - 2;
  for (let i = X + 10; i < X + w - 30; i += 46) {
    R(x, i, fy - 14, 34, 3, '#7a6a5a'); R(x, i + 2, fy - 11, 2, 11, '#4a3e34'); R(x, i + 30, fy - 11, 2, 11, '#4a3e34');
    R(x, i + 10, fy - 24, 14, 10, '#1e2228'); R(x, i + 11, fy - 23, 12, 7, '#5aa0ff');
    if (r() < 0.75) { R(x, i + 26, fy - 22, 6, 8, ['#1f5ad0', '#e8e2d0', '#3a4a5a'][Math.floor(r() * 3)]); R(x, i + 27, fy - 27, 4, 5, '#d8a07a'); R(x, i + 26, fy - 28, 6, 2, '#3a2a1e'); }
  }
  // glass: tint, reflections, mullions and frame
  x.globalAlpha = 0.28; R(x, X, Y, w, h, '#9cc4e8'); x.globalAlpha = 0.35;
  for (let i = X; i < X + w; i += 26) line(x, i, Y + h, i + 18, Y, '#ffffff');
  x.globalAlpha = 1;
  for (let i = X; i <= X + w; i += Math.max(30, Math.floor(w / Math.round(w / 40)))) R(x, i - 1, Y, 3, h, '#5a626c');
  R(x, X - 2, Y - 2, w + 4, 3, '#5a626c'); if (ground) R(x, X - 2, Y + h - 2, w + 4, 2, '#3a4048');
  void level;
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
    if (document.fonts) document.fonts.load('italic 800 30px "Barlow Condensed"').then(() => { if (rt.scene === garageScene) this.bg = buildBackground(this.level); }).catch(() => {});
    const ex = this.bg.L.stations[0];
    this.px = ex.x + 90; this.dir = 1; this.walk = 0; this.camX = 0; this.t = 0;
    this.buildDOM();
    touchControls(this.painted ? null : 'walk');
    audio.silenceWorld();
    audio.clank();
    saveGame();
    this.offs = [bus.on('money', () => this.refreshDOM()), bus.on('levelup', () => this.refreshDOM())];
    this.offerT = setTimeout(() => { if (rt.scene === garageScene && !anyOverlay()) maybeOfferContract(); }, 900);
    if (!game.tutorial.seen.garage) { game.tutorial.seen.garage = true; setTimeout(() => toast(this.painted ? 'Welcome to your garage. Pick a vehicle and upgrades from the menu on the right, and take a job from Contracts below.' : input.touchMode ? 'Welcome to your garage. Walk with the arrow buttons and tap USE at a station. The contract board has your first job.' : 'Welcome to your garage. Walk with ← → (A/D) and press E to use stations. The contract board has your first job.', 'blue'), 500); }
  },
  exit() { clearTimeout(this.offerT); if (this.layout) removeEventListener('resize', this.layout); this.layout = null; this.dom.remove(); touchControls(null); this.offs.forEach(f => f()); },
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
    // quick menu down the right side (like a hub menu): same actions as the walk-up stations
    const side = el('div', { class: 'garage-side' });
    const item = (icon, label, fn) => { const b = el('button', { class: 'gs-btn', html: `${ICON[icon]}<span>${label}</span>` }); b.onclick = () => { if (anyOverlay()) return; audio.ui('open'); fn(); }; side.append(b); return b; };
    item('car', 'Vehicles', () => openDealership());
    item('wrench', 'Upgrades', () => openCustomize(null, 'perf'));
    item('box', 'Equipment', () => openCustomize(null, 'equip'));
    item('flask', 'Research', () => openResearchLab());
    item('contract', 'Contracts', () => openContracts());
    item('exit', 'Exit', () => this.use({ id: 'exit' })).classList.add('exit');
    d.append(this.top, this.clock, this.title, this.prompt, side);
    this.painted = painted();
    if (this.painted) {
      // the player's own hangar picture; the real menu sits over the painted one
      d.classList.add('painted-garage');
      side.innerHTML = '';
      item('car', 'Vehicles', () => openDealership());
      item('wrench', 'Upgrades', () => openCustomize(null, 'perf'));
      item('box', 'Equipment', () => openCustomize(null, 'equip'));
      item('flask', 'Research', () => openResearchLab());
      item('exit', 'Exit', () => this.use({ id: 'exit' }));
      const blur = el('img', { class: 'scene-art blur', src: 'assets/scenes/garage.jpg', alt: '' });
      const art = el('img', { class: 'scene-art', src: 'assets/scenes/garage.jpg', alt: '' });
      const bar = el('div', { class: 'garage-bar' });
      const bb = (icon, label, fn) => { const b = el('button', { class: 'gb-btn', html: `${ICON[icon]}<span>${label}</span>` }); b.onclick = () => { if (anyOverlay()) return; audio.ui('open'); fn(); }; bar.append(b); };
      bb('contract', 'Contracts', () => openContracts());
      bb('radar', 'Radar', () => this.openRadar());
      bb('map', 'World map', () => openWorldMap({ from: 'garage', onTravel: r => this.travel(r) }));
      bb('target', 'Forecast desk', () => game.level >= 3 ? openForecastDesk(this.E) : toast('The forecast desk opens at level 3.', ''));
      bb('archive', 'Archive', () => this.use({ id: 'archive' }));
      bb('garage', 'Office', () => this.use({ id: 'office' }));
      d.prepend(blur, art); d.append(bar);
      this.layout = () => {
        const W = innerWidth, H = innerHeight;
        const c = fitRect(GARAGE_ART.w, GARAGE_ART.h, W, H, 'contain'), v = fitRect(GARAGE_ART.w, GARAGE_ART.h, W, H, 'cover');
        Object.assign(art.style, { left: c.x + 'px', top: c.y + 'px', width: c.w + 'px', height: c.h + 'px' });
        Object.assign(blur.style, { left: v.x + 'px', top: v.y + 'px', width: v.w + 'px', height: v.h + 'px' });
        const M = GARAGE_ART.menu;
        Object.assign(side.style, { position: 'fixed', transform: 'none', left: (c.x + M.x * c.s) + 'px', top: (c.y + M.items[0] * c.s) + 'px', width: (M.w * c.s) + 'px', gap: '0' });
        [...side.children].forEach((b, i) => Object.assign(b.style, { position: 'absolute', left: 0, right: 0, top: ((M.items[i] - M.items[0]) * c.s) + 'px', height: (M.h * c.s) + 'px', fontSize: Math.max(10, 7.2 * c.s) + 'px', minWidth: 0 }));
        const below = H - (c.y + c.h);
        bar.style.top = (below >= 52 ? c.y + c.h + (below - 44) / 2 : H - 52) + 'px';
      };
      addEventListener('resize', this.layout); this.layout();
    }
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
    // storm outside: lightning flickers through the windows
    this.flash = (this.flash || 0) * Math.pow(0.004, dt);
    if ((this.outsideCover || 0) > 0.6 && (this.outsideRain || 0) > 0.2 && Math.random() < dt * 0.12) { this.flash = 0.5 + Math.random() * 0.4; audio.thunder(6 + Math.random() * 10, 0.7); }
    this.clockTxt.innerHTML = `<div class="t">${fmtTime()}</div><div class="d">${fmtDate()}</div>`;
    if (anyOverlay()) { this.prompt.classList.add('hidden'); return; }
    if (input.pressed('radar')) this.openRadar();
    if (input.pressed('contracts')) openContracts();
    if (input.pressed('map')) openWorldMap({ from: 'garage', onTravel: r => this.travel(r) });
    if (this.painted) { this.prompt.classList.add('hidden'); audio.soundscape({ garage: true, rain: this.outsideRain || 0, inside: true, wind: 0 }); return; }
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
    if (this.painted) { out.fillStyle = '#000'; out.fillRect(0, 0, rt.W, rt.H); return; }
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
    const g = ctx.createLinearGradient(0, TRUSS_Y, 0, wy0 + 22); g.addColorStop(0, L.top); g.addColorStop(1, L.hz);
    ctx.fillStyle = g; ctx.fillRect(0, TRUSS_Y, W, wy0 + 22 - TRUSS_Y); // sky behind every window
    if (this.outsideCover > 0.2) { ctx.globalAlpha = clamp(this.outsideCover, 0, 0.85); ctx.drawImage(overcast(cloudPalette(L), 0.6, L.golden), -((cam * 0.3 + this.t * 3) % 512), TRUSS_Y - 10, 512, 70); ctx.drawImage(overcast(cloudPalette(L), 0.6, L.golden), 512 - ((cam * 0.3 + this.t * 3) % 512), TRUSS_Y - 10, 512, 70); ctx.globalAlpha = 1; }
    if (this.flash > 0.02) { ctx.fillStyle = `rgba(220,225,255,${this.flash})`; ctx.fillRect(0, TRUSS_Y, W, wy0 + 22 - TRUSS_Y); }
    ctx.drawImage(this.bg.c, cam, 0, W, GH, 0, 0, W, GH);
    if (this.outsideRain > 0.1) { ctx.fillStyle = 'rgba(200,210,230,0.5)'; for (let i = 0; i < 30 * this.outsideRain; i++) { const rx = wx0 + 10 + (i * 37 + this.t * 60) % 100, ry = wy0 + (i * 13 + this.t * 140) % 22; ctx.fillRect(Math.round(rx), Math.round(ry), 1, 3); } }
    const comp = this.bg.L.stations.find(s => s.id === 'computer');
    this.drawScreens(ctx, comp.x - cam, W);
    // polished floor: mirror the wall into the floor, then mirror each parked vehicle about its wheels
    const reflA = [0.24, 0.28, 0.32, 0.36][this.level - 1];
    ctx.save(); ctx.globalAlpha = reflA; ctx.translate(0, FLOOR * 2); ctx.scale(1, -1);
    ctx.drawImage(this.buf, 0, FLOOR - (GH - FLOOR), W, GH - FLOOR, 0, FLOOR - (GH - FLOOR), W, GH - FLOOR); ctx.restore();
    for (const s of this.bg.L.stations) {
      if (s.id !== 'bay') continue;
      const v = game.vehicles[s.bay]; if (!v) continue;
      const spr = vehicleSprite(v), vx = s.x - cam - spr.padX - VEHICLE[v.id].len / 2;
      if (vx > W + 20 || vx + spr.w < -20) continue;
      const gy = FLOOR + 18 + (this.level >= 2 && s.bay === 0 ? -5 : 0);
      ctx.save(); ctx.beginPath(); ctx.rect(0, gy, W, GH - gy); ctx.clip(); ctx.globalAlpha = reflA * 0.9; ctx.translate(0, gy * 2 + 1); ctx.scale(1, -1);
      drawVehicle(ctx, v, vx, gy, { dir: 1, wheelAngle: 0, lift: 0 }); ctx.restore();
    }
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
    // interior lighting: ambient tint, then pendant lamps hanging from the trusses with warm pools
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = S.amb; ctx.fillRect(0, 0, W, GH);
    for (let lx = 70; lx < this.bg.W; lx += S.lamps) {
      const sx = lx - cam; if (sx < -160 || sx > W + 160) continue;
      const flick = this.level === 1 && hash1(Math.floor(this.t * 8), lx) > 0.97 ? 0.4 : 1;
      const ly = TRUSS_Y + 14;
      ctx.globalCompositeOperation = 'lighter';
      // a cone of light down to the floor, and a bright pool where it lands
      const cg = ctx.createLinearGradient(0, ly, 0, FLOOR + 30);
      cg.addColorStop(0, `rgba(255,240,210,${S.pool * 0.16 * flick})`); cg.addColorStop(1, `rgba(255,240,210,${S.pool * 0.03 * flick})`);
      ctx.fillStyle = cg; ctx.beginPath(); ctx.moveTo(sx - 8, ly + 2); ctx.lineTo(sx + 8, ly + 2); ctx.lineTo(sx + 78, FLOOR + 30); ctx.lineTo(sx - 78, FLOOR + 30); ctx.closePath(); ctx.fill();
      const gl = ctx.createRadialGradient(sx, ly + 4, 1, sx, ly + 18, 60); // glow around the lamp
      gl.addColorStop(0, `rgba(255,244,220,${S.pool * flick})`); gl.addColorStop(1, 'rgba(255,244,220,0)');
      ctx.fillStyle = gl; ctx.fillRect(sx - 100, ly - 40, 200, 170);
      ctx.save(); ctx.translate(sx, FLOOR + 26); ctx.scale(1, 0.25);
      const fl = ctx.createRadialGradient(0, 0, 2, 0, 0, 90);
      fl.addColorStop(0, `rgba(255,248,230,${S.pool * 0.9 * flick})`); fl.addColorStop(1, 'rgba(255,248,230,0)');
      ctx.fillStyle = fl; ctx.fillRect(-90, -90, 180, 180); ctx.restore();
      ctx.globalCompositeOperation = 'source-over';
      V(ctx, sx, TRUSS_Y + 3, ly - TRUSS_Y - 5, '#1a1c20');
      poly(ctx, [[sx - 3, ly - 3], [sx + 3, ly - 3], [sx + 8, ly + 2], [sx - 8, ly + 2]], '#2a2e34');
      R(ctx, sx - 6, ly + 2, 12, 1, flick < 1 ? '#8a7a5a' : '#fff8e0');
    }
    ctx.restore();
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
