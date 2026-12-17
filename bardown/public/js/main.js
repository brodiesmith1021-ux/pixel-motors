// BAR DOWN! client: screens, modals, HUD, and the glue between the network, the shot scene,
// the arena backdrop, audio and the local profile.
import * as store from './store.js';
import { Net } from './net.js';
import { Arena } from './arena.js';
import { Logo, LOGO_W } from './logo.js';
import { ShotScene, resetTitleCache } from './shot.js';
import { renderSkater, renderGoalie, SKATER_POSES as SP, GOALIE_POSES as GP, avatarCanvas } from './sprites.js';
import { CATALOG, RARITY, item, look } from './cosmetics.js';
import { icon, itemThumb } from './icons.js';
import { initAudio, sfx, setVolumes, setMuted, crowdSwell, playOrgan } from './audio.js';
import { SHOT_MS, TIERS, TIER_BY_ID } from '../shared/scoring.js';
import { QUESTION_BY_ID, QUESTIONS, buildQuestion } from '../shared/answerdb.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Number(n || 0).toLocaleString('en-US');
const S = () => store.get();
const finePointer = matchMedia('(pointer: fine)').matches;

// ---------------------------------------------------------------- core objects
const arena = new Arena($('#arena'));
const net = new Net(() => ({ id: S().id, token: S().token, profile: store.publicProfile(), serverUrl: S().settings.serverUrl }));
let room = null;
let screen = null;
let modal = null;
const recorded = new Map(); // roomId:matchId -> rewards summary
let lastChatAt = 0;

function fillIcons(root = document) {
  for (const el of root.querySelectorAll('[data-icon]')) if (!el.dataset.done) { el.innerHTML = icon(el.dataset.icon, Number(el.dataset.size) || 22); el.dataset.done = '1'; }
}
function paintAvatar(cv, avatar, bot = false) {
  const g = cv.getContext('2d'); cv.width = 32; cv.height = 32; g.imageSmoothingEnabled = false;
  g.drawImage(avatarCanvas(avatar || {}, bot), 0, 0);
}
function paintAll(root) { for (const cv of root.querySelectorAll('canvas[data-av]')) { const d = JSON.parse(cv.dataset.av); paintAvatar(cv, d.a, d.b); } }
const avAttr = (a, b = false) => esc(JSON.stringify({ a: a || {}, b }));

// ---------------------------------------------------------------- toasts
export function toast(msg, kind = '') {
  const el = document.createElement('div'); el.className = 'toast ' + kind; el.textContent = msg;
  $('#toast-root').appendChild(el);
  setTimeout(() => el.remove(), kind === 'err' ? 3600 : 2600);
  if (kind === 'err') sfx('error');
}

// ---------------------------------------------------------------- top bar
function updateTopbar() {
  const s = S(); const lp = store.levelProgress();
  $('#coins').textContent = fmt(s.coins);
  $('#lvl').textContent = 'LV ' + lp.level; $('#xpfill').style.width = `calc(${(lp.frac * 100).toFixed(1)}% - 4px)`;
  $('#level-pill').title = `Level ${lp.level} — ${lp.xp}/${lp.need} XP`;
  paintAvatar($('#tb-avatar'), store.avatar());
}
store.onChange(updateTopbar);

function updateStatus() {
  const el = $('#net-status');
  if (net.status === 'online') {
    const i = net.info || {};
    el.innerHTML = `<span class="on">● ONLINE</span> · ${fmt(i.online || 1)} skater${(i.online || 1) === 1 ? '' : 's'} online · ${fmt(i.questions)} questions · AI judge ${i.aiJudge ? 'ON' : 'off'}`;
  } else if (net.status === 'connecting') el.innerHTML = `<span>● CONNECTING…</span>`;
  else el.innerHTML = `<span class="off">● OFFLINE</span> · practice vs CPU available · online play needs the BAR DOWN! server`;
  if (screen && screen.name === 'home') screen.update();
}
async function pollInfo() {
  if (net.status !== 'online') return;
  const base = S().settings.serverUrl ? S().settings.serverUrl.replace(/\/$/, '') : '';
  try { const r = await fetch(base + '/api/info', { cache: 'no-store' }); const j = await r.json(); net.info = { ...net.info, online: j.online, aiJudge: j.aiJudge, questions: j.questions }; updateStatus(); } catch { /* ignore */ }
}
setInterval(pollInfo, 20000);

// ---------------------------------------------------------------- screens
const screenEl = $('#screen');
function show(name, ...args) {
  if (screen && screen.leave) screen.leave();
  screenEl.innerHTML = '';
  screenEl.className = 'fade-in';
  void screenEl.offsetWidth;
  screen = SCREENS[name](...args);
  screen.name = name;
  fillIcons(screenEl); paintAll(screenEl);
  document.body.dataset.screen = name;
  $('#chat-dot').classList.toggle('hidden', true);
  if (name !== 'home') sfx('whoosh');
}

