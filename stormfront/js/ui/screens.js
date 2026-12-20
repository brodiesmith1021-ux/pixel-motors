// Overlay screens: pause, settings, contracts, world map, dealership, customisation,
// research lab, office (career), weather archive and the forecast desk.
import { el, esc, fmtMoney, fmtNum, clamp, haversine } from '../core/util.js';
import { game, bus, settings, saveSettings, saveGame, deleteSave, addMoney, addRep, unlockAch, reqMet, reqText, hasResearch, ownsVehicle, activeVehicle, newVehicleRecord, garageLevel, fmtDate, fmtTime, fmtDist, fmtDur, fmtSpeed, fmtWind, fmtTemp } from '../core/state.js';
import { openScreen, modal, toast, statRow, stack } from './ui.js';
import { ICON } from './icons.js';
import { audio } from '../audio/audio.js';
import { REGIONS, REGION } from '../data/regions.js';
import { VEHICLES, VEHICLE, PAINTS, LIVERIES, WHEELS, ROOF, UPGRADES, vehicleStats } from '../data/vehicles.js';
import { EQUIPMENT, EQUIP, RESEARCH, GARAGE_LEVELS, ACHIEVEMENTS, LEVEL_PERKS, levelXp } from '../data/progression.js';
import { refreshBoard, acceptContract, abandonContract, timeLeft, CONTRACT_ICONS, boardSize } from '../systems/missions.js';
import { FC_MODES, issueForecast } from '../systems/research.js';
import { vehiclePreview, vehicleHero } from '../render/vehicles.js';
// Large preview: the 3/4 hero art when the model has it, else the side view at 2x.
const bigPreview = (rec, h = 168) => {
  const hero = vehicleHero(rec);
  if (!hero) { const c = vehiclePreview(rec, 2); c.style.maxWidth = '92%'; return c; }
  const k = Math.max(1, Math.min(3, Math.floor(h / hero.height * 2) / 2));
  Object.assign(hero.style, { width: `${hero.width * k}px`, height: `${hero.height * k}px`, maxWidth: '92%', maxHeight: `${h}px`, objectFit: 'contain', imageRendering: 'pixelated' });
  return hero;
};
import { View, drawBaseMap } from '../radar/geo.js';
import { routePoint, routeLenKm } from '../world/route.js';
import { TYPES, stormTitle } from '../weather/engine.js';
import { HISTORIC_EVENTS } from '../weather/live.js';
import { CITIES } from '../data/regions.js';
import { drawTerrainMap, drawCycloneSwirl, regionPicture } from './worldmap-art.js';
import { rt } from '../core/runtime.js';

const ico = (n, s = 18) => (ICON[n] || '').replace('<svg', `<svg width="${s}" height="${s}"`);
const tabs = (names, on, cb) => {
  const t = el('div', { class: 'tabs' });
  names.forEach(([id, label]) => { const b = el('button', { class: 'tab' + (id === on ? ' on' : '') }, label); b.onclick = () => { audio.ui('click'); t.querySelectorAll('.tab').forEach(x => x.classList.remove('on')); b.classList.add('on'); cb(id); }; t.append(b); });
  return t;
};
const scrollCol = (style = {}) => el('div', { class: 'col scroll', style: { overflowY: 'auto', ...style } });

// ------------------------------------------------------------------ pause
export function openPause({ onQuit, onSettings } = {}) {
  const m = modal({
    title: 'Paused', body: `<div class="kv"><span>Date</span><span>${fmtDate()} · ${fmtTime()}</span><span>Money</span><span>${fmtMoney(game.money)}</span><span>Reputation</span><span>${fmtNum(game.rep)}</span><span>Level</span><span>${game.level}</span></div>`,
    buttons: [
      { label: 'Resume', cls: 'primary' },
      { label: 'Settings', onClick: () => { setTimeout(() => openSettings(), 0); } },
      { label: 'Weather Archive', onClick: () => { setTimeout(() => openArchive(), 0); } },
      { label: 'Save', keep: true, onClick: () => { toast(saveGame() ? 'Game saved.' : 'Save failed (storage full?)', 'green'); } },
      { label: 'Save & quit to menu', cls: 'danger', onClick: () => { saveGame(); onQuit && onQuit(); } },
    ],
  });
  void onSettings;
  return m;
}

// ------------------------------------------------------------------ settings
export function openSettings() {
  const sc = openScreen({ title: 'Settings', icon: 'settings' });
  const col = scrollCol({ maxWidth: '720px', margin: '0 auto', width: '100%' });
  const slider = (key, label) => {
    const row = el('div', { class: 'statrow', style: { gridTemplateColumns: '150px 1fr 44px' } }, el('span', {}, label));
    const inp = el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: settings[key] });
    const b = el('b', {}, Math.round(settings[key] * 100));
    inp.oninput = () => { settings[key] = +inp.value; b.textContent = Math.round(settings[key] * 100); audio.applyVolumes(); saveSettings(); };
    row.append(inp, b); return row;
  };
  const choice = (key, label, opts) => {
    const row = el('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } }, el('span', { class: 'dim', style: { width: '150px', fontFamily: 'var(--cond)', letterSpacing: '.06em', textTransform: 'uppercase', fontWeight: 600, fontSize: '13px' } }, label));
    for (const [v, t] of opts) { const o = el('div', { class: 'opt' + (settings[key] === v ? ' on' : '') }, t); o.onclick = () => { settings[key] = v; saveSettings(); row.querySelectorAll('.opt').forEach(x => x.classList.remove('on')); o.classList.add('on'); audio.ui('click'); }; row.append(o); }
    return row;
  };
  col.append(
    el('div', { class: 'section col' }, el('h3', {}, 'Audio'), slider('master', 'Master'), slider('sfx', 'Effects'), slider('ambience', 'Weather & ambience'), slider('engine', 'Engines')),
    el('div', { class: 'section col' }, el('h3', {}, 'Gameplay'),
      choice('units', 'Units', [['imperial', 'Imperial (mph, °F)'], ['metric', 'Metric (km/h, °C)']]),
      choice('timeScale', 'Clock speed', [[0.5, 'Slow'], [1, 'Normal'], [2, 'Fast']]),
      choice('shake', 'Screen shake', [[true, 'On'], [false, 'Off']]),
      choice('touch', 'Touch controls', [['auto', 'Auto'], ['on', 'Always'], ['off', 'Never']])),
    el('div', { class: 'section col' }, el('h3', {}, 'Graphics'),
      choice('sceneArt', 'Scene art', [['painted', 'Painted backdrops'], ['drawn', 'Drawn scenes (animated weather)']]),
      el('p', { class: 'dim', style: { fontSize: '13px' } }, 'Painted backdrops use your reference pictures for the lobby, the garage and the sky behind the road. Drawn scenes are pixel art that changes with the weather and time of day, with a walkable garage. Takes effect when you next enter a scene.')),
    el('div', { class: 'section col' }, el('h3', {}, 'Radar data'),
      choice('liveData', 'Live data', [[true, 'Allow live sources'], [false, 'Simulation only']]),
      el('p', { class: 'dim', style: { fontSize: '13px' } }, 'With live sources allowed, the national radar can show real NEXRAD reflectivity (Iowa Environmental Mesonet), GOES infrared satellite (NASA GIBS), National Weather Service alerts and observations, and the SPC Day 1 outlook. Live and archived imagery is always labelled; the simulated weather you chase is always labelled SIM.')),
    el('div', { class: 'section col' }, el('h3', {}, 'Save data'),
      el('p', { class: 'dim', style: { fontSize: '13px' } }, 'Progress saves automatically every 30 seconds and when you enter the garage.'),
      (() => { const b = el('button', { class: 'btn danger small', style: { alignSelf: 'flex-start' } }, 'Delete save and start over'); b.onclick = () => modal({ title: 'Delete save?', body: 'This permanently erases your career, vehicles and archive.', buttons: [{ label: 'Cancel' }, { label: 'Delete', cls: 'danger', onClick: () => { deleteSave(); location.reload(); } }] }); return b; })()),
  );
  sc.body.append(col);
  return sc;
}

