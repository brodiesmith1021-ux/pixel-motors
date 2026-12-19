// Procedural audio: every sound is synthesised with WebAudio, so the game ships no audio files
// and the mix reacts continuously to weather, vehicle and location.
import { settings } from '../core/state.js';
import { clamp, lerp } from '../core/util.js';

class Audio {
  constructor() { this.ctx = null; this.ready = false; this.loops = {}; this.engineV = null; this.lastUi = 0; }

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.comp = c.createDynamicsCompressor(); this.comp.threshold.value = -14; this.comp.ratio.value = 4; this.comp.connect(c.destination);
    this.master = c.createGain(); this.master.connect(this.comp);
    this.sfxBus = c.createGain(); this.sfxBus.connect(this.master);
    this.ambBus = c.createGain(); this.ambBus.connect(this.master);
    this.engBus = c.createGain(); this.engBus.connect(this.master);
    // a short convolution "outdoor" reverb for thunder
    this.verb = c.createConvolver(); this.verb.buffer = this.impulse(3.2, 2.2); this.verbGain = c.createGain(); this.verbGain.gain.value = 0.5; this.verb.connect(this.verbGain); this.verbGain.connect(this.ambBus);
    this.white = this.noiseBuf('white'); this.brown = this.noiseBuf('brown'); this.pink = this.noiseBuf('pink');
    this.applyVolumes();
    this.buildLoops();
    this.ready = true;
  }
  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(settings.master, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(settings.sfx, t, 0.05);
    this.ambBus.gain.setTargetAtTime(settings.ambience, t, 0.05);
    this.engBus.gain.setTargetAtTime(settings.engine, t, 0.05);
  }
  noiseBuf(kind, secs = 3) {
    const c = this.ctx, n = c.sampleRate * secs, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    let last = 0, b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
      else if (kind === 'pink') { b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2; }
      else d[i] = w;
    }
    return b;
  }
  impulse(secs, decay) {
    const c = this.ctx, n = c.sampleRate * secs, b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay); }
    return b;
  }
  src(buf, loop = true) { const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = loop; s.loopStart = Math.random(); return s; }
  filt(type, f, q = 0.7) { const x = this.ctx.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; }
  gain(v = 0) { const g = this.ctx.createGain(); g.gain.value = v; return g; }

  buildLoops() {
    const c = this.ctx;
    const mk = (buf, chain, bus = this.ambBus) => { const s = this.src(buf); const g = this.gain(0); let n = s; for (const f of chain) { n.connect(f); n = f; } n.connect(g); g.connect(bus); s.start(0, Math.random() * 2); return { s, g, chain }; };
    this.loops.rainLight = mk(this.white, [this.filt('highpass', 1800), this.filt('lowpass', 7000)]);
    this.loops.rainHeavy = mk(this.pink, [this.filt('lowpass', 2400), this.filt('highshelf', 3000)]);
    this.loops.roof = mk(this.brown, [this.filt('bandpass', 420, 0.6)]); // rain drumming on the roof (inside vehicle)
    const wf = this.filt('bandpass', 500, 0.9);
    this.loops.wind = mk(this.pink, [wf]); this.windFilter = wf;
    this.loops.roar = mk(this.brown, [this.filt('lowpass', 260, 1.2), this.filt('peaking', 90, 1)]);
    this.loops.road = mk(this.brown, [this.filt('lowpass', 500)], this.engBus);
    this.loops.gravel = mk(this.white, [this.filt('bandpass', 2600, 0.5)], this.engBus);
    this.loops.splash = mk(this.white, [this.filt('bandpass', 1200, 0.4)], this.engBus);
    this.loops.skid = mk(this.white, [this.filt('bandpass', 1900, 6)], this.engBus);
    // garage hum
    const hum = c.createOscillator(); hum.type = 'sine'; hum.frequency.value = 60; const hg = this.gain(0); hum.connect(hg); hg.connect(this.ambBus); hum.start();
    const buzz = c.createOscillator(); buzz.type = 'sawtooth'; buzz.frequency.value = 120; const bf = this.filt('bandpass', 2400, 8); const bg = this.gain(0); buzz.connect(bf); bf.connect(bg); bg.connect(this.ambBus); buzz.start();
    this.loops.hum = { g: hg, extra: bg };
    this.loops.hvac = mk(this.pink, [this.filt('lowpass', 300)]);
    this.loops.radio = mk(this.white, [this.filt('bandpass', 1800, 1.5)]);
    this.amb = { crickets: 0, birds: 0, gulls: 0, frogs: 0 };
    this.nextCritter = 0;
  }
  setLoop(name, v, tc = 0.25) { if (!this.ready) return; const l = this.loops[name]; if (l) l.g.gain.setTargetAtTime(Math.max(0, v), this.ctx.currentTime, tc); }

  // Called every frame by the active scene with the current soundscape.
  soundscape(o) {
    if (!this.ready) return;
    const inside = o.inside ? 0.55 : 1;
    this.setLoop('rainLight', (o.rain || 0) * 0.22 * inside + (o.snow || 0) * 0.03);
    this.setLoop('rainHeavy', Math.pow(o.rain || 0, 1.5) * 0.35 * inside);
    this.setLoop('roof', o.inside ? (o.rain || 0) * 0.25 + (o.hail || 0) * 0.2 : 0);
    const w = clamp((o.wind || 0) / 90, 0, 1.3);
    this.setLoop('wind', w * w * 0.5 + w * 0.06);
    if (this.windFilter) this.windFilter.frequency.setTargetAtTime(300 + w * 900 + Math.sin(this.ctx.currentTime * 0.7) * 120 * w, this.ctx.currentTime, 0.3);
    this.setLoop('roar', clamp(o.tornado || 0, 0, 1) * 1.1);
    const hum = this.loops.hum; const tc = this.ctx.currentTime;
    hum.g.gain.setTargetAtTime(o.garage ? 0.025 : 0, tc, 0.3); hum.extra.gain.setTargetAtTime(o.garage ? 0.006 : 0, tc, 0.3);
    this.setLoop('hvac', o.garage ? 0.12 : 0);
    this.setLoop('radio', o.radio ? 0.012 : 0);
    // critters
    const now = this.ctx.currentTime;
    if (now > this.nextCritter && !o.garage && (o.rain || 0) < 0.2 && (o.wind || 0) < 35) {
      this.nextCritter = now + 0.4 + Math.random() * 2.5;
      if (o.night && o.biome !== 'mountain' && Math.random() < 0.8) this.cricket(o.biome === 'gulf' || o.biome === 'florida');
      else if (!o.night && Math.random() < 0.5) (o.biome === 'florida' || o.biome === 'gulf') && Math.random() < 0.4 ? this.gull() : this.bird();
    }
  }
  cricket(frog) {
    const c = this.ctx, t = c.currentTime;
    if (frog) { const o = c.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(180 + Math.random() * 60, t); o.frequency.exponentialRampToValueAtTime(120, t + 0.18); const f = this.filt('lowpass', 900); const g = this.gain(0); o.connect(f); f.connect(g); g.connect(this.ambBus); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.02, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22); o.start(t); o.stop(t + 0.25); return; }
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = 4300 + Math.random() * 600;
    const g = this.gain(0); o.connect(g); g.connect(this.ambBus);
    for (let i = 0; i < 3; i++) { const s = t + i * 0.07; g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.012, s + 0.01); g.gain.linearRampToValueAtTime(0, s + 0.045); }
    o.start(t); o.stop(t + 0.3);
  }
  bird() {
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = this.gain(0);
    o.type = 'sine'; const f0 = 2400 + Math.random() * 1800;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 1.5, t + 0.06); o.frequency.exponentialRampToValueAtTime(f0 * 0.8, t + 0.14);
    o.connect(g); g.connect(this.ambBus); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.01, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.start(t); o.stop(t + 0.2);
  }
  gull() {
    const c = this.ctx, t = c.currentTime;
    for (let i = 0; i < 3; i++) {
      const o = c.createOscillator(), g = this.gain(0), s = t + i * 0.22; o.type = 'sawtooth';
      o.frequency.setValueAtTime(900, s); o.frequency.exponentialRampToValueAtTime(1500, s + 0.05); o.frequency.exponentialRampToValueAtTime(700, s + 0.18);
      const f = this.filt('bandpass', 1400, 3); o.connect(f); f.connect(g); g.connect(this.ambBus);
      g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.012, s + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, s + 0.2); o.start(s); o.stop(s + 0.22);
    }
  }

  // Thunder: crack for close strikes, then rolling rumble. Delay and filtering depend on distance.
  thunder(km, power = 1) {
    if (!this.ready) return;
    const c = this.ctx;
    const delay = Math.min(7, km * 0.45);
    const t = c.currentTime + delay;
    const vol = clamp(1.1 / (1 + km / 4), 0.05, 1) * power;
    if (km < 3) {
      const s = this.src(this.white, false), f = this.filt('highpass', 900), g = this.gain(0);
      s.connect(f); f.connect(g); g.connect(this.ambBus); g.connect(this.verb);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.7 * vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      s.start(t, Math.random()); s.stop(t + 0.4);
    }
    const s = this.src(this.brown, false), f = this.filt('lowpass', clamp(900 / (1 + km / 6), 90, 900)), g = this.gain(0);
    s.connect(f); f.connect(g); g.connect(this.ambBus); g.connect(this.verb);
    const dur = 2.5 + Math.random() * 3 + km * 0.1;
    g.gain.setValueAtTime(0, t);
    let tt = t;
    for (let i = 0; i < 5; i++) { tt += dur / 6 * (0.6 + Math.random() * 0.8); g.gain.linearRampToValueAtTime(vol * (0.4 + Math.random() * 0.6) * (1 - i / 6), tt); }
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    s.start(t, Math.random()); s.stop(t + dur + 0.1);
  }

  // Vehicle engine voice. Built once per active vehicle, updated each frame.
  setEngine(profile) {
    if (!this.ready) return;
    this.stopEngine();
    const c = this.ctx;
    const out = this.gain(0), lp = this.filt('lowpass', 600, 1.5), shaper = c.createWaveShaper();
    const k = 2 + profile.rough * 18; const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = (1 + k) * x / (1 + k * Math.abs(x)); }
    shaper.curve = curve;
    const o1 = c.createOscillator(); o1.type = 'sawtooth';
    const o2 = c.createOscillator(); o2.type = 'square';
    const o3 = c.createOscillator(); o3.type = 'triangle';
    const g1 = this.gain(0.5), g2 = this.gain(0.25), g3 = this.gain(0.35);
    o1.connect(g1); o2.connect(g2); o3.connect(g3); g1.connect(shaper); g2.connect(shaper); g3.connect(shaper);
    // amplitude modulation for lumpy idle (firing order unevenness)
    const am = c.createOscillator(); am.frequency.value = 6; const amg = this.gain(profile.rough * 0.4); am.connect(amg);
    const pre = this.gain(0.6); amg.connect(pre.gain);
    shaper.connect(pre); pre.connect(lp); lp.connect(out); out.connect(this.engBus);
    let clatter = null, whistle = null;
    if (profile.type === 'diesel' || profile.type === 'turbodiesel') {
      const n = this.src(this.white); const nf = this.filt('bandpass', 3200, 2); const ng = this.gain(0.0); n.connect(nf); nf.connect(ng); ng.connect(out); n.start(); clatter = { n, g: ng };
    }
    if (profile.type === 'turbodiesel' || profile.type === 'v6') {
      const w = c.createOscillator(); w.type = 'sine'; const wg = this.gain(0); w.connect(wg); wg.connect(this.engBus); w.start(); whistle = { o: w, g: wg };
    }
    [o1, o2, o3, am].forEach(o => o.start());
    this.engineV = { o1, o2, o3, am, lp, out, clatter, whistle, profile, rpm: 800 };
  }
  stopEngine() {
    const e = this.engineV; if (!e) return;
    const t = this.ctx.currentTime;
    e.out.gain.setTargetAtTime(0, t, 0.05);
    [e.o1, e.o2, e.o3, e.am].forEach(o => o.stop(t + 0.3));
    if (e.clatter) e.clatter.n.stop(t + 0.3);
    if (e.whistle) e.whistle.o.stop(t + 0.3);
    this.engineV = null;
  }
  engine(rpm, throttle, on = true, inside = false) {
    const e = this.engineV; if (!e || !this.ready) return;
    const t = this.ctx.currentTime, p = e.profile;
    const fire = rpm / 60 * p.cyl / 2; // firing frequency
    const base = fire * (p.idle / 30) * 0.5;
    e.o1.frequency.setTargetAtTime(base, t, 0.03);
    e.o2.frequency.setTargetAtTime(base * 0.5, t, 0.03);
    e.o3.frequency.setTargetAtTime(base * 1.5, t, 0.03);
    e.am.frequency.setTargetAtTime(fire / p.cyl * 1.0, t, 0.05);
    e.lp.frequency.setTargetAtTime(220 + throttle * 1300 + rpm * 0.12, t, 0.05);
    e.out.gain.setTargetAtTime(on ? (0.05 + throttle * 0.09) * (inside ? 0.7 : 1) : 0, t, 0.08);
    if (e.clatter) e.clatter.g.gain.setTargetAtTime(on ? 0.012 + throttle * 0.02 : 0, t, 0.05);
    if (e.whistle) { e.whistle.o.frequency.setTargetAtTime(1800 + rpm * 1.1, t, 0.1); e.whistle.g.gain.setTargetAtTime(on ? Math.max(0, throttle - 0.4) * 0.006 * (rpm / 3000) : 0, t, 0.2); }
  }
  tires(speed, surface, skid, wet) {
    if (!this.ready) return;
    const s = clamp(speed / 120, 0, 1.2);
    this.setLoop('road', s * 0.12, 0.1);
    this.setLoop('gravel', (surface === 'gravel' || surface === 'dirt') ? s * 0.08 : 0, 0.1);
    this.setLoop('splash', wet * s * 0.07, 0.15);
    this.setLoop('skid', skid * 0.08, 0.05);
  }

  // One-shots
  ui(kind) {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    if (t - this.lastUi < 0.03) return; this.lastUi = t;
    const blip = (f, d, type = 'sine', v = 0.05, f2) => { const o = c.createOscillator(), g = this.gain(0); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d); o.connect(g); g.connect(this.sfxBus); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.start(t); o.stop(t + d + 0.02); };
    if (kind === 'click') blip(1200, 0.05, 'triangle', 0.05);
    else if (kind === 'hover') blip(1800, 0.03, 'sine', 0.015);
    else if (kind === 'open') blip(500, 0.12, 'triangle', 0.05, 900);
    else if (kind === 'back') blip(800, 0.1, 'triangle', 0.04, 450);
    else if (kind === 'error') blip(180, 0.2, 'square', 0.04, 120);
    else if (kind === 'cash') { [0, 0.06, 0.12].forEach((d, i) => { const o = c.createOscillator(), g = this.gain(0); o.type = 'square'; o.frequency.value = [1318, 1568, 2093][i]; o.connect(g); g.connect(this.sfxBus); g.gain.setValueAtTime(0.03, t + d); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.18); o.start(t + d); o.stop(t + d + 0.2); }); }
    else if (kind === 'level') { [523, 659, 784, 1046].forEach((f, i) => { const o = c.createOscillator(), g = this.gain(0); o.type = 'triangle'; o.frequency.value = f; o.connect(g); g.connect(this.sfxBus); const s = t + i * 0.1; g.gain.setValueAtTime(0.06, s); g.gain.exponentialRampToValueAtTime(0.0001, s + 0.4); o.start(s); o.stop(s + 0.42); }); }
    else if (kind === 'ping') blip(1400, 0.6, 'sine', 0.035, 1350);
    else if (kind === 'beep') blip(2000, 0.07, 'square', 0.02);
  }
  shutter() {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    for (const d of [0, 0.07]) { const s = this.src(this.white, false), f = this.filt('bandpass', 3000, 1), g = this.gain(0); s.connect(f); f.connect(g); g.connect(this.sfxBus); g.gain.setValueAtTime(0.25, t + d); g.gain.exponentialRampToValueAtTime(0.001, t + d + 0.04); s.start(t + d); s.stop(t + d + 0.05); }
  }
  thunk(v = 0.3) { // collision / door
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = this.gain(0);
    o.type = 'sine'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.2); o.connect(g); g.connect(this.sfxBus);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25); o.start(t); o.stop(t + 0.3);
    const s = this.src(this.white, false), f = this.filt('lowpass', 1500), g2 = this.gain(0); s.connect(f); f.connect(g2); g2.connect(this.sfxBus); g2.gain.setValueAtTime(v * 0.6, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.12); s.start(t); s.stop(t + 0.15);
  }
  hailHit() { if (!this.ready) return; const c = this.ctx, t = c.currentTime, s = this.src(this.white, false), f = this.filt('bandpass', 2500 + Math.random() * 2000, 3), g = this.gain(0); s.connect(f); f.connect(g); g.connect(this.sfxBus); g.gain.setValueAtTime(0.08 + Math.random() * 0.08, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05); s.start(t, Math.random()); s.stop(t + 0.06); }
  // Radio chatter: band-limited noise with syllable-like formant bursts
  radio(dur = 1.6) {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    const s = this.src(this.white, false), f = this.filt('bandpass', 1500, 2.5), g = this.gain(0);
    s.connect(f); f.connect(g); g.connect(this.sfxBus);
    g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(0.04, t + 0.02);
    const o = c.createOscillator(), og = this.gain(0), of = this.filt('bandpass', 900, 4); o.type = 'sawtooth'; o.frequency.value = 130; o.connect(of); of.connect(og); og.connect(this.sfxBus);
    let tt = t + 0.08;
    while (tt < t + dur) { const d = 0.06 + Math.random() * 0.14; og.gain.setValueAtTime(0.0, tt); og.gain.linearRampToValueAtTime(0.03, tt + 0.02); og.gain.linearRampToValueAtTime(0.0, tt + d); of.frequency.setValueAtTime(500 + Math.random() * 1400, tt); o.frequency.setValueAtTime(110 + Math.random() * 60, tt); tt += d + Math.random() * 0.06; }
    g.gain.setValueAtTime(0.04, t + dur); g.gain.linearRampToValueAtTime(0.0, t + dur + 0.05);
    // squelch tail
    const sq = this.src(this.white, false), sg = this.gain(0); sq.connect(sg); sg.connect(this.sfxBus); sg.gain.setValueAtTime(0.05, t + dur); sg.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.12);
    s.start(t); s.stop(t + dur + 0.1); o.start(t); o.stop(t + dur); sq.start(t + dur); sq.stop(t + dur + 0.15);
  }
  // NOAA-style alert tones
  alertTone() {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    for (let i = 0; i < 4; i++) { const o = c.createOscillator(), g = this.gain(0); o.type = 'square'; o.frequency.value = i % 2 ? 960 : 853; o.connect(g); g.connect(this.sfxBus); const s = t + i * 0.25; g.gain.setValueAtTime(0.02, s); g.gain.setValueAtTime(0.0, s + 0.24); o.start(s); o.stop(s + 0.25); }
  }
  radarSweep() { this.ui('ping'); }
  scanTick() { this.ui('beep'); }
  clank() { if (!this.ready) return; const c = this.ctx, t = c.currentTime; for (const f of [420, 1130, 2210]) { const o = c.createOscillator(), g = this.gain(0); o.type = 'sine'; o.frequency.value = f * (0.95 + Math.random() * 0.1); o.connect(g); g.connect(this.ambBus); g.gain.setValueAtTime(0.025, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6); o.start(t); o.stop(t + 0.62); } }
  footstep() { if (!this.ready) return; const c = this.ctx, t = c.currentTime, s = this.src(this.white, false), f = this.filt('lowpass', 700), g = this.gain(0); s.connect(f); f.connect(g); g.connect(this.sfxBus); g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.08); s.start(t, Math.random()); s.stop(t + 0.1); }
  silenceWorld() { for (const k of ['rainLight', 'rainHeavy', 'roof', 'wind', 'roar', 'road', 'gravel', 'splash', 'skid', 'radio']) this.setLoop(k, 0, 0.1); }
}
export const audio = new Audio();
export { lerp };
