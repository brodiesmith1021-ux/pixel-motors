/* SLOT EMPIRE - synthesized sound effects and chiptune music (Web Audio, no files). */
(function () {
  'use strict';
  const SE = window.SE;
  const A = SE.AUDIO = { ready: false, machine: 'rust', song: null };
  let ctx, master, musicBus, sfxBus, noiseBuf, comp;

  A.init = function () {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    master = ctx.createGain(); musicBus = ctx.createGain(); sfxBus = ctx.createGain();
    musicBus.connect(master); sfxBus.connect(master); master.connect(comp); comp.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    A.ready = true;
    A.applySettings();
    setInterval(schedule, 25);
  };
  A.applySettings = function () {
    if (!ctx || !SE.state) return;
    const s = SE.state.settings;
    const m = s.muted ? 0 : s.master;
    master.gain.setTargetAtTime(m, ctx.currentTime, 0.05);
    musicBus.gain.setTargetAtTime(s.music * 0.55, ctx.currentTime, 0.05);
    sfxBus.gain.setTargetAtTime(s.sfx, ctx.currentTime, 0.05);
  };
  const now = () => ctx.currentTime;
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

  function tone(f, dur, type, vol, when, opt) {
    if (!ctx) return;
    opt = opt || {};
    const t = when || now();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'square'; o.frequency.setValueAtTime(f, t);
    if (opt.slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, opt.slide), t + dur);
    if (opt.detune) o.detune.value = opt.detune;
    if (opt.vib) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = opt.vib; lg.gain.value = f * 0.02; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + 0.1); }
    const a = opt.attack || 0.005;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = o;
    if (opt.lp) { const f2 = ctx.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = opt.lp; o.connect(f2); node = f2; }
    node.connect(g); g.connect(opt.bus || sfxBus);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dur, vol, when, opt) {
    if (!ctx) return;
    opt = opt || {};
    const t = when || now();
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = opt.type || 'bandpass'; f.frequency.value = opt.f || 2000; f.Q.value = opt.q || 1;
    if (opt.sweep) f.frequency.exponentialRampToValueAtTime(opt.sweep, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(opt.bus || sfxBus);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }
  A.tone = tone; A.noise = noise;

  // machine voice: each machine sounds a little different
  function voice() {
    switch (A.machine) {
      case 'rust': return { w: 'sawtooth', p: 0.94, det: 18 };
      case 'seven': return { w: 'square', p: 1, det: 0 };
      case 'neon': return { w: 'square', p: 1.12, det: 6 };
      case 'diamond': return { w: 'triangle', p: 1.26, det: 0 };
      case 'emperor': return { w: 'triangle', p: 0.89, det: 0 };
      case 'royal': return { w: 'square', p: 1.19, det: 4 };
      case 'cosmic': return { w: 'sine', p: 1.33, det: 0, vib: 6 };
    }
    return { w: 'square', p: 1, det: 0 };
  }

  A.sfx = function (name, arg) {
    if (!ctx || !A.ready) return;
    const t = now(), v = voice();
    switch (name) {
      case 'click': tone(900, 0.04, 'square', 0.08, t); tone(1400, 0.03, 'square', 0.05, t + 0.02); break;
      case 'hover': tone(1200, 0.025, 'triangle', 0.03, t); break;
      case 'lever':
        for (let i = 0; i < 5; i++) noise(0.03, 0.25, t + i * 0.035, { f: 2500 + i * 200, q: 6 });
        tone(110, 0.18, 'square', 0.18, t + 0.18, { slide: 50, lp: 600 }); noise(0.12, 0.35, t + 0.18, { f: 400, q: 1 });
        break;
      case 'button': tone(300, 0.06, 'square', 0.12, t, { lp: 1200 }); noise(0.04, 0.2, t, { f: 1500 }); break;
      case 'tick': noise(0.015, 0.12, t, { f: 3200 + Math.random() * 800, q: 8 }); break;
      case 'stop': tone(140 * v.p, 0.1, 'square', 0.16, t, { slide: 70, lp: 900 }); noise(0.06, 0.3, t, { f: 900, q: 2 });
        if (A.machine === 'rust') noise(0.08, 0.12, t + 0.03, { f: 3000, q: 10 }); break;
      case 'win': {
        const base = 72 + (arg || 0);
        [0, 4, 7, 12].forEach((n, i) => tone(mtof(base + n) * v.p, 0.14, v.w, 0.1, t + i * 0.07, { detune: v.det, vib: v.vib }));
        break;
      }
      case 'bigwin': {
        const mel = [0, 4, 7, 12, 7, 12, 16, 19];
        mel.forEach((n, i) => { tone(mtof(72 + n) * v.p, 0.16, v.w, 0.11, t + i * 0.09, { detune: v.det }); tone(mtof(60 + n) * v.p, 0.16, 'triangle', 0.1, t + i * 0.09); });
        tone(mtof(91) * v.p, 0.6, v.w, 0.1, t + mel.length * 0.09, { vib: 7 });
        break;
      }
      case 'coins': {
        const n = Math.min(14, arg || 6);
        for (let i = 0; i < n; i++) { const tt = t + i * 0.055 + Math.random() * 0.02; tone(2400 + Math.random() * 900, 0.08, 'square', 0.035, tt); tone(3600 + Math.random() * 600, 0.05, 'triangle', 0.03, tt + 0.01); }
        break;
      }
      case 'jackpot': {
        const fan = [0, 0, 7, 7, 12, 12, 16, 19, 24];
        fan.forEach((n, i) => { tone(mtof(67 + n), 0.22, 'square', 0.1, t + i * 0.12); tone(mtof(55 + n), 0.22, 'sawtooth', 0.06, t + i * 0.12, { lp: 2000 }); });
        for (let i = 0; i < 24; i++) tone(mtof(84 + [0, 4, 7, 12][i % 4]), 0.08, 'triangle', 0.06, t + 1.1 + i * 0.06);
        tone(mtof(43), 1.6, 'sawtooth', 0.1, t + 1.08, { lp: 800 });
        break;
      }
      case 'lose': if (A.machine === 'rust') tone(180, 0.18, 'sawtooth', 0.05, t, { slide: 120, lp: 700 }); break;
      case 'buy': tone(1046, 0.07, 'square', 0.09, t); tone(1568, 0.16, 'square', 0.08, t + 0.07); noise(0.1, 0.12, t + 0.07, { f: 6000, q: 2 }); break;
      case 'deny': tone(150, 0.12, 'square', 0.09, t, { lp: 800 }); tone(110, 0.15, 'square', 0.09, t + 0.1, { lp: 800 }); break;
      case 'unlock': [0, 4, 7, 11, 14, 19].forEach((n, i) => tone(mtof(72 + n), 0.3, 'triangle', 0.09, t + i * 0.08, { vib: 5 })); break;
      case 'achieve': [12, 16, 19, 24].forEach((n, i) => tone(mtof(72 + n), 0.18, 'square', 0.07, t + i * 0.08)); noise(0.3, 0.06, t + 0.3, { f: 8000, q: 1 }); break;
      case 'event': noise(0.5, 0.15, t, { f: 400, sweep: 5000, q: 3 }); [0, 7, 12, 19].forEach((n, i) => tone(mtof(76 + n), 0.2, 'triangle', 0.08, t + 0.3 + i * 0.07)); break;
      case 'whoosh': noise(0.6, 0.25, t, { f: 300, sweep: 3000, q: 2 }); break;
      case 'kick': tone(90, 0.12, 'square', 0.18, t, { slide: 40, lp: 500 }); noise(0.1, 0.2, t, { f: 600 }); break;
      case 'repair': for (let i = 0; i < 4; i++) { noise(0.05, 0.25, t + i * 0.09, { f: 3000, q: 4 }); tone(600 + i * 150, 0.05, 'square', 0.06, t + i * 0.09); } A.sfx('buy'); break;
      case 'reel': tone(200, 0.3, 'sawtooth', 0.1, t, { slide: 800, lp: 1600 }); noise(0.3, 0.2, t, { f: 1000, sweep: 4000 }); break;
      case 'levelup': [0, 4, 7, 12, 16].forEach((n, i) => tone(mtof(67 + n), 0.15, 'square', 0.08, t + i * 0.06)); break;
    }
  };

  // spinning reel ticks while any reel is moving
  let tickTimer = null;
  A.spinLoop = function (on, rate) {
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
    if (on && ctx) tickTimer = setInterval(() => A.sfx('tick'), rate || 55);
  };

  // ---------------------------------------------------------------- music
  const SCALES = { minor: [0, 2, 3, 5, 7, 8, 10], major: [0, 2, 4, 5, 7, 9, 11], dorian: [0, 2, 3, 5, 7, 9, 10] };
  const SONGS = {
    menu:     { bpm: 74, root: 57, scale: 'minor', prog: [0, 5, 2, 6], bass: 'x.......x.......', arp: 'x...x...x...x...', lead: 'sine', bassW: 'triangle', pad: true, drums: { k: 'x.........x.....', h: '....x.......x...' }, mel: true, leadVol: 0.05 },
    alley:    { bpm: 70, root: 57, scale: 'minor', prog: [0, 5, 2, 6], bass: 'x.......x...x...', arp: 'x.x.x.x.x.x.x.x.', lead: 'triangle', bassW: 'triangle', pad: true, drums: { k: 'x.......x.......', h: '....x.......x...' }, leadVol: 0.035 },
    backroom: { bpm: 92, root: 50, scale: 'dorian', prog: [1, 4, 0, 0], bass: 'x.x.x.x.x.x.x.x.', walk: true, arp: '..x...x...x..x..', lead: 'triangle', bassW: 'triangle', pad: true, sev: true, drums: { k: 'x.....x.x.......', h: 'x.xxx.xxx.xxx.xx', s: '....x.......x...' }, leadVol: 0.04 },
    neon:     { bpm: 118, root: 52, scale: 'minor', prog: [0, 5, 2, 6], bass: 'xxxxxxxxxxxxxxxx', arp: 'xxxxxxxxxxxxxxxx', lead: 'square', bassW: 'sawtooth', drums: { k: 'x...x...x...x...', h: '..x...x...x...x.', s: '....x.......x...' }, leadVol: 0.03 },
    grand:    { bpm: 100, root: 53, scale: 'major', prog: [0, 5, 3, 4], bass: 'x.....x.x.......', arp: 'x.xxx.xxx.xxx.xx', lead: 'triangle', bassW: 'triangle', pad: true, drums: { h: 'x...x...x...x...', k: 'x.......x.......' }, leadVol: 0.045 },
    club:     { bpm: 94, root: 51, scale: 'major', prog: [0, 3, 1, 4], bass: 'x..x..x...x..x..', arp: '..x...x...x...x.', lead: 'sine', bassW: 'triangle', pad: true, sev: true, drums: { k: 'x.....x...x.....', h: '..x...x...x...x.', s: '....x.......x...' }, leadVol: 0.05 },
    skyline:  { bpm: 124, root: 55, scale: 'major', prog: [0, 4, 5, 3], bass: 'x.x.x.x.x.x.x.x.', arp: 'xxxxxxxxxxxxxxxx', lead: 'square', bassW: 'sawtooth', pad: true, drums: { k: 'x...x...x...x...', h: '..x...x...x...x.', s: '....x.......x...' }, leadVol: 0.03, mel: true }
  };
  let step = 0, nextT = 0, cur = null, fadeTo = null;
  A.playSong = function (name) {
    if (A.song === name) return;
    A.song = name; fadeTo = SONGS[name] || null;
    if (!ctx) return;
    if (!cur) { cur = fadeTo; step = 0; nextT = now() + 0.1; }
  };
  function chordNotes(song, deg) {
    const sc = SCALES[song.scale];
    const note = d => song.root + sc[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);
    const n = [note(deg), note(deg + 2), note(deg + 4)];
    if (song.sev) n.push(note(deg + 6));
    return n;
  }
  function schedule() {
    if (!ctx || !cur) { if (fadeTo && ctx) { cur = fadeTo; step = 0; nextT = now() + 0.1; } return; }
    const spb = 60 / cur.bpm / 4;
    while (nextT < now() + 0.15) {
      if (step % 64 === 0 && fadeTo !== cur) { cur = fadeTo; if (!cur) return; }
      playStep(cur, step, nextT, spb);
      step++; nextT += spb;
    }
  }
  function playStep(s, i, t, spb) {
    const bar = Math.floor(i / 16) % s.prog.length, k = i % 16;
    const ch = chordNotes(s, s.prog[bar]);
    const mb = musicBus;
    if (s.bass[k] === 'x') {
      let n = ch[0] - 12;
      if (s.walk) n = chordNotes(s, s.prog[bar] + [0, 2, 4, 5][(k >> 2) % 4])[0] - 12;
      if (s.bpm > 110 && k % 2) n += 12;
      tone(mtof(n), spb * (s.walk ? 3.5 : 1.8), s.bassW, 0.12, t, { bus: mb, lp: s.bassW === 'sawtooth' ? 700 : 2000 });
    }
    if (s.arp[k] === 'x') {
      const n = ch[(k >> (s.bpm > 110 ? 0 : 1)) % ch.length] + 12;
      tone(mtof(n), spb * 1.6, s.lead, s.leadVol, t, { bus: mb, lp: 3000 });
    }
    if (s.pad && k === 0) ch.forEach(n => tone(mtof(n), spb * 15, 'triangle', 0.025, t, { bus: mb, attack: 0.3, lp: 1500 }));
    if (s.mel && (k === 0 || k === 6 || k === 10)) {
      const seed = (i * 7 + bar * 13) % 5;
      const n = ch[seed % ch.length] + 24;
      tone(mtof(n), spb * 3, 'square', 0.022, t, { bus: mb, vib: 5, lp: 2600 });
    }
    const d = s.drums || {};
    if (d.k && d.k[k] === 'x') { tone(110, 0.12, 'sine', 0.22, t, { slide: 40, bus: mb }); }
    if (d.h && d.h[k] === 'x') noise(0.03, 0.05, t, { f: 8000, q: 1, type: 'highpass', bus: mb });
    if (d.s && d.s[k] === 'x') noise(0.12, 0.09, t, { f: 1800, q: 0.8, bus: mb });
    // rain bed in the alley
    if ((A.song === 'alley' || A.song === 'menu') && k % 4 === 0 && SE.state && SE.state.settings.rain) noise(spb * 4.2, 0.018, t, { f: 5000, q: 0.5, type: 'highpass', bus: mb });
  }
})();
