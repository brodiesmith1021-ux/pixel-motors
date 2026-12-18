/* SLOT EMPIRE - game data: symbols, upgrades, machines, locations, ranks, achievements.
   All money in this game is fictional in-game currency. */
(function (G) {
  'use strict';
  const SE = G.SE = G.SE || {};

  // ---------------------------------------------------------------- symbols
  // pay = multiplier of the bet for 3 of a kind on the payline.
  // weight = base reel weight. tier = BETTER REELS level needed (junk symbols are removed instead).
  SE.SYMBOLS = {
    can:     { name: 'Crushed Can', pay: 0,   weight: 3, junk: 1 },
    bolt:    { name: 'Rusty Bolt',  pay: 0,   weight: 3, junk: 2 },
    cherry:  { name: 'Cherry',      pay: 7,   weight: 15 },
    lemon:   { name: 'Lemon',       pay: 11,  weight: 13 },
    bell:    { name: 'Bell',        pay: 18,  weight: 10 },
    bar:     { name: 'Bar',         pay: 30,  weight: 7 },
    seven:   { name: 'Lucky Seven', pay: 75,  weight: 4 },
    coin:    { name: 'Coin',        pay: 12,  weight: 9 },
    diamond: { name: 'Diamond',     pay: 120, weight: 3, tier: 3 },
    wild:    { name: 'Wild Star',   pay: 150, weight: 1.3, tier: 4, wild: true },
    crown:   { name: 'Jackpot Crown', pay: 0, weight: 0, jackpot: true },
    bonus:   { name: 'Bonus Ticket',  pay: 0, weight: 0, scatter: true },
    gold7:   { name: 'Golden Seven',  pay: 500, weight: 0, golden: true }
  };
  SE.SYMBOL_ORDER = ['can', 'bolt', 'cherry', 'lemon', 'bell', 'bar', 'coin', 'seven', 'diamond', 'wild', 'crown', 'bonus', 'gold7'];

  // ---------------------------------------------------------------- upgrades
  // cost(level) = base * growth^level  (level = levels already owned)
  SE.UPGRADES = [
    { id: 'luck', name: 'Luck', icon: 'clover', desc: 'Nudges the reels toward matches.', max: 25, base: 40, growth: 1.75,
      fmt: l => (1 + l * 0.1).toFixed(2) + 'x' },
    { id: 'speed', name: 'Spin Speed', icon: 'clock', desc: 'Reels spin and stop faster.', max: 10, base: 80, growth: 2.1,
      fmt: l => SE.spinTime(l).toFixed(2) + 's' },
    { id: 'mult', name: 'Payout Multiplier', icon: 'star', desc: 'Bigger payouts on every win.', max: 30, base: 250, growth: 1.75,
      fmt: l => SE.multValue(l).toFixed(2) + 'x' },
    { id: 'reels', name: 'Better Reels', icon: 'gem', desc: 'Swap junk for valuable symbols.', max: 6, base: 50, growth: 6.8, costs: [50, 220, 2500, 30000, 400000, 4000000],
      fmt: l => ['Junk reels', 'No cans', 'No bolts', '+Diamonds', '+Wild Stars', 'Rich reels', '2-of-a-kind'][l] },
    { id: 'extra', name: 'Extra Reel', icon: 'reel', desc: 'Physically adds a reel. More ways to win!', max: 2, base: 40000, growth: 60,
      fmt: l => (3 + l) + ' reels' },
    { id: 'jackpot', name: 'Jackpot Chance', icon: 'crown', desc: 'Adds Jackpot Crowns to the reels.', max: 12, base: 1500, growth: 2.4,
      fmt: l => l ? 'Crown odds ' + (100 + (l - 1) * 40) + '%' : 'No crowns' },
    { id: 'bonus', name: 'Bonus Spins', icon: 'ticket', desc: '3 Bonus Tickets = free spins at 2x.', max: 10, base: 3000, growth: 2.5,
      fmt: l => l ? (SE.freeSpinCount(l)) + ' free spins' : 'Locked' },
    { id: 'quality', name: 'Machine Quality', icon: 'wrench', desc: 'Repairs the machine. +3% payout per level.', max: 8, base: 150, growth: 3.6,
      fmt: l => ['Wrecked', 'Patched', 'Fixed up', 'Clean', 'Polished', 'Shiny', 'Pristine', 'Gleaming', 'Masterwork'][l] },
    { id: 'auto', name: 'Auto Spin', icon: 'auto', desc: 'Spins for you. Upgrades cut the wait.', max: 5, base: 600, growth: 3.2,
      fmt: l => l ? 'Delay ' + SE.autoDelay(l).toFixed(1) + 's' : 'Locked' },
    { id: 'coin', name: 'Coin Bonus', icon: 'coin', desc: 'Coin symbols, events and bonus rounds pay more.', max: 15, base: 200, growth: 1.95,
      fmt: l => '+' + Math.round(l * 40) + '%' }
  ];
  SE.UPG = {}; SE.UPGRADES.forEach(u => SE.UPG[u.id] = u);
  SE.upgradeCost = (u, lvl) => u.costs ? u.costs[lvl] : Math.round(u.base * Math.pow(u.growth, lvl));

  SE.spinTime = l => Math.max(0.6, 1.7 - l * 0.11);
  SE.multValue = l => 1 + l * 0.08;
  SE.freeSpinCount = l => 4 + l;
  SE.autoDelay = l => Math.max(0.15, 1.1 - (l - 1) * 0.24);

  // ---------------------------------------------------------------- machines
  SE.MACHINES = [
    { id: 'rust', name: 'Rust Bucket', loc: 0, price: 0, maxBet: 200, pay: 1.0, sign: 'SLOT$',
      blurb: 'Found it in an alley. It mostly works.',
      perk: { id: 'kick', name: 'Kick It', desc: 'Chance a losing spin gets a free re-spin.', max: 5, base: 400, growth: 3, fmt: l => (l * 6) + '% re-spin' } },
    { id: 'seven', name: 'Lucky Seven', loc: 1, price: 20000, maxBet: 500, pay: 1.1, sign: 'LUCKY 7',
      blurb: 'A backroom classic. Loves sevens.',
      perk: { id: 'hot7', name: 'Hot Sevens', desc: 'Sevens pay more.', max: 5, base: 15000, growth: 3, fmt: l => '+' + (l * 40) + '% on 7s' } },
    { id: 'neon', name: 'Neon Fortune', loc: 2, price: 120000, maxBet: 2000, pay: 1.2, sign: 'NEON',
      blurb: 'Buzzing tubes and big wins.',
      perk: { id: 'surge', name: 'Neon Surge', desc: 'Chance any win is doubled.', max: 5, base: 120000, growth: 3, fmt: l => (l * 5) + '% double' } },
    { id: 'diamond', name: 'Diamond Deluxe', loc: 3, price: 1200000, maxBet: 10000, pay: 1.3, sign: 'DIAMOND',
      blurb: 'Chrome, crystal and diamonds.',
      perk: { id: 'cut', name: 'Diamond Cut', desc: 'Extra diamonds on the reels.', max: 5, base: 1200000, growth: 3, fmt: l => '+' + (l * 30) + '% diamonds' } },
    { id: 'emperor', name: 'Golden Emperor', loc: 3, price: 10000000, maxBet: 50000, pay: 1.4, sign: 'EMPEROR', needWorth: 20000000,
      blurb: 'Solid gold. Pays tribute every spin.',
      perk: { id: 'tribute', name: 'Tribute', desc: 'Every spin pays a share of the bet back.', max: 5, base: 9000000, growth: 3, fmt: l => (l * 4) + '% of bet' } },
    { id: 'royal', name: 'Royal Jackpot', loc: 4, price: 60000000, maxBet: 100000, pay: 1.5, sign: 'ROYAL',
      blurb: 'Fit for royalty. Huge jackpots.',
      perk: { id: 'throne', name: 'Throne Room', desc: 'Bigger jackpot pool.', max: 5, base: 60000000, growth: 3, fmt: l => '+' + (l * 50) + '% jackpot' } },
    { id: 'cosmic', name: 'Cosmic Riches', loc: 5, price: 600000000, maxBet: 1000000, pay: 1.6, sign: 'COSMIC',
      blurb: 'A machine from beyond the stars.',
      perk: { id: 'gravity', name: 'Gravity Well', desc: 'Extra luck nudges on every reel.', max: 5, base: 600000000, growth: 3, fmt: l => '+' + (l * 8) + '% nudge' } }
  ];
  SE.MACH = {}; SE.MACHINES.forEach(m => SE.MACH[m.id] = m);

  // ---------------------------------------------------------------- locations
  SE.LOCATIONS = [
    { id: 'alley', name: 'The Alley', need: 0, bonus: 1.0, sub: 'Rock bottom. Rain, rats and one rusty machine.' },
    { id: 'backroom', name: 'The Backroom', need: 50000, bonus: 1.1, sub: 'A smoky underground gambling den.' },
    { id: 'neon', name: 'Neon Casino', need: 250000, bonus: 1.2, sub: 'Retro neon, buzzing machines, real players.' },
    { id: 'grand', name: 'The Grand', need: 2500000, bonus: 1.3, sub: 'Marble floors, chandeliers and gold.' },
    { id: 'club', name: "Billionaire's Club", need: 100000000, bonus: 1.4, sub: 'Members only. Velvet, crystal and fortune.' },
    { id: 'skyline', name: 'The Skyline', need: 1000000000, bonus: 1.5, sub: 'The top of the world. The city is yours.' }
  ];

  // ---------------------------------------------------------------- ranks (player level)
  SE.RANKS = [
    [0, 'Flat Broke'], [600, 'Broke Beginnings'], [3000, 'Pocket Change'], [15000, 'Small Timer'],
    [50000, 'Backroom Regular'], [150000, 'Hustler'], [500000, 'Neon Kid'], [2500000, 'High Roller'],
    [10000000, 'Big Shot'], [40000000, 'Whale'], [100000000, 'Club Member'], [400000000, 'Mogul'],
    [1000000000, 'Billionaire'], [10000000000, 'Tycoon'], [100000000000, 'Slot Emperor']
  ];

  // ---------------------------------------------------------------- achievements
  // check(s) receives the save state. icon is a sprite key.
  const A = (id, name, desc, icon, reward, check) => ({ id, name, desc, icon, reward, check });
  SE.ACHIEVEMENTS = [
    A('spin1', 'First Spin', 'Pull the lever for the first time.', 'lever', 25, s => s.stats.spins >= 1),
    A('win1', 'First Win', 'Win anything at all.', 'cherry', 50, s => s.stats.wins >= 1),
    A('spin100', 'Regular', 'Spin 100 times.', 'reel', 300, s => s.stats.spins >= 100),
    A('spin1000', 'Addicted to Upgrades', 'Spin 1,000 times.', 'reel', 5000, s => s.stats.spins >= 1000),
    A('spin10k', 'Lever Arm', 'Spin 10,000 times.', 'lever', 250000, s => s.stats.spins >= 10000),
    A('win1k', 'Win 1,000 Coins', 'Win $1,000 in a single spin.', 'coin', 500, s => s.stats.bestWin >= 1000),
    A('win100k', 'Big Payday', 'Win $100,000 in a single spin.', 'bar', 20000, s => s.stats.bestWin >= 100000),
    A('win10m', 'Monster Win', 'Win $10,000,000 in a single spin.', 'seven', 1000000, s => s.stats.bestWin >= 1e7),
    A('r10k', 'Reach $10,000', 'Have $10,000 at once.', 'coin', 1000, s => s.stats.peakBalance >= 1e4),
    A('r100k', 'Reach $100,000', 'Have $100,000 at once.', 'bell', 8000, s => s.stats.peakBalance >= 1e5),
    A('r1m', 'Reach $1 Million', 'Have $1,000,000 at once.', 'diamond', 60000, s => s.stats.peakBalance >= 1e6),
    A('r1b', 'Billionaire', 'Have $1,000,000,000 at once.', 'crown', 25000000, s => s.stats.peakBalance >= 1e9),
    A('upg1', 'Unlock Your First Upgrade', 'Buy any upgrade.', 'wrench', 100, s => totalUpg(s) >= 1),
    A('upg25', 'Tinkerer', 'Own 25 upgrade levels.', 'wrench', 15000, s => totalUpg(s) >= 25),
    A('upg75', 'Fully Loaded', 'Own 75 upgrade levels.', 'star', 2000000, s => totalUpg(s) >= 75),
    A('repair', 'Repair Your Machine', 'Buy a Machine Quality upgrade.', 'wrench', 300, s => s.upg.quality >= 1),
    A('pristine', 'Good As New', 'Max out Machine Quality.', 'gem', 500000, s => s.upg.quality >= SE.UPG.quality.max),
    A('reel4', 'Four of a Kind', 'Add a fourth reel.', 'reel', 20000, s => s.upg.extra >= 1),
    A('reel5', 'Five Alive', 'Add a fifth reel.', 'reel', 1500000, s => s.upg.extra >= 2),
    A('auto', 'Hands Free', 'Unlock Auto Spin.', 'auto', 500, s => s.upg.auto >= 1),
    A('loc1', 'Moving Up', 'Unlock your first new location.', 'door', 2500, s => s.unlockedLoc >= 1),
    A('loc2', 'Bright Lights', 'Unlock the Neon Casino.', 'door', 15000, s => s.unlockedLoc >= 2),
    A('loc3', 'Living Large', 'Unlock The Grand.', 'door', 150000, s => s.unlockedLoc >= 3),
    A('loc4', 'Members Only', "Unlock the Billionaire's Club.", 'door', 5000000, s => s.unlockedLoc >= 4),
    A('locAll', 'Unlock Every Location', 'Reach The Skyline.', 'crown', 50000000, s => s.unlockedLoc >= 5),
    A('mach2', 'Collector', 'Own 2 slot machines.', 'reel', 3000, s => s.machines.length >= 2),
    A('machAll', 'Complete Collection', 'Own every slot machine.', 'crown', 100000000, s => s.machines.length >= SE.MACHINES.length),
    A('jackpot', 'Hit a Jackpot', 'Line up 3 Jackpot Crowns.', 'crown', 10000, s => s.stats.jackpots >= 1),
    A('jackpot5', 'Jackpot Junkie', 'Hit 5 jackpots.', 'crown', 400000, s => s.stats.jackpots >= 5),
    A('bonus1', 'Free Lunch', 'Trigger a bonus round.', 'ticket', 2000, s => s.stats.bonusRounds >= 1),
    A('event5', 'Lucky Streak', 'Experience 5 random events.', 'clover', 5000, s => s.stats.events >= 5),
    A('gold', 'Midas Touch', 'Line up Golden Sevens.', 'gold7', 50000, s => s.stats.golden >= 1),
    A('broke', 'Rock Bottom', 'Go broke and scrounge for change.', 'can', 100, s => s.stats.scrounges >= 1)
  ];
  function totalUpg(s) { let t = 0; for (const k in s.upg) t += s.upg[k]; return t; }
  SE.totalUpg = totalUpg;

  // ---------------------------------------------------------------- fictional rivals for local leaderboards
  SE.RIVALS = [
    ['Lucky Lou', 4.2e9, 8.1e7, 41000], ['Velvet Vera', 1.3e9, 2.4e7, 35500], ['Diamond Dmitri', 6.4e8, 1.1e7, 30200],
    ['Big Tony', 9.5e7, 3.2e6, 22000], ['Neon Nina', 3.1e7, 9.0e5, 18400], ['Cash Carl', 4.8e6, 2.2e5, 9800],
    ['Penny Pete', 6.5e5, 4.1e4, 5200], ['Sly Sal', 8.0e4, 9.5e3, 2300], ['Rusty Ray', 9.0e3, 1.2e3, 900], ['Alley Al', 800, 150, 120]
  ];

  // ---------------------------------------------------------------- formatting
  const SUF = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi'];
  SE.fmt = function (n, full) {
    n = Math.floor(n);
    if (full || Math.abs(n) < 100000) return '$' + n.toLocaleString('en-US');
    let i = 0; let v = n;
    while (Math.abs(v) >= 1000 && i < SUF.length - 1) { v /= 1000; i++; }
    return '$' + (v >= 100 ? v.toFixed(1) : v.toFixed(2)) + SUF[i];
  };
  SE.fmtShort = function (n) {
    n = Math.floor(n);
    if (Math.abs(n) < 1000) return '$' + n;
    let i = 0; let v = n;
    while (Math.abs(v) >= 1000 && i < SUF.length - 1) { v /= 1000; i++; }
    return '$' + (v >= 100 ? Math.round(v) : v >= 10 ? v.toFixed(1).replace(/\.0$/, '') : v.toFixed(2).replace(/\.?0+$/, '')) + SUF[i];
  };
})(typeof window !== 'undefined' ? window : globalThis);
