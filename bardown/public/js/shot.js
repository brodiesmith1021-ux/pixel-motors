// The shot cinematic: camera behind the shooter looking at the goalie and net.
// One scene per answer, picked by rarity tier:
//   miss → WIDE!, common → BLOCKED!, uncommon → GLOVE SAVE!, rare → POST!, epic → TOP SHELF!, legendary → BAR DOWN!
// The whole animation is a function of elapsed time, so every client plays the same shot
// at the same moment (the server schedules the reveal).
import { makeCanvas, rect, ellipse, ring, line, poly, bandGradient, pixelText, rng, lerp, clamp, ease, shade } from './pixel.js';
import { renderSkater, SKATER_POSES as SP, mixPose, renderGoalie, GOALIE_POSES as GP, mixGoalie, drawNetBack, drawNetFront, NET, drawPuck, SK_W, GO_W } from './sprites.js';
import { drawCrowdRows } from './arena.js';
import { look as resolveLook } from './cosmetics.js';
import { SHOT_MS, TIER_BY_ID } from '../shared/scoring.js';

export const SCENE_W = 320, SCENE_H = 180;
const OUT = 2; // the display canvas is 2x the scene so the camera can pan/zoom smoothly and the HUD stays crisp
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
export function resetTitleCache() { for (const k in titleCache) delete titleCache[k]; for (const k in badgeCache) delete badgeCache[k]; textCache.clear(); }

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
  if (tier === 'legendary') Object.assign(P, { windup: [0.1, 0.3], strike: [0.3, 0.335], release: 0.33, impact: 0.5, title: 0.6, goal: 0.6 });
  P.hitstop = { miss: 0.012, common: 0.025, uncommon: 0.02, rare: 0.03, epic: 0, legendary: 0.05 }[tier];
  P.R = R;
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

// ---------------------------------------------------------------- camera
// Keyframes [frac, centreX, centreY, zoom] in scene pixels: follow the skater in, then swing to the net.
function camKeys(P) {
  const [tx, ty] = P.target;
  if (P.tier === 'legendary') return [
    [0, 108, 104, 1.2], [P.windup[0], 122, 102, 1.16], [P.release - 0.02, 150, 96, 1.3],
    [P.impact - 0.03, tx, ty + 14, 1.5], [P.impact + 0.07, tx, ty + 16, 1.46],
    [P.goal, 182, 96, 1.2], [P.title + 0.05, 165, 92, 1.0], [1, 160, 90, 1.0],
  ];
  const hx = P.tier === 'miss' ? lerp(176, tx, 0.55) : lerp(185, tx, 0.4);
  const hy = P.tier === 'miss' ? lerp(96, ty, 0.35) : lerp(96, ty, 0.25);
  return [
    [0, 108, 104, 1.2], [P.windup[0], 126, 101, 1.15], [P.release, 150, 98, 1.12],
    [P.impact, hx, hy, 1.32], [P.impact + 0.1, hx - 4, hy + 2, 1.24], [P.title + 0.1, 166, 94, 1.06], [1, 162, 92, 1.03],
  ];
}
function sampleCam(keys, f) {
  let i = 0; while (i < keys.length - 1 && f >= keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1];
  if (!b) return a.slice(1);
  const k = ease.inOut(clamp((f - a[0]) / Math.max(0.0001, b[0] - a[0]), 0, 1));
  return [lerp(a[1], b[1], k), lerp(a[2], b[2], k), lerp(a[3], b[3], k)];
}

// ---------------------------------------------------------------- HUD text caches
const textCache = new Map();
function txt(key, make) { if (!textCache.has(key)) textCache.set(key, make()); return textCache.get(key); }
const popImg = (word, fill) => txt('pop|' + word, () => pixelText(word, { size: 11, font: 'Silkscreen', weight: 700, fill, outlines: ['#0a1440'], shadow: 1, pad: 2 }));
const ptsImg = (str, tier) => txt('pts|' + tier + '|' + str, () => pixelText(str, { size: 11, font: 'Silkscreen', weight: 700, fill: TITLE_FILL[tier], outlines: ['#0a1440', '#02040f'], shadow: 1, pad: 2 }));
const capImg = (str) => txt('cap|' + str, () => pixelText(str, { size: 16, font: 'Silkscreen', weight: 700, fill: ['#ffffff', '#ffffff', '#dfe6f6'], outlines: [], shadow: 0, pad: 0 }));
// boundaries of each letter inside the title image, for the letter-by-letter drop
function titleSlices(tier) {
  return txt('slices|' + tier, () => {
    const t = TIER_BY_ID[tier].shot, img = titleImg(tier);
    const [, mg] = makeCanvas(4, 4); mg.font = `700 ${tier === 'legendary' ? 34 : 28}px "Pixelify Sans"`;
    const xs = [0];
    for (let k = 1; k < t.length; k++) xs.push(Math.round(4 + mg.measureText(t.slice(0, k)).width));
    xs.push(img.width);
    const out = [];
    for (let k = 0; k < t.length; k++) if (t[k] !== ' ') out.push([xs[k], xs[k + 1] - xs[k]]);
    return out;
  });
}

