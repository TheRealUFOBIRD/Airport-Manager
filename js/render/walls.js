// Walls as simple full-tile BLOCKS (one InstancedMesh per part per chunk, one instance per tile and part),
// plus flat roofs over enclosed interior floor.
//   concrete / brick : solid 1x1 block (slight per-tile colour variation)
//   glass            : glass panes on faces not shared with neighbouring glass, thin metal frame on outer edges
//   door / staffdoor : full-tile frame (jambs + header) with an opening across the passage, door panels inside
//   fence / gate     : lower block-style chain-link fence, posts at corners; gate = yellow-framed panel across the passage
import * as THREE from 'three';
import { WALLS, FLOORS } from '../core/catalog.js';
import { MAP_SIZE, WALL_HEIGHT } from '../core/constants.js';
import { getTextures } from './textures.js';
import { BuilderSet, GeoBuilder, hash2 } from './util.js';

const N = MAP_SIZE;
export const CUT_HEIGHT = 0.35;
export const DOOR_H = 1.15;
export const ROOF_Y = WALL_HEIGHT + 0.02;

export function createWallMaterials() {
  const tex = getTextures();
  const glass = new THREE.MeshPhysicalMaterial({
    color: '#bfe0ee', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.28,
    depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.5, vertexColors: true,
  });
  glass.name = 'wall_glass';
  const fence = new THREE.MeshStandardMaterial({ map: tex.chainlink, alphaTest: 0.5, side: THREE.DoubleSide, color: '#c2c7cc', metalness: 0.55, roughness: 0.45, vertexColors: true });
  fence.name = 'wall_fence';
  return {
    solid: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0, map: tex.concrete, name: 'wall_solid' }),
    brick: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0, map: tex.brick, name: 'wall_brick' }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.75, name: 'wall_metal' }),
    glass, fence,
    roof: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, map: tex.gravel, name: 'roof', transparent: false }),
    roofRim: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, map: tex.concrete, name: 'roof_rim', transparent: false }),
  };
}

const C = (h) => new THREE.Color(h);
const COL = {
  concrete: C('#cfcac0'), brick: C('#ffffff'), frame: C('#5d646b'), doorFrame: C('#8a9299'), white: C('#ffffff'),
  staffDoor: C('#68727e'), trim: C('#d9a441'), window: C('#2a3440'), post: C('#8c9196'), gate: C('#c9a640'),
  roof: C('#ffffff'), rim: C('#bdb8ae'), hvac: C('#d5d7d8'), hvacDark: C('#7b8084'),
};
const W1 = new THREE.Color(1, 1, 1);