let revealTable = null; // the player's choice to show/hide standings over the full-screen reveal
const SCREENS = {
  // ------------------------------------------------ main menu / lobby
  home() {
    screenEl.innerHTML = `
      <div class="home">
        <nav class="side left">
          <button class="btn btn-navy" data-action="leaderboard"><span data-icon="trophy"></span>LEADERBOARDS</button>
          <button class="btn btn-navy" data-action="daily"><span data-icon="gift"></span>DAILY REWARDS<i class="badge-dot hidden" id="daily-dot"></i></button>
          <button class="btn btn-navy" data-action="shop"><span data-icon="cart"></span>PRO SHOP</button>
          <button class="btn btn-navy" data-action="career"><span data-icon="chart"></span>CAREER</button>
          <button class="btn btn-navy" data-action="settings"><span data-icon="gear"></span>SETTINGS</button>
        </nav>
        <section class="center">
          <canvas class="logo" id="logo" aria-label="BAR DOWN! The hockey guessing game" role="img"></canvas>
          <button class="btn btn-green btn-xl" data-action="play" id="play-btn"><span data-icon="play" data-size="34"></span>PLAY</button>
          <div class="row">
            <button class="btn btn-blue btn-lg" data-action="create">CREATE PRIVATE ROOM</button>
            <button class="btn btn-blue btn-lg" data-action="join">JOIN ROOM</button>
          </div>
          <button class="btn btn-purple" data-action="practice"><span data-icon="puck"></span>PRACTICE VS CPU</button>
          <div class="icon-row">
            <button class="btn btn-navy" data-action="leaderboard"><span data-icon="trophy"></span>RANKS</button>
            <button class="btn btn-navy" data-action="daily"><span data-icon="gift"></span>DAILY</button>
            <button class="btn btn-navy" data-action="shop"><span data-icon="cart"></span>SHOP</button>
            <button class="btn btn-navy" data-action="career"><span data-icon="chart"></span>CAREER</button>
            <button class="btn btn-navy" data-action="settings"><span data-icon="gear"></span>SETUP</button>
          </div>
        </section>
        <aside class="side right">
          <div class="panel player-card">
            <canvas class="skater" id="home-skater" width="150" height="132"></canvas>
            <div class="nm" id="home-name"></div>
            <div class="small muted" id="home-sub"></div>
            <button class="btn btn-gold btn-sm" data-action="shop">CUSTOMIZE</button>
          </div>
          <button class="btn btn-navy" data-action="help"><span data-icon="help"></span>HOW TO PLAY</button>
        </aside>
      </div>`;
    const logo = new Logo($('#logo'));
    logo.reduceMotion = S().settings.reduceMotion;
    const sizeLogo = () => { const avail = Math.min(620, window.innerWidth * 0.94); const k = Math.max(1, Math.floor(avail / LOGO_W)); const c = $('#logo'); if (c) c.style.width = (avail / LOGO_W < 1 ? avail : LOGO_W * k) + 'px'; };
    sizeLogo(); window.addEventListener('resize', sizeLogo);
    const sk = $('#home-skater').getContext('2d'); sk.imageSmoothingEnabled = false;
    let acc = 0;
    const me = {
      update() {
        const s = S();
        $('#home-name').textContent = `${s.name} #${s.equip.number}`;
        $('#home-sub').textContent = `LEVEL ${s.level} · ${fmt(s.stats.games)} GAMES · ${fmt(s.stats.tiers.legendary)} BAR DOWNS`;
        const d = store.dailyState();
        $$('#daily-dot').forEach(e => e.classList.toggle('hidden', d.claimedToday));
        $('#play-btn').title = net.online ? 'Find a public match' : 'No server connected — practice vs CPU';
      },
      frame(now, dt) {
        logo.draw(dt);
        acc += dt;
        const p = SP.ready; const bob = S().settings.reduceMotion ? 0 : Math.round(Math.sin(acc * 3) * 1);
        sk.clearRect(0, 0, 150, 132);
        sk.drawImage(renderSkater({ ...p, top: [p.top[0], p.top[1] + bob], bot: [p.bot[0], p.bot[1] + bob] }, look(store.avatar())), 0, 0);
      },
      leave() { window.removeEventListener('resize', sizeLogo); },
    };
    me.update();
    arena.excite = 0.25;
    return me;
  },

  // ------------------------------------------------ room lobby (waiting room)
  room() {
    screenEl.innerHTML = `
      <div class="room">
        <div class="room-head" id="room-head"></div>
        <div class="panel"><div class="slots" id="slots"></div></div>
        <div class="room-side">
          <div class="panel stack" id="room-controls"></div>
          <div class="panel chat-box">
            <b>CHAT</b>
            <div class="chat-log" id="room-chat"></div>
            <form class="chat-form" id="room-chat-form" autocomplete="off"><input maxlength="120" placeholder="Chirp your opponents..." aria-label="Chat message"><button class="btn btn-blue btn-sm">SEND</button></form>
          </div>
        </div>
      </div>`;
    $('#room-chat-form').addEventListener('submit', e => { e.preventDefault(); const i = e.target.querySelector('input'); if (i.value.trim()) net.act('chat', { text: i.value }); i.value = ''; });
    let lastKey = '';
    const me = {
      update() {
        const r = room; if (!r) return;
        const myId = S().id; const host = r.hostId === myId; const mine = r.players.find(p => p.id === myId);
        const kind = r.practice ? 'PRACTICE' : r.isPublic ? 'PUBLIC MATCH' : 'PRIVATE ROOM';
        const head = `<h2>${kind}</h2>
          ${r.code ? `<span class="room-code" title="Room code">${esc(r.code)}</span><button class="btn btn-navy btn-sm" data-action="copy-code"><span data-icon="copy"></span>COPY</button>` : ''}
          <span class="spacer"></span>
          <span class="pill"><span data-icon="people"></span>${r.players.length}/8</span>
          <button class="btn btn-red btn-sm" data-action="leave-room">LEAVE</button>`;
        const key = head;
        if (key !== lastKey) { $('#room-head').innerHTML = head; lastKey = key; }
        // slots
        let html = '';
        for (let i = 0; i < 8; i++) {
          const p = r.players[i];
          if (!p) { html += `<div class="slot empty">${r.isPublic ? 'SEARCHING…' : 'OPEN SLOT'}</div>`; continue; }
          const tags = [p.id === r.hostId && !r.isPublic ? '<span class="badge host">HOST</span>' : '', p.isBot ? `<span class="badge cpu">CPU · ${esc((p.skill || 'pro').toUpperCase())}</span>` : '', p.id === myId ? '<span class="badge you">YOU</span>' : ''].join(' ');
          html += `<div class="slot ${p.ready ? 'ready' : ''}">
            ${host && p.id !== myId && !r.isPublic ? `<button class="kick" data-action="kick" data-id="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">✕</button>` : ''}
            <canvas data-av="${avAttr(p.avatar, p.isBot)}"></canvas>
            <div class="nm">${esc(p.name)}</div>
            <div>${tags}</div>
            <div class="state ${p.ready ? 'tier-uncommon' : 'muted'}">${p.isBot ? 'READY' : p.ready ? '✔ READY' : (p.id === r.hostId && !r.isPublic ? 'HOST' : 'NOT READY')} · LV ${p.level || 1}</div>
          </div>`;
        }
        $('#slots').innerHTML = html; paintAll($('#slots'));
        // controls
        const st = r.settings;
        const canEdit = host && !r.isPublic;
        const seg = (k, vals, label, fmtv = v => v) => `<div class="field"><label>${label}</label><div class="seg">${vals.map(v => `<button class="btn btn-sm ${st[k] === v ? 'on btn-gold' : 'btn-navy'}" ${canEdit ? `data-action="set" data-k="${k}" data-v="${v}"` : 'disabled'}>${fmtv(v)}</button>`).join('')}</div></div>`;
        const humans = r.players.filter(p => !p.isBot && p.connected);
        let startInfo = '';
        if (r.isPublic) {
          const left = r.autostartAt ? Math.max(0, Math.ceil((r.autostartAt - net.serverNow()) / 1000)) : null;
          startInfo = humans.length < 2 ? `<p class="small muted">Waiting for real players to join… you can also start solo.</p>` : `<p class="small">Starts when everyone is ready${left !== null ? ` or in <b id="autostart">${left}</b>s` : ''}.</p>`;
        }
        const notReady = humans.filter(p => p.id !== r.hostId && !p.ready).length;
        $('#room-controls').innerHTML = `
          ${seg('rounds', [5, 10, 15], 'QUESTIONS')}
          ${seg('answerTime', [15, 20, 30, 45], 'SECONDS TO ANSWER', v => v + 's')}
          ${seg('revealSpeed', [1, 1.5], 'SHOT REPLAY SPEED', v => v === 1 ? 'NORMAL' : 'FAST')}
          ${startInfo}
          ${(!host || r.isPublic) && mine ? `<button class="btn ${mine.ready ? 'btn-gold' : 'btn-green'} btn-block" data-action="ready">${mine.ready ? '✔ READY!' : 'READY UP'}</button>` : ''}
          ${(host && !r.isPublic) || (r.isPublic && humans.length < 2) ? `<button class="btn btn-green btn-lg btn-block" data-action="start" ${notReady && !r.isPublic ? 'title="Waiting for players to ready up"' : ''}>${r.isPublic ? 'START SOLO' : 'START MATCH'}</button>` : ''}
          ${host && !r.isPublic ? `<div class="field"><label>ADD CPU PLAYER (CLEARLY LABELLED — NOT REAL PEOPLE)</label><div class="seg"><button class="btn btn-sm btn-navy" data-action="addbot" data-skill="0">ROOKIE</button><button class="btn btn-sm btn-navy" data-action="addbot" data-skill="1">PRO</button><button class="btn btn-sm btn-navy" data-action="addbot" data-skill="2">ALL-STAR</button></div></div>` : ''}
          ${r.code ? `<p class="small muted">Share code <b>${esc(r.code)}</b> with friends — they tap JOIN ROOM.</p>` : ''}`;
        fillIcons(screenEl);
        renderChat($('#room-chat'), r.chat);
      },
      frame() {
        const el = $('#autostart'); if (el && room?.autostartAt) el.textContent = Math.max(0, Math.ceil((room.autostartAt - net.serverNow()) / 1000));
      },
    };
    me.update();
    return me;
  },

  // ------------------------------------------------ 3-2-1
  countdown() {
    screenEl.innerHTML = `<div class="big-center"><h2 id="cd-sub"></h2><div class="count-num" id="cd-num">3</div><p class="small muted">Give the answer nobody else will think of. Rare answers go BAR DOWN!</p></div>`;
    $('#cd-sub').textContent = `${room.isPublic ? 'PUBLIC MATCH' : room.practice ? 'PRACTICE' : 'PRIVATE MATCH'} · ${room.totalRounds} QUESTIONS`;
    let last = null;
    return {
      update() {},
      frame() {
        const rem = room.phaseEndsAt - net.serverNow();
        const n = Math.ceil((rem - 500) / 1000);
        const label = n > 0 ? String(Math.min(3, n)) : 'FACE-OFF!';
        if (label !== last) {
          last = label; const el = $('#cd-num'); el.textContent = label; el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
          sfx(n > 0 ? 'countdown' : 'go');
        }
      },
    };
  },

  // ------------------------------------------------ question
  question() {
    const r = room;
    screenEl.innerHTML = `
      <div class="hud">
        <span class="pill">ROUND: <b id="q-round"></b></span>
        <span class="pill clock" id="q-clock"><span data-icon="clock"></span><b id="q-time">00:00</b></span>
        <span class="pill"><span data-icon="people"></span>PLAYERS: <b id="q-players"></b></span>
      </div>
      <div class="panel qcard"><div class="qtext" id="q-text"></div><div class="hint small">Rarer answers = more points · duplicates lose points · it must be a real answer</div></div>
      <div class="timebar"><i id="q-bar"></i></div>
      <form class="answer-row" id="answer-form" autocomplete="off">
        <input class="input" id="answer" maxlength="60" placeholder="Type your answer..." aria-label="Your answer" autocapitalize="off" spellcheck="false" enterkeyhint="send">
        <button class="btn btn-blue btn-lg" id="submit-btn">SUBMIT</button>
      </form>
      <div class="panel locked hidden" id="locked"></div>
      <div class="chips" id="chips"></div>`;
    $('#q-text').textContent = r.question?.text || '';
    $('#q-round').textContent = `${r.round}/${r.totalRounds}`;
    const form = $('#answer-form'), input = $('#answer'), btn = $('#submit-btn');
    let pending = false;
    form.addEventListener('submit', e => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) { toast('Type an answer first', 'err'); input.focus(); return; }
      if (pending) return;
      pending = true; btn.disabled = true; input.disabled = true;
      net.act('submit', { text });
      sfx('submit');
    });
    if (finePointer) setTimeout(() => input.focus(), 60);
    let lastSec = null;
    const me = {
      unlock() { pending = false; btn.disabled = false; input.disabled = false; },
      update() {
        const r2 = room;
        const active = r2.players.filter(p => p.connected);
        $('#q-players').textContent = `${r2.submittedCount}/${active.length}`;
        if (!me.allIn && active.length > 1 && r2.submittedCount >= active.length) { me.allIn = true; const d = document.createElement('div'); d.className = 'all-in'; d.textContent = 'ALL IN!'; screenEl.appendChild(d); sfx('go'); setTimeout(() => d.remove(), 1400); }
        if (r2.youSubmitted) {
          form.classList.add('hidden');
          const waiting = active.filter(p => !p.submitted).length;
          const lk = $('#locked'); lk.classList.remove('hidden');
          lk.innerHTML = `LOCKED IN: <b>${esc(r2.yourAnswer)}</b><div class="small muted">${waiting ? `Waiting for ${waiting} player${waiting > 1 ? 's' : ''}…` : 'Everyone is in!'}</div>`;
        }
        $('#chips').innerHTML = r2.players.map(p => `<span class="chip ${p.submitted ? 'done' : ''} ${p.connected ? '' : 'gone'}"><canvas data-av="${avAttr(p.avatar, p.isBot)}"></canvas>${esc(p.name)}${p.hot >= 2 ? icon('fire', 14) : ''} ${p.submitted ? icon('check', 14) : '…'}</span>`).join('');
        paintAll($('#chips'));
      },
      frame() {
        const rem = Math.max(0, room.phaseEndsAt - net.serverNow());
        const sec = Math.ceil(rem / 1000);
        $('#q-time').textContent = `00:${String(sec).padStart(2, '0')}`;
        $('#q-bar').style.width = `calc(${Math.min(100, rem / (room.settings.answerTime * 10)).toFixed(2)}% - 4px)`;
        const urgent = sec <= 5;
        $('#q-clock').classList.toggle('urgent', urgent && !room.youSubmitted);
        if (sec !== lastSec) { if (urgent && sec > 0 && !room.youSubmitted) sfx('urgent'); else if (sec > 0 && sec % 5 === 0) sfx('tick'); lastSec = sec; }
      },
    };
    me.update();
    return me;
  },

  judging() {
    screenEl.innerHTML = `<div class="big-center"><div class="puck-spin"></div><h2>THE REFS ARE REVIEWING…</h2><p class="small muted">Checking every answer against the answer book${net.info?.aiJudge && !room.practice ? ' (and the AI judge for anything new)' : ''}</p></div>`;
    return { update() {} };
  },

  // ------------------------------------------------ shot reveal
  reveal() {
    screenEl.innerHTML = `
      <div class="rv-full ${revealTable ? 'tbl' : ''}" id="rv">
        <canvas id="shot"></canvas>
        <div class="rv-wipe" id="rv-wipe"></div>
        <div class="rv-top">
          <div class="rv-pills"><span class="pill">ROUND <b>${room.round}/${room.totalRounds}</b></span><span class="pill" id="rv-count"></span></div>
          <div class="rv-q">${esc(room.question?.text || '')}</div>
          <div class="rv-btns"><button class="btn btn-navy btn-sm" data-action="rv-table" title="Show or hide the standings (T)">${icon('chart', 16)} TABLE</button><button class="btn btn-navy btn-sm" data-action="fullscreen" title="Full screen (F)">⛶</button><button class="btn btn-gold btn-sm skip-btn" data-action="skip" id="rv-skip" title="Skip (Space)">SKIP ▸▸</button></div>
        </div>
        <div class="rv-shooter panel" id="shooter"><canvas id="sh-av"></canvas><div class="who"><div class="nm" id="sh-name"></div><div class="ans" id="sh-ans"></div><div class="why" id="sh-why"></div></div><div class="pts" id="sh-pts"></div></div>
        <aside class="rv-side panel feed" id="feed"></aside>
      </div>`;
    const scene = new ShotScene($('#shot'));
    scene.reduceMotion = S().settings.reduceMotion;
    const results = room.results || [];
    const speed = room.settings.revealSpeed || 1;
    const durs = results.map(r => SHOT_MS[r.tier] / speed);
    const startAt = room.phaseStartedAt;
    let cur = -1, ptsShown = false;
    const onEvent = ev => {
      sfx(ev);
      if (ev === 'goal' || ev === 'legendGoal') { arena.excite = 1; arena.flash = ev === 'legendGoal' ? 1 : 0.5; }
      if (ev === 'post') arena.excite = 0.6;
    };
    let lastOrder = null;
    const renderFeed = (finished = false) => {
      const shown = i => i < cur || (i === cur && ptsShown) || finished;
      // live standings: everyone's total minus the points still to be revealed this round
      const pending = {}; results.forEach((r, i) => { if (!shown(i)) pending[r.playerId] = (pending[r.playerId] || 0) + r.points; });
      const before = {}; results.forEach(r => { before[r.playerId] = (r.total ?? 0) - r.points; });
      const stand = room.players.map(p => ({ ...p, live: p.score - (pending[p.id] || 0), gain: (p.score - (pending[p.id] || 0)) - (before[p.id] ?? p.score) })).sort((a, b) => b.live - a.live);
      // the streak only shows once this round's shot for that player has been revealed
      const liveHot = p => { const k = results.findIndex(r => r.playerId === p.id); return k >= 0 && !shown(k) ? Math.max(0, (p.hot || 0) - 1) : p.hot || 0; };
      const order = stand.map(p => p.id).join(',');
      const moved = lastOrder && lastOrder !== order ? new Map(lastOrder.split(',').map((id, k) => [id, k])) : null;
      lastOrder = order;
      $('#feed').innerHTML = '<b>SHOTS</b>' + results.map((r, i) => {
        const done = shown(i);
        return `<div class="row ${i > cur && !finished ? 'pending' : ''} ${i === cur && !finished ? 'now' : ''}"><canvas data-av="${avAttr(r.avatar)}" style="width:24px;height:24px"></canvas><span class="a">${esc(r.name)}${done ? ` · <span class="tier-${r.tier}">${esc(r.display || r.text || '—')}</span>` : ''}</span><span class="p tier-${done ? r.tier : 'miss'}">${done ? '+' + r.points : '?'}</span></div>`;
      }).join('') + `<b class="st-h">STANDINGS</b><div class="standings">${stand.map((p, k) => {
        const up = moved && moved.has(p.id) && moved.get(p.id) > k;
        return `<div class="srow ${p.id === S().id ? 'me' : ''} ${up ? 'up' : ''}"><span class="rk">${k === 0 ? icon('crown', 16) : k + 1}</span><span class="a">${esc(p.name)}${liveHot(p) >= 2 ? ` <span class="fire" title="ON FIRE: ${liveHot(p)} big shots in a row">${icon('fire', 14)}</span>` : ''}</span>${p.gain > 0 ? `<span class="gain">+${p.gain}</span>` : ''}<span class="tot">${fmt(p.live)}</span></div>`;
      }).join('')}</div>` + (finished ? `<div class="next-up">${room.round >= room.totalRounds ? 'FINAL RESULTS NEXT…' : 'NEXT QUESTION COMING UP…'}</div>` : '');
      paintAll($('#feed'));
    };
    let finishedShown = false;
    const total = durs.reduce((a, b) => a + b, 0);
    const setShooter = i => {
      const r = results[i];
      paintAvatar($('#sh-av'), r.avatar);
      const card = $('#shooter'); card.style.animation = 'none'; void card.offsetWidth; card.style.animation = '';
      $('#sh-name').textContent = r.name + (r.playerId === S().id ? ' (YOU)' : '');
      $('#sh-ans').textContent = r.text ? `“${r.text}”` : '(no answer)';
      $('#sh-why').textContent = '';
      $('#sh-pts').textContent = ''; $('#sh-pts').className = 'pts';
      $('#rv-count').textContent = `SHOT ${i + 1}/${results.length}`;
    };
    const revealPts = i => {
      const r = results[i];
      $('#sh-pts').textContent = '+' + r.points; $('#sh-pts').className = `pts show tier-${r.tier}`;
      const why = !r.valid ? (r.reason || 'No answer') : [r.display && r.display.toLowerCase() !== String(r.text).toLowerCase() ? `Counted as ${r.display}` : '', r.dupes ? `${r.dupes + 1} players said it — duplicate penalty` : '', r.source === 'ai' ? 'Verified by the AI judge' : ''].filter(Boolean).join(' · ');
      $('#sh-why').textContent = why;
      if (r.playerId === S().id && r.tier === 'legendary') toast('YOU WENT BAR DOWN!', 'good');
      if (r.hot >= 2) { toast(`${r.playerId === S().id ? 'YOU ARE' : String(r.name).toUpperCase() + ' IS'} ON FIRE! ${r.hot} IN A ROW`, 'good'); sfx('levelup'); }
    };
    const me = {
      update() {
        const humans = room.players.filter(p => !p.isBot && p.connected).length;
        const b = $('#rv-skip'); if (!b) return;
        b.textContent = room.youSkipped ? (humans > 1 ? `WAITING ${room.skipVotes || 0}/${humans}` : 'SKIPPING…') : humans > 1 ? `SKIP ▸▸ ${room.skipVotes || 0}/${humans}` : 'SKIP ▸▸';
        b.disabled = !!room.youSkipped;
      },
      frame(now) {
        if (!results.length) return;
        if (!finishedShown && net.serverNow() - startAt >= total) { finishedShown = true; ptsShown = true; renderFeed(true); $('#rv')?.classList.add('tbl'); }
        let el = net.serverNow() - startAt, i = 0;
        while (i < durs.length - 1 && el >= durs[i]) { el -= durs[i]; i++; }
        if (i !== cur) {
          cur = i; ptsShown = false;
          const goalie = results.length > 1 ? results[(i + 1) % results.length].avatar : null;
          scene.play(results[i], { elapsed: Math.max(0, el) * speed, speed, goalieAvatar: goalie, onEvent });
          setShooter(i); if (!finishedShown) renderFeed();
          if (i > 0 && !S().settings.reduceMotion) { const w = $('#rv-wipe'); w.className = 'rv-wipe tier-bg-' + results[i - 1].tier; void w.offsetWidth; w.classList.add('go'); }
        }
        scene.frame(now);
        if (!ptsShown && scene.frac >= scene.P.title) { ptsShown = true; revealPts(cur); renderFeed(); }
      },
    };
    me.update();
    return me;
  },

  // ------------------------------------------------ round scoreboard
  scoreboard() {
    const r = room;
    const res = r.results || [];
    const byId = Object.fromEntries(res.map((x, i) => [x.playerId, { ...x, i }]));
    const rows = r.players.slice().sort((a, b) => b.score - a.score);
    const q = QUESTION_BY_ID.get(r.question?.id);
    const popular = q ? buildQuestion(q).answers.slice(0, 3).map(a => a.name) : [];
    const myId = S().id;
    let place = 0, prev = null;
    screenEl.innerHTML = `
      <div class="board panel">
        <div class="board-title"><h2>ROUND ${r.round} OF ${r.totalRounds}</h2><div class="q">${esc(r.question?.text || '')}</div></div>
        <table class="table"><tbody>${rows.map((p, i) => {
          if (p.score !== prev) place = i + 1; prev = p.score;
          const x = byId[p.id];
          return `<tr class="${p.id === myId ? 'me' : ''} ${i === 0 ? 'top' : ''}">
            <td class="rk">${place === 1 ? icon('crown', 22) : place}</td>
            <td class="av"><canvas data-av="${avAttr(p.avatar, p.isBot)}"></canvas></td>
            <td class="nm">${esc(p.name)}${p.isBot ? ' <span class="badge cpu">CPU</span>' : ''}</td>
            <td class="ans ans-col">${x ? esc(x.display || x.text || '—') : '—'}</td>
            <td class="pt">${x ? `<span class="badge ${x.tier}">${TIER_BY_ID[x.tier].shot}</span> <span class="tier-${x.tier}">+${x.points}</span> <button class="replay" data-action="replay" data-i="${x.i}" title="Replay shot">▶</button>` : ''}</td>
            <td class="tot">${fmt(p.score)}</td></tr>`;
        }).join('')}</tbody></table>
        ${popular.length ? `<p class="popular small muted">MOST COMMON ANSWERS: ${popular.map(esc).join(' · ')}</p>` : ''}
        <p class="next-in" id="next-in"></p>
      </div>`;
    return {
      update() {},
      frame() {
        const s = Math.max(0, Math.ceil((room.phaseEndsAt - net.serverNow()) / 1000));
        $('#next-in').textContent = room.round >= room.totalRounds ? `FINAL RESULTS IN ${s}…` : `NEXT QUESTION IN ${s}…`;
      },
    };
  },

  // ------------------------------------------------ final standings
  final() {
    const r = room;
    const st = r.final?.standings || [];
    const myId = S().id;
    const key = r.id + ':' + r.matchId;
    const rw = recorded.get(key);
    const top = [st[1], st[0], st[2]];
    const mine = st.find(s => s.id === myId);
    const hl = highlights(r.final);
    screenEl.innerHTML = `
      <div class="final">
        <h2>${mine && mine.place === 1 && st.length > 1 ? 'YOU WIN!' : 'FINAL HORN'}</h2>
        <div class="podium panel">${top.map((p, k) => p ? `<div class="pod p${[2, 1, 3][k]}"><canvas data-av="${avAttr(p.avatar, p.isBot)}"></canvas><div class="nm">${esc(p.name)}</div><div class="sc">${fmt(p.score)}</div><div class="block">${[2, 1, 3][k]}</div></div>` : '').join('')}</div>
        ${rw ? `<div class="rewards">
          <div class="panel reward"><div class="small">COINS</div><div class="v">+${rw.coins}</div></div>
          <div class="panel reward"><div class="small">XP</div><div class="v">+${rw.xp}</div></div>
          <div class="panel reward"><div class="small">${rw.levelUps ? 'LEVEL UP!' : 'LEVEL'}</div><div class="v">${rw.level}</div></div>
          ${mine ? `<div class="panel reward"><div class="small">BEST SHOT</div><div class="v">${mine.stats.best || 0}</div><div class="small muted">${esc(mine.stats.bestAnswer || '')}</div></div>` : ''}
        </div>
        ${rw && !rw.counted ? '<p class="small muted">Wins and streaks only count in matches against other real players.</p>' : ''}` : ''}
        ${hl.length ? `<div class="final-hl">
          <div class="panel potg"><div class="potg-h">PLAY OF THE GAME</div><div class="stage"><canvas id="potg"></canvas></div><div class="potg-cap" id="potg-cap"></div></div>
          <div class="panel hl-list"><b>HIGHLIGHT REEL</b>${hl.map((h, k) => `<div class="row"><span class="rk">${k + 1}</span><canvas data-av="${avAttr(h.avatar)}" style="width:24px;height:24px"></canvas><span class="a">${esc(h.name)} · <span class="tier-${h.tier}">${esc(h.display || h.text)}</span><span class="small muted"> R${h.round}</span></span><span class="badge ${h.tier}">${TIER_BY_ID[h.tier].shot}</span><span class="p tier-${h.tier}">+${h.points}</span><button class="replay" data-action="hl" data-i="${k}" title="Replay">▶</button></div>`).join('')}</div>
        </div>` : ''}
        <div class="board panel"><table class="table"><tbody>${st.map(p => `<tr class="${p.id === myId ? 'me' : ''}"><td class="rk">${p.place}</td><td class="av"><canvas data-av="${avAttr(p.avatar, p.isBot)}"></canvas></td><td class="nm">${esc(p.name)}${p.isBot ? ' <span class="badge cpu">CPU</span>' : ''}${p.connected === false ? ' <span class="small muted">(left)</span>' : ''}</td><td class="ans ans-col small">${(p.stats.legendary || 0)} BAR DOWN · ${(p.stats.epic || 0)} TOP SHELF</td><td class="tot">${fmt(p.score)}</td></tr>`).join('')}</tbody></table></div>
        <div class="row" id="final-actions" style="display:flex;gap:14px;flex-wrap:wrap;justify-content:center"></div>
        <p class="small muted" id="final-note"></p>
      </div>`;
    const me = {
      ended: false,
      update() {
        const host = room && room.hostId === myId;
        let html = '';
        if (r.practice) html = `<button class="btn btn-green btn-lg" data-action="again">PLAY AGAIN</button><button class="btn btn-navy btn-lg" data-action="home">MAIN MENU</button>`;
        else if (r.isPublic) html = `<button class="btn btn-green btn-lg" data-action="play">PLAY AGAIN</button><button class="btn btn-navy btn-lg" data-action="home">MAIN MENU</button>`;
        else html = `${host && !me.ended ? '<button class="btn btn-green btn-lg" data-action="to-lobby">BACK TO ROOM</button>' : ''}<button class="btn btn-navy btn-lg" data-action="home">MAIN MENU</button>`;
        $('#final-actions').innerHTML = html;
        $('#final-note').textContent = !r.isPublic && !r.practice && !host && !me.ended ? 'Waiting for the host… the room re-opens automatically.' : '';
      },
    };
    me.update();
    if (hl.length) {
      const sc = new ShotScene($('#potg')); sc.reduceMotion = S().settings.reduceMotion;
      let k = -1, holdUntil = 0;
      const next = () => {
        k = (k + 1) % Math.min(3, hl.length); const h = hl[k];
        sc.play(h, { goalieAvatar: (hl[k + 1] || hl[0]).avatar });
        $('#potg-cap').innerHTML = `<b>${esc(h.name)}</b> — “${esc(h.display || h.text)}” <span class="tier-${h.tier}">+${h.points}</span><div class="small muted">ROUND ${h.round}: ${esc(h.question)}</div>`;
        holdUntil = 0;
      };
      next();
      me.frame = now => {
        if (!$('#potg')) return;
        sc.frame(now);
        if (sc.done) { if (!holdUntil) holdUntil = now + 1600; else if (now > holdUntil) next(); }
      };
    }
    arena.excite = 1;
    if (mine && mine.place === 1) { playOrgan(); crowdSwell(0.5, 2); }
    return me;
  },
};

