/* SLOT EMPIRE - DOM interface: HUD, side panel tabs, modals, toasts. */
(function () {
  'use strict';
  const SE = window.SE, P = SE.P, A = SE.AUDIO;
  const UI = SE.UI = {};
  const $ = id => document.getElementById(id);
  const fmt = n => SE.fmt(n);
  let tab = 'upgrades', tabTimer = 0, lastMoneyText = '', mobileOpen = false;

  const isSheet = () => window.matchMedia('(max-width: 1000px), (max-height: 560px)').matches;

  // ---------------------------------------------------------------- extra sprites for the logo (playing cards)
  function card(suit) {
    const [c, x] = P.canvas(20, 26);
    P.rrect(x, 0, 0, 20, 26, '#1b0f1e', 2); P.rrect(x, 1, 1, 18, 24, '#f4f0e6', 2); P.rect(x, 2, 2, 16, 1, '#ffffff');
    const col = suit === 'h' ? '#d8203a' : '#1b0f1e';
    if (suit === 'h') { P.circle(x, 7, 11, 3, col); P.circle(x, 13, 11, 3, col); for (let j = 0; j < 7; j++) P.hline(x, 4 + j, 13 + j, 13 - j * 2, col); }
    else { for (let j = 0; j < 7; j++) P.hline(x, 10 - j, 7 + j, 1 + j * 2, col); P.circle(x, 7, 14, 3, col); P.circle(x, 13, 14, 3, col); P.rect(x, 9, 15, 3, 6, col); P.hline(x, 7, 20, 7, col); }
    P.text(x, 'A', 2, 2, col, 1);
    return P.scaleUp(c, 4).toDataURL();
  }

  // ---------------------------------------------------------------- init
  UI.init = function () {
    const extra = { cardSpade: card('s'), cardHeart: card('h') };
    document.querySelectorAll('img[data-spr]').forEach(img => { const k = img.dataset.spr; img.src = extra[k] || SE.SPR.url(k, 4); });
    $('btnPlay').onclick = () => { click(); SE.showScreen('game'); };
    $('playLabel').textContent = SE.state.stats.spins > 0 ? 'CONTINUE' : 'PLAY';
    document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { click(); if (b.dataset.open === 'menu') { SE.save(); SE.showScreen('menu'); } else UI.modal(b.dataset.open); });
    $('btnSettings').onclick = () => { click(); UI.modal('settings'); };
    document.querySelectorAll('#side .tabs button').forEach(b => b.onclick = () => { click(); UI.openTab(b.dataset.tab); });
    document.querySelectorAll('#mobnav button[data-tab]').forEach(b => b.onclick = () => { click(); if (mobileOpen && tab === b.dataset.tab) UI.closeSide(); else UI.openTab(b.dataset.tab); });
    $('sideClose').onclick = () => { click(); UI.closeSide(); };
    $('betDown').onclick = () => UI.changeBet(-1);
    $('betUp').onclick = () => UI.changeBet(1);
    $('betMax').onclick = () => UI.changeBet(99);
    $('btnSpin').onclick = () => { SE.doSpin(false); };
    $('btnAuto').onclick = () => UI.toggleAuto();
    $('btnScrounge').onclick = () => SE.scrounge();
    $('modal').addEventListener('pointerdown', e => { if (e.target.id === 'modal' && !UI.modalLocked) UI.closeModal(); });
    $('tabBody').addEventListener('click', onTabClick);
    UI.refreshAll();
  };
  function click() { A.init(); A.sfx('click'); }

  // ---------------------------------------------------------------- HUD
  UI.refreshAll = function () {
    UI.refreshHud(); UI.refreshBet(); UI.refreshAuto(); UI.renderTab(); UI.eventBanner();
    $('menuMoney').textContent = fmt(SE.state.money);
    $('playLabel').textContent = SE.state.stats.spins > 0 ? 'CONTINUE' : 'PLAY';
  };
  UI.refreshHud = function () {
    const s = SE.state, G = SE.G;
    setMoney();
    const next = SE.LOCATIONS[s.unlockedLoc + 1];
    if (next) {
      const prev = SE.LOCATIONS[s.unlockedLoc].need;
      const worth = SE.netWorth(s);
      $('hudNextLbl').textContent = 'Next: ' + next.name;
      $('hudNextVal').textContent = SE.fmtShort(next.need);
      const pct = Math.max(0, Math.min(1, Math.log10(Math.max(1, worth) / Math.max(1, prev || 100)) / Math.log10(next.need / Math.max(1, prev || 100))));
      $('hudNextBar').style.width = (Math.max(pct, worth / next.need) * 100).toFixed(1) + '%';
    } else {
      $('hudNextLbl').textContent = 'Net Worth'; $('hudNextVal').textContent = SE.fmtShort(SE.netWorth(s));
      $('hudNextBar').style.width = '100%';
    }
    const r = SE.rankIndex(s), lv = s.level || 1;
    $('hudLevel').textContent = 'Level ' + SE.fmtInt(lv);
    $('hudRank').textContent = SE.RANKS[r][1];
    const x0 = SE.xpFor(lv), x1 = SE.xpFor(lv + 1);
    $('hudXp').style.width = (lv >= SE.MAX_LEVEL ? 100 : Math.max(0, Math.min(1, (s.xp - x0) / (x1 - x0))) * 100).toFixed(1) + '%';
    $('hudRankBox').title = lv >= SE.MAX_LEVEL ? 'Max level!' : SE.fmtInt(s.xp - x0) + ' / ' + SE.fmtInt(x1 - x0) + ' XP to level ' + SE.fmtInt(lv + 1);
    $('stLuck').textContent = (1 + s.upg.luck * 0.1).toFixed(2) + 'x';
    $('stSpeed').textContent = SE.spinDur(s).toFixed(2) + 's';
    $('stMult').textContent = SE.payoutFactor(s, G.mods).toFixed(2) + 'x';
    $('stWorth').textContent = SE.fmtShort(SE.netWorth(s));
    $('stLoc').textContent = SE.LOCATIONS[s.loc].name;
    $('stLocBonus').textContent = 'x' + SE.LOCATIONS[s.loc].bonus.toFixed(1) + ' location bonus';
    $('lastWin').textContent = fmt(s.lastWin || 0);
    $('dotTravel').classList.toggle('hidden', s.unlockedLoc <= s.seenLoc);
    const spin = $('btnSpin');
    spin.classList.toggle('free', s.freeSpins > 0);
    $('spinLabel').textContent = s.freeSpins > 0 ? 'FREE' : 'SPIN';
    $('spinSub').textContent = s.freeSpins > 0 ? s.freeSpins + ' LEFT' : (isSheet() ? 'TAP' : 'SPACE');
  };
  function setMoney() {
    const v = SE.G.shownMoney;
    const t = Math.abs(v) < 1e7 ? fmt(v) : SE.fmt(v);
    if (t !== lastMoneyText) { lastMoneyText = t; $('hudMoney').textContent = t; $('balVal').textContent = t; }
  }
  UI.bumpMoney = function (win) {
    if (!win) return;
    const el = document.querySelector('.hud-money'); el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
  };
  UI.tick = function (dt) {
    if (SE.G.screen !== 'game') return;
    setMoney();
    tabTimer += dt;
    if (tabTimer > 0.4) { tabTimer = 0; refreshAffordability(); }
  };

  // ---------------------------------------------------------------- bet + auto
  UI.refreshBet = function () {
    const s = SE.state, m = SE.machine(s);
    if (s.bet > SE.maxBet(s)) s.bet = SE.maxBet(s);
    if (s.bet < 1) s.bet = 1;
    $('betVal').textContent = SE.fmtShort(s.bet);
    $('betMax').textContent = 'MAX';
  };
  UI.changeBet = function (d) {
    const s = SE.state, steps = SE.betSteps(SE.maxBet(s));
    if (SE.G.phase !== 'idle' && SE.G.phase !== 'result') return;
    let i = steps.indexOf(s.bet); if (i < 0) i = steps.findIndex(v => v >= s.bet);
    if (d === 99) { i = steps.length - 1; while (i > 0 && steps[i] > Math.max(s.money, 1)) i--; }
    else i = Math.max(0, Math.min(steps.length - 1, i + d));
    s.bet = steps[i];
    A.init(); A.sfx('click');
    UI.refreshBet(); UI.refreshHud();
  };
  UI.refreshAuto = function () {
    const s = SE.state, b = $('btnAuto');
    b.disabled = s.upg.auto < 1;
    b.classList.toggle('on', !!SE.G.auto);
    b.title = s.upg.auto < 1 ? 'Buy the Auto Spin upgrade to unlock' : 'Auto spin (A)';
    b.querySelector('span').textContent = s.upg.auto < 1 ? 'LOCKED' : SE.G.auto ? 'STOP' : 'AUTO';
  };
  UI.toggleAuto = function () {
    if (SE.state.upg.auto < 1) { A.init(); A.sfx('deny'); UI.toast('lock', 'Auto Spin is locked', 'Buy it in Upgrades'); return; }
    SE.G.auto = !SE.G.auto; SE.G.autoWait = 1;
    A.init(); A.sfx('click');
    UI.refreshAuto();
  };

  // ---------------------------------------------------------------- side panel
  UI.openTab = function (name) {
    tab = name;
    document.querySelectorAll('#side .tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
    if (name === 'travel') { SE.state.seenLoc = SE.state.unlockedLoc; UI.refreshHud(); }
    UI.renderTab();
    if (isSheet()) { $('side').classList.add('open'); mobileOpen = true; }
    $('tabBody').scrollTop = 0;
  };
  function cloudText() {
    const st = SE.CLOUD ? SE.CLOUD.status : 'local';
    return st === 'synced' ? '&#9729; Cloud save on: your progress follows your Claude account to any device.'
      : st === 'connecting' ? 'Connecting cloud save&hellip;'
      : st === 'offline' ? 'Cloud save offline. Saving in this browser and retrying.'
      : 'Progress saves automatically in this browser.';
  }
  UI.cloudStatus = function () { const e = document.getElementById('cloudStat'); if (e) e.innerHTML = cloudText(); };
  UI.closeSide = function () { $('side').classList.remove('open'); mobileOpen = false; };

  UI.renderTab = function () {
    const body = $('tabBody');
    if (!body) return;
    if (tab === 'upgrades') body.innerHTML = renderUpgrades();
    else if (tab === 'machines') body.innerHTML = renderMachines();
    else if (tab === 'travel') body.innerHTML = renderTravel();
    else body.innerHTML = renderAwards();
    refreshAffordability();
  };
  function pips(l, max) {
    if (max > 20) return '<div class="pips"><i class="on" style="width:' + Math.round(l / max * 160) + 'px"></i><i style="width:' + Math.round((1 - l / max) * 160) + 'px"></i></div>';
    let h = '<div class="pips">'; for (let i = 0; i < max; i++) h += '<i class="' + (i < l ? 'on' : '') + '"></i>'; return h + '</div>';
  }
  function renderUpgrades() {
    const s = SE.state;
    let h = '<div class="tab-title">UPGRADES</div>';
    const m = SE.machine(s), p = m.perk, pl = s.perks[p.id];
    h += '<div class="upg perk">' + SE.SPR.img('star') + '<div><div class="nm">' + p.name + '<small class="blk">' + m.name + ' exclusive mod</small></div><div class="ds">' + p.desc + '</div><div class="vl">' +
      (pl ? p.fmt(pl) : 'Not installed') + (pl < p.max ? ' &rarr; ' + p.fmt(pl + 1) : '') + '</div>' + pips(pl, p.max) + '</div>' +
      (pl >= p.max ? '<button class="gbtn maxed" disabled>MAX</button>' : '<button class="gbtn" data-buy="perk" data-id="' + m.id + '" data-cost="' + SE.perkCost(p, pl) + '">' + SE.SPR.img('coin') + SE.fmtShort(SE.perkCost(p, pl)) + '</button>') + '</div>';
    let group = -1;
    for (const u of SE.UPGRADES) {
      const g = u.loc || 0;
      if (g !== group) {
        group = g;
        const locked = s.unlockedLoc < g, loc = SE.LOCATIONS[g];
        h += '<div class="upg-head' + (locked ? ' locked' : '') + '">' + SE.SPR.img(locked ? 'lock' : 'door') + '<div><b>' + (g ? loc.name.toUpperCase() + ' UPGRADES' : 'STREET UPGRADES') + '</b>' +
          (locked ? '<small>Unlocks at ' + loc.name + ' &middot; ' + SE.fmtShort(loc.need) + ' net worth</small>' : g ? '<small>Unlocked by reaching ' + loc.name + '</small>' : '') + '</div></div>';
      }
      if (!SE.upgUnlocked(s, u)) {
        h += '<div class="upg locked">' + SE.SPR.img(u.icon) + '<div><div class="nm">' + u.name + '<small class="lv">Max Lv ' + u.max + '</small></div><div class="ds">' + u.desc + '</div></div>' +
          '<button class="gbtn maxed" disabled>' + SE.SPR.img('lock') + 'LOCKED</button></div>';
        continue;
      }
      const l = s.upg[u.id], max = l >= u.max;
      const cost = max ? 0 : SE.upgradeCost(u, l);
      h += '<div class="upg">' + SE.SPR.img(u.icon) + '<div><div class="nm">' + u.name + '<small class="lv">Lv ' + l + '/' + u.max + '</small></div><div class="ds">' + u.desc + '</div><div class="vl">' +
        u.fmt(l) + (max ? '' : ' &rarr; ' + u.fmt(l + 1)) + '</div>' + pips(l, u.max) + '</div>' +
        (max ? '<button class="gbtn maxed" disabled>MAX</button>' : '<button class="gbtn" data-buy="upg" data-id="' + u.id + '" data-cost="' + cost + '">' + SE.SPR.img('coin') + SE.fmtShort(cost) + '</button>') + '</div>';
    }
    return h;
  }
  const machImg = {};
  function machinePreview(id, q) {
    const k = id + q;
    if (machImg[k]) return machImg[k];
    const g = SE.MACHINE_GFX.geom(3);
    const [c, x] = P.canvas(g.bw + 26, g.h + 22);
    const reels = [0, 1, 2].map(i => ({ strip: id === 'rust' ? ['can', 'cherry', 'bolt'] : id === 'cosmic' ? ['wild', 'diamond', 'seven'] : ['bell', 'seven', 'cherry'], pos: 0, speed: 0 }));
    SE.MACHINE_GFX.draw(x, 6, 20, { id, n: 3, q, reels, leverA: 0, t: 0.3, lights: 'idle', led: SE.MACH[id].sign, pressed: 0, canSpin: false });
    machImg[k] = c.toDataURL();
    return machImg[k];
  }
  function renderMachines() {
    const s = SE.state;
    let h = '<div class="tab-title">MACHINES</div><div class="tab-sub">' + s.machines.length + ' / ' + SE.MACHINES.length + ' collected</div>';
    for (const m of SE.MACHINES) {
      const owned = s.machines.includes(m.id), active = s.machine === m.id, unlocked = SE.machineUnlocked(s, m);
      const q = owned ? s.upg.quality : 3;
      const cls = active ? 'active' : !unlocked ? 'locked' : '';
      let btn;
      if (active) btn = '<span class="tag gold">IN USE</span>';
      else if (owned) btn = '<button class="gbtn purple" data-use="' + m.id + '">USE</button>';
      else if (unlocked) btn = '<button class="gbtn" data-buy="machine" data-id="' + m.id + '" data-cost="' + m.price + '">' + SE.SPR.img('coin') + SE.fmtShort(m.price) + '</button>';
      else btn = '<span class="tag">' + SE.SPR.img('lock') + ' ' + (s.unlockedLoc < m.loc ? 'Reach ' + SE.LOCATIONS[m.loc].name : 'Net worth ' + SE.fmtShort(m.needWorth)) + '</span>';
      h += '<div class="mach ' + cls + '"><div class="pv"><img src="' + machinePreview(m.id, q) + '" alt=""></div><div><h4>' + m.name + '</h4><p>' + m.blurb + '</p>' +
        '<div class="specs">Max bet ' + SE.fmtShort(m.maxBet) + ' &middot; Payout x' + m.pay.toFixed(2) + '<br>Mod: ' + m.perk.name + ' &ndash; ' + m.perk.desc + '</div><div class="row">' + btn + '</div></div></div>';
    }
    return h;
  }
  function renderTravel() {
    const s = SE.state;
    let h = '<div class="tab-title">TRAVEL</div><div class="tab-sub">Locations unlock forever by net worth</div>';
    SE.LOCATIONS.forEach((loc, i) => {
      const unlocked = i <= s.unlockedLoc, current = i === s.loc;
      let right;
      if (current) right = '<span class="tag gold">YOU ARE HERE</span>';
      else if (unlocked) right = '<button class="gbtn purple" data-travel="' + i + '">TRAVEL</button>';
      else { const pct = Math.min(100, SE.netWorth(s) / loc.need * 100); right = '<div class="lockinfo">' + SE.SPR.img('lock') + ' ' + SE.fmtShort(loc.need) + '<div class="bar"><i style="width:' + pct.toFixed(1) + '%"></i></div></div>'; }
      h += '<div class="loc ' + (unlocked ? '' : 'locked ') + (current ? 'current' : '') + '"><img class="th" src="' + SE.SCENES.thumb(loc.id) + '" alt=""><span class="tag lvl">LEVEL ' + (i + 1) + '</span><div class="info"><div><h4>' + (unlocked ? loc.name : '???') + '</h4><p>' + (unlocked ? loc.sub + ' Payouts x' + loc.bonus : 'Locked') + '</p></div>' + right + '</div></div>';
    });
    return h;
  }
  function renderAwards() {
    const s = SE.state;
    const done = SE.ACHIEVEMENTS.filter(a => s.ach[a.id]).length;
    let h = '<div class="tab-title">AWARDS</div><div class="tab-sub">' + done + ' / ' + SE.ACHIEVEMENTS.length + ' unlocked</div><div class="ach-grid">';
    h += achList();
    return h + '</div>';
  }
  function achList() {
    const s = SE.state;
    let h = '';
    const sorted = SE.ACHIEVEMENTS.slice().sort((a, b) => (!!s.ach[b.id]) - (!!s.ach[a.id]));
    for (const a of sorted) {
      const d = !!s.ach[a.id];
      h += '<div class="ach ' + (d ? 'done' : 'locked') + '">' + SE.SPR.img(a.icon) + '<div><b>' + a.name + '</b><small>' + a.desc + '</small></div><div class="rw">' + (d ? '<span class="ck">&#10003;</span>' : '') + '<br>' + SE.fmtShort(a.reward) + '</div></div>';
    }
    return h;
  }
  function refreshAffordability() {
    const s = SE.state;
    let anyUpg = false;
    document.querySelectorAll('#tabBody [data-cost]').forEach(b => { const c = +b.dataset.cost; b.disabled = s.money < c; });
    for (const u of SE.UPGRADES) if (SE.upgUnlocked(s, u) && s.upg[u.id] < u.max && s.money >= SE.upgradeCost(u, s.upg[u.id])) { anyUpg = true; break; }
    $('dotUpg').classList.toggle('hidden', !anyUpg);
  }
  function onTabClick(e) {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.buy) {
      const ok = SE.purchase(b.dataset.buy, b.dataset.id);
      if (ok) {
        const sel = '[data-buy="' + b.dataset.buy + '"][data-id="' + b.dataset.id + '"]';
        const nb = document.querySelector('#tabBody ' + sel);
        if (nb) { nb.classList.add('flash'); }
      }
    }
    if (b.dataset.use) { SE.selectMachine(b.dataset.use); }
    if (b.dataset.travel) { SE.travel(+b.dataset.travel); if (isSheet()) UI.closeSide(); }
  }

  // ---------------------------------------------------------------- toasts / banners
  UI.toast = function (icon, title, sub) {
    const el = document.createElement('div');
    el.className = 'toast panel gold';
    el.innerHTML = SE.SPR.img(icon) + '<div><b>' + title + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>';
    const box = $('toasts');
    box.appendChild(el);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => el.remove(), 3600);
  };
  UI.bigWin = function (tier, amount) {
    const el = $('bigwin');
    if (!tier) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    el.classList.toggle('jackpot', tier === 'jackpot');
    $('bwTitle').textContent = tier === 'jackpot' ? 'JACKPOT!' : tier === 'mega' ? 'MEGA WIN!' : 'BIG WIN!';
    const t0 = performance.now(), dur = tier === 'big' ? 1100 : 2000;
    const step = () => { const u = Math.min(1, (performance.now() - t0) / dur); $('bwAmt').textContent = fmt(amount * (1 - Math.pow(1 - u, 3))); if (u < 1) requestAnimationFrame(step); };
    step();
  };
  UI.eventBanner = function () {
    const G = SE.G, el = $('eventBanner');
    if (!G.event) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    el.innerHTML = SE.SPR.img(G.event.def.icon) + ' ' + G.event.def.name + '<small id="evSub">' + G.event.def.desc + '</small><div class="bar"><i id="evBar" style="width:100%"></i></div>';
    el.querySelector('img').style.cssText = 'width:22px;height:22px;vertical-align:-4px';
  };
  UI.eventTick = function () {
    const G = SE.G; const bar = $('evBar'); if (!bar || !G.event) return;
    const e = G.event;
    const left = e.until ? Math.max(0, e.until - G.t) : e.spins;
    bar.style.width = (left / e.total * 100).toFixed(1) + '%';
    const sub = $('evSub'); if (sub) sub.textContent = e.until ? Math.ceil(left) + 's left' : left + ' spins left';
  };
  UI.showBroke = function (on) {
    $('brokeBox').classList.toggle('hidden', !on || SE.G.screen !== 'game');
    if (on) SE.CHAR.say('need change...', 3);
  };

  // ---------------------------------------------------------------- modals
  UI.closeModal = function () { $('modal').classList.add('hidden'); UI.modalLocked = false; };
  function openModal(html, locked) {
    $('modalBox').innerHTML = html;
    $('modal').classList.remove('hidden');
    UI.modalLocked = !!locked;
    $('modalBox').querySelectorAll('[data-close]').forEach(b => b.onclick = () => { click(); UI.closeModal(); });
  }
  UI.modal = function (name, arg) {
    const s = SE.state;
    if (name === 'settings') {
      const st = s.settings;
      const sl = (k, label) => '<div class="mrow"><span>' + label + '</span><input type="range" min="0" max="100" value="' + Math.round(st[k] * 100) + '" data-set="' + k + '"></div>';
      const tg = (k, label) => '<div class="mrow"><span>' + label + '</span><button class="toggle ' + (st[k] ? 'on' : '') + '" data-tog="' + k + '" aria-label="' + label + '"></button></div>';
      openModal('<h2>SETTINGS</h2>' + sl('master', 'Master Volume') + sl('music', 'Music') + sl('sfx', 'Sound Effects') + tg('muted', 'Mute All') +
        tg('shake', 'Screen Shake') + tg('flash', 'Flashing Effects') + tg('rain', 'Rain') +
        '<div class="mbtns"><button class="gbtn red" id="btnReset">RESET SAVE</button><button class="gbtn" data-close>DONE</button></div>' +
        '<p style="font-size:13px;color:#8a80b0;margin-top:14px"><span id="cloudStat">' + cloudText() + '</span><br>Keys: SPACE spin &middot; A auto &middot; +/- bet &middot; U upgrades</p>');
      $('modalBox').querySelectorAll('[data-set]').forEach(r => r.oninput = () => { st[r.dataset.set] = r.value / 100; A.init(); A.applySettings(); SE.save(); });
      $('modalBox').querySelectorAll('[data-tog]').forEach(b => b.onclick = () => { const k = b.dataset.tog; st[k] = !st[k]; b.classList.toggle('on', st[k]); A.init(); A.applySettings(); A.sfx('click'); SE.save(); });
      $('btnReset').onclick = () => { click(); UI.modal('reset'); };
    } else if (name === 'reset') {
      openModal('<h2>RESET SAVE?</h2><p>This erases ALL progress: money, upgrades, machines, locations and achievements. Settings are kept.<br><br><b style="color:#ff8a8a">This cannot be undone.</b></p>' +
        '<div class="mbtns"><button class="gbtn" data-close>KEEP MY SAVE</button><button class="gbtn red" id="btnResetYes">ERASE EVERYTHING</button></div>');
      $('btnResetYes').onclick = () => { SE.resetSave(); UI.closeModal(); UI.toast('can', 'Save erased', 'Back to the alley...'); if (SE.G.screen === 'game') SE.showScreen('menu'); };
    } else if (name === 'achievements') {
      const done = SE.ACHIEVEMENTS.filter(a => s.ach[a.id]).length;
      openModal('<h2>ACHIEVEMENTS</h2><p style="margin-top:-6px">' + done + ' / ' + SE.ACHIEVEMENTS.length + ' unlocked</p><div class="ach-grid">' + achList() + '</div><div class="mbtns"><button class="gbtn" data-close>CLOSE</button></div>');
    } else if (name === 'leaderboards') {
      openModal('<h2>LEADERBOARDS</h2><div class="lb-tabs"><button data-lb="worth" class="on">Net Worth</button><button data-lb="win">Biggest Win</button><button data-lb="spins">Total Spins</button></div><div id="lbBody"></div>' +
        '<p style="font-size:13px;color:#8a80b0">Local rankings against the regulars of the city.</p><div class="mbtns"><button class="gbtn" data-close>CLOSE</button></div>');
      const show = k => {
        const idx = { worth: 1, win: 2, spins: 3 }[k];
        const mine = k === 'worth' ? s.peakWorth : k === 'win' ? s.stats.bestWin : s.stats.spins;
        const rows = SE.RIVALS.map(r => ({ n: r[0], v: r[idx] })); rows.push({ n: 'YOU', v: mine, me: true });
        rows.sort((a, b) => b.v - a.v);
        $('lbBody').innerHTML = '<table class="lb">' + rows.map((r, i) => '<tr class="' + (r.me ? 'me' : '') + '"><td>#' + (i + 1) + '</td><td>' + r.n + '</td><td>' + (k === 'spins' ? Math.floor(r.v).toLocaleString('en-US') : SE.fmtShort(r.v)) + '</td></tr>').join('') + '</table>';
        $('modalBox').querySelectorAll('[data-lb]').forEach(b => b.classList.toggle('on', b.dataset.lb === k));
      };
      $('modalBox').querySelectorAll('[data-lb]').forEach(b => b.onclick = () => { click(); show(b.dataset.lb); });
      show('worth');
    } else if (name === 'quit') {
      openModal('<h2>QUIT?</h2><p>Your progress is saved automatically.</p><div class="mbtns"><button class="gbtn" data-close>KEEP PLAYING</button><button class="gbtn red" id="btnQuitYes">QUIT</button></div>');
      $('btnQuitYes').onclick = () => {
        SE.save(); A.playSong(null);
        openModal('<div class="bye"><h2>THANKS FOR PLAYING!</h2><p>Your empire is saved. Close this tab any time,<br>or head back to the alley.</p><div class="mbtns"><button class="gbtn" id="btnBack">BACK TO MENU</button></div></div>', true);
        $('btnBack').onclick = () => { click(); UI.closeModal(); A.playSong('menu'); };
        try { window.close(); } catch (e) { /* browsers only close windows opened by script */ }
      };
    } else if (name === 'unlock') {
      const loc = SE.LOCATIONS[arg];
      openModal('<h2>NEW LOCATION!</h2><img class="unlock-img" src="' + SE.SCENES.thumb(loc.id) + '" alt=""><p><b style="font-size:26px;color:#fff">' + loc.name + '</b><br>' + loc.sub + '<br><span style="color:#7aff7a">Payouts x' + loc.bonus + ' here</span>' +
        (SE.UPGRADES.some(u => u.loc === arg) ? '<br><span style="color:#ffe08a">New upgrades: ' + SE.UPGRADES.filter(u => u.loc === arg).map(u => u.name).join(', ') + '</span>' : '') + '</p>' +
        '<div class="mbtns"><button class="gbtn purple" data-close>LATER</button><button class="gbtn" id="btnGo">TRAVEL NOW</button></div>');
      $('btnGo').onclick = () => { UI.closeModal(); SE.travel(arg); };
    } else if (name === 'intro') {
      openModal('<h2>ROCK BOTTOM</h2><p>You have ' + fmt(s.money) + ' and one rusty slot machine in a back alley.<br><br>Pull the <b style="color:#ff8a8a">lever</b> or hit <b style="color:#ffd23a">SPIN</b>. Win coins, buy <b style="color:#7aff7a">upgrades</b>, repair the machine and work your way up to <b style="color:#c890ff">The Skyline</b>.</p>' +
        '<p style="font-size:13px;color:#8a80b0">All coins are fictional. Nothing here involves real money.</p><div class="mbtns"><button class="gbtn" data-close>LET\'S GO</button></div>');
    }
  };
  UI.locationUnlocked = function (i) {
    A.sfx('unlock'); SE.FX.confetti(SE.G.layout.W, 80); SE.FX.doFlash(0.4, '#ffe080');
    SE.G.auto = false; UI.refreshAuto();
    UI.modal('unlock', i);
  };
  UI.intro = function () { UI.modal('intro'); };
})();
