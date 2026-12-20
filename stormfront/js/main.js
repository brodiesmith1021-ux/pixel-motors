// STORMFRONT entry point: boot, scene registry, main loop and global notifications.
import { rt, initCanvas, setScene } from './core/runtime.js';
import { game, bus, saveGame, activeVehicle } from './core/state.js';
import { input } from './core/input.js';
import { audio } from './audio/audio.js';
import { toast } from './ui/ui.js';
import { fmtMoney } from './core/util.js';
import { VEHICLE } from './data/vehicles.js';
import { preloadVehicleArt } from './render/vehicles.js';
import { preloadSceneArt } from './render/scene-art.js';
import { LEVEL_PERKS } from './data/progression.js';
import { menuScene } from './scenes/menu.js';
import { driveScene } from './scenes/drive.js';
import { garageScene } from './scenes/garage.js';

rt.scenes = Object.assign(rt.scenes || {}, { menu: menuScene, drive: driveScene, garage: garageScene });

initCanvas();
// Vehicle sprites are small local PNGs; the boot screen stays up until they are in.
let artReady = false;
Promise.all([preloadVehicleArt(), preloadSceneArt()]).then(() => { artReady = true; });

// Audio may only start after a user gesture.
const unlock = () => {
  const first = !audio.ready;
  audio.unlock();
  if (first && audio.ready && rt.scene === driveScene && game) audio.setEngine(VEHICLE[activeVehicle().id].engine);
};
addEventListener('pointerdown', unlock, { passive: true });
addEventListener('keydown', unlock);

// Global notifications
bus.on('achievement', a => { toast(`Achievement unlocked: ${a.name} — ${a.desc} (+${fmtMoney(a.reward)})`, 'gold'); audio.ui('level'); });
bus.on('levelup', l => { toast(`Level ${l}!${LEVEL_PERKS[l] ? ' ' + LEVEL_PERKS[l] : ''}`, 'gold'); audio.ui('level'); });
bus.on('contractDone', ({ c, money }) => toast(`Contract complete: ${c.title} (+${fmtMoney(money)}, +${c.reward.rep} rep)`, 'green'));
addEventListener('visibilitychange', () => { if (document.hidden && game && !rt.tempGame) saveGame(); });
addEventListener('pagehide', () => { if (game && !rt.tempGame) saveGame(); });

setScene(menuScene);

let last = performance.now(), booted = false;
function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  try {
    rt.scene.update(dt);
    rt.scene.render(rt.ctx);
  } catch (e) {
    console.error(e);
  }
  input.endFrame();
  if (!booted && artReady) { booted = true; document.getElementById('boot').classList.add('gone'); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Debug hook for automated testing (read-only use).
window.__sf = { rt, get game() { return game; } };
