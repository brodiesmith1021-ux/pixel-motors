// Transport-agnostic match engine. The Node server runs one GameRoom per online room;
// offline practice runs the very same class inside the browser.
// It owns phases, timers, question order, answer collection, scoring and standings.
import { QUESTIONS, buildQuestion } from './answerdb.js';
import { scoreRound, revealDuration } from './scoring.js';

export const PHASE = { LOBBY: 'lobby', COUNTDOWN: 'countdown', QUESTION: 'question', JUDGING: 'judging', REVEAL: 'reveal', SCOREBOARD: 'scoreboard', FINAL: 'final' };
export const MAX_PLAYERS = 8;
export const DEFAULT_SETTINGS = { rounds: 10, answerTime: 20, revealSpeed: 1 };
const COUNTDOWN_MS = 3500;
const FINAL_MS = 25000;
const PUBLIC_AUTOSTART_MS = 20000;

export function clampSettings(s = {}) {
  const r = Number(s.rounds), t = Number(s.answerTime);
  return {
    rounds: [5, 10, 15].includes(r) ? r : DEFAULT_SETTINGS.rounds,
    answerTime: [15, 20, 30, 45].includes(t) ? t : DEFAULT_SETTINGS.answerTime,
    revealSpeed: Number(s.revealSpeed) === 1.5 ? 1.5 : 1,
  };
}

