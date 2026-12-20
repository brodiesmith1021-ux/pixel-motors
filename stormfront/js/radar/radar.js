// National weather radar: a full-screen interactive map of the contiguous United States.
// Modes: reflectivity, velocity, satellite, forecast. Sources: SIMULATED (gameplay weather),
// LIVE (real NOAA/NASA data) and ARCHIVE (real historical NEXRAD mosaics).
import { View, drawBaseMap, mx, my, lonOf, latOf, pointInState } from './geo.js';
import { TYPES, RADAR_SITES, nearestSite, stormTitle, intensityLabel, stormTop, threatOf, cellName, isLand, TOR_WIND } from '../weather/engine.js';
import { CITIES, MAP_LABELS, REGIONS, REGION } from '../data/regions.js';
import { clamp, lerp, el, esc, haversine, bearing, compass, DEG, texNoise, rgb, smoothstep, offsetLL } from '../core/util.js';
import { game, fmtSpeed, fmtDist, fmtAlt, fmtTime, fmtDate, fmtTemp, fmtWind, settings, hasResearch, hasEquip, gameDate } from '../core/state.js';
import * as live from '../weather/live.js';
import { ICON } from '../ui/icons.js';
import { stack, toast } from '../ui/ui.js';
import { audio } from '../audio/audio.js';
import { routePoint, routeProject } from '../world/route.js';
import { renderStormThumb } from '../world/sky.js';

// ---------- colour tables ----------
function buildLUT(stops) { // stops: [[v, '#hex', alpha]] -> Uint8 RGBA per 0.5 unit from 0..90
  const lut = new Uint8ClampedArray(181 * 4);
  for (let i = 0; i <= 180; i++) {
    const v = i / 2;
    let a = stops[0], b = stops[stops.length - 1];
    if (v < stops[0][0]) { lut[i * 4 + 3] = 0; continue; }
    for (let k = 0; k < stops.length - 1; k++) if (v >= stops[k][0] && v <= stops[k + 1][0]) { a = stops[k]; b = stops[k + 1]; break; }
    const t = b[0] === a[0] ? 0 : clamp((v - a[0]) / (b[0] - a[0]), 0, 1);
    const A = rgb(a[1]), B = rgb(b[1]);
    lut[i * 4] = lerp(A[0], B[0], t); lut[i * 4 + 1] = lerp(A[1], B[1], t); lut[i * 4 + 2] = lerp(A[2], B[2], t);
    lut[i * 4 + 3] = 255 * lerp(a[2] ?? 1, b[2] ?? 1, t);
  }
  return lut;
}
export const RAIN_STOPS = [[7, '#3c4a9e', 0.35], [12, '#5d72d4', 0.75], [17, '#4aa9d6', 0.9], [21, '#35c78a'], [26, '#22ad49'], [31, '#178a2e'], [35, '#0f6b22'], [38, '#c9d21e'], [42, '#f2d02a'], [46, '#ff9e1f'], [50, '#f4521f'], [54, '#e2231a'], [59, '#b0101c'], [63, '#d232c8'], [68, '#9b4dff'], [74, '#f4ecff']];
const SNOW_STOPS = [[7, '#2a4a8e', 0.35], [12, '#3c66c0', 0.8], [18, '#5d8fe0'], [24, '#8cb8f4'], [30, '#c4dcff'], [36, '#f2f6ff'], [44, '#f4b8f0']];
const RAIN_LUT = buildLUT(RAIN_STOPS), SNOW_LUT = buildLUT(SNOW_STOPS);
const VEL_STOPS = [[-64, '#a6ffef'], [-50, '#00f0c0'], [-36, '#00c050'], [-20, '#007a2c'], [-6, '#264a30'], [0, '#3a3a3a'], [6, '#5a2626'], [20, '#9a1414'], [36, '#e01818'], [50, '#ff7840'], [64, '#ffe0a0']];
function velColor(v) { // knots
  let a = VEL_STOPS[0], b = VEL_STOPS[VEL_STOPS.length - 1];
  if (v <= a[0]) return rgb(a[1]); if (v >= b[0]) return rgb(b[1]);
  for (let k = 0; k < VEL_STOPS.length - 1; k++) if (v >= VEL_STOPS[k][0] && v <= VEL_STOPS[k + 1][0]) { a = VEL_STOPS[k]; b = VEL_STOPS[k + 1]; break; }
  const t = (v - a[0]) / (b[0] - a[0]), A = rgb(a[1]), B = rgb(b[1]);
  return [lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)];
}
const IR_STOPS = [[0, '#000000', 0], [0.18, '#3a3f47', 0.25], [0.4, '#8a919c', 0.6], [0.62, '#d8dde4', 0.85], [0.78, '#ffffff'], [0.84, '#5fd8ff'], [0.9, '#2fd05a'], [0.96, '#ffe23a'], [1.02, '#ff4a2a'], [1.1, '#222222']];
const IR_LUT = buildLUT(IR_STOPS.map(([v, c, a]) => [v * 80, c, a]));
const RISK = [
  { k: 'TSTM', name: 'General Thunder', col: '#76c776', a: 0.32 }, { k: 'MRGL', name: 'Marginal', col: '#3d8f3d', a: 0.42 }, { k: 'SLGT', name: 'Slight', col: '#e6e64a', a: 0.42 },
  { k: 'ENH', name: 'Enhanced', col: '#f0a830', a: 0.45 }, { k: 'MDT', name: 'Moderate', col: '#e5462f', a: 0.48 }, { k: 'HIGH', name: 'High', col: '#e040e0', a: 0.5 },
];

// ---------- history ring buffer for the simulated loop ----------
export const SNAPSHOTS = [];
export function snapshotWeather(engine) {
  SNAPSHOTS.push({ t: engine.time, systems: engine.systems.map(s => ({ ...s, cells: s.cells && s.cells.map(c => ({ ...c })), tornado: s.tornado && { ...s.tornado } })) });
  if (SNAPSHOTS.length > 13) SNAPSHOTS.shift();
}

let openInstance = null;
export const radarOpen = () => !!openInstance;

export function openRadar(opts) {
  if (openInstance) return openInstance;
  const r = new RadarScreen(opts);
  openInstance = r;
  return r;
}

const TAU_R = Math.PI * 2;
class RadarScreen {
  constructor({ engine, player, onTravel, onClose, focus, mode, historic }) {
    this.engine = engine; this.player = player; this.onTravel = onTravel; this.onClose = onClose;
    this.mode = mode || 'reflectivity'; this.source = 'sim';
    this.selected = null; this.hover = null;
    this.fcHour = 0; this.loopIdx = -1; this.playing = false;
    this.liveImg = null; this.liveSat = null; this.liveErr = null; this.liveFrames = []; this.alerts = null; this.obs = null; this.outlook = null;
    this.archiveDate = new Date(live.HISTORIC_EVENTS[2].date);
    this.site = null;
    this.dirty = true; this.fieldDirty = true; this.lastWeatherT = -1;
    this.build();
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    this.view = new View(W, H);
    this.resize();
    if (focus) this.focusOn(focus.lat, focus.lon, focus.zoom || 6);
    else if (!historic && player) {
      // open on the chase area: the player and the nearest significant storm, with its card up
      const pp = player();
      if (pp && pp.lat != null) {
        const near = (engine.systems || []).filter(s => !TYPES[s.type].noRadar && s.intensity > 0.35)
          .map(s => [s, haversine(pp.lat, pp.lon, s.lat, s.lon)]).sort((a, b) => a[1] - b[1])[0];
        if (near && near[1] < 380) { this.focusOn((pp.lat + near[0].lat) / 2, (pp.lon + near[0].lon) / 2, near[1] > 220 ? 5.6 : 6); this.selected = { id: near[0].id }; this.buildSide(); }
        else this.focusOn(pp.lat, pp.lon, 5.6);
      }
    }
    this.handle = { root: this.root, close: () => this.close() };
    stack.push(this.handle);
    audio.ui('open'); audio.radarSweep();
    this.raf = requestAnimationFrame(this.frame);
    if (!settings.liveData) this.liveDisabled = true;
    if (historic && settings.liveData) { this.archiveDate = new Date(historic.date); this.setSource('archive'); this.focusOn(historic.center[0], historic.center[1], historic.zoom); }
  }