function renderChat(el, chat = []) {
  if (!el) return;
  const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 10;
  el.innerHTML = chat.map(m => m.from ? `<div><b>${esc(m.from)}:</b> ${esc(m.text)}</div>` : `<div class="sys">${esc(m.text)}</div>`).join('');
  if (atBottom) el.scrollTop = el.scrollHeight;
}

// ---------------------------------------------------------------- room state handling
const PHASE_SCREEN = { lobby: 'room', countdown: 'countdown', question: 'question', judging: 'judging', reveal: 'reveal', scoreboard: 'scoreboard', final: 'final' };
let phaseKey = '';
function onRoom(r) {
  room = r;
  const key = `${r.id}|${r.matchId}|${r.phase}|${r.round}`;
  const entered = key !== phaseKey; phaseKey = key;
  if (entered && r.phase === 'final' && r.final) recordFinal(r);
  const want = PHASE_SCREEN[r.phase];
  if (!screen || screen.name !== want || entered && want !== 'room' && want !== 'final') show(want); else screen.update();
  // chat drawer & unread dot
  renderChat($('#chat-log'), r.chat);
  const last = r.chat.length ? r.chat[r.chat.length - 1].at : 0;
  if (last > lastChatAt) { if ($('#chat-drawer').classList.contains('hidden') && screen.name !== 'room' && r.chat[r.chat.length - 1].from) $('#chat-dot').classList.remove('hidden'); lastChatAt = last; }
}
function recordFinal(r) {
  const key = r.id + ':' + r.matchId;
  if (recorded.has(key)) return;
  const st = r.final.standings; const mine = st.find(s => s.id === S().id);
  if (!mine || !r.final.rounds) { recorded.set(key, null); return; }
  const before = S().level;
  const rw = store.recordMatch({ standing: mine, players: st.length, humans: st.filter(s => !s.isBot).length, practice: !!r.practice });
  recorded.set(key, rw);
  setTimeout(() => { sfx('coin'); if (rw.level > before) { sfx('levelup'); toast(`LEVEL UP! You're now level ${rw.level}`, 'good'); } }, 600);
}

