// Expandable answer database. Builds, per question, an ordered list of accepted answers
// (most common first) and an index of every alias for fast + fuzzy lookup.
import geo from './data/pools-geo.js';
import nature from './data/pools-nature.js';
import food from './data/pools-food.js';
import culture from './data/pools-culture.js';
import things from './data/pools-things.js';
import Q1 from './data/questions.js';
import Q2 from './data/questions-more.js';
import WORDS from './data/words.js';
import { normalize, compact, editDistance, typoAllowance, variants, titleCase } from './normalize.js';

export const POOL_SOURCES = { ...geo, ...nature, ...food, ...culture, ...things };

export function slug(text) { return normalize(text).replace(/ /g, '-').slice(0, 60); }

/** Parse "name=alias=alias@tag.tag|..." into item objects (deduped by key, order kept). */
export function parseList(src) {
  const items = []; const seen = new Set();
  for (const raw of String(src).split(/[|\n]/)) {
    const t = raw.trim(); if (!t) continue;
    const at = t.lastIndexOf('@');
    const namesPart = at > 0 ? t.slice(0, at) : t;
    const tags = at > 0 ? t.slice(at + 1).split('.').map(x => x.trim()).filter(Boolean) : [];
    const names = namesPart.split('=').map(x => x.trim()).filter(Boolean);
    if (!names.length) continue;
    const key = compact(names[0]);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    items.push({ key, name: titleCase(names[0]), aliases: [...new Set(names.map(compact))].filter(Boolean), tags });
  }
  return items;
}

const poolCache = new Map();
export function getPool(name) {
  if (!poolCache.has(name)) {
    if (!POOL_SOURCES[name]) throw new Error('Unknown answer pool: ' + name);
    poolCache.set(name, parseList(POOL_SOURCES[name]));
  }
  return poolCache.get(name);
}

function tagMatch(item, tag) {
  if (!tag) return true;
  if (tag.startsWith('^')) return normalize(item.name).startsWith(tag.slice(1));
  return tag.split('+').every(t => t.startsWith('^') ? normalize(item.name).startsWith(t.slice(1)) : item.tags.includes(t));
}

export const QUESTIONS = (() => {
  const all = []; const ids = new Set();
  for (const q of [...Q1, ...Q2]) {
    const id = slug(q.text);
    if (ids.has(id)) continue; // never ship duplicate questions
    ids.add(id);
    all.push({ id, text: q.text, pool: q.pool || null, tag: q.tag || null, top: q.top || null, list: q.list || null });
  }
  return all;
})();
export const QUESTION_BY_ID = new Map(QUESTIONS.map(q => [q.id, q]));

const built = new Map();
/** Answers for a question, most common first, plus lookup indexes. */
export function buildQuestion(qOrId, learned = null) {
  const q = typeof qOrId === 'string' ? QUESTION_BY_ID.get(qOrId) : qOrId;
  if (!q) throw new Error('Unknown question');
  const cacheKey = q.id + (learned ? ':' + learned.length : '');
  if (built.has(cacheKey)) return built.get(cacheKey);

  let answers; let outside = [];
  if (q.list) {
    answers = parseList(q.list);
  } else {
    const pool = getPool(q.pool);
    answers = pool.filter(it => tagMatch(it, q.tag));
    outside = pool.filter(it => !tagMatch(it, q.tag));
    if (q.top) {
      const order = parseList(q.top).map(t => t.key);
      const front = []; const rest = [];
      const pos = new Map(order.map((k, i) => [k, i]));
      for (const it of answers) {
        const hit = it.aliases.find(a => pos.has(a));
        if (hit !== undefined) front.push([pos.get(hit), it]); else rest.push(it);
      }
      front.sort((a, b) => a[0] - b[0]);
      answers = [...front.map(f => f[1]), ...rest];
    }
  }
  // Answers learned at runtime (validated by the AI judge on the server) go to the obscure end.
  if (learned && learned.length) {
    const have = new Set(answers.flatMap(a => a.aliases));
    for (const l of learned) {
      const key = compact(l.name);
      if (!key || have.has(key)) continue;
      have.add(key);
      answers.push({ key, name: titleCase(l.name), aliases: [key], tags: [], learned: true, aiObscurity: l.obscurity });
    }
  }
  const index = new Map(); answers.forEach((a, rank) => a.aliases.forEach(al => { if (!index.has(al)) index.set(al, rank); }));
  const outIndex = new Map(); outside.forEach(a => a.aliases.forEach(al => outIndex.set(al, a)));
  const res = { q, answers, index, outIndex };
  built.set(cacheKey, res);
  if (built.size > 400) built.delete(built.keys().next().value);
  return res;
}

