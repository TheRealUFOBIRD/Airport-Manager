// The game singleton. Subsystems attach themselves: game.renderer, game.tools, game.sim, game.net, game.io, game.ui.
import { EventBus } from './events.js';
import { createState, serializeState, deserializeState } from './state.js';
import { getCommand } from './commands.js';
import { START_MONEY } from './constants.js';

class Game {
  constructor() {
    this.events = new EventBus();
    this.state = null;
    this.running = false;      // true once a game is in progress (menu closed)
    this.localPlayer = { id: 'local', name: 'Player', color: '#3aa7ff' };
    this.renderer = null; this.tools = null; this.sim = null; this.net = null; this.io = null; this.ui = null;
  }

  get isClient() { return !!(this.net && this.net.role === 'client'); }
  get isHost() { return !this.isClient; } // offline counts as host
  get money() { return this.state?.sim?.money ?? 0; }

  // ------------------------------------------------------------ lifecycle
  newGame(opts = {}) {
    const state = createState(opts);
    state.sim.money = START_MONEY;
    this.sim?.setupNewGame(state, opts);
    this.setState(state);
  }

  /** Replace the whole state (new game, load, multiplayer join). */
  setState(state) {
    this.state = state;
    this.running = true;
    this.sim?.onStateLoaded?.(state);
    this.events.emit('state:loaded', state);
  }

  serialize() { return serializeState(this.state); }
  loadSerialized(data) { this.setState(deserializeState(data)); }

  // ------------------------------------------------------------ commands
  /** Entry point for every player action. */
  dispatch(cmd) {
    if (!this.state) return { ok: false, reason: 'No game' };
    cmd.by = cmd.by || this.localPlayer.id;
    if (this.isClient) { this.net.sendCommand(cmd); return { ok: true, pending: true }; }
    return this.execute(cmd);
  }

  /** Host/offline: validate + apply. Emits 'command:applied' (net broadcasts world-scope ones). */
  execute(cmd) {
    const h = getCommand(cmd.type);
    if (!h) { console.warn('Unknown command', cmd); return { ok: false, reason: 'Unknown command' }; }
    try {
      h.prepare?.(this, cmd);
      const res = h.apply(this, cmd) || { ok: true };
      if (res.ok) this.events.emit('command:applied', { cmd, scope: h.scope });
      else if (cmd.by === this.localPlayer.id) this.events.emit('notify', { text: res.reason, level: 'warn' });
      return res;
    } catch (e) {
      console.error('Command failed', cmd, e);
      return { ok: false, reason: 'Error: ' + e.message };
    }
  }

  /** Client: apply a world-scope command broadcast by the host. */
  applyRemoteCommand(cmd) {
    const h = getCommand(cmd.type);
    if (!h) return;
    cmd.remote = true;
    try { h.apply(this, cmd); } catch (e) { console.error('Remote command failed', cmd, e); }
  }

  // ------------------------------------------------------------ money
  /** Deduct money. Returns false if not affordable (unless amount <= 0 or cmd.remote). */
  spend(amount, category = 'other', cmd = null) {
    const sim = this.state.sim;
    if (amount <= 0) { if (amount < 0) this.earn(-amount, 'refund'); return true; }
    if (!(cmd && cmd.remote) && sim.money < amount) return false;
    sim.money -= amount;
    this.events.emit('money:changed', { delta: -amount, category });
    return true;
  }
  earn(amount, category = 'other') {
    if (!amount) return;
    this.state.sim.money += amount;
    this.events.emit('money:changed', { delta: amount, category });
  }

  notify(text, level = 'info', extra = {}) { this.events.emit('notify', { text, level, ...extra }); }
}

export const game = new Game();
if (typeof window !== 'undefined') window.game = game; // handy for debugging