// ------------------------------------------------------------------ part geometries (origin = tile centre at floor)
const geoCache = new Map();
function geo(key, H, build) {
  const k = key + '@' + H;
  let g = geoCache.get(k);
  if (!g) { const b = new GeoBuilder(); build(b, H); g = b.toGeometry(); geoCache.set(k, g); }
  return g;
}
const PARTS = {
  // material key, geometry builder
  block: ['solid', (b, H) => {
    b.box(-0.5, 0, -0.5, 0.5, H - 0.03, 0.5, W1, { py: true }, 0.12);
    b.box(-0.5, H - 0.03, -0.5, 0.5, H, 0.5, new THREE.Color(0.9, 0.9, 0.9), { ny: true }, 0); // darker top cap
  }],
  brick: ['brick', (b, H) => {
    b.box(-0.5, 0, -0.5, 0.5, H - 0.04, 0.5, W1, { py: true }, 0.1);
    b.box(-0.5, H - 0.04, -0.5, 0.5, H, 0.5, new THREE.Color(0.78, 0.76, 0.72), { ny: true }, 0);
  }],
  // glass pane on a face (along local X at z = -0.5 + inset), rails / posts in metal
  glassPane: ['glass', (b, H) => b.box(-0.5, 0.06, -0.5 + 0.03, 0.5, H - 0.05, -0.5 + 0.05, W1, null, 0)],
  glassTop: ['glass', (b, H) => b.box(-0.5, H - 0.03, -0.5, 0.5, H - 0.01, 0.5, W1, null, 0)],
  railLow: ['metal', (b) => b.box(-0.5, 0, -0.5, 0.5, 0.06, -0.5 + 0.08, COL.frame, null, 0.1)],
  railTop: ['metal', (b, H) => b.box(-0.5, H - 0.05, -0.5, 0.5, H, -0.5 + 0.08, COL.frame, null, 0)],
  post: ['metal', (b, H) => b.box(-0.5, 0, -0.5, -0.5 + 0.08, H, -0.5 + 0.08, COL.frame, null, 0.1)],
  // doors (wall line along X, passage along Z)
  doorFrame: ['metal', (b, H) => {
    b.box(-0.5, 0, -0.5, -0.38, H, 0.5, COL.doorFrame, null, 0.1);
    b.box(0.38, 0, -0.5, 0.5, H, 0.5, COL.doorFrame, null, 0.1);
    if (H > DOOR_H + 0.02) b.box(-0.38, DOOR_H, -0.5, 0.38, H, 0.5, COL.doorFrame, null, 0.05);
  }],
  doorGlass: ['glass', (b, H) => {
    const top = Math.min(H, DOOR_H);
    b.box(-0.38, 0.02, -0.02, -0.005, top, 0.02, W1, null, 0);
    b.box(0.005, 0.02, -0.02, 0.38, top, 0.02, W1, null, 0);
  }],
  doorStiles: ['metal', (b, H) => {
    const top = Math.min(H, DOOR_H);
    for (const [x0, x1] of [[-0.38, -0.35], [-0.035, -0.005], [0.005, 0.035], [0.35, 0.38]]) b.box(x0, 0.02, -0.03, x1, top, 0.03, COL.frame, null, 0.1);
    b.box(-0.38, 0.02, -0.03, 0.38, 0.07, 0.03, COL.frame, null, 0);
    b.box(-0.38, 0, -0.06, 0.38, 0.012, 0.06, C('#33373b'), null, 0);
  }],
  staffFrame: ['solid', (b, H) => {
    b.box(-0.5, 0, -0.5, -0.38, H, 0.5, COL.concrete, null, 0.12);
    b.box(0.38, 0, -0.5, 0.5, H, 0.5, COL.concrete, null, 0.12);
    if (H > DOOR_H + 0.02) b.box(-0.38, DOOR_H + 0.06, -0.5, 0.38, H, 0.5, COL.concrete, null, 0.05);
    const top = Math.min(H, DOOR_H + 0.06);
    b.box(-0.4, 0, -0.52, -0.36, top, 0.52, COL.trim, null, 0);
    b.box(0.36, 0, -0.52, 0.4, top, 0.52, COL.trim, null, 0);
    if (H > DOOR_H + 0.02) b.box(-0.4, DOOR_H, -0.52, 0.4, DOOR_H + 0.06, 0.52, COL.trim, null, 0);
  }],
  staffPanel: ['solid', (b, H) => {
    const top = Math.min(H, DOOR_H);
    b.box(-0.36, 0.01, -0.03, 0.36, top, 0.03, COL.staffDoor, null, 0.1);
    b.box(-0.36, 0.01, -0.035, 0.36, Math.min(0.09, top), 0.035, COL.trim, null, 0);
    if (top > 0.9) { b.box(-0.12, 0.72, -0.036, 0.12, 0.98, 0.036, COL.window, null, 0); b.box(0.22, 0.5, -0.06, 0.28, 0.54, 0.06, COL.doorFrame, null, 0); }
  }],
  // fences (height min(H, 1))
  fencePane: ['fence', (b, H) => { const h = Math.min(H, 1); b.box(-0.5, 0.03, -0.5 + 0.02, 0.5, h - 0.04, -0.5 + 0.03, W1, null, 0); }],
  fenceRail: ['metal', (b, H) => { const h = Math.min(H, 1); b.box(-0.5, h - 0.04, -0.5 + 0.005, 0.5, h, -0.5 + 0.045, COL.post, null, 0); }],
  fencePost: ['metal', (b, H) => { const h = Math.min(H, 1); b.box(-0.5, 0, -0.5, -0.5 + 0.06, h + 0.03, -0.5 + 0.06, COL.post, null, 0.1); }],
  gatePanel: ['solid', (b, H) => {
    const h = Math.min(H, 1), f = 0.035;
    b.box(-0.44, h - 0.06, -f / 2, 0.44, h - 0.06 + f, f / 2, COL.gate, null, 0);
    b.box(-0.44, 0.06, -f / 2, 0.44, 0.06 + f, f / 2, COL.gate, null, 0);
    b.box(-0.44, h * 0.5, -f / 2, 0.44, h * 0.5 + f, f / 2, COL.gate, null, 0);
    for (const x of [-0.44, -f / 2, 0.44 - f]) b.box(x, 0.06, -f / 2, x + f, h - 0.06 + f, f / 2, COL.gate, null, 0);
  }],
  gateMesh: ['fence', (b, H) => { const h = Math.min(H, 1); b.box(-0.42, 0.09, -0.004, 0.42, h - 0.06, 0.004, W1, null, 0); }],
  gatePost: ['metal', (b, H) => { const h = Math.min(H, 1); b.box(-0.5, 0, -0.04, -0.42, h + 0.08, 0.04, COL.post, null, 0.1); b.box(0.42, 0, -0.04, 0.5, h + 0.08, 0.04, COL.post, null, 0.1); }],
};

