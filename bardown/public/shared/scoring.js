// Rarity evaluation. Deterministic and explainable — never random.
// obscurity (0..1) is built from three signals:
//   1. database rank   – where the answer sits in the curated list (most common first) for THIS question
//   2. answer history  – how often players have actually submitted it before (once enough data exists)
//   3. this round      – other players who said the same thing this round get a duplicate penalty
// Answers that are not on the list, are gibberish, or belong to a different category score 0 (WIDE!).
import { buildQuestion, lookup } from './answerdb.js';
import { looksLikeGibberish, normalize } from './normalize.js';

export const TIERS = [
  { id: 'miss',      label: 'MISS',      shot: 'WIDE!',       min: 0,  max: 0,   color: '#8a93b8' },
  { id: 'common',    label: 'Common',    shot: 'BLOCKED!',    min: 1,  max: 20,  color: '#c9d2e3' },
  { id: 'uncommon',  label: 'Uncommon',  shot: 'GLOVE SAVE!', min: 21, max: 40,  color: '#3ccf4e' },
  { id: 'rare',      label: 'Rare',      shot: 'POST!',       min: 41, max: 60,  color: '#33a8ff' },
  { id: 'epic',      label: 'Epic',      shot: 'TOP SHELF!',  min: 61, max: 80,  color: '#a55cff' },
  { id: 'legendary', label: 'Legendary', shot: 'BAR DOWN!',   min: 81, max: 100, color: '#ffc928' },
];
export const TIER_BY_ID = Object.fromEntries(TIERS.map(t => [t.id, t]));
export function tierForPoints(p) { return p <= 0 ? TIERS[0] : TIERS.find(t => p >= t.min && p <= t.max) || TIERS[5]; }

/** Tunable knobs, kept in one place so the rarity curve is easy to adjust. */
export const RARITY_CONFIG = {
  rankCurve: 0.8,          // <1 pushes mid-list answers up, >1 pushes them down
  historyMinSamples: 12,   // past submissions needed before history counts at all
  historyFullSamples: 400, // samples at which history reaches its max weight
  historyMaxWeight: 0.6,
  duplicatePenalty: 0.12,  // per other player with the same answer this round
  fuzzyPenalty: 0.02,      // tiny nudge so a misspelling never beats the correct spelling
};

/** Obscurity from list position. rank 0 = most common. */
export function rankObscurity(rank, n) {
  if (n <= 1) return 0.5;
  // Tiny categories (e.g. the Original Six) can't hand out Legendary just for naming the 6th item.
  const smallListCap = Math.min(1, 0.5 + n / 25);
  return Math.pow(rank / (n - 1), RARITY_CONFIG.rankCurve) * smallListCap;
}

/** Obscurity from how often an answer has been given before (share of all answers to this question). */
export function historyObscurity(count, total) {
  if (!total) return 1;
  const share = count / total;
  return Math.max(0, Math.min(1, 1 - Math.log10(1 + share * 1000) / 2.6));
}

/**
 * Judge one answer in isolation (before duplicate handling).
 * @param stats {total:number, counts:Object} past submissions for this question (optional)
 * @param ai optional map compactKey -> {valid, name, obscurity} from an AI judge
 */
export function judgeAnswer(question, raw, { stats = null, learned = null, ai = null } = {}) {
  const text = String(raw ?? '').trim().slice(0, 60);
  if (!text) return { text, valid: false, reason: 'No answer', obscurity: 0 };
  const bq = buildQuestion(question, learned);
  const hit = lookup(bq, text);
  if (hit.status === 'ok') {
    const a = hit.answer;
    let dbObs = a.learned && typeof a.aiObscurity === 'number' ? a.aiObscurity / 100 : rankObscurity(hit.rank, bq.answers.length);
    let obs = dbObs;
    if (stats && stats.total >= RARITY_CONFIG.historyMinSamples) {
      const w = Math.min(RARITY_CONFIG.historyMaxWeight, RARITY_CONFIG.historyMaxWeight * stats.total / RARITY_CONFIG.historyFullSamples);
      obs = dbObs * (1 - w) + historyObscurity(stats.counts[a.key] || 0, stats.total) * w;
    }
    if (hit.fuzzy) obs -= RARITY_CONFIG.fuzzyPenalty;
    return { text, valid: true, key: a.key, display: a.name, rank: hit.rank, listSize: bq.answers.length, fuzzy: hit.fuzzy, obscurity: clamp01(obs), source: a.learned ? 'learned' : 'db' };
  }
  if (hit.status === 'wrong') return { text, valid: false, reason: `${hit.answer.name} doesn't fit this question`, obscurity: 0 };
  const aiHit = ai && ai[normalize(text).replace(/ /g, '')];
  if (aiHit && aiHit.valid) return { text, valid: true, key: aiHit.key, display: aiHit.name, obscurity: clamp01(aiHit.obscurity / 100), source: 'ai' };
  if (aiHit && !aiHit.valid) return { text, valid: false, reason: aiHit.reason || 'Not a valid answer', obscurity: 0 };
  if (looksLikeGibberish(text)) return { text, valid: false, reason: 'That isn\'t a real answer', obscurity: 0 };
  return { text, valid: false, reason: 'Not on the answer list', obscurity: 0, unknown: true };
}

/**
 * Score a whole round. submissions: [{playerId, text}]
 * Returns [{playerId, text, valid, display, reason, points, tier, dupes}]
 */
export function scoreRound(question, submissions, opts = {}) {
  const judged = submissions.map(s => ({ playerId: s.playerId, ...judgeAnswer(question, s.text, opts) }));
  const counts = {};
  for (const j of judged) if (j.valid) counts[j.key] = (counts[j.key] || 0) + 1;
  return judged.map(j => {
    if (!j.valid) return { ...j, points: 0, tier: 'miss', dupes: 0 };
    const dupes = counts[j.key] - 1;
    const obs = clamp01(j.obscurity - dupes * RARITY_CONFIG.duplicatePenalty);
    const points = Math.max(1, Math.min(100, Math.round(1 + 99 * obs)));
    return { ...j, points, tier: tierForPoints(points).id, dupes };
  });
}

function clamp01(v) { return Math.max(0, Math.min(1, v)); }

/** Duration (ms) the client spends animating one shot of a tier. Shared so server timing matches. */
export const SHOT_MS = { miss: 2800, common: 3000, uncommon: 3200, rare: 3400, epic: 3800, legendary: 6400 };
export function revealDuration(results, speed = 1) {
  return Math.round(results.reduce((t, r) => t + SHOT_MS[r.tier], 0) / speed) + 1800; // + a beat to read the live standings
}
