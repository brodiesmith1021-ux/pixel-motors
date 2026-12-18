/* SLOT EMPIRE - game controller: layout, render loop, spin flow, events, saving. */
(function () {
  'use strict';
  const SE = window.SE, P = SE.P, FX = SE.FX, A = SE.AUDIO;
  const $ = id => document.getElementById(id);

  // ---------------------------------------------------------------- save / load
  SE.save = function () {
    SE.state.lastSave = Date.now();
    try { localStorage.setItem(SE.SAVE_KEY, JSON.stringify(SE.state)); } catch (e) { /* storage full or blocked */ }
    if (SE.CLOUD) SE.CLOUD.push(false);
  };
  SE.saveNow = function () { SE.save(); if (SE.CLOUD) SE.CLOUD.push(true); };
  // swap in a save loaded from elsewhere (the cloud)
  SE.adoptState = function (raw) {
    const settings = SE.state.settings;
    SE.state = SE.migrate(raw);
    if (!raw.settings) SE.state.settings = settings;
    SE.isNewGame = false;
    G.reels = null; G.auto = false; G.event = null; G.mods = {}; G.pendingWin = 0; G.shownMoney = SE.state.money;
    G.shownLevel = SE.state.level;
    try { localStorage.setItem(SE.SAVE_KEY, JSON.stringify(SE.state)); } catch (e) { /* storage blocked */ }
    A.applySettings && A.applySettings();
    if (G.screen === 'game') { SE.CHAR.state.bubble = null; layout(); A.playSong(SE.SCENES.list[SE.state.loc]); }
    SE.UI.refreshAll();
  };
  SE.load = function () {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(SE.SAVE_KEY)); } catch (e) { s = null; }
    SE.state = SE.migrate(s);
    SE.isNewGame = !s;
  };
  SE.resetSave = function () {
    const settings = SE.state.settings;
    try { localStorage.removeItem(SE.SAVE_KEY); } catch (e) { /* storage blocked */ }
    SE.state = SE.newState(); SE.state.settings = settings;
    G.reels = null; G.auto = false; G.event = null; G.mods = {}; G.pendingWin = 0; G.shownMoney = SE.state.money;
    SE.CHAR.state.bubble = null;
    SE.saveNow();
    G.locShown = 0; G.shownLevel = 1;
    SE.UI.refreshAll();
  };

  // ---------------------------------------------------------------- runtime
  const G = SE.G = {
    screen: 'menu', t: 0, phase: 'idle', auto: false, autoWait: 0, reels: null, outcome: null,
    leverA: 0, leverT: -1, pressed: 0, shake: 0, lights: 'idle', lightsT: 0, win: null, led: '',
    mods: {}, event: null, eventCD: 30, pendingWin: 0, shownMoney: 0, locShown: 0, bigwinT: 0,
    menuReels: null, layout: null, gift: null
  };

  // ---------------------------------------------------------------- canvas + layout
  const cv = $('stage'); const ctx = cv.getContext('2d');
  let dpr = 1, scale = 4, L = null;
  function rectOf(el) { if (!el || el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return null; const r = el.getBoundingClientRect(); return r.width ? r : null; }

  function layout() {
    dpr = Math.min(3, window.devicePixelRatio || 1);
    const vw = window.innerWidth, vh = window.innerHeight;
    const st = SE.state;
    const n = G.screen === 'menu' ? 3 : SE.reelCount(st);
    const g = SE.MACHINE_GFX.geom(n);
    let left = 0, right = vw, top = 0, bottom = vh;
    if (G.screen === 'game') {
      const hud = rectOf($('hud')); if (hud) top = hud.bottom;
      const ctrl = rectOf($('controls')); if (ctrl) bottom = ctrl.top;
      const side = $('side'); const sr = rectOf(side);
      if (sr && getComputedStyle(side).transform === 'none' && sr.left > vw * 0.4 && sr.height > vh * 0.6) right = sr.left;
      const stats = rectOf($('stats')); if (stats && stats.right < vw * 0.4) left = stats.right;
      const mob = rectOf($('mobnav')); if (mob && mob.width < 120) right = Math.min(right, mob.left);
    } else {
      // menu: machine on the right side (or bottom on portrait)
      if (vw > vh * 1.05) { left = vw * 0.48; top = vh * 0.1; }
      else { top = vh * 0.5; }
    }
    const freeW = Math.max(100, right - left), freeH = Math.max(100, bottom - top);
    // the group = character + machine + lever; centered in the free area
    const charW = G.screen === 'menu' || SE.CHAR.OUTFITS[st.loc].sit ? 50 : 34;
    const groupW = charW + g.bw + 14;
    const needW = groupW + 16, needH = g.h + 6;
    scale = Math.max(1, Math.floor(Math.min(freeW * dpr / needW, freeH * dpr / needH)));
    if (G.screen === 'menu') scale = Math.max(1, Math.floor(Math.min(freeW * dpr / (g.bw + 60), freeH * dpr / (g.h + 30))));
    const W = Math.ceil(vw * dpr / scale), H = Math.ceil(vh * dpr / scale);
    cv.width = W; cv.height = H;
    cv.style.width = (W * scale / dpr) + 'px'; cv.style.height = (H * scale / dpr) + 'px';
    ctx.imageSmoothingEnabled = false;
    const k = dpr / scale;
    let cx = Math.round(((left + right) / 2) * k + (charW - 14) / 2);
    let F = Math.round(bottom * k) + (G.screen === 'game' ? -2 : -4);
    if (G.screen === 'menu' && vw > vh * 1.05) F = Math.round(vh * k * 0.9);
    if (G.screen === 'menu' && vw <= vh * 1.05) F = Math.round(vh * k * 0.97);
    F = Math.min(F, H - 4);
    const prevF = F;
    if (F - g.h < Math.round(top * k)) F = Math.round(top * k) + g.h; // never under the HUD
    if (F > H) F = prevF;
    L = G.layout = { W, H, F, cx, k, mw: g.bw, mh: g.h, mx: Math.round(cx - g.bw / 2), my: F - g.h, n };
    L.charX = L.mx - 4;
    L.safeL = Math.round(left * k);
    sceneState = null;
  }
  SE.relayout = () => { layout(); };

  // ---------------------------------------------------------------- reels
  function initReels(n, grid) {
    const reels = [];
    for (let i = 0; i < n; i++) {
      const strip = grid ? [grid.above[i], grid.line[i], grid.below[i]] : ['cherry', 'seven', 'bell'];
      reels.push({ strip, pos: 0, speed: 0, moving: false, t0: 0, dur: 0, D: 0 });
    }
    return reels;
  }
  function ensureReels() {
    const n = SE.reelCount(SE.state);
    if (!G.reels || G.reels.length !== n) {
      const table = SE.reelTable(SE.state, {});
      const pick = () => SE.pick(table, Math.random);
      const grid = { above: [], line: [], below: [] };
      for (let i = 0; i < n; i++) { grid.above.push(pick()); grid.line.push(pick()); grid.below.push(pick()); }
      G.reels = initReels(n, grid);
    }
  }
  function startReels(reels, grid, baseDur, anticip, table) {
    const n = reels.length;
    const pick = () => SE.pick(table, Math.random);
    const speedSym = 16; // symbols per second at full speed
    reels.forEach((r, i) => {
      const cur = [r.strip[(Math.round(r.pos)) % r.strip.length], r.strip[(Math.round(r.pos) + 1) % r.strip.length], r.strip[(Math.round(r.pos) + 2) % r.strip.length]];
      let dur = baseDur * (0.45 + 0.55 * (n > 1 ? i / (n - 1) : 1));
      if (anticip && i === n - 1) dur += 0.9;
      const D = Math.max(6, Math.round(dur * speedSym));
      const strip = cur.slice();
      for (let k = 0; k < D - 3; k++) strip.push(pick());
      strip.push(grid.above[i], grid.line[i], grid.below[i]);
      r.strip = strip; r.D = strip.length - 3; r.pos = 0; r.t0 = G.t; r.dur = dur; r.moving = true; r.speed = 0; r.anticip = anticip && i === n - 1;
    });
  }
  function ease(u) {
    // quick start, cruise, decelerate, small bounce
    if (u <= 0) return 0;
    if (u >= 1) return 1;
    const a = 0.08, d = 0.3;
    const vmax = 1 / (1 - a / 2 - d / 2);
    let p;
    if (u < a) p = 0.5 * vmax * u * u / a;
    else if (u < 1 - d) p = 0.5 * vmax * a + vmax * (u - a);
    else { const w = u - (1 - d); p = 0.5 * vmax * a + vmax * (1 - d - a) + vmax * (w - w * w / (2 * d)); }
    return p;
  }
  function updateReels(reels, dt) {
    let anyMoving = false;
    reels.forEach((r, i) => {
      if (!r.moving) { r.speed = 0; return; }
      const u = (G.t - r.t0) / r.dur;
      const prev = r.pos;
      if (u >= 1) {
        // bounce settle
        const bt = G.t - r.t0 - r.dur;
        if (bt < 0.12) r.pos = r.D + Math.sin(bt / 0.12 * Math.PI) * 0.18;
        else { r.pos = r.D; r.moving = false; r.speed = 0; onReelStop(i); return; }
      } else r.pos = Math.min(r.D, ease(u) * r.D);
      r.speed = Math.abs(r.pos - prev) / Math.max(dt, 0.001);
      anyMoving = true;
    });
    return anyMoving;
  }

  function onReelStop(i) {
    if (G.screen !== 'game') return;
    A.sfx('stop');
    FX.doShake(st().id === 'rust' ? 1.5 : 0.8);
    const g = SE.MACHINE_GFX.geom(L.n);
    FX.sparks(L.mx + g.win.x + i * (SE.MACHINE_GFX.CW + SE.MACHINE_GFX.GAP) + 11, L.my + g.win.y + 28, 4, '#ffe8a0');
    if (G.reels.every(r => !r.moving)) { A.spinLoop(false); resolveSpin(); }
  }
  function st() { return { id: SE.state.machine }; }

  // ---------------------------------------------------------------- spinning
  SE.canSpin = function () {
    const s = SE.state;
    return G.screen === 'game' && G.phase === 'idle' && G.bigwinT <= 0 && !$('modal').offsetParent && (s.freeSpins > 0 || s.money >= Math.min(s.bet, SE.maxBet(s)) || affordableBet() > 0);
  };
  function affordableBet() {
    const s = SE.state; const steps = SE.betSteps(SE.maxBet(s));
    let b = 0; for (const v of steps) if (v <= s.money) b = v;
    return b;
  }
  SE.doSpin = function (viaLever) {
    const s = SE.state;
    if (G.bigwinT > 0 && G.phase === 'idle') { G.bigwinT = 0; SE.UI.bigWin(null); } // tap to skip the celebration
    if (!SE.canSpin()) {
      if (G.phase === 'idle' && s.money < 1 && s.freeSpins <= 0) SE.UI.showBroke(true);
      return false;
    }
    A.init();
    if (s.bet > SE.maxBet(s)) s.bet = SE.maxBet(s);
    if (s.freeSpins <= 0 && s.money < s.bet) { s.bet = affordableBet(); SE.UI.refreshBet(); if (!s.bet) { SE.UI.showBroke(true); return false; } }
    ensureReels();
    const before = s.money;
    const mods = G.mods;
    const out = SE.spin(s, mods);
    if (!out) return false;
    G.outcome = out;
    G.pendingWin = out.win + out.tribute + out.cashback + (out.kicked ? out.bet : 0);
    G.shownMoney = before - (out.free ? 0 : out.bet);
    G.win = null; G.led = out.free ? 'FREE SPIN ' + s.freeSpins : 'GOOD LUCK';
    G.phase = 'lever'; G.leverT = 0; G.lights = 'spin';
    A.machine = s.machine;
    A.sfx(viaLever ? 'lever' : 'button');
    if (!viaLever) A.sfx('lever');
    G.pressed = 0.15;
    // anticipation: first two payline symbols match something juicy
    const ln = out.line; const hot = ['seven', 'diamond', 'wild', 'crown', 'gold7', 'bar'];
    G.anticip = ln.length >= 3 && ln[0] === ln[1] && hot.includes(ln[0]);
    if (G.event && G.event.spins) { G.event.spins--; }
    SE.UI.refreshHud();
    SE.UI.showBroke(false);
    return true;
  };

  function launchReels() {
    const s = SE.state;
    const dur = SE.spinDur(s);
    startReels(G.reels, G.outcome.grid, dur, G.anticip, SE.reelTable(s, G.mods));
    G.phase = 'spin';
    A.spinLoop(true, s.upg.speed > 6 ? 40 : 55);
    if (G.anticip) setTimeout(() => { if (G.phase === 'spin') { A.sfx('reel'); FX.doShake(1); } }, dur * 1000);
  }

  function resolveSpin() {
    const s = SE.state, o = G.outcome;
    G.phase = 'result';
    G.resultT = 0;
    G.win = (o.win > 0 || o.ev.bonus) ? { cells: o.ev.cells, scatter: o.ev.scatter } : null;
    const g = SE.MACHINE_GFX.geom(L.n);
    const trayX = L.mx + g.tray.x + g.tray.w / 2, trayY = L.my + g.tray.y + 6;
    const topY = L.my + g.win.y - 6;
    SE.CHAR.react(o.tier);
    if (o.win > 0) {
      SE.state.lastWin = o.win;
      const tier = o.tier;
      G.led = (o.jackpot ? 'JACKPOT ' : 'WIN ') + SE.fmtShort(o.win).replace('$', '$');
      if (tier === 'small') {
        G.lights = 'win'; G.lightsT = 1.2;
        A.sfx('win', o.ratio > 4 ? 5 : 0); A.sfx('coins', Math.min(8, 2 + Math.round(o.ratio)));
        FX.text('+' + SE.fmtShort(o.win), L.cx, topY - 4, '#ffe680', o.ratio >= 5 ? 2 : 1);
        FX.pour(trayX, trayY, Math.min(14, 3 + Math.round(o.ratio * 1.5)));
      } else {
        G.lights = 'big'; G.lightsT = tier === 'big' ? 2.4 : 3.6;
        A.sfx(tier === 'jackpot' ? 'jackpot' : 'bigwin'); setTimeout(() => A.sfx('coins', 14), 300);
        FX.doShake(tier === 'big' ? 3 : 6); FX.doFlash(tier === 'big' ? 0.35 : 0.6, tier === 'jackpot' ? '#ff9aff' : '#fff6c0');
        FX.coins(L.cx, topY, tier === 'big' ? 26 : 60, 60, 90);
        FX.pour(trayX, trayY, 30);
        FX.rays = tier === 'big' ? 2.2 : 3.5;
        if (tier !== 'big') FX.confetti(L.W, 120);
        SE.UI.bigWin(tier, o.win);
        G.bigwinT = tier === 'big' ? 2.0 : 3.2;
      }
      if (o.surge) { FX.text('NEON SURGE x2', L.cx, topY - 22, '#ff7ad0', 1, 2); }
      if (o.touch) { FX.text('GOLDEN TOUCH x2', L.cx, topY - 32, '#ffd23a', 1, 2); FX.sparks(L.cx, topY, 20, '#ffd23a'); }
      if (s.upg.streak && s.streak >= 2) FX.text('HOT STREAK ' + Math.min(5, s.streak - 1) + 'x', L.cx, topY + 14, '#ff9a2a', 1, 1.4);
    } else if (!o.ev.bonus) {
      G.led = o.kicked ? 'KICKED IT!' : ['TRY AGAIN', 'SO CLOSE', 'NO LUCK', 'SPIN AGAIN'][(Math.random() * 4) | 0];
      if (o.kicked) { A.sfx('kick'); FX.doShake(4); FX.text('BET REFUNDED', L.cx, topY - 4, '#7aff7a'); FX.pour(trayX, trayY, 4); }
      else A.sfx('lose');
    }
    if (o.cashback > 0) FX.text('+' + SE.fmtShort(o.cashback) + ' CASHBACK', L.cx, topY + 18, '#7aff7a', 1, 1.2);
    if (o.tribute > 0 && o.win <= 0) FX.text('+' + SE.fmtShort(o.tribute) + ' TRIBUTE', L.cx, topY + 8, '#ffe080', 1, 1.2);
    if (o.ev.bonus) {
      G.lights = 'big'; G.lightsT = 2.5;
      A.sfx('event'); FX.confetti(L.W, 60); FX.doFlash(0.4, '#ff9ad0');
      FX.text(o.freeAwarded + ' FREE SPINS!', L.cx, topY - 18, '#ff7ad0', 2, 2.4);
      G.led = 'BONUS ROUND';
      SE.UI.toast('ticket', 'BONUS ROUND!', o.freeAwarded + ' free spins at x' + SE.bonusRoundMult(s).toFixed(1) + ' payout');
    }
    if (o.ev.golden) SE.UI.toast('gold7', 'GOLDEN SEVENS!', 'Midas touch!');
    G.pendingWin = 0;
    SE.UI.bumpMoney(o.win > 0);
    afterSpin();
  }

  function afterSpin() {
    const s = SE.state;
    // events
    if (G.event && G.event.spins !== undefined && G.event.spins <= 0) endEvent();
    G.eventCD--;
    if (!G.event && !G.gift && G.eventCD <= 0 && s.stats.spins > 12 && Math.random() < 0.3) startEvent();
    SE.progressCheck(G.bigwinT > 0 ? G.bigwinT * 1000 + 300 : 900);
    if (s.money < 1 && s.freeSpins <= 0) { G.auto = false; setTimeout(() => SE.UI.showBroke(true), 700); }
    SE.UI.refreshAll();
    SE.save();
  }

  // achievements, player level and location unlocks (after any money change)
  SE.progressCheck = function (delay) {
    const s = SE.state;
    // achievements can pay out and unlock more, so loop a couple of times
    for (let pass = 0; pass < 3; pass++) {
      const achs = SE.checkAchievements(s);
      if (!achs.length) break;
      achs.forEach((a, i) => setTimeout(() => { SE.UI.toast(a.icon, 'Achievement: ' + a.name, '+' + SE.fmt(a.reward)); A.sfx('achieve'); }, 400 + (pass * 3 + i) * 700));
    }
    const newLocs = SE.checkLocations(s);
    s.level = SE.levelFromXp(s.xp);
    const r = SE.rankIndex(s);
    if (r > s.rank) { s.rank = r; SE.UI.toast('crown', 'NEW TITLE: ' + SE.RANKS[r][1], 'Your reputation grows'); A.sfx('levelup'); }
    if (s.level > (G.shownLevel || 1)) {
      const L0 = G.shownLevel || 1, step = s.level < 10 ? 1 : 5 * Math.pow(10, Math.max(0, Math.floor(Math.log10(s.level)) - 1));
      if (Math.floor(s.level / step) > Math.floor(L0 / step)) { SE.UI.toast('xp', 'LEVEL UP! Level ' + SE.fmtInt(s.level), 'Payouts x' + SE.levelBonus(s.level).toFixed(3) + ' from level'); A.sfx('levelup'); }
      G.shownLevel = s.level;
    }
    if (newLocs.length) {
      setTimeout(() => SE.UI.locationUnlocked(newLocs[newLocs.length - 1]), delay || 500);
      const n = SE.UPGRADES.filter(u => newLocs.includes(u.loc)).length;
      if (n) { setTimeout(() => SE.UI.toast('gift', n + ' NEW UPGRADES!', 'Unlocked in the Upgrades panel'), (delay || 500) + 400); }
    }
  };

  // ---------------------------------------------------------------- random events
  const EVENTS = [
    { id: 'lucky', name: 'LUCKY SPIN!', desc: 'Luck boosted for 10 spins', icon: 'clover', spins: 10, mods: { luck: 0.18 } },
    { id: 'jackpot', name: 'JACKPOT HOUR!', desc: 'Jackpot Crowns everywhere for 45s', icon: 'crown', secs: 45, mods: { crown: true }, need: s => s.upg.jackpot > 0 },
    { id: 'golden', name: 'GOLDEN SYMBOL!', desc: 'Golden Sevens on the reels for 12 spins', icon: 'gold7', spins: 12, mods: { golden: true } },
    { id: 'overload', name: 'MACHINE OVERLOAD!', desc: 'Double payouts for 25s', icon: 'star', secs: 25, mods: { payout: 2 } },
    { id: 'mystery', name: 'MYSTERY REWARD!', desc: 'A gift appeared. Grab it!', icon: 'gift', gift: true }
  ];
  function startEvent(force) {
    const s = SE.state;
    const pool = EVENTS.filter(e => !e.need || e.need(s));
    const e = force ? EVENTS.find(x => x.id === force) : pool[(Math.random() * pool.length) | 0];
    G.eventCD = (35 + Math.random() * 40) * (1 - s.upg.magnet * 0.1);
    const stretch = 1 + s.upg.magnet * 0.15;
    s.stats.events++;
    A.sfx('event');
    if (e.gift) { spawnGift(); SE.UI.toast('gift', e.name, e.desc); return; }
    const sp = e.spins && Math.round(e.spins * stretch), secs = e.secs && e.secs * stretch;
    G.event = { def: e, spins: sp, until: secs ? G.t + secs : 0, total: sp || secs };
    G.mods = Object.assign({}, e.mods);
    FX.doFlash(0.3, '#c890ff');
    SE.UI.eventBanner();
    if (e.id === 'overload') { FX.sparks(L.cx, L.my + 40, 30, '#9af0ff'); }
  }
  SE.startEvent = startEvent;
  function endEvent() { G.event = null; G.mods = {}; SE.UI.eventBanner(); }
  function spawnGift() {
    G.gift = { t: 0 };
    const btn = $('giftBtn');
    btn.classList.remove('hidden');
    const k = 1 / L.k;
    const side = Math.random() < 0.5 ? -1 : 1;
    const gx = (L.cx + side * (L.mw / 2 + 34)) * k - 32, gy = (L.my + 40) * k;
    btn.style.left = Math.max(8, Math.min(window.innerWidth - 72, gx)) + 'px'; btn.style.top = Math.max(70, gy) + 'px';
  }
  function openGift() {
    const s = SE.state;
    if (!G.gift) return;
    G.gift = null; $('giftBtn').classList.add('hidden');
    A.init();
    const bet = Math.max(1, Math.min(s.bet, SE.maxBet(s)));
    const roll = Math.random();
    if (roll < 0.25 && s.upg.bonus > 0) {
      const n = 3 + (Math.random() * 4 | 0); s.freeSpins += n;
      SE.UI.toast('ticket', 'Mystery: ' + n + ' free spins!', 'They play at bonus payout');
    } else {
      const amt = Math.round(Math.max(40, bet * (15 + Math.random() * 45)) * (1 + s.upg.coin * 0.4) * SE.LOCATIONS[s.loc].bonus);
      s.money += amt;
      if (s.money > s.stats.peakBalance) s.stats.peakBalance = s.money;
      SE.UI.toast('gift', 'Mystery reward!', '+' + SE.fmt(amt));
      FX.coins(L.cx, L.my + 30, 24, 80, 70);
    }
    A.sfx('coins', 10); A.sfx('unlock');
    SE.progressCheck(600);
    SE.UI.refreshAll(); SE.save();
  }

  // ---------------------------------------------------------------- scrounge (broke safety net)
  SE.scrounge = function () {
    const s = SE.state;
    if (s.money >= 1 || G.phase !== 'idle') return;
    A.init();
    const amt = 20 + Math.floor(Math.random() * 40);
    SE.CHAR.say('found ' + SE.fmt(amt) + '!', 2);
    SE.CHAR.state.upT = 2;
    s.money += amt; s.stats.scrounges++;
    A.sfx('coins', 4);
    FX.coins(L.charX - 10, L.F - 20, 6, 10, 40);
    SE.UI.showBroke(false);
    SE.progressCheck(600);
    if (s.bet > s.money) { s.bet = affordableBet(); }
    SE.UI.refreshAll(); SE.save();
  };

  // ---------------------------------------------------------------- purchases (with visual feedback)
  SE.purchase = function (kind, id) {
    const s = SE.state;
    const prevN = SE.reelCount(s), prevQ = s.upg.quality;
    let ok = false;
    if (kind === 'upg') ok = SE.buyUpgrade(s, id);
    else if (kind === 'perk') ok = SE.buyPerk(s, id);
    else if (kind === 'machine') ok = SE.buyMachine(s, id);
    if (!ok) { A.init(); A.sfx('deny'); return false; }
    A.init();
    const g = L && SE.MACHINE_GFX.geom(L.n);
    if (kind === 'upg' && id === 'quality') { A.sfx('repair'); if (g) { FX.sparks(L.cx, L.my + 60, 40, '#fff6c0'); FX.doFlash(0.25); } SE.CHAR.say(['good as... better!', 'shiny!', 'it purrs now', 'look at her go'][Math.min(3, s.upg.quality - 1)] || 'shiny!'); }
    else if (kind === 'upg' && id === 'extra') { A.sfx('reel'); A.sfx('unlock'); FX.doFlash(0.5); FX.doShake(5); G.reels = null; layout(); ensureReels(); FX.sparks(L.cx, L.my + 70, 60, '#ffe680'); SE.UI.toast('reel', 'EXTRA REEL!', 'Your machine now has ' + SE.reelCount(s) + ' reels'); }
    else if (kind === 'upg' && id === 'reels') { A.sfx('unlock'); refreshStrips(); FX.sparks(L.cx, L.my + 70, 30, '#8fe6ff'); }
    else if (kind === 'machine') { A.sfx('unlock'); SE.UI.toast('reel', 'New machine: ' + SE.MACH[id].name, 'Switch to it in Machines'); }
    else A.sfx('buy');
    if (kind === 'upg' && id === 'auto' && s.upg.auto === 1) SE.UI.toast('auto', 'AUTO SPIN unlocked!', 'Press AUTO (or the A key)');
    SE.progressCheck(700);
    G.shownMoney = s.money;
    SE.UI.refreshAll(); SE.save();
    return true;
  };
  // new symbols appear immediately on the visible reels after BETTER REELS
  function refreshStrips() {
    if (!G.reels || G.phase !== 'idle') return;
    const table = SE.reelTable(SE.state, G.mods);
    G.reels.forEach(r => { for (let k = 0; k < r.strip.length; k++) { const y = SE.SYMBOLS[r.strip[k]]; if (y.junk && SE.state.upg.reels >= y.junk) r.strip[k] = SE.pick(table, Math.random); } });
  }

  SE.selectMachine = function (id) {
    const s = SE.state;
    if (!s.machines.includes(id) || G.phase !== 'idle') return;
    s.machine = id; A.machine = id;
    const m = SE.MACH[id];
    if (s.bet > SE.maxBet(s)) s.bet = SE.maxBet(s);
    A.sfx('whoosh'); FX.doFlash(0.4); FX.sparks(L.cx, L.my + 60, 40, '#ffffff');
    SE.UI.refreshAll(); SE.save();
  };
  SE.travel = function (i) {
    const s = SE.state;
    if (i > s.unlockedLoc || i === s.loc || G.phase !== 'idle') return;
    G.auto = false;
    A.init(); A.sfx('whoosh');
    const f = $('fade'); f.classList.add('on');
    setTimeout(() => {
      s.loc = i; s.seenLoc = Math.max(s.seenLoc, i);
      SE.CHAR.state.bubble = null; SE.CHAR.state.nextBubble = 3;
      layout();
      A.playSong(SE.SCENES.list[i]);
      SE.UI.refreshAll(); SE.save();
      setTimeout(() => { f.classList.remove('on'); FX.confetti(L.W, i >= 3 ? 80 : 30); SE.UI.toast('map', 'Welcome to ' + SE.LOCATIONS[i].name, 'Payouts x' + SE.LOCATIONS[i].bonus); }, 120);
    }, 380);
  };

  // ---------------------------------------------------------------- screens
  SE.showScreen = function (name) {
    const f = $('fade');
    f.classList.add('on');
    A.init();
    if (name === 'game') A.sfx('whoosh');
    setTimeout(() => {
      G.screen = name;
      $('menu').classList.toggle('hidden', name !== 'menu');
      $('game').classList.toggle('hidden', name !== 'game');
      G.auto = false;
      layout();
      if (name === 'game') { ensureReels(); A.machine = SE.state.machine; A.playSong(SE.SCENES.list[SE.state.loc]); G.shownMoney = SE.state.money; }
      else A.playSong('menu');
      SE.UI.refreshAll();
      setTimeout(() => f.classList.remove('on'), 60);
      if (name === 'game' && SE.isNewGame && !SE.state.introShown) { SE.state.introShown = true; setTimeout(() => SE.UI.intro(), 500); }
    }, 360);
  };

  // ---------------------------------------------------------------- update + render
  let sceneState = null, sceneId = null, last = performance.now(), fpsAcc = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    G.t += dt;
    if (G.screen === 'game') SE.state.stats.playTime += dt;
    update(dt);
    render(dt);
    requestAnimationFrame(frame);
  }

  function update(dt) {
    const s = SE.state;
    G.pressed = Math.max(0, G.pressed - dt);
    G.lightsT -= dt; if (G.lightsT <= 0 && G.phase !== 'spin' && G.phase !== 'lever') G.lights = 'idle';
    if (G.bigwinT > 0) { G.bigwinT -= dt; if (G.bigwinT <= 0) SE.UI.bigWin(null); }
    // lever animation
    if (G.phase === 'lever') {
      G.leverT += dt;
      const d = 0.22;
      G.leverA = Math.min(1, G.leverT / d);
      if (G.leverT >= d) launchReels();
    } else if (G.leverA > 0 && G.phase !== 'lever') G.leverA = Math.max(0, G.leverA - dt * 3);
    if (G.screen === 'game' && G.reels) updateReels(G.reels, dt);
    if (G.phase === 'result') {
      G.resultT += dt;
      if (G.resultT > 0.25) G.phase = 'idle';
    }
    // money counter animation
    const target = s.money - G.pendingWin;
    if (Math.abs(G.shownMoney - target) < 1) G.shownMoney = target;
    else G.shownMoney += (target - G.shownMoney) * Math.min(1, dt * 7);
    // auto spin
    if (G.auto && G.phase === 'idle' && G.bigwinT <= 0) {
      G.autoWait += dt;
      if (G.autoWait >= SE.autoDur(s)) { G.autoWait = 0; if (!SE.doSpin(false)) G.auto = false; SE.UI.refreshAuto(); }
    } else if (G.phase !== 'idle') G.autoWait = 0;
    // timed events
    if (G.event && G.event.until) { if (G.t >= G.event.until) endEvent(); }
    // Bank Interest
    if (G.screen === 'game' && s.upg.interest) {
      G.intT = (G.intT || 0) + dt;
      if (G.intT >= 30) {
        G.intT = 0;
        const gain = Math.floor(Math.min(s.money * s.upg.interest * 0.001, SE.maxBet(s) * 10 * s.upg.interest));
        if (gain > 0) { s.money += gain; G.shownMoney += gain; FX.text('+' + SE.fmtShort(gain) + ' INTEREST', L.cx, L.my - 4, '#7aff7a', 1, 1.6); A.sfx('coins', 3); SE.progressCheck(); SE.UI.refreshAll(); }
      }
    }
    if (G.event) SE.UI.eventTick();
    if (G.gift) { G.gift.t += dt; if (G.gift.t > 14) { G.gift = null; $('giftBtn').classList.add('hidden'); } }
    // idle LED messages
    if (G.phase === 'idle' && !G.win && Math.floor(G.t / 3) !== G.ledTick) {
      G.ledTick = Math.floor(G.t / 3);
      const n = SE.state.freeSpins;
      const msgs = n > 0 ? ['FREE SPINS ' + n] : ['INSERT COIN', 'JACKPOT ' + SE.fmtShort(SE.jackpotValue(s, Math.min(s.bet, SE.maxBet(s)))), 'PULL LEVER', SE.MACH[s.machine].name];
      if (!s.upg.jackpot) msgs.splice(1, 1);
      G.led = msgs[G.ledTick % msgs.length];
    }
    if (FX.parts.length || FX.texts.length || FX.shake || FX.flash) FX.update(dt, L);
    SE.UI.tick(dt);
  }

  function render(dt) {
    if (!L) layout();
    const s = SE.state;
    const isMenu = G.screen === 'menu';
    const id = isMenu ? 'alley' : SE.SCENES.list[s.loc];
    const scene = SE.SCENES[id];
    if (!sceneState || sceneId !== id) { sceneState = scene.init(L); sceneId = id; }
    const bg = SE.SCENES.background(id, L);
    const sh = FX.shake;
    ctx.save();
    if (sh > 0) ctx.translate(Math.round((Math.random() - 0.5) * sh), Math.round((Math.random() - 0.5) * sh));
    ctx.drawImage(bg, 0, 0);
    scene.anim(ctx, L, G.t, sceneState, dt);
    // character (beside the machine)
    const locForChar = isMenu ? 0 : s.loc;
    SE.CHAR.draw(ctx, L, locForChar, G.t, dt);
    // machine
    if (isMenu) drawMenuMachine(dt);
    else {
      ensureReels();
      const free = s.freeSpins > 0;
      SE.MACHINE_GFX.draw(ctx, L.mx, L.my, {
        id: s.machine, n: L.n, q: s.upg.quality, reels: G.reels, leverA: G.leverA, t: G.t, lights: G.event && G.event.def.id === 'overload' && G.lights === 'idle' ? 'win' : G.lights,
        win: G.phase === 'idle' || G.phase === 'result' ? G.win : null, led: G.led, pressed: G.pressed, canSpin: SE.canSpin(), freeSpins: free,
        shake: G.event && G.event.def.id === 'overload' ? 1 : 0, dimLosers: false
      });
      if (G.event && G.event.def.id === 'overload' && Math.random() < 0.15) FX.sparks(L.mx + Math.random() * L.mw, L.my + 20 + Math.random() * 40, 3, '#9af0ff');
    }
    scene.front(ctx, L, G.t, sceneState, dt, { rain: s.settings.rain, flash: s.settings.flash });
    FX.draw(ctx, L, G.t);
    ctx.restore();
    // subtle vignette
    if (!vignette || vignette.width !== L.W || vignette.height !== L.H) vignette = makeVignette(L.W, L.H);
    ctx.drawImage(vignette, 0, 0);
  }
  let vignette = null;
  function makeVignette(W, H) {
    const [c, x] = P.canvas(W, H);
    const gr = x.createRadialGradient(W / 2, H * 0.55, Math.min(W, H) * 0.35, W / 2, H * 0.55, Math.max(W, H) * 0.75);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.55)');
    x.fillStyle = gr; x.fillRect(0, 0, W, H);
    return c;
  }

  // menu machine: reels idle-spin and land on 7-7-7 now and then
  function drawMenuMachine(dt) {
    if (!G.menuReels) { G.menuReels = initReels(3, { above: ['cherry', 'bell', 'lemon'], line: ['seven', 'seven', 'seven'], below: ['bar', 'coin', 'cherry'] }); G.menuNext = 1.5; }
    const reels = G.menuReels;
    const moving = updateReelsMenu(reels, dt);
    G.menuNext -= dt;
    if (!moving && G.menuNext <= 0) {
      const lucky = Math.random() < 0.5;
      const all = ['cherry', 'lemon', 'bell', 'bar', 'coin', 'seven', 'diamond'];
      const r = () => all[(Math.random() * all.length) | 0];
      const grid = { above: [r(), r(), r()], line: lucky ? ['seven', 'seven', 'seven'] : [r(), r(), r()], below: [r(), r(), r()] };
      startReels(reels, grid, 1.6, false, { list: all.map(a => [a, 1]), total: all.length });
      G.menuNext = 4; G.menuLever = 0;
      G.menuWin = lucky;
    }
    if (G.menuLever !== undefined && G.menuLever < 1) G.menuLever += dt * 4;
    const la = G.menuLever !== undefined && G.menuLever < 1 ? Math.sin(G.menuLever * Math.PI) : 0;
    const done = !moving && G.menuWin;
    SE.MACHINE_GFX.draw(ctx, L.mx, L.my, { id: 'rust', n: 3, q: Math.min(SE.state.upg.quality, 2), reels, leverA: la, t: G.t, lights: done ? 'win' : moving ? 'spin' : 'idle',
      win: done ? { cells: [0, 1, 2] } : null, led: done ? 'JACKPOT!' : 'SLOT EMPIRE', pressed: 0, canSpin: false });
  }
  function updateReelsMenu(reels, dt) {
    let any = false;
    reels.forEach(r => {
      if (!r.moving) return;
      const u = (G.t - r.t0) / r.dur;
      const prev = r.pos;
      if (u >= 1) { r.pos = r.D; r.moving = false; r.speed = 0; return; }
      r.pos = ease(u) * r.D; r.speed = Math.abs(r.pos - prev) / Math.max(dt, 0.001); any = true;
    });
    return any;
  }

  // ---------------------------------------------------------------- input on the canvas (lever, spin button, character)
  function canvasPoint(e) {
    const r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * cv.width, y: (e.clientY - r.top) / r.height * cv.height };
  }
  cv.addEventListener('pointerdown', e => {
    if (G.screen !== 'game' || !L) return;
    const p = canvasPoint(e);
    const g = SE.MACHINE_GFX.geom(L.n);
    const inR = (r, ox, oy) => p.x >= ox + r.x - 2 && p.x <= ox + r.x + r.w + 2 && p.y >= oy + r.y - 2 && p.y <= oy + r.y + r.h + 2;
    const lever = { x: L.mx + g.lever.px - 6, y: L.my + g.lever.py - 40, w: 20, h: 54 };
    if (inR(lever, 0, 0)) { SE.doSpin(true); return; }
    if (inR(g.spin, L.mx, L.my) || inR(g.win, L.mx, L.my)) { SE.doSpin(false); return; }
    if (p.x > L.charX - 54 && p.x < L.charX && p.y > L.F - 64 && p.y < L.F + 2) {
      if (SE.state.money < 1) SE.scrounge(); else SE.CHAR.say(['leave me alone', 'spin it!', 'hey', 'we need more money', 'upgrade the luck!'][(Math.random() * 5) | 0]);
    }
  });
  cv.addEventListener('pointermove', e => {
    if (G.screen !== 'game' || !L) return;
    const p = canvasPoint(e); const g = SE.MACHINE_GFX.geom(L.n);
    const over = (p.x > L.mx + g.lever.px - 6 && p.x < L.mx + g.lever.px + 14 && p.y > L.my + g.lever.py - 40 && p.y < L.my + g.lever.py + 14) ||
      (p.x > L.mx + g.spin.x && p.x < L.mx + g.spin.x + g.spin.w && p.y > L.my + g.spin.y && p.y < L.my + g.spin.y + g.spin.h);
    cv.style.cursor = over ? 'pointer' : 'default';
  });

  window.addEventListener('keydown', e => {
    if (e.repeat) return;
    if (e.code === 'Escape') { SE.UI.closeModal(); SE.UI.closeSide(); return; }
    if (G.screen !== 'game' || $('modal').offsetParent) { if (G.screen === 'menu' && e.code === 'Enter') SE.showScreen('game'); return; }
    if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); SE.doSpin(false); $('btnSpin').classList.add('press'); setTimeout(() => $('btnSpin').classList.remove('press'), 120); }
    if (e.code === 'KeyA') SE.UI.toggleAuto();
    if (e.code === 'ArrowUp' || e.code === 'Equal') SE.UI.changeBet(1);
    if (e.code === 'ArrowDown' || e.code === 'Minus') SE.UI.changeBet(-1);
    if (e.code === 'KeyU') SE.UI.openTab('upgrades');
  });

  $('giftBtn').addEventListener('click', openGift);
  let rt = 0;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(layout, 60); });
  window.addEventListener('orientationchange', () => setTimeout(layout, 200));
  document.addEventListener('visibilitychange', () => { if (document.hidden) SE.saveNow(); });
  window.addEventListener('pagehide', SE.saveNow);
  setInterval(() => { if (G.screen === 'game') SE.save(); }, 5000);

  // debug/test hooks (used by automated tests; harmless for players)
  SE.debug = { startEvent, layout: () => L, G };

  // ---------------------------------------------------------------- boot
  function boot() {
    SE.load();
    const localAtBoot = SE.isNewGame ? 0 : (SE.state.lastSave || 1);
    G.shownMoney = SE.state.money; G.shownLevel = SE.state.level;
    SE.UI.init();
    layout();
    requestAnimationFrame(t => { last = t; frame(t); });
    if (SE.CLOUD) SE.CLOUD.init(localAtBoot);
    const ld = $('loading'); ld.style.opacity = 0; setTimeout(() => ld.remove(), 450);
    // audio needs a user gesture
    const unlock = () => { A.init(); A.playSong(G.screen === 'menu' ? 'menu' : SE.SCENES.list[SE.state.loc]); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
    window.addEventListener('pointerdown', unlock); window.addEventListener('keydown', unlock);
  }
  if (document.fonts && document.fonts.load) document.fonts.load('700 20px Pixelify').then(boot, boot); else boot();
})();
