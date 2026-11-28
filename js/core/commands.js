// Command registry. EVERY mutation of game state goes through a command so that it can be
// replicated in multiplayer. See ARCHITECTURE.md.
//
// registerCommand(type, { scope, prepare?, apply })
//   scope   'world' : host applies, then broadcasts the (prepared) cmd to all clients who apply it too.
//           'sim'   : host-only. Results reach clients through sim snapshots.
//   prepare (game, cmd) host-only, before apply: stamp ids / random seeds into cmd so apply is deterministic.
//   apply   (game, cmd) -> { ok: true } | { ok: false, reason }
//           cmd.remote === true when a client applies a host-broadcast command (skip money checks).
import { FLOORS, WALLS, ZONES, OBJECTS, VOXEL_COST } from './catalog.js';
import { PLOT_BASE_PRICE, PLOTS_PER_SIDE, PLOT_SIZE, DEMOLISH_REFUND, MAP_SIZE, VOXEL_MAX_Z } from './constants.js';
import { idx, inBounds, isOwned, stampObject, voxelKey, voxelFromKey, voxelInBounds } from './state.js';
import { footprint } from './geometry.js';

const handlers = new Map();
export function registerCommand(type, def) {
  if (handlers.has(type)) console.warn('Command re-registered:', type);
  handlers.set(type, { scope: 'world', ...def });
}
export function getCommand(type) { return handlers.get(type); }

const fail = (reason) => ({ ok: false, reason });
const OK = { ok: true };

function clampRect(c) {
  const x0 = Math.max(0, Math.min(c.x0, c.x1)), x1 = Math.min(MAP_SIZE - 1, Math.max(c.x0, c.x1));
  const y0 = Math.max(0, Math.min(c.y0, c.y1)), y1 = Math.min(MAP_SIZE - 1, Math.max(c.y0, c.y1));
  return { x0, y0, x1, y1 };
}

// ------------------------------------------------------------------ placement validation
export function floorClass(world, x, y) {
  const f = FLOORS[world.floor[idx(x, y)]];
  return f ? f.cls : 'grass';
}

/** Validate placing an object. Returns { ok, reason, cost }. Pure (no mutation). */
export function canPlaceObject(game, type, x, y, rot, { ignoreMoney = false } = {}) {
  const def = OBJECTS[type];
  if (!def) return fail('Unknown object');
  const st = game.state, w = st.world;
  if (def.unlock && !st.sim?.unlocks?.[def.unlock]) return fail('Requires upgrade: ' + def.unlock);
  const [fw, fh] = footprint(def, rot);
  for (let j = 0; j < fh; j++) for (let i = 0; i < fw; i++) {
    const tx = x + i, ty = y + j;
    if (!inBounds(tx, ty)) return fail('Out of bounds');
    if (!isOwned(w, tx, ty)) return fail('Land not owned');
    const k = idx(tx, ty);
    if (w.objGrid[k]) return fail('Blocked by another object');
    if (w.wall[k]) return fail('Blocked by a wall');
    const cls = floorClass(w, tx, ty);
    switch (def.placeOn) {
      case 'interior': if (cls !== 'interior') return fail('Must be placed on terminal floor'); break;
      case 'exterior': if (cls !== 'exterior') return fail('Must be placed on pavement'); break;
      case 'apron': if (cls !== 'apron') return fail('Must be placed on apron'); break;
      case 'ground': if (cls !== 'grass' && cls !== 'exterior' && cls !== 'interior' && cls !== 'apron') return fail('Cannot be placed here'); break;
      default: break; // any
    }
    if (def.zone) {
      const z = ZONES[w.zone[k]];
      if (!z || z.key !== def.zone) return fail('Must be placed inside a ' + ZONES.find((zz) => zz && zz.key === def.zone).name + ' zone');
    }
  }
  if (!ignoreMoney && game.money < def.cost) return fail('Not enough money');
  return { ok: true, cost: def.cost };
}

// ------------------------------------------------------------------ world commands
registerCommand('buildFloor', {
  // { x0, y0, x1, y1, floor }   floor 0 removes (refund)
  apply(game, cmd) {
    const w = game.state.world; const r = clampRect(cmd);
    const f = FLOORS[cmd.floor];
    let cost = 0; const tiles = [];
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) {
      if (!isOwned(w, x, y)) continue;
      const k = idx(x, y);
      if (w.floor[k] === cmd.floor) continue;
      if (w.objGrid[k]) continue; // never change floor under objects
      if (f) cost += f.cost; else cost -= (FLOORS[w.floor[k]]?.cost || 0) * DEMOLISH_REFUND;
      tiles.push(k);
    }
    if (!tiles.length) return fail('Nothing to change');
    if (!game.spend(cost, 'construction', cmd)) return fail('Not enough money');
    for (const k of tiles) w.floor[k] = cmd.floor;
    game.events.emit('world:changed', { ...r, layers: ['floor'] });
    return OK;
  },
});

