import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize, editDistance, looksLikeGibberish } from '../public/shared/normalize.js';
import { QUESTIONS, QUESTION_BY_ID, buildQuestion, lookup } from '../public/shared/answerdb.js';
import { judgeAnswer, scoreRound, tierForPoints, revealDuration } from '../public/shared/scoring.js';
import { GameRoom, PHASE, clampSettings, sanitizeName } from '../public/shared/game-room.js';

const q = text => QUESTIONS.find(x => x.text === text);

test('question bank has at least 300 unique questions with plenty of answers', () => {
  assert.ok(QUESTIONS.length >= 300, `only ${QUESTIONS.length}`);
  assert.equal(new Set(QUESTIONS.map(x => x.id)).size, QUESTIONS.length);
  for (const x of QUESTIONS) assert.ok(buildQuestion(x).answers.length >= 8, x.text);
});

test('normalization: case, accents, articles, plurals', () => {
  assert.equal(normalize('  The Pancakes! '), normalize('pancake'));
  assert.equal(normalize('Crème Brûlée'), normalize('creme brulee'));
  assert.equal(editDistance('pancaks', 'pancakes'), 1);
});

test('synonyms map to the same answer: USA = United States = America', () => {
  const bq = buildQuestion(q('Name a country.'));
  const keys = ['USA', 'United States', 'america'].map(t => lookup(bq, t).answer.key);
  assert.equal(new Set(keys).size, 1);
});

test('common answers score low, obscure answers score high, gibberish scores 0', () => {
  const bf = q('Name a breakfast food.');
  const common = judgeAnswer(bf, 'pancakes'), rare = judgeAnswer(bf, 'loco moco'), junk = judgeAnswer(bf, 'asdfgh');
  assert.ok(common.valid && rare.valid);
  assert.ok(rare.obscurity > common.obscurity + 0.4);
  assert.equal(junk.valid, false);
  const [r] = scoreRound(bf, [{ playerId: 'a', text: 'asdfgh' }]);
  assert.equal(r.points, 0); assert.equal(r.tier, 'miss');
});

test('answers from the wrong category are rejected', () => {
  const r = judgeAnswer(q('Name a breakfast food.'), 'Hamburger');
  assert.equal(r.valid, false);
});

test('duplicate answers in a round lose points', () => {
  const bf = q('Name a breakfast food.');
  const solo = scoreRound(bf, [{ playerId: 'a', text: 'shakshuka' }])[0].points;
  const dup = scoreRound(bf, [{ playerId: 'a', text: 'shakshuka' }, { playerId: 'b', text: 'Shakshouka' }])[0].points;
  assert.ok(dup < solo, `${dup} !< ${solo}`);
});

test('tiers follow the 1-20 / 21-40 / 41-60 / 61-80 / 81-100 bands', () => {
  assert.equal(tierForPoints(1).id, 'common'); assert.equal(tierForPoints(20).id, 'common');
  assert.equal(tierForPoints(21).id, 'uncommon'); assert.equal(tierForPoints(55).id, 'rare');
  assert.equal(tierForPoints(80).id, 'epic'); assert.equal(tierForPoints(81).id, 'legendary');
  assert.equal(tierForPoints(0).id, 'miss');
});

test('gibberish detector', () => {
  assert.ok(looksLikeGibberish('qwrtpsdfg'));
  assert.ok(!looksLikeGibberish('Shakshuka'));
});

test('settings and names are sanitized', () => {
  assert.deepEqual(clampSettings({ rounds: 99, answerTime: 1 }), { rounds: 10, answerTime: 20, revealSpeed: 1 });
  assert.equal(sanitizeName('<script>alert(1)</script>'), 'scriptalert1scri');
});

test('a full match runs, hides answers until the reveal, and produces standings', async () => {
  let t = 0; const now = () => t;
  const realTimeout = globalThis.setTimeout; const timers = [];
  globalThis.setTimeout = (fn, ms) => { timers.push({ fn, at: t + ms }); return timers.length; };
  globalThis.clearTimeout = id => { if (timers[id - 1]) timers[id - 1].fn = null; };
  const flush = async (ms) => { t += ms; for (const x of timers) if (x.fn && x.at <= t) { const f = x.fn; x.fn = null; f(); } await new Promise(r => realTimeout(r, 0)); };
  try {
    let ended = null;
    const room = new GameRoom({ id: 'r', settings: { rounds: 5 }, now, onMatchEnd: (_, s) => { ended = s; } });
    room.addPlayer({ id: 'a', name: 'Ann' }); room.addPlayer({ id: 'b', name: 'Bo' });
    room.setReady('b', true); room.requestStart('a');
    assert.equal(room.phase, PHASE.COUNTDOWN);
    await flush(4000);
    for (let i = 0; i < 5; i++) {
      assert.equal(room.phase, PHASE.QUESTION);
      const bq = buildQuestion(room.question);
      room.submit('a', bq.answers[0].name);
      const snapB = room.snapshot('b');
      assert.equal(snapB.results, null); assert.equal(snapB.submittedCount, 1); assert.equal(snapB.yourAnswer, null);
      room.submit('b', bq.answers[bq.answers.length - 1].name);
      await flush(0);
      assert.equal(room.phase, PHASE.REVEAL);
      const res = room.snapshot('b').results;
      assert.equal(res.length, 2); assert.ok(res[0].points <= res[1].points, 'reveal weakest shot first');
      if (i === 1) {
        // skip votes: one vote is not enough, every human has to agree
        room.voteSkip('a'); assert.equal(room.phase, PHASE.REVEAL); assert.equal(room.snapshot('b').skipVotes, 1); assert.equal(room.snapshot('a').youSkipped, true);
        room.voteSkip('b'); await flush(0);
      } else await flush(revealDuration(res) + 10);
      // no scoreboard break: straight into the next question (or the final)
      assert.equal(room.phase, i < 4 ? PHASE.QUESTION : PHASE.FINAL);
    }
    assert.equal(room.phase, PHASE.FINAL);
    assert.equal(ended[0].id, 'b');
    assert.equal(room.final.history.length, 5);
  } finally { globalThis.setTimeout = realTimeout; }
});

test('every question id is reachable', () => { for (const x of QUESTIONS) assert.equal(QUESTION_BY_ID.get(x.id), x); });

test('real words are never "corrected" into a different answer', () => {
  const q = (text) => QUESTIONS.find(x => x.text === text);
  const miss = (text, ans) => assert.equal(judgeAnswer(q(text), ans).valid, false, `${ans} should not count for "${text}"`);
  const hit = (text, ans, want) => { const r = judgeAnswer(q(text), ans); assert.equal(r.valid, true, `${ans} should count for "${text}"`); if (want) assert.equal(r.display, want); };
  miss("Name something you can't live without.", 'prone');      // not "phone"
  miss('Name a hobby.', 'emitting');                             // not "knitting"
  miss('Name an emotion.', 'sacred');                            // not "scared"
  miss('Name something that has keys.', 'horse');                // not "house"
  miss('Name a sport.', 'croaking');                             // not "breakdancing"
  miss('Name a color.', 'cream cheese');                         // a food is not the colour cream
  miss('Name an ice cream flavor.', 'lemon bars');
  // genuine typos still count
  hit('Name a food.', 'spagetti', 'Spaghetti');
  hit('Name an animal.', 'blue wale', 'Blue Whale');
  hit('Name an animal.', 'kangaro', 'Kangaroo');
  hit('Name a tree.', 'oak tree', 'Oak');                // the suffix fits the question
});
