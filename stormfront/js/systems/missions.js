// Contracts: generation, objective tracking and rewards. Contracts listen to gameplay events
// emitted on the bus (photos, scans, probes, station visits, forecasts, surveys).
import { game, bus, addMoney, addRep, addRP, addXP, unlockAch, hasResearch, fmtDur, season, dayIndex, hasEquip, ownsVehicle } from '../core/state.js';
import { REGIONS, REGION } from '../data/regions.js';
import { mulberry, pick, irange, range, clamp } from '../core/util.js';
import { TYPES } from '../weather/engine.js';
import { toast } from '../ui/ui.js';
import { audio } from '../audio/audio.js';

const CLIENTS = ['Prairie Weather Institute', 'Midwest Mesonet Consortium', 'Kestrel Mutual Insurance', 'University of the Plains', 'Channel 8 Storm Team', 'Atlas Wind Energy', 'Coastal Resilience Office', 'Heartland Agricultural Co-op', 'Severe Storms Field Program', 'Great Lakes Shipping Board', 'Front Range Hail Study', 'Gulf Energy Partners'];

export const CONTRACT_ICONS = { document: 'camera', tornado: 'tornado', radar: 'scan', station: 'mast', hurricane: 'storm', seasonal: 'clock', investigation: 'target', forecast: 'forecast', survey: 'map', lightning: 'storm' };

function regionChoices() { return game.unlocked.map(id => REGION[id]); }

