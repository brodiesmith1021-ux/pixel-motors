// The driving scene: vehicle physics on a side-view highway, coupled to the shared weather
// simulation (the storms you see are the storms on the radar), plus field research actions.
import { painted, SCENE } from '../render/scene-art.js';
import { rt, tickClock, skipTime, go, ensureEngine } from '../core/runtime.js';
import { game, bus, settings, activeVehicle, hasEquip, hourOfDay, season, seasonPhase, addMoney, addRP, addXP, unlockAch, saveGame, fmtDist, fmtWind } from '../core/state.js';
import { input, touchControls } from '../core/input.js';
import { REGION } from '../data/regions.js';
import { VEHICLE, vehicleStats } from '../data/vehicles.js';
import { routePoint, routeHeading, relToRoute, routeProject, xToFrac, fracToX, GEO_SCALE } from '../world/route.js';
import { WorldView } from '../world/view.js';
import { HUD } from '../ui/hud.js';
import { toast, modal, anyOverlay, closeTop, fadeTo } from '../ui/ui.js';
import { audio } from '../audio/audio.js';
import { openRadar, radarOpen } from '../radar/radar.js';
import { scorePhoto, recordPhoto, discover, markStorm, addFinding, addRare, updateForecast } from '../systems/research.js';
import { contractEvent, expireContracts } from '../systems/missions.js';
import { TYPES, stormTitle, TOR_WIND } from '../weather/engine.js';
import { clamp, lerp, compass, hash1, fmtMoney, el } from '../core/util.js';
import { openContracts, openWorldMap, openPause } from '../ui/screens.js';
import { ICON } from '../ui/icons.js';
import { sunElevation } from '../world/sky.js';


const KMH = 3.6; // visual m/s -> true km/h (time compression equals GEO_SCALE)
const M2KM = GEO_SCALE / 1000; // visual metres -> geographic km
// what a tornado of each rating leaves behind on the road, and how much each piece hurts to hit
const DEBRIS_BY_EF = [
  ['branch', 'branch', 'shingle'], ['branch', 'shingle', 'board', 'sheet'], ['board', 'sheet', 'branch', 'shingle', 'insul'],
  ['board', 'sheet', 'roof', 'branch', 'insul', 'trunk'], ['board', 'sheet', 'roof', 'trunk', 'insul', 'brick'], ['board', 'sheet', 'roof', 'trunk', 'brick', 'brick'],
];
const DEBRIS_DMG = { tumbleweed: 0.002, branch: 0.008, shingle: 0.003, insul: 0.001, board: 0.012, sheet: 0.016, roof: 0.03, trunk: 0.04, brick: 0.02 };
const DAMAGE_DESC = ['shingles peeled, branches broken', 'roofs stripped, mobile homes overturned', 'roofs torn off framed houses, large trees snapped', 'outer walls collapsed, trees debarked', 'well-built houses levelled', 'strong frame houses swept from foundations'];

