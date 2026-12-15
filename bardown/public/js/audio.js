// All sound is synthesised with WebAudio (no audio files): UI blips, skates, stick slap,
// post "ping", glove pop, goal horn, crowd roar, fireworks and a little arena organ riff.
let ctx = null, master, sfxBus, musicBus, crowdBus, noiseBuf;
const vol = { master: 0.8, sfx: 0.9, music: 0.5, crowd: 0.6 };
let muted = false;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.connect(master);
  crowdBus = ctx.createGain(); crowdBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  applyVolumes();
  startCrowdBed();
}
export function setVolumes(v) { Object.assign(vol, v); applyVolumes(); }
export function setMuted(m) { muted = !!m; applyVolumes(); }
function applyVolumes() {
  if (!ctx) return;
  master.gain.value = muted ? 0 : vol.master;
  sfxBus.gain.value = vol.sfx; musicBus.gain.value = vol.music; crowdBus.gain.value = vol.crowd;
}

// ---- primitives
function tone({ f = 440, f2 = null, type = 'square', dur = 0.1, gain = 0.2, at = 0, attack = 0.005, bus = sfxBus }) {
  if (!ctx) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.05);
}
function noise({ dur = 0.2, gain = 0.3, at = 0, type = 'bandpass', f = 1000, f2 = null, q = 1, attack = 0.005, bus = sfxBus }) {
  if (!ctx) return;
  const t = ctx.currentTime + at;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl); fl.connect(g); g.connect(bus); s.start(t, Math.random()); s.stop(t + dur + 0.05);
}

// ---- crowd bed (always-on murmur that swells on goals)
let crowdGain = null;
function startCrowdBed() {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 600; f.Q.value = 0.6;
  crowdGain = ctx.createGain(); crowdGain.gain.value = 0.02;
  s.connect(f); f.connect(crowdGain); crowdGain.connect(crowdBus); s.start();
}
export function crowdSwell(level = 0.3, hold = 1.5) {
  if (!ctx || !crowdGain) return;
  const t = ctx.currentTime; const g = crowdGain.gain;
  g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(level, t + 0.15); g.setValueAtTime(level, t + hold); g.linearRampToValueAtTime(0.02, t + hold + 2.5);
  // cheers on top
  for (let i = 0; i < 6; i++) noise({ dur: 0.5 + Math.random() * 0.8, gain: level * 0.4, at: Math.random() * hold, f: 1200 + Math.random() * 1600, q: 4, bus: crowdBus });
}

