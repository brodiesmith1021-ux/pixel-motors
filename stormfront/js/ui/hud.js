// Driving HUD (DOM). Updated ~10 times per second from the drive scene.
import { el, fmtMoney, fmtNum, compass, clamp, esc } from '../core/util.js';
import { game, fmtTime, fmtDate, fmtTemp, fmtDist, fmtSpeed, imperial, hasEquip, activeVehicle } from '../core/state.js';
import { ICON } from './icons.js';
import { TYPES, stormTitle, intensityLabel, threatOf } from '../weather/engine.js';
import { activeObjective } from '../systems/missions.js';
import { levelXp } from '../data/progression.js';
import { VEHICLE } from '../data/vehicles.js';

export class HUD {
  constructor(handlers) {
    this.h = handlers;
    const root = this.root = el('div', { class: 'pass', style: { position: 'absolute', inset: 0 } });
    this.top = el('div', { class: 'hud-top' });
    this.sMoney = el('div', { class: 'stat', html: ICON.money + '<span></span>' });
    this.sLvl = el('div', { class: 'stat', html: ICON.star + '<span></span>' });
    this.sRep = el('div', { class: 'stat', html: ICON.trophy + '<span></span>' });
    this.sRP = el('div', { class: 'stat', html: ICON.flask + '<span></span>' });
    this.top.append(this.sMoney, this.sLvl, this.sRep, this.sRP);
    this.clock = el('div', { class: 'hud-clock' });
    this.clock.innerHTML = `<div><div class="t"></div><div class="d"></div></div><div class="w"></div>`;
    const pauseBtn = el('button', { class: 'iconbtn', style: { width: '36px', height: '36px', marginLeft: '4px' }, title: 'Menu (Esc)', html: ICON.menu });
    pauseBtn.onclick = () => this.h.pause();
    this.clock.append(pauseBtn);
    this.left = el('div', { class: 'hud-left' });
    this.storm = el('div', { class: 'card-mini' });
    this.obj = el('div', { class: 'card-mini' });
    this.left.append(this.storm, this.obj);
    this.center = el('div', { class: 'hud-center' });
    this.speedo = el('div', { class: 'speedo' });
    this.dial = el('canvas', { width: 300, height: 168 });
    this.spdTxt = el('div', { class: 'v' });
    this.gear = el('div', { class: 'g' });
    this.speedo.append(this.dial, this.spdTxt, this.gear);
    this.route = el('div', { class: 'routebar' });
    this.routeCv = el('canvas', { width: 1040, height: 72 });
    this.route.append(this.routeCv);
    this.actions = el('div', { class: 'hud-actions' });
    const row1 = el('div', { class: 'row' }), row2 = el('div', { class: 'row' });
    this.btn = {};
    const mk = (id, icon, key, title, row) => { const b = el('button', { class: 'iconbtn', title: `${title} (${key})`, html: ICON[icon] + `<span class="key">${key}</span>` }); b.onclick = () => this.h.action(id); row.append(b); this.btn[id] = b; };
    mk('radar', 'radar', 'M', 'National radar', row1); mk('map', 'map', 'N', 'World map', row1); mk('contracts', 'contract', 'J', 'Contracts', row1);
    mk('photo', 'camera', 'C', 'Take photo', row2); mk('scan', 'scan', 'R', 'Doppler scan', row2); mk('probe', 'probe', 'P', 'Deploy probe', row2); mk('drone', 'drone', 'F', 'Launch drone', row2); mk('anchor', 'anchor', 'H', 'Ground anchors', row2); mk('uturn', 'uturn', 'T', 'Turn around', row2);
    this.fuel = el('div', { class: 'gauge', html: `${ICON.fuel.replace('<svg', '<svg width="16" height="16"')}<div class="bar green"><i></i></div>` });
    this.dmg = el('div', { class: 'gauge', html: `<span style="width:16px;text-align:center">${'HP'}</span><div class="bar"><i></i></div>` });
    this.actions.append(row1, row2, this.fuel, this.dmg);
    this.prompt = el('div', { class: 'prompt hidden' });
    this.meter = el('div', { class: 'meter hidden', html: '<span></span><div class="bar"><i></i></div>' });
    root.append(this.top, this.clock, this.left, this.center, this.speedo, this.route, this.actions, this.prompt, this.meter);
    document.getElementById('ui').append(root);
    this.drawDial(0, 0);
  }
  destroy() { this.root.remove(); }
  hide(v) { this.root.style.display = v ? 'none' : ''; }

