// Small shared helpers for the renderer: deterministic RNG, tileable value noise, a geometry builder.
import * as THREE from 'three';

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function mulberry32(seed) {
  let s = (seed >>> 0) || 1;
  return function rand() {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer hash -> [0,1). */
export function hash2(x, y, seed = 0) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Value noise in [0,1). If period > 0 the noise tiles every `period` lattice units. */
export function valueNoise(x, y, seed = 0, period = 0) {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  let ax = x0, bx = x0 + 1, ay = y0, by = y0 + 1;
  if (period > 0) {
    ax = ((ax % period) + period) % period; bx = ((bx % period) + period) % period;
    ay = ((ay % period) + period) % period; by = ((by % period) + period) % period;
  }
  const a = hash2(ax, ay, seed), b = hash2(bx, ay, seed), c = hash2(ax, by, seed), d = hash2(bx, by, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** Tileable fBm over u,v in [0,1): base frequency f (integer), octaves. Returns ~[0,1]. */
export function fbmTile(u, v, f, oct, seed = 0) {
  let sum = 0, amp = 0.5, norm = 0;
  for (let o = 0; o < oct; o++) {
    sum += valueNoise(u * f, v * f, seed + o * 17, f) * amp;
    norm += amp; amp *= 0.5; f *= 2;
  }
  return sum / norm;
}

/** Non-tiling fBm in world space. */
export function fbm(x, y, oct = 4, seed = 0) {
  let sum = 0, amp = 0.5, norm = 0, f = 1;
  for (let o = 0; o < oct; o++) {
    sum += valueNoise(x * f, y * f, seed + o * 31) * amp;
    norm += amp; amp *= 0.5; f *= 2;
  }
  return sum / norm;
}

// ------------------------------------------------------------------ geometry builder
// Unit-cube face table (same winding as js/models/voxel.js).
const FACES = [
  { n: [1, 0, 0], c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], k: 'px' },
  { n: [-1, 0, 0], c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], k: 'nx' },
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], k: 'py' },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], k: 'ny' },
  { n: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], k: 'pz' },
  { n: [0, 0, -1], c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], k: 'nz' },
];

const _col = new THREE.Color();

/** Accumulates quads / boxes with world-space planar UVs and vertex colours. */
export class GeoBuilder {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.idx = []; }
  get empty() { return this.idx.length === 0; }

  /** Quad a,b,c,d (CCW seen from the front). uvScale applies to planar world UVs. */
  quad(a, b, c, d, color, uvs = null, normal = null) {
    const base = this.pos.length / 3;
    let n = normal;
    if (!n) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1; n = [nx / l, ny / l, nz / l];
    }
    for (const p of [a, b, c, d]) { this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); }
    const cr = color.r, cg = color.g, cb = color.b;
    for (let i = 0; i < 4; i++) this.col.push(cr, cg, cb);
    if (uvs) for (const t of uvs) this.uv.push(t[0], t[1]);
    else for (const p of [a, b, c, d]) { const t = planarUV(n, p); this.uv.push(t[0], t[1]); }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** Axis-aligned box [x0,x1]x[y0,y1]x[z0,z1]. skip: {px,nx,py,ny,pz,nz:true} faces to omit. */
  box(x0, y0, z0, x1, y1, z1, color, skip = null, shadeBottom = 0) {
    if (x1 - x0 <= 1e-5 || y1 - y0 <= 1e-5 || z1 - z0 <= 1e-5) return;
    const w = x1 - x0, h = y1 - y0, d = z1 - z0;
    for (const f of FACES) {
      if (skip && skip[f.k]) continue;
      const base = this.pos.length / 3;
      for (const [cx, cy, cz] of f.c) {
        const p = [x0 + cx * w, y0 + cy * h, z0 + cz * d];
        this.pos.push(p[0], p[1], p[2]);
        this.nor.push(f.n[0], f.n[1], f.n[2]);
        const t = planarUV(f.n, p); this.uv.push(t[0], t[1]);
        let k = 1;
        if (shadeBottom) { if (f.n[1] === 0) k = cy ? 1 : 1 - shadeBottom; else if (f.n[1] < 0) k = 1 - shadeBottom; }
        this.col.push(color.r * k, color.g * k, color.b * k);
      }
      this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }

  toGeometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

function planarUV(n, p) {
  const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
  if (ay >= ax && ay >= az) return [p[0], p[2]];
  if (ax >= az) return [p[2], p[1]];
  return [p[0], p[1]];
}

export function color(hex) { return new THREE.Color(hex); }
export function scaledColor(hex, k) { return _col.set(hex).multiplyScalar(k).clone(); }

/** Map of key -> GeoBuilder. */
export class BuilderSet {
  constructor() { this.map = new Map(); }
  get(k) { let b = this.map.get(k); if (!b) { b = new GeoBuilder(); this.map.set(k, b); } return b; }
}

/** Dispose all meshes in a group (geometries only; materials are shared). */
export function clearGroup(group) {
  for (let i = group.children.length - 1; i >= 0; i--) {
    const c = group.children[i];
    group.remove(c);
    if (!c.userData.sharedGeo) c.geometry?.dispose?.();
    if (c.isInstancedMesh) c.dispose?.();
  }
}
