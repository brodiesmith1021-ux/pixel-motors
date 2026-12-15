// BAR DOWN! game server: serves the client and runs authoritative multiplayer rooms over WebSockets.
//   npm install && npm start          -> http://localhost:8080
// Env: PORT, HOST, BARDOWN_DATA_DIR, ANTHROPIC_API_KEY (optional AI judge), BARDOWN_AI_MODEL
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { GameRoom, PHASE, sanitizeName, shuffle } from '../public/shared/game-room.js';
import { QUESTIONS } from '../public/shared/answerdb.js';
import { scoreRound } from '../public/shared/scoring.js';
import { createStores } from './storage.js';
import { createAiJudge } from './ai.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(here, '..', 'public');
const DATA_DIR = path.resolve(process.env.BARDOWN_DATA_DIR || path.join(here, '..', 'data'));
const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.HOST || '0.0.0.0';

const stores = createStores(DATA_DIR);
const ai = createAiJudge(stores);

// ---------------- static files ----------------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/healthz') return json(res, { ok: true, rooms: rooms.size, players: sockets.size });
  if (url.pathname === '/api/info') return json(res, { name: 'BAR DOWN!', aiJudge: ai.enabled, questions: QUESTIONS.length, online: onlineCount(), rooms: rooms.size });
  if (url.pathname === '/api/leaderboard') return json(res, { board: url.searchParams.get('board') || 'global', rows: stores.board.top(url.searchParams.get('board') || 'global') });
  let p = decodeURIComponent(url.pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.resolve(PUBLIC_DIR, '.' + p);
  if (!file.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('Not found'); }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  });
});
function json(res, obj) { res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj)); }

// ---------------- rooms ----------------
const rooms = new Map();         // roomId -> GameRoom
const codes = new Map();         // CODE -> roomId (private rooms)
const sockets = new Map();       // ws -> {id, name, roomId}
const recentQuestions = [];      // avoid repeating questions across back-to-back matches

function pickQuestions(n) {
  const recent = new Set(recentQuestions);
  let pool = shuffle(QUESTIONS.filter(q => !recent.has(q.id)));
  if (pool.length < n) pool = shuffle(QUESTIONS.slice());
  const picked = pool.slice(0, n);
  recentQuestions.push(...picked.map(q => q.id));
  while (recentQuestions.length > Math.floor(QUESTIONS.length * 0.6)) recentQuestions.shift();
  return picked;
}

function makeCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) { let c = ''; for (let i = 0; i < 5; i++) c += A[crypto.randomInt(A.length)]; if (!codes.has(c)) return c; }
}

function createRoom(isPublic, settings) {
  const id = 'r' + crypto.randomBytes(5).toString('hex');
  const code = isPublic ? null : makeCode();
  const room = new GameRoom({
    id, code, isPublic, settings, allowBots: !isPublic, pickQuestions,
    evaluate: (q, subs) => evaluate(room, q, subs),
    emit: broadcastRoom,
    onMatchEnd: (r, standings) => {
      const humans = standings.filter(s => !s.isBot).length;
      stores.board.recordMatch(standings, { countsForWins: humans >= 2 });
    },
    onEmpty: r => { rooms.delete(r.id); if (r.code) codes.delete(r.code); for (const [ws, s] of sockets) if (s.roomId === r.id) { s.roomId = null; send(ws, { t: 'left', reason: r.isPublic ? 'Match over' : 'Room closed' }); } },
  });
  rooms.set(id, room); if (code) codes.set(code, id);
  return room;
}

/** Authoritative scoring: curated DB + answer history + (optional) AI judge for unknown answers. */
async function evaluate(room, q, subs) {
  const opts = { stats: stores.stats.get(q.id), learned: stores.learned.get(q.id) };
  let results = scoreRound(q, subs, opts);
  const unknown = results.filter(r => r.unknown).map(r => r.text);
  if (unknown.length && ai.enabled) {
    const verdicts = await ai.judge(q, unknown);
    results = scoreRound(q, subs, { ...opts, learned: stores.learned.get(q.id), ai: verdicts });
  }
  // Only real players' valid answers feed the history (CPU answers would skew rarity).
  const keys = results.filter(r => r.valid && !room.players.get(r.playerId)?.isBot).map(r => r.key);
  stores.stats.record(q.id, keys);
  return results;
}

function broadcastRoom(room) {
  const now = Date.now();
  for (const [ws, s] of sockets) if (s.roomId === room.id) send(ws, { t: 'state', room: room.snapshot(s.id), serverNow: now });
}

function leaveRoom(ws) {
  const s = sockets.get(ws); if (!s || !s.roomId) return;
  const room = rooms.get(s.roomId); s.roomId = null;
  if (room) room.removePlayer(s.id);
}

function joinRoom(ws, room) {
  const s = sockets.get(ws);
  if (s.roomId && s.roomId !== room.id) leaveRoom(ws);
  room.addPlayer({ id: s.id, name: s.name, avatar: s.avatar, level: s.level });
  s.roomId = room.id;
  broadcastRoom(room);
}