// ---- named effects
const FX = {
  click: () => { tone({ f: 880, f2: 660, dur: 0.06, gain: 0.12 }); },
  hover: () => { tone({ f: 1320, dur: 0.025, gain: 0.04 }); },
  back: () => { tone({ f: 520, f2: 330, dur: 0.08, gain: 0.1 }); },
  whoosh: () => { noise({ dur: 0.28, gain: 0.18, f: 400, f2: 2400, q: 1.5 }); },
  tick: () => { tone({ f: 1500, dur: 0.03, gain: 0.07, type: 'triangle' }); },
  countdown: () => { tone({ f: 660, dur: 0.14, gain: 0.16 }); },
  go: () => { tone({ f: 990, dur: 0.3, gain: 0.18 }); tone({ f: 1320, dur: 0.3, gain: 0.1, at: 0.02 }); },
  urgent: () => { tone({ f: 1100, dur: 0.06, gain: 0.12 }); },
  submit: () => { tone({ f: 523, dur: 0.07, gain: 0.12 }); tone({ f: 784, dur: 0.12, gain: 0.12, at: 0.07 }); },
  error: () => { tone({ f: 220, f2: 160, dur: 0.18, gain: 0.14, type: 'sawtooth' }); },
  coin: () => { tone({ f: 988, dur: 0.07, gain: 0.12 }); tone({ f: 1319, dur: 0.18, gain: 0.12, at: 0.07 }); },
  levelup: () => { [523, 659, 784, 1047].forEach((f, i) => tone({ f, dur: 0.16, gain: 0.13, at: i * 0.09 })); },
  buy: () => { [784, 988, 1175, 1568].forEach((f, i) => tone({ f, dur: 0.1, gain: 0.1, at: i * 0.05, type: 'triangle' })); },
  skate: () => { for (let i = 0; i < 3; i++) noise({ dur: 0.18, gain: 0.08, at: i * 0.2, f: 3000, f2: 1800, q: 2 }); },
  windup: () => { noise({ dur: 0.3, gain: 0.07, f: 800, f2: 2000, q: 3 }); },
  shot: () => { noise({ dur: 0.07, gain: 0.45, type: 'highpass', f: 1500 }); tone({ f: 180, f2: 60, dur: 0.1, gain: 0.25, type: 'triangle' }); },
  slapshot: () => { noise({ dur: 0.1, gain: 0.6, type: 'highpass', f: 1200 }); tone({ f: 140, f2: 40, dur: 0.16, gain: 0.35, type: 'triangle' }); },
  block: () => { tone({ f: 120, f2: 70, dur: 0.12, gain: 0.35, type: 'triangle' }); noise({ dur: 0.12, gain: 0.2, f: 600 }); setTimeout(() => crowdSwell(0.08, 0.5), 50); },
  glove: () => { noise({ dur: 0.06, gain: 0.4, type: 'lowpass', f: 900 }); tone({ f: 200, f2: 110, dur: 0.08, gain: 0.3 }); setTimeout(() => crowdSwell(0.12, 0.6), 80); },
  post: () => { [2093, 2637, 3136].forEach((f, i) => tone({ f, dur: 1.2 - i * 0.2, gain: 0.12, type: 'sine', attack: 0.002 })); tone({ f: 1046, dur: 0.6, gain: 0.08, type: 'triangle' }); setTimeout(() => crowdSwell(0.22, 0.6), 100); },
  crossbar: () => { [1760, 2349, 2960, 3520].forEach((f, i) => tone({ f, dur: 1.6 - i * 0.2, gain: 0.12, type: 'sine', attack: 0.002 })); },
  glass: () => { noise({ dur: 0.25, gain: 0.3, f: 900, q: 0.7 }); tone({ f: 90, f2: 60, dur: 0.2, gain: 0.2, type: 'triangle' }); },
  boards: () => { tone({ f: 90, f2: 50, dur: 0.25, gain: 0.4, type: 'triangle' }); noise({ dur: 0.2, gain: 0.25, type: 'lowpass', f: 500 }); },
  goal: () => { horn(1.4); crowdSwell(0.4, 1.4); },
  legendGoal: () => { horn(2.6); crowdSwell(0.7, 3); organ(); },
  firework: () => { noise({ dur: 0.5, gain: 0.25, type: 'lowpass', f: 1400, f2: 200 }); for (let i = 0; i < 5; i++) noise({ dur: 0.05, gain: 0.08, at: 0.1 + Math.random() * 0.4, type: 'highpass', f: 4000 }); },
  'title:miss': () => { tone({ f: 330, f2: 220, dur: 0.3, gain: 0.1, type: 'triangle' }); },
  'title:common': () => { tone({ f: 392, dur: 0.12, gain: 0.1 }); },
  'title:uncommon': () => { tone({ f: 523, dur: 0.1, gain: 0.1 }); tone({ f: 659, dur: 0.16, gain: 0.1, at: 0.09 }); },
  'title:rare': () => { [523, 659, 784].forEach((f, i) => tone({ f, dur: 0.14, gain: 0.1, at: i * 0.08 })); },
  'title:epic': () => { [523, 659, 784, 1047].forEach((f, i) => tone({ f, dur: 0.16, gain: 0.11, at: i * 0.08 })); },
  'title:legendary': () => { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone({ f, dur: 0.22, gain: 0.12, at: i * 0.07 })); },
};
function horn(dur) {
  // the classic two-tone low horn
  for (const [f, g] of [[110, 0.22], [138.6, 0.18], [220, 0.08], [277, 0.05]]) {
    tone({ f, dur, gain: g, type: 'sawtooth', attack: 0.04 });
  }
}
function organ() {
  // "da da da DUT da DAAA" style arena riff (original phrase)
  const notes = [[392, 0.12], [523, 0.12], [659, 0.12], [784, 0.24], [659, 0.12], [784, 0.45]];
  let at = 0.4;
  for (const [f, d] of notes) { tone({ f, dur: d + 0.05, gain: 0.08, type: 'square', at, bus: musicBus }); tone({ f: f * 2, dur: d + 0.05, gain: 0.03, type: 'sine', at, bus: musicBus }); at += d; }
}
export function playOrgan() { organ(); }

export function sfx(name) {
  if (!ctx || muted) return;
  const fn = FX[name]; if (fn) try { fn(); } catch { /* audio graph errors are not fatal */ }
}
