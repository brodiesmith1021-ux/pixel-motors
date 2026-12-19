// Research actions: photo scoring, discoveries, instrument data, forecasts and the archive.
import { game, bus, addMoney, addRP, addXP, unlockAch, hasResearch, hasEquip, fmtDate, fmtTime } from '../core/state.js';
import { TYPES, stormTitle, cellName, TOR_WIND } from '../weather/engine.js';
import { clamp, haversine } from '../core/util.js';
import { contractEvent } from './missions.js';
import { toast } from '../ui/ui.js';

const BASE = { supercell: 42, squall: 30, multicell: 26, thunderstorm: 20, hurricane: 34, tropical: 26, blizzard: 26, snow: 16, rain: 8, fog: 12, heat: 6 };

// subjects: [{s, cx (0..1 frame), w (fraction of frame width), dist, visible}]
export function scorePhoto({ subjects, tornado, lightning, sunE, night, speedKmh, inside, region }) {
  const notes = [];
  let best = null, bestScore = 0;
  for (const sub of subjects) {
    const s = sub.s;
    let sc = BASE[s.type] || 10;
    sc *= 0.55 + 0.6 * s.intensity;
    // framing
    if (sub.cx < 0.04 || sub.cx > 0.96) sc *= 0.35;
    else { const thirds = Math.min(Math.abs(sub.cx - 1 / 3), Math.abs(sub.cx - 2 / 3)); if (thirds < 0.08) sc += 6; }
    // size in frame
    const w = sub.w;
    sc *= w < 0.12 ? 0.35 : w < 0.3 ? 0.7 : w < 1.3 ? 1 : 0.8;
    if (s.type === 'supercell' && hasResearch('structure1')) sc *= 1.15;
    if (sc > bestScore) { bestScore = sc; best = sub; }
  }
  if (inside && !best) { bestScore = (BASE[inside.type] || 10) * (0.6 + 0.5 * inside.intensity); best = { s: inside, inside: true }; notes.push('Inside the storm'); }
  let score = bestScore;
  if (tornado) { score += 34 + tornado.ef * 6; notes.push(`Tornado EF${tornado.ef} in frame`); }
  if (lightning) { score += 12; notes.push('Lightning captured'); }
  if (sunE > -2 && sunE < 10 && !night) { score += 10; notes.push('Golden hour light'); }
  if (night && lightning) score += 8;
  if (speedKmh > 60) { score *= 0.45; notes.push('Motion blur (driving fast)'); }
  else if (speedKmh > 18) { score *= 0.72; notes.push('Slight motion blur'); }
  if (hasEquip('camera_pro')) { score *= 1.35; notes.push('Cinema camera'); }
  score = Math.round(clamp(score, 0, 100));
  if (!best) notes.push('No storm in frame');
  return { score, subject: best && best.s, notes };
}

export function recordPhoto(img, res, ctx) {
  const s = res.subject;
  const entry = {
    id: 'P' + game.time.toFixed(0) + Math.floor(Math.random() * 1000), t: game.time, img, score: res.score,
    caption: s ? stormTitle(s) + (ctx.tornado ? ` · EF${ctx.tornado.ef} tornado` : '') : 'Landscape', type: s ? s.type : null, region: ctx.region,
    ef: ctx.tornado ? ctx.tornado.ef : null, lightning: !!ctx.lightning, notes: res.notes,
  };
  game.archive.photos.unshift(entry);
  // keep thumbnails for the most recent 40 photos to protect storage
  game.archive.photos.forEach((p, i) => { if (i >= 40) p.img = null; });
  if (game.archive.photos.length > 120) game.archive.photos.length = 120;
  game.stats.photos++;
  const rp = addRP(Math.round(res.score / 9));
  addXP(res.score);
  let money = 0;
  if (hasResearch('media') && res.score >= 40) { money = res.score * 9; addMoney(money, 'licensing'); }
  unlockAch('first_photo');
  if (s && s.type === 'supercell' && s.stage === 'mature' && res.score >= 40) unlockAch('supercell');
  if (ctx.tornado && res.score >= 30) { unlockAch('tornado'); game.stats.tornadoes++; if (ctx.tornado.ef >= 4) unlockAch('ef4'); markStorm(s, { ef: ctx.tornado.ef }); addRare(`EF${ctx.tornado.ef} tornado photographed`, ctx.tornado.ef >= 4); }
  if (ctx.lightning) { unlockAch('lightning'); if (ctx.night) unlockAch('night'); }
  if (s && s.type === 'blizzard' && res.score >= 25) unlockAch('blizzard');
  if (s) markStorm(s, { photo: true });
  contractEvent('photo', { score: res.score, type: s && s.type, tornado: !!ctx.tornado, lightning: !!ctx.lightning, region: ctx.region, sys: s && s.id });
  return { rp, money, entry };
}