net.on('state', onRoom);
net.on('left', reason => {
  room = null; $('#chat-drawer').classList.add('hidden');
  if (screen && screen.name === 'final') { screen.ended = true; screen.update(); }
  else show('home');
  if (reason) toast(reason);
});
net.on('error', (msg, ctx) => {
  toast(msg, 'err');
  if (ctx === 'submit' && screen && screen.unlock) screen.unlock();
});
net.on('status', updateStatus);
net.on('leaderboard', m => { if (modal && modal.onLeaderboard) modal.onLeaderboard(m); });

// ---------------------------------------------------------------- modals
function openModal(html, { wide = false, onClose = null, frame = null } = {}) {
  closeModal();
  const root = $('#modal-root');
  root.innerHTML = `<div class="backdrop"><div class="panel modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">${html}</div></div>`;
  const el = root.querySelector('.modal');
  root.querySelector('.backdrop').addEventListener('mousedown', e => { if (e.target === e.currentTarget) closeModal(); });
  fillIcons(el); paintAll(el);
  modal = { el, onClose, frame };
  const first = el.querySelector('input, button.btn'); if (first && finePointer) first.focus();
  return modal;
}
function closeModal() {
  if (!modal) return;
  const m = modal; modal = null;
  $('#modal-root').innerHTML = '';
  if (m.onClose) m.onClose();
}
const head = (title, iconName) => `<div class="modal-head"><h2>${iconName ? icon(iconName, 26) + ' ' : ''}${title}</h2><button class="x-btn" data-action="close" aria-label="Close">${icon('close', 14)}</button></div>`;

