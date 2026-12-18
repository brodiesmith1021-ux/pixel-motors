/* SLOT EMPIRE - cloud save. When the game runs as a Claude artifact and the player is signed in,
   progress is also kept in the artifact's private per-player storage, so it follows them to any device.
   Everywhere else (a plain file or another host) the game keeps saving to this browser only. */
(function () {
  'use strict';
  const SE = window.SE;
  const C = SE.CLOUD = { status: 'local', lastSync: 0 };
  let ref = null, ready = false, busy = false, again = false, lastSent = '', lastPush = 0;

  function setStatus(st) { C.status = st; if (SE.UI && SE.UI.cloudStatus) SE.UI.cloudStatus(); }

  function withTimeout(p, ms) {
    return new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('timeout')), ms); p.then(v => { clearTimeout(t); res(v); }, e => { clearTimeout(t); rej(e); }); });
  }

  // localAtBoot: the lastSave time of this browser's save when the game started (0 if none)
  C.init = async function (localAtBoot) {
    const cl = window.claude;
    if (!cl || typeof cl.use !== 'function') return;
    setStatus('connecting');
    let db = null, user = null;
    try { [db, user] = await Promise.all([cl.use('db'), cl.use('user')]); } catch (e) { db = null; }
    if (!db || !user) { setStatus('local'); return; }
    let id = null;
    try { id = await user.id(); } catch (e) { id = null; }
    if (!id) { setStatus('local'); return; }
    ref = db.doc('data/users/' + id + '/save');
    load(localAtBoot);
  };

  async function load(localAtBoot) {
    let snap;
    try { snap = await withTimeout(ref.get(), 10000); } catch (e) { setStatus('offline'); setTimeout(() => load(localAtBoot), 20000); return; }
    // nothing found in an offline cache doesn't mean nothing is stored: try again later
    if (!snap.exists && snap.metadata && snap.metadata.fromCache) { setStatus('offline'); setTimeout(() => load(localAtBoot), 20000); return; }
    if (snap.exists) {
      let cloud = null;
      try { cloud = JSON.parse(snap.data().save); } catch (e) { cloud = null; }
      if (cloud && (cloud.lastSave || 0) > (localAtBoot || 0)) {
        adopt(cloud);
        return;
      }
    }
    ready = true; setStatus('synced');
    C.push(true);
  }

  // replace the running game with the newer cloud save (waits for a quiet moment)
  function adopt(cloud) {
    const G = SE.G;
    if (G.screen === 'game' && (G.phase !== 'idle' || G.bigwinT > 0)) { setTimeout(() => adopt(cloud), 400); return; }
    SE.adoptState(cloud);
    ready = true; setStatus('synced');
    SE.UI.toast('xp', 'CLOUD SAVE LOADED', 'Level ' + SE.fmtInt(SE.state.level) + ' · ' + SE.fmtShort(SE.state.money));
    C.push(true);
  }

  // send the current state (throttled to one write every 15s unless forced)
  C.push = function (force) {
    if (!ready || !ref) return;
    const now = Date.now();
    if (!force && now - lastPush < 15000) return;
    if (busy) { again = true; return; }
    const json = JSON.stringify(SE.state);
    if (json === lastSent) return;
    busy = true; lastPush = now;
    ref.set({ save: json, t: SE.state.lastSave || now, level: SE.state.level || 1, worth: SE.netWorth(SE.state) })
      .then(() => { lastSent = json; C.lastSync = Date.now(); setStatus('synced'); },
        () => setStatus('offline'))
      .then(() => { busy = false; if (again) { again = false; C.push(true); } });
  };

  // wipe the cloud copy too (used by Reset Save)
  C.reset = function () {
    if (!ready || !ref) return;
    lastSent = ''; C.push(true);
  };
})();
