// The shot cinematic: camera behind the shooter looking at the goalie and net.
// One scene per answer, picked by rarity tier:
//   miss → WIDE!, common → BLOCKED!, uncommon → GLOVE SAVE!, rare → POST!, epic → TOP SHELF!, legendary → BAR DOWN!
// The whole animation is a function of elapsed time, so every client plays the same shot
// at the same moment (the server schedules the reveal).
import { makeCanvas, rect, ellipse, line, poly, bandGradient, pixelText, rng, lerp, clamp, ease, shade } from './pixel.js';
import { renderSkater, SKATER_POSES as SP, mixPose, renderGoalie, GOALIE_POSES as GP, mixGoalie, drawNetBack, drawNetFront, NET, drawPuck, SK_W, GO_W } from './sprites.js';
import { drawCrowdRows } from './arena.js';
import { look as resolveLook } from './cosmetics.js';
import { SHOT_MS, TIER_BY_ID } from '../shared/scoring.js';

export const SCENE_W = 320, SCENE_H = 180;
const SKX = 8, SKY = 56;                  // skater sprite origin in scene
const GOX = 190 - GO_W / 2, GOY = 130 - 66; // goalie sprite origin in scene
const RELEASE = [SKX + 122, SKY + 106];

const TITLE_FILL = {
  miss: ['#ffffff', '#d5dbea', '#aab3cf', '#8a93b8'],
  common: ['#ffffff', '#eef2fb', '#cfd7e8', '#aab5cc'],
  uncommon: ['#f0ffe6', '#a6f58f', '#3ccf4e', '#1f9a36'],
  rare: ['#eef9ff', '#86d4ff', '#33a8ff', '#1d6fd1'],
  epic: ['#f6ecff', '#cfa3ff', '#a55cff', '#7430d1'],
  legendary: ['#fffbe6', '#ffe98a', '#ffc928', '#f08a0c'],
};
const RARITY_LABEL = { miss: 'NO SCORE', common: 'COMMON', uncommon: 'UNCOMMON', rare: 'RARE', epic: 'EPIC', legendary: 'LEGENDARY' };

// ---- cached title / badge images (built after fonts load)
const titleCache = {};
function titleImg(tier) {
  if (!titleCache[tier]) {
    const t = TIER_BY_ID[tier];
    titleCache[tier] = pixelText(t.shot, { size: tier === 'legendary' ? 34 : 28, fill: TITLE_FILL[tier], outlines: ['#0a1440', '#02040f'], shadow: 2, pad: 4 });
  }
  return titleCache[tier];
}
const badgeCache = {};
function badgeImg(tier) {
  if (!badgeCache[tier]) {
    const col = TIER_BY_ID[tier].color;
    const txt = pixelText(RARITY_LABEL[tier], { size: 10, font: 'Silkscreen', weight: 700, fill: [tier === 'common' || tier === 'legendary' || tier === 'miss' ? '#10173a' : '#ffffff'], outlines: [], shadow: 0, pad: 0 });
    const w = txt.width + 14, h = 14;
    const [c, g] = makeCanvas(w + 2, h + 2);
    rect(g, 2, 0, w - 2, h + 2, '#02040f'); rect(g, 0, 2, w + 2, h - 2, '#02040f');
    rect(g, 2, 1, w - 2, h, col); rect(g, 1, 2, w, h - 2, col);
    rect(g, 3, 2, w - 4, 2, shade(col, 0.35));
    rect(g, 2, h - 1, w - 2, 1, shade(col, -0.3));
    g.drawImage(txt, 8, Math.round((h + 2 - txt.height) / 2));
    badgeCache[tier] = c;
  }
  return badgeCache[tier];
}
export function resetTitleCache() { for (const k in titleCache) delete titleCache[k]; for (const k in badgeCache) delete badgeCache[k]; }

