// Procedural pixel-art characters: the shooter seen from behind (#17 style), the goalie
// (front view, fully posable), the net and small avatar portraits. Each character is drawn on
// its own small canvas, then a dark 1px outline pass gives the chunky sprite look.
import { makeCanvas, rect, ellipse, line, poly, outline, shade, lerp } from './pixel.js';
import { look as resolveLook } from './cosmetics.js';

const DIGITS = {
  0: ['111', '101', '101', '101', '111'], 1: ['010', '110', '010', '010', '111'], 2: ['111', '001', '111', '100', '111'],
  3: ['111', '001', '011', '001', '111'], 4: ['101', '101', '111', '001', '001'], 5: ['111', '100', '111', '001', '111'],
  6: ['111', '100', '111', '101', '111'], 7: ['111', '001', '010', '010', '010'], 8: ['111', '101', '111', '101', '111'],
  9: ['111', '101', '111', '001', '111'],
};
/** Draw a jersey number with a 1px contrasting outline. */
export function drawNumber(g, n, cx, top, scale, col, edge) {
  const s = String(Math.max(0, Math.min(99, n | 0)));
  const dw = 3 * scale, gap = scale;
  const total = s.length * dw + (s.length - 1) * gap;
  let x0 = Math.round(cx - total / 2);
  const paint = (ox, oy, c) => {
    let x = x0;
    for (const ch of s) {
      DIGITS[ch].forEach((row, j) => [...row].forEach((b, i) => { if (b === '1') rect(g, x + i * scale + ox, top + j * scale + oy, scale, scale, c); }));
      x += dw + gap;
    }
  };
  for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) paint(ox, oy, edge);
  paint(0, 0, col);
}

// ------------------------------------------------------------------ skater (from behind)
export const SK_W = 150, SK_H = 132;
/** Keyframe poses in sprite space. top/bot = gloves, blade = stick heel point. */
export const SKATER_POSES = {
  ready:   { lean: 0,  top: [60, 86], bot: [80, 98], blade: [104, 104], bladeDir: [12, 1], bob: 1 },
  windup:  { lean: -3, top: [58, 72], bot: [72, 62], blade: [102, 20], bladeDir: [6, -9] },
  load:    { lean: -5, top: [54, 66], bot: [66, 52], blade: [92, 4], bladeDir: [4, -10] },
  strike:  { lean: 3,  top: [64, 88], bot: [84, 100], blade: [108, 104], bladeDir: [12, 0] },
  follow:  { lean: 5,  top: [74, 66], bot: [92, 58], blade: [132, 28], bladeDir: [8, -8] },
  slump:   { lean: 1,  top: [58, 90], bot: [76, 102], blade: [98, 108], bladeDir: [12, 2] },
  stickUp: { lean: 2,  top: [62, 20], bot: [70, 34], blade: [112, 0], bladeDir: [6, -8], arms: 'up' },
  armsUp:  { lean: 0,  top: [14, 18], bot: [78, 16], blade: [118, 2], bladeDir: [6, -8], arms: 'v' },
  bow:     { lean: 4,  top: [104, 54], bot: [54, 50], blade: [104, 30], bladeDir: [0, 14], arms: 'bow' },
};
export function mixPose(a, b, t) {
  const m = (p, q) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)];
  return { lean: lerp(a.lean, b.lean, t), top: m(a.top, b.top), bot: m(a.bot, b.bot), blade: m(a.blade, b.blade), bladeDir: m(a.bladeDir, b.bladeDir), arms: t < 0.5 ? a.arms : b.arms, bob: a.bob };
}

