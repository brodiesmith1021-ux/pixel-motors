// Full render pipeline for the side-view world: sky -> distant storms -> world (lit) ->
// emissive lights -> precipitation -> lightning flashes. Shared by the drive scene and the
// animated main menu.
import { World, HZ, H, ROAD_Y, depthY, depthS, ROAD } from './world.js';
import { lighting, drawSky, cloudPalette, cumulus, stormSprite, overcast, drawTornado, Precip, makeBolt, drawBolt } from './sky.js';
import { drawVehicle, drawVehicleEmissive, vehicleSprite } from '../render/vehicles.js';
import { prop } from './props.js';
import { canvas, R, ellipse } from '../render/pix.js';
import { clamp, lerp, mix, rgba, smoothstep, hash1 } from '../core/util.js';
import { GEO_SCALE } from './route.js';
import { audio } from '../audio/audio.js';
import { TYPES } from '../weather/engine.js';

export class WorldView {
  constructor(region, opts = {}) {
    this.world = new World(region, opts);
    this.precip = new Precip();
    this.bolts = []; this.flash = 0; this.t = 0;
    this.wcv = null; this.mcv = null;
  }
  ensureBuffers(W) {
    if (!this.wcv || this.wcv.width !== W) {
      [this.wcv, this.wctx] = canvas(W, H);
      [this.mcv, this.mctx] = canvas(W, H);
    }
  }
  // Project a storm (along/cross km relative to the camera) onto the sky.
  stormScreen(along, cross, W, camSX) {
    const dist = Math.hypot(along, cross);
    const sc = 30 / (dist + 20);
    const x = camSX + along / (Math.abs(cross) + 3) * W * 0.5;
    const ground = HZ + 2 + 26 / (dist + 2);
    return { x, sc, ground, dist };
  }
  // A lightning strike seen from the road
  strike(sx, groundY, topY, distKm, seed, cg = true) {
    const vis = distKm < 70;
    if (vis && cg) this.bolts.push({ segs: makeBolt(sx, topY, sx + (hash1(seed) - 0.5) * 60, groundY, seed), life: 0.22, t: 0 });
    this.flash = Math.max(this.flash, clamp(1.1 / (1 + distKm / 6), 0.06, 0.9) * (cg ? 1 : 0.55));
    audio.thunder(distKm, cg ? 1 : 0.6);
  }