function hashStr(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

// ---------------------------------------------------------------- static backdrop
let backdrop = null;
function buildBackdrop() {
  const [c, g] = makeCanvas(SCENE_W, SCENE_H);
  // stands
  bandGradient(g, 0, 0, SCENE_W, 48, [[0, '#060a22'], [1, '#18235a']]);
  // banners hanging from the rafters
  for (let i = 0; i < 6; i++) { const x = 18 + i * 52; rect(g, x, 0, 12, 9, i % 2 ? '#c8102e' : '#1f4fd8'); rect(g, x + 2, 2, 8, 1, '#ffd23f'); rect(g, x + 4, 4, 4, 3, '#ffffff'); }
  // glass
  rect(g, 0, 44, SCENE_W, 14, '#9fc4e8'); g.globalAlpha = 0.5;
  rect(g, 0, 44, SCENE_W, 14, '#16245e'); g.globalAlpha = 1;
  for (let x = 0; x < SCENE_W; x += 64) rect(g, x, 44, 2, 14, '#c8d8ee');
  for (let x = 10; x < SCENE_W; x += 37) line(g, x, 56, x + 8, 46, 'rgba(255,255,255,0.35)', 1);
  // boards with ads
  rect(g, 0, 57, SCENE_W, 2, '#d8dee8');
  rect(g, 0, 59, SCENE_W, 10, '#f4f7fd');
  const ads = [['#c8102e', '#ffffff'], ['#1f4fd8', '#ffd23f'], ['#ffd23f', '#1a1c26'], ['#1f8a46', '#ffffff']];
  for (let i = 0; i < 7; i++) { const [b, f] = ads[i % 4]; const x = 6 + i * 46; rect(g, x, 60, 34, 7, b); for (let k = 0; k < 5; k++) rect(g, x + 4 + k * 6, 62, 4, 3, f); }
  rect(g, 0, 69, SCENE_W, 3, '#f2c200'); rect(g, 0, 72, SCENE_W, 1, '#9b7c00');
  // ice
  bandGradient(g, 0, 73, SCENE_W, SCENE_H - 73, [[0, '#c9dbf0'], [0.35, '#e3eefa'], [1, '#f4f9ff']]);
  const R = rng(77);
  for (let i = 0; i < 90; i++) { const x = R() * SCENE_W, y = 76 + R() * 100, l = 3 + R() * 10; line(g, x, y, x + l, y + (R() - 0.5) * 3, 'rgba(160,185,215,0.55)', 1); }
  // crease + goal line
  ellipse(g, 190, 127, 36, 11, '#7fb2f2'); rect(g, 150, 116, 80, 11, '#c9dbf0');
  ellipse(g, 190, 127, 33, 9, '#9cc4f6'); rect(g, 152, 116, 76, 11, '#e3eefa');
  rect(g, 0, 125, SCENE_W, 2, '#d23b3b');
  rect(g, 150, 125, 80, 2, '#d23b3b');
  // blue line far away
  rect(g, 0, 80, SCENE_W, 2, '#4f7fd8');
  // goal light
  rect(g, 186, 36, 8, 8, '#3a0d12'); rect(g, 187, 37, 6, 6, '#6b1a22');
  backdrop = c;
  return c;
}

// ---------------------------------------------------------------- particles
class Particles {
  constructor() { this.list = []; }
  add(p) { if (this.list.length < 900) this.list.push({ g: 0, drag: 0, size: 1, ...p, max: p.life }); }
  burst(x, y, n, opts) {
    for (let i = 0; i < n; i++) {
      const a = (opts.angle ?? 0) + (Math.random() - 0.5) * (opts.spread ?? Math.PI * 2);
      const v = (opts.speed ?? 40) * (0.4 + Math.random() * 0.8);
      const cols = opts.colors || ['#ffffff'];
      this.add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: (opts.life ?? 0.6) * (0.6 + Math.random() * 0.6), col: cols[(Math.random() * cols.length) | 0], g: opts.g ?? 60, size: opts.size ?? 1, drag: opts.drag ?? 1.5 });
    }
  }
  update(dt) {
    for (const p of this.list) {
      p.vy += p.g * dt; p.vx *= Math.max(0, 1 - p.drag * dt); p.vy *= Math.max(0, 1 - p.drag * dt * 0.5);
      p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
      if (p.floor && p.y > p.floor) { p.y = p.floor; p.vy *= -0.3; p.vx *= 0.6; }
    }
    this.list = this.list.filter(p => p.life > 0);
  }
  draw(g) {
    for (const p of this.list) {
      if (p.twinkle && Math.random() < 0.3) continue;
      const s = p.size * (p.shrink ? Math.max(0.3, p.life / p.max) : 1);
      rect(g, p.x - s / 2, p.y - s / 2, Math.max(1, s), Math.max(1, s), p.col);
    }
  }
}