  // ---------- DOM ----------
  build() {
    const root = this.root = el('div', { class: 'radar' });
    this.canvas = el('canvas', { class: 'map' });
    root.append(this.canvas);
    const top = el('div', { class: 'rtop' });
    const tabs = el('div', { class: 'tabs' });
    this.tabEls = {};
    for (const [m, label] of [['reflectivity', 'Radar'], ['velocity', 'Velocity'], ['satellite', 'Satellite'], ['forecast', 'Forecast']]) {
      const t = el('button', { class: 'tab' + (m === this.mode ? ' on' : '') }, label);
      t.onclick = () => this.setMode(m);
      this.tabEls[m] = t; tabs.append(t);
    }
    const srcSel = el('div', { class: 'tabs' });
    this.srcEls = {};
    for (const [s, label, title] of [['sim', 'Simulated', 'Gameplay weather (fictional)'], ['live', 'Live NOAA', 'Real-world radar and observations'], ['archive', 'Archive', 'Real historical radar']]) {
      const t = el('button', { class: 'tab' + (s === this.source ? ' on' : ''), title }, label);
      t.onclick = () => this.setSource(s);
      this.srcEls[s] = t; srcSel.append(t);
    }
    const spacer = el('div', { style: { flex: 1 } });
    const close = el('button', { class: 'btn small', html: ICON.close + '<span>Close</span>' });
    close.onclick = () => { audio.ui('back'); this.close(); };
    top.append(el('div', { class: 'cond up', style: { fontWeight: 800, fontSize: '20px', letterSpacing: '.12em', marginRight: '6px', display: 'flex', alignItems: 'center', gap: '8px' }, html: `<span style="width:22px;height:22px;display:inline-block;color:#5aa0ff">${ICON.radar}</span>National Radar` }), tabs, srcSel, spacer, close);
    root.append(top);
    this.statusEl = el('div', { class: 'status' }); root.append(this.statusEl);
    this.side = el('div', { class: 'side scroll' }); root.append(this.side);
    this.legend = el('div', { class: 'legend panel' }); root.append(this.legend);
    const zoom = el('div', { class: 'zoom' });
    const zb = (icon, title, fn) => { const b = el('button', { class: 'iconbtn', title, html: ICON[icon] }); b.onclick = () => { audio.ui('click'); fn(); }; zoom.append(b); return b; };
    zb('plus', 'Zoom in', () => this.zoomBy(1.6));
    zb('minus', 'Zoom out', () => this.zoomBy(1 / 1.6));
    zb('locate', 'Your location', () => { const p = this.player && this.player(); if (p) this.focusOn(p.lat, p.lon, 6.5); });
    zb('map', 'Whole country', () => { this.view.fit(-127, 20.5, -65, 51.5); this.dirty = this.fieldDirty = true; this.requestLive(); });
    root.append(zoom);
    this.timebar = el('div', { class: 'timebar panel' }); root.append(this.timebar);
    this.tooltip = el('div', { class: 'panel', style: { position: 'absolute', padding: '6px 9px', fontSize: '12px', pointerEvents: 'none', display: 'none', fontFamily: 'var(--cond)', letterSpacing: '.04em' } });
    root.append(this.tooltip);
    document.getElementById('ui').append(root);
    this.bindInput();
    this.buildSide(); this.buildLegend(); this.buildTimebar(); this.buildStatus();
  }

  setMode(m) {
    this.mode = m; audio.ui('click');
    for (const k in this.tabEls) this.tabEls[k].classList.toggle('on', k === m);
    if (m === 'velocity' && !this.site) { const p = this.player && this.player(); const c = this.selected || p; const s = c ? nearestSite(c.lat, c.lon) : RADAR_SITES[0]; this.site = s; if (this.view.scale < this.zoomScale(5.5)) this.focusOn(s[2], s[3], 6); }
    this.dirty = this.fieldDirty = true;
    this.buildLegend(); this.buildTimebar(); this.buildStatus(); this.buildSide();
    this.requestLive();
  }
  setSource(s) {
    if ((s === 'live' || s === 'archive') && !settings.liveData) { toast('Live data is turned off in Settings', 'red'); return; }
    this.source = s; audio.ui('click');
    for (const k in this.srcEls) this.srcEls[k].classList.toggle('on', k === s);
    this.liveImg = null; this.liveSat = null; this.liveErr = null; this.liveFrames = []; this.loopIdx = -1; this.playing = false;
    this.dirty = this.fieldDirty = true;
    this.buildLegend(); this.buildTimebar(); this.buildStatus(); this.buildSide();
    this.requestLive(true);
    if (s === 'live') { this.fetchAlerts(); this.fetchObs(); }
  }

  buildStatus() {
    const s = this.statusEl; s.innerHTML = '';
    if (this.source === 'sim') {
      s.append(el('span', { class: 'chip sim', html: `<span class="dot"></span> Simulated · game weather` }));
      s.append(el('span', { class: 'chip', style: { color: '#c9d3e6' } }, `${fmtDate()} · ${fmtTime()}`));
    } else if (this.source === 'live') {
      const t = this.liveImg ? this.liveImg.time : this.liveSat ? this.liveSat.time : null;
      s.append(el('span', { class: 'chip live', html: `<span class="dot"></span> Live · real-world data` }));
      s.append(el('span', { class: 'chip', style: { color: '#c9d3e6' } }, this.liveErr ? 'Live data unavailable' : t ? `${t.toUTCString().slice(17, 22)} UTC · ${t.toLocaleDateString()}` : 'Loading…'));
      s.append(el('span', { class: 'chip', style: { color: '#93a3c6', textTransform: 'none' } }, 'Gameplay storms shown as outlines'));
    } else {
      s.append(el('span', { class: 'chip blue', html: `<span class="dot"></span> Archive · real historical data` }));
      s.append(el('span', { class: 'chip', style: { color: '#c9d3e6' } }, this.archiveDate.toUTCString().replace('GMT', 'UTC')));
    }
    if (this.liveErr && this.source !== 'sim') s.append(el('span', { class: 'chip red', style: { textTransform: 'none' } }, this.liveErr));
  }

  buildLegend() {
    const L = this.legend;
    L.classList.remove('vertical');
    let html = '';
    const scale = (stops, lo, hi, ticks) => `<div class="scale">${Array.from({ length: 40 }, (_, i) => { const v = lo + (hi - lo) * (i + 0.5) / 40; return `<i style="background:${colorAt(stops, v)}"></i>`; }).join('')}</div><div class="ticks">${ticks.map(t => `<span>${t}</span>`).join('')}</div>`;
    if (this.mode === 'reflectivity' || (this.mode === 'forecast' && this.source === 'sim')) {
      // slim vertical colour bar (strongest at the top), snow beside it in simulated mode
      const vbar = (stops, lo, hi, ticks, label) => `<div class="vcol"><div class="vlab">${label}</div><div class="vwrap"><div class="vscale" style="background:linear-gradient(0deg,${Array.from({ length: 16 }, (_, i) => colorAt(stops, lo + (hi - lo) * i / 15)).join(',')})"></div><div class="vticks">${ticks.slice().reverse().map(t => `<span>${t}</span>`).join('')}</div></div></div>`;
      L.classList.add('vertical');
      L.innerHTML = `<div class="vrow">${vbar(RAIN_STOPS, 5, 75, [5, 20, 35, 50, 65, 75], 'dBZ')}${this.source === 'sim' ? vbar(SNOW_STOPS, 5, 45, [5, 15, 25, 35, 45], 'Snow') : ''}</div>${this.source === 'sim' ? '' : `<div class="vnote">${this.sourceNote()}</div>`}`;
      return;
    } else if (this.mode === 'velocity') {
      html = `<div class="cond up dim" style="font-weight:700">Radial velocity (kt)</div><div class="scale">${Array.from({ length: 40 }, (_, i) => { const v = -64 + 128 * (i + 0.5) / 40; const c = velColor(v); return `<i style="background:rgb(${c.map(Math.round)})"></i>`; }).join('')}</div><div class="ticks"><span>-64 toward</span><span>0</span><span>away +64</span></div>`;
    } else if (this.mode === 'satellite') {
      html = `<div class="cond up dim" style="font-weight:700">Infrared cloud tops</div>` + scale(IR_STOPS.map(([v, c, a]) => [v, c, a]), 0.1, 1.08, ['warm', 'cold', 'very cold']);
    } else if (this.mode === 'forecast') {
      html = `<div class="cond up dim" style="font-weight:700">Convective outlook</div><div style="display:grid;grid-template-columns:repeat(3,auto);gap:3px 10px;margin-top:5px">${RISK.map(r => `<span class="cond" style="display:flex;align-items:center;gap:5px"><i style="width:12px;height:12px;background:${r.col};display:inline-block;border-radius:2px"></i>${r.k}</span>`).join('')}</div>`;
    }
    html += `<div class="cond faint" style="margin-top:6px;font-size:11px;max-width:230px">${this.sourceNote()}</div>`;
    L.innerHTML = html;
  }
  sourceNote() {
    if (this.source === 'sim') return 'SIMULATED gameplay weather. Not real observations.';
    const m = this.mode;
    if (m === 'satellite') return 'Source: ' + live.LIVE_SOURCES.satellite;
    if (m === 'forecast') return this.source === 'live' ? 'Source: ' + live.LIVE_SOURCES.outlook : 'Forecast outlooks are not archived here.';
    if (m === 'velocity') return 'Velocity is measured per radar site; no national live mosaic is available. Switch to Simulated for velocity.';
    return 'Source: ' + live.LIVE_SOURCES.radar + (this.source === 'live' ? '. Warnings: ' + live.LIVE_SOURCES.alerts : '');
  }