function segHtml(name, vals, cur, fmtv = v => v) {
  return `<div class="seg" data-seg="${name}">${vals.map(v => `<button type="button" class="btn btn-sm ${v === cur ? 'on' : 'btn-navy'}" data-v="${v}">${fmtv(v)}</button>`).join('')}</div>`;
}
function wireSegs(el, state) {
  for (const s of $$('[data-seg]', el)) s.addEventListener('click', e => {
    const b = e.target.closest('button[data-v]'); if (!b) return;
    state[s.dataset.seg] = isNaN(Number(b.dataset.v)) ? b.dataset.v : Number(b.dataset.v);
    for (const x of $$('button', s)) { const on = x === b; x.classList.toggle('on', on); x.classList.toggle('btn-navy', !on); }
  });
}

function openCreate() {
  const st = { rounds: 10, answerTime: 20, revealSpeed: 1 };
  const m = openModal(`${head('CREATE PRIVATE ROOM')}
    <div class="field"><label>QUESTIONS</label>${segHtml('rounds', [5, 10, 15], 10)}</div>
    <div class="field"><label>SECONDS TO ANSWER</label>${segHtml('answerTime', [15, 20, 30, 45], 20, v => v + 's')}</div>
    <div class="field"><label>SHOT REPLAY SPEED</label>${segHtml('revealSpeed', [1, 1.5], 1, v => v === 1 ? 'NORMAL' : 'FAST')}</div>
    <p class="small muted">You'll get a 5-letter code to share. Up to 8 players. You can add labelled CPU players to fill the room.</p>
    <button class="btn btn-green btn-lg btn-block" id="do-create">CREATE ROOM</button>`);
  wireSegs(m.el, st);
  $('#do-create', m.el).addEventListener('click', () => { closeModal(); try { net.create(st); } catch (e) { toast(e.message, 'err'); } });
}
function openJoin() {
  const m = openModal(`${head('JOIN ROOM')}
    <form id="join-form" class="stack" autocomplete="off">
      <div class="field"><label>ROOM CODE</label><input class="input" id="join-code" maxlength="5" placeholder="ABCDE" style="text-transform:uppercase;letter-spacing:8px;font-size:30px;text-align:center" autocapitalize="characters" spellcheck="false"></div>
      <button class="btn btn-green btn-lg btn-block">JOIN</button>
    </form>`);
  $('#join-code', m.el).focus();
  $('#join-form', m.el).addEventListener('submit', e => {
    e.preventDefault();
    const code = $('#join-code', m.el).value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 5) { toast('Room codes are 5 characters', 'err'); return; }
    closeModal();
    try { net.join(code); } catch (err) { toast(err.message, 'err'); }
  });
}
function openPractice(note = '') {
  const st = { rounds: 10, answerTime: 20, revealSpeed: 1, cpus: 3, skill: 1 };
  const m = openModal(`${head('PRACTICE VS CPU', 'puck')}
    ${note ? `<p>${note}</p>` : ''}
    <p class="small muted">CPU players are computer opponents and are always labelled CPU. Practice pays half coins and XP and doesn't touch online leaderboards.</p>
    <div class="field"><label>CPU OPPONENTS</label>${segHtml('cpus', [1, 3, 5, 7], 3)}</div>
    <div class="field"><label>CPU SKILL</label>${segHtml('skill', [0, 1, 2], 1, v => ['ROOKIE', 'PRO', 'ALL-STAR'][v])}</div>
    <div class="field"><label>QUESTIONS</label>${segHtml('rounds', [5, 10, 15], 10)}</div>
    <div class="field"><label>SECONDS TO ANSWER</label>${segHtml('answerTime', [15, 20, 30, 45], 20, v => v + 's')}</div>
    <button class="btn btn-green btn-lg btn-block" id="do-practice">DROP THE PUCK</button>`);
  wireSegs(m.el, st);
  $('#do-practice', m.el).addEventListener('click', () => {
    closeModal();
    net.startPractice({ rounds: st.rounds, answerTime: st.answerTime, revealSpeed: st.revealSpeed }, Array.from({ length: st.cpus }, (_, i) => st.skill === 1 ? [1, 0, 2][i % 3] : st.skill));
    net.act('start');
  });
}