registerCommand('buildWalls', {
  // { tiles: [x0,y0, x1,y1, ...], wall }   wall 0 removes
  apply(game, cmd) {
    const w = game.state.world; const def = WALLS[cmd.wall];
    let cost = 0; const ks = [];
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    for (let i = 0; i < cmd.tiles.length; i += 2) {
      const x = cmd.tiles[i], y = cmd.tiles[i + 1];
      if (!inBounds(x, y) || !isOwned(w, x, y)) continue;
      const k = idx(x, y);
      if (w.objGrid[k] || w.wall[k] === cmd.wall) continue;
      if (def) cost += def.cost - (w.wall[k] ? (WALLS[w.wall[k]].cost * DEMOLISH_REFUND) : 0);
      else cost -= WALLS[w.wall[k]]?.cost * DEMOLISH_REFUND || 0;
      ks.push(k);
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    if (!ks.length) return fail('Nothing to build');
    if (!game.spend(cost, 'construction', cmd)) return fail('Not enough money');
    for (const k of ks) w.wall[k] = cmd.wall;
    game.events.emit('world:changed', { x0, y0, x1, y1, layers: ['wall'] });
    return OK;
  },
});

registerCommand('paintZone', {
  // { x0, y0, x1, y1, zone }   zone 0 clears. Zones are free.
  apply(game, cmd) {
    const w = game.state.world; const r = clampRect(cmd);
    let n = 0;
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) {
      if (!isOwned(w, x, y)) continue;
      const k = idx(x, y);
      if (w.zone[k] !== cmd.zone) { w.zone[k] = cmd.zone; n++; }
    }
    if (!n) return fail('Nothing to change');
    game.events.emit('world:changed', { ...r, layers: ['zone'] });
    return OK;
  },
});

registerCommand('placeObject', {
  // { objType, x, y, rot, id? }
  prepare(game, cmd) { cmd.id = game.state.world.nextObjectId; },
  apply(game, cmd) {
    const w = game.state.world;
    const v = canPlaceObject(game, cmd.objType, cmd.x, cmd.y, cmd.rot | 0, { ignoreMoney: !!cmd.remote });
    if (!v.ok) return v;
    if (!game.spend(v.cost, 'construction', cmd)) return fail('Not enough money');
    const id = cmd.id ?? w.nextObjectId;
    w.nextObjectId = Math.max(w.nextObjectId, id + 1);
    const obj = { id, type: cmd.objType, x: cmd.x, y: cmd.y, rot: cmd.rot | 0, data: {} };
    w.objects.set(id, obj);
    stampObject(w, obj, id);
    game.events.emit('object:added', obj);
    const [fw, fh] = footprint(OBJECTS[obj.type], obj.rot);
    game.events.emit('world:changed', { x0: obj.x, y0: obj.y, x1: obj.x + fw - 1, y1: obj.y + fh - 1, layers: ['objects'] });
    return OK;
  },
});

function removeObjectInternal(game, obj, refund = true) {
  const w = game.state.world;
  stampObject(w, obj, 0);
  w.objects.delete(obj.id);
  if (refund) game.earn(OBJECTS[obj.type].cost * DEMOLISH_REFUND, 'refund');
  game.events.emit('object:removed', obj);
  const [fw, fh] = footprint(OBJECTS[obj.type], obj.rot);
  game.events.emit('world:changed', { x0: obj.x, y0: obj.y, x1: obj.x + fw - 1, y1: obj.y + fh - 1, layers: ['objects'] });
}

registerCommand('removeObject', {
  // { id }
  apply(game, cmd) {
    const obj = game.state.world.objects.get(cmd.id);
    if (!obj) return fail('No such object');
    removeObjectInternal(game, obj);
    return OK;
  },
});

registerCommand('setObjectData', {
  // { id, key, value }  e.g. link gate desk to stand: key 'standId'
  apply(game, cmd) {
    const obj = game.state.world.objects.get(cmd.id);
    if (!obj) return fail('No such object');
    if (cmd.value === null || cmd.value === undefined) delete obj.data[cmd.key];
    else obj.data[cmd.key] = cmd.value;
    game.events.emit('object:changed', obj);
    return OK;
  },
});

