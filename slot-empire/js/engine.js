/* SLOT EMPIRE - core rules: save state, reel odds, spin resolution and payouts.
   Pure logic (no DOM), so it can also run under node for balance simulations. */
(function (G) {
  'use strict';
  const SE = G.SE;

  SE.SAVE_KEY = 'slotEmpireSave_v1';
  SE.START_MONEY = 150;

  SE.newState = function () {
    const upg = {}; SE.UPGRADES.forEach(u => upg[u.id] = 0);
    const perks = {}; SE.MACHINES.forEach(m => perks[m.perk.id] = 0);
    return {
      v: 1,
      money: SE.START_MONEY,
      invested: 0,          // fictional coins spent on upgrades and machines (counts toward net worth)
      peakWorth: SE.START_MONEY,
      upg, perks,
      machines: ['rust'], machine: 'rust',
      loc: 0, unlockedLoc: 0, seenLoc: 0,
      bet: 5,
      xp: 0, level: 1, streak: 0,
      sinceJackpot: 0,
      freeSpins: 0,
      ach: {},
      rank: 0,
      stats: { spins: 0, wins: 0, bestWin: 0, peakBalance: SE.START_MONEY, jackpots: 0, bonusRounds: 0, events: 0,
        golden: 0, scrounges: 0, totalWon: 0, totalBet: 0, playTime: 0, bigWins: 0 },
      settings: { master: 0.8, music: 0.5, sfx: 0.8, muted: false, shake: true, flash: true, rain: true },
      lastScrounge: 0,
      created: Date.now()
    };
  };

  // merge a loaded save over defaults so new fields always exist
  SE.migrate = function (s) {
    const d = SE.newState();
    if (!s || typeof s !== 'object') return d;
    for (const k in d) {
      if (s[k] === undefined) s[k] = d[k];
      else if (d[k] && typeof d[k] === 'object' && !Array.isArray(d[k])) {
        for (const kk in d[k]) if (s[k][kk] === undefined) s[k][kk] = d[k][kk];
      }
    }
    if (!SE.MACH[s.machine]) s.machine = 'rust';
    s.machines = s.machines.filter(id => SE.MACH[id]);
    if (!s.machines.includes('rust')) s.machines.unshift('rust');
    // saves from before the XP system: start them off with XP from their spins
    if (!s.xp && s.stats.spins > 0) s.xp = s.stats.spins * 3;
    s.level = SE.levelFromXp(s.xp);
    return s;
  };

  SE.netWorth = s => s.money + s.invested;
  SE.machine = s => SE.MACH[s.machine];
  SE.reelCount = s => 3 + s.upg.extra;
  SE.maxBet = s => Math.max(SE.machine(s).maxBet, s.upg.highroller ? SE.HIGH_ROLLER[s.upg.highroller - 1] : 0);
  SE.upgUnlocked = (s, u) => !u.loc || s.unlockedLoc >= u.loc;
  SE.spinDur = s => SE.spinTime(s.upg.speed) * (1 - s.upg.warp * 0.08);
  SE.autoDur = s => SE.autoDelay(s.upg.auto) * (1 - s.upg.warp * 0.08);

  SE.betSteps = function (max) {
    const out = []; const m = [1, 2, 5];
    for (let e = 0; e < 13; e++) for (const k of m) { const v = k * Math.pow(10, e); if (v <= max) out.push(v); }
    if (out[out.length - 1] !== max) out.push(max);
    return out;
  };

  // ------------------------------------------------------------ odds
  // mods: active event modifiers {luck, crown, golden, payout}
  SE.reelTable = function (s, mods) {
    mods = mods || {};
    const br = s.upg.reels;
    const t = [];
    for (const id of SE.SYMBOL_ORDER) {
      const sym = SE.SYMBOLS[id];
      let w = sym.weight;
      if (sym.junk && br >= sym.junk) continue;
      const boosted = (id === 'wild' && s.upg.wildfire) || (id === 'diamond' && s.upg.mine);
      if (sym.tier && br < sym.tier && !boosted) continue;
      if (br >= 5 && (id === 'bar' || id === 'seven' || id === 'diamond' || id === 'wild')) w *= 1.25;
      if (id === 'diamond') w *= (1 + s.perks.cut * 0.3) * (1 + s.upg.mine * 0.3);
      if (id === 'wild') w *= 1 + s.upg.wildfire * 0.35;
      if (id === 'crown') { w = s.upg.jackpot ? 2.2 + (s.upg.jackpot - 1) * 0.9 : 0; if (mods.crown) w = Math.max(6, w * 2.5); }
      if (id === 'bonus') w = s.upg.bonus ? (2.6 + s.upg.bonus * 0.2) * (3 / SE.reelCount(s)) : 0;
      if (id === 'gold7') w = mods.golden ? 4 : s.upg.midas * 0.12;
      if (w > 0) t.push([id, w]);
    }
    let total = 0; for (const e of t) total += e[1];
    return { list: t, total };
  };

  SE.nudgeChance = function (s, mods) {
    return Math.min(0.6, 0.03 + s.upg.luck * 0.0055 + s.upg.dice * 0.008 + s.perks.gravity * 0.02 + ((mods && mods.luck) || 0));
  };

  function pick(table, rnd) {
    let r = rnd() * table.total;
    for (const e of table.list) { r -= e[1]; if (r < 0) return e[0]; }
    return table.list[table.list.length - 1][0];
  }
  SE.pick = pick;

  const payable = id => { const y = SE.SYMBOLS[id]; return y.pay > 0 || y.jackpot || y.scatter || y.golden; };

  // Roll the reels: a payline plus the symbols visible above and below it.
  // Luck nudges later payline symbols toward the first reel's symbol.
  SE.roll = function (s, mods, rnd) {
    rnd = rnd || Math.random;
    const table = SE.reelTable(s, mods);
    const n = SE.reelCount(s);
    const nudge = SE.nudgeChance(s, mods);
    const line = [];
    for (let i = 0; i < n; i++) {
      let id = pick(table, rnd);
      if (i > 0) {
        let target = line[0];
        if (SE.SYMBOLS[target].wild) target = line.find(x => !SE.SYMBOLS[x].wild) || target;
        // nudge only while the run is still unbroken
        const unbroken = line.every(x => x === target || SE.SYMBOLS[x].wild);
        const chance = target === 'crown' ? nudge * 0.4 : target === 'bonus' ? 0 : nudge;
        if (unbroken && id !== target && !SE.SYMBOLS[id].wild && payable(target) && rnd() < chance) id = target;
      }
      line.push(id);
    }
    const above = [], below = [];
    for (let i = 0; i < n; i++) { above.push(pick(table, rnd)); below.push(pick(table, rnd)); }
    return { line, above, below };
  };

  // Evaluate a payline. Returns {mult (x bet), kind, run, symbol, jackpot, bonus, coins, golden}
  SE.evaluate = function (s, grid) {
    const line = grid.line;
    const n = line.length;
    const res = { mult: 0, run: 0, symbol: null, jackpot: false, bonus: false, coins: 0, golden: false, cells: [], scatter: [] };
    // scatter: 3+ bonus tickets anywhere in the visible window
    [grid.above, line, grid.below].forEach((row, r) => row.forEach((x, i) => { if (x === 'bonus') res.scatter.push([r, i]); }));
    if (res.scatter.length >= 3) res.bonus = true; else res.scatter = [];
    // jackpot crowns must start from the left
    let crowns = 0; while (crowns < n && line[crowns] === 'crown') crowns++;
    if (crowns >= 3) { res.jackpot = true; res.run = crowns; res.symbol = 'crown'; res.cells = range(crowns); }

    // main run from the left (wild substitutes regular symbols)
    let target = null; let run = 0;
    for (let i = 0; i < n; i++) {
      const y = SE.SYMBOLS[line[i]];
      if (y.jackpot || y.scatter) break;
      if (y.wild) { run++; continue; }
      if (target === null) { target = line[i]; run++; continue; }
      if (line[i] === target) run++; else break;
    }
    if (target === null && run > 0) target = 'wild';
    let mult = 0;
    if (target && !res.jackpot) {
      const y = SE.SYMBOLS[target];
      const kmul = [0, 0, 0, 1, 2, 4];
      if (run >= 3 && y.pay > 0) {
        let p = y.pay;
        if (target === 'seven') p *= 1 + s.perks.hot7 * 0.4;
        mult += p * kmul[run];
        res.run = run; res.symbol = target; res.cells = range(run);
        if (y.golden) res.golden = true;
      } else if (run === 2 && s.upg.reels >= 6 && y.pay > 0) {
        mult += y.pay * 0.15; res.run = 2; res.symbol = target; res.cells = range(2);
      }
    }
    // cherries always pay a little
    if (!res.run) {
      if (line[0] === 'cherry' && line[1] === 'cherry') { mult += 3.5; res.run = 2; res.symbol = 'cherry'; res.cells = [0, 1]; }
      else if (line[0] === 'cherry') { mult += 1.5; res.run = 1; res.symbol = 'cherry'; res.cells = [0]; }
    }
    // coins pay anywhere
    const coins = line.filter(x => x === 'coin').length;
    if (coins && !(res.symbol === 'coin' && res.run >= 3)) {
      res.coins = coins;
      mult += coins * 0.5 * (1 + s.upg.coin * 0.4);
      line.forEach((x, i) => { if (x === 'coin' && !res.cells.includes(i)) res.cells.push(i); });
    }
    res.mult = mult;
    return res;
  };
  function range(k) { const a = []; for (let i = 0; i < k; i++) a.push(i); return a; }

  // all multiplicative payout bonuses
  SE.payoutFactor = function (s, mods) {
    const m = SE.machine(s);
    const loc = SE.LOCATIONS[s.loc];
    return SE.multValue(s.upg.mult) * m.pay * loc.bonus * (1 + s.upg.quality * 0.03) * (1 + s.upg.cosmic * 0.15) *
      SE.levelBonus(s.level || 1) * ((mods && mods.payout) || 1);
  };

  SE.jackpotValue = function (s, bet) {
    return bet * (100 + Math.min(2000, s.sinceJackpot) * 0.05) * (1 + s.perks.throne * 0.5) * (1 + s.upg.mega * 0.25) * SE.payoutFactor(s, null);
  };
  SE.bonusRoundMult = s => 2 + s.upg.coin * 0.1 + s.upg.frenzy * 0.5;

  // Resolve a full spin against the state. Mutates the state (money, stats). Returns an outcome for the presentation layer.
  SE.spin = function (s, mods, rnd) {
    rnd = rnd || Math.random;
    mods = mods || {};
    const m = SE.machine(s);
    const free = s.freeSpins > 0;
    const bet = Math.min(s.bet, SE.maxBet(s));
    if (!free) {
      if (s.money < bet) return null;
      s.money -= bet;
      s.stats.totalBet += bet;
    } else s.freeSpins--;

    const grid = SE.roll(s, mods, rnd);
    const ev = SE.evaluate(s, grid);
    let win = ev.mult * bet * SE.payoutFactor(s, mods);
    let surge = false;
    if (win > 0 && s.perks.surge && rnd() < s.perks.surge * 0.05) { win *= 2; surge = true; }
    if (free) win *= SE.bonusRoundMult(s);
    // Hot Streak: consecutive wins stack a bonus
    if (win > 0 && s.upg.streak) win *= 1 + Math.min(5, s.streak) * s.upg.streak * 0.04;
    let touch = false;
    if (win > 0 && s.upg.touch && rnd() < s.upg.touch * 0.02) { win *= 2; touch = true; }
    let jackpot = 0;
    if (ev.jackpot) { jackpot = SE.jackpotValue(s, bet); win += jackpot; s.sinceJackpot = 0; s.stats.jackpots++; }
    else s.sinceJackpot++;
    let tribute = 0;
    if (s.perks.tribute) tribute = bet * s.perks.tribute * 0.04;
    let kicked = false;
    if (win <= 0 && !free && s.perks.kick && rnd() < s.perks.kick * 0.06) { kicked = true; s.money += bet; s.stats.totalBet -= bet; }
    let cashback = 0;
    if (win <= 0 && !free && !kicked && !ev.bonus && s.upg.cashback) cashback = Math.floor(bet * s.upg.cashback * 0.02);
    let freeAwarded = 0;
    if (ev.bonus) { freeAwarded = SE.freeSpinCount(s.upg.bonus); s.freeSpins += freeAwarded; s.stats.bonusRounds++; }
    if (ev.golden) s.stats.golden++;

    win = Math.floor(win); tribute = Math.floor(tribute);
    s.money += win + tribute + cashback;
    s.streak = win > 0 ? s.streak + 1 : 0;
    // XP: bigger bets and bigger wins level you faster
    const xp = (Math.sqrt(bet) + Math.sqrt(win) * 0.5 + 1) * (1 + s.upg.xp * 0.3);
    s.xp += xp;
    s.level = SE.levelFromXp(s.xp);
    s.stats.spins++;
    if (win > 0) { s.stats.wins++; s.stats.totalWon += win; }
    if (win > s.stats.bestWin) s.stats.bestWin = win;
    if (s.money > s.stats.peakBalance) s.stats.peakBalance = s.money;
    const worth = SE.netWorth(s);
    if (worth > s.peakWorth) s.peakWorth = worth;
    const ratio = win / bet;
    const tier = jackpot ? 'jackpot' : ratio >= 60 ? 'mega' : ratio >= 15 ? 'big' : ratio > 0 ? 'small' : 'none';
    if (tier === 'big' || tier === 'mega') s.stats.bigWins++;
    return { grid, line: grid.line, ev, bet, win, free, surge, jackpot, tribute, kicked, freeAwarded, tier, ratio, touch, cashback, xp };
  };

  // ------------------------------------------------------------ purchases
  SE.buyUpgrade = function (s, id) {
    const u = SE.UPG[id]; const lvl = s.upg[id];
    if (lvl >= u.max || !SE.upgUnlocked(s, u)) return false;
    const c = SE.upgradeCost(u, lvl);
    if (s.money < c) return false;
    s.money -= c; s.invested += c; s.upg[id]++;
    return true;
  };
  SE.perkCost = (p, lvl) => Math.round(p.base * Math.pow(p.growth, lvl));
  SE.buyPerk = function (s, mid) {
    const p = SE.MACH[mid].perk; const lvl = s.perks[p.id];
    if (lvl >= p.max || !s.machines.includes(mid)) return false;
    const c = SE.perkCost(p, lvl);
    if (s.money < c) return false;
    s.money -= c; s.invested += c; s.perks[p.id]++;
    return true;
  };
  SE.machineUnlocked = (s, m) => s.unlockedLoc >= m.loc && (!m.needWorth || s.peakWorth >= m.needWorth);
  SE.buyMachine = function (s, id) {
    const m = SE.MACH[id];
    if (s.machines.includes(id) || !SE.machineUnlocked(s, m) || s.money < m.price) return false;
    s.money -= m.price; s.invested += m.price; s.machines.push(id);
    return true;
  };

  // newly reached locations (permanent unlocks based on peak net worth)
  SE.checkLocations = function (s) {
    const worth = SE.netWorth(s);
    if (worth > s.peakWorth) s.peakWorth = worth;
    const out = [];
    for (let i = s.unlockedLoc + 1; i < SE.LOCATIONS.length; i++) {
      if (s.peakWorth >= SE.LOCATIONS[i].need) { s.unlockedLoc = i; out.push(i); } else break;
    }
    return out;
  };
  SE.rankIndex = function (s) {
    let r = 0;
    for (let i = 0; i < SE.RANKS.length; i++) if (s.peakWorth >= SE.RANKS[i][0]) r = i;
    return r;
  };
  SE.checkAchievements = function (s) {
    const out = [];
    for (const a of SE.ACHIEVEMENTS) if (!s.ach[a.id] && a.check(s)) { s.ach[a.id] = Date.now(); s.money += a.reward; out.push(a); }
    return out;
  };
})(typeof window !== 'undefined' ? window : globalThis);