  update(S) {
    const v = activeVehicle(), def = VEHICLE[v.id];
    this.sMoney.lastChild.textContent = fmtMoney(game.money);
    this.sLvl.lastChild.innerHTML = `Lv. ${game.level} <span style="display:inline-block;width:46px;height:5px;background:#0a101e;border:1px solid #1d2944;vertical-align:middle;margin-left:4px"><i style="display:block;height:100%;width:${Math.round(game.xp / levelXp(game.level) * 100)}%;background:#f4c34a"></i></span>`;
    this.sRep.lastChild.textContent = `Rep: ${fmtNum(game.rep)}`;
    this.sRP.lastChild.textContent = `${fmtNum(game.rp)} RP`;
    const c = this.clock;
    c.querySelector('.t').textContent = fmtTime();
    c.querySelector('.d').textContent = fmtDate();
    const cond = S.cond;
    const wIcon = cond.snow > 0.1 ? ICON.snow : cond.rain > 0.15 ? (cond.lightning > 0 ? ICON.storm : ICON.rain) : cond.fog > 0.3 ? ICON.fog : S.night > 0.6 ? ICON.moon : S.cover > 0.5 ? ICON.cloud : ICON.sun;
    c.querySelector('.w').innerHTML = wIcon + fmtTemp(cond.temp);
    // nearest storm
    const n = S.nearest;
    if (n) {
      const th = threatOf(n.s);
      this.storm.innerHTML = `<div class="h">${ICON.radar.replace('<svg', '<svg width="14" height="14"')} Nearest storm</div>
        <div class="big" style="color:${TYPES[n.s.type].color}">${esc(stormTitle(n.s))}</div>
        <div class="row"><span class="dim">${intensityLabel(n.s)}</span><span>${fmtDist(n.km)} ${n.dirTxt}</span></div>
        <div class="row"><span class="dim">Threat</span><span class="threat">${th.label}</span></div>
        ${n.s.tornado ? `<div class="row"><span class="red" style="font-weight:700">TORNADO EF${n.s.tornado.ef}${n.s.tornado.trend > 0 ? " ▲" : n.s.tornado.trend < 0 ? " ▼" : ""}</span><span>${fmtDist(n.torKm)}</span></div>` : ''}`;
      this.storm.style.display = '';
    } else { this.storm.innerHTML = `<div class="h">${ICON.radar.replace('<svg', '<svg width="14" height="14"')} Nearest storm</div><div class="dim">No storms within ${fmtDist(250)}. Check the radar (M).</div>`; }
    const o = activeObjective();
    if (o) this.obj.innerHTML = `<div class="h">${ICON.contract.replace('<svg', '<svg width="14" height="14"')} Contract</div><div style="font-weight:600">${esc(o.c.title)}</div><div class="dim" style="font-size:12px">${esc(o.text)}</div>`;
    else this.obj.innerHTML = `<div class="h">${ICON.contract.replace('<svg', '<svg width="14" height="14"')} Contract</div><div class="dim" style="font-size:12px">No active contract. Open the board (J) or visit HQ.</div>`;
    // speed
    const kmh = Math.abs(S.speed);
    const shown = imperial() ? kmh * 0.6214 : kmh;
    this.spdTxt.innerHTML = `${Math.round(shown)}<small>${imperial() ? 'MPH' : 'KM/H'}</small>`;
    this.gear.textContent = S.reverse ? 'R' : kmh < 1 ? 'N' : 'D' + S.gearN;
    this.drawDial(shown / (imperial() ? 120 : 200), S.rpm / 6000);
    // gauges
    this.fuel.querySelector('i').style.width = Math.round(v.fuel * 100) + '%';
    this.fuel.querySelector('.bar').className = 'bar ' + (v.fuel < 0.2 ? 'red' : 'green');
    this.dmg.querySelector('i').style.width = Math.round((1 - v.damage) * 100) + '%';
    this.dmg.querySelector('.bar').className = 'bar ' + (v.damage > 0.6 ? 'red' : v.damage > 0.3 ? 'gold' : '');
    // action availability
    const avail = S.avail;
    for (const k in this.btn) { this.btn[k].classList.toggle('hidden', avail[k] === null); this.btn[k].style.opacity = avail[k] === false ? 0.4 : 1; this.btn[k].classList.toggle('active', !!S.activeActs[k]); }
    // banners
    const ban = [];
    if (S.warning) ban.push(`<div class="banner">${S.warning}</div>`);
    if (S.notice) ban.push(`<div class="banner info">${S.notice}</div>`);
    this.center.innerHTML = ban.join('');
    if (S.prompt) { this.prompt.innerHTML = S.prompt; this.prompt.classList.remove('hidden'); } else this.prompt.classList.add('hidden');
    if (S.meter) { this.meter.firstChild.textContent = S.meter.label; this.meter.querySelector('i').style.width = Math.round(S.meter.v * 100) + '%'; this.meter.classList.remove('hidden'); } else this.meter.classList.add('hidden');
    this.drawRoute(S);
    void def; void hasEquip;
  }
  drawDial(f, rpmF) {
    const c = this.dial, x = c.getContext('2d'), W = c.width, H = c.height;
    x.clearRect(0, 0, W, H);
    const cx = 150, cy = 150, r = 128, a0 = Math.PI * 1.02, a1 = Math.PI * 1.98;
    x.lineWidth = 16; x.strokeStyle = 'rgba(8,12,24,0.85)'; x.beginPath(); x.arc(cx, cy, r, a0, a1); x.stroke();
    x.lineWidth = 10; const g = x.createLinearGradient(20, 0, 280, 0); g.addColorStop(0, '#2f7cf6'); g.addColorStop(0.7, '#5aa0ff'); g.addColorStop(0.86, '#ffb03a'); g.addColorStop(1, '#ff4a3a');
    x.strokeStyle = g; x.beginPath(); x.arc(cx, cy, r, a0, a0 + (a1 - a0) * clamp(f, 0, 1)); x.stroke();
    x.strokeStyle = 'rgba(255,255,255,0.65)'; x.lineWidth = 3;
    for (let i = 0; i <= 12; i++) { const a = a0 + (a1 - a0) * i / 12; const r0 = i % 3 ? r - 18 : r - 26; x.beginPath(); x.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); x.lineTo(cx + Math.cos(a) * (r - 10), cy + Math.sin(a) * (r - 10)); x.stroke(); }
    x.strokeStyle = '#ff3a2a'; x.lineWidth = 6; x.beginPath(); x.arc(cx, cy, r - 30, a0 + (a1 - a0) * 0.82, a1); x.stroke();
    x.strokeStyle = 'rgba(255,200,120,0.8)'; x.lineWidth = 4; x.beginPath(); x.arc(cx, cy, r - 30, a0, a0 + (a1 - a0) * clamp(rpmF, 0, 1) * 0.98); x.stroke();
  }
  drawRoute(S) {
    const c = this.routeCv, x = c.getContext('2d'), W = c.width, H = c.height;
    x.clearRect(0, 0, W, H);
    const pad = 20, L = S.routeLen, toX = v => pad + (W - pad * 2) * clamp(v / L, 0, 1);
    x.fillStyle = 'rgba(40,56,90,0.9)'; x.fillRect(pad, H / 2 - 3, W - pad * 2, 6);
    x.font = '600 18px Barlow Condensed'; x.textAlign = 'center';
    for (const t of S.towns) { const tx = toX(t.x); x.fillStyle = '#8fa3c8'; x.fillRect(tx - 1, H / 2 - 9, 3, 18); if (t.size >= 2) { x.fillStyle = 'rgba(160,180,215,0.8)'; x.fillText(t.name.split(' ')[0], tx, 16); } }
    for (const st of S.stations) { const sx = toX(st.x); x.fillStyle = '#45d17a'; x.fillRect(sx - 4, H / 2 + 8, 8, 8); }
    if (S.hq) { const hx = toX(S.hq.x); x.fillStyle = '#f4c34a'; x.beginPath(); x.arc(hx, H / 2 + 14, 6, 0, 7); x.fill(); }
    for (const s of S.routeStorms) { const sx = toX(s.x); const r = clamp(s.r, 6, 60); const g = x.createRadialGradient(sx, H / 2, 0, sx, H / 2, r); g.addColorStop(0, s.tor ? 'rgba(255,40,40,0.95)' : s.col); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(sx - r, 0, r * 2, H); }
    for (const tr of S.tracks) { const tx = toX(tr.x); x.strokeStyle = 'rgba(220,220,230,0.8)'; x.lineWidth = 3; x.beginPath(); x.moveTo(tx - 6, H - 6); x.lineTo(tx + 6, 6); x.stroke(); }
    const px = toX(S.x);
    x.fillStyle = '#fff'; x.beginPath(); x.moveTo(px, H / 2 - 12); x.lineTo(px - 9, H / 2 + 10); x.lineTo(px + 9, H / 2 + 10); x.closePath(); x.fill();
    x.fillStyle = '#2f7cf6'; x.beginPath(); x.arc(px, H / 2 + 2, 5, 0, 7); x.fill();
    x.textAlign = 'right'; x.fillStyle = '#93a3c6'; x.fillText(S.highway, W - 6, H - 6);
  }
}