const [skC, skG] = makeCanvas(SK_W, SK_H);
/** Renders the skater for a pose; returns a canvas (reused — draw it immediately). */
export function renderSkater(pose, avatar, { glow = null, bladeSpin = 0 } = {}) {
  const L = avatar && avatar.jersey && avatar.jersey.main ? avatar : resolveLook(avatar);
  const g = skG; g.clearRect(0, 0, SK_W, SK_H);
  const J = L.jersey, H = L.helmet, G = L.gloves, P = L.pants, S = L.stick;
  const lx = Math.round(pose.lean || 0);
  const cx = 45 + lx;
  const dark = shade(J.main, -0.35), light = shade(J.main, 0.18);

  // pants / hips
  ellipse(g, 45, 124, 25, 12, P.main); ellipse(g, 45, 121, 23, 6, shade(P.main, 0.12));
  rect(g, 20, 120, 50, 2, shade(P.main, -0.3));

  // --- stick (behind gloves)
  const drawStick = () => {
    const [tx, ty] = pose.top, [bx, by] = pose.bot, [hx, hy] = pose.blade;
    const knob = [tx - (bx - tx) * 0.35, ty - (by - ty) * 0.35];
    line(g, knob[0], knob[1], hx, hy, shade(S.shaft, -0.25), 4);
    line(g, knob[0], knob[1], hx, hy, S.shaft, 3);
    line(g, knob[0], knob[1], knob[0] + (bx - tx) * 0.12, knob[1] + (by - ty) * 0.12, S.tape, 4);
    let [dx, dy] = pose.bladeDir;
    if (bladeSpin) { const a = Math.atan2(dy, dx) + bladeSpin, l = Math.hypot(dx, dy); dx = Math.cos(a) * l; dy = Math.sin(a) * l; }
    line(g, hx, hy, hx + dx, hy + dy, S.blade, 4);
    line(g, hx + dx * 0.3, hy + dy * 0.3, hx + dx * 0.8, hy + dy * 0.8, S.tape, 2);
  };

  // --- torso (a function so arms reaching forward can be hidden behind the back)
  const sh = 60, waist = 116;
  const drawBody = () => {
  poly(g, [[cx - 27, sh + 4], [cx + 27, sh + 4], [cx + 22, waist], [cx - 22, waist]], J.main);
  ellipse(g, cx - 22, sh + 8, 11, 9, J.main); ellipse(g, cx + 22, sh + 8, 11, 9, J.main);
  // shading: right side darker, left highlight
  poly(g, [[cx + 14, sh + 2], [cx + 27, sh + 6], [cx + 22, waist], [cx + 14, waist]], dark);
  rect(g, cx - 24, sh + 4, 3, 30, light);
  // hem stripes
  rect(g, cx - 22, waist - 14, 44, 4, J.stripe); rect(g, cx - 22, waist - 8, 44, 3, J.stripe);
  // yoke stripe across shoulders + collar
  rect(g, cx - 18, sh + 1, 36, 2, J.stripe);
  poly(g, [[cx - 6, sh - 2], [cx + 6, sh - 2], [cx + 3, sh + 4], [cx - 3, sh + 4]], J.stripe);
  if (J.glow) { rect(g, cx - 22, waist - 11, 44, 1, J.glow); }
  // number
  drawNumber(g, L.number, cx, sh + 14, 5, J.num, J.num === '#ffffff' || J.num === '#c6fff0' ? dark : shade(J.main, 0.5));

  // --- helmet & head
  rect(g, cx - 4, sh - 8, 8, 8, '#c58d64'); // neck
  rect(g, cx - 5, sh - 9, 10, 3, '#5a3a22'); // hair tuft
  ellipse(g, cx, 42, 15, 14, H.main);
  ellipse(g, cx - 4, 37, 8, 6, shade(H.main, 0.22));
  if (H.shine) { rect(g, cx - 8, 33, 4, 2, '#ffffff'); rect(g, cx - 10, 36, 2, 3, '#ffffff'); }
  rect(g, cx - 15, 50, 30, 4, shade(H.main, -0.3)); // rim
  for (const vx of [-6, -1, 4]) rect(g, cx + vx, 33, 2, 6, shade(H.main, -0.35)); // vents
  rect(g, cx - 17, 44, 4, 7, shade(H.main, -0.2)); rect(g, cx + 13, 44, 4, 7, shade(H.main, -0.2)); // ear guards
  rect(g, cx + 15, 40, 3, 8, 'rgba(210,235,255,0.85)'); // visor edge
  };

  // --- arms
  const shoulderL = [cx - 22, sh + 8], shoulderR = [cx + 22, sh + 8];
  const arm = (sx, sy, hx, hy, out) => {
    const mx = (sx + hx) / 2 + out, my = (sy + hy) / 2 + 4;
    line(g, sx, sy, mx, my, J.main, 11);
    line(g, mx, my, hx, hy, J.main, 10);
    line(g, mx, my, mx + (hx - mx) * 0.2, my + (hy - my) * 0.2, J.stripe, 10);
    line(g, sx + 2, sy - 3, mx + 1, my - 3, light, 2);
  };
  const glove = (x, y) => {
    rect(g, x - 6, y - 5, 12, 10, G.main);
    rect(g, x - 6, y - 5, 12, 3, shade(G.main, 0.2));
    rect(g, x - 6, y + 3, 12, 2, G.cuff);
    rect(g, x + 2, y - 3, 3, 2, shade(G.main, -0.3));
  };
  if (pose.arms) {
    // celebrations: arms raised, visible over the body
    drawBody();
    drawStick();
    const out = pose.arms === 'v' ? 6 : pose.arms === 'bow' ? 2 : 5;
    arm(...shoulderL, ...pose.top, -out); arm(...shoulderR, ...pose.bot, out);
    glove(...pose.top); glove(...pose.bot);
  } else {
    // seen from behind, hands in front of the body are hidden by the back
    arm(...shoulderL, ...pose.top, -2);
    drawStick();
    arm(...shoulderR, ...pose.bot, 8);
    glove(...pose.top); glove(...pose.bot);
    drawBody();
  }
  outline(skC, '#070b1e');
  if (glow || J.glow || S.glow) {
    g.globalCompositeOperation = 'destination-over';
    const gc = glow || J.glow || '#fff1a8';
    g.fillStyle = gc; g.globalAlpha = 0.35;
    // cheap glow: offset copies
    for (const [ox, oy] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) g.drawImage(skC, ox, oy);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }
  return skC;
}