const LB_TABS = [['global', 'ALL-TIME POINTS'], ['weekly', 'THIS WEEK'], ['legendary', 'MOST BAR DOWNS'], ['best', 'BEST MATCH'], ['wins', 'MOST WINS'], ['streak', 'LONGEST WIN STREAK']];
function openLeaderboard() {
  let cur = 'global';
  const m = openModal(`${head('LEADERBOARDS', 'trophy')}
    <div class="tabs" id="lb-tabs">${LB_TABS.map(([k, l]) => `<button class="tab ${k === cur ? 'on' : ''}" data-k="${k}">${l}</button>`).join('')}</div>
    <div class="lb-list" id="lb-list"><p class="muted">Loading…</p></div>
    <p class="small muted">Wins and streaks only count in matches with at least 2 real players. CPU practice never counts.</p>`, { wide: false });
  const load = k => { cur = k; $$('#lb-tabs .tab', m.el).forEach(t => t.classList.toggle('on', t.dataset.k === k)); $('#lb-list', m.el).innerHTML = '<p class="muted">Loading…</p>'; net.leaderboard(k); };
  $('#lb-tabs', m.el).addEventListener('click', e => { const t = e.target.closest('.tab'); if (t) { sfx('click'); load(t.dataset.k); } });
  m.onLeaderboard = msg => {
    if (msg.board !== cur) return;
    const list = $('#lb-list', m.el); if (!list) return;
    if (msg.offline) { list.innerHTML = `<p>Global leaderboards live on the BAR DOWN! server, and you're offline right now.</p><p class="small muted">Your personal bests are in CAREER.</p>`; return; }
    const myId = S().id;
    if (!msg.rows.length) { list.innerHTML = '<p class="muted">No entries yet — be the first!</p>'; return; }
    list.innerHTML = msg.rows.map((r, i) => `<div class="lb-row ${r.id === myId ? 'me' : ''}"><span class="r">#${i + 1}</span><span class="n">${esc(r.name)}${r.id === myId ? ' (YOU)' : ''}</span><b>${fmt(r.value)}</b></div>`).join('');
    const myIdx = msg.rows.findIndex(r => r.id === myId);
    if (myIdx < 0 && msg.you) list.innerHTML += `<p class="small muted">You're not in the top ${msg.rows.length} yet.</p>`;
  };
  load(cur);
}

function openDaily() {
  const render = () => {
    const d = store.dailyState();
    const ch = store.challenges();
    const m = openModal(`${head('DAILY REWARDS', 'gift')}
      <p class="small muted">Log in every day to climb the streak. Miss a day and it resets.</p>
      <div class="days">${d.rewards.map((amt, i) => {
        const got = d.claimedToday ? i <= d.day : i < d.day;
        const today = !d.claimedToday && i === d.day;
        return `<div class="day ${got ? 'got' : ''} ${today ? 'today' : ''}"><div class="small">DAY ${i + 1}</div>${icon('coin', 22)}<div class="amt">${amt}</div>${got ? icon('check', 14) : ''}</div>`;
      }).join('')}</div>
      <button class="btn ${d.claimedToday ? 'btn-navy' : 'btn-green'} btn-lg btn-block" id="claim" ${d.claimedToday ? 'disabled' : ''}>${d.claimedToday ? 'COME BACK TOMORROW' : `CLAIM ${d.rewards[d.day]} COINS`}</button>
      <h3>DAILY CHALLENGES</h3>
      <div class="stack">${ch.map(c => `<div class="chal"><div class="txt">${esc(c.text)}<div class="bar"><i style="width:calc(${Math.round(100 * c.progress / c.goal)}% - 4px)"></i></div><div class="small muted">${fmt(c.progress)}/${fmt(c.goal)}</div></div>
        <button class="btn btn-sm ${c.claimed ? 'btn-navy' : c.progress >= c.goal ? 'btn-gold' : 'btn-navy'}" data-ch="${c.id}" ${c.claimed || c.progress < c.goal ? 'disabled' : ''}>${c.claimed ? 'DONE' : icon('coin', 14) + ' ' + c.reward}</button></div>`).join('')}</div>
      <p class="small muted">Coins are earned only by playing — nothing in BAR DOWN! is for sale with real money, and gear is cosmetic only.</p>`);
    $('#claim', m.el).addEventListener('click', () => { try { const n = store.claimDaily(); sfx('coin'); toast(`+${n} coins!`, 'good'); render(); } catch (e) { toast(e.message, 'err'); } });
    for (const b of $$('[data-ch]', m.el)) b.addEventListener('click', () => { try { const n = store.claimChallenge(b.dataset.ch); sfx('coin'); toast(`Challenge complete! +${n} coins`, 'good'); render(); } catch (e) { toast(e.message, 'err'); } });
  };
  render();
}

function openSettings() {
  const s = S();
  const m = openModal(`${head('SETTINGS', 'gear')}
    <div class="grid2">
      <div class="field"><label>PLAYER NAME</label><input class="input" id="set-name" maxlength="16" value="${esc(s.name)}"></div>
      <div class="field"><label>JERSEY NUMBER</label><input class="input" id="set-num" type="number" min="0" max="99" value="${s.equip.number}"></div>
    </div>
    ${['master', 'sfx', 'music', 'crowd'].map(k => `<div class="field"><label>${{ master: 'MASTER VOLUME', sfx: 'SOUND EFFECTS', music: 'ORGAN MUSIC', crowd: 'CROWD' }[k]}</label><input type="range" min="0" max="1" step="0.05" data-vol="${k}" value="${s.settings[k]}"></div>`).join('')}
    <label class="toggle"><input type="checkbox" id="set-mute" ${s.settings.muted ? 'checked' : ''}> MUTE ALL SOUND</label>
    <label class="toggle"><input type="checkbox" id="set-rm" ${s.settings.reduceMotion ? 'checked' : ''}> REDUCE MOTION (no screen shake / flashing)</label>
    <div class="field"><label>GAME SERVER (LEAVE EMPTY TO USE THIS SITE)</label><input class="input" id="set-server" placeholder="https://your-bardown-server.example" value="${esc(s.settings.serverUrl)}"></div>
    <p class="small muted">Status: ${net.status.toUpperCase()}${net.info ? ` · AI judge ${net.info.aiJudge ? 'ON' : 'off'}` : ''}</p>
    <div class="grid2"><button class="btn btn-green" id="set-save">SAVE</button><button class="btn btn-red" id="set-reset">RESET PROFILE</button></div>`);
  for (const r of $$('[data-vol]', m.el)) r.addEventListener('input', () => { store.update(x => { x.settings[r.dataset.vol] = Number(r.value); }); setVolumes({ [r.dataset.vol]: Number(r.value) }); });
  $('#set-mute', m.el).addEventListener('change', e => { store.update(x => { x.settings.muted = e.target.checked; }); setMuted(e.target.checked); });
  $('#set-rm', m.el).addEventListener('change', e => { store.update(x => { x.settings.reduceMotion = e.target.checked; }); applyMotion(); });
  $('#set-save', m.el).addEventListener('click', () => {
    const name = $('#set-name', m.el).value.replace(/[^\p{L}\p{N} _.\-]/gu, '').trim().slice(0, 16);
    if (!name) { toast('Pick a name', 'err'); return; }
    const server = $('#set-server', m.el).value.trim();
    const serverChanged = server !== S().settings.serverUrl;
    store.update(x => { x.name = name; x.settings.serverUrl = server; });
    store.setNumber(Number($('#set-num', m.el).value) || 0);
    net.updateProfile();
    if (serverChanged) { net.fatal = false; if (net.ws) net.ws.close(); net.retry = 0; setTimeout(() => net.connect(), 100); }
    toast('Saved!', 'good'); closeModal();
    if (screen?.name === 'home') screen.update();
  });
  // in-page confirmation (confirm() dialogs are blocked in some embeds)
  let armed = false;
  $('#set-reset', m.el).addEventListener('click', e => {
    if (!armed) { armed = true; e.currentTarget.textContent = 'TAP AGAIN TO WIPE'; toast('This wipes coins, gear and stats on this device', 'err'); return; }
    store.resetProfile(); location.reload();
  });
}