// ------------------------------------------------------------------ contracts
export function openContracts() {
  refreshBoard();
  const sc = openScreen({ title: 'Contracts', icon: 'contract' });
  let tab = game.contracts.active.length ? 'active' : 'board', sel = null;
  const left = scrollCol({ width: 'min(460px, 46%)' }), right = scrollCol({ flex: 1 });
  const head = tabs([['board', 'Available'], ['active', 'Active']], tab, t => { tab = t; sel = null; draw(); });
  sc.head.insertBefore(head, sc.head.lastChild);
  const draw = () => {
    left.innerHTML = '';
    const list = tab === 'board' ? game.contracts.board : game.contracts.active;
    if (!list.length) left.append(el('div', { class: 'empty' }, tab === 'board' ? 'No contracts left today. New work arrives tomorrow.' : 'No active contracts.'));
    if (!sel || !list.includes(sel)) sel = list[0] || null;
    for (const c of list) {
      const it = el('div', { class: 'item' + (c === sel ? ' on' : '') });
      it.innerHTML = `<div style="width:38px;height:38px;display:flex;align-items:center;justify-content:center;background:#0c1428;border:1px solid var(--line);border-radius:3px;color:${c.elite ? 'var(--gold)' : 'var(--blue-2)'}">${ico(CONTRACT_ICONS[c.kind] || 'contract', 22)}</div>
        <div class="grow"><div class="t">${esc(c.title)}</div><div class="s">${esc(c.client)} · ${REGION[c.region].short} · ${'★'.repeat(c.diff)}</div></div><div class="price" style="font-size:18px">${fmtMoney(c.reward.money)}</div>`;
      it.onclick = () => { sel = c; audio.ui('click'); draw(); };
      left.append(it);
    }
    right.innerHTML = '';
    if (!sel) return;
    const c = sel;
    const stages = c.stages.map((s, i) => `<div style="display:flex;gap:8px;align-items:center;margin:4px 0;${i < c.stage ? 'color:var(--green)' : i === c.stage ? '' : 'color:var(--faint)'}">${i < c.stage ? ico('check', 16) : `<span style="width:16px;text-align:center">${i + 1}</span>`}<span>${esc(s.text)}${s.need > 1 ? ` (${s.have}/${s.need})` : ''}</span></div>`).join('');
    const box = el('div', { class: 'section col' });
    box.innerHTML = `<h3 style="font-size:22px">${esc(c.title)}</h3><div class="dim">${esc(c.client)}</div><p>${esc(c.desc || '')}</p>
      <div class="kv"><span>Region</span><span>${REGION[c.region].name}${game.unlocked.includes(c.region) ? '' : ' <span class="red">(locked)</span>'}</span><span>Difficulty</span><span>${'★'.repeat(c.diff)}${'☆'.repeat(5 - c.diff)}</span><span>Deadline</span><span>${timeLeft(c)}</span>
      <span>Reward</span><span><b class="gold">${fmtMoney(c.reward.money)}</b> · ${c.reward.rep} rep · ${c.reward.rp} RP · ${c.reward.xp} XP</span></div>
      <div class="section" style="background:#0a1122"><h3>Objectives</h3>${stages}</div>`;
    const btns = el('div', { style: { display: 'flex', gap: '8px' } });
    if (tab === 'board') { const b = el('button', { class: 'btn primary' }, 'Accept contract'); b.onclick = () => { if (acceptContract(c.id)) { toast(`Accepted: ${c.title}`, 'blue'); tab = 'active'; sel = c; head.querySelectorAll('.tab').forEach((x, i) => x.classList.toggle('on', i === 1)); draw(); } }; btns.append(b); }
    else { const b = el('button', { class: 'btn danger small' }, 'Abandon (−25 rep)'); b.onclick = () => modal({ title: 'Abandon contract?', body: 'You will lose 25 reputation.', buttons: [{ label: 'Keep it' }, { label: 'Abandon', cls: 'danger', onClick: () => { abandonContract(c.id); sel = null; draw(); } }] }); btns.append(b); }
    box.append(btns);
    right.append(box, el('div', { class: 'dim', style: { fontSize: '13px' } }, `Board refreshes daily · ${game.contracts.active.length}/3 active · ${boardSize()} offers per day at level ${game.level}`));
  };
  const off = bus.on('contracts', draw);
  const oc = sc.close; sc.close = () => { off(); oc(); };
  sc.body.append(left, right);
  draw();
  return sc;
}

// A single offer as a pop-up card: picture, brief, reward, reputation, accept or decline.
export function offerContract(c, { onDone } = {}) {
  const body = el('div', { class: 'offer' });
  const pic = regionPicture(REGION[c.region]); pic.className = 'offer-pic';
  body.append(pic);
  const info = el('div', { class: 'col', style: { gap: '6px' } });
  info.innerHTML = `<div class="offer-title">${esc(c.title)}</div><div class="dim" style="font-size:13px">${esc(c.client)} · ${REGION[c.region].name} · ${'★'.repeat(c.diff)}${'☆'.repeat(5 - c.diff)}</div><p style="margin:2px 0">${esc(c.desc || '')}</p>
    <div class="offer-kv"><span>Reward</span><b class="gold">${fmtMoney(c.reward.money)}</b><span>Reputation</span><b class="blue-t">+${fmtNum(c.reward.rep)}</b><span>Deadline</span><b>${timeLeft(c)}</b></div>`;
  body.append(info);
  return modal({
    title: 'New contract', body, titleCls: 'offer-head',
    buttons: [
      { label: 'Decline', cls: 'ghost', onClick: () => { const i = game.contracts.board.indexOf(c); if (i >= 0 && game.contracts.completed > 0) game.contracts.board.splice(i, 1); bus.emit('contracts'); onDone && onDone(false); } },
      { label: 'Accept', cls: 'primary', onClick: () => { if (acceptContract(c.id)) { toast(`Accepted: ${c.title}`, 'blue'); onDone && onDone(true); } else return false; } },
    ],
  });
}
// Offer the day's best new contract once (on arriving at the garage).
export function maybeOfferContract() {
  const day = game.contracts.lastRefresh;
  if (game.contracts.offered === day || game.contracts.active.length >= 3) return null;
  const open = game.contracts.board.filter(c => game.unlocked.includes(c.region));
  const c = game.contracts.completed === 0 ? open[0] : open.sort((a, b) => b.reward.money - a.reward.money)[0]; // first visit: the starter job
  if (!c) return null;
  game.contracts.offered = day;
  return offerContract(c);
}

