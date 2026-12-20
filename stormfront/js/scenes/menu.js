// Main menu: a live storm-chasing scene rendered with the same world and sky renderer as the
// game, behind the STORMFRONT title and menu.
import { rt, go, ensureEngine } from '../core/runtime.js';
import { game, setGame, newGame, loadGame, hasSave, saveGame } from '../core/state.js';
import { input, touchControls } from '../core/input.js';
import { REGION } from '../data/regions.js';
import { WorldView } from '../world/view.js';
import { HZ, depthS, depthY, ROAD } from '../world/world.js';
import { el, fmtMoney, mix, rgb, hash2 } from '../core/util.js';
import { ICON, TWISTER_LOGO } from '../ui/icons.js';
import { modal, anyOverlay, closeTop, fadeTo, toast } from '../ui/ui.js';
import { openSettings, openArchive } from '../ui/screens.js';
import { openRadar } from '../radar/radar.js';
import { audio } from '../audio/audio.js';
import { routePoint } from '../world/route.js';
import { painted, MENU_ART, fitRect } from '../render/scene-art.js';

export const VERSION = 'v0.9.7';

// A fixed, hand-tuned storm for the title scene (not part of any save).
const DEMO = { id: 90001, seed: 4242, type: 'supercell', intensity: 0.96, stage: 'mature', radius: 18, dir: 60, tornado: { ef: 3, strength: 1, age: 4, width: 0.75, rope: 0 } };