function openCareer() {
  const s = S(); const st = s.stats; const cc = store.catalogCounts();
  const statBox = (k, v) => `<div class="stat"><div class="v">${v}</div><div class="k">${k}</div></div>`;
  openModal(`${head('CAREER', 'chart')}
    <div class="grid2"><div><h3>${esc(s.name)} #${s.equip.number}</h3><p class="small muted">LEVEL ${s.level} · ${s.xp}/${store.xpForLevel(s.level)} XP</p></div><div style="text-align:right"><button class="btn btn-sm btn-navy" data-action="settings">EDIT NAME</button></div></div>
    <div class="stats-grid">
      ${statBox('GAMES PLAYED', fmt(st.games))}${statBox('WINS (VS PEOPLE)', fmt(st.wins))}${statBox('WIN STREAK', `${st.streak} <span class="small">BEST ${st.bestStreak}</span>`)}${statBox('PODIUMS', fmt(st.podiums))}
      ${statBox('TOTAL POINTS', fmt(st.points))}${statBox('BEST MATCH', fmt(st.bestMatch))}${statBox('AVG / GAME', st.games ? Math.round(st.points / st.games) : 0)}${statBox('ANSWERS', fmt(st.answers))}
      ${statBox('BEST ANSWER', st.bestAnswer ? `${st.bestAnswer.points} <span class="small">${esc(st.bestAnswer.text || '')}</span>` : '—')}${statBox('GEAR COLLECTED', `${cc.have}/${cc.total}`)}
    </div>
    <h3>SHOT CHART</h3>
    <div class="stats-grid">${TIERS.slice().reverse().map(t => statBox(`<span class="tier-${t.id}">${t.shot}</span>`, fmt(st.tiers[t.id] || 0))).join('')}</div>`, { wide: true });
}