// ------------------------------------------------------------------ world map
export function openWorldMap({ from = 'drive', onTravel } = {}) {
  const sc = openScreen({ title: 'World Map', icon: 'map' });
  const wrap = el('div', { class: 'grow', style: { position: 'relative', minHeight: '200px', border: '1px solid var(--line)', borderRadius: '4px', overflow: 'hidden' } });
  const cv = el('canvas', { style: { width: '100%', height: '100%', display: 'block' } });
  wrap.append(cv);
  const side = scrollCol({ width: 'min(360px, 40%)' });
  let sel = REGION[game.region];
  const draw = () => {
    const r = wrap.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = Math.max(10, r.width * dpr); cv.height = Math.max(10, r.height * dpr);
    const x = cv.getContext('2d');
    const v = new View(cv.width, cv.height); v.fit(-122, 22, -70, 51, 0.02);
    drawTerrainMap(x, v);
    // tropical systems in the simulation, seen from orbit
    const E = rt.engine;
    if (E) for (const s of E.systems) if (s.type === 'hurricane' || s.type === 'tropical') { const [hx, hy] = v.toScreen(s.lat, s.lon); drawCycloneSwirl(x, hx, hy, Math.max(18 * dpr, s.radius / (v.kmPerPx(s.lat) * 1.6)), s.cat || 0, s.id); x.font = `700 ${12 * dpr}px Barlow Condensed`; x.fillStyle = '#fff'; x.textAlign = 'center'; x.fillText(`${(s.type === 'hurricane' ? 'HURRICANE ' : 'T.S. ') + (s.name || '').toUpperCase()}`, hx, hy + Math.max(18 * dpr, s.radius / (v.kmPerPx(s.lat) * 1.6)) + 12 * dpr); x.textAlign = 'left'; }
    x.font = `${600} ${11 * dpr}px Barlow Condensed`;
    x.shadowColor = 'rgba(0,0,0,0.8)'; x.shadowBlur = 3 * dpr;
    for (const [name, la, lo, rank] of CITIES) if (rank <= 1) { const [sx, sy] = v.toScreen(la, lo); x.fillStyle = '#fff'; x.beginPath(); x.arc(sx, sy, 1.8 * dpr, 0, 7); x.fill(); x.fillStyle = 'rgba(235,240,250,0.85)'; x.fillText(name, sx + 4 * dpr, sy + 3 * dpr); }
    x.shadowBlur = 0;
    for (const R of REGIONS) {
      const un = game.unlocked.includes(R.id), on = R === sel;
      x.lineWidth = (on ? 6 : 4) * dpr; x.lineCap = 'round'; x.lineJoin = 'round';
      x.beginPath(); R.route.forEach(([la, lo], i) => { const [sx, sy] = v.toScreen(la, lo); i ? x.lineTo(sx, sy) : x.moveTo(sx, sy); });
      x.strokeStyle = 'rgba(0,0,0,0.55)'; x.lineWidth = (on ? 9 : 6) * dpr; x.stroke();
      x.strokeStyle = on ? '#ffd35a' : un ? '#5aa0ff' : 'rgba(190,196,210,0.7)'; x.lineWidth = (on ? 5 : 3) * dpr; x.stroke();
      const [la, lo] = routePoint(R, 0.5), [sx, sy] = v.toScreen(la, lo);
      x.fillStyle = on ? '#fff' : un ? '#cfe0ff' : '#8a94a8';
      x.font = `700 ${14 * dpr}px Barlow Condensed`; x.shadowColor = 'rgba(0,0,0,0.9)'; x.shadowBlur = 4 * dpr; x.fillText(R.short.toUpperCase(), sx + 10 * dpr, sy - 8 * dpr); x.shadowBlur = 0;
      if (R.id === game.region) { const [px, py] = v.toScreen(...routePoint(R, game.pos.x != null ? clamp(game.pos.x / (routeLenKm(R) * 1000 / 60), 0, 1) : R.hq)); x.fillStyle = '#ff3b24'; x.beginPath(); x.arc(px, py, 6 * dpr, 0, 7); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 2 * dpr; x.stroke(); }
      if (R.id === 'plains') { const [hx, hy] = v.toScreen(...routePoint(R, R.hq)); x.fillStyle = '#f4c34a'; x.fillRect(hx - 5 * dpr, hy - 5 * dpr, 10 * dpr, 10 * dpr); }
    }
    cv._v = v;
  };
  cv.onclick = e => {
    const r = cv.getBoundingClientRect(), dpr = cv.width / r.width, sx = (e.clientX - r.left) * dpr, sy = (e.clientY - r.top) * dpr;
    let best = null, bd = 1e9;
    for (const R of REGIONS) for (let f = 0; f <= 1; f += 0.05) { const [px, py] = cv._v.toScreen(...routePoint(R, f)); const d = Math.hypot(px - sx, py - sy); if (d < bd) { bd = d; best = R; } }
    if (best && bd < 60 * dpr) { sel = best; audio.ui('click'); draw(); drawSide(); }
  };
  const drawSide = () => {
    side.innerHTML = '';
    const card = el('div', { class: 'region-card' });
    side.append(card);
    for (const R of REGIONS) {
      const un = game.unlocked.includes(R.id);
      const it = el('div', { class: 'item' + (R === sel ? ' on' : '') + (un ? '' : ' locked') });
      it.innerHTML = `<div class="grow"><div class="t">${R.name}</div><div class="s">${R.highway} · ${R.state}</div></div>${un ? (R.id === game.region ? '<span class="chip blue">HERE</span>' : '') : `<span class="dim" style="font-size:12px">${fmtNum(R.unlockRep)} rep</span>`}`;
      it.onclick = () => { sel = R; audio.ui('click'); draw(); drawSide(); };
      side.append(it);
    }
    const R = sel, un = game.unlocked.includes(R.id);
    const d = card;
    const pic = regionPicture(R); pic.className = 'region-pic';
    const km = REGION[game.region] === R ? 0 : Math.round(haversine(...routePoint(REGION[game.region], 0.5), ...routePoint(R, 0.5)));
    const hours = Math.max(1, Math.round(km / 95));
    const cost = R.id === game.region ? 0 : Math.round(R.travelCost * 0.5 + km * 0.9);
    d.innerHTML = `<h3>${R.name}</h3><p class="dim" style="font-size:13px;margin:0">${R.desc}</p><div class="kv"><span>Highway</span><span>${R.highway}</span><span>Road length</span><span>${fmtDist(routeLenKm(R))}</span><span>Typical weather</span><span>${Object.keys(R.climate.spring).concat(Object.keys(R.climate.summer)).filter((v, i, a) => a.indexOf(v) === i).slice(0, 5).map(t => TYPES[t] ? TYPES[t].label : t).join(', ')}</span>${R.id !== game.region ? `<span>Travel</span><span>${fmtDist(km)} · ${hours} h · ${fmtMoney(cost)}</span>` : ''}</div>`;
    if (!un) {
      const can = game.rep >= R.unlockRep;
      const b = el('button', { class: 'btn ' + (can ? 'gold' : ''), disabled: !can || game.money < R.travelCost }, can ? `Open regional office · ${fmtMoney(R.travelCost)}` : `Requires ${fmtNum(R.unlockRep)} reputation`);
      b.onclick = () => { addMoney(-R.travelCost, 'office'); game.unlocked.push(R.id); if (game.unlocked.length >= 3) unlockAch('regions3'); if (game.unlocked.length >= 6) unlockAch('regions6'); toast(`${R.name} unlocked!`, 'gold'); audio.ui('level'); draw(); drawSide(); };
      d.append(b);
    } else if (R.id !== game.region) {
      const b = el('button', { class: 'btn primary travel' }, `Travel`);
      b.onclick = () => { if (game.money < cost) return toast('Not enough money for the trip.', 'red'); sc.close(); onTravel && onTravel({ region: R.id, frac: R.hq, minutes: hours * 60, cost }); };
      d.append(b);
    } else d.append(el('div', { class: 'chip blue', style: { alignSelf: 'flex-start' } }, 'You are here'));
    d.prepend(pic);
  };
  sc.body.append(wrap, side);
  requestAnimationFrame(() => { draw(); drawSide(); });
  const ro = new ResizeObserver(draw); ro.observe(wrap);
  const oc = sc.close; sc.close = () => { ro.disconnect(); oc(); };
  void from;
  return sc;
}

