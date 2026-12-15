// Local profile: identity, coins, XP/levels, career stats, owned & equipped gear,
// daily rewards and daily challenges. Saved in localStorage.
// (Leaderboards are kept by the server; this is the player's own locker.)
import { DEFAULT_EQUIP, DEFAULT_OWNED, CATALOG, item } from './cosmetics.js';

const KEY = 'bardown.save.v1';
const START_COINS = 250;

function rid(n) { const a = new Uint8Array(n); crypto.getRandomValues(a); return [...a].map(b => (b % 36).toString(36)).join(''); }
export function dayKey(d = new Date()) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function daysBetween(a, b) { return Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000); }

const NAME_A = ['Snipe', 'Dangle', 'Biscuit', 'Wrister', 'Toe Drag', 'Slapper', 'Five Hole', 'Barnburner', 'Ferda', 'Celly'];
const NAME_B = ['King', 'Kid', 'Machine', 'Show', 'Boss', 'Beauty', 'Legend', 'Wizard'];

function fresh() {
  const name = (NAME_A[Math.random() * NAME_A.length | 0] + NAME_B[Math.random() * NAME_B.length | 0]).replace(/ /g, '').slice(0, 16);
  return {
    v: 1, id: 'p_' + rid(14), token: rid(32), name, created: Date.now(),
    coins: START_COINS, xp: 0, level: 1,
    stats: { games: 0, wins: 0, podiums: 0, points: 0, bestMatch: 0, bestAnswer: null, answers: 0, streak: 0, bestStreak: 0, tiers: { miss: 0, common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 }, practiceGames: 0 },
    owned: DEFAULT_OWNED.slice(),
    equip: { ...DEFAULT_EQUIP, number: 17 },
    daily: { last: null, streak: 0 },
    challenges: { day: null, list: [] },
    settings: { master: 0.8, sfx: 0.9, music: 0.5, crowd: 0.6, muted: false, reduceMotion: false, serverUrl: '', revealSpeed: 1 },
    seenTutorial: false,
  };
}

let save = load();
const listeners = new Set();
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.v === 1 && s.id && s.token) {
      const f = fresh();
      return { ...f, ...s, stats: { ...f.stats, ...s.stats, tiers: { ...f.stats.tiers, ...(s.stats?.tiers || {}) } }, settings: { ...f.settings, ...s.settings }, equip: { ...f.equip, ...s.equip }, daily: { ...f.daily, ...s.daily }, challenges: { ...f.challenges, ...s.challenges } };
    }
  } catch { /* corrupted save -> new profile */ }
  return fresh();
}
export function persist() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* storage full / private mode */ } listeners.forEach(f => f(save)); }
export function onChange(f) { listeners.add(f); }
export function get() { return save; }
export function update(fn) { fn(save); persist(); }
export function resetProfile() { save = fresh(); persist(); }

// ---------------- profile for the server
export function avatar() { return { ...save.equip }; }
export function publicProfile() { return { name: save.name, avatar: avatar(), level: save.level }; }

// ---------------- levels
export function xpForLevel(l) { return 100 + (l - 1) * 60; }
export function levelProgress() { const need = xpForLevel(save.level); return { level: save.level, xp: save.xp, need, frac: Math.min(1, save.xp / need) }; }
function addXp(n) {
  let ups = 0; save.xp += n;
  while (save.xp >= xpForLevel(save.level)) { save.xp -= xpForLevel(save.level); save.level++; ups++; save.coins += 50 + save.level * 10; }
  return ups;
}

// ---------------- shop
export const owns = (cat, id) => save.owned.includes(`${cat}:${id}`);
export function buy(cat, id) {
  const it = item(cat, id); if (!it || it.id !== id) throw new Error('Unknown item');
  if (owns(cat, id)) throw new Error('Already owned');
  if (save.coins < it.price) throw new Error(`Need ${it.price - save.coins} more coins`);
  save.coins -= it.price; save.owned.push(`${cat}:${id}`); save.equip[cat] = id; persist();
}
export function equip(cat, id) { if (!owns(cat, id)) throw new Error('Not owned'); save.equip[cat] = id; persist(); }
export function setNumber(n) { save.equip.number = Math.max(0, Math.min(99, n | 0)); persist(); }

// ---------------- daily login rewards (7-day cycle; missing a day resets the streak)
export const DAILY_REWARDS = [50, 75, 100, 150, 200, 300, 500];
export function dailyState() {
  const today = dayKey();
  const last = save.daily.last;
  const claimedToday = last === today;
  let streak = save.daily.streak;
  if (!claimedToday && last && daysBetween(last, today) > 1) streak = 0;
  const day = claimedToday ? ((streak - 1) % 7) : (streak % 7); // index of today's reward
  return { claimedToday, streak, day, rewards: DAILY_REWARDS };
}
export function claimDaily() {
  const st = dailyState(); if (st.claimedToday) throw new Error('Already claimed today — come back tomorrow!');
  const amount = DAILY_REWARDS[st.day];
  save.daily = { last: dayKey(), streak: st.streak + 1 };
  save.coins += amount; addXp(25); persist();
  return amount;
}