// ---------------------------------------------------------------- the scene
/**
 * Builds the timeline for one shot. Times are fractions of the shot duration.
 */
function plan(result) {
  const tier = result.tier;
  const R = rng(hashStr(result.playerId + '|' + result.text + '|' + result.points) || 1);
  const n = NET;
  const P = { tier, dur: SHOT_MS[tier], windup: [0.16, 0.34], strike: [0.34, 0.39], release: 0.38, impact: 0.52, title: 0.5 };
  if (tier === 'legendary') Object.assign(P, { windup: [0.1, 0.3], strike: [0.3, 0.335], release: 0.33, impact: 0.5, title: 0.56, goal: 0.56 });
  // where the puck goes
  switch (tier) {
    case 'miss': {
      const high = R() < 0.5;
      P.target = high ? [n.x1 - 10 + R() * 30, n.top - 22] : [n.x1 + 18 + R() * 12, n.ice - 18];
      P.after = high ? [[n.x1 + 30, 46], [n.x1 + 60, 128]] : [[n.x1 + 70, 72], [n.x1 + 40, 140]];
      P.goalie = [['set', 0], ['reachRight', 0.46], ['ready', 0.7]];
      P.miss = high ? 'glass' : 'boards';
      break;
    }
    case 'common': {
      const side = R() < 0.5 ? -1 : 1;
      P.target = [190 + side * 18, 122];
      P.after = [[190 + side * 70, 150], [190 + side * 90, 160]];
      P.goalie = [['set', 0], ['butterfly', 0.42], ['butterfly', 0.8], ['set', 0.92]];
      break;
    }
    case 'uncommon': {
      P.target = [GOX + 42 + GP.gloveCatch.glove[0] + GP.gloveCatch.lean, GOY + GP.gloveCatch.glove[1] + GP.gloveCatch.drop];
      P.goalie = [['set', 0], ['gloveHigh', 0.47], ['gloveCatch', 0.54], ['gloveCatch', 0.8], ['gloveHigh', 0.88]];
      break;
    }
    case 'rare': {
      const right = R() < 0.6;
      P.target = right ? [n.x1 - 1, n.top + 18 + R() * 12] : [n.x0 + 1, n.top + 16 + R() * 12];
      P.after = right ? [[n.x1 + 60, 150], [n.x1 + 80, 170]] : [[n.x0 - 50, 160], [n.x0 - 60, 170]];
      P.goalie = [['set', 0], [right ? 'reachRight' : 'reachLeft', 0.44], ['beaten', 0.62], ['set', 0.85]];
      P.post = right ? 'right' : 'left';
      break;
    }
    case 'epic': {
      const left = R() < 0.55;
      P.target = left ? [n.bx0 + 6, n.top + 8] : [n.bx1 - 6, n.top + 8];
      P.after = [[P.target[0] + (left ? 4 : -4), n.btop + 14], [P.target[0] + (left ? 6 : -6), n.bice - 2]];
      P.goalie = [['set', 0], [left ? 'reachRight' : 'reachLeft', 0.44], ['beaten', 0.62]];
      P.goal = 0.53;
      break;
    }
    case 'legendary': {
      const x = 180 + (R() - 0.5) * 30;
      P.target = [x, n.top + 3];
      P.after = [[x + 2, n.bice - 3], [x + 4, n.bice - 2]];
      P.goalie = [['set', 0], ['butterfly', 0.42], ['sprawl', 0.5]];
      break;
    }
  }
  return P;
}