// ------------------------------------------------------------------ dealership
export function openDealership() {
  const sc = openScreen({ title: 'Dealership', icon: 'car' });
  let sel = VEHICLES.find(v => !ownsVehicle(v.id)) || VEHICLES[0];
  const left = scrollCol({ width: 'min(380px, 40%)' }), right = scrollCol({ flex: 1 });
  const draw = () => {
    left.innerHTML = '';
    for (const v of VEHICLES) {
      const own = ownsVehicle(v.id), lock = game.rep < v.unlockRep;
      const it = el('div', { class: 'item' + (v === sel ? ' on' : '') + (lock ? ' locked' : '') });
      const pv = vehiclePreview(newVehicleRecord(v.id), 1); pv.style.width = '96px'; pv.style.height = 'auto';
      it.append(pv, el('div', { class: 'grow', html: `<div class="t">${v.name}</div><div class="s">${v.cls}</div>` }), el('div', { html: own ? '<span class="chip blue">OWNED</span>' : lock ? `<span class="dim" style="font-size:12px">${ico('lock', 14)} ${fmtNum(v.unlockRep)}</span>` : `<span class="price" style="font-size:17px">${v.price ? fmtMoney(v.price) : 'FREE'}</span>` }));
      it.onclick = () => { sel = v; audio.ui('click'); draw(); };
      left.append(it);
    }
    right.innerHTML = '';
    const v = sel, rec = newVehicleRecord(v.id), st = vehicleStats(v, rec);
    const pv = el('div', { class: 'preview', style: { height: '200px', flex: 'none' } });
    pv.append(bigPreview(rec, 184));
    const info = el('div', { class: 'section col' });
    info.innerHTML = `<div style="display:flex;align-items:baseline;gap:10px"><h3 style="font-size:24px;margin:0">${v.name}</h3><span class="dim">${v.year} ${v.maker} · ${v.cls}</span></div><p class="dim">${v.desc}</p>
      ${statRow('Top speed', st.top, 220, fmtSpeed(st.top).split(' ')[0])}${statRow('Acceleration', st.accel)}${statRow('Braking', st.brake)}${statRow('Grip', st.grip)}${statRow('Armour', st.armor, 1, null, 'gold')}${statRow('Ride', st.ride)}${statRow('Range', st.fuel * 7, 1100, fmtDist(st.fuel * 7).split(' ')[0])}
      <div class="kv" style="margin-top:6px"><span>Wind tolerance</span><span>${fmtWind(st.windLimit)}</span><span>Equipment slots</span><span>${v.slots}</span><span>Built-in</span><span>${v.builtin.length ? v.builtin.map(b => EQUIP[b] ? EQUIP[b].name : b === 'anchors' ? 'Ground anchors' : b === 'turret' ? 'Camera turret' : b).join(', ') : '—'}</span></div>`;
    const own = ownsVehicle(v.id), bays = garageLevel().bays;
    const b = el('button', { class: 'btn primary' });
    if (own) { b.textContent = game.active === v.id ? 'Active vehicle' : 'Set as active'; b.disabled = game.active === v.id; b.onclick = () => { game.active = v.id; toast(`${v.name} is now your chase vehicle.`, 'blue'); draw(); }; }
    else if (game.rep < v.unlockRep) { b.textContent = reqText('rep:' + v.unlockRep); b.disabled = true; }
    else if (game.vehicles.length >= bays) { b.textContent = `Garage full (${bays} bays) — expand or sell`; b.disabled = true; }
    else { b.textContent = `Buy for ${fmtMoney(v.price)}`; b.disabled = game.money < v.price; b.onclick = () => modal({ title: `Buy ${v.name}?`, body: `<p>${fmtMoney(v.price)} will be deducted. You will have ${fmtMoney(game.money - v.price)} left.</p>`, buttons: [{ label: 'Cancel' }, { label: 'Buy', cls: 'gold', onClick: () => { addMoney(-v.price, 'vehicle'); game.vehicles.push(newVehicleRecord(v.id)); game.active = v.id; audio.ui('cash'); toast(`Welcome your new ${v.name}!`, 'gold'); if (game.vehicles.length >= 3) unlockAch('fleet3'); if (game.vehicles.length >= VEHICLES.length) unlockAch('fleet8'); saveGame(); draw(); } }] }); }
    const btns = el('div', { style: { display: 'flex', gap: '8px' } }, b);
    if (own && game.vehicles.length > 1 && v.id !== 'scout') { const s = el('button', { class: 'btn danger small' }, `Sell for ${fmtMoney(v.price * 0.55)}`); s.onclick = () => modal({ title: `Sell ${v.name}?`, body: 'Upgrades and cosmetics are sold with the vehicle.', buttons: [{ label: 'Cancel' }, { label: 'Sell', cls: 'danger', onClick: () => { game.vehicles = game.vehicles.filter(x => x.id !== v.id); if (game.active === v.id) game.active = game.vehicles[0].id; addMoney(Math.round(v.price * 0.55), 'sale'); draw(); } }] }); btns.append(s); }
    info.append(btns);
    right.append(pv, info);
  };
  sc.body.append(left, right);
  draw();
  return sc;
}