export const menuScene = {
  enter() {
    this.view = new WorldView(REGION.plains, { seed: 7, season: 'summer' });
    // a still, composed shot away from towns: windmill and red barn mid-field, a ranch fence
    // running along the foreground, the tornado beyond them
    const Wd = this.view.world, W = rt.W;
    let x = 2400; while (Wd.towns.some(t => Math.abs(t.x - x) < t.half + 450)) x += 250;
    this.cam = { x, sx: W / 2, t: 0 };
    const at = (d, fx) => x + (fx * W - W / 2) / (depthS(d) * 20);
    Wd.extraProps = [
      { kind: 'near', type: 'windmill', X: at(42, 0.36), o: { seed: 3 } },
      { kind: 'near', type: 'barn', X: at(42, 0.47), o: { seed: 5, variant: 0 } },
      { kind: 'mid', type: 'silo', X: at(95, 0.53), o: { seed: 2 } },
      { kind: 'mid', type: 'tree', X: at(95, 0.3), o: { seed: 11 } },
      { kind: 'farm', type: 'tree', X: at(220, 0.68), o: { seed: 4 } },
      { kind: 'farm', type: 'farmhouse', X: at(220, 0.85), o: { seed: 6, variant: 1 } },
    ];
    for (let i = 0; i < 12; i++) Wd.extraProps.push({ kind: 'roadside', type: 'fence', X: at(8, 0.4) + i * 6, o: {} });
    Wd.pasture = true; Wd.noPoles = true;
    Wd.clearFrac = [0.3, 0.8]; // keep random farm clutter out of the shot
    this.t = 0; this.nextBolt = 2;
    this.build();
    touchControls(null);
  },
  exit() { this.dom.remove(); if (this.layout) removeEventListener('resize', this.layout); this.layout = null; },
  build() {
    const d = this.dom = el('div', { class: 'pass', style: { position: 'absolute', inset: 0 } });
    const menu = el('div', { class: 'menu' });
    const logo = el('div', { class: 'logo', html: `<div class="word">STORMFRONT</div><div class="swoosh"></div>${TWISTER_LOGO}` });
    const items = el('div', { class: 'items' });
    const save = hasSave() ? loadGame() : null;
    const btn = (icon, label, sub, fn, disabled) => { const b = el('button', { class: 'mbtn' + (disabled ? ' disabled' : ''), html: `${ICON[icon]}<span>${label}</span>${sub ? `<span class="sub">${sub}</span>` : ''}` }); b.onclick = () => { audio.unlock(); audio.ui('click'); fn(); }; b.onmouseenter = () => audio.ui('hover'); items.append(b); return b; };
    btn('play', 'Play', save ? 'New career' : '', () => this.newCareer(!!save)).classList.add('primary');
    btn('continue', 'Continue', save ? `Day ${Math.floor(save.time / 1440) + 1} · ${fmtMoney(save.money)}` : 'No save', () => this.continue(), !save);
    btn('garage', 'Garage', '', () => this.toGarage());
    btn('archive', 'Weather Archive', '', () => this.archive());
    btn('settings', 'Settings', '', () => openSettings());
    menu.append(logo, items);
    this.painted = painted();
    if (this.painted) {
      // the player's own lobby picture, with the real buttons laid over the painted ones
      d.classList.add('painted-menu');
      this.art = el('img', { class: 'scene-art', src: 'assets/scenes/menu.jpg', alt: '' });
      this.flashEl = el('div', { class: 'scene-flash' });
      d.append(this.art, this.flashEl);
      this.items = items;
      this.layout = () => {
        const f = fitRect(MENU_ART.w, MENU_ART.h, innerWidth, innerHeight, 'cover'), B = MENU_ART.buttons;
        Object.assign(this.art.style, { left: f.x + 'px', top: f.y + 'px', width: f.w + 'px', height: f.h + 'px' });
        Object.assign(this.flashEl.style, { left: f.x + 'px', top: f.y + 'px', width: f.w + 'px', height: f.h + 'px' });
        Object.assign(items.style, { position: 'fixed', left: (f.x + B.x * f.s) + 'px', top: (f.y + B.y * f.s) + 'px', width: (B.w * f.s) + 'px', gap: ((B.step - B.h + 3) * f.s) + 'px' });
        items.style.setProperty('--bh', ((B.h - 3) * f.s) + 'px'); items.style.setProperty('--bf', Math.max(11, 8.6 * f.s) + 'px');
      };
      addEventListener('resize', this.layout); this.layout();
    }
    d.append(menu,
      el('div', { class: 'version' }, `STORMFRONT ${VERSION}`),
      el('div', { class: 'menu-foot', html: 'Gameplay weather is simulated.<br>Live radar: IEM · NOAA/NWS · NASA GIBS' }));
    document.getElementById('ui').append(d);
  },
  startGame(g, scene, arg) {
    setGame(g);
    rt.engine = null; ensureEngine();
    rt.tempGame = false;
    fadeTo(() => go(scene, arg));
  },
  newCareer(overwrite) {
    const start = () => { const g = newGame(); this.startGame(g, 'garage'); setTimeout(() => saveGame(), 800); };
    if (overwrite) modal({ title: 'Start a new career?', body: 'Your existing save will be replaced.', buttons: [{ label: 'Cancel' }, { label: 'Start new career', cls: 'danger', onClick: start }] });
    else start();
  },
  continue() { const g = loadGame(); if (!g) return toast('No save found.', 'red'); this.startGame(g, g.pos && g.pos.x != null ? 'drive' : 'garage'); },
  toGarage() { const g = loadGame(); if (g) this.startGame(g, 'garage'); else this.newCareer(false); },
  archive() {
    const g = loadGame();
    if (g) setGame(g);
    else if (!game) { setGame(newGame()); rt.tempGame = true; }
    openArchive(g ? 'storms' : 'history', {
      onHistoric: h => { rt.engine = null; const E = ensureEngine(); const R = REGION[game.region]; const [lat, lon] = routePoint(R, R.hq); openRadar({ engine: E, player: () => ({ lat, lon, region: R.id }), historic: h, onClose: () => {} }); },
    });
  },
  update(dt) {
    this.t += dt;
    if (input.pressed('pause')) closeTop();
    this.cam.sx = rt.W / 2;
    this.nextBolt -= dt;
    if (this.nextBolt < 0) {
      this.nextBolt = 2.5 + Math.random() * 5;
      if (this.painted) { this.flashEl.animate([{ opacity: 0.32 }, { opacity: 0.05 }, { opacity: 0.22 }, { opacity: 0 }], { duration: 520 }); audio.thunder(10 + Math.random() * 8, 1); }
      const o = (this.view.stormScr || [])[0];
      if (o && o.baseY) this.view.strike(rt.W * (0.72 + Math.random() * 0.22), o.scr.ground, o.baseY, 9 + Math.random() * 8, (Math.random() * 1e6) | 0, Math.random() < 0.7);
    }
    audio.soundscape({ rain: 0.04, wind: 18, tornado: 0, night: false, biome: 'plains' });
    void anyOverlay;
  },
  // pasture and a close ranch fence in front of the scene (the menu shot has no road)
  foreground(ctx, W) {
    const y0 = Math.round(depthY(ROAD.far)) - 5, h = 360 - y0;
    if (!this.fg || this.fg.width !== W) {
      const cv = document.createElement('canvas'); cv.width = W; cv.height = h;
      const g = cv.getContext('2d'), id = g.createImageData(W, h), d = id.data;
      for (let y = 0; y < h; y++) {
        const t = y / h;
        const base = rgb(mix('#3a3a22', '#12160c', Math.pow(t, 0.7)));
        for (let x = 0; x < W; x++) {
          const n = hash2(x, y, 3), blade = hash2(x, Math.floor(y / (2 + t * 5)), 9);
          let k = 0.82 + n * 0.3 + (blade > 0.86 ? 0.35 : blade < 0.1 ? -0.25 : 0);
          const warm = Math.pow(1 - t, 4) * 0.28 * (0.6 + 0.4 * hash2(Math.floor(x / 9), 1, 4));
          const o = (y * W + x) * 4;
          d[o] = base[0] * k + 150 * warm; d[o + 1] = base[1] * k + 90 * warm; d[o + 2] = base[2] * k + 40 * warm; d[o + 3] = Math.min(255, y * 40);
        }
      }
      g.putImageData(id, 0, 0);
      // fence: posts and rails, running slightly towards the camera on the right
      const x0 = Math.round(W * 0.4), yAt = x => 20 + (x - x0) / (W - x0) * 18;
      const rail = (off) => { for (let x = x0; x < W; x++) { const y = Math.round(yAt(x) + off); g.fillStyle = '#2a1c12'; g.fillRect(x, y, 1, 3); g.fillStyle = '#6a4a30'; g.fillRect(x, y, 1, 1); } };
      rail(8); rail(19);
      for (let i = 0, x = x0; x < W + 10; i++, x += 30 + i * 3) {
        const y = Math.round(yAt(x)), ph = 30 + (x - x0) / (W - x0) * 14, pw = 3 + Math.round((x - x0) / (W - x0) * 2);
        g.fillStyle = '#20150e'; g.fillRect(x, y, pw, ph); g.fillStyle = '#5a3e28'; g.fillRect(x, y, 1, ph); g.fillStyle = '#7a5a3a'; g.fillRect(x, y, pw, 1);
      }
      // tall grass tufts in front
      for (let i = 0; i < W / 4; i++) {
        const x = Math.floor(hash2(i, 7, 1) * W), y = h - Math.floor(hash2(i, 8, 2) * h * 0.5), hh = 3 + Math.floor(hash2(i, 9, 3) * 7);
        g.fillStyle = hash2(i, 3, 3) > 0.5 ? '#3a4220' : '#262e16'; g.fillRect(x, y - hh, 1, hh); g.fillRect(x + 2, y - hh + 2, 1, hh - 2);
      }
      this.fg = cv;
    }
    ctx.drawImage(this.fg, 0, y0);
    if (this.view.flash > 0.02) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = this.view.flash * 0.3; ctx.fillStyle = '#9aa8d8'; ctx.fillRect(0, y0, W, h); ctx.restore(); }
  },
  render(ctx) {
    const W = rt.W;
    if (this.painted) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, 360); return; }
    DEMO.tornado.age = 4 + this.t * 0.05;
    // sunset behind the storm: golden light low in the west under the anvil
    const storm = { s: DEMO, along: 2.2, cross: 15, flip: false, torScr: { mode: 'sky', x: W * 0.62, km: 15 }, torX: W * 0.66, torTop: 96, torScale: 1.25 };
    this.view.render(ctx, W, {
      cam: this.cam, hour: 20.15, annual: 0.55, cover: 0.68, gloom: 0.2, fog: 0, heat: 0, storms: [storm], dt: 1 / 60,
      wet: 0.1, snowCover: 0, visibility: 1100, wind: 22, windX: -40, rain: 0, snow: 0, hail: 0, traffic: [], debris: [],
      vehicles: [], cumulus: 0.4,
    });
    this.foreground(ctx, W);
    // cinematic vignette so the menu stays legible
    const g = ctx.createLinearGradient(0, 0, W * 0.5, 0); g.addColorStop(0, 'rgba(4,6,12,0.5)'); g.addColorStop(1, 'rgba(4,6,12,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, 360);
    void HZ;
  },
};