function openHelp(first = false) {
  const s = S();
  const m = openModal(`${head(first ? 'WELCOME TO BAR DOWN!' : 'HOW TO PLAY', 'help')}
    ${first ? `<div class="grid2"><div class="field"><label>YOUR NAME</label><input class="input" id="w-name" maxlength="16" value="${esc(s.name)}"></div><div class="field"><label>JERSEY #</label><input class="input" id="w-num" type="number" min="0" max="99" value="${s.equip.number}"></div></div>` : ''}
    <p>Every round asks a question with <b>hundreds</b> of correct answers — <i>“Name a breakfast food.”</i></p>
    <p>Everyone answers at the same time. The <b>rarer</b> your (correct) answer, the better your shot. If others say the same thing, you lose points. Made-up or wrong answers go <span class="tier-miss">WIDE!</span></p>
    <div class="stack">${TIERS.slice(1).map(t => `<div class="chal"><span class="badge ${t.id}">${t.id.toUpperCase()}</span><b class="tier-${t.id}" style="flex:1">${t.shot}</b><span>${t.min}–${t.max} PTS</span></div>`).join('')}</div>
    <p class="small muted">Spelling slips are forgiven (“Pancaks” counts as Pancakes) and synonyms match (“USA” = “United States”). Most points after ${10} questions wins.</p>
    <button class="btn btn-green btn-lg btn-block" id="help-go">LET'S GO!</button>`);
  $('#help-go', m.el).addEventListener('click', () => {
    if (first) {
      const name = $('#w-name', m.el).value.replace(/[^\p{L}\p{N} _.\-]/gu, '').trim().slice(0, 16);
      store.update(x => { if (name) x.name = name; x.seenTutorial = true; });
      store.setNumber(Number($('#w-num', m.el).value) || 0);
      net.updateProfile(); if (screen?.name === 'home') screen.update();
    }
    closeModal();
  });
}

function openMenu() {
  openModal(`${head('MENU', 'menu')}
    <button class="btn btn-navy btn-block" data-action="help">${icon('help', 20)} HOW TO PLAY</button>
    <button class="btn btn-navy btn-block" data-action="leaderboard">${icon('trophy', 20)} LEADERBOARDS</button>
    <button class="btn btn-navy btn-block" data-action="shop">${icon('cart', 20)} PRO SHOP</button>
    <button class="btn btn-navy btn-block" data-action="career">${icon('chart', 20)} CAREER</button>
    <button class="btn btn-navy btn-block" data-action="settings">${icon('gear', 20)} SETTINGS</button>
    ${room ? '<button class="btn btn-red btn-block" data-action="leave-room">LEAVE MATCH</button>' : ''}
    <p class="small muted">BAR DOWN! · ${QUESTIONS.length} questions in the answer book.</p>`);
}

// ---------------- pro shop
function openShop() {
  let cat = 'jersey';
  let sel = S().equip[cat];
  let preview = null; // ShotScene for trail/celly previews
  const m = openModal(`${head('PRO SHOP', 'cart')}
    <div class="tabs" id="shop-tabs">${Object.entries(CATALOG).map(([k, c]) => `<button class="tab ${k === cat ? 'on' : ''}" data-k="${k}">${c.label.toUpperCase()}</button>`).join('')}</div>
    <div class="shop">
      <div class="preview" id="shop-preview"></div>
      <div><div class="items" id="shop-items"></div></div>
    </div>`, { wide: true, frame: (now, dt) => drawPreview(now, dt) });
  const GOALIE = ['mask', 'pads', 'goalieJersey'];
  const SHOT = ['trail', 'celly'];
  let t = 0;
  const tryOn = () => ({ ...store.avatar(), [cat]: sel });
  function drawPreview(now, dt) {
    t += dt;
    const cv = $('#pv', m.el); if (!cv) return;
    const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
    if (SHOT.includes(cat)) { if (preview) { preview.frame(now); if (preview.done && t > 0.5) startPreview(); } return; }
    g.clearRect(0, 0, cv.width, cv.height);
    if (GOALIE.includes(cat)) {
      const pose = Math.floor(t / 1.4) % 3 === 0 ? GP.ready : Math.floor(t / 1.4) % 3 === 1 ? GP.butterfly : GP.gloveHigh;
      g.drawImage(renderGoalie(pose, look(tryOn())), 0, 0);
    } else {
      const bob = Math.round(Math.sin(t * 3));
      g.drawImage(renderSkater({ ...SP.ready, top: [SP.ready.top[0], SP.ready.top[1] + bob], bot: [SP.ready.bot[0], SP.ready.bot[1] + bob] }, look(tryOn())), 0, 0);
    }
  }
  function startPreview() {
    if (!preview) return;
    t = 0;
    const tier = sel === 'legend' || sel === 'golden' ? 'legendary' : 'epic';
    preview.play({ playerId: 'preview', name: S().name, text: 'preview', points: tier === 'legendary' ? 95 : 70, tier, avatar: tryOn() }, { onEvent: e => { if (['shot', 'slapshot', 'goal', 'post', 'crossbar', 'title:epic', 'title:legendary'].includes(e)) sfx(e); } });
  }
  function render() {
    const it = item(cat, sel);
    const owned = store.owns(cat, sel); const eq = S().equip[cat] === sel;
    const pv = $('#shop-preview', m.el);
    const shot = SHOT.includes(cat);
    pv.innerHTML = `
      <canvas id="pv" class="${shot ? 'pv-shot' : GOALIE.includes(cat) ? 'pv-goalie' : 'pv-skater'}"></canvas>
      <div style="text-align:center"><b>${esc(it.name)}</b><br><span class="badge ${it.rarity}">${RARITY[it.rarity].label.toUpperCase()}</span></div>
      ${eq ? '<button class="btn btn-navy btn-block" disabled>EQUIPPED</button>' : owned ? '<button class="btn btn-green btn-block" id="shop-act">EQUIP</button>' : `<button class="btn btn-gold btn-block" id="shop-act">${icon('coin', 18)} BUY ${fmt(it.price)}</button>`}
      ${cat === 'jersey' ? `<div class="field" style="width:100%"><label>NUMBER</label><input class="input" id="shop-num" type="number" min="0" max="99" value="${S().equip.number}"></div>` : ''}
      ${GOALIE.includes(cat) ? '<p class="small muted">Your goalie gear is worn in net when other players shoot on you.</p>' : ''}
      ${shot ? '<button class="btn btn-sm btn-navy" id="pv-replay">REPLAY PREVIEW</button>' : ''}`;
    const cv = $('#pv', pv);
    if (shot) { preview = new ShotScene(cv); preview.reduceMotion = S().settings.reduceMotion; startPreview(); $('#pv-replay', pv).addEventListener('click', startPreview); }
    else { preview = null; cv.width = GOALIE.includes(cat) ? 84 : 150; cv.height = GOALIE.includes(cat) ? 70 : 132; }
    const act = $('#shop-act', pv);
    if (act) act.addEventListener('click', () => {
      try {
        if (owned) { store.equip(cat, sel); sfx('click'); } else { store.buy(cat, sel); sfx('buy'); toast(`Unlocked ${it.name}!`, 'good'); }
        net.updateProfile(); render();
      } catch (e) { toast(e.message, 'err'); }
    });
    const num = $('#shop-num', pv); if (num) num.addEventListener('change', () => { store.setNumber(Number(num.value) || 0); net.updateProfile(); });
    // items
    const items = $('#shop-items', m.el);
    items.innerHTML = CATALOG[cat].items.map(x => {
      const own = store.owns(cat, x.id), e = S().equip[cat] === x.id;
      return `<button class="item ${x.id === sel ? 'sel' : ''} ${e ? 'eq' : ''} ${own ? '' : 'locked'}" data-id="${x.id}" style="--rc:${RARITY[x.rarity].color}"><canvas width="32" height="32"></canvas><span class="nm">${esc(x.name)}</span><span class="badge ${x.rarity}">${RARITY[x.rarity].label.toUpperCase()}</span><span class="price">${own ? 'OWNED' : icon('coin', 14) + ' ' + fmt(x.price)}</span></button>`;
    }).join('');
    $$('.item', items).forEach((b, i) => { const c = b.querySelector('canvas'); const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(itemThumb(cat, CATALOG[cat].items[i]), 0, 0); });
  }
  $('#shop-tabs', m.el).addEventListener('click', e => { const tb = e.target.closest('.tab'); if (!tb) return; sfx('click'); cat = tb.dataset.k; sel = S().equip[cat]; $$('#shop-tabs .tab', m.el).forEach(x => x.classList.toggle('on', x === tb)); render(); });
  $('#shop-items', m.el).addEventListener('click', e => { const b = e.target.closest('.item'); if (!b) return; sfx('click'); sel = b.dataset.id; render(); });
  render();
}

// the best shots of a finished match, best first
function highlights(final) {
  if (!final?.history) return [];
  const all = [];
  for (const h of final.history) for (const r of h.results || []) if (r.valid && r.points > 0) all.push({ ...r, round: h.round, question: h.question?.text || '' });
  return all.sort((a, b) => b.points - a.points).slice(0, 5);
}

// replay a shot from the scoreboard
function openReplay(i, list = room?.results) {
  const r = list?.[i]; if (!r) return;
  const all = list;
  const m = openModal(`${head('SHOT REPLAY')}<div class="stage"><canvas id="rp"></canvas></div><p style="text-align:center"><b>${esc(r.name)}</b> — “${esc(r.text || '—')}” <span class="tier-${r.tier}">+${r.points}</span></p><button class="btn btn-blue btn-block" id="rp-again">REPLAY AGAIN</button>`, { wide: true, frame: now => sc.frame(now) });
  const sc = new ShotScene($('#rp', m.el)); sc.reduceMotion = S().settings.reduceMotion;
  const go = () => sc.play(r, { goalieAvatar: all.length > 1 ? all[(i + 1) % all.length].avatar : null, onEvent: e => sfx(e) });
  go(); $('#rp-again', m.el).addEventListener('click', go);
}

// ---------------------------------------------------------------- actions
const actions = {
  close: closeModal,
  profile: openCareer, career: openCareer, settings: openSettings, daily: openDaily, shop: openShop, help: () => openHelp(false), leaderboard: openLeaderboard,
  menu: openMenu,
  chat() {
    const d = $('#chat-drawer');
    if (!room) { toast('Join a room to chat'); d.classList.add('hidden'); return; }
    d.classList.toggle('hidden'); $('#chat-dot').classList.add('hidden');
    if (!d.classList.contains('hidden')) { renderChat($('#chat-log'), room.chat); if (finePointer) $('#chat-input').focus(); }
  },
  play() {
    closeModal();
    if (!net.online) { openPractice('Online matchmaking needs the BAR DOWN! game server, and this page isn\'t connected to one right now. Practice against CPU players instead:'); return; }
    if (net.mode === 'practice') net.leave(true);
    net.quickplay();
  },
  create() { if (!net.online) { toast('Private rooms need the online server — try PRACTICE VS CPU', 'err'); return; } openCreate(); },
  join() { if (!net.online) { toast('Joining rooms needs the online server — try PRACTICE VS CPU', 'err'); return; } openJoin(); },
  practice: () => openPractice(),
  home() { closeModal(); if (room) net.leave(true); room = null; show('home'); },
  'leave-room'() { closeModal(); net.leave(); },
  'copy-code'() { const c = room?.code; if (!c) return; (navigator.clipboard?.writeText(c) || Promise.reject()).then(() => toast('Code copied!', 'good'), () => toast('Code: ' + c)); },
  ready() { const mine = room.players.find(p => p.id === S().id); net.act('ready', { ready: !mine?.ready }); },
  start() { net.act('start'); },
  addbot(el) { net.act('addBot', { skill: Number(el.dataset.skill) }); },
  kick(el) { net.act('kick', { id: el.dataset.id }); },
  set(el) { net.act('settings', { settings: { [el.dataset.k]: Number(el.dataset.v) } }); },
  replay(el) { openReplay(Number(el.dataset.i)); },
  hl(el) { const h = highlights(room?.final); openReplay(Number(el.dataset.i), h); },
  skip() { if (room?.phase === 'reveal' && !room.youSkipped) net.act('skip'); },
  'rv-table'() { const r = $('#rv'); if (!r) return; revealTable = !r.classList.contains('tbl'); r.classList.toggle('tbl', revealTable); },
  fullscreen() {
    const d = document;
    if (d.fullscreenElement) { d.exitFullscreen?.(); return; }
    const p = d.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
    if (!p) toast('Full screen isn\'t available here', 'err'); else p.catch(() => toast('Full screen isn\'t available here', 'err'));
  },
  'to-lobby'() { net.act('lobby'); },
  again() { net.act('lobby'); net.act('start'); },
};
document.addEventListener('click', e => {
  initAudio();
  const a = e.target.closest('[data-action]'); if (!a || a.disabled) return;
  const fn = actions[a.dataset.action]; if (!fn) return;
  if (a.dataset.action !== 'close') sfx('click'); else sfx('back');
  fn(a, e);
});
document.addEventListener('pointerover', e => { const b = e.target.closest?.('.btn:not(:disabled), .sq-btn, .item, .tab'); if (b && finePointer && b !== lastHover) { lastHover = b; sfx('hover'); } });
let lastHover = null;
document.addEventListener('keydown', e => {
  initAudio();
  if (e.key === 'Escape') { if (modal) closeModal(); else if (!$('#chat-drawer').classList.contains('hidden')) $('#chat-drawer').classList.add('hidden'); }
  const typing = /INPUT|TEXTAREA/.test(document.activeElement?.tagName || '');
  if (!typing && !modal && screen?.name === 'reveal' && !e.repeat) {
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); actions.skip(); }
    if (e.key === 't' || e.key === 'T') actions['rv-table']();
    if (e.key === 'f' || e.key === 'F') actions.fullscreen();
  }
});
$('#chat-form').addEventListener('submit', e => { e.preventDefault(); const i = $('#chat-input'); if (i.value.trim() && room) net.act('chat', { text: i.value }); i.value = ''; });

function applyMotion() {
  const rm = S().settings.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
  arena.reduceMotion = rm; document.body.classList.toggle('reduce-motion', rm);
}

// ---------------------------------------------------------------- main loop
let lastT = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  arena.draw(dt);
  try { if (screen && screen.frame) screen.frame(now, dt); } catch (err) { console.error(err); }
  try { if (modal && modal.frame) modal.frame(now, dt); } catch (err) { console.error(err); }
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------- boot
async function boot() {
  fillIcons(document);
  try { await Promise.race([Promise.all(['700 28px "Pixelify Sans"', '500 16px "Pixelify Sans"', '400 10px "Silkscreen"', '700 10px "Silkscreen"'].map(f => document.fonts.load(f))), new Promise(r => setTimeout(r, 2500))]); } catch { /* fallback font */ }
  resetTitleCache();
  const s = S();
  setVolumes({ master: s.settings.master, sfx: s.settings.sfx, music: s.settings.music, crowd: s.settings.crowd }); setMuted(s.settings.muted);
  applyMotion();
  updateTopbar(); updateStatus();
  show('home');
  requestAnimationFrame(loop);
  net.connect();
  if (!s.seenTutorial) openHelp(true);
  window.__bardown = { net, store, get room() { return room; } }; // handy for debugging & automated tests
}
boot();