// ------------------------------------------------------------------ customisation & equipment
export function openCustomize(onChange, startTab = 'paint') {
  const sc = openScreen({ title: 'Customise', icon: 'wrench' });
  let tab = startTab;
  let rec = activeVehicle();
  const pv = el('div', { class: 'preview', style: { height: '190px', flex: 'none' } });
  const vsel = el('div', { class: 'tabs', style: { flexWrap: 'wrap' } });
  const panel = scrollCol({ flex: 1 });
  const right = el('div', { class: 'col grow' }, vsel, pv, panel);
  const head = tabs([['paint', 'Paint'], ['body', 'Body & Wheels'], ['perf', 'Performance'], ['equip', 'Equipment'], ['repair', 'Service']], tab, t => { tab = t; draw(); });
  sc.head.insertBefore(head, sc.head.lastChild);
  const drawPreview = () => { pv.innerHTML = ''; pv.append(bigPreview(rec, 174)); onChange && onChange(); };
  const pay = (cost, fn) => { if (game.money < cost) { toast('Not enough money.', 'red'); audio.ui('error'); return; } if (cost) { addMoney(-cost, 'custom'); audio.ui('cash'); } fn(); drawPreview(); draw(); };
  const draw = () => {
    vsel.innerHTML = '';
    for (const v of game.vehicles) { const b = el('button', { class: 'tab' + (v === rec ? ' on' : '') }, VEHICLE[v.id].name); b.onclick = () => { rec = v; game.active = v.id; drawPreview(); draw(); }; vsel.append(b); }
    panel.innerHTML = '';
    const def = VEHICLE[rec.id];
    if (tab === 'paint') {
      const parts = def.factory ? [['body', 'Body colour']] : [['body', 'Body colour'], ['accent', 'Accent / stripe colour']];
      for (const [part, label] of parts) {
        const s = el('div', { class: 'section col' }, el('h3', {}, `${label} · $300`));
        const sw = el('div', { class: 'swatches' });
        for (const [name, col, req] of PAINTS) { const ok = reqMet(req); const d = el('div', { class: 'sw' + (rec.paint[part] === col ? ' on' : '') + (ok ? '' : ' lock'), title: ok ? name : `${name} — ${reqText(req)}`, style: { background: col } }); d.onclick = () => { if (!ok) return toast(reqText(req), 'red'); if (rec.paint[part] === col) return; pay(300, () => { rec.paint[part] = col; }); }; sw.append(d); }
        s.append(sw); panel.append(s);
      }
      if (def.factory) { panel.append(el('div', { class: 'section', html: '<h3>Livery</h3><p class="dim">This model wears its factory STORMFRONT livery. The body colour repaints its panels and keeps the decals.</p>' })); return; }
      const lv = el('div', { class: 'section col' }, el('h3', {}, 'Livery · $600'));
      const row = el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } });
      for (const l of LIVERIES) { const ok = reqMet(l.req); const o = el('div', { class: 'opt' + (rec.livery === l.id ? ' on' : '') + (ok ? '' : ' lock'), title: ok ? '' : reqText(l.req) }, l.name); o.onclick = () => { if (!ok) return toast(reqText(l.req), 'red'); if (rec.livery !== l.id) pay(l.id === 'none' ? 0 : 600, () => { rec.livery = l.id; }); }; row.append(o); }
      lv.append(row); panel.append(lv);
    } else if (tab === 'body') {
      const opts = (title, list, key) => {
        const s = el('div', { class: 'section col' }, el('h3', {}, title));
        const row = el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } });
        for (const w of list) { const ok = reqMet(w.req); const o = el('div', { class: 'opt' + (rec[key] === w.id ? ' on' : '') + (ok ? '' : ' lock') }, `${w.name}${w.cost ? ' · ' + fmtMoney(w.cost) : ''}`); o.onclick = () => { if (!ok) return toast(reqText(w.req), 'red'); if (rec[key] !== w.id) pay(w.cost, () => { rec[key] = w.id; }); }; row.append(o); }
        s.append(row); panel.append(s);
      };
      if (def.factory) panel.append(el('div', { class: 'section', html: `<h3>Factory build</h3><p class="dim">The ${def.name}'s wheels and roof equipment are part of its build. Performance parts and equipment can still be fitted in the other tabs.</p>` }));
      else { opts('Wheels', WHEELS, 'wheels'); opts('Roof equipment', ROOF, 'roof'); }
    } else if (tab === 'perf') {
      const st = vehicleStats(def, rec);
      panel.append(el('div', { class: 'section', html: statRow('Top speed', st.top, 230, fmtSpeed(st.top).split(' ')[0]) + statRow('Acceleration', st.accel) + statRow('Braking', st.brake) + statRow('Grip', st.grip) + statRow('Armour', st.armor, 1, null, 'gold') + statRow('Ride', st.ride) + `<div class="kv" style="margin-top:6px"><span>Wind tolerance</span><span>${fmtWind(st.windLimit)}</span><span>Range</span><span>${fmtDist(st.fuel * 7)}</span></div>` }));
      for (const u of UPGRADES) {
        const lvl = rec.upgrades[u.id] || 0, cost = Math.round(u.base * Math.pow(1.8, lvl) * (def.price > 100000 ? 1.6 : def.price > 50000 ? 1.3 : 1) / 50) * 50;
        const it = el('div', { class: 'item', style: { cursor: 'default' } });
        it.innerHTML = `<div class="grow"><div class="t">${u.name} <span class="dim" style="font-size:14px">${'▮'.repeat(lvl)}${'▯'.repeat(3 - lvl)}</span></div><div class="s">${u.desc}</div></div>`;
        const b = el('button', { class: 'btn small ' + (lvl < 3 ? 'primary' : '') }, lvl >= 3 ? 'Maxed' : fmtMoney(cost)); b.disabled = lvl >= 3;
        b.onclick = () => pay(cost, () => { rec.upgrades[u.id] = lvl + 1; toast(`${u.name} level ${lvl + 1} installed.`, 'green'); });
        it.append(b); panel.append(it);
      }
    } else if (tab === 'equip') {
      const used = game.loadout.reduce((a, id) => a + (EQUIP[id] ? EQUIP[id].slot : 0), 0);
      panel.append(el('div', { class: 'section', html: `<h3>Loadout · ${used}/${def.slots} slots</h3><p class="dim" style="font-size:13px">Equipment you own can be fitted to any vehicle. Built-in on the ${def.name}: ${def.builtin.length ? def.builtin.map(b => EQUIP[b] ? EQUIP[b].name : b === 'anchors' ? 'ground anchors' : 'camera turret').join(', ') : 'none'}.</p>` }));
      for (const e of EQUIPMENT) {
        const owned = game.equipment.includes(e.id), fitted = game.loadout.includes(e.id), built = def.builtin.includes(e.id), ok = !e.rep || game.rep >= e.rep;
        const it = el('div', { class: 'item' + (fitted || built ? ' on' : '') + (ok ? '' : ' locked'), style: { cursor: 'default' } });
        it.innerHTML = `<div style="color:var(--blue-2)">${ico(e.icon, 26)}</div><div class="grow"><div class="t">${e.name} <span class="dim" style="font-size:13px">${e.slot} slot${e.slot > 1 ? 's' : ''}</span></div><div class="s">${e.desc}</div></div>`;
        const b = el('button', { class: 'btn small' });
        if (built) { b.textContent = 'Built-in'; b.disabled = true; }
        else if (!owned) { b.textContent = ok ? `Buy ${fmtMoney(e.cost)}` : `${fmtNum(e.rep)} rep`; b.disabled = !ok; b.classList.add('gold'); b.onclick = () => pay(e.cost, () => { game.equipment.push(e.id); if (used + e.slot <= def.slots) game.loadout.push(e.id); toast(`${e.name} purchased.`, 'gold'); }); }
        else if (fitted) { b.textContent = 'Remove'; b.onclick = () => { game.loadout = game.loadout.filter(x => x !== e.id); audio.ui('click'); draw(); }; }
        else { b.textContent = 'Fit'; b.classList.add('primary'); b.onclick = () => { if (used + e.slot > def.slots) return toast('Not enough free slots on this vehicle.', 'red'); game.loadout.push(e.id); audio.clank(); draw(); }; }
        it.append(b); panel.append(it);
      }
    } else if (tab === 'repair') {
      const st = vehicleStats(def, rec);
      const rc = Math.round(rec.damage * (1800 + def.price * 0.04)), fc = Math.round((1 - rec.fuel) * st.fuel * 7 * 0.09);
      const s = el('div', { class: 'section col' });
      s.innerHTML = `<h3>Service bay</h3><div class="kv"><span>Condition</span><span>${Math.round((1 - rec.damage) * 100)}%</span><span>Fuel</span><span>${Math.round(rec.fuel * 100)}%</span><span>Odometer</span><span>${fmtDist(rec.km)}</span></div>`;
      const r = el('button', { class: 'btn primary' }, rec.damage < 0.01 ? 'No repairs needed' : `Repair ${fmtMoney(rc)}`); r.disabled = rec.damage < 0.01; r.onclick = () => pay(rc, () => { rec.damage = 0; audio.clank(); toast('Vehicle repaired.', 'green'); });
      const f = el('button', { class: 'btn' }, rec.fuel > 0.99 ? 'Tank full' : `Refuel ${fmtMoney(fc)}`); f.disabled = rec.fuel > 0.99; f.onclick = () => pay(fc, () => { rec.fuel = 1; });
      s.append(el('div', { style: { display: 'flex', gap: '8px' } }, r, f)); panel.append(s);
    }
  };
  sc.body.append(right);
  drawPreview(); draw();
  return sc;
}