export const driveScene = {
  enter(arg = {}) {
    const E = this.E = ensureEngine();
    const R = this.R = REGION[game.region];
    this.view = new WorldView(R, { seed: game.seed % 1000 + 1, season: season(), snowCover: 0 });
    this.world = this.view.world;
    this.world.garageLevel = game.garage;
    const startX = arg.frac != null ? fracToX(R, arg.frac) : arg.x ?? (game.pos.region === R.id && game.pos.x != null ? game.pos.x : this.world.base.x + 34);
    this.p = { x: clamp(startX, 20, this.world.len - 20), v: 0, dir: arg.dir || game.pos.dir || 1, wheel: 0, sF: 0, sR: 0, vF: 0, vR: 0, lift: 0, throttle: 0, skid: 0, rpm: 800, gear: 1 };
    this.cam = { x: this.p.x, sx: rt.W / 2, t: 0, look: 0 };
    this.cond = null; this.sm = { rain: 0, snow: 0, fog: 0, wind: 0, hail: 0, cover: 0, gloom: 0, heat: 0, snowCover: 0, wet: 0 };
    this.condAcc = 1; this.hudAcc = 1; this.dataAcc = 0; this.discAcc = 0;
    this.traffic = []; this.debris = []; this.probes = [];
    this.photoMode = false; this.task = null; this.anchored = false; this.lofted = null;
    this.notice = null; this.noticeT = 0; this.warnT = 0; this.surveyed = new Set();
    this.trackX = []; this.trackAcc = 99;
    this.hud = new HUD({ pause: () => this.pause(), action: id => this.action(id) });
    touchControls('drive');
    const rec = activeVehicle();
    audio.setEngine(VEHICLE[rec.id].engine);
    this.offs = [bus.on('timeskip', () => { this.condAcc = 1; this.trackAcc = 99; })];
    rt.playerLL = null;
    this.updateCond(true);
    for (const k in this.sm) if (this.cond) this.sm[k] = this.target[k] ?? this.sm[k];
    this.firstHint = !game.tutorial.seen.drive;
    if (this.firstHint) { game.tutorial.seen.drive = true; setTimeout(() => this.showNotice(input.touchMode ? 'Hold GAS to drive. Tap the radar button to find storms.' : 'Hold → / D to drive, ← / S to brake and reverse. Press M for the national radar.', 7), 600); }
  },
  exit() {
    this.savePos();
    this.hud.destroy(); touchControls(null);
    audio.stopEngine(); audio.silenceWorld();
    this.offs.forEach(f => f());
  },
  savePos() { game.pos = { region: this.R.id, x: this.p.x, dir: this.p.dir }; },
  showNotice(txt, secs = 4) { this.notice = txt; this.noticeT = secs; },
  pause() { if (!anyOverlay()) openPause({ onQuit: () => fadeTo(() => go('menu')) }); },

  // -------------------------------------------------------------- weather sampling
  updateCond(force) {
    const R = this.R, p = this.p;
    const frac = xToFrac(R, p.x);
    const [lat, lon] = routePoint(R, frac);
    this.frac = frac; this.lat = lat; this.lon = lon;
    rt.playerLL = { lat, lon, region: R.id };
    const c = this.cond = this.E.conditionsAt(lat, lon);
    const heading = routeHeading(R, frac) * Math.PI / 180;
    this.heading = heading;
    const windAlong = c.windE * Math.sin(heading) + c.windN * Math.cos(heading); // m/s, + toward increasing x
    const cloud = this.E.cloudAt(lat, lon);
    // nearby convective storms make the sky darker as they approach
    let gloom = 0;
    for (const s of this.E.systems) {
      if (!TYPES[s.type].conv) continue;
      const rr = relToRoute(R, frac, s.lat, s.lon), d = Math.hypot(rr.along, rr.cross);
      gloom = Math.max(gloom, clamp(1 - (d - s.radius * 0.5) / (s.radius * 2.2), 0, 1) * s.intensity);
    }
    const sea = season();
    this.target = {
      rain: c.rain, snow: c.snow, fog: Math.max(c.fog, c.rain > 0.6 ? (c.rain - 0.6) * 0.5 : 0), wind: c.wind, hail: clamp(c.hail, 0, 1),
      cover: clamp(cloud * 0.85 + c.rain * 0.5 + c.snow * 0.6 + gloom * 0.35, 0, 1), gloom: clamp(gloom * (c.sys && c.sys.type === 'supercell' ? 1 : 0.6), 0, 1),
      heat: c.heat, snowCover: sea === 'winter' ? clamp(0.35 + c.snow, 0, 1) * (c.env.temp < 36 ? 1 : 0.2) : 0, wet: clamp(c.rain * 1.6 + c.snow * 0.4, 0, 1),
    };
    this.windAlong = windAlong;
    if (force) Object.assign(this.sm, this.target);
    this.world.setSeason(sea, this.sm.snowCover > 0.3 ? 1 : 0);
  },
  // Storms placed into the driving sky.
  skyStorms() {
    const R = this.R, out = [];
    for (const s of this.E.systems) {
      if (!TYPES[s.type].conv || s.type === 'hurricane' || s.type === 'tropical') continue;
      const r = relToRoute(R, this.frac, s.lat, s.lon);
      const d = Math.hypot(r.along, r.cross);
      if (d > 260) continue;
      const mv = Math.sin(s.dir * Math.PI / 180) * Math.sin(this.heading) + Math.cos(s.dir * Math.PI / 180) * Math.cos(this.heading);
      // screen space: the camera looks "north" of travel when facing right; flip when facing left
      const along = r.along, flip = mv > 0; // world x never mirrors: + along is always screen-right
      const o = { s, along, cross: r.cross, flip, dist: d };
      if (s.tornado) {
        const tr = relToRoute(R, this.frac, s.tornado.lat, s.tornado.lon), td = Math.hypot(tr.along, tr.cross);
        if (td < 2.6) o.torScr = { mode: 'world', X: this.p.x + tr.along / M2KM, d: clamp(tr.cross * 1000 / GEO_SCALE, -2.5, 90), km: td };
        else o.torScr = { mode: 'sky', x: this.view.stormScreen(tr.along, tr.cross, rt.W, this.cam.sx).x, km: td };
      }
      out.push(o);
    }
    return out;
  },

  // -------------------------------------------------------------- actions
  action(id) {
    if (this.lofted) return;
    const p = this.p, kmh = Math.abs(p.v) * KMH;
    const near = this.cond && this.cond.nearest;
    const nearKm = this.cond ? this.cond.nearestKm : 1e9;
    switch (id) {
      case 'radar': return this.openRadar();
      case 'map': return openWorldMap({ from: 'drive', onTravel: r => this.travelTo(r) });
      case 'contracts': return openContracts();
      case 'photo': return this.photo();
      case 'uturn':
        if (kmh > 8) return toast('Slow down to turn around.', 'red');
        p.dir = -p.dir; p.v = 0; audio.thunk(0.15); return;
      case 'anchor':
        if (!hasEquip('anchors')) return toast('This vehicle has no ground anchors.', 'red');
        if (!this.anchored && kmh > 2) return toast('Stop the vehicle to deploy anchors.', 'red');
        this.anchored = !this.anchored; audio.clank(); audio.thunk(0.4);
        return toast(this.anchored ? 'Ground anchors deployed — vehicle locked down.' : 'Anchors retracted.', this.anchored ? 'gold' : '');
      case 'scan':
        if (!hasEquip('doppler')) return toast('Requires a mobile Doppler radar (garage › equipment).', 'red');
        if (kmh > 15) return toast('Slow below 15 km/h to run a Doppler scan.', 'red');
        if (!near || nearKm > 45) return toast('No storm within scan range (45 km).', 'red');
        return this.startTask('scan', 'Doppler volume scan', 6, near);
      case 'drone':
        if (!hasEquip('drone')) return toast('Requires a survey drone.', 'red');
        if (kmh > 3) return toast('Stop to launch the drone.', 'red');
        if (!near || nearKm > 25) return toast('Get within 25 km of a storm to fly the drone.', 'red');
        if (this.cond.wind > 55) return toast('Too windy to fly safely.', 'red');
        return this.startTask('drone', 'Drone survey flight', 8, near);
      case 'probe': {
        if (!hasEquip('probes')) return toast('Requires in-situ probes.', 'red');
        if (kmh > 3) return toast('Stop to deploy a probe.', 'red');
        if (this.probes.length >= 3) return toast('Three probes already deployed.', 'red');
        if (game.money < 150) return toast('Each probe costs $150.', 'red');
        addMoney(-150, 'probe');
        this.probes.push({ x: p.x + p.dir * 3, t0: game.time, maxWind: 0, minTor: 1e9, sys: near && near.id });
        audio.clank(); toast('Probe deployed. Telemetry for 20 minutes.', 'blue');
        return;
      }
    }
  },
  startTask(kind, label, secs, s) { this.task = { kind, label, secs, t: 0, s }; audio.ui('beep'); },
  finishTask() {
    const tk = this.task; this.task = null;
    const s = tk.s, reg = this.R.id;
    if (!s || !this.E.get(s.id)) return toast('Lost the target storm.', 'red');
    if (tk.kind === 'scan') {
      const rp = addRP(Math.round(6 + s.intensity * 14 + (s.tornado ? 12 : 0)));
      addXP(60); game.stats.scans++;
      markStorm(s, { data: 1, region: reg });
      if (s.tornado) addFinding('scan', `Doppler confirmed tornado vortex signature in ${stormTitle(s)}`, rp);
      else if (s.type === 'supercell' && s.intensity > 0.75) addFinding('scan', `Strong mesocyclone sampled in ${stormTitle(s)}`, rp);
      contractEvent('scan', { region: reg, type: s.type, sys: s.id });
      contractEvent('research', { region: reg, type: s.type, sys: s.id });
      toast(`Doppler scan complete: ${stormTitle(s)} (+${rp} RP)`, 'blue'); audio.ui('ping');
    } else if (tk.kind === 'drone') {
      const rp = addRP(Math.round(8 + s.intensity * 12)); addXP(70);
      markStorm(s, { data: 1, region: reg });
      contractEvent('research', { region: reg, type: s.type, sys: s.id });
      toast(`Drone survey logged (+${rp} RP)`, 'blue');
    }
  },
  photo() {
    if (!hasEquip('camera')) return toast('You need a camera.', 'red');
    if (!this.photoMode) { this.photoMode = true; this.vf = el('div', { class: 'viewfinder', html: `<i class="tl"></i><i class="tr"></i><i class="bl"></i><i class="br"></i><div class="vf-info">PRESS C OR TAP TO SHOOT · ESC TO CANCEL</div>` }); this.vf.onclick = () => this.photo(); document.getElementById('ui').append(this.vf); audio.ui('click'); return; }
    this.shoot();
    this.photoMode = false; this.vf && this.vf.remove(); this.vf = null;
  },
  shoot() {
    const W = rt.W, p = this.p, view = this.view;
    const subjects = [];
    let tornado = null;
    for (const o of view.stormScr || []) {
      if (o.k == null) continue;
      const w = 440 * o.k / W;
      subjects.push({ s: o.s, cx: o.scr.x / W, w, dist: o.scr.dist });
      if (o.s.tornado && o.torScr && o.torScr.km < 30) {
        const tx = o.torScr.mode === 'world' ? this.cam.sx + (o.torScr.X - this.cam.x) * 20 : o.torScr.x;
        if (tx > 0 && tx < W) tornado = { ef: o.s.tornado.ef, s: o.s };
      }
    }
    const inside = this.cond.sys && this.cond.rain > 0.2 ? this.cond.sys : null;
    const lightning = view.flash > 0.12 || view.bolts.length > 0;
    const L = view.L || { e: 0, night: 0 };
    const res = scorePhoto({ subjects, tornado, lightning, sunE: L.e, night: L.night > 0.6, speedKmh: Math.abs(p.v) * KMH, inside, region: this.R.id });
    if (tornado && !res.subject) res.subject = tornado.s;
    const [c, x] = [document.createElement('canvas'), null]; c.width = 240; c.height = 135; void x;
    const cx = c.getContext('2d'); cx.imageSmoothingEnabled = true; cx.drawImage(rt.canvas, 0, 0, 240, 135);
    const img = c.toDataURL('image/jpeg', 0.72);
    const r = recordPhoto(img, res, { tornado, lightning, night: L.night > 0.6, region: this.R.id });
    audio.shutter();
    const fl = el('div', { class: 'flash' }); document.getElementById('ui').append(fl); setTimeout(() => fl.remove(), 400);
    toast(`Photo scored ${res.score}/100 — ${res.subject ? stormTitle(res.subject) : 'no storm in frame'} (+${r.rp} RP${r.money ? `, ${fmtMoney(r.money)} licensing` : ''})`, res.score >= 50 ? 'gold' : res.score >= 25 ? 'blue' : '');
  },
  openRadar() {
    const self = this;
    this.hud.hide(true);
    openRadar({
      engine: this.E,
      player: () => ({ lat: self.lat, lon: self.lon, region: self.R.id }),
      onTravel: r => this.travelTo(r),
      onClose: () => { this.hud.hide(false); touchControls('drive'); },
    });
    touchControls(null);
  },
  // Jump to a point on a region's highway (from the radar intercept planner or world map).
  travelTo({ region, frac, minutes = 0, cost = 0 }) {
    if (cost > game.money) { toast('Not enough money for the trip.', 'red'); return false; }
    fadeTo(() => {
      if (cost) addMoney(-cost, 'travel');
      if (minutes) skipTime(minutes);
      const R = REGION[region];
      game.region = region;
      const x = fracToX(R, frac);
      const rec = activeVehicle(); rec.fuel = Math.max(rec.fuel, 0.5);
      const unlocked = new Set(game.unlocked); if (unlocked.size >= 3) unlockAch('regions3'); if (unlocked.size >= 6) unlockAch('regions6');
      go('drive', { x, dir: this.p.dir });
      toast(`Arrived on ${R.highway}, ${R.name}`, 'blue');
    });
    return true;
  },

  // -------------------------------------------------------------- frame update
  update(dt) {
    this.lastDt = dt;
    if (input.pressed('pause')) {
      if (this.photoMode) { this.photoMode = false; this.vf && this.vf.remove(); this.vf = null; }
      else if (!closeTop()) this.pause();
    }
    const overlay = anyOverlay();
    const radar = radarOpen();
    if (!overlay || radar) tickClock(dt, 1);
    if (overlay && !radar) { audio.engine(this.p.rpm, 0, true, true); audio.tires(0, 'asphalt', 0, 0); return; }
    if (radar) { this.hud.hide(true); return; }
    // keyboard shortcuts
    for (const a of ['radar', 'map', 'contracts', 'photo', 'scan', 'probe', 'drone', 'anchor', 'uturn']) if (input.pressed(a)) this.action(a);
    const E = this.E, p = this.p, R = this.R, W = rt.W;
    const rec = activeVehicle(), def = VEHICLE[rec.id], st = vehicleStats(def, rec);
    // weather sample every 0.2 s; smooth toward it
    this.condAcc += dt;
    if (this.condAcc > 0.2) { this.condAcc = 0; this.updateCond(); }
    const k = 1 - Math.exp(-dt * 1.2);
    for (const key in this.target) this.sm[key] += (this.target[key] - this.sm[key]) * k;
    const sm = this.sm, cond = this.cond;
    // ---------------- vehicle physics
    const surf = this.world.surfaceAt(p.x);
    const grip = clamp((0.62 + st.grip * 0.55) * (1 - sm.wet * 0.22 - sm.snow * 0.35 - sm.snowCover * 0.2) * (surf === 'gravel' ? 0.82 : 1), 0.2, 1.1);
    const outOfFuel = rec.fuel <= 0;
    const vtop = st.top / KMH * (1 - rec.damage * 0.35) * (surf === 'gravel' ? 0.72 : 1) * (1 - sm.snowCover * 0.3);
    const fwdKey = input.touchMode ? input.down('right') : (input.down(p.dir > 0 ? 'right' : 'left') || input.down('up'));
    const backKey = input.touchMode ? input.down('left') : (input.down(p.dir > 0 ? 'left' : 'right') || input.down('down'));
    const brakeKey = input.down('brake');
    const lock = this.anchored || this.lofted || this.photoMode && false;
    let fv = p.v * p.dir, a = 0, throttle = 0, braking = 0;
    const amax = 2.2 + st.accel * 9;
    const bmax = (4 + st.brake * 9) * grip;
    if (!lock && !outOfFuel && fwdKey) {
      if (fv < -0.4) { a = bmax; braking = 1; }
      else { throttle = 1; a = amax * Math.pow(Math.max(0, 1 - fv / vtop), 0.8) * Math.min(1, grip * 1.3); }
    } else if (!lock && backKey) {
      if (fv > 0.4) { a = -bmax; braking = 1; }
      else if (!outOfFuel) { throttle = 0.6; a = fv > -25 / KMH ? -amax * 0.45 : 0; }
    }
    if (brakeKey || lock) { a += -Math.sign(fv) * bmax; braking = 1; if (Math.abs(fv) < 0.5) { fv = 0; } }
    // drag, rolling resistance, headwind
    a -= fv * Math.abs(fv) * 0.0016 + Math.sign(fv) * (surf === 'gravel' ? 0.6 : 0.25);
    const windPush = (this.windAlong || 0) * p.dir * 0.004 * Math.abs(this.windAlong || 0) * (1 - st.armor * 0.5);
    if (!lock) a += windPush * 0.25;
    fv += a * dt;
    if (!fwdKey && !backKey && Math.abs(fv) < 0.25) fv = 0;
    p.skid = braking && Math.abs(fv) > 6 && grip < 0.75 ? clamp((0.75 - grip) * 3, 0, 1) : 0;
    p.v = fv * p.dir;
    const oldX = p.x;
    p.x += p.v * dt;
    if (p.x < 15 || p.x > this.world.len - 15) { p.x = clamp(p.x, 15, this.world.len - 15); p.v = 0; }
    p.throttle = lerp(p.throttle, throttle, 1 - Math.exp(-dt * 8));
    // automatic gearbox: rpm from speed within gear bands
    const spd = Math.abs(fv) * KMH, gears = [0, 28, 52, 80, 110, 150, 400];
    let g = 1; while (g < 6 && spd > gears[g]) g++;
    const lo = gears[g - 1], hi = gears[g];
    const tgtRpm = 800 + (spd - lo) / (hi - lo) * 4200 * (g === 1 ? 1 : 0.75) + (g > 1 ? 1300 : 0) + p.throttle * 400;
    p.gear = g; p.rpm = lerp(p.rpm, outOfFuel ? 0 : Math.min(6200, tgtRpm), 1 - Math.exp(-dt * 10));
    // wheels and suspension
    p.wheel += (p.x - oldX) * 20 / def.wr * p.dir;
    const rough = surf === 'gravel' ? 1.6 : surf === 'bridge' ? 0.5 : surf === 'concrete' ? 0.4 : 0.25;
    const sp = Math.min(1, spd / 80) * rough * (1.2 - st.ride * 0.8);
    const bumpF = (hash1(Math.floor(p.x * 1.7), 3) - 0.5) * sp * 2, bumpR = (hash1(Math.floor((p.x - def.len / 20) * 1.7), 3) - 0.5) * sp * 2;
    const pitch = -a * 0.12 * p.dir; // squat under accel (rear down), dive under braking
    const kS = 140, cS = 14;
    p.vF += (-kS * (p.sF - (bumpF - pitch * 0.5)) - cS * p.vF) * dt; p.sF += p.vF * dt;
    p.vR += (-kS * (p.sR - (bumpR + pitch * 0.5)) - cS * p.vR) * dt; p.sR += p.vR * dt;
    p.sF = clamp(p.sF, -3, 3); p.sR = clamp(p.sR, -3, 3);
    // fuel and odometer
    const geoKm = Math.abs(p.x - oldX) * M2KM;
    rec.km += geoKm; game.stats.km += geoKm;
    rec.fuel = Math.max(0, rec.fuel - geoKm / (st.fuel * 7) * (0.6 + p.throttle * 0.6));
    if (game.stats.km > 0 && rec.fuel < 0.15 && !this.fuelWarned) { this.fuelWarned = true; toast('Fuel low — stop at a gas station (E).', 'red'); }
    if (rec.fuel > 0.2) this.fuelWarned = false;
    // ---------------- camera
    this.cam.look = lerp(this.cam.look, clamp(p.v * 0.35, -9, 9) + p.dir * 4, 1 - Math.exp(-dt * 1.6));
    this.cam.x = p.x + this.cam.look; this.cam.sx = W / 2;
    // ---------------- world interactions
    this.updateTraffic(dt, sm);
    this.updateDebris(dt, rec, st);
    this.updateDanger(dt, rec, st, cond);
    this.updateInstruments(dt, cond);
    this.updateInteract(dt, rec, st);
    // lightning strikes near the road
    let nStr = 0;
    for (const s of E.newStrikes) {
      if (nStr > 3) break;
      const r = relToRoute(R, this.frac, s.lat, s.lon); const d = Math.hypot(r.along, r.cross);
      if (d > 60) continue;
      nStr++;
      const sc = this.view.stormScreen(r.along, r.cross, W, this.cam.sx);
      const so = (this.view.stormScr || []).find(o => o.s.id === s.sys);
      this.view.strike(sc.x, sc.ground, so && so.baseY ? so.baseY : 90, d, (s.t * 1000 + nStr) | 0, s.cg);
    }
    E.newStrikes.length = 0;
    // passive discovery of storms in view
    this.discAcc += dt;
    if (this.discAcc > 1) {
      this.discAcc = 0;
      for (const o of this.view.stormScr || []) if (o.scr.dist < 45 && o.scr.x > 0 && o.scr.x < W) discover(o.s, R.id);
      if (cond.sys && !cond.sys.discovered && (cond.rain > 0.3 || cond.snow > 0.3)) discover(cond.sys, R.id);
      for (const s of E.systems) if ((s.type === 'fog' || s.type === 'heat' || s.type === 'blizzard' || s.type === 'snow' || s.type === 'hurricane' || s.type === 'tropical') && !s.discovered && Math.hypot(this.lat - s.lat, (this.lon - s.lon) * 0.8) * 111 < s.radius * 0.7) discover(s, R.id);
      updateForecast(E); expireContracts();
    }
    // working on a task (scan / drone)
    if (this.task) {
      if (Math.abs(p.v) * KMH > (this.task.kind === 'scan' ? 15 : 3)) { toast(`${this.task.label} interrupted.`, 'red'); this.task = null; }
      else { this.task.t += dt; if ((this.task.t * 2 | 0) !== ((this.task.t - dt) * 2 | 0)) audio.scanTick(); if (this.task.t >= this.task.secs) this.finishTask(); }
    }
    if (this.noticeT > 0) { this.noticeT -= dt; if (this.noticeT <= 0) this.notice = null; }
    // ---------------- audio
    const inside = true;
    audio.soundscape({ rain: sm.rain, snow: sm.snow, wind: sm.wind, tornado: this.torProx || 0, inside, night: (this.view.L && this.view.L.night) > 0.5, biome: R.biome, hail: sm.hail, radio: true });
    audio.engine(p.rpm, p.throttle, !outOfFuel, inside);
    audio.tires(spd, surf, p.skid, sm.wet);
    // ---------------- HUD
    this.hudAcc += dt;
    if (this.hudAcc > 0.1) { this.hudAcc = 0; this.updateHUD(rec, st, spd, fv); }
    if (this.lofted) this.updateLofted(dt, rec);
  },

  updateTraffic(dt, sm) {
    const p = this.p, W = rt.W;
    const want = Math.round(4 * (1 - sm.rain * 0.6) * (1 - sm.snow * 0.7) * ((this.view.L && this.view.L.night > 0.6) ? 0.4 : 1));
    const span = W / 20 / 0.79 + 60;
    while (this.traffic.length < want) {
      const dir = Math.random() < 0.6 ? -1 : 1;
      this.traffic.push({ x: p.x + (Math.random() < 0.5 ? -1 : 1) * (span * 0.5 + Math.random() * 120), d: dir < 0 ? 5.4 : 1.8, dir, v: (22 + Math.random() * 10) * (1 - sm.snow * 0.4) * dir, variant: (Math.random() * 7) | 0 });
    }
    for (const c of this.traffic) c.x += c.v * dt;
    this.traffic = this.traffic.filter(c => Math.abs(c.x - p.x) < span + 140);
  },
  // Tornado damage paths crossing the highway leave debris and are surveyable.
  updateDebris(dt, rec, st) {
    const p = this.p, R = this.R, E = this.E;
    this.trackAcc += dt;
    if (this.trackAcc > 3) {
      this.trackAcc = 0;
      this.trackX = [];
      for (const tr of E.tracks) {
        for (let i = 1; i < tr.pts.length; i++) {
          const a = routeProject(R, tr.pts[i - 1][0], tr.pts[i - 1][1]), b = routeProject(R, tr.pts[i][0], tr.pts[i][1]);
          if (a.dist < 6 && b.dist < 6 && a.side !== b.side) { const x = fracToX(R, (a.frac + b.frac) / 2); this.trackX.push({ x, tr }); break; }
        }
      }
      // damage swath: wider and more destructive for stronger, wider tornadoes
      for (const t of this.trackX) { t.half = clamp((t.tr.w || 0.2) * 0.6 / M2KM, 18, 160); t.ef = t.tr.ef; }
      this.world.damage = this.trackX.map(t => ({ x: t.x, half: t.half, ef: t.ef }));
      for (const t of this.trackX) if (!this.debris.some(d => d.track === t.tr.id)) {
        const kinds = DEBRIS_BY_EF[Math.min(5, t.ef)];
        const n = Math.round(6 + t.ef * 5 + t.half * 0.06);
        for (let i = 0; i < n; i++) {
          const dy = Math.round((Math.random() - 0.5) * 30); // scattered across lanes and shoulders
          this.debris.push({ x: t.x + (Math.random() - 0.5) * t.half * 1.6, dy, kind: kinds[(Math.random() * kinds.length) | 0], track: t.tr.id, seed: Math.random() * 1000, lane: Math.abs(dy) < 7 });
        }
      }
      if (this.debris.length > 120) this.debris.splice(0, this.debris.length - 120);
    }
    // high wind: tumbleweeds and branches blow across
    if (this.sm.wind > 40 && Math.random() < dt * (this.sm.wind - 40) / 60) this.debris.push({ x: p.x + p.dir * (rt.W / 40 + 10 + Math.random() * 20), kind: R.biome === 'texas' ? 'tumbleweed' : 'branch', blow: true, vx: (this.windAlong || 0) * 0.3 });
    for (const d of this.debris) if (d.blow) d.x += (d.vx || 0) * dt;
    // collisions
    const kmh = Math.abs(p.v) * KMH;
    for (const d of this.debris) {
      if (Math.abs(d.x - p.x) < 2 && kmh > 12 && !d.hit && d.lane !== false) {
        d.hit = true; audio.thunk(0.25 + kmh / 300);
        const dmg = (DEBRIS_DMG[d.kind] ?? 0.012) * (kmh / 60) * (1 - st.armor * 0.8);
        rec.damage = clamp(rec.damage + dmg, 0, 1);
        if (d.kind !== 'tumbleweed') p.v *= 0.82;
        p.vF -= 6; p.vR -= 4;
      }
    }
    this.debris = this.debris.filter(d => !d.hit && Math.abs(d.x - p.x) < 400);
    // damage survey: drive slowly through a fresh path crossing
    for (const t of this.trackX) {
      if (this.surveyed.has(t.tr.id) || t.tr.surveyed) continue;
      if (Math.abs(t.x - p.x) < 15 && kmh < 40) {
        t.tr.surveyed = true; this.surveyed.add(t.tr.id);
        const rp = addRP(10 + t.tr.ef * 8); addXP(120);
        addFinding('survey', `Damage survey: EF${t.tr.ef} damage path across ${R.highway} — ${DAMAGE_DESC[t.tr.ef]}, path ~${Math.max(30, Math.round((t.tr.w || 0.2) * 1094))} yd wide`, rp);
        contractEvent('survey', { region: R.id, ef: t.tr.ef });
        toast(`Damage survey logged — EF${t.tr.ef} rating confirmed (+${rp} RP)`, 'gold');
      }
    }
  },
  updateDanger(dt, rec, st, cond) {
    const p = this.p;
    // proximity to any tornado (for audio roar and visuals)
    let tp = 0;
    if (cond.tornado) tp = clamp(1 - cond.tornadoKm / 4, 0, 1) * cond.tornado.tornado.strength;
    this.torProx = tp;
    const wind = cond.wind;
    game.stats.maxWind = Math.max(game.stats.maxWind, wind);
    const lim = st.windLimit * (this.anchored ? 1.35 : 1);
    if (wind > lim) {
      rec.damage = clamp(rec.damage + (wind - lim) / lim * 0.06 * dt, 0, 1);
      this.warnT = 0.5;
      if (!this.lofted && wind > lim * 1.5 && !this.anchored) { this.lofted = { t: 0 }; audio.thunk(1); toast('The vehicle is lifted by the tornado!', 'red'); }
    }
    if (cond.tornado && cond.tornadoKm < 0.6 && wind > 136 && rec.damage < 0.6) unlockAch('survivor');
    // inside the debris cloud: missiles strike the vehicle (more and heavier for stronger tornadoes)
    const T = cond.tornado && cond.tornado.tornado;
    if (T) {
      const core = (T.width || 0.2) * 0.5 + 0.35;
      if (cond.tornadoKm < core * 2.2) {
        const near = clamp(1 - cond.tornadoKm / (core * 2.2), 0, 1), rate = near * near * (0.6 + T.ef * 0.9) * clamp(T.strength, 0, 1.1);
        if (Math.random() < rate * dt * 3) {
          const hit = (0.006 + T.ef * 0.006) * (0.5 + Math.random()) * (1 - st.armor * 0.8);
          rec.damage = clamp(rec.damage + hit, 0, 1); audio.thunk(0.4 + T.ef * 0.1); this.shake = Math.max(this.shake || 0, 0.3 + T.ef * 0.1);
          if (!this.hitToastT || this.hitToastT < 0) { toast(T.ef >= 3 ? 'Heavy debris striking the vehicle!' : 'Debris impact!', 'red'); this.hitToastT = 6; }
        }
      }
    }
    if (this.hitToastT) this.hitToastT -= dt;
    if (this.shake) this.shake = Math.max(0, this.shake - dt * 1.5);
    // hail damage
    if (this.sm.hail > 0.05) rec.damage = clamp(rec.damage + this.sm.hail * 0.0025 * dt * (1 - st.armor * 0.85), 0, 1);
    if (rec.damage >= 1 && !this.lofted) { this.lofted = { t: 0, disabled: true }; }
    this.onHail = this.sm.hail > 0.05 ? () => { if (Math.random() < 0.3) audio.hailHit(); } : null;
  },
  updateLofted(dt, rec) {
    const L = this.lofted; L.t += dt;
    const p = this.p;
    if (!L.disabled) { p.lift = -Math.sin(Math.min(1, L.t / 1.6) * Math.PI) * 26; p.v = Math.sin(L.t * 3) * 6; rec.damage = clamp(rec.damage + dt * 0.12, 0, 1); }
    if (L.t > (L.disabled ? 1 : 2) && !L.done) {
      L.done = true; p.lift = 0;
      const cost = Math.round(900 + rec.damage * 2500);
      modal({
        title: L.disabled ? 'Vehicle disabled' : 'Thrown by the tornado',
        body: `<p>${L.disabled ? 'Your vehicle can no longer drive.' : 'The tornado lifted your vehicle and dropped it in a field. You and your crew are shaken but unhurt.'}</p><p>A recovery truck will tow you back to base. Towing and emergency repairs: <b>${fmtMoney(cost)}</b>. About 3 hours pass.</p>`,
        buttons: [{ label: 'Call recovery', cls: 'primary', onClick: () => {
          addMoney(-Math.min(game.money, cost), 'tow');
          rec.damage = Math.min(rec.damage, 0.55); rec.fuel = Math.max(rec.fuel, 0.4);
          fadeTo(() => { skipTime(180); go('drive', { x: this.world.base.x + 34, dir: 1 }); });
        } }],
      });
    }
  },
  // Passive instruments and deployed probes.
  updateInstruments(dt, cond) {
    const R = this.R;
    // one data point per game minute inside weather, if instruments are fitted
    if (hasEquip('mesonet') || hasEquip('anemometer')) {
      this.dataAcc += dt * (settings.timeScale || 1);
      if (this.dataAcc >= 1) {
        this.dataAcc = 0;
        const s = cond.sys || (cond.nearestKm < 30 ? cond.nearest : null);
        if (s && (cond.rain > 0.12 || cond.snow > 0.12 || cond.wind > 30)) {
          contractEvent('data', { region: R.id, type: s.type, sys: s.id });
          this.dataPts = (this.dataPts || 0) + 1;
          if (this.dataPts % (hasEquip('mesonet') ? 6 : 10) === 0) { addRP(1); markStorm(s, { data: 1, region: R.id }); }
          if (this.dataPts % 20 === 0) contractEvent('research', { region: R.id, type: s.type, sys: s.id });
        }
      }
    }
    // probes
    for (const pr of this.probes.slice()) {
      const [la, lo] = routePoint(R, xToFrac(R, pr.x));
      const c = this.E.conditionsAt(la, lo);
      pr.maxWind = Math.max(pr.maxWind, c.wind);
      if (c.tornado) pr.minTor = Math.min(pr.minTor, c.tornadoKm);
      if (game.time - pr.t0 > 20) {
        this.probes.splice(this.probes.indexOf(pr), 1);
        game.stats.probes++;
        const hit = pr.minTor < 0.8;
        const rp = addRP(Math.round(4 + pr.maxWind / 8 + (hit ? 60 : 0)));
        addXP(hit ? 400 : 50);
        const s = pr.sys && this.E.get(pr.sys);
        if (hit) { unlockAch('probe'); addRare(`Probe intercept: ${Math.round(pr.maxWind)} mph measured inside a tornado`, true); }
        addFinding('probe', `Probe telemetry: peak wind ${Math.round(pr.maxWind)} mph${hit ? ' (direct tornado hit)' : ''}`, rp);
        if (s) contractEvent('research', { region: R.id, type: s.type, sys: s.id });
        toast(hit ? `DIRECT HIT! Probe recorded ${fmtWind(pr.maxWind)} inside the tornado (+${rp} RP)` : `Probe recovered: peak wind ${fmtWind(pr.maxWind)} (+${rp} RP)`, hit ? 'gold' : 'blue');
      }
    }
  },
  updateInteract(dt, rec, st) {
    const p = this.p, w = this.world, kmh = Math.abs(p.v) * KMH;
    let prompt = null, act = null;
    const near = (x, r) => Math.abs(p.x - x) < r;
    if (near(w.base.x, 16)) { prompt = w.hq ? 'Enter garage' : 'Field base: rest & repair'; act = () => { this.savePos(); fadeTo(() => go('garage')); }; }
    for (const g of w.gas) if (near(g.x, 9)) {
      const range = st.fuel * 7, need = (1 - rec.fuel) * range, cost = Math.round(need * 0.09 + (rec.fuel < 0.99 ? 5 : 0));
      prompt = rec.fuel > 0.98 ? 'Tank full' : `Refuel ${fmtMoney(cost)}`;
      if (rec.fuel <= 0.98) act = () => { if (game.money < cost) return toast('Not enough money.', 'red'); addMoney(-cost, 'fuel'); rec.fuel = 1; audio.ui('cash'); toast('Tank filled.', 'green'); };
    }
    for (const s of w.stations) if (near(s.x, 7)) {
      const active = game.contracts.active.some(c => c.stages[c.stage] && c.stages[c.stage].ev === 'station' && c.stages[c.stage].f.station === s.id);
      prompt = active ? 'Hold to service weather station' : 'Automated weather station';
      if (active) act = 'hold';
      this.stationNear = s;
    }
    if (rec.fuel <= 0 && kmh < 1) { prompt = `Out of fuel — call fuel delivery ${fmtMoney(250)}`; act = () => { addMoney(-Math.min(game.money, 250), 'fuel'); rec.fuel = 0.25; skipTime(45); toast('Fuel delivered (45 minutes).', 'blue'); }; }
    if (p.x <= 16 || p.x >= w.len - 16) { prompt = `End of ${this.R.highway} — open the world map`; act = () => openWorldMap({ from: 'drive', onTravel: r => this.travelTo(r) }); }
    if (kmh > 12 && act !== 'hold') { prompt = prompt && act ? null : prompt; act = null; }
    this.promptTxt = prompt ? `${act ? `<kbd>${input.touchMode ? 'USE' : 'E'}</kbd> ` : ''}${prompt}` : null;
    this.holdMeter = null;
    if (act === 'hold') {
      if (input.down('interact') && kmh < 3) {
        this.hold = (this.hold || 0) + dt;
        this.holdMeter = { label: 'Servicing station', v: this.hold / 3 };
        if (this.hold >= 3) { this.hold = 0; contractEvent('station', { station: this.stationNear.id, region: this.R.id }); addRP(4); addXP(80); audio.ui('cash'); toast('Station serviced: sensors calibrated, data uploaded.', 'green'); }
      } else this.hold = 0;
    } else if (act && input.pressed('interact')) act();
    // touch: the USE button appears when there is something to interact with
    const want = !!act && input.touchMode;
    if (want !== !!this.useBtn) {
      if (want) { this.useBtn = el('div', { class: 'tbtn', html: 'USE', style: { right: 'calc(130px + env(safe-area-inset-right,0px))', bottom: 'calc(30px + env(safe-area-inset-bottom,0px))', width: '74px', height: '74px' } }); this.useBtn.addEventListener('pointerdown', e => { e.preventDefault(); input.press('interact'); this.useHeld = true; }); this.useBtn.addEventListener('pointerup', () => { this.useHeld = false; }); document.getElementById('touch').append(this.useBtn); }
      else { this.useBtn.remove(); this.useBtn = null; }
    }
  },
  updateHUD(rec, st, spd, fv) {
    const cond = this.cond, R = this.R, p = this.p;
    let nearest = null;
    if (cond.nearest && cond.nearestKm < 250) {
      const s = cond.nearest;
      const brg = (Math.atan2((s.lon - this.lon) * Math.cos(this.lat * Math.PI / 180), s.lat - this.lat) * 180 / Math.PI + 360) % 360;
      nearest = { s, km: cond.nearestKm, dirTxt: compass(brg), torKm: s.tornado ? Math.hypot((s.tornado.lat - this.lat) * 111, (s.tornado.lon - this.lon) * 111 * Math.cos(this.lat * Math.PI / 180)) : 0 };
    }
    const routeStorms = [];
    for (const s of this.E.systems) {
      if (!TYPES[s.type].conv && s.type !== 'blizzard' && s.type !== 'snow') continue;
      const pr = routeProject(R, s.lat, s.lon);
      if (pr.dist > s.radius * 1.5 + 40) continue;
      routeStorms.push({ x: fracToX(R, pr.frac), r: s.radius * 1.2 / (routeLenKmOf(R)) * 1000, col: TYPES[s.type].color + 'cc', tor: !!s.tornado });
    }
    const kmh = Math.abs(fv) * KMH;
    const has = id => hasEquip(id);
    let warning = null;
    if (cond.tornado && cond.tornadoKm < 8) warning = `${ICON.alert} TORNADO ${fmtDist(cond.tornadoKm)} ${compass((Math.atan2((cond.tornado.tornado.lon - this.lon) * Math.cos(this.lat * Math.PI / 180), cond.tornado.tornado.lat - this.lat) * 180 / Math.PI + 360) % 360)} — EF${cond.tornado.tornado.ef}`;
    else if (this.warnT > 0) warning = `${ICON.alert} DANGEROUS WINDS ${fmtWind(cond.wind)} — vehicle limit ${fmtWind(st.windLimit)}`;
    else if (this.sm.hail > 0.1) warning = `${ICON.alert} LARGE HAIL`;
    this.warnT = Math.max(0, this.warnT - 0.1);
    if (warning && !this.warnedSound) { audio.alertTone(); this.warnedSound = true; } else if (!warning) this.warnedSound = false;
    const task = this.task ? { label: this.task.label, v: this.task.t / this.task.secs } : this.holdMeter;
    this.hud.update({
      cond, night: this.view.L ? this.view.L.night : 0, cover: this.sm.cover, nearest, speed: kmh, reverse: fv < -0.3, gearN: p.gear, rpm: p.rpm,
      avail: { radar: true, map: true, contracts: true, photo: has('camera') ? true : null, scan: has('doppler') ? (kmh < 15 && cond.nearestKm < 45) : null, probe: has('probes') ? kmh < 3 : null, drone: has('drone') ? kmh < 3 && cond.nearestKm < 25 : null, anchor: has('anchors') ? kmh < 2 || this.anchored : null, uturn: kmh < 8 },
      activeActs: { anchor: this.anchored, photo: this.photoMode, scan: this.task && this.task.kind === 'scan', drone: this.task && this.task.kind === 'drone' },
      warning, notice: this.notice, prompt: this.promptTxt, meter: task,
      routeLen: this.world.len, towns: this.world.towns, stations: this.world.stations, hq: this.world.base, routeStorms,
      tracks: this.trackX.map(t => ({ x: t.x })), x: p.x, highway: R.highway,
    });
  },

  // -------------------------------------------------------------- render
  render(ctx) {
    const W = rt.W, p = this.p, sm = this.sm, rec = activeVehicle();
    const hour = hourOfDay();
    const annual = -Math.cos(2 * Math.PI * (seasonPhase() - 0.045));
    const storms = this.skyStorms();
    const torDebris = this.torProx > 0.5 ? (this.torProx - 0.5) * 2 : 0;
    const shake = settings.shake ? (torDebris * 3 + (this.sm.wind > 60 ? (this.sm.wind - 60) / 40 : 0) + (this.lofted && !this.lofted.disabled ? 4 : 0) + (this.shake || 0) * 6) : 0;
    ctx.save();
    if (shake > 0.2) ctx.translate(Math.round((Math.random() - 0.5) * shake), Math.round((Math.random() - 0.5) * shake));
    this.view.render(ctx, W, {
      cam: this.cam, hour, annual, cover: sm.cover, gloom: sm.gloom, fog: sm.fog, heat: sm.heat, storms, dt: this.lastDt || 1 / 60,
      wet: painted() ? Math.max(sm.wet, 0.55) : sm.wet, snowCover: sm.snowCover, visibility: 1400 * (1 - sm.fog * 0.85) * (1 - sm.rain * 0.55) * (1 - sm.snow * 0.7) + 60, wind: sm.wind,
      windX: (this.windAlong || 0) * 14, rain: sm.rain, snow: sm.snow, hail: sm.hail, hailSize: this.cond ? clamp(this.cond.hail / 2, 0, 1) : 0, traffic: this.traffic, debris: this.debris,
      vehicles: [{ rec, x: p.x, st: { dir: p.dir, wheelAngle: p.wheel, suspF: p.sF, suspR: p.sR, lift: p.lift } }],
      probes: this.probes, debrisAir: torDebris, onHail: this.onHail, cumulus: 0.8,
      backdrop: painted() ? SCENE.driveTile : null,
    });
    ctx.restore();
    if (this.photoMode) { ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(0, 0, W, 18); ctx.fillRect(0, rt.H - 18, W, 18); }
  },
};
function routeLenKmOf(R) { return (R._lenKm ||= (fracToX(R, 1) * GEO_SCALE / 1000)); }
void sunElevation; void saveGame; void TOR_WIND;
