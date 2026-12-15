// Connection layer. Two backends with one interface:
//  - online:   WebSocket to the BAR DOWN! Node server (real players, authoritative rooms)
//  - practice: the same GameRoom engine running locally in the browser vs. labelled CPU players
import { GameRoom } from '../shared/game-room.js';

class Emitter {
  constructor() { this.h = {}; }
  on(e, f) { (this.h[e] ||= []).push(f); return () => { this.h[e] = this.h[e].filter(x => x !== f); }; }
  emit(e, ...a) { (this.h[e] || []).forEach(f => { try { f(...a); } catch (err) { console.error(err); } }); }
}

export class Net extends Emitter {
  constructor(getProfile) {
    super();
    this.getProfile = getProfile; // () => {id, token, profile}
    this.ws = null; this.status = 'offline'; this.offset = 0; this.rtt = 0;
    this.mode = null;             // 'online' | 'practice' | null (not in a room)
    this.local = null;            // practice GameRoom
    this.retry = 0; this.info = null; this.lastCode = null;
  }

  serverNow() { return this.mode === 'practice' ? Date.now() : Date.now() + this.offset; }

  wsUrl() {
    const custom = this.getProfile().serverUrl;
    if (custom) return custom.replace(/^http/, 'ws').replace(/\/$/, '') + '/ws';
    if (location.protocol === 'file:') return null;
    // hosted as a claude.ai artifact there is no game server beside the page: go straight to practice mode
    if (location.pathname.includes('/_f/') || /claudeusercontent\.com$/.test(location.hostname)) return null;
    return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
  }

  connect() {
    const url = this.wsUrl();
    if (!url) { this.setStatus('offline'); return; }
    if (this.ws && this.ws.readyState <= 1) return;
    this.setStatus('connecting');
    let ws;
    try { ws = new WebSocket(url); } catch { this.setStatus('offline'); return; }
    this.ws = ws;
    const fail = setTimeout(() => { if (ws.readyState !== 1) ws.close(); }, 6000);
    ws.onopen = () => {
      clearTimeout(fail); this.retry = 0;
      const p = this.getProfile();
      this.send({ t: 'hello', id: p.id, token: p.token, profile: p.profile });
    };
    ws.onmessage = ev => { let m; try { m = JSON.parse(ev.data); } catch { return; } this.handle(m); };
    ws.onclose = () => {
      clearTimeout(fail); clearInterval(this.pinger);
      if (this.ws !== ws) return;
      this.ws = null;
      const wasOnline = this.status === 'online';
      this.setStatus('offline');
      if (this.mode === 'online') { this.mode = null; this.emit('left', 'Lost connection to the server'); }
      if (this.fatal) return;
      // keep retrying in the background (slower once it's clearly not there)
      const delay = Math.min(30000, 1500 * Math.pow(2, this.retry++));
      if (wasOnline || this.retry < 8) setTimeout(() => this.connect(), delay);
    };
    ws.onerror = () => {};
  }

  setStatus(s) { if (this.status !== s) { this.status = s; this.emit('status', s); } }
  send(m) { if (this.ws && this.ws.readyState === 1) { this.ws.send(JSON.stringify(m)); return true; } return false; }

  handle(m) {
    switch (m.t) {
      case 'welcome':
        this.info = m; this.offset = m.serverNow - Date.now();
        this.setStatus('online');
        this.ping(); clearInterval(this.pinger); this.pinger = setInterval(() => this.ping(), 10000);
        if (this.lastCode && this.mode === null) this.send({ t: 'join', code: this.lastCode, silent: true });
        break;
      case 'pong': {
        const now = Date.now(); const rtt = now - m.c;
        if (!this.rtt || rtt < this.rtt * 1.5) { this.rtt = rtt; this.offset = m.s - (m.c + rtt / 2); }
        break;
      }
      case 'state':
        if (this.mode === 'practice') return;
        this.mode = 'online';
        this.lastCode = m.room.code || null;
        this.emit('state', m.room);
        break;
      case 'left': this.mode = null; this.lastCode = null; if (m.reason !== null) this.emit('left', m.reason); break;
      case 'leaderboard': this.emit('leaderboard', m); break;
      case 'error':
        if (m.fatal) { this.fatal = true; }
        if (m.ctx === 'join' && this.lastCode && this.mode === null) { this.lastCode = null; }
        this.emit('error', m.msg, m.ctx);
        break;
    }
  }
  ping() { this.send({ t: 'ping', c: Date.now() }); }

  // ---------------- room actions
  get online() { return this.status === 'online'; }
  need() { if (!this.online) throw new Error('Not connected to a game server'); }

  updateProfile() { const p = this.getProfile(); if (this.online) this.send({ t: 'profile', profile: p.profile }); if (this.local && this.local.phase === 'lobby') this.local.addPlayer({ id: p.id, ...p.profile }); }
  quickplay() { this.need(); this.send({ t: 'quickplay' }); }
  create(settings) { this.need(); this.send({ t: 'create', settings }); }
  join(code) { this.need(); this.send({ t: 'join', code }); }
  leaderboard(board) { if (this.online) this.send({ t: 'leaderboard', board }); else this.emit('leaderboard', { board, rows: null, offline: true }); }

  startPractice(settings, bots = [1, 1, 2]) {
    this.leave(true);
    const p = this.getProfile();
    this.mode = 'practice';
    const room = new GameRoom({
      id: 'practice', code: null, isPublic: false, settings, allowBots: true,
      emit: r => queueMicrotask(() => { if (this.local === r) this.emit('state', { ...r.snapshot(p.id), practice: true }); }),
      onEmpty: () => {},
    });
    this.local = room;
    room.addPlayer({ id: p.id, ...p.profile });
    for (const b of bots) room.addBot(b);
  }

  leave(silent = false) {
    if (this.mode === 'practice' && this.local) { const r = this.local; this.local = null; r.close(); }
    else if (this.mode === 'online') this.send({ t: 'leave' });
    this.mode = null; this.lastCode = null;
    if (!silent) this.emit('left', null);
  }

  act(t, payload = {}) {
    if (this.mode === 'practice') {
      const r = this.local; const id = this.getProfile().id;
      try {
        switch (t) {
          case 'ready': return r.setReady(id, payload.ready);
          case 'start': return r.requestStart(id);
          case 'skip': return r.voteSkip(id);
          case 'submit': return r.submit(id, payload.text);
          case 'settings': return r.updateSettings(id, payload.settings);
          case 'addBot': return r.addBot(payload.skill);
          case 'kick': return r.removePlayer(payload.id, { kicked: true });
          case 'chat': r.say(id, payload.text); return r.changed();
          case 'lobby': return r.backToLobby(id);
        }
      } catch (e) { this.emit('error', e.message, t); }
      return;
    }
    if (!this.send({ t, ...payload })) this.emit('error', 'Not connected', t);
  }
}