  buildTimebar() {
    const T = this.timebar; T.innerHTML = ''; T.style.display = 'flex';
    if (this.source === 'sim' && this.mode === 'forecast') {
      const lab = el('span', { class: 'cond', style: { fontWeight: 700, minWidth: '96px' } }, 'Now');
      const rng = el('input', { type: 'range', min: 0, max: 24, step: 1, value: this.fcHour });
      rng.oninput = () => { this.fcHour = +rng.value; lab.textContent = this.fcHour ? `+${this.fcHour} h · ${fmtTime(game.time + this.fcHour * 60)}` : 'Now'; this.fieldDirty = this.dirty = true; this.buildSide(); };
      T.append(el('span', { class: 'cond up dim', style: { fontWeight: 700 } }, 'Forecast'), rng, lab);
      rng.oninput();
    } else if (this.source === 'sim' && this.mode !== 'forecast') {
      const play = el('button', { class: 'iconbtn', style: { width: '38px', height: '38px' }, html: this.playing ? ICON.pause : ICON.play });
      const lab = el('span', { class: 'cond', style: { fontWeight: 700, minWidth: '150px' } }, 'Live sim');
      play.onclick = () => { this.playing = !this.playing; play.innerHTML = this.playing ? ICON.pause : ICON.play; if (!this.playing) { this.loopIdx = -1; this.fieldDirty = this.dirty = true; } };
      this.loopLabel = lab;
      T.append(play, el('span', { class: 'cond up dim', style: { fontWeight: 700 } }, '2-hour loop'), lab);
    } else if (this.source === 'live') {
      const play = el('button', { class: 'iconbtn', style: { width: '38px', height: '38px' }, html: this.playing ? ICON.pause : ICON.play });
      const lab = el('span', { class: 'cond', style: { fontWeight: 700, minWidth: '150px' } }, 'Latest');
      play.onclick = () => { this.playing = !this.playing; play.innerHTML = this.playing ? ICON.pause : ICON.play; if (this.playing) this.fetchLiveLoop(); else { this.loopIdx = -1; this.dirty = true; } };
      const refresh = el('button', { class: 'btn small', html: ICON.continue + '<span>Refresh</span>' }); refresh.onclick = () => { this.requestLive(true); this.fetchAlerts(true); };
      this.loopLabel = lab;
      T.append(play, el('span', { class: 'cond up dim', style: { fontWeight: 700 } }, '50-min loop'), lab, refresh);
    } else {
      const sel = el('select');
      sel.append(el('option', { value: '' }, 'Notable events…'));
      live.HISTORIC_EVENTS.forEach((e, i) => sel.append(el('option', { value: i }, e.name)));
      sel.onchange = () => { const e = live.HISTORIC_EVENTS[+sel.value]; if (!e) return; this.archiveDate = new Date(e.date); this.focusOn(e.center[0], e.center[1], e.zoom); this.requestLive(true); this.buildStatus(); dt.value = toLocalInput(this.archiveDate); };
      const dt = el('input', { type: 'datetime-local', value: toLocalInput(this.archiveDate), style: { background: '#121a2e', color: '#e9eefb', border: '1px solid #34476e', borderRadius: '3px', padding: '5px', fontFamily: 'var(--cond)' } });
      dt.onchange = () => { const d = new Date(dt.value + 'Z'); if (!isNaN(d)) { this.archiveDate = d; this.requestLive(true); this.buildStatus(); } };
      const step = (min) => { const b = el('button', { class: 'btn small' }, (min > 0 ? '+' : '') + (Math.abs(min) >= 60 ? min / 60 + 'h' : min + 'm')); b.onclick = () => { this.archiveDate = new Date(this.archiveDate.getTime() + min * 60000); dt.value = toLocalInput(this.archiveDate); this.requestLive(true); this.buildStatus(); }; return b; };
      T.append(sel, dt, step(-60), step(-5), step(5), step(60), el('span', { class: 'cond faint', style: { fontSize: '11px' } }, 'UTC'));
    }
  }

  buildSide() {
    const S = this.side; S.innerHTML = '';
    const p = this.player && this.player();
    if (this.source !== 'sim') {
      const sec = el('div', { class: 'section' });
      if (this.source === 'live') {
        let html = `<h3>Live conditions</h3>`;
        if (this.alerts) {
          const counts = {}; this.alerts.list.forEach(a => counts[a.event] = (counts[a.event] || 0) + 1);
          html += `<div class="cond up dim" style="font-weight:700;margin-top:4px">Active warnings</div>` + (Object.keys(counts).length ? Object.entries(counts).map(([k, v]) => `<div class="row" style="display:flex;justify-content:space-between"><span style="color:${alertColor(k)}">${esc(k)}</span><b>${v}</b></div>`).join('') : '<div class="dim">None in effect</div>');
          html += `<div class="faint" style="font-size:11px;margin-top:4px">${esc(this.alerts.src)} · fetched ${this.alerts.fetched.toLocaleTimeString()}</div>`;
        } else html += `<div class="dim">${this.alertErr ? 'Warnings unavailable (' + esc(this.alertErr) + ')' : 'Loading warnings…'}</div>`;
        if (this.obs) {
          html += `<div class="cond up dim" style="font-weight:700;margin-top:8px">Observations</div><div class="kv" style="grid-template-columns:1fr auto auto;font-size:12px">` + this.obs.list.slice(0, 22).map(o => `<span>${esc(o.city)}</span><b>${o.tempF == null ? '—' : fmtTemp(o.tempF)}</b><span class="dim">${o.windMph == null ? '' : fmtWind(o.windMph)}</span>`).join('') + `</div><div class="faint" style="font-size:11px;margin-top:4px">${esc(this.obs.src)} · ${this.obs.fetched.toLocaleTimeString()}</div>`;
        } else html += `<div class="dim" style="margin-top:6px">${this.obsErr ? 'Observations unavailable' : 'Loading observations…'}</div>`;
        sec.innerHTML = html;
      } else {
        sec.innerHTML = `<h3>Weather archive</h3><p class="dim">Real NEXRAD composite reflectivity from the Iowa Environmental Mesonet archive. Pick a notable event or any date since 2011.</p><p class="faint" style="font-size:12px">Historical imagery is real data and has no gameplay storms attached.</p>`;
      }
      S.append(sec);
      if (this.source === 'archive') return;
    }
    const s = this.selected && this.engine.get(this.selected.id);
    if (s) S.append(this.stormCard(s, p));
    else {
      const list = el('div', { class: 'section' });
      list.innerHTML = `<h3>${this.source === 'sim' ? 'Active weather' : 'Gameplay storms'}</h3>`;
      const items = this.engine.notable().slice(0, 9);
      if (!items.length) list.append(el('div', { class: 'dim' }, 'Quiet weather across the country.'));
      for (const st of items) {
        const d = p ? haversine(p.lat, p.lon, st.lat, st.lon) : 0;
        const it = el('div', { class: 'item', style: { padding: '7px 9px' } });
        it.innerHTML = `<i style="width:10px;height:10px;border-radius:50%;background:${TYPES[st.type].color};flex:none"></i><div style="flex:1;min-width:0"><div class="t" style="font-size:15px">${esc(stormTitle(st))}${st.tornado ? ' <span class="chip red">TOR</span>' : ''}</div><div class="s">${intensityLabel(st)} · ${pointInState(st.lat, st.lon) || 'Offshore'}${p ? ' · ' + fmtDist(d) : ''}</div></div>`;
        it.onclick = () => { this.select(st); this.focusOn(st.lat, st.lon, Math.max(this.zoomLevel(), st.radius > 150 ? 4.6 : 6)); };
        list.append(it);
      }
      S.append(list);
      if (this.mode === 'velocity' && this.site) S.append(el('div', { class: 'section', html: `<h3>Radar site</h3><div class="big cond" style="font-size:20px;font-weight:700">${this.site[0]} · ${this.site[1]}</div><p class="dim" style="font-size:12px">Green: wind toward the radar. Red: away. Tight red/green couplets mark rotation. Click the map to scan from the nearest site.</p>` }));
      if (this.mode === 'forecast' && this.source === 'sim') S.append(el('div', { class: 'section', html: `<h3>Outlook</h3><p class="dim" style="font-size:13px">Shaded areas show where the simulation's ingredients (moisture, instability, lift and shear) favour severe storms ${this.fcHour ? this.fcHour + ' hours from now' : 'now'}. Lines show projected storm tracks.</p>` }));
    }
  }

  stormCard(s, p) {
    const sec = el('div', { class: 'section' });
    const th = threatOf(s);
    const d = p ? haversine(p.lat, p.lon, s.lat, s.lon) : null;
    const thumb = el('canvas', { width: 240, height: 120, style: { width: '100%', imageRendering: 'pixelated', borderRadius: '3px', border: '1px solid #24324f', marginTop: '8px' } });
    try { renderStormThumb(thumb, s); } catch (e) { /* thumbnail optional */ }
    const torP = s.type === 'supercell' && hasResearch('tornadogen') ? `<span>Tornado prob.</span><b>${Math.round(clamp(s.torPot * 30 * s.intensity, 2, 95))}%</b>` : '';
    sec.innerHTML = `<div class="storm-title" style="color:${TYPES[s.type].color === '#ffd54a' ? '#ffd54a' : TYPES[s.type].color}">${esc(TYPES[s.type].label)}</div>
      <div class="cond dim" style="font-weight:600;margin-bottom:6px">${esc(cellName(s))}${s.discovered ? ' · <span class="green">Discovered</span>' : ''}</div>
      <div class="kv">
        <span>Intensity</span><b class="${s.intensity > 0.85 ? 'red' : ''}">${intensityLabel(s)}</b>
        <span>Stage</span><b style="text-transform:capitalize">${s.stage}</b>
        <span>Top</span><b>${fmtAlt(stormTop(s))}</b>
        <span>Moving</span><b>${compass(s.dir)} ${fmtSpeed(s.speed)}</b>
        <span>Threat</span><b class="threat" style="display:flex;align-items:center;gap:5px">${th.label}${/tornado/i.test(th.label) ? ICON.tornado.replace('<svg', '<svg width="16" height="16"') : ''}</b>
        ${s.tornado ? `<span>Tornado</span><b class="red">EF${s.tornado.ef}${s.tornado.trend > 0 ? ' ▲ strengthening' : s.tornado.trend < 0 ? ' ▼ weakening' : ''} · ~${fmtWind(s.tornado.wind ?? TOR_WIND[s.tornado.ef])}</b>` : ''}
        ${torP}
        <span>Location</span><b>${pointInState(s.lat, s.lon) || 'Offshore'}</b>
        ${d != null ? `<span>From you</span><b>${fmtDist(d)} ${compass(bearing(p.lat, p.lon, s.lat, s.lon))}</b>` : ''}
      </div>`;
    sec.append(thumb);
    const row = el('div', { style: { display: 'flex', gap: '6px', marginTop: '10px', flexWrap: 'wrap' } });
    const route = this.interceptOption(s);
    if (this.onTravel) {
      const b = el('button', { class: 'btn primary small' + (route && route.ok ? '' : ' disabled'), html: ICON.target + '<span>Intercept</span>' });
      b.onclick = () => { if (!route || !route.ok) return; audio.ui('click'); this.close(); this.onTravel(route); };
      row.append(b);
    }
    const back = el('button', { class: 'btn small', html: ICON.back + '<span>All storms</span>' });
    back.onclick = () => { this.selected = null; this.buildSide(); this.dirty = true; };
    row.append(back);
    sec.append(row);
    if (route) sec.append(el('div', { class: 'faint', style: { fontSize: '12px', marginTop: '6px' } }, route.msg));
    return sec;
  }

