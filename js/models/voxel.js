// VoxelBuilder: author detailed voxel models in code and get merged, vertex-colored BufferGeometries
// grouped by material. See ARCHITECTURE.md "Models".
//
// Coordinates are in VOXEL units: x -> local +X (right), y -> up, z -> local +Z (FRONT of the object).
// With unit = 1/16, one tile (1 world unit) is 16 voxels wide.
//
// Two authoring styles can be mixed:
//   box(x,y,z,w,h,d,color,mat)  - axis-aligned cuboid (fast, any size, bottom edges slightly darkened)
//   set(x,y,z,color,mat)        - single grid voxel; grid voxels get face culling + per-vertex ambient occlusion
//   plus helpers: fill, cylinder, sphere/ellipsoid (voxelized into the grid), anchor()
import * as THREE from 'three';

const FACES = [
  // dir, corners (unit cube), normal
  { n: [1, 0, 0], c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { n: [-1, 0, 0], c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];

const _c = new THREE.Color();
function toColor(color) {
  if (color instanceof THREE.Color) return color.clone();
  return _c.set(color).clone(); // sRGB hex -> linear working space
}

class PartBuffer {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.uv = []; this.index = []; }
  quad(p0, p1, p2, p3, n, c0, c1, c2, c3, uvs) {
    const base = this.pos.length / 3;
    for (const p of [p0, p1, p2, p3]) this.pos.push(p[0], p[1], p[2]);
    for (let i = 0; i < 4; i++) this.nor.push(n[0], n[1], n[2]);
    for (const c of [c0, c1, c2, c3]) this.col.push(c.r, c.g, c.b);
    for (const t of uvs) this.uv.push(t[0], t[1]);
    // flip diagonal for nicer AO interpolation
    const a0 = c0.r + c2.r, a1 = c1.r + c3.r;
    if (a0 > a1) this.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    else this.index.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
  }
}

export class VoxelBuilder {
  /** @param {{unit?:number, seed?:number}} opts unit = world units per voxel (default 1/16). */
  constructor({ unit = 1 / 16, seed = 1 } = {}) {
    this.unit = unit;
    this.parts = new Map();   // mat -> PartBuffer
    this.grid = new Map();    // "x,y,z" -> { color, mat }
    this.anchors = {};
    this._seed = seed >>> 0 || 1;
  }

  rand() { // deterministic per model
    let t = (this._seed += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  _part(mat) {
    if (!this.parts.has(mat)) this.parts.set(mat, new PartBuffer());
    return this.parts.get(mat);
  }

  /**
   * Axis-aligned box in voxel units. Fractional values are allowed.
   * opts: { noise: 0..0.2 color jitter, shade: bottom darkening (default 0.18), faces: 'all'|{px,nx,py,ny,pz,nz:false} }
   */
  box(x, y, z, w, h, d, color, mat = 'std', opts = {}) {
    if (w <= 0 || h <= 0 || d <= 0) return this;
    const part = this._part(mat);
    const base = toColor(color);
    const noise = opts.noise ?? 0.03;
    if (noise) { const k = 1 + (this.rand() * 2 - 1) * noise; base.multiplyScalar(k); }
    const shade = opts.shade ?? 0.18;
    const skip = opts.faces || {};
    const keys = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];
    const u = this.unit;
    FACES.forEach((f, fi) => {
      if (skip[keys[fi]] === false) return;
      const pts = f.c.map(([cx, cy, cz]) => [(x + cx * w) * u, (y + cy * h) * u, (z + cz * d) * u]);
      const cols = f.c.map(([, cy]) => {
        const col = base.clone();
        if (f.n[1] === 0) col.multiplyScalar(cy ? 1 : 1 - shade);
        else if (f.n[1] < 0) col.multiplyScalar(1 - shade * 1.5);
        return col;
      });
      const uvs = faceUV(f.n, pts);
      part.quad(pts[0], pts[1], pts[2], pts[3], f.n, cols[0], cols[1], cols[2], cols[3], uvs);
    });
    return this;
  }

  /** Grid voxel (integer coords). Later calls overwrite. color null removes. */
  set(x, y, z, color, mat = 'std') {
    const k = `${x | 0},${y | 0},${z | 0}`;
    if (color === null) this.grid.delete(k);
    else this.grid.set(k, { color: toColor(color), mat });
    return this;
  }
  get(x, y, z) { return this.grid.get(`${x | 0},${y | 0},${z | 0}`); }

  /** Fill an integer region of grid voxels. color may be a function (x,y,z) -> color|null. */
  fill(x0, y0, z0, w, h, d, color, mat = 'std') {
    for (let y = y0; y < y0 + h; y++) for (let z = z0; z < z0 + d; z++) for (let x = x0; x < x0 + w; x++) {
      const c = typeof color === 'function' ? color(x, y, z) : color;
      if (c !== null && c !== undefined) this.set(x, y, z, c, mat);
    }
    return this;
  }

  /** Voxelized cylinder. axis 'y' (default), 'x' or 'z'. (cx, cy, cz) is the base center. */
  cylinder(cx, cy, cz, r, len, color, mat = 'std', axis = 'y') {
    const r2 = r * r;
    for (let a = -Math.ceil(r); a <= Math.ceil(r); a++) for (let b = -Math.ceil(r); b <= Math.ceil(r); b++) {
      if ((a + 0.5) * (a + 0.5) + (b + 0.5) * (b + 0.5) > r2 + 0.25) continue;
      for (let t = 0; t < len; t++) {
        if (axis === 'y') this.set(cx + a, cy + t, cz + b, color, mat);
        else if (axis === 'x') this.set(cx + t, cy + a, cz + b, color, mat);
        else this.set(cx + a, cy + b, cz + t, color, mat);
      }
    }
    return this;
  }

  /** Voxelized ellipsoid centered at (cx,cy,cz) with radii rx,ry,rz. color may be fn(x,y,z). */
  ellipsoid(cx, cy, cz, rx, ry, rz, color, mat = 'std') {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
      for (let z = Math.floor(cz - rz); z <= Math.ceil(cz + rz); z++)
        for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
          const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry, dz = (z + 0.5 - cz) / rz;
          if (dx * dx + dy * dy + dz * dz <= 1) {
            const c = typeof color === 'function' ? color(x, y, z) : color;
            if (c !== null && c !== undefined) this.set(x, y, z, c, mat);
          }
        }
    return this;
  }
  sphere(cx, cy, cz, r, color, mat = 'std') { return this.ellipsoid(cx, cy, cz, r, r, r, color, mat); }

  /** Named point (voxel units) exported in world units relative to the model origin. */
  anchor(name, x, y, z) { this.anchors[name] = [x, y, z]; return this; }

  _flushGrid() {
    const has = (x, y, z) => this.grid.has(`${x},${y},${z}`);
    const solidFor = (mat) => (x, y, z) => { const v = this.grid.get(`${x},${y},${z}`); return v && (v.mat !== 'glass' || mat === 'glass'); };
    const u = this.unit;
    for (const [k, v] of this.grid) {
      const [x, y, z] = k.split(',').map(Number);
      const occ = solidFor(v.mat);
      const part = this._part(v.mat);
      FACES.forEach((f) => {
        const [nx, ny, nz] = f.n;
        if (occ(x + nx, y + ny, z + nz)) return;
        const pts = [], cols = [];
        for (const [cx, cy, cz] of f.c) {
          pts.push([(x + cx) * u, (y + cy) * u, (z + cz) * u]);
          // ambient occlusion: check the 3 neighbours around this corner on the face's outer side
          const sx = cx ? 1 : -1, sy = cy ? 1 : -1, sz = cz ? 1 : -1;
          let s1, s2, cc;
          if (nx) { s1 = has(x + nx, y + sy, z); s2 = has(x + nx, y, z + sz); cc = has(x + nx, y + sy, z + sz); }
          else if (ny) { s1 = has(x + sx, y + ny, z); s2 = has(x, y + ny, z + sz); cc = has(x + sx, y + ny, z + sz); }
          else { s1 = has(x + sx, y, z + nz); s2 = has(x, y + sy, z + nz); cc = has(x + sx, y + sy, z + nz); }
          const ao = (s1 && s2) ? 0 : 3 - (s1 + s2 + cc);
          const col = v.color.clone().multiplyScalar(0.62 + 0.38 * (ao / 3) * (ny < 0 ? 0.8 : 1));
          cols.push(col);
        }
        part.quad(pts[0], pts[1], pts[2], pts[3], f.n, cols[0], cols[1], cols[2], cols[3], faceUV(f.n, pts));
      });
    }
    this.grid.clear();
  }

  /**
   * Finish the model.
   * opts.footprint [w, h] in tiles: origin = footprint center (x/z), y = 0 at the bottom of voxel layer 0.
   *   The model is assumed to span x in [0, w/unit), z in [0, h/unit) voxels.
   * Without footprint: origin = bounds center on x/z, bottom at y = 0.
   * Returns ModelDef { parts:[{mat, geometry}], bounds:Box3, anchors:{name:[x,y,z]} } (world units).
   */
  build(opts = {}) {
    this._flushGrid();
    const parts = [];
    const bounds = new THREE.Box3();
    for (const [mat, p] of this.parts) {
      if (!p.index.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(p.nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(p.col, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(p.uv, 2));
      g.setIndex(p.index);
      g.computeBoundingBox();
      bounds.union(g.boundingBox);
      parts.push({ mat, geometry: g });
    }
    let ox, oz, oy = 0;
    if (opts.footprint) { ox = opts.footprint[0] / 2; oz = opts.footprint[1] / 2; }
    else { ox = (bounds.min.x + bounds.max.x) / 2; oz = (bounds.min.z + bounds.max.z) / 2; oy = opts.keepY ? 0 : bounds.min.y; }
    for (const { geometry } of parts) { geometry.translate(-ox, -oy, -oz); geometry.computeBoundingBox(); geometry.computeBoundingSphere(); }
    bounds.translate(new THREE.Vector3(-ox, -oy, -oz));
    const anchors = {};
    for (const [n, [x, y, z]] of Object.entries(this.anchors)) anchors[n] = [x * this.unit - ox, y * this.unit - oy, z * this.unit - oz];
    return { parts, bounds, anchors };
  }
}

function faceUV(n, pts) {
  // planar world-space UVs (1 UV unit = 1 world unit) for an optional shared detail texture
  if (n[0]) return pts.map((p) => [p[2], p[1]]);
  if (n[1]) return pts.map((p) => [p[0], p[2]]);
  return pts.map((p) => [p[0], p[1]]);
}

/** Helpers for authoring. */
export const shade = (hex, k) => toColor(hex).multiplyScalar(k);
export const mix = (a, b, t) => toColor(a).lerp(toColor(b), t);