export function sanitizeName(n) {
  const s = String(n ?? '').replace(/[^\p{L}\p{N} _.\-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16);
  return s || 'Skater';
}

const BOT_NAMES = ['Biscuit', 'Top Cheese', 'Bardownski', 'Wheels', 'Dangles', 'Celly', 'Pylon', 'Mitts', 'Sauce', 'Twig', 'Ferda', 'Beauty', 'Snipes', 'Lettuce', 'Tilly', 'Duster'];
const BOT_SKILL = [{ id: 'rookie', reach: 0.3, miss: 0.12 }, { id: 'pro', reach: 0.6, miss: 0.06 }, { id: 'allstar', reach: 1, miss: 0.03 }];

/**
 * @param opts.evaluate  async (question, submissions) => results   (scoring hook; server adds history + AI)
 * @param opts.emit      (room) => void   called whenever public state changes
 * @param opts.pickQuestions (n) => question[]  optional custom question picker
 * @param opts.onMatchEnd (room, standings) => void
 * @param opts.now       () => ms timestamp
 */
export class GameRoom {
  constructor({ id, code = null, isPublic = false, settings = {}, evaluate = null, emit = () => {}, onMatchEnd = () => {}, onEmpty = () => {}, pickQuestions = null, now = () => Date.now(), allowBots = true }) {
    Object.assign(this, { id, code, isPublic, emit, onMatchEnd, onEmpty, now, allowBots });
    this.evaluate = evaluate || (async (q, subs) => scoreRound(q, subs));
    this.pickQuestions = pickQuestions || (n => shuffle(QUESTIONS.slice()).slice(0, n));
    this.settings = clampSettings(settings);
    this.players = new Map();
    this.hostId = null;
    this.phase = PHASE.LOBBY;
    this.phaseEndsAt = 0;
    this.round = 0;
    this.questions = [];
    this.question = null;
    this.answers = new Map();
    this.lastResults = null;
    this.history = [];
    this.timer = null;
    this.botTimers = [];
    this.matchId = 0;
    this.chat = [];
    this.closed = false;
  }

  // ---------- players ----------
  get humans() { return [...this.players.values()].filter(p => !p.isBot); }
  get connectedHumans() { return this.humans.filter(p => p.connected); }
  get inMatch() { return this.phase !== PHASE.LOBBY && this.phase !== PHASE.FINAL; }

  canJoin(playerId) {
    if (this.closed) return 'Room closed';
    if (this.players.has(playerId)) return null; // reconnect
    if (this.players.size >= MAX_PLAYERS) return 'Room is full (8/8)';
    if (this.inMatch) return 'Match already in progress';
    return null;
  }

  addPlayer(profile) {
    const existing = this.players.get(profile.id);
    if (existing) { existing.connected = true; Object.assign(existing, pickProfile(profile)); this.changed(); return existing; }
    const err = this.canJoin(profile.id); if (err) throw new Error(err);
    const p = { ...pickProfile(profile), id: profile.id, isBot: false, ready: false, connected: true, score: 0, joinedAt: this.now(), stats: newStats() };
    this.players.set(p.id, p);
    if (!this.hostId || !this.players.get(this.hostId) || this.players.get(this.hostId).isBot) this.hostId = p.id;
    this.systemChat(`${p.name} joined`);
    this.maybeAutostart();
    this.changed();
    return p;
  }

  addBot(skillIdx = 1) {
    if (!this.allowBots) throw new Error('CPU players are only allowed in private rooms');
    if (this.players.size >= MAX_PLAYERS) throw new Error('Room is full');
    if (this.inMatch) throw new Error('Match in progress');
    const used = new Set([...this.players.values()].map(p => p.name));
    const name = BOT_NAMES.find(n => !used.has('CPU ' + n)) || 'Rookie';
    const skill = BOT_SKILL[Math.max(0, Math.min(2, skillIdx))];
    const id = 'cpu_' + Math.random().toString(36).slice(2, 9);
    const jersey = ['red', 'gold', 'green', 'purple', 'white', 'black', 'teal', 'orange'][this.players.size % 8];
    this.players.set(id, { id, name: 'CPU ' + name, isBot: true, skill: skill.id, ready: true, connected: true, score: 0, avatar: { jersey, number: 10 + Math.floor(Math.random() * 89) }, stats: newStats() });
    this.changed();
  }

  removePlayer(id, { kicked = false } = {}) {
    const p = this.players.get(id); if (!p) return;
    if (this.inMatch && !p.isBot) {
      p.connected = false; // keep score on the board; they may reconnect
      this.systemChat(`${p.name} left the match`);
    } else {
      this.players.delete(id);
      if (!p.isBot) this.systemChat(`${p.name} ${kicked ? 'was removed' : 'left'}`);
    }
    if (this.hostId === id) { const next = this.connectedHumans[0]; this.hostId = next ? next.id : null; }
    if (!this.connectedHumans.length) { this.close(); return; }
    if (this.phase === PHASE.QUESTION) this.checkAllSubmitted();
    if (this.phase === PHASE.LOBBY) this.maybeAutostart();
    this.changed();
  }

  setReady(id, ready) {
    const p = this.players.get(id); if (!p || this.phase !== PHASE.LOBBY) return;
    p.ready = !!ready;
    this.maybeAutostart();
    this.changed();
  }

  updateSettings(id, s) {
    if (id !== this.hostId || this.phase !== PHASE.LOBBY || this.isPublic) return;
    this.settings = clampSettings({ ...this.settings, ...s });
    this.changed();
  }

  // ---------- flow ----------
  /** Host (private) or anyone alone (public) can start. */
  requestStart(id) {
    if (this.phase !== PHASE.LOBBY && this.phase !== PHASE.FINAL) throw new Error('Match already running');
    if (this.isPublic) {
      if (this.connectedHumans.length > 1 && !this.connectedHumans.every(p => p.ready)) throw new Error('Waiting for everyone to ready up');
    } else {
      if (id !== this.hostId) throw new Error('Only the host can start');
      const notReady = this.connectedHumans.filter(p => p.id !== this.hostId && !p.ready);
      if (notReady.length) throw new Error(`Waiting for ${notReady.map(p => p.name).join(', ')} to ready up`);
    }
    this.startMatch();
  }

  maybeAutostart() {
    if (!this.isPublic || this.phase !== PHASE.LOBBY) return;
    const humans = this.connectedHumans;
    if (humans.length >= 2 && humans.every(p => p.ready)) { this.startMatch(); return; }
    if (humans.length >= 2 && !this.autostartAt) {
      this.autostartAt = this.now() + PUBLIC_AUTOSTART_MS;
      this.setTimer(() => { this.autostartAt = 0; if (this.phase === PHASE.LOBBY && this.connectedHumans.length >= 2) this.startMatch(); else this.changed(); }, PUBLIC_AUTOSTART_MS);
    } else if (humans.length < 2 && this.autostartAt) { this.autostartAt = 0; this.clearTimer(); }
  }

  startMatch() {
    this.clearTimer();
    this.autostartAt = 0;
    this.matchId++;
    // Drop players who left during the previous match.
    for (const p of [...this.players.values()]) if (!p.connected) this.players.delete(p.id);
    for (const p of this.players.values()) { p.score = 0; p.hot = 0; p.stats = newStats(); p.ready = p.isBot; }
    this.questions = this.pickQuestions(this.settings.rounds);
    this.round = 0;
    this.history = [];
    this.lastResults = null;
    this.setPhase(PHASE.COUNTDOWN, COUNTDOWN_MS, () => this.nextQuestion());
  }

  nextQuestion() {
    if (this.round >= this.questions.length) return this.finish();
    this.question = this.questions[this.round];
    this.round++;
    this.answers = new Map();
    this.lastResults = null;
    const ms = this.settings.answerTime * 1000;
    this.setPhase(PHASE.QUESTION, ms, () => this.judge());
    this.scheduleBots(ms);
  }

  submit(id, text) {
    if (this.phase !== PHASE.QUESTION) throw new Error('Not accepting answers right now');
    const p = this.players.get(id); if (!p) throw new Error('Not in this room');
    if (this.answers.has(id)) throw new Error('You already locked in an answer');
    const clean = String(text ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 60);
    if (!clean) throw new Error('Type an answer first');
    this.answers.set(id, { text: clean, at: this.now() });
    this.changed();
    this.checkAllSubmitted();
  }

  checkAllSubmitted() {
    const active = [...this.players.values()].filter(p => p.connected);
    if (active.length && active.every(p => this.answers.has(p.id))) this.judge();
  }

  async judge() {
    if (this.phase !== PHASE.QUESTION) return;
    this.clearTimer(); this.clearBotTimers();
    const matchId = this.matchId;
    this.setPhase(PHASE.JUDGING, 0);
    const subs = [...this.players.values()].filter(p => p.connected || this.answers.has(p.id))
      .map(p => ({ playerId: p.id, text: this.answers.get(p.id)?.text || '' }));
    let results;
    try { results = await this.evaluate(this.question, subs); }
    catch (e) { console.error('evaluate failed, using fallback', e); results = scoreRound(this.question, subs); }
    if (this.closed || matchId !== this.matchId) return;
    // Reveal order: weakest shot first so the best one is the climax.
    results = results.map(r => ({ ...r, name: this.players.get(r.playerId)?.name || '?' }));
    const order = results.slice().sort((a, b) => a.points - b.points || (a.playerId < b.playerId ? -1 : 1));
    for (const r of order) {
      const p = this.players.get(r.playerId); if (!p) continue;
      p.score += r.points; r.total = p.score;
      p.hot = r.tier === 'epic' || r.tier === 'legendary' ? (p.hot || 0) + 1 : 0; r.hot = p.hot; // ON FIRE streak
      const s = p.stats; s.answered += r.text ? 1 : 0; s[r.tier] = (s[r.tier] || 0) + 1; if (r.points > s.best) { s.best = r.points; s.bestAnswer = r.display || r.text; }
    }
    this.lastResults = order.map(r => ({ playerId: r.playerId, name: r.name, text: r.text, display: r.display || null, valid: r.valid, reason: r.reason || null, points: r.points, tier: r.tier, dupes: r.dupes || 0, total: r.total, hot: r.hot || 0, source: r.source || null, avatar: this.players.get(r.playerId)?.avatar || null }));
    this.history.push({ round: this.round, question: { id: this.question.id, text: this.question.text }, results: this.lastResults });
    const ms = revealDuration(this.lastResults, this.settings.revealSpeed);
    // straight from the last shot into the next question: no waiting between rounds
    this.skipVotes = new Set();
    this.setPhase(PHASE.REVEAL, ms, () => this.nextQuestion());
  }

  /** Skip the rest of the shot replays once every connected real player has asked to. */
  voteSkip(id) {
    if (this.phase !== PHASE.REVEAL) return;
    const p = this.players.get(id); if (!p || p.isBot) return;
    this.skipVotes.add(id);
    const humans = this.connectedHumans;
    if (humans.every(h => this.skipVotes.has(h.id))) { this.nextQuestion(); return; }
    this.changed();
  }

  finish() {
    const standings = this.standings();
    this.final = { standings, matchId: this.matchId, rounds: this.history.length, humans: this.humans.length, history: this.history };
    try { this.onMatchEnd(this, standings); } catch (e) { console.error(e); }
    for (const p of this.players.values()) p.ready = p.isBot;
    this.setPhase(PHASE.FINAL, FINAL_MS, () => {
      if (this.isPublic) { this.close(); return; }
      this.setPhase(PHASE.LOBBY, 0);
    });
  }

  standings() {
    const list = [...this.players.values()].map(p => ({ id: p.id, name: p.name, isBot: p.isBot, connected: p.connected, score: p.score, avatar: p.avatar, stats: p.stats }));
    list.sort((a, b) => b.score - a.score || (b.stats.legendary || 0) - (a.stats.legendary || 0) || a.name.localeCompare(b.name));
    let place = 0, prev = null;
    list.forEach((p, i) => { if (p.score !== prev) place = i + 1; prev = p.score; p.place = place; });
    return list;
  }

  /** Host only: return everyone to the room lobby after the final screen. */
  backToLobby(id) {
    if (this.phase !== PHASE.FINAL || (id !== this.hostId && !this.isPublic)) return;
    this.setPhase(PHASE.LOBBY, 0);
  }

  // ---------- CPU opponents (clearly labelled "CPU", only in private/practice rooms) ----------
  scheduleBots(ms) {
    this.clearBotTimers();
    const bq = buildQuestion(this.question);
    for (const p of this.players.values()) {
      if (!p.isBot) continue;
      const skill = BOT_SKILL.find(s => s.id === p.skill) || BOT_SKILL[1];
      const delay = 2500 + Math.random() * Math.max(1000, ms - 5000);
      this.botTimers.push(setTimeout(() => {
        if (this.phase !== PHASE.QUESTION || this.answers.has(p.id)) return;
        let text;
        if (Math.random() < skill.miss) text = ['idk', 'uhhh', 'pass'][Math.floor(Math.random() * 3)];
        else {
          const n = bq.answers.length;
          // Bots lean towards common answers, better bots reach deeper into the list.
          const idx = Math.min(n - 1, Math.floor(Math.pow(Math.random(), 1.6) * n * skill.reach));
          text = bq.answers[idx].name;
        }
        try { this.submit(p.id, text); } catch { /* phase changed */ }
      }, delay));
    }
  }
  clearBotTimers() { this.botTimers.forEach(clearTimeout); this.botTimers = []; }

  // ---------- chat ----------
  say(id, text) {
    const p = this.players.get(id); if (!p) return;
    const t = String(text ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 120);
    if (!t) return;
    const now = this.now();
    if (p.lastChat && now - p.lastChat < 700) throw new Error('Slow down!');
    p.lastChat = now;
    this.pushChat({ from: p.name, id, text: t, at: now });
  }
  systemChat(text) { this.pushChat({ from: null, text, at: this.now() }); }
  pushChat(m) { this.chat.push(m); if (this.chat.length > 40) this.chat.shift(); }

  // ---------- timers & state ----------
  setPhase(phase, ms, then) {
    this.clearTimer();
    this.phase = phase;
    this.phaseStartedAt = this.now();
    this.phaseEndsAt = ms ? this.now() + ms : 0;
    if (ms && then) this.setTimer(then, ms);
    this.changed();
  }
  setTimer(fn, ms) { this.clearTimer(); this.timer = setTimeout(() => { this.timer = null; fn(); }, ms); }
  clearTimer() { if (this.timer) clearTimeout(this.timer); this.timer = null; }
  changed() { if (!this.closed) this.emit(this); }
  close() {
    if (this.closed) return;
    this.clearTimer(); this.clearBotTimers();
    this.closed = true;
    this.onEmpty(this);
  }

  /** The public snapshot each client receives. Never includes other players' answers before the reveal. */
  snapshot(forId = null) {
    const showAnswers = [PHASE.REVEAL, PHASE.SCOREBOARD, PHASE.FINAL].includes(this.phase);
    return {
      id: this.id, code: this.code, isPublic: this.isPublic, hostId: this.hostId, settings: this.settings,
      phase: this.phase, phaseEndsAt: this.phaseEndsAt, phaseStartedAt: this.phaseStartedAt, autostartAt: this.autostartAt || 0,
      round: this.round, totalRounds: this.questions.length || this.settings.rounds, matchId: this.matchId,
      question: this.question && this.phase !== PHASE.LOBBY && this.phase !== PHASE.COUNTDOWN ? { id: this.question.id, text: this.question.text } : null,
      submittedCount: this.answers.size,
      youSubmitted: forId ? this.answers.has(forId) : false,
      yourAnswer: forId && this.answers.has(forId) ? this.answers.get(forId).text : null,
      players: [...this.players.values()].map(p => ({ id: p.id, name: p.name, isBot: !!p.isBot, skill: p.skill || null, ready: !!p.ready, connected: p.connected, score: p.score, hot: p.hot || 0, avatar: p.avatar || null, level: p.level || 1, submitted: this.answers.has(p.id) })),
      results: showAnswers ? this.lastResults : null,
      final: this.phase === PHASE.FINAL ? this.final : null,
      chat: this.chat.slice(-25),
      skipVotes: this.phase === PHASE.REVEAL && this.skipVotes ? this.skipVotes.size : 0,
      youSkipped: !!(forId && this.phase === PHASE.REVEAL && this.skipVotes?.has(forId)),
    };
  }
}

function pickProfile(p) {
  return { name: sanitizeName(p.name), avatar: sanitizeAvatar(p.avatar), level: Math.max(1, Math.min(999, Number(p.level) || 1)) };
}
export function sanitizeAvatar(a = {}) {
  const str = v => String(v ?? '').replace(/[^a-z0-9_-]/gi, '').slice(0, 24);
  return { jersey: str(a.jersey) || 'navy', helmet: str(a.helmet) || 'navy', gloves: str(a.gloves) || 'navy', pants: str(a.pants) || 'navy', stick: str(a.stick) || 'wood', trail: str(a.trail) || 'none', celly: str(a.celly) || 'stick', mask: str(a.mask) || 'classic', pads: str(a.pads) || 'white', goalieJersey: str(a.goalieJersey) || 'blue', number: Math.max(0, Math.min(99, parseInt(a.number, 10) || 17)) };
}
function newStats() { return { answered: 0, best: 0, bestAnswer: null, miss: 0, common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 }; }
export function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
