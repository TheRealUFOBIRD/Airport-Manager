// STUB — replaced by the simulation agent.
export function init(game) {
  game.sim = {
    setupNewGame(state) { state.sim.time = { minute: 360, speed: 1 }; state.sim.unlocks = {}; },
    onStateLoaded() {}, update() {}, clientUpdate() {},
    netSnapshot() { return {}; }, netApply() {},
    inspect() { return null; }, pick() { return null; },
  };
}