// ---------------- daily challenges
const CHALLENGES = [
  { id: 'play2', text: 'Play 2 matches', goal: 2, stat: 'games', reward: 80 },
  { id: 'play3', text: 'Play 3 matches', goal: 3, stat: 'games', reward: 120 },
  { id: 'rare3', text: 'Score 3 Rare or better shots', goal: 3, stat: 'rarePlus', reward: 100 },
  { id: 'epic1', text: 'Snipe a TOP SHELF! (Epic)', goal: 1, stat: 'epicPlus', reward: 120 },
  { id: 'legend1', text: 'Go BAR DOWN! once', goal: 1, stat: 'legendary', reward: 200 },
  { id: 'pts300', text: 'Score 300 points total', goal: 300, stat: 'points', reward: 100 },
  { id: 'pts600', text: 'Score 600 points total', goal: 600, stat: 'points', reward: 160 },
  { id: 'ans15', text: 'Answer 15 questions', goal: 15, stat: 'answers', reward: 80 },
  { id: 'podium', text: 'Finish on the podium', goal: 1, stat: 'podiums', reward: 120 },
  { id: 'win1', text: 'Win a match', goal: 1, stat: 'wins', reward: 150 },
];
function seeded(day) { let h = 0; for (const c of day) h = (h * 31 + c.charCodeAt(0)) >>> 0; return () => { h ^= h << 13; h >>>= 0; h ^= h >> 17; h ^= h << 5; h >>>= 0; return h / 4294967296; }; }
export function challenges() {
  const day = dayKey();
  if (save.challenges.day !== day) {
    const R = seeded(day); const pool = CHALLENGES.slice(); const pick = [];
    while (pick.length < 3) { const c = pool.splice(Math.floor(R() * pool.length), 1)[0]; if (!pick.some(p => p.stat === c.stat)) pick.push(c); }
    save.challenges = { day, list: pick.map(c => ({ id: c.id, progress: 0, claimed: false })) };
    persist();
  }
  return save.challenges.list.map(c => ({ ...CHALLENGES.find(x => x.id === c.id), ...c }));
}
export function claimChallenge(id) {
  const c = save.challenges.list.find(x => x.id === id); const def = CHALLENGES.find(x => x.id === id);
  if (!c || !def) throw new Error('Unknown challenge');
  if (c.claimed) throw new Error('Already claimed');
  if (c.progress < def.goal) throw new Error('Not finished yet');
  c.claimed = true; save.coins += def.reward; persist();
  return def.reward;
}

// ---------------- match rewards
/**
 * Called once per finished match with this player's standing.
 * Returns a summary for the results screen.
 */
export function recordMatch({ standing, players, humans, practice }) {
  challenges();
  const s = save.stats; const st = standing.stats || {};
  const place = standing.place; const n = players;
  const won = place === 1 && standing.score > 0 && n > 1;
  const counts = humans >= 2; // wins/streaks only count against real people
  s.games++; if (practice) s.practiceGames++;
  s.points += standing.score; s.answers += st.answered || 0;
  s.bestMatch = Math.max(s.bestMatch, standing.score);
  if (st.best && (!s.bestAnswer || st.best > s.bestAnswer.points)) s.bestAnswer = { points: st.best, text: st.bestAnswer };
  for (const k of Object.keys(s.tiers)) s.tiers[k] += st[k] || 0;
  if (counts) { if (won) { s.wins++; s.streak++; s.bestStreak = Math.max(s.bestStreak, s.streak); } else s.streak = 0; }
  if (place <= 3 && n >= 3) s.podiums++;

  // coins: base + score + placement + legendaries; practice pays half
  const placeBonus = n > 1 ? [0, 60, 35, 20][place] || 0 : 0;
  let coins = 20 + Math.floor(standing.score / 10) + placeBonus + (st.legendary || 0) * 25 + (won && counts ? 40 : 0);
  if (practice) coins = Math.ceil(coins / 2);
  const xp = 40 + Math.floor(standing.score / 4) + (won ? 30 : 0);
  save.coins += coins;
  const before = save.level;
  const ups = addXp(practice ? Math.ceil(xp * 0.6) : xp);

  // challenge progress
  const inc = { games: 1, wins: won && counts ? 1 : 0, podiums: place <= 3 && n >= 3 ? 1 : 0, points: standing.score, answers: st.answered || 0, legendary: st.legendary || 0, epicPlus: (st.epic || 0) + (st.legendary || 0), rarePlus: (st.rare || 0) + (st.epic || 0) + (st.legendary || 0) };
  for (const c of save.challenges.list) { const def = CHALLENGES.find(x => x.id === c.id); if (def) c.progress = Math.min(def.goal, c.progress + (inc[def.stat] || 0)); }
  persist();
  return { coins, xp: practice ? Math.ceil(xp * 0.6) : xp, levelUps: ups, level: save.level, from: before, won, counted: counts };
}

export function catalogCounts() { let total = 0, have = 0; for (const [cat, c] of Object.entries(CATALOG)) for (const it of c.items) { total++; if (owns(cat, it.id)) have++; } return { total, have }; }