registerCommand('demolish', {
  // { x0, y0, x1, y1, layers: ['objects','walls','floors','zones','voxels'] }
  apply(game, cmd) {
    const w = game.state.world; const r = clampRect(cmd);
    const L = new Set(cmd.layers || ['objects', 'walls']);
    let changed = false;
    if (L.has('objects')) {
      const seen = new Set();
      for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) {
        const id = w.objGrid[idx(x, y)];
        if (id && !seen.has(id)) { seen.add(id); removeObjectInternal(game, w.objects.get(id)); changed = true; }
      }
    }
    let refund = 0;
    const layers = [];
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) {
      if (!isOwned(w, x, y)) continue;
      const k = idx(x, y);
      if (L.has('walls') && w.wall[k]) { refund += WALLS[w.wall[k]].cost * DEMOLISH_REFUND; w.wall[k] = 0; changed = true; layers.push('wall'); }
      if (L.has('floors') && w.floor[k] && !w.objGrid[k]) { refund += FLOORS[w.floor[k]].cost * DEMOLISH_REFUND; w.floor[k] = 0; changed = true; layers.push('floor'); }
      if (L.has('zones') && w.zone[k]) { w.zone[k] = 0; changed = true; layers.push('zone'); }
    }
    if (L.has('voxels')) {
      const keys = [];
      for (const k of w.voxels.keys()) {
        const [vx, vy] = voxelFromKey(k);
        const tx = vx >> 1, ty = vy >> 1;
        if (tx >= r.x0 && tx <= r.x1 && ty >= r.y0 && ty <= r.y1) keys.push(k);
      }
      for (const k of keys) { w.voxels.delete(k); refund += VOXEL_COST * DEMOLISH_REFUND; }
      if (keys.length) { changed = true; game.events.emit('voxels:changed', { keys }); }
    }
    if (!changed) return fail('Nothing to demolish');
    if (refund) game.earn(refund, 'refund');
    if (layers.length) game.events.emit('world:changed', { ...r, layers: [...new Set(layers)] });
    return OK;
  },
});

registerCommand('setVoxels', {
  // { list: [vx, vy, vz, mat, ...] }  mat 0 removes
  apply(game, cmd) {
    const w = game.state.world;
    const changes = [];
    let cost = 0;
    for (let i = 0; i < cmd.list.length; i += 4) {
      const vx = cmd.list[i], vy = cmd.list[i + 1], vz = cmd.list[i + 2], m = cmd.list[i + 3];
      if (!voxelInBounds(vx, vy, vz) || vz >= VOXEL_MAX_Z) continue;
      const tx = vx >> 1, ty = vy >> 1;
      if (!isOwned(w, tx, ty)) continue;
      const k = voxelKey(vx, vy, vz);
      const cur = w.voxels.get(k) || 0;
      if (cur === m) continue;
      if (m && vz < 4 && (w.objGrid[idx(tx, ty)] || w.wall[idx(tx, ty)])) continue;
      if (m && !cur) cost += VOXEL_COST;
      if (!m && cur) cost -= VOXEL_COST * DEMOLISH_REFUND;
      changes.push(k, m);
    }
    if (!changes.length) return fail('Nothing to change');
    if (!game.spend(cost, 'construction', cmd)) return fail('Not enough money');
    const keys = [];
    for (let i = 0; i < changes.length; i += 2) {
      if (changes[i + 1]) w.voxels.set(changes[i], changes[i + 1]); else w.voxels.delete(changes[i]);
      keys.push(changes[i]);
    }
    game.events.emit('voxels:changed', { keys });
    return OK;
  },
});

export function plotPrice(world) { return Math.round(PLOT_BASE_PRICE * (1 + 0.35 * world.plotsBought)); }

registerCommand('buyPlot', {
  // { px, py }
  apply(game, cmd) {
    const w = game.state.world; const P = PLOTS_PER_SIDE;
    const { px, py } = cmd;
    if (px < 0 || py < 0 || px >= P || py >= P) return fail('Invalid plot');
    if (w.plots[py * P + px]) return fail('Already owned');
    const adj = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
      const nx = px + dx, ny = py + dy;
      return nx >= 0 && ny >= 0 && nx < P && ny < P && w.plots[ny * P + nx];
    });
    if (!adj) return fail('Plot must border land you own');
    const price = plotPrice(w);
    if (!game.spend(price, 'land', cmd)) return fail('Not enough money');
    w.plots[py * P + px] = 1;
    w.plotsBought++;
    game.events.emit('plots:changed', { px, py });
    game.events.emit('world:changed', { x0: px * PLOT_SIZE, y0: py * PLOT_SIZE, x1: px * PLOT_SIZE + PLOT_SIZE - 1, y1: py * PLOT_SIZE + PLOT_SIZE - 1, layers: ['plots'] });
    return OK;
  },
});