// Every correctly spelled word the game knows: common English plus every answer in every list.
// Typo correction only runs when the player typed something that is NOT a real word, so a random
// real word ("prone", "sacred") can never be "corrected" into an answer ("phone", "scared").
let known = null;
function knownWords() {
  if (known) return known;
  known = new Set(WORDS.split(' '));
  const addName = n => { for (const w of normalize(n).split(' ')) if (w) known.add(w); known.add(compact(n)); };
  for (const src of Object.values(POOL_SOURCES)) for (const it of parseList(src)) addName(it.name), it.aliases.forEach(a => known.add(a));
  for (const q of QUESTIONS) if (q.list) for (const it of parseList(q.list)) addName(it.name), it.aliases.forEach(a => known.add(a));
  return known;
}
/** True when every word typed is a real, correctly spelled word (so it is not a typo of something else). */
export function isRealWords(raw) {
  const k = knownWords(); const n = normalize(raw);
  if (!n) return false;
  return k.has(n.replace(/ /g, '')) || n.split(' ').every(w => k.has(w));
}
const sameStart = (a, b) => a[0] === b[0] || (a[0] === b[1] && a[1] === b[0]);

/**
 * Resolve a raw answer for a question.
 * @returns {{status:'ok', rank, answer, fuzzy} | {status:'wrong', answer} | {status:'unknown'}}
 */
export function lookup(bq, raw) {
  const tries = variants(raw, bq.q.text).map(v => v.replace(/ /g, ''));
  for (const k of tries) {
    if (bq.index.has(k)) { const rank = bq.index.get(k); return { status: 'ok', rank, answer: bq.answers[rank], fuzzy: false }; }
  }
  // Fuzzy pass: closest alias within the typo allowance (ties -> more common answer).
  // Only for genuine misspellings: real words that aren't on the list are just wrong.
  let best = null;
  for (const k of isRealWords(raw) ? [] : tries) {
    const cap = typoAllowance(k.length); if (!cap) continue;
    for (const [alias, rank] of bq.index) {
      if (Math.abs(alias.length - k.length) > cap || !sameStart(alias, k)) continue;
      const d = editDistance(k, alias, cap);
      if (d <= cap && d <= typoAllowance(alias.length) && (!best || d < best.d || (d === best.d && rank < best.rank))) best = { d, rank };
    }
  }
  // A slip inside a phrase of real words ("peanut better", "blue wale"): every other word must match
  // exactly and the one that differs may be off by a single letter.
  if (!best && isRealWords(raw)) {
    const iw = normalize(raw).split(' ');
    if (iw.length > 1) bq.answers.forEach((a, rank) => {
      if (best) return;
      const aw = normalize(a.name).split(' ');
      if (aw.length !== iw.length) return;
      const diff = aw.map((w, i) => w === iw[i] ? -1 : i).filter(i => i >= 0);
      if (diff.length !== 1) return;
      const x = iw[diff[0]], y = aw[diff[0]];
      if (Math.min(x.length, y.length) >= 3 && sameStart(x, y) && editDistance(x, y, 1) <= 1) best = { d: 1, rank };
    });
  }
  if (best) return { status: 'ok', rank: best.rank, answer: bq.answers[best.rank], fuzzy: true };
  for (const k of tries) if (bq.outIndex.has(k)) return { status: 'wrong', answer: bq.outIndex.get(k) };
  return { status: 'unknown' };
}

export function questionStats() {
  let total = 0; let min = Infinity; let max = 0;
  for (const q of QUESTIONS) { const n = buildQuestion(q).answers.length; total += n; min = Math.min(min, n); max = Math.max(max, n); }
  return { questions: QUESTIONS.length, answers: total, min, max };
}