const SKATER_TRACK = (P, celly) => {
  const k = [['ready', 0], ['ready', P.windup[0]], ['windup', lerp(P.windup[0], P.windup[1], 0.6)], ['load', P.windup[1]], ['strike', P.strike[1]], ['follow', P.strike[1] + 0.08]];
  const scored = P.tier === 'epic' || P.tier === 'legendary';
  if (scored) {
    const c = { stick: 'stickUp', arms: 'armsUp', bow: 'bow', team: 'stickUp', legend: 'armsUp' }[celly] || 'stickUp';
    const at = (P.goal || P.impact) + 0.04;
    k.push(['follow', at], [c, at + 0.06]);
  } else k.push(['follow', P.impact + 0.12], ['slump', P.impact + 0.26]);
  return k;
};

function sampleTrack(track, t, poses, mixer) {
  let i = 0; while (i < track.length - 1 && t >= track[i + 1][1]) i++;
  const [a, ta] = track[i]; const nxt = track[i + 1];
  if (!nxt) return poses[a];
  const f = clamp((t - ta) / Math.max(0.0001, nxt[1] - ta), 0, 1);
  return mixer(poses[a], poses[nxt[0]], ease.inOut(f));
}

export class ShotScene {
  constructor(canvas) {
    this.canvas = canvas;
    canvas.width = SCENE_W; canvas.height = SCENE_H;
    this.g = canvas.getContext('2d'); this.g.imageSmoothingEnabled = false;
    [this.buf, this.bg] = makeCanvas(SCENE_W, SCENE_H);
    this.parts = new Particles();
    this.reduceMotion = false;
    this.result = null;
    this.onEvent = () => {};
  }

  /** Start (or join mid-way) a shot. elapsed = ms already played. */
  play(result, { elapsed = 0, speed = 1, goalieAvatar = null, onEvent = null } = {}) {
    this.result = result;
    this.look = resolveLook(result.avatar || {});
    this.gLook = resolveLook(goalieAvatar || result.avatar || {});
    this.P = plan(result);
    this.track = SKATER_TRACK(this.P, this.look.celly.kind);
    this.speed = speed;
    this.t0 = performance.now() - elapsed / speed;
    this.lastFrac = elapsed / this.P.dur;
    this.fired = new Set();
    this.parts = new Particles();
    this.trail = [];
    this.shake = 0; this.flash = 0; this.zoom = 1;
    this.onEvent = onEvent || (() => {});
    this.lastNow = performance.now();
    // events before the join point are skipped
    for (const [name, at] of this.events()) if (at < this.lastFrac) this.fired.add(name);
  }
  get duration() { return this.P ? this.P.dur / this.speed : 0; }
  get done() { return !this.result || this.frac >= 1; }

  events() {
    const P = this.P; const ev = [['skate', 0.02], ['windup', P.windup[0] + 0.02], ['shot', P.release], ['impact', P.impact], ['title', P.title]];
    if (P.goal) ev.push(['goal', P.goal]);
    if (P.tier === 'legendary') ev.push(['fw1', 0.6], ['fw2', 0.68], ['fw3', 0.76], ['fw4', 0.84], ['fw5', 0.9]);
    return ev;
  }