// ------------------------------------------------------------------ goalie (front view)
export const GO_W = 84, GO_H = 70;
export const GOALIE_POSES = {
  ready:     { fly: 0,   drop: 0,  lean: 0,  glove: [22, 34], blocker: [-21, 36], head: 0 },
  set:       { fly: 0.15, drop: 2, lean: 0,  glove: [22, 33], blocker: [-21, 35], head: 0 },
  butterfly: { fly: 1,   drop: 9,  lean: 0,  glove: [20, 34], blocker: [-20, 36], head: 0 },
  gloveHigh: { fly: 0.5, drop: 4,  lean: 4,  glove: [27, 12], blocker: [-20, 38], head: 2 },
  gloveCatch:{ fly: 0.4, drop: 3,  lean: 3,  glove: [24, 16], blocker: [-20, 38], head: 1 },
  reachLeft: { fly: 0.8, drop: 7,  lean: -6, glove: [16, 30], blocker: [-30, 12], head: -2 },
  reachRight:{ fly: 0.8, drop: 7,  lean: 7,  glove: [31, 22], blocker: [-16, 40], head: 2 },
  sprawl:    { fly: 1,   drop: 14, lean: -9, glove: [30, 40], blocker: [-34, 44], head: -3, sprawl: 1 },
  beaten:    { fly: 0.9, drop: 10, lean: 2,  glove: [24, 26], blocker: [-24, 28], head: 3 },
};
export function mixGoalie(a, b, t) {
  const m = (p, q) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)];
  return { fly: lerp(a.fly, b.fly, t), drop: lerp(a.drop, b.drop, t), lean: lerp(a.lean, b.lean, t), glove: m(a.glove, b.glove), blocker: m(a.blocker, b.blocker), head: lerp(a.head || 0, b.head || 0, t), sprawl: lerp(a.sprawl || 0, b.sprawl || 0, t), gloveHasPuck: t < 0.5 ? a.gloveHasPuck : b.gloveHasPuck };
}