// ------------------------------------------------------------------ research lab
export function openResearchLab() {
  const sc = openScreen({ title: 'Research Lab', icon: 'flask', right: el('span', { class: 'chip blue' }, `${fmtNum(game.rp)} RP available`) });
  const col = scrollCol({ flex: 1 });
  const draw = () => {
    sc.head.querySelector('.chip').textContent = `${fmtNum(game.rp)} RP available`;
    col.innerHTML = '';
    col.append(el('p', { class: 'dim' }, 'Research points come from photos, instrument data, scans, probes, surveys and forecasts. Spend them on projects that improve your company.'));
    const grid = el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '10px' } });
    for (const r of RESEARCH) {
      const done = hasResearch(r.id), reqOk = r.req.every(hasResearch);
      const it = el('div', { class: 'item' + (done ? ' on' : '') + (reqOk ? '' : ' locked'), style: { flexDirection: 'column', alignItems: 'stretch', cursor: 'default' } });
      it.innerHTML = `<div class="t">${r.name}</div><div class="s" style="flex:1">${r.desc}</div>${r.req.length ? `<div class="s faint">Requires: ${r.req.map(q => RESEARCH.find(x => x.id === q).name).join(', ')}</div>` : ''}`;
      const b = el('button', { class: 'btn small ' + (done ? '' : 'primary') }, done ? 'Completed' : `Research · ${r.cost} RP`);
      b.disabled = done || !reqOk || game.rp < r.cost;
      b.onclick = () => { game.rp -= r.cost; game.research.push(r.id); audio.ui('level'); toast(`Research complete: ${r.name}`, 'gold'); draw(); };
      it.append(b); grid.append(it);
    }
    col.append(grid);
  };
  sc.body.append(col); draw();
  return sc;
}

// ------------------------------------------------------------------ office: career, stats, expansion
export function openOffice(onUpgrade) {
  const sc = openScreen({ title: 'Office', icon: 'people' });
  const left = scrollCol({ flex: 1 }), right = scrollCol({ width: 'min(420px, 45%)' });
  const draw = () => {
    left.innerHTML = ''; right.innerHTML = '';
    const s = game.stats;
    const lvlBox = el('div', { class: 'section col' });
    const perks = Object.entries(LEVEL_PERKS).map(([l, t]) => `<div style="${game.level >= +l ? '' : 'color:var(--faint)'}">${game.level >= +l ? ico('check', 14) : ico('lock', 14)} Level ${l}: ${t}</div>`).join('');
    lvlBox.innerHTML = `<h3>Career</h3><div class="kv"><span>Level</span><span>${game.level} (${fmtNum(game.xp)} / ${fmtNum(levelXp(game.level))} XP)</span><span>Reputation</span><span>${fmtNum(game.rep)}</span><span>Research points</span><span>${fmtNum(game.rp)} (lifetime ${fmtNum(game.rpTotal)})</span><span>Total earnings</span><span>${fmtMoney(s.earned)}</span><span>Days in business</span><span>${Math.floor(game.time / 1440) + 1}</span></div><div style="margin-top:8px;font-size:13px">${perks}</div>`;
    const stBox = el('div', { class: 'section' });
    stBox.innerHTML = `<h3>Field statistics</h3><div class="kv"><span>Distance driven</span><span>${fmtDist(s.km)}</span><span>Photos</span><span>${s.photos}</span><span>Tornadoes documented</span><span>${s.tornadoes}</span><span>Doppler scans</span><span>${s.scans}</span><span>Probes deployed</span><span>${s.probes}</span><span>Forecasts issued</span><span>${s.forecasts}</span><span>Peak wind experienced</span><span>${fmtWind(s.maxWind)}</span><span>Contracts completed</span><span>${game.contracts.completed}</span></div>`;
    left.append(lvlBox, stBox);
    // garage expansion
    const g = garageLevel(), next = GARAGE_LEVELS[game.garage];
    const gx = el('div', { class: 'section col' });
    gx.innerHTML = `<h3>Headquarters</h3><div class="t" style="font-family:var(--cond);font-size:20px;font-weight:700">${g.name}</div><p class="dim" style="font-size:13px">${g.desc}</p><div class="kv"><span>Vehicle bays</span><span>${game.vehicles.length} / ${g.bays} used</span></div>`;
    if (next) {
      gx.append(el('div', { class: 'section', style: { background: '#0a1122' }, html: `<h3>Next: ${next.name}</h3><p class="dim" style="font-size:13px">${next.desc}</p><div class="kv"><span>Bays</span><span>${next.bays}</span><span>Cost</span><span class="gold">${fmtMoney(next.cost)}</span><span>Requires</span><span>${fmtNum(next.rep)} reputation</span></div>` }));
      const b = el('button', { class: 'btn gold' }, `Expand for ${fmtMoney(next.cost)}`);
      b.disabled = game.money < next.cost || game.rep < next.rep;
      b.onclick = () => modal({ title: `Expand to ${next.name}?`, body: `${fmtMoney(next.cost)} — construction finishes overnight.`, buttons: [{ label: 'Cancel' }, { label: 'Build', cls: 'gold', onClick: () => { addMoney(-next.cost, 'garage'); game.garage++; if (game.garage >= 4) unlockAch('garage4'); audio.ui('level'); toast(`Welcome to the ${next.name}!`, 'gold'); saveGame(); draw(); onUpgrade && onUpgrade(); } }] });
      gx.append(b);
    } else gx.append(el('div', { class: 'gold' }, 'Fully expanded.'));
    right.append(gx);
    // achievements summary
    const n = Object.keys(game.achievements).length;
    const ab = el('div', { class: 'section' }); ab.innerHTML = `<h3>Achievements · ${n}/${ACHIEVEMENTS.length}</h3><div class="bar gold"><i style="width:${n / ACHIEVEMENTS.length * 100}%"></i></div>`;
    const b2 = el('button', { class: 'btn small', style: { marginTop: '8px' } }, 'View in archive'); b2.onclick = () => openArchive('ach'); ab.append(b2);
    right.append(ab);
  };
  sc.body.append(left, right); draw();
  return sc;
}