  fire(name) {
    if (this.fired.has(name)) return; this.fired.add(name);
    const P = this.P, tier = P.tier;
    const rm = this.reduceMotion;
    switch (name) {
      case 'skate': this.onEvent('skate'); break;
      case 'windup': this.onEvent('windup'); break;
      case 'shot':
        this.onEvent(tier === 'legendary' ? 'slapshot' : 'shot');
        this.parts.burst(RELEASE[0], RELEASE[1] + 4, 18, { angle: -Math.PI * 0.6, spread: 1.6, speed: 60, colors: ['#ffffff', '#e3eefa', '#c9dbf0'], g: 120, life: 0.5, size: 2 });
        if (!rm) this.shake = Math.max(this.shake, tier === 'legendary' ? 3 : 1.5);
        break;
      case 'impact': {
        const [x, y] = P.target;
        if (tier === 'miss') { this.onEvent(P.miss === 'glass' ? 'glass' : 'boards'); this.parts.burst(x, y, 8, { colors: ['#ffffff', '#c8d8ee'], speed: 40, life: 0.4 }); }
        if (tier === 'common') { this.onEvent('block'); this.parts.burst(x, y, 22, { angle: -Math.PI / 2, spread: 2.6, colors: ['#ffffff', '#e3eefa'], speed: 70, g: 140, life: 0.6, size: 2 }); }
        if (tier === 'uncommon') { this.onEvent('glove'); this.parts.burst(x, y, 10, { colors: ['#ffffff', '#3ccf4e'], speed: 45, life: 0.4 }); }
        if (tier === 'rare') { this.onEvent('post'); this.postFlash = 0.5; this.parts.burst(x, y, 26, { colors: ['#ffe066', '#ffffff', '#ff9a3c'], speed: 90, g: 90, life: 0.5 }); if (!rm) this.shake = 3; }
        if (tier === 'epic') { this.parts.burst(x, y, 10, { colors: ['#ffffff'], speed: 30, life: 0.4 }); }
        if (tier === 'legendary') { this.onEvent('crossbar'); this.postFlash = 0.8; this.barRing = 1; this.parts.burst(x, y, 40, { colors: ['#fff6b0', '#ffc928', '#ffffff', '#ff9a3c'], speed: 110, g: 80, life: 0.7, size: 2 }); if (!rm) this.shake = 5; }
        break;
      }
      case 'goal':
        this.onEvent(tier === 'legendary' ? 'legendGoal' : 'goal');
        this.goalLight = 1; this.flash = tier === 'legendary' ? 1 : 0.5; this.netBulge = 1;
        if (!rm) this.shake = tier === 'legendary' ? 7 : 3;
        this.parts.burst(P.after[0][0], P.after[0][1], 20, { colors: ['#ffffff', '#c8d8ee'], speed: 40, life: 0.5 });
        if (tier === 'legendary') for (let i = 0; i < 60; i++) this.parts.add({ x: Math.random() * SCENE_W, y: -Math.random() * 40, vx: (Math.random() - 0.5) * 20, vy: 20 + Math.random() * 30, g: 10, drag: 0.4, life: 3 + Math.random() * 2, col: ['#ffc928', '#ffffff', '#c8102e', '#33a8ff', '#3ccf4e'][i % 5], size: 2, twinkle: true });
        break;
      case 'title': this.titleAt = performance.now(); this.onEvent('title:' + tier); break;
      default:
        if (name.startsWith('fw')) {
          const x = 30 + Math.random() * 260, y = 8 + Math.random() * 28;
          const cols = [['#ffc928', '#fff6b0'], ['#ff4f6d', '#ffd1dc'], ['#33a8ff', '#c9f0ff'], ['#3ccf4e', '#d9ffd0'], ['#a55cff', '#ecd9ff']][(Math.random() * 5) | 0];
          this.parts.burst(x, y, rm ? 14 : 40, { colors: [...cols, '#ffffff'], speed: 70, g: 30, drag: 1.2, life: 1.1, size: 1 });
          this.onEvent('firework');
        }
    }
  }

