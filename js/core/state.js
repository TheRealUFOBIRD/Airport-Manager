// Game state: world layers (typed arrays) + sim (plain JSON owned by js/sim).
// Everything in `state` must be serializable through serializeState().
import {
  MAP_SIZE, PLOT_SIZE, PLOTS_PER_SIDE, START_PLOTS, VOXEL_GRID, VOXEL_MAX_Z,
  SAVE_FORMAT, SAVE_VERSION,
} from './constants.js';
import { OBJECTS } from './catalog.js';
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
    voxels: new Map(),              // voxelKey -> material index
  };
  for (const [px, py] of START_PLOTS) world.plots[py * PLOTS_PER_SIDE + px] = 1;
  return {
    version: SAVE_VERSION,
    meta: { name, seed, createdAt: Date.now() },
    world,
    sim: {}, // filled by sim.setupNewGame(state)
  };
}

// ------------------------------------------------------------- index helpers
export const idx = (x, y) => y * MAP_SIZE + x;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < MAP_SIZE && y < MAP_SIZE;
export function isOwned(world, x, y) {
  if (!inBounds(x, y)) return false;
  return world.plots[Math.floor(y / PLOT_SIZE) * PLOTS_PER_SIDE + Math.floor(x / PLOT_SIZE)] === 1;
}
export const voxelKey = (vx, vy, vz) => vx + vy * VOXEL_GRID + vz * VOXEL_GRID * VOXEL_GRID;
export function voxelFromKey(k) {
  const vx = k % VOXEL_GRID;
  const vy = Math.floor(k / VOXEL_GRID) % VOXEL_GRID;
  const vz = Math.floor(k / (VOXEL_GRID * VOXEL_GRID));
  return [vx, vy, vz];
}
export const voxelInBounds = (vx, vy, vz) => vx >= 0 && vy >= 0 && vz >= 0 && vx < VOXEL_GRID && vy < VOXEL_GRID && vz < VOXEL_MAX_Z;

/** True if any ground-level (vz 0..2) voxel stands on tile (x, y). Such tiles block walking. */
export function tileHasVoxel(world, x, y) {
  for (let vz = 0; vz < 3; vz++)
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++)
      if (world.voxels.has(voxelKey(x * 2 + i, y * 2 + j, vz))) return true;
  return false;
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
  const vox = [];
  for (const [k, m] of w.voxels) vox.push(k, m);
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
      voxels: vox,
    },
    sim: state.sim,
  };
}

export function deserializeState(data) {
  if (!data || data.format !== SAVE_FORMAT) throw new Error('Not an Airport Manager save file.');
  if (data.version > SAVE_VERSION) throw new Error('Save file is from a newer version of the game.');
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
  for (let i = 0; i < d.voxels.length; i += 2) w.voxels.set(d.voxels[i], d.voxels[i + 1]);
  rebuildObjGrid(w);
  state.sim = data.sim || {};
  return state;
}