// ------------------------------------------------------------------ weather archive
export function openArchive(start = 'storms', { onHistoric } = {}) {
  const sc = openScreen({ title: 'Weather Archive', icon: 'archive' });
  const col = scrollCol({ flex: 1 });
  let tab = start;
  const head = tabs([['storms', 'Storms'], ['photos', 'Photos'], ['findings', 'Findings'], ['contracts', 'Contracts'], ['ach', 'Achievements'], ['history', 'Historic radar']], tab, t => { tab = t; draw(); });
  sc.head.insertBefore(head, sc.head.lastChild);
  const draw = () => {
    col.innerHTML = '';
    const A = game ? game.archive : { storms: [], photos: [], findings: [], contracts: [] };
    if (!game && tab !== 'history') { col.append(el('div', { class: 'empty' }, 'Start a career to build your archive.')); return; }
    if (tab === 'storms') {
      if (!A.storms.length) col.append(el('div', { class: 'empty' }, 'No storms documented yet. Get close to storms to discover them.'));
      const grid = el('div', { class: 'list' });
      for (const s of A.storms) grid.append(el('div', { class: 'item', style: { cursor: 'default' }, html: `<div style="width:10px;align-self:stretch;background:${TYPES[s.type] ? TYPES[s.type].color : '#888'};border-radius:2px"></div><div class="grow"><div class="t">${esc(s.title)}${s.ef != null ? ` <span class="chip red">EF${s.ef}</span>` : ''}</div><div class="s">${fmtDate(s.t)} · ${s.region ? REGION[s.region].name : '—'} · peak intensity ${Math.round(s.maxI * 100)}% · ${s.photos} photo${s.photos === 1 ? '' : 's'} · ${s.data} data sets</div></div>` }));
      col.append(grid);
    } else if (tab === 'photos') {
      if (!A.photos.length) col.append(el('div', { class: 'empty' }, 'No photos yet. Press C while driving to open the viewfinder.'));
      const grid = el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: '10px' } });
      for (const p of A.photos) {
        const card = el('div', { class: 'section', style: { padding: '6px' } });
        card.innerHTML = `${p.img ? `<img src="${p.img}" style="width:100%;aspect-ratio:16/9;image-rendering:pixelated;display:block;border-radius:2px">` : '<div class="empty" style="aspect-ratio:16/9;padding:0;display:flex;align-items:center;justify-content:center">Image archived</div>'}
          <div style="display:flex;justify-content:space-between;margin-top:6px"><b style="font-family:var(--cond);font-size:16px">${esc(p.caption)}</b><span class="${p.score >= 50 ? 'gold' : 'dim'}" style="font-weight:700">${p.score}</span></div><div class="dim" style="font-size:12px">${fmtDate(p.t)} ${fmtTime(p.t)} · ${p.region ? REGION[p.region].short : ''}${p.notes && p.notes.length ? ' · ' + esc(p.notes.join(', ')) : ''}</div>`;
        grid.append(card);
      }
      col.append(grid);
    } else if (tab === 'findings') {
      if (!A.findings.length) col.append(el('div', { class: 'empty' }, 'Scans, probe data, surveys and forecasts are filed here.'));
      for (const f of A.findings) col.append(el('div', { class: 'item', style: { cursor: 'default' }, html: `<div style="color:${f.kind === 'rare' ? 'var(--gold)' : 'var(--blue-2)'}">${ico(f.kind === 'rare' ? 'star' : f.kind === 'probe' ? 'probe' : f.kind === 'forecast' ? 'forecast' : f.kind === 'survey' ? 'map' : 'scan', 22)}</div><div class="grow"><div>${esc(f.text)}</div><div class="s">${fmtDate(f.t)} ${fmtTime(f.t)}${f.rp ? ` · +${f.rp} RP` : ''}</div></div>` }));
    } else if (tab === 'contracts') {
      if (!A.contracts.length) col.append(el('div', { class: 'empty' }, 'Completed contracts appear here.'));
      for (const c of A.contracts) col.append(el('div', { class: 'item', style: { cursor: 'default' }, html: `<div class="grow"><div class="t">${esc(c.title)}</div><div class="s">${esc(c.client)} · ${REGION[c.region].short} · ${fmtDate(c.t)}</div></div><div class="price" style="font-size:17px">${fmtMoney(c.money)}</div>` }));
    } else if (tab === 'ach') {
      const grid = el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: '8px' } });
      for (const a of ACHIEVEMENTS) { const got = game.achievements[a.id] != null; grid.append(el('div', { class: 'item' + (got ? ' on' : ' locked'), style: { cursor: 'default' }, html: `<div style="color:${got ? 'var(--gold)' : 'var(--faint)'}">${ico(got ? 'trophy' : 'lock', 24)}</div><div class="grow"><div class="t">${a.name}</div><div class="s">${a.desc}</div><div class="s ${got ? 'gold' : ''}">${got ? 'Unlocked ' + fmtDate(game.achievements[a.id]) : 'Reward ' + fmtMoney(a.reward)}</div></div>` })); }
      col.append(grid);
    } else if (tab === 'history') {
      col.append(el('p', { class: 'dim' }, 'Real archived NEXRAD reflectivity from notable US severe-weather events, served by the Iowa Environmental Mesonet. Opens the national radar in ARCHIVE mode (requires an internet connection).'));
      for (const h of HISTORIC_EVENTS) {
        const it = el('div', { class: 'item', html: `<div style="color:var(--blue-2)">${ico('history', 22)}</div><div class="grow"><div class="t">${esc(h.name)}</div><div class="s">${new Date(h.date).toUTCString().replace(':00 GMT', ' UTC')}</div></div><span class="chip">ARCHIVE</span>` });
        it.onclick = () => { if (onHistoric) { sc.close(); onHistoric(h); } else toast('Open the radar from the garage computer or while driving to browse archives.', ''); };
        col.append(it);
      }
    }
  };
  sc.body.append(col); draw();
  return sc;
}