  // Can the player reach this storm along one of their regional highways?
  interceptOption(s) {
    if (TYPES[s.type].noRadar && s.type !== 'fog') return { ok: false, msg: 'Heat waves cover huge areas — no single target to intercept.' };
    let best = null;
    const proj = this.engine.project(s, 1);
    for (const R of REGIONS) {
      const pr = routeProject(R, proj[0], proj[1]);
      if (!best || pr.dist < best.dist) best = { region: R, ...pr };
    }
    if (!best || best.dist > 160) return { ok: false, msg: 'Too far from any STORMFRONT region corridor to intercept.' };
    const unlocked = game.unlocked.includes(best.region.id);
    if (!unlocked) return { ok: false, msg: `Near the ${best.region.name} corridor — unlock that region on the world map first.` };
    const p = this.player && this.player();
    const sameRegion = p && p.region === best.region.id;
    const km = p ? haversine(p.lat, p.lon, ...routePoint(best.region, best.frac)) : 0;
    const cost = sameRegion ? 0 : best.region.travelCost ? Math.round(best.region.travelCost * 0.5) : 0;
    const hours = km / (sameRegion ? 95 : 160);
    return { ok: true, region: best.region.id, frac: best.frac, storm: s.id, km, cost, hours, msg: `${best.region.highway} · ${fmtDist(best.dist)} from the road. ${sameRegion ? 'Drive time' : 'Travel'} ≈ ${Math.max(0.2, hours).toFixed(1)} h${cost ? ` · fuel & lodging $${cost}` : ''}.` };
  }

  select(s) { this.selected = s ? { id: s.id } : null; audio.ui('ping'); this.buildSide(); this.dirty = true; }