const CALLS = {
  miss: ['WAY WIDE! THAT ONE IS IN THE STANDS!', 'OFF THE GLASS AND OUT OF PLAY!', 'NOT EVEN CLOSE. GOALIE NEVER MOVED.'],
  common: ['KICKED AWAY BY THE PAD!', 'STOPPED COLD. EVERYBODY HAD THAT ONE.', 'EASY SAVE, RIGHT INTO THE PADS!'],
  uncommon: ['FLASHES THE LEATHER! WHAT A GLOVE!', 'SNATCHED RIGHT OUT OF THE AIR!', 'ROBBED BY THE GLOVE HAND!'],
  rare: ['PING! RINGS IT OFF THE IRON!', 'OFF THE POST! SO CLOSE!', 'CLANG! THE POST SAVES HIM!'],
  epic: ['TOP SHELF, WHERE MOM HIDES THE COOKIES!', 'PICKS THE CORNER! WHAT A SNIPE!', 'UPSTAIRS! THE GOALIE HAD NO CHANCE!'],
  legendary: ['BAR DOWN!! ARE YOU KIDDING ME?!', 'OFF THE CROSSBAR AND IN! UNREAL!', 'BAR DOWN! ONE IN A MILLION!'],
};

export class ShotScene {
  constructor(canvas) {
    this.canvas = canvas;
    canvas.width = SCENE_W * OUT; canvas.height = SCENE_H * OUT;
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
    this.cam = camKeys(this.P);
    this.call = CALLS[this.P.tier][Math.floor(this.P.R() * CALLS[this.P.tier].length)];
    this.speed = speed;
    this.t0 = performance.now() - elapsed / speed;
    this.fired = new Set();
    this.parts = new Particles();
    this.trail = []; this.pops = []; this.crack = null; this.shock = null; this.prevPk = null;
    this.skx = 0; this.shake = 0; this.flash = 0; this.flashW = 0; this.goalLight = 0; this.netBulge = 0; this.postFlash = 0; this.barRing = 0; this.titleAt = 0;
    this.onEvent = onEvent || (() => {});
    this.lastNow = performance.now();
    // events before the join point are skipped (but their lasting marks are kept)
    const f0 = this.warp(elapsed / this.P.dur);
    for (const [name, at] of this.events()) if (at < f0) { this.fired.add(name); if (name === 'impact' && this.P.miss === 'glass') this.makeCrack(); if (name === 'title') this.titleAt = performance.now() - 2000; }
    this.frac = elapsed / this.P.dur;
  }
  get duration() { return this.P ? this.P.dur / this.speed : 0; }
  get done() { return !this.result || this.frac >= 1; }

  /** Hit-stop: time freezes for a beat at impact, then catches up (keeps every client in sync). */
  warp(f) {
    const P = this.P, h = this.reduceMotion ? 0 : P.hitstop || 0;
    if (!h || f < P.impact) return f;
    if (f < P.impact + h) return P.impact;
    const c = 0.08;
    if (f < P.impact + h + c) return P.impact + (f - P.impact - h) * (h + c) / c;
    return f;
  }

  events() {
    const P = this.P;
    const ev = [['skate', 0.02], ['stop', P.windup[0] - 0.015], ['windup', P.windup[0] + 0.02], ['shot', P.release], ['impact', P.impact], ['title', P.title]];
    if (P.goal) ev.push(['goal', P.goal]);
    if (P.tier === 'uncommon') ev.push(['leather', P.impact + 0.14]);
    if (P.tier === 'legendary') ev.push(['fw1', 0.64], ['fw2', 0.7], ['fw3', 0.77], ['fw4', 0.84], ['fw5', 0.9], ['fw6', 0.95]);
    if (P.tier === 'epic') ev.push(['fw1', 0.72], ['fw2', 0.84]);
    return ev;
  }

  feet() { return [SKX + this.skx + 74, SKY + 128]; }

