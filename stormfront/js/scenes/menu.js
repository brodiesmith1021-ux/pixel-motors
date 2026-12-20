// Main menu: a live storm-chasing scene rendered with the same world and sky renderer as the
// game, behind the STORMFRONT title and menu.
import { rt, go, ensureEngine } from '../core/runtime.js';
import { game, setGame, newGame, loadGame, hasSave, saveGame } from '../core/state.js';
import { input, touchControls } from '../core/input.js';
import { REGION } from '../data/regions.js';
import { WorldView } from '../world/view.js';
import { HZ, depthS } from '../world/world.js';
import { el, fmtMoney } from '../core/util.js';
import { ICON, TWISTER_LOGO } from '../ui/icons.js';
import { modal, anyOverlay, closeTop, fadeTo, toast } from '../ui/ui.js';
import { openSettings, openArchive } from '../ui/screens.js';
import { openRadar } from '../radar/radar.js';
import { audio } from '../audio/audio.js';
import { routePoint } from '../world/route.js';

export const VERSION = 'v0.9.3';

// A fixed, hand-tuned storm for the title scene (not part of any save).
const DEMO = { id: 90001, seed: 4242, type: 'supercell', intensity: 0.96, stage: 'mature', radius: 18, dir: 60, tornado: { ef: 3, strength: 1, age: 4 } };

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
      { kind: 'mid', type: 'windmill', X: at(95, 0.4), o: { seed: 3 } },
      { kind: 'mid', type: 'barn', X: at(95, 0.5), o: { seed: 5, variant: 0 } },
      { kind: 'mid', type: 'tree', X: at(95, 0.57), o: { seed: 11 } },
      { kind: 'farm', type: 'tree', X: at(220, 0.66), o: { seed: 4 } },
    ];
    for (let i = 0; i < 12; i++) Wd.extraProps.push({ kind: 'roadside', type: 'fence', X: at(8, 0.4) + i * 6, o: {} });
    Wd.pasture = true; Wd.noPoles = true;
    Wd.clearFrac = [0.3, 0.8]; // keep random farm clutter out of the shot
    this.t = 0; this.nextBolt = 2;
    this.build();
    touchControls(null);
  },
  exit() { this.dom.remove(); },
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
      const o = (this.view.stormScr || [])[0];
      if (o && o.baseY) this.view.strike(o.scr.x - 120 + Math.random() * 150, o.scr.ground, o.baseY, 9 + Math.random() * 8, (Math.random() * 1e6) | 0, Math.random() < 0.7);
    }
    audio.soundscape({ rain: 0.04, wind: 18, tornado: 0, night: false, biome: 'plains' });
    void anyOverlay;
  },
  render(ctx) {
    const W = rt.W;
    DEMO.tornado.age = 4 + this.t * 0.05;
    // sunset behind the storm: golden light low in the west under the anvil
    const storm = { s: DEMO, along: 1.6, cross: 22, flip: false, torScr: { mode: 'sky', x: W * 0.6, km: 22 } };
    this.view.render(ctx, W, {
      cam: this.cam, hour: 20.0, annual: 0.55, cover: 0.5, gloom: 0.42, fog: 0, heat: 0, storms: [storm], dt: 1 / 60,
      wet: 0.1, snowCover: 0, visibility: 1100, wind: 22, windX: -40, rain: 0, snow: 0, hail: 0, traffic: [], debris: [],
      vehicles: [], cumulus: 0.4,
    });
    // cinematic vignette so the menu stays legible
    const g = ctx.createLinearGradient(0, 0, W * 0.55, 0); g.addColorStop(0, 'rgba(4,6,12,0.62)'); g.addColorStop(1, 'rgba(4,6,12,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, 360);
    void HZ;
  },
};