// side rotations: part geometries are authored for the north (-z) face; rotate for the others.
// dirs: 0 N(-z) 1 E(+x) 2 S(+z) 3 W(-x). Rotation about Y mapping -z to the side normal.
const SIDE_YAW = [0, -Math.PI / 2, Math.PI, Math.PI / 2];
const NB = [[0, -1], [1, 0], [0, 1], [-1, 0]];
// corner k (0 NW,1 NE,2 SE,3 SW) uses the post geometry (authored at the NW corner) rotated
const CORNER_YAW = [0, -Math.PI / 2, Math.PI, Math.PI / 2];

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _up = new THREE.Vector3(0, 1, 0);
const _c = new THREE.Color();

export function buildWallChunk(world, x0, y0, S, mats, H) {
  const wl = world.wall;
  const W = (x, y) => (x < 0 || y < 0 || x >= N || y >= N) ? 0 : wl[y * N + x];
  const kindOf = (t) => (t ? WALLS[t]?.key : null);
  const lists = new Map(); // part -> { m: [], c: [] }
  const push = (part, x, y, yaw, color = W1) => {
    let l = lists.get(part); if (!l) { l = { m: [], c: [] }; lists.set(part, l); }
    _p.set(x + 0.5, 0, y + 0.5); _q.setFromAxisAngle(_up, yaw);
    l.m.push(_m.compose(_p, _q, _s).clone());
    l.c.push(color.clone());
  };
  for (let y = y0; y < y0 + S; y++) for (let x = x0; x < x0 + S; x++) {
    const t = wl[y * N + x];
    if (!t) continue;
    const def = WALLS[t];
    if (!def) continue;
    const nk = NB.map(([dx, dy]) => kindOf(W(x + dx, y + dy)));
    const v = hash2(x, y, 7) - 0.5;
    switch (def.key) {
      case 'concrete': push('block', x, y, 0, _c.copy(COL.concrete).multiplyScalar(1 + v * 0.06)); break;
      case 'brick': push('brick', x, y, 0, _c.setRGB(1 + v * 0.08, 1 + v * 0.06, 1 + v * 0.05)); break;
      case 'glass': {
        const exposed = nk.map((k) => k !== 'glass');
        for (let d = 0; d < 4; d++) {
          if (!exposed[d]) continue;
          push('glassPane', x, y, SIDE_YAW[d]);
          push('railLow', x, y, SIDE_YAW[d]);
          push('railTop', x, y, SIDE_YAW[d]);
        }
        for (let k = 0; k < 4; k++) if (exposed[k] && exposed[(k + 3) % 4]) push('post', x, y, CORNER_YAW[k]); // corner between side k and side k-1
        push('glassTop', x, y, 0);
        break;
      }
      case 'door': case 'staffdoor': {
        const wallE = !!W(x + 1, y) || !!W(x - 1, y), wallN = !!W(x, y - 1) || !!W(x, y + 1);
        const yaw = (wallN && !wallE) ? Math.PI / 2 : 0; // wall line along Z -> rotate
        if (def.key === 'door') { push('doorFrame', x, y, yaw); push('doorGlass', x, y, yaw); push('doorStiles', x, y, yaw); }
        else { push('staffFrame', x, y, yaw); push('staffPanel', x, y, yaw); }
        break;
      }
      case 'fence': {
        const fenceLike = (k) => k === 'fence' || k === 'fencegate';
        const exposed = nk.map((k) => !fenceLike(k));
        for (let d = 0; d < 4; d++) if (exposed[d]) { push('fencePane', x, y, SIDE_YAW[d]); push('fenceRail', x, y, SIDE_YAW[d]); }
        for (let k = 0; k < 4; k++) if (exposed[k] || exposed[(k + 3) % 4]) push('fencePost', x, y, CORNER_YAW[k]);
        break;
      }
      case 'fencegate': {
        const wallE = !!W(x + 1, y) || !!W(x - 1, y), wallN = !!W(x, y - 1) || !!W(x, y + 1);
        const yaw = (wallN && !wallE) ? Math.PI / 2 : 0;
        push('gatePanel', x, y, yaw); push('gateMesh', x, y, yaw); push('gatePost', x, y, yaw);
        break;
      }
      default: push('block', x, y, 0, COL.concrete);
    }
  }
  const out = [];
  for (const [part, l] of lists) {
    const [matKey, build] = PARTS[part];
    const g = geo(part, H, build);
    const im = new THREE.InstancedMesh(g, mats[matKey], l.m.length);
    for (let i = 0; i < l.m.length; i++) { im.setMatrixAt(i, l.m[i]); im.setColorAt(i, l.c[i]); }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    im.castShadow = matKey !== 'glass';
    im.receiveShadow = true;
    im.userData.sharedGeo = true;
    im.name = 'wall_' + part;
    if (matKey === 'glass') { im.renderOrder = 2; im.userData.noAO = true; }
    out.push(im);
  }
  return out;
}