// Build a contract from a template.
function makeContract(kind, r, lvl) {
  const regs = regionChoices();
  const R = pick(r, regs);
  const diff = clamp(Math.round(1 + lvl / 3 + r() * 2), 1, 5);
  const base = 900 + diff * 900 + lvl * 120;
  const c = { id: 'C' + Math.floor(r() * 1e9).toString(36), kind, region: R.id, diff, client: pick(r, CLIENTS), created: game.time, deadline: game.time + 1440 * (2 + Math.floor(r() * 3)), stage: 0, stages: [], reward: { money: base, rep: 40 + diff * 40, rp: 4 + diff * 4, xp: 80 + diff * 60 } };
  const sea = season();
  switch (kind) {
    case 'document': {
      const t = R.climate[sea] && Object.keys(R.climate[sea]).filter(k => ['supercell', 'multicell', 'thunderstorm', 'squall'].includes(k));
      const type = t && t.length ? pick(r, t) : 'thunderstorm';
      const min = 35 + diff * 9;
      c.title = `Document a ${TYPES[type].label.toLowerCase()}`;
      c.desc = `${c.client} needs high-quality images of a ${TYPES[type].label.toLowerCase()} in the ${R.name}. Photo score ${min}+ required.`;
      c.stages = [{ ev: 'photo', need: 1, have: 0, f: { type, minScore: min, region: R.id }, text: `Photograph a ${TYPES[type].label.toLowerCase()} (score ${min}+)` }];
      break;
    }
    case 'tornado': {
      c.title = 'Tornado documentation'; c.diff = Math.max(3, diff);
      c.desc = `Capture verifiable imagery of a tornado in the ${R.name} for ${c.client}.`;
      c.stages = [{ ev: 'photo', need: 1, have: 0, f: { tornado: true, region: R.id, minScore: 30 }, text: 'Photograph a tornado' }];
      c.reward.money *= 2.2; c.reward.rep *= 2; c.reward.rp *= 2; c.deadline += 1440 * 2;
      break;
    }
    case 'radar': {
      const n = 2 + Math.floor(diff / 2);
      c.title = 'Doppler radar survey'; c.desc = `Collect ${n} complete Doppler volume scans of active storms in the ${R.name}. Requires a portable Doppler or radar truck.`;
      c.stages = [{ ev: 'scan', need: n, have: 0, f: { region: R.id }, text: `Complete ${n} Doppler scans` }];
      c.needs = 'doppler'; c.reward.money *= 1.6; c.reward.rp *= 2;
      break;
    }
    case 'station': {
      const ids = R.stations.map((_, i) => R.id + '-st' + i);
      const a = pick(r, ids); let b = pick(r, ids); if (b === a) b = ids[(ids.indexOf(a) + 1) % ids.length];
      c.title = 'Weather station maintenance'; c.desc = `Two automated stations on the ${R.highway} corridor need servicing for ${c.client}. Stop at each and hold Interact to service it.`;
      c.stages = [{ ev: 'station', need: 1, have: 0, f: { station: a }, text: `Service station ${a.split('-st')[1] * 1 + 1}` }, { ev: 'station', need: 1, have: 0, f: { station: b }, text: `Service station ${b.split('-st')[1] * 1 + 1}` }];
      c.reward.money *= 0.75; c.reward.rep *= 0.8; c.diff = 1;
      break;
    }
    case 'hurricane': {
      const R2 = regs.find(x => x.id === 'gulf' || x.id === 'florida') || R;
      c.region = R2.id;
      c.title = 'Hurricane monitoring'; c.diff = 5;
      c.desc = `When a tropical system threatens the ${R2.name}, log data inside its rain bands, then document its effects.`;
      c.stages = [{ ev: 'data', need: 20, have: 0, f: { tropical: true }, text: 'Log 20 data points inside a tropical system' }, { ev: 'photo', need: 1, have: 0, f: { tropical: true, minScore: 25 }, text: 'Photograph the storm' }];
      c.reward.money *= 2.8 * (hasResearch('tropical') ? 1.3 : 1); c.reward.rep *= 2.5; c.reward.rp *= 3; c.deadline += 1440 * 5;
      break;
    }
    case 'seasonal': {
      const opts = { spring: ['supercell', 3, 'Spring supercell campaign'], summer: ['lightning', 3, 'Summer lightning study'], fall: ['squall', 2, 'Autumn squall line study'], winter: ['snow', 2, 'Winter storm survey'] }[sea];
      c.title = opts[2]; c.diff = Math.max(3, diff);
      if (opts[0] === 'lightning') { c.desc = `Capture ${opts[1]} photos with lightning in frame anywhere in your territory.`; c.stages = [{ ev: 'photo', need: opts[1], have: 0, f: { lightning: true }, text: `Lightning photos (${opts[1]})` }]; c.region = null; }
      else if (opts[0] === 'snow') { c.desc = `Document ${opts[1]} snowstorms or blizzards in the Great Lakes, Front Range or Plains.`; c.stages = [{ ev: 'photo', need: opts[1], have: 0, f: { snow: true, minScore: 20 }, text: `Winter storm photos (${opts[1]})` }]; c.region = null; }
      else { c.desc = `Season-long campaign: document ${opts[1]} separate ${TYPES[opts[0]].label.toLowerCase()}s.`; c.stages = [{ ev: 'photo', need: opts[1], have: 0, f: { type: opts[0], minScore: 40, unique: true }, text: `${TYPES[opts[0]].label}s documented (${opts[1]})` }]; c.region = null; }
      c.deadline = game.time + 1440 * 12; c.reward.money *= 3; c.reward.rep *= 2.5; c.reward.rp *= 2.5;
      break;
    }
    case 'investigation': {
      c.title = 'Multi-stage tornado investigation'; c.diff = 5;
      c.desc = `${c.client} is funding a full field investigation: intercept a tornadic supercell, collect in-situ data, document the tornado and survey the damage path.`;
      c.stages = [
        { ev: 'discover', need: 1, have: 0, f: { type: 'supercell', region: R.id }, text: 'Intercept a supercell' },
        { ev: 'research', need: 1, have: 0, f: { region: R.id }, text: 'Collect in-situ data (scan, probe, drone or mesonet)' },
        { ev: 'photo', need: 1, have: 0, f: { tornado: true, region: R.id }, text: 'Document a tornado' },
        { ev: 'survey', need: 1, have: 0, f: { region: R.id }, text: 'Survey the damage path where it crosses the road' },
      ];
      c.reward.money *= 4; c.reward.rep *= 3.5; c.reward.rp *= 4; c.deadline += 1440 * 4;
      break;
    }
    case 'forecast': {
      c.title = 'Forecast verification'; c.region = null; c.diff = 2;
      c.desc = `${c.client} wants a verified severe weather forecast. Issue a forecast at the Forecast Desk and score 50 or more when it verifies.`;
      c.stages = [{ ev: 'forecast', need: 1, have: 0, f: { minScore: 50 }, text: 'Issue a forecast scoring 50+' }];
      c.reward.money *= 0.9; c.reward.rp *= 1.5;
      break;
    }
    case 'survey': {
      c.title = 'Tornado damage survey'; c.diff = 2;
      c.desc = `Drive to where a recent tornado track crosses the ${R.highway} and document the damage for ${c.client}.`;
      c.stages = [{ ev: 'survey', need: 1, have: 0, f: { region: R.id }, text: 'Survey a tornado damage path' }];
      c.reward.money *= 1.1;
      break;
    }
  }
  if (lvl >= 10 && r() < 0.25) { c.elite = true; c.title = 'Elite: ' + c.title; for (const k in c.reward) c.reward[k] *= 2; }
  c.reward.money = Math.round(c.reward.money / 50) * 50; c.reward.rep = Math.round(c.reward.rep); c.reward.rp = Math.round(c.reward.rp); c.reward.xp = Math.round(c.reward.xp);
  return c;
}

export function boardSize() { return 3 + (game.level >= 2 ? 1 : 0) + (game.level >= 8 ? 1 : 0); }