  puckAt(f) {
    const P = this.P;
    if (f < P.release) return { x: RELEASE[0] - 6 + (f < P.strike[0] ? 0 : 6 * (f - P.strike[0]) / (P.release - P.strike[0])), y: RELEASE[1], s: 1.6, visible: true };
    const [tx, ty] = P.target;
    if (f < P.impact) {
      let k = (f - P.release) / (P.impact - P.release);
      if (P.tier === 'legendary') k = ease.inOut(k);
      const arc = Math.sin(k * Math.PI) * (ty < 100 ? 10 : 4);
      return { x: lerp(RELEASE[0], tx, k), y: lerp(RELEASE[1], ty, k) - arc, s: lerp(1.6, 0.9, k), visible: true, flying: true };
    }
    if (P.tier === 'uncommon') return { visible: false };
    if (!P.after) return { visible: false };
    const tEnd = P.goal ? P.goal + 0.03 : P.impact + 0.2;
    const tStop = Math.min(1, tEnd + 0.25);
    if (f < tEnd) {
      const k = (f - P.impact) / (tEnd - P.impact);
      const [ax, ay] = P.after[0];
      return { x: lerp(tx, ax, k), y: lerp(ty, ay, P.tier === 'legendary' ? k * k : k), s: 0.9, visible: true, flying: true };
    }
    const k = clamp((f - tEnd) / (tStop - tEnd), 0, 1);
    const [ax, ay] = P.after[0], [bx, by] = P.after[1];
    const bounce = P.tier === 'legendary' ? Math.abs(Math.sin(k * Math.PI * 2)) * (1 - k) * 6 : 0;
    return { x: lerp(ax, bx, ease.out(k)), y: lerp(ay, by, ease.out(k)) - bounce, s: 0.9, visible: true };
  }

  drawTrail(g, pk, f) {
    const kind = this.look.trail.kind;
    if (pk.flying) { this.trail.push({ x: pk.x, y: pk.y }); if (this.trail.length > 14) this.trail.shift(); }
    else if (this.trail.length) this.trail.shift();
    const tr = this.trail; if (tr.length < 2) return;
    const t = performance.now() / 1000;
    if (kind === 'none') { for (let i = 0; i < tr.length - 1; i += 2) rect(g, tr[i].x - 1, tr[i].y, 2, 1, 'rgba(20,24,40,0.25)'); return; }
    for (let i = 0; i < tr.length - 1; i++) {
      const a = tr[i], b = tr[i + 1], k = i / tr.length;
      if (kind === 'ice') { line(g, a.x, a.y, b.x, b.y, k > 0.5 ? '#ffffff' : '#bfe4ff', k > 0.6 ? 2 : 1); if (Math.random() < 0.3) this.parts.add({ x: a.x, y: a.y, vx: 0, vy: 8, life: 0.4, col: '#e8f6ff', twinkle: true }); }
      if (kind === 'fire') { line(g, a.x, a.y, b.x, b.y, k > 0.7 ? '#fff3a0' : k > 0.4 ? '#ff9a1f' : '#d8321f', k > 0.5 ? 3 : 2); if (Math.random() < 0.5) this.parts.add({ x: a.x, y: a.y, vx: (Math.random() - 0.5) * 10, vy: -20, g: -10, life: 0.35, col: Math.random() < 0.5 ? '#ff7a1a' : '#ffd23f', shrink: true, size: 2 }); }
      if (kind === 'rainbow') { const cols = ['#ff4f4f', '#ff9f1f', '#ffe14f', '#4fdc63', '#4fa8ff', '#9b5cff']; cols.forEach((c, j) => rect(g, a.x, a.y - 3 + j, Math.max(1, b.x - a.x + 1), 1, c)); }
      if (kind === 'golden') { line(g, a.x, a.y, b.x, b.y, k > 0.5 ? '#fff6b0' : '#ffc928', 2); if (Math.random() < 0.5) this.parts.add({ x: a.x + (Math.random() - 0.5) * 6, y: a.y + (Math.random() - 0.5) * 6, vx: 0, vy: 6, life: 0.6, col: Math.random() < 0.5 ? '#ffffff' : '#ffc928', twinkle: true }); }
    }
    if (kind === 'lightning') {
      let px0 = tr[0].x, py0 = tr[0].y;
      for (let i = 1; i < tr.length; i++) {
        const jx = tr[i].x, jy = tr[i].y + (i < tr.length - 1 ? Math.sin(t * 60 + i * 2) * 3 : 0);
        line(g, px0, py0, jx, jy, '#4fb4ff', 3); line(g, px0, py0, jx, jy, '#e8f8ff', 1);
        px0 = jx; py0 = jy;
      }
    }
  }