  makeCrack() {
    const [x, y] = this.P.target, R = rng(hashStr(this.result.text) || 3), lines = [];
    for (let i = 0; i < 7; i++) {
      let a = R() * Math.PI * 2, px0 = x, py0 = y; const pts = [[px0, py0]];
      for (let s = 0; s < 3; s++) { a += (R() - 0.5) * 0.9; px0 += Math.cos(a) * (3 + R() * 5); py0 += Math.sin(a) * (2 + R() * 3); pts.push([px0, py0]); }
      lines.push(pts);
    }
    this.crack = { x, y, lines };
  }

  pop(word, x, y, fill) { this.pops.push({ img: popImg(word, fill), x, y, born: performance.now() }); }

  fire(name) {
    if (this.fired.has(name)) return; this.fired.add(name);
    const P = this.P, tier = P.tier;
    const rm = this.reduceMotion;
    switch (name) {
      case 'skate': this.onEvent('skate'); break;
      case 'stop': { // hockey stop: a fan of snow
        const [fx, fy] = this.feet();
        this.parts.burst(fx + 10, fy - 2, rm ? 8 : 26, { angle: -0.35, spread: 1.1, speed: 70, colors: ['#ffffff', '#e8f2ff', '#cfe0f5'], g: 160, life: 0.55, size: 2, drag: 2 });
        break;
      }
      case 'windup': this.onEvent('windup'); break;
      case 'shot':
        this.onEvent(tier === 'legendary' ? 'slapshot' : 'shot');
        this.parts.burst(RELEASE[0], RELEASE[1] + 4, 22, { angle: -Math.PI * 0.6, spread: 1.6, speed: 70, colors: ['#ffffff', '#e3eefa', '#c9dbf0'], g: 120, life: 0.5, size: 2 });
        if (tier === 'legendary') this.pop('CRACK!', RELEASE[0] - 10, RELEASE[1] - 30, ['#ffffff', '#ffe98a']);
        if (!rm) this.shake = Math.max(this.shake, tier === 'legendary' ? 3 : 1.5);
        break;
      case 'impact': {
        const [x, y] = P.target;
        if (tier === 'miss') {
          this.onEvent(P.miss === 'glass' ? 'glass' : 'boards');
          this.parts.burst(x, y, 12, { colors: ['#ffffff', '#c8d8ee'], speed: 45, life: 0.45 });
          if (P.miss === 'glass') { this.makeCrack(); this.pop('CRASH!', x, y - 10, ['#ffffff', '#c8d8ee']); } else this.pop('THUD!', x, y - 10, ['#ffffff', '#d5dbea']);
          if (!rm) this.shake = 2;
        }
        if (tier === 'common') { this.onEvent('block'); this.parts.burst(x, y, 26, { angle: -Math.PI / 2, spread: 2.6, colors: ['#ffffff', '#e3eefa'], speed: 80, g: 140, life: 0.6, size: 2 }); this.pop('STOPPED!', x, y - 26, ['#ffffff', '#cfd7e8']); if (!rm) this.shake = 2; }
        if (tier === 'uncommon') { this.onEvent('glove'); this.parts.burst(x, y, 14, { colors: ['#ffffff', '#3ccf4e', '#a6f58f'], speed: 50, life: 0.45 }); this.pop('SNAG!', x, y - 18, TITLE_FILL.uncommon); if (!rm) this.shake = 1.5; }
        if (tier === 'rare') { this.onEvent('post'); this.postFlash = 0.6; this.parts.burst(x, y, 30, { colors: ['#ffe066', '#ffffff', '#ff9a3c'], speed: 100, g: 90, life: 0.5 }); this.pop('PING!', x + (P.post === 'right' ? 8 : -30), y - 14, ['#ffffff', '#ffe98a', '#ffc928']); this.shock = { x, y, born: performance.now(), col: '#ffe98a', r: 22 }; if (!rm) this.shake = 3.5; }
        if (tier === 'epic') { this.parts.burst(x, y, 14, { colors: ['#ffffff', '#cfa3ff'], speed: 35, life: 0.45 }); }
        if (tier === 'legendary') {
          this.onEvent('crossbar'); this.postFlash = 1; this.barRing = 1; this.flashW = rm ? 0 : 1;
          this.shock = { x, y, born: performance.now(), col: '#fff6b0', r: 70 };
          this.parts.burst(x, y, 50, { colors: ['#fff6b0', '#ffc928', '#ffffff', '#ff9a3c'], speed: 120, g: 80, life: 0.8, size: 2 });
          this.pop('CLANG!', x - 20, y - 18, ['#ffffff', '#ffe98a', '#ffc928']);
          if (!rm) this.shake = 6;
        }
        break;
      }
      case 'leather': {
        const [x, y] = P.target;
        for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; this.parts.add({ x, y, vx: Math.cos(a) * 30, vy: Math.sin(a) * 30, g: 0, drag: 3, life: 0.5, col: i % 2 ? '#ffffff' : '#a6f58f', twinkle: true }); }
        break;
      }
      case 'goal':
        this.onEvent(tier === 'legendary' ? 'legendGoal' : 'goal');
        this.goalLight = 1; this.flash = tier === 'legendary' ? 1 : 0.55; this.netBulge = 1;
        if (!rm) this.shake = tier === 'legendary' ? 7 : 3.5;
        this.parts.burst(P.after[0][0], P.after[0][1], 24, { colors: ['#ffffff', '#c8d8ee'], speed: 45, life: 0.5 });
        this.pop('GOAL!', 172, 46, tier === 'legendary' ? TITLE_FILL.legendary : ['#ffffff', '#ff8a8a', '#ff3b3b']);
        { const n = tier === 'legendary' ? 110 : 45; for (let i = 0; i < n; i++) this.parts.add({ x: Math.random() * SCENE_W, y: -Math.random() * 60, vx: (Math.random() - 0.5) * 24, vy: 16 + Math.random() * 30, g: 8, drag: 0.4, life: 3.5 + Math.random() * 2, col: ['#ffc928', '#ffffff', '#c8102e', '#33a8ff', '#3ccf4e', '#a55cff'][i % 6], size: 2, twinkle: true, confetti: true }); }
        break;
      case 'title': this.titleAt = performance.now(); this.onEvent('title:' + tier); break;
      default:
        if (name.startsWith('fw')) {
          const x = 30 + Math.random() * 260, y = 8 + Math.random() * 30;
          const cols = [['#ffc928', '#fff6b0'], ['#ff4f6d', '#ffd1dc'], ['#33a8ff', '#c9f0ff'], ['#3ccf4e', '#d9ffd0'], ['#a55cff', '#ecd9ff']][(Math.random() * 5) | 0];
          // rocket streak then burst
          for (let i = 0; i < 6; i++) this.parts.add({ x, y: y + 10 + i * 4, vx: 0, vy: -8, g: 0, life: 0.15 + i * 0.03, col: '#fff6b0' });
          this.parts.burst(x, y, rm ? 14 : 46, { colors: [...cols, '#ffffff'], speed: 75, g: 28, drag: 1.2, life: 1.2, size: 1 });
          this.onEvent('firework');
        }
    }
  }

  puckAt(f) {
    const P = this.P;
    if (f < P.release) return { x: RELEASE[0] - 6 + this.skx + (f < P.strike[0] ? 0 : 6 * (f - P.strike[0]) / (P.release - P.strike[0])), y: RELEASE[1], s: 1.6, visible: true, ground: RELEASE[1] + 1 };
    const [tx, ty] = P.target;
    if (f < P.impact) {
      let k = (f - P.release) / (P.impact - P.release);
      if (P.tier === 'legendary') k = ease.inOut(k);
      const arc = Math.sin(k * Math.PI) * (ty < 100 ? 10 : 4);
      const groundEnd = ty > 118 ? ty + 2 : P.tier === 'miss' && P.miss === 'glass' ? 74 : 127;
      return { x: lerp(RELEASE[0], tx, k), y: lerp(RELEASE[1], ty, k) - arc, s: lerp(1.6, 0.9, k), visible: true, flying: true, ground: lerp(RELEASE[1] + 2, groundEnd, k) };
    }
    if (P.tier === 'uncommon') return { visible: false };
    if (!P.after) return { visible: false };
    const tEnd = P.goal ? P.goal + 0.03 : P.impact + 0.2;
    const tStop = Math.min(1, tEnd + 0.28);
    if (f < tEnd) {
      const k = (f - P.impact) / (tEnd - P.impact);
      const [ax, ay] = P.after[0];
      return { x: lerp(tx, ax, k), y: lerp(ty, ay, P.tier === 'legendary' ? k * k : k), s: 0.9, visible: true, flying: true };
    }
    const k = clamp((f - tEnd) / (tStop - tEnd), 0, 1);
    const [ax, ay] = P.after[0], [bx, by] = P.after[1];
    const amp = P.tier === 'legendary' ? 6 : P.tier === 'common' || P.tier === 'rare' || P.tier === 'miss' ? 5 : 0;
    const bounce = Math.abs(Math.sin(k * Math.PI * 2.5)) * (1 - k) * amp;
    const y = lerp(ay, by, ease.out(k));
    return { x: lerp(ax, bx, ease.out(k)), y: y - bounce, s: 0.9, visible: true, ground: amp ? y + 1 : null };
  }

  drawTrail(g, pk) {
    const kind = this.look.trail.kind;
    if (pk.flying) { this.trail.push({ x: pk.x, y: pk.y }); if (this.trail.length > 16) this.trail.shift(); }
    else if (this.trail.length) this.trail.shift();
    const tr = this.trail; if (tr.length < 2) return;
    const t = performance.now() / 1000;
    if (kind === 'none') { for (let i = 0; i < tr.length - 1; i++) { g.globalAlpha = i / tr.length * 0.5; line(g, tr[i].x, tr[i].y, tr[i + 1].x, tr[i + 1].y, '#ffffff', 1); } g.globalAlpha = 1; return; }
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

  drawPuckFull(g, pk) {
    if (pk.ground != null && pk.ground > pk.y - 0.5) { const d = clamp((pk.ground - pk.y) / 40, 0, 1); g.globalAlpha = 0.35 * (1 - d * 0.6); ellipse(g, pk.x, pk.ground, 3 * pk.s * (1 - d * 0.4), 1, '#14204a'); g.globalAlpha = 1; }
    // speed streak
    if (pk.flying && this.prevPk) { const dx = pk.x - this.prevPk.x, dy = pk.y - this.prevPk.y; if (Math.abs(dx) + Math.abs(dy) > 2) { g.globalAlpha = 0.55; line(g, pk.x - dx * 1.6, pk.y - dy * 1.6, pk.x, pk.y, '#ffffff', 1); g.globalAlpha = 1; } }
    drawPuck(g, pk.x, pk.y, pk.s);
    if (pk.flying && pk.s > 0.8 && Math.floor(performance.now() / 50) % 2) rect(g, pk.x + 1, pk.y - 1, 1, 1, '#9aa0b8'); // spin glint
    this.prevPk = pk.visible ? { x: pk.x, y: pk.y } : null;
  }

  frame(now = performance.now()) {
    if (!this.result) return;
    const realDt = Math.min(0.05, (now - this.lastNow) / 1000); this.lastNow = now;
    const P = this.P, rm = this.reduceMotion;
    const fr = clamp(((now - this.t0) * this.speed) / P.dur, 0, 1.2);
    this.frac = fr;
    const f = this.warp(fr);
    const frozen = f === P.impact && fr > P.impact;
    // skater skates in from off-screen left, then glides after a goal
    const inK = clamp(f / Math.max(0.01, P.windup[0] - 0.02), 0, 1);
    const cellyAt = (P.goal || 2) + 0.08;
    const cellyK = clamp((f - cellyAt) / 0.4, 0, 1);
    this.skx = rm ? 0 : Math.round(-86 * (1 - ease.out(inK)) + ease.out(cellyK) * (P.tier === 'legendary' ? 50 : 34));
    for (const [name, at] of this.events()) if (f >= at && !this.fired.has(name)) this.fire(name);
    const slow = P.tier === 'legendary' && f > P.release - 0.02 && f < P.impact + 0.02 ? 0.35 : 1;
    if (!frozen) this.parts.update(realDt * slow);
    const g = this.bg;
    const t = now / 1000;
    const scored = P.goal && f >= P.goal;
    const excite = scored ? (P.tier === 'legendary' ? 1 : 0.8) : f > P.impact && P.tier === 'rare' ? 0.55 : f > P.windup[0] ? 0.25 : 0.12;

    g.drawImage(backdrop || buildBackdrop(), 0, 0);
    drawCrowdRows(g, 0, 10, SCENE_W, 6, t, excite, 11, rm);
    // cracked glass
    if (this.crack) { for (const pts of this.crack.lines) for (let i = 0; i < pts.length - 1; i++) line(g, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], i ? 'rgba(255,255,255,0.7)' : '#ffffff', 1); rect(g, this.crack.x - 1, this.crack.y - 1, 3, 3, '#ffffff'); }
    // goal light + rotating beacon
    if (this.goalLight > 0) {
      const on = Math.floor(t * 8) % 2 === 0;
      if (on) rect(g, 187, 37, 6, 6, '#ff2a2a');
      if (!rm) {
        const a = t * 5; g.globalAlpha = 0.16 * Math.min(1, this.goalLight * 2);
        for (const s of [0, Math.PI]) poly(g, [[190, 40], [190 + Math.cos(a + s - 0.18) * 260, 40 + Math.sin(a + s - 0.18) * 120], [190 + Math.cos(a + s + 0.18) * 260, 40 + Math.sin(a + s + 0.18) * 120]], '#ff3030');
        g.globalAlpha = 1;
      }
      g.globalAlpha = 0.35; ellipse(g, 190, 40, 14, 10, '#ff4040'); g.globalAlpha = 1;
      this.goalLight -= realDt * 0.22;
    }

    // net back + puck if inside the net
    const pk = this.puckAt(f);
    const inNet = scored || (P.tier === 'epic' || P.tier === 'legendary') && f >= P.impact;
    if (this.netBulge > 0) this.netBulge = Math.max(0, this.netBulge - realDt * 1.1);
    const ripple = this.netBulge > 0 ? Math.abs(Math.sin((1 - this.netBulge) * 14)) * this.netBulge : 0;
    drawNetBack(g, this.netBulge > 0 ? { x: P.after ? P.after[0][0] : 190, y: NET.btop + 20, amt: ripple } : null);
    if (pk.visible && inNet) drawPuck(g, pk.x, pk.y, pk.s);

    // goalie (breathing sway before the shot, shoved back by the bar-down)
    const gpose = sampleTrack(P.goalie, f, GP, mixGoalie);
    if (P.tier === 'uncommon' && f >= P.impact) gpose.gloveHasPuck = true;
    const sway = rm || f > P.release ? 0 : Math.round(Math.sin(t * 2.4) * 1.2);
    const bob = rm || f > P.release ? 0 : Math.round(Math.sin(t * 4.8) * 0.6);
    g.drawImage(renderGoalie(gpose, this.gLook), GOX + sway, GOY + bob);
    if (this.postFlash > 0 && !frozen) this.postFlash -= realDt;
    const vib = this.postFlash > 0 && !rm ? (Math.floor(t * 40) % 2 ? 1 : -1) : 0;
    g.save(); g.translate(vib, 0);
    drawNetFront(g, this.postFlash > 0 && Math.floor(t * 20) % 2 === 0 ? 1 : 0);
    g.restore();

    // crossbar ring + shockwave
    if (this.barRing > 0) {
      const r = (1 - this.barRing) * 40;
      g.globalAlpha = this.barRing; line(g, P.target[0] - r, P.target[1], P.target[0] + r, P.target[1], '#fff6b0', 1);
      line(g, P.target[0] - r * 0.6, P.target[1] - r * 0.3, P.target[0] + r * 0.6, P.target[1] - r * 0.3, '#ffc928', 1); g.globalAlpha = 1;
      if (!frozen) this.barRing -= realDt * 1.2;
    }
    if (this.shock) {
      const a = (now - this.shock.born) / 1000 / 0.55;
      if (a >= 1) this.shock = null;
      else if (!rm) { const r = 3 + ease.out(a) * this.shock.r; g.globalAlpha = 1 - a; ring(g, this.shock.x, this.shock.y, r, r * 0.55, this.shock.col); if (r > 8) ring(g, this.shock.x, this.shock.y, r - 5, (r - 5) * 0.55, '#ffffff'); g.globalAlpha = 1; }
    }

    // puck in flight (in front of goalie)
    if (pk.visible && !inNet) { this.drawTrail(g, pk); this.drawPuckFull(g, pk); }
    else { if (pk.visible) this.drawTrail(g, pk); this.prevPk = null; }
    // impact star
    if (f >= P.impact && f < P.impact + 0.07 && P.tier !== 'epic') {
      const [x, y] = P.target; const s = frozen ? 7 : 5;
      line(g, x - s, y, x + s, y, '#ffffff', 1); line(g, x, y - s, x, y + s, '#ffffff', 1); line(g, x - 3, y - 3, x + 3, y + 3, '#fff6b0', 1); line(g, x - 3, y + 3, x + 3, y - 3, '#fff6b0', 1);
    }

    // skater + celebration
    const pose = sampleTrack(this.track, f, SP, mixPose);
    const celly = this.look.celly.kind;
    const cellyOn = scored && f > cellyAt;
    const X = SKX + this.skx;
    if (cellyOn && celly === 'team') {
      const hop = Math.abs(Math.sin(t * 8)) * 4;
      g.drawImage(renderSkater(SP.armsUp, { ...this.look, number: (this.look.number + 3) % 100 }), X + 150, SKY + 18 - hop);
    }
    let sy = 0;
    if (!rm && f < P.windup[0]) sy = Math.round(Math.abs(Math.sin(t * 9)) * 2); // stride
    const kneeSlide = cellyOn && P.tier === 'legendary' && cellyK < 1;
    if (cellyOn && !rm) sy = kneeSlide ? 8 : -Math.round(Math.abs(Math.sin(t * 7)) * (celly === 'legend' ? 6 : 3));
    // skate snow while moving
    if (!rm && !frozen && ((inK < 1 && inK > 0) || kneeSlide) && Math.random() < 0.7) { const [fx, fy] = this.feet(); this.parts.add({ x: fx - 8 + Math.random() * 16, y: fy - 2, vx: -20 - Math.random() * 30, vy: -10 - Math.random() * 14, g: 90, drag: 1.5, life: 0.45, col: Math.random() < 0.5 ? '#ffffff' : '#dbe8f7', size: 2 }); }
    // ice shadow under skater
    g.globalAlpha = 0.18; ellipse(g, X + 76, SKY + 130, 34, 4, '#14204a'); g.globalAlpha = 1;
    const legendPose = cellyOn && celly === 'legend' && Math.floor(t * 4) % 2 === 1 ? SP.stickUp : pose;
    const sk = renderSkater(legendPose, this.look, { glow: cellyOn && P.tier === 'legendary' ? '#ffe680' : null });
    g.drawImage(sk, X, SKY + sy);
    if (cellyOn && celly === 'team') {
      const hop = Math.abs(Math.sin(t * 8 + 1)) * 4;
      g.drawImage(renderSkater(SP.stickUp, { ...this.look, number: (this.look.number + 7) % 100 }), X - 70, SKY + 26 - hop);
    }
    if (cellyOn && (celly === 'legend' || P.tier === 'legendary') && Math.random() < 0.6) this.parts.add({ x: X + 30 + Math.random() * 100, y: SKY + 20 + Math.random() * 90, vx: 0, vy: -12, g: 0, life: 0.6, col: Math.random() < 0.5 ? '#ffe680' : '#ffffff', twinkle: true });

    this.parts.draw(g);

    // world-space popups (PING!, SNAG!, GOAL!)
    this.pops = this.pops.filter(p => now - p.born < 1100);
    for (const p of this.pops) {
      const a = (now - p.born) / 1100;
      const s = rm ? 1 : clamp(ease.back(clamp(a / 0.18, 0, 1)), 0, 1.25);
      const w = Math.max(1, Math.round(p.img.width * s)), h = Math.max(1, Math.round(p.img.height * s));
      g.globalAlpha = a > 0.75 ? (1 - a) / 0.25 : 1;
      g.drawImage(p.img, Math.round(p.x - w / 2 + p.img.width / 2), Math.round(p.y - a * 12 - (h - p.img.height) / 2), w, h);
      g.globalAlpha = 1;
    }

    // ---- composite through the camera
    const out = this.g, W = SCENE_W * OUT, H = SCENE_H * OUT;
    let [cx, cy, z] = rm ? [160, 90, 1] : sampleCam(this.cam, f);
    const hw = SCENE_W / 2 / z, hh = SCENE_H / 2 / z;
    cx = clamp(cx, hw, SCENE_W - hw); cy = clamp(cy, hh, SCENE_H - hh);
    if (this.shake > 0) { cx += (Math.random() - 0.5) * this.shake * 2 / z; cy += (Math.random() - 0.5) * this.shake * 2 / z; }
    this.shake = Math.max(0, this.shake - realDt * 9);
    out.fillStyle = '#02040f'; out.fillRect(0, 0, W, H);
    // snap the source rect to the output grid so the pixels don't shimmer
    const step = 1 / (OUT * z);
    const sx0 = Math.round((cx - hw) / step) * step, sy0 = Math.round((cy - hh) / step) * step;
    out.drawImage(this.buf, sx0, sy0, hw * 2, hh * 2, 0, 0, W, H);

    // flashes
    if (this.flashW > 0) { out.fillStyle = `rgba(255,255,255,${Math.min(1, this.flashW) * 0.85})`; out.fillRect(0, 0, W, H); if (!frozen) this.flashW -= realDt * 3; }
    if (this.flash > 0) { out.fillStyle = `rgba(255,236,170,${this.flash * 0.55})`; out.fillRect(0, 0, W, H); this.flash -= realDt * 2; }

    // letterbox during the slow-mo
    const lb = P.tier === 'legendary' && !rm ? clamp(Math.min((f - (P.windup[1] - 0.04)) / 0.05, (P.goal + 0.04 - f) / 0.05), 0, 1) : 0;
    if (lb > 0) { rect(out, 0, 0, W, Math.round(26 * lb), '#000'); rect(out, 0, H - Math.round(26 * lb), W, Math.round(26 * lb), '#000'); }
    if (slow < 1 && !rm && Math.floor(t * 3) % 2 === 0) { const s = capImg('SLOW MO'); out.drawImage(s, W - s.width - 14, 6); }

    // ---- HUD: title, badge, points, caption
    this.drawHUD(out, f, now, t);
  }

  drawHUD(out, f, now, t) {
    const P = this.P, rm = this.reduceMotion, O = OUT, W = SCENE_W * O;
    if (f >= P.title) {
      const img = titleImg(P.tier), badge = badgeImg(P.tier);
      const age = (now - (this.titleAt || now)) / 1000;
      const tx = Math.round(W / 2 - img.width * O / 2), ty = 12 * O;
      // god-rays behind the big ones
      if ((P.tier === 'legendary' || P.tier === 'epic') && !rm) {
        const cxr = W / 2, cyr = ty + img.height * O / 2, n = 14, rot = t * 0.6;
        out.globalAlpha = Math.min(1, age * 2) * (P.tier === 'legendary' ? 0.3 : 0.18);
        for (let i = 0; i < n; i++) { const a = rot + i / n * Math.PI * 2; poly(out, [[cxr, cyr], [cxr + Math.cos(a - 0.09) * 520, cyr + Math.sin(a - 0.09) * 520], [cxr + Math.cos(a + 0.09) * 520, cyr + Math.sin(a + 0.09) * 520]], P.tier === 'legendary' ? '#ffd23f' : '#c99bff'); }
        out.globalAlpha = 1;
      }
      // letters drop in one at a time
      const slices = titleSlices(P.tier);
      const wob = P.tier === 'legendary' && !rm ? Math.round(Math.sin(t * 6) * O) : 0;
      slices.forEach(([sx, sw], k) => {
        const a = rm ? 1 : clamp((age - k * 0.045) / 0.3, 0, 1);
        if (a <= 0) return;
        const dy = Math.round((1 - clamp(ease.back(a), 0, 1.2)) * -70);
        const wave = !rm && age > 1 ? Math.round(Math.sin(t * 5 + k * 0.7) * O) : 0;
        out.drawImage(img, sx, 0, sw, img.height, tx + sx * O, ty + dy + wob + wave, sw * O, img.height * O);
      });
      // shine sweep after landing
      const sh = (age - 0.6) / 0.5;
      if (sh > 0 && sh < 1 && !rm) {
        const x = tx + sh * img.width * O;
        out.globalAlpha = 0.5; rect(out, x, ty + 6, 6, img.height * O - 12, '#ffffff'); rect(out, x + 10, ty + 6, 2, img.height * O - 12, '#ffffff'); out.globalAlpha = 1;
      }
      // badge + points side by side
      const by = ty + img.height * O + 2;
      if (age > 0.3) {
        const n = Math.round(this.result.points * clamp((age - 0.45) / 0.7, 0, 1));
        const pts = ptsImg((this.result.points > 0 ? '+' : '') + n + ' PTS', P.tier);
        const total = badge.width * O + 8 + pts.width * O;
        const bx = Math.round(W / 2 - total / 2);
        const bp = rm ? 1 : clamp(ease.back(clamp((age - 0.3) / 0.25, 0, 1)), 0, 1.2);
        out.drawImage(badge, bx, by + Math.round((1 - bp) * 10), badge.width * O, badge.height * O);
        if (age > 0.45) out.drawImage(pts, bx + badge.width * O + 8, by + Math.round((badge.height * O - pts.height * O) / 2), pts.width * O, pts.height * O);
      }
    }
    // broadcast caption (lower third)
    const name = String(this.result.name || 'PLAYER').toUpperCase().slice(0, 16);
    const line1 = f < P.impact ? `${name} WINDS UP...` : this.call;
    const born = f < P.impact ? 0.04 : P.impact;
    const a = clamp((f - born) * P.dur / 1000 / 0.25, 0, 1);
    if (f > 0.04) {
      const img = capImg(line1), H = SCENE_H * O;
      const chars = rm ? line1.length : Math.floor(clamp((f - born) * P.dur / 1000 / 0.9, 0, 1) * line1.length);
      const wFull = img.width + 28, slide = Math.round((1 - ease.out(a)) * (wFull + 12));
      const y = H - 44, x = W - 12 - wFull + slide;
      const col = TIER_BY_ID[P.tier]?.color || '#ffffff';
      out.globalAlpha = 0.86; rect(out, x, y, wFull, 30, '#0a1440'); out.globalAlpha = 1;
      rect(out, x, y, 6, 30, f < P.impact ? '#c8102e' : col); rect(out, x, y + 28, wFull, 2, f < P.impact ? '#c8102e' : col);
      const cw = chars >= line1.length ? img.width : Math.round(img.width * chars / line1.length);
      if (cw > 0) out.drawImage(img, 0, 0, cw, img.height, x + 16, y + Math.round((28 - img.height) / 2), cw, img.height);
    }
  }
}
