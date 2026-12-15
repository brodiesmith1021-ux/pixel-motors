// The animated BAR DOWN! logo: stacked chunky pixel lettering over crossed hockey sticks and a
// puck, a red ribbon underneath, a shine sweep and twinkles. Rendered at low res, scaled by integers.
import { makeCanvas, rect, ellipse, line, poly, outline, pixelText, shade } from './pixel.js';

export const LOGO_W = 264, LOGO_H = 158;

function stick(g, x0, y0, x1, y1, dir) {
  line(g, x0, y0, x1, y1, '#7a4a24', 8);
  line(g, x0, y0, x1, y1, '#c99a5b', 6);
  line(g, x0 + (x1 - x0) * 0.02, y0 + (y1 - y0) * 0.02, x0 + (x1 - x0) * 0.6, y0 + (y1 - y0) * 0.6, '#e0b679', 2);
  // tape knob + mid tape
  line(g, x0, y0, x0 + (x1 - x0) * 0.1, y0 + (y1 - y0) * 0.1, '#f4f7ff', 7);
  // blade
  const bx = x1 + dir * 26, by = y1 + 2;
  line(g, x1, y1, bx, by, '#1a1c26', 8);
  line(g, x1 + dir * 6, y1 + 1, bx - dir * 2, by, '#f4f7ff', 4);
}

export function buildLogo() {
  const [base, g] = makeCanvas(LOGO_W, LOGO_H);
  // crossed sticks
  const [st, sg] = makeCanvas(LOGO_W, LOGO_H);
  stick(sg, 36, 6, 206, 128, 1);
  stick(sg, 228, 6, 58, 128, -1);
  outline(st, '#060b26');
  g.drawImage(st, 0, 0);
  // puck
  ellipse(g, 132, 140, 20, 8, '#060b26'); ellipse(g, 132, 138, 18, 6, '#1a1c26'); rect(g, 116, 134, 32, 2, '#3a3d4a'); ellipse(g, 132, 133, 17, 4, '#2a2d3a');
  // lettering
  const fill = ['#ffffff', '#ffffff', '#e8f2ff', '#cfe3ff', '#a9cbff', '#86b3ff'];
  const bar = pixelText('BAR', { size: 50, fill, outlines: ['#1d2f7a', '#060b26'], shadow: 4, pad: 4 });
  const down = pixelText('DOWN!', { size: 58, fill: ['#fff6c8', '#ffe680', '#ffd23f', '#ffc928', '#f5a70f', '#e0850a'], outlines: ['#7a2a00', '#060b26'], shadow: 4, pad: 4 });
  const [txt, tg] = makeCanvas(LOGO_W, LOGO_H);
  tg.drawImage(bar, Math.round(LOGO_W / 2 - bar.width / 2), 0);
  tg.drawImage(down, Math.round(LOGO_W / 2 - down.width / 2), 48);
  g.drawImage(txt, 0, 0);
  // ribbon
  const rw = 188, rx = Math.round(LOGO_W / 2 - rw / 2), ry = 118;
  poly(g, [[rx - 14, ry + 3], [rx + 4, ry + 3], [rx + 4, ry + 17], [rx - 14, ry + 17], [rx - 8, ry + 10]], '#8a1420');
  poly(g, [[rx + rw - 4, ry + 3], [rx + rw + 14, ry + 3], [rx + rw + 8, ry + 10], [rx + rw + 14, ry + 17], [rx + rw - 4, ry + 17]], '#8a1420');
  rect(g, rx, ry, rw, 16, '#d8232f'); rect(g, rx, ry, rw, 2, '#ff6b6b'); rect(g, rx, ry + 14, rw, 2, '#9b1420');
  const sub = pixelText('THE HOCKEY GUESSING GAME', { size: 10, font: 'Silkscreen', weight: 700, fill: ['#ffffff'], outlines: ['#5a0a12'], shadow: 0, pad: 1 });
  g.drawImage(sub, Math.round(LOGO_W / 2 - sub.width / 2), ry + Math.round((16 - sub.height) / 2) + 1);
  const [frame] = makeCanvas(LOGO_W, LOGO_H);
  outline(base, '#060b26');
  return { base, txt, frame };
}

export class Logo {
  constructor(canvas) {
    this.canvas = canvas; canvas.width = LOGO_W; canvas.height = LOGO_H + 4;
    this.g = canvas.getContext('2d'); this.g.imageSmoothingEnabled = false;
    this.parts = buildLogo();
    [this.tmp, this.tg] = makeCanvas(LOGO_W, LOGO_H);
    this.t = 0; this.reduceMotion = false;
    this.sparkles = [];
  }
  draw(dt) {
    this.t += dt; const t = this.t; const g = this.g;
    g.clearRect(0, 0, LOGO_W, LOGO_H + 4);
    const bob = this.reduceMotion ? 0 : Math.round((Math.sin(t * 2.2) + 1) * 1.5);
    g.drawImage(this.parts.base, 0, bob);
    // shine sweep across the lettering every ~4s
    const cyc = (t % 4) / 1.1;
    if (cyc < 1 && !this.reduceMotion) {
      const tg = this.tg; tg.globalCompositeOperation = 'source-over'; tg.clearRect(0, 0, LOGO_W, LOGO_H);
      tg.drawImage(this.parts.txt, 0, 0); tg.globalCompositeOperation = 'source-atop';
      const x = -40 + cyc * (LOGO_W + 80);
      tg.fillStyle = 'rgba(255,255,255,0.75)';
      tg.beginPath(); tg.moveTo(x, 0); tg.lineTo(x + 12, 0); tg.lineTo(x - 28, LOGO_H); tg.lineTo(x - 40, LOGO_H); tg.closePath(); tg.fill();
      tg.globalCompositeOperation = 'source-over';
      g.drawImage(this.tmp, 0, bob);
    }
    // twinkles
    if (!this.reduceMotion && Math.random() < dt * 3) this.sparkles.push({ x: 20 + Math.random() * (LOGO_W - 40), y: 6 + Math.random() * 100, life: 0.5 });
    for (const s of this.sparkles) {
      s.life -= dt; const k = s.life > 0.25 ? 2 : 1;
      rect(g, s.x - k, s.y + bob, k * 2 + 1, 1, '#ffffff'); rect(g, s.x, s.y - k + bob, 1, k * 2 + 1, '#ffffff');
    }
    this.sparkles = this.sparkles.filter(s => s.life > 0);
  }
}