const [goC, goG] = makeCanvas(GO_W, GO_H);
export function renderGoalie(pose, avatar) {
  const L = avatar && avatar.mask && avatar.mask.main ? avatar : resolveLook(avatar);
  const g = goG; g.clearRect(0, 0, GO_W, GO_H);
  const M = L.mask, PD = L.pads, GJ = L.goalieJersey;
  const cx = 42, base = 66;
  const d = Math.round(pose.drop), lx = Math.round(pose.lean);
  const f = pose.fly;
  // --- leg pads (knee -> toe), interpolated standing -> butterfly
  for (const s of [-1, 1]) {
    const knee = [cx + s * lerp(7, 5, f) + lx * 0.3, lerp(base - 24, base - 8, f)];
    const toe = [cx + s * lerp(9, 31, f) + lx * 0.2, lerp(base - 2, base - 3, f)];
    line(g, knee[0], knee[1], toe[0], toe[1], PD.main, 12);
    line(g, knee[0] - s * 3, knee[1] + 1, toe[0] - s * 3, toe[1] + 1, shade(PD.main, 0.15), 4);
    for (const k of [0.25, 0.5, 0.75]) {
      const x = lerp(knee[0], toe[0], k), y = lerp(knee[1], toe[1], k);
      line(g, x, y, lerp(knee[0], toe[0], k + 0.06), lerp(knee[1], toe[1], k + 0.06), PD.trim, 12);
    }
    rect(g, toe[0] - 6, toe[1] + 3, 12, 2, shade(PD.main, -0.35)); // skate/boot
  }
  // --- stick (blocker hand down to the ice)
  const bh = [cx + pose.blocker[0] + lx, pose.blocker[1] + d];
  const paddle = [cx - 4 + lx * 0.5, base - 1];
  line(g, bh[0], bh[1], paddle[0] - 6, paddle[1] - 10, '#2a2d3a', 3);
  line(g, paddle[0] - 6, paddle[1] - 10, paddle[0] - 6, paddle[1], '#2a2d3a', 5);
  line(g, paddle[0] - 6, paddle[1], paddle[0] + 14, paddle[1], '#2a2d3a', 3);
  line(g, paddle[0], paddle[1], paddle[0] + 12, paddle[1], '#eef2fb', 1);
  // --- body / chest protector
  const by = 30 + d;
  ellipse(g, cx + lx, by + 6, 14, 12, shade(GJ.main, -0.2)); // pants
  ellipse(g, cx + lx, by - 2, 16, 13, GJ.main);
  ellipse(g, cx + lx - 15, by - 8, 7, 6, GJ.main); ellipse(g, cx + lx + 15, by - 8, 7, 6, GJ.main);
  rect(g, cx + lx - 16, by + 3, 32, 3, GJ.stripe);
  ellipse(g, cx + lx, by - 4, 4, 4, GJ.stripe); ellipse(g, cx + lx, by - 4, 2, 2, GJ.main);
  rect(g, cx + lx - 12, by - 12, 6, 2, shade(GJ.main, 0.25));
  // --- arms
  const shL = [cx + lx - 15, by - 7], shR = [cx + lx + 15, by - 7];
  const gh = [cx + pose.glove[0] + lx, pose.glove[1] + d];
  line(g, shL[0], shL[1], bh[0], bh[1], GJ.main, 8);
  line(g, shR[0], shR[1], gh[0], gh[1], GJ.main, 8);
  // blocker
  rect(g, bh[0] - 6, bh[1] - 8, 11, 14, PD.main); rect(g, bh[0] - 6, bh[1] - 8, 11, 3, PD.trim); rect(g, bh[0] - 4, bh[1] - 3, 7, 1, shade(PD.main, -0.2));
  // catcher
  ellipse(g, gh[0], gh[1], 8, 8, PD.main); ellipse(g, gh[0] - 1, gh[1] - 1, 5, 5, shade(PD.main, -0.12));
  rect(g, gh[0] - 8, gh[1] + 5, 16, 3, PD.trim);
  if (pose.gloveHasPuck) ellipse(g, gh[0], gh[1] - 1, 2, 2, '#0b0c12');
  // --- head / mask
  const hx = cx + lx + Math.round(pose.head || 0), hy = by - 20;
  ellipse(g, hx, hy, 8, 9, M.main);
  ellipse(g, hx - 3, hy - 4, 3, 3, shade(M.main, 0.25));
  if (M.art) {
    if (M.id === 'tiger') for (let i = -6; i <= 6; i += 4) line(g, hx + i, hy - 8, hx + i + 2, hy - 3, M.art, 1);
    else if (M.id === 'flames') { poly(g, [[hx - 7, hy + 2], [hx - 4, hy - 7], [hx - 2, hy - 1], [hx + 1, hy - 8], [hx + 3, hy - 1], [hx + 6, hy - 6], [hx + 7, hy + 2]], M.art); }
    else if (M.id === 'skull') { rect(g, hx - 4, hy - 4, 3, 3, M.art); rect(g, hx + 2, hy - 4, 3, 3, M.art); }
    else rect(g, hx - 7, hy - 6, 14, 2, M.art);
  }
  if (!M.noCage) { for (let i = -4; i <= 4; i += 2) rect(g, hx + i, hy, 1, 7, '#3a3f55'); rect(g, hx - 5, hy + 2, 11, 1, '#3a3f55'); rect(g, hx - 5, hy + 5, 11, 1, '#3a3f55'); }
  else { rect(g, hx - 4, hy - 1, 3, 2, '#1a1c26'); rect(g, hx + 2, hy - 1, 3, 2, '#1a1c26'); }
  outline(goC, '#070b1e');
  return goC;
}