function onlineCount() { let n = 0; for (const s of sockets.values()) if (s.id) n++; return n; }

// ---------------- websocket protocol ----------------
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 8 * 1024 });
function send(ws, msg) { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); }

wss.on('connection', ws => {
  sockets.set(ws, { id: null, name: 'Skater', avatar: {}, roomId: null, bucket: 40, last: Date.now() });
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', raw => {
    const s = sockets.get(ws); if (!s) return;
    // token bucket: ~8 msgs/sec sustained
    const now = Date.now(); s.bucket = Math.min(40, s.bucket + (now - s.last) / 125); s.last = now;
    if (s.bucket < 1) return; s.bucket--;
    let m; try { m = JSON.parse(raw); } catch { return; }
    try { handle(ws, s, m); } catch (e) { send(ws, { t: 'error', msg: e.message || 'Something went wrong', ctx: m.t }); }
  });
  ws.on('close', () => { leaveRoom(ws); sockets.delete(ws); });
  ws.on('error', () => {});
});

function handle(ws, s, m) {
  if (m.t === 'ping') return send(ws, { t: 'pong', c: m.c, s: Date.now() });
  if (m.t === 'hello') {
    const id = String(m.id || ''); const token = String(m.token || '');
    if (!stores.identities.verify(id, token)) return send(ws, { t: 'error', msg: 'Identity rejected. Reset your profile in Settings.', fatal: true });
    // one live connection per identity: kick older sockets
    for (const [other, os] of sockets) if (other !== ws && os.id === id) { leaveRoom(other); send(other, { t: 'error', msg: 'Signed in from another tab', fatal: true }); other.close(); }
    s.id = id; s.name = sanitizeName(m.profile?.name); s.avatar = m.profile?.avatar || {}; s.level = m.profile?.level || 1;
    return send(ws, { t: 'welcome', id, serverNow: Date.now(), aiJudge: ai.enabled, questions: QUESTIONS.length, online: onlineCount() });
  }
  if (!s.id) throw new Error('Say hello first');
  const room = s.roomId ? rooms.get(s.roomId) : null;
  switch (m.t) {
    case 'profile': s.name = sanitizeName(m.profile?.name); s.avatar = m.profile?.avatar || {}; s.level = m.profile?.level || 1; if (room && room.phase === PHASE.LOBBY) { room.addPlayer({ id: s.id, name: s.name, avatar: s.avatar, level: s.level }); } return;
    case 'quickplay': {
      const open = [...rooms.values()].filter(r => r.isPublic && !r.closed && r.phase === PHASE.LOBBY && r.players.size < 8).sort((a, b) => b.players.size - a.players.size);
      return joinRoom(ws, open[0] || createRoom(true, {}));
    }
    case 'create': return joinRoom(ws, createRoom(false, m.settings || {}));
    case 'join': {
      const code = String(m.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const r = rooms.get(codes.get(code));
      if (!r) throw new Error(`No room with code ${code || '?'}`);
      const err = r.canJoin(s.id); if (err) throw new Error(err);
      return joinRoom(ws, r);
    }
    case 'leave': leaveRoom(ws); return send(ws, { t: 'left', reason: null });
    case 'leaderboard': return send(ws, { t: 'leaderboard', board: m.board, rows: stores.board.top(String(m.board || 'global')), you: stores.board.player(s.id) });
  }
  if (!room) throw new Error('You are not in a room');
  switch (m.t) {
    case 'ready': return room.setReady(s.id, !!m.ready);
    case 'start': return room.requestStart(s.id);
    case 'skip': return room.voteSkip(s.id);
    case 'submit': return room.submit(s.id, m.text);
    case 'settings': return room.updateSettings(s.id, m.settings || {});
    case 'addBot': if (s.id !== room.hostId) throw new Error('Only the host can add CPU players'); return room.addBot(Number(m.skill) || 1);
    case 'kick': if (s.id !== room.hostId) throw new Error('Only the host can remove players'); {
      const target = room.players.get(String(m.id)); if (!target) return;
      if (!target.isBot) for (const [ows, os] of sockets) if (os.id === target.id && os.roomId === room.id) { os.roomId = null; send(ows, { t: 'left', reason: 'Removed by the host' }); }
      return room.removePlayer(target.id, { kicked: true });
    }
    case 'chat': room.say(s.id, m.text); return room.changed();
    case 'lobby': return room.backToLobby(s.id);
    default: throw new Error('Unknown message');
  }
}

// drop dead connections
setInterval(() => { for (const ws of wss.clients) { if (!ws.isAlive) { ws.terminate(); continue; } ws.isAlive = false; ws.ping(); } }, 15000).unref();

function shutdown() { console.log('\nSaving data...'); stores.flushAll(); process.exit(0); }
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);

server.listen(PORT, HOST, () => {
  console.log(`BAR DOWN! server running at http://localhost:${PORT}`);
  console.log(`  questions: ${QUESTIONS.length}   data dir: ${DATA_DIR}`);
  console.log(`  AI answer judge: ${ai.enabled ? 'ON (' + ai.model + ')' : 'off (set ANTHROPIC_API_KEY to enable)'}`);
});