// ------------------------------------------------------------------ roofs
/**
 * Roof mask: interior floor components that never touch a non-wall, non-interior tile (or the map edge),
 * plus wall tiles 8-adjacent to them. Only visits interior tiles (fast on big maps).
 */
export function computeRoofMask(world) {
  const fl = world.floor, wl = world.wall;
  const isInt = new Uint8Array(256);
  for (const f of FLOORS) if (f && f.cls === 'interior') isInt[f.id] = 1;
  const mask = new Uint8Array(N * N);
  const seen = new Uint8Array(N * N);
  const stack = [], comp = [];
  for (let i = 0; i < N * N; i++) {
    if (!isInt[fl[i]] || wl[i] || seen[i]) continue;
    let open = false;
    stack.length = 0; comp.length = 0;
    stack.push(i); seen[i] = 1;
    while (stack.length) {
      const k = stack.pop(); comp.push(k);
      const x = k % N, y = (k / N) | 0;
      if (x === 0 || y === 0 || x === N - 1 || y === N - 1) open = true;
      const nbs = [x > 0 ? k - 1 : -1, x < N - 1 ? k + 1 : -1, y > 0 ? k - N : -1, y < N - 1 ? k + N : -1];
      for (const n of nbs) {
        if (n < 0 || wl[n]) continue;
        if (!isInt[fl[n]]) { open = true; continue; }
        if (!seen[n]) { seen[n] = 1; stack.push(n); }
      }
    }
    if (!open) for (const k of comp) mask[k] = 1;
  }
  // walls around enclosed areas
  for (let i = 0; i < N * N; i++) {
    if (mask[i] !== 1) continue;
    const x = i % N, y = (i / N) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
      const n = ny * N + nx;
      if (wl[n] && !mask[n]) mask[n] = 2;
    }
  }
  return mask;
}

export function buildRoofChunk(mask, x0, y0, S, mats) {
  const set = new BuilderSet();
  const R = (x, y) => (x < 0 || y < 0 || x >= N || y >= N) ? 0 : mask[y * N + x];
  const y1 = ROOF_Y, th = 0.1, top = y1 + th;
  const b = set.get('roof'), r = set.get('rim');
  for (let y = y0; y < y0 + S; y++) for (let x = x0; x < x0 + S; x++) {
    if (!mask[y * N + x]) continue;
    b.quad([x, top, y + 1], [x + 1, top, y + 1], [x + 1, top, y], [x, top, y], COL.roof, null, [0, 1, 0]);
    // parapet on open edges
    const e = 0.12, ph = 0.09;
    if (!R(x, y - 1)) r.box(x, y1 - 0.02, y, x + 1, top + ph, y + e, COL.rim, null, 0.1);
    if (!R(x, y + 1)) r.box(x, y1 - 0.02, y + 1 - e, x + 1, top + ph, y + 1, COL.rim, null, 0.1);
    if (!R(x - 1, y)) r.box(x, y1 - 0.02, y, x + e, top + ph, y + 1, COL.rim, null, 0.1);
    if (!R(x + 1, y)) r.box(x + 1 - e, y1 - 0.02, y, x + 1, top + ph, y + 1, COL.rim, null, 0.1);
    // occasional rooftop HVAC unit (only well inside the roof)
    if (hash2(x, y, 77) < 0.006 && R(x - 1, y) && R(x + 1, y) && R(x, y - 1) && R(x, y + 1)) {
      r.box(x + 0.15, top, y + 0.2, x + 0.85, top + 0.28, y + 0.8, COL.hvac, null, 0.12);
      r.box(x + 0.3, top + 0.28, y + 0.35, x + 0.7, top + 0.31, y + 0.65, COL.hvacDark, null, 0);
    }
  }
  const out = [];
  for (const [k, bb] of set.map) {
    if (bb.empty) continue;
    const m = new THREE.Mesh(bb.toGeometry(), k === 'roof' ? mats.roof : mats.roofRim);
    m.castShadow = true; m.receiveShadow = true; m.name = 'roof_' + k;
    out.push(m);
  }
  return out;
}