// ------------------------------------------------------------------ forecast desk minigame
export function openForecastDesk(engine) {
  const sc = openScreen({ title: 'Forecast Desk', icon: 'forecast' });
  const wrap = el('div', { class: 'grow', style: { position: 'relative', minHeight: '200px', border: '1px solid var(--line)', borderRadius: '4px', overflow: 'hidden' } });
  const cv = el('canvas', { style: { width: '100%', height: '100%', display: 'block', cursor: 'crosshair' } });
  const legend = el('div', { class: 'chip sim', style: { position: 'absolute', left: '8px', top: '8px' } }, 'SIMULATED ENVIRONMENT');
  wrap.append(cv, legend);
  const side = scrollCol({ width: 'min(360px, 42%)' });
  const layers = [['cape', 'Instability (CAPE)'], ['dew', 'Dewpoint']];
  if (hasResearch('forecast1')) layers.push(['shear', 'Deep-layer shear'], ['lift', 'Lift / fronts']);
  if (hasResearch('forecast2')) layers.push(['stp', 'Sig. Tornado Param.']);
  let layer = 'cape', pick = null, mode = 'thunder';
  const R0 = REGION[game.region];
  const [cla, clo] = routePoint(R0, 0.5);
  let field = null;
  const draw = () => {
    const r = wrap.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = Math.max(10, r.width * dpr); cv.height = Math.max(10, r.height * dpr);
    const x = cv.getContext('2d');
    const v = new View(cv.width, cv.height); v.fit(clo - 9, cla - 6, clo + 9, cla + 6, 0.02); cv._v = v;
    drawBaseMap(x, v, { stateW: dpr });
    // environment raster
    const gw = 72, gh = Math.round(72 * cv.height / cv.width);
    const img = x.createImageData(gw, gh);
    const T = engine.time + 6 * 60; // conditions forecast for six hours from now (afternoon peak)
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const [la, lo] = v.toLL((i + 0.5) / gw * cv.width, (j + 0.5) / gh * cv.height);
      const e = engine.env(la, lo, T);
      let val = layer === 'cape' ? e.cape / 4000 : layer === 'dew' ? (e.dew - 35) / 40 : layer === 'shear' ? e.shear / 70 : layer === 'lift' ? e.lift : e.stp / 4;
      val = clamp(val, 0, 1);
      const k = (j * gw + i) * 4;
      const c = heat(val);
      img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = val < 0.05 ? 0 : 150;
    }
    const tmp = el('canvas', { width: gw, height: gh }); tmp.getContext('2d').putImageData(img, 0, 0);
    x.imageSmoothingEnabled = true; x.drawImage(tmp, 0, 0, cv.width, cv.height);
    drawBaseMap(x, v, { ocean: 'rgba(0,0,0,0)', land: 'rgba(0,0,0,0)', lake: 'rgba(38,44,52,0.6)', state: 'rgba(230,236,248,0.45)', stateW: dpr });
    R0.route.forEach(([la, lo], i) => { const [sx, sy] = v.toScreen(la, lo); if (!i) { x.beginPath(); x.moveTo(sx, sy); } else x.lineTo(sx, sy); });
    x.strokeStyle = '#ffffff'; x.lineWidth = 2 * dpr; x.setLineDash([6 * dpr, 4 * dpr]); x.stroke(); x.setLineDash([]);
    if (pick) { const [sx, sy] = v.toScreen(pick[0], pick[1]); x.strokeStyle = '#fff'; x.lineWidth = 2 * dpr; x.beginPath(); x.arc(sx, sy, 120 / (v.kmPerPx(pick[0])), 0, 7); x.stroke(); x.fillStyle = '#ff3b24'; x.beginPath(); x.arc(sx, sy, 5 * dpr, 0, 7); x.fill(); }
    field = true;
  };
  const heat = t => { const stops = [[0, [40, 60, 120]], [0.25, [40, 160, 90]], [0.5, [230, 210, 60]], [0.75, [240, 120, 40]], [1, [220, 40, 120]]]; for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) { const a = stops[i - 1], b = stops[i], f = (t - a[0]) / (b[0] - a[0]); return a[1].map((c, k) => Math.round(c + (b[1][k] - c) * f)); } return stops[4][1]; };
  cv.onclick = e => { const r = cv.getBoundingClientRect(), d = cv.width / r.width; pick = cv._v.toLL((e.clientX - r.left) * d, (e.clientY - r.top) * d); audio.ui('click'); draw(); drawSide(); };
  const drawSide = () => {
    side.innerHTML = '';
    const f = game.forecast;
    if (f && !f.done) {
      side.append(el('div', { class: 'section', html: `<h3>Forecast in progress</h3><div class="kv"><span>Call</span><span>${FC_MODES.find(m => m.id === f.mode).label}</span><span>Verifies in</span><span>${fmtDur(f.until - game.time)}</span><span>Samples</span><span>${f.samples}</span></div><p class="dim" style="font-size:13px">Your forecast is verified against the simulation within 120 km of the chosen point.</p>` }));
      return;
    }
    if (f && f.done) side.append(el('div', { class: 'section', html: `<h3>Last forecast</h3><div class="kv"><span>Call</span><span>${FC_MODES.find(m => m.id === f.mode).label}</span><span>Score</span><span class="${f.score >= 50 ? 'green' : 'red'}">${f.score}/100</span></div>` }));
    const ls = el('div', { class: 'section col' }, el('h3', {}, 'Map layer'));
    const lr = el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } });
    for (const [id, lab] of layers) { const o = el('div', { class: 'opt' + (layer === id ? ' on' : '') }, lab); o.onclick = () => { layer = id; draw(); drawSide(); }; lr.append(o); }
    ls.append(lr, el('div', { class: 'dim', style: { fontSize: '12px' } }, 'Fields are the simulation\u2019s forecast for 6 hours from now. Research Forecasting I and II for more layers.'));
    side.append(ls);
    const ms = el('div', { class: 'section col' }, el('h3', {}, '1 · Click the map to choose a point'), el('div', { class: 'dim', style: { fontSize: '13px' } }, pick ? `Selected ${pick[0].toFixed(2)}°N, ${(-pick[1]).toFixed(2)}°W` : 'No point selected'));
    side.append(ms);
    const cs = el('div', { class: 'section col' }, el('h3', {}, '2 · What will happen in the next 12 hours?'));
    for (const m of FC_MODES) { const o = el('div', { class: 'item' + (mode === m.id ? ' on' : ''), html: `<div class="grow"><div class="t" style="font-size:16px">${m.label}</div><div class="s">${m.desc}</div></div>` }); o.onclick = () => { mode = m.id; drawSide(); }; cs.append(o); }
    side.append(cs);
    const b = el('button', { class: 'btn primary' }, 'Issue 12-hour forecast'); b.disabled = !pick;
    b.onclick = () => { issueForecast({ lat: pick[0], lon: pick[1], mode, hours: 12 }); toast('Forecast issued. It will verify in 12 hours.', 'blue'); drawSide(); };
    side.append(b);
  };
  sc.body.append(wrap, side);
  requestAnimationFrame(() => { draw(); drawSide(); });
  const ro = new ResizeObserver(() => draw()); ro.observe(wrap);
  const oc = sc.close; sc.close = () => { ro.disconnect(); oc(); };
  void field; void stormTitle; void fmtTemp; void addRep; void stack;
  return sc;
}