// ------------------------------------------------------------------ net
export const NET = { x0: 150, x1: 230, top: 74, ice: 126, bx0: 161, bx1: 219, btop: 64, bice: 114 };
/** Net in two passes so the goalie can stand between back mesh and front frame. bulge = {x,y,amt} */
export function drawNetBack(g, bulge = null) {
  const n = NET;
  poly(g, [[n.bx0, n.btop], [n.bx1, n.btop], [n.bx1, n.bice], [n.bx0, n.bice]], 'rgba(230,240,255,0.10)');
  poly(g, [[n.x0, n.top], [n.bx0, n.btop], [n.bx0, n.bice], [n.x0, n.ice]], 'rgba(230,240,255,0.08)');
  poly(g, [[n.x1, n.top], [n.bx1, n.btop], [n.bx1, n.bice], [n.x1, n.ice]], 'rgba(230,240,255,0.08)');
  poly(g, [[n.x0, n.top], [n.x1, n.top], [n.bx1, n.btop], [n.bx0, n.btop]], 'rgba(230,240,255,0.12)');
  const mesh = 'rgba(232,240,252,0.55)';
  const off = (x, y) => {
    if (!bulge || bulge.amt <= 0) return [x, y];
    const dd = Math.hypot(x - bulge.x, y - bulge.y); const k = Math.max(0, 1 - dd / 18) * bulge.amt;
    return [x + (x - bulge.x) * 0.15 * k, y - 4 * k];
  };
  for (let x = n.bx0; x <= n.bx1; x += 3) { const a = off(x, n.btop), b = off(x, n.bice); line(g, a[0], a[1], b[0], b[1], mesh, 1); }
  for (let y = n.btop; y <= n.bice; y += 3) { const a = off(n.bx0, y), b = off(n.bx1, y); line(g, a[0], a[1], b[0], b[1], mesh, 1); }
  for (let k = 0; k <= 1.0001; k += 0.2) {
    line(g, lerp(n.x0, n.bx0, k), lerp(n.top, n.btop, k), lerp(n.x0, n.bx0, k), lerp(n.ice, n.bice, k), mesh, 1);
    line(g, lerp(n.x1, n.bx1, k), lerp(n.top, n.btop, k), lerp(n.x1, n.bx1, k), lerp(n.ice, n.bice, k), mesh, 1);
  }
  for (let x = n.x0; x <= n.x1; x += 4) line(g, x, n.top, lerp(n.bx0, n.bx1, (x - n.x0) / (n.x1 - n.x0)), n.btop, mesh, 1);
  // base frame (white) and back bar
  line(g, n.x0, n.ice, n.bx0, n.bice, '#f4f7ff', 2); line(g, n.bx0, n.bice, n.bx1, n.bice, '#f4f7ff', 2); line(g, n.bx1, n.bice, n.x1, n.ice, '#f4f7ff', 2);
  line(g, n.bx0, n.btop, n.bx1, n.btop, '#c8102e', 1);
}
export function drawNetFront(g, postFlash = 0) {
  const n = NET;
  const red = postFlash > 0 ? '#ffd86b' : '#d01f2e';
  line(g, n.x0, n.top, n.x0, n.ice, '#7a0d18', 4); line(g, n.x1, n.top, n.x1, n.ice, '#7a0d18', 4); line(g, n.x0, n.top, n.x1, n.top, '#7a0d18', 4);
  line(g, n.x0, n.top, n.x0, n.ice, red, 3); line(g, n.x1, n.top, n.x1, n.ice, red, 3); line(g, n.x0, n.top, n.x1, n.top, red, 3);
  line(g, n.x0 - 1, n.top + 1, n.x1 - 1, n.top + 1, shade(red, 0.35), 1);
  line(g, n.x0 - 1, n.top + 2, n.x0 - 1, n.ice - 2, shade(red, 0.35), 1);
}