export function markStorm(s, o = {}) {
  if (!s) return null;
  let e = game.archive.storms.find(x => x.id === s.id && x.seed === s.seed);
  const isNew = !e;
  if (!e) {
    e = { id: s.id, seed: s.seed, type: s.type, title: stormTitle(s), name: cellName(s), t: game.time, region: o.region || null, maxI: s.intensity, ef: null, photos: 0, data: 0 };
    game.archive.storms.unshift(e);
    if (game.archive.storms.length > 150) game.archive.storms.length = 150;
  }
  e.maxI = Math.max(e.maxI, s.intensity);
  if (o.ef != null) e.ef = Math.max(e.ef ?? -1, o.ef);
  if (o.photo) e.photos++;
  if (o.data) e.data += o.data;
  if (game.archive.storms.length + game.archive.photos.length >= 20) unlockAch('archive20');
  return { e, isNew };
}
export function discover(s, region) {
  if (s.discovered) return;
  s.discovered = true;
  const { isNew } = markStorm(s, { region });
  if (isNew) {
    const firstOfType = game.archive.storms.filter(x => x.type === s.type).length === 1;
    const rp = addRP(firstOfType ? 15 : 3);
    toast(`Discovered: ${stormTitle(s)}${firstOfType ? ' — first of its kind!' : ''} (+${rp} RP)`, 'gold');
    if (s.type === 'hurricane' && s.cat >= 4) addRare(`Category ${s.cat} Hurricane ${s.name} observed`, true);
  }
  contractEvent('discover', { type: s.type, region, sys: s.id });
}
export function addFinding(kind, text, rp = 0) {
  game.archive.findings.unshift({ t: game.time, kind, text, rp });
  if (game.archive.findings.length > 100) game.archive.findings.length = 100;
}
export function addRare(text, rare) {
  game.archive.findings.unshift({ t: game.time, kind: rare ? 'rare' : 'event', text, rp: 0 });
}

// ---------------- forecasting ----------------
export const FC_MODES = [
  { id: 'none', label: 'Quiet', desc: 'No significant storms' },
  { id: 'thunder', label: 'Thunderstorms', desc: 'Ordinary or multicell storms' },
  { id: 'supercell', label: 'Supercells', desc: 'Rotating storms with hail' },
  { id: 'squall', label: 'Squall line', desc: 'Organised line of damaging winds' },
  { id: 'tornado', label: 'Tornadoes', desc: 'Tornadic supercells' },
];
export function issueForecast({ lat, lon, mode, hours = 12, label }) {
  game.forecast = { issued: game.time, lat, lon, mode, label, until: game.time + hours * 60, obs: { thunder: 0, supercell: 0, squall: 0, tornado: 0, minDist: 9999 }, samples: 0 };
  game.stats.forecasts++;
}
// Called every game minute or so by the main loop
export function updateForecast(engine) {
  const f = game.forecast; if (!f || f.done) return;
  if (game.time - (f.lastSample || 0) >= 20) {
    f.lastSample = game.time; f.samples++;
    for (const s of engine.systems) {
      if (!TYPES[s.type].conv) continue;
      const d = haversine(f.lat, f.lon, s.lat, s.lon);
      if (d > 300) continue;
      f.obs.minDist = Math.min(f.obs.minDist, d);
      const w = d < 120 ? 1 : 0.5;
      if (s.type === 'supercell') f.obs.supercell += w; else if (s.type === 'squall') f.obs.squall += w; else f.obs.thunder += w;
      if (s.tornado) f.obs.tornado += w;
    }
  }
  if (game.time >= f.until) verifyForecast();
}
export function verifyForecast() {
  const f = game.forecast; if (!f || f.done) return;
  const o = f.obs;
  const any = o.thunder + o.supercell + o.squall > 0;
  let score = 0;
  const near = clamp(1 - o.minDist / 250, 0, 1);
  switch (f.mode) {
    case 'none': score = any ? (o.minDist > 150 ? 60 : 15) : 95; break;
    case 'thunder': score = any ? 55 + 35 * near : 10; break;
    case 'supercell': score = o.supercell > 0 ? 60 + 35 * near : any ? 30 : 5; break;
    case 'squall': score = o.squall > 0 ? 60 + 35 * near : any ? 30 : 5; break;
    case 'tornado': score = o.tornado > 0 ? 70 + 30 * near : o.supercell > 0 ? 40 : any ? 15 : 0; break;
  }
  score = Math.round(clamp(score, 0, 100));
  f.done = true; f.score = score;
  const rp = addRP(Math.round(score / 6));
  addXP(score * 2);
  if (score >= 80) unlockAch('forecast');
  addFinding('forecast', `Forecast (${FC_MODES.find(m => m.id === f.mode).label}) verified: score ${score}. Observed ${Math.round(o.supercell)} supercell, ${Math.round(o.squall)} squall, ${Math.round(o.thunder)} thunderstorm samples; ${o.tornado ? 'tornadoes reported' : 'no tornadoes'}.`, rp);
  toast(`Forecast verified: ${score}/100 (+${rp} RP)`, score >= 50 ? 'green' : 'red');
  contractEvent('forecast', { score });
  bus.emit('forecastDone', f);
}
export { TOR_WIND, fmtDate, fmtTime };