  render(ctx, W, p) {
    const t = this.t;
    this.ensureBuffers(W);
    const cam = p.cam;
    const L = lighting(p.hour, p.annual, p.cover, p.gloom, p.fog, p.heat);
    this.L = L;
    const pal = cloudPalette(L);
    const storms = (p.storms || []).map(o => ({ ...o, scr: this.stormScreen(o.along, o.cross, W, cam.sx) })).sort((a, b) => b.scr.dist - a.scr.dist);
    this.stormScr = storms;
    const roadTop = Math.round(depthY(ROAD.far)) + 1;
    if (p.backdrop) {
      // painted backdrop (player-supplied picture), tiled seamlessly and drifting with the drive
      const tile = p.backdrop, sc = roadTop / tile.height, tw = tile.width * sc;
      const off = -((((cam.x * 1.0) % tw) + tw) % tw);
      ctx.save(); ctx.imageSmoothingEnabled = true;
      for (let x = off; x < W; x += tw) ctx.drawImage(tile, Math.floor(x), 0, Math.ceil(tw) + 1, roadTop);
      if (L.night > 0.05) { ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = mix('#ffffff', '#40465e', L.night * 0.85); ctx.fillRect(0, 0, W, roadTop); }
      ctx.restore();
    } else {
    // ---------- sky
    drawSky(ctx, W, HZ, L, t, W * (0.15 + 0.7 * clamp((p.hour - 6) / 14, 0, 1)));
    // fair weather clouds
    const fair = clamp(1 - p.cover * 1.6, 0, 1) * (p.cumulus ?? 0.7);
    if (fair > 0.05) {
      for (let i = 0; i < 7; i++) {
        const span = W + 300, px = ((i * 197 - cam.x * 0.015 - t * (2 + i * 0.4)) % span + span) % span - 150;
        const cu = cumulus(i * 31 + 7, 0.3 + (i % 3) * 0.3, pal);
        ctx.globalAlpha = fair; ctx.drawImage(cu, Math.round(px), Math.round(30 + (i * 53) % 90)); ctx.globalAlpha = 1;
      }
    }
    // ---------- distant storms (far -> near)
    for (const o of storms) {
      const s = o.s;
      if (!['supercell', 'thunderstorm', 'multicell', 'squall'].includes(s.type)) continue;
      if (o.scr.dist < (s.type === 'squall' ? 6 : s.radius * 0.35)) continue; // under it: overcast handles it
      const sp = stormSprite(s, pal, o.flip);
      const k = Math.min(1.25, o.scr.sc * (0.55 + 0.6 * s.intensity) * (s.type === 'supercell' ? 1.15 : s.type === 'squall' ? 1.5 : 0.95));
      const dw = sp.w * k, dh = sp.h * k;
      const x = o.scr.x - sp.towerX * k, y = o.scr.ground - sp.h * k;
      if (x > W + 20 || x + dw < -20) continue;
      const fade = clamp((o.scr.dist - s.radius * 0.35) / 8, 0, 1) * clamp((240 - o.scr.dist) / 60, 0, 1);
      ctx.save(); ctx.imageSmoothingEnabled = k < 0.9; ctx.globalAlpha = fade;
      ctx.drawImage(sp.rain, x, y, dw, dh); ctx.drawImage(sp.cv, x, y, dw, dh);
      ctx.restore();
      o.baseY = y + sp.base * k; o.wallX = x + sp.wallX * k; o.k = k; o.topY = y + 30 * k;
      // tornado hanging from this storm's wall cloud
      if (s.tornado && o.torScr && o.torScr.mode === 'sky') {
        const tx = lerp(o.wallX, o.torScr.x, 0.3);
        drawTornado(ctx, tx, o.baseY + 4 * k, o.scr.ground, k * 1.3, s.tornado, t, pal, this.flash);
        o.torDrawn = true;
      }
    }
    // overcast deck when under broad cloud cover
    if (p.cover > 0.25) {
      const oc = overcast(pal, 0.5 + p.gloom * 0.4);
      const a = clamp((p.cover - 0.25) / 0.5, 0, 1);
      const off = ((cam.x * 0.1 + t * (4 + (p.windX || 0) * 0.08)) % 512 + 512) % 512;
      const hgt = lerp(70, 150, p.cover);
      ctx.globalAlpha = a;
      for (let xx = -off; xx < W; xx += 512) ctx.drawImage(oc, Math.round(xx), 0, 512, Math.round(hgt));
      ctx.globalAlpha = a * 0.6; ctx.fillStyle = pal.base; ctx.fillRect(0, 0, W, Math.round(hgt * 0.25));
      ctx.globalAlpha = 1;
    }
    } // end drawn sky
    // sunset light breaking under the storm base, low on the horizon
    if (L.golden > 0.05 && p.cover > 0.2) {
      const a = L.golden * clamp(p.cover * 1.4, 0, 1) * 0.55;
      const g = ctx.createLinearGradient(0, HZ - 70, 0, HZ + 4);
      g.addColorStop(0, 'rgba(255,120,60,0)'); g.addColorStop(0.7, `rgba(255,140,70,${a})`); g.addColorStop(1, `rgba(255,190,110,${a * 1.2})`);
      ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = g; ctx.fillRect(0, HZ - 70, W, 76); ctx.restore();
    }
    // tornadoes of storms we are underneath (no storm sprite drawn): hang them from the deck
    for (const o of storms) {
      const s = o.s;
      if (!s.tornado || !o.torScr || o.torScr.mode !== 'sky' || o.torDrawn) continue;
      const km = o.torScr.km, sc = p.backdrop ? clamp(9 / (km + 2), 0.7, 2.4) : clamp(6 / (km + 1.5), 0.35, 2.2);
      const gy = HZ + 2 + 26 / (km + 2);
      let topY = p.cover > 0.25 ? lerp(70, 150, p.cover) * 0.82 : gy - 120 * sc;
      if (p.backdrop) topY = 104; // hang from the painted cloud base
      if (o.torScr.x > -80 && o.torScr.x < W + 80) {
        drawTornado(ctx, o.torScr.x, topY, gy, sc, s.tornado, t, pal, this.flash);
        if (p.backdrop) { // soft lowered cloud base so the funnel grows out of the painted deck
          const x = o.torScr.x, rx = 46 * sc + 24, ry = 12 * sc + 8;
          ctx.save(); ctx.translate(x, topY + 2); ctx.scale(1, ry / rx);
          const g = ctx.createRadialGradient(0, 0, rx * 0.15, 0, 0, rx);
          const c = mix('#3a3650', '#0c0c16', L.night);
          g.addColorStop(0, rgba(c, 0.96)); g.addColorStop(0.55, rgba(c, 0.8)); g.addColorStop(1, rgba(c, 0));
          ctx.fillStyle = g; ctx.fillRect(-rx, -rx, rx * 2, rx * 2); ctx.restore();
        }
      }
    }
    // lightning bolts behind the world
    for (const b of this.bolts) { b.t += p.dt; drawBolt(ctx, b.segs, b.t < 0.05 ? 1 : b.t < 0.1 ? 0.4 : b.t < 0.15 ? 0.9 : 0.3); }
    this.bolts = this.bolts.filter(b => b.t < b.life);

    // ---------- world canvas
    const wx = this.wctx;
    wx.clearRect(0, 0, W, H);
    const wv = { wet: p.wet, snowCover: p.snowCover, fog: p.fog, hazeCol: mix('#c8ccd2', L.hz, 0.4), visibility: p.visibility, wind: p.wind };
    if (!p.backdrop) this.world.drawFar(wx, cam, W, L, { col: wv.hazeCol, fog: p.fog });
    cam.t = t;
    this.world.drawGround(wx, cam, W, L, wv);
    if (p.backdrop) { // only the road band is drawn; darken it to the painted scene's wet dusk asphalt
      wx.clearRect(0, 0, W, roadTop);
      wx.save(); wx.globalCompositeOperation = 'multiply'; wx.fillStyle = '#6a6c7c'; wx.fillRect(0, roadTop, W, H - roadTop); wx.restore();
    }
    this.world.propsOff = !!p.backdrop;
    const emis = [];
    const extra = [];
    // traffic and parked chasers
    for (const c of (p.traffic || [])) extra.push({ d: c.d, draw: g => { const pr = prop('car', depthS(c.d), { variant: c.variant }); const sx = cam.sx + (c.x - cam.x) * 20 * depthS(c.d); g.drawImage(pr.cv, Math.round(sx - pr.ax), Math.round(depthY(c.d) - pr.ay)); if (pr.w) emis.push(['carlight', sx, depthY(c.d) - 4 * depthS(c.d) * 2, c.dir, depthS(c.d)]); } });
    // tornado in world mode
    for (const o of storms) {
      const s = o.s;
      if (!s.tornado || !o.torScr || o.torScr.mode !== 'world') continue;
      const d = o.torScr.d;
      extra.push({ d, draw: g => {
        const k = depthS(d), gy = depthY(d), sx = cam.sx + (o.torScr.X - cam.x) * 20 * k;
        const topY = Math.min(o.baseY ?? 60, 70);
        drawTornado(g, sx, topY, gy, clamp(k * 3.2, 0.5, 3.4), s.tornado, t, pal, this.flash);
      } });
    }
    // debris on the road
    for (const db of (p.debris || [])) extra.push({ d: 0.5, draw: g => { const sx = cam.sx + (db.x - cam.x) * 20; if (sx < -20 || sx > W + 20) return; drawDebris(g, sx, ROAD_Y, db); } });
    // wet road: the surface mirrors the sky about the horizon, rippled; vehicles mirror about their wheels
    const wetA = clamp((p.wet || 0) * 0.75, 0, 0.6);
    if (wetA > 0.03) {
      const ry0 = Math.round(depthY(ROAD.far)), ry1 = Math.round(depthY(ROAD.near));
      const src = ctx.canvas;
      extra.push({ d: ROAD.far - 0.01, draw: g => {
        g.save(); g.globalAlpha = wetA;
        for (let y = ry0; y < ry1; y++) {
          const sy = Math.round(HZ - 3 - (y - ry0) * 1.25); if (sy < 0) continue; // horizon band, stretched (glossy look)
          const wob = Math.round(Math.sin(y * 1.7 + t * 3) * (1 + (y - ry0) * 0.03));
          g.drawImage(src, 0, sy, W, 1, wob, y, W, 1);
        }
        g.restore();
      } });
      extra.push({ d: 0.01, draw: g => {
        g.save(); g.beginPath(); g.rect(0, ROAD_Y, W, ry1 - ROAD_Y); g.clip();
        g.globalAlpha = wetA * 0.7; g.translate(0, 2 * ROAD_Y + 1); g.scale(1, -1);
        for (const v of (p.vehicles || [])) { const spr = vehicleSprite(v.rec); const sx = cam.sx + (v.x - cam.x) * 20 - spr.padX - spr.def.len / 2; drawVehicle(g, v.rec, sx, ROAD_Y, v.st); }
        g.restore();
      } });
    }
    // player vehicle and other road actors at depth 0
    extra.push({ d: 0, draw: g => { for (const v of (p.vehicles || [])) { const spr = vehicleSprite(v.rec); const sx = cam.sx + (v.x - cam.x) * 20 - spr.padX - spr.def.len / 2; v._sx = sx; drawVehicle(g, v.rec, sx, ROAD_Y, v.st); } } });
    for (const pr of (p.probes || [])) extra.push({ d: -1.5, draw: g => { const sx = cam.sx + (pr.x - cam.x) * 20 * depthS(-1.5); R(g, sx - 4, depthY(-1.5) - 6, 9, 6, '#c8a020'); R(g, sx - 3, depthY(-1.5) - 8, 7, 2, '#5a5a5a'); R(g, sx, depthY(-1.5) - 12, 1, 4, '#9aa0a8'); if ((t * 2 | 0) % 2) emis.push(['dot', sx, depthY(-1.5) - 12, '#ff3a2a']); } });
    this.world.drawProps(wx, cam, W, L, wv, extra, emis, t);
    this.world.drawNear(wx, cam, W, t, wv);
    // ---------- lighting: multiply ambient over the world only
    const m = this.mctx; m.clearRect(0, 0, W, H); m.drawImage(this.wcv, 0, 0);
    wx.save();
    wx.globalCompositeOperation = 'multiply'; wx.fillStyle = L.amb; wx.fillRect(0, 0, W, H);
    if (this.flash > 0.02) { wx.globalCompositeOperation = 'lighter'; wx.globalAlpha = this.flash * 0.55; wx.fillStyle = '#9aa8d8'; wx.fillRect(0, 0, W, H); }
    wx.globalCompositeOperation = 'destination-in'; wx.globalAlpha = 1; wx.drawImage(this.mcv, 0, 0);
    wx.restore();
    ctx.drawImage(this.wcv, 0, 0);
    // ---------- emissive lights
    const lights = clamp(L.night * 1.25 + p.cover * 0.55 + p.fog * 0.3 - 0.15, 0, 1);
    if (lights > 0.02) {
      ctx.save();
      for (const e of emis) {
        if (e[0] === 'lamp') { const [, x, y, k] = e; ctx.globalAlpha = lights; ctx.globalCompositeOperation = 'lighter'; const g = ctx.createRadialGradient(x, y, 0, x, y, 40 * k + 6); g.addColorStop(0, 'rgba(255,210,140,0.55)'); g.addColorStop(1, 'rgba(255,190,110,0)'); ctx.fillStyle = g; ctx.fillRect(x - 60, y - 60, 120, 120); ctx.globalCompositeOperation = 'source-over'; if (p.wet > 0.2) { ctx.globalAlpha = lights * p.wet * 0.5; const ry = ROAD_Y + 6; const gg = ctx.createLinearGradient(0, ry - 8, 0, ry + 30); gg.addColorStop(0, 'rgba(255,210,150,0.6)'); gg.addColorStop(1, 'rgba(255,210,150,0)'); ctx.fillStyle = gg; ctx.fillRect(x - 2, ry - 8, 4, 38); } continue; }
        if (e[0] === 'carlight') { const [, x, y, dir, k] = e; ctx.globalAlpha = lights; R(ctx, x + dir * 8 * k * 2, y, 2, 1, '#fff4d0'); R(ctx, x - dir * 8 * k * 2, y, 1, 1, '#ff3a2a'); continue; }
        if (e[0] === 'dot') { ctx.globalAlpha = 1; R(ctx, e[1], e[2], 1, 1, e[3]); continue; }
        ctx.globalAlpha = lights; ctx.drawImage(e[0], e[1], e[2]);
      }
      ctx.restore();
    }
    // vehicle lights (always drawn; brighter in the dark)
    for (const v of (p.vehicles || [])) {
      if (v._sx == null) continue;
      const k = clamp(lights + 0.25, 0.25, 1);
      drawVehicleEmissive(ctx, v.rec, v._sx, ROAD_Y, v.st, k);
      if (lights > 0.15 && v.headlights !== false) this.headlightCone(ctx, v, lights, p.wet, p.fog);
    }
    // ---------- precipitation & atmosphere
    this.precip.update(p.dt, W, H, ROAD_Y, { rain: p.rain, snow: p.snow, hail: p.hail, windX: p.windX || 0, onHail: p.onHail });
    this.precip.draw(ctx, { night: L.night > 0.5, windX: p.windX || 0 });
    if (p.fog > 0.05) { const g = ctx.createLinearGradient(0, HZ - 80, 0, H); const fc = mix('#d0d4da', '#22262e', L.night); g.addColorStop(0, rgba(fc, 0)); g.addColorStop(0.4, rgba(fc, p.fog * 0.55)); g.addColorStop(1, rgba(fc, p.fog * 0.3)); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
    if (p.rain > 0.3 || p.snow > 0.4) { ctx.fillStyle = rgba(mix('#8a96a8', '#0a0e16', L.night), clamp((p.rain + p.snow) * 0.18, 0, 0.3)); ctx.fillRect(0, 0, W, H); }
    if (p.debrisAir > 0) { // flying debris near a tornado
      for (let i = 0; i < 40 * p.debrisAir; i++) { const a = t * 6 + i * 1.7; const x = (i * 97 + t * 400 * (i % 2 ? 1 : -1)) % (W + 40); R(ctx, (x + W + 40) % (W + 40) - 20, (i * 53 + Math.sin(a) * 40 + t * 120) % H, 2 + i % 3, 1 + i % 2, i % 3 ? '#4a3a2a' : '#6a5a48'); }
    }
    // lightning flash
    if (this.flash > 0.01) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = this.flash * 0.45; ctx.fillStyle = '#c8d4ff'; ctx.fillRect(0, 0, W, H); ctx.restore(); this.flash *= Math.pow(0.0008, p.dt); }
    this.t += p.dt;
  }
  headlightCone(ctx, v, lights, wet, fog) {
    const spr = vehicleSprite(v.rec); const def = spr.def;
    const dir = v.st.dir || 1;
    const fx = dir > 0 ? v._sx + spr.padX + def.len : v._sx + spr.padX;
    const y = ROAD_Y - 10;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const len = 150 + fog * -60;
    const g = ctx.createLinearGradient(fx, 0, fx + dir * len, 0);
    g.addColorStop(0, `rgba(255,240,200,${0.32 * lights})`); g.addColorStop(1, 'rgba(255,240,200,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(fx, y - 2); ctx.lineTo(fx + dir * len, y - 14 - fog * 20); ctx.lineTo(fx + dir * len, ROAD_Y + 16); ctx.lineTo(fx, y + 4); ctx.closePath(); ctx.fill();
    if (wet > 0.15) { ctx.globalAlpha = wet * lights * 0.6; const gg = ctx.createLinearGradient(0, ROAD_Y, 0, ROAD_Y + 28); gg.addColorStop(0, 'rgba(255,240,200,0.7)'); gg.addColorStop(1, 'rgba(255,240,200,0)'); ctx.fillStyle = gg; ctx.fillRect(fx - dir * 3 - 2, ROAD_Y, 5, 28); const tx = dir > 0 ? v._sx + spr.padX : v._sx + spr.padX + def.len; const gr = ctx.createLinearGradient(0, ROAD_Y, 0, ROAD_Y + 22); gr.addColorStop(0, 'rgba(255,60,40,0.7)'); gr.addColorStop(1, 'rgba(255,60,40,0)'); ctx.fillStyle = gr; ctx.fillRect(tx - 2, ROAD_Y, 4, 22); }
    ctx.restore();
  }
}
function drawDebris(g, x, y, db) {
  const c = db.kind === 'branch' ? '#4a3626' : db.kind === 'board' ? '#8a6a4a' : db.kind === 'tumbleweed' ? '#a08a5a' : '#6a6a6a';
  if (db.kind === 'branch') { R(g, x - 10, y - 3, 20, 2, c); R(g, x - 4, y - 6, 2, 4, c); R(g, x + 3, y - 7, 2, 5, c); R(g, x - 8, y - 5, 4, 2, '#3a5a2a'); R(g, x + 4, y - 9, 5, 3, '#3a5a2a'); }
  else if (db.kind === 'tumbleweed') { ellipse(g, x, y - 5 - Math.abs(Math.sin(db.x * 0.3)) * 4, 5, 5, c); }
  else { R(g, x - 7, y - 2, 14, 2, c); R(g, x - 3, y - 4, 8, 2, '#5a5a5e'); }
}
export { HZ, H, ROAD_Y, GEO_SCALE, TYPES };