  frame(now = performance.now()) {
    if (!this.result) return;
    const realDt = Math.min(0.05, (now - this.lastNow) / 1000); this.lastNow = now;
    const P = this.P;
    const f = clamp(((now - this.t0) * this.speed) / P.dur, 0, 1.2);
    this.frac = f;
    for (const [name, at] of this.events()) if (f >= at && !this.fired.has(name)) this.fire(name);
    // slow motion around the legendary shot
    const slow = P.tier === 'legendary' && f > P.release - 0.02 && f < P.impact + 0.02 ? 0.35 : 1;
    this.parts.update(realDt * slow);
    const g = this.bg;
    const t = now / 1000;
    const scored = P.goal && f >= P.goal;
    const excite = scored ? (P.tier === 'legendary' ? 1 : 0.8) : f > P.impact && P.tier === 'rare' ? 0.5 : 0.15;

    g.drawImage(backdrop || buildBackdrop(), 0, 0);
    drawCrowdRows(g, 0, 10, SCENE_W, 6, t, excite, 11, this.reduceMotion);
    // goal light
    if (this.goalLight > 0 && Math.floor(t * 8) % 2 === 0) { rect(g, 187, 37, 6, 6, '#ff2a2a'); g.globalAlpha = 0.35; ellipse(g, 190, 40, 14, 10, '#ff4040'); g.globalAlpha = 1; }
    if (this.goalLight > 0) this.goalLight -= realDt * 0.25;

    // net back + puck if it's inside the net
    const pk = this.puckAt(f);
    const inNet = scored || (P.tier === 'epic' || P.tier === 'legendary') && f >= P.impact;
    if (this.netBulge > 0) this.netBulge = Math.max(0, this.netBulge - realDt * 1.6);
    drawNetBack(g, this.netBulge > 0 ? { x: P.after ? P.after[0][0] : 190, y: NET.btop + 20, amt: this.netBulge } : null);
    if (pk.visible && inNet) drawPuck(g, pk.x, pk.y, pk.s);

    // goalie
    const gpose = sampleTrack(P.goalie, f, GP, mixGoalie);
    if (P.tier === 'uncommon' && f >= P.impact) gpose.gloveHasPuck = true;
    const shiver = P.tier === 'legendary' && f > P.impact ? 0 : 0;
    g.drawImage(renderGoalie(gpose, this.gLook), GOX + shiver, GOY);
    if (this.postFlash > 0) this.postFlash -= realDt;
    drawNetFront(g, this.postFlash > 0 && Math.floor(t * 20) % 2 === 0 ? 1 : 0);

    // crossbar ring for bar down
    if (this.barRing > 0) {
      const r = (1 - this.barRing) * 40;
      g.globalAlpha = this.barRing; line(g, P.target[0] - r, P.target[1], P.target[0] + r, P.target[1], '#fff6b0', 1);
      line(g, P.target[0] - r * 0.6, P.target[1] - r * 0.3, P.target[0] + r * 0.6, P.target[1] - r * 0.3, '#ffc928', 1); g.globalAlpha = 1;
      this.barRing -= realDt * 1.2;
    }

    // puck in flight (in front of goalie)
    if (pk.visible && !inNet) { this.drawTrail(g, pk, f); drawPuck(g, pk.x, pk.y, pk.s); }
    else if (pk.visible) this.drawTrail(g, pk, f);
    // impact star on glove/pads
    if (f > P.impact && f < P.impact + 0.06 && P.tier !== 'epic') {
      const [x, y] = P.target; const s = 5;
      line(g, x - s, y, x + s, y, '#ffffff', 1); line(g, x, y - s, x, y + s, '#ffffff', 1); line(g, x - 3, y - 3, x + 3, y + 3, '#fff6b0', 1); line(g, x - 3, y + 3, x + 3, y - 3, '#fff6b0', 1);
    }

    // team mates for the team celly
    const pose = sampleTrack(this.track, f, SP, mixPose);
    const celly = this.look.celly.kind;
    const cellyOn = scored && f > (P.goal + 0.08);
    if (cellyOn && celly === 'team') {
      const hop = Math.abs(Math.sin(t * 8)) * 4;
      g.drawImage(renderSkater(SP.armsUp, { ...this.look, number: (this.look.number + 3) % 100 }), SKX + 150, SKY + 18 - hop);
    }
    // skater (front-most)
    let bob = this.reduceMotion ? 0 : Math.round(Math.sin(t * 6) * (f < P.windup[0] ? 1 : 0));
    if (cellyOn && !this.reduceMotion) bob = -Math.round(Math.abs(Math.sin(t * 7)) * (celly === 'legend' ? 6 : 3));
    const legendPose = cellyOn && celly === 'legend' && Math.floor(t * 4) % 2 === 1 ? SP.stickUp : pose;
    const sk = renderSkater(legendPose, this.look, { glow: cellyOn && P.tier === 'legendary' ? '#ffe680' : null });
    g.drawImage(sk, SKX, SKY + bob);
    if (cellyOn && celly === 'team') {
      const hop = Math.abs(Math.sin(t * 8 + 1)) * 4;
      g.drawImage(renderSkater(SP.stickUp, { ...this.look, number: (this.look.number + 7) % 100 }), SKX - 70, SKY + 26 - hop);
    }
    if (cellyOn && (celly === 'legend' || P.tier === 'legendary') && Math.random() < 0.6) this.parts.add({ x: SKX + 30 + Math.random() * 100, y: SKY + 20 + Math.random() * 90, vx: 0, vy: -12, g: 0, life: 0.6, col: Math.random() < 0.5 ? '#ffe680' : '#ffffff', twinkle: true });

    this.parts.draw(g);

    // title + rarity badge
    if (f >= P.title) {
      const img = titleImg(P.tier), badge = badgeImg(P.tier);
      const age = (now - (this.titleAt || now)) / 1000;
      const pop = this.reduceMotion ? 1 : clamp(ease.back(clamp(age / 0.35, 0, 1)), 0, 1.3);
      const w = Math.max(1, Math.round(img.width * pop)), h = Math.max(1, Math.round(img.height * pop));
      const wob = P.tier === 'legendary' && !this.reduceMotion ? Math.round(Math.sin(t * 6) * 1) : 0;
      g.drawImage(img, Math.round(SCENE_W / 2 - w / 2), Math.round(14 - (h - img.height) / 2) + wob, w, h);
      if (age > 0.2) g.drawImage(badge, Math.round(SCENE_W / 2 - badge.width / 2), 14 + img.height + 1);
    }

    // flash
    if (this.flash > 0) { g.fillStyle = `rgba(255,236,170,${this.flash * 0.6})`; g.fillRect(0, 0, SCENE_W, SCENE_H); this.flash -= realDt * 2; }

    // blit with shake + slow-mo zoom
    const out = this.g;
    let zx = 1;
    if (P.tier === 'legendary' && !this.reduceMotion) {
      if (f > P.windup[0] && f < P.impact + 0.04) zx = 1 + 0.12 * ease.inOut(clamp((f - P.windup[0]) / 0.1, 0, 1));
    }
    const sx = this.shake > 0 ? Math.round((Math.random() - 0.5) * this.shake * 2) : 0;
    const sy = this.shake > 0 ? Math.round((Math.random() - 0.5) * this.shake * 2) : 0;
    this.shake = Math.max(0, this.shake - realDt * 10);
    out.fillStyle = '#02040f'; out.fillRect(0, 0, SCENE_W, SCENE_H);
    if (zx !== 1) {
      const cw = SCENE_W / zx, ch = SCENE_H / zx;
      const cx = lerp(SCENE_W / 2, 175, 0.6), cy = lerp(SCENE_H / 2, 110, 0.6);
      out.drawImage(this.buf, cx - cw / 2, cy - ch / 2, cw, ch, sx, sy, SCENE_W, SCENE_H);
    } else out.drawImage(this.buf, sx, sy);
    // letterbox bars during slow motion
    if (slow < 1 && !this.reduceMotion) { rect(out, 0, 0, SCENE_W, 10, '#000'); rect(out, 0, SCENE_H - 10, SCENE_W, 10, '#000'); }
  }
}
