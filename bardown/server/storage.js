// Tiny JSON-file persistence with debounced, atomic writes. Good for a single game server;
// swap for a database (e.g. Postgres/Supabase) by re-implementing these few methods.
import fs from 'node:fs';
import path from 'node:path';

export class JsonStore {
  constructor(file, fallback) {
    this.file = file;
    this.data = fallback;
    try { if (fs.existsSync(file)) this.data = JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (e) { console.warn(`[storage] could not read ${file}, starting fresh:`, e.message); }
    this.pending = null;
  }
  save() {
    if (this.pending) return;
    this.pending = setTimeout(() => this.flush(), 1500);
  }
  flush() {
    if (this.pending) clearTimeout(this.pending);
    this.pending = null;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = this.file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.data));
      fs.renameSync(tmp, this.file);
    } catch (e) { console.error('[storage] write failed', this.file, e.message); }
  }
}

/** Week key like "2026-W51" (ISO week) for the weekly leaderboard. */
export function weekKey(d = new Date()) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = t.getUTCFullYear();
  const wk = Math.ceil(((t - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
  return `${y}-W${String(wk).padStart(2, '0')}`;
}

export function createStores(dir) {
  const answerStats = new JsonStore(path.join(dir, 'answer-stats.json'), {});
  const learned = new JsonStore(path.join(dir, 'learned-answers.json'), {});
  const aiCache = new JsonStore(path.join(dir, 'ai-cache.json'), {});
  const board = new JsonStore(path.join(dir, 'leaderboard.json'), { players: {} });
  const identities = new JsonStore(path.join(dir, 'identities.json'), {});

  return {
    stats: {
      get: qid => answerStats.data[qid] || null,
      record(qid, keys) {
        if (!keys.length) return;
        const s = answerStats.data[qid] || (answerStats.data[qid] = { total: 0, counts: {} });
        for (const k of keys) { s.total++; s.counts[k] = (s.counts[k] || 0) + 1; }
        answerStats.save();
      },
    },
    learned: {
      get: qid => learned.data[qid] || null,
      add(qid, name, obscurity) {
        const l = learned.data[qid] || (learned.data[qid] = []);
        if (l.some(x => x.name.toLowerCase() === name.toLowerCase())) return;
        l.push({ name, obscurity, at: Date.now() });
        learned.save();
      },
    },
    aiCache: {
      get: k => aiCache.data[k],
      set(k, v) { aiCache.data[k] = v; aiCache.save(); },
    },
    identities: {
      /** First use of an id registers its secret; later uses must present the same secret. */
      verify(id, token) {
        if (!/^[a-z0-9_-]{8,40}$/i.test(id || '') || !/^[a-z0-9]{16,64}$/i.test(token || '')) return false;
        const have = identities.data[id];
        if (!have) { identities.data[id] = token; identities.save(); return true; }
        return have === token;
      },
    },
    board: {
      recordMatch(standings, { countsForWins }) {
        const wk = weekKey();
        const top = standings[0];
        for (const s of standings) {
          if (s.isBot) continue;
          const p = board.data.players[s.id] || (board.data.players[s.id] = { name: s.name, total: 0, weekly: {}, legendaries: 0, bestMatch: 0, wins: 0, streak: 0, bestStreak: 0, games: 0 });
          p.name = s.name;
          p.total += s.score;
          p.weekly = { [wk]: (p.weekly[wk] || 0) + s.score }; // keep only the current week
          p.legendaries += s.stats.legendary || 0;
          p.bestMatch = Math.max(p.bestMatch, s.score);
          p.games++;
          if (countsForWins) {
            const won = s.place === 1 && top.score > 0;
            if (won) { p.wins++; p.streak++; p.bestStreak = Math.max(p.bestStreak, p.streak); } else p.streak = 0;
          }
          p.updatedAt = Date.now();
        }
        board.save();
      },
      top(kind, limit = 50) {
        const wk = weekKey();
        const val = {
          global: p => p.total, weekly: p => p.weekly?.[wk] || 0, legendary: p => p.legendaries,
          best: p => p.bestMatch, wins: p => p.wins, streak: p => p.bestStreak,
        }[kind];
        if (!val) return [];
        return Object.entries(board.data.players).map(([id, p]) => ({ id, name: p.name, value: val(p), games: p.games }))
          .filter(r => r.value > 0).sort((a, b) => b.value - a.value).slice(0, limit);
      },
      player: id => board.data.players[id] || null,
    },
    flushAll() { [answerStats, learned, aiCache, board, identities].forEach(s => s.flush()); },
  };
}
