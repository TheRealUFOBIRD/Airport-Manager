// Boot + main loop. Init order matters: sim registers its commands before anything dispatches.
import { game } from './core/game.js';
import './core/commands.js';
import './models/index.js';
import * as Sim from './sim/index.js';
import * as Render from './render/index.js';
import * as Build from './build/index.js';
import * as IO from './io/index.js';
import * as Net from './net/index.js';
import * as UI from './ui/index.js';

function showFatal(err) {
  console.error(err);
  const el = document.getElementById('fatal');
  if (!el) return;
  el.style.display = 'flex';
  el.querySelector('pre').textContent = String(err && (err.stack || err.message) || err);
}

async function boot() {
  Sim.init(game);
  await Render.init(game, document.getElementById('viewport'));
  Build.init(game);
  IO.init(game);
  Net.init(game);
  UI.init(game, document.getElementById('ui'));
  document.getElementById('loading')?.remove();

  let last = performance.now();
  const frame = (t) => {
    const dt = Math.min(0.1, Math.max(0, (t - last) / 1000));
    last = t;
    try {
      if (game.state && game.sim) {
        if (game.isClient) game.sim.clientUpdate(dt); else game.sim.update(dt);
      }
      game.tools?.update?.(dt);
      game.net?.update?.(dt);
      game.ui?.update?.(dt);
      game.renderer?.update(dt);
      game.renderer?.render();
    } catch (e) {
      console.error(e);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

window.addEventListener('error', (e) => { if (!game.running) showFatal(e.error || e.message); });
boot().catch(showFatal);
