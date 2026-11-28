// Grid / footprint helpers. Grid (x, y) maps to world (x + 0.5, 0, y + 0.5) for tile centers.
// Rotation r in 0..3. Local front (+ly) maps to:  r0 -> +y,  r1 -> +x,  r2 -> -y,  r3 -> -x.
// World yaw (three.js rotation.y) for rotation r = r * PI / 2.
import { OBJECTS } from './catalog.js';

export const DIRS = [[0, 1], [1, 0], [0, -1], [-1, 0]]; // front direction per rotation

export function footprint(def, rot) {
  const [w, h] = def.size;
  return (rot & 1) ? [h, w] : [w, h];
}

/** Map local tile (lx, ly) in the rot-0 frame to grid coords for an object at (x, y, rot). */
export function localToGrid(x, y, rot, w, h, lx, ly) {
  switch (rot & 3) {
    case 0: return [x + lx, y + ly];
    case 1: return [x + ly, y + (w - 1 - lx)];
    case 2: return [x + (w - 1 - lx), y + (h - 1 - ly)];
    default: return [x + (h - 1 - ly), y + lx];
  }
}

/** Continuous version (local point in tile units, origin at footprint corner) -> grid point. */
export function localPointToGrid(x, y, rot, w, h, px, py) {
  switch (rot & 3) {
    case 0: return [x + px, y + py];
    case 1: return [x + py, y + (w - px)];
    case 2: return [x + (w - px), y + (h - py)];
    default: return [x + (h - py), y + px];
  }
}

export function objLocalToGrid(obj, lx, ly) {
  const def = OBJECTS[obj.type];
  return localToGrid(obj.x, obj.y, obj.rot, def.size[0], def.size[1], lx, ly);
}

/** World-space center of a local tile (lx, ly) of an object: returns [wx, wz]. */
export function objLocalToWorld(obj, lx, ly) {
  const [gx, gy] = objLocalToGrid(obj, lx, ly);
  return [gx + 0.5, gy + 0.5];
}

export function objectTiles(type, x, y, rot) {
  const def = OBJECTS[type];
  const [fw, fh] = footprint(def, rot);
  const out = [];
  for (let j = 0; j < fh; j++) for (let i = 0; i < fw; i++) out.push([x + i, y + j]);
  return out;
}

/** Center of an object's footprint in world coords [wx, wz]. */
export function objectCenter(obj) {
  const def = OBJECTS[obj.type];
  const [fw, fh] = footprint(def, obj.rot);
  return [obj.x + fw / 2, obj.y + fh / 2];
}

export function yawForRot(rot) { return (rot & 3) * Math.PI / 2; }

/** Grid tile under a world position. */
export function worldToTile(wx, wz) { return [Math.floor(wx), Math.floor(wz)]; }
