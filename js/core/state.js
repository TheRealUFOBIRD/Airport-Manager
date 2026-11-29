// Game state: world layers (typed arrays) + sim (plain JSON owned by js/sim).
// Everything in `state` must be serializable through serializeState().
import {
  MAP_SIZE, PLOT_SIZE, PLOTS_PER_SIDE, START_PLOTS, GATEWAYS,
  SAVE_FORMAT, SAVE_VERSION,
} from './constants.js';
import { OBJECTS, floorByKey } from './catalog.js';
import { footprint } from './geometry.js';

export function createState({ name = 'My Airport', seed = (Math.random() * 1e9) | 0 } = {}) {
  const N = MAP_SIZE;
  const world = {
    size: N,
    plots: new Uint8Array(PLOTS_PER_SIDE * PLOTS_PER_SIDE), // 1 = owned
    plotsBought: 0,
    floor: new Uint8Array(N * N),   // index into FLOORS (0 = grass)
    wall: new Uint8Array(N * N),    // index into WALLS  (0 = none)
    zone: new Uint8Array(N * N),    // index into ZONES  (0 = none)
    objGrid: new Int32Array(N * N), // object id occupying tile (0 = none). Derived, rebuilt on load.
    objects: new Map(),             // id -> { id, type, x, y, rot, data:{} }
    nextObjectId: 1,
  };
  for (const [px, py] of START_PLOTS) world.plots[py * PLOTS_PER_SIDE + px] = 1;
  const road = floorByKey('road').id;
  for (const [x, y] of allGatewayTiles()) world.floor[y * N + x] = road;
  return {
    version: SAVE_VERSION,
    meta: { name, seed, createdAt: Date.now() },
    world,
    sim: {}, // filled by sim.setupNewGame(state)
  };
}

// ------------------------------------------------------------- gateways
/** Tiles [x, y] of one gateway's public road stub (protected: cannot be removed or rebuilt). */
export function gatewayTiles(g) {
  const out = [];
  const [dx, dy] = g.dir;
  const px = dy ? 1 : 0, py = dx ? 1 : 0; // perpendicular (lane) direction
  for (let i = 0; i < g.len; i++) for (let l = 0; l < g.width; l++) out.push([g.x + dx * i + px * l, g.y + dy * i + py * l]);
  return out;
}
let _gwSet = null;
export function allGatewayTiles() { return GATEWAYS.flatMap(gatewayTiles); }
export function isGatewayTile(x, y) {
  if (!_gwSet) { _gwSet = new Set(); for (const [gx, gy] of allGatewayTiles()) _gwSet.add(gy * MAP_SIZE + gx); }
  return _gwSet.has(y * MAP_SIZE + x);
}
/** Inner end tile of a gateway (where player roads must connect) and whether its land is owned. */
export function gatewayInfo(world, g) {
  const t = gatewayTiles(g);
  const inner = t[t.length - 1];
  return { ...g, inner, owned: isOwned(world, inner[0], inner[1]) };
}

// ------------------------------------------------------------- index helpers
export const idx = (x, y) => y * MAP_SIZE + x;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < MAP_SIZE && y < MAP_SIZE;
export function isOwned(world, x, y) {
  if (!inBounds(x, y)) return false;
  return world.plots[Math.floor(y / PLOT_SIZE) * PLOTS_PER_SIDE + Math.floor(x / PLOT_SIZE)] === 1;
}
export function getObjectAt(world, x, y) {
  if (!inBounds(x, y)) return null;
  const id = world.objGrid[idx(x, y)];
  return id ? world.objects.get(id) : null;
}

export function rebuildObjGrid(world) {
  world.objGrid.fill(0);
  for (const obj of world.objects.values()) stampObject(world, obj, obj.id);
}

export function stampObject(world, obj, value) {
  const def = OBJECTS[obj.type];
  if (!def) return;
  const [fw, fh] = footprint(def, obj.rot);
  for (let j = 0; j < fh; j++) for (let i = 0; i < fw; i++) {
    const x = obj.x + i, y = obj.y + j;
    if (inBounds(x, y)) world.objGrid[idx(x, y)] = value;
  }
}

// ------------------------------------------------------------- serialization
function u8ToB64(arr) {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < arr.length; i += CH) s += String.fromCharCode.apply(null, arr.subarray(i, i + CH));
  return btoa(s);
}
function b64ToU8(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
// Run-length encode a Uint8Array as [value, count, value, count ...] then base64 (counts split at 255).
function rle(arr) {
  const out = [];
  let i = 0;
  while (i < arr.length) {
    const v = arr[i]; let n = 1;
    while (i + n < arr.length && arr[i + n] === v && n < 255) n++;
    out.push(v, n); i += n;
  }
  return u8ToB64(Uint8Array.from(out));
}
function unrle(b64, len) {
  const d = b64ToU8(b64);
  const out = new Uint8Array(len);
  let p = 0;
  for (let i = 0; i < d.length; i += 2) { out.fill(d[i], p, p + d[i + 1]); p += d[i + 1]; }
  return out;
}

/** Plain-JSON representation of the full state (used by save files and multiplayer join). */
export function serializeState(state) {
  const w = state.world;
  return {
    format: SAVE_FORMAT,
    version: SAVE_VERSION,
    meta: state.meta,
    world: {
      size: w.size,
      plots: Array.from(w.plots),
      plotsBought: w.plotsBought,
      floor: rle(w.floor),
      wall: rle(w.wall),
      zone: rle(w.zone),
      objects: [...w.objects.values()],
      nextObjectId: w.nextObjectId,
    },
    sim: state.sim,
  };
}

export function deserializeState(data) {
  if (!data || data.format !== SAVE_FORMAT) throw new Error('Not an Airport Manager save file.');
  if (data.version > SAVE_VERSION) throw new Error('Save file is from a newer version of the game.');
  if (data.world?.size !== MAP_SIZE) throw new Error('Save file uses an older map size and cannot be loaded.');
  const state = createState({ name: data.meta?.name, seed: data.meta?.seed });
  state.meta = { ...state.meta, ...data.meta };
  const w = state.world, d = data.world;
  const N = w.size * w.size;
  w.plots.set(d.plots);
  w.plotsBought = d.plotsBought || 0;
  w.floor = unrle(d.floor, N);
  w.wall = unrle(d.wall, N);
  w.zone = unrle(d.zone, N);
  for (const o of d.objects) w.objects.set(o.id, { data: {}, ...o });
  w.nextObjectId = d.nextObjectId;
  const road = floorByKey('road').id;
  for (const [x, y] of allGatewayTiles()) w.floor[y * w.size + x] = road;
  rebuildObjGrid(w);
  state.sim = data.sim || {};
  return state;
}