  // ---------- view ----------
  zoomScale(z) { return 256 * Math.pow(2, z) / (2 * Math.PI * 6378137); }
  zoomLevel() { return Math.log2(this.view.scale * 2 * Math.PI * 6378137 / 256); }
  focusOn(lat, lon, z) { this.view.cx = mx(lon); this.view.cy = my(lat); this.view.scale = this.zoomScale(z); this.dirty = this.fieldDirty = true; this.requestLive(); }
  zoomBy(f) { this.view.zoomAt(this.view.w / 2, this.view.h / 2, f, this.zoomScale(2.8), this.zoomScale(9.5)); this.dirty = this.fieldDirty = true; this.requestLive(); }
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    this.dpr = dpr;
    this.canvas.width = Math.round(W * dpr); this.canvas.height = Math.round(H * dpr);
    const first = !this.view.w || this.view.w === W;
    this.view.resize(W, H);
    if (first) this.view.fit(-127, 20.5, -65, 51.5, W < 700 ? 0.0 : 0.04);
    this.base = null; this.dirty = this.fieldDirty = true;
  }

  bindInput() {
    const c = this.canvas;
    const ptrs = new Map(); let dragDist = 0, pinch0 = 0;
    c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.offsetX, y: e.offsetY }); dragDist = 0; if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); } });
    c.addEventListener('pointermove', e => {
      const p = ptrs.get(e.pointerId);
      if (!p) { this.hoverAt(e.offsetX, e.offsetY); return; }
      if (ptrs.size === 1) {
        const dx = e.offsetX - p.x, dy = e.offsetY - p.y; dragDist += Math.abs(dx) + Math.abs(dy);
        this.view.cx -= dx / this.view.scale; this.view.cy += dy / this.view.scale;
        this.dirty = true; this.dragging = true; this.fieldDirty = true;
      } else if (ptrs.size === 2) {
        p.x = e.offsetX; p.y = e.offsetY;
        const [a, b] = [...ptrs.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch0 > 0) { this.view.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / pinch0, this.zoomScale(2.8), this.zoomScale(9.5)); this.dirty = this.fieldDirty = true; dragDist += 10; }
        pinch0 = d; return;
      }
      p.x = e.offsetX; p.y = e.offsetY;
    });
    const up = e => {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.delete(e.pointerId); this.dragging = false;
      if (dragDist < 6 && ptrs.size === 0) this.clickAt(e.offsetX, e.offsetY);
      else { this.fieldDirty = true; this.requestLive(); }
    };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', e => { e.preventDefault(); this.view.zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.0015), this.zoomScale(2.8), this.zoomScale(9.5)); this.dirty = this.fieldDirty = true; this.requestLive(); }, { passive: false });
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
  }
  stormAtScreen(x, y) {
    let best = null, bd = 34;
    for (const s of this.engine.systems) {
      const [sx, sy] = this.view.toScreen(s.lat, s.lon);
      const rpx = s.radius / this.view.kmPerPx(s.lat);
      const d = Math.hypot(sx - x, sy - y) - Math.min(rpx * 0.6, 80);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }
  clickAt(x, y) {
    if (this.mode === 'velocity') { const [la, lo] = this.view.toLL(x, y); const site = nearestSite(la, lo); if (site !== this.site && haversine(la, lo, site[2], site[3]) > 30) { this.site = site; this.fieldDirty = this.dirty = true; this.buildSide(); } }
    const s = this.stormAtScreen(x, y);
    if (s) this.select(s); else if (this.selected) { this.selected = null; this.buildSide(); this.dirty = true; }
  }
  hoverAt(x, y) {
    const [la, lo] = this.view.toLL(x, y);
    const s = this.stormAtScreen(x, y);
    const tt = this.tooltip;
    let txt = '';
    if (this.source === 'sim' || s) {
      const st = pointInState(la, lo);
      if (this.source === 'sim' && this.mode !== 'satellite' && this.mode !== 'forecast') {
        const d = this.engine.dbzAt(la, lo);
        txt = `${st || ''}${d.dbz > 7 ? ` · ${Math.round(d.dbz)} dBZ${d.snow ? ' snow' : ''}` : ''}`;
      } else txt = st || '';
      if (s) txt = `<b>${esc(stormTitle(s))}</b><br>${txt}`;
    }
    if (txt) { tt.innerHTML = txt; tt.style.display = 'block'; tt.style.left = (x + 14) + 'px'; tt.style.top = (y + 14) + 'px'; } else tt.style.display = 'none';
    this.canvas.style.cursor = s ? 'pointer' : '';
  }

  // ---------- live data ----------
  requestLive(force) {
    if (this.source === 'sim') return;
    clearTimeout(this._liveTm);
    this._liveTm = setTimeout(() => this.fetchLive(), force ? 0 : 450);
  }
  async fetchLive() {
    const v = this.view, bb = v.bbox();
    const w = Math.min(2048, Math.round(v.w * Math.min(this.dpr, 1.5))), h = Math.min(2048, Math.round(v.h * Math.min(this.dpr, 1.5)));
    const id = (this._liveReq = (this._liveReq || 0) + 1);
    try {
      if (this.mode === 'satellite') {
        const r = await live.satelliteImages(bb, w, h, this.source === 'archive' ? this.archiveDate : null);
        if (id !== this._liveReq) return;
        this.liveSat = r; this.liveErr = null;
      } else if (this.mode === 'forecast') {
        if (this.source === 'live') { this.outlook = await live.spcOutlook(); this.liveErr = null; }
      } else if (this.mode !== 'velocity') {
        const r = this.source === 'archive' ? await live.radarArchiveImage(bb, w, h, this.archiveDate) : await live.radarImage(bb, w, h);
        if (id !== this._liveReq) return;
        this.liveImg = r; this.liveErr = null;
      }
    } catch (e) {
      if (id !== this._liveReq) return;
      this.liveErr = this.mode === 'forecast' ? 'SPC outlook unavailable' : 'Live data unavailable — check your connection';
    }
    this.dirty = true; this.buildStatus();
  }
  async fetchLiveLoop() {
    const v = this.view, bb = v.bbox();
    const w = Math.min(1600, Math.round(v.w)), h = Math.min(1600, Math.round(v.h));
    this.liveFrames = [];
    const mins = [50, 45, 40, 35, 30, 25, 20, 15, 10, 5, 0];
    const res = await Promise.allSettled(mins.map(m => live.radarImage(bb, w, h, m)));
    this.liveFrames = res.filter(r => r.status === 'fulfilled').map(r => r.value);
    if (!this.liveFrames.length) { this.liveErr = 'Live loop unavailable'; this.buildStatus(); }
  }
  async fetchAlerts(force) { try { this.alerts = await live.alerts(); this.alertErr = null; } catch (e) { this.alertErr = 'network'; } this.dirty = true; if (!this.selected) this.buildSide(); }
  async fetchObs() { try { this.obs = await live.observations(); this.obsErr = null; } catch (e) { this.obsErr = 'network'; } this.dirty = true; if (!this.selected) this.buildSide(); }

  // ---------- simulated field rendering ----------
  systemsForField() {
    if (this.source === 'sim' && this.mode !== 'forecast' && this.loopIdx >= 0 && SNAPSHOTS[this.loopIdx]) return SNAPSHOTS[this.loopIdx].systems;
    if (this.mode === 'forecast' && this.fcHour > 0) {
      return this.engine.systems.filter(s => s.age + this.fcHour * 60 < s.life).map(s => {
        const [lat, lon] = this.engine.project(s, this.fcHour);
        const age = s.age + this.fcHour * 60, f = age / s.life;
        const envl = f < 0.22 ? smoothstep(0, 0.22, f) : f < 0.72 ? 1 : 1 - smoothstep(0.72, 1, f);
        return { ...s, lat, lon, age, intensity: s.maxI * (0.08 + 0.92 * envl), tornado: null };
      });
    }
    return this.engine.systems;
  }
  renderField() {
    const v = this.view, dpr = this.dpr;
    const cell = this.dragging ? 5 : (v.w * v.h > 1.4e6 ? 3 : 2);
    const gw = Math.ceil(v.w / cell), gh = Math.ceil(v.h / cell);
    if (!this.fieldCv || this.fieldCv.width !== gw || this.fieldCv.height !== gh) { this.fieldCv = document.createElement('canvas'); this.fieldCv.width = gw; this.fieldCv.height = gh; this.fieldCtx = this.fieldCv.getContext('2d'); }
    const img = this.fieldCtx.createImageData(gw, gh), D = img.data;
    const bb = v.bbox();
    const lonX = new Float32Array(gw), latY = new Float32Array(gh);
    for (let i = 0; i < gw; i++) lonX[i] = lonOf(bb[0] + (i + 0.5) * cell / v.scale);
    for (let j = 0; j < gh; j++) latY[j] = latOf(bb[3] - (j + 0.5) * cell / v.scale);
    const E = this.engine;
    const systems = this.systemsForField();
    if (this.mode === 'satellite') {
      // Simulated infrared: whole-field evaluation at coarser resolution
      const step = this.dragging ? 3 : 2;
      for (let j = 0; j < gh; j += step) for (let i = 0; i < gw; i += step) {
        const save = E.systems; E.systems = systems;
        const c = E.cloudAt(latY[j], lonX[i]);
        E.systems = save;
        const n = texNoise(lonX[i] * 3, latY[j] * 3) * 0.08;
        const k = Math.round(clamp((c + n) * 80, 0, 90) * 2) * 4;
        for (let y = j; y < Math.min(gh, j + step); y++) for (let x = i; x < Math.min(gw, i + step); x++) { const o = (y * gw + x) * 4; D[o] = IR_LUT[k]; D[o + 1] = IR_LUT[k + 1]; D[o + 2] = IR_LUT[k + 2]; D[o + 3] = IR_LUT[k + 3]; }
      }
    } else {
      const dbz = new Float32Array(gw * gh), snow = new Uint8Array(gw * gh), owner = this.mode === 'velocity' ? new Int32Array(gw * gh) : null;
      for (const s of systems) {
        if (TYPES[s.type].noRadar) continue;
        const ext = (s.type === 'squall' ? s.length * 0.62 : s.type === 'supercell' ? s.radius * 4.5 : s.type === 'thunderstorm' ? s.radius * 3 : s.type === 'multicell' ? s.radius * 2 : s.radius * 1.3);
        const [la0, lo0] = offsetLL(s.lat, s.lon, -ext, -ext), [la1, lo1] = offsetLL(s.lat, s.lon, ext, ext);
        const x0 = clamp(Math.floor((mx(lo0) - bb[0]) * v.scale / cell), 0, gw), x1 = clamp(Math.ceil((mx(lo1) - bb[0]) * v.scale / cell), 0, gw);
        const y0 = clamp(Math.floor((bb[3] - my(la1)) * v.scale / cell), 0, gh), y1 = clamp(Math.ceil((bb[3] - my(la0)) * v.scale / cell), 0, gh);
        if (x1 <= x0 || y1 <= y0) continue;
        const sn = Math.sin(s.dir * DEG), cs = Math.cos(s.dir * DEG), kx = 111.2 * Math.cos(s.lat * DEG);
        const isSnow = !!TYPES[s.type].snow;
        for (let j = y0; j < y1; j++) {
          const dyn = (latY[j] - s.lat) * 111.2;
          for (let i = x0; i < x1; i++) {
            const dxe = (lonX[i] - s.lon) * kx;
            const u = dxe * sn + dyn * cs, w = -dxe * cs + dyn * sn;
            const d = E.sysDBZ(s, u, w, dxe, dyn);
            const o = j * gw + i;
            if (d > dbz[o]) { dbz[o] = d; snow[o] = isSnow ? 1 : 0; if (owner) owner[o] = s.id; }
          }
        }
      }
      // radar texture, anchored to the ground so it moves with the map, not the screen:
      //  - ~100 km and ~35 km noise break each echo into clusters, bands and gaps
      //  - ~9 km and ~4 km speckle make it grainy, strongest on the ragged light-rain fringe
      //  - scattered bright pixels give heavier cores their yellow/orange flecks
      const gz = clamp(0.45 + (this.zoomLevel() - 3.5) * 0.25, 0.45, 1); // less pixel grain when zoomed out
      for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
        const o = j * gw + i, d = dbz[o]; if (d <= 3) continue;
        const lo = lonX[i], la = latY[j];
        const cl = (texNoise(lo * 30 + 11, la * 30) - 0.5) + (texNoise(lo * 90 + 3, la * 90 + 5) - 0.5) * 0.8;
        const fine = texNoise(lo * 380, la * 380), grain = texNoise(lo * 900 + 1, la * 900 + 2);
        const fringe = 1 - smoothstep(10, 34, d);
        let nd = d * (0.86 + 0.62 * cl) + ((fine - 0.5) * 8 + (grain - 0.5) * (3 + 7 * fringe)) * gz;
        if (fine > 0.78 && nd > 28) nd += (fine - 0.78) * 40;
        if (snow[o]) nd = Math.min(nd * 0.82, 38); // snow rarely returns above ~35 dBZ
        dbz[o] = Math.max(0, nd);
      }
      if (this.mode === 'velocity') this.colorVelocity(D, dbz, gw, gh, lonX, latY, systems);
      else {
        const fc = this.mode === 'forecast';
        for (let o = 0; o < gw * gh; o++) {
          let d = dbz[o]; if (d < 7) continue;
          d += (texNoise((o % gw) * cell * 0.9 + 7, Math.floor(o / gw) * cell * 0.9) - 0.5) * 3;
          const k = Math.round(clamp(d, 0, 90) * 2) * 4, L = snow[o] ? SNOW_LUT : RAIN_LUT;
          D[o * 4] = L[k]; D[o * 4 + 1] = L[k + 1]; D[o * 4 + 2] = L[k + 2]; D[o * 4 + 3] = L[k + 3] * (fc ? 0.8 : 1);
        }
      }
    }
    this.fieldCtx.putImageData(img, 0, 0);
    this.fieldCell = cell;
    this.fieldKey = v.key();
    void dpr;
  }
  colorVelocity(D, dbz, gw, gh, lonX, latY, systems) {
    const site = this.site || RADAR_SITES[0];
    const E = this.engine;
    const save = E.systems; E.systems = systems;
    const env = E.env(site[2], site[3]);
    const amb = [4 + env.shear * 0.12, 3 + env.shear * 0.08];
    const kx = 111.2 * Math.cos(site[2] * DEG);
    for (let j = 0; j < gh; j++) {
      const dy = (latY[j] - site[2]) * 111.2;
      for (let i = 0; i < gw; i++) {
        const o = j * gw + i;
        const dx = (lonX[i] - site[3]) * kx;
        const r = Math.hypot(dx, dy);
        if (r > 230) continue;
        const d = dbz[o];
        const clear = d < 7;
        if (clear && texNoise(i * 1.7, j * 1.7) < 0.62 - (r < 60 ? 0.2 : 0)) continue;
        let w;
        if (clear) w = amb; else w = this.fastWind(latY[j], lonX[i], amb);
        const vr = (w[0] * dx + w[1] * dy) / (r + 0.01) * 1.944; // knots, positive = away
        const c = velColor(vr + (texNoise(i * 3, j * 3) - 0.5) * 4);
        D[o * 4] = c[0]; D[o * 4 + 1] = c[1]; D[o * 4 + 2] = c[2]; D[o * 4 + 3] = clear ? 120 : 235;
      }
    }
    E.systems = save;
  }
  fastWind(lat, lon, amb) {
    // same physics as engine.windAt but without re-evaluating the environment per pixel
    const E = this.engine;
    const env = E.env; E.env = () => ({ shear: (amb[0] - 4) / 0.12 });
    const w = E.windAt(lat, lon);
    E.env = env;
    return w;
  }

  // ---------- frame ----------
  frame = (ts) => {
    if (this.closed) return;
    this.raf = requestAnimationFrame(this.frame);
    const now = performance.now();
    if (this.engine.time !== this.lastWeatherT && this.loopIdx < 0) {
      if (Math.floor(this.engine.time) !== Math.floor(this.lastWeatherT)) { this.fieldDirty = true; this.dirty = true; }
      this.lastWeatherT = this.engine.time;
    }
    // simulated loop playback
    if (this.playing && this.source === 'sim' && now - (this._loopT || 0) > 380) {
      this._loopT = now;
      this.loopIdx = this.loopIdx < 0 ? 0 : this.loopIdx + 1;
      if (this.loopIdx >= SNAPSHOTS.length) this.loopIdx = 0;
      if (this.loopLabel && SNAPSHOTS[this.loopIdx]) this.loopLabel.textContent = fmtTime(SNAPSHOTS[this.loopIdx].t) + (this.loopIdx === SNAPSHOTS.length - 1 ? ' (now)' : '');
      this.fieldDirty = this.dirty = true;
    }
    if (this.playing && this.source === 'live' && this.liveFrames.length && now - (this._loopT || 0) > 420) {
      this._loopT = now; this.loopIdx = (this.loopIdx + 1) % this.liveFrames.length;
      const f = this.liveFrames[this.loopIdx]; if (this.loopLabel) this.loopLabel.textContent = f.time.toUTCString().slice(17, 22) + ' UTC';
      this.dirty = true;
    }
    if (this.source === 'sim' && now - (this._sideT || 0) > 2000) { this._sideT = now; if (this.selected) { const s = this.engine.get(this.selected.id); if (!s) { this.selected = null; } this.buildSide(); } this.buildStatus(); }
    this.pulse = (ts / 1000);
    if (this.fieldDirty && this.source === 'sim' && (!this._fieldT || now - this._fieldT > (this.dragging ? 60 : 120))) { this._fieldT = now; this.renderField(); this.fieldDirty = false; this.dirty = true; }
    this.draw();
  };

  draw() {
    const c = this.canvas, ctx = c.getContext('2d'), v = this.view, dpr = this.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // base map cached per view
    const key = v.key();
    if (!this.base || this.baseKey !== key) {
      this.base = this.base && this.base.width === c.width ? this.base : document.createElement('canvas');
      this.base.width = c.width; this.base.height = c.height;
      const b = this.base.getContext('2d'); b.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawBaseMap(b, v, { stateW: this.zoomLevel() > 6 ? 1.2 : 0.9 });
      this.baseKey = key;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.base, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // weather layer
    if (this.source === 'sim') {
      if (this.mode === 'forecast') this.drawOutlook(ctx);
      if (this.fieldCv) {
        ctx.imageSmoothingEnabled = this.fieldCell > 2;
        // the field was rendered for a possibly older view: reproject by offset/scale
        ctx.drawImage(this.fieldCv, 0, 0, this.fieldCv.width * this.fieldCell, this.fieldCv.height * this.fieldCell);
        ctx.imageSmoothingEnabled = true;
      }
    } else {
      this.drawLive(ctx);
    }
    this.drawOverlays(ctx);
    this.dirty = false;
  }

  drawLive(ctx) {
    const v = this.view;
    const placed = (img, bb) => { // draw a mercator image fetched for bbox bb into current view
      const x0 = (bb[0] - v.cx) * v.scale + v.w / 2, y0 = (v.cy - bb[3]) * v.scale + v.h / 2;
      const x1 = (bb[2] - v.cx) * v.scale + v.w / 2, y1 = (v.cy - bb[1]) * v.scale + v.h / 2;
      ctx.drawImage(img, x0, y0, x1 - x0, y1 - y0);
    };
    if (this.mode === 'satellite' && this.liveSat) {
      ctx.save(); ctx.globalAlpha = 0.95;
      const split = (mx(-105) - v.cx) * v.scale + v.w / 2;
      if (this.liveSat.west) { ctx.save(); ctx.beginPath(); ctx.rect(0, 0, split, v.h); ctx.clip(); placed(this.liveSat.west, this.liveSat.bbox); ctx.restore(); }
      if (this.liveSat.east) { ctx.save(); ctx.beginPath(); ctx.rect(this.liveSat.west ? split : 0, 0, v.w, v.h); ctx.clip(); placed(this.liveSat.east, this.liveSat.bbox); ctx.restore(); }
      ctx.restore();
      ctx.save(); ctx.globalAlpha = 0.6; drawBaseMap(ctx, v, { ocean: 'rgba(0,0,0,0)', land: 'rgba(0,0,0,0)', lake: 'rgba(0,0,0,0)' }); ctx.restore();
    } else if (this.mode === 'forecast' && this.outlook) {
      const col = { TSTM: '#76c776', MRGL: '#3d8f3d', SLGT: '#e6e64a', ENH: '#f0a830', MDT: '#e5462f', HIGH: '#e040e0' };
      for (const f of this.outlook.features) {
        const k = f.properties && (f.properties.LABEL || f.properties.label); if (!col[k]) continue;
        ctx.fillStyle = col[k]; ctx.globalAlpha = 0.42; this.geoPath(ctx, f.geometry); ctx.fill(); ctx.globalAlpha = 0.9; ctx.strokeStyle = col[k]; ctx.lineWidth = 1.5; ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (this.mode === 'velocity') {
      ctx.fillStyle = 'rgba(200,210,230,0.8)'; ctx.font = '600 15px Barlow Condensed'; ctx.textAlign = 'center';
      ctx.fillText('No national live velocity mosaic exists — velocity is scanned per radar site.', v.w / 2, v.h / 2);
      ctx.fillText('Switch to Simulated to use velocity mode.', v.w / 2, v.h / 2 + 20);
    } else {
      const fr = this.playing && this.liveFrames.length && this.loopIdx >= 0 ? this.liveFrames[this.loopIdx] : this.liveImg;
      if (fr) placed(fr.img, fr.bbox);
    }
    if (this.source === 'live' && this.alerts && this.mode !== 'forecast') {
      for (const a of this.alerts.list) { ctx.strokeStyle = alertColor(a.event); ctx.lineWidth = a.event === 'Tornado Warning' ? 2.2 : 1.4; this.geoPath(ctx, a.geom); ctx.stroke(); }
    }
    if (!this.liveImg && !this.liveSat && !this.outlook && this.mode !== 'velocity') {
      ctx.fillStyle = 'rgba(200,210,230,0.85)'; ctx.font = '600 16px Barlow Condensed'; ctx.textAlign = 'center';
      ctx.fillText(this.liveErr ? this.liveErr : 'Fetching real-world data…', v.w / 2, v.h / 2);
      if (this.liveErr) ctx.fillText('The simulated radar keeps working offline.', v.w / 2, v.h / 2 + 20);
    }
  }
  geoPath(ctx, g) {
    const v = this.view;
    const ring = r => { r.forEach(([lo, la], i) => { const [x, y] = v.toScreen(la, lo); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath(); };
    ctx.beginPath();
    if (g.type === 'Polygon') g.coordinates.forEach(ring);
    else if (g.type === 'MultiPolygon') g.coordinates.forEach(p => p.forEach(ring));
  }

  drawOutlook(ctx) {
    const v = this.view;
    const t = game.time + this.fcHour * 60;
    const k = `${t}:${v.key()}`;
    if (this._outKey !== k) {
      this._outKey = k;
      const gw = 120, gh = Math.round(120 * v.h / v.w);
      const small = document.createElement('canvas'); small.width = gw; small.height = gh;
      const sx = small.getContext('2d'), img = sx.createImageData(gw, gh);
      const E = this.engine;
      const frontsSave = E.fronts.map(f => f.lon);
      E.fronts.forEach(f => f.lon += f.spd * this.fcHour);
      for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
        const [la, lo] = v.toLL((i + 0.5) * v.w / gw, (j + 0.5) * v.h / gh);
        if (la < 24 || la > 50 || lo < -126 || lo > -66 || !isLand(la, lo)) continue;
        const e = E.env(la, lo, t);
        const risk = clamp(e.scp * 0.22 + e.stp * 0.28 + (e.cape > 400 && e.lift > 0.3 ? 0.12 : 0), 0, 1.2);
        img.data[(j * gw + i) * 4 + 3] = Math.round(risk * 200);
      }
      E.fronts.forEach((f, i) => f.lon = frontsSave[i]);
      sx.putImageData(img, 0, 0);
      // upscale smoothly, then posterise into outlook categories for smooth contours
      const big = document.createElement('canvas'); big.width = Math.round(v.w / 3); big.height = Math.round(v.h / 3);
      const bx = big.getContext('2d'); bx.imageSmoothingEnabled = true; bx.filter = 'blur(2px)'; bx.drawImage(small, 0, 0, big.width, big.height); bx.filter = 'none';
      const bd = bx.getImageData(0, 0, big.width, big.height), D = bd.data;
      const th = [0.1, 0.2, 0.32, 0.48, 0.68, 0.9];
      for (let o = 0; o < D.length; o += 4) {
        const a = D[o + 3] / 200; let cat = -1;
        for (let q = 0; q < th.length; q++) if (a >= th[q]) cat = q;
        if (cat < 0) { D[o + 3] = 0; continue; }
        const c = rgb(RISK[cat].col); D[o] = c[0]; D[o + 1] = c[1]; D[o + 2] = c[2]; D[o + 3] = 255 * RISK[cat].a;
      }
      bx.putImageData(bd, 0, 0);
      this._outCv = big;
    }
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this._outCv, 0, 0, v.w, v.h);
  }

  drawOverlays(ctx) {
    const v = this.view, z = this.zoomLevel();
    const E = this.engine;
    const sim = this.source === 'sim';
    // regional corridors
    for (const R of REGIONS) {
      const unl = game.unlocked.includes(R.id);
      ctx.beginPath();
      R.route.forEach(([la, lo], i) => { const [x, y] = v.toScreen(la, lo); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.setLineDash(unl ? [] : [4, 4]); ctx.lineWidth = unl ? 1.6 : 1.1; ctx.strokeStyle = unl ? 'rgba(90,160,240,0.6)' : 'rgba(150,160,180,0.3)'; ctx.stroke(); ctx.setLineDash([]);
      if (z > 4.6) { const [la, lo] = R.route[0]; const [x, y] = v.toScreen(la, lo); ctx.font = '700 11px Barlow Condensed'; ctx.fillStyle = unl ? 'rgba(120,190,255,0.95)' : 'rgba(150,160,180,0.7)'; ctx.textAlign = 'left'; ctx.fillText(R.highway, x + 6, y - 6); }
    }
    // tornado paths: a glowing red line along the damage track, ending in a ring at the
    // tornado (active) or where it lifted (past tracks, dimmer)
    if (sim || this.source === 'live') for (const k of E.tracks) {
      if (!k.pts.length) continue;
      const live = !k.t1, pts = k.pts.map(([la, lo, ef]) => [...v.toScreen(la, lo), ef ?? k.ef]);
      const age = live ? 0 : clamp((E.time - k.t1) / 240, 0, 1);
      const a = live ? 1 : 0.75 - age * 0.4;
      const kpx = 1 / v.kmPerPx(pts.length ? k.pts[0][0] : 35);
      ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      if (pts.length > 1) {
        const path = () => { ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); };
        ctx.globalCompositeOperation = 'lighter';
        path(); ctx.strokeStyle = `rgba(255,40,30,${0.16 * a})`; ctx.lineWidth = 12; ctx.stroke();
        path(); ctx.strokeStyle = `rgba(255,50,40,${0.3 * a})`; ctx.lineWidth = 6; ctx.stroke();
        ctx.globalCompositeOperation = 'source-over';
        // core line, thicker where the tornado was stronger
        for (let i = 1; i < pts.length; i++) {
          const ef = pts[i][2];
          ctx.strokeStyle = `rgba(255,${70 - ef * 8},${55 - ef * 8},${0.95 * a})`; ctx.lineWidth = 1.6 + ef * 0.5 + Math.min(3, (k.w || 0.2) * kpx * 0.5);
          ctx.beginPath(); ctx.moveTo(pts[i - 1][0], pts[i - 1][1]); ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke();
        }
      }
      // ring at the head of the path
      let [hx, hy] = pts[pts.length - 1];
      const sys = live && E.systems.find(s => s.tornado && s.tornado.trackId === k.id);
      if (sys) [hx, hy] = v.toScreen(sys.tornado.lat, sys.tornado.lon);
      const T = sys && sys.tornado;
      const rr = Math.max(live ? 12 : 6, (T ? T.width : k.w || 0.2) * kpx * 0.5 + (live ? 8 : 3));
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(hx, hy, 0, hx, hy, rr * 2.2);
      g.addColorStop(0, `rgba(255,60,40,${0.45 * a})`); g.addColorStop(0.5, `rgba(255,30,20,${0.18 * a})`); g.addColorStop(1, 'rgba(255,20,10,0)');
      ctx.fillStyle = g; ctx.fillRect(hx - rr * 2.2, hy - rr * 2.2, rr * 4.4, rr * 4.4);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = `rgba(255,40,30,${live ? 0.18 : 0.1})`; ctx.beginPath(); ctx.arc(hx, hy, rr, 0, TAU_R); ctx.fill();
      ctx.strokeStyle = `rgba(255,70,55,${a})`; ctx.lineWidth = live ? 2.6 : 1.6;
      ctx.beginPath(); ctx.arc(hx, hy, rr, 0, TAU_R); ctx.stroke();
      if (live) {
        const pr = rr + 3 + ((this.pulse * 14) % 10); // expanding pulse
        ctx.strokeStyle = `rgba(255,80,60,${0.6 * (1 - ((this.pulse * 14) % 10) / 10)})`; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(hx, hy, pr, 0, TAU_R); ctx.stroke();
        ctx.fillStyle = '#ff3a2a'; ctx.beginPath(); ctx.arc(hx, hy, 2.2, 0, TAU_R); ctx.fill();
      }
      if (z > 5.2 || (live && z > 3.6)) {
        ctx.font = '700 11px Barlow Condensed'; ctx.textAlign = 'left'; ctx.fillStyle = `rgba(255,140,120,${a})`;
        const lenKm = k.pts.reduce((acc, q, i) => i ? acc + haversine(k.pts[i - 1][0], k.pts[i - 1][1], q[0], q[1]) : 0, 0);
        const lbl = live && T ? `TORNADO EF${T.ef}${T.trend > 0 ? ' ▲' : T.trend < 0 ? ' ▼' : ''} · ${fmtDist(lenKm)} path` : `EF${k.ef} path · ${fmtDist(lenKm)}`;
        if (live) { ctx.font = '800 12px Barlow Condensed'; ctx.fillStyle = '#ff6a5a'; }
        ctx.fillText(lbl, hx + rr + 6, hy + 4);
      }
      ctx.restore();
    }
    // lightning
    if (sim && this.mode === 'reflectivity' && z > 4.6) {
      for (const st of E.strikes) {
        const age = E.time - st.t; if (age > 12) continue;
        const [x, y] = v.toScreen(st.lat, st.lon); if (x < -5 || y < -5 || x > v.w + 5 || y > v.h + 5) continue;
        const a = 1 - age / 12;
        ctx.strokeStyle = `rgba(255,${st.cg ? 255 : 230},${st.cg ? 255 : 120},${a})`; ctx.lineWidth = 1.2;
        const s = st.cg ? 3.5 : 2.5; ctx.beginPath(); ctx.moveTo(x - s, y); ctx.lineTo(x + s, y); ctx.moveTo(x, y - s); ctx.lineTo(x, y + s); ctx.stroke();
      }
    }
    // fog & heat areas (no radar return) drawn as hatched outlines
    if (sim) for (const s of E.systems) {
      if (!TYPES[s.type].noRadar) continue;
      const [x, y] = v.toScreen(s.lat, s.lon); const rp = s.radius / v.kmPerPx(s.lat);
      if (x + rp < 0 || y + rp < 0 || x - rp > v.w || y - rp > v.h) continue;
      ctx.save(); ctx.beginPath(); ctx.arc(x, y, rp, 0, Math.PI * 2); ctx.clip();
      ctx.strokeStyle = s.type === 'heat' ? 'rgba(255,120,60,0.22)' : 'rgba(200,210,225,0.2)'; ctx.lineWidth = 1;
      for (let d = -rp * 2; d < rp * 2; d += 7) { ctx.beginPath(); ctx.moveTo(x + d - rp, y - rp); ctx.lineTo(x + d + rp, y + rp); ctx.stroke(); }
      ctx.restore();
      ctx.beginPath(); ctx.arc(x, y, rp, 0, Math.PI * 2); ctx.strokeStyle = s.type === 'heat' ? 'rgba(255,120,60,0.55)' : 'rgba(200,210,225,0.5)'; ctx.setLineDash([3, 4]); ctx.stroke(); ctx.setLineDash([]);
      if (z > 3.6) { ctx.font = '700 12px Barlow Condensed'; ctx.fillStyle = s.type === 'heat' ? '#ff9a6a' : '#c9d3e6'; ctx.textAlign = 'center'; ctx.fillText(TYPES[s.type].label.toUpperCase(), x, y); }
    }
    // simulated warning polygons
    if (z > 4.2 && (sim ? this.mode !== 'satellite' : true)) for (const s of E.systems) {
      if (s.type !== 'supercell' || s.intensity < 0.72) continue;
      const tor = !!s.tornado;
      const pts = [[-0.3, -0.9], [-0.3, 0.6], [2.4, 1.1], [2.6, -1.3]].map(([u, w]) => E.frameToLL(s, u * s.radius * 1.4, w * s.radius * 1.2));
      ctx.beginPath(); pts.forEach(([la, lo], i) => { const [x, y] = v.toScreen(la, lo); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath();
      ctx.strokeStyle = tor ? 'rgba(255,40,40,0.95)' : 'rgba(255,220,40,0.85)'; ctx.lineWidth = tor ? 2.2 : 1.5;
      if (!sim) ctx.setLineDash([5, 4]);
      ctx.stroke(); ctx.setLineDash([]);
    }
    // forecast tracks / cones
    if (this.mode === 'forecast' && sim) for (const s of E.systems) {
      if (TYPES[s.type].noRadar || s.intensity < 0.3) continue;
      const hrs = s.type === 'hurricane' || s.type === 'tropical' ? 72 : Math.min(6, (s.life - s.age) / 60);
      if (hrs <= 0.3) continue;
      const pts = []; for (let h = 0; h <= hrs; h += hrs > 12 ? 6 : 1) pts.push(E.project(s, h));
      if (s.type === 'hurricane' || s.type === 'tropical') {
        // cone of uncertainty
        ctx.beginPath();
        const L = [], Rr = [];
        pts.forEach(([la, lo], i) => { const w = 30 + i * 45; const a = s.dir * DEG; const [l1, o1] = offsetLL(la, lo, -Math.cos(a) * w, Math.sin(a) * w); const [l2, o2] = offsetLL(la, lo, Math.cos(a) * w, -Math.sin(a) * w); L.push(v.toScreen(l1, o1)); Rr.push(v.toScreen(l2, o2)); });
        [...L, ...Rr.reverse()].forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath();
        ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1; ctx.stroke();
      }
      ctx.beginPath(); pts.forEach(([la, lo], i) => { const [x, y] = v.toScreen(la, lo); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.4; ctx.setLineDash([4, 3]); ctx.stroke(); ctx.setLineDash([]);
      pts.forEach(([la, lo], i) => { if (!i) return; const [x, y] = v.toScreen(la, lo); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 2.2, 0, 7); ctx.fill(); });
    }
    // country / sea labels, then cities: name to the left of a small dot, blue-grey text
    ctx.textAlign = 'center';
    for (const [name, la, lo, rank, kind] of MAP_LABELS) {
      if (z < 2.6 + rank * 0.8 || z > 6.4) continue;
      const [x, y] = v.toScreen(la, lo); if (x < -80 || y < -20 || x > v.w + 80 || y > v.h + 20) continue;
      ctx.font = kind === 'sea' ? 'italic 500 12px Barlow, sans-serif' : '600 12px Barlow, sans-serif';
      ctx.fillStyle = kind === 'sea' ? 'rgba(120,140,160,0.75)' : 'rgba(150,170,196,0.92)';
      ctx.fillText(kind === 'sea' ? name : name.split('').join('\u200A'), x, y);
    }
    ctx.textAlign = 'right';
    for (const [name, la, lo, rank] of CITIES) {
      if (rank > 1 && z < 4.1 + (rank - 2) * 0.9) continue;
      const [x, y] = v.toScreen(la, lo); if (x < -10 || y < -20 || x > v.w + 120 || y > v.h + 20) continue;
      ctx.fillStyle = 'rgba(150,166,190,0.9)'; ctx.beginPath(); ctx.arc(x, y, 1.6, 0, 7); ctx.fill();
      ctx.font = `600 ${rank === 1 ? 13 : 12}px Barlow, sans-serif`;
      ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillText(name, x - 3, y + 5);
      ctx.fillStyle = 'rgba(170,186,206,0.96)'; ctx.fillText(name, x - 4, y + 4);
    }
    ctx.textAlign = 'left';
    // live observation labels
    if (this.source === 'live' && this.obs && z > 3.8) {
      ctx.font = '700 12px Barlow Condensed';
      for (const o of this.obs.list) { if (o.lat == null || o.tempF == null) continue; const [x, y] = v.toScreen(o.lat, o.lon); ctx.fillStyle = 'rgba(10,20,40,0.85)'; ctx.fillRect(x - 15, y - 22, 30, 14); ctx.fillStyle = '#ffd77a'; ctx.textAlign = 'center'; ctx.fillText(fmtTemp(o.tempF), x, y - 11); }
      ctx.textAlign = 'left';
    }
    // velocity site ring
    if (this.mode === 'velocity' && sim && this.site) {
      const s = this.site; const [x, y] = v.toScreen(s[2], s[3]); const rp = 230 / v.kmPerPx(s[2]);
      ctx.strokeStyle = 'rgba(150,170,210,0.5)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, rp, 0, 7); ctx.stroke();
      ctx.fillStyle = '#e9eefb'; ctx.beginPath(); ctx.arc(x, y, 3.5, 0, 7); ctx.fill();
      ctx.font = '700 13px Barlow Condensed'; ctx.fillText(s[0], x + 6, y - 6);
    }
    // storm markers
    for (const s of E.systems) {
      if (TYPES[s.type].noRadar) continue;
      const [x, y] = v.toScreen(s.lat, s.lon);
      if (x < -40 || y < -40 || x > v.w + 40 || y > v.h + 40) continue;
      const sel = this.selected && this.selected.id === s.id;
      if (!sim) { // gameplay storms as outlines over real data
        const rp = Math.max(8, s.radius / v.kmPerPx(s.lat) * 0.8);
        ctx.strokeStyle = 'rgba(255,210,110,0.8)'; ctx.setLineDash([3, 3]); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(x, y, rp, 0, 7); ctx.stroke(); ctx.setLineDash([]);
        if (z > 4) { ctx.font = '700 11px Barlow Condensed'; ctx.fillStyle = '#ffd77a'; ctx.fillText('SIM ' + cellName(s), x + rp * 0.75, y - rp * 0.75); }
      }
      if (s.type === 'hurricane' || s.type === 'tropical') {
        ctx.save(); ctx.translate(x, y); ctx.rotate(-this.pulse * 0.6);
        ctx.strokeStyle = s.type === 'hurricane' ? '#ff5bd8' : '#3ad7ff'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(0, 0, 6, 0, 7); ctx.stroke();
        for (const a of [0, Math.PI]) { ctx.beginPath(); ctx.arc(0, 0, 11, a, a + 1.4); ctx.stroke(); }
        ctx.restore();
        if (z > 3.2) { ctx.font = '700 13px Barlow Condensed'; ctx.fillStyle = '#fff'; ctx.fillText((s.type === 'hurricane' ? `${s.cat} · ` : 'TS · ') + s.name.toUpperCase(), x + 15, y + 4); }
      }
      if (s.type === 'supercell' && hasResearch('structure2') && z > 5.5 && sim) {
        const [ma, mo] = E.frameToLL(s, -0.35 * s.radius, -0.32 * s.radius); const [hx, hy] = v.toScreen(ma, mo);
        ctx.strokeStyle = '#ffeb3b'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(hx, hy, 6, 0, 7); ctx.stroke();
      }
      if (s.discovered && z > 4.5) { ctx.strokeStyle = 'rgba(80,220,140,0.8)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.stroke(); }
      if (sel) {
        const rp = Math.max(14, Math.min(120, (s.type === 'squall' ? s.length / 2 : s.radius * 1.2) / v.kmPerPx(s.lat)));
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.lineDashOffset = -this.pulse * 12;
        ctx.beginPath(); ctx.arc(x, y, rp, 0, 7); ctx.stroke(); ctx.setLineDash([]);
        // projected path: line with a ring every 30 minutes for the next two hours
        ctx.beginPath(); ctx.moveTo(x, y);
        const marks = [];
        for (let h = 0.5; h <= 2.01; h += 0.5) { const [la, lo] = E.project(s, h); const q = v.toScreen(la, lo); ctx.lineTo(q[0], q[1]); marks.push(q); }
        ctx.strokeStyle = 'rgba(255,90,70,0.9)'; ctx.lineWidth = 2; ctx.stroke();
        for (const [mx2, my2] of marks) { ctx.beginPath(); ctx.arc(mx2, my2, 4.5, 0, 7); ctx.fillStyle = 'rgba(20,10,10,0.6)'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6; ctx.stroke(); }
        // motion vector
        const [la2, lo2] = E.project(s, 1); const [x2, y2] = v.toScreen(la2, lo2);
        ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x2, y2); ctx.stroke();
        const a = Math.atan2(y2 - y, x2 - x); ctx.beginPath(); ctx.moveTo(x2, y2); ctx.lineTo(x2 - 8 * Math.cos(a - 0.4), y2 - 8 * Math.sin(a - 0.4)); ctx.lineTo(x2 - 8 * Math.cos(a + 0.4), y2 - 8 * Math.sin(a + 0.4)); ctx.closePath(); ctx.fillStyle = '#fff'; ctx.fill();
      }
    }
    // HQ and player
    const hq = REGION.plains; const hqLL = routePoint(hq, hq.hq);
    const [hx, hy] = v.toScreen(hqLL[0], hqLL[1]);
    ctx.fillStyle = '#f4c34a'; star(ctx, hx, hy, 6.5); ctx.strokeStyle = '#1a1205'; ctx.lineWidth = 1; ctx.stroke();
    if (z > 4.4) { ctx.font = '700 12px Barlow Condensed'; ctx.fillStyle = '#f4c34a'; ctx.textAlign = 'center'; ctx.fillText('STORMFRONT HQ', hx, hy + 18); ctx.textAlign = 'left'; }
    const p = this.player && this.player();
    if (p) {
      const [px, py] = v.toScreen(p.lat, p.lon);
      const pr = 9 + 3 * Math.sin(this.pulse * 3);
      ctx.strokeStyle = 'rgba(90,160,255,0.5)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(px, py, pr + 5, 0, 7); ctx.stroke();
      ctx.fillStyle = '#1d4fb8'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(px, py, 7, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(px, py, 2.5, 0, 7); ctx.fill();
      if (z > 4 && Math.hypot(px - hx, py - hy) > 26) { ctx.font = '700 12px Barlow Condensed'; ctx.fillStyle = '#cfe0ff'; ctx.fillText('YOU', px + 11, py + 4); }
    }
  }

  close() {
    if (this.closed) return; this.closed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this._onResize);
    this.root.remove();
    const i = stack.indexOf(this.handle); if (i >= 0) stack.splice(i, 1);
    openInstance = null;
    this.onClose && this.onClose();
  }
}

function colorAt(stops, v) {
  let a = stops[0], b = stops[stops.length - 1];
  if (v <= a[0]) return a[1]; if (v >= b[0]) return b[1];
  for (let k = 0; k < stops.length - 1; k++) if (v >= stops[k][0] && v <= stops[k + 1][0]) { a = stops[k]; b = stops[k + 1]; break; }
  const t = (v - a[0]) / (b[0] - a[0]), A = rgb(a[1]), B = rgb(b[1]);
  return `rgb(${Math.round(lerp(A[0], B[0], t))},${Math.round(lerp(A[1], B[1], t))},${Math.round(lerp(A[2], B[2], t))})`;
}
function alertColor(ev) { return ev === 'Tornado Warning' ? '#ff2a2a' : ev === 'Severe Thunderstorm Warning' ? '#ffd02a' : ev === 'Flash Flood Warning' ? '#3aff6a' : ev.includes('Hurricane') ? '#ff3ad8' : ev.includes('Tropical') ? '#3ad7ff' : '#b0d8ff'; }
function star(ctx, x, y, r) { ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.closePath(); ctx.fill(); }
function toLocalInput(d) { return d.toISOString().slice(0, 16); }
export { colorAt, RAIN_LUT, gameDate };