export function refreshBoard(force = false) {
  const day = dayIndex();
  if (!force && game.contracts.lastRefresh === day && game.contracts.board.length) return;
  game.contracts.lastRefresh = day;
  const r = mulberry((game.seed + day * 7919) >>> 0);
  const lvl = game.level;
  const kinds = [['document', 4], ['station', 2], ['tornado', 1.5], ['survey', 1]];
  if (lvl >= 2 || hasEquip('doppler') || ownsVehicle('hauler')) kinds.push(['radar', 1.5]);
  if (lvl >= 3) kinds.push(['forecast', 1.5]);
  if (lvl >= 4) kinds.push(['seasonal', 1]);
  if (lvl >= 5 && game.unlocked.some(id => id === 'gulf' || id === 'florida')) kinds.push(['hurricane', 1]);
  if (lvl >= 6) kinds.push(['investigation', 1]);
  const board = [];
  const n = boardSize();
  // the very first contract is always an easy documentation job near home
  if (game.contracts.completed === 0 && !game.contracts.active.length && day === 0) {
    const c = makeContract('document', r, 1);
    c.region = 'plains'; c.title = 'First assignment: document a storm'; c.diff = 1; c.client = 'Prairie Weather Institute';
    c.desc = 'Prairie Weather Institute will pay for any decent storm photo in the Great Plains. Drive toward a storm on the radar, stop, and press C (camera) to take a photo.';
    c.stages = [{ ev: 'photo', need: 1, have: 0, f: { minScore: 20, region: 'plains' }, text: 'Photograph any storm (score 20+)' }];
    c.reward = { money: 1500, rep: 120, rp: 10, xp: 200 };
    board.push(c);
  }
  while (board.length < n) {
    let tot = 0; for (const [, w] of kinds) tot += w;
    let v = r() * tot, kind = kinds[0][0];
    for (const [k, w] of kinds) { v -= w; if (v <= 0) { kind = k; break; } }
    if (board.some(b => b.kind === kind) && r() < 0.7) continue;
    board.push(makeContract(kind, r, lvl));
  }
  game.contracts.board = board;
}

export function acceptContract(id) {
  const i = game.contracts.board.findIndex(c => c.id === id);
  if (i < 0) return false;
  if (game.contracts.active.length >= 3) { toast('You can run at most 3 contracts at once', 'red'); return false; }
  const c = game.contracts.board.splice(i, 1)[0];
  c.accepted = game.time;
  game.contracts.active.push(c);
  bus.emit('contracts');
  audio.ui('click');
  return true;
}
export function abandonContract(id) {
  const i = game.contracts.active.findIndex(c => c.id === id);
  if (i >= 0) { game.contracts.active.splice(i, 1); addRep(-25); bus.emit('contracts'); }
}

function matches(f, d) {
  if (!f) return true;
  if (f.region && d.region && f.region !== d.region) return false;
  if (f.region && !d.region && ['photo', 'scan', 'discover', 'research', 'survey'].includes(d.ev)) return false;
  if (f.type && d.type !== f.type) return false;
  if (f.minScore && (d.score || 0) < f.minScore) return false;
  if (f.tornado && !d.tornado) return false;
  if (f.lightning && !d.lightning) return false;
  if (f.tropical && !(d.type === 'hurricane' || d.type === 'tropical')) return false;
  if (f.snow && !(d.type === 'snow' || d.type === 'blizzard')) return false;
  if (f.station && d.station !== f.station) return false;
  return true;
}

export function contractEvent(ev, d = {}) {
  d.ev = ev;
  for (const c of game.contracts.active.slice()) {
    const st = c.stages[c.stage]; if (!st) continue;
    if (st.ev !== ev) continue;
    if (!matches(st.f, d)) continue;
    if (st.f && st.f.unique) { st.seen = st.seen || []; if (d.sys != null && st.seen.includes(d.sys)) continue; st.seen.push(d.sys); }
    st.have = Math.min(st.need, st.have + (d.amount || 1));
    if (st.have >= st.need) {
      c.stage++;
      if (c.stage >= c.stages.length) completeContract(c);
      else { toast(`${c.title}: stage complete — ${c.stages[c.stage].text}`, 'green'); audio.ui('cash'); }
    }
    bus.emit('contracts');
  }
}

export function completeContract(c) {
  const i = game.contracts.active.indexOf(c); if (i >= 0) game.contracts.active.splice(i, 1);
  const money = Math.round(c.reward.money * (hasResearch('sponsor') ? 1.2 : 1));
  addMoney(money, 'contract'); addRep(c.reward.rep); addRP(c.reward.rp); addXP(c.reward.xp);
  game.contracts.completed++;
  game.archive.contracts.unshift({ title: c.title, client: c.client, region: c.region, t: game.time, money, rep: c.reward.rep });
  if (game.archive.contracts.length > 60) game.archive.contracts.length = 60;
  if (game.contracts.completed >= 5) unlockAch('contracts5');
  if (game.contracts.completed >= 25) unlockAch('contracts25');
  bus.emit('contractDone', { c, money });
  audio.ui('cash');
}

export function expireContracts() {
  for (const c of game.contracts.active.slice()) if (game.time > c.deadline) { game.contracts.active.splice(game.contracts.active.indexOf(c), 1); addRep(-Math.round(c.reward.rep * 0.3)); toast(`Contract expired: ${c.title}`, 'red'); bus.emit('contracts'); }
}
export function timeLeft(c) { return fmtDur(c.deadline - game.time); }
export function activeObjective() {
  const c = game.contracts.active[0]; if (!c) return null;
  const st = c.stages[c.stage];
  return { c, st, text: st ? `${st.text}${st.need > 1 ? ` (${st.have}/${st.need})` : ''}` : '' };
}
export { REGIONS };