// ------------------------------------------------------------------ avatar portrait (32x32)
const avatarCache = new Map();
export function avatarCanvas(avatar = {}, bot = false) {
  const key = JSON.stringify([avatar?.jersey, avatar?.helmet, avatar?.number, bot]);
  if (avatarCache.has(key)) return avatarCache.get(key);
  const L = resolveLook(avatar);
  const [c, g] = makeCanvas(32, 32);
  rect(g, 0, 0, 32, 32, bot ? '#2b2f45' : '#203070');
  for (let y = 0; y < 32; y += 2) rect(g, 0, y, 32, 1, bot ? '#2f3450' : '#233579');
  // shoulders + jersey
  ellipse(g, 16, 31, 14, 8, L.jersey.main);
  rect(g, 4, 27, 24, 2, L.jersey.stripe);
  drawNumber(g, L.number, 16, 26, 1, L.jersey.num, shade(L.jersey.main, -0.4));
  // face + helmet (front 3/4)
  ellipse(g, 16, 16, 7, 8, '#e9b48a');
  rect(g, 12, 15, 2, 2, '#1a1c26'); rect(g, 18, 15, 2, 2, '#1a1c26');
  rect(g, 14, 20, 4, 1, '#a0583a');
  ellipse(g, 16, 10, 9, 6, L.helmet.main); rect(g, 7, 10, 18, 3, L.helmet.main);
  rect(g, 8, 13, 16, 1, shade(L.helmet.main, -0.3));
  rect(g, 6, 12, 3, 7, shade(L.helmet.main, -0.15)); rect(g, 23, 12, 3, 7, shade(L.helmet.main, -0.15));
  rect(g, 11, 6, 4, 2, shade(L.helmet.main, 0.3));
  if (bot) { rect(g, 11, 14, 10, 4, '#7df9ff'); rect(g, 12, 15, 2, 2, '#0b2240'); rect(g, 18, 15, 2, 2, '#0b2240'); }
  outline(c, '#070b1e');
  avatarCache.set(key, c);
  return c;
}

/** Puck sprite at a given scale (1 = near). */
export function drawPuck(g, x, y, s = 1) {
  const w = Math.max(2, Math.round(5 * s)), h = Math.max(1, Math.round(3 * s));
  ellipse(g, x, y, w / 2, h / 2, '#0b0c12');
  if (s > 0.6) rect(g, x - w / 2 + 1, y - h / 2, w - 2, 1, '#3a3d4a');
}
